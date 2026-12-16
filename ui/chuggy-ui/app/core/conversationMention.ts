import type { TicketResponse } from "../../../../src/contract/responses.ts";
import {
  ticketReferenceSerialize,
  ticketReferenceSplit,
} from "../../../../src/contract/ticketReference.ts";
import { phaseLabel } from "./codeLabels.ts";
import type { CopyText } from "./copy.ts";

export const conversationMentionKind = "ticket";

export interface ConversationMentionItem {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly description: string | undefined;
}

function conversationMentionLabel(ticket: number): string {
  return `#${String(ticket)}`;
}

export function conversationMentionItem(
  ticket: TicketResponse,
  text: CopyText,
): ConversationMentionItem {
  return {
    id: String(ticket.ticket),
    type: conversationMentionKind,
    label: conversationMentionLabel(ticket.ticket),
    description: ticket.title ?? text(phaseLabel(ticket.phase)),
  };
}

export function conversationMentionQuery(typed: string): string {
  const trimmed = typed.trimStart();
  const lowered = trimmed.toLowerCase();
  if (!lowered.startsWith(conversationMentionKind))
    return conversationMentionKind.startsWith(lowered) ? "" : trimmed;
  return trimmed.slice(conversationMentionKind.length).trim();
}

export function conversationMentionMatches(
  item: ConversationMentionItem,
  query: string,
): boolean {
  if (query === "") return true;
  const lowered = query.toLowerCase();
  if (item.id.startsWith(lowered)) return true;
  const written = `${item.label} ${item.description ?? ""}`.toLowerCase();
  return lowered
    .split(/\s+/u)
    .filter((term) => term !== "")
    .every((term) => written.includes(term));
}

export function conversationMentionFiltered(
  items: readonly ConversationMentionItem[],
  query: string,
): readonly ConversationMentionItem[] {
  return items.filter((item) => conversationMentionMatches(item, query));
}

export const conversationMentionQueryCharsMax = 64;

export interface ConversationMentionMatch {
  readonly query: string;
  readonly offset: number;
  readonly endOffset: number;
}

export function conversationMentionMatch(
  text: string,
  triggerChar: string,
  cursorPosition: number,
): ConversationMentionMatch | null {
  if (text.startsWith(triggerChar, cursorPosition)) return null;
  const before = text.slice(0, cursorPosition);
  for (let at = before.length - triggerChar.length; at >= 0; at -= 1) {
    const query = before.slice(at + triggerChar.length);
    if (query.length > conversationMentionQueryCharsMax) return null;
    if (query.includes("\n")) return null;
    if (!before.startsWith(triggerChar, at)) continue;
    const leading = at === 0 ? undefined : before[at - 1];
    if (leading !== undefined && !/\s/u.test(leading)) continue;
    return { query, offset: at, endOffset: cursorPosition };
  }
  return null;
}

export const conversationMentionFormatter = {
  serialize(item: { readonly id: string }): string {
    return ticketReferenceSerialize(Number(item.id));
  },
  parse(text: string) {
    return ticketReferenceSplit(text).map((segment) =>
      segment.kind === "Text"
        ? ({ kind: "text", text: segment.text } as const)
        : ({
            kind: "mention",
            type: conversationMentionKind,
            label: conversationMentionLabel(segment.ticket),
            id: String(segment.ticket),
          } as const),
    );
  },
};
