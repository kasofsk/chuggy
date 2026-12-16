module chuggy_ticket {
  import task_contract.* from "../node_modules/@kasofsk/chug-ticket-domain/model/task-contract/task"
  import evaluation_protocol.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/evaluation/evaluation"
  import ticket_domain.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket"

  type Resume =
    NoResume | ResumeWork | ResumeRework | ResumeEvaluation |
    ResumeFinalization

  pure def resumeOf(state: TicketState): Resume = match state {
    | Escalated(escalation) => match escalation {
        | WorkFailureEscalated(_) => ResumeWork
        | WorkExecutionUnavailableEscalated(_) => ResumeWork
        | EvaluationFailureEscalated(_) => ResumeRework
        | EvaluationBlockedEscalated(_) => ResumeEvaluation
        | FinalizationUnavailableEscalated(_) => ResumeFinalization
      }
    | _ => NoResume
  }

  pure def hasOpenHumanTask(ticket: Ticket): bool = isEscalated(ticket.state)

  type ArtifactMark = NoArtifact | ProducedArtifact(int)

  type LastDecision =
    NoDecision
    | Decided(SuccessfulTicketDecision)
    | Refused(TicketRefusal)

  type TicketLedger = {
    closedEvaluations: List[EvaluationInstance],
    spawned: int,
    completions: int
  }

  pure val emptyLedger: TicketLedger =
    { closedEvaluations: [], spawned: 0, completions: 0 }

  pure def heldInstances(state: TicketState): List[EvaluationInstance] =
    match state {
      | Evaluation(evaluation) => [evaluation]
      | Escalated(escalation) => match escalation {
          | EvaluationBlockedEscalated(saved) => [saved]
          | _ => []
        }
      | _ => []
    }

  pure def ledgerInstances(
      ticket: Ticket, ledger: TicketLedger): List[EvaluationInstance] =
    ledger.closedEvaluations.concat(heldInstances(ticket.state))

  pure def instanceRuns(evaluation: EvaluationInstance): List[StageRun] =
    match evaluation.state {
      | Running(progress) => progress.completedStages.append(progress.stage)
      | EvaluationBlocked(progress) =>
        progress.completedStages.append(progress.stage)
      | EvaluationPassed(completedStages) => completedStages
      | EvaluationFailed(completedStages) => completedStages
    }

  pure def instanceTasks(evaluation: EvaluationInstance): Set[TaskIdentity] =
    instanceRuns(evaluation).foldl(Set(), (found, progress) =>
      found.union(progress.evaluators.keys().map(evaluator =>
        taskIdentityFor(evaluation, progress, evaluator))))

  pure def runSpawnTotal(progress: StageRun): int =
    progress.generation * progress.evaluators.keys().size()

  pure def evaluationSpawnTotal(instances: List[EvaluationInstance]): int =
    instances.foldl(0, (total, evaluation) =>
      total + instanceRuns(evaluation).foldl(0, (n, progress) =>
        n + runSpawnTotal(progress)))

  pure def instanceBlocked(evaluation: EvaluationInstance): bool =
    match evaluation.state {
      | EvaluationBlocked(_) => true
      | _ => false
    }

  pure def artifactOf(ticket: Ticket, ledger: TicketLedger): ArtifactMark =
    val instances = ledgerInstances(ticket, ledger)
    if (instances.length() == 0) NoArtifact
    else ProducedArtifact(instances[instances.length() - 1].input.workResult)

  pure def taskRefOf(task: TaskIdentity): int =
    match task {
      | WorkTask(work) => work.cycle
      | EvaluationTask(evaluation) => evaluation.evaluator
    }

  pure val workResultBand: int = 100

  pure def producedResultRef(task: TaskIdentity): int =
    match task {
      | WorkTask(work) => workResultBand * work.ticket + work.cycle
      | EvaluationTask(evaluation) => evaluation.evaluator
    }

  pure def liveObligations(ticket: Ticket): List[TaskObligation] =
    match ticket.state {
      | Work(work) => [workTaskObligation(ticket, ticket.workCyclesStarted,
          work.source, work.input)]
      | Evaluation(evaluation) => currentTaskObligations(evaluation)
      | _ => []
    }

  pure def liveTasks(ticket: Ticket): Set[TaskIdentity] =
    liveObligations(ticket).foldl(Set(), (found, owed) =>
      found.union(Set(owed.task)))

  pure def producedResult(
      ticket: Ticket, task: TaskIdentity): ValidatedTaskResult =
    { obligation: liveObligations(ticket).select(owed => owed.task == task)[0],
      resultRef: producedResultRef(task) }
}
