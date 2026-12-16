module chuggy_domain {
  import task_contract.* from "../node_modules/@kasofsk/chug-ticket-domain/model/task-contract/task"
  import evaluation_protocol.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/evaluation/evaluation"
  import ticket_domain.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket"
  import chuggy_ticket.* from "./ticket"

  const N_TICKETS: int
  const N_TASKS: int
  const MAX_STAGES: int
  pure val ticketIdUniverse: Set[int] = 1.to(N_TICKETS * 2)

  pure val dispositionChoices: Set[EvaluationFailureDisposition] =
    Set(ReworkEvaluationFailure, EscalateEvaluationFailure,
      InvalidateEvaluationFailure(anInvalidationEvidence))

  pure val unaskedDisposition: EvaluationFailureDisposition =
    ReworkEvaluationFailure

  pure val aDispatchSource: int = 9
  pure val anAcceptedSource: int = 11
  pure val dispatchSources: Set[int] =
    Set(aDispatchSource, aDispatchSource + 1)
  pure val acceptedSources: Set[int] =
    Set(anAcceptedSource, anAcceptedSource + 1)

  pure val aFinalizationEvidence: int = 15
  pure val finalizationEvidences: Set[int] =
    Set(aFinalizationEvidence, aFinalizationEvidence + 1)

  pure val anInvalidationEvidence: int = 17

  pure val finalizationResults: Set[FinalizationResult] =
    finalizationEvidences.map(evidence => FinalizationSucceeded(evidence))
      .union(finalizationEvidences.map(evidence =>
        FinalizationNeedsWork(evidence)))
      .union(finalizationEvidences.map(evidence =>
        FinalizationResultUnavailable(evidence)))

  pure def reportChoices(
      jb: Ticket, task: TaskIdentity): Set[TaskTerminalReport] =
    val j = jb.definition.id
    val failures = Set(ProcessFailure, ExecutionUnavailableFailure)
      .map(kind => TerminalFailureReport({ ticket: j,
        failure: { task: task, evidence: taskRefOf(task) }, kind: kind }))
    match task {
      | WorkTask(_) => failures.union(acceptedSources.map(accepted =>
          WorkResultReport({ ticket: j, result: producedResult(jb, task),
            acceptedSourceRef: accepted })))
      | EvaluationTask(_) => failures.union(
          Set(EvaluatorPass, EvaluatorFail).map(verdict =>
            EvaluationResultReport({ ticket: j,
              result: producedResult(jb, task), verdict: verdict })))
    }

  pure def evaluatorTaskOf(key: int): TaskDefinition = {
    workload: 4 * key - 3,
    inputs: 4 * key - 2,
    executionRequirements: 4 * key - 1,
    resultContract: 4 * key
  }

  pure def evaluatorOf(key: int): EvaluatorDefinition = {
    key: key, task: evaluatorTaskOf(key) }

  pure val everyEvaluator: List[EvaluatorDefinition] =
    range(1, N_TASKS + 1).foldl([], (roster, k) => roster.append(evaluatorOf(k)))

  pure val stageChoices: Set[List[EvaluatorDefinition]] =
    everyEvaluator.foldl(Set([]), (acc, entry) =>
      acc.union(acc.map(roster => roster.append(entry))))
      .filter(roster => roster.length() >= 1)

  pure val validPlans: Set[List[StageDefinition]] =
    1.to(MAX_STAGES).fold(Set([]), (acc, _) =>
      acc.union(acc.map(p => stageChoices.map(roster =>
        p.append({ key: p.length() + 1, evaluators: roster }))).flatten()))
      .filter(p => p.length() >= 1)

  pure val defaultPlan: List[StageDefinition] =
    [{ key: 1, evaluators: everyEvaluator }]

  pure def releaseRef(j: int, slot: int): int = 20 * j + slot

  pure val revisionBand: int = 1000

  pure def revisionRef(j: int, revision: int, slot: int): int =
    releaseRef(j, slot) + revisionBand * (revision - 1)

  pure def revisedTicketOf(
      j: int, revision: int, dependencies_: Set[int],
      stages: List[StageDefinition]): ReleasedTicket = {
    id: j,
    content: revisionRef(j, revision, 1),
    dependencies: dependencies_,
    workConfiguration: {
      workload: revisionRef(j, revision, 2),
      inputs: revisionRef(j, revision, 3),
      executionRequirements: revisionRef(j, revision, 4),
      resultContract: revisionRef(j, revision, 5)
    },
    evaluationPlan: { stages: stages },
    finalizationConfiguration: revisionRef(j, revision, 6)
  }

  pure def releasedTicketOf(
      j: int, dependencies_: Set[int],
      stages: List[StageDefinition]): ReleasedTicket =
    revisedTicketOf(j, 1, dependencies_, stages)

  pure def releasedTicketBounded(definition: ReleasedTicket): bool = and {
    definition.evaluationPlan.stages.length() <= MAX_STAGES,
    definition.evaluationPlan.stages.indices().forall(i =>
      val stage = definition.evaluationPlan.stages[i]
      and {
        stage.key == i + 1,
        evaluatorKeys(stage).forall(k => k >= 1 and k <= N_TASKS)
      })
  }

  pure def commandBounded(command: TicketCommand): bool = match command {
    | CreateTicket(definition) => releasedTicketBounded(definition)
    | UpdateTicket(update) => releasedTicketBounded(update.definition)
    | _ => true
  }

  pure def commandTaken(command: TicketCommand): bool =
    commandValid(command) and commandBounded(command)

  pure def eventTicket(fact: TicketEvent): int = match fact {
    | TicketCreated(definition) => definition.id
    | TicketUpdated(update) => update.ticket
    | TicketDispatched(dispatch) => dispatch.ticket
    | TicketRevoked(ticket) => ticket
    | TicketWorkResumed(ticket) => ticket
    | TicketEvaluationResumed(ticket) => ticket
    | TicketFinalizationResumed(ticket) => ticket
    | TicketWorkResultAccepted(accepted) => accepted.ticket
    | TicketWorkProcessFailed(failure) => failure.ticket
    | TicketWorkExecutionUnavailable(failure) => failure.ticket
    | TicketEvaluationProgressed(progress) => progress.ticket
    | TicketEvaluationPassed(progress) => progress.ticket
    | TicketEvaluationReworkStarted(rework) => rework.ticket
    | TicketEvaluationFailureEscalated(rework) => rework.ticket
    | TicketEvaluationInvalidated(invalidated) => invalidated.ticket
    | TicketEvaluationFailureInvalidated(invalidated) => invalidated.ticket
    | TicketEvaluationBlocked(progress) => progress.ticket
    | TicketFinalizationSucceeded(result) => result.ticket
    | TicketFinalizationNeedsWork(result) => result.ticket
    | TicketFinalizationUnavailable(result) => result.ticket
  }

  pure def eventName(fact: TicketEvent): str = match fact {
    | TicketCreated(_) => "TicketCreated"
    | TicketUpdated(_) => "TicketUpdated"
    | TicketDispatched(_) => "TicketDispatched"
    | TicketRevoked(_) => "TicketRevoked"
    | TicketWorkResumed(_) => "TicketWorkResumed"
    | TicketEvaluationResumed(_) => "TicketEvaluationResumed"
    | TicketFinalizationResumed(_) => "TicketFinalizationResumed"
    | TicketWorkResultAccepted(_) => "TicketWorkResultAccepted"
    | TicketWorkProcessFailed(_) => "TicketWorkProcessFailed"
    | TicketWorkExecutionUnavailable(_) => "TicketWorkExecutionUnavailable"
    | TicketEvaluationProgressed(_) => "TicketEvaluationProgressed"
    | TicketEvaluationPassed(_) => "TicketEvaluationPassed"
    | TicketEvaluationReworkStarted(_) => "TicketEvaluationReworkStarted"
    | TicketEvaluationFailureEscalated(_) => "TicketEvaluationFailureEscalated"
    | TicketEvaluationInvalidated(_) => "TicketEvaluationInvalidated"
    | TicketEvaluationFailureInvalidated(_) =>
      "TicketEvaluationFailureInvalidated"
    | TicketEvaluationBlocked(_) => "TicketEvaluationBlocked"
    | TicketFinalizationSucceeded(_) => "TicketFinalizationSucceeded"
    | TicketFinalizationNeedsWork(_) => "TicketFinalizationNeedsWork"
    | TicketFinalizationUnavailable(_) => "TicketFinalizationUnavailable"
  }

  pure def refusalName(reason: TicketRefusal): str = match reason {
    | TicketAlreadyExists(_) => "TicketAlreadyExists"
    | DependenciesNotFound(_) => "DependenciesNotFound"
    | DependenciesRevoked(_) => "DependenciesRevoked"
    | DependencyCycle(_) => "DependencyCycle"
    | SelfDependency(_) => "SelfDependency"
    | TicketNotFound(_) => "TicketNotFound"
    | TicketNotPending(_) => "TicketNotPending"
    | TicketIdentityMismatch(_) => "TicketIdentityMismatch"
    | TicketRevisionStale(_) => "TicketRevisionStale"
    | DependenciesIncomplete(_) => "DependenciesIncomplete"
    | TicketNotRevocable(_) => "TicketNotRevocable"
    | TicketNotResumable(_) => "TicketNotResumable"
    | TaskNotCurrent(_) => "TaskNotCurrent"
    | FinalizationNotCurrent(_) => "FinalizationNotCurrent"
    | EvaluationNotCurrent(_) => "EvaluationNotCurrent"
  }

  pure def ticketAfter(before: Ticket, fact: TicketEvent): Ticket =
    evolve({ tickets: Map(before.definition.id -> before) }, fact)
      .tickets.get(before.definition.id)

  pure def runningRun(
      state: TicketState): List[{ stage: int, generation: int }] =
    match state {
      | Evaluation(evaluation) => match evaluation.state {
          | Running(progress) => [{ stage: progress.stage.stageIndex,
              generation: progress.stage.generation }]
          | _ => []
        }
      | _ => []
    }

  pure def slotsClaimed(before: Ticket, after: Ticket): int =
    val asked = runningRun(after.state)
    (if (after.workCyclesStarted > before.workCyclesStarted) 1 else 0)
      + (if (asked == [] or asked == runningRun(before.state)) 0
        else after.definition.evaluationPlan.stages[asked[0].stage]
          .evaluators.length())

  pure def closedBy(
      before: Ticket, after: Ticket,
      fact: TicketEvent): List[EvaluationInstance] =
    if (heldInstances(after.state) != []) []
    else heldInstances(before.state).foldl([], (closed, held) =>
      closed.append(match fact {
        | TicketEvaluationPassed(progress) =>
          applyEvaluationReport(held, progress.report)
        | TicketEvaluationReworkStarted(rework) =>
          applyEvaluationReport(held, rework.report)
        | TicketEvaluationFailureEscalated(failure) =>
          applyEvaluationReport(held, failure.report)
        | _ => held
      }))

  pure def ledgerStep(
      before: Ticket, fact: TicketEvent,
      ledger: TicketLedger): TicketLedger =
    val after = ticketAfter(before, fact)
    { closedEvaluations:
        ledger.closedEvaluations.concat(closedBy(before, after, fact)),
      spawned: ledger.spawned + slotsClaimed(before, after),
      completions: ledger.completions +
        (if (after.state == Done and before.state != Done) 1 else 0) }

  pure def evolveLedgers(
      c: TicketGraph, ledgers_: int -> TicketLedger,
      fact: TicketEvent): int -> TicketLedger =
    match fact {
      | TicketCreated(definition) =>
        if (c.tickets.keys().contains(definition.id)) ledgers_
        else ledgers_.put(definition.id, emptyLedger)
      | _ =>
        val j = eventTicket(fact)
        if (not(c.tickets.keys().contains(j))) ledgers_
        else ledgers_.set(j,
          ledgerStep(c.tickets.get(j), fact, ledgers_.get(j)))
    }

  pure def revocableIn(c: TicketGraph, j: int): bool =
    revocationAllowed(c.tickets.get(j).state)

  pure def retryableIn(c: TicketGraph, j: int): bool =
    hasOpenHumanTask(c.tickets.get(j))

  pure def waitsOn(c: TicketGraph, j: int): Set[int] =
    c.tickets.get(j).definition.dependencies

  pure def depArtifacts(
      c: TicketGraph, ledgers_: int -> TicketLedger,
      j: int): Set[ArtifactMark] =
    waitsOn(c, j).map(d => artifactOf(c.tickets.get(d), ledgers_.get(d)))

  pure def depsDoneIn(c: TicketGraph, j: int): bool =
    dependenciesComplete(c, c.tickets.get(j))

  pure def canReleaseIn(c: TicketGraph, j: int): bool = and {
    c.tickets.keys().size() < N_TICKETS,
    ticketIdUniverse.contains(j),
    not(c.tickets.keys().contains(j))
  }

  pure def dependableIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(k => c.tickets.get(k).state != Revoked)

  pure def revokedIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(k => c.tickets.get(k).state == Revoked)

  pure def revisablesIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => isPending(c.tickets.get(j).state))

  pure def redependableIn(c: TicketGraph, j: int): Set[int] =
    c.tickets.get(j).definition.dependencies
      .union(dependableIn(c).exclude(Set(j)))

  pure def dependentsIn(c: TicketGraph, j: int): Set[int] =
    c.tickets.keys().filter(k => dependencyClosure(c, k).contains(j))

  pure def updateOf(
      jb: Ticket, dependencies_: Set[int],
      stages: List[StageDefinition]): TicketCommand =
    val j = jb.definition.id
    UpdateTicket({ ticket: j, expectedRevision: jb.revision,
      definition: revisedTicketOf(j, jb.revision + 1, dependencies_, stages) })

  pure def revocablesIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => revocableIn(c, j))

  pure def readiesIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => isReady(c, j))

  pure def completableIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => liveTasks(c.tickets.get(j)) != Set())

  pure def doneIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => c.tickets.get(j).state == Done)

  pure def retryablesIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => retryableIn(c, j))

  pure def invalidatablesIn(c: TicketGraph): Set[int] =
    c.tickets.keys().filter(j => match c.tickets.get(j).state {
      | Evaluation(_) => true
      | Escalated(escalation) => match escalation {
          | EvaluationBlockedEscalated(_) => true
          | _ => false
        }
      | _ => false
    })

  pure def isBlockedIn(c: TicketGraph, j: int): bool =
    isPending(c.tickets.get(j).state) and not(depsDoneIn(c, j))

  pure def attemptGeneration(ticket: Ticket): int = match ticket.state {
    | Finalization(finalization) => finalization.generation
    | Escalated(escalation) => match escalation {
        | FinalizationUnavailableEscalated(failure) =>
          failure.finalization.generation
        | _ => 0
      }
    | _ => 0
  }

  pure def deliverableTasksIn(
      c: TicketGraph, ledgers_: int -> TicketLedger,
      j: int): Set[TaskIdentity] =
    val jb = c.tickets.get(j)
    range(1, jb.workCyclesStarted + 1)
      .foldl(Set(), (found, cycle) =>
        found.union(Set(workTaskIdentity(j, cycle))))
      .union(ledgerInstances(jb, ledgers_.get(j)).foldl(Set(),
        (found, evaluation) => found.union(instanceTasks(evaluation))))

  pure def failureReportOf(j: int, task: TaskIdentity): TaskTerminalReport =
    TerminalFailureReport({ ticket: j,
      failure: { task: task, evidence: taskRefOf(task) },
      kind: ProcessFailure })

  pure def finalizationReportOf(
      j: int, cycle: int, gen: int): TicketCommand =
    ReportFinalizationResult({ ticket: j, workCycle: cycle, generation: gen,
      result: FinalizationSucceeded(aFinalizationEvidence) })

  pure def invalidationOf(j: int, cycle: int): TicketCommand =
    InvalidateEvaluation({ ticket: j, workCycle: cycle,
      evidence: anInvalidationEvidence })

  pure def otherIdOf(j: int): int = if (j == 1) 2 else 1

  pure def updateProbesIn(c: TicketGraph, j: int): Set[TicketCommand] =
    if (not(c.tickets.keys().contains(j)))
      Set(UpdateTicket({ ticket: j, expectedRevision: 1,
        definition: releasedTicketOf(j, Set(), defaultPlan) }))
    else {
      val jb = c.tickets.get(j)
      val dependencies_ = jb.definition.dependencies
      val nextRevision = jb.revision + 1
      val stale = if (jb.revision > 1) jb.revision - 1 else nextRevision
      Set(
        UpdateTicket({ ticket: j, expectedRevision: stale,
          definition: revisedTicketOf(j, nextRevision, dependencies_, defaultPlan) }),
        UpdateTicket({ ticket: j, expectedRevision: jb.revision,
          definition: revisedTicketOf(otherIdOf(j), nextRevision, dependencies_,
            defaultPlan) }),
        UpdateTicket({ ticket: j, expectedRevision: jb.revision,
          definition: revisedTicketOf(j, nextRevision,
            dependencies_.union(revokedIn(c)), defaultPlan) }),
        UpdateTicket({ ticket: j, expectedRevision: jb.revision,
          definition: revisedTicketOf(j, nextRevision,
            dependencies_.union(dependableIn(c).intersect(dependentsIn(c, j))),
            defaultPlan) }))
    }

  pure def commandProbesIn(
      c: TicketGraph, ledgers_: int -> TicketLedger): Set[TicketCommand] =
    val live = c.tickets.keys()
    val absent = ticketIdUniverse.exclude(live)
    val perId = ticketIdUniverse.map(j => Set(
      CreateTicket(releasedTicketOf(j, Set(), defaultPlan)),
      CreateTicket(releasedTicketOf(j, Set(j), defaultPlan)),
      CreateTicket(releasedTicketOf(j, absent.exclude(Set(j)), defaultPlan)),
      CreateTicket(releasedTicketOf(j, revokedIn(c), defaultPlan)),
      DispatchTicket({ ticket: j, source: aDispatchSource }),
      RevokeTicket(j),
      ResumeTicket(j)).union(updateProbesIn(c, j))).flatten()
    val reports = live.map(j => deliverableTasksIn(c, ledgers_, j).map(task =>
        ReportTaskTerminal(failureReportOf(j, task)))).flatten()
      .union(absent.map(j =>
        ReportTaskTerminal(failureReportOf(j, workTaskIdentity(j, 1)))))
    val finalizations = live.map(j => {
        val jb = c.tickets.get(j)
        val cycle = if (jb.workCyclesStarted > 1) jb.workCyclesStarted else 1
        val gen =
          if (attemptGeneration(jb) > 1) attemptGeneration(jb) else 1
        Set(finalizationReportOf(j, cycle, gen))
          .union(if (gen > 1) Set(finalizationReportOf(j, cycle, gen - 1))
            else Set())
          .union(if (cycle > 1) Set(finalizationReportOf(j, cycle - 1, gen))
            else Set())
      }).flatten()
      .union(absent.map(j => finalizationReportOf(j, 1, 1)))
    val invalidations = live.map(j => {
        val cycle = c.tickets.get(j).workCyclesStarted
        if (cycle > 1) Set(invalidationOf(j, cycle), invalidationOf(j, cycle - 1))
        else Set(invalidationOf(j, 1))
      }).flatten()
      .union(absent.map(j => invalidationOf(j, 1)))
    perId.union(reports).union(finalizations).union(invalidations)

  pure def refusedCommandsIn(
      c: TicketGraph, ledgers_: int -> TicketLedger): Set[TicketCommand] =
    commandProbesIn(c, ledgers_).filter(command =>
      match decide(c, command, _ => unaskedDisposition) {
        | TicketRefused(_) => true
        | TicketDecided(_) => false
      })

  var tickets: int -> Ticket
  var ledgers: int -> TicketLedger
  var lastStep: LastDecision
  var prevTickets: int -> Ticket
  var prevLedgers: int -> TicketLedger

  val graph: TicketGraph = { tickets: tickets }
  val prevGraph: TicketGraph = { tickets: prevTickets }

  val liveTickets: Set[int] = tickets.keys()

  action take(
      command: TicketCommand, onFailure: EvaluationFailureDisposition): bool =
    all {
      commandTaken(command),
      match decide(graph, command, _ => onFailure) {
        | TicketDecided(d) => all {
          tickets' = evolve(graph, d.event).tickets,
          ledgers' = evolveLedgers(graph, ledgers, d.event),
          lastStep' = Decided(d),
          prevTickets' = tickets,
          prevLedgers' = ledgers
        }
        | TicketRefused(reason) => all {
          tickets' = tickets,
          ledgers' = ledgers,
          lastStep' = Refused(reason),
          prevTickets' = tickets,
          prevLedgers' = ledgers
        }
      }
    }

  action installGraph(
      c: TicketGraph, ledgers_: int -> TicketLedger): bool = all {
    tickets' = c.tickets,
    ledgers' = ledgers_,
    lastStep' = lastStep,
    prevTickets' = prevTickets,
    prevLedgers' = prevLedgers
  }

  def isBlocked(j: int): bool = isBlockedIn(graph, j)

  val releasableIds: Set[int] = ticketIdUniverse.filter(j => canReleaseIn(graph, j))
  val dependableTickets: Set[int] = dependableIn(graph)
  val revisableTickets: Set[int] = revisablesIn(graph)
  val revocableTickets: Set[int] = revocablesIn(graph)
  val readyTickets: Set[int] = readiesIn(graph)
  val completableTickets: Set[int] = completableIn(graph)
  val finalizerTickets: Set[int] = liveTickets.filter(j =>
    match tickets.get(j).state {
      | Finalization(_) => true
      | _ => false
    })
  val doneTickets: Set[int] = doneIn(graph)
  val retryableEscalated: Set[int] = retryablesIn(graph)
  val invalidatableTickets: Set[int] = invalidatablesIn(graph)
  val refusedCommands: Set[TicketCommand] = refusedCommandsIn(graph, ledgers)

  val quiet: bool = and {
    releasableIds.size() == 0,
    liveTickets.forall(j => isTerminal(tickets.get(j).state))
  }

  val lastEvent: str = match lastStep {
    | Decided(d) => eventName(d.event)
    | _ => ""
  }
  val lastEventTicket: int = match lastStep {
    | Decided(d) => eventTicket(d.event)
    | _ => 0
  }
  val lastObligations: List[Obligation] = match lastStep {
    | Decided(d) => d.obligations
    | _ => []
  }
  val lastRefusal: str = match lastStep {
    | Refused(reason) => refusalName(reason)
    | _ => ""
  }

  action init = all {
    N_TASKS >= 1,
    N_TICKETS >= 1,
    MAX_STAGES >= 1,
    tickets' = Map(),
    ledgers' = Map(),
    lastStep' = NoDecision,
    prevTickets' = Map(),
    prevLedgers' = Map()
  }

  action releaseTicket = all {
    releasableIds.size() > 0,
    nondet j = releasableIds.oneOf()
    nondet dependencies_ = dependableTickets.powerset().oneOf()
    nondet stages = validPlans.oneOf()
    take(CreateTicket(releasedTicketOf(j, dependencies_, stages)),
      unaskedDisposition)
  }

  action updateDefinition = all {
    revisableTickets.size() > 0,
    nondet j = revisableTickets.oneOf()
    nondet dependencies_ = redependableIn(graph, j).powerset().oneOf()
    nondet stages = validPlans.oneOf()
    take(updateOf(tickets.get(j), dependencies_, stages), unaskedDisposition)
  }

  action revoke = all {
    revocableTickets.size() > 0,
    nondet j = revocableTickets.oneOf()
    take(RevokeTicket(j), unaskedDisposition)
  }

  action dispatch = all {
    readyTickets.size() > 0,
    nondet j = readyTickets.oneOf()
    nondet source = dispatchSources.oneOf()
    take(DispatchTicket({ ticket: j, source: source }),
      unaskedDisposition)
  }

  action taskDone = all {
    completableTickets.size() > 0,
    nondet j = completableTickets.oneOf()
    nondet task = liveTasks(tickets.get(j)).oneOf()
    nondet report = reportChoices(tickets.get(j), task).oneOf()
    nondet onFailure = dispositionChoices.oneOf()
    take(ReportTaskTerminal(report), onFailure)
  }

  action finalizationResult = all {
    finalizerTickets.size() > 0,
    nondet j = finalizerTickets.oneOf()
    nondet result = finalizationResults.oneOf()
    take(ReportFinalizationResult({ ticket: j,
        workCycle: tickets.get(j).workCyclesStarted,
        generation: attemptGeneration(tickets.get(j)),
        result: result }),
      unaskedDisposition)
  }

  action resumeTicket = all {
    retryableEscalated.size() > 0,
    nondet j = retryableEscalated.oneOf()
    take(ResumeTicket(j), unaskedDisposition)
  }

  action invalidateEvaluation = all {
    invalidatableTickets.size() > 0,
    nondet j = invalidatableTickets.oneOf()
    take(invalidationOf(j, tickets.get(j).workCyclesStarted),
      unaskedDisposition)
  }

  action refuse = all {
    refusedCommands.size() > 0,
    nondet command = refusedCommands.oneOf()
    take(command, unaskedDisposition)
  }

  action settle = all {
    quiet,
    tickets' = tickets,
    ledgers' = ledgers,
    lastStep' = lastStep,
    prevTickets' = prevTickets,
    prevLedgers' = prevLedgers
  }

  action step = any {
    releaseTicket,
    updateDefinition,
    revoke,
    dispatch,
    taskDone,
    finalizationResult,
    resumeTicket,
    invalidateEvaluation,
    refuse,
    settle
  }

  val graphWellFormed: bool = graphInvariant(graph)

  val completionExclusive: bool = liveTickets.forall(j => and {
    ledgers.get(j).completions <= 1,
    (ledgers.get(j).completions == 1) iff (tickets.get(j).state == Done)
  })

  val revokedNeverCompletes: bool = liveTickets.forall(j =>
    (tickets.get(j).state == Revoked) implies (ledgers.get(j).completions == 0))

  val artifactWellFormed: bool = liveTickets.forall(j =>
    (tickets.get(j).state == Done) implies
      (artifactOf(tickets.get(j), ledgers.get(j)) != NoArtifact))

  val terminalsAbsorbing: bool = prevTickets.keys().forall(j =>
    isTerminal(prevTickets.get(j).state) implies
      (tickets.keys().contains(j) and
        tickets.get(j).state == prevTickets.get(j).state))

  val evaluationsWellFormed: bool = liveTickets.forall(j =>
    val jb = tickets.get(j)
    val instances = ledgerInstances(jb, ledgers.get(j))
    instances.indices().forall(i =>
      val ev = instances[i]
      and {
        invariant(ev),
        ev.input.ticket == j,
        ev.plan == jb.definition.evaluationPlan,
        ev.workCycle <= jb.workCyclesStarted,
        i == 0 or instances[i - 1].workCycle < ev.workCycle
      }))

  val evaluationsMonotone: bool = prevLedgers.keys().forall(j =>
    val before = prevLedgers.get(j).closedEvaluations
    and {
      ledgers.keys().contains(j),
      ledgers.get(j).closedEvaluations.length() >= before.length(),
      before.indices().forall(i =>
        ledgers.get(j).closedEvaluations[i] == before[i])
    })

  val idsAccounted: bool = liveTickets.forall(j =>
    val jb = tickets.get(j)
    ledgers.get(j).spawned == jb.workCyclesStarted +
      evaluationSpawnTotal(ledgerInstances(jb, ledgers.get(j))))

  val taskIdentitiesValid: bool = liveTickets.forall(j =>
    liveTasks(tickets.get(j)).forall(task => taskIdentityValid(task)))

  val definitionsWellFormed: bool = liveTickets.forall(j =>
    releasedTicketBounded(tickets.get(j).definition))

  val revisionsAccounted: bool = liveTickets.forall(j =>
    val jb = tickets.get(j)
    if (not(prevTickets.keys().contains(j))) jb.revision == 1
    else {
      val before = prevTickets.get(j)
      or {
        jb.definition == before.definition and jb.revision == before.revision,
        and {
          isPending(before.state),
          isPending(jb.state),
          jb.revision == before.revision + 1
        }
      }
    })

  val decisionsValid: bool = match lastStep {
    | Decided(d) => decisionValid(prevGraph, TicketDecided(d))
    | Refused(reason) =>
      decisionValid(prevGraph, TicketRefused(reason)) and graph == prevGraph
    | NoDecision => true
  }

  val eventsNeverIdentity: bool = match lastStep {
    | Decided(d) => evolve(prevGraph, d.event) != prevGraph
    | _ => true
  }

  val depsAcyclic: bool = and {
    dependencyGraphAcyclic(graph),
    liveTickets.forall(j => waitsOn(graph, j).subseteq(liveTickets))
  }

  val ticketIdsWellFormed: bool = and {
    liveTickets.subseteq(ticketIdUniverse),
    liveTickets.size() <= N_TICKETS,
    ledgers.keys() == liveTickets
  }

  def visEdges(j: int): Set[int] = waitsOn(graph, j)

  val stuckSet: Set[int] =
    range(1, liveTickets.size() + 1).foldl(Set(), (st, _) =>
      liveTickets.filter(j => or {
        isEscalated(tickets.get(j).state),
        and {
          isPending(tickets.get(j).state),
          visEdges(j).exists(d => st.contains(d))
        }
      }))

  val coveredSet: Set[int] =
    range(1, liveTickets.size() + 1).foldl(Set(), (cov, _) =>
      liveTickets.filter(j => or {
        hasOpenHumanTask(tickets.get(j)),
        visEdges(j).exists(d => cov.contains(d))
      }))

  val stuckSubsetCovered: bool = stuckSet.subseteq(coveredSet)

  val stageAdvanceNever: bool =
    not(lastEvent == "TicketEvaluationProgressed" and lastObligations.length() > 0)

  val allInvariants: bool = and {
    graphWellFormed,
    completionExclusive,
    revokedNeverCompletes,
    artifactWellFormed,
    terminalsAbsorbing,
    evaluationsWellFormed,
    evaluationsMonotone,
    idsAccounted,
    taskIdentitiesValid,
    definitionsWellFormed,
    revisionsAccounted,
    decisionsValid,
    eventsNeverIdentity,
    depsAcyclic,
    ticketIdsWellFormed,
    stuckSubsetCovered
  }
}
