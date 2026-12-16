import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  dispatchTicketCommand,
  reportFinalizationResultCommand,
  createTicketCommand,
  resumeTicketCommand,
  reportTaskTerminalCommand,
  revokeTicketCommand,
  type TicketCommand,
} from "../../src/actor/command.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import { finalizationOf } from "../../src/domain/ticket.ts";
import { phaseOf } from "../../src/domain/phase.ts";
import type { Config } from "../../src/domain/config.ts";
import type { EvaluationFailurePolicy } from "../../src/domain/deciders.ts";
import {
  allBlockedReasons,
  type BlockedReason,
} from "../../src/interpreter/executionScheduler.ts";
import {
  actorInit,
  journalStep,
  memoryGraph,
  memoryLedgers,
  type ActorState,
} from "../../src/actor/state.ts";
import { storedAtCurrentSemantics } from "../../src/actor/journal.ts";
import {
  asOperationTicketCommand,
  asOperationId,
  classifyCommand,
} from "../../src/interpreter/operationInbox.ts";
import type { DecisionInput } from "../../src/interpreter/projectDiscovery.ts";
import type {
  Decision,
  ExecutionRequestPlan,
  ProjectDecision,
} from "../../src/interpreter/projectDecision.ts";
import type { ProjectStore } from "../../src/interpreter/projectStore.ts";
import {
  asOwnerId,
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type GitEvidence,
} from "../../src/interpreter/finalizer.ts";
import {
  projectTicketWriterRun,
  projectionChanges,
  projectWriterDecide,
  type ProjectDecided,
  type ProjectMemory,
  type ProjectTicketWriter,
} from "../../src/interpreter/projectWriter.ts";
import {
  silentTicketServiceMetrics,
  sourceDeferralPassesMax,
  ticketServiceDefaults,
} from "../../src/interpreter/ticketService.ts";
import type { ExecutionSourceObservationPort } from "../../src/interpreter/executionSource.ts";
import type { DependencyPinningPort } from "../../src/interpreter/dependencyDelivery.ts";
import { inputBundleReferencesOf } from "../../src/interpreter/decisionPlan.ts";
import { depArtifacts } from "../../src/domain/enablement.ts";
import {
  asDraftBrief,
  type TicketBriefPort,
} from "../../src/interpreter/ticketBrief.ts";
import {
  deriveDispatchCandidates,
  dispatchViewDigest,
} from "../../src/interpreter/dispatchView.ts";
import type { ProjectCommand } from "../../src/interpreter/projectCommand.ts";
import { executionSourceObservation } from "../../src/interpreter/executionSourceObservation.ts";
import {
  asResultManifestId,
  digestFold,
} from "../../src/interpreter/resultManifest.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import { evaluationTaskOf, workTaskIdentity } from "../../src/domain/task.ts";
import type { TaskIdentity } from "../../src/domain/generated/modelTypes.ts";
import {
  journaledEventOf,
  plainDefinitionOf,
  plainPolicy,
  refinementInstance,
} from "../actor/harness.ts";
import {
  aDispatchSource,
  anAcceptedSource,
  evaluatorOf,
  releasedTicketOf,
} from "../../src/domain/config.ts";
import {
  id,
  judgedReport,
  producedReport,
  stoppedReport,
} from "../domain/fixtures.ts";

function stepped(
  config: Config,
  state: ActorState,
  event: TicketCommand,
  policy: EvaluationFailurePolicy = plainPolicy,
): ActorState {
  return journalStep(config, state, event, policy);
}

const partition = {
  tenant: asTenantId("tenant"),
  project: asProjectId("project"),
};

const testReworkCap = { cyclesMax: 2 };
const contracts = new Map([
  [
    id(1),
    {
      configurationRevision: "revision",
      configurationDigest: "digest",
      configurationCanonical: '{"worker":"one"}',
    },
  ],
]);

function memoryOf(state: ActorState): Pick<ProjectMemory, "graph" | "ledgers"> {
  return { graph: memoryGraph(state), ledgers: memoryLedgers(state) };
}

function releasedMemory(head = 1): ProjectMemory {
  const released = stepped(
    refinementInstance,
    actorInit(),
    createTicketCommand(plainDefinitionOf(1)),
  );
  return {
    lease: {
      partition,
      owner: asOwnerId("owner"),
      fencingEpoch: 1,
      recoveryEpoch: asRecoveryEpoch("epoch"),
      head,
    },
    ...memoryOf(released),
    ticketVersions: new Map([[id(1), 1]]),
    dispatchContracts: contracts,
  };
}

function operationInput(command: ProjectCommand): DecisionInput {
  return {
    partition,
    ordinal: 1,
    deferredPasses: 0,
    priority: classifyCommand(command).priority,
    source: {
      kind: "Operation",
      operation: asOperationId("operation"),
      command,
    },
  };
}

const observedCommit = asGitObjectId("a".repeat(40));

const readableSources: ExecutionSourceObservationPort = {
  observe: () =>
    Promise.resolve({
      observed: "Source",
      source: {
        reference: digestFold(observedCommit),
        repository: asRepositoryId("repository"),
        commit: observedCommit,
      },
    }),
  spawnSource: () => Promise.resolve(undefined),
};

const unbriefedTickets: TicketBriefPort = {
  brief: () => Promise.resolve(undefined),
};

const noProjectArtifacts: ProjectTicketWriter["projectArtifacts"] = {
  readArtifact: () => Promise.resolve({ read: "NotFound" }),
};

const noDependencyPins: DependencyPinningPort = {
  pins: () => Promise.resolve({ results: [], ancestors: [], nonAncestors: [] }),
};

async function decidedWith(
  memory: ProjectMemory,
  input: DecisionInput,
  executionSources: ExecutionSourceObservationPort = readableSources,
  ticketBriefs: TicketBriefPort = unbriefedTickets,
  policy: Partial<Pick<ProjectTicketWriter, "config" | "rework">> = {},
  projectArtifacts: ProjectTicketWriter["projectArtifacts"] = noProjectArtifacts,
  dependencyPinning: DependencyPinningPort = noDependencyPins,
): Promise<{
  readonly offered: Decision | undefined;
  readonly result: ProjectDecided;
}> {
  let offered: Decision | undefined;
  const decisions: ProjectDecision = {
    decide: (decision) => {
      offered = decision;
      return Promise.resolve(
        decision.outcome.outcome === "Deferred"
          ? { decided: "Deferred" }
          : { decided: "Refused" },
      );
    },
  };
  const result = await projectWriterDecide(
    {
      config: refinementInstance,
      rework: testReworkCap,
      ...policy,
      store: {} as ProjectStore,
      decisions,
      ticketBriefs,
      executionSources,
      projectArtifacts,
      dependencyPinning,
    },
    memory,
    input,
  );
  return { offered, result };
}

async function planned(
  memory: ProjectMemory,
  command: ProjectCommand,
  executionSources?: ExecutionSourceObservationPort,
  ticketBriefs?: TicketBriefPort,
  policy?: Partial<Pick<ProjectTicketWriter, "config" | "rework">>,
  projectArtifacts?: ProjectTicketWriter["projectArtifacts"],
): Promise<Decision> {
  const { offered } = await decidedWith(
    memory,
    operationInput(command),
    executionSources,
    ticketBriefs,
    policy,
    projectArtifacts,
  );
  assert.ok(offered !== undefined);
  return offered;
}

function recordingSources(
  into: Parameters<ExecutionSourceObservationPort["observe"]>[0][],
): ExecutionSourceObservationPort {
  return {
    observe: (request) => {
      into.push(request);
      return Promise.resolve({
        observed: "Source",
        source: {
          reference: digestFold(observedCommit),
          repository: request.repository ?? asRepositoryId("repository"),
          commit: observedCommit,
          ref: asGitRefName(request.ref ?? "refs/heads/main"),
        },
      });
    },
    spawnSource: () => Promise.resolve(undefined),
  };
}

const manualDispatch: ProjectCommand = {
  version: 1,
  command: "ManualDispatch",
  ticket: id(1),
  expectedTicketVersion: 1,
};

test("a source observation is gathered before a spawn bundle is materialized", async () => {
  const observed: Parameters<ExecutionSourceObservationPort["observe"]>[0][] =
    [];
  const decision = await planned(
    releasedMemory(),
    manualDispatch,
    recordingSources(observed),
  );
  assert.deepEqual(observed, [{ partition, ticket: id(1) }]);
  assert.deepEqual(
    decision.outcome.outcome === "Journaled"
      ? decision.outcome.materialization.execution[0]?.bundle?.source
      : undefined,
    {
      repository: "repository",
      targetRef: "refs/heads/main",
      targetCommit: "a".repeat(40),
      manifests: [],
      changeBase: "a".repeat(40),
    },
  );
});

test("manual dispatch distinguishes a stale ticket from a disabled ticket", async () => {
  const decision = await planned(
    releasedMemory(),
    {
      version: 1,
      command: "ManualDispatch",
      ticket: id(1),
      expectedTicketVersion: 2,
    },
    {
      observe: () => {
        throw new Error("a stale command must not observe Git");
      },
      spawnSource: () => Promise.resolve(undefined),
    },
  );
  assert.deepEqual(decision.outcome, {
    outcome: "Refused",
    refusal: { type: "TicketChanged" },
  });
});

test("a revocation fenced to a revision is taken at that revision and refused past it", async () => {
  const memory = releasedMemory();
  assert.equal(ticketAt(memory.graph, id(1)).revision, 1);
  const ticketCommand = asOperationTicketCommand(revokeTicketCommand(id(1)));
  const revocation = async (expectedRevision: number) => {
    const input = operationInput({
      version: 1,
      command: "Decide",
      ticketCommand,
      expectedRevision,
    });
    const { offered } = await decidedWith(memory, {
      ...input,
      source: { ...input.source, ticketCommand },
    });
    return offered?.outcome.outcome === "Refused"
      ? offered.outcome.refusal
      : offered?.outcome.outcome;
  };
  assert.deepEqual(await revocation(2), { type: "TicketChanged" });
  assert.equal(await revocation(1), "Journaled");
});

test("a dispatch over an undone dependency is refused naming it", async () => {
  let state = actorInit();
  for (const definition of [
    plainDefinitionOf(1),
    plainDefinitionOf(2, new Set([1])),
  ])
    state = stepped(refinementInstance, state, createTicketCommand(definition));
  const decision = await planned(
    {
      ...releasedMemory(2),
      ...memoryOf(state),
      ticketVersions: new Map([
        [id(1), 1],
        [id(2), 2],
      ]),
      dispatchContracts: twoContracts,
    },
    { ...manualDispatch, ticket: id(2), expectedTicketVersion: 2 },
  );
  assert.deepEqual(decision.outcome, {
    outcome: "Refused",
    refusal: {
      type: "DependenciesIncomplete",
      value: { ticket: 2, dependencies: new Set([1]) },
    },
  });
});

test("the writer throws rather than journal a decision whose evolved graph holds a cycle", async () => {
  let state = actorInit();
  for (const each of [1, 2, 3])
    state = stepped(
      refinementInstance,
      state,
      createTicketCommand(plainDefinitionOf(each)),
    );
  const { graph, ledgers } = memoryOf(state);
  const waitingOn = (ticket: number, dependency: number) => {
    const held = ticketAt(graph, id(ticket));
    return [
      id(ticket),
      {
        ...held,
        definition: { ...held.definition, dependencies: new Set([dependency]) },
      },
    ] as const;
  };
  await assert.rejects(
    decidedWith(
      {
        ...releasedMemory(3),
        graph: {
          tickets: new Map([
            ...graph.tickets,
            waitingOn(2, 3),
            waitingOn(3, 2),
          ]),
        },
        ledgers,
      },
      operationInput(manualDispatch),
    ),
    /a decision owes what its event does not leave owed/,
  );
});

test("proposal validity ignores an unrelated journal-head advance", async () => {
  const memory = releasedMemory(40);
  const candidates = deriveDispatchCandidates(
    memory.graph,
    memory.ticketVersions,
    contracts,
  );
  const decision = await planned(memory, {
    version: 1,
    command: "ProposeDispatch",
    ticket: id(1),
    expectedTicketVersion: 1,
    observedViewToken: {
      ...partition,
      recoveryEpoch: "epoch",
      schemaVersion: 1,
      watermark: 1,
      digest: dispatchViewDigest(candidates),
    },
    selectorDecisionReference: "selector-decision",
  });
  assert.equal(decision.outcome.outcome, "Journaled");
  if (decision.outcome.outcome === "Journaled")
    assert.equal(decision.outcome.entry.seq, 41);
});

test("a proposal observed against another view identity is SelectionChanged", async () => {
  for (const mismatch of [
    { tenant: asTenantId("other-tenant") },
    { project: asProjectId("other-project") },
    { recoveryEpoch: "old-epoch" },
    { schemaVersion: 2 },
  ]) {
    const decision = await planned(releasedMemory(), {
      version: 1,
      command: "ProposeDispatch",
      ticket: id(1),
      expectedTicketVersion: 1,
      observedViewToken: {
        ...partition,
        recoveryEpoch: "epoch",
        schemaVersion: 1,
        watermark: 1,
        digest: "a".repeat(64),
        ...mismatch,
      },
      selectorDecisionReference: "selector-decision",
    });
    assert.deepEqual(decision.outcome, {
      outcome: "Refused",
      refusal: { type: "SelectionChanged" },
    });
  }
});

test("a proposal whose observed digest no longer describes the view still dispatches", async () => {
  const decision = await planned(releasedMemory(), {
    version: 1,
    command: "ProposeDispatch",
    ticket: id(1),
    expectedTicketVersion: 1,
    observedViewToken: {
      ...partition,
      recoveryEpoch: "epoch",
      schemaVersion: 1,
      watermark: 1,
      digest: "b".repeat(64),
    },
    selectorDecisionReference: "selector-decision",
  });
  assert.equal(decision.outcome.outcome, "Journaled");
});

function releasedAtVersion(version: number): ProjectMemory {
  return {
    ...releasedMemory(version),
    ticketVersions: new Map([[id(1), version]]),
  };
}

function currentDigestOf(memory: ProjectMemory): string {
  return dispatchViewDigest(
    deriveDispatchCandidates(
      memory.graph,
      memory.ticketVersions,
      memory.dispatchContracts ?? new Map(),
    ),
  );
}

for (const claim of [
  { name: "has not reached", memory: releasedMemory(), expected: 2 },
  { name: "has already left", memory: releasedAtVersion(5), expected: 1 },
]) {
  test(`a proposal at a version the candidate ${claim.name} is SelectionChanged`, async () => {
    const decision = await planned(claim.memory, {
      version: 1,
      command: "ProposeDispatch",
      ticket: id(1),
      expectedTicketVersion: claim.expected,
      observedViewToken: {
        ...partition,
        recoveryEpoch: "epoch",
        schemaVersion: 1,
        watermark: 1,
        digest: currentDigestOf(claim.memory),
      },
      selectorDecisionReference: "selector-decision",
    });
    assert.deepEqual(decision.outcome, {
      outcome: "Refused",
      refusal: { type: "SelectionChanged" },
    });
  });
}

const twoContracts = new Map(
  [id(1), id(2)].map((ticket) => [
    ticket,
    {
      configurationRevision: "revision",
      configurationDigest: "digest",
      configurationCanonical: '{"worker":"one"}',
    },
  ]),
);

function twoReleasedMemory(): ProjectMemory {
  const tickets = [id(1), id(2)];
  const ticketVersions = new Map<number, number>();
  let state = actorInit();
  for (const [index, ticket] of tickets.entries()) {
    const before = memoryGraph(state);
    state = stepped(
      refinementInstance,
      state,
      createTicketCommand(plainDefinitionOf(ticket)),
    );
    for (const row of projectionChanges(
      before,
      memoryGraph(state),
      journaledEventOf(state),
    ))
      ticketVersions.set(row.ticket, index + 1);
  }
  return {
    lease: {
      partition,
      owner: asOwnerId("owner"),
      fencingEpoch: 1,
      recoveryEpoch: asRecoveryEpoch("epoch"),
      head: tickets.length,
    },
    ...memoryOf(state),
    ticketVersions,
    dispatchContracts: twoContracts,
  };
}

function observedTokenOf(memory: ProjectMemory) {
  return {
    ...partition,
    recoveryEpoch: "epoch",
    schemaVersion: 1,
    watermark: memory.lease.head,
    digest: currentDigestOf(memory),
  };
}

function proposalOf(
  ticket: TicketId,
  expectedTicketVersion: number,
  observedViewToken: ReturnType<typeof observedTokenOf>,
): ProjectCommand {
  return {
    version: 1,
    command: "ProposeDispatch",
    ticket,
    expectedTicketVersion,
    observedViewToken,
    selectorDecisionReference: "one-decision",
  };
}

function proposalInput(
  ticket: TicketId,
  command: ProjectCommand,
): DecisionInput {
  return {
    partition,
    ordinal: 1,
    deferredPasses: 0,
    priority: classifyCommand(command).priority,
    source: {
      kind: "Operation",
      operation: asOperationId(`operation-${String(ticket)}`),
      command,
    },
  };
}

const committingWriter: ProjectTicketWriter = {
  config: refinementInstance,
  rework: testReworkCap,
  store: {} as ProjectStore,
  decisions: {
    decide: (decision) =>
      Promise.resolve({
        decided: "Committed",
        lease: { ...decision.lease, head: decision.lease.head + 1 },
      }),
  },
  ticketBriefs: unbriefedTickets,
  executionSources: readableSources,
  projectArtifacts: noProjectArtifacts,
  dependencyPinning: noDependencyPins,
};

test("both dispatches of one decision land, though the first changed the view", async () => {
  const observed = twoReleasedMemory();
  const token = observedTokenOf(observed);
  const first = await projectWriterDecide(
    committingWriter,
    observed,
    proposalInput(id(1), proposalOf(id(1), 1, token)),
  );
  assert.equal(first.decided.decided, "Committed");
  const second = await projectWriterDecide(
    committingWriter,
    first.memory,
    proposalInput(id(2), proposalOf(id(2), 2, token)),
  );
  assert.equal(second.decided.decided, "Committed");
  assert.deepEqual(
    [id(1), id(2)].map((ticket) =>
      phaseOf(ticketAt(second.memory.graph, ticket).state),
    ),
    ["Work", "Work"],
  );
});

test("a proposal for a ticket another author already dispatched is SelectionChanged", async () => {
  const observed = twoReleasedMemory();
  const token = observedTokenOf(observed);
  const dispatched = await projectWriterDecide(
    committingWriter,
    observed,
    proposalInput(id(1), proposalOf(id(1), 1, token)),
  );
  assert.equal(dispatched.decided.decided, "Committed");
  const { offered } = await decidedWith(
    dispatched.memory,
    proposalInput(id(1), proposalOf(id(1), 1, token)),
  );
  assert.deepEqual(offered?.outcome, {
    outcome: "Refused",
    refusal: { type: "SelectionChanged" },
  });
});

test("the branch a ticket was briefed with names the ref its work is observed at", async () => {
  const observed: Parameters<ExecutionSourceObservationPort["observe"]>[0][] =
    [];
  const decision = await planned(
    releasedMemory(),
    manualDispatch,
    recordingSources(observed),
    {
      brief: () =>
        Promise.resolve(
          asDraftBrief({
            intent: "Fix the importer.",
            links: [],
            branch: "refs/heads/rt/ticket-brief",
          }),
        ),
    },
  );
  assert.deepEqual(
    observed.map((request) => request.ref),
    ["refs/heads/rt/ticket-brief"],
  );
  assert.equal(
    decision.outcome.outcome === "Journaled"
      ? decision.outcome.materialization.execution[0]?.bundle?.source?.targetRef
      : undefined,
    "refs/heads/rt/ticket-brief",
  );
});

test("a dispatch pins one image reference per image the brief named, with the digest its store answered", async () => {
  const content = new TextEncoder().encode("a png, more or less");
  const expectedDigest = createHash("sha256").update(content).digest("hex");
  const reads: string[] = [];
  const decision = await planned(
    releasedMemory(),
    manualDispatch,
    readableSources,
    {
      brief: () =>
        Promise.resolve(
          asDraftBrief({
            intent: "Fix the importer.",
            links: [],
            images: ["image/png:one"],
          }),
        ),
    },
    {},
    {
      readArtifact: (request) => {
        reads.push(request.artifact);
        return Promise.resolve({ read: "Content", content });
      },
    },
  );
  assert.deepEqual(reads, ["image/png:one"]);
  assert.deepEqual(
    decision.outcome.outcome === "Journaled"
      ? decision.outcome.materialization.execution[0]?.bundle?.images
      : undefined,
    [{ artifact: "image/png:one", digest: expectedDigest }],
  );
});

test("a brief naming no image pins none, and never asks the project artifact store", async () => {
  const decision = await planned(
    releasedMemory(),
    manualDispatch,
    readableSources,
    {
      brief: () =>
        Promise.resolve(
          asDraftBrief({ intent: "Fix the importer.", links: [] }),
        ),
    },
    {},
    {
      readArtifact: () => {
        throw new Error("a brief naming no image must not reach the store");
      },
    },
  );
  assert.equal(
    decision.outcome.outcome === "Journaled"
      ? decision.outcome.materialization.execution[0]?.bundle?.images
      : "not journaled",
    undefined,
  );
});

test("a brief landing elsewhere still has its work observed at the branch it happens on", async () => {
  const observed: Parameters<ExecutionSourceObservationPort["observe"]>[0][] =
    [];
  await planned(releasedMemory(), manualDispatch, recordingSources(observed), {
    brief: () =>
      Promise.resolve(
        asDraftBrief({
          intent: "Fix the importer.",
          links: [],
          branch: "refs/heads/rt/ticket-brief",
          finalization: { mode: "Push", target: "refs/heads/rt/landing" },
        }),
      ),
  });
  assert.deepEqual(
    observed.map((request) => request.ref),
    ["refs/heads/rt/ticket-brief"],
  );
});

const workCommit = asGitObjectId("c".repeat(40));

const startedCommit = asGitObjectId("d".repeat(40));

function pinnedSources(sourced: number[]): ExecutionSourceObservationPort {
  return executionSourceObservation(
    {
      binding: () => {
        throw new Error("a spawn reads no repository binding");
      },
    },
    {
      observeTarget: () => {
        throw new Error("a spawn observes no remote");
      },
    },
    {
      workSource: () =>
        Promise.resolve({ manifests: [asResultManifestId("manifest-one")] }),
      ticketSource: (_partition, _ticket, source) => {
        sourced.push(source);
        return Promise.resolve({
          repository: asRepositoryId("work-repository"),
          commit: workCommit,
        });
      },
      workResultBases: (_partition, _ticket, commit) =>
        Promise.resolve(commit === workCommit ? [startedCommit] : []),
      failedLandingBase: () => Promise.resolve(undefined),
    },
    {
      ancestry: () => {
        throw new Error("a spawn after no failed landing asks no ancestry");
      },
    },
  );
}

function workPassedState(): ReturnType<typeof journalStep> {
  return stepped(refinementInstance, dispatchedState(), workCompletion);
}

const workCompletion = reportTaskTerminalCommand(
  producedReport(workTaskIdentity(1, 1)),
);

function completionInput(
  event: TicketCommand,
  blockedBy?: BlockedReason,
): DecisionInput {
  if (event.type !== "ReportTaskTerminal")
    throw new Error("dispatch writer case: that command is not a completion");
  return {
    partition,
    ordinal: 1,
    deferredPasses: 0,
    priority: "Completion",
    source: {
      kind: "Operation",
      operation: asOperationId("completion"),
      command: { version: 1, command: "Decide", ticketCommand: event },
      ticketCommand: event,
      ...(blockedBy === undefined ? {} : { executionBlockedBy: blockedBy }),
    },
  };
}

async function spawnedAt(
  memory: ProjectMemory,
  input: DecisionInput,
  sourced: number[],
): Promise<ExecutionRequestPlan | undefined> {
  const { offered } = await decidedWith(memory, input, pinnedSources(sourced));
  return offered?.outcome.outcome === "Journaled"
    ? offered.outcome.materialization.execution[0]
    : undefined;
}

test("an evaluation spawns at the source its ticket carries and judges the work's manifests", async () => {
  const sourced: number[] = [];
  const spawn = await spawnedAt(
    dispatchedMemory(),
    completionInput(workCompletion),
    sourced,
  );
  assert.equal(spawn?.kind, "SpawnEvaluation");
  assert.deepEqual(sourced, [anAcceptedSource]);
  assert.deepEqual(spawn?.bundle?.source, {
    repository: "work-repository",
    targetCommit: workCommit,
    manifests: ["manifest-one"],
    changeBase: startedCommit,
  });
});

test("an evaluation's bundle carries the change identity its source observed", async () => {
  const pinned = pinnedSources([]);
  const identity = "8".repeat(40);
  const { offered } = await decidedWith(
    dispatchedMemory(),
    completionInput(workCompletion),
    {
      ...pinned,
      spawnSource: async (request) => {
        const source = await pinned.spawnSource(request);
        return source === undefined
          ? undefined
          : { ...source, changeIdentity: identity };
      },
    },
  );
  const spawn =
    offered?.outcome.outcome === "Journaled"
      ? offered.outcome.materialization.execution[0]
      : undefined;
  assert.equal(spawn?.bundle?.source?.changeIdentity, identity);
});

test("an evaluation's bundle names the ref its source observed its commit on", async () => {
  const pinned = pinnedSources([]);
  const ref = asGitRefName("refs/heads/chuggy/tickets/1/attempts/abc");
  const { offered } = await decidedWith(
    dispatchedMemory(),
    completionInput(workCompletion),
    {
      ...pinned,
      spawnSource: async (request) => {
        const source = await pinned.spawnSource(request);
        return source === undefined
          ? undefined
          : { ...source, target: { ...source.target, ref } };
      },
    },
  );
  const spawn =
    offered?.outcome.outcome === "Journaled"
      ? offered.outcome.materialization.execution[0]
      : undefined;
  assert.equal(spawn?.kind, "SpawnEvaluation");
  assert.equal(spawn?.bundle?.source?.targetCommitRef, ref);
});

test("a work spawn's bundle names no ref its commit is on, though its source names a ref", async () => {
  const decision = await planned(
    releasedMemory(),
    manualDispatch,
    recordingSources([]),
    {
      brief: () =>
        Promise.resolve(
          asDraftBrief({
            intent: "Fix the importer.",
            links: [],
            branch: "refs/heads/rt/ticket-brief",
          }),
        ),
    },
  );
  const spawn =
    decision.outcome.outcome === "Journaled"
      ? decision.outcome.materialization.execution[0]
      : undefined;
  assert.equal(spawn?.kind, "SpawnWork");
  assert.equal(spawn?.bundle?.source?.targetRef, "refs/heads/rt/ticket-brief");
  assert.equal(spawn?.bundle?.source?.targetCommitRef, undefined);
});

function dispatchedState(): ActorState {
  const config = refinementInstance;
  return stepped(
    config,
    stepped(config, actorInit(), createTicketCommand(plainDefinitionOf(1))),
    dispatchTicketCommand(id(1), aDispatchSource),
  );
}

function dispatchedMemory(): ProjectMemory {
  return { ...releasedMemory(), ...memoryOf(dispatchedState()) };
}

function blockedCompletionInput(
  blockedBy: BlockedReason,
  task: TaskIdentity = workTaskIdentity(1, 1),
): DecisionInput {
  return completionInput(
    reportTaskTerminalCommand(
      stoppedReport(task, "ExecutionUnavailableFailure"),
    ),
    blockedBy,
  );
}

test("a settled block parks its ticket carrying the wall its execution recorded", async () => {
  for (const wall of allBlockedReasons) {
    const { offered } = await decidedWith(
      dispatchedMemory(),
      blockedCompletionInput(wall),
    );
    assert.equal(offered?.outcome.outcome, "Journaled");
    if (offered?.outcome.outcome !== "Journaled") continue;
    assert.deepEqual(
      offered.outcome.projection.map((row) => [
        row.phase,
        row.escalation,
        row.escalationEvidence,
      ]),
      [["Escalated", unreadableWall, wall]],
    );
  }
});

const pairedConfig = { ...refinementInstance, nTasks: 2 };
const pairedDefinition = releasedTicketOf(1, new Set<number>(), [
  { key: 1, evaluators: [evaluatorOf(1), evaluatorOf(2)] },
]);

function failedStageState(): ReturnType<typeof journalStep> {
  const work = workTaskIdentity(1, 1);
  const failing = evaluationTaskOf(1, 1, 1, 1, 1);
  return [
    dispatchTicketCommand(id(1), aDispatchSource),
    reportTaskTerminalCommand(producedReport(work)),
    reportTaskTerminalCommand(judgedReport(failing, "EvaluatorFail")),
  ].reduce(
    (state, event) => stepped(pairedConfig, state, event),
    stepped(pairedConfig, actorInit(), createTicketCommand(pairedDefinition)),
  );
}

test("a stage that failed beside a walled evaluator parks carrying no wall", async () => {
  const { offered } = await decidedWith(
    { ...releasedMemory(), ...memoryOf(failedStageState()) },
    blockedCompletionInput(
      "ExecutionProfileUnavailable",
      evaluationTaskOf(1, 1, 1, 1, 2),
    ),
    readableSources,
    unbriefedTickets,
    { config: pairedConfig, rework: { cyclesMax: 0 } },
  );
  assert.equal(offered?.outcome.outcome, "Journaled");
  if (offered?.outcome.outcome !== "Journaled") return;
  assert.deepEqual(
    offered.outcome.projection.map((row) => [
      row.escalation,
      row.escalationEvidence,
    ]),
    [["EvaluationFailureEscalated", undefined]],
  );
});

function unreadableSources(
  evidence: GitEvidence,
): ExecutionSourceObservationPort {
  return {
    observe: () => Promise.resolve({ observed: "Unreadable", evidence }),
    spawnSource: () => Promise.resolve(undefined),
  };
}

const durableEvidences = [
  ["RefUnreadable", "ExecutionSourceUnreadable"],
  ["ObjectMissing", "ExecutionSourceUnreadable"],
  ["IntegrationFailed", "ExecutionSourceUnreadable"],
  ["RemoteDenied", "ExecutionSourceDenied"],
] as const;

const unreadableWall = "WorkExecutionUnavailableEscalated";

const transientEvidences = ["RemoteUnreachable", "PromotionTimedOut"] as const;

test("a source no dispatch can read is refused under the evidence that named it", async () => {
  for (const [evidence, code] of durableEvidences) {
    const memory = releasedMemory();
    const { offered, result } = await decidedWith(
      memory,
      operationInput(manualDispatch),
      unreadableSources(evidence),
    );
    assert.deepEqual(offered?.outcome, {
      outcome: "Refused",
      refusal: { type: code },
    });
    assert.equal(result.memory, memory);
    assert.equal(result.decided.decided, "Refused");
  }
});

test("a source that may read later defers the input rather than deciding it", async () => {
  for (const evidence of transientEvidences) {
    const memory = releasedMemory();
    const { offered, result } = await decidedWith(
      memory,
      operationInput(manualDispatch),
      unreadableSources(evidence),
    );
    assert.deepEqual(offered?.outcome, { outcome: "Deferred" });
    assert.equal(result.memory, memory);
    assert.deepEqual(result.decided, { decided: "Deferred", evidence });
  }
});

test("a source still unreadable once its deferrals are spent is refused under its last evidence", async () => {
  for (const evidence of transientEvidences) {
    const spent = {
      ...operationInput(manualDispatch),
      deferredPasses: sourceDeferralPassesMax,
    };
    const { offered, result } = await decidedWith(
      releasedMemory(),
      spent,
      unreadableSources(evidence),
    );
    assert.deepEqual(offered?.outcome, {
      outcome: "Refused",
      refusal: { type: "ExecutionSourceUnreadable" },
    });
    assert.equal(result.decided.decided, "Refused");
    const lastDeferred = await decidedWith(
      releasedMemory(),
      { ...spent, deferredPasses: sourceDeferralPassesMax - 1 },
      unreadableSources(evidence),
    );
    assert.deepEqual(lastDeferred.offered?.outcome, { outcome: "Deferred" });
  }
});

function judgementMemory(): ProjectMemory {
  return { ...releasedMemory(), ...memoryOf(workPassedState()) };
}

function reworkCompletionInput(): DecisionInput {
  const judge = evaluationTaskOf(1, 1, 1, 1, 1);
  return completionInput(
    reportTaskTerminalCommand(judgedReport(judge, "EvaluatorFail")),
  );
}

test("a rework spawns at the accepted source, asking no remote", async () => {
  const sourced: number[] = [];
  const spawn = await spawnedAt(
    judgementMemory(),
    reworkCompletionInput(),
    sourced,
  );
  assert.equal(spawn?.kind, "SpawnWork");
  assert.deepEqual(sourced, [anAcceptedSource]);
  assert.deepEqual(spawn?.bundle?.source, {
    repository: "work-repository",
    targetCommit: workCommit,
    manifests: [],
    changeBase: startedCommit,
  });
});

test("an evaluation and a rework pin the brief's images, as the dispatch did", async () => {
  const content = new TextEncoder().encode("a png, more or less");
  const expectedDigest = createHash("sha256").update(content).digest("hex");
  const imaged: TicketBriefPort = {
    brief: () =>
      Promise.resolve(
        asDraftBrief({
          intent: "Fix the importer.",
          links: [],
          images: ["image/png:one"],
        }),
      ),
  };
  for (const [memory, input, kind] of [
    [dispatchedMemory(), completionInput(workCompletion), "SpawnEvaluation"],
    [judgementMemory(), reworkCompletionInput(), "SpawnWork"],
  ] as const) {
    const reads: string[] = [];
    const { offered } = await decidedWith(
      memory,
      input,
      pinnedSources([]),
      imaged,
      {},
      {
        readArtifact: (request) => {
          reads.push(request.artifact);
          return Promise.resolve({ read: "Content", content });
        },
      },
    );
    const spawn =
      offered?.outcome.outcome === "Journaled"
        ? offered.outcome.materialization.execution[0]
        : undefined;
    assert.equal(spawn?.kind, kind);
    assert.deepEqual(reads, ["image/png:one"]);
    assert.deepEqual(spawn?.bundle?.images, [
      { artifact: "image/png:one", digest: expectedDigest },
    ]);
  }
});

function stoppedStageMemory(): ProjectMemory {
  const stopping = evaluationTaskOf(1, 1, 1, 1, 2);
  const state = [
    dispatchTicketCommand(id(1), aDispatchSource),
    reportTaskTerminalCommand(producedReport(workTaskIdentity(1, 1))),
    reportTaskTerminalCommand(
      judgedReport(evaluationTaskOf(1, 1, 1, 1, 1), "EvaluatorPass"),
    ),
    reportTaskTerminalCommand(stoppedReport(stopping, "ProcessFailure")),
  ].reduce(
    (each, event) => stepped(pairedConfig, each, event),
    stepped(pairedConfig, actorInit(), createTicketCommand(pairedDefinition)),
  );
  return { ...releasedMemory(), ...memoryOf(state) };
}

const resumeInput: DecisionInput = {
  partition,
  ordinal: 1,
  deferredPasses: 0,
  priority: "Ordinary",
  source: {
    kind: "Operation",
    operation: asOperationId("resume"),
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: asOperationTicketCommand(resumeTicketCommand(id(1))),
    },
    ticketCommand: resumeTicketCommand(id(1)),
  },
};

test("a resume re-asks at the accepted source, asking no remote", async () => {
  const sourced: number[] = [];
  const { offered } = await decidedWith(
    stoppedStageMemory(),
    resumeInput,
    pinnedSources(sourced),
    unbriefedTickets,
    { config: pairedConfig },
  );
  assert.equal(offered?.outcome.outcome, "Journaled");
  if (offered?.outcome.outcome !== "Journaled") return;
  const spawn = offered.outcome.materialization.execution[0];
  assert.equal(spawn?.kind, "SpawnEvaluation");
  assert.deepEqual(sourced, [anAcceptedSource]);
  assert.deepEqual(spawn?.bundle?.source, {
    repository: "work-repository",
    targetCommit: workCommit,
    manifests: ["manifest-one"],
    changeBase: startedCommit,
  });
});

function journaledOf(offered: Decision | undefined) {
  assert.equal(offered?.outcome.outcome, "Journaled");
  if (offered?.outcome.outcome !== "Journaled")
    throw new Error("dispatch writer case: the decision journalled nothing");
  return offered.outcome;
}

test("a failing stage takes the edge the cap picks, and the event names it", async () => {
  const reworked = journaledOf(
    (
      await decidedWith(
        judgementMemory(),
        reworkCompletionInput(),
        pinnedSources([]),
        unbriefedTickets,
        { rework: { cyclesMax: 2 } },
      )
    ).offered,
  );
  assert.equal(reworked.entry.event.type, "TicketEvaluationReworkStarted");
  assert.deepEqual(
    reworked.materialization.execution.map((request) => [
      request.request,
      request.kind,
    ]),
    [["2:0:ExecuteTask", "SpawnWork"]],
  );
  assert.deepEqual(reworked.materialization.actions, []);

  const escalated = journaledOf(
    (
      await decidedWith(
        judgementMemory(),
        reworkCompletionInput(),
        pinnedSources([]),
        unbriefedTickets,
        { rework: { cyclesMax: 0 } },
      )
    ).offered,
  );
  assert.equal(escalated.entry.event.type, "TicketEvaluationFailureEscalated");
  assert.deepEqual(escalated.materialization.execution, []);
  assert.deepEqual(
    escalated.materialization.actions.map((action) => [
      action.action,
      action.escalation,
    ]),
    [["2:TicketEscalation", "EvaluationFailureEscalated"]],
  );
});

test("a stale completion is refused TaskNotCurrent with its task and no journal row", async () => {
  const { offered } = await decidedWith(
    judgementMemory(),
    completionInput(workCompletion),
  );
  assert.deepEqual(offered?.outcome, {
    outcome: "Refused",
    refusal: {
      type: "TaskNotCurrent",
      value: { ticket: 1, task: workTaskIdentity(1, 1) },
    },
  });
});

function releaseInput(ticket: number): DecisionInput {
  const input = operationInput({
    version: 1,
    command: "ReleaseDraft",
    ticket: id(ticket),
    authoringVersion: 1,
    configurationRevision: "revision",
  });
  return {
    ...input,
    source: {
      ...input.source,
      ticketCommand: createTicketCommand(plainDefinitionOf(ticket)),
    },
  };
}

function contractedFor(memory: ProjectMemory, ticket: number): ProjectMemory {
  return {
    ...memory,
    dispatchContracts: new Map([
      ...(memory.dispatchContracts ?? []),
      [
        id(ticket),
        {
          configurationRevision: "revision",
          configurationDigest: "digest",
          configurationCanonical: '{"worker":"one"}',
        },
      ],
    ]),
  };
}

test("a release past the project's unfinished tickets is refused TicketCapacityReached and journals nothing", async () => {
  const full = { config: { ...refinementInstance, nTickets: 1 } };
  const memories = new Map([
    ...unparkedMemories(),
    ["Escalated", workWalledMemory()],
  ]);
  for (const [phase, memory] of memories) {
    const { offered } = await decidedWith(
      contractedFor(memory, 2),
      releaseInput(2),
      readableSources,
      unbriefedTickets,
      full,
    );
    if (phase === "Done" || phase === "Revoked")
      assert.equal(offered?.outcome.outcome, "Journaled", phase);
    else
      assert.deepEqual(
        offered?.outcome,
        { outcome: "Refused", refusal: { type: "TicketCapacityReached" } },
        phase,
      );
  }
  const past = refinementInstance.nTickets * 2 + 1;
  const { offered: unbounded } = await decidedWith(
    contractedFor(releasedMemory(), past),
    releaseInput(past),
    readableSources,
    unbriefedTickets,
  );
  assert.equal(unbounded?.outcome.outcome, "Journaled");
  const { offered } = await decidedWith(
    releasedMemory(),
    releaseInput(1),
    readableSources,
    unbriefedTickets,
    full,
  );
  assert.deepEqual(offered?.outcome, {
    outcome: "Refused",
    refusal: { type: "TicketAlreadyExists", value: 1 },
  });
});

function workWalledMemory(): ProjectMemory {
  const work = workTaskIdentity(1, 1);
  const state = stepped(
    refinementInstance,
    dispatchedState(),
    reportTaskTerminalCommand(
      stoppedReport(work, "ExecutionUnavailableFailure"),
    ),
  );
  return { ...releasedMemory(), ...memoryOf(state) };
}

function finalizationWalledMemory(): ProjectMemory {
  const judge = evaluationTaskOf(1, 1, 1, 1, 1);
  const state = [
    reportTaskTerminalCommand(judgedReport(judge, "EvaluatorPass")),
    reportFinalizationResultCommand(id(1), 1, 1, {
      type: "FinalizationResultUnavailable",
      value: 1,
    }),
  ].reduce(
    (each, event) => stepped(refinementInstance, each, event),
    workPassedState(),
  );
  return { ...releasedMemory(), ...memoryOf(state) };
}

function finalizingGraphs() {
  const judge = evaluationTaskOf(1, 1, 1, 1, 1);
  const awaiting = stepped(
    refinementInstance,
    workPassedState(),
    reportTaskTerminalCommand(judgedReport(judge, "EvaluatorPass")),
  );
  const resumed = [
    reportFinalizationResultCommand(id(1), 1, 1, {
      type: "FinalizationResultUnavailable",
      value: 1,
    }),
    resumeTicketCommand(id(1)),
  ].reduce(
    (each, command) => stepped(refinementInstance, each, command),
    awaiting,
  );
  return { awaiting: memoryOf(awaiting), resumed: memoryOf(resumed) };
}

function finalizationResultInput(open: boolean): DecisionInput {
  return {
    partition,
    ordinal: 1,
    deferredPasses: 0,
    priority: "Completion",
    source: {
      kind: "Operation",
      operation: asOperationId("finalization"),
      command: {
        version: 1,
        command: "SubmitFinalizationResult",
        request: "request",
        attempt: "attempt",
        requestGeneration: 1,
        recoveryEpoch: "epoch",
        outcome: "FinalizationSucceeded",
      },
      ticketCommand: reportFinalizationResultCommand(id(1), 1, 1, {
        type: "FinalizationSucceeded",
        value: 1,
      }),
      finalizationRequest: {
        request: "request",
        requestGeneration: 1,
        open,
      },
    },
  };
}

const staleFinalization = {
  type: "FinalizationNotCurrent",
  value: { ticket: 1, workCycle: 1, generation: 1 },
} as const;

test("an old-generation finalization result is refused FinalizationNotCurrent with its cycle and generation", async () => {
  const { resumed } = finalizingGraphs();
  const operation = finalizationOf(ticketAt(resumed.graph, id(1)));
  assert.deepEqual(
    { workCycle: operation?.workCycle, generation: operation?.generation },
    { workCycle: 1, generation: 2 },
  );
  const { offered } = await decidedWith(
    { ...releasedMemory(), ...resumed },
    finalizationResultInput(true),
  );
  assert.deepEqual(offered?.outcome, {
    outcome: "Refused",
    refusal: staleFinalization,
  });
});

test("a result under a closed request is FinalizationRequestClosed unless decide refused it", async () => {
  const { awaiting, resumed } = finalizingGraphs();
  for (const [held, refusal] of [
    [awaiting, { type: "FinalizationRequestClosed" }],
    [resumed, staleFinalization],
  ] as const) {
    const { offered } = await decidedWith(
      { ...releasedMemory(), ...held },
      finalizationResultInput(false),
    );
    assert.deepEqual(offered?.outcome, { outcome: "Refused", refusal });
  }
});

function approvalAnswerInput(open: boolean): DecisionInput {
  const answer = {
    version: 1,
    command: "ResolveNativeAction",
    action: "action",
    authorizingSeq: 1,
    resolution: "Approve",
  } as const;
  return {
    ...operationInput(answer),
    source: {
      ...operationInput(answer).source,
      nativeAction: {
        action: "action",
        authorizingSeq: 1,
        kind: "EvaluationApproval",
        resolution: "Approve",
        open,
      },
    },
  };
}

test("an answer whose action closed between acceptance and decision is refused TicketChanged, and one still open is answered", async () => {
  const closed = await decidedWith(
    releasedMemory(),
    approvalAnswerInput(false),
  );
  assert.deepEqual(closed.offered?.outcome, {
    outcome: "Refused",
    refusal: { type: "TicketChanged" },
  });
  const open = await decidedWith(releasedMemory(), approvalAnswerInput(true));
  assert.equal(open.offered?.outcome.outcome, "Answered");
});

test("a resume decides the event its wall implies and owes what that event names", async () => {
  const work = journaledOf(
    (await decidedWith(workWalledMemory(), resumeInput)).offered,
  );
  assert.equal(work.entry.event.type, "TicketWorkResumed");
  assert.deepEqual(
    work.materialization.execution.map((request) => request.kind),
    ["SpawnWork"],
  );

  const evaluation = journaledOf(
    (
      await decidedWith(
        stoppedStageMemory(),
        resumeInput,
        pinnedSources([]),
        unbriefedTickets,
        { config: pairedConfig },
      )
    ).offered,
  );
  assert.equal(evaluation.entry.event.type, "TicketEvaluationResumed");
  assert.deepEqual(
    evaluation.materialization.execution.map((request) => request.kind),
    ["SpawnEvaluation"],
  );

  const finalization = journaledOf(
    (await decidedWith(finalizationWalledMemory(), resumeInput)).offered,
  );
  assert.equal(finalization.entry.event.type, "TicketFinalizationResumed");
  assert.deepEqual(finalization.materialization.execution, []);
  assert.deepEqual(
    finalization.materialization.finalization.map((request) => [
      request.request,
      request.workCycle,
      request.generation,
    ]),
    [["2:0:FinalizeTicket", 1, 2]],
  );
});

test("a deferred input ends the run it arrived in without clearing readiness", async () => {
  const journal = stepped(
    refinementInstance,
    actorInit(),
    createTicketCommand(plainDefinitionOf(1)),
  ).journal;
  const taken: number[] = [];
  let deferred = 0;
  let cleared = 0;
  const memory = await projectTicketWriterRun(
    {
      config: refinementInstance,
      rework: testReworkCap,
      store: {
        load: () =>
          Promise.resolve({
            parsed: "Ok",
            value: storedAtCurrentSemantics(journal),
          }),
      } as unknown as ProjectStore,
      decisions: {
        decide: (decision) =>
          decision.outcome.outcome === "Deferred"
            ? Promise.resolve({ decided: "Deferred" })
            : Promise.reject(new Error("a deferred input journals nothing")),
      },
      ticketBriefs: { brief: () => Promise.resolve(undefined) },
      executionSources: unreadableSources("RemoteUnreachable"),
      projectArtifacts: noProjectArtifacts,
      dependencyPinning: noDependencyPins,
    },
    {
      ready: () => Promise.resolve([]),
      next: () => {
        taken.push(taken.length);
        return Promise.resolve(operationInput(manualDispatch));
      },
      clearReadiness: () => {
        cleared += 1;
        return Promise.resolve({ cleared: "Cleared" });
      },
    },
    { partition, generation: 1 },
    releasedMemory().lease,
    () => 0,
    ticketServiceDefaults,
    {
      ...silentTicketServiceMetrics,
      executionSourceDeferred: () => {
        deferred += 1;
      },
    },
  );
  assert.deepEqual(taken, [0]);
  assert.equal(deferred, 1);
  assert.equal(cleared, 0);
  assert.equal(memory.lease.head, 1);
});

const siblingRepository = "https://forge.example/sibling.git";

test("the repository a ticket was briefed with is the one its work is pinned to", async () => {
  const observed: Parameters<ExecutionSourceObservationPort["observe"]>[0][] =
    [];
  const decision = await planned(
    releasedMemory(),
    manualDispatch,
    recordingSources(observed),
    {
      brief: () =>
        Promise.resolve(
          asDraftBrief({
            intent: "Fix the importer.",
            links: [],
            repository: siblingRepository,
          }),
        ),
    },
  );
  assert.deepEqual(
    observed.map((request) => request.repository),
    [siblingRepository],
  );
  assert.equal(
    decision.outcome.outcome === "Journaled"
      ? decision.outcome.materialization.execution[0]?.bundle?.source
          ?.repository
      : undefined,
    siblingRepository,
  );
});

const overridesChange: ProjectCommand = {
  version: 1,
  command: "ChangeTicketOverrides",
  ticket: id(1),
  action: "action",
  authorizingSeq: 1,
  overrides: { worker: { setup: ["npm ci"] } },
};

function unparkedMemories(): ReadonlyMap<string, ProjectMemory> {
  const { awaiting } = finalizingGraphs();
  const judge = evaluationTaskOf(1, 1, 1, 1, 1);
  const done = [
    reportTaskTerminalCommand(judgedReport(judge, "EvaluatorPass")),
    reportFinalizationResultCommand(id(1), 1, 1, {
      type: "FinalizationSucceeded",
      value: 1,
    }),
  ].reduce(
    (each, command) => stepped(refinementInstance, each, command),
    workPassedState(),
  );
  const revoked = stepped(
    refinementInstance,
    dispatchedState(),
    asOperationTicketCommand(revokeTicketCommand(id(1))),
  );
  return new Map([
    ["Pending", releasedMemory()],
    ["Work", dispatchedMemory()],
    ["Evaluation", judgementMemory()],
    ["Finalization", { ...releasedMemory(), ...awaiting }],
    ["Done", { ...releasedMemory(), ...memoryOf(done) }],
    ["Revoked", { ...releasedMemory(), ...memoryOf(revoked) }],
  ]);
}

test("an overrides change is offered to the transaction for a parked ticket alone, and journals nothing", async () => {
  for (const [phase, memory] of unparkedMemories()) {
    assert.equal(phaseOf(ticketAt(memory.graph, id(1)).state), phase);
    const offered = await planned(memory, overridesChange);
    assert.deepEqual(
      offered.outcome,
      { outcome: "Refused", refusal: { type: "TicketChanged" } },
      phase,
    );
  }
  for (const memory of [workWalledMemory(), finalizationWalledMemory()]) {
    assert.equal(phaseOf(ticketAt(memory.graph, id(1)).state), "Escalated");
    const { offered, result } = await decidedWith(
      memory,
      operationInput(overridesChange),
    );
    assert.deepEqual(offered?.outcome, {
      outcome: "OverridesChanged",
      change: {
        ticket: id(1),
        action: "action",
        authorizingSeq: 1,
        overrides: { worker: { setup: ["npm ci"] } },
      },
    });
    assert.equal(offered?.draftRelease, undefined);
    assert.equal(result.memory.graph, memory.graph);
  }
});

function dependentMemory(): ProjectMemory {
  const ticketVersions = new Map<number, number>();
  let state = actorInit();
  const steps: readonly TicketCommand[] = [
    createTicketCommand(plainDefinitionOf(1)),
    dispatchTicketCommand(id(1), aDispatchSource),
    workCompletion,
    reportTaskTerminalCommand(
      judgedReport(evaluationTaskOf(1, 1, 1, 1, 1), "EvaluatorPass"),
    ),
    reportFinalizationResultCommand(id(1), 1, 1, {
      type: "FinalizationSucceeded",
      value: 1,
    }),
    createTicketCommand(plainDefinitionOf(2, new Set([1]))),
  ];
  for (const [index, step] of steps.entries()) {
    const before = memoryGraph(state);
    state = stepped(refinementInstance, state, step);
    for (const row of projectionChanges(
      before,
      memoryGraph(state),
      journaledEventOf(state),
    ))
      ticketVersions.set(row.ticket, index + 1);
  }
  return {
    ...releasedMemory(steps.length),
    ...memoryOf(state),
    ticketVersions,
    dispatchContracts: twoContracts,
  };
}

function recordingPins(
  asked: Parameters<DependencyPinningPort["pins"]>[0][],
): DependencyPinningPort {
  return {
    pins: (input) => {
      asked.push(input);
      return Promise.resolve({
        results: [asResultManifestId("dependency-manifest")],
        ancestors: [asGitObjectId("b".repeat(40))],
        nonAncestors: [asGitObjectId("c".repeat(40))],
      });
    },
  };
}

test("a dispatch pins each dependency by the result its journal accepted, asked against the source it observed", async () => {
  const memory = dependentMemory();
  assert.equal(phaseOf(ticketAt(memory.graph, id(1)).state), "Done");
  const asked: Parameters<DependencyPinningPort["pins"]>[0][] = [];
  const { offered } = await decidedWith(
    memory,
    operationInput({
      ...manualDispatch,
      ticket: id(2),
      expectedTicketVersion: 6,
    }),
    readableSources,
    unbriefedTickets,
    {},
    noProjectArtifacts,
    recordingPins(asked),
  );
  const accepted = depArtifacts(memory.graph, memory.ledgers, id(2));
  const mark = accepted[0];
  assert.ok(mark !== undefined && mark !== "NoArtifact");
  assert.deepEqual(asked, [
    {
      partition,
      source: {
        reference: digestFold(observedCommit),
        repository: asRepositoryId("repository"),
        commit: observedCommit,
      },
      accepted: [{ dependency: id(1), result: mark.value }],
    },
  ]);
  if (offered?.outcome.outcome !== "Journaled")
    assert.fail("the dispatch journalled nothing");
  const spawn = offered.outcome.materialization.execution[0];
  assert.equal(spawn?.kind, "SpawnWork");
  const bundle = spawn?.bundle;
  assert.ok(bundle !== undefined);
  assert.deepEqual(
    inputBundleReferencesOf(
      { configurationRevision: "revision", configurationDigest: "digest" },
      bundle,
    )
      .filter((reference) => reference.kind.startsWith("Dependency"))
      .map(({ kind, reference }) => [kind, reference]),
    [
      ["DependencyResult", "dependency-manifest"],
      ["DependencyAncestor", "b".repeat(40)],
      ["DependencyNotAncestor", "c".repeat(40)],
    ],
  );
});

test("a dispatch of a ticket with no dependency asks nothing of its dependencies and pins none", async () => {
  const asked: Parameters<DependencyPinningPort["pins"]>[0][] = [];
  const { offered } = await decidedWith(
    releasedMemory(),
    operationInput(manualDispatch),
    readableSources,
    unbriefedTickets,
    {},
    noProjectArtifacts,
    recordingPins(asked),
  );
  assert.deepEqual(asked, []);
  if (offered?.outcome.outcome !== "Journaled")
    assert.fail("the dispatch journalled nothing");
  assert.equal(
    offered.outcome.materialization.execution[0]?.bundle?.dependencies,
    undefined,
  );
});

test("a spawn that is not a dispatch pins no dependency and asks for none", async () => {
  const asked: Parameters<DependencyPinningPort["pins"]>[0][] = [];
  const { offered } = await decidedWith(
    dispatchedMemory(),
    completionInput(workCompletion),
    readableSources,
    unbriefedTickets,
    {},
    noProjectArtifacts,
    recordingPins(asked),
  );
  assert.deepEqual(asked, []);
  if (offered?.outcome.outcome !== "Journaled")
    assert.fail("the completion journalled nothing");
  assert.equal(
    offered.outcome.materialization.execution[0]?.bundle?.dependencies,
    undefined,
  );
});
