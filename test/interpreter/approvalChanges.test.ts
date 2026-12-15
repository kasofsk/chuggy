/**
 * An approval's change summary: which catalogs may name one, which run's
 * handoff it is, how its bytes are drawn and answered, and that every read of
 * an approval answers it without disturbing the rest of that read.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { changeSummaryBytesMax } from "../../src/contract/changeSummary.ts";
import { workloadConfigurationReadiness } from "../../src/contract/workloadConfiguration.ts";
import {
  evaluationApprovalChanges,
  type EvaluationApprovalChangesAt,
} from "../../src/interpreter/evaluationApprovalChanges.ts";
import {
  evaluationApprovalChangesAt,
  evaluationApprovalShown,
  type EvaluationApprovalShownRun,
  type EvaluationApprovalShows,
} from "../../src/interpreter/evaluationApprovalShown.ts";
import type {
  HandoffArtifact,
  HandoffContentPort,
  HandoffRead,
  HandoffRequest,
} from "../../src/interpreter/finalizerPreparation.ts";
import type { NativeActionAsked } from "../../src/interpreter/nativeActionAnswer.ts";
import {
  nativeWeb,
  type EvaluationApprovalAsked,
  type NativeReadStore,
  type TicketNativeActionAsked,
} from "../../src/interpreter/nativeWeb.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import { projectInbox } from "../../src/interpreter/projectInbox.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  asArtifactDigest,
  asArtifactPath,
} from "../../src/interpreter/resultManifest.ts";
import {
  asAttemptId,
  asExecutionId,
} from "../../src/interpreter/schedulerIdentity.ts";
import {
  asIdempotencyKey,
  asOperationId,
} from "../../src/interpreter/operationInbox.ts";
import { memoryProjectAccess } from "../postgres/projectAccessMemory.ts";
import { unaskedNativeWebPorts } from "./nativeWebFixtures.ts";

const partition = { tenant: asTenantId("acme"), project: asProjectId("atlas") };
const approver = asPrincipal("approver");
const changesPath = "plan/changes.json";

const encoder = new TextEncoder();

/** A catalog whose approval shows the plan its `planner` evaluator hands back, and names `changes` as its summary. */
function catalogNaming(changes: string, handoffs: readonly string[]): unknown {
  return {
    version: 2,
    image: "worker:v2",
    workloads: {
      build: {
        runner: "Agent",
        prompt: { text: "Build it." },
        worker: {
          mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
          setup: [],
          files: [],
        },
      },
      planner: { runner: "Commands", commands: ["./plan.sh"], handoffs },
      approval: {
        runner: "Approval",
        shows: { evaluator: "planner", document: "plan/plan.txt", changes },
      },
    },
    plans: {
      gated: [
        { name: "plan", evaluators: ["planner"] },
        { name: "sign-off", evaluators: ["approval"] },
      ],
    },
    defaults: { work: "build", evaluation: "gated" },
    outputs: [
      {
        name: "plan",
        path: "plan/plan.txt",
        mediaType: "text/plain",
        renderer: "Text",
      },
    ],
  };
}

const faultOf = (value: unknown) => {
  const readiness = workloadConfigurationReadiness(value);
  return readiness.readiness === "Ready" ? "Ready" : readiness.fault;
};

test("an approval may name a change summary its shown evaluator hands back, with no output declared at it", () => {
  assert.equal(
    faultOf(catalogNaming(changesPath, ["plan/plan.txt", changesPath])),
    "Ready",
  );
});

test("a catalog is not ready where an approval names a change summary its shown evaluator does not hand back", () => {
  assert.equal(
    faultOf(catalogNaming("plan/other.json", ["plan/plan.txt", changesPath])),
    "ApprovalShowsUnhanded",
  );
});

/** The summary's handoff, recorded at `bytes`. */
function artifact(bytes: number, execution = "x-plan"): HandoffArtifact {
  return {
    execution: asExecutionId(execution),
    attempt: asAttemptId(`${execution}-attempt`),
    path: asArtifactPath(changesPath),
    digest: asArtifactDigest("a".repeat(64)),
    bytes,
  };
}

/** A store answering `answer` to every read and keeping what it was asked. */
function store(answer: (request: HandoffRequest) => HandoffRead) {
  const asked: HandoffRequest[] = [];
  const port: HandoffContentPort = {
    readHandoff: (request) => {
      asked.push(request);
      return Promise.resolve(answer(request));
    },
  };
  return { port, asked };
}

/** A store answering `content` at whatever it is asked for. */
function holding(content: Uint8Array) {
  return store((request) => ({
    read: "Files",
    files: request.artifacts.map((each) => ({ path: each.path, content })),
  }));
}

const unavailable = () =>
  store(() => ({ read: "Unavailable", retryAfterSeconds: 30 }));

const document = encoder.encode(
  JSON.stringify({
    version: 1,
    changes: [
      { subject: "network.main", effect: "Update" },
      { subject: "bucket.logs", effect: "Delete" },
      { subject: "queue.jobs", effect: "Create" },
      { subject: "database.primary", effect: "Replace" },
      { subject: "queue.dead", effect: "Create" },
    ],
  }),
);

const at = (bytes = document.byteLength): EvaluationApprovalChangesAt => ({
  at: "Artifact",
  artifact: artifact(bytes),
});

test("a read summary answers its destructive changes first and then the rest, each in document order, with the count of each effect", async () => {
  const { port, asked } = holding(document);
  assert.deepEqual(await evaluationApprovalChanges(port, partition, at()), {
    read: "Read",
    changes: [
      { subject: "bucket.logs", effect: "Delete" },
      { subject: "database.primary", effect: "Replace" },
      { subject: "network.main", effect: "Update" },
      { subject: "queue.jobs", effect: "Create" },
      { subject: "queue.dead", effect: "Create" },
    ],
    counts: { Create: 2, Update: 1, Delete: 1, Replace: 1 },
  });
  assert.deepEqual(asked, [
    { partition, artifacts: [artifact(document.byteLength)] },
  ]);
});

test("an artifact recorded larger than the bound is Unreadable and never drawn", async () => {
  const { port, asked } = holding(document);
  assert.deepEqual(
    await evaluationApprovalChanges(
      port,
      partition,
      at(changeSummaryBytesMax + 1),
    ),
    { read: "Unreadable", rule: "BytesOverBound" },
  );
  assert.deepEqual(asked, []);
});

test("a summary the reader refuses is Unreadable with the rule it failed", async () => {
  for (const [changes, rule] of [
    [[{ subject: "a", effect: "Destroy" }], "EffectUnknown"],
    [[{ subject: "a", effect: "Create", note: "" }], "KeyUnknown"],
    [
      [
        { subject: "a", effect: "Create" },
        { subject: "a", effect: "Create" },
      ],
      "ChangeRepeated",
    ],
    [[{ subject: "a\u0007", effect: "Create" }], "SubjectInvalid"],
  ] as const) {
    const { port } = holding(
      encoder.encode(JSON.stringify({ version: 1, changes })),
    );
    assert.deepEqual(await evaluationApprovalChanges(port, partition, at()), {
      read: "Unreadable",
      rule,
    });
  }
});

test("a store that could not be asked answers Unavailable, and bytes that do not verify answer ContentUnverified", async () => {
  assert.deepEqual(
    await evaluationApprovalChanges(unavailable().port, partition, at()),
    { read: "Unavailable" },
  );
  const rejecting = store(() => ({
    read: "Rejected",
    failure: "DigestMismatch",
    at: { role: "Handoff", index: 0 },
  }));
  assert.deepEqual(
    await evaluationApprovalChanges(rejecting.port, partition, at()),
    { read: "Unreadable", rule: "ContentUnverified" },
  );
});

test("an absent summary is answered Absent and draws nothing", async () => {
  const { port, asked } = holding(document);
  assert.deepEqual(
    await evaluationApprovalChanges(port, partition, { at: "Absent" }),
    { read: "Absent" },
  );
  assert.deepEqual(asked, []);
});

const shows: EvaluationApprovalShows = {
  workCycle: 1,
  stage: 3,
  positions: [
    { stage: 1, evaluator: 1 },
    { stage: 2, evaluator: 1 },
  ],
};

/** A run of the shown evaluator at `stage`, holding the summary where `holds` says. */
function run(
  stage: number,
  execution: string,
  passed = true,
  holds = true,
): EvaluationApprovalShownRun {
  const ran = {
    execution: asExecutionId(execution),
    workCycle: 1,
    stage,
    generation: 1,
    evaluator: 1,
    passed,
    document: { ordinal: 1, bytes: 10, output: "plan" },
  };
  return holds ? { ...ran, changes: artifact(100, execution) } : ran;
}

test("the summary is the one the run an approval shows its document from holds", () => {
  const runs = [run(1, "x-early"), run(2, "x-late")];
  const shown = evaluationApprovalShown(shows, runs);
  assert.equal(shown.shown === "Document" && shown.execution, "x-late");
  assert.deepEqual(evaluationApprovalChangesAt(shows, runs), {
    at: "Artifact",
    artifact: artifact(100, "x-late"),
  });
});

test("a summary is Absent where the shown run did not pass, did not run, or holds none, and an older run is not read instead", () => {
  assert.deepEqual(
    evaluationApprovalChangesAt(shows, [
      run(1, "x-early"),
      run(2, "x-late", false),
    ]),
    { at: "Absent" },
  );
  assert.deepEqual(evaluationApprovalChangesAt(shows, []), { at: "Absent" });
  assert.deepEqual(
    evaluationApprovalChangesAt(shows, [run(2, "x-late", true, false)]),
    {
      at: "Absent",
    },
  );
});

const shownDocument = {
  shown: "Document",
  execution: asExecutionId("x-plan"),
  ordinal: 1,
  bytes: 10,
  output: "plan",
} as const;

const approval: EvaluationApprovalAsked = {
  execution: asExecutionId("x-approval"),
  workCycle: 1,
  stage: 3,
  generation: 1,
  evaluator: 1,
  approvers: [approver],
  shown: shownDocument,
};

/** The rule an approval with no destructive rule is read under, whatever its summary says. */
const ownRule = {
  inForce: "Workload",
  because: "NoDestructiveRule",
  approvers: [approver],
} as const;

/** One open approval as the store reads it, locating its summary at `changesAt` where given. */
function action(
  changesAt?: EvaluationApprovalChangesAt,
): TicketNativeActionAsked {
  return {
    action: "action-1",
    kind: "EvaluationApproval",
    authorizingSequence: 3,
    admits: ["Approve", "Reject"],
    approval: {
      ...approval,
      ...(changesAt === undefined ? {} : { changesAt }),
    },
  };
}

const [unaskedReads, unaskedInbox, authoring, notifications, backlog] =
  unaskedNativeWebPorts;

/** The web over `actions`, drawing summaries from `handoffs`. */
function web(
  actions: readonly TicketNativeActionAsked[],
  handoffs: HandoffContentPort,
  asked?: NativeActionAsked,
) {
  const access = memoryProjectAccess();
  access.grant({ partition, principal: approver, access: new Set(["Read"]) });
  const reads: NativeReadStore = {
    ...unaskedReads,
    ticketNativeActions: () => Promise.resolve(actions),
    nativeActions: () =>
      Promise.resolve({
        actions: actions.map((each) => ({ ...each, ticket: 7 as never })),
      }),
    nativeActionAsked: () => Promise.resolve(asked),
  };
  const offered: string[] = [];
  const served = nativeWeb(
    access,
    reads,
    {
      ...unaskedInbox,
      accept: (request) => {
        offered.push(request.authority.subject);
        return Promise.resolve({ accepted: "InvalidCommand" });
      },
    },
    authoring,
    notifications,
    backlog,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    handoffs,
  );
  return { served, access, offered };
}

test("a store outage answers the summary Unavailable and leaves the rest of a ticket's and a project's reads of the approval as they were", async () => {
  const { served } = web([action(at())], unavailable().port);
  const ticket = await served.ticketNativeActions(
    approver,
    partition,
    7 as never,
  );
  assert.deepEqual(ticket, [
    {
      ...action(),
      approval: {
        ...approval,
        changes: { read: "Unavailable" },
        rule: ownRule,
      },
      answerable: true,
    },
  ]);
  const project = await served.nativeActions(approver, partition, {
    limit: 10,
  });
  assert.equal(project.result, "Authorized");
  if (project.result !== "Authorized") return;
  assert.deepEqual(project.value.actions[0]?.approval, {
    ...approval,
    changes: { read: "Unavailable" },
    rule: ownRule,
  });
});

test("an approval naming no summary reads as before under its own approvers and draws no artifact", async () => {
  const { port, asked } = holding(document);
  const { served } = web([action()], port);
  assert.deepEqual(
    await served.ticketNativeActions(approver, partition, 7 as never),
    [
      {
        ...action(),
        approval: { ...approval, rule: ownRule },
        answerable: true,
      },
    ],
  );
  const project = await served.nativeActions(approver, partition, {
    limit: 10,
  });
  assert.equal(project.result, "Authorized");
  if (project.result !== "Authorized") return;
  assert.deepEqual(project.value.actions[0]?.approval, {
    ...approval,
    rule: ownRule,
  });
  assert.deepEqual(asked, []);
});

test("judging an answer reads the approval's summary, and a store outage does not stop an Approve the document allows", async () => {
  const outage = unavailable();
  const { served, offered } = web([], outage.port, {
    kind: "EvaluationApproval",
    approvers: [approver],
    shown: shownDocument,
    changesAt: at(),
  });
  const result = await served.submit(approver, {
    partition,
    operation: asOperationId("operation-1"),
    key: asIdempotencyKey("key-1"),
    command: {
      version: 1,
      command: "ResolveNativeAction",
      action: "action-1",
      authorizingSeq: 3,
      resolution: "Approve",
    },
  });
  assert.notEqual(result.result, "AnswerRefused");
  assert.deepEqual(offered, [approver]);
  assert.equal(outage.asked.length, 1);
});

/** The inbox over one ticket holding one approval locating its summary, drawing it from `handoffs`. */
function inboxOver(handoffs: HandoffContentPort) {
  const access = memoryProjectAccess();
  access.grant({ partition, principal: approver, access: new Set(["Read"]) });
  return projectInbox(access, {
    store: {
      inbox: () =>
        Promise.resolve({
          count: 1,
          tickets: [{ ticket: 7, sequence: 1 }] as never,
          actions: [{ ...action(at()), ticket: 7 as never }],
        }),
    },
    operationalReads: { ticketLatestExecutions: () => Promise.resolve([]) },
    handoffs,
  });
}

/** The approvals the inbox answers. */
async function inboxApprovals(handoffs: HandoffContentPort) {
  const page = await inboxOver(handoffs).read(approver, partition, {
    limit: 1,
  });
  if (page.result !== "Authorized") throw new Error("the inbox was refused");
  return page.value.entries.flatMap((entry) =>
    entry.actions.map((each) => each.approval),
  );
}

test("the inbox answers each approval's summary, and a store outage leaves the rest of its read as it was", async () => {
  const read = await inboxApprovals(holding(document).port);
  assert.equal(read.length, 1);
  assert.equal(read[0]?.changes?.read, "Read");
  assert.deepEqual(await inboxApprovals(unavailable().port), [
    { ...approval, changes: { read: "Unavailable" }, rule: ownRule },
  ]);
});
