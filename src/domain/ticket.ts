import type {
  ArtifactMark,
  EvaluationInstance,
  EvaluationReworkEntry,
  FinalizationOperation,
  FinalizationResult,
  Obligation,
  ReleasedTicket,
  Resume,
  StageRun,
  TaskIdentity,
  TaskObligation,
  TaskTerminalReport,
  Ticket,
  TicketGraph,
  TicketLedger,
  TicketState,
  ValidatedTaskResult,
  WorkInput,
} from "./generated/modelTypes.ts";
import {
  applyFailure,
  applyProduced,
  currentTaskObligations,
  planValid,
  taskCurrent,
  taskIdentityFor,
} from "./evaluation.ts";
import { isEscalated, isPending } from "./phase.ts";
import {
  taskDefinitionValid,
  taskIdentityEquals,
  taskIdentityValid,
  taskObligationValid,
  workTaskIdentity,
} from "./task.ts";
import { ticketAt } from "./ticketGraph.ts";
import { asTicketId } from "./ids.ts";

export function releasedContentValid(content: number): boolean {
  return content > 0;
}

export function releasedTicketValid(definition: ReleasedTicket): boolean {
  return (
    definition.id > 0 &&
    releasedContentValid(definition.content) &&
    [...definition.dependencies].every((d) => d > 0) &&
    taskDefinitionValid(definition.workConfiguration) &&
    planValid(definition.evaluationPlan) &&
    definition.finalizationConfiguration > 0
  );
}

export function finalizationResultValid(result: FinalizationResult): boolean {
  return result.value > 0;
}

export function reportTicket(report: TaskTerminalReport): number {
  return report.value.ticket;
}

export function reportTask(report: TaskTerminalReport): TaskIdentity {
  switch (report.type) {
    case "WorkResultReport":
    case "EvaluationResultReport":
      return report.value.result.obligation.task;
    case "TerminalFailureReport":
      return report.value.failure.task;
  }
}

export function reportValid(report: TaskTerminalReport): boolean {
  switch (report.type) {
    case "WorkResultReport":
      return (
        report.value.ticket > 0 &&
        taskObligationValid(report.value.result.obligation) &&
        report.value.result.resultRef > 0 &&
        report.value.acceptedSourceRef > 0
      );
    case "EvaluationResultReport":
      return (
        report.value.ticket > 0 &&
        taskObligationValid(report.value.result.obligation) &&
        report.value.result.resultRef > 0
      );
    case "TerminalFailureReport":
      return (
        report.value.ticket > 0 &&
        taskIdentityValid(report.value.failure.task) &&
        report.value.failure.evidence > 0
      );
  }
}

export function applyEvaluationReport(
  instance: EvaluationInstance,
  report: TaskTerminalReport,
): EvaluationInstance {
  switch (report.type) {
    case "EvaluationResultReport":
      return applyProduced(
        instance,
        report.value.result.obligation.task,
        report.value.result,
        report.value.verdict,
      );
    case "TerminalFailureReport":
      return applyFailure(
        instance,
        report.value.failure.task,
        report.value.kind,
        report.value.failure.evidence,
      );
    case "WorkResultReport":
      return instance;
  }
}

export function reportAdmissible(
  instance: EvaluationInstance,
  report: TaskTerminalReport,
): boolean {
  return taskCurrent(instance, reportTask(report));
}

export function initialWorkInput(definition: ReleasedTicket): WorkInput {
  return {
    released: definition.content,
    cause: "InitialWork",
    retryEvidence: [],
  };
}

export function retryWorkInput(input: WorkInput, evidence: number): WorkInput {
  return { ...input, retryEvidence: [...input.retryEvidence, evidence] };
}

export function nextCycleNumber(ticket: Ticket): number {
  return ticket.workCyclesStarted + 1;
}

export function evaluationReworkInput(
  definition: ReleasedTicket,
  entries: readonly EvaluationReworkEntry[],
): WorkInput {
  return {
    released: definition.content,
    cause: { type: "EvaluationRework", value: entries },
    retryEvidence: [],
  };
}

export function finalizationReworkInput(
  definition: ReleasedTicket,
  evidence: number,
): WorkInput {
  return {
    released: definition.content,
    cause: { type: "FinalizationRework", value: evidence },
    retryEvidence: [],
  };
}

export function invalidatedWorkInput(
  definition: ReleasedTicket,
  evidence: number,
): WorkInput {
  return {
    released: definition.content,
    cause: { type: "StackInvalidated", value: evidence },
    retryEvidence: [],
  };
}

export function invalidatableEvaluation(
  state: TicketState,
): EvaluationInstance | null {
  if (typeof state === "string") return null;
  if (state.type === "Evaluation") return state.value;
  if (
    state.type === "Escalated" &&
    state.value.type === "EvaluationBlockedEscalated"
  )
    return state.value.value;
  return null;
}

export function workTaskObligation(
  ticket: Ticket,
  cycleNumber: number,
): TaskObligation {
  return {
    task: workTaskIdentity(ticket.definition.id, cycleNumber),
    definition: ticket.definition.workConfiguration,
    contextRef: cycleNumber,
  };
}

export function executeWork(ticket: Ticket, cycleNumber: number): Obligation {
  return {
    type: "ExecuteTask",
    value: {
      ticket: ticket.definition.id,
      task: workTaskObligation(ticket, cycleNumber),
    },
  };
}

export function resumedFinalization(
  operation: FinalizationOperation,
): FinalizationOperation {
  return { ...operation, generation: operation.generation + 1 };
}

export function finalizationCurrent(
  operation: FinalizationOperation,
  workCycle: number,
  generation: number,
): boolean {
  return (
    operation.workCycle === workCycle && operation.generation === generation
  );
}

export function executeEvaluationTasks(
  ticket: number,
  instance: EvaluationInstance,
): readonly Obligation[] {
  return currentTaskObligations(instance).map((task): Obligation => ({
    type: "ExecuteTask",
    value: { ticket, task },
  }));
}

export function finalize(
  ticket: Ticket,
  operation: FinalizationOperation,
): Obligation {
  return {
    type: "FinalizeTicket",
    value: {
      ticket: ticket.definition.id,
      finalization: operation,
      configuration: ticket.definition.finalizationConfiguration,
    },
  };
}

export function dependencyComplete(
  graph: TicketGraph,
  dependency: number,
): boolean {
  return ticketAt(graph, asTicketId(dependency)).state === "Done";
}

export function incompleteDependencies(
  graph: TicketGraph,
  ticket: Ticket,
): ReadonlySet<number> {
  return new Set(
    [...ticket.definition.dependencies].filter(
      (d) => !dependencyComplete(graph, d),
    ),
  );
}

export function dependenciesComplete(
  graph: TicketGraph,
  ticket: Ticket,
): boolean {
  return incompleteDependencies(graph, ticket).size === 0;
}

export function isReady(graph: TicketGraph, id: number): boolean {
  const ticket = graph.tickets.get(id);
  return (
    ticket !== undefined &&
    isPending(ticket.state) &&
    dependenciesComplete(graph, ticket)
  );
}

export function liveTaskList(ticket: Ticket): readonly TaskIdentity[] {
  const state = ticket.state;
  if (state === "Pending" || state === "Done" || state === "Revoked") return [];
  switch (state.type) {
    case "Work":
      return [workTaskIdentity(ticket.definition.id, ticket.workCyclesStarted)];
    case "Evaluation":
      return currentTaskObligations(state.value).map((owed) => owed.task);
    case "Finalization":
    case "Escalated":
      return [];
  }
}

export function listHasTask(
  tasks: readonly TaskIdentity[],
  task: TaskIdentity,
): boolean {
  return tasks.some((owed) => taskIdentityEquals(owed, task));
}

export function cancelLiveTasks(ticket: Ticket): readonly Obligation[] {
  return liveTaskList(ticket).map((task): Obligation => ({
    type: "CancelTask",
    value: { ticket: ticket.definition.id, task },
  }));
}

export function resumeOf(state: TicketState): Resume {
  if (typeof state === "string" || state.type !== "Escalated")
    return "NoResume";
  switch (state.value.type) {
    case "WorkFailureEscalated":
    case "WorkExecutionUnavailableEscalated":
      return "ResumeWork";
    case "EvaluationFailureEscalated":
      return "ResumeRework";
    case "EvaluationBlockedEscalated":
      return "ResumeEvaluation";
    case "FinalizationUnavailableEscalated":
      return "ResumeFinalization";
  }
}

export function hasOpenHumanTask(ticket: Ticket): boolean {
  return isEscalated(ticket.state);
}

export const emptyLedger: TicketLedger = {
  closedEvaluations: [],
  spawned: 0,
  completions: 0,
};

export function heldInstances(
  state: TicketState,
): readonly EvaluationInstance[] {
  if (typeof state === "string") return [];
  if (state.type === "Evaluation") return [state.value];
  if (
    state.type === "Escalated" &&
    state.value.type === "EvaluationBlockedEscalated"
  )
    return [state.value.value];
  return [];
}

export function ledgerInstances(
  ticket: Ticket,
  ledger: TicketLedger,
): readonly EvaluationInstance[] {
  return [...ledger.closedEvaluations, ...heldInstances(ticket.state)];
}

export function instanceRuns(
  instance: EvaluationInstance,
): readonly StageRun[] {
  const state = instance.state;
  switch (state.type) {
    case "Running":
    case "EvaluationBlocked":
      return [...state.value.completedStages, state.value.stage];
    case "EvaluationPassed":
    case "EvaluationFailed":
      return state.value;
  }
}

export function instanceBlocked(instance: EvaluationInstance): boolean {
  return instance.state.type === "EvaluationBlocked";
}

export function runSpawnTotal(run: StageRun): number {
  return run.generation * run.evaluators.size;
}

export function evaluationSpawnTotal(
  instances: readonly EvaluationInstance[],
): number {
  return instances.reduce(
    (total, instance) =>
      total +
      instanceRuns(instance).reduce((n, run) => n + runSpawnTotal(run), 0),
    0,
  );
}

export function artifactOf(ticket: Ticket, ledger: TicketLedger): ArtifactMark {
  const instances = ledgerInstances(ticket, ledger);
  const latest = instances[instances.length - 1];
  if (latest === undefined) return "NoArtifact";
  return { type: "ProducedArtifact", value: latest.input.workResult };
}

export function finalizationOf(
  ticket: Ticket,
): FinalizationOperation | undefined {
  const state = ticket.state;
  if (typeof state === "string") return undefined;
  if (state.type === "Finalization") return state.value;
  if (
    state.type === "Escalated" &&
    state.value.type === "FinalizationUnavailableEscalated"
  )
    return state.value.value.finalization;
  return undefined;
}

export function attemptGeneration(ticket: Ticket): number {
  return finalizationOf(ticket)?.generation ?? 0;
}

export function instanceTasks(
  instance: EvaluationInstance,
): readonly TaskIdentity[] {
  return instanceRuns(instance).flatMap((run) =>
    [...run.evaluators.keys()]
      .sort((a, b) => a - b)
      .map((evaluator) => taskIdentityFor(instance, run, evaluator)),
  );
}

export function liveObligations(ticket: Ticket): readonly TaskObligation[] {
  const state = ticket.state;
  if (typeof state === "string") return [];
  if (state.type === "Work")
    return [workTaskObligation(ticket, ticket.workCyclesStarted)];
  if (state.type === "Evaluation") return currentTaskObligations(state.value);
  return [];
}

export function liveTasks(ticket: Ticket): readonly TaskIdentity[] {
  return liveObligations(ticket).map((owed) => owed.task);
}

export function owesTask(ticket: Ticket, task: TaskIdentity): boolean {
  return listHasTask(liveTasks(ticket), task);
}

export function producedResult(
  ticket: Ticket,
  task: TaskIdentity,
): ValidatedTaskResult {
  const obligation = liveObligations(ticket).find((owed) =>
    taskIdentityEquals(owed.task, task),
  );
  if (obligation === undefined)
    throw new Error("producedResult: the ticket owes this task nothing");
  return { obligation, resultRef: producedResultRef(task) };
}

export function taskRefOf(task: TaskIdentity): number {
  return task.type === "WorkTask" ? task.value.cycle : task.value.evaluator;
}

const workResultBand = 100;

export function producedResultRef(task: TaskIdentity): number {
  return task.type === "WorkTask"
    ? workResultBand * task.value.ticket + task.value.cycle
    : task.value.evaluator;
}

export function evaluationFailureReworksStarted(
  ticket: Ticket,
  ledger: TicketLedger,
): number {
  return ledger.closedEvaluations.filter(
    (instance) =>
      instance.state.type === "EvaluationFailed" &&
      instance.workCycle < ticket.workCyclesStarted,
  ).length;
}
