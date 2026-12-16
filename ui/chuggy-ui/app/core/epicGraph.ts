import type { EpicGraphResponse } from "../../../../src/contract/responses.ts";
import type { TicketStateStanding } from "./ticketHeader.ts";

type EpicGraphNode = EpicGraphResponse["nodes"][number];

export interface EpicGraphTicket {
  readonly node: EpicGraphNode;
  readonly standing: TicketStateStanding;
}

export interface EpicGraphPoint {
  readonly x: number;
  readonly y: number;
}

export function epicGraphEdgeKey(from: number, to: number): string {
  return `${String(from)}-${String(to)}`;
}

export interface EpicGraphEdgeShown {
  readonly from: number;
  readonly to: number;
}

export function epicGraphEdgesShown(
  graph: EpicGraphResponse,
  shown: ReadonlySet<number>,
): readonly EpicGraphEdgeShown[] {
  const seen = new Set<string>();
  return graph.edges
    .filter((edge) => {
      const key = epicGraphEdgeKey(edge.from, edge.to);
      if (
        seen.has(key) ||
        edge.from === edge.to ||
        !shown.has(edge.from) ||
        !shown.has(edge.to)
      )
        return false;
      seen.add(key);
      return true;
    })
    .map((edge) => ({ from: edge.from, to: edge.to }));
}

export interface EpicGraphTrace {
  readonly tickets: ReadonlySet<number>;
  readonly edges: ReadonlySet<string>;
}

export function epicGraphAdjacency(
  edges: readonly EpicGraphEdgeShown[],
  onward: (edge: EpicGraphEdgeShown) => readonly [number, number],
): ReadonlyMap<number, readonly number[]> {
  const next = new Map<number, number[]>();
  for (const edge of edges) {
    const [here, there] = onward(edge);
    const held = next.get(here);
    if (held === undefined) next.set(here, [there]);
    else held.push(there);
  }
  return next;
}

export function epicGraphReached(
  ticket: number,
  next: ReadonlyMap<number, readonly number[]>,
): ReadonlySet<number> {
  const reached = new Set([ticket]);
  const waiting = [ticket];
  for (let at = 0; at < waiting.length; at += 1)
    for (const there of next.get(waiting[at] ?? ticket) ?? [])
      if (!reached.has(there)) {
        reached.add(there);
        waiting.push(there);
      }
  return reached;
}

export function epicGraphTraced(
  ticket: number,
  edges: readonly EpicGraphEdgeShown[],
): EpicGraphTrace {
  const above = epicGraphReached(
    ticket,
    epicGraphAdjacency(edges, (edge) => [edge.to, edge.from]),
  );
  const below = epicGraphReached(
    ticket,
    epicGraphAdjacency(edges, (edge) => [edge.from, edge.to]),
  );
  return {
    tickets: new Set([...above, ...below]),
    edges: new Set(
      edges
        .filter(
          (edge) =>
            (above.has(edge.from) && above.has(edge.to)) ||
            (below.has(edge.from) && below.has(edge.to)),
        )
        .map((edge) => epicGraphEdgeKey(edge.from, edge.to)),
    ),
  };
}

export function epicGraphSelectedOf(
  tickets: ReadonlyMap<number, EpicGraphTicket>,
  named: number | undefined,
): number | undefined {
  return named !== undefined && tickets.has(named) ? named : undefined;
}

export function epicGraphNeighboursOf(
  graph: EpicGraphResponse,
  ticket: number,
): {
  readonly dependsOn: readonly number[];
  readonly blocks: readonly number[];
} {
  const of = (tickets: readonly number[]) =>
    [...new Set(tickets)]
      .filter((other) => other !== ticket)
      .sort((left, right) => left - right);
  return {
    dependsOn: of(
      graph.edges.filter((edge) => edge.to === ticket).map((edge) => edge.from),
    ),
    blocks: of(
      graph.edges.filter((edge) => edge.from === ticket).map((edge) => edge.to),
    ),
  };
}
