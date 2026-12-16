import type { EpicWriteRequest } from "../../../../src/contract/epics.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  EpicGraphResponse,
  EpicViewResponse,
} from "../../../../src/contract/responses.ts";
import { consoleWriteKey } from "./consoleWrite.ts";
import {
  epicFormFrom,
  epicGraphStandingOf,
  epicWrite,
  epicWriteFrom,
} from "./epics.ts";
import { ticketListAskDefault } from "./projectTableFilters.ts";
import type { ProjectTableRow } from "./projectTableRows.ts";
import { rosterSearchMatches } from "./rosterSearch.ts";
import type { TicketStateStanding } from "./ticketHeader.ts";
import { ticketListStandingOf } from "./ticketListView.ts";
import { ticketRowsQuery } from "./ticketQueries.ts";

export function epicMembersQuery(partition: PartitionIdentity, epic: number) {
  return ticketRowsQuery(partition, { ...ticketListAskDefault, epic });
}

export function epicTicketsWrite(
  partition: PartitionIdentity,
): ReturnType<typeof epicWrite> {
  const write = epicWrite(partition);
  return {
    ...write,
    mutationKey: consoleWriteKey(
      "epic-tickets",
      partition.tenant,
      partition.project,
    ),
    landed: async (client, value, variables) => {
      await write.landed?.(client, value, variables);
      await client.invalidateQueries({
        queryKey: epicMembersQuery(partition, value.epic).queryKey,
        exact: true,
      });
    },
  };
}

export const epicTicketsGroups = [
  "Escalated",
  "Running",
  "Ready",
  "Blocked",
  "Draft",
  "Done",
  "Revoked",
] as const;

export type EpicTicketsGroup = (typeof epicTicketsGroups)[number];

export function epicTicketsGroupOf(
  standing: TicketStateStanding,
): EpicTicketsGroup {
  switch (standing) {
    case "Work":
    case "Evaluation":
    case "Finalization":
      return "Running";
    case "Escalated":
    case "Ready":
    case "Blocked":
    case "Draft":
    case "Done":
    case "Revoked":
      return standing;
  }
}

type EpicGraphEdge = EpicGraphResponse["edges"][number];

export function epicWorkDepths(
  members: readonly number[],
  edges: readonly EpicGraphEdge[],
): ReadonlyMap<number, number> {
  const depths = new Map(members.map((member) => [member, 0]));
  const inner = edges.filter(
    (edge) => depths.has(edge.from) && depths.has(edge.to),
  );
  for (let pass = 0; pass < members.length; pass += 1) {
    let moved = false;
    for (const edge of inner) {
      const deeper = (depths.get(edge.from) ?? 0) + 1;
      if (deeper > (depths.get(edge.to) ?? 0)) {
        depths.set(edge.to, deeper);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return depths;
}

export function epicWorkOrdered(
  members: readonly number[],
  edges: readonly EpicGraphEdge[],
): readonly number[] {
  const depths = epicWorkDepths(members, edges);
  return [...new Set(members)].sort(
    (left, right) =>
      (depths.get(left) ?? 0) - (depths.get(right) ?? 0) || left - right,
  );
}

export interface EpicTicketsMember {
  readonly ticket: number;
  readonly title: string | undefined;
  readonly standing: TicketStateStanding;
  readonly row: ProjectTableRow | undefined;
  readonly after: readonly number[];
  readonly blocks: number | undefined;
}

function epicTicketsAfter(
  ticket: number,
  row: ProjectTableRow | undefined,
  graph: EpicGraphResponse | undefined,
): readonly number[] {
  if (row !== undefined)
    return [
      ...row.openDependencies.map((dependency) => dependency.ticket),
      ...row.revokedDependencies,
    ].sort((left, right) => left - right);
  if (graph === undefined) return [];
  const done = new Set(
    graph.nodes
      .filter((node) => node.phase === "Done")
      .map((node) => node.ticket),
  );
  return graph.edges
    .filter((edge) => edge.to === ticket && !done.has(edge.from))
    .map((edge) => edge.from)
    .sort((left, right) => left - right);
}

function epicTicketsStanding(
  ticket: number,
  row: ProjectTableRow | undefined,
  graph: EpicGraphResponse | undefined,
): TicketStateStanding {
  if (row !== undefined) return ticketListStandingOf(row);
  const node = graph?.nodes.find((held) => held.ticket === ticket);
  if (graph === undefined || node === undefined) return "Draft";
  return epicGraphStandingOf(node, graph) ?? "Draft";
}

export function epicTicketsMembersOf(
  members: readonly number[],
  rows: ReadonlyMap<number, ProjectTableRow>,
  graph: EpicGraphResponse | undefined,
): readonly EpicTicketsMember[] {
  const edges = graph?.edges ?? [];
  const memberSet = new Set(members);
  return epicWorkOrdered(members, edges).map((ticket) => {
    const row = rows.get(ticket);
    const standing = epicTicketsStanding(ticket, row, graph);
    const waiting = new Set(
      edges
        .filter((edge) => edge.from === ticket && memberSet.has(edge.to))
        .map((edge) => edge.to),
    );
    return {
      ticket,
      title:
        row?.title ??
        graph?.nodes.find((node) => node.ticket === ticket)?.title,
      standing,
      row,
      after: epicTicketsAfter(ticket, row, graph),
      blocks: standing === "Done" ? undefined : waiting.size,
    };
  });
}

export function epicTicketsMatches(
  member: EpicTicketsMember,
  typed: string,
): boolean {
  return rosterSearchMatches(
    typed,
    `#${String(member.ticket)} ${member.title ?? ""}`,
  );
}

export interface EpicTicketsGrouped {
  readonly group: EpicTicketsGroup;
  readonly members: readonly EpicTicketsMember[];
}

export function epicTicketsGrouped(
  members: readonly EpicTicketsMember[],
  typed: string,
): readonly EpicTicketsGrouped[] {
  const kept = members.filter((member) => epicTicketsMatches(member, typed));
  return epicTicketsGroups.flatMap((group) => {
    const held = kept.filter(
      (member) => epicTicketsGroupOf(member.standing) === group,
    );
    return held.length === 0 ? [] : [{ group, members: held }];
  });
}

export function epicTicketsAdded(
  view: EpicViewResponse,
  tickets: readonly number[],
): EpicWriteRequest | undefined {
  return epicTicketsRevised(view, [...view.tickets, ...tickets]);
}

export function epicTicketsRemoved(
  view: EpicViewResponse,
  ticket: number,
): EpicWriteRequest | undefined {
  return epicTicketsRevised(
    view,
    view.tickets.filter((member) => member !== ticket),
  );
}

function epicTicketsRevised(
  view: EpicViewResponse,
  tickets: readonly number[],
): EpicWriteRequest | undefined {
  return epicWriteFrom(
    { ...epicFormFrom(view), tickets: tickets.join(", ") },
    { epic: view.number, revision: view.revision },
  );
}
