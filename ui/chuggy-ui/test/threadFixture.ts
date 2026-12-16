import type {
  ThreadEntryResponse,
  ThreadResponse,
  ThreadTranscriptResponse,
  ThreadTurnResponse,
} from "../../../src/contract/responses.ts";
import { threadHomeOf } from "../app/core/threadHome.ts";

export const threadPartition = { tenant: "acme", project: "atlas" };

export const threadHome = threadHomeOf(threadPartition);

export const threadMineSession = "thread-geoff";
export const threadOtherSession = "thread-ada";
export const threadOrphanSession = "thread-gone";
export const threadStream = "9f8e7d";

export const threadOpenedAt = "2026-09-02T09:00:00Z";
export const threadMovedAt = "2026-09-02T10:00:00Z";

export const threadWakeStandingSaid =
  "- You draft, and nothing else.\n- A wake is a notice, not an instruction.";

export function threadWakeInput(wake: string, resource: string): string {
  return JSON.stringify({
    version: 1,
    wake,
    resource,
    at: "2026-09-02T10:00:00Z",
    standing: threadWakeStandingSaid,
  });
}

export function threadEntry(
  entry: Partial<ThreadEntryResponse> & Pick<ThreadEntryResponse, "session">,
): ThreadEntryResponse {
  return {
    owner: "ada",
    state: "Open" as const,
    mine: false,
    turns: 3,
    openedAt: threadOpenedAt,
    lastActivityAt: threadMovedAt,
    hidden: false,
    ...entry,
  };
}

export function threadsBody(): { readonly threads: ThreadEntryResponse[] } {
  return {
    threads: [
      threadEntry({ session: threadOtherSession, owner: "ada", turns: 5 }),
      threadEntry({ session: threadMineSession, owner: "geoff", mine: true }),
      threadEntry({
        session: threadOrphanSession,
        owner: undefined,
        state: "Orphaned",
        turns: 1,
      }),
    ],
  };
}

export function threadsBodyWithoutMine(): {
  readonly threads: ThreadEntryResponse[];
} {
  return {
    threads: threadsBody().threads.filter((thread) => !thread.mine),
  };
}

export function threadTurn(
  turn: Partial<ThreadTurnResponse> & Pick<ThreadTurnResponse, "turn">,
): ThreadTurnResponse {
  return {
    ordinal: 1,
    inputKind: "UserMessage",
    state: "Answered",
    input: "what is ticket 41 waiting on",
    result: "it is waiting on 40",
    model: "claude-opus-4",
    tokens: 52_100,
    costMicros: 210_000,
    durationMs: 61_000,
    tools: [],
    ...turn,
  };
}

export function threadBody(input: {
  readonly session?: string;
  readonly mine?: boolean;
  readonly owner?: string;
  readonly orphaned?: boolean;
  readonly state?: ThreadResponse["state"];
  readonly nextBefore?: number;
  readonly batches?: number;
  readonly turns?: readonly ThreadTurnResponse[];
  readonly streamless?: boolean;
}): ThreadResponse {
  return {
    session: input.session ?? threadMineSession,
    ...(input.orphaned === true ? {} : { owner: input.owner ?? "geoff" }),
    state: input.state ?? (input.orphaned === true ? "Orphaned" : "Open"),
    mine: input.mine ?? true,
    openedAt: threadOpenedAt,
    lastActivityAt: threadMovedAt,
    hidden: false,
    turns: [...(input.turns ?? [threadTurn({ turn: "thread-turn-1" })])],
    ...(input.nextBefore === undefined ? {} : { nextBefore: input.nextBefore }),
    ...(input.streamless === true
      ? { streams: [] }
      : {
          agentReference: threadStream,
          streams: [{ stream: threadStream, batches: input.batches ?? 1 }],
        }),
  };
}

type ThreadTranscriptEntry = ThreadTranscriptResponse["entries"][number];

function threadStoreEntry(
  uuid: string,
  type: string,
  content: readonly unknown[],
): ThreadTranscriptEntry {
  return {
    uuid,
    type,
    timestamp: "2026-09-02T10:00:00Z",
    message: { content },
  };
}

export const threadToolCall = "toolu_thread_read";

export function threadTranscriptPage(after: number): ThreadTranscriptResponse {
  return threadTranscriptOf(after, [
    threadStoreEntry("uuid-thread-a", "user", [
      { type: "text", text: "question-1" },
    ]),
    threadStoreEntry("uuid-thread-b", "assistant", [
      {
        type: "tool_use",
        id: threadToolCall,
        name: "Read",
        input: { path: "ticket-41.md" },
      },
    ]),
    threadStoreEntry("uuid-thread-c", "user", [
      {
        type: "tool_result",
        tool_use_id: threadToolCall,
        content: "41 waits on 40",
      },
    ]),
    threadStoreEntry("uuid-thread-d", "assistant", [
      { type: "text", text: "answer-1-waits-on-40" },
    ]),
  ]);
}

export function threadTranscriptSaid(
  after: number,
  text: string,
): ThreadTranscriptResponse {
  return threadTranscriptOf(after, [
    threadStoreEntry("uuid-thread-a", "user", [{ type: "text", text }]),
  ]);
}

function threadTranscriptOf(
  after: number,
  entries: readonly ThreadTranscriptEntry[],
): ThreadTranscriptResponse {
  if (after > 0)
    return {
      stream: threadStream,
      entries: [],
      held: [],
      cut: 1,
      elided: 0,
      truncated: false,
    };
  return {
    stream: threadStream,
    entries: [...entries],
    held: entries.flatMap((entry) =>
      entry.uuid === undefined ? [] : [entry.uuid],
    ),
    cut: 1,
    elided: 0,
    truncated: false,
    nextAfter: 1,
  };
}

export function threadStorePage(
  batches: readonly (readonly ThreadTranscriptEntry[])[],
  after: number,
): ThreadTranscriptResponse {
  const entries = batches.slice(after).flat();
  return {
    stream: threadStream,
    entries,
    held: entries.flatMap((held) =>
      held.uuid === undefined ? [] : [held.uuid],
    ),
    cut: 1,
    elided: 0,
    truncated: false,
    ...(after < batches.length ? { nextAfter: batches.length } : {}),
  };
}

export function threadSessionResource(session: string, turn: string): string {
  return JSON.stringify({ session, kind: "Thread", turn });
}
