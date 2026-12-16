import type {
  EvaluationInstance,
  Ticket,
  TicketEvent,
  TicketGraph,
  TicketLedger,
  TicketState,
} from "./generated/modelTypes.ts";
import { eventTicket, evolve } from "./evolve.ts";
import { asTicketId } from "./ids.ts";
import { applyEvaluationReport, emptyLedger, heldInstances } from "./ticket.ts";
import { ticketAt } from "./ticketGraph.ts";

export type Ledgers = ReadonlyMap<number, TicketLedger>;

export const genesisLedgers: Ledgers = new Map();

export function ticketAfter(before: Ticket, event: TicketEvent): Ticket {
  const id = asTicketId(before.definition.id);
  return ticketAt(evolve({ tickets: new Map([[id, before]]) }, event), id);
}

function runningRun(
  state: TicketState,
): { readonly stage: number; readonly generation: number } | undefined {
  if (typeof state === "string" || state.type !== "Evaluation")
    return undefined;
  const evaluation = state.value.state;
  if (evaluation.type !== "Running") return undefined;
  return {
    stage: evaluation.value.stage.stageIndex,
    generation: evaluation.value.stage.generation,
  };
}

export function slotsClaimed(before: Ticket, after: Ticket): number {
  const work = after.workCyclesStarted > before.workCyclesStarted ? 1 : 0;
  const asked = runningRun(after.state);
  const was = runningRun(before.state);
  if (
    asked === undefined ||
    (was !== undefined &&
      was.stage === asked.stage &&
      was.generation === asked.generation)
  )
    return work;
  const stage = after.definition.evaluationPlan.stages[asked.stage];
  if (stage === undefined)
    throw new Error("slotsClaimed: the running stage indexes outside the plan");
  return work + stage.evaluators.length;
}

export function closedBy(
  before: Ticket,
  after: Ticket,
  event: TicketEvent,
): readonly EvaluationInstance[] {
  if (heldInstances(after.state).length > 0) return [];
  return heldInstances(before.state).map((held) =>
    event.type === "TicketEvaluationPassed" ||
    event.type === "TicketEvaluationReworkStarted" ||
    event.type === "TicketEvaluationFailureEscalated"
      ? applyEvaluationReport(held, event.value.report)
      : held,
  );
}

export function ledgerStep(
  before: Ticket,
  event: TicketEvent,
  ledger: TicketLedger,
): TicketLedger {
  const after = ticketAfter(before, event);
  return {
    closedEvaluations: [
      ...ledger.closedEvaluations,
      ...closedBy(before, after, event),
    ],
    spawned: ledger.spawned + slotsClaimed(before, after),
    completions:
      ledger.completions +
      (after.state === "Done" && before.state !== "Done" ? 1 : 0),
  };
}

export function evolveLedgers(
  graph: TicketGraph,
  ledgers: Ledgers,
  event: TicketEvent,
): Ledgers {
  const id = eventTicket(event);
  if (event.type === "TicketCreated") {
    if (graph.tickets.has(id)) return ledgers;
    return new Map([...ledgers, [id, emptyLedger]]);
  }
  const ticket = graph.tickets.get(id);
  if (ticket === undefined) return ledgers;
  const ledger = ledgers.get(id);
  if (ledger === undefined)
    throw new Error(
      `evolveLedgers: ticket ${String(id)} is released and holds no ledger`,
    );
  return new Map([...ledgers, [id, ledgerStep(ticket, event, ledger)]]);
}

export function ledgerAt(ledgers: Ledgers, id: number): TicketLedger {
  const found = ledgers.get(id);
  if (found === undefined)
    throw new Error(`ledgers: no ledger for ticket ${String(id)}`);
  return found;
}
