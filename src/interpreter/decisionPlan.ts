import type { Entry, Replayed } from "../actor/journal.ts";
import { runningStageIndex } from "../domain/deciders.ts";
import { eventTicket } from "../domain/evolve.ts";
import { ledgerAt } from "../domain/ledger.ts";
import { phaseOf, type Phase } from "../domain/phase.ts";
import { ticketAt } from "../domain/ticketGraph.ts";
import type {
  TicketGraph,
  Obligation,
  TaskIdentity,
  Ticket,
} from "../domain/generated/modelTypes.ts";
import type { TicketId } from "../domain/ids.ts";
import type { DecisionInput } from "./projectDiscovery.ts";
import type { ExecutionSourceObservation } from "./executionSource.ts";
import {
  inputBundleReferencesMax,
  type InputBundleReference,
} from "./finalizer.ts";
import {
  inputBundleIdentityKind,
  type BriefImageReference,
  type ConfigurationPin,
  type DecisionMaterialization,
  type DependencyPins,
  type ExecutionRequestBundle,
  type ExecutionRequestPlan,
  type NativeActionPlan,
  type TicketSourceRecord,
} from "./projectDecision.ts";

function identity(
  entry: Entry,
  index: number,
  kind: Obligation["type"] | typeof inputBundleIdentityKind,
): string {
  return `${String(entry.seq)}:${String(index)}:${kind}`;
}

function obligationsOf<Kind extends Obligation["type"]>(
  entry: Entry,
  obligations: readonly Obligation[],
  kind: Kind,
): readonly {
  readonly index: number;
  readonly obligation: Extract<Obligation, { readonly type: Kind }>;
}[] {
  const ticket = eventTicket(entry.event);
  return obligations.flatMap((obligation, index) => {
    if (obligation.value.ticket !== ticket)
      throw new Error(
        "decision plan: an obligation names a ticket its event does not",
      );
    return obligation.type === kind
      ? [
          {
            index,
            obligation: obligation as Extract<
              Obligation,
              { readonly type: Kind }
            >,
          },
        ]
      : [];
  });
}

function liveSlotRoster(ticket: Ticket): readonly number[] {
  const state = ticket.state;
  if (typeof state === "string" || state.type !== "Evaluation") return [0];
  const stage =
    ticket.definition.evaluationPlan.stages[runningStageIndex(state.value)];
  if (stage === undefined)
    throw new Error("decision plan: the running stage is outside the plan");
  return stage.evaluators.map((entry) => entry.key);
}

function requestTasks(
  at: Replayed,
  ticket: TicketId,
  identities: readonly TaskIdentity[],
): ExecutionRequestPlan["tasks"] {
  const roster = liveSlotRoster(ticketAt(at.graph, ticket));
  const base = ledgerAt(at.ledgers, ticket).spawned - roster.length;
  return identities.map((identity) => {
    const slot =
      identity.type === "WorkTask"
        ? 0
        : roster.indexOf(identity.value.evaluator);
    if (slot < 0)
      throw new Error("decision plan: a task names no slot of its run");
    return { task: base + slot + 1, identity };
  });
}

const executionRequestRecheckEvents: readonly Entry["event"]["type"][] = [
  "TicketEvaluationInvalidated",
  "TicketEvaluationFailureInvalidated",
];

function executionRequestBundle(
  input: DecisionInput,
  entry: Entry,
  index: number,
  kind: ExecutionRequestPlan["kind"],
  { source, images, dependencies }: SpawnSources,
): ExecutionRequestBundle {
  const evidence =
    entry.event.type === "TicketFinalizationNeedsWork"
      ? input.source.finalizationRequest?.evidence
      : undefined;
  const recheck = executionRequestRecheckEvents.includes(entry.event.type);
  return {
    bundle: identity(entry, index, inputBundleIdentityKind),
    ...(evidence === undefined ? {} : { evidence }),
    ...(source === undefined || evidence !== undefined
      ? {}
      : {
          source: {
            repository: source.repository,
            ...(source.target.ref === undefined
              ? {}
              : { targetRef: source.target.ref }),
            targetCommit: source.target.commit,
            ...(source.target.ref === undefined || kind !== "SpawnEvaluation"
              ? {}
              : { targetCommitRef: source.target.ref }),
            manifests: source.manifests,
            ...(source.changeBase === undefined
              ? {}
              : { changeBase: source.changeBase }),
            ...(source.expectedTree === undefined
              ? {}
              : { expectedTree: source.expectedTree }),
            ...(source.changeIdentity === undefined
              ? {}
              : { changeIdentity: source.changeIdentity }),
            ...(recheck ? { recheck: source.target.commit } : {}),
          },
        }),
    ...(images === undefined || images.length === 0 ? {} : { images }),
    ...(dependencies === undefined ? {} : { dependencies }),
  };
}

function executeRequest(
  input: DecisionInput,
  entry: Entry,
  obligations: readonly Obligation[],
  post: Replayed,
  spawn: SpawnSources,
): readonly ExecutionRequestPlan[] {
  const run = obligationsOf(entry, obligations, "ExecuteTask");
  const first = run[0];
  if (first === undefined) return [];
  const identities = run.map((each) => each.obligation.value.task.task);
  const phase = first.obligation.value.task.task.type;
  if (identities.some((task) => task.type !== phase))
    throw new Error("decision plan: one decision owes tasks of two phases");
  const ticket = eventTicket(entry.event);
  const kind = phase === "WorkTask" ? "SpawnWork" : "SpawnEvaluation";
  return [
    {
      request: identity(entry, first.index, "ExecuteTask"),
      effectPosition: first.index,
      ticket,
      ticketVersion: entry.seq,
      kind,
      bundle: executionRequestBundle(input, entry, first.index, kind, spawn),
      tasks: requestTasks(post, ticket, identities),
    },
  ];
}

function cancelRequest(
  entry: Entry,
  obligations: readonly Obligation[],
  pre: Replayed,
): readonly ExecutionRequestPlan[] {
  const run = obligationsOf(entry, obligations, "CancelTask");
  const first = run[0];
  if (first === undefined) return [];
  const ticket = eventTicket(entry.event);
  return [
    {
      request: identity(entry, first.index, "CancelTask"),
      effectPosition: first.index,
      ticket,
      ticketVersion: entry.seq,
      kind: "CancelTicketWork",
      tasks: requestTasks(
        pre,
        ticket,
        run.map((each) => each.obligation.value.task),
      ),
    },
  ];
}

function finalizationRequests(
  entry: Entry,
  obligations: readonly Obligation[],
  post: TicketGraph,
): DecisionMaterialization["finalization"] {
  return obligationsOf(entry, obligations, "FinalizeTicket").map(
    ({ index, obligation }) => {
      const ticket = eventTicket(entry.event);
      if (phaseOf(ticketAt(post, ticket).state) !== "Finalization")
        throw new Error(
          "decision plan: a finalization is owed by a ticket not finalizing",
        );
      return {
        request: identity(entry, index, "FinalizeTicket"),
        effectPosition: index,
        ticket,
        ticketVersion: entry.seq,
        requestGeneration: entry.seq,
        workCycle: obligation.value.finalization.workCycle,
        generation: obligation.value.finalization.generation,
        kind: "RunFinalizer" as const,
      };
    },
  );
}

function nativeActions(
  entry: Entry,
  pre: TicketGraph,
  post: TicketGraph,
): readonly NativeActionPlan[] {
  const ticket = eventTicket(entry.event);
  const before = pre.tickets.get(ticket);
  const after = ticketAt(post, ticket).state;
  if (
    (before !== undefined && phaseOf(before.state) === "Escalated") ||
    typeof after === "string" ||
    after.type !== "Escalated"
  )
    return [];
  return [
    {
      action: `${String(entry.seq)}:TicketEscalation`,
      ticket,
      version: entry.seq,
      kind: "TicketEscalation",
      escalation: after.value.type,
      capability: "ResolveTicket",
      resolutions: ["Resume", "Revoke"],
    },
  ];
}

function inputBundleEvidenceTarget(
  evidence: NonNullable<ExecutionRequestBundle["evidence"]>,
): string {
  if (
    evidence.failureKind !== "QueueChecksFailed" ||
    evidence.recheckCommit === undefined
  )
    return evidence.targetCommit;
  if (evidence.proposalBase === undefined)
    throw new RangeError(
      "input bundle: a queue's failed checks re-checked name no base",
    );
  return evidence.proposalBase;
}

function inputBundleEvidenceReferences(
  evidence: NonNullable<ExecutionRequestBundle["evidence"]>,
): readonly InputBundleReference[] {
  return [
    ...evidence.preparation,
    {
      kind: "FinalizationAttempt",
      reference: evidence.attempt,
      digest: evidence.attemptDigest,
    },
    { kind: "TargetCommit", reference: inputBundleEvidenceTarget(evidence) },
    {
      kind: "ChangeBase",
      reference: evidence.proposalBase ?? evidence.targetCommit,
    },
    ...((evidence.failureKind === "RecheckRequired" ||
      evidence.failureKind === "Restack" ||
      evidence.failureKind === "QueueChecksFailed") &&
    evidence.recheckCommit !== undefined
      ? [{ kind: "Recheck" as const, reference: evidence.recheckCommit }]
      : []),
    ...(evidence.conflictManifest === undefined
      ? []
      : [
          {
            kind: "ConflictManifest" as const,
            reference: evidence.conflictManifest,
            ...(evidence.conflictManifestDigest === undefined
              ? {}
              : { digest: evidence.conflictManifestDigest }),
          },
        ]),
  ];
}

function inputBundleSourceReferences(
  source: NonNullable<ExecutionRequestBundle["source"]>,
): readonly InputBundleReference[] {
  return [
    { kind: "Repository" as const, reference: source.repository },
    { kind: "TargetCommit" as const, reference: source.targetCommit },
    ...(source.targetCommitRef === undefined
      ? []
      : [
          {
            kind: "TargetCommitRef" as const,
            reference: source.targetCommitRef,
          },
        ]),
    ...(source.changeBase === undefined
      ? []
      : [{ kind: "ChangeBase" as const, reference: source.changeBase }]),
    ...source.manifests.map((manifest) => ({
      kind: "ResultManifest" as const,
      reference: manifest,
    })),
    ...(source.expectedTree === undefined
      ? []
      : [
          {
            kind: "ExpectedTree" as const,
            reference: source.expectedTree,
          },
        ]),
    ...(source.changeIdentity === undefined
      ? []
      : [
          {
            kind: "ChangeIdentity" as const,
            reference: source.changeIdentity,
          },
        ]),
    ...(source.recheck === undefined
      ? []
      : [{ kind: "Recheck" as const, reference: source.recheck }]),
  ];
}

function inputBundleDependencyReferences(
  dependencies: DependencyPins,
): readonly InputBundleReference[] {
  return [
    ...dependencies.results.map((manifest) => ({
      kind: "DependencyResult" as const,
      reference: manifest,
    })),
    ...dependencies.ancestors.map((commit) => ({
      kind: "DependencyAncestor" as const,
      reference: commit,
    })),
    ...dependencies.nonAncestors.map((commit) => ({
      kind: "DependencyNotAncestor" as const,
      reference: commit,
    })),
  ];
}

export function inputBundleReferencesOf(
  configuration: ConfigurationPin,
  bundle: ExecutionRequestBundle,
): readonly InputBundleReference[] {
  const evidence = bundle.evidence;
  const source = bundle.source;
  const images = bundle.images ?? [];
  const dependencies = bundle.dependencies;
  const named: readonly InputBundleReference[] = [
    {
      kind: "ConfigurationRevision",
      reference: configuration.configurationRevision,
      digest: configuration.configurationDigest,
    },
    ...images.map((image) => ({
      kind: "ProjectArtifact" as const,
      reference: image.artifact,
      digest: image.digest,
    })),
    ...(source === undefined ? [] : inputBundleSourceReferences(source)),
    ...(evidence === undefined ? [] : inputBundleEvidenceReferences(evidence)),
    ...(dependencies === undefined
      ? []
      : inputBundleDependencyReferences(dependencies)),
  ];
  const seen = new Set<string>();
  const references = named.filter((reference) => {
    const key = `${reference.kind}:${reference.reference}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (references.length > inputBundleReferencesMax) {
    throw new RangeError(
      `decision plan: ${String(references.length)} references is past the most one bundle pins`,
    );
  }
  return references;
}

const materializationActionablePhases: readonly Phase[] = [
  "Escalated",
  "Finalization",
];

function materializationWithdrawals(
  input: DecisionInput,
  entry: Entry,
  pre: TicketGraph,
  post: TicketGraph,
): readonly TicketId[] {
  if (input.source.nativeAction !== undefined) return [];
  const ticket = eventTicket(entry.event);
  const before = pre.tickets.get(ticket);
  const after = post.tickets.get(ticket);
  return before !== undefined &&
    after !== undefined &&
    materializationActionablePhases.includes(phaseOf(before.state)) &&
    phaseOf(after.state) !== phaseOf(before.state)
    ? [ticket]
    : [];
}

export interface SpawnSources {
  readonly source?: ExecutionSourceObservation;
  readonly pinned?: TicketSourceRecord;
  readonly stackPending?: true;
  readonly images?: readonly BriefImageReference[];
  readonly dependencies?: DependencyPins;
}

const finalizationAnsweredEvents: readonly Entry["event"]["type"][] = [
  "TicketFinalizationSucceeded",
  "TicketFinalizationNeedsWork",
  "TicketFinalizationUnavailable",
];

export function materializationOf(
  input: DecisionInput,
  pre: Replayed,
  post: Replayed,
  entry: Entry,
  obligations: readonly Obligation[],
  spawn: SpawnSources = {},
): DecisionMaterialization {
  return {
    execution: [
      ...executeRequest(input, entry, obligations, post, spawn),
      ...cancelRequest(entry, obligations, pre),
    ],
    actions: nativeActions(entry, pre.graph, post.graph),
    finalization: finalizationRequests(entry, obligations, post.graph),
    fulfillFinalizationFor: finalizationAnsweredEvents.includes(
      entry.event.type,
    )
      ? [eventTicket(entry.event)]
      : [],
    withdrawActionsFor: materializationWithdrawals(
      input,
      entry,
      pre.graph,
      post.graph,
    ),
    ...(input.source.nativeAction === undefined
      ? {}
      : { resolveAction: input.source.nativeAction }),
    ...(spawn.pinned === undefined ? {} : { ticketSource: spawn.pinned }),
  };
}
