import type { TicketGraph, Ticket } from "./generated/modelTypes.ts";
import { asTicketId, type TicketId } from "./ids.ts";

export function ticketIds(graph: TicketGraph): readonly TicketId[] {
  return [...graph.tickets.keys()].sort((a, b) => a - b).map(asTicketId);
}

export function ticketAt(graph: TicketGraph, id: TicketId): Ticket {
  const found = graph.tickets.get(id);
  if (found === undefined) {
    throw new Error(
      `graph: no ticket ${String(id)}; a decider was called on a state that refuses it`,
    );
  }
  return found;
}

export function withTicket(
  graph: TicketGraph,
  id: TicketId,
  ticket: Ticket,
): TicketGraph {
  const tickets = new Map(graph.tickets);
  tickets.set(id, ticket);
  return { tickets };
}

export function liveTickets(graph: TicketGraph): readonly TicketId[] {
  return ticketIds(graph);
}
