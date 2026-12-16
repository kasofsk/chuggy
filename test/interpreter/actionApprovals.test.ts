/**
 * What was approved for one commit of the repository declaring an action, over
 * doubles that record what was asked of them: the readers, the store, the port
 * ancestry is asked of, the change summaries, and the pacing its bound waits
 * on. Each guard is asked one term at a time, and a bound is proved by
 * counting what reached a double.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  actionApprovalsItemsMax,
  actionApprovalsTicketsMax,
} from "../../src/contract/actionApprovals.ts";
import { asTicketId, type TicketId } from "../../src/domain/ids.ts";
import {
  actionApprovals,
  type ActionApprovalsLanded,
  type ActionApprovalsPosition,
  type ActionApprovalsRead,
  type ActionApprovalsRequest,
} from "../../src/interpreter/actionApprovals.ts";
import { actionReachAncestry } from "../../src/interpreter/actionReachAncestry.ts";
import {
  actionReporterRoster,
  rosterActionReaders,
  type ActionReaderPort,
  type ActionReporter,
  type ActionReporterClaims,
} from "../../src/interpreter/actionReport.ts";
import type {
  CommitAncestry,
  CommitAncestryQuestion,
} from "../../src/interpreter/commitAncestry.ts";
import {
  asGitObjectId,
  asRepositoryId,
  type GitObjectId,
} from "../../src/interpreter/finalizer.ts";
import type { HandoffRead } from "../../src/interpreter/finalizerPreparation.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  asArtifactDigest,
  asArtifactPath,
} from "../../src/interpreter/resultManifest.ts";
import {
  asAttemptId,
  asExecutionId,
} from "../../src/interpreter/schedulerIdentity.ts";
import type { RuntimePacing } from "../../src/interpreter/serviceRuntime.ts";
import {
  ticketActionReachAnswerSecsMax,
  ticketActionReachAsksMax,
} from "../../src/interpreter/ticketActionReach.ts";

const build = {
  reporter: "rig-build",
  scheme: "BearerSecret",
  secretFile: "/var/run/chuggy/reporters/build/token",
  tenant: "vteng",
  project: "chuggy",
  actions: ["publish"],
};

const flux = {
  reporter: "rig-flux",
  scheme: "FluxSignature",
  secretFile: "/var/run/chuggy/reporters/flux/token",
  tenant: "vteng",
  project: "chuggy",
  actions: ["rig"],
};

function named(roster: unknown): readonly ActionReporter[] {
  const found = actionReporterRoster(JSON.stringify(roster));
  if (found.read !== "Roster") throw new Error(`refused: ${found.why}`);
  return found.reporters;
}

function claimsOf(entry: unknown): ActionReporterClaims {
  const [reporter] = named([entry]);
  assert.ok(reporter !== undefined);
  return reporter.claims;
}

const partition = {
  tenant: asTenantId("vteng"),
  project: asProjectId("chuggy"),
};
const binding = {
  partition,
  repository: asRepositoryId("https://forge.example/vteng/rig.git"),
  recoveryEpoch: asRecoveryEpoch("epoch"),
};

/** A commit named by a run of hex, so a fixture reads as the commits it weighs. */
function commitOf(name: string): GitObjectId {
  return asGitObjectId(name.padEnd(40, "0"));
}

/** The commit asked about, and the commit of the action's newest success. */
const asked = "e";
const success = "5";

function readOf(
  overrides: Partial<ActionApprovalsRequest> = {},
): ActionApprovalsRequest {
  return {
    tenant: "vteng",
    project: "chuggy",
    action: "publish",
    commit: commitOf(asked),
    headers: { authorization: "Bearer presented" },
    ...overrides,
  };
}

/** A summary's content as a helper writes it. */
function summary(changes: readonly (readonly [string, string])[]): string {
  return JSON.stringify({
    version: 1,
    changes: changes.map(([subject, effect]) => ({ subject, effect })),
  });
}

/** What the summary at an execution reads as: its content, or `Unavailable` where the store could not be asked. */
type Held = string;

/** One position of a landed cycle, its summary handed back by `execution`, or by none where that is `Absent`. */
function position(
  approve: boolean,
  destructive: boolean,
  execution = "x-plan",
): ActionApprovalsPosition {
  return {
    approve,
    approvers: "Developer",
    ...(destructive ? { destructive: { approvers: "Admin" } } : {}),
    changesAt:
      execution === "Absent"
        ? { at: "Absent" }
        : {
            at: "Artifact",
            artifact: {
              execution: asExecutionId(execution),
              attempt: asAttemptId(`${execution}-attempt`),
              path: asArtifactPath("plan/changes.json"),
              digest: asArtifactDigest("a".repeat(64)),
              bytes: 64,
            },
          },
  };
}

/** One landed ticket, at the commit named. */
function landing(
  ticket: number,
  at: string,
  workCycle = 1,
): ActionApprovalsLanded {
  return { ticket: asTicketId(ticket), commit: commitOf(at), workCycle };
}

interface Case {
  /** Who the read verifies as, nobody where absent. */
  readonly claims?: ActionReporterClaims | undefined;
  readonly readers?: ActionReaderPort;
  readonly declared?: "Undeclared" | "Failing" | { readonly success?: string };
  readonly landed?: readonly ActionApprovalsLanded[];
  readonly positions?: ReadonlyMap<
    TicketId,
    readonly ActionApprovalsPosition[]
  >;
  readonly summaries?: Readonly<Record<string, Held>>;
  /** Each question's answer by `candidate>tip`, as the runs of hex naming them; one not named is held until released. */
  readonly answers?: Readonly<Record<string, CommitAncestry>>;
}

interface Fixture {
  readonly read: (
    request?: ActionApprovalsRequest,
  ) => Promise<ActionApprovalsRead>;
  /** Each store read and its argument, in order. */
  readonly stored: unknown[];
  /** Each question put to the port beneath what the process keeps, as `candidate>tip`. */
  readonly questions: string[];
  /** Each summary read, by the execution that handed it back. */
  readonly summariesRead: string[];
  readonly waits: { ms: number; signal: AbortSignal; pass: () => void }[];
}

/** The hex run a commit was named by, which is how a fixture's questions are told. */
function nameOf(commit: GitObjectId): string {
  return commit.replace(/0+$/u, "");
}

function handoffRead(held: Held | undefined): HandoffRead {
  if (held === undefined) throw new Error("no summary is held there");
  if (held === "Unavailable")
    return { read: "Unavailable", retryAfterSeconds: 1 };
  return {
    read: "Files",
    files: [
      { path: "plan/changes.json", content: new TextEncoder().encode(held) },
    ],
  };
}

function fixturePacing(waits: Fixture["waits"]): RuntimePacing {
  return {
    wait: (ms, signal) =>
      new Promise((resolve) => {
        waits.push({ ms, signal, pass: resolve });
        signal.addEventListener("abort", () => {
          resolve();
        });
      }),
  };
}

function fixture(given: Case): Fixture {
  const stored: unknown[] = [];
  const questions: string[] = [];
  const summariesRead: string[] = [];
  const waits: Fixture["waits"] = [];
  const answers = given.answers ?? {};
  const declared = given.declared ?? {};
  const approvals = actionApprovals({
    readers: given.readers ?? {
      verified: () => Promise.resolve(given.claims),
    },
    store: {
      declared: (where, action) => {
        stored.push({ declared: [where, action] });
        if (declared === "Failing")
          return Promise.reject(new Error("the database is down"));
        if (declared === "Undeclared") return Promise.resolve(undefined);
        return Promise.resolve({
          repository: binding,
          ...(declared.success === undefined
            ? {}
            : { success: commitOf(declared.success) }),
        });
      },
      landed: (where, repository, count) => {
        stored.push({ landed: [where, repository, count] });
        return Promise.resolve((given.landed ?? []).slice(0, count));
      },
      positions: (where, landed) => {
        stored.push({ positions: [where, landed] });
        return Promise.resolve(given.positions ?? new Map());
      },
    },
    ancestry: actionReachAncestry({
      port: {
        ancestry: (put: CommitAncestryQuestion) => {
          assert.deepEqual(put.repository, binding);
          const key = `${nameOf(put.candidate)}>${nameOf(put.tip)}`;
          questions.push(key);
          const answer = answers[key];
          return answer === undefined
            ? new Promise(() => undefined)
            : Promise.resolve(answer);
        },
      },
      monotonicNowMs: () => 0,
    }),
    handoffs: {
      readHandoff: (request) => {
        const execution = request.artifacts[0]?.execution ?? "";
        summariesRead.push(execution);
        return Promise.resolve(handoffRead(given.summaries?.[execution]));
      },
    },
    pacing: fixturePacing(waits),
  });
  return {
    read: (request = readOf()) => approvals.read(request),
    stored,
    questions,
    summariesRead,
    waits,
  };
}

const destructiveSummary = summary([
  ["bucket/assets", "Delete"],
  ["db/users", "Replace"],
  ["svc/api", "Update"],
  ["svc/web", "Create"],
]);

/** One ticket landed at `1`, approved under the destructive rule over the summary above, and brought in and not reached. */
const approvedCase: Case = {
  claims: claimsOf(build),
  declared: { success },
  landed: [landing(7, "1")],
  positions: new Map([[asTicketId(7), [position(true, true)]]]),
  summaries: { "x-plan": destructiveSummary },
  answers: { [`1>${success}`]: "NotAncestor", [`1>${asked}`]: "Ancestor" },
};

function answered(
  approved: readonly (readonly [number, string, string])[],
  excluded: readonly (readonly [number, string])[] = [],
  complete = true,
): ActionApprovalsRead {
  return {
    result: "Answered",
    answer: {
      commit: commitOf(asked),
      approved: approved.map(([ticket, subject, effect]) => ({
        ticket: asTicketId(ticket),
        subject,
        effect: effect as "Delete" | "Replace",
      })),
      excluded: excluded.map(([ticket, why]) => ({
        ticket: asTicketId(ticket),
        why: why as "AncestryUnknown",
      })),
      complete,
    },
  };
}

test("a commit that brought in a ticket the action has not reached answers that ticket's approved deletes and replaces alone, each with its ticket", async () => {
  const own = fixture(approvedCase);
  assert.deepEqual(
    await own.read(),
    answered([
      [7, "bucket/assets", "Delete"],
      [7, "db/users", "Replace"],
    ]),
  );
  assert.deepEqual(own.questions, [`1>${success}`, `1>${asked}`]);
  assert.deepEqual(own.summariesRead, ["x-plan"]);
});

test("a read is verified before anything is read, and one that does not verify is not found whatever it asks", async () => {
  for (const commit of [commitOf(asked), "not-a-commit"]) {
    const own = fixture({ ...approvedCase, claims: undefined });
    assert.deepEqual(await own.read(readOf({ commit })), {
      result: "NotFound",
    });
    assert.deepEqual(own.stored, [], commit);
    assert.deepEqual(own.questions, []);
  }
});

test("a reader is held to its claims: one named for another tenant, project or action is not found, and nothing is read", async () => {
  for (const claimed of [
    { ...build, tenant: "acme" },
    { ...build, project: "console" },
    { ...build, actions: ["build-api"] },
  ]) {
    const own = fixture({ ...approvedCase, claims: claimsOf(claimed) });
    assert.deepEqual(
      await own.read(),
      { result: "NotFound" },
      JSON.stringify(claimed),
    );
    assert.deepEqual(own.stored, []);
  }
});

test("an action no live binding declares is not found, and nothing past the declaration is read", async () => {
  const own = fixture({ ...approvedCase, declared: "Undeclared" });
  assert.deepEqual(await own.read(), { result: "NotFound" });
  assert.deepEqual(own.stored, [{ declared: [partition, "publish"] }]);
  assert.deepEqual(own.questions, []);
});

test("a verified read of a commit that is not a full lowercase object name is invalid, and nothing is read", async () => {
  for (const commit of [
    "E".repeat(40),
    "e".repeat(39),
    "e".repeat(41),
    "g".repeat(40),
    "",
  ]) {
    const own = fixture(approvedCase);
    assert.deepEqual(
      await own.read(readOf({ commit })),
      { result: "CommitInvalid" },
      commit,
    );
    assert.deepEqual(own.stored, []);
  }
  const sha256 = fixture({
    ...approvedCase,
    answers: {
      [`1>${success}`]: "NotAncestor",
      [`1>${"e".repeat(64)}`]: "Ancestor",
    },
  });
  const read = await sha256.read(readOf({ commit: "e".repeat(64) }));
  assert.equal(read.result, "Answered");
});

test("a store that could not be read is unavailable", async () => {
  const own = fixture({ ...approvedCase, declared: "Failing" });
  assert.deepEqual(await own.read(), { result: "Unavailable" });
});

test("a ticket the asked commit did not bring in is not weighed, and its summary is not read", async () => {
  const own = fixture({
    ...approvedCase,
    answers: { [`1>${success}`]: "NotAncestor", [`1>${asked}`]: "NotAncestor" },
  });
  assert.deepEqual(await own.read(), answered([]));
  assert.deepEqual(own.summariesRead, []);
});

test("a ticket the action's newest success has reached is not weighed, and whether the commit brought it in is not asked", async () => {
  const own = fixture({
    ...approvedCase,
    answers: { [`1>${success}`]: "Ancestor", [`1>${asked}`]: "Ancestor" },
  });
  assert.deepEqual(await own.read(), answered([]));
  assert.deepEqual(own.questions, [`1>${success}`]);
  assert.deepEqual(own.summariesRead, []);
});

test("an action never succeeded has reached nothing, so only whether the commit brought a ticket in is asked", async () => {
  const own = fixture({ ...approvedCase, declared: {} });
  assert.deepEqual(
    await own.read(),
    answered([
      [7, "bucket/assets", "Delete"],
      [7, "db/users", "Replace"],
    ]),
  );
  assert.deepEqual(own.questions, [`1>${asked}`]);
});

test("a ticket whose reach or bringing in is unknown is excluded whole, and its summary is not read", async () => {
  for (const answers of [
    { [`1>${success}`]: "Unknown", [`1>${asked}`]: "Ancestor" },
    { [`1>${success}`]: "NotAncestor", [`1>${asked}`]: "Unknown" },
  ] as const) {
    const own = fixture({ ...approvedCase, answers });
    assert.deepEqual(
      await own.read(),
      answered([], [[7, "AncestryUnknown"]]),
      JSON.stringify(answers),
    );
    assert.deepEqual(own.summariesRead, []);
  }
});

test("the positions asked of are those of the cycle each ticket landed through, and of the tickets weighed alone", async () => {
  const landed = [landing(9, "2", 4), landing(7, "1", 2)];
  const own = fixture({ ...approvedCase, landed });
  await own.read();
  assert.deepEqual(own.stored, [
    { declared: [partition, "publish"] },
    { landed: [partition, binding.repository, actionApprovalsTicketsMax + 1] },
    { positions: [partition, landed] },
  ]);
});

test("an approval under the workload's own rule approves nothing, and a ticket holding no approval under the destructive rule is neither asked about nor listed", async () => {
  for (const positions of [
    [position(true, false)],
    [position(false, true)],
    [],
  ]) {
    const own = fixture({
      ...approvedCase,
      positions: new Map([[asTicketId(7), positions]]),
    });
    assert.deepEqual(await own.read(), answered([]), JSON.stringify(positions));
    assert.deepEqual(own.questions, []);
    assert.deepEqual(own.summariesRead, []);
  }
});

test("a summary under the destructive rule reading no delete or replace approves nothing, and the ticket is not listed", async () => {
  const own = fixture({
    ...approvedCase,
    summaries: {
      "x-plan": summary([
        ["svc/api", "Update"],
        ["svc/web", "Create"],
      ]),
    },
  });
  assert.deepEqual(await own.read(), answered([]));
});

test("a subject and effect two positions of one ticket approve is listed once", async () => {
  const own = fixture({
    ...approvedCase,
    positions: new Map([
      [
        asTicketId(7),
        [position(true, true, "x-one"), position(true, true, "x-two")],
      ],
    ]),
    summaries: {
      "x-one": summary([["bucket/assets", "Delete"]]),
      "x-two": summary([
        ["bucket/assets", "Delete"],
        ["db/users", "Replace"],
      ]),
    },
  });
  assert.deepEqual(
    await own.read(),
    answered([
      [7, "bucket/assets", "Delete"],
      [7, "db/users", "Replace"],
    ]),
  );
});

test("a summary the destructive rule turns on that could not be read, or reads nothing, excludes the whole ticket and says why", async () => {
  for (const [second, summaries, why] of [
    [
      position(true, true, "x-two"),
      { "x-two": "Unavailable" },
      "SummaryUnavailable",
    ],
    [position(true, true, "Absent"), {}, "SummaryUnreadable"],
    [
      position(true, true, "x-two"),
      { "x-two": "{ not json" },
      "SummaryUnreadable",
    ],
    [
      position(false, true, "x-two"),
      { "x-two": destructiveSummary },
      "ApprovalUntied",
    ],
  ] as const) {
    const own = fixture({
      ...approvedCase,
      positions: new Map([[asTicketId(7), [position(true, true), second]]]),
      summaries: { "x-plan": destructiveSummary, ...summaries },
    });
    assert.deepEqual(await own.read(), answered([], [[7, why]]), why);
  }
});

test("a position under the workload's own rule beside an approved destructive one leaves the ticket's items standing", async () => {
  const own = fixture({
    ...approvedCase,
    positions: new Map([
      [
        asTicketId(7),
        [position(true, true), position(false, false, "x-other")],
      ],
    ]),
  });
  assert.deepEqual(
    await own.read(),
    answered([
      [7, "bucket/assets", "Delete"],
      [7, "db/users", "Replace"],
    ]),
  );
});

test("tickets are answered newest landing first, as the store lists them", async () => {
  const own = fixture({
    ...approvedCase,
    landed: [landing(9, "2"), landing(7, "1")],
    positions: new Map([
      [asTicketId(7), [position(true, true)]],
      [asTicketId(9), [position(true, true, "x-nine")]],
    ]),
    summaries: {
      "x-plan": summary([["old", "Delete"]]),
      "x-nine": summary([["new", "Replace"]]),
    },
    answers: {
      [`1>${success}`]: "NotAncestor",
      [`1>${asked}`]: "Ancestor",
      [`2>${success}`]: "NotAncestor",
      [`2>${asked}`]: "Ancestor",
    },
  });
  assert.deepEqual(
    await own.read(),
    answered([
      [9, "new", "Replace"],
      [7, "old", "Delete"],
    ]),
  );
});

test("a repository holding more landed tickets than a read weighs answers the newest it weighs and is not complete", async () => {
  const landed = Array.from(
    { length: actionApprovalsTicketsMax + 1 },
    (_, at) => landing(at + 1, "1"),
  );
  const own = fixture({ ...approvedCase, landed, positions: new Map() });
  assert.deepEqual(await own.read(), answered([], [], false));
  assert.deepEqual(own.stored.at(-1), {
    positions: [partition, landed.slice(0, actionApprovalsTicketsMax)],
  });
  const exactly = fixture({
    ...approvedCase,
    landed: landed.slice(0, actionApprovalsTicketsMax),
    positions: new Map(),
  });
  assert.deepEqual(await exactly.read(), answered([]));
});

test("a ticket whose items would take the answer past its count is left out, and the answer is not complete", async () => {
  const items = (prefix: string, count: number) =>
    summary(
      Array.from(
        { length: count },
        (_, at) => [`${prefix}/${String(at)}`, "Delete"] as const,
      ),
    );
  const own = fixture({
    ...approvedCase,
    landed: [landing(9, "2"), landing(7, "1")],
    positions: new Map([
      [asTicketId(9), [position(true, true, "x-nine")]],
      [asTicketId(7), [position(true, true)]],
    ]),
    summaries: {
      "x-nine": items("new", actionApprovalsItemsMax - 1),
      "x-plan": items("old", 2),
    },
    answers: {
      [`1>${success}`]: "NotAncestor",
      [`1>${asked}`]: "Ancestor",
      [`2>${success}`]: "NotAncestor",
      [`2>${asked}`]: "Ancestor",
    },
  });
  const read = await own.read();
  assert.ok(read.result === "Answered");
  assert.equal(read.answer.complete, false);
  assert.equal(read.answer.approved.length, actionApprovalsItemsMax - 1);
  assert.ok(
    read.answer.approved.every((item) => item.ticket === asTicketId(9)),
  );
});

test("one read puts as many questions as a ticket's reach may, and the tickets past them are unknown", async () => {
  const count = ticketActionReachAsksMax + 2;
  const landed = Array.from({ length: count }, (_, at) =>
    landing(at + 1, (at + 16).toString(16)),
  );
  const own = fixture({
    ...approvedCase,
    declared: {},
    landed,
    positions: new Map(
      landed.map((each) => [each.ticket, [position(true, true)]]),
    ),
    answers: Object.fromEntries(
      landed.map((each) => [`${nameOf(each.commit)}>${asked}`, "NotAncestor"]),
    ),
  });
  const read = await own.read();
  assert.equal(own.questions.length, ticketActionReachAsksMax);
  assert.deepEqual(
    read,
    answered(
      [],
      landed
        .slice(ticketActionReachAsksMax)
        .map((each) => [each.ticket, "AncestryUnknown"]),
    ),
  );
});

test("a read waits on its questions for a ticket's reach's stated time and no longer, and lets the wait go once it ends", async () => {
  const own = fixture({ ...approvedCase, answers: {} });
  const reading = own.read();
  await new Promise((resolve) => setImmediate(resolve));
  const [wait] = own.waits;
  assert.ok(wait !== undefined);
  assert.equal(wait.ms, ticketActionReachAnswerSecsMax * 1000);
  wait.pass();
  assert.deepEqual(await reading, answered([], [[7, "AncestryUnknown"]]));

  const ended = fixture(approvedCase);
  await ended.read();
  assert.equal(ended.waits[0]?.signal.aborted, true);
});

test("a read is verified as the one reporter named for the action, by that reporter's scheme, and a scheme that cannot verify a read verifies nobody", async () => {
  const askedOf: string[] = [];
  const readers = rosterActionReaders(named([flux, build]), {
    BearerSecret: {
      verifies: (file, headers) => {
        askedOf.push(file);
        return Promise.resolve(headers["authorization"] === "Bearer presented");
      },
    },
  });
  assert.deepEqual(await readers.verified(readOf()), claimsOf(build));
  assert.equal(
    await readers.verified(
      readOf({ headers: { authorization: "Bearer other" } }),
    ),
    undefined,
  );
  assert.equal(await readers.verified(readOf({ action: "rig" })), undefined);
  assert.equal(await readers.verified(readOf({ action: "deploy" })), undefined);
  assert.equal(
    await readers.verified(readOf({ project: "console" })),
    undefined,
  );
  assert.deepEqual(askedOf, [build.secretFile, build.secretFile]);

  const own = fixture({ ...approvedCase, readers });
  assert.equal((await own.read()).result, "Answered");
  const signed = fixture({ ...approvedCase, readers });
  assert.deepEqual(await signed.read(readOf({ action: "rig" })), {
    result: "NotFound",
  });
  assert.deepEqual(signed.stored, []);
});
