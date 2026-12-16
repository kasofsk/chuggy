module mc_chuggy {
  import chuggy_ticket.* from "../ticket"
  import chuggy_domain(
    N_TICKETS = 3,
    N_TASKS = 2,
    MAX_STAGES = 2
  ).* from "../domain"
}
