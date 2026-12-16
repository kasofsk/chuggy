module chuggy_test {
  import task_contract.* from "../../node_modules/@kasofsk/chug-ticket-domain/model/task-contract/task"
  import evaluation_protocol.* from "../../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/evaluation/evaluation"
  import ticket_domain.* from "../../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket"
  import chuggy_ticket.* from "../ticket"

  import chuggy_domain(
    N_TICKETS = 2, N_TASKS = 2, MAX_STAGES = 2
  ) as D from "../domain"

  pure def workOf(cycle: int): TaskIdentity = workTaskIdentity(1, cycle)
  pure def evalOfRun(cycle: int, s: int, generation: int, e: int): TaskIdentity =
    evaluatorTaskIdentity(1, cycle, s + 1, generation, e)
  pure def evalOf(cycle: int, s: int, e: int): TaskIdentity =
    evalOfRun(cycle, s, 1, e)

  pure val srcDispatch: int = D::aDispatchSource
  pure val srcAccepted: int = D::anAcceptedSource
  pure val evidence: int = D::aFinalizationEvidence

  type World = { tickets: int -> Ticket, ledgers: int -> TicketLedger }
  pure def graphOf(w: World): TicketGraph = { tickets: w.tickets }
  pure def evolveBoth(w: World, e: TicketEvent): World =
    { tickets: evolve(graphOf(w), e).tickets,
      ledgers: D::evolveLedgers(graphOf(w), w.ledgers, e) }
  pure def ledgerOf(w: World, j: int): TicketLedger = w.ledgers.get(j)
  pure def alone(t: Ticket, l: TicketLedger): World =
    { tickets: Map(t.definition.id -> t), ledgers: Map(t.definition.id -> l) }
  pure def only(w: World, j: int): World =
    alone(w.tickets.get(j), w.ledgers.get(j))

  type Stepped = {
    event: TicketEvent,
    obligations: List[Obligation],
    post: World,
    refusal: str
  }
  pure def stepped(c: World, d: TicketDecision): Stepped = match d {
    | TicketDecided(s) => { event: s.event, obligations: s.obligations,
        post: evolveBoth(c, s.event), refusal: "" }
    | TicketRefused(reason) => { event: TicketRevoked(0), obligations: [],
        post: c, refusal: D::refusalName(reason) }
  }
  pure def named(s: Stepped): str =
    if (s.refusal != "") s.refusal else D::eventName(s.event)

  pure def executed(s: Stepped): Set[TaskIdentity] =
    s.obligations.foldl(Set(), (found, o) => match o {
      | ExecuteTask(execution) => found.union(Set(execution.task.task))
      | _ => found })
  pure def kinds(s: Stepped): List[str] =
    s.obligations.foldl([], (found, o) => found.append(match o {
      | ExecuteTask(_) => "ExecuteTask"
      | FinalizeTicket(_) => "FinalizeTicket"
      | CancelTask(_) => "CancelTask" }))

  pure def tagOf(t: Ticket): str = match t.state {
    | Pending => "Pending"
    | Work(_) => "Work"
    | Evaluation(_) => "Evaluation"
    | Finalization(_) => "Finalization"
    | Escalated(_) => "Escalated"
    | Done => "Done"
    | Revoked => "Revoked"
  }
  pure def wallOf(t: Ticket): str = match t.state {
    | Escalated(wall) => match wall {
        | WorkFailureEscalated(_) => "WorkFailureEscalated"
        | WorkExecutionUnavailableEscalated(_) =>
          "WorkExecutionUnavailableEscalated"
        | EvaluationFailureEscalated(_) => "EvaluationFailureEscalated"
        | EvaluationBlockedEscalated(_) => "EvaluationBlockedEscalated"
        | FinalizationUnavailableEscalated(_) =>
          "FinalizationUnavailableEscalated"
      }
    | _ => ""
  }

  pure def died(task: TaskIdentity): TaskTerminalReport =
    TerminalFailureReport({ ticket: taskOwner(task),
      failure: { task: task, evidence: taskRefOf(task) }, kind: ProcessFailure })
  pure def walled(task: TaskIdentity): TaskTerminalReport =
    TerminalFailureReport({ ticket: taskOwner(task),
      failure: { task: task, evidence: taskRefOf(task) },
      kind: ExecutionUnavailableFailure })

  pure def doneAt(c: World, j: int, task: TaskIdentity,
      report: TaskTerminalReport, d: EvaluationFailureDisposition): Stepped =
    stepped(c, decide(graphOf(c), ReportTaskTerminal(report), _ => d))
  pure def done(c: World, j: int, task: TaskIdentity,
      report: TaskTerminalReport): Stepped =
    doneAt(c, j, task, report, ReworkEvaluationFailure)

  pure def doneProduced(c: World, j: int, task: TaskIdentity): Stepped =
    done(c, j, task, WorkResultReport({ ticket: j,
      result: producedResult(c.tickets.get(j), task),
      acceptedSourceRef: srcAccepted }))

  pure def judgedReport(c: World, j: int, task: TaskIdentity,
      v: EvaluationVerdict): TaskTerminalReport =
    EvaluationResultReport({ ticket: j,
      result: producedResult(c.tickets.get(j), task), verdict: v })
  pure def doneJudgedAt(c: World, j: int, task: TaskIdentity,
      v: EvaluationVerdict, d: EvaluationFailureDisposition): Stepped =
    doneAt(c, j, task, judgedReport(c, j, task, v), d)
  pure def doneJudged(c: World, j: int, task: TaskIdentity,
      v: EvaluationVerdict): Stepped =
    doneJudgedAt(c, j, task, v, ReworkEvaluationFailure)

  pure def staleVerdict(task: TaskIdentity, v: EvaluationVerdict): TaskTerminalReport =
    EvaluationResultReport({ ticket: taskOwner(task),
      result: { obligation: { task: task, definition: D::evaluatorTaskOf(1),
                              contextRef: 101 },
                resultRef: taskRefOf(task) },
      verdict: v })

  pure def finalized(c: World, j: int, result: FinalizationResult): Stepped =
    stepped(c, decideFinalizationResult(graphOf(c), { ticket: j,
      workCycle: c.tickets.get(j).workCyclesStarted,
      generation: D::attemptGeneration(c.tickets.get(j)), result: result }))
  pure def resumed(c: World, j: int): Stepped =
    stepped(c, decideResume(graphOf(c), j))
  pure def dispatched(c: World, j: int): Stepped =
    stepped(c, decideDispatch(graphOf(c), { ticket: j, source: srcDispatch }))

  pure def instancesOf(w: World, j: int): List[EvaluationInstance] =
    ledgerInstances(w.tickets.get(j), w.ledgers.get(j))
  pure def latestInstance(w: World, j: int): EvaluationInstance =
    val instances = instancesOf(w, j)
    instances[instances.length() - 1]
  pure def currentRun(w: World, j: int): StageRun =
    match latestInstance(w, j).state {
      | Running(running) => running.stage
      | EvaluationBlocked(blocked) => blocked.stage
      | EvaluationPassed(stages) => stages[stages.length() - 1]
      | EvaluationFailed(stages) => stages[stages.length() - 1]
    }
  pure def statusOf(w: World, j: int, e: int): EvaluatorStatus =
    currentRun(w, j).evaluators.get(e)
  pure def artifactIn(w: World, j: int): ArtifactMark =
    artifactOf(w.tickets.get(j), w.ledgers.get(j))
  pure def passedWith(ref: int): EvaluatorStatus = Produced(EvaluatorPassed(ref))
  pure def failedWith(ref: int): EvaluatorStatus = Produced(EvaluatorFailed(ref))

  pure val planU2: List[StageDefinition] =
    [{ key: 1, evaluators: [D::evaluatorOf(1), D::evaluatorOf(2)] }]
  pure val planStaged: List[StageDefinition] =
    [{ key: 1, evaluators: [D::evaluatorOf(1)] },
     { key: 2, evaluators: [D::evaluatorOf(1), D::evaluatorOf(2)] }]

  pure val planSparse: List[StageDefinition] =
    [{ key: 1, evaluators: [D::evaluatorOf(2)] }]

  pure def fresh(j: int, dependencies: Set[int], stages: List[StageDefinition]): Ticket =
    { definition: D::releasedTicketOf(j, dependencies, stages), revision: 1,
      workCyclesStarted: 0, state: Pending }

  pure def release(c: World, j: int, dependencies: Set[int], stages: List[StageDefinition]): Stepped =
    stepped(c, decideCreate(graphOf(c), D::releasedTicketOf(j, dependencies, stages)))

  run defaultPlanIsUnanimousSingleStageTest = assert(and {
    D::defaultPlan == planU2,
    D::validPlans.contains(D::defaultPlan)
  })

  run validPlansRefusalTest = assert(and {
    D::validPlans.contains(planU2),
    D::validPlans.contains(planStaged),
    D::validPlans.contains(planSparse),
    not(D::validPlans.contains([])),
    not(D::validPlans.contains(
      [{ key: 1, evaluators: [] }])),
    not(D::validPlans.contains(
      [{ key: 1, evaluators: [D::evaluatorOf(3)] }])),
    not(D::validPlans.contains(
      [{ key: 1, evaluators: [D::evaluatorOf(1), D::evaluatorOf(1)] }])),
    not(D::validPlans.contains(
      [{ key: 2, evaluators: [D::evaluatorOf(1)] }])),
    not(D::validPlans.contains([
      { key: 1, evaluators: [D::evaluatorOf(1)] },
      { key: 2, evaluators: [D::evaluatorOf(1)] },
      { key: 3, evaluators: [D::evaluatorOf(1)] }])),
    D::validPlans.size() ==
      D::stageChoices.size() + D::stageChoices.size() * D::stageChoices.size()
  })

  run validPlansAreProtocolPlansTest = assert(
    D::validPlans.forall(stages => planValid({ stages: stages })))

  pure val cSparse0: World =
    release(cEmpty, 1, Set(), planSparse).post
  pure val cSparse1: World = dispatched(cSparse0, 1).post
  pure val dSparseAccepted = doneProduced(cSparse1, 1, workOf(1))
  pure val cSparse3: World = dSparseAccepted.post
  pure val dSparseJudged =
    doneJudged(cSparse3, 1, evalOf(1, 0, 2), EvaluatorPass)
  pure val cSparse4: World = dSparseJudged.post

  run sparseStageAskedSettledAndConcludedTest = assert(and {
    executed(dSparseAccepted) == Set(evalOf(1, 0, 2)),
    liveTasks(cSparse3.tickets.get(1)) == Set(evalOf(1, 0, 2)),
    currentRun(cSparse3, 1).evaluators.keys() == Set(2),
    named(dSparseJudged) == "TicketEvaluationPassed",
    statusOf(cSparse4, 1, 2) == passedWith(2),
    liveTasks(cSparse4.tickets.get(1)) == Set(),
    tagOf(cSparse4.tickets.get(1)) == "Finalization",
    ledgerOf(cSparse4, 1).spawned == 2
  })

  pure val cEmpty: World = { tickets: Map(), ledgers: Map() }
  pure val dRelease = release(cEmpty, 1, Set(), D::defaultPlan)
  pure val cA1 = dRelease.post
  pure val dReleaseDependent = release(cA1, 3, Set(1), D::defaultPlan)
  pure val cA2 = dReleaseDependent.post

  pure val c0: World = cA2
  pure val def1: ReleasedTicket = c0.tickets.get(1).definition
  pure val dDispatch = dispatched(c0, 1)
  pure val c1 = dDispatch.post
  pure val dWork1 = doneProduced(c1, 1, workOf(1))
  pure val c3 = dWork1.post
  pure val dEval1 = doneJudged(c3, 1, evalOf(1, 0, 1), EvaluatorPass)
  pure val c4 = dEval1.post
  pure val dEval2 = doneJudged(c4, 1, evalOf(1, 0, 2), EvaluatorPass)
  pure val c5 = dEval2.post
  pure val dComplete = finalized(c5, 1, FinalizationSucceeded(evidence))
  pure val c6 = dComplete.post

  run happyPathEventsTest = assert(and {
    named(dRelease) == "TicketCreated",
    dRelease.obligations == [],
    named(dDispatch) == "TicketDispatched",
    dDispatch.event == TicketDispatched({ ticket: 1, source: srcDispatch }),
    dDispatch.obligations == [executeWork(c0.tickets.get(1), 1, srcDispatch,
      initialWorkInput(def1))],
    named(dWork1) == "TicketWorkResultAccepted",
    dWork1.obligations == executeEvaluationTasks(1, latestInstance(c3, 1)),
    executed(dWork1) == Set(evalOf(1, 0, 1), evalOf(1, 0, 2)),
    named(dEval1) == "TicketEvaluationProgressed",
    dEval1.obligations == [],
    named(dEval2) == "TicketEvaluationPassed",
    dEval2.obligations == [FinalizeTicket({ ticket: 1,
      finalization: { workCycle: 1, generation: 1, input: 101,
        source: srcAccepted },
      configuration: def1.finalizationConfiguration })],
    named(dComplete) == "TicketFinalizationSucceeded",
    dComplete.event == TicketFinalizationSucceeded({ ticket: 1, workCycle: 1,
      generation: 1, evidence: evidence }),
    dComplete.obligations == [],
    c1.tickets.get(1).state ==
      Work({ input: initialWorkInput(def1), source: srcDispatch }),
    tagOf(c3.tickets.get(1)) == "Evaluation",
    tagOf(c4.tickets.get(1)) == "Evaluation",
    c5.tickets.get(1).state == Finalization({ workCycle: 1, generation: 1,
      input: 101, source: srcAccepted }),
    c6.tickets.get(1).state == Done
  })

  run happyPathDecisionsValidTest = assert(and {
    decisionValid(graphOf(cEmpty), decideCreate(graphOf(cEmpty),
      D::releasedTicketOf(1, Set(), D::defaultPlan))),
    decisionValid(graphOf(c0),
      decideDispatch(graphOf(c0), { ticket: 1, source: srcDispatch })),
    c1 != c0, c3 != c1, c4 != c3, c5 != c4, c6 != c5,
    decisionValid(graphOf(c1),
      TicketDecided({ event: dWork1.event, obligations: dWork1.obligations })),
    decisionValid(graphOf(c3),
      TicketDecided({ event: dEval1.event, obligations: dEval1.obligations })),
    decisionValid(graphOf(c4),
      TicketDecided({ event: dEval2.event, obligations: dEval2.obligations })),
    decisionValid(graphOf(c5), TicketDecided({ event: dComplete.event,
      obligations: dComplete.obligations }))
  })

  pure val defRevised: ReleasedTicket =
    D::revisedTicketOf(1, 2, Set(), D::defaultPlan)
  pure def updateAt(
      c: World, j: int, expected: int,
      definition: ReleasedTicket): Stepped =
    stepped(c, decideUpdate(graphOf(c),
      { ticket: j, expectedRevision: expected, definition: definition }))
  pure val dUpdate = updateAt(c0, 1, 1, defRevised)

  run updateLandsNextRevisionTest = assert(and {
    c0.tickets.get(1).revision == 1,
    dUpdate.event == TicketUpdated({ ticket: 1, revision: 2,
      definition: defRevised }),
    dUpdate.obligations == [],
    dUpdate.post.tickets.get(1).definition == defRevised,
    dUpdate.post.tickets.get(1).revision == 2,
    dUpdate.post.tickets.get(3) == c0.tickets.get(3),
    dUpdate.post.ledgers == c0.ledgers,
    decisionValid(graphOf(c0), decideUpdate(graphOf(c0),
      { ticket: 1, expectedRevision: 1, definition: defRevised })),
    dispatched(dUpdate.post, 1).obligations == [ExecuteTask({ ticket: 1,
      task: { task: workOf(1), definition: defRevised.workConfiguration,
        contextRef: 1 } })],
    updateAt(dUpdate.post, 1, 2,
      D::revisedTicketOf(1, 3, Set(), D::defaultPlan)).post
      .tickets.get(1).revision == 3
  })

  pure val badDefinition: ReleasedTicket =
    D::revisedTicketOf(2, 2, Set(3), D::defaultPlan)
  run updateRefusalOrderTest = assert(and {
    named(updateAt(c0, 2, 1, D::releasedTicketOf(2, Set(), D::defaultPlan)))
      == "TicketNotFound",
    named(updateAt(c1, 1, 1, defRevised)) == "TicketNotPending",
    named(updateAt(c0, 1, 5, badDefinition)) == "TicketIdentityMismatch",
    decideUpdate(graphOf(c0), { ticket: 1, expectedRevision: 5,
      definition: D::revisedTicketOf(1, 2, Set(3), D::defaultPlan) })
      == TicketRefused(TicketRevisionStale({ ticket: 1, expected: 5,
        current: 1 })),
    named(updateAt(c0, 1, 1, D::revisedTicketOf(1, 2, Set(1, 3, 4),
      D::defaultPlan))) == "SelfDependency",
    named(updateAt(c0, 1, 1, D::revisedTicketOf(1, 2, Set(3, 4),
      D::defaultPlan))) == "DependenciesNotFound",
    named(updateAt(c0, 1, 1, D::revisedTicketOf(1, 2, Set(3),
      D::defaultPlan))) == "DependencyCycle"
  })

  pure val dDropDependency =
    updateAt(c0, 3, 1, D::revisedTicketOf(3, 2, Set(), D::defaultPlan))
  run updateDropsDependencyTest = assert(and {
    named(dDropDependency) == "TicketUpdated",
    not(isReady(graphOf(c0), 3)),
    isReady(graphOf(dDropDependency.post), 3)
  })

  run updateNotOwedIsIdentityTest = assert(and {
    evolveBoth(c1, dUpdate.event) == c1,
    evolveBoth(dUpdate.post, dUpdate.event) == dUpdate.post,
    evolveBoth(c0, TicketUpdated({ ticket: 1, revision: 3,
      definition: defRevised })) == c0
  })

  run passingStageIgnoresDispositionTest = assert(
    doneJudgedAt(c4, 1, evalOf(1, 0, 2), EvaluatorPass, EscalateEvaluationFailure) == dEval2)

  run happyPathInstanceTest = assert(and {
    instancesOf(c6, 1).length() == 1,
    latestInstance(c6, 1).workCycle == 1,
    latestInstance(c6, 1).input ==
      { ticket: 1, workResult: 101, acceptedSourceRef: srcAccepted },
    latestInstance(c6, 1).plan == { stages: planU2 },
    latestInstance(c6, 1).state ==
      EvaluationPassed([{ stageIndex: 0, generation: 1,
        evaluators: Map(1 -> passedWith(1), 2 -> passedWith(2)) }]),
    liveTasks(c6.tickets.get(1)) == Set(),
    liveTasks(c3.tickets.get(1)) == Set(evalOf(1, 0, 1), evalOf(1, 0, 2)),
    liveTasks(c4.tickets.get(1)) == Set(evalOf(1, 0, 2)),
    statusOf(c4, 1, 1) == passedWith(1)
  })

  pure def accountedTicket(t: Ticket, l: TicketLedger): bool =
    l.spawned == t.workCyclesStarted + evaluationSpawnTotal(ledgerInstances(t, l))

  pure def accounted(c: World): bool =
    c.tickets.keys().forall(j =>
      accountedTicket(c.tickets.get(j), c.ledgers.get(j)))

  run happyPathIdsAccountedTest = assert(and {
    ledgerOf(cA1, 1).spawned == 0,
    ledgerOf(c1, 1).spawned == 1,
    accounted(c1),
    ledgerOf(c3, 1).spawned == 3,
    accounted(c3),
    ledgerOf(c6, 1).spawned == 3,
    accounted(c6)
  })

  run completionExclusivityHappyPathTest = assert(and {
    c6.tickets.get(1).state == Done,
    ledgerOf(c6, 1).completions == 1,
    dComplete.obligations == []
  })

  pure def workFailedFact(task: TaskIdentity): TicketEvent =
    TicketWorkProcessFailed({ ticket: 1, task: task, evidence: 1 })
  pure def progressedFact(report: TaskTerminalReport): TicketEvent =
    TicketEvaluationProgressed({ ticket: 1, report: report })

  run eventsNotOwedAreIdentityTest = assert(and {
    evolveBoth(c3, workFailedFact(workOf(1))) == c3,
    evolveBoth(c3, dWork1.event) == c3,
    evolveBoth(c4, progressedFact(staleVerdict(evalOf(1, 0, 1), EvaluatorFail))) == c4,
    evolveBoth(c4, TicketEvaluationReworkStarted({ ticket: 1,
      report: staleVerdict(evalOf(1, 0, 1), EvaluatorFail),
      evidence: [{ evaluator: 1, resultRef: 1 }] })) == c4,
    evolveBoth(c5, progressedFact(staleVerdict(evalOf(1, 0, 1), EvaluatorFail))) == c5,
    evolveBoth(c5, TicketEvaluationPassed({ ticket: 1,
      report: staleVerdict(evalOf(1, 0, 2), EvaluatorPass) })) == c5,
    evolveBoth(c5, TicketFinalizationSucceeded({ ticket: 1, workCycle: 1,
      generation: 2, evidence: evidence })) == c5,
    evolveBoth(c5, TicketFinalizationNeedsWork({ ticket: 1, workCycle: 2,
      generation: 1, evidence: evidence })) == c5,
    evolveBoth(c3, TicketDispatched({ ticket: 1, source: srcDispatch })) == c3,
    evolveBoth(c6, TicketRevoked(1)) == c6,
    evolveBoth(c1, TicketWorkResumed(1)) == c1,
    evolveBoth(c1, TicketEvaluationResumed(1)) == c1,
    evolveBoth(c1, TicketFinalizationResumed(1)) == c1,
    evolveBoth(c1, TicketFinalizationSucceeded({ ticket: 1, workCycle: 1,
      generation: 1, evidence: evidence })) == c1,
    evolveBoth(c1, dRelease.event) == c1,
    D::evolveLedgers(graphOf(c1), c1.ledgers, TicketRevoked(2)) == c1.ledgers,
    evolveBoth(c1, TicketWorkResultAccepted({ ticket: 1,
      result: { obligation: { ...workTaskObligation(c1.tickets.get(1), 1,
          srcDispatch, initialWorkInput(def1)),
        contextRef: 2 }, resultRef: 101 },
      acceptedSourceRef: srcAccepted })) == c1
  })

  pure def notOwedFallsThrough(c: World, j: int): bool =
    D::deliverableTasksIn(graphOf(c), c.ledgers, j)
      .exclude(liveTasks(c.tickets.get(j)))
      .forall(task => and {
        evolveBoth(c, TicketEvaluationProgressed({ ticket: j,
          report: died(task) })) == c,
        evolveBoth(c, TicketEvaluationBlocked({ ticket: j,
          report: walled(task) })) == c,
        match c.tickets.get(j).state {
          | Work(_) => true
          | _ => evolveBoth(c, TicketWorkProcessFailed({ ticket: j,
              task: task, evidence: 1 })) == c
        }
      })

  run everySettledTaskFallsThroughTest = assert(and {
    notOwedFallsThrough(c3, 1), notOwedFallsThrough(c4, 1),
    notOwedFallsThrough(c5, 1), notOwedFallsThrough(c6, 1),
    notOwedFallsThrough(cS1, 1), notOwedFallsThrough(cAfterShort, 1),
    notOwedFallsThrough(cBlockedResume, 1),
    notOwedFallsThrough(cReworkEval, 1)
  })

  run workFailureNamesNoTaskTest = assert(and {
    named(done(cAfterShort, 1, workOf(1), died(workOf(1)))) == "TaskNotCurrent",
    wallOf(evolveBoth(cAfterShort, workFailedFact(workOf(1)))
      .tickets.get(1)) == "WorkFailureEscalated"
  })

  pure val dWorkFail = done(c1, 1, workOf(1), died(workOf(1)))

  run workFailedWallTest = assert(and {
    named(dWorkFail) == "TicketWorkProcessFailed",
    dWorkFail.event == TicketWorkProcessFailed({ ticket: 1, task: workOf(1),
      evidence: 1 }),
    dWorkFail.obligations == [],
    dWorkFail.post.tickets.get(1).state == Escalated(WorkFailureEscalated({
      resumeInput: retryWorkInput(initialWorkInput(def1), 1),
      source: srcDispatch, evidence: 1 })),
    hasOpenHumanTask(dWorkFail.post.tickets.get(1)),
    liveTasks(dWorkFail.post.tickets.get(1)) == Set()
  })

  pure val dWorkWall = done(c1, 1, workOf(1), walled(workOf(1)))

  run workExecutionUnavailableWallTest = assert(and {
    named(dWorkWall) == "TicketWorkExecutionUnavailable",
    dWorkWall.obligations == [],
    wallOf(dWorkWall.post.tickets.get(1)) == "WorkExecutionUnavailableEscalated",
    liveTasks(dWorkWall.post.tickets.get(1)) == Set(),
    named(resumed(dWorkWall.post, 1)) == "TicketWorkResumed",
    executed(resumed(dWorkWall.post, 1)) == Set(workOf(2)),
    tagOf(resumed(dWorkWall.post, 1).post.tickets.get(1)) == "Work",
    liveTasks(resumed(dWorkWall.post, 1).post.tickets.get(1)) == Set(workOf(2))
  })

  pure val cEvalFail: World =
    doneJudged(c3, 1, evalOf(1, 0, 1), EvaluatorFail).post
  pure val dEvalRework = doneJudgedAt(cEvalFail, 1, evalOf(1, 0, 2), EvaluatorPass, ReworkEvaluationFailure)
  pure val dEvalEscalate = doneJudgedAt(cEvalFail, 1, evalOf(1, 0, 2), EvaluatorPass, EscalateEvaluationFailure)

  run evalFailureDispositionTest = assert(and {
    named(dEvalRework) == "TicketEvaluationReworkStarted",
    dEvalRework.event == TicketEvaluationReworkStarted({ ticket: 1,
      report: judgedReport(cEvalFail, 1, evalOf(1, 0, 2), EvaluatorPass),
      evidence: [{ evaluator: 1, resultRef: 1 }] }),
    dEvalRework.obligations == [executeWork(c0.tickets.get(1), 2, srcAccepted,
      evaluationReworkInput(def1, [{ evaluator: 1, resultRef: 1 }]))],
    dEvalRework.post.tickets.get(1).state == Work({
      input: evaluationReworkInput(def1, [{ evaluator: 1, resultRef: 1 }]),
      source: srcAccepted }),
    liveTasks(dEvalRework.post.tickets.get(1)) == Set(workOf(2)),
    instancesOf(dEvalRework.post, 1).length() == 1,
    latestInstance(dEvalRework.post, 1).state ==
      EvaluationFailed([{ stageIndex: 0, generation: 1,
        evaluators: Map(1 -> failedWith(1), 2 -> passedWith(2)) }]),

    named(dEvalEscalate) == "TicketEvaluationFailureEscalated",
    dEvalEscalate.event == TicketEvaluationFailureEscalated({ ticket: 1,
      report: judgedReport(cEvalFail, 1, evalOf(1, 0, 2), EvaluatorPass),
      evidence: [{ evaluator: 1, resultRef: 1 }] }),
    dEvalEscalate.obligations == [],
    dEvalEscalate.post.tickets.get(1).state ==
      Escalated(EvaluationFailureEscalated({
        evidence: [{ evaluator: 1, resultRef: 1 }], source: srcAccepted })),
    D::retryableIn(graphOf(dEvalEscalate.post), 1),
    liveTasks(dEvalEscalate.post.tickets.get(1)) == Set(),
    latestInstance(dEvalEscalate.post, 1).state ==
      latestInstance(dEvalRework.post, 1).state
  })

  pure val cReworkEval: World =
    doneProduced(dEvalRework.post, 1, workOf(2)).post

  run secondCycleOpensSecondInstanceTest = assert(and {
    instancesOf(cReworkEval, 1).length() == 2,
    instancesOf(cReworkEval, 1)[0] == instancesOf(dEvalRework.post, 1)[0],
    latestInstance(cReworkEval, 1).workCycle == 2,
    liveTasks(cReworkEval.tickets.get(1)) ==
      Set(evalOf(2, 0, 1), evalOf(2, 0, 2)),
    accounted(cReworkEval)
  })

  pure val cStagedPend: World = release(cEmpty, 1, Set(), planStaged).post
  pure val cStagedWork: World = dispatched(cStagedPend, 1).post
  pure val dToEval = doneProduced(cStagedWork, 1, workOf(1))
  pure val cS0 = dToEval.post
  pure val dAdvance = doneJudged(cS0, 1, evalOf(1, 0, 1), EvaluatorPass)
  pure val cS1 = dAdvance.post
  pure val dS1a = doneJudged(cS1, 1, evalOf(1, 1, 1), EvaluatorPass)
  pure val dStagedFinal = doneJudged(dS1a.post, 1, evalOf(1, 1, 2), EvaluatorPass)

  run stageAdvanceTest = assert(and {
    named(dAdvance) == "TicketEvaluationProgressed",
    executed(dAdvance) == Set(evalOf(1, 1, 1), evalOf(1, 1, 2)),
    kinds(dAdvance) == ["ExecuteTask", "ExecuteTask"],
    tagOf(cS1.tickets.get(1)) == "Evaluation",
    liveTasks(cS1.tickets.get(1)) == Set(evalOf(1, 1, 1), evalOf(1, 1, 2)),
    currentRun(cS1, 1).stageIndex == 1,
    instanceRuns(latestInstance(cS1, 1)).length() == 2,
    instanceRuns(latestInstance(cS1, 1))[0] ==
      { stageIndex: 0, generation: 1, evaluators: Map(1 -> passedWith(1)) },
    accounted(cS1),
    named(dS1a) == "TicketEvaluationProgressed",
    dS1a.obligations == []
  })

  run stagedPlanPassesTest = assert(and {
    named(dStagedFinal) == "TicketEvaluationPassed",
    kinds(dStagedFinal) == ["FinalizeTicket"],
    tagOf(dStagedFinal.post.tickets.get(1)) == "Finalization",
    liveTasks(dStagedFinal.post.tickets.get(1)) == Set(),
    latestInstance(dStagedFinal.post, 1).state ==
      EvaluationPassed([
        { stageIndex: 0, generation: 1, evaluators: Map(1 -> passedWith(1)) },
        { stageIndex: 1, generation: 1,
          evaluators: Map(1 -> passedWith(1), 2 -> passedWith(2)) }])
  })

  pure val dShort = doneJudged(cS0, 1, evalOf(1, 0, 1), EvaluatorFail)
  pure val cAfterShort = dShort.post
  pure val dStagedWall = doneJudgedAt(cS0, 1, evalOf(1, 0, 1), EvaluatorFail, EscalateEvaluationFailure)

  run shortCircuitRoutesToReworkTest = assert(and {
    named(dShort) == "TicketEvaluationReworkStarted",
    tagOf(cAfterShort.tickets.get(1)) == "Work",
    latestInstance(cAfterShort, 1).state ==
      EvaluationFailed([{ stageIndex: 0, generation: 1,
        evaluators: Map(1 -> failedWith(1)) }]),
    liveTasks(cAfterShort.tickets.get(1)) == Set(workOf(2)),
    named(dStagedWall) == "TicketEvaluationFailureEscalated",
    wallOf(dStagedWall.post.tickets.get(1)) == "EvaluationFailureEscalated",
    latestInstance(dStagedWall.post, 1).state ==
      latestInstance(cAfterShort, 1).state
  })

  pure val dBackToEval = doneProduced(cAfterShort, 1, workOf(2))

  run reworkRestartsLowestStageTest = assert(and {
    named(dBackToEval) == "TicketWorkResultAccepted",
    executed(dBackToEval) == Set(evalOf(2, 0, 1)),
    liveTasks(dBackToEval.post.tickets.get(1)) == Set(evalOf(2, 0, 1)),
    currentRun(dBackToEval.post, 1).stageIndex == 0,
    instancesOf(dBackToEval.post, 1).length() == 2
  })

  run planAsDataStructureTest = assert(and {
    liveTasks(c3.tickets.get(1)) == Set(evalOf(1, 0, 1), evalOf(1, 0, 2)),
    liveTasks(cS0.tickets.get(1)) == Set(evalOf(1, 0, 1)),
    latestInstance(c3, 1).plan == { stages: planU2 },
    latestInstance(cS0, 1).plan == { stages: planStaged }
  })

  pure def runOf(statuses: int -> EvaluatorStatus): StageRun =
    { stageIndex: 0, generation: 1, evaluators: statuses }

  run stageVerdictIsUnanimousTest = assert(and {
    stagePassed(runOf(Map(1 -> passedWith(1), 2 -> passedWith(2)))),
    not(stagePassed(runOf(Map(1 -> passedWith(1), 2 -> failedWith(2))))),
    not(stagePassed(runOf(Map(1 -> failedWith(1), 2 -> failedWith(2))))),
    not(stagePassed(runOf(Map(1 -> passedWith(1), 2 -> Awaiting)))),
    not(stagePassed(runOf(Map(1 -> passedWith(1),
      2 -> EvaluatorExecutionUnavailable(2))))),
    stageHasFailed(runOf(Map(1 -> passedWith(1), 2 -> failedWith(2)))),
    not(stageHasFailed(runOf(Map(1 -> passedWith(1),
      2 -> EvaluatorExecutionUnavailable(2))))),
    stageHasBlocked(runOf(Map(1 -> passedWith(1),
      2 -> EvaluatorExecutionUnavailable(2)))),
    not(stageHasFailed(runOf(Map(1 -> passedWith(1),
      2 -> EvaluatorProcessFailed(2))))),
    stageHasBlocked(runOf(Map(1 -> passedWith(1),
      2 -> EvaluatorProcessFailed(2))))
  })

  pure val dFinalizationRework = finalized(c5, 1, FinalizationNeedsWork(evidence))

  run finalizationFailureReworksTest = assert(and {
    named(dFinalizationRework) == "TicketFinalizationNeedsWork",
    dFinalizationRework.event == TicketFinalizationNeedsWork({ ticket: 1,
      workCycle: 1, generation: 1, evidence: evidence }),
    dFinalizationRework.obligations == [executeWork(c0.tickets.get(1), 2,
      srcAccepted, finalizationReworkInput(def1, evidence))],
    dFinalizationRework.post.tickets.get(1).state == Work({
      input: finalizationReworkInput(def1, evidence), source: srcAccepted }),
    liveTasks(dFinalizationRework.post.tickets.get(1)) == Set(workOf(2)),
    D::attemptGeneration(dFinalizationRework.post.tickets.get(1)) == 0,
    instancesOf(dFinalizationRework.post, 1).length() == 1,
    accounted(dFinalizationRework.post)
  })

  pure val dFinalizationUnavailable =
    finalized(c5, 1, FinalizationResultUnavailable(evidence))

  run finalizationUnavailableEscalatesTest = assert(and {
    named(dFinalizationUnavailable) == "TicketFinalizationUnavailable",
    dFinalizationUnavailable.obligations == [],
    dFinalizationUnavailable.post.tickets.get(1).state ==
      Escalated(FinalizationUnavailableEscalated({
        finalization: { workCycle: 1, generation: 1, input: 101,
          source: srcAccepted },
        evidence: evidence })),
    liveTasks(dFinalizationUnavailable.post.tickets.get(1)) == Set(),
    D::attemptGeneration(dFinalizationUnavailable.post.tickets.get(1)) == 1,
    artifactIn(dFinalizationUnavailable.post, 1) == artifactIn(c5, 1)
  })

  pure val dOneWalled = done(c3, 1, evalOf(1, 0, 1), walled(evalOf(1, 0, 1)))
  pure val cOneWalled = dOneWalled.post

  run evaluatorWallLeavesTheStageRunningTest = assert(and {
    named(dOneWalled) == "TicketEvaluationProgressed",
    dOneWalled.obligations == [],
    tagOf(cOneWalled.tickets.get(1)) == "Evaluation",
    statusOf(cOneWalled, 1, 1) == EvaluatorExecutionUnavailable(1),
    liveTasks(cOneWalled.tickets.get(1)) == Set(evalOf(1, 0, 2))
  })

  pure val dBlockedPark = doneJudged(cOneWalled, 1, evalOf(1, 0, 2), EvaluatorPass)
  pure val cBlockedPark = dBlockedPark.post
  pure val dBlockedResume = resumed(cBlockedPark, 1)
  pure val cBlockedResume = dBlockedResume.post

  run blockedStageParksAndResumesTheBlockedAloneTest = assert(and {
    named(dBlockedPark) == "TicketEvaluationBlocked",
    dBlockedPark.obligations == [],
    wallOf(cBlockedPark.tickets.get(1)) == "EvaluationBlockedEscalated",
    instanceBlocked(latestInstance(cBlockedPark, 1)),
    liveTasks(cBlockedPark.tickets.get(1)) == Set(),
    ledgerOf(cBlockedPark, 1).closedEvaluations == [],

    named(dBlockedResume) == "TicketEvaluationResumed",
    executed(dBlockedResume) == Set(evalOfRun(1, 0, 2, 1)),
    tagOf(cBlockedResume.tickets.get(1)) == "Evaluation",
    not(isEscalated(cBlockedResume.tickets.get(1).state)),
    currentRun(cBlockedResume, 1).generation == 2,
    liveTasks(cBlockedResume.tickets.get(1)) == Set(evalOfRun(1, 0, 2, 1)),
    statusOf(cBlockedResume, 1, 2) == passedWith(2),
    statusOf(cBlockedResume, 1, 1) == Awaiting,
    accounted(cBlockedResume),

    named(doneJudged(cBlockedResume, 1, evalOfRun(1, 0, 2, 1), EvaluatorPass))
      == "TicketEvaluationPassed",
    evolveBoth(cBlockedResume,
      progressedFact(staleVerdict(evalOf(1, 0, 1), EvaluatorPass)))
      == cBlockedResume
  })

  pure val dFailAndWall =
    doneJudged(cOneWalled, 1, evalOf(1, 0, 2), EvaluatorFail)

  run failureBeatsAWallTest = assert(and {
    named(dFailAndWall) == "TicketEvaluationReworkStarted",
    latestInstance(dFailAndWall.post, 1).state ==
      EvaluationFailed([{ stageIndex: 0, generation: 1,
        evaluators: Map(1 -> EvaluatorExecutionUnavailable(1),
          2 -> failedWith(2)) }])
  })

  pure val cOneDied: World =
    done(c3, 1, evalOf(1, 0, 1), died(evalOf(1, 0, 1))).post
  pure val dEvaluatorDied =
    doneJudged(cOneDied, 1, evalOf(1, 0, 2), EvaluatorPass)
  pure val cDiedResume = resumed(dEvaluatorDied.post, 1).post

  run evaluatorProcessFailureParksTest = assert(and {
    named(dEvaluatorDied) == "TicketEvaluationBlocked",
    latestInstance(dEvaluatorDied.post, 1).state ==
      EvaluationBlocked({ completedStages: [],
        stage: { stageIndex: 0, generation: 1,
          evaluators: Map(1 -> EvaluatorProcessFailed(1),
            2 -> passedWith(2)) } }),
    liveTasks(cDiedResume.tickets.get(1)) == Set(evalOfRun(1, 0, 2, 1)),
    statusOf(cDiedResume, 1, 2) == passedWith(2)
  })

  run resumeDerivedFromTheWallTest = assert(and {
    resumeOf(Pending) == NoResume,
    resumeOf(c1.tickets.get(1).state) == NoResume,
    resumeOf(c3.tickets.get(1).state) == NoResume,
    resumeOf(c5.tickets.get(1).state) == NoResume,
    resumeOf(Done) == NoResume,
    resumeOf(Revoked) == NoResume,
    resumeOf(dWorkFail.post.tickets.get(1).state) == ResumeWork,
    resumeOf(dWorkWall.post.tickets.get(1).state) == ResumeWork,
    resumeOf(dEvalEscalate.post.tickets.get(1).state) == ResumeRework,
    resumeOf(cBlockedPark.tickets.get(1).state) == ResumeEvaluation,
    resumeOf(dFinalizationUnavailable.post.tickets.get(1).state)
      == ResumeFinalization,
    not(D::retryableIn(graphOf(c1), 1)),
    D::retryableIn(graphOf(dWorkWall.post), 1)
  })

  pure val cEscFinalizer: World = dFinalizationUnavailable.post
  pure val dResumeFinalizer = resumed(cEscFinalizer, 1)

  pure val cEscWorking: World = only(dWorkFail.post, 1)
  pure val dResumeWorking = resumed(cEscWorking, 1)

  run resumeReturnsToTheWallsStateTest = assert(and {
    named(dResumeFinalizer) == "TicketFinalizationResumed",
    tagOf(dResumeFinalizer.post.tickets.get(1)) == "Finalization",
    D::attemptGeneration(dResumeFinalizer.post.tickets.get(1)) == 2,
    dResumeFinalizer.obligations == [FinalizeTicket({ ticket: 1,
      finalization: { workCycle: 1, generation: 2, input: 101,
        source: srcAccepted },
      configuration: def1.finalizationConfiguration })],
    not(hasOpenHumanTask(dResumeFinalizer.post.tickets.get(1))),
    D::retryableIn(graphOf(cEscFinalizer), 1),
    evolveBoth(dResumeFinalizer.post, dComplete.event) == dResumeFinalizer.post,
    named(dResumeWorking) == "TicketWorkResumed",
    dResumeWorking.post.tickets.get(1).state == Work({
      input: retryWorkInput(initialWorkInput(def1), 1), source: srcDispatch }),
    executed(dResumeWorking) == Set(workOf(2)),
    D::retryableIn(graphOf(cEscWorking), 1)
  })

  pure val cEscRework: World = dStagedWall.post
  pure val dResumeRework = resumed(cEscRework, 1)

  run resumeReworkRespawnsWorkTest = assert(and {
    named(dResumeRework) == "TicketWorkResumed",
    executed(dResumeRework) == Set(workOf(2)),
    tagOf(dResumeRework.post.tickets.get(1)) == "Work",
    not(isEscalated(dResumeRework.post.tickets.get(1).state)),
    liveTasks(dResumeRework.post.tickets.get(1)) == Set(workOf(2)),
    instancesOf(dResumeRework.post, 1) == instancesOf(cEscRework, 1),
    accounted(dResumeRework.post)
  })

  pure val sparseBase = release(cEmpty, 4, Set(), planU2).post
  pure val sparseCore = release(sparseBase, 1, Set(4), planStaged).post

  run releaseSparseIdentityTest = assert(and {
    sparseCore.tickets.keys() == Set(1, 4),
    sparseCore.ledgers.keys() == Set(1, 4),
    sparseCore.tickets.get(1).definition.dependencies == Set(4),
    sparseCore.tickets.get(1).state == Pending,
    D::isBlockedIn(graphOf(sparseCore), 1),
    not(D::canReleaseIn(graphOf(sparseCore), 2)),
    not(D::canReleaseIn(graphOf(sparseCore), 4))
  })

  pure val localPolicy: World = release(cEmpty, 2, Set(), planStaged).post

  run releaseMaterializesTicketPolicyTest = assert(and {
    localPolicy.tickets.get(2).definition.evaluationPlan.stages == planStaged,
    localPolicy.tickets.get(2).definition.dependencies == Set(),
    instancesOf(localPolicy, 2) == []
  })

  pure def revokedShape(t: Ticket): bool = and {
    t.state == Revoked,
    liveTasks(t) == Set(),
    not(hasOpenHumanTask(t))
  }

  pure val wPend: World = alone(fresh(1, Set(), planU2), emptyLedger)
  pure val wWork: World = only(c1, 1)
  pure val wEval: World = only(cOneWalled, 1)
  pure val wFinalizer: World = only(c5, 1)
  pure val wEsc: World = only(dWorkFail.post, 1)
  pure val wParkPre: World = only(dWorkWall.post, 1)

  pure def revokeOne(w: World): Stepped =
    stepped(w, decideRevoke(graphOf(w), 1))

  pure def revokeOneOk(w: World): bool = and {
    named(revokeOne(w)) == "TicketRevoked",
    revokeOne(w).obligations == cancelLiveTasks(w.tickets.get(1)),
    revokedShape(revokeOne(w).post.tickets.get(1)),
    ledgerOf(revokeOne(w).post, 1).completions == 0
  }

  run revokeFromEachStateTest = assert(and {
    revokeOneOk(wPend), revokeOneOk(wWork), revokeOneOk(wEval),
    revokeOneOk(wEsc), revokeOneOk(wParkPre),
    not(D::revocableIn(graphOf(wFinalizer), 1))
  })

  run revokeCancelsWhatWasRunningTest = assert(and {
    revokeOne(wWork).obligations ==
      [CancelTask({ ticket: 1, task: workOf(1) })],
    revokeOne(wEval).obligations ==
      [CancelTask({ ticket: 1, task: evalOf(1, 0, 2) })],
    revokeOne(wPend).obligations == [],
    revokeOne(wEsc).obligations == [],
    decisionValid(graphOf(wEval), decideRevoke(graphOf(wEval), 1))
  })

  run revokeRetainsTheInstanceTest = assert(and {
    instancesOf(revokeOne(wWork).post, 1) == [],
    instancesOf(revokeOne(wEval).post, 1) == instancesOf(wEval, 1),
    instancesOf(revokeOne(wPend).post, 1) == []
  })

  run revocableExactlyNonTerminalTest = assert(and {
    D::revocableIn(graphOf(wPend), 1),
    D::revocableIn(graphOf(wEsc), 1),
    not(D::revocableIn(graphOf(c6), 1)),
    not(D::revocableIn(graphOf(revokeOne(wPend).post), 1))
  })

  run revokedNeverCompletesTest = assert(and {
    ledgerOf(revokeOne(wEsc).post, 1).completions == 0,
    ledgerOf(c6, 1).completions == 1
  })

  pure val cChain: World = {
    tickets: Map(
      1 -> fresh(1, Set(), planU2),
      2 -> fresh(2, Set(1), planU2),
      3 -> fresh(3, Set(2), planU2)),
    ledgers: Map(1 -> emptyLedger, 2 -> emptyLedger, 3 -> emptyLedger)
  }
  pure val dChainRevoke = stepped(cChain, decideRevoke(graphOf(cChain), 1))
  pure val cStranded = dChainRevoke.post

  run revokeMovesOnlyItsOwnTicketTest = assert(and {
    named(dChainRevoke) == "TicketRevoked",
    dChainRevoke.obligations == [],
    revokedShape(cStranded.tickets.get(1)),
    cStranded.tickets.get(2) == cChain.tickets.get(2),
    cStranded.tickets.get(3) == cChain.tickets.get(3),
    cStranded.ledgers == cChain.ledgers,
    not(hasOpenHumanTask(cStranded.tickets.get(2))),
    not(hasOpenHumanTask(cStranded.tickets.get(3)))
  })

  pure val dStrandedRepointed = stepped(cStranded, decideUpdate(
    graphOf(cStranded), { ticket: 2, expectedRevision: 1,
      definition: D::revisedTicketOf(2, 2, Set(), planU2) }))
  run strandedDependentWaitsForItsAuthorTest = assert(and {
    cStranded.tickets.get(2).state == Pending,
    D::isBlockedIn(graphOf(cStranded), 2),
    not(isReady(graphOf(cStranded), 2)),
    D::revocableIn(graphOf(cStranded), 2),
    D::revocableIn(graphOf(cStranded), 3),
    named(dStrandedRepointed) == "TicketUpdated",
    isReady(graphOf(dStrandedRepointed.post), 2),
    not(D::dependableIn(graphOf(cStranded)).contains(1)),
    D::dependableIn(graphOf(cStranded)).contains(2),
    named(stepped(cStranded, decideCreate(graphOf(cStranded),
      D::releasedTicketOf(4, Set(1), planU2)))) == "DependenciesRevoked"
  })

  run finalizationBoundaryTest = assert(and {
    not(D::revocableIn(graphOf(c5), 1)),
    not(D::revocableIn(graphOf(dStagedFinal.post), 1))
  })

  run finalizationResultsDrawRuleTest = assert(and {
    D::finalizationResults == D::finalizationEvidences.map(e =>
      Set(FinalizationSucceeded(e), FinalizationNeedsWork(e),
        FinalizationResultUnavailable(e))).flatten(),
    D::finalizationResults.forall(r => finalizationResultValid(r))
  })

  run artifactAcceptedAndSupersededTest = assert(and {
    artifactIn(c1, 1) == NoArtifact,
    artifactIn(c3, 1) == ProducedArtifact(101),
    latestInstance(c3, 1).input.workResult == 101,
    latestInstance(c3, 1).input.workResult != latestInstance(c3, 1).workCycle,
    artifactIn(dBackToEval.post, 1) != NoArtifact,
    artifactIn(dBackToEval.post, 1) != artifactIn(dToEval.post, 1),
    artifactIn(c6, 1) == ProducedArtifact(101),
    D::depArtifacts({ tickets: c6.tickets.put(2, fresh(2, Set(1), planU2)) },
      c6.ledgers.put(2, emptyLedger), 2) == Set(ProducedArtifact(101))
  })

  pure val cXDepPre: World = {
    tickets: Map(1 -> c5.tickets.get(1), 2 -> fresh(2, Set(1), planU2)),
    ledgers: Map(1 -> ledgerOf(c5, 1), 2 -> emptyLedger)
  }
  pure val cXDepDone: World = {
    tickets: Map(1 -> c6.tickets.get(1), 2 -> fresh(2, Set(1), planU2)),
    ledgers: Map(1 -> ledgerOf(c6, 1), 2 -> emptyLedger)
  }

  run dependencyGateTest = assert(and {
    D::isBlockedIn(graphOf(cXDepPre), 2),
    not(isReady(graphOf(cXDepPre), 2)),
    isReady(graphOf(cXDepDone), 2),
    not(D::isBlockedIn(graphOf(cXDepDone), 2))
  })

  run ledgerCreatedOpensEmptyTest = assert(and {
    ledgerOf(cA1, 1) == emptyLedger,
    ledgerOf(cA2, 3) == emptyLedger,
    cA2.ledgers.keys() == cA2.tickets.keys(),
    D::evolveLedgers(graphOf(cA2), cA2.ledgers, dRelease.event) == cA2.ledgers
  })

  run ledgerDispatchClaimsOneTest = assert(and {
    ledgerOf(c0, 1).spawned == 0,
    ledgerOf(c1, 1).spawned == 1,
    ledgerOf(c1, 1).closedEvaluations == []
  })

  run ledgerAcceptClaimsFirstRosterTest = assert(and {
    ledgerOf(c3, 1).spawned == ledgerOf(c1, 1).spawned + 2,
    ledgerOf(cS0, 1).spawned == ledgerOf(cStagedWork, 1).spawned + 1,
    ledgerOf(cSparse3, 1).spawned == ledgerOf(cSparse1, 1).spawned + 1
  })

  run ledgerProgressWithinStageClaimsNothingTest = assert(and {
    ledgerOf(c4, 1) == ledgerOf(c3, 1),
    ledgerOf(cOneWalled, 1) == ledgerOf(c3, 1),
    ledgerOf(dS1a.post, 1) == ledgerOf(cS1, 1)
  })

  run ledgerStageAdvanceClaimsNextRosterTest = assert(and {
    ledgerOf(cS1, 1).spawned == ledgerOf(cS0, 1).spawned + 2,
    ledgerOf(cS1, 1).closedEvaluations == []
  })

  run ledgerBlockedResumeClaimsRosterAgainTest = assert(and {
    ledgerOf(cBlockedPark, 1) == ledgerOf(cOneWalled, 1),
    ledgerOf(cBlockedResume, 1).spawned == ledgerOf(cBlockedPark, 1).spawned + 2,
    executed(dBlockedResume).size() == 1
  })

  run ledgerPassClosesInstanceTest = assert(and {
    ledgerOf(c4, 1).closedEvaluations == [],
    ledgerOf(c5, 1).closedEvaluations == [applyEvaluationReport(
      latestInstance(c4, 1), judgedReport(c4, 1, evalOf(1, 0, 2), EvaluatorPass))],
    heldInstances(c5.tickets.get(1).state) == [],
    ledgerOf(c5, 1).spawned == ledgerOf(c4, 1).spawned,
    ledgerOf(c6, 1).closedEvaluations == ledgerOf(c5, 1).closedEvaluations
  })

  pure val failingReport: TaskTerminalReport =
    judgedReport(cEvalFail, 1, evalOf(1, 0, 2), EvaluatorPass)
  pure val failedInstance: EvaluationInstance =
    applyEvaluationReport(latestInstance(cEvalFail, 1), failingReport)

  run ledgerEvaluationFailureClosesInstanceTest = assert(and {
    ledgerOf(dEvalRework.post, 1).closedEvaluations == [failedInstance],
    ledgerOf(dEvalEscalate.post, 1).closedEvaluations == [failedInstance],
    match failedInstance.state {
      | EvaluationFailed(_) => true
      | _ => false
    },
    failedInstance.workCycle <
      dEvalRework.post.tickets.get(1).workCyclesStarted,
    ledgerOf(dEvalRework.post, 1).spawned == ledgerOf(cEvalFail, 1).spawned + 1,
    ledgerOf(dEvalEscalate.post, 1).spawned == ledgerOf(cEvalFail, 1).spawned
  })

  run ledgerRevokeClosesAsItStoodTest = assert(and {
    ledgerOf(revokeOne(wEval).post, 1).closedEvaluations ==
      [latestInstance(wEval, 1)],
    match latestInstance(wEval, 1).state {
      | Running(_) => true
      | _ => false
    },
    ledgerOf(revokeOne(wEval).post, 1).spawned == ledgerOf(wEval, 1).spawned
  })

  run ledgerCompletionCountsDoneTest = assert(and {
    ledgerOf(c5, 1).completions == 0,
    ledgerOf(c6, 1).completions == 1,
    ledgerOf(dFinalizationRework.post, 1).completions == 0,
    ledgerOf(dFinalizationUnavailable.post, 1).completions == 0,
    D::evolveLedgers(graphOf(c6), c6.ledgers, dComplete.event) == c6.ledgers
  })

  pure val someLedger: TicketLedger =
    { closedEvaluations: [latestInstance(c3, 1)], spawned: 7, completions: 0 }

  run ledgerStillWhereTicketStillTest = assert(and {
    D::ledgerStep(c3.tickets.get(1), workFailedFact(workOf(1)), someLedger)
      == someLedger,
    D::ledgerStep(c4.tickets.get(1),
      progressedFact(staleVerdict(evalOf(1, 0, 1), EvaluatorFail)), someLedger)
      == someLedger,
    D::ledgerStep(c6.tickets.get(1), TicketRevoked(1), someLedger)
      == someLedger,
    D::ledgerStep(c5.tickets.get(1), TicketFinalizationSucceeded({ ticket: 1,
      workCycle: 1, generation: 2, evidence: evidence }), someLedger)
      == someLedger
  })

  run handBuiltFixturesAccountedTest = assert(and {
    accounted(cChain), accounted(cXDepPre), accounted(cXDepDone),
    accounted(wPend)
  })

  pure def instancesValid(c: World): bool =
    c.tickets.keys().forall(j =>
      instancesOf(c, j).indices().forall(i =>
        invariant(instancesOf(c, j)[i])))

  run walkedInstancesValidTest = assert(and {
    instancesValid(c3), instancesValid(c4), instancesValid(c6),
    instancesValid(cSparse4),
    instancesValid(cS0), instancesValid(cS1),
    instancesValid(dStagedFinal.post),
    instancesValid(cAfterShort), instancesValid(dBackToEval.post),
    instancesValid(cOneWalled), instancesValid(cBlockedPark),
    instancesValid(cBlockedResume),
    instancesValid(dFailAndWall.post), instancesValid(dEvaluatorDied.post),
    instancesValid(cDiedResume),
    instancesValid(cReworkEval),
    instancesValid(dEvalRework.post), instancesValid(dEvalEscalate.post),
    instancesValid(revokeOne(wEval).post)
  })
}
