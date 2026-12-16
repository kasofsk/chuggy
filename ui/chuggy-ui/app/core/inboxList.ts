import {
  inboxPhases,
  nativeHttpPageItemsMax,
} from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import {
  executionSummarySchema,
  ticketLatestExecutionSchema,
  ticketResponseSchema,
} from "../../../../src/contract/responses.ts";
import type {
  InboxEntryResponse,
  InboxResponse,
  ProjectTicket,
} from "../../../../src/contract/responses.ts";

import type { InboxPage } from "./apiRoutes.ts";
import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import {
  projectListAlongside,
  projectListAlongsideReread,
  projectListRereadNamed,
} from "./projectQueryKeys.ts";
import type { ProjectList, ProjectListChange } from "./projectQueryKeys.ts";
import { projectTicketExecutionLater } from "./projectTicketPages.ts";

export const inboxListName = "inbox";

export const inboxPagesMax = 20;
export const inboxEntriesMax = 500;

export interface InboxRows {
  readonly entries: readonly InboxEntryResponse[];
  readonly count: number;
  readonly nextCursor: string | undefined;
  readonly pagesRead: number;
  readonly failure: ApiFailure | undefined;
}

export const inboxRowsEmpty: InboxRows = {
  entries: [],
  count: 0,
  nextCursor: undefined,
  pagesRead: 0,
  failure: undefined,
};

export function inboxPage(cursor: string | undefined): InboxPage {
  return {
    limit: nativeHttpPageItemsMax,
    ...(cursor === undefined ? {} : { cursor }),
  };
}

export function inboxRowsAppend(
  previous: InboxRows,
  page: InboxResponse,
): InboxRows {
  const seen = new Set(previous.entries.map((entry) => entry.ticket.ticket));
  const entries = [...previous.entries];
  for (const entry of page.entries) {
    if (seen.has(entry.ticket.ticket)) continue;
    if (entries.length >= inboxEntriesMax) break;
    seen.add(entry.ticket.ticket);
    entries.push(entry);
  }
  return {
    entries,
    count: page.count,
    nextCursor: page.nextCursor,
    pagesRead: previous.pagesRead + 1,
    failure: undefined,
  };
}

export function inboxRowsHaveMore(rows: InboxRows): boolean {
  return (
    rows.nextCursor !== undefined &&
    rows.pagesRead < inboxPagesMax &&
    rows.entries.length < inboxEntriesMax
  );
}

type InboxPageRead = (
  cursor: string | undefined,
) => Promise<ApiResult<InboxResponse>>;

export async function inboxRowsRead(
  previous: InboxRows | undefined,
  readPage: InboxPageRead,
): Promise<ApiResult<InboxRows>> {
  const wanted = Math.min(Math.max(previous?.pagesRead ?? 1, 1), inboxPagesMax);
  let rows = inboxRowsEmpty;
  for (let page = 0; page < wanted; page += 1) {
    const answered = await readPage(rows.nextCursor);
    if (answered.outcome !== "Ok") return answered;
    rows = inboxRowsAppend(rows, answered.value);
    if (!inboxRowsHaveMore(rows)) break;
  }
  return { outcome: "Ok", value: rows };
}

export function inboxRowsAfterPage(
  previous: InboxRows,
  answered: ApiResult<InboxResponse>,
): InboxRows {
  return answered.outcome === "Ok"
    ? inboxRowsAppend(previous, answered.value)
    : { ...previous, failure: answered };
}

export function inboxRowsRereads(
  previous: InboxRows | undefined,
  change: ProjectListChange,
): boolean {
  const ticket = Number(change.resource);
  if (
    previous?.entries.some((entry) => entry.ticket.ticket === ticket) === true
  )
    return true;
  const read = ticketResponseSchema.safeParse(change.representation);
  return read.success && inboxPhases.includes(read.data.phase);
}

export function inboxRowsExecutionFold(
  previous: InboxRows | undefined,
  representation: unknown,
): InboxRows | undefined {
  if (previous === undefined) return previous;
  const read = executionSummarySchema.safeParse(representation);
  if (!read.success) return previous;
  const arriving = ticketLatestExecutionSchema.parse(read.data);
  const at = previous.entries.findIndex(
    (entry) => entry.ticket.ticket === read.data.ticket,
  );
  const held = previous.entries[at];
  if (
    held === undefined ||
    !projectTicketExecutionLater(held.ticket.latestExecution, arriving)
  )
    return previous;
  return {
    ...previous,
    entries: previous.entries.with(at, {
      ...held,
      ticket: { ...held.ticket, latestExecution: arriving },
    }),
  };
}

export function inboxList(
  partition: PartitionIdentity,
): ProjectList<InboxRows> {
  const named = projectListRereadNamed<InboxRows>(
    partition,
    "Ticket",
    inboxListName,
    (change, previous) => inboxRowsRereads(previous, change),
  );
  return projectListAlongside(
    projectListAlongsideReread(named, "NativeAction"),
    "Execution",
    (previous, change) =>
      inboxRowsExecutionFold(previous, change.representation),
  );
}

export function inboxEntryPhased(
  entry: InboxEntryResponse,
): ProjectTicket | undefined {
  return inboxPhases.includes(entry.ticket.phase) ? entry.ticket : undefined;
}

export function inboxCountLabel(
  rows: InboxRows | undefined,
): string | undefined {
  if (rows === undefined || rows.count === 0) return undefined;
  return String(rows.count);
}
