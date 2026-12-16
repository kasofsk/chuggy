import { ticketAt } from "./ticketGraph.ts";
import type {
  EvaluationFailureDisposition,
  EvaluationInstance,
  FinalizationResultReport,
  InvalidateEvaluationRequest,
  Obligation,
  ReleasedTicket,
  TaskIdentity,
  TaskTerminalReport,
  Ticket,
  TicketCommand,
  TicketDecision,
  TicketEvent,
  TicketGraph,
  TicketRefusal,
} from "./generated/modelTypes.ts";
import { asTicketId } from "./ids.ts";
import {
  begin,
  currentTaskObligations,
  resumeBlocked,
  reworkEntries,
  taskCurrent,
} from "./evaluation.ts";
import {
  applyEvaluationReport,
  cancelLiveTasks,
  executeEvaluationTasks,
  executeWork,
  finalizationCurrent,
  finalizationResultValid,
  finalize,
  incompleteDependencies,
  invalidatableEvaluation,
  nextCycleNumber,
  producedResult,
  releasedTicketValid,
  reportTask,
  reportTicket,
  reportValid,
  resumedFinalization,
  taskRefOf,
  workTaskObligation,
} from "./ticket.ts";
import {
  acceptedSources,
  anInvalidationEvidence,
  releasedTicketBounded,
  type Config,
} from "./config.ts";
import { isPending, revocationAllowed } from "./phase.ts";
import { dependencyClosure } from "./decisionValid.ts";
import {
  taskIdentityEquals,
  taskObligationEquals,
  workTaskIdentity,
} from "./task.ts";

export type EvaluationFailurePolicy = (
  instance: EvaluationInstance,
) => EvaluationFailureDisposition;

export const dispositionChoices: readonly EvaluationFailureDisposition[] = [
  "ReworkEvaluationFailure",
  "EscalateEvaluationFailure",
  { type: "InvalidateEvaluationFailure", value: anInvalidationEvidence },
];

export function alwaysPolicy(
  disposition: EvaluationFailureDisposition,
): EvaluationFailurePolicy {
  return () => disposition;
}

export const unaskedDisposition: EvaluationFailureDisposition =
  "ReworkEvaluationFailure";

export function reportChoices(
  ticket: Ticket,
  task: TaskIdentity,
): readonly TaskTerminalReport[] {
  const id = ticket.definition.id;
  const failure = { task, evidence: taskRefOf(task) };
  const failures: readonly TaskTerminalReport[] = [
    {
      type: "TerminalFailureReport",
      value: { ticket: id, failure, kind: "ProcessFailure" },
    },
    {
      type: "TerminalFailureReport",
      value: { ticket: id, failure, kind: "ExecutionUnavailableFailure" },
    },
  ];
  const result = producedResult(ticket, task);
  if (task.type === "WorkTask")
    return [
      ...acceptedSources.map((acceptedSourceRef): TaskTerminalReport => ({
        type: "WorkResultReport",
        value: { ticket: id, result, acceptedSourceRef },
      })),
      ...failures,
    ];
  return [
    {
      type: "EvaluationResultReport",
      value: { ticket: id, result, verdict: "EvaluatorPass" },
    },
    {
      type: "EvaluationResultReport",
      value: { ticket: id, result, verdict: "EvaluatorFail" },
    },
    ...failures,
  ];
}

export function decided(
  event: TicketEvent,
  obligations: readonly Obligation[],
): TicketDecision {
  return { type: "TicketDecided", value: { event, obligations } };
}

export function refused(reason: TicketRefusal): TicketDecision {
  return { type: "TicketRefused", value: reason };
}

export function commandValid(command: TicketCommand): boolean {
  switch (command.type) {
    case "CreateTicket":
      return releasedTicketValid(command.value);
    case "UpdateTicket":
      return (
        command.value.ticket > 0 &&
        command.value.expectedRevision > 0 &&
        releasedTicketValid(command.value.definition)
      );
    case "DispatchTicket":
      return command.value.ticket > 0 && command.value.source > 0;
    case "InvalidateEvaluation":
      return (
        command.value.ticket > 0 &&
        command.value.workCycle > 0 &&
        command.value.evidence > 0
      );
    case "ReportTaskTerminal":
      return reportValid(command.value);
    case "ReportFinalizationResult":
      return (
        command.value.ticket > 0 &&
        command.value.workCycle > 0 &&
        command.value.generation > 0 &&
        finalizationResultValid(command.value.result)
      );
    case "RevokeTicket":
    case "ResumeTicket":
      return true;
  }
}

export function commandBounded(
  config: Config,
  command: TicketCommand,
): boolean {
  switch (command.type) {
    case "CreateTicket":
      return releasedTicketBounded(config, command.value);
    case "UpdateTicket":
      return releasedTicketBounded(config, command.value.definition);
    case "DispatchTicket":
    case "RevokeTicket":
    case "ResumeTicket":
    case "InvalidateEvaluation":
    case "ReportTaskTerminal":
    case "ReportFinalizationResult":
      return true;
  }
}

export function commandTaken(config: Config, command: TicketCommand): boolean {
  return commandValid(command) && commandBounded(config, command);
}

export function decideDependencies(
  graph: TicketGraph,
  ticketId: number,
  added: ReadonlySet<number>,
  accepted: TicketDecision,
): TicketDecision {
  if (added.has(ticketId))
    return refused({ type: "SelfDependency", value: ticketId });
  const present = [...added].filter((d) => graph.tickets.has(d));
  const missing = new Set([...added].filter((d) => !graph.tickets.has(d)));
  const revoked = new Set(
    present.filter((d) => ticketAt(graph, asTicketId(d)).state === "Revoked"),
  );
  const cyclic = new Set(
    present.filter((d) => dependencyClosure(graph, d).has(ticketId)),
  );
  if (missing.size > 0)
    return refused({
      type: "DependenciesNotFound",
      value: { ticket: ticketId, dependencies: missing },
    });
  if (revoked.size > 0)
    return refused({
      type: "DependenciesRevoked",
      value: { ticket: ticketId, dependencies: revoked },
    });
  if (cyclic.size > 0)
    return refused({
      type: "DependencyCycle",
      value: { ticket: ticketId, dependencies: cyclic },
    });
  return accepted;
}

export function decideCreate(
  graph: TicketGraph,
  definition: ReleasedTicket,
): TicketDecision {
  if (graph.tickets.has(definition.id))
    return refused({ type: "TicketAlreadyExists", value: definition.id });
  return decideDependencies(
    graph,
    definition.id,
    definition.dependencies,
    decided({ type: "TicketCreated", value: definition }, []),
  );
}

export type TicketUpdateRequest = Extract<
  TicketCommand,
  { type: "UpdateTicket" }
>["value"];

export function decideUpdate(
  graph: TicketGraph,
  update: TicketUpdateRequest,
): TicketDecision {
  if (!graph.tickets.has(update.ticket))
    return refused({ type: "TicketNotFound", value: update.ticket });
  const id = asTicketId(update.ticket);
  const ticket = ticketAt(graph, id);
  if (!isPending(ticket.state))
    return refused({ type: "TicketNotPending", value: id });
  if (update.definition.id !== id)
    return refused({ type: "TicketIdentityMismatch", value: id });
  if (update.expectedRevision !== ticket.revision)
    return refused({
      type: "TicketRevisionStale",
      value: {
        ticket: id,
        expected: update.expectedRevision,
        current: ticket.revision,
      },
    });
  const kept = ticket.definition.dependencies;
  return decideDependencies(
    graph,
    id,
    new Set([...update.definition.dependencies].filter((d) => !kept.has(d))),
    decided(
      {
        type: "TicketUpdated",
        value: {
          ticket: id,
          revision: ticket.revision + 1,
          definition: update.definition,
        },
      },
      [],
    ),
  );
}

export function decideDispatch(
  graph: TicketGraph,
  dispatch: { readonly ticket: number; readonly source: number },
): TicketDecision {
  if (!graph.tickets.has(dispatch.ticket))
    return refused({ type: "TicketNotFound", value: dispatch.ticket });
  const id = asTicketId(dispatch.ticket);
  const ticket = ticketAt(graph, id);
  if (!isPending(ticket.state))
    return refused({ type: "TicketNotPending", value: id });
  const incomplete = incompleteDependencies(graph, ticket);
  if (incomplete.size > 0)
    return refused({
      type: "DependenciesIncomplete",
      value: { ticket: id, dependencies: incomplete },
    });
  return decided({ type: "TicketDispatched", value: dispatch }, [
    executeWork(ticket, nextCycleNumber(ticket)),
  ]);
}

export function decideRevoke(
  graph: TicketGraph,
  ticketId: number,
): TicketDecision {
  if (!graph.tickets.has(ticketId))
    return refused({ type: "TicketNotFound", value: ticketId });
  const id = asTicketId(ticketId);
  const ticket = ticketAt(graph, id);
  if (!revocationAllowed(ticket.state))
    return refused({ type: "TicketNotRevocable", value: id });
  return decided({ type: "TicketRevoked", value: id }, cancelLiveTasks(ticket));
}

export function decideResume(
  graph: TicketGraph,
  ticketId: number,
): TicketDecision {
  if (!graph.tickets.has(ticketId))
    return refused({ type: "TicketNotFound", value: ticketId });
  const id = asTicketId(ticketId);
  const ticket = ticketAt(graph, id);
  const state = ticket.state;
  if (typeof state === "string" || state.type !== "Escalated")
    return refused({ type: "TicketNotResumable", value: id });
  const wall = state.value;
  switch (wall.type) {
    case "WorkFailureEscalated":
    case "WorkExecutionUnavailableEscalated":
      return decided({ type: "TicketWorkResumed", value: id }, [
        executeWork(ticket, nextCycleNumber(ticket)),
      ]);
    case "EvaluationFailureEscalated":
      return decided({ type: "TicketWorkResumed", value: id }, [
        executeWork(ticket, nextCycleNumber(ticket)),
      ]);
    case "EvaluationBlockedEscalated":
      return decided(
        { type: "TicketEvaluationResumed", value: id },
        executeEvaluationTasks(id, resumeBlocked(wall.value)),
      );
    case "FinalizationUnavailableEscalated":
      return decided({ type: "TicketFinalizationResumed", value: id }, [
        finalize(ticket, resumedFinalization(wall.value.finalization)),
      ]);
  }
}

export function decideInvalidateEvaluation(
  graph: TicketGraph,
  request: InvalidateEvaluationRequest,
): TicketDecision {
  if (!graph.tickets.has(request.ticket))
    return refused({ type: "TicketNotFound", value: request.ticket });
  const ticket = ticketAt(graph, asTicketId(request.ticket));
  const evaluation = invalidatableEvaluation(ticket.state);
  if (evaluation === null || evaluation.workCycle !== request.workCycle)
    return refused({
      type: "EvaluationNotCurrent",
      value: { ticket: request.ticket, workCycle: request.workCycle },
    });
  const state = ticket.state;
  return decided(
    {
      type: "TicketEvaluationInvalidated",
      value: {
        ticket: request.ticket,
        workCycle: request.workCycle,
        evidence: request.evidence,
      },
    },
    [
      ...(typeof state !== "string" && state.type === "Evaluation"
        ? cancelLiveTasks(ticket)
        : []),
      executeWork(ticket, nextCycleNumber(ticket)),
    ],
  );
}

function decideWorkTerminal(
  ticket: Ticket,
  report: TaskTerminalReport,
): TicketDecision {
  switch (report.type) {
    case "WorkResultReport": {
      const { ticket: id, result, acceptedSourceRef } = report.value;
      const evaluation = begin(
        ticket.workCyclesStarted,
        {
          ticket: ticket.definition.id,
          workResult: result.resultRef,
          acceptedSourceRef,
        },
        ticket.definition.evaluationPlan,
      );
      return decided(
        {
          type: "TicketWorkResultAccepted",
          value: { ticket: id, result, acceptedSourceRef },
        },
        executeEvaluationTasks(id, evaluation),
      );
    }
    case "TerminalFailureReport": {
      const fact = {
        ticket: report.value.ticket,
        task: report.value.failure.task,
        evidence: report.value.failure.evidence,
      };
      return report.value.kind === "ProcessFailure"
        ? decided({ type: "TicketWorkProcessFailed", value: fact }, [])
        : decided({ type: "TicketWorkExecutionUnavailable", value: fact }, []);
    }
    case "EvaluationResultReport":
      return refused({
        type: "TaskNotCurrent",
        value: {
          ticket: report.value.ticket,
          task: report.value.result.obligation.task,
        },
      });
  }
}

export function runningStageIndex(instance: EvaluationInstance): number {
  return instance.state.type === "Running"
    ? instance.state.value.stage.stageIndex
    : -1;
}

function decideEvaluationTerminal(
  ticket: Ticket,
  evaluation: EvaluationInstance,
  report: TaskTerminalReport,
  failurePolicy: EvaluationFailurePolicy,
): TicketDecision {
  const id = reportTicket(report);
  const priorStage = runningStageIndex(evaluation);
  const updated = applyEvaluationReport(evaluation, report);
  const fact = { ticket: id, report };
  const state = updated.state;
  switch (state.type) {
    case "Running":
      return decided(
        { type: "TicketEvaluationProgressed", value: fact },
        state.value.stage.stageIndex === priorStage
          ? []
          : executeEvaluationTasks(id, updated),
      );
    case "EvaluationPassed":
      return decided({ type: "TicketEvaluationPassed", value: fact }, [
        finalize(ticket, {
          workCycle: updated.workCycle,
          generation: 1,
          input: updated.input.workResult,
          source: updated.input.acceptedSourceRef,
        }),
      ]);
    case "EvaluationFailed": {
      const entries = reworkEntries(updated, state.value);
      const rework = { ticket: id, report, evidence: entries };
      const disposition = failurePolicy(updated);
      if (typeof disposition !== "string")
        return decided(
          {
            type: "TicketEvaluationFailureInvalidated",
            value: { ticket: id, report, evidence: disposition.value },
          },
          [executeWork(ticket, nextCycleNumber(ticket))],
        );
      return disposition === "ReworkEvaluationFailure"
        ? decided({ type: "TicketEvaluationReworkStarted", value: rework }, [
            executeWork(ticket, nextCycleNumber(ticket)),
          ])
        : decided(
            { type: "TicketEvaluationFailureEscalated", value: rework },
            [],
          );
    }
    case "EvaluationBlocked":
      return decided({ type: "TicketEvaluationBlocked", value: fact }, []);
  }
}

export function decideTaskTerminal(
  graph: TicketGraph,
  report: TaskTerminalReport,
  failurePolicy: EvaluationFailurePolicy,
): TicketDecision {
  if (!graph.tickets.has(reportTicket(report)))
    return refused({ type: "TicketNotFound", value: reportTicket(report) });
  const ticket = ticketAt(graph, asTicketId(reportTicket(report)));
  const task = reportTask(report);
  const notCurrent = refused({
    type: "TaskNotCurrent",
    value: { ticket: reportTicket(report), task },
  });
  const state = ticket.state;
  if (typeof state === "string") return notCurrent;
  switch (state.type) {
    case "Work": {
      const current =
        taskIdentityEquals(
          workTaskIdentity(ticket.definition.id, ticket.workCyclesStarted),
          task,
        ) &&
        (report.type === "WorkResultReport"
          ? taskObligationEquals(
              report.value.result.obligation,
              workTaskObligation(ticket, ticket.workCyclesStarted),
            )
          : report.type === "TerminalFailureReport");
      return current ? decideWorkTerminal(ticket, report) : notCurrent;
    }
    case "Evaluation": {
      const evaluation = state.value;
      const current =
        taskCurrent(evaluation, task) &&
        (report.type === "EvaluationResultReport"
          ? currentTaskObligations(evaluation).some((owed) =>
              taskObligationEquals(owed, report.value.result.obligation),
            )
          : report.type === "TerminalFailureReport");
      return current
        ? decideEvaluationTerminal(ticket, evaluation, report, failurePolicy)
        : notCurrent;
    }
    case "Finalization":
    case "Escalated":
      return notCurrent;
  }
}

export function decideFinalizationResult(
  graph: TicketGraph,
  report: FinalizationResultReport,
): TicketDecision {
  if (!graph.tickets.has(report.ticket))
    return refused({ type: "TicketNotFound", value: report.ticket });
  const ticket = ticketAt(graph, asTicketId(report.ticket));
  const { workCycle, generation } = report;
  const state = ticket.state;
  if (
    typeof state === "string" ||
    state.type !== "Finalization" ||
    !finalizationCurrent(state.value, workCycle, generation)
  )
    return refused({
      type: "FinalizationNotCurrent",
      value: { ticket: report.ticket, workCycle, generation },
    });
  const fact = {
    ticket: report.ticket,
    workCycle,
    generation,
    evidence: report.result.value,
  };
  switch (report.result.type) {
    case "FinalizationSucceeded":
      return decided({ type: "TicketFinalizationSucceeded", value: fact }, []);
    case "FinalizationNeedsWork":
      return decided({ type: "TicketFinalizationNeedsWork", value: fact }, [
        executeWork(ticket, nextCycleNumber(ticket)),
      ]);
    case "FinalizationResultUnavailable":
      return decided(
        { type: "TicketFinalizationUnavailable", value: fact },
        [],
      );
  }
}

export function decide(
  graph: TicketGraph,
  command: TicketCommand,
  failurePolicy: EvaluationFailurePolicy,
): TicketDecision {
  switch (command.type) {
    case "CreateTicket":
      return decideCreate(graph, command.value);
    case "UpdateTicket":
      return decideUpdate(graph, command.value);
    case "DispatchTicket":
      return decideDispatch(graph, command.value);
    case "RevokeTicket":
      return decideRevoke(graph, command.value);
    case "ResumeTicket":
      return decideResume(graph, command.value);
    case "InvalidateEvaluation":
      return decideInvalidateEvaluation(graph, command.value);
    case "ReportTaskTerminal":
      return decideTaskTerminal(graph, command.value, failurePolicy);
    case "ReportFinalizationResult":
      return decideFinalizationResult(graph, command.value);
  }
}
