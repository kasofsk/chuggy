import { ticketAt, ticketIds } from "./ticketGraph.ts";
import type {
  Escalation,
  EvaluationInstance,
  EvaluationReworkEntry,
  FinalizationOperation,
  ReleasedTicket,
  StageDefinition,
  Ticket,
  TicketGraph,
  TicketLedger,
  TicketState,
  WorkCause,
  WorkEscalation,
  WorkInput,
} from "./generated/modelTypes.ts";
import { taskDefinitionEquals } from "./task.ts";
import { instanceEquals, stageDefinitionEquals } from "./evaluation.ts";

function listEquals<Value>(
  left: readonly Value[],
  right: readonly Value[],
  equals: (leftValue: Value, rightValue: Value) => boolean,
): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => {
      const other = right[index];
      return other !== undefined && equals(value, other);
    })
  );
}

function sameValue<Value extends number | string>(
  left: Value,
  right: Value,
): boolean {
  return left === right;
}

function dependenciesInOrder(
  dependencies: ReadonlySet<number>,
): readonly number[] {
  return [...dependencies].sort((a, b) => a - b);
}

export function dependenciesEqual(
  left: ReadonlySet<number>,
  right: ReadonlySet<number>,
): boolean {
  return listEquals(
    dependenciesInOrder(left),
    dependenciesInOrder(right),
    sameValue,
  );
}

export function releasedTicketEquals(
  left: ReleasedTicket,
  right: ReleasedTicket,
): boolean {
  return (
    left.id === right.id &&
    left.content === right.content &&
    dependenciesEqual(left.dependencies, right.dependencies) &&
    taskDefinitionEquals(left.workConfiguration, right.workConfiguration) &&
    listEquals(
      left.evaluationPlan.stages,
      right.evaluationPlan.stages,
      ticketEqualsStage,
    ) &&
    left.finalizationConfiguration === right.finalizationConfiguration
  );
}

function ticketEqualsStage(
  left: StageDefinition,
  right: StageDefinition,
): boolean {
  return stageDefinitionEquals(left, right);
}

export function finalizationOperationEquals(
  left: FinalizationOperation,
  right: FinalizationOperation,
): boolean {
  return (
    left.workCycle === right.workCycle &&
    left.generation === right.generation &&
    left.input === right.input &&
    left.source === right.source
  );
}

function ticketEqualsInstance(
  left: EvaluationInstance,
  right: EvaluationInstance,
): boolean {
  return instanceEquals(left, right);
}

function reworkEntriesEqual(
  left: readonly EvaluationReworkEntry[],
  right: readonly EvaluationReworkEntry[],
): boolean {
  return listEquals(
    left,
    right,
    (l, r) => l.evaluator === r.evaluator && l.resultRef === r.resultRef,
  );
}

export function workCauseEquals(left: WorkCause, right: WorkCause): boolean {
  if (left === "InitialWork" || right === "InitialWork") return left === right;
  switch (left.type) {
    case "EvaluationRework":
      return (
        right.type === "EvaluationRework" &&
        reworkEntriesEqual(left.value, right.value)
      );
    case "FinalizationRework":
      return right.type === "FinalizationRework" && left.value === right.value;
    case "StackInvalidated":
      return right.type === "StackInvalidated" && left.value === right.value;
  }
}

export function workInputEquals(left: WorkInput, right: WorkInput): boolean {
  return (
    left.released === right.released &&
    workCauseEquals(left.cause, right.cause) &&
    listEquals(left.retryEvidence, right.retryEvidence, sameValue)
  );
}

function workEscalationEquals(
  left: WorkEscalation,
  right: WorkEscalation,
): boolean {
  return (
    workInputEquals(left.resumeInput, right.resumeInput) &&
    left.source === right.source &&
    left.evidence === right.evidence
  );
}

export function escalationEquals(left: Escalation, right: Escalation): boolean {
  switch (left.type) {
    case "WorkFailureEscalated":
      return (
        right.type === "WorkFailureEscalated" &&
        workEscalationEquals(left.value, right.value)
      );
    case "WorkExecutionUnavailableEscalated":
      return (
        right.type === "WorkExecutionUnavailableEscalated" &&
        workEscalationEquals(left.value, right.value)
      );
    case "EvaluationFailureEscalated":
      return (
        right.type === "EvaluationFailureEscalated" &&
        reworkEntriesEqual(left.value.evidence, right.value.evidence) &&
        left.value.source === right.value.source
      );
    case "EvaluationBlockedEscalated":
      return (
        right.type === "EvaluationBlockedEscalated" &&
        ticketEqualsInstance(left.value, right.value)
      );
    case "FinalizationUnavailableEscalated":
      return (
        right.type === "FinalizationUnavailableEscalated" &&
        finalizationOperationEquals(
          left.value.finalization,
          right.value.finalization,
        ) &&
        left.value.evidence === right.value.evidence
      );
  }
}

export function ticketStateEquals(
  left: TicketState,
  right: TicketState,
): boolean {
  if (typeof left === "string" || typeof right === "string")
    return left === right;
  switch (left.type) {
    case "Work":
      return (
        right.type === "Work" &&
        workInputEquals(left.value.input, right.value.input) &&
        left.value.source === right.value.source
      );
    case "Evaluation":
      return (
        right.type === "Evaluation" &&
        ticketEqualsInstance(left.value, right.value)
      );
    case "Finalization":
      return (
        right.type === "Finalization" &&
        finalizationOperationEquals(left.value, right.value)
      );
    case "Escalated":
      return (
        right.type === "Escalated" && escalationEquals(left.value, right.value)
      );
  }
}

export function ticketEquals(left: Ticket, right: Ticket): boolean {
  return (
    releasedTicketEquals(left.definition, right.definition) &&
    left.revision === right.revision &&
    left.workCyclesStarted === right.workCyclesStarted &&
    ticketStateEquals(left.state, right.state)
  );
}

export function ledgerEquals(left: TicketLedger, right: TicketLedger): boolean {
  return (
    listEquals(
      left.closedEvaluations,
      right.closedEvaluations,
      ticketEqualsInstance,
    ) &&
    left.spawned === right.spawned &&
    left.completions === right.completions
  );
}

export function ledgersEqual(
  left: ReadonlyMap<number, TicketLedger>,
  right: ReadonlyMap<number, TicketLedger>,
): boolean {
  const leftIds = [...left.keys()].sort((a, b) => a - b);
  const rightIds = [...right.keys()].sort((a, b) => a - b);
  return (
    listEquals(leftIds, rightIds, sameValue) &&
    leftIds.every((id) => {
      const l = left.get(id);
      const r = right.get(id);
      return l !== undefined && r !== undefined && ledgerEquals(l, r);
    })
  );
}

export function graphEquals(left: TicketGraph, right: TicketGraph): boolean {
  const leftIds = ticketIds(left);
  return (
    listEquals(leftIds, ticketIds(right), sameValue) &&
    leftIds.every((id) => ticketEquals(ticketAt(left, id), ticketAt(right, id)))
  );
}
