/**
 * An approval that shows a document an earlier evaluator handed back: which
 * catalogs are ready to run one, which run of that evaluator a read shows, and
 * when an answer may approve it.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { configurationOverridesSchema } from "../../src/contract/configurationOverrides.ts";
import {
  selectedCatalogEntries,
  selectedEvaluatorPositionsBefore,
  workloadConfigurationReadiness,
} from "../../src/contract/workloadConfiguration.ts";
import {
  canonicalConfigurationOf,
  ticketConfigurationReadiness,
} from "../../src/interpreter/authoring.ts";
import {
  evaluationApprovalShown,
  evaluationApprovalShownApprovable,
  type EvaluationApprovalShownRun,
  type EvaluationApprovalShows,
} from "../../src/interpreter/evaluationApprovalShown.ts";
import { asRepositoryId } from "../../src/interpreter/finalizer.ts";
import { nativeActionShownRefusal } from "../../src/interpreter/nativeActionAnswer.ts";
import { outputPreviewBytesMax } from "../../src/interpreter/operationsView.ts";
import { asExecutionId } from "../../src/interpreter/schedulerIdentity.ts";

const planPath = "plan/plan.txt";

/** A catalog whose approval shows the plan its `terraform` evaluator hands back, one stage after it runs. */
const catalog = {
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
    terraform: {
      runner: "Commands",
      commands: ["terraform plan -no-color > plan/plan.txt"],
      handoffs: [planPath, "plan/summary.json"],
    },
    lint: { runner: "Commands", commands: ["npm run lint"] },
    approval: {
      runner: "Approval",
      instructions: "Read the plan.",
      shows: { evaluator: "terraform", document: planPath },
    },
  },
  plans: {
    gated: [
      { name: "plan", evaluators: ["lint", "terraform"] },
      { name: "sign-off", evaluators: ["approval"] },
    ],
  },
  defaults: { work: "build", evaluation: "gated" },
  outputs: [
    {
      name: "terraform-plan",
      path: planPath,
      mediaType: "text/plain",
      renderer: "Text",
    },
  ],
};

/** `catalog` with `change` applied to a copy of it. */
function catalogWith(change: (copy: typeof catalog) => void): unknown {
  const copy = structuredClone(catalog);
  change(copy);
  return copy;
}

const faultOf = (value: unknown) => {
  const readiness = workloadConfigurationReadiness(value);
  return readiness.readiness === "Ready" ? "Ready" : readiness.fault;
};

test("a catalog whose approval shows a declared output an earlier stage's evaluator hands back is ready", () => {
  assert.equal(faultOf(catalog), "Ready");
});

test("a catalog is not ready where an approval shows an evaluator no earlier stage of its plan runs", () => {
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.plans.gated = [
          { name: "sign-off", evaluators: ["approval", "terraform"] },
        ];
      }),
    ),
    "ApprovalShowsUnhanded",
  );
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.plans.gated = [
          { name: "sign-off", evaluators: ["approval"] },
          { name: "plan", evaluators: ["terraform"] },
        ];
      }),
    ),
    "ApprovalShowsUnhanded",
  );
});

test("a catalog is not ready where an approval shows a document its evaluator does not hand back", () => {
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.workloads.approval.shows.document = "plan/other.txt";
        copy.outputs.push({
          name: "other",
          path: "plan/other.txt",
          mediaType: "text/plain",
          renderer: "Text",
        });
      }),
    ),
    "ApprovalShowsUnhanded",
  );
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.workloads.approval.shows.evaluator = "lint";
      }),
    ),
    "ApprovalShowsUnhanded",
  );
});

test("a catalog is not ready where an approval shows a document no output it declares is at", () => {
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.workloads.approval.shows.document = "plan/summary.json";
      }),
    ),
    "ApprovalShowsUnhanded",
  );
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.outputs = [];
      }),
    ),
    "ApprovalShowsUnhanded",
  );
});

test("a catalog is not ready where an approval shows an OnChange evaluator, whose carried verdict hands nothing back", () => {
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        Object.assign(copy.workloads.terraform, { reevaluate: "OnChange" });
      }),
    ),
    "ApprovalShowsUnhanded",
  );
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        Object.assign(copy.workloads.terraform, { reevaluate: "Always" });
      }),
    ),
    "Ready",
  );
});

test("a release judges the catalog with its ticket's overrides, so an override making the shown evaluator OnChange is not ready", () => {
  const brief = { checks: [], repository: asRepositoryId("repository-one") };
  const readiness = ticketConfigurationReadiness(
    canonicalConfigurationOf(catalog),
    brief,
    { workloads: { terraform: { reevaluate: "OnChange" } } },
    undefined,
  );
  assert.equal(readiness.readiness, "Incomplete");
});

test("an approval no plan runs is not judged for what it shows", () => {
  assert.equal(
    faultOf(
      catalogWith((copy) => {
        copy.workloads.approval.shows.document = "plan/absent.txt";
        copy.plans.gated = [{ name: "plan", evaluators: ["terraform"] }];
      }),
    ),
    "Ready",
  );
});

test("a release judges the catalog with its ticket's overrides, so a plan override running the approval first is not ready", () => {
  const brief = { checks: [], repository: asRepositoryId("repository-one") };
  const configuration = canonicalConfigurationOf(catalog);
  assert.equal(
    ticketConfigurationReadiness(configuration, brief, undefined, undefined)
      .readiness,
    "Ready",
  );
  const readiness = ticketConfigurationReadiness(
    configuration,
    brief,
    {
      plans: {
        gated: [
          { name: "sign-off", evaluators: ["approval"] },
          { name: "plan", evaluators: ["terraform"] },
        ],
      },
    },
    undefined,
  );
  assert.equal(readiness.readiness, "Incomplete");
});

test("an override naming shows is refused, so a ticket cannot change what its approval shows", () => {
  assert.ok(
    !configurationOverridesSchema.safeParse({
      workloads: {
        approval: { shows: { evaluator: "terraform", document: planPath } },
      },
    }).success,
  );
  assert.ok(
    configurationOverridesSchema.safeParse({
      workloads: { approval: { instructions: "Read it twice." } },
    }).success,
  );
});

test("the positions an approval looks in are where its plan runs the evaluator before the approval's stage", () => {
  const readiness = workloadConfigurationReadiness(
    catalogWith((copy) => {
      copy.plans.gated = [
        { name: "plan", evaluators: ["lint", "terraform"] },
        { name: "again", evaluators: ["terraform"] },
        { name: "sign-off", evaluators: ["approval", "terraform"] },
      ];
    }),
  );
  assert.ok(readiness.readiness === "Ready");
  const selected = selectedCatalogEntries(readiness.configuration, undefined);
  assert.ok(selected.selected === "Selected");
  assert.deepEqual(
    selectedEvaluatorPositionsBefore(selected.value, "terraform", 3),
    [
      { stage: 1, evaluator: 2 },
      { stage: 2, evaluator: 1 },
    ],
  );
  assert.deepEqual(
    selectedEvaluatorPositionsBefore(selected.value, "terraform", 1),
    [],
  );
});

/** An approval in stage 3 of work cycle 2, its evaluator planned at stage 1 evaluator 2 and at stage 2 evaluator 1. */
const shows: EvaluationApprovalShows = {
  workCycle: 2,
  stage: 3,
  positions: [
    { stage: 1, evaluator: 2 },
    { stage: 2, evaluator: 1 },
  ],
};

/** A passing run of the evaluator in cycle 2, handing back the document as the declared output unless `place` says it hands back none. */
function run(
  name: string,
  place: Partial<Omit<EvaluationApprovalShownRun, "document">> & {
    readonly document?: EvaluationApprovalShownRun["document"] | "None";
  } = {},
): EvaluationApprovalShownRun {
  const { document, ...rest } = place;
  return {
    execution: asExecutionId(`execution-${name}`),
    workCycle: 2,
    stage: 1,
    evaluator: 2,
    generation: 1,
    passed: true,
    ...(document === "None"
      ? {}
      : {
          document: document ?? {
            ordinal: 3,
            bytes: 512,
            output: "terraform-plan",
          },
        }),
    ...rest,
  };
}

test("the run shown is of the latest earlier stage that ran the evaluator, and its document is the artifact to fetch", () => {
  assert.deepEqual(
    evaluationApprovalShown(shows, [
      run("first"),
      run("second", { stage: 2, evaluator: 1 }),
    ]),
    {
      shown: "Document",
      execution: asExecutionId("execution-second"),
      ordinal: 3,
      bytes: 512,
      output: "terraform-plan",
    },
  );
});

test("the run shown is never one of another work cycle, of the approval's own or a later stage, or of an unplanned position", () => {
  for (const place of [
    { workCycle: 1 },
    { workCycle: 3 },
    { stage: 3, evaluator: 1 },
    { stage: 4, evaluator: 1 },
    { stage: 1, evaluator: 1 },
  ])
    assert.deepEqual(
      evaluationApprovalShown(shows, [run("elsewhere", place)]),
      { shown: "Absent", absence: "EvaluatorNotRun" },
      JSON.stringify(place),
    );
  const shown = evaluationApprovalShown(shows, [
    run("own", { generation: 1 }),
    run("old-cycle", { workCycle: 1, stage: 2, evaluator: 1 }),
    run("later", { stage: 3, evaluator: 1, generation: 4 }),
  ]);
  assert.ok(shown.shown === "Document");
  assert.equal(shown.execution, asExecutionId("execution-own"));
});

test("where the evaluator last ran in an older generation than its stage's newest, that run is shown", () => {
  const shown = evaluationApprovalShown(shows, [
    run("older", { generation: 1 }),
    run("newer", { generation: 2 }),
  ]);
  assert.ok(shown.shown === "Document");
  assert.equal(shown.execution, asExecutionId("execution-newer"));
  const carried = evaluationApprovalShown(
    { ...shows, positions: [{ stage: 1, evaluator: 2 }] },
    [run("ran", { generation: 1 })],
  );
  assert.ok(carried.shown === "Document");
  assert.equal(carried.execution, asExecutionId("execution-ran"));
});

test("a failed newest run is not passed over for an older one that passed, and shows nothing", () => {
  assert.deepEqual(
    evaluationApprovalShown(shows, [
      run("passed", { generation: 1 }),
      run("failed", { generation: 2, passed: false, document: "None" }),
    ]),
    { shown: "Absent", absence: "EvaluatorNotPassed" },
  );
  assert.deepEqual(
    evaluationApprovalShown(shows, [
      run("passed", { stage: 1 }),
      run("failed", { stage: 2, evaluator: 1, passed: false }),
    ]),
    { shown: "Absent", absence: "EvaluatorNotPassed" },
  );
});

test("a passing run with no artifact at the document's path, or none a declared output names, shows nothing", () => {
  assert.deepEqual(
    evaluationApprovalShown(shows, [run("bare", { document: "None" })]),
    { shown: "Absent", absence: "DocumentNotHandedBack" },
  );
  assert.deepEqual(
    evaluationApprovalShown(shows, [
      run("undeclared", { document: { ordinal: 3, bytes: 512 } }),
    ]),
    { shown: "Absent", absence: "DocumentNotHandedBack" },
  );
});

test("an approval is approvable where it shows nothing or a document a preview holds, and not where its document is absent or past the bound", () => {
  const document = (bytes: number) =>
    evaluationApprovalShown(shows, [
      run("sized", { document: { ordinal: 1, bytes, output: "plan" } }),
    ]);
  assert.equal(evaluationApprovalShownApprovable(undefined), true);
  assert.equal(
    evaluationApprovalShownApprovable(document(outputPreviewBytesMax)),
    true,
  );
  assert.equal(
    evaluationApprovalShownApprovable(document(outputPreviewBytesMax + 1)),
    false,
  );
  assert.equal(
    evaluationApprovalShownApprovable(evaluationApprovalShown(shows, [])),
    false,
  );
});

test("an Approve is refused where the document cannot be shown and a Reject is not, and an approval showing nothing refuses neither", () => {
  const asked = (shown?: ReturnType<typeof evaluationApprovalShown>) => ({
    kind: "EvaluationApproval" as const,
    approvers: "Developer" as const,
    ...(shown === undefined ? {} : { shown }),
  });
  const absent = evaluationApprovalShown(shows, []);
  const oversized = evaluationApprovalShown(shows, [
    run("large", {
      document: { ordinal: 1, bytes: outputPreviewBytesMax + 1, output: "p" },
    }),
  ]);
  for (const shown of [absent, oversized]) {
    assert.equal(
      nativeActionShownRefusal(asked(shown), "Approve"),
      "ShownDocumentUnavailable",
    );
    assert.equal(nativeActionShownRefusal(asked(shown), "Reject"), undefined);
  }
  assert.equal(
    nativeActionShownRefusal(
      asked(evaluationApprovalShown(shows, [run("ok")])),
      "Approve",
    ),
    undefined,
  );
  assert.equal(nativeActionShownRefusal(asked(), "Approve"), undefined);
  assert.equal(
    nativeActionShownRefusal({ kind: "TicketEscalation" }, "Revoke"),
    undefined,
  );
});
