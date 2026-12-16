import type {
  InboxEntryResponse,
  InboxResponse,
  ProjectNativeActionResponse,
  ProjectTicket,
} from "../../../src/contract/responses.ts";
import { screen } from "@testing-library/react";

import { answer } from "./screenHarness.tsx";

export interface InboxEntryNamed {
  readonly actions?: readonly ProjectNativeActionResponse[];
}

export function inboxEntry(
  ticket: ProjectTicket,
  named: InboxEntryNamed = {},
): InboxEntryResponse {
  return {
    ticket,
    actions: [...(named.actions ?? [])],
  };
}

export function inboxBody(
  entries: readonly InboxEntryResponse[],
  more?: { readonly count: number; readonly nextCursor: string },
): InboxResponse {
  return {
    entries: [...entries],
    count: more?.count ?? entries.length,
    more: more !== undefined,
    ...(more === undefined ? {} : { nextCursor: more.nextCursor }),
  };
}

export function inboxAsked(url: string): boolean {
  return /\/inbox(\?|$)/u.test(url);
}

export function inboxAnswered(
  url: string,
  entries: readonly InboxEntryResponse[],
): Response | undefined {
  return inboxAsked(url) ? answer(inboxBody(entries)) : undefined;
}

export function inboxItemOf(ticket: number): HTMLElement {
  const found = screen
    .getByText(new RegExp(`^#${String(ticket)}(\\s|$)`, "u"))
    .closest("li");
  if (found === null) throw new Error(`no item for ticket ${String(ticket)}`);
  return found;
}
