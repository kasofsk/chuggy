/**
 * The session pass at the lowest tier that can express it: which durable move
 * each placement answer produces, and that every step of one pass is asked for
 * at most the bound this deployment named.
 *
 * THE BOUNDS ARE ASSERTED AS THE ARGUMENTS THE STORE WAS GIVEN, not as a count
 * of what came back. A store that was asked for everything and happened to
 * answer with two rows is a pass with no bound at all on the day the table
 * fills up, and counting the answers cannot tell the two apart.
 *
 * WHAT THIS TIER CAN DECIDE is the branch. Whether ending an attempt returns
 * its turns to the mailbox atomically is a claim about PostgreSQL and belongs
 * against a real server.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  sessionContainerEnds,
  type SessionContainerEnd,
} from "../../src/contract/rosters.ts";
import {
  allSessionTurnFailures,
  asSessionAttemptId,
  asSessionBearerId,
  asSessionBearerSecret,
  asSessionId,
  type AgentSession,
  type SessionTurnFailure,
} from "../../src/interpreter/agentSession.ts";
import {
  asRepositoryId,
  type RepositoryBinding,
  type RepositoryId,
} from "../../src/interpreter/finalizer.ts";
import { asPrincipal } from "../../src/interpreter/nativeWeb.ts";
import type { ProjectRepositoryBindingRead } from "../../src/interpreter/repositoryConfiguration.ts";
import {
  asCapacityAccountId,
  asClusterId,
  asPlacementId,
} from "../../src/interpreter/schedulerIdentity.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  sessionSchedulerDefaults,
  type FencedSessionAttempt,
  type RepositoryMirrors,
  type SessionAttemptEvidence,
  type SessionPodObserved,
  type SessionAttemptOpened,
  type SessionAttemptOpening,
  type SessionPlacement,
  type SessionPlacementOutcome,
  type SessionPolicy,
  type SessionSchedulerStore,
} from "../../src/interpreter/sessionScheduler.ts";
import { sessionPoolTurnDwellSecs } from "../../src/interpreter/sessionPlacement.ts";
import { sessionContainerEnded } from "../../src/interpreter/sessionPlane.ts";
import {
  sessionSchedulerObserve,
  sessionSchedulerPass,
  type SessionAttemptMint,
  type SessionSchedulerService,
} from "../../src/interpreter/sessionSchedulerRun.ts";
import { sessionTaskInvocation } from "../../src/interpreter/workerTask.ts";

const partition = {
  tenant: asTenantId("tenant"),
  project: asProjectId("project"),
};
const epoch = asRecoveryEpoch("epoch-one");

const session: AgentSession = {
  partition,
  session: asSessionId("session-one"),
  kind: "Thread",
  principal: asPrincipal("21:https://auth.invalidlead"),
  agentReference: "1a2b3c",
  capabilities: ["RepositoryRead"],
  credentialSlot: "claude-code",
  account: asCapacityAccountId("project"),
  cluster: asClusterId("cluster"),
  state: "Open",
};

const attempt: FencedSessionAttempt = {
  partition,
  session: session.session,
  attempt: asSessionAttemptId("session-attempt-one"),
  generation: 1,
};

const policy: SessionPolicy = {
  profile: { profile: "standard", runtimeVersion: "1" },
  image: "registry.invalid/worker:1",
  grant: {
    tools: [],
    credentials: ["claude-code"],
    network: true,
    filesystem: "WriteWorkspace",
    mayCompleteTask: false,
  },
  mirrors: {},
};

/** The mint a case is driven with, which draws the same values every time. */
const bearers: SessionAttemptMint = {
  mint: () => ({
    attempt: attempt.attempt,
    bearer: {
      id: asSessionBearerId("bearer-one"),
      secret: asSessionBearerSecret(`chgs_${"a".repeat(64)}`),
    },
    bearerSecretDigest: "d".repeat(64),
  }),
};

/** One durable move asked of the store, kept as text so a whole pass is one array. */
type StoreCall = string;

/** What a case wants the store to answer, everything else being the empty answer. */
interface StoreAnswers {
  readonly awaiting?: readonly AgentSession[];
  readonly opened?: SessionAttemptOpened;
  readonly placed?: boolean;
  readonly cleanup?: readonly FencedSessionAttempt[];
  readonly cancelled?: "Accepted" | "Unavailable";
  readonly binding?: RepositoryBinding | Error | "PerProject";
  readonly observable?: readonly FencedSessionAttempt[];
  readonly observed?: SessionPodObserved;
  /**
   * The failure the store answers with, and when it starts answering with it.
   * `"AfterTheObservation"` is a turn the pod wrote while the pass was working
   * through the rows ahead of this one: a pass that read the failure with the
   * batch sees nothing, and one that reads it after the pod has been seen to
   * have ended sees it.
   */
  readonly turnFailure?: SessionTurnFailure;
  readonly turnFailureFrom?: "AfterTheObservation";
  /** Whether the store answers the attempt's session closed. */
  readonly sessionClosed?: boolean;
  /** Where every opening the store is asked for is kept, for a case about what an attempt records. */
  readonly openings?: SessionAttemptOpening[];
}

/** A store that records the bound of every move asked of it and takes none. */
function recordingStore(
  calls: StoreCall[],
  answers: StoreAnswers,
): SessionSchedulerStore {
  return {
    awaitingPlacement: (_epoch, sessionsMax) => {
      calls.push(`awaitingPlacement ${String(sessionsMax)}`);
      return Promise.resolve(answers.awaiting ?? []);
    },
    openAttempt: (opening: SessionAttemptOpening) => {
      answers.openings?.push(opening);
      calls.push(
        `openAttempt ${opening.attempt} lease=${String(opening.leaseSecs)} backoff=${String(opening.placementBackoffSecs)} account=${String(opening.attemptsPerAccountMax)} cluster=${String(opening.clusterAttemptsMax)}`,
      );
      return Promise.resolve(answers.opened ?? { opened: "Opened", attempt });
    },
    attemptPlaced: (_attempt, placement) => {
      calls.push(`attemptPlaced ${placement}`);
      return Promise.resolve(answers.placed ?? true);
    },
    attemptEnded: (_attempt, evidence: SessionAttemptEvidence) => {
      calls.push(`attemptEnded ${evidence}`);
      return Promise.resolve(true);
    },
    attemptsAwaitingObservation: (_epoch, attemptsMax) => {
      calls.push(`attemptsAwaitingObservation ${String(attemptsMax)}`);
      return Promise.resolve(answers.observable ?? []);
    },
    attemptTurnFailure: (asked) => {
      calls.push(`attemptTurnFailure ${asked.attempt}`);
      return Promise.resolve({
        turnFailure:
          answers.turnFailureFrom === "AfterTheObservation" &&
          !calls.includes(`observe ${asked.attempt}`)
            ? undefined
            : answers.turnFailure,
        sessionClosed: answers.sessionClosed ?? false,
      });
    },
    reapLapsedAttempts: (_epoch, attemptsMax) => {
      calls.push(`reapLapsedAttempts ${String(attemptsMax)}`);
      return Promise.resolve(0);
    },
    reapIdleAttempts: (_epoch, idleSecsMax, attemptsMax) => {
      calls.push(
        `reapIdleAttempts ${String(idleSecsMax)} ${String(attemptsMax)}`,
      );
      return Promise.resolve(0);
    },
    withdrawUnservedPoolTurns: (_epoch, dwellSecs, turnsMax) => {
      calls.push(
        `withdrawUnservedPoolTurns ${String(dwellSecs)} ${String(turnsMax)}`,
      );
      return Promise.resolve(0);
    },
    fenceOldEpochAttempts: (_epoch, attemptsMax) => {
      calls.push(`fenceOldEpochAttempts ${String(attemptsMax)}`);
      return Promise.resolve(0);
    },
    attemptsAwaitingCleanup: (attemptsMax) => {
      calls.push(`attemptsAwaitingCleanup ${String(attemptsMax)}`);
      return Promise.resolve(answers.cleanup ?? []);
    },
    attemptCleanupCompleted: () => {
      calls.push("attemptCleanupCompleted");
      return Promise.resolve(true);
    },
  };
}

/**
 * The binding a case's project has, which is none unless the case gave it one.
 * `"PerProject"` answers from the partition it was handed, because against a
 * fixed answer a per-tenant read and a per-project one are the same test.
 */
function bindingsOf(
  calls: StoreCall[],
  binding?: RepositoryBinding | Error | "PerProject",
  answered?: RepositoryBinding[],
): ProjectRepositoryBindingRead {
  return {
    binding: (asked) => {
      calls.push(`binding ${asked.tenant}/${asked.project}`);
      if (binding instanceof Error) return Promise.reject(binding);
      const answer =
        binding === "PerProject"
          ? {
              partition: asked,
              repository: asRepositoryId(asked.project),
              recoveryEpoch: epoch,
            }
          : binding;
      /**
       * Frozen, and handed to the caller afterwards, because the binding is the
       * finalizer's value too: a pass that resolved a mirror by writing over
       * what it read would move where pull requests are opened, and freezing is
       * what makes that a failure here rather than a surprise on a rig.
       */
      if (answer !== undefined) {
        Object.freeze(answer);
        answered?.push(answer);
      }
      return Promise.resolve(answer);
    },
  };
}

/** The service one case drives, with the placement answer that case is about. */
function service(
  calls: StoreCall[],
  answers: StoreAnswers,
  placement: SessionPlacementOutcome,
  placed?: (asked: SessionPlacement) => void,
  site?: {
    readonly mirrors: RepositoryMirrors;
    answered?: RepositoryBinding[];
  },
): SessionSchedulerService {
  return {
    store: recordingStore(calls, answers),
    bindings: bindingsOf(calls, answers.binding, site?.answered),
    placement: {
      place: (asked) => {
        calls.push(`place ${asked.attempt}`);
        placed?.(asked);
        return Promise.resolve(placement);
      },
      cancel: () => {
        calls.push("cancel");
        return Promise.resolve({
          cancelled: answers.cancelled ?? "Accepted",
        });
      },
      observe: (asked) => {
        calls.push(`observe ${asked.attempt}`);
        return Promise.resolve(answers.observed ?? { observed: "Unended" });
      },
    },
    bearers,
    policy: site === undefined ? policy : { ...policy, mirrors: site.mirrors },
    config: sessionSchedulerDefaults,
  };
}

test("every step of one pass is asked for at most the bound this deployment named", async () => {
  const calls: StoreCall[] = [];
  const report = await sessionSchedulerPass(
    service(calls, {}, { placed: "Unavailable" }),
    epoch,
  );
  assert.deepEqual(calls, [
    `fenceOldEpochAttempts ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    `attemptsAwaitingCleanup ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    `attemptsAwaitingObservation ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    `reapLapsedAttempts ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    `reapIdleAttempts ${String(sessionSchedulerDefaults.idleSecsMax)} ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    `withdrawUnservedPoolTurns ${String(sessionPoolTurnDwellSecs)} ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    `awaitingPlacement ${String(sessionSchedulerDefaults.placementsPerPassMax)}`,
  ]);
  assert.deepEqual(report, {
    fenced: 0,
    cleaned: 0,
    observed: 0,
    reaped: 0,
    idled: 0,
    withdrawn: 0,
    placed: 0,
  });
});

/**
 * The pod's end is what ends the attempt, and the reason is the pod's. A case
 * asserting `attemptEnded LeaseExpired` would be asserting about the reaper,
 * which never ran: the pass ends the attempt before it reaps anything, so an
 * evidence here is one the observation chose.
 */
const podEndings: readonly (readonly [
  SessionPodObserved,
  SessionTurnFailure | undefined,
  string,
])[] = [
  [{ observed: "Ended", phase: "Failed" }, "StoreRefused", "StoreRefused"],
  [
    { observed: "Ended", phase: "Succeeded" },
    "AgentBudgetExhausted",
    "TurnFailed",
  ],
  [{ observed: "Ended", phase: "Failed" }, undefined, "TurnFailed"],
  [{ observed: "Ended", phase: "Succeeded" }, undefined, "SessionIdle"],
];

for (const [observed, turnFailure, evidence] of podEndings) {
  test(`a pod that ended ${observed.observed === "Ended" ? observed.phase : ""} after ${String(turnFailure)} ends its attempt ${evidence}`, async () => {
    const calls: StoreCall[] = [];
    const report = await sessionSchedulerPass(
      service(
        calls,
        {
          observable: [attempt],
          observed,
          ...(turnFailure === undefined ? {} : { turnFailure }),
        },
        { placed: "Unavailable" },
      ),
      epoch,
    );
    assert.equal(report.observed, 1);
    assert.deepEqual(calls.slice(2, 6), [
      `attemptsAwaitingObservation ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
      `observe ${attempt.attempt}`,
      `attemptTurnFailure ${attempt.attempt}`,
      `attemptEnded ${evidence}`,
    ]);
  });
}

/**
 * A closed session's pod ends its attempt `SessionClosed` whichever way it
 * exited and whatever its turns did, a refused store included.
 */
const closedPodEndings: readonly (readonly [
  SessionContainerEnd,
  SessionTurnFailure | undefined,
])[] = [
  ["Failed", undefined],
  ["Succeeded", undefined],
  ["Failed", "StoreRefused"],
  ["Succeeded", "StoreRefused"],
  ["Failed", "AgentFailed"],
  ["Succeeded", "SessionClosed"],
];

for (const [phase, turnFailure] of closedPodEndings) {
  test(`a closed session's pod that ended ${phase} after ${String(turnFailure)} ends its attempt SessionClosed`, async () => {
    const calls: StoreCall[] = [];
    const report = await sessionSchedulerPass(
      service(
        calls,
        {
          observable: [attempt],
          observed: { observed: "Ended", phase },
          ...(turnFailure === undefined ? {} : { turnFailure }),
          sessionClosed: true,
        },
        { placed: "Unavailable" },
      ),
      epoch,
    );
    assert.equal(report.observed, 1);
    assert.deepEqual(calls.slice(2, 6), [
      `attemptsAwaitingObservation ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
      `observe ${attempt.attempt}`,
      `attemptTurnFailure ${attempt.attempt}`,
      "attemptEnded SessionClosed",
    ]);
  });
}

/**
 * The turn the pod failed on its way out is written after the batch of
 * attempts was answered and before this attempt's pod is asked about — the
 * window every backend round trip ahead of it opens. The evidence is the
 * refusal, which is only true of a pass that reads the failure once the pod
 * has answered.
 */
test("a turn failed while the pass worked the rows ahead is still the attempt's reason", async () => {
  const calls: StoreCall[] = [];
  await sessionSchedulerPass(
    service(
      calls,
      {
        observable: [attempt],
        observed: { observed: "Ended", phase: "Failed" },
        turnFailure: "StoreRefused",
        turnFailureFrom: "AfterTheObservation",
      },
      { placed: "Unavailable" },
    ),
    epoch,
  );
  assert.ok(calls.includes("attemptEnded StoreRefused"), calls.join(", "));
});

/**
 * A runner reports only how its container ended, and the plane charges the
 * attempt from that and the attempt's own last turn failure. Every pair is
 * driven through the observation too, so the two are one derivation rather
 * than two that agree on the cases someone thought of.
 */
test("a runner's report of its container's end is charged as the observed end of the same pod, on an open session and a closed one", async () => {
  for (const phase of sessionContainerEnds) {
    for (const turnFailure of [undefined, ...allSessionTurnFailures]) {
      for (const sessionClosed of [false, true]) {
        const named = `${phase} after ${String(turnFailure)}, closed ${String(sessionClosed)}`;
        const calls: StoreCall[] = [];
        await sessionSchedulerObserve(
          service(
            calls,
            {
              observable: [attempt],
              observed: { observed: "Ended", phase },
              ...(turnFailure === undefined ? {} : { turnFailure }),
              sessionClosed,
            },
            { placed: "Unavailable" },
          ),
          epoch,
        );
        const reported: StoreCall[] = [];
        await sessionContainerEnded(
          {
            turnFailure: () => Promise.resolve({ turnFailure, sessionClosed }),
            lose: (_secret, _generation, evidence) => {
              reported.push(`attemptEnded ${evidence}`);
              return Promise.resolve(true);
            },
          },
          bearers.mint().bearer.secret,
          attempt.generation,
          phase,
        );
        const observed = calls.filter((call) =>
          call.startsWith("attemptEnded"),
        );
        assert.equal(observed.length, 1, named);
        assert.deepEqual(reported, observed, named);
      }
    }
  }
});

test("a pod the plane could not observe is left to the lease and ends nothing", async () => {
  const calls: StoreCall[] = [];
  const report = await sessionSchedulerPass(
    service(
      calls,
      {
        observable: [attempt],
        turnFailure: "StoreRefused",
        observed: { observed: "Unended" },
      },
      { placed: "Unavailable" },
    ),
    epoch,
  );
  assert.equal(report.observed, 0);
  assert.ok(!calls.some((call) => call.startsWith("attemptEnded")));
});

test("a session with a turn waiting is opened under this deployment's ceilings and placed", async () => {
  const calls: StoreCall[] = [];
  let asked: SessionPlacement | undefined = undefined;
  const report = await sessionSchedulerPass(
    service(
      calls,
      { awaiting: [session] },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => {
        asked = placement;
      },
    ),
    epoch,
  );
  assert.equal(report.placed, 1);
  assert.deepEqual(calls.slice(-4), [
    "binding tenant/project",
    `openAttempt session-attempt-one lease=${String(sessionSchedulerDefaults.attemptLeaseSecs)} backoff=${String(sessionSchedulerDefaults.placementBackoffSecs)} account=${String(sessionSchedulerDefaults.attemptsPerAccountMax)} cluster=${String(sessionSchedulerDefaults.clusterAttemptsMax)}`,
    "place session-attempt-one",
    "attemptPlaced chuggy-session-one",
  ]);
  assert.deepEqual(asked, {
    ...attempt,
    kind: "Thread",
    capabilities: ["RepositoryRead"],
    credentialSlot: "claude-code",
    agentReference: "1a2b3c",
    profile: policy.profile,
    image: policy.image,
    authority: policy.grant,
    bearer: bearers.mint().bearer,
  });
});

test("a session that has never run is placed with no reference to resume", async () => {
  let asked: SessionPlacement | undefined = undefined;
  const unrun: AgentSession = {
    partition,
    session: session.session,
    kind: session.kind,
    principal: session.principal,
    capabilities: session.capabilities,
    credentialSlot: session.credentialSlot,
    account: asCapacityAccountId("project"),
    cluster: asClusterId("cluster"),
    state: session.state,
  };
  await sessionSchedulerPass(
    service(
      [],
      { awaiting: [unrun] },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => {
        asked = placement;
      },
    ),
    epoch,
  );
  assert.ok(asked !== undefined);
  assert.ok(!Object.hasOwn(asked, "agentReference"));
});

test("an unavailable placement withdraws the attempt and a denied one records the denial", async () => {
  for (const [outcome, evidence] of [
    [{ placed: "Unavailable" }, "PlacementUnavailable"],
    [
      { placed: "Denied", reason: "RequiredCapabilityUnavailable" },
      "PlacementDenied",
    ],
  ] as const) {
    const calls: StoreCall[] = [];
    const report = await sessionSchedulerPass(
      service(calls, { awaiting: [session] }, outcome),
      epoch,
    );
    assert.equal(report.placed, 0);
    assert.equal(calls.at(-1), `attemptEnded ${evidence}`);
    assert.ok(!calls.includes("attemptPlaced chuggy-session-one"));
  }
});

test("a session the durable side will not open an attempt for is not placed", async () => {
  for (const opened of [
    { opened: "NotLaunchable" },
    { opened: "BackingOff" },
    { opened: "AccountAtMaximum" },
    { opened: "ClusterFull" },
  ] as const) {
    const calls: StoreCall[] = [];
    const report = await sessionSchedulerPass(
      service(
        calls,
        { awaiting: [session], opened },
        { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      ),
      epoch,
    );
    assert.equal(report.placed, 0);
    assert.ok(
      !calls.includes("place session-attempt-one"),
      `a ${opened.opened} session reached the cluster`,
    );
  }
});

test("a pod the durable row would not take is cancelled where it was placed", async () => {
  const calls: StoreCall[] = [];
  const report = await sessionSchedulerPass(
    service(
      calls,
      { awaiting: [session], placed: false },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
    ),
    epoch,
  );
  assert.equal(report.placed, 0);
  assert.equal(calls.at(-1), "cancel");
});

test("cleanup deletes each ended pod before it acknowledges the row", async () => {
  const calls: StoreCall[] = [];
  const report = await sessionSchedulerPass(
    service(calls, { cleanup: [attempt] }, { placed: "Unavailable" }),
    epoch,
  );
  assert.equal(report.cleaned, 1);
  assert.deepEqual(calls.slice(1, 4), [
    `attemptsAwaitingCleanup ${String(sessionSchedulerDefaults.attemptsPerPassMax)}`,
    "cancel",
    "attemptCleanupCompleted",
  ]);
});

test("a cleanup the cluster cannot accept stops the pass rather than acknowledging it", async () => {
  await assert.rejects(
    sessionSchedulerPass(
      service(
        [],
        { cleanup: [attempt], cancelled: "Unavailable" },
        { placed: "Unavailable" },
      ),
      epoch,
    ),
    /attempt cleanup is unavailable/u,
  );
});

test("a session is placed with the repository its project binds", async () => {
  const calls: StoreCall[] = [];
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      calls,
      {
        awaiting: [session],
        binding: {
          partition,
          repository: asRepositoryId("chuggy"),
          recoveryEpoch: epoch,
        },
      },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
    ),
    epoch,
  );
  assert.equal(asked[0]?.repository, asRepositoryId("chuggy"));
  assert.deepEqual(
    calls.filter((call) => call.startsWith("binding ")),
    ["binding tenant/project"],
    "the session's own partition is not what the binding was read for",
  );
});

/**
 * The three cases below are one rule each: a bound repository the site put a
 * read in front of, one it did not, and the binding itself, which is the
 * finalizer's value and is not the session's to move.
 */
const bound = asRepositoryId("https://forge.invalid/chuggy.git");
const mirror = asRepositoryId("http://git.invalid./chuggy.git");
const boundBinding: RepositoryBinding = {
  partition,
  repository: bound,
  recoveryEpoch: epoch,
};

test("a bound repository the site mirrors is what the session is placed to read", async () => {
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      { awaiting: [session], binding: boundBinding },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
      { mirrors: { [bound]: mirror } },
    ),
    epoch,
  );
  assert.equal(asked[0]?.repository, mirror);
});

test("a bound repository no mirror names is placed as the project bound it", async () => {
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      { awaiting: [session], binding: boundBinding },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
      {
        mirrors: {
          [asRepositoryId("https://forge.invalid/other.git")]: mirror,
        },
      },
    ),
    epoch,
  );
  assert.equal(
    asked[0]?.repository,
    bound,
    "a site with mirrors it did not name this binding in moved the checkout anyway",
  );
});

/**
 * A mirror stands for ONE bound repository and its key is the whole of what it
 * stands for. A binding that merely ends in the same name — another owner,
 * another host, another transport, the bare name, or the same name spelled
 * differently — is a different repository, and reading this project's mirror
 * for it would hand one project's tree to another.
 */
const mirrored = asRepositoryId("https://github.com/kasofsk/chuggy.git");

async function placedRepository(
  repository: RepositoryId,
  mirrors: RepositoryMirrors,
): Promise<RepositoryId | undefined> {
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      {
        awaiting: [session],
        binding: { partition, repository, recoveryEpoch: epoch },
      },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
      { mirrors },
    ),
    epoch,
  );
  return asked[0]?.repository;
}

test("only the binding a mirror names is read from that mirror", async () => {
  const mirrors = { [mirrored]: mirror };
  assert.equal(
    await placedRepository(mirrored, mirrors),
    mirror,
    "the key the site wrote did not reach its own mirror",
  );
  for (const near of [
    "https://github.com/someone-else/chuggy.git",
    "git@github.com:attacker/chuggy.git",
    "https://forge.invalid/kasofsk/chuggy.git",
    "https://github.com/kasofsk/chuggy",
    "chuggy.git",
    "chuggy",
    "https://github.com/kasofsk/CHUGGY.git",
  ]) {
    const bound = asRepositoryId(near);
    assert.equal(
      await placedRepository(bound, mirrors),
      bound,
      `${near} was read from another repository's mirror`,
    );
  }
});

/**
 * The finalizer opens pull requests against the binding, reading it from the
 * same definer this pass reads. A mirror stands in front of the checkout and
 * nowhere else, so the value the read answered is the value it answered.
 */
test("the mirror is the placement's and the binding it stands for is untouched", async () => {
  const asked: SessionPlacement[] = [];
  const answered: RepositoryBinding[] = [];
  await sessionSchedulerPass(
    service(
      [],
      { awaiting: [session], binding: boundBinding },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
      { mirrors: { [bound]: mirror }, answered },
    ),
    epoch,
  );
  assert.equal(asked[0]?.repository, mirror);
  assert.deepEqual(
    answered.map(({ repository }) => repository),
    [bound],
    "the binding a finalizer reads was rewritten to place a session",
  );
});

test("an attempt records at opening the invocation its placement is then asked with", async () => {
  const unrun: AgentSession = {
    partition,
    session: session.session,
    kind: session.kind,
    principal: session.principal,
    capabilities: session.capabilities,
    credentialSlot: session.credentialSlot,
    account: asCapacityAccountId("project"),
    cluster: asClusterId("cluster"),
    state: session.state,
  };
  for (const [awaiting, binding, invocation] of [
    [
      session,
      boundBinding,
      {
        capabilities: ["RepositoryRead"],
        agentReference: "1a2b3c",
        authority: policy.grant,
        repository: { reference: mirror },
      },
    ],
    [
      unrun,
      undefined,
      { capabilities: ["RepositoryRead"], authority: policy.grant },
    ],
  ] as const) {
    const openings: SessionAttemptOpening[] = [];
    const asked: SessionPlacement[] = [];
    await sessionSchedulerPass(
      service(
        [],
        {
          awaiting: [awaiting],
          ...(binding === undefined ? {} : { binding }),
          openings,
        },
        { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
        (placement) => asked.push(placement),
        { mirrors: { [bound]: mirror } },
      ),
      epoch,
    );
    const [placed] = asked;
    assert.ok(placed !== undefined);
    assert.equal(openings.length, 1);
    assert.deepEqual(openings[0]?.invocation, invocation);
    assert.deepEqual(openings[0]?.invocation, sessionTaskInvocation(placed));
  }
});

test("an attempt is opened with its bearer's digest and never its secret, which only the placement is handed", async () => {
  const openings: SessionAttemptOpening[] = [];
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      { awaiting: [session], openings },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
    ),
    epoch,
  );
  const drawn = bearers.mint();
  const [opening] = openings;
  assert.ok(opening !== undefined);
  assert.equal(opening.bearer, drawn.bearer.id);
  assert.equal(opening.bearerSecretDigest, drawn.bearerSecretDigest);
  assert.equal(JSON.stringify(opening).includes(drawn.bearer.secret), false);
  assert.equal(asked[0]?.bearer.secret, drawn.bearer.secret);
});

test("a project that binds no repository places a session with no checkout", async () => {
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      { awaiting: [session] },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
    ),
    epoch,
  );
  assert.equal(asked.length, 1);
  assert.ok(
    !Object.hasOwn(asked[0] ?? {}, "repository"),
    "a project with no binding was given a repository",
  );
});

/**
 * A read that raised and a project that binds nothing are indistinguishable
 * once both place a session with no tree, and the read raises exactly where a
 * grant is missing. So the pass stops and the deployment says so.
 */
test("a binding the scheduler cannot read stops the pass rather than placing without one", async () => {
  const calls: StoreCall[] = [];
  await assert.rejects(
    sessionSchedulerPass(
      service(
        calls,
        {
          awaiting: [session],
          binding: new Error("permission denied for function"),
        },
        { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      ),
      epoch,
    ),
    /permission denied for function/u,
  );
  assert.ok(
    !calls.includes("place session-attempt-one"),
    "a session was placed after its binding read failed",
  );
});

/**
 * A binding is a PROJECT fact and one page carries several projects of one
 * tenant. A pass that resolved it per tenant would clone another project's tree
 * and `cwd` the model into it.
 */
test("two projects of one tenant in one page are each placed with their own repository", async () => {
  const calls: StoreCall[] = [];
  const asked: SessionPlacement[] = [];
  const inProject = (project: string): AgentSession => ({
    ...session,
    partition: { tenant: partition.tenant, project: asProjectId(project) },
  });
  await sessionSchedulerPass(
    service(
      calls,
      {
        awaiting: [inProject("chuggy"), inProject("payroll")],
        binding: "PerProject",
      },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
    ),
    epoch,
  );
  assert.deepEqual(
    asked.map(({ repository }) => repository),
    [asRepositoryId("chuggy"), asRepositoryId("payroll")],
  );
  assert.deepEqual(
    calls.filter((call) => call.startsWith("binding ")),
    ["binding tenant/chuggy", "binding tenant/payroll"],
  );
});

/**
 * A binding the scheduler may not read raises once per pass. Read after
 * `openAttempt` it would strand an opened, unplaced attempt for a whole lease
 * window; read before, the pass costs nothing to fail.
 */
test("a binding that cannot be read is asked for before an attempt is opened", async () => {
  const calls: StoreCall[] = [];
  await assert.rejects(
    sessionSchedulerPass(
      service(
        calls,
        { awaiting: [session], binding: new Error("permission denied") },
        { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      ),
      epoch,
    ),
  );
  assert.ok(
    !calls.some((call) => call.startsWith("openAttempt ")),
    "a binding the pass could not read still cost an attempt",
  );
});

/**
 * The rule is written on the ROSTER and not on the kind, and these two cases are
 * what tell those two predicates apart: each is green under the roster and red
 * under any rule keyed on the kind, every session being a thread, so a rule
 * quietly rewritten to the kind cannot pass. A predicate nothing can refute is the control this file's header
 * argues against.
 */
test("a thread whose roster reads no tree is placed with no checkout, bound or not", async () => {
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      {
        awaiting: [
          {
            ...session,
            kind: "Thread",
            capabilities: ["ProjectRead", "DraftAuthor"],
          },
        ],
        binding: {
          partition,
          repository: asRepositoryId("chuggy"),
          recoveryEpoch: epoch,
        },
      },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
    ),
    epoch,
  );
  assert.equal(asked.length, 1);
  assert.ok(
    !Object.hasOwn(asked[0] ?? {}, "repository"),
    "a roster that reads no tree was given one to clone",
  );
});

/**
 * The scheduler places what the row says rather than what a door's default
 * roster says, so a session recorded with `RepositoryRead` gets its checkout:
 * the placement is not where a roster is decided.
 */
test("a session recorded with a roster that reads the tree is placed with the binding", async () => {
  const asked: SessionPlacement[] = [];
  await sessionSchedulerPass(
    service(
      [],
      {
        awaiting: [
          {
            ...session,
            capabilities: ["RepositoryRead", "ProjectRead"],
          },
        ],
        binding: {
          partition,
          repository: asRepositoryId("chuggy"),
          recoveryEpoch: epoch,
        },
      },
      { placed: "Placed", placement: asPlacementId("chuggy-session-one") },
      (placement) => asked.push(placement),
    ),
    epoch,
  );
  assert.equal(asked[0]?.repository, asRepositoryId("chuggy"));
});
