module chuggy_refinement {
  import task_contract.* from "../node_modules/@kasofsk/chug-ticket-domain/model/task-contract/task"
  import evaluation_protocol.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/evaluation/evaluation"
  import ticket_domain.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket"
  import chuggy_ticket.* from "./ticket"

  import chuggy_domain(
    N_TICKETS = 2,
    N_TASKS = 1,
    MAX_STAGES = 1
  ).* from "./domain"

  type Entry = { seq: int, event: TicketEvent }

  pure val genesis: TicketGraph = { tickets: Map() }

  pure def decidedEvents(decision: TicketDecision): List[TicketEvent] =
    match decision {
      | TicketDecided(d) => [d.event]
      | TicketRefused(_) => []
    }

  type Replayed = { graph: TicketGraph, ledgers: int -> TicketLedger }

  pure def replayJournal(jl: List[Entry]): Replayed =
    jl.foldl({ graph: genesis, ledgers: Map() }, (r, e) =>
      { graph: evolve(r.graph, e.event),
        ledgers: evolveLedgers(r.graph, r.ledgers, e.event) })

  pure def replayGraph(jl: List[Entry]): TicketGraph = replayJournal(jl).graph
  pure def replayLedgers(jl: List[Entry]): int -> TicketLedger =
    replayJournal(jl).ledgers

  pure def eventTicketStands(c: TicketGraph, fact: TicketEvent): bool =
    match fact {
      | TicketCreated(definition) => not(c.tickets.keys().contains(definition.id))
      | _ => c.tickets.keys().contains(eventTicket(fact))
    }

  pure def failureTaskCurrent(c: TicketGraph, fact: TicketEvent): bool =
    match fact {
      | TicketWorkProcessFailed(failure) => failure.task ==
        workTaskIdentity(failure.ticket,
          c.tickets.get(failure.ticket).workCyclesStarted)
      | TicketWorkExecutionUnavailable(failure) => failure.task ==
        workTaskIdentity(failure.ticket,
          c.tickets.get(failure.ticket).workCyclesStarted)
      | _ => true
    }

  pure def journalLegalOn(jl: List[Entry]): bool =
    jl.foldl({ ok: true, st: genesis, n: 0 }, (acc, e) =>
      if (not(acc.ok) or e.seq != acc.n + 1 or
          not(eventTicketStands(acc.st, e.event)))
        { ok: false, st: acc.st, n: acc.n + 1 }
      else
        val evolved = evolve(acc.st, e.event)
        { ok: evolved != acc.st and failureTaskCurrent(acc.st, e.event),
          st: evolved, n: acc.n + 1 })
    .ok

  pure def isSpawnFor(fact: TicketEvent, j: int): bool =
    eventTicket(fact) == j and match fact {
      | TicketDispatched(_) => true
      | TicketWorkResumed(_) => true
      | TicketEvaluationReworkStarted(_) => true
      | TicketFinalizationNeedsWork(_) => true
      | _ => false
    }

  pure def isCompletionFor(fact: TicketEvent, j: int): bool =
    eventTicket(fact) == j and match fact {
      | TicketFinalizationSucceeded(_) => true
      | _ => false
    }

  pure def worldSpawnsOn(
      jl: List[Entry], we: Set[int], orph: List[TicketEvent], j: int): int =
    jl.indices().filter(i => we.contains(i + 1) and isSpawnFor(jl[i].event, j)).size()
      + orph.indices().filter(i => isSpawnFor(orph[i], j)).size()

  pure def worldCompletionsOn(
      jl: List[Entry], we: Set[int], orph: List[TicketEvent], j: int): int =
    jl.indices().filter(i => we.contains(i + 1) and isCompletionFor(jl[i].event, j)).size()
      + orph.indices().filter(i => isCompletionFor(orph[i], j)).size()

  pure def journalSpawnsOn(jl: List[Entry], j: int): int =
    jl.indices().filter(i => isSpawnFor(jl[i].event, j)).size()
  pure def journalCompletionsOn(jl: List[Entry], j: int): int =
    jl.indices().filter(i => isCompletionFor(jl[i].event, j)).size()

  var journal: List[Entry]
  var applied: int
  var worldEffects: Set[int]
  var orphans: List[TicketEvent]
  var rlabel: str

  def worldSpawns(j: int): int = worldSpawnsOn(journal, worldEffects, orphans, j)
  def worldCompletions(j: int): int = worldCompletionsOn(journal, worldEffects, orphans, j)
  def journalSpawns(j: int): int = journalSpawnsOn(journal, j)
  def journalCompletions(j: int): int = journalCompletionsOn(journal, j)

  action rinit = all {
    init,
    journal' = [],
    applied' = 0,
    worldEffects' = Set(),
    orphans' = [],
    rlabel' = "init"
  }

  action journalStep(
      command: TicketCommand, onFailure: EvaluationFailureDisposition): bool =
    val decision = decide(graph, command, _ => onFailure)
    all {
      take(command, onFailure),
      journal' = decidedEvents(decision).foldl(journal, (jl, fact) =>
        jl.append({ seq: jl.length() + 1, event: fact })),
      applied' = applied,
      worldEffects' = worldEffects,
      orphans' = orphans,
      rlabel' = if (decidedEvents(decision) == []) "actor-refused"
        else "actor-step"
    }

  action emitNext = all {
    applied < journal.length(),
    installGraph(graph, ledgers),
    journal' = journal,
    applied' = applied + 1,
    worldEffects' = worldEffects.union(Set(applied + 1)),
    orphans' = orphans,
    rlabel' = "emit"
  }

  action crashRecoverTo(a: int): bool = all {
    a >= 0,
    a <= applied,
    installGraph(replayGraph(journal), replayLedgers(journal)),
    journal' = journal,
    applied' = a,
    worldEffects' = worldEffects,
    orphans' = orphans,
    rlabel' = "crash-recover"
  }

  action crashRecover = all {
    nondet a = 0.to(applied).oneOf()
    crashRecoverTo(a)
  }

  action effectCrash(
      command: TicketCommand, onFailure: EvaluationFailureDisposition): bool =
    val decision = decide(graph, command, _ => onFailure)
    all {
      commandTaken(command),
      decidedEvents(decision) != [],
      installGraph(replayGraph(journal), replayLedgers(journal)),
      journal' = journal,
      applied' = applied,
      worldEffects' = worldEffects,
      orphans' = orphans.concat(decidedEvents(decision)),
      rlabel' = "effect-crash-recover"
    }

  action actorReleaseTicket = all {
    releasableIds.size() > 0,
    nondet j = releasableIds.oneOf()
    nondet dependencies_ = dependableTickets.powerset().oneOf()
    nondet stages = validPlans.oneOf()
    journalStep(CreateTicket(releasedTicketOf(j, dependencies_, stages)),
      unaskedDisposition)
  }
  action actorUpdateTicket = all {
    revisableTickets.size() > 0,
    nondet j = revisableTickets.oneOf()
    nondet dependencies_ = redependableIn(graph, j).powerset().oneOf()
    nondet stages = validPlans.oneOf()
    journalStep(updateOf(graph.tickets.get(j), dependencies_, stages),
      unaskedDisposition)
  }
  action actorRevoke = all {
    revocableTickets.size() > 0,
    nondet j = revocableTickets.oneOf()
    journalStep(RevokeTicket(j), unaskedDisposition)
  }
  action actorDispatch = all {
    readyTickets.size() > 0,
    nondet j = readyTickets.oneOf()
    nondet source = dispatchSources.oneOf()
    journalStep(DispatchTicket({ ticket: j, source: source }),
      unaskedDisposition)
  }
  action actorTaskDone = all {
    completableTickets.size() > 0,
    nondet j = completableTickets.oneOf()
    nondet task = liveTasks(graph.tickets.get(j)).oneOf()
    nondet report = reportChoices(graph.tickets.get(j), task).oneOf()
    nondet onFailure = dispositionChoices.oneOf()
    journalStep(ReportTaskTerminal(report), onFailure)
  }
  action actorFinalizationResult = all {
    finalizerTickets.size() > 0,
    nondet j = finalizerTickets.oneOf()
    nondet result = finalizationResults.oneOf()
    journalStep(ReportFinalizationResult({ ticket: j,
      workCycle: graph.tickets.get(j).workCyclesStarted,
      generation: attemptGeneration(graph.tickets.get(j)),
      result: result }), unaskedDisposition)
  }

  action actorResumeTicket = all {
    retryableEscalated.size() > 0,
    nondet j = retryableEscalated.oneOf()
    journalStep(ResumeTicket(j), unaskedDisposition)
  }

  action actorInvalidateEvaluation = all {
    invalidatableTickets.size() > 0,
    nondet j = invalidatableTickets.oneOf()
    journalStep(invalidationOf(j, graph.tickets.get(j).workCyclesStarted),
      unaskedDisposition)
  }

  action actorRefuse = all {
    refusedCommands.size() > 0,
    nondet command = refusedCommands.oneOf()
    journalStep(command, unaskedDisposition)
  }

  action hazardDispatch = all {
    readyTickets.size() > 0,
    nondet j = readyTickets.oneOf()
    nondet source = dispatchSources.oneOf()
    effectCrash(DispatchTicket({ ticket: j, source: source }),
      unaskedDisposition)
  }
  action hazardTaskDone = all {
    completableTickets.size() > 0,
    nondet j = completableTickets.oneOf()
    nondet task = liveTasks(graph.tickets.get(j)).oneOf()
    nondet report = reportChoices(graph.tickets.get(j), task).oneOf()
    nondet onFailure = dispositionChoices.oneOf()
    effectCrash(ReportTaskTerminal(report), onFailure)
  }
  action hazardFinalizationResult = all {
    finalizerTickets.size() > 0,
    nondet j = finalizerTickets.oneOf()
    nondet result = finalizationResults.oneOf()
    effectCrash(ReportFinalizationResult({ ticket: j,
      workCycle: graph.tickets.get(j).workCyclesStarted,
      generation: attemptGeneration(graph.tickets.get(j)),
      result: result }), unaskedDisposition)
  }

  action rstep = any {
    actorReleaseTicket, actorUpdateTicket, actorRevoke, actorDispatch,
    actorTaskDone, actorFinalizationResult,
    actorResumeTicket, actorInvalidateEvaluation, actorRefuse,
    emitNext, crashRecover
  }

  action rstepHazard = any {
    rstep,
    hazardDispatch, hazardTaskDone, hazardFinalizationResult
  }

  val journalLegal: bool = journalLegalOn(journal)

  val recoveryComplete: bool = replayJournal(journal) ==
    { graph: graph, ledgers: ledgers }

  val executorSound: bool = and {
    applied >= 0,
    applied <= journal.length(),
    worldEffects == 1.to(worldEffects.size()),
    worldEffects.size() <= journal.length()
  }

  val journalCoversWorld: bool = orphans.length() == 0

  val noDoubleSpentWork: bool = liveTickets.forall(j =>
    worldSpawns(j) <= journalSpawns(j))

  val noDuplicateCycle: bool = liveTickets.forall(j =>
    worldCompletions(j) <= 1)

  val journalCompletionsMatchLedger: bool = liveTickets.forall(j =>
    journalCompletions(j) == ledgers.get(j).completions)

  val refinementCore: bool = and {
    journalLegal,
    recoveryComplete,
    executorSound,
    journalCompletionsMatchLedger
  }

  val refinementInvariants: bool = and {
    refinementCore,
    journalCoversWorld,
    noDoubleSpentWork,
    noDuplicateCycle
  }

  val allDomainInvariants: bool = allInvariants
  val memGraph: TicketGraph = graph
  val memLedgers: int -> TicketLedger = ledgers
  pure def evolveGraph(c: TicketGraph, event: TicketEvent): TicketGraph =
    evolve(c, event)
  pure def eventNameOf(event: TicketEvent): str = eventName(event)
  pure def decideAt(
      c: TicketGraph, command: TicketCommand,
      onFailure: EvaluationFailureDisposition): TicketDecision =
    decide(c, command, _ => onFailure)
  pure def answerAt(c: TicketGraph, command: TicketCommand): str =
    if (not(commandTaken(command))) ""
    else match decideAt(c, command, unaskedDisposition) {
      | TicketDecided(d) => eventName(d.event)
      | TicketRefused(reason) => refusalName(reason)
    }
  val obs: LastDecision = lastStep
}
