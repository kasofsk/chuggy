import { liveTickets, ticketAt } from "./ticketGraph.ts";
import type { TicketGraph } from "./generated/modelTypes.ts";
import type { TicketId } from "./ids.ts";
import { hasOpenHumanTask } from "./ticket.ts";
import { isEscalated, isPending } from "./phase.ts";

export function visEdges(
  graph: TicketGraph,
  id: TicketId,
): readonly TicketId[] {
  return [...ticketAt(graph, id).definition.dependencies].sort(
    (a, b) => a - b,
  ) as TicketId[];
}

export type SweepStep = (
  graph: TicketGraph,
  id: TicketId,
  admitted: ReadonlySet<TicketId>,
) => boolean;

export function sweep(
  graph: TicketGraph,
  step: SweepStep,
): ReadonlySet<TicketId> {
  const ids = liveTickets(graph);
  let admitted: ReadonlySet<TicketId> = new Set<TicketId>();
  for (let pass = 0; pass < ids.length; pass++) {
    const next = new Set<TicketId>();
    for (const id of ids) if (step(graph, id, admitted)) next.add(id);
    admitted = next;
  }
  return admitted;
}

export function stuckSet(graph: TicketGraph): ReadonlySet<TicketId> {
  return sweep(graph, (c, id, stuck) => {
    const state = ticketAt(c, id).state;
    return (
      isEscalated(state) ||
      (isPending(state) && visEdges(c, id).some((d) => stuck.has(d)))
    );
  });
}

export function coveredSet(graph: TicketGraph): ReadonlySet<TicketId> {
  return sweep(
    graph,
    (c, id, covered) =>
      hasOpenHumanTask(ticketAt(c, id)) ||
      visEdges(c, id).some((d) => covered.has(d)),
  );
}

export function subsetOf(
  left: ReadonlySet<TicketId>,
  right: ReadonlySet<TicketId>,
): boolean {
  return [...left].every((id) => right.has(id));
}
