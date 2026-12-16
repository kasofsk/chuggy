import { sessionChangeResourceSchema } from "../../../../src/contract/events.ts";
import type { SessionChangeResource } from "../../../../src/contract/events.ts";
import { sessionStorePageBatchesMax } from "../../../../src/contract/http.ts";
import type {
  SessionStoreStreamResponse,
  SessionTranscriptResponse,
} from "../../../../src/contract/responses.ts";
import type { ApiFailure } from "./apiRequest.ts";

export const sessionTranscriptEntriesHeldMax = 4096;

export type SessionTranscriptEntry =
  SessionTranscriptResponse["entries"][number];

export type SessionTranscriptCompaction =
  SessionTranscriptResponse["compaction"];

export type SessionTranscriptCut = NonNullable<
  SessionTranscriptResponse["compactions"]
>[number];

export interface SessionTranscriptFold {
  readonly entries: readonly SessionTranscriptEntry[];
  readonly holding: readonly string[];
  readonly compaction: SessionTranscriptCompaction;
  readonly compactions: readonly SessionTranscriptCut[];
  readonly cut: number | undefined;
  readonly elided: number;
  readonly truncated: boolean;
  readonly holdingUnknown: boolean;
  readonly entriesDropped: number;
  readonly readTo: number | undefined;
  readonly stalledAt: number | undefined;
  readonly more: boolean;
}

export const sessionTranscriptFoldEmpty: SessionTranscriptFold = {
  entries: [],
  holding: [],
  compaction: undefined,
  compactions: [],
  cut: undefined,
  elided: 0,
  truncated: false,
  holdingUnknown: false,
  entriesDropped: 0,
  readTo: undefined,
  stalledAt: undefined,
  more: false,
};

export interface SessionTranscriptPane {
  readonly stream: string | undefined;
  readonly fold: SessionTranscriptFold;
  readonly kept: SessionTranscriptFold | undefined;
  readonly failure: ApiFailure | undefined;
}

export const sessionTranscriptPaneEmpty: SessionTranscriptPane = {
  stream: undefined,
  fold: sessionTranscriptFoldEmpty,
  kept: undefined,
  failure: undefined,
};

export interface SessionTranscriptHeld extends SessionTranscriptFold {
  readonly stream: string | undefined;
  readonly failure: ApiFailure | undefined;
  readonly unreached: boolean;
}

export function sessionTranscriptNextAfter(
  pane: SessionTranscriptPane,
  highWaterBatch: number,
): number | undefined {
  return sessionTranscriptFoldNextAfter(pane.fold, highWaterBatch);
}

function sessionTranscriptFoldNextAfter(
  fold: SessionTranscriptFold,
  highWaterBatch: number,
): number | undefined {
  if (fold.readTo === undefined) return highWaterBatch > 0 ? 0 : undefined;
  if (fold.stalledAt !== undefined && highWaterBatch <= fold.stalledAt)
    return undefined;
  return highWaterBatch > fold.readTo ? fold.readTo : undefined;
}

export function sessionTranscriptReached(
  fold: SessionTranscriptFold,
  highWaterBatch: number,
): boolean {
  return sessionTranscriptFoldNextAfter(fold, highWaterBatch) === undefined;
}

export const sessionTranscriptReadsInFlightMax = 16;

export function sessionTranscriptCursorsFrom(
  after: number,
  highWaterBatch: number,
): readonly number[] {
  const cursors: number[] = [];
  for (
    let cursor = after;
    cursor < highWaterBatch &&
    cursors.length < sessionTranscriptReadsInFlightMax;
    cursor += sessionStorePageBatchesMax
  )
    cursors.push(cursor);
  return cursors;
}

function sessionTranscriptMore(
  page: SessionTranscriptResponse,
  asked: number,
  highWaterBatch: number,
): boolean {
  return (
    page.nextAfter !== undefined &&
    page.entries.length > 0 &&
    page.nextAfter > asked &&
    page.nextAfter < highWaterBatch
  );
}

function sessionTranscriptEntriesMerged(
  held: readonly SessionTranscriptEntry[],
  arriving: readonly SessionTranscriptEntry[],
): readonly SessionTranscriptEntry[] {
  const seen = new Set(
    held.flatMap((entry) => (entry.uuid === undefined ? [] : [entry.uuid])),
  );
  const merged = [...held];
  for (const entry of arriving) {
    if (entry.uuid !== undefined && seen.has(entry.uuid)) continue;
    if (entry.uuid !== undefined) seen.add(entry.uuid);
    merged.push(entry);
  }
  return merged;
}

function sessionTranscriptCursor(
  page: SessionTranscriptResponse,
  highWaterBatch: number,
  asked: number,
): { readonly readTo: number; readonly stalledAt: number | undefined } {
  if (page.nextAfter === undefined)
    return { readTo: highWaterBatch, stalledAt: undefined };
  if (page.nextAfter > asked)
    return { readTo: page.nextAfter, stalledAt: undefined };
  return { readTo: asked, stalledAt: highWaterBatch };
}

function sessionTranscriptCutMoved(
  fold: SessionTranscriptFold,
  page: SessionTranscriptResponse,
): boolean {
  if (page.held === undefined) return false;
  return fold.readTo !== undefined && page.cut !== fold.cut;
}

function sessionTranscriptCutsMerged(
  held: readonly SessionTranscriptCut[],
  arriving: readonly SessionTranscriptCut[],
): readonly SessionTranscriptCut[] {
  const seen = new Set(held.map((cut) => cut.boundary));
  const merged = [...held];
  for (const cut of arriving) {
    if (seen.has(cut.boundary)) continue;
    seen.add(cut.boundary);
    merged.push(cut);
  }
  return merged.slice(-sessionTranscriptEntriesHeldMax);
}

function sessionTranscriptHoldingPruned(
  holding: Iterable<string>,
  entries: readonly SessionTranscriptEntry[],
): readonly string[] {
  const present = new Set(
    entries.flatMap((entry) => (entry.uuid === undefined ? [] : [entry.uuid])),
  );
  return [...new Set(holding)].filter((uuid) => present.has(uuid));
}

function sessionTranscriptGathered(
  fold: SessionTranscriptFold,
  page: SessionTranscriptResponse,
  highWaterBatch: number,
  asked: number,
): SessionTranscriptFold {
  const cursor = sessionTranscriptCursor(page, highWaterBatch, asked);
  const merged = sessionTranscriptEntriesMerged(fold.entries, page.entries);
  const kept = merged.slice(-sessionTranscriptEntriesHeldMax);
  return {
    entries: kept,
    holding: sessionTranscriptHoldingPruned(
      [...fold.holding, ...(page.held ?? [])],
      kept,
    ),
    cut: page.held === undefined ? fold.cut : page.cut,
    compaction: page.compaction ?? fold.compaction,
    compactions: sessionTranscriptCutsMerged(
      fold.compactions,
      page.compactions ?? [],
    ),
    elided: fold.elided + page.elided,
    truncated: fold.truncated || page.truncated,
    holdingUnknown: fold.holdingUnknown || page.held === undefined,
    entriesDropped: fold.entriesDropped + (merged.length - kept.length),
    readTo: cursor.readTo,
    stalledAt: cursor.stalledAt,
    more: sessionTranscriptMore(page, asked, highWaterBatch),
  };
}

export type SessionTranscriptEvent =
  | {
      readonly event: "Page";
      readonly page: SessionTranscriptResponse;
      readonly highWaterBatch: number;
      readonly after: number;
    }
  | { readonly event: "Failure"; readonly failure: ApiFailure }
  | { readonly event: "StreamChange"; readonly stream: string | undefined };

function sessionTranscriptReset(
  pane: SessionTranscriptPane,
  page: SessionTranscriptResponse,
): SessionTranscriptPane {
  return {
    stream: page.stream,
    fold: { ...sessionTranscriptFoldEmpty, cut: page.cut },
    kept: pane.fold.entries.length > 0 ? pane.fold : pane.kept,
    failure: undefined,
  };
}

function sessionTranscriptPassed(
  fold: SessionTranscriptFold,
  after: number,
): boolean {
  return fold.readTo !== undefined && after < fold.readTo;
}

function sessionTranscriptPaged(
  pane: SessionTranscriptPane,
  page: SessionTranscriptResponse,
  highWaterBatch: number,
  after: number,
): SessionTranscriptPane {
  if (sessionTranscriptCutMoved(pane.fold, page))
    return sessionTranscriptReset(pane, page);
  if (sessionTranscriptPassed(pane.fold, after)) return pane;
  const fold = sessionTranscriptGathered(
    pane.fold,
    page,
    highWaterBatch,
    after,
  );
  return {
    stream: page.stream,
    fold,
    kept: fold.entries.length > 0 ? undefined : pane.kept,
    failure: undefined,
  };
}

export function sessionTranscriptStep(
  pane: SessionTranscriptPane,
  event: SessionTranscriptEvent,
): SessionTranscriptPane {
  switch (event.event) {
    case "Page":
      return sessionTranscriptPaged(
        pane,
        event.page,
        event.highWaterBatch,
        event.after,
      );
    case "Failure":
      return { ...pane, failure: event.failure };
    case "StreamChange":
      return { ...sessionTranscriptPaneEmpty, stream: event.stream };
  }
}

function sessionTranscriptUnreached(fold: SessionTranscriptFold): boolean {
  return fold.more || fold.stalledAt !== undefined;
}

export function sessionTranscriptDrawn(
  pane: SessionTranscriptPane,
): SessionTranscriptHeld {
  const kept = pane.kept;
  if (kept === undefined)
    return {
      ...pane.fold,
      unreached: sessionTranscriptUnreached(pane.fold),
      stream: pane.stream,
      failure: pane.failure,
    };
  return {
    ...kept,
    holding: [],
    holdingUnknown: true,
    unreached: true,
    cut: pane.fold.cut,
    stream: pane.stream,
    failure: pane.failure,
  };
}

export interface SessionStreams {
  readonly agentReference?: string | undefined;
  readonly streams: readonly SessionStoreStreamResponse[];
}

export function sessionStreamBatches(session: SessionStreams): number {
  const named = session.agentReference;
  if (named === undefined) return 0;
  return session.streams.find((held) => held.stream === named)?.batches ?? 0;
}

export function sessionStreamListed(session: SessionStreams): boolean {
  const named = session.agentReference;
  if (named === undefined) return false;
  return session.streams.some((held) => held.stream === named);
}

export function sessionStreamReplaced(session: SessionStreams): boolean {
  const named = session.agentReference;
  if (named === undefined) return false;
  return session.streams.some(
    (held) => held.stream !== named && !held.stream.startsWith(`${named}/`),
  );
}

function sessionChangeNamed(
  resource: string,
): SessionChangeResource | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(resource);
  } catch {
    return undefined;
  }
  const read = sessionChangeResourceSchema.safeParse(parsed);
  return read.success ? read.data : undefined;
}

export function sessionChangeSessionNamed(
  resource: string,
): string | undefined {
  return sessionChangeNamed(resource)?.session;
}
