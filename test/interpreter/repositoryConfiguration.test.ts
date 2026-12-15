import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  asGitObjectId,
  asRepositoryId,
} from "../../src/interpreter/finalizer.ts";
import {
  repositoryConfigurationIgnoredAnsweredMax,
  repositoryConfigurationImportRefusalsKeptMax,
} from "../../src/contract/http.ts";
import {
  importRepositoryConfigurationPartitions,
  importRepositoryConfigurations,
  repositoryConfigurationIgnored,
  repositoryConfigurationImportReadiness,
  repositoryConfigurationImportRefusalsKept,
  repositoryConfigurationRoot,
  type ProjectRepositoryBindingRead,
  type RepositoryConfigurationIgnored,
  type RepositoryConfigurationImportOutcome,
  type RepositoryConfigurationReferenced,
  type RepositoryConfigurationImportPorts,
  type RepositoryConfigurationSnapshotRead,
} from "../../src/interpreter/repositoryConfiguration.ts";
import {
  repositoryDeclarationPathCharsMax,
  repositoryDeclarationRoot,
  repositoryDeclarationsMax,
  type RepositoryDeclarationFile,
} from "../../src/contract/repositoryDeclaration.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
} from "../../src/interpreter/operationInbox.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  catalogSelectedFinalizer,
  type WorkloadConfiguration,
} from "../../src/contract/workloadConfiguration.ts";
import { asCanonicalConfiguration } from "../../src/interpreter/authoring.ts";
import { configuredOutputs } from "../../src/interpreter/operationsView.ts";

const repository = asRepositoryId("repository-one");
const commit = asGitObjectId("a".repeat(40));
const configuration = {
  version: 1,
  image: "worker:v1",
  brief: {
    motivation: ["The repository declares its configuration."],
    acceptanceCriteria: ["The declaration is imported."],
    constraints: [],
  },
  practices: [],
  work: { instructions: [] },
  review: { instructions: [] },
  worker: {
    mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
    setup: [],
    files: [],
  },
};

function declaration(
  name: string,
  path = `${repositoryConfigurationRoot}${name}.json`,
): RepositoryDeclarationFile {
  return {
    path,
    kind: "File",
    content: JSON.stringify({ version: 1, name, configuration }),
  };
}

test("a repository declaration becomes a ready immutable revision", () => {
  assert.deepEqual(
    repositoryConfigurationImportReadiness({
      repository,
      commit,
      files: [declaration("review")],
    }),
    {
      readiness: "Ready",
      declarations: [
        {
          repository,
          commit,
          name: "review",
          path: `${repositoryConfigurationRoot}review.json`,
          revision: `repository:${commit}:review`,
          canonical:
            '{"brief":{"acceptanceCriteria":["The declaration is imported."],"constraints":[],"motivation":["The repository declares its configuration."]},"image":"worker:v1","practices":[],"review":{"instructions":[]},"version":1,"work":{"instructions":[]},"worker":{"files":[],"mode":{"agent":"Claude","arguments":[],"type":"SingleAgent"},"setup":[]}}',
          configuration,
          workloadPaths: {},
        },
      ],
    },
  );
});

/** Every file this tree holds under `.chug/`, as an import reads the files a declaration references. */
function treeReferenced(): ReadonlyMap<
  string,
  RepositoryConfigurationReferenced
> {
  return new Map(
    readdirSync(repositoryDeclarationRoot, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        return [
          path,
          { path, found: "File", content: readFileSync(path, "utf8") },
        ];
      }),
  );
}

/** The name of every declaration this tree makes. */
function treeDeclarationNames(): readonly string[] {
  return readdirSync(repositoryConfigurationRoot).filter((name) =>
    name.endsWith(".json"),
  );
}

/** An import of the named declarations of this tree, as a commit of it would be read. */
function treeImported(
  names: readonly string[],
): ReturnType<typeof repositoryConfigurationImportReadiness> {
  return repositoryConfigurationImportReadiness({
    repository,
    commit,
    files: names.map((name) => ({
      path: `${repositoryConfigurationRoot}${name}`,
      kind: "File",
      content: readFileSync(`${repositoryConfigurationRoot}${name}`, "utf8"),
    })),
    referenced: treeReferenced(),
  });
}

test("every declaration this tree makes imports, each one releasable", () => {
  const names = treeDeclarationNames();
  assert.ok(names.includes("basic-coding.json"));
  const found = treeImported(names);
  assert.equal(found.readiness, "Ready", JSON.stringify(found));
  if (found.readiness !== "Ready") return;
  assert.equal(found.declarations.length, names.length);
});

test("every declaration this tree makes reevaluates its reviewers on change and reruns its commands on every tree", () => {
  const names = treeDeclarationNames();
  const found = treeImported(names);
  if (found.readiness !== "Ready") assert.fail(JSON.stringify(found));
  const evaluators = found.declarations.flatMap(({ name, configuration }) => {
    if (configuration.version === 1) return [];
    const evaluated = new Set(
      Object.values(configuration.plans).flatMap((stages) =>
        stages.flatMap((stage) => stage.evaluators),
      ),
    );
    return Object.entries(configuration.workloads)
      .filter(([workload]) => evaluated.has(workload))
      .map(([workload, value]) => ({
        at: `${name}/${workload}`,
        runner: value.runner,
        reevaluate: "reevaluate" in value ? value.reevaluate : undefined,
      }));
  });
  assert.deepEqual(evaluators.map(({ runner }) => runner).sort(), [
    "Agent",
    "Agent",
    "Approval",
    "Commands",
    "Commands",
    "Commands",
  ]);
  for (const { at, runner, reevaluate } of evaluators)
    assert.equal(reevaluate, runner === "Agent" ? "OnChange" : undefined, at);
});

test("a ticket of every catalog this tree declares, naming no finalization, lands by a Stacked pull request merge", () => {
  const names = treeDeclarationNames();
  assert.ok(names.includes("basic-coding.json"));
  assert.ok(names.includes("chuggy-development.json"));
  const found = treeImported(names);
  if (found.readiness !== "Ready") assert.fail(JSON.stringify(found));
  assert.equal(found.declarations.length, names.length);
  for (const { name, configuration } of found.declarations) {
    assert.deepEqual(
      catalogSelectedFinalizer(configuration, undefined),
      {
        finalizer: {
          finalization: {
            kind: "GitMerge",
            mode: "PullRequestMerge",
            policy: "Stacked",
          },
        },
      },
      name,
    );
  }
});

/** This tree's development catalog as an import of it reads it: its catalog and its canonical form. */
function developmentCatalogImported(): {
  readonly configuration: WorkloadConfiguration;
  readonly canonical: string;
} {
  const path = `${repositoryConfigurationRoot}chuggy-development.json`;
  const found = repositoryConfigurationImportReadiness({
    repository,
    commit,
    files: [{ path, kind: "File", content: readFileSync(path, "utf8") }],
    referenced: treeReferenced(),
  });
  if (found.readiness !== "Ready") assert.fail(JSON.stringify(found));
  const declared = found.declarations[0];
  if (declared === undefined || declared.configuration.version === 1)
    assert.fail("the development catalog is a catalog");
  return {
    configuration: declared.configuration,
    canonical: declared.canonical,
  };
}

test("the development catalog's approved plan is its standard plan, then one stage a Developer approves, and standard stays the default", () => {
  const { configuration } = developmentCatalogImported();
  const { standard, approved } = configuration.plans;
  assert.deepEqual(approved, [
    ...(standard ?? []),
    { name: "approval", evaluators: ["approval"] },
  ]);
  const approval = configuration.workloads["approval"];
  assert.equal(approval?.runner, "Approval");
  assert.ok(approval !== undefined && !("approvers" in approval));
  assert.equal(configuration.defaults?.evaluation, "standard");
});

test("the development catalog's rehearsal plan is its standard plan, then one stage whose commands hand a file back", () => {
  const { configuration } = developmentCatalogImported();
  const { standard, rehearsal } = configuration.plans;
  assert.deepEqual(rehearsal, [
    ...(standard ?? []),
    { name: "plan", evaluators: ["rehearsal-plan"] },
  ]);
  const plan = configuration.workloads["rehearsal-plan"];
  assert.equal(plan?.runner, "Commands");
  assert.deepEqual(
    plan !== undefined && "handoffs" in plan ? plan.handoffs : undefined,
    ["rehearsal/plan.md"],
  );
});

test("every file the development catalog's rehearsal hands back is an output its reader shows as Markdown", () => {
  const { configuration, canonical } = developmentCatalogImported();
  const plan = configuration.workloads["rehearsal-plan"];
  if (plan?.runner !== "Commands") assert.fail("the rehearsal runs commands");
  const outputs = configuredOutputs(asCanonicalConfiguration(canonical));
  const handoffs = plan.handoffs ?? [];
  assert.ok(handoffs.length > 0);
  for (const handoff of handoffs)
    assert.deepEqual(
      outputs
        .filter(({ path }) => path === handoff)
        .map(({ mediaType, renderer }) => ({ mediaType, renderer })),
      [{ mediaType: "text/markdown", renderer: "Markdown" }],
      handoff,
    );
});

/** A catalog of either version, its one finalizer landing by a pull request and carrying `extra`. */
function landingCatalog(version: 2 | 3, extra: object = {}): object {
  const worker = {
    mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
    setup: [],
    files: [],
  };
  return {
    version,
    image: "worker:v2",
    workloads: {
      build: { runner: "Agent", prompt: { text: "Build it." }, worker },
      review: { runner: "Agent", prompt: { text: "Review it." }, worker },
    },
    plans: { standard: [{ name: "review", evaluators: ["review"] }] },
    finalizers: {
      proposed: {
        ...(version === 2
          ? { landing: { mode: "PullRequest" } }
          : { finalization: { kind: "PullRequest" } }),
        ...extra,
      },
    },
    defaults: { work: "build", evaluation: "standard" },
  };
}

/** What importing one declaration of `declared` comes to: ready, or the faults it was refused for. */
function importedOne(declared: object): string | readonly string[] {
  const found = repositoryConfigurationImportReadiness({
    repository,
    commit,
    files: [
      {
        path: `${repositoryConfigurationRoot}one.json`,
        kind: "File",
        content: JSON.stringify({
          version: 1,
          name: "one",
          configuration: declared,
        }),
      },
    ],
  });
  return found.readiness === "Ready"
    ? found.readiness
    : found.faults.map(({ fault }) => fault);
}

test("an import naming a landing approval is refused ApprovalOutsidePlan, and the same configuration without it imports", () => {
  for (const asked of [true, false])
    assert.deepEqual(
      importedOne({ ...configuration, finalizationApprovalRequired: asked }),
      ["ApprovalOutsidePlan"],
      `version 1 asking ${String(asked)}`,
    );
  assert.equal(importedOne(configuration), "Ready");
  for (const version of [2, 3] as const) {
    for (const asked of [true, false])
      assert.deepEqual(
        importedOne(landingCatalog(version, { approvalRequired: asked })),
        ["ApprovalOutsidePlan"],
        `version ${String(version)} asking ${String(asked)}`,
      );
    assert.equal(
      importedOne(landingCatalog(version)),
      "Ready",
      `version ${String(version)}`,
    );
  }
});

test("one bad declaration refuses the snapshot without partial output", () => {
  const found = repositoryConfigurationImportReadiness({
    repository,
    commit,
    files: [
      declaration("work"),
      {
        ...declaration("review"),
        content: JSON.stringify({
          version: 1,
          name: "review",
          configuration: { version: 1, image: "worker:v1" },
        }),
      },
    ],
  });
  assert.deepEqual(found, {
    readiness: "Refused",
    faults: [
      {
        path: `${repositoryConfigurationRoot}review.json`,
        fault: "ConfigurationInvalid",
        configurationFault: "BriefingShapeMissing",
      },
    ],
  });
});

test("paths, symlinks, names, envelopes, and duplicates are refused", () => {
  const duplicateName = declaration(
    "same",
    `${repositoryConfigurationRoot}second.json`,
  );
  const found = repositoryConfigurationImportReadiness({
    repository,
    commit,
    files: [
      declaration("nested", `${repositoryConfigurationRoot}nested/value.json`),
      { ...declaration("link"), kind: "Symlink" },
      declaration("bad name"),
      {
        ...declaration("extra"),
        content: JSON.stringify({
          version: 1,
          name: "extra",
          configuration,
          extra: true,
        }),
      },
      declaration("same", `${repositoryConfigurationRoot}first.json`),
      duplicateName,
      duplicateName,
    ],
  });
  assert.equal(found.readiness, "Refused");
  assert.deepEqual(
    found.faults.map(({ fault }) => fault),
    [
      "PathInvalid",
      "SymlinkRefused",
      "NameInvalid",
      "EnvelopeInvalid",
      "DuplicateName",
      "DuplicatePath",
    ],
  );
});

test("the declaration collection is explicitly bounded", () => {
  const files = Array.from(
    { length: repositoryDeclarationsMax + 1 },
    (_, index) => declaration(`configuration-${String(index)}`),
  );
  assert.deepEqual(
    repositoryConfigurationImportReadiness({ repository, commit, files }),
    {
      readiness: "Refused",
      faults: [
        {
          path: repositoryConfigurationRoot,
          fault: "TooManyDeclarations",
        },
      ],
    },
  );
});

test("partition imports continue after one partition is refused", async () => {
  const first = { tenant: asTenantId("tenant"), project: asProjectId("first") };
  const second = {
    tenant: asTenantId("tenant"),
    project: asProjectId("second"),
  };
  const calls: string[] = [];
  const imports = await importRepositoryConfigurationPartitions({
    partitions: [first, second],
    repository,
    commit,
    authority: {
      kind: asAuthorityKind("Service"),
      subject: asAuthoritySubject("configuration-mirror-importer"),
    },
    ports: {
      bindings: {
        binding: (partition) => {
          calls.push(`binding:${partition.project}`);
          return Promise.resolve(
            partition.project === first.project
              ? undefined
              : {
                  partition,
                  repository,
                  recoveryEpoch: asRecoveryEpoch("epoch"),
                },
          );
        },
      },
      snapshots: {
        referenced: () => Promise.resolve({ read: "Referenced", files: [] }),

        snapshot: () => {
          calls.push("snapshot");
          return Promise.resolve({ read: "Snapshot", files: [] });
        },
      },
      store: {
        importRepositoryConfigurations: () => {
          calls.push("store");
          return Promise.resolve({ imported: "Imported" });
        },
      },
      attempts: {
        record: ({ partition, outcome }) => {
          calls.push(`kept:${partition.project}:${outcome.result}`);
          return Promise.resolve();
        },
      },
    },
  });
  assert.deepEqual(
    imports.map(({ outcome }) => outcome),
    [{ result: "RepositoryAbsent" }, { result: "Imported", declarations: 0 }],
  );
  assert.deepEqual(calls, [
    "binding:first",
    "binding:second",
    "snapshot",
    "store",
    "kept:second:Imported",
  ]);
});

/**
 * A binding read over a fixed set of bound repositories, recording every
 * repository it was asked for so a caller's election is visible.
 */
function boundRepositories(
  bound: ReadonlyMap<string, string>,
  asked: string[],
): ProjectRepositoryBindingRead {
  return {
    binding: (partition, forRepository) => {
      asked.push(String(forRepository));
      const epoch =
        forRepository === undefined ? undefined : bound.get(forRepository);
      return Promise.resolve(
        forRepository === undefined || epoch === undefined
          ? undefined
          : {
              partition,
              repository: forRepository,
              recoveryEpoch: asRecoveryEpoch(epoch),
            },
      );
    },
  };
}

test("each of one project's repositories imports against its own binding", async () => {
  const partition = {
    tenant: asTenantId("tenant"),
    project: asProjectId("one"),
  };
  const other = asRepositoryId("repository-two");
  const unbound = asRepositoryId("repository-unbound");
  const asked: string[] = [];
  const imported: string[] = [];
  const ports: RepositoryConfigurationImportPorts = {
    bindings: boundRepositories(
      new Map([
        [repository, "epoch-one"],
        [other, "epoch-two"],
      ]),
      asked,
    ),
    snapshots: {
      referenced: () => Promise.resolve({ read: "Referenced", files: [] }),

      snapshot: () => Promise.resolve({ read: "Snapshot", files: [] }),
    },
    store: {
      importRepositoryConfigurations: ({ binding }) => {
        imported.push(`${binding.repository}:${binding.recoveryEpoch}`);
        return Promise.resolve({ imported: "Imported" });
      },
    },
    attempts: { record: () => Promise.resolve() },
  };
  const outcomes: RepositoryConfigurationImportOutcome[] = [];
  for (const named of [repository, other, unbound])
    outcomes.push(
      ...(
        await importRepositoryConfigurationPartitions({
          partitions: [partition],
          repository: named,
          commit,
          authority: {
            kind: asAuthorityKind("Service"),
            subject: asAuthoritySubject("configuration-mirror-importer"),
          },
          ports,
        })
      ).map(({ outcome }) => outcome),
    );
  assert.deepEqual(outcomes, [
    { result: "Imported", declarations: 0 },
    { result: "Imported", declarations: 0 },
    { result: "RepositoryAbsent" },
  ]);
  assert.deepEqual(asked, [repository, other, unbound]);
  assert.deepEqual(imported, [`${repository}:epoch-one`, `${other}:epoch-two`]);
});

const chug = repositoryDeclarationRoot;

test("what an import reads none of is every entry under `.chug/` but the configuration directory, and each file in it that is not JSON", () => {
  assert.deepEqual(
    repositoryConfigurationIgnored({
      listing: {
        listed: "Entries",
        entries: [
          { path: `${chug}workloads`, directory: true },
          { path: repositoryConfigurationRoot.slice(0, -1), directory: true },
          { path: `${chug}project.yaml`, directory: false },
        ],
      },
      skipped: [`${repositoryConfigurationRoot}README.md`],
    }),
    {
      paths: [
        `${repositoryConfigurationRoot}README.md`,
        `${chug}project.yaml`,
        `${chug}workloads/`,
      ],
      truncated: false,
    },
  );
  assert.deepEqual(
    repositoryConfigurationIgnored({
      listing: {
        listed: "Entries",
        entries: [
          { path: repositoryConfigurationRoot.slice(0, -1), directory: false },
        ],
      },
      skipped: [],
    }),
    { paths: [repositoryConfigurationRoot.slice(0, -1)], truncated: false },
  );
});

test("an import that read everything under `.chug/`, or could not list it, names nothing", () => {
  const configurations = {
    path: repositoryConfigurationRoot.slice(0, -1),
    directory: true,
  };
  assert.equal(
    repositoryConfigurationIgnored({
      listing: { listed: "Entries", entries: [configurations] },
      skipped: [],
    }),
    undefined,
  );
  assert.equal(
    repositoryConfigurationIgnored({
      listing: { listed: "Entries", entries: [] },
      skipped: [],
    }),
    undefined,
  );
  assert.equal(
    repositoryConfigurationIgnored({
      listing: { listed: "Unlisted" },
      skipped: [`${repositoryConfigurationRoot}README.md`],
    }),
    undefined,
  );
});

test("what an import reads none of is bounded, and says where it names less than there is", () => {
  const many = Array.from(
    { length: repositoryConfigurationIgnoredAnsweredMax + 1 },
    (_, index) => ({
      path: `${chug}${String(index).padStart(3, "0")}.yaml`,
      directory: false,
    }),
  );
  const bounded = repositoryConfigurationIgnored({
    listing: { listed: "Entries", entries: many },
    skipped: [],
  });
  assert.deepEqual(bounded, {
    paths: many
      .slice(0, repositoryConfigurationIgnoredAnsweredMax)
      .map(({ path }) => path),
    truncated: true,
  });
  const exact = repositoryConfigurationIgnored({
    listing: { listed: "Entries", entries: many.slice(1) },
    skipped: [],
  });
  assert.equal(exact?.truncated, false);
  assert.equal(exact.paths.length, repositoryConfigurationIgnoredAnsweredMax);

  const long = `${chug}${"x".repeat(repositoryDeclarationPathCharsMax)}`;
  assert.deepEqual(
    repositoryConfigurationIgnored({
      listing: {
        listed: "Entries",
        entries: [
          { path: long, directory: false },
          { path: `${chug}project.yaml`, directory: false },
        ],
      },
      skipped: [],
    }),
    { paths: [`${chug}project.yaml`], truncated: true },
  );
  assert.deepEqual(
    repositoryConfigurationIgnored({
      listing: { listed: "Overflowed" },
      skipped: [`${repositoryConfigurationRoot}README.md`],
    }),
    { paths: [`${repositoryConfigurationRoot}README.md`], truncated: true },
  );
  assert.deepEqual(
    repositoryConfigurationIgnored({
      listing: { listed: "Overflowed" },
      skipped: [],
    }),
    { paths: [], truncated: true },
  );
});

/** One import of `repository` at `commit` against a snapshot that answers `read`. */
function importAgainst(
  read: RepositoryConfigurationSnapshotRead,
): Promise<RepositoryConfigurationImportOutcome> {
  const partition = {
    tenant: asTenantId("tenant"),
    project: asProjectId("one"),
  };
  return importRepositoryConfigurations({
    partition,
    repository,
    commit,
    authority: {
      kind: asAuthorityKind("Service"),
      subject: asAuthoritySubject("configuration-mirror-importer"),
    },
    ports: {
      bindings: boundRepositories(new Map([[repository, "epoch"]]), []),
      snapshots: {
        snapshot: () => Promise.resolve(read),
        referenced: () => Promise.resolve({ read: "Referenced", files: [] }),
      },
      store: {
        importRepositoryConfigurations: () =>
          Promise.resolve({ imported: "Imported" }),
      },
      attempts: { record: () => Promise.resolve() },
    },
  });
}

test("an import of a commit declaring none says what its `.chug/` holds instead", async () => {
  const ignored: RepositoryConfigurationIgnored = {
    paths: [`${chug}project.yaml`],
    truncated: false,
  };
  assert.deepEqual(
    await importAgainst({
      read: "Absent",
      absent: "ConfigurationDirectory",
      ignored,
    }),
    { result: "SnapshotAbsent", absent: "ConfigurationDirectory", ignored },
  );
  assert.deepEqual(
    await importAgainst({ read: "Absent", absent: "ConfigurationDirectory" }),
    { result: "SnapshotAbsent", absent: "ConfigurationDirectory" },
  );
  assert.deepEqual(await importAgainst({ read: "Snapshot", files: [] }), {
    result: "Imported",
    declarations: 0,
  });
});

test("a refused import keeps its first refusals and how many there were, and none is no refusal", () => {
  const refusals = Array.from(
    { length: repositoryConfigurationImportRefusalsKeptMax + 2 },
    (_, at) => ({
      path: `${repositoryConfigurationRoot}work-${String(at)}.json`,
      fault: "DocumentUnreadable" as const,
    }),
  );
  assert.deepEqual(repositoryConfigurationImportRefusalsKept(refusals), {
    refusals: refusals.slice(0, repositoryConfigurationImportRefusalsKeptMax),
    refusalCount: repositoryConfigurationImportRefusalsKeptMax + 2,
  });
  assert.deepEqual(
    repositoryConfigurationImportRefusalsKept(refusals.slice(0, 1)),
    {
      refusals: refusals.slice(0, 1),
      refusalCount: 1,
    },
  );
  assert.throws(
    () => repositoryConfigurationImportRefusalsKept([]),
    RangeError,
  );
});
