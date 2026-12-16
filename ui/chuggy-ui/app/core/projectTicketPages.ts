import {
  executionSummarySchema,
  ticketLatestExecutionSchema,
  ticketResponseSchema,
} from "../../../../src/contract/responses.ts";
import type {
  ProjectResponse,
  ProjectTicket,
  TicketLatestExecution,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { TicketPhase } from "../../../../src/contract/rosters.ts";

import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import {
  projectListAlongside,
  projectListFoldedElseReread,
} from "./projectQueryKeys.ts";
import type { ProjectList } from "./projectQueryKeys.ts";

export const projectTicketPagesMax = 20;
export const projectTicketRowsMax = 500;

export interface ProjectTicketRowsNext {
  readonly read: number;
  readonly cursor: string | undefined;
}

const projectTicketRowsFirst: ProjectTicketRowsNext = {
  read: 0,
  cursor: undefined,
};

export interface ProjectTicketRows {
  readonly tickets: readonly ProjectTicket[];
  readonly next: ProjectTicketRowsNext | undefined;
  readonly pagesRead: number;
  readonly matched: number | undefined;
  readonly failure: ApiFailure | undefined;
}

export const projectTicketRowsEmpty: ProjectTicketRows = {
  tickets: [],
  next: undefined,
  pagesRead: 0,
  matched: undefined,
  failure: undefined,
};

function projectTicketRowsMerged(
  held: readonly ProjectTicket[],
  arriving: readonly ProjectTicket[],
): readonly ProjectTicket[] {
  const seen = new Set(held.map((ticket) => ticket.ticket));
  const merged = [...held];
  for (const ticket of arriving) {
    if (seen.has(ticket.ticket)) continue;
    if (merged.length >= projectTicketRowsMax) break;
    seen.add(ticket.ticket);
    merged.push(ticket);
  }
  return merged;
}

function projectTicketRowsNextAfter(
  read: number,
  page: ProjectResponse,
  reads: number,
): ProjectTicketRowsNext | undefined {
  if (page.nextCursor !== undefined) return { read, cursor: page.nextCursor };
  return read + 1 < reads ? { read: read + 1, cursor: undefined } : undefined;
}

export function projectTicketRowsAppend(
  previous: ProjectTicketRows,
  page: ProjectResponse,
  reads = 1,
): ProjectTicketRows {
  return {
    tickets: projectTicketRowsMerged(previous.tickets, page.tickets),
    next: projectTicketRowsNextAfter(previous.next?.read ?? 0, page, reads),
    pagesRead: previous.pagesRead + 1,
    matched: page.matched,
    failure: undefined,
  };
}

export function projectTicketRowsFailed(
  previous: ProjectTicketRows,
  failure: ApiFailure,
): ProjectTicketRows {
  return { ...previous, failure };
}

export function projectTicketRowsHaveMore(rows: ProjectTicketRows): boolean {
  return (
    rows.next !== undefined &&
    rows.pagesRead < projectTicketPagesMax &&
    rows.tickets.length < projectTicketRowsMax
  );
}

function projectTicketRowsAdds(
  rows: ProjectTicketRows,
  page: ProjectResponse,
): boolean {
  const held = new Set(rows.tickets.map((ticket) => ticket.ticket));
  return page.tickets.some((ticket) => !held.has(ticket.ticket));
}

type ProjectTicketPageRead = (
  cursor: string | undefined,
  read: number,
) => Promise<ApiResult<ProjectResponse>>;

type ProjectTicketRowsLand = (
  update: (rows: ProjectTicketRows) => ProjectTicketRows,
) => ProjectTicketRows | undefined;

async function projectTicketRowsGather(
  from: ProjectTicketRows,
  land: ProjectTicketRowsLand,
  readPage: ProjectTicketPageRead,
  reads: number,
  pages: number,
  pastEmpty: boolean,
): Promise<ApiFailure | undefined> {
  let rows: ProjectTicketRows | undefined = from;
  let wanted = pages;
  for (let page = 0; page < wanted && rows !== undefined; page += 1) {
    const next: ProjectTicketRowsNext | undefined =
      rows.pagesRead === 0 ? projectTicketRowsFirst : rows.next;
    if (next === undefined) break;
    const answered = await readPage(next.cursor, next.read);
    if (answered.outcome !== "Ok") return answered;
    if (pastEmpty && !projectTicketRowsAdds(rows, answered.value)) wanted += 1;
    rows = land((held) => projectTicketRowsAppend(held, answered.value, reads));
    if (rows === undefined || !projectTicketRowsHaveMore(rows)) break;
  }
  return undefined;
}

async function projectTicketRowsEnded(
  rows: ProjectTicketRows,
  readPage: ProjectTicketPageRead,
  reads: number,
): Promise<ProjectTicketRows> {
  let held = rows;
  for (let asked = 0; asked < reads; asked += 1) {
    const next = held.next;
    if (held.tickets.length > 0 || next?.cursor !== undefined) break;
    if (next === undefined) break;
    const answered = await readPage(undefined, next.read);
    if (answered.outcome !== "Ok") break;
    const page = answered.value;
    if (page.tickets.length > 0 || page.nextCursor !== undefined) break;
    held = {
      ...held,
      next: projectTicketRowsNextAfter(next.read, page, reads),
    };
  }
  return held;
}

export async function projectTicketRowsRead(
  previous: ProjectTicketRows | undefined,
  readPage: ProjectTicketPageRead,
  reads = 1,
): Promise<ApiResult<ProjectTicketRows>> {
  let rows = projectTicketRowsEmpty;
  const refused = await projectTicketRowsGather(
    rows,
    (update) => (rows = update(rows)),
    readPage,
    reads,
    Math.max(previous?.pagesRead ?? 1, 1),
    false,
  );
  if (refused === undefined)
    return {
      outcome: "Ok",
      value: await projectTicketRowsEnded(rows, readPage, reads),
    };
  const held = rows.pagesRead === 0 ? previous : rows;
  if (held === undefined) return refused;
  return {
    outcome: "Ok",
    value: projectTicketRowsFailed(held, refused),
  };
}

export async function projectTicketRowsMore(
  rows: ProjectTicketRows,
  land: ProjectTicketRowsLand,
  readPage: ProjectTicketPageRead,
  reads = 1,
): Promise<void> {
  const refused = await projectTicketRowsGather(
    rows,
    land,
    readPage,
    reads,
    1,
    true,
  );
  if (refused !== undefined)
    land((held) => projectTicketRowsFailed(held, refused));
}

function projectTicketRowsWithout(
  rows: ProjectTicketRows,
  ticket: number,
): ProjectTicketRows {
  return {
    ...rows,
    tickets: rows.tickets.filter((held) => held.ticket !== ticket),
  };
}

function projectTicketRowsWith(
  rows: ProjectTicketRows,
  arriving: TicketResponse,
): ProjectTicketRows {
  return {
    ...rows,
    tickets: rows.tickets.map((ticket) =>
      ticket.ticket !== arriving.ticket
        ? ticket
        : ticket.latestExecution === undefined
          ? arriving
          : { ...arriving, latestExecution: ticket.latestExecution },
    ),
  };
}

export function projectTicketRowsFold(
  previous: ProjectTicketRows | undefined,
  resource: string,
  representation: unknown,
  phases: readonly TicketPhase[] | undefined,
): ProjectTicketRows | undefined {
  if (previous === undefined) return previous;
  if (representation === null) {
    const gone = Number(resource);
    return Number.isInteger(gone)
      ? projectTicketRowsWithout(previous, gone)
      : previous;
  }
  const read = ticketResponseSchema.safeParse(representation);
  if (!read.success) return previous;
  const arriving = read.data;
  if (phases !== undefined && !phases.includes(arriving.phase))
    return projectTicketRowsWithout(previous, arriving.ticket);
  return projectTicketRowsWith(previous, arriving);
}

export function projectTicketRowsRereads(
  previous: ProjectTicketRows | undefined,
  representation: unknown,
  phases: readonly TicketPhase[] | undefined,
): boolean {
  const read = ticketResponseSchema.safeParse(representation);
  if (previous === undefined || !read.success) return false;
  const arriving = read.data;
  if (phases !== undefined && !phases.includes(arriving.phase)) return false;
  return !previous.tickets.some((held) => held.ticket === arriving.ticket);
}

export function projectTicketRowsFolded(
  partition: PartitionIdentity,
  name: string,
  phases: readonly TicketPhase[] | undefined,
): ProjectList<ProjectTicketRows> {
  return projectTicketRowsLive(
    projectListFoldedElseReread<ProjectTicketRows>(
      partition,
      "Ticket",
      name,
      (previous, change) =>
        projectTicketRowsFold(
          previous,
          change.resource,
          change.representation,
          phases,
        ),
      (previous, change) =>
        projectTicketRowsRereads(previous, change.representation, phases),
    ),
  );
}

export function projectTicketExecutionLater(
  held: TicketLatestExecution | undefined,
  arriving: TicketLatestExecution,
): boolean {
  return (
    held === undefined ||
    held.execution === arriving.execution ||
    held.task < arriving.task
  );
}

export function projectTicketRowsExecutionFold(
  previous: ProjectTicketRows | undefined,
  representation: unknown,
): ProjectTicketRows | undefined {
  if (previous === undefined) return previous;
  const read = executionSummarySchema.safeParse(representation);
  if (!read.success) return previous;
  const ticket = read.data.ticket;
  const arriving = ticketLatestExecutionSchema.parse(read.data);
  const at = previous.tickets.findIndex((held) => held.ticket === ticket);
  const held = previous.tickets[at];
  if (
    held === undefined ||
    !projectTicketExecutionLater(held.latestExecution, arriving)
  )
    return previous;
  return {
    ...previous,
    tickets: previous.tickets.with(at, { ...held, latestExecution: arriving }),
  };
}

export function projectTicketRowsLive(
  list: ProjectList<ProjectTicketRows>,
): ProjectList<ProjectTicketRows> {
  return projectListAlongside(list, "Execution", (previous, change) =>
    projectTicketRowsExecutionFold(previous, change.representation),
  );
}
