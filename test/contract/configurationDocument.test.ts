/**
 * The JSON Schema a configuration file is published as takes every file an
 * import takes, and refuses every file whose shape an import refuses.
 *
 * EACH VERDICT IS ASKED OF THE IMPORT, never restated here: a case is one file
 * put both to the importer and to the published schema, and the two answers are
 * compared. The files are this tree's own declarations, the bootstrap as a
 * file, a file of each shape the format admits, and seeded mutations of them.
 *
 * A RULE THE SCHEMA CANNOT STATE IS THE ONE DISAGREEMENT ALLOWED: the schema
 * takes a file the import refuses, and only for a fault naming such a rule.
 * Each of those faults has a case of its own here, and where one also names a
 * shape the schema does state, that shape has a case among the refusals.
 *
 * THE VALIDATOR IS STRICT, so a keyword the schema carries that it does not
 * know fails the compile rather than constraining nothing.
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";

import { Ajv2020 } from "ajv/dist/2020.js";

import {
  configurationCpusMax,
  configurationDocumentJsonSchema,
  configurationImageGlibcVersionMin,
  configurationImageSchema,
  configurationMemoryMibMax,
  configurationMemoryMibMin,
  configurationRequirementCapabilitiesMax,
} from "../../src/contract/configurationDocument.ts";
import {
  workerRepositoryDirectory,
  workerRuntimeDirectory,
  workerWorkspaceDirectory,
} from "../../src/contract/workerEnvironment.ts";
import { workerImageCharsMax } from "../../src/contract/workerPool.ts";
import { canonicalConfigurationOf } from "../../src/interpreter/authoring.ts";
import { bootstrapConfigurationFile } from "../../src/interpreter/bootstrapConfiguration.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
} from "../../src/interpreter/finalizer.ts";
import { configuredOutputs } from "../../src/interpreter/operationsView.ts";
import {
  repositoryConfigurationImportReadiness,
  repositoryConfigurationRoot,
} from "../../src/interpreter/repositoryConfiguration.ts";
import {
  repositoryConfigurationReferences,
  type RepositoryConfigurationReferenced,
} from "../../src/contract/repositoryConfigurationReference.ts";
import { pickFrom, randomOf, type Random } from "../random/random.ts";

const schemaTakes = new Ajv2020({ strict: true, allErrors: true }).compile(
  configurationDocumentJsonSchema(),
);

const repository = asRepositoryId("https://github.com/kasofsk/chuggy.git");
const commit = asGitObjectId("a".repeat(40));

/** One file a catalog names, as this checkout holds it. */
function treeReferenced(path: string): RepositoryConfigurationReferenced {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true
    ? { path, found: "File", content: readFileSync(path, "utf8") }
    : { path, found: "Absent" };
}

/** Every file one declaration's catalog names, read from this checkout as an import reads a commit. */
function treeReferences(
  content: string,
): ReadonlyMap<string, RepositoryConfigurationReferenced> {
  const declared: unknown = JSON.parse(content);
  const configuration =
    typeof declared === "object" && declared !== null
      ? (declared as { readonly configuration?: unknown }).configuration
      : undefined;
  const referenced = new Map<string, RepositoryConfigurationReferenced>();
  for (;;) {
    const unread = repositoryConfigurationReferences(
      configuration,
      referenced,
    ).filter((path) => !referenced.has(path));
    if (unread.length === 0) return referenced;
    for (const path of unread) referenced.set(path, treeReferenced(path));
  }
}

/** What an import answers for one file: Ready, or its fault and the configuration's. */
function imported(content: string): string {
  const readiness = repositoryConfigurationImportReadiness({
    repository,
    commit,
    files: [
      {
        path: `${repositoryConfigurationRoot}declared.json`,
        kind: "File",
        content,
      },
    ],
    referenced: treeReferences(content),
  });
  if (readiness.readiness === "Ready") return "Ready";
  const [refusal] = readiness.faults;
  return [refusal?.fault, refusal?.configurationFault]
    .filter((part) => part !== undefined)
    .join(":");
}

/** Whether the published schema takes one file, its errors read from `schemaTakes` after. */
function published(content: string): boolean {
  return schemaTakes(JSON.parse(content));
}

/** The import's answers for a rule the schema says it cannot state. */
const heldFaults = [
  "ConfigurationInvalid",
  "ConfigurationInvalid:EmptyBrief",
  "ConfigurationInvalid:DuplicatePractice",
  "ConfigurationInvalid:WorkerInvalid",
  "ConfigurationInvalid:WorkerUndeclared",
  "ConfigurationInvalid:ReleaseShapeInvalid",
  "ConfigurationInvalid:CatalogNameUnknown",
  "ConfigurationInvalid:StageNameTooLong",
  "ConfigurationInvalid:ApprovalAsWork",
  "ConfigurationInvalid:ApprovalShowsUnhanded",
  "ConfigurationInvalid:ApprovalDestructiveUnsummarized",
  "ApprovalOutsidePlan",
];

/** Asserts the schema takes a file the import takes, and refuses one the import refuses but for a held fault. */
function assertAnsweredAlike(document: unknown, context: string): void {
  const content = JSON.stringify(document);
  const verdict = imported(content);
  const taken = published(content);
  if (verdict === "Ready")
    assert.ok(
      taken,
      `${context}: the schema refuses a file the import takes: ${JSON.stringify(schemaTakes.errors)} in ${content}`,
    );
  else if (taken)
    assert.ok(
      heldFaults.includes(verdict),
      `${context}: the schema takes a file the import refuses as ${verdict}: ${content}`,
    );
}

const brief = {
  motivation: ["The repository declares its configuration."],
  acceptanceCriteria: ["The declaration is imported."],
  constraints: [],
};
const claude = { type: "SingleAgent", agent: "Claude", arguments: [] };
const codex = {
  type: "SingleAgent",
  agent: "Codex",
  arguments: ["--sandbox"],
  model: "gpt-5",
};
const capabilityRequirement = {
  mode: "Capability",
  operatingSystem: "Linux",
  architecture: "Amd64",
  capabilities: ["Agent:Codex"],
};
const containerRequirement = {
  mode: "Container",
  operatingSystem: "Linux",
  architecture: "Amd64",
  image: "worker:v1",
};

/** The least configuration an import takes, which each case below changes one part of. */
const configuration = {
  version: 1,
  image: "worker:v1",
  brief,
  practices: [],
  work: { instructions: ["Make the change."] },
  review: { instructions: [] },
  worker: { mode: claude, setup: [], files: [] },
};

/** A catalog whose plan stages list an approval evaluator alone and beside a commanded one. */
function approvalCatalog(approval: object): object {
  return {
    version: 2,
    image: "worker:v1",
    workloads: {
      build: {
        runner: "Agent",
        prompt: { text: "Build." },
        worker: { mode: claude, setup: [], files: [] },
      },
      tests: { runner: "Commands", commands: ["npm test"] },
      approval: { runner: "Approval", ...approval },
    },
    plans: {
      standard: [
        { name: "checks", evaluators: ["tests", "approval"] },
        { name: "sign-off", evaluators: ["approval"] },
      ],
    },
    defaults: { work: "build", evaluation: "standard" },
  };
}

/** A catalog whose agent and commands workloads each name when they are run again as evaluators. */
function reevaluateCatalog(reevaluate: unknown): object {
  return {
    version: 2,
    image: "worker:v1",
    workloads: {
      build: {
        runner: "Agent",
        prompt: { text: "Build." },
        worker: { mode: claude, setup: [], files: [] },
      },
      review: {
        runner: "Agent",
        prompt: { text: "Review." },
        worker: { mode: claude, setup: [], files: [] },
        reevaluate,
      },
      tests: { runner: "Commands", commands: ["npm test"], reevaluate },
    },
    plans: {
      standard: [{ name: "checks", evaluators: ["tests", "review"] }],
    },
    defaults: { work: "build", evaluation: "standard" },
  };
}

/** A catalog whose agent and commands evaluators each name the route their jobs take. */
function routeCatalog(route: unknown): object {
  const catalog = reevaluateCatalog("Always") as {
    readonly workloads: {
      readonly build: object;
      readonly review: object;
      readonly tests: object;
    };
  };
  return {
    ...catalog,
    workloads: {
      build: catalog.workloads.build,
      review: { ...catalog.workloads.review, route },
      tests: { ...catalog.workloads.tests, route },
    },
  };
}

/** A catalog whose commands workload names the files its evaluation job hands back. */
function handoffsCatalog(handoffs: unknown): object {
  return {
    version: 2,
    image: "worker:v1",
    workloads: {
      build: {
        runner: "Agent",
        prompt: { text: "Build." },
        worker: { mode: claude, setup: [], files: [] },
      },
      plan: { runner: "Commands", commands: ["./plan.sh"], handoffs },
    },
    plans: { standard: [{ name: "plan", evaluators: ["plan"] }] },
    defaults: { work: "build", evaluation: "standard" },
  };
}

/** A catalog whose approval, a stage after the commands workload handing back plan.txt, shows `shows`. */
function showsCatalog(
  shows: unknown,
  handoffs: readonly string[] = ["plan.txt"],
): object {
  const handing = handoffsCatalog(handoffs) as {
    readonly workloads: object;
  };
  return {
    ...handing,
    workloads: {
      ...handing.workloads,
      approval: { runner: "Approval", shows },
    },
    plans: {
      standard: [
        { name: "plan", evaluators: ["plan"] },
        { name: "sign-off", evaluators: ["approval"] },
      ],
    },
    outputs: [
      {
        name: "plan",
        path: "plan.txt",
        mediaType: "text/plain",
        renderer: "Text",
      },
    ],
  };
}

/** `showsCatalog` over `shows`, its approval holding a destructive rule naming admins. */
function destructiveCatalog(
  shows: unknown,
  handoffs: readonly string[] = ["plan.txt"],
): object {
  const showing = showsCatalog(shows, handoffs) as {
    readonly workloads: { readonly approval: object };
  };
  return {
    ...showing,
    workloads: {
      ...showing.workloads,
      approval: {
        ...showing.workloads.approval,
        destructive: { approvers: "Admin" },
      },
    },
  };
}

/** One file declaring a configuration under a name. */
function declared(declaredConfiguration: unknown, name = "declared"): unknown {
  return { version: 1, name, configuration: declaredConfiguration };
}

/** A configuration of each shape the format admits beyond the least one. */
const shapes: readonly unknown[] = [
  configuration,
  showsCatalog({ evaluator: "plan", document: "plan.txt" }),
  showsCatalog(
    { evaluator: "plan", document: "plan.txt", changes: "changes.json" },
    ["plan.txt", "changes.json"],
  ),
  destructiveCatalog(
    { evaluator: "plan", document: "plan.txt", changes: "changes.json" },
    ["plan.txt", "changes.json"],
  ),
  {
    ...configuration,
    practices: ["RegressionCoverage", "AcceptanceCriteria"],
    work: { commands: ["./build.sh"] },
    review: { instructions: ["Review it."], authority: { network: false } },
    evaluations: [
      { purpose: "Check", checks: ["npm test", "npm run lint"] },
      { purpose: "Check", practices: [], instructions: ["Run the suite."] },
      {
        purpose: "Review",
        practices: ["ChangedCallPaths"],
        instructions: ["Review it."],
        authority: { filesystem: "ReadWorkspace", mayCompleteTask: true },
      },
      { practices: [], instructions: ["Review it again."] },
    ],
    authority: { tools: ["Read"], credentials: ["forge"], network: true },
    worker: {
      mode: codex,
      setup: ["npm ci"],
      files: [{ path: "AGENTS.md", content: "Be brief." }],
    },
    executionRequirements: {
      platformDefault: capabilityRequirement,
      platformDefaultVersion: 2,
      ticketDefault: {
        ...capabilityRequirement,
        capabilities: ["Agent:Codex", "Agent:Claude"],
      },
      taskKindDefaults: {
        Work: capabilityRequirement,
        "Evaluation:2": capabilityRequirement,
      },
    },
    outputs: [
      {
        name: "coverage",
        path: "reports/coverage.json",
        mediaType: "application/json",
        renderer: "Json",
        schema: { type: "object" },
      },
      {
        name: "spike",
        path: "outputs/spike.png",
        mediaType: "image/png",
        renderer: "Image",
      },
    ],
  },
  {
    ...configuration,
    worker: { arguments: ["--model", "opus"], setup: [], files: [] },
    executionRequirements: {
      platformDefault: containerRequirement,
      platformDefaultVersion: 1,
      ticketDefault: { ...containerRequirement, image: "worker:v2" },
      taskKindDefaults: {
        Evaluation: { ...containerRequirement, image: "worker:v3" },
      },
    },
  },
  {
    ...configuration,
    work: { commands: ["true"] },
    evaluations: [{ purpose: "Check", checks: ["true"] }],
    worker: undefined,
  },
  {
    ...configuration,
    worker: { mode: claude, arguments: "beside a mode", setup: [], files: [] },
  },
  {
    ...configuration,
    evaluations: [{ purpose: "Check", checks: ["cargo test"] }],
    resources: {
      ticketDefault: { cpus: 4, memoryMib: 8_192 },
      taskKindDefaults: {
        Work: { cpus: configurationCpusMax },
        "Evaluation:1": { memoryMib: configurationMemoryMibMax },
      },
    },
  },
  {
    ...configuration,
    resources: { taskKindDefaults: { Evaluation: { cpus: 1 } } },
  },
  {
    ...configuration,
    resources: { ticketDefault: { memoryMib: configurationMemoryMibMin } },
  },
  {
    ...configuration,
    outputs: [{ name: "unreadable", renderer: "Image" }],
    evaluation: [{ purpose: "Check", checks: ["true"] }],
  },
  { ...configuration, outputs: "not a list" },
  {
    ...configuration,
    worker: { mode: codex, setup: [], files: [] },
    executionRequirements: {
      platformDefault: capabilityRequirement,
      platformDefaultVersion: 1,
    },
    configuration: "a key the format does not name",
  },
  {
    ...configuration,
    worker: { mode: { ...codex, effort: "xhigh" }, setup: [], files: [] },
  },
  approvalCatalog({}),
  approvalCatalog({ approvers: "Developer" }),
  approvalCatalog({
    approvers: "Admin",
    instructions: "Check the migration.\nThen the release notes.",
  }),
  approvalCatalog({ approvers: ["5:issuersubject", "5:issuerother"] }),
  reevaluateCatalog("Always"),
  reevaluateCatalog("OnChange"),
  routeCatalog("Pool"),
  handoffsCatalog(["plan.txt"]),
  handoffsCatalog([
    "out/plan.txt",
    "out/plan.json",
    "a",
    "b",
    "c",
    "d",
    "e",
    "chuggy/f",
  ]),
];

const defaultBranch = asGitRefName("refs/heads/main");

/** This tree's own declaration files, as an import reads them. */
const treeFiles = readdirSync(repositoryConfigurationRoot)
  .filter((name) => name.endsWith(".json"))
  .map((name) => readFileSync(`${repositoryConfigurationRoot}${name}`, "utf8"));

/** The bootstrap configuration as the file a repository would hold it in. */
const bootstrapFile = bootstrapConfigurationFile({
  repository,
  defaultBranch,
  image: "worker:v1",
});

test("the published schema is one a strict validator compiles", () => {
  assert.equal(typeof schemaTakes, "function");
  assert.equal(schemaTakes.errors ?? null, null);
});

test("every declaration this tree makes, and the bootstrap as a file, the import and the schema both take", () => {
  assert.ok(treeFiles.length > 0);
  for (const content of [...treeFiles, bootstrapFile]) {
    assert.equal(imported(content), "Ready", content);
    assert.ok(published(content), JSON.stringify(schemaTakes.errors));
  }
});

/** The bootstrap's catalog declared under `version`, its default finalizer `finalizer`. */
function catalogFinalizing(version: number, finalizer: unknown): string {
  const document = JSON.parse(bootstrapFile) as {
    readonly configuration: { readonly defaults: object };
  };
  return JSON.stringify({
    ...document,
    configuration: {
      ...document.configuration,
      version,
      finalizers: { landed: finalizer },
      defaults: { ...document.configuration.defaults, finalization: "landed" },
    },
  });
}

test("a catalog's finalizer names a landing mode under version 2 and a whole finalization under version 3, and the import and the schema both say so", () => {
  for (const content of [
    catalogFinalizing(2, { landing: { mode: "PullRequest" } }),
    catalogFinalizing(2, {}),
    catalogFinalizing(3, {
      finalization: { kind: "GitMerge", mode: "Push", policy: "Serialized" },
    }),
    catalogFinalizing(3, {
      finalization: { kind: "PullRequest", target: "refs/heads/main" },
    }),
    catalogFinalizing(3, {}),
  ]) {
    assert.equal(imported(content), "Ready", content);
    assert.ok(published(content), JSON.stringify(schemaTakes.errors));
  }
  for (const content of [
    catalogFinalizing(2, {
      finalization: { kind: "GitMerge", mode: "Push", policy: "Direct" },
    }),
    catalogFinalizing(3, { landing: { mode: "Push" } }),
    catalogFinalizing(3, { finalization: { mode: "Push" } }),
    catalogFinalizing(3, {
      finalization: { kind: "PullRequest", policy: "Serialized" },
    }),
    catalogFinalizing(4, {}),
  ]) {
    assert.notEqual(imported(content), "Ready", content);
    assert.equal(published(content), false, content);
  }
});

/** The bootstrap's catalog declared under `version`, the first stage of each plan named `name`. */
function catalogStageNamed(version: number, name: string): string {
  const document = JSON.parse(bootstrapFile) as {
    readonly configuration: {
      readonly plans: Readonly<Record<string, readonly object[]>>;
    };
  };
  const plans = Object.fromEntries(
    Object.entries(document.configuration.plans).map(([plan, stages]) => [
      plan,
      stages.map((stage, index) => (index === 0 ? { ...stage, name } : stage)),
    ]),
  );
  return JSON.stringify({
    ...document,
    configuration: { ...document.configuration, version, plans },
  });
}

test("a stage's name is free text under version 2 and 3, and the import and the schema refuse one blank, padded or unreadable alike", () => {
  for (const version of [2, 3]) {
    for (const name of ["Code Review", "Revue du code", "x".repeat(64)]) {
      const content = catalogStageNamed(version, name);
      assert.equal(imported(content), "Ready", content);
      assert.ok(published(content), JSON.stringify(schemaTakes.errors));
    }
    for (const [name, fault] of [
      ["", "StageNameEmpty"],
      ["x".repeat(65), "StageNameTooLong"],
      [" Code Review", "StageNamePadded"],
      ["Code Review\t", "StageNamePadded"],
      ["Code\u0000Review", "StageNameUnreadable"],
      ["Code\r\nReview", "StageNameUnreadable"],
      ["Code\u2029Review", "StageNameUnreadable"],
    ] as const) {
      const content = catalogStageNamed(version, name);
      assert.equal(imported(content), `ConfigurationInvalid:${fault}`, name);
      assert.equal(published(content), false, name);
    }
  }
});

test("a file of each shape the format admits the import and the schema both take", () => {
  for (const shape of shapes) {
    const content = JSON.stringify(declared(shape));
    assert.equal(imported(content), "Ready", content);
    assert.ok(published(content), JSON.stringify(schemaTakes.errors));
  }
});

/** A file whose shape the import refuses, and the fault it refuses it for. */
const refusedShapes: readonly (readonly [unknown, string])[] = [
  [{ ...(declared(configuration) as object), extra: true }, "EnvelopeInvalid"],
  [{ version: 2, name: "declared", configuration }, "EnvelopeInvalid"],
  [declared(configuration, "-declared"), "NameInvalid"],
  [declared(configuration, "d".repeat(129)), "NameInvalid"],
  [
    declared({ ...configuration, version: 2 }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({ ...configuration, image: "" }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({ ...configuration, image: "Worker:v1" }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      image: `worker:${"v".repeat(workerImageCharsMax)}`,
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      executionRequirements: {
        platformDefault: containerRequirement,
        platformDefaultVersion: 1,
        taskKindDefaults: {
          Work: { ...containerRequirement, image: "worker//v1" },
        },
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      executionRequirements: {
        platformDefault: containerRequirement,
        platformDefaultVersion: 1,
        taskKindDefaults: { "Evaluation:0": containerRequirement },
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      executionRequirements: {
        platformDefault: containerRequirement,
        platformDefaultVersion: 1,
        ticketDefault: {
          ...capabilityRequirement,
          capabilities: Array.from(
            { length: configurationRequirementCapabilitiesMax + 1 },
            (_unused, index) => `Tool:T${String(index)}`,
          ),
        },
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      executionRequirements: {
        platformDefault: { ...capabilityRequirement, capabilities: [] },
        platformDefaultVersion: 1,
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  ...[
    { ticketDefault: { cpus: 0 } },
    { ticketDefault: { cpus: configurationCpusMax + 1 } },
    { ticketDefault: { cpus: 1.5 } },
    { ticketDefault: { memoryMib: configurationMemoryMibMin - 1 } },
    { ticketDefault: { memoryMib: configurationMemoryMibMax + 1 } },
    { ticketDefault: { memory: 8_192 } },
    { taskKindDefaults: { "Evaluation:0": { cpus: 2 } } },
    { taskKindDefaults: { Work: { cpus: "2" } } },
    { workDefault: { cpus: 2 } },
  ].map(
    (resources) =>
      [
        declared({ ...configuration, resources }),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
  [
    declared({ ...configuration, brief: { ...brief, constraints: [""] } }),
    "ConfigurationInvalid:EmptyLine",
  ],
  [
    declared({ ...configuration, brief: { ...brief, constraints: ["a\tb"] } }),
    "ConfigurationInvalid:TextUnreadable",
  ],
  [
    declared({
      ...configuration,
      brief: { ...brief, constraints: ["\u{1F600}".repeat(513)] },
    }),
    "ConfigurationInvalid:TextTooLong",
  ],
  [
    declared({
      ...configuration,
      brief: { ...brief, constraints: Array.from({ length: 9 }, () => "c") },
    }),
    "ConfigurationInvalid:TooManyLines",
  ],
  [
    declared({ ...configuration, practices: ["NotAPractice"] }),
    "ConfigurationInvalid:UnknownPractice",
  ],
  [
    declared({
      ...configuration,
      work: { instructions: [], commands: ["true"] },
    }),
    "ConfigurationInvalid:WorkKindAmbiguous",
  ],
  [
    declared({ ...configuration, work: { commands: ["true"], extra: 1 } }),
    "ConfigurationInvalid:WorkFieldUnknown",
  ],
  [
    declared({ ...configuration, evaluations: [] }),
    "ConfigurationInvalid:EvaluationsInvalid",
  ],
  [
    declared({
      ...configuration,
      evaluations: [{ purpose: "Check", checks: [] }],
    }),
    "ConfigurationInvalid:ChecksInvalid",
  ],
  [
    declared({
      ...configuration,
      worker: { mode: { ...claude, model: "opus" }, setup: [], files: [] },
    }),
    "ConfigurationInvalid:WorkerInvalid",
  ],
  [
    declared({
      ...configuration,
      worker: { mode: { ...codex, model: undefined }, setup: [], files: [] },
    }),
    "ConfigurationInvalid:WorkerInvalid",
  ],
  [
    declared({
      ...configuration,
      worker: { mode: { ...codex, effort: "turbo" }, setup: [], files: [] },
    }),
    "ConfigurationInvalid:WorkerInvalid",
  ],
  [
    declared({ ...configuration, worker: { mode: claude, setup: [] } }),
    "ConfigurationInvalid:WorkerInvalid",
  ],
  [
    declared({ ...configuration, authority: { network: "yes" } }),
    "ConfigurationInvalid:AuthorityInvalid",
  ],
  [
    declared({ ...configuration, review: undefined }),
    "ConfigurationInvalid:ReviewInvalid",
  ],
  ...[
    { approvers: [] },
    { approvers: "Owner" },
    {
      approvers: Array.from(
        { length: 65 },
        (_, index) => `principal-${String(index)}`,
      ),
    },
    { approvers: [""] },
    { instructions: "" },
    { instructions: "i".repeat(4_097) },
    { instructions: "a\u0001" },
    { image: "worker:v1" },
    { worker: { setup: [], files: [] } },
    { authority: {} },
    { prompt: { text: "Approve it." } },
    { commands: ["true"] },
    { resources: { cpus: 1 } },
    { executionRequirement: containerRequirement },
    { reevaluate: "Always" },
  ].map(
    (approval) =>
      [
        declared(approvalCatalog(approval)),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
  ...[
    {},
    { evaluator: "plan" },
    { document: "plan.txt" },
    { evaluator: "plan", document: "" },
    { evaluator: "-plan", document: "plan.txt" },
    { evaluator: "plan", document: "p".repeat(257) },
    { evaluator: "plan", document: "plan.txt", extra: true },
    { evaluator: "plan", document: "plan.txt", changes: "" },
    { evaluator: "plan", document: "plan.txt", changes: "c".repeat(257) },
    { evaluator: "plan", document: "plan.txt", changes: 1 },
    "plan.txt",
  ].map(
    (shows) =>
      [
        declared(showsCatalog(shows)),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
  ...["Never", "onChange", "", true].map(
    (reevaluate) =>
      [
        declared(reevaluateCatalog(reevaluate)),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
  ...["InCluster", "pool", "", null, true].map(
    (route) =>
      [
        declared(routeCatalog(route)),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
  [
    declared(approvalCatalog({ route: "Pool" })),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  ...[
    [],
    Array.from({ length: 9 }, (_, at) => `plan-${String(at)}.txt`),
    "plan.txt",
    [""],
    [1],
    ["p".repeat(257)],
  ].map(
    (handoffs) =>
      [
        declared(handoffsCatalog(handoffs)),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
];

test("a file whose shape the import refuses the schema refuses", () => {
  for (const [document, fault] of refusedShapes) {
    const content = JSON.stringify(document);
    assert.equal(imported(content), fault, content);
    assert.ok(!published(content), content);
  }
});

/** A file the import refuses for a rule the schema says it cannot state, and the fault it refuses it for. */
const heldRules: readonly (readonly [unknown, string])[] = [
  [
    declared(destructiveCatalog({ evaluator: "plan", document: "plan.txt" })),
    "ConfigurationInvalid:ApprovalDestructiveUnsummarized",
  ],
  [
    declared(showsCatalog({ evaluator: "plan", document: "other.txt" })),
    "ConfigurationInvalid:ApprovalShowsUnhanded",
  ],
  [
    declared(
      showsCatalog({
        evaluator: "plan",
        document: "plan.txt",
        changes: "changes.json",
      }),
    ),
    "ConfigurationInvalid:ApprovalShowsUnhanded",
  ],
  [
    declared({
      version: 2,
      image: "worker:v1",
      workloads: {
        build: {
          runner: "Agent",
          prompt: { text: "Build." },
          worker: { mode: claude, setup: [], files: [] },
        },
      },
      plans: { standard: [{ name: "review", evaluators: ["build"] }] },
      defaults: { work: "build", evaluation: "absent" },
    }),
    "ConfigurationInvalid:CatalogNameUnknown",
  ],
  [
    declared({ ...configuration, review: { instructions: [], token: "t" } }),
    "ConfigurationInvalid",
  ],
  [
    declared({
      ...approvalCatalog({}),
      defaults: { work: "approval", evaluation: "standard" },
    }),
    "ConfigurationInvalid:ApprovalAsWork",
  ],
  [
    declared({
      ...configuration,
      brief: { ...brief, motivation: [], acceptanceCriteria: [] },
    }),
    "ConfigurationInvalid:EmptyBrief",
  ],
  [
    declared({
      ...configuration,
      practices: ["RegressionCoverage", "RegressionCoverage"],
    }),
    "ConfigurationInvalid:DuplicatePractice",
  ],
  [
    declared({
      ...configuration,
      worker: {
        mode: { ...codex, model: "\u{1F600}".repeat(65) },
        setup: [],
        files: [],
      },
    }),
    "ConfigurationInvalid:WorkerInvalid",
  ],
  [
    declared({
      ...configuration,
      worker: { mode: claude, arguments: [], setup: [], files: [] },
    }),
    "ConfigurationInvalid:WorkerInvalid",
  ],
  [
    declared({ ...configuration, worker: undefined }),
    "ConfigurationInvalid:WorkerUndeclared",
  ],
  [
    declared({
      ...configuration,
      executionRequirements: {
        platformDefault: { ...containerRequirement, image: "worker:v2" },
        platformDefaultVersion: 1,
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      executionRequirements: {
        platformDefault: containerRequirement,
        platformDefaultVersion: 1,
        ticketDefault: { ...containerRequirement, operatingSystem: "MacOS" },
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    declared({
      ...configuration,
      worker: { mode: codex, setup: [], files: [] },
      executionRequirements: {
        platformDefault: {
          ...capabilityRequirement,
          capabilities: ["Agent:Codex", "Agent:Codex"],
        },
        platformDefaultVersion: 1,
      },
    }),
    "ConfigurationInvalid:ReleaseShapeInvalid",
  ],
  [
    JSON.parse(catalogStageNamed(2, "\u{1F600}".repeat(33))),
    "ConfigurationInvalid:StageNameTooLong",
  ],
  ...[
    ["/plan.txt"],
    ["../plan.txt"],
    ["out/./plan.txt"],
    ["out//plan.txt"],
    ["out\\plan.txt"],
    ["out/plan.txt "],
    ["plan\u0001.txt"],
    ["e\u0301.txt"],
    ["p\ud800.txt"],
    [`${"s/".repeat(16)}plan.txt`],
    [`${"s".repeat(65)}/plan.txt`],
    [".chuggy/plan.txt"],
    [".Chuggy"],
    ["plan#1.txt"],
    ["plan?.txt"],
    ["plan%20.txt"],
    ["Plan.txt", "plan.txt"],
  ].map(
    (handoffs) =>
      [
        declared(handoffsCatalog(handoffs)),
        "ConfigurationInvalid:ReleaseShapeInvalid",
      ] as const,
  ),
  [
    declared({ ...configuration, finalizationApprovalRequired: false }),
    "ApprovalOutsidePlan",
  ],
  [
    JSON.parse(catalogFinalizing(2, { approvalRequired: true })),
    "ApprovalOutsidePlan",
  ],
  [
    JSON.parse(
      catalogFinalizing(3, {
        finalization: { kind: "PullRequest", target: "refs/heads/main" },
        approvalRequired: false,
      }),
    ),
    "ApprovalOutsidePlan",
  ],
];

test("a file refused for a rule the schema cannot state the schema takes, and every such rule has one", () => {
  for (const [document, fault] of heldRules) {
    const content = JSON.stringify(document);
    assert.equal(imported(content), fault, content);
    assert.ok(published(content), JSON.stringify(schemaTakes.errors));
  }
  assert.deepEqual(
    [...new Set(heldRules.map(([, fault]) => fault))].sort(),
    [...heldFaults].sort(),
  );
});

/** The leaves a mutation writes, each at or one past a bound or a roster's edge. */
const mutationLeaves: readonly unknown[] = [
  null,
  true,
  0,
  1,
  2,
  1.5,
  -1,
  "",
  "x",
  "a\u0001",
  "a\u009f",
  "a\ud800",
  "\u{1F600}".repeat(512),
  "\u{1F600}".repeat(513),
  "m".repeat(128),
  "m".repeat(129),
  "\u{1F600}".repeat(65),
  "Check",
  "Review",
  "Claude",
  "Codex",
  "persistent",
  "Persistent",
  "RegressionCoverage",
  "NotAPractice",
  "Container",
  "Capability",
  "ContainerCapability",
  "Native",
  "MacOS",
  "Arm64",
  "Agent:Claude",
  "ReadWorkspace",
  [],
  ["x"],
  {},
  containerRequirement,
  capabilityRequirement,
  { purpose: "Check", checks: ["true"] },
  { purpose: "Check", practices: [], instructions: ["x"] },
  { commands: ["true"] },
  claude,
  codex,
];

/** The keys a mutation adds, each one the format names somewhere or none does. */
const mutationKeys = [
  "checks",
  "commands",
  "instructions",
  "practices",
  "purpose",
  "authority",
  "mode",
  "arguments",
  "model",
  "effort",
  "network",
  "platformDefault",
  "ticketDefault",
  "taskKindDefaults",
  "Evaluation:1",
  "Evaluation:0",
  "evaluations",
  "worker",
  "configuration",
  "capabilities",
  "extra",
  "apiToken",
  "outputs",
  "finalizationApprovalRequired",
  "renderer",
  "mediaType",
];

/** Every object and list in a document, the document included. */
function mutationContainers(root: unknown): (object | unknown[])[] {
  if (typeof root !== "object" || root === null) return [];
  return [root, ...Object.values(root).flatMap(mutationContainers)];
}

/** A copy of a document with one part removed, added, repeated or replaced. */
function mutated(random: Random, root: unknown): unknown {
  const copy: unknown = structuredClone(root);
  const node = pickFrom(random, mutationContainers(copy));
  const leaf = structuredClone(pickFrom(random, mutationLeaves));
  if (Array.isArray(node)) {
    const index = random.below(node.length + 1);
    const operation = random.below(3);
    if (operation === 0) node.splice(index, 1);
    else if (operation === 1 && node.length > 0)
      node.push(...Array.from({ length: 8 }, () => node[0] as unknown));
    else node[index] = leaf;
    return copy;
  }
  const record = node as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length > 0 && random.coin()) {
    const key = pickFrom(random, keys);
    if (random.coin()) Reflect.deleteProperty(record, key);
    else record[key] = leaf;
  } else record[pickFrom(random, mutationKeys)] = leaf;
  return copy;
}

/** How many mutated files one run puts to both, and the seed of their draws. */
const mutationSamples = 2_000;
const mutationSeed = 1;

test("a mutated file the import takes the schema takes, and one it refuses the schema refuses but for a held rule", () => {
  const random = randomOf(mutationSeed);
  const roots: readonly unknown[] = [
    ...[...treeFiles, bootstrapFile].map((content): unknown =>
      JSON.parse(content),
    ),
    ...shapes.map((shape) => declared(shape)),
  ];
  const verdicts = new Set<string>();
  for (let sample = 0; sample < mutationSamples; sample++) {
    let document = pickFrom(random, roots);
    for (let round = 1 + random.below(3); round > 0; round--)
      document = mutated(random, document);
    assertAnsweredAlike(
      document,
      `seed ${String(mutationSeed)} sample ${String(sample)}`,
    );
    verdicts.add(imported(JSON.stringify(document)));
  }
  assert.ok(verdicts.has("Ready"));
  assert.ok(verdicts.size > heldFaults.length);
});

/** The node of the published schema at `keys`, which the suite asserts is there. */
function publishedAt(...keys: readonly (string | number)[]): object {
  let node: unknown = configurationDocumentJsonSchema();
  for (const key of keys) {
    assert.ok(typeof node === "object" && node !== null, keys.join("."));
    node = (node as Record<string | number, unknown>)[key];
  }
  assert.ok(typeof node === "object" && node !== null, keys.join("."));
  return node;
}

/** The position the published schema states one configuration version at among the configuration's variants. */
function publishedVersion(version: number): number {
  const variants = publishedAt("properties", "configuration", "oneOf");
  assert.ok(Array.isArray(variants));
  const position = (
    variants as readonly {
      readonly properties?: { readonly version?: { readonly const?: unknown } };
    }[]
  ).findIndex((variant) => variant.properties?.version?.const === version);
  assert.ok(position !== -1, `version ${String(version)}`);
  return position;
}

/** The node the published schema states a version 1 configuration's field in. */
function publishedField(field: string, ...keys: readonly (string | number)[]) {
  return publishedAt(
    "properties",
    "configuration",
    "oneOf",
    publishedVersion(1),
    "properties",
    field,
    ...keys,
  );
}

const outputShapeTakes = new Ajv2020({ strict: true, allErrors: true }).compile(
  publishedField("outputs", "anyOf", 0, "items"),
);

/** Whether the reader of a configuration's outputs takes one entry as an output. */
function outputRead(entry: unknown): boolean {
  const read = (outputs: unknown) =>
    configuredOutputs(
      canonicalConfigurationOf({ ...configuration, ...(outputs as object) }),
    ).length;
  return read({ outputs: [entry] }) > read({});
}

const outputEntry = {
  name: "coverage",
  path: "reports/coverage.json",
  mediaType: "application/json",
  renderer: "Json",
};

/** Entries the reader skips and the shape refuses, and entries it skips for a rule the shape cannot state. */
const outputsSkipped: readonly (readonly [unknown, "Refused" | "Held"])[] = [
  [
    { ...outputEntry, renderer: "Image", mediaType: "image/svg+xml" },
    "Refused",
  ],
  [{ ...outputEntry, renderer: "Image", mediaType: "text/plain" }, "Refused"],
  [{ ...outputEntry, renderer: "Html" }, "Refused"],
  [{ ...outputEntry, name: "" }, "Refused"],
  [{ name: "coverage", path: "notes.md", renderer: "Markdown" }, "Refused"],
  [{ ...outputEntry, schema: [] }, "Refused"],
  [{ ...outputEntry, path: "" }, "Refused"],
  [
    { ...outputEntry, path: Array(5).fill("a".repeat(60)).join("/") },
    "Refused",
  ],
  ...[
    "reports/\uD800.json",
    "/reports/coverage.json",
    "reports//coverage.json",
    "reports/./coverage.json",
    "../coverage.json",
    "reports\\coverage.json",
    "reports/\u0007.json",
    "reports/cafe\u0301.json",
    Array(17).fill("a").join("/"),
    "a".repeat(65),
    "reports/ coverage.json",
    "reports/coverage.json\u00A0",
  ].map((path) => [{ ...outputEntry, path }, "Held"] as const),
  [{ ...outputEntry, name: "\u{1F600}".repeat(33) }, "Held"],
];

test("the outputs shape the schema shows is the one their reader takes, and no approval at landing is offered", () => {
  for (const renderer of ["UnifiedDiff", "Markdown", "Json", "Text"]) {
    const entry = { ...outputEntry, renderer };
    assert.ok(outputRead(entry) && outputShapeTakes(entry), renderer);
  }
  const image = { ...outputEntry, renderer: "Image", mediaType: "image/webp" };
  assert.ok(outputRead(image) && outputShapeTakes(image));
  for (const [entry, skipped] of outputsSkipped) {
    const context = JSON.stringify(entry);
    assert.ok(!outputRead(entry), context);
    assert.equal(outputShapeTakes(entry), skipped === "Held", context);
  }
  assert.ok(
    !Object.hasOwn(
      publishedAt(
        "properties",
        "configuration",
        "oneOf",
        publishedVersion(1),
        "properties",
      ),
      "finalizationApprovalRequired",
    ),
  );
  for (const version of [2, 3])
    assert.deepEqual(
      publishedAt(
        "properties",
        "configuration",
        "oneOf",
        publishedVersion(version),
        "properties",
        "finalizers",
        "additionalProperties",
        "properties",
        "approvalRequired",
      ),
      {
        type: "boolean",
        deprecated: true,
        description:
          "Refused on import. A person's approval is an Approval evaluator in a plan.",
      },
    );
});

/** References the distribution grammar spells, each a shape a project's image is named by. */
const imageReferencesWellFormed = [
  "worker:v1",
  "ubuntu",
  "node:24-bookworm",
  `node@sha256:${"a".repeat(64)}`,
  `registry.chuggy.internal/chuggy/worker@sha256:${"a".repeat(64)}`,
  `ghcr.io/owner/repo_x__y-z.w:Tag_1.0@sha256:${"0".repeat(64)}`,
  "localhost:5000/team/app:dev",
  "Registry.Example/app",
];

/** Texts no reference spells, each refused for one term of the grammar. */
const imageReferencesIllFormed = [
  "",
  "Worker:v1",
  "team/App",
  "team//app",
  "/app",
  "app/",
  "app:",
  "app:-dev",
  "app:dev:more",
  `app:${"t".repeat(129)}`,
  `app@sha256:${"a".repeat(63)}`,
  `app@sha256:${"A".repeat(64)}`,
  `app@sha512:${"a".repeat(64)}`,
  "app___x",
  "app.-x",
  "-host.example/app",
  "host-.example/app",
  "app dev",
  `a${"b".repeat(workerImageCharsMax)}`,
];

test("an image is a reference the distribution grammar spells, and the published schema answers each as the import does", () => {
  const imageTakes = new Ajv2020({ strict: true }).compile(
    configurationImageSchema.toJSONSchema(),
  );
  for (const image of imageReferencesWellFormed) {
    assert.equal(
      configurationImageSchema.safeParse(image).success,
      true,
      image,
    );
    assert.equal(imageTakes(image), true, image);
  }
  for (const image of imageReferencesIllFormed) {
    assert.equal(
      configurationImageSchema.safeParse(image).success,
      false,
      image,
    );
    assert.equal(imageTakes(image), false, image);
  }
});

/** The image property a published configuration states at the release header and at the platform default's container requirement. */
interface PublishedImages {
  readonly properties: {
    readonly configuration: {
      readonly properties: {
        readonly image: unknown;
        readonly executionRequirements: {
          readonly properties: {
            readonly platformDefault: {
              readonly oneOf: readonly {
                readonly properties: { readonly image?: unknown };
              }[];
            };
          };
        };
      };
    };
  };
}

test("the published schema says of both images that any one works that holds the runtime's needs, and that a digest is not required", () => {
  const configuration = publishedAt(
    "properties",
    "configuration",
    "oneOf",
    publishedVersion(1),
    "properties",
  ) as PublishedImages["properties"]["configuration"]["properties"];
  const header = configuration.image as {
    readonly maxLength: number;
    readonly pattern: string;
    readonly description: string;
  };
  assert.deepEqual(
    configuration.executionRequirements.properties.platformDefault.oneOf[0]
      ?.properties.image,
    header,
  );
  assert.equal(header.maxLength, workerImageCharsMax);
  assert.equal(typeof header.pattern, "string");
  for (const said of [
    "Any image works",
    `read-only at ${workerRuntimeDirectory}`,
    `glibc ${configurationImageGlibcVersionMin} or later`,
    "A digest is recommended and not required",
    "chuggy holds none of the project's registry logins",
  ])
    assert.ok(header.description.includes(said), said);
});

test("the published schema says a job's image needs no init of its own, and what chuggy's does", () => {
  const header = publishedAt(
    "properties",
    "configuration",
    "oneOf",
    publishedVersion(1),
    "properties",
    "image",
  ) as { readonly description: string };
  assert.ok(
    header.description.includes(
      "chuggy's node runs under an init the runtime ships, so the image needs none, and a process a job orphans is reaped when it exits.",
    ),
  );
});

test("the published schema says where a job run in an image works and has its repository checked out, and that a host job works elsewhere", () => {
  const header = publishedAt(
    "properties",
    "configuration",
    "oneOf",
    publishedVersion(1),
    "properties",
    "image",
  ) as { readonly description: string };
  for (const said of [
    `A job run in the image works in ${workerWorkspaceDirectory}`,
    `checked out at ${workerRepositoryDirectory};`,
    "runs on its runner's own host works in a directory of that host's",
  ])
    assert.ok(header.description.includes(said), said);
});

/** The resources property a published configuration states, as far as this suite reads it. */
interface PublishedResources {
  readonly properties: {
    readonly configuration: {
      readonly properties: {
        readonly resources: {
          readonly description: string;
          readonly additionalProperties: unknown;
          readonly properties: {
            readonly ticketDefault: {
              readonly properties: Readonly<
                Record<
                  "cpus" | "memoryMib",
                  {
                    readonly minimum: number;
                    readonly maximum: number;
                    readonly description: string;
                  }
                >
              >;
            };
            readonly taskKindDefaults: { readonly description: string };
          };
        };
      };
    };
  };
}

test("the published schema says what a size is, the bounds the import holds it to, and that a field left out is the deployment's", () => {
  const resources = publishedField(
    "resources",
  ) as PublishedResources["properties"]["configuration"]["properties"]["resources"];
  const size = resources.properties.ticketDefault.properties;
  assert.equal(resources.additionalProperties, false);
  assert.deepEqual(
    [size.cpus.minimum, size.cpus.maximum],
    [1, configurationCpusMax],
  );
  assert.deepEqual(
    [size.memoryMib.minimum, size.memoryMib.maximum],
    [configurationMemoryMibMin, configurationMemoryMibMax],
  );
  assert.ok(size.cpus.description.includes("CPUs"));
  assert.ok(size.memoryMib.description.includes("MiB"));
  for (const said of [
    "request and its limit",
    "is the deployment's own",
    "keeps the size it was released with",
    "refuses the job",
    "Sessions are not sized here",
  ])
    assert.ok(resources.description.includes(said), said);
  assert.ok(
    resources.properties.taskKindDefaults.description.includes(
      "executionRequirements.taskKindDefaults",
    ),
  );
});
