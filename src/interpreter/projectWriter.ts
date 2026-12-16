import { createHash } from "node:crypto";

import type { Entry, Replayed, StoredEntry } from "../actor/journal.ts";
import {
  replayStep,
  storedJournalLegalOn,
  storedReplay,
} from "../actor/journal.ts";
import { ticketEquals } from "../domain/equality.ts";
import { commandSubject, type TicketCommand } from "../actor/command.ts";
import type { Config } from "../domain/config.ts";
import { ticketAt, ticketIds } from "../domain/ticketGraph.ts";
import type {
  Escalation,
  SuccessfulTicketDecision,
  TicketDecision,
  TicketEvent,
  TicketGraph,
  TicketState,
} from "../domain/generated/modelTypes.ts";
import { dependableIn, depArtifacts, waitsOn } from "../domain/enablement.ts";
import {
  alwaysPolicy,
  commandTaken,
  decide,
  type EvaluationFailurePolicy,
} from "../domain/deciders.ts";
import { decisionValid } from "../domain/decisionValid.ts";
import { eventSlice, evolve } from "../domain/evolve.ts";
import { asTicketId, type TicketId } from "../domain/ids.ts";
import { ledgerAt, type Ledgers } from "../domain/ledger.ts";
import { isTerminal, phaseOf } from "../domain/phase.ts";
import type { DecisionInput } from "./projectDiscovery.ts";
import type {
  DispatchSource,
  ExecutionSourceObservationPort,
} from "./executionSource.ts";
import type { EvaluationStackStore } from "./evaluationStack.ts";
import type { GitEvidence } from "./finalizer.ts";
import type {
  ProjectArtifactId,
  ProjectArtifactPort,
} from "./finalizerPreparation.ts";
import type { ProjectDiscovery, Readiness } from "./projectDiscovery.ts";
import type {
  BriefImageReference,
  Decided,
  DecisionOutcome,
  ProjectDecision,
  ProjectedEscalation,
  TicketProjection,
  TicketSourceRecord,
} from "./projectDecision.ts";
import {
  boundaryRefusal,
  type BoundaryRefusalCode,
  type Refusal,
} from "./refusal.ts";
import { ticketCommandOf } from "./commandMap.ts";
import type { Lease, Partition, ProjectStore } from "./projectStore.ts";
import { reworkPolicy, type ReworkCap } from "./reworkCap.ts";
import { materializationOf, type SpawnSources } from "./decisionPlan.ts";
import {
  deriveDispatchCandidates,
  dispatchViewDigest,
  type DispatchContractPin,
} from "./dispatchView.ts";
import { dispatchViewSchemaVersion } from "../contract/http.ts";
import type { TicketBriefPort } from "./ticketBrief.ts";
import type { DependencyPinningPort } from "./dependencyDelivery.ts";
import {
  checkedTicketServiceConfig,
  observe,
  silentTicketServiceMetrics,
  sourceDeferralPassesMax,
  ticketServiceDefaults,
  type TicketServiceConfig,
  type TicketServiceMetrics,
} from "./ticketService.ts";

export interface ProjectTicketWriter {
  readonly config: Config;
  readonly rework: ReworkCap;
  readonly store: ProjectStore;
  readonly decisions: ProjectDecision;
  readonly executionSources: ExecutionSourceObservationPort;
  readonly ticketBriefs: TicketBriefPort;
  readonly projectArtifacts: Pick<ProjectArtifactPort, "readArtifact">;
  readonly dependencyPinning: DependencyPinningPort;
  readonly stacks?: Pick<EvaluationStackStore, "dead">;
}

export interface ProjectMemory {
  readonly lease: Lease;
  readonly graph: TicketGraph;
  readonly ledgers: Ledgers;
  readonly ticketVersions: ReadonlyMap<number, number>;
  readonly dispatchContracts?: ReadonlyMap<number, DispatchContractPin>;
}

export class IntegrityContradiction extends Error {}

export type InputDecided =
  | Decided
  | { readonly decided: "Deferred"; readonly evidence: DeferralEvidence };

export type DeferralEvidence = GitEvidence | "StackPending";

export interface ProjectDecided {
  readonly memory: ProjectMemory;
  readonly decided: InputDecided;
}

export interface TicketEscalationEvidence {
  readonly ticket: TicketId;
  readonly evidence: string;
}

export function projectedEscalationOf(state: TicketState): ProjectedEscalation {
  return typeof state !== "string" && state.type === "Escalated"
    ? state.value.type
    : "NoEscalation";
}

function projectionEvidenceChecked(
  graph: TicketGraph,
  escalated: TicketEscalationEvidence | undefined,
): void {
  if (
    escalated !== undefined &&
    projectedEscalationOf(ticketAt(graph, escalated.ticket).state) ===
      "NoEscalation"
  )
    throw new IntegrityContradiction(
      "a decision carries evidence for a ticket it did not escalate",
    );
}

function projectionRows(
  graph: TicketGraph,
  escalated: TicketEscalationEvidence | undefined,
): readonly TicketProjection[] {
  const dependable = new Set(dependableIn(graph));
  return ticketIds(graph).map((ticket) => {
    const value = ticketAt(graph, ticket);
    return {
      ticket,
      revision: value.revision,
      phase: phaseOf(value.state),
      dependable: dependable.has(ticket),
      escalation: projectedEscalationOf(value.state),
      ...(escalated?.ticket === ticket
        ? { escalationEvidence: escalated.evidence }
        : {}),
    };
  });
}

export function projectionOf(
  graph: TicketGraph,
  escalated?: TicketEscalationEvidence,
): readonly TicketProjection[] {
  projectionEvidenceChecked(graph, escalated);
  return projectionRows(graph, escalated);
}

export function projectionChanges(
  pre: TicketGraph,
  post: TicketGraph,
  event: TicketEvent,
  escalated?: TicketEscalationEvidence,
): readonly TicketProjection[] {
  projectionEvidenceChecked(post, escalated);
  return projectionRows(eventSlice(post, event), escalated).filter((row) => {
    const previous = pre.tickets.get(row.ticket);
    return (
      previous === undefined ||
      !ticketEquals(previous, ticketAt(post, row.ticket))
    );
  });
}

export interface ProjectWriterReplayed extends Replayed {
  readonly ticketVersions: ReadonlyMap<number, number>;
}

export function projectWriterReplay(
  journal: readonly StoredEntry[],
): ProjectWriterReplayed {
  const ticketVersions = new Map<number, number>();
  const replayed = storedReplay(journal, (entry, before, after) => {
    for (const projection of projectionChanges(
      before.graph,
      after.graph,
      entry.event,
    ))
      ticketVersions.set(projection.ticket, entry.seq);
  });
  return { ...replayed, ticketVersions };
}

async function projectWriterJournal(
  writer: ProjectTicketWriter,
  lease: Lease,
): Promise<readonly StoredEntry[]> {
  const loaded = await writer.store.load(lease);
  if (loaded.parsed === "Refused") {
    throw new Error(
      `project writer: the journal could not be replayed — ${loaded.why}`,
    );
  }
  if (!storedJournalLegalOn(loaded.value)) {
    throw new Error(
      "project writer: the stored journal is not a history this machine could have taken",
    );
  }
  if (loaded.value.length !== lease.head) {
    throw new Error(
      `project writer: the lease claims head ${String(lease.head)} over ${String(loaded.value.length)} stored entr(ies)`,
    );
  }
  return loaded.value;
}

export async function projectWriterLoad(
  writer: ProjectTicketWriter,
  lease: Lease,
): Promise<ProjectMemory> {
  const { graph, ledgers, ticketVersions } = projectWriterReplay(
    await projectWriterJournal(writer, lease),
  );
  const dispatchContracts = await writer.store.loadDispatchContracts?.(lease);
  const memory = {
    lease,
    graph,
    ledgers,
    ticketVersions,
    ...(dispatchContracts === undefined ? {} : { dispatchContracts }),
  };
  if (
    dispatchContracts !== undefined &&
    writer.decisions.rebuildDispatchView !== undefined
  ) {
    const candidates = deriveDispatchCandidates(
      graph,
      ticketVersions,
      dispatchContracts,
    );
    await writer.decisions.rebuildDispatchView(lease, {
      digest: dispatchViewDigest(candidates),
      candidates,
    });
  }
  return memory;
}

interface ProjectPlan {
  readonly outcome: DecisionOutcome;
  readonly post: Replayed;
}

function projectWriterReplayed(memory: ProjectMemory): Replayed {
  return { graph: memory.graph, ledgers: memory.ledgers };
}

function refusedPlan(memory: ProjectMemory, refusal: Refusal): ProjectPlan {
  return {
    outcome: { outcome: "Refused", refusal },
    post: projectWriterReplayed(memory),
  };
}

function operationRevokeFence(
  memory: ProjectMemory,
  source: Extract<DecisionInput["source"], { kind: "Operation" }>,
): BoundaryRefusalCode | undefined {
  const command = source.command;
  if (
    command.command !== "Decide" ||
    !("expectedRevision" in command) ||
    command.expectedRevision === undefined
  )
    return undefined;
  if (command.ticketCommand.type !== "RevokeTicket")
    throw new Error("project writer: only a revocation names a revision");
  const ticket = memory.graph.tickets.get(command.ticketCommand.value);
  return ticket === undefined || ticket.revision === command.expectedRevision
    ? undefined
    : "TicketChanged";
}

function operationDispatchFence(
  memory: ProjectMemory,
  source: Extract<DecisionInput["source"], { kind: "Operation" }>,
): BoundaryRefusalCode | undefined {
  if (source.command.command === "ManualDispatch")
    return memory.ticketVersions.get(source.command.ticket) ===
      source.command.expectedTicketVersion
      ? undefined
      : "TicketChanged";
  if (source.command.command !== "ProposeDispatch") return undefined;
  if (memory.dispatchContracts === undefined)
    throw new Error(
      "project writer: strict dispatch contracts were not loaded",
    );
  const candidates = deriveDispatchCandidates(
    memory.graph,
    memory.ticketVersions,
    memory.dispatchContracts,
  );
  const proposal = source.command;
  const token = proposal.observedViewToken;
  const selected = candidates.find(
    (candidate) => candidate.ticket === proposal.ticket,
  );
  return token.tenant === memory.lease.partition.tenant &&
    token.project === memory.lease.partition.project &&
    token.recoveryEpoch === memory.lease.recoveryEpoch &&
    token.schemaVersion === dispatchViewSchemaVersion &&
    selected?.ticketVersion === proposal.expectedTicketVersion
    ? undefined
    : "SelectionChanged";
}

function projectWriterFailurePolicy(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  command: TicketCommand,
  dead: ReadonlyMap<number, number>,
): EvaluationFailurePolicy {
  const subject = commandSubject(command);
  const held = memory.graph.tickets.get(subject);
  return held === undefined
    ? alwaysPolicy("EscalateEvaluationFailure")
    : reworkPolicy(
        held,
        ledgerAt(memory.ledgers, subject),
        writer.rework.cyclesMax,
        dead,
      );
}

async function projectWriterDeadStacks(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  item: DecisionInput,
): Promise<ReadonlyMap<number, number>> {
  const command = item.source.ticketCommand;
  return writer.stacks === undefined || command?.type !== "ReportTaskTerminal"
    ? new Map()
    : writer.stacks.dead(memory.lease.partition, commandSubject(command));
}

function releaseRoomIn(config: Config, graph: TicketGraph): boolean {
  return (
    ticketIds(graph).filter((id) => !isTerminal(ticketAt(graph, id).state))
      .length < config.nTickets
  );
}

function projectWriterDecision(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  command: TicketCommand,
  dead: ReadonlyMap<number, number>,
):
  | TicketDecision
  | {
      readonly type: "Boundary";
      readonly code: "ConfigurationInvalid" | "TicketCapacityReached";
    } {
  if (!commandTaken(writer.config, command)) {
    if (command.type === "CreateTicket" || command.type === "UpdateTicket")
      return { type: "Boundary", code: "ConfigurationInvalid" };
    throw new IntegrityContradiction(
      `project writer: a stored ${command.type} is not a command the machine takes`,
    );
  }
  if (
    command.type === "CreateTicket" &&
    !memory.graph.tickets.has(command.value.id) &&
    !releaseRoomIn(writer.config, memory.graph)
  )
    return { type: "Boundary", code: "TicketCapacityReached" };
  const decision = decide(
    memory.graph,
    command,
    projectWriterFailurePolicy(writer, memory, command, dead),
  );
  if (!decisionValid(memory.graph, decision))
    throw new Error(
      "project writer: a decision owes what its event does not leave owed",
    );
  return decision;
}

function journaledPlan(
  memory: ProjectMemory,
  item: DecisionInput,
  command: TicketCommand,
  decision: SuccessfulTicketDecision,
  spawn: SpawnSources,
): ProjectPlan {
  const pre = projectWriterReplayed(memory);
  const post = replayStep(pre, decision.event);
  const entry: Entry = { seq: memory.lease.head + 1, event: decision.event };
  const projection = projectionChanges(
    memory.graph,
    post.graph,
    decision.event,
    projectWriterEscalationEvidence(item, command, post.graph),
  );
  const versions = new Map(memory.ticketVersions);
  for (const row of projection) versions.set(row.ticket, entry.seq);
  const contracts = new Map(memory.dispatchContracts ?? []);
  if (item.source.draftRelease !== undefined)
    contracts.set(item.source.draftRelease.ticket, {
      configurationRevision: item.source.draftRelease.configurationRevision,
      configurationDigest: item.source.draftRelease.configurationDigest,
      configurationCanonical: item.source.draftRelease.configurationCanonical,
    });
  const materializeView =
    memory.dispatchContracts !== undefined ||
    item.source.draftRelease !== undefined;
  const candidates = materializeView
    ? deriveDispatchCandidates(post.graph, versions, contracts)
    : undefined;
  return {
    outcome: {
      outcome: "Journaled",
      entry,
      projection,
      materialization: materializationOf(
        item,
        pre,
        post,
        entry,
        decision.obligations,
        spawn,
      ),
      ...(candidates === undefined
        ? {}
        : {
            dispatchView: {
              digest: dispatchViewDigest(candidates),
              candidates,
            },
          }),
    },
    post,
  };
}

function projectWriterClosedRefusal(
  command: TicketCommand,
  decision: TicketDecision,
): Refusal {
  if (decision.type === "TicketRefused") return decision.value;
  return boundaryRefusal(
    command.type === "ReportFinalizationResult"
      ? "FinalizationRequestClosed"
      : "TicketChanged",
  );
}

function projectWriterOverridesChange(
  memory: ProjectMemory,
  item: DecisionInput,
): ProjectPlan | undefined {
  const command = item.source.command;
  if (command.command !== "ChangeTicketOverrides") return undefined;
  const state = memory.graph.tickets.get(command.ticket)?.state;
  if (state === undefined || projectedEscalationOf(state) === "NoEscalation")
    return refusedPlan(memory, boundaryRefusal("TicketChanged"));
  return {
    outcome: {
      outcome: "OverridesChanged",
      change: {
        ticket: command.ticket,
        action: command.action,
        authorizingSeq: command.authorizingSeq,
        overrides: command.overrides,
      },
    },
    post: projectWriterReplayed(memory),
  };
}

function projectWriterPreflight(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  item: DecisionInput,
  dead: ReadonlyMap<number, number>,
):
  | ProjectPlan
  | {
      readonly command: TicketCommand;
      readonly decision: SuccessfulTicketDecision;
    }
  | { readonly dispatch: TicketId } {
  const fence =
    operationDispatchFence(memory, item.source) ??
    operationRevokeFence(memory, item.source);
  if (fence !== undefined) return refusedPlan(memory, boundaryRefusal(fence));
  const overridesChange = projectWriterOverridesChange(memory, item);
  if (overridesChange !== undefined) return overridesChange;
  const dispatch = operationDispatchTicket(item);
  if (dispatch !== undefined) return { dispatch };
  const command = item.source.ticketCommand;
  const closed =
    item.source.nativeAction?.open === false ||
    item.source.finalizationRequest?.open === false;
  const answer = item.source.nativeAction;
  if (command === undefined) {
    if (item.source.draftRelease !== undefined)
      return refusedPlan(memory, boundaryRefusal("ConfigurationInvalid"));
    if (answer === undefined)
      throw new Error(
        "project writer: an input names neither command nor answer",
      );
    return closed
      ? refusedPlan(memory, boundaryRefusal("TicketChanged"))
      : {
          outcome: { outcome: "Answered", answer },
          post: projectWriterReplayed(memory),
        };
  }
  const decision = projectWriterDecision(writer, memory, command, dead);
  if (decision.type === "Boundary")
    return refusedPlan(memory, boundaryRefusal(decision.code));
  if (closed)
    return refusedPlan(memory, projectWriterClosedRefusal(command, decision));
  return decision.type === "TicketRefused"
    ? refusedPlan(memory, decision.value)
    : { command, decision: decision.value };
}
const transientGitEvidences: readonly GitEvidence[] = [
  "RemoteUnreachable",
  "PromotionTimedOut",
];

function executionSourceRefusalCode(
  evidence: GitEvidence,
): BoundaryRefusalCode {
  return evidence === "RemoteDenied"
    ? "ExecutionSourceDenied"
    : "ExecutionSourceUnreadable";
}

function operationDispatchTicket(item: DecisionInput): TicketId | undefined {
  const command = item.source.command;
  return command.command === "ManualDispatch" ||
    command.command === "ProposeDispatch"
    ? command.ticket
    : undefined;
}

async function projectWriterDispatchSource(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  ticket: TicketId,
): Promise<
  | {
      readonly observed: "Source";
      readonly source: DispatchSource;
      readonly images: readonly BriefImageReference[];
    }
  | { readonly observed: "Unreadable"; readonly evidence: GitEvidence }
> {
  const brief = await writer.ticketBriefs.brief(memory.lease.partition, ticket);
  const observed = await writer.executionSources.observe({
    partition: memory.lease.partition,
    ticket,
    ...(brief?.repository === undefined
      ? {}
      : { repository: brief.repository }),
    ...(brief?.branch === undefined ? {} : { ref: brief.branch }),
  });
  if (observed.observed !== "Source")
    return { observed: "Unreadable", evidence: observed.evidence };
  return {
    observed: "Source",
    source: observed.source,
    images: await projectWriterBriefImages(
      writer,
      memory.lease.partition,
      brief?.images ?? [],
    ),
  };
}

async function projectWriterBriefImages(
  writer: ProjectTicketWriter,
  partition: Partition,
  images: readonly ProjectArtifactId[],
): Promise<readonly BriefImageReference[]> {
  const resolved: BriefImageReference[] = [];
  for (const artifact of images) {
    const read = await writer.projectArtifacts.readArtifact({
      partition,
      artifact,
    });
    if (read.read === "Unavailable")
      throw new Error(
        "project writer: a brief's own image was unavailable to pin",
      );
    if (read.read === "NotFound")
      throw new IntegrityContradiction(
        "project writer: a released brief names an image its project does not hold",
      );
    resolved.push({
      artifact,
      digest: createHash("sha256").update(read.content).digest("hex"),
    });
  }
  return resolved;
}

function dispatchSpawnSources(
  ticket: TicketId,
  source: DispatchSource,
  images: readonly BriefImageReference[],
): SpawnSources {
  const pinned: TicketSourceRecord = {
    ticket,
    source: source.reference,
    ...(source.repository === undefined
      ? {}
      : { repository: source.repository }),
    ...(source.commit === undefined ? {} : { commit: source.commit }),
    ...(source.ref === undefined ? {} : { ref: source.ref }),
  };
  const withImages = images.length === 0 ? {} : { images };
  if (source.repository === undefined || source.commit === undefined)
    return { pinned, ...withImages };
  return {
    pinned,
    source: {
      repository: source.repository,
      target: {
        commit: source.commit,
        ...(source.ref === undefined ? {} : { ref: source.ref }),
      },
      manifests: [],
      changeBase: source.commit,
    },
    ...withImages,
  };
}

export function projectWriterSpawnSourceRef(state: TicketState): number {
  if (typeof state !== "string") {
    if (state.type === "Work") return state.value.source;
    if (state.type === "Evaluation") return state.value.input.acceptedSourceRef;
  }
  throw new Error(
    "project writer: a spawn left its ticket neither working nor evaluating",
  );
}

async function projectWriterSpawnSources(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  decision: SuccessfulTicketDecision,
  deferredPasses: number,
): Promise<SpawnSources> {
  const spawn = decision.obligations.find(
    (obligation) => obligation.type === "ExecuteTask",
  );
  if (spawn?.type !== "ExecuteTask") return {};
  const ticket = asTicketId(spawn.value.ticket);
  const state = ticketAt(evolve(memory.graph, decision.event), ticket).state;
  const source = await writer.executionSources.spawnSource({
    partition: memory.lease.partition,
    ticket,
    source: projectWriterSpawnSourceRef(state),
    kind: spawn.value.task.task.type === "WorkTask" ? "Work" : "Evaluation",
    deferredPasses,
    ...(typeof state !== "string" && state.type === "Evaluation"
      ? { cycle: state.value.workCycle }
      : {}),
  });
  const brief = await writer.ticketBriefs.brief(memory.lease.partition, ticket);
  const images = await projectWriterBriefImages(
    writer,
    memory.lease.partition,
    brief?.images ?? [],
  );
  return {
    ...(source === undefined ? {} : { source }),
    ...(source?.stackPending === true ? { stackPending: true as const } : {}),
    ...(images.length === 0 ? {} : { images }),
  };
}

function projectWriterUnreadableLanding(
  evidence: GitEvidence,
  deferredPasses: number,
):
  | { readonly landing: "Deferred" }
  | {
      readonly landing: "Refused";
      readonly code: BoundaryRefusalCode;
    } {
  return transientGitEvidences.includes(evidence) &&
    deferredPasses < sourceDeferralPassesMax
    ? { landing: "Deferred" }
    : { landing: "Refused", code: executionSourceRefusalCode(evidence) };
}

const executionWallEscalations: readonly Escalation["type"][] = [
  "WorkExecutionUnavailableEscalated",
  "EvaluationBlockedEscalated",
];

function projectWriterEscalationEvidence(
  item: DecisionInput,
  command: TicketCommand,
  post: TicketGraph,
): TicketEscalationEvidence | undefined {
  const source = item.source;
  if (command.type === "ReportTaskTerminal") {
    const ticket = commandSubject(command);
    const escalation = projectedEscalationOf(ticketAt(post, ticket).state);
    return source.executionBlockedBy === undefined ||
      escalation === "NoEscalation" ||
      !executionWallEscalations.includes(escalation)
      ? undefined
      : { ticket, evidence: source.executionBlockedBy };
  }
  if (
    command.type !== "ReportFinalizationResult" ||
    command.value.result.type !== "FinalizationResultUnavailable" ||
    source.command.command !== "SubmitFinalizationResult" ||
    source.command.kind === undefined
  )
    return undefined;
  return {
    ticket: commandSubject(command),
    evidence: source.command.kind,
  };
}

async function projectWriterDispatchPlan(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  item: DecisionInput,
  ticket: TicketId,
): Promise<ProjectPlan | { readonly deferred: DeferralEvidence }> {
  const observed = await projectWriterDispatchSource(writer, memory, ticket);
  if (observed.observed !== "Source") {
    const landing = projectWriterUnreadableLanding(
      observed.evidence,
      item.deferredPasses,
    );
    return landing.landing === "Deferred"
      ? { deferred: observed.evidence }
      : refusedPlan(memory, boundaryRefusal(landing.code));
  }
  const command = ticketCommandOf({
    envelope: "Dispatch",
    ticket,
    source: observed.source.reference,
  });
  const decision = projectWriterDecision(writer, memory, command, new Map());
  if (decision.type === "Boundary")
    throw new IntegrityContradiction(
      "project writer: an observed source is not one a dispatch may carry",
    );
  if (decision.type === "TicketRefused")
    return refusedPlan(memory, decision.value);
  return journaledPlan(memory, item, command, decision.value, {
    ...dispatchSpawnSources(ticket, observed.source, observed.images),
    ...(await projectWriterDependencyPins(
      writer,
      memory,
      ticket,
      observed.source,
    )),
  });
}

async function projectWriterDependencyPins(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  ticket: TicketId,
  source: DispatchSource,
): Promise<Pick<SpawnSources, "dependencies">> {
  const dependencies = [...waitsOn(memory.graph, ticket)].sort(
    (left, right) => left - right,
  );
  if (dependencies.length === 0) return {};
  const marks = depArtifacts(memory.graph, memory.ledgers, ticket);
  const accepted = dependencies.map((dependency, index) => {
    const mark = marks[index];
    if (mark === undefined || mark === "NoArtifact")
      throw new IntegrityContradiction(
        "project writer: a dispatched ticket's dependency accepted no result",
      );
    return { dependency: asTicketId(dependency), result: mark.value };
  });
  return {
    dependencies: await writer.dependencyPinning.pins({
      partition: memory.lease.partition,
      source,
      accepted,
    }),
  };
}

async function projectWriterPlan(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  item: DecisionInput,
  command: TicketCommand,
  decision: SuccessfulTicketDecision,
): Promise<ProjectPlan | { readonly deferred: DeferralEvidence }> {
  const spawn = await projectWriterSpawnSources(
    writer,
    memory,
    decision,
    item.deferredPasses,
  );
  return spawn.stackPending === true
    ? { deferred: "StackPending" }
    : journaledPlan(memory, item, command, decision, spawn);
}

export async function projectWriterDecide(
  writer: ProjectTicketWriter,
  memory: ProjectMemory,
  item: DecisionInput,
): Promise<ProjectDecided> {
  const preflight = projectWriterPreflight(
    writer,
    memory,
    item,
    await projectWriterDeadStacks(writer, memory, item),
  );
  const plan =
    "command" in preflight
      ? await projectWriterPlan(
          writer,
          memory,
          item,
          preflight.command,
          preflight.decision,
        )
      : "dispatch" in preflight
        ? await projectWriterDispatchPlan(
            writer,
            memory,
            item,
            preflight.dispatch,
          )
        : preflight;
  const decided = await writer.decisions.decide({
    lease: memory.lease,
    cause: { kind: "Operation", id: item.source.operation },
    outcome: "deferred" in plan ? { outcome: "Deferred" } : plan.outcome,
    ...(item.source.draftRelease === undefined
      ? {}
      : { draftRelease: item.source.draftRelease }),
  });
  if ("deferred" in plan)
    return {
      memory,
      decided:
        decided.decided === "Deferred"
          ? { decided: "Deferred", evidence: plan.deferred }
          : decided,
    };
  if (decided.decided !== "Committed") return { memory, decided };
  const ticketVersions = new Map(memory.ticketVersions);
  const dispatchContracts = new Map(memory.dispatchContracts ?? []);
  if (plan.outcome.outcome === "Journaled") {
    for (const row of plan.outcome.projection)
      ticketVersions.set(row.ticket, plan.outcome.entry.seq);
    if (item.source.draftRelease !== undefined)
      dispatchContracts.set(item.source.draftRelease.ticket, {
        configurationRevision: item.source.draftRelease.configurationRevision,
        configurationDigest: item.source.draftRelease.configurationDigest,
        configurationCanonical: item.source.draftRelease.configurationCanonical,
      });
  }
  return {
    memory: {
      lease: decided.lease,
      graph: plan.post.graph,
      ledgers: plan.post.ledgers,
      ticketVersions,
      dispatchContracts,
    },
    decided,
  };
}

export async function projectTicketWriterRun(
  writer: ProjectTicketWriter,
  discovery: ProjectDiscovery,
  readiness: Readiness,
  lease: Lease,
  monotonicNow: () => number,
  config: TicketServiceConfig = ticketServiceDefaults,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
): Promise<ProjectMemory> {
  const checked = checkedTicketServiceConfig(config);
  let memory = await projectWriterLoad(writer, lease);
  const started = monotonicNow();
  for (let count = 0; count < checked.writerDecisionQuantum; count += 1) {
    if (monotonicNow() - started >= checked.writerTimeQuantumMilliseconds) {
      observe(() => {
        metrics.quantumExhausted("Time");
      });
      return memory;
    }
    const input = await discovery.next(
      lease.partition,
      checked.agingIntervalSeconds,
    );
    if (input === undefined) {
      await discovery.clearReadiness(readiness);
      return memory;
    }
    let result: ProjectDecided;
    try {
      result = await projectWriterDecide(writer, memory, input);
    } catch (error: unknown) {
      if (error instanceof IntegrityContradiction) {
        observe(() => {
          metrics.contradiction();
        });
        return memory;
      }
      throw error;
    }
    memory = result.memory;
    if (result.decided.decided === "Deferred") {
      observe(() => {
        metrics.executionSourceDeferred();
      });
      return memory;
    }
    if (
      result.decided.decided !== "Committed" &&
      result.decided.decided !== "Refused" &&
      result.decided.decided !== "Answered"
    ) {
      return memory;
    }
  }
  observe(() => {
    metrics.quantumExhausted("Count");
  });
  return memory;
}
