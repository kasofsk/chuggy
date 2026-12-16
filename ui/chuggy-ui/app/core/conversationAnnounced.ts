import {
  conversationExchangeBegun,
  conversationExchangeNamed,
  conversationExchangeParts,
  conversationExchangeQuiet,
  conversationFailureLabel,
  conversationWorkLabel,
} from "./conversation.ts";
import type { ConversationExchange } from "./conversation.ts";
import type { CopyOrData } from "./copy.ts";
import { conversationStandingArm } from "./tones.ts";

export type ConversationAnnouncement = readonly CopyOrData[];

function conversationAnnouncedReplying(
  exchange: ConversationExchange | undefined,
): boolean {
  if (exchange === undefined) return false;
  const standing = exchange.standing.standing;
  if (standing !== "Running" && standing !== "Open") return false;
  return (
    conversationExchangeBegun(exchange) && !conversationExchangeQuiet(exchange)
  );
}

function conversationAnnouncedSettled(
  exchange: ConversationExchange | undefined,
): boolean {
  if (exchange === undefined) return false;
  const standing = exchange.standing.standing;
  return (
    standing !== "Running" && standing !== "Open" && standing !== "Markers"
  );
}

function conversationAnnouncedWhole(
  exchange: ConversationExchange,
): ConversationAnnouncement {
  const standing = exchange.standing;
  if (standing.standing === "Markers") return [];
  const lines: CopyOrData[] = conversationExchangeParts(exchange).map((part) =>
    part.part === "Text" ? part.text : conversationWorkLabel(part.steps),
  );
  if (standing.standing === "Failed" && standing.failure !== undefined)
    lines.push(conversationFailureLabel(standing.failure));
  else if (standing.standing !== "Answered" || lines.length === 0)
    lines.push(
      conversationStandingArm(standing, conversationExchangeBegun(exchange))
        .word,
    );
  return lines;
}

function conversationAnnouncedExchange(
  before: ConversationExchange | undefined,
  exchange: ConversationExchange,
): ConversationAnnouncement {
  if (conversationAnnouncedSettled(before)) return [];
  if (conversationAnnouncedSettled(exchange))
    return conversationAnnouncedWhole(exchange);
  if (
    conversationAnnouncedReplying(exchange) &&
    !conversationAnnouncedReplying(before)
  )
    return [{ id: "conversation-announced-replying" }];
  return [];
}

export function conversationAnnounced(
  previous: readonly ConversationExchange[] | undefined,
  next: readonly ConversationExchange[],
): ConversationAnnouncement | undefined {
  if (previous === undefined || previous.length === 0) return undefined;
  const held = new Map(
    previous.map((exchange) => [conversationExchangeNamed(exchange), exchange]),
  );
  const newestHeld = next.findLastIndex((exchange) =>
    held.has(conversationExchangeNamed(exchange)),
  );
  if (newestHeld === -1) return undefined;
  const lines = next.flatMap((exchange, index) => {
    const before = held.get(conversationExchangeNamed(exchange));
    if (before === undefined && index < newestHeld) return [];
    return conversationAnnouncedExchange(before, exchange);
  });
  return lines.length === 0 ? undefined : lines;
}
