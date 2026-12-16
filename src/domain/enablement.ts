import {
  aDispatchSource,
  aFinalizationEvidence,
  anInvalidationEvidence,
  defaultPlan,
  releasedTicketOf,
  revisedTicketOf,
  ticketIdUniverse,
  type Config,
} from "./config.ts";
import { ticketAt, ticketIds } from "./ticketGraph.ts";
import type {
  ArtifactMark,
  ReleasedTicket,
  StageDefinition,
  TaskIdentity,
  TaskTerminalReport,
  Ticket,
  TicketCommand,
  TicketGraph,
} from "./generated/modelTypes.ts";
import {
  artifactOf,
  attemptGeneration,
  dependenciesComplete,
  hasOpenHumanTask,
  instanceTasks,
  invalidatableEvaluation,
  isReady,
  ledgerInstances,
  liveTasks,
  taskRefOf,
} from "./ticket.ts";
import { decide, unaskedDisposition } from "./deciders.ts";
import { dependencyClosure } from "./decisionValid.ts";
import type { TicketId } from "./ids.ts";
import { isPending, isTerminal, phaseOf, revocationAllowed } from "./phase.ts";
import { workTaskIdentity } from "./task.ts";
import { ledgerAt, type Ledgers } from "./ledger.ts";

export function revocableIn(graph: TicketGraph, id: TicketId): boolean {
  return revocationAllowed(ticketAt(graph, id).state);
}

export function retryableIn(graph: TicketGraph, id: TicketId): boolean {
  return hasOpenHumanTask(ticketAt(graph, id));
}

export function waitsOn(graph: TicketGraph, id: TicketId): ReadonlySet<number> {
  return ticketAt(graph, id).definition.dependencies;
}

export function depArtifacts(
  graph: TicketGraph,
  ledgers: Ledgers,
  id: TicketId,
): readonly ArtifactMark[] {
  return [...waitsOn(graph, id)]
    .sort((a, b) => a - b)
    .map((d) =>
      artifactOf(ticketAt(graph, d as TicketId), ledgerAt(ledgers, d)),
    );
}

export function depsDoneIn(graph: TicketGraph, id: TicketId): boolean {
  return dependenciesComplete(graph, ticketAt(graph, id));
}

export function canReleaseIn(
  config: Config,
  graph: TicketGraph,
  id: TicketId,
): boolean {
  return (
    graph.tickets.size < config.nTickets &&
    ticketIdUniverse(config).includes(id) &&
    !graph.tickets.has(id)
  );
}

export function dependableIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((k) => ticketAt(graph, k).state !== "Revoked");
}

export function revokedIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((k) => ticketAt(graph, k).state === "Revoked");
}

export function revisablesIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((j) => isPending(ticketAt(graph, j).state));
}

export function redependableIn(
  graph: TicketGraph,
  id: TicketId,
): readonly TicketId[] {
  const held = ticketAt(graph, id).definition.dependencies;
  return ticketIds(graph).filter(
    (k) => held.has(k) || (k !== id && dependableIn(graph).includes(k)),
  );
}

export function dependentsIn(
  graph: TicketGraph,
  id: TicketId,
): readonly TicketId[] {
  return ticketIds(graph).filter((k) => dependencyClosure(graph, k).has(id));
}

export function updateOf(
  ticket: Ticket,
  dependencies: ReadonlySet<number>,
  stages: readonly StageDefinition[],
): TicketCommand {
  const id = ticket.definition.id;
  return {
    type: "UpdateTicket",
    value: {
      ticket: id,
      expectedRevision: ticket.revision,
      definition: revisedTicketOf(
        id,
        ticket.revision + 1,
        dependencies,
        stages,
      ),
    },
  };
}

export function revocablesIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((j) => revocableIn(graph, j));
}

export function readiesIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((j) => isReady(graph, j));
}

export function completableIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter(
    (j) => liveTasks(ticketAt(graph, j)).length > 0,
  );
}

export function doneIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((j) => ticketAt(graph, j).state === "Done");
}

export function retryablesIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter((j) => retryableIn(graph, j));
}

export function invalidatablesIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter(
    (j) => invalidatableEvaluation(ticketAt(graph, j).state) !== null,
  );
}

export function isBlockedIn(graph: TicketGraph, id: TicketId): boolean {
  return isPending(ticketAt(graph, id).state) && !depsDoneIn(graph, id);
}

export function releasableIdsIn(
  config: Config,
  graph: TicketGraph,
): readonly TicketId[] {
  if (graph.tickets.size >= config.nTickets) return [];
  return ticketIdUniverse(config).filter((j) => !graph.tickets.has(j));
}

export function finalizingIn(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph).filter(
    (j) => phaseOf(ticketAt(graph, j).state) === "Finalization",
  );
}

export function quietIn(config: Config, graph: TicketGraph): boolean {
  return (
    releasableIdsIn(config, graph).length === 0 &&
    ticketIds(graph).every((j) => isTerminal(ticketAt(graph, j).state))
  );
}

export function outstandingTasksIn(
  graph: TicketGraph,
  id: TicketId,
): readonly TaskIdentity[] {
  return liveTasks(ticketAt(graph, id));
}

export function deliverableTasksIn(
  graph: TicketGraph,
  ledgers: Ledgers,
  id: TicketId,
): readonly TaskIdentity[] {
  const ticket = ticketAt(graph, id);
  const work = Array.from({ length: ticket.workCyclesStarted }, (_, index) =>
    workTaskIdentity(id, index + 1),
  );
  return [
    ...work,
    ...ledgerInstances(ticket, ledgerAt(ledgers, id)).flatMap(instanceTasks),
  ];
}

export function failureReportOf(
  id: number,
  task: TaskIdentity,
): TaskTerminalReport {
  return {
    type: "TerminalFailureReport",
    value: {
      ticket: id,
      failure: { task, evidence: taskRefOf(task) },
      kind: "ProcessFailure",
    },
  };
}

export function finalizationReportOf(
  id: number,
  workCycle: number,
  generation: number,
): TicketCommand {
  return {
    type: "ReportFinalizationResult",
    value: {
      ticket: id,
      workCycle,
      generation,
      result: { type: "FinalizationSucceeded", value: aFinalizationEvidence },
    },
  };
}

export function invalidationOf(id: number, workCycle: number): TicketCommand {
  return {
    type: "InvalidateEvaluation",
    value: { ticket: id, workCycle, evidence: anInvalidationEvidence },
  };
}

export function otherIdOf(id: number): number {
  return id === 1 ? 2 : 1;
}

export function updateProbesIn(
  config: Config,
  graph: TicketGraph,
  id: TicketId,
): readonly TicketCommand[] {
  const plan = defaultPlan(config);
  const ticket = graph.tickets.get(id);
  if (ticket === undefined) {
    const definition = releasedTicketOf(id, new Set(), plan);
    return [
      {
        type: "UpdateTicket",
        value: { ticket: id, expectedRevision: 1, definition },
      },
    ];
  }
  const dependencies = ticket.definition.dependencies;
  const next = ticket.revision + 1;
  const stale = ticket.revision > 1 ? ticket.revision - 1 : next;
  const reaching = dependentsIn(graph, id).filter((k) =>
    dependableIn(graph).includes(k),
  );
  const update = (
    expectedRevision: number,
    definition: ReleasedTicket,
  ): TicketCommand => ({
    type: "UpdateTicket",
    value: { ticket: id, expectedRevision, definition },
  });
  return [
    update(stale, revisedTicketOf(id, next, dependencies, plan)),
    update(
      ticket.revision,
      revisedTicketOf(otherIdOf(id), next, dependencies, plan),
    ),
    update(
      ticket.revision,
      revisedTicketOf(
        id,
        next,
        new Set([...dependencies, ...revokedIn(graph)]),
        plan,
      ),
    ),
    update(
      ticket.revision,
      revisedTicketOf(id, next, new Set([...dependencies, ...reaching]), plan),
    ),
  ];
}

export function commandProbesIn(
  config: Config,
  graph: TicketGraph,
  ledgers: Ledgers,
): readonly TicketCommand[] {
  const universe = ticketIdUniverse(config);
  const live = ticketIds(graph);
  const absent = universe.filter((j) => !graph.tickets.has(j));
  const plan = defaultPlan(config);
  const perId = universe.flatMap((j): TicketCommand[] => [
    { type: "CreateTicket", value: releasedTicketOf(j, new Set(), plan) },
    { type: "CreateTicket", value: releasedTicketOf(j, new Set([j]), plan) },
    {
      type: "CreateTicket",
      value: releasedTicketOf(j, new Set(absent.filter((k) => k !== j)), plan),
    },
    {
      type: "CreateTicket",
      value: releasedTicketOf(j, new Set(revokedIn(graph)), plan),
    },
    { type: "DispatchTicket", value: { ticket: j, source: aDispatchSource } },
    { type: "RevokeTicket", value: j },
    { type: "ResumeTicket", value: j },
    ...updateProbesIn(config, graph, j),
  ]);
  const reports = [
    ...live.flatMap((j) =>
      deliverableTasksIn(graph, ledgers, j).map((task) =>
        failureReportOf(j, task),
      ),
    ),
    ...absent.map((j) => failureReportOf(j, workTaskIdentity(j, 1))),
  ].map((report): TicketCommand => ({
    type: "ReportTaskTerminal",
    value: report,
  }));
  const finalizations = [
    ...live.flatMap((j) => {
      const ticket = ticketAt(graph, j);
      const cycle = Math.max(1, ticket.workCyclesStarted);
      const generation = Math.max(1, attemptGeneration(ticket));
      return [
        finalizationReportOf(j, cycle, generation),
        ...(generation > 1
          ? [finalizationReportOf(j, cycle, generation - 1)]
          : []),
        ...(cycle > 1 ? [finalizationReportOf(j, cycle - 1, generation)] : []),
      ];
    }),
    ...absent.map((j) => finalizationReportOf(j, 1, 1)),
  ];
  const invalidations = [
    ...live.flatMap((j) => {
      const cycle = ticketAt(graph, j).workCyclesStarted;
      return cycle > 1
        ? [invalidationOf(j, cycle), invalidationOf(j, cycle - 1)]
        : [invalidationOf(j, 1)];
    }),
    ...absent.map((j) => invalidationOf(j, 1)),
  ];
  return [...perId, ...reports, ...finalizations, ...invalidations];
}

export function refusedCommandsIn(
  config: Config,
  graph: TicketGraph,
  ledgers: Ledgers,
): readonly TicketCommand[] {
  return commandProbesIn(config, graph, ledgers).filter(
    (command) =>
      decide(graph, command, () => unaskedDisposition).type === "TicketRefused",
  );
}
