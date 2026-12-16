import type {
  Escalation,
  Obligation,
  TaskIdentity,
  Ticket,
  TicketDecision,
  TicketGraph,
  WorkInput,
} from "./generated/modelTypes.ts";
import { finalizationOperationEquals, graphEquals } from "./equality.ts";
import { evolve } from "./evolve.ts";
import { instanceValid } from "./evaluation.ts";
import { asTicketId } from "./ids.ts";
import {
  taskIdentityEquals,
  taskIdentityValid,
  taskObligationEquals,
  taskObligationValid,
  taskOwner,
} from "./task.ts";
import {
  evaluationReworkInput,
  liveTaskList,
  listHasTask,
  releasedContentValid,
  releasedTicketValid,
} from "./ticket.ts";
import { ticketAt, ticketIds } from "./ticketGraph.ts";

export function workInputValid(input: WorkInput): boolean {
  if (!releasedContentValid(input.released)) return false;
  if (!input.retryEvidence.every((evidence) => evidence > 0)) return false;
  const cause = input.cause;
  if (cause === "InitialWork") return true;
  switch (cause.type) {
    case "EvaluationRework":
      return (
        cause.value.length > 0 &&
        cause.value.every((entry) => entry.evaluator > 0 && entry.resultRef > 0)
      );
    case "FinalizationRework":
    case "StackInvalidated":
      return cause.value > 0;
  }
}

export function workInputMatchesTicket(
  ticket: Ticket,
  input: WorkInput,
): boolean {
  return workInputValid(input) && input.released === ticket.definition.content;
}

export function escalationValid(
  ticket: Ticket,
  escalation: Escalation,
): boolean {
  switch (escalation.type) {
    case "WorkFailureEscalated":
    case "WorkExecutionUnavailableEscalated":
      return (
        workInputMatchesTicket(ticket, escalation.value.resumeInput) &&
        escalation.value.source > 0 &&
        escalation.value.evidence > 0
      );
    case "EvaluationFailureEscalated":
      return (
        workInputMatchesTicket(
          ticket,
          evaluationReworkInput(ticket.definition, escalation.value.evidence),
        ) && escalation.value.source > 0
      );
    case "EvaluationBlockedEscalated": {
      const evaluation = escalation.value;
      return (
        instanceValid(evaluation) &&
        evaluation.input.ticket === ticket.definition.id &&
        evaluation.workCycle === ticket.workCyclesStarted &&
        evaluation.state.type === "EvaluationBlocked"
      );
    }
    case "FinalizationUnavailableEscalated": {
      const { finalization, evidence } = escalation.value;
      return (
        finalization.workCycle === ticket.workCyclesStarted &&
        finalization.generation > 0 &&
        finalization.input > 0 &&
        finalization.source > 0 &&
        evidence > 0
      );
    }
  }
}

export function ticketInvariant(ticket: Ticket): boolean {
  if (!releasedTicketValid(ticket.definition)) return false;
  if (ticket.revision <= 0 || ticket.workCyclesStarted < 0) return false;
  const state = ticket.state;
  if (state === "Pending") return ticket.workCyclesStarted === 0;
  if (state === "Done" || state === "Revoked") return true;
  switch (state.type) {
    case "Work":
      return (
        ticket.workCyclesStarted > 0 &&
        workInputMatchesTicket(ticket, state.value.input) &&
        state.value.source > 0
      );
    case "Evaluation": {
      const evaluation = state.value;
      return (
        instanceValid(evaluation) &&
        evaluation.input.ticket === ticket.definition.id &&
        evaluation.workCycle === ticket.workCyclesStarted &&
        evaluation.input.acceptedSourceRef > 0 &&
        evaluation.state.type === "Running"
      );
    }
    case "Finalization":
      return (
        state.value.workCycle === ticket.workCyclesStarted &&
        state.value.generation > 0 &&
        state.value.input > 0 &&
        state.value.source > 0
      );
    case "Escalated":
      return escalationValid(ticket, state.value);
  }
}

export function dependencyClosure(
  graph: TicketGraph,
  id: number,
): ReadonlySet<number> {
  const found = new Set<number>();
  const pending = [...ticketAt(graph, asTicketId(id)).definition.dependencies];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (found.has(next)) continue;
    found.add(next);
    pending.push(...ticketAt(graph, asTicketId(next)).definition.dependencies);
  }
  return found;
}

export function dependencyGraphAcyclic(graph: TicketGraph): boolean {
  return ticketIds(graph).every((id) => !dependencyClosure(graph, id).has(id));
}

export function graphInvariant(graph: TicketGraph): boolean {
  return (
    ticketIds(graph).every((id) => {
      const ticket = ticketAt(graph, id);
      return (
        ticket.definition.id === id &&
        ticketInvariant(ticket) &&
        !ticket.definition.dependencies.has(id) &&
        [...ticket.definition.dependencies].every((d) => graph.tickets.has(d))
      );
    }) && dependencyGraphAcyclic(graph)
  );
}

export function obligationValid(obligation: Obligation): boolean {
  switch (obligation.type) {
    case "ExecuteTask":
      return (
        obligation.value.ticket === taskOwner(obligation.value.task.task) &&
        taskObligationValid(obligation.value.task)
      );
    case "FinalizeTicket": {
      const { ticket, finalization, configuration } = obligation.value;
      return (
        ticket > 0 &&
        finalization.workCycle > 0 &&
        finalization.generation > 0 &&
        configuration > 0 &&
        finalization.input > 0 &&
        finalization.source > 0
      );
    }
    case "CancelTask":
      return (
        obligation.value.ticket === taskOwner(obligation.value.task) &&
        taskIdentityValid(obligation.value.task)
      );
  }
}

export function obligationEquals(left: Obligation, right: Obligation): boolean {
  switch (left.type) {
    case "ExecuteTask":
      return (
        right.type === "ExecuteTask" &&
        left.value.ticket === right.value.ticket &&
        taskObligationEquals(left.value.task, right.value.task)
      );
    case "FinalizeTicket":
      return (
        right.type === "FinalizeTicket" &&
        left.value.ticket === right.value.ticket &&
        left.value.configuration === right.value.configuration &&
        finalizationOperationEquals(
          left.value.finalization,
          right.value.finalization,
        )
      );
    case "CancelTask":
      return (
        right.type === "CancelTask" &&
        left.value.ticket === right.value.ticket &&
        taskIdentityEquals(left.value.task, right.value.task)
      );
  }
}

export function obligationsUnique(obligations: readonly Obligation[]): boolean {
  return obligations.every((obligation, index) =>
    obligations
      .slice(index + 1)
      .every((later) => !obligationEquals(obligation, later)),
  );
}

function ticketLiveTasks(
  graph: TicketGraph,
  ticket: number,
): readonly TaskIdentity[] {
  const found = graph.tickets.get(ticket);
  return found === undefined ? [] : liveTaskList(found);
}

export function obligationAgrees(
  prior: TicketGraph,
  evolved: TicketGraph,
  obligation: Obligation,
): boolean {
  switch (obligation.type) {
    case "ExecuteTask":
      return listHasTask(
        ticketLiveTasks(evolved, obligation.value.ticket),
        obligation.value.task.task,
      );
    case "CancelTask":
      return (
        listHasTask(
          ticketLiveTasks(prior, obligation.value.ticket),
          obligation.value.task,
        ) &&
        !listHasTask(
          ticketLiveTasks(evolved, obligation.value.ticket),
          obligation.value.task,
        )
      );
    case "FinalizeTicket": {
      const ticket = evolved.tickets.get(obligation.value.ticket);
      if (ticket === undefined) return false;
      const state = ticket.state;
      return (
        typeof state !== "string" &&
        state.type === "Finalization" &&
        finalizationOperationEquals(state.value, obligation.value.finalization)
      );
    }
  }
}

export function applyDecision(
  graph: TicketGraph,
  decision: TicketDecision,
): TicketGraph {
  return decision.type === "TicketRefused"
    ? graph
    : evolve(graph, decision.value.event);
}

export function decisionValid(
  graph: TicketGraph,
  decision: TicketDecision,
): boolean {
  if (decision.type === "TicketRefused") {
    return graphEquals(applyDecision(graph, decision), graph);
  }
  const { event, obligations } = decision.value;
  const evolved = evolve(graph, event);
  return (
    obligations.every(
      (obligation) =>
        obligationValid(obligation) &&
        obligationAgrees(graph, evolved, obligation),
    ) &&
    obligationsUnique(obligations) &&
    graphInvariant(evolved)
  );
}
