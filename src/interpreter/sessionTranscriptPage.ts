import {
  sessionStoreEntries,
  sessionTranscriptBoundaries,
  sessionTranscriptChain,
  sessionTranscriptCompaction,
  sessionTranscriptHeld,
  type SessionStoreEntry,
  type SessionTranscriptBoundary,
} from "./sessionTranscript.ts";
import {
  sessionStorePageBatchesMax,
  sessionTranscriptEntriesMax,
  sessionTranscriptHeldBatchesMax,
} from "../contract/http.ts";
import type { SessionId, SessionStoreStream } from "./agentSession.ts";
import type { SessionStoreBatchRow } from "./sessionPlane.ts";
import type { SessionStoreRead } from "./sessionStore.ts";
import type { Partition } from "./projectStore.ts";

export interface SessionStoreRowsRead {
  batches(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly stream: SessionStoreStream;
    readonly after: number;
    readonly limit: number;
  }): Promise<readonly SessionStoreBatchRow[]>;
}

export interface SessionTranscriptSubject {
  readonly session: SessionId;
  readonly agentReference?: string;
}

export interface SessionTranscriptQuery {
  readonly stream?: SessionStoreStream;
  readonly after: number;
  readonly limit: number;
}

export interface SessionTranscriptPage {
  readonly stream: SessionStoreStream;
  readonly entries: readonly SessionStoreEntry[];
  readonly held?: readonly string[];
  readonly cut?: number;
  readonly compaction?: { readonly boundary: string; readonly at?: string };
  readonly compactions?: readonly SessionTranscriptBoundary[];
  readonly elided: number;
  readonly truncated: boolean;
  readonly nextAfter?: number;
}

export type SessionTranscriptRead =
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Page"; readonly page: SessionTranscriptPage };

export function checkedSessionTranscriptQuery(
  query: SessionTranscriptQuery,
): SessionTranscriptQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > sessionStorePageBatchesMax
  )
    throw new RangeError(
      `session transcript limit must be between 1 and ${String(sessionStorePageBatchesMax)}`,
    );
  if (!Number.isSafeInteger(query.after) || query.after < 0)
    throw new RangeError("session transcript cursor must be a batch number");
  return query;
}

export interface SessionHeldWalk {
  readonly held: ReadonlySet<string>;
  readonly cut?: number;
}

export function sessionHeldWalk(
  batches: readonly { readonly batch: number; readonly content: string }[],
): SessionHeldWalk {
  const read = batches.map((batch) => ({
    batch: batch.batch,
    entries: sessionStoreEntries(batch.content),
  }));
  const stored = read.flatMap((batch) => batch.entries);
  const held = new Set(
    sessionTranscriptHeld(stored).flatMap((entry) =>
      entry.uuid === undefined ? [] : [entry.uuid],
    ),
  );
  const boundary = sessionTranscriptCompaction(stored)?.boundary.uuid;
  const cut =
    boundary === undefined
      ? undefined
      : read.find((batch) =>
          batch.entries.some((entry) => entry.uuid === boundary),
        )?.batch;
  return { held, ...(cut === undefined ? {} : { cut }) };
}

export function sessionHeldWalkAsks(batchesRead: number): number {
  return Math.max(
    0,
    Math.min(
      sessionStorePageBatchesMax,
      sessionTranscriptHeldBatchesMax + 1 - batchesRead,
    ),
  );
}

export function sessionTranscriptPage(input: {
  readonly stream: SessionStoreStream;
  readonly drawn: readonly SessionStoreRead[];
  readonly walk?: SessionHeldWalk;
  readonly nextAfter?: number;
}): SessionTranscriptPage {
  let elided = 0;
  const texts: string[] = [];
  for (const batch of input.drawn) {
    if (batch.read === "Content") texts.push(batch.content);
    else elided += 1;
  }
  const stored = sessionStoreEntries(texts.join("\n"));
  const chain = sessionTranscriptChain(stored);
  const entries = chain.slice(0, sessionTranscriptEntriesMax);
  const compaction = sessionTranscriptCompaction(stored);
  const boundary = compaction?.boundary.uuid;
  const boundaries = sessionTranscriptBoundaries(stored);
  const compactions = boundaries.slice(0, sessionTranscriptEntriesMax);
  const held = input.walk?.held;
  const cut = input.walk?.cut;
  return {
    stream: input.stream,
    entries,
    ...(held === undefined
      ? {}
      : {
          held: entries.flatMap((entry) =>
            entry.uuid !== undefined && held.has(entry.uuid)
              ? [entry.uuid]
              : [],
          ),
        }),
    ...(cut === undefined ? {} : { cut }),
    ...(boundary === undefined
      ? {}
      : {
          compaction: {
            boundary,
            ...(compaction?.boundary.timestamp === undefined
              ? {}
              : { at: compaction.boundary.timestamp }),
          },
        }),
    ...(compactions.length === 0 ? {} : { compactions }),
    elided,
    truncated:
      chain.length > entries.length || boundaries.length > compactions.length,
    ...(input.nextAfter === undefined ? {} : { nextAfter: input.nextAfter }),
  };
}
