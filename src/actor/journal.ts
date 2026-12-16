import type {
  Entry,
  Ticket,
  TicketEvent,
  TicketGraph,
  TicketLedger,
} from "../domain/generated/modelTypes.ts";
import { eventSlice, eventTicket, evolve } from "../domain/evolve.ts";
import { graphEquals } from "../domain/equality.ts";
import { reportTicket } from "../domain/ticket.ts";
import { asTicketId } from "../domain/ids.ts";
import { evolveLedgers, type Ledgers } from "../domain/ledger.ts";
import { taskIdentityEquals, workTaskIdentity } from "../domain/task.ts";
import { ticketAt } from "../domain/ticketGraph.ts";
import {
  decisionSemanticsVersionCurrent,
  type DecisionSemanticsVersion,
} from "./decisionSemantics.ts";

export type { Entry };

export interface StoredEntry {
  readonly entry: Entry;
  readonly semantics: DecisionSemanticsVersion;
}

export const genesis: TicketGraph = { tickets: new Map() };

export function storedAtCurrentSemantics(
  journal: readonly Entry[],
): readonly StoredEntry[] {
  return journal.map((entry) => ({
    entry,
    semantics: decisionSemanticsVersionCurrent,
  }));
}

export interface Replayed {
  readonly graph: TicketGraph;
  readonly ledgers: Ledgers;
}

export function replayStep(replayed: Replayed, event: TicketEvent): Replayed {
  return {
    graph: evolve(replayed.graph, event),
    ledgers: evolveLedgers(replayed.graph, replayed.ledgers, event),
  };
}

function storedReplayWrite<Value>(
  fleet: Map<number, Value>,
  slice: ReadonlyMap<number, Value>,
  event: TicketEvent,
): void {
  const named = eventTicket(event);
  for (const [id, value] of slice) {
    if (id !== named)
      throw new Error(
        `journal: a ${event.type} for ticket ${String(named)} moved ticket ${String(id)}`,
      );
    fleet.set(id, value);
  }
}

export function storedReplay(
  stored: readonly StoredEntry[],
  eachRow: (entry: Entry, before: Replayed, after: Replayed) => void = () => {},
): Replayed {
  const tickets = new Map<number, Ticket>();
  const ledgers = new Map<number, TicketLedger>();
  for (const { entry } of stored) {
    const ticket = eventTicket(entry.event);
    const ledger = ledgers.get(ticket);
    const before: Replayed = {
      graph: eventSlice({ tickets }, entry.event),
      ledgers: new Map(ledger === undefined ? [] : [[ticket, ledger]]),
    };
    const after = replayStep(before, entry.event);
    storedReplayWrite(tickets, after.graph.tickets, entry.event);
    storedReplayWrite(ledgers, after.ledgers, entry.event);
    eachRow(entry, before, after);
  }
  return { graph: { tickets }, ledgers };
}

export function replayJournal(journal: readonly Entry[]): Replayed {
  return storedReplay(storedAtCurrentSemantics(journal));
}

export function storedReplayGraph(stored: readonly StoredEntry[]): TicketGraph {
  return storedReplay(stored).graph;
}

export function replayGraph(journal: readonly Entry[]): TicketGraph {
  return replayJournal(journal).graph;
}

export function eventTicketStands(
  graph: TicketGraph,
  event: TicketEvent,
): boolean {
  const exists = graph.tickets.has(eventTicket(event));
  return event.type === "TicketCreated" ? !exists : exists;
}

export function eventPayloadTicketAgrees(event: TicketEvent): boolean {
  switch (event.type) {
    case "TicketUpdated":
      return event.value.definition.id === event.value.ticket;
    case "TicketEvaluationProgressed":
    case "TicketEvaluationPassed":
    case "TicketEvaluationBlocked":
    case "TicketEvaluationReworkStarted":
    case "TicketEvaluationFailureEscalated":
    case "TicketEvaluationFailureInvalidated":
      return reportTicket(event.value.report) === eventTicket(event);
    case "TicketEvaluationInvalidated":
    case "TicketCreated":
    case "TicketDispatched":
    case "TicketRevoked":
    case "TicketWorkResumed":
    case "TicketEvaluationResumed":
    case "TicketFinalizationResumed":
    case "TicketWorkResultAccepted":
    case "TicketWorkProcessFailed":
    case "TicketWorkExecutionUnavailable":
    case "TicketFinalizationSucceeded":
    case "TicketFinalizationNeedsWork":
    case "TicketFinalizationUnavailable":
      return true;
  }
}

export function failureTaskCurrent(
  graph: TicketGraph,
  event: TicketEvent,
): boolean {
  if (
    event.type !== "TicketWorkProcessFailed" &&
    event.type !== "TicketWorkExecutionUnavailable"
  )
    return true;
  const { ticket, task } = event.value;
  return taskIdentityEquals(
    task,
    workTaskIdentity(
      ticket,
      ticketAt(graph, asTicketId(ticket)).workCyclesStarted,
    ),
  );
}

export function storedJournalLegalOn(stored: readonly StoredEntry[]): boolean {
  const tickets = new Map<number, Ticket>();
  let next = 1;
  for (const row of stored) {
    const replayed = eventSlice({ tickets }, row.entry.event);
    if (
      row.semantics !== decisionSemanticsVersionCurrent ||
      row.entry.seq !== next ||
      !eventTicketStands(replayed, row.entry.event) ||
      !eventPayloadTicketAgrees(row.entry.event) ||
      !failureTaskCurrent(replayed, row.entry.event)
    ) {
      return false;
    }
    const evolved = evolve(replayed, row.entry.event);
    if (graphEquals(evolved, replayed)) return false;
    storedReplayWrite(tickets, evolved.tickets, row.entry.event);
    next += 1;
  }
  return true;
}

export function journalLegalOn(journal: readonly Entry[]): boolean {
  return storedJournalLegalOn(storedAtCurrentSemantics(journal));
}
