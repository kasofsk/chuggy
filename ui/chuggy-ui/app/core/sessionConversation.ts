import type { ThreadTurnResponse } from "../../../../src/contract/responses.ts";
import {
  conversationBlocksOf,
  conversationMessageFiller,
  conversationMessageInterruption,
} from "./conversation.ts";
import type {
  ConversationEntry,
  ConversationItem,
  ConversationMarker,
  ConversationTurn,
} from "./conversation.ts";
import type {
  SessionTranscriptEntry,
  SessionTranscriptHeld,
} from "./sessionTranscript.ts";
import { runCountLabel } from "./runTotals.ts";

export interface SessionConversationRead {
  readonly held: SessionTranscriptHeld;
  readonly stream: string | undefined;
  readonly listed: boolean;
  readonly turned: boolean;
}

function sessionConversationShortfall(
  held: SessionTranscriptHeld,
): ConversationMarker | undefined {
  if (held.unreached) return { marker: "Unreached" };
  return held.truncated ? { marker: "Truncated" } : undefined;
}

function sessionConversationElision(count: number): ConversationMarker {
  return {
    marker: "Capped",
    sentence: {
      id: "conversation-marker-elided-batches",
      args: { count: runCountLabel(count) },
    },
  };
}

function sessionConversationMarkers(
  read: SessionConversationRead,
): readonly ConversationMarker[] {
  if (read.stream === undefined)
    return read.turned ? [{ marker: "NoStore" }] : [];
  const held = read.held;
  const shortfall = sessionConversationShortfall(held);
  const shortfalls: readonly ConversationMarker[] = [
    ...(held.failure === undefined
      ? []
      : [{ marker: "Failure", failure: held.failure } as const]),
    ...(shortfall === undefined ? [] : [shortfall]),
    ...(held.elided === 0 ? [] : [sessionConversationElision(held.elided)]),
    ...(held.entriesDropped === 0
      ? []
      : [{ marker: "Dropped", count: held.entriesDropped } as const]),
  ];
  return read.listed ? shortfalls : [...shortfalls, { marker: "Unlisted" }];
}

function sessionConversationMessage(message: unknown): string | undefined {
  if (typeof message !== "object" || message === null) return undefined;
  const id = (message as Record<string, unknown>)["id"];
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

function sessionConversationEntry(
  entry: SessionTranscriptEntry,
  at: number,
): ConversationEntry {
  const message = sessionConversationMessage(entry.message);
  return {
    id: entry.uuid ?? `entry-${String(at)}`,
    role: entry.type === "user" ? "User" : "Assistant",
    ...(entry.timestamp === undefined ? {} : { at: entry.timestamp }),
    ...(message === undefined ? {} : { message }),
    blocks: conversationBlocksOf(entry.message),
  };
}

function sessionConversationUnsaid(entry: SessionTranscriptEntry): boolean {
  return entry.type === "user"
    ? conversationMessageInterruption(entry.message)
    : conversationMessageFiller(entry.message);
}

export function sessionConversationItems(
  read: SessionConversationRead,
): readonly ConversationItem[] {
  const compaction = read.held.compaction;
  const seam: ConversationMarker = {
    marker: "Compaction",
    ...(compaction?.at === undefined ? {} : { at: compaction.at }),
  };
  const said: ConversationItem[] = sessionConversationMarkers(read).map(
    (marker) => ({ item: "Marker", marker }),
  );
  read.held.entries.forEach((entry, at) => {
    if (entry.uuid !== undefined && entry.uuid === compaction?.boundary)
      said.push({ item: "Marker", marker: seam });
    if (sessionConversationUnsaid(entry)) return;
    said.push({ item: "Entry", entry: sessionConversationEntry(entry, at) });
  });
  return said;
}

export function sessionConversationTurns(
  turns: readonly ThreadTurnResponse[],
): readonly ConversationTurn[] {
  return turns.map((turn) => ({
    turn: turn.turn,
    ordinal: turn.ordinal,
    inputKind: turn.inputKind,
    input: turn.input,
    state: turn.state,
    ...(turn.failure === undefined ? {} : { failure: turn.failure }),
    ...(turn.result === undefined ? {} : { result: turn.result }),
    ...(turn.tokens === undefined ? {} : { tokens: turn.tokens }),
    ...(turn.costMicros === undefined ? {} : { costMicros: turn.costMicros }),
    ...(turn.durationMs === undefined ? {} : { durationMs: turn.durationMs }),
  }));
}
