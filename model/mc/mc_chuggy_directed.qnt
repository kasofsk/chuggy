module mc_chuggy_directed {
  import evaluation_protocol.* from "../../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/evaluation/evaluation"
  import ticket_domain.* from "../../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket"
  import chuggy_ticket.* from "../ticket"
  import chuggy_domain(
    N_TICKETS = 3,
    N_TASKS = 2,
    MAX_STAGES = 2
  ).* from "../domain"

  val partialEvaluationResumed: bool =
    tickets.keys().exists(j =>
      match tickets.get(j).state {
        | Evaluation(evaluation) => match evaluation.state {
            | Running(progress) => and {
                progress.stage.generation > 1,
                progress.stage.evaluators.keys().exists(e =>
                  match progress.stage.evaluators.get(e) {
                    | Produced(_) => true
                    | _ => false
                  }),
                progress.stage.evaluators.keys().exists(e =>
                  statusAwaiting(progress.stage.evaluators.get(e)))
              }
            | _ => false
          }
        | _ => false
      })

  val refusedUpdates: Set[TicketCommand] = refusedCommands.filter(command =>
    match command {
      | UpdateTicket(_) => true
      | _ => false
    })

  action refuseUpdate = all {
    refusedUpdates.size() > 0,
    nondet command = refusedUpdates.oneOf()
    take(command, unaskedDisposition)
  }

  val staleUpdateRefused: bool = match lastStep {
    | Refused(reason) => match reason {
        | TicketRevisionStale(stale) => stale.expected < stale.current
        | _ => false
      }
    | _ => false
  }

  action updateStep = any {
    releaseTicket,
    updateDefinition,
    dispatch,
    taskDone,
    refuseUpdate,
    settle
  }

  action gateLoopStep = any {
    releaseTicket,
    dispatch,
    taskDone,
    finalizationResult,
    finalizationResult,
    finalizationResult,
    finalizationResult,
    finalizationResult,
    resumeTicket,
    settle
  }
}
