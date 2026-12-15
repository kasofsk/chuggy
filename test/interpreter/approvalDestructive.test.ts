/**
 * An approval's destructive rule: which catalogs may state one, which rule is
 * in force for each change summary, and that an answer and a read are both
 * held to that rule, a store outage leaving it unknown rather than refused.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { configurationOverridesSchema } from "../../src/contract/configurationOverrides.ts";
import { workloadConfigurationReadiness } from "../../src/contract/workloadConfiguration.ts";
import { submissionResponse } from "../../src/adapters/http/outcomes.ts";
import type { EvaluationApprovalChangesAt } from "../../src/interpreter/evaluationApprovalChanges.ts";
import {
  evaluationApprovalRule,
  type EvaluationApprovalRule,
} from "../../src/interpreter/evaluationApprovalRule.ts";
import type {
  HandoffContentPort,
  HandoffRead,
} from "../../src/interpreter/finalizerPreparation.ts";
import type { NativeActionAsked } from "../../src/interpreter/nativeActionAnswer.ts";
import {
  nativeWeb,
  type NativeReadStore,
  type TicketNativeActionAsked,
} from "../../src/interpreter/nativeWeb.ts";
import {
  asIdempotencyKey,
  asOperationId,
} from "../../src/interpreter/operationInbox.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import type { NativeActionResolution } from "../../src/interpreter/projectCommand.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  asArtifactDigest,
  asArtifactPath,
} from "../../src/interpreter/resultManifest.ts";
import {
  asAttemptId,
  asExecutionId,
} from "../../src/interpreter/schedulerIdentity.ts";
import { catalogNamedWorkloadTask } from "../../src/interpreter/workloadTask.ts";
import { memoryProjectAccess } from "../postgres/projectAccessMemory.ts";
import { unaskedNativeWebPorts } from "./nativeWebFixtures.ts";

const partition = { tenant: asTenantId("acme"), project: asProjectId("atlas") };
const developer = asPrincipal("developer");
const admin = asPrincipal("admin");
const changesPath = "plan/changes.json";

/** A catalog whose approval, with `approval`'s fields beside its runner, signs off on what `planner` hands back. */
function catalogOf(approval: object): unknown {
  const planner = {
    runner: "Commands",
    commands: ["./plan.sh"],
    handoffs: ["plan/plan.txt", changesPath],
  };
  const mode = { type: "SingleAgent", agent: "Claude", arguments: [] };
  return {
    version: 2,
    image: "worker:v2",
    defaults: { work: "build", evaluation: "gated" },
    workloads: {
      approval: { runner: "Approval", ...approval },
      planner,
      build: {
        runner: "Agent",
        prompt: { text: "Build it." },
        worker: { mode, setup: [], files: [] },
      },
    },
    plans: {
      gated: [
        { name: "plan", evaluators: ["planner"] },
        { name: "sign-off", evaluators: ["approval"] },
      ],
    },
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

const showsSummary = {
  evaluator: "planner",
  document: "plan/plan.txt",
  changes: changesPath,
};

const faultOf = (value: unknown) => {
  const readiness = workloadConfigurationReadiness(value);
  return readiness.readiness === "Ready" ? "Ready" : readiness.fault;
};

test("a catalog is ready with a destructive rule over a named change summary, and not ready where its approval names none", () => {
  const destructive = { approvers: "Admin" };
  assert.equal(
    faultOf(catalogOf({ shows: showsSummary, destructive })),
    "Ready",
  );
  assert.equal(
    faultOf(
      catalogOf({
        shows: { evaluator: "planner", document: "plan/plan.txt" },
        destructive,
      }),
    ),
    "ApprovalDestructiveUnsummarized",
  );
  assert.equal(
    faultOf(catalogOf({ destructive })),
    "ApprovalDestructiveUnsummarized",
  );
});

test("a ticket's override of approvers leaves the destructive approvers as the catalog holds them, and an override naming destructive is refused", () => {
  const catalog = catalogOf({
    approvers: "Developer",
    shows: showsSummary,
    destructive: { approvers: "Admin" },
  });
  const task = catalogNamedWorkloadTask(
    catalog,
    { workloads: { approval: { approvers: ["5:someone"] } } },
    undefined,
    { taskKind: "Evaluation", stage: 1, evaluator: 1 },
  );
  assert.deepEqual(task?.workload, {
    runner: "Approval",
    approvers: ["5:someone"],
    shows: showsSummary,
    destructive: { approvers: "Admin" },
  });
  assert.equal(
    configurationOverridesSchema.safeParse({
      workloads: { approval: { destructive: { approvers: "Developer" } } },
    }).success,
    false,
  );
});

const read = (effects: readonly string[]) => ({
  read: "Read" as const,
  changes: effects.map((effect, index) => ({
    subject: `subject.${String(index)}`,
    effect: effect as "Create",
  })),
  counts: { Create: 0, Update: 0, Delete: 0, Replace: 0 },
});

test("the rule in force is the destructive one for a destructive, absent or unreadable summary, the workload's own otherwise, and unknown in an outage", () => {
  const ruled = (
    changes: Parameters<typeof evaluationApprovalRule>[0]["changes"],
  ) =>
    evaluationApprovalRule({
      approvers: "Developer",
      destructive: { approvers: "Admin" },
      changes,
    });
  const cases: readonly (readonly [
    Parameters<typeof evaluationApprovalRule>[0]["changes"],
    EvaluationApprovalRule,
  ])[] = [
    [
      read(["Create", "Delete"]),
      {
        inForce: "Destructive",
        because: "SummaryDestructive",
        approvers: "Admin",
      },
    ],
    [
      read(["Replace"]),
      {
        inForce: "Destructive",
        because: "SummaryDestructive",
        approvers: "Admin",
      },
    ],
    [
      read(["Create", "Update"]),
      {
        inForce: "Workload",
        because: "SummaryNotDestructive",
        approvers: "Developer",
      },
    ],
    [
      read([]),
      {
        inForce: "Workload",
        because: "SummaryNotDestructive",
        approvers: "Developer",
      },
    ],
    [
      { read: "Absent" },
      { inForce: "Destructive", because: "SummaryAbsent", approvers: "Admin" },
    ],
    [
      { read: "Unreadable", rule: "NotJson" },
      {
        inForce: "Destructive",
        because: "SummaryUnreadable",
        approvers: "Admin",
      },
    ],
    [
      { read: "Unavailable" },
      { inForce: "Unknown", because: "SummaryUnavailable" },
    ],
  ];
  for (const [changes, rule] of cases)
    assert.deepEqual(ruled(changes), rule, JSON.stringify(changes));
});

test("a workload with no destructive rule is answered under its own approvers whatever its summary says", () => {
  for (const changes of [
    read(["Delete"]),
    { read: "Absent" } as const,
    { read: "Unreadable", rule: "NotJson" } as const,
    { read: "Unavailable" } as const,
    undefined,
  ])
    assert.deepEqual(
      evaluationApprovalRule({
        approvers: "Developer",
        ...(changes === undefined ? {} : { changes }),
      }),
      {
        inForce: "Workload",
        because: "NoDestructiveRule",
        approvers: "Developer",
      },
    );
});

const encoder = new TextEncoder();

/** A summary of one change of each of `effects`. */
const summaryOf = (effects: readonly string[]) =>
  encoder.encode(
    JSON.stringify({
      version: 1,
      changes: effects.map((effect, index) => ({
        subject: `subject.${String(index)}`,
        effect,
      })),
    }),
  );

const at = (bytes: number): EvaluationApprovalChangesAt => ({
  at: "Artifact",
  artifact: {
    execution: asExecutionId("x-plan"),
    attempt: asAttemptId("x-plan-attempt"),
    path: asArtifactPath(changesPath),
    digest: asArtifactDigest("a".repeat(64)),
    bytes,
  },
});

/** A store answering `answer` to every read. */
const store = (answer: HandoffRead): HandoffContentPort => ({
  readHandoff: () => Promise.resolve(answer),
});

/** A store holding `content` wherever it is asked. */
const holding = (content: Uint8Array): HandoffContentPort => ({
  readHandoff: (request) =>
    Promise.resolve({
      read: "Files",
      files: request.artifacts.map((each) => ({ path: each.path, content })),
    }),
});

const shown = {
  shown: "Document",
  execution: asExecutionId("x-plan"),
  ordinal: 1,
  bytes: 10,
  output: "plan",
} as const;

/** The approval under test: Developer approves, Admin where the change is destructive, its summary at `changesAt`. */
const asked = (changesAt: EvaluationApprovalChangesAt) =>
  ({
    kind: "EvaluationApproval",
    approvers: "Developer",
    destructive: { approvers: "Admin" },
    shown,
    changesAt,
  }) as const satisfies NativeActionAsked;

/** That approval as a ticket's open action, listed by the store. */
function listedOf(approval: ReturnType<typeof asked>): TicketNativeActionAsked {
  const { destructive, changesAt } = approval;
  return {
    action: "action-1",
    kind: "EvaluationApproval",
    authorizingSequence: 3,
    admits: ["Approve", "Reject"],
    approval: {
      execution: asExecutionId("x-approval"),
      workCycle: 1,
      stage: 2,
      generation: 1,
      evaluator: 1,
      approvers: approval.approvers,
      destructive,
      shown,
      changesAt,
    },
  };
}

const [unaskedReads, unaskedInbox, authoring, notifications, backlog] =
  unaskedNativeWebPorts;

/** Developer and admin both granted on the project. */
function deskAccess() {
  const access = memoryProjectAccess();
  access.grant({
    partition,
    principal: developer,
    access: new Set(["Read", "Mutate"]),
  });
  access.grant({
    partition,
    principal: admin,
    access: new Set(["Read", "Mutate", "Administer"]),
  });
  return access;
}

/** The web over one approval, drawing its summary from `handoffs`, with what the mailbox was offered. */
function deskWeb(
  approval: ReturnType<typeof asked>,
  handoffs: HandoffContentPort,
) {
  const reads: NativeReadStore = {
    ...unaskedReads,
    nativeActionAsked: () => Promise.resolve(approval),
    ticketNativeActions: () => Promise.resolve([listedOf(approval)]),
  };
  const offered: string[] = [];
  const web = nativeWeb(
    deskAccess(),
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
  return { web, offered };
}

/** Submitting and reading the one approval as a given caller. */
function desk(
  approval: ReturnType<typeof asked>,
  handoffs: HandoffContentPort,
) {
  const { web, offered } = deskWeb(approval, handoffs);
  const submit = (
    principal: typeof developer,
    resolution: NativeActionResolution,
  ) =>
    web.submit(principal, {
      partition,
      operation: asOperationId("operation-1"),
      key: asIdempotencyKey("key-1"),
      command: {
        version: 1,
        command: "ResolveNativeAction",
        action: "action-1",
        authorizingSeq: 3,
        resolution,
        ...(resolution === "Reject" ? { feedback: "no" } : {}),
      },
    });
  const readAs = async (principal: typeof developer) => {
    const actions = await web.ticketNativeActions(
      principal,
      partition,
      7 as never,
    );
    const [action] = actions ?? [];
    if (action === undefined) throw new Error("the action was not read");
    return { rule: action.approval?.rule, answerable: action.answerable };
  };
  return { submit, readAs, offered };
}

const refused = (code: string) => ({ result: "AnswerRefused", code });

test("with a destructive summary, Approve by a developer who is not an admin is refused and by an admin is accepted", async () => {
  const summary = summaryOf(["Create", "Delete"]);
  const { submit, readAs, offered } = desk(
    asked(at(summary.byteLength)),
    holding(summary),
  );
  assert.deepEqual(
    await submit(developer, "Approve"),
    refused("NotAnApprover"),
  );
  assert.deepEqual(await submit(developer, "Reject"), refused("NotAnApprover"));
  assert.notEqual((await submit(admin, "Approve")).result, "AnswerRefused");
  assert.deepEqual(offered, [admin]);
  const rule = {
    inForce: "Destructive",
    because: "SummaryDestructive",
    approvers: "Admin",
  };
  assert.deepEqual(await readAs(developer), { rule, answerable: false });
  assert.deepEqual(await readAs(admin), { rule, answerable: true });
});

test("with a summary of only creates and updates the workload's own approvers decide", async () => {
  const summary = summaryOf(["Create", "Update"]);
  const { submit, readAs, offered } = desk(
    asked(at(summary.byteLength)),
    holding(summary),
  );
  assert.notEqual((await submit(developer, "Approve")).result, "AnswerRefused");
  assert.deepEqual(offered, [developer]);
  assert.deepEqual(await readAs(developer), {
    rule: {
      inForce: "Workload",
      because: "SummaryNotDestructive",
      approvers: "Developer",
    },
    answerable: true,
  });
});

test("with an absent or unreadable summary under a destructive rule, Approve is refused for an admin too, and Reject is accepted from an admin and refused from a developer", async () => {
  for (const [changesAt, handoffs, because] of [
    [{ at: "Absent" }, holding(summaryOf([])), "SummaryAbsent"],
    [at(4), holding(encoder.encode("nope")), "SummaryUnreadable"],
  ] as const) {
    const { submit, readAs, offered } = desk(asked(changesAt), handoffs);
    assert.deepEqual(
      await submit(admin, "Approve"),
      refused("ChangesUnclassified"),
    );
    assert.deepEqual(
      await submit(developer, "Reject"),
      refused("NotAnApprover"),
    );
    assert.notEqual((await submit(admin, "Reject")).result, "AnswerRefused");
    assert.deepEqual(offered, [admin]);
    assert.deepEqual(await readAs(admin), {
      rule: { inForce: "Destructive", because, approvers: "Admin" },
      answerable: true,
    });
  }
});

test("a store outage under a destructive rule answers Approve and Reject alike 503, and nobody reads as answerable", async () => {
  const { submit, readAs, offered } = desk(
    asked(at(10)),
    store({ read: "Unavailable", retryAfterSeconds: 30 }),
  );
  for (const resolution of ["Approve", "Reject"] as const) {
    const result = await submit(admin, resolution);
    assert.deepEqual(result, { result: "ApprovalRuleUnavailable" });
    assert.equal(submissionResponse(partition, result).status, 503);
  }
  assert.deepEqual(offered, []);
  assert.deepEqual(await readAs(admin), {
    rule: { inForce: "Unknown", because: "SummaryUnavailable" },
    answerable: false,
  });
});
