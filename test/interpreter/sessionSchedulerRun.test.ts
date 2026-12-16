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

type StoreCall = string;

interface StoreAnswers {
  readonly awaiting?: readonly AgentSession[];
  readonly opened?: SessionAttemptOpened;
  readonly placed?: boolean;
  readonly cleanup?: readonly FencedSessionAttempt[];
  readonly cancelled?: "Accepted" | "Unavailable";
  readonly binding?: RepositoryBinding | Error | "PerProject";
  readonly observable?: readonly FencedSessionAttempt[];
  readonly observed?: SessionPodObserved;
  readonly turnFailure?: SessionTurnFailure;
  readonly turnFailureFrom?: "AfterTheObservation";
  readonly sessionClosed?: boolean;
  readonly openings?: SessionAttemptOpening[];
}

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
      if (answer !== undefined) {
        Object.freeze(answer);
        answered?.push(answer);
      }
      return Promise.resolve(answer);
    },
  };
}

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
