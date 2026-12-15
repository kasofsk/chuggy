import assert from "node:assert/strict";
import { test } from "node:test";

import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
  canonicalConfigurationOf,
  checkedDraftPageQuery,
  configurationRevisionSummary,
  draftPageLimitDefault,
  draftInitializationPolicy,
  bootstrapConfigurationRevision,
  configurationRepositoryOf,
  draftReleaseReadiness,
  draftReleaseRefusalCode,
  encodeDraftAuthoring,
  parseDraftAuthoring,
  releaseConfigurationReadiness,
  releaseConfigurationRepositoryOf,
  releasePairingFaults,
  ticketConfigurationReadiness,
  ticketProgramShort,
  type CanonicalConfiguration,
  type ReleaseConfigurationFault,
} from "../../src/interpreter/authoring.ts";
import { allTaskConfigurationFaults } from "../../src/contract/taskConfiguration.ts";
import { asBriefCheckLine } from "../../src/interpreter/ticketBrief.ts";
import { asRepositoryId } from "../../src/interpreter/finalizer.ts";
import { asPublicInstant } from "../../src/interpreter/publicResource.ts";
import {
  plainAuthoring,
  plainDefinitionOf,
  refinementInstance,
} from "../actor/harness.ts";
import { createTicketCommand } from "../../src/actor/command.ts";
import { encodeTicketCommand } from "../../src/generated/model-api.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import { nativeHttpPageItemsMax } from "../../src/contract/http.ts";
import { briefingLineCharsMax } from "../../src/contract/workerTask.ts";
import {
  encodeProjectCommand,
  parseProjectCommand,
} from "../../src/interpreter/wire.ts";

const readyConfiguration = asCanonicalConfiguration(
  '{"brief":{"acceptanceCriteria":["It works."],"constraints":[],"motivation":["It matters."]},"image":"worker:v1","practices":[],"review":{"instructions":[]},"version":1,"work":{"instructions":[]},"worker":{"files":[],"mode":{"agent":"Claude","arguments":[],"type":"SingleAgent"},"setup":[]}}',
);

test("draft authoring round-trips through the generated domain codec", () => {
  assert.deepEqual(
    parseDraftAuthoring(encodeDraftAuthoring(plainAuthoring)),
    plainAuthoring,
  );
  assert.throws(
    () =>
      parseDraftAuthoring(
        '{"dependencies":[1],"program":[{"key":0,"evaluators":[]}]}',
      ),
    /unreadable/,
    "stored text no author could have written is refused, not read",
  );
});

test("draft initialization exposes deployment choices with server defaults", () => {
  const policy = draftInitializationPolicy(refinementInstance);
  assert.deepEqual(policy.defaults, {
    deps: new Set(),
    prog: [{ key: 1, evaluators: [{ key: refinementInstance.nTasks }] }],
  });
  assert.deepEqual(policy.choices, {
    programStagesMax: refinementInstance.maxStages,
    evaluatorsMax: refinementInstance.nTasks,
  });
});

/** The two bounds coincide at the reference instance, so each is pinned where they differ. */
test("the evaluator bound is the task bound, not the stage bound", () => {
  const policy = draftInitializationPolicy({
    ...refinementInstance,
    nTasks: 3,
    maxStages: 2,
  });
  assert.deepEqual(policy.choices, { programStagesMax: 2, evaluatorsMax: 3 });
});

test("a version 1 configuration listing no evaluations leaves a program the domain's bound", () => {
  const readiness = releaseConfigurationReadiness(
    canonicalConfigurationOf(JSON.parse(readyConfiguration) as unknown),
  );
  assert.equal(readiness.readiness, "Ready");
  if (readiness.readiness !== "Ready" || readiness.configuration.version !== 1)
    return;
  assert.equal(readiness.configuration.evaluations, undefined);
  assert.equal(
    draftInitializationPolicy(
      { ...refinementInstance, maxStages: 4 },
      { version: 1, configuration: readiness.configuration },
    ).choices.programStagesMax,
    4,
  );
});

test("stage-specific configuration bounds the authored evaluation program", () => {
  const parsed = JSON.parse(readyConfiguration) as Record<string, unknown>;
  const readiness = releaseConfigurationReadiness(
    canonicalConfigurationOf({
      ...parsed,
      evaluations: [
        { instructions: ["Review."], practices: [] },
        { instructions: ["Test."], practices: [] },
      ],
    }),
  );
  assert.equal(readiness.readiness, "Ready");
  if (readiness.readiness !== "Ready" || readiness.configuration.version !== 1)
    return;
  const ticket = {
    version: 1,
    configuration: readiness.configuration,
  } as const;
  assert.equal(
    draftInitializationPolicy({ ...refinementInstance, maxStages: 4 }, ticket)
      .choices.programStagesMax,
    2,
  );
  assert.deepEqual(
    draftInitializationPolicy({ ...refinementInstance, maxStages: 4 }, ticket)
      .defaults.prog,
    [
      { key: 1, evaluators: [{ key: 1 }] },
      { key: 2, evaluators: [{ key: 1 }] },
    ],
  );
});

test("configuration must be canonical, bounded, and secret-free", () => {
  assert.equal(
    asCanonicalConfiguration('{"image":"worker:v1","limits":{"cpu":2}}'),
    '{"image":"worker:v1","limits":{"cpu":2}}',
  );
  assert.throws(
    () => asCanonicalConfiguration('{"limits":{},"image":"worker:v1"}'),
    /canonically encoded/,
  );
  assert.throws(
    () => asCanonicalConfiguration('{"apiToken":"value"}'),
    /secret-bearing/,
  );
  assert.equal(
    asCanonicalConfiguration('{"authority":{"credentials":["workspace"]}}'),
    '{"authority":{"credentials":["workspace"]}}',
  );
  assert.throws(
    () => asCanonicalConfiguration('{"credentialValue":"value"}'),
    /secret-bearing/,
  );
  assert.throws(() => asCanonicalConfiguration("not-json"), SyntaxError);
});

test("release readiness is stricter than structurally valid draft configuration", () => {
  assert.deepEqual(
    releaseConfigurationReadiness(asCanonicalConfiguration("{}")),
    {
      readiness: "Incomplete",
      fault: "ReleaseShapeInvalid",
    },
  );
  assert.equal(
    releaseConfigurationReadiness(readyConfiguration).readiness,
    "Ready",
  );
  assert.deepEqual(
    releaseConfigurationReadiness(
      asCanonicalConfiguration('{"image":"worker:v1","version":1}'),
    ),
    { readiness: "Incomplete", fault: "BriefingShapeMissing" },
  );
});

test("a present invalid worker mode is not interpreted as a legacy worker", () => {
  const parsed = JSON.parse(readyConfiguration) as Record<string, unknown>;
  assert.deepEqual(
    releaseConfigurationReadiness(
      canonicalConfigurationOf({
        ...parsed,
        worker: {
          mode: { type: "Unknown" },
          arguments: [],
          setup: [],
          files: [],
        },
      }),
    ),
    { readiness: "Incomplete", fault: "WorkerInvalid" },
  );
});

/** The ready fixture with no worker, `stages` laid over it. */
function workerlessConfiguration(
  stages: Readonly<Record<string, unknown>>,
): CanonicalConfiguration {
  const parsed = JSON.parse(readyConfiguration) as Record<string, unknown>;
  return canonicalConfigurationOf({
    ...Object.fromEntries(
      Object.entries(parsed).filter(([key]) => key !== "worker"),
    ),
    ...stages,
  });
}

const commandedWork = { commands: ["./work.sh"] };
const commandedCheck = { purpose: "Check", checks: [".chug/tasks/ci.sh"] };

test("a stage that briefs an agent with no worker to run it is not releasable", () => {
  for (const [stages, which] of [
    [{ evaluations: [commandedCheck] }, "a briefed work stage"],
    [{ work: commandedWork }, "the review block where no stage is indexed"],
    [
      {
        work: commandedWork,
        evaluations: [
          commandedCheck,
          { purpose: "Review", instructions: ["Review it."], practices: [] },
        ],
      },
      "a briefed evaluation stage",
    ],
    [
      {
        work: commandedWork,
        evaluations: [
          { purpose: "Check", instructions: ["Check it."], practices: [] },
        ],
      },
      "a check stage that briefs an agent",
    ],
  ] as const) {
    assert.deepEqual(
      releaseConfigurationReadiness(workerlessConfiguration(stages)),
      { readiness: "Incomplete", fault: "WorkerUndeclared" },
      which,
    );
    assert.deepEqual(
      releaseConfigurationReadiness(workerlessConfiguration(stages), {
        checks: [asBriefCheckLine("npm test", 0)],
      }),
      { readiness: "Incomplete", fault: "WorkerUndeclared" },
      `${which}, refused for itself before any pairing`,
    );
  }
});

test("a configuration whose every stage runs commands is releasable with no worker", () => {
  const readiness = releaseConfigurationReadiness(
    workerlessConfiguration({
      work: commandedWork,
      evaluations: [commandedCheck],
    }),
    { checks: [asBriefCheckLine("npm test", 0)] },
  );
  assert.equal(readiness.readiness, "Ready");
});

test("a configuration commanding no check stage refuses a brief that appends check lines", () => {
  const parsed = JSON.parse(readyConfiguration) as Record<string, unknown>;
  const commanding = canonicalConfigurationOf({
    ...parsed,
    evaluations: [
      { purpose: "Review", instructions: ["Review it."], practices: [] },
      { purpose: "Check", checks: [".chug/tasks/ci.sh"] },
    ],
  });
  const appending = { checks: [asBriefCheckLine("npm test", 0)] };
  assert.deepEqual(
    releaseConfigurationReadiness(readyConfiguration, appending),
    { readiness: "Incomplete", fault: "BriefChecksUncommanded" },
  );
  assert.equal(
    releaseConfigurationReadiness(commanding, appending).readiness,
    "Ready",
    "a configuration commanding a check stage takes the lines",
  );
  assert.equal(
    releaseConfigurationReadiness(readyConfiguration, { checks: [] }).readiness,
    "Ready",
    "a brief appending nothing is released against either",
  );
  assert.equal(
    releaseConfigurationReadiness(
      canonicalConfigurationOf({
        ...parsed,
        evaluations: [
          { purpose: "Check", instructions: ["Run it."], practices: [] },
        ],
      }),
      appending,
    ).readiness,
    "Incomplete",
    "a check stage that briefs an agent commands nothing for a ticket to join",
  );
  assert.deepEqual(
    releaseConfigurationReadiness(
      canonicalConfigurationOf({
        ...parsed,
        work: { commands: [".chug/tasks/ci.sh"] },
      }),
      appending,
    ),
    { readiness: "Incomplete", fault: "BriefChecksUncommanded" },
    "a commanded work stage is not a stage a ticket's check lines may join",
  );
});

const firstRepository = asRepositoryId("repository-one");
const secondRepository = asRepositoryId("repository-two");

test("a release refuses a brief that names no repository at all", () => {
  assert.deepEqual(
    draftReleaseReadiness(
      readyConfiguration,
      { checks: [], repository: firstRepository },
      undefined,
      undefined,
    ).readiness,
    "Ready",
  );
  assert.deepEqual(
    draftReleaseReadiness(
      readyConfiguration,
      { checks: [] },
      undefined,
      undefined,
    ),
    { readiness: "Incomplete", fault: "BriefNamesNoRepository" },
  );
  assert.deepEqual(
    draftReleaseReadiness(readyConfiguration, undefined, undefined, undefined),
    { readiness: "Incomplete", fault: "BriefNamesNoRepository" },
    "a draft written before briefs existed names none either",
  );
});

test("a release refuses a configuration imported from another repository", () => {
  assert.deepEqual(
    draftReleaseReadiness(
      readyConfiguration,
      { checks: [], repository: firstRepository },
      { from: "Imported", repository: secondRepository },
      undefined,
    ),
    { readiness: "Incomplete", fault: "ConfigurationFromAnotherRepository" },
  );
  for (const repository of [firstRepository, secondRepository]) {
    assert.equal(
      draftReleaseReadiness(
        readyConfiguration,
        { checks: [], repository },
        { from: "Imported", repository },
        undefined,
      ).readiness,
      "Ready",
      "an imported configuration releases from the repository it was read in",
    );
    assert.equal(
      draftReleaseReadiness(
        readyConfiguration,
        { checks: [], repository },
        undefined,
        undefined,
      ).readiness,
      "Ready",
      "and an authored one releases from either binding, privileging neither",
    );
  }
});

test("a release under a bootstrap is refused for any repository but the one it was authored for", () => {
  const revision = bootstrapConfigurationRevision(firstRepository);
  const bootstrap = configurationRepositoryOf(revision, undefined);
  assert.deepEqual(bootstrap, { from: "Bootstrap", revision });
  assert.deepEqual(
    draftReleaseReadiness(
      readyConfiguration,
      { checks: [], repository: secondRepository },
      bootstrap,
      undefined,
    ),
    { readiness: "Incomplete", fault: "ConfigurationFromAnotherRepository" },
  );
  assert.equal(
    draftReleaseReadiness(
      readyConfiguration,
      { checks: [], repository: firstRepository },
      bootstrap,
      undefined,
    ).readiness,
    "Ready",
  );
  assert.deepEqual(configurationRepositoryOf(revision, secondRepository), {
    from: "Imported",
    repository: secondRepository,
  });
});

test("the one bootstrap a project held before each repository had its own releases in no repository", () => {
  const orphan = asConfigurationRevisionId("bootstrap");
  for (const repository of [firstRepository, secondRepository])
    assert.deepEqual(
      draftReleaseReadiness(
        readyConfiguration,
        { checks: [], repository },
        releaseConfigurationRepositoryOf(orphan, undefined),
        undefined,
      ),
      { readiness: "Incomplete", fault: "ConfigurationFromAnotherRepository" },
    );
  assert.equal(
    configurationRepositoryOf(orphan, undefined),
    undefined,
    "a ticket already released under it is judged as under any authored revision",
  );
  assert.deepEqual(
    releaseConfigurationRepositoryOf(orphan, secondRepository),
    { from: "Imported", repository: secondRepository },
    "a revision imported under the name is scoped by its repository",
  );
  const revision = bootstrapConfigurationRevision(firstRepository);
  assert.deepEqual(
    releaseConfigurationRepositoryOf(revision, undefined),
    configurationRepositoryOf(revision, undefined),
  );
  assert.equal(
    configurationRepositoryOf(
      asConfigurationRevisionId("repository:0a1b2c3:bootstrap"),
      undefined,
    ),
    undefined,
    "a revision that merely ends in the bootstrap's name is not one",
  );
});

test("the configuration's own refusals are answered before the repository's", () => {
  const uncommanded = {
    readiness: "Incomplete",
    fault: "BriefChecksUncommanded",
  };
  assert.deepEqual(
    draftReleaseReadiness(
      readyConfiguration,
      { checks: [asBriefCheckLine("npm test", 0)] },
      undefined,
      undefined,
    ),
    uncommanded,
    "before a brief that names no repository",
  );
  assert.deepEqual(
    draftReleaseReadiness(
      readyConfiguration,
      {
        checks: [asBriefCheckLine("npm test", 0)],
        repository: firstRepository,
      },
      { from: "Imported", repository: secondRepository },
      undefined,
    ),
    uncommanded,
    "and before a configuration read in another repository",
  );
});

/** A document reviewing in its first stage and running commands in its second. */
const reviewedThenChecked = canonicalConfigurationOf({
  ...(JSON.parse(readyConfiguration) as Record<string, unknown>),
  evaluations: [
    { purpose: "Review", instructions: ["Review it."], practices: [] },
    { purpose: "Check", checks: [".chug/tasks/ci.sh"] },
  ],
});

/** A program whose Nth stage draws the evaluator keys at N. */
function programOf(stages: readonly (readonly number[])[]) {
  return stages.map((evaluators, index) => ({
    key: index + 1,
    evaluators: evaluators.map((key) => ({ key })),
  }));
}

test("a document's program runs less than it plans where it runs no stage under one of its evaluations, whatever its evaluators", () => {
  const ticketOf = (configuration: CanonicalConfiguration) => {
    const readiness = ticketConfigurationReadiness(
      configuration,
      undefined,
      undefined,
      undefined,
    );
    assert.equal(readiness.readiness, "Ready");
    if (readiness.readiness !== "Ready") throw new Error("not ready");
    return readiness.ticket;
  };
  const planned = ticketOf(reviewedThenChecked);
  assert.equal(ticketProgramShort(planned, programOf([[1], [1]])), false);
  assert.equal(
    ticketProgramShort(planned, programOf([[1, 2], [3]])),
    false,
    "a stage runs its one block whatever evaluator keys it lists",
  );
  assert.equal(ticketProgramShort(planned, programOf([[1]])), true);
  assert.equal(
    ticketProgramShort(planned, programOf([[1], []])),
    true,
    "a stage drawn with no evaluator runs nothing",
  );
  assert.equal(
    ticketProgramShort(ticketOf(readyConfiguration), programOf([[1]])),
    false,
    "a document listing no evaluations plans none",
  );
});

test("a document's program whose stages are not keyed by their place in it is refused under its own fault", () => {
  const readiness = draftReleaseReadiness(
    reviewedThenChecked,
    { checks: [], repository: firstRepository },
    undefined,
    undefined,
    undefined,
    [{ key: 2, evaluators: [{ key: 1 }] }],
  );
  assert.deepEqual(readiness, {
    readiness: "Incomplete",
    fault: "ProgramStageOutOfPosition",
  });
});

test("a document's program leaving out the stage a brief's checks join is refused under its own fault", () => {
  const checked = {
    checks: [asBriefCheckLine("npm test", 0)],
    repository: firstRepository,
  };
  const fault = (
    stages: readonly (readonly number[])[],
    brief: Parameters<typeof draftReleaseReadiness>[1] = checked,
  ) => {
    const readiness = draftReleaseReadiness(
      reviewedThenChecked,
      brief,
      undefined,
      undefined,
      undefined,
      programOf(stages),
    );
    return readiness.readiness === "Ready" ? "Ready" : readiness.fault;
  };
  assert.equal(fault([[1], [1]]), "Ready");
  assert.equal(fault([[1]]), "ProgramSkipsBriefChecks");
  assert.equal(fault([[1], []]), "ProgramSkipsBriefChecks");
  assert.equal(
    fault([[1]], { checks: [], repository: firstRepository }),
    "Ready",
    "a brief carrying no checks has nothing to leave out",
  );
});

test("a release is refused under a pairing fault's own code, and as ConfigurationInvalid for a fault of the document", () => {
  for (const fault of releasePairingFaults)
    assert.equal(draftReleaseRefusalCode(fault), fault);
  const documentFaults: readonly ReleaseConfigurationFault[] = [
    "ReleaseShapeInvalid",
    "WorkerUndeclared",
    ...allTaskConfigurationFaults,
  ];
  for (const fault of documentFaults)
    assert.equal(draftReleaseRefusalCode(fault), "ConfigurationInvalid", fault);
});

test("release readiness names briefing and practice refusals", () => {
  const parsed = JSON.parse(readyConfiguration) as Record<string, unknown>;
  assert.deepEqual(
    releaseConfigurationReadiness(
      asCanonicalConfiguration(
        JSON.stringify({
          ...parsed,
          brief: { acceptanceCriteria: [], constraints: [], motivation: [] },
        }),
      ),
    ),
    { readiness: "Incomplete", fault: "EmptyBrief" },
  );
  for (const [practices, fault] of [
    [["Nonsense"], "UnknownPractice"],
    [["AcceptanceCriteria", "AcceptanceCriteria"], "DuplicatePractice"],
  ] as const) {
    assert.deepEqual(
      releaseConfigurationReadiness(
        asCanonicalConfiguration(JSON.stringify({ ...parsed, practices })),
      ),
      { readiness: "Incomplete", fault },
    );
  }
});

test("configuration summaries expose registry fields without canonical content", () => {
  const base = {
    revision: asConfigurationRevisionId("revision"),
    digest: "digest",
    createdAt: asPublicInstant("2026-08-24T12:00:00Z"),
    provenance: { source: "Authored" } as const,
  };
  assert.deepEqual(
    configurationRevisionSummary({ ...base, canonical: readyConfiguration }),
    {
      ...base,
      readiness: "Ready",
      image: "worker:v1",
      practices: [],
      workInstructionsCount: 0,
      reviewInstructionsCount: 0,
      evaluationStagesCount: 0,
    },
  );
  assert.deepEqual(
    configurationRevisionSummary({
      ...base,
      canonical: asCanonicalConfiguration("{}"),
    }),
    { ...base, readiness: "Incomplete" },
  );
  const commanded = configurationRevisionSummary({
    ...base,
    canonical: canonicalConfigurationOf({
      ...JSON.parse(readyConfiguration),
      work: { commands: [".chug/tasks/ci.sh"] },
    }),
  });
  assert.equal(
    commanded.readiness === "Ready" ? commanded.workInstructionsCount : -1,
    0,
    "a work stage that briefs nobody is summarised rather than read for instructions",
  );
});

/** The ready document with whichever of its fields a case varies. */
function summaryOf(fields: Record<string, unknown>) {
  const summary = configurationRevisionSummary({
    revision: asConfigurationRevisionId("revision"),
    digest: "digest",
    createdAt: asPublicInstant("2026-08-24T12:00:00Z"),
    provenance: { source: "Authored" },
    canonical: canonicalConfigurationOf({
      ...JSON.parse(readyConfiguration),
      ...fields,
    }),
  });
  return summary.readiness === "Ready"
    ? {
        finalization: "finalization" in summary,
        evaluationStagesCount: summary.evaluationStagesCount,
      }
    : summary.readiness;
}

test("a summary answers how many evaluation stages its revision runs", () => {
  assert.deepEqual(summaryOf({}), {
    finalization: false,
    evaluationStagesCount: 0,
  });
  assert.deepEqual(
    summaryOf({
      evaluations: [
        { purpose: "Review", instructions: ["Review it."], practices: [] },
        { purpose: "Check", checks: [".chug/tasks/ci.sh"] },
      ],
    }),
    { finalization: false, evaluationStagesCount: 2 },
  );
});

test("a stored version 1 revision naming finalizationApprovalRequired reads Ready and says nothing of approval", () => {
  for (const asked of [true, false, "yes"])
    assert.deepEqual(
      summaryOf({ finalizationApprovalRequired: asked }),
      { finalization: false, evaluationStagesCount: 0 },
      String(asked),
    );
});

test("a raw CreateTicket is not a public Decide command", () => {
  const raw = JSON.stringify({
    version: 1,
    command: "Decide",
    ticketCommand: encodeTicketCommand(
      createTicketCommand(plainDefinitionOf(7)),
    ),
  });
  assert.equal(parseProjectCommand(raw).parsed, "Refused");
});

test("ReleaseDraft round-trips as a revision-fenced public command", () => {
  const command = {
    version: 1 as const,
    command: "ReleaseDraft" as const,
    ticket: asTicketId(7),
    authoringVersion: 3,
    configurationRevision: asConfigurationRevisionId("config-3"),
  };
  assert.deepEqual(parseProjectCommand(encodeProjectCommand(command)), {
    parsed: "Ok",
    value: command,
  });
});

test("a draft page is refused outside the wire's own page bound", () => {
  const cursor = asTicketId(4);
  assert.deepEqual(checkedDraftPageQuery({ limit: 1 }), { limit: 1 });
  assert.deepEqual(
    checkedDraftPageQuery({ cursor, limit: draftPageLimitDefault }),
    {
      cursor,
      limit: draftPageLimitDefault,
    },
  );
  assert.deepEqual(checkedDraftPageQuery({ limit: nativeHttpPageItemsMax }), {
    limit: nativeHttpPageItemsMax,
  });
  for (const limit of [0, -1, 1.5, nativeHttpPageItemsMax + 1])
    assert.throws(() => checkedDraftPageQuery({ limit }), RangeError);
  assert.ok(draftPageLimitDefault <= nativeHttpPageItemsMax);
});

test("a release judges the configuration its overrides make, and refuses one they leave unready", () => {
  const brief = { checks: [], repository: firstRepository };
  const codex = {
    type: "SingleAgent" as const,
    agent: "Codex" as const,
    arguments: [],
    model: "gpt-5-codex",
  };
  const overridden = draftReleaseReadiness(
    readyConfiguration,
    brief,
    undefined,
    { worker: { mode: codex } },
  );
  assert.equal(overridden.readiness, "Ready");
  if (overridden.readiness === "Ready" && overridden.ticket.version === 1)
    assert.deepEqual(overridden.ticket.configuration.worker, {
      files: [],
      mode: codex,
      setup: [],
    });
  assert.deepEqual(
    draftReleaseReadiness(readyConfiguration, brief, undefined, {
      work: { instructions: ["x".repeat(briefingLineCharsMax + 1)] },
    }),
    { readiness: "Incomplete", fault: "TextTooLong" },
    "a line over the bound is unready whichever of the two said it",
  );
  assert.deepEqual(
    draftReleaseReadiness(readyConfiguration, brief, undefined, {
      brief: { motivation: [], acceptanceCriteria: [] },
    }),
    { readiness: "Incomplete", fault: "EmptyBrief" },
  );
});

/** A catalog whose one plan runs `stages`, each an evaluator's workload name, beside a work that lists no credential. */
function connectorCatalog(stages: readonly string[]): string {
  return canonicalConfigurationOf({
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
      tests: { runner: "Commands", commands: ["npm test"] },
      deploy: {
        runner: "Commands",
        commands: ["./deploy.sh"],
        authority: { credentials: ["chuggy.connector.deploy"] },
      },
    },
    plans: {
      standard: stages.map((name) => ({ name, evaluators: [name] })),
    },
    defaults: { work: "build", evaluation: "standard" },
  });
}

test("a brief's checks joining a first Commands evaluator that lists a connector's credential are refused, and any other pairing is ready", () => {
  const checked = {
    checks: [asBriefCheckLine("npm test", 0)],
    repository: firstRepository,
  };
  const readiness = (stages: readonly string[], brief: typeof checked) =>
    draftReleaseReadiness(
      asCanonicalConfiguration(connectorCatalog(stages)),
      brief,
      undefined,
      undefined,
    ).readiness === "Ready"
      ? "Ready"
      : "Incomplete";
  assert.deepEqual(
    draftReleaseReadiness(
      asCanonicalConfiguration(connectorCatalog(["deploy", "tests"])),
      checked,
      undefined,
      undefined,
    ),
    { readiness: "Incomplete", fault: "BriefChecksReachConnectorWorkload" },
  );
  assert.equal(
    readiness(["tests", "deploy"], checked),
    "Ready",
    "a first evaluator that is not a connector's, ahead of one that is",
  );
  assert.equal(
    readiness(["deploy"], { ...checked, checks: [] }),
    "Ready",
    "no checks at all",
  );
});
