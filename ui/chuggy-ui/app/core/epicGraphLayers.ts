import type { EpicGraphResponse } from "../../../../src/contract/responses.ts";
import {
  epicGraphAdjacency,
  epicGraphEdgesShown,
  epicGraphReached,
} from "./epicGraph.ts";
import type { EpicGraphEdgeShown, EpicGraphTicket } from "./epicGraph.ts";
import type { TicketStateStanding } from "./ticketHeader.ts";

export interface EpicGraphLayered {
  readonly tickets: ReadonlyMap<number, EpicGraphTicket>;
  readonly layers: readonly (readonly EpicGraphTicket[])[];
  readonly layerOf: ReadonlyMap<number, number>;
  readonly dependsOn: ReadonlyMap<number, readonly number[]>;
  readonly blocks: ReadonlyMap<number, readonly number[]>;
  readonly chain: readonly number[];
  readonly goal: number | undefined;
  readonly edges: readonly EpicGraphEdgeShown[];
  readonly reduced: readonly EpicGraphEdgeShown[];
}

export function epicGraphLayersStandingRank(
  standing: TicketStateStanding,
): number {
  switch (standing) {
    case "Done":
      return 0;
    case "Work":
    case "Evaluation":
    case "Finalization":
    case "Escalated":
      return 1;
    case "Ready":
      return 2;
    case "Blocked":
      return 3;
    case "Draft":
    case "Revoked":
      return 4;
  }
}

function epicGraphLayersFinished(standing: TicketStateStanding): boolean {
  return standing === "Done" || standing === "Revoked";
}

function epicGraphLayersDepthOf(
  shown: readonly number[],
  waitsOn: ReadonlyMap<number, readonly number[]>,
): ReadonlyMap<number, number> {
  const depth = new Map<number, number>();
  const stack = new Set<number>();
  const deepen = (ticket: number): number => {
    const known = depth.get(ticket);
    if (known !== undefined) return known;
    stack.add(ticket);
    let deepest = 0;
    for (const dependency of waitsOn.get(ticket) ?? [])
      if (!stack.has(dependency))
        deepest = Math.max(deepest, deepen(dependency));
    stack.delete(ticket);
    depth.set(ticket, deepest + 1);
    return deepest + 1;
  };
  for (const ticket of shown) deepen(ticket);
  return depth;
}

function epicGraphLayersChainBetter(
  chain: readonly number[],
  than: readonly number[],
): boolean {
  if (chain.length !== than.length) return chain.length > than.length;
  for (const [at, ticket] of chain.entries()) {
    const other = than[at] ?? ticket;
    if (ticket !== other) return ticket < other;
  }
  return false;
}

function epicGraphLayersChainOf(
  shown: readonly number[],
  unfinished: ReadonlySet<number>,
  waitedOnBy: ReadonlyMap<number, readonly number[]>,
): readonly number[] {
  const onward = new Map<number, readonly number[]>();
  const stack = new Set<number>();
  const follow = (ticket: number): readonly number[] => {
    const known = onward.get(ticket);
    if (known !== undefined) return known;
    stack.add(ticket);
    let best: readonly number[] = [];
    for (const dependent of waitedOnBy.get(ticket) ?? []) {
      if (stack.has(dependent) || !unfinished.has(dependent)) continue;
      const along = follow(dependent);
      if (epicGraphLayersChainBetter(along, best)) best = along;
    }
    stack.delete(ticket);
    const chain = [ticket, ...best];
    onward.set(ticket, chain);
    return chain;
  };
  let longest: readonly number[] = [];
  for (const ticket of shown) {
    if (!unfinished.has(ticket)) continue;
    const chain = follow(ticket);
    if (epicGraphLayersChainBetter(chain, longest)) longest = chain;
  }
  if (new Set(longest).size !== longest.length)
    throw new Error("the longest chain names no ticket twice");
  return longest;
}

export function epicGraphLayersReducedOf(
  edges: readonly EpicGraphEdgeShown[],
): readonly EpicGraphEdgeShown[] {
  const kept = new Set(edges);
  for (const edge of edges) {
    kept.delete(edge);
    const reached = epicGraphReached(
      edge.from,
      epicGraphAdjacency([...kept], (each) => [each.from, each.to]),
    );
    if (!reached.has(edge.to)) kept.add(edge);
  }
  return edges.filter((edge) => kept.has(edge));
}

function epicGraphLayersGoalOf(
  layers: readonly (readonly EpicGraphTicket[])[],
  waitsOn: ReadonlyMap<number, readonly number[]>,
): number | undefined {
  const last = layers.at(-1);
  const [goal, beside] = last ?? [];
  if (layers.length < 2 || goal === undefined || beside !== undefined)
    return undefined;
  if (!goal.node.member) return undefined;
  const reached = epicGraphReached(goal.node.ticket, waitsOn);
  return layers.every((layer) =>
    layer.every(
      (ticket) => !ticket.node.member || reached.has(ticket.node.ticket),
    ),
  )
    ? goal.node.ticket
    : undefined;
}

function epicGraphLayersPlacedOf(
  layers: readonly (readonly EpicGraphTicket[])[],
): (left: number, right: number) => number {
  const place = new Map<number, readonly [number, number]>();
  for (const [layer, tickets] of layers.entries())
    for (const [at, ticket] of tickets.entries())
      place.set(ticket.node.ticket, [layer, at]);
  return (left, right) => {
    const [leftLayer, leftAt] = place.get(left) ?? [0, 0];
    const [rightLayer, rightAt] = place.get(right) ?? [0, 0];
    return leftLayer - rightLayer || leftAt - rightAt;
  };
}

function epicGraphLayersPortsOf(
  shown: readonly number[],
  next: ReadonlyMap<number, readonly number[]>,
  placed: (left: number, right: number) => number,
): ReadonlyMap<number, readonly number[]> {
  return new Map(
    shown.map((ticket) => [ticket, [...(next.get(ticket) ?? [])].sort(placed)]),
  );
}

export function epicGraphLayeredOf(
  graph: EpicGraphResponse,
  tickets: ReadonlyMap<number, EpicGraphTicket>,
  outsideShown: boolean,
): EpicGraphLayered {
  const shownTickets = [...tickets.values()]
    .filter((ticket) => outsideShown || ticket.node.member)
    .sort((left, right) => left.node.ticket - right.node.ticket);
  const shown = shownTickets.map((ticket) => ticket.node.ticket);
  const edges = epicGraphEdgesShown(graph, new Set(shown));
  const waitsOn = epicGraphAdjacency(edges, (edge) => [edge.to, edge.from]);
  const waitedOnBy = epicGraphAdjacency(edges, (edge) => [edge.from, edge.to]);
  const layerOf = epicGraphLayersDepthOf(shown, waitsOn);
  const layers: EpicGraphTicket[][] = [];
  for (const ticket of shownTickets) {
    const at = (layerOf.get(ticket.node.ticket) ?? 1) - 1;
    for (let empty = layers.length; empty <= at; empty += 1) layers.push([]);
    layers[at]?.push(ticket);
  }
  for (const layer of layers)
    layer.sort(
      (left, right) =>
        epicGraphLayersStandingRank(left.standing) -
          epicGraphLayersStandingRank(right.standing) ||
        left.node.ticket - right.node.ticket,
    );
  if (layers.some((layer) => layer.length === 0))
    throw new Error("every layer up to the deepest holds a ticket");
  const placed = epicGraphLayersPlacedOf(layers);
  const unfinished = new Set(
    shownTickets
      .filter((ticket) => !epicGraphLayersFinished(ticket.standing))
      .map((ticket) => ticket.node.ticket),
  );
  return {
    tickets,
    layers,
    layerOf,
    dependsOn: epicGraphLayersPortsOf(shown, waitsOn, placed),
    blocks: epicGraphLayersPortsOf(shown, waitedOnBy, placed),
    chain: epicGraphLayersChainOf(shown, unfinished, waitedOnBy),
    goal: epicGraphLayersGoalOf(layers, waitsOn),
    edges,
    reduced: epicGraphLayersReducedOf(edges),
  };
}

export interface EpicGraphTitled {
  readonly kicker: string | undefined;
  readonly rest: string;
}

export function epicGraphTitledOf(title: string): EpicGraphTitled {
  const at = title.indexOf(": ");
  return at <= 0
    ? { kicker: undefined, rest: title }
    : { kicker: title.slice(0, at), rest: title.slice(at + 2) };
}

export function epicGraphKickersCommonOf(
  titles: readonly (string | undefined)[],
): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const title of titles) {
    const { kicker } = epicGraphTitledOf(title ?? "");
    if (kicker !== undefined) counts.set(kicker, (counts.get(kicker) ?? 0) + 1);
  }
  return new Set(
    [...counts]
      .filter(([, count]) => count * 2 > titles.length)
      .map(([kicker]) => kicker),
  );
}
