import { nativeHttpPageItemsMax } from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { phaseRoster } from "../../../../src/contract/rosters.ts";
import type { TicketPhase } from "../../../../src/contract/rosters.ts";

import type { ProjectPage } from "./apiRoutes.ts";
import { projectListReread } from "./projectQueryKeys.ts";
import type { ProjectList } from "./projectQueryKeys.ts";
import {
  projectTicketRowsFolded,
  projectTicketRowsLive,
} from "./projectTicketPages.ts";
import type {
  ProjectTicketRows,
  ProjectTicketRowsNext,
} from "./projectTicketPages.ts";

export const ticketFilterAll = "All";

export const ticketFilterStandings = ["Ready", "Blocked"] as const;

export type TicketFilterStanding = (typeof ticketFilterStandings)[number];

export type TicketFilter =
  TicketPhase | TicketFilterStanding | typeof ticketFilterAll;

export function ticketFilterOf(word: unknown): TicketFilter | undefined {
  if (word === ticketFilterAll) return ticketFilterAll;
  return (
    ticketFilterStandings.find((standing) => standing === word) ??
    phaseRoster.find((phase) => phase === word)
  );
}

export function ticketFilterIsStanding(
  filter: TicketFilter,
): filter is TicketFilterStanding {
  return ticketFilterStandings.some((standing) => standing === filter);
}

export function ticketFilterStandingOf(
  filter: TicketFilter,
): TicketFilterStanding | undefined {
  return ticketFilterIsStanding(filter) ? filter : undefined;
}

export function ticketFilterRead(
  filter: TicketFilter,
): TicketPhase | typeof ticketFilterAll {
  return ticketFilterIsStanding(filter) ? "Pending" : filter;
}

export function ticketFilterPhases(
  filter: TicketFilter,
): readonly TicketPhase[] | undefined {
  const read = ticketFilterRead(filter);
  return read === ticketFilterAll ? undefined : [read];
}

export type TicketListOrder = "RecentActivity" | "Newest" | "Oldest";

export interface TicketListAsk {
  readonly filter: TicketFilter;
  readonly order: TicketListOrder;
  readonly search: string | undefined;
  readonly creator?: string | undefined;
  readonly owner?: string | undefined;
  readonly epic?: number | undefined;
}

export const ticketListAskDefault: TicketListAsk = {
  filter: ticketFilterAll,
  order: "RecentActivity",
  search: undefined,
};

export function ticketListAskNarrowed(ask: TicketListAsk): boolean {
  return (
    ask.search !== undefined ||
    ask.creator !== undefined ||
    ask.owner !== undefined
  );
}

function ticketListAskActive(ask: TicketListAsk): boolean {
  return (
    ask.search === undefined &&
    ask.creator === undefined &&
    ask.owner === undefined &&
    ask.epic === undefined &&
    ask.order === "RecentActivity"
  );
}

export function ticketFilterList(
  partition: PartitionIdentity,
  ask: TicketListAsk,
): ProjectList<ProjectTicketRows> {
  const name = `table:${ticketFilterRead(ask.filter)}:${ask.order}:${JSON.stringify([ask.search ?? null, ask.creator ?? null, ask.epic ?? null, ask.owner ?? null])}`;
  if (!ticketListAskActive(ask))
    return projectTicketRowsLive(
      projectListReread<ProjectTicketRows>(partition, "Ticket", name),
    );
  return projectTicketRowsFolded(
    partition,
    name,
    ticketFilterPhases(ask.filter),
  );
}

function ticketFilterReads(ask: TicketListAsk): readonly ProjectPage[] {
  const phases = ticketFilterPhases(ask.filter);
  const asked: ProjectPage = {
    order: ask.order,
    limit: nativeHttpPageItemsMax,
    ...(phases === undefined ? {} : { phase: phases }),
    ...(ask.creator === undefined ? {} : { creator: ask.creator }),
    ...(ask.owner === undefined ? {} : { owner: ask.owner }),
    ...(ask.epic === undefined ? {} : { epic: ask.epic }),
  };
  if (ask.search !== undefined) return [{ ...asked, q: ask.search }];
  if (!ticketListAskActive(ask)) return [asked];
  const finished = (phases ?? phaseRoster).filter(
    (phase) => phase === "Done" || phase === "Revoked",
  );
  return [
    { ...asked, active: true },
    ...(finished.length === 0 ? [] : [{ ...asked, phase: finished }]),
  ];
}

export function ticketFilterReadsCount(ask: TicketListAsk): number {
  return ticketFilterReads(ask).length;
}

export function ticketFilterPage(
  ask: TicketListAsk,
  next: ProjectTicketRowsNext,
): ProjectPage {
  const read = ticketFilterReads(ask)[next.read];
  if (read === undefined)
    throw new RangeError(`the ticket list has no read ${String(next.read)}`);
  return next.cursor === undefined ? read : { ...read, cursor: next.cursor };
}

export function ticketFilterProjectEmpty(
  ask: TicketListAsk,
  rows: ProjectTicketRows,
): boolean {
  return (
    ask.filter === ticketFilterAll &&
    ask.search === undefined &&
    ask.creator === undefined &&
    ask.owner === undefined &&
    ask.epic === undefined &&
    rows.tickets.length === 0 &&
    rows.next === undefined &&
    rows.failure === undefined
  );
}
