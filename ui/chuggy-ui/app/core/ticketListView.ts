import {
  isBoundedText,
  nativeHttpPathSegmentCharsMax,
  ticketSearchCharsMax,
} from "../../../../src/contract/http.ts";
import type { TicketPhase } from "../../../../src/contract/rosters.ts";

import {
  ticketFilterAll,
  ticketFilterIsStanding,
  ticketFilterOf,
  ticketFilterStandingOf,
} from "./projectTableFilters.ts";
import type { TicketFilter, TicketListOrder } from "./projectTableFilters.ts";
import type { Copy } from "./copy.ts";
import { creatorSubject } from "./labels.ts";
import type { ProjectTableRow } from "./projectTableRows.ts";
import { upNextOrdered } from "./upNextOrder.ts";

export const ticketListSorts = [
  "State",
  "Newest",
  "Oldest",
  "Activity",
] as const;
export type TicketListSort = (typeof ticketListSorts)[number];

export const ticketListSortTitles: Readonly<Record<TicketListSort, Copy>> = {
  State: { id: "ticket-authoring-sort-state" },
  Newest: { id: "ticket-authoring-sort-newest" },
  Oldest: { id: "ticket-authoring-sort-oldest" },
  Activity: { id: "ticket-authoring-sort-activity" },
};

export function ticketListSortOf(word: unknown): TicketListSort {
  return ticketListSorts.find((sort) => sort === word) ?? "State";
}

export function ticketListSortOrder(sort: TicketListSort): TicketListOrder {
  return sort === "Newest" || sort === "Oldest" ? sort : "RecentActivity";
}

export const ticketListSearchWaitMs = 250;

export function ticketListSearchOf(typed: string): string | undefined {
  const search = [...typed.trim()]
    .slice(0, ticketSearchCharsMax)
    .join("")
    .trim();
  return search === "" ? undefined : search;
}

export interface TicketListQuery {
  readonly q?: string;
  readonly sort?: TicketListSort;
  readonly filter?: TicketFilter;
  readonly creator?: string;
  readonly owner?: string;
}

export function ticketListQueryWith(
  query: TicketListQuery,
  change:
    | { readonly q: string | undefined }
    | { readonly sort: TicketListSort }
    | { readonly filter: TicketFilter }
    | { readonly creator: string | undefined }
    | { readonly owner: string | undefined },
): TicketListQuery {
  const q = "q" in change ? change.q : query.q;
  const sort = "sort" in change ? change.sort : query.sort;
  const filter = "filter" in change ? change.filter : query.filter;
  const creator = "creator" in change ? change.creator : query.creator;
  const owner = "owner" in change ? change.owner : query.owner;
  return {
    ...(q === undefined ? {} : { q }),
    ...(sort === undefined || sort === "State" ? {} : { sort }),
    ...(filter === undefined ? {} : { filter }),
    ...(creator === undefined ? {} : { creator }),
    ...(owner === undefined ? {} : { owner }),
  };
}

export function ticketListQueryCleared(
  query: TicketListQuery,
): TicketListQuery {
  return {
    ...(query.sort === undefined ? {} : { sort: query.sort }),
    filter: ticketFilterAll,
  };
}

function ticketListQueryText(typed: unknown): string | undefined {
  return typeof typed === "string" ||
    typeof typed === "number" ||
    typeof typed === "boolean" ||
    typed === null
    ? String(typed)
    : undefined;
}

export function ticketListQueryOf(
  search: Readonly<Record<string, unknown>>,
): TicketListQuery {
  const typed = ticketListQueryText(search["q"]);
  const q = typed === undefined ? undefined : ticketListSearchOf(typed);
  const sort = ticketListSorts.find((each) => each === search["sort"]);
  const filter = ticketFilterOf(search["filter"]);
  const creator = ticketListQueryText(search["creator"]);
  const owner = ticketListQueryText(search["owner"]);
  return {
    ...(q === undefined ? {} : { q }),
    ...(sort === undefined ? {} : { sort }),
    ...(filter === undefined ? {} : { filter }),
    ...(creator === undefined ||
    !isBoundedText(creator, nativeHttpPathSegmentCharsMax)
      ? {}
      : { creator }),
    ...(owner === undefined ||
    !isBoundedText(owner, nativeHttpPathSegmentCharsMax)
      ? {}
      : { owner }),
  };
}

export function ticketListCreatorsOffered(
  reader: string | undefined,
  subjects: readonly string[],
  chosen: string | undefined,
): readonly string[] {
  const issuer =
    reader === undefined
      ? undefined
      : reader.slice(0, reader.length - creatorSubject(reader).length);
  const people =
    issuer === undefined ? [] : subjects.map((subject) => issuer + subject);
  return [
    ...new Set([...people, ...(chosen === undefined ? [] : [chosen])]),
  ].filter((principal) => principal !== reader);
}

export type TicketListStanding =
  Exclude<TicketPhase, "Pending"> | "Ready" | "Blocked";

export function ticketListStandingOf(
  row: Pick<
    ProjectTableRow,
    "phase" | "openDependencies" | "revokedDependencies"
  >,
): TicketListStanding {
  if (row.phase !== "Pending") return row.phase;
  return row.openDependencies.length === 0 &&
    row.revokedDependencies.length === 0
    ? "Ready"
    : "Blocked";
}

export function ticketListFiltered(
  rows: readonly ProjectTableRow[],
  filter: TicketFilter,
): readonly ProjectTableRow[] {
  const standing = ticketFilterStandingOf(filter);
  if (standing === undefined) return rows;
  return rows.filter((row) => ticketListStandingOf(row) === standing);
}

export const ticketListCounted = [
  "Blocked",
  "Ready",
  "Work",
  "Evaluation",
  "Finalization",
  "Escalated",
] as const satisfies readonly TicketListStanding[];

export interface TicketListCount {
  readonly standing: TicketListStanding;
  readonly count: number;
}

export function ticketListCountsOf(
  rows: readonly ProjectTableRow[],
  filter: TicketFilter,
): readonly TicketListCount[] {
  const counts = new Map<TicketListStanding, number>();
  for (const row of rows) {
    const standing = ticketListStandingOf(row);
    counts.set(standing, (counts.get(standing) ?? 0) + 1);
  }
  return ticketListCounted.flatMap((standing) => {
    const count = counts.get(standing) ?? (standing === filter ? 0 : undefined);
    return count === undefined ? [] : [{ standing, count }];
  });
}

export function ticketListCountTapped(
  filter: TicketFilter,
  standing: TicketListStanding,
): TicketFilter {
  return filter === standing ? ticketFilterAll : standing;
}

export function ticketListCountDimmed(
  filter: TicketFilter,
  standing: TicketListStanding,
): boolean {
  if (filter === ticketFilterAll || filter === standing) return false;
  return !(filter === "Pending" && ticketFilterIsStanding(standing));
}

export type TicketListFilterActive =
  | {
      readonly kind: "filter";
      readonly filter: Exclude<TicketFilter, typeof ticketFilterAll>;
    }
  | { readonly kind: "creator"; readonly principal: string }
  | { readonly kind: "owner"; readonly principal: string };

export function ticketListFiltersActive(chosen: {
  readonly filter: TicketFilter;
  readonly creator?: string | undefined;
  readonly owner?: string | undefined;
}): readonly TicketListFilterActive[] {
  return [
    ...(chosen.filter === ticketFilterAll
      ? []
      : [{ kind: "filter" as const, filter: chosen.filter }]),
    ...(chosen.creator === undefined
      ? []
      : [{ kind: "creator" as const, principal: chosen.creator }]),
    ...(chosen.owner === undefined
      ? []
      : [{ kind: "owner" as const, principal: chosen.owner }]),
  ];
}

export function ticketListQueryWithout(
  query: TicketListQuery,
  kind: TicketListFilterActive["kind"],
): TicketListQuery {
  switch (kind) {
    case "filter":
      return ticketListQueryWith(query, { filter: ticketFilterAll });
    case "creator":
      return ticketListQueryWith(query, { creator: undefined });
    case "owner":
      return ticketListQueryWith(query, { owner: undefined });
  }
}

export function ticketListQueryFiltersCleared(
  query: TicketListQuery,
): TicketListQuery {
  return {
    ...(query.q === undefined ? {} : { q: query.q }),
    ...(query.sort === undefined ? {} : { sort: query.sort }),
    filter: ticketFilterAll,
  };
}

const ticketListPhaseOrder: readonly TicketPhase[] = [
  "Escalated",
  "Finalization",
  "Evaluation",
  "Work",
  "Pending",
  "Done",
  "Revoked",
];

function ticketListByActivity(a: ProjectTableRow, b: ProjectTableRow): number {
  return (
    Date.parse(b.activityAt) - Date.parse(a.activityAt) || b.ticket - a.ticket
  );
}

function ticketListByState(
  rows: readonly ProjectTableRow[],
): readonly ProjectTableRow[] {
  return ticketListPhaseOrder.flatMap((phase) => {
    const held = rows.filter((row) => row.phase === phase);
    return phase === "Pending"
      ? upNextOrdered([...held].sort(ticketListByActivity))
      : [...held].sort(ticketListByActivity);
  });
}

export function ticketListShown(
  rows: readonly ProjectTableRow[],
  sort: TicketListSort,
): readonly ProjectTableRow[] {
  switch (sort) {
    case "State":
      return ticketListByState(rows);
    case "Activity":
      return [...rows].sort(ticketListByActivity);
    case "Newest":
    case "Oldest":
      return rows;
  }
}
