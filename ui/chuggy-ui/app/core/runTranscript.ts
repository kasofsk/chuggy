import { runTranscriptPageBatchesMax } from "../../../../src/contract/http.ts";
import type {
  ExecutionResponse,
  RunTranscriptResponse,
} from "../../../../src/contract/responses.ts";
import type { AttemptState } from "../../../../src/contract/rosters.ts";

import type {
  ConversationExchange,
  ConversationItem,
  ConversationStanding,
} from "./conversation.ts";
import {
  conversationBlocksOf,
  conversationMessageFiller,
  conversationMessageInterruption,
} from "./conversation.ts";
import type { ApiFailure } from "./apiRequest.ts";
import type { CopyText } from "./copy.ts";

export const runTranscriptCapacityBatches = 16;

export const runTranscriptCapacityBatchesMax = 64;

export const runTranscriptStepsMax = 500;

export const runTranscriptReadsMax = 8;

const runTranscriptEventDepthMax = 8;

const runTranscriptElisionsMax = 32;

const transcriptTruncatedType = "chuggy_transcript_truncated";
const turnsTruncatedType = "chuggy_turns_truncated";
const truncationMarkerKey = "chuggy_truncated";

export type RunTranscriptBatch = RunTranscriptResponse["batches"][number];

type RunTranscriptAttempt = ExecutionResponse["attempts"][number];
type RunTranscriptRun = NonNullable<RunTranscriptAttempt["run"]>;

export type RunTranscriptAttempted = RunTranscriptAttempt & {
  readonly run: RunTranscriptRun & {
    readonly transcript: NonNullable<RunTranscriptRun["transcript"]>;
  };
};

function runTranscriptRecorded(
  attempt: RunTranscriptAttempt,
): attempt is RunTranscriptAttempted {
  return attempt.run?.transcript !== undefined;
}

export function runTranscriptAttempt(
  execution: ExecutionResponse,
): RunTranscriptAttempted | undefined {
  return execution.attempts
    .filter(runTranscriptRecorded)
    .sort((left, right) => left.number - right.number)
    .at(-1);
}

export type RunTranscriptBatchRead = RunTranscriptBatch["read"];

export interface RunTranscriptHeld {
  readonly batches: readonly RunTranscriptBatch[];
  readonly observedAt: string | undefined;
  readonly complete: boolean;
  readonly failure: ApiFailure | undefined;
  readonly capacity: number;
}

export const runTranscriptHeldEmpty: RunTranscriptHeld = {
  batches: [],
  observedAt: undefined,
  complete: false,
  failure: undefined,
  capacity: runTranscriptCapacityBatches,
};

export function runTranscriptHighestBatch(held: RunTranscriptHeld): number {
  return held.batches.reduce(
    (highest, batch) => Math.max(highest, batch.batch),
    0,
  );
}

export function runTranscriptBatchesBefore(held: RunTranscriptHeld): number {
  const lowest = held.batches[0]?.batch;
  return lowest === undefined ? 0 : lowest - 1;
}

export function runTranscriptNextAfter(
  held: RunTranscriptHeld,
  highWaterBatch: number,
): number | undefined {
  const highest = runTranscriptHighestBatch(held);
  if (highWaterBatch <= highest) return undefined;
  return held.batches.length === 0
    ? Math.max(highWaterBatch - held.capacity, 0)
    : highest;
}

const runTranscriptBatchDrawn = new WeakMap<RunTranscriptBatch, boolean>();

export function runTranscriptBatchDraws(
  batch: RunTranscriptBatch,
  text: CopyText,
): boolean {
  const known = runTranscriptBatchDrawn.get(batch);
  if (known !== undefined) return known;
  const draws = runTranscriptLines(batch).some(
    (held) =>
      held.line === undefined ||
      runTranscriptStep(0, held.line, text).length > 0,
  );
  runTranscriptBatchDrawn.set(batch, draws);
  return draws;
}

function runTranscriptKept(
  ordered: readonly RunTranscriptBatch[],
  capacity: number,
  text: CopyText,
): readonly RunTranscriptBatch[] {
  let from = 0;
  let drawing = 0;
  for (let at = ordered.length - 1; at >= 0; at -= 1) {
    const batch = ordered[at];
    if (batch === undefined || !runTranscriptBatchDraws(batch, text)) continue;
    drawing += 1;
    if (drawing === capacity) {
      from = at;
      break;
    }
  }
  const span = ordered.slice(from);
  return span.filter(
    (batch, at) =>
      at === 0 ||
      at === span.length - 1 ||
      runTranscriptBatchDraws(batch, text),
  );
}

export function runTranscriptMerged(
  held: RunTranscriptHeld,
  page: RunTranscriptResponse,
  text: CopyText,
): RunTranscriptHeld {
  const byBatch = new Map<number, RunTranscriptBatch>();
  for (const batch of held.batches) byBatch.set(batch.batch, batch);
  for (const batch of page.batches) byBatch.set(batch.batch, batch);
  const ordered = [...byBatch.values()].sort((left, right) =>
    left.batch === right.batch ? 0 : left.batch - right.batch,
  );
  return {
    batches: runTranscriptKept(ordered, held.capacity, text),
    observedAt: page.observedAt,
    complete: page.complete,
    failure: undefined,
    capacity: held.capacity,
  };
}

export function runTranscriptQuietAfter(
  held: RunTranscriptHeld,
  text: CopyText,
): number | undefined {
  if (held.batches.length === 0) return undefined;
  if (held.batches.some((batch) => runTranscriptBatchDraws(batch, text)))
    return undefined;
  const before = runTranscriptBatchesBefore(held);
  return before === 0
    ? undefined
    : Math.max(before - runTranscriptPageBatchesMax, 0);
}

export function runTranscriptEarlierMerged(
  held: RunTranscriptHeld,
  page: RunTranscriptResponse,
  text: CopyText,
): RunTranscriptHeld {
  const capacity = Math.min(
    held.capacity + runTranscriptPageBatchesMax,
    runTranscriptCapacityBatchesMax,
  );
  return runTranscriptMerged({ ...held, capacity }, page, text);
}

export function runTranscriptFailed(
  held: RunTranscriptHeld,
  failure: ApiFailure,
): RunTranscriptHeld {
  return { ...held, failure };
}

function elisionBytes(node: unknown, found: number[], depth: number): void {
  if (depth > runTranscriptEventDepthMax) return;
  if (node === null || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const marker = record[truncationMarkerKey];
  if (marker !== null && typeof marker === "object") {
    const bytes = (marker as Record<string, unknown>)["bytes"];
    if (found.length < runTranscriptElisionsMax)
      found.push(typeof bytes === "number" ? bytes : 0);
  }
  for (const value of Object.values(record)) {
    if (found.length >= runTranscriptElisionsMax) return;
    elisionBytes(value, found, depth + 1);
  }
}

function cappedSentence(
  type: string,
  event: Record<string, unknown>,
  text: CopyText,
): string {
  const batches = event["batches"];
  const turns = event["turns"];
  if (type === transcriptTruncatedType)
    return text({
      id: "ticket-transcript-capped-batches",
      args: { batches: typeof batches === "number" ? batches : 0 },
    });
  return text({
    id: "ticket-transcript-capped-turns",
    args: { turns: typeof turns === "number" ? turns : 0 },
  });
}

function runTranscriptElisionItems(
  event: Record<string, unknown>,
): readonly ConversationItem[] {
  const elided: number[] = [];
  elisionBytes(event, elided, 0);
  return elided.map((bytes) => ({
    item: "Marker",
    marker: { marker: "Elision", bytes },
  }));
}

function runTranscriptEntryId(ordinal: number, message: unknown): string {
  const record =
    typeof message === "object" && message !== null
      ? (message as Record<string, unknown>)
      : undefined;
  const id = record?.["id"];
  return typeof id === "string" && id.length > 0 ? id : String(ordinal);
}

export function runTranscriptStep(
  ordinal: number,
  line: string,
  text: CopyText,
): readonly ConversationItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return [{ item: "Marker", marker: { marker: "Unreadable" } }];
  }
  if (parsed === null || typeof parsed !== "object")
    return [{ item: "Marker", marker: { marker: "Unreadable" } }];
  const event = parsed as Record<string, unknown>;
  const type = event["type"];
  if (typeof type !== "string")
    return [{ item: "Marker", marker: { marker: "Unreadable" } }];
  if (type === transcriptTruncatedType || type === turnsTruncatedType)
    return [
      {
        item: "Marker",
        marker: {
          marker: "Capped",
          sentence: cappedSentence(type, event, text),
        },
      },
    ];
  const elisions = runTranscriptElisionItems(event);
  if (type !== "assistant" && type !== "user") return elisions;
  const unsaid =
    type === "user"
      ? conversationMessageInterruption(event["message"])
      : conversationMessageFiller(event["message"]);
  if (unsaid) return elisions;
  return [
    ...elisions,
    {
      item: "Entry",
      entry: {
        id: runTranscriptEntryId(ordinal, event["message"]),
        role: type === "assistant" ? "Assistant" : "User",
        blocks: conversationBlocksOf(event["message"]),
      },
    },
  ];
}

export interface RunTranscriptEarlier {
  readonly batches: number;
  readonly after: number;
}

export interface RunTranscriptReading {
  readonly items: readonly ConversationItem[];
  readonly stepsBefore: number;
  readonly batchesBefore: number;
  readonly earlier: RunTranscriptEarlier | undefined;
}

interface RunTranscriptLine {
  readonly batch: number;
  readonly recordedAt: string;
  readonly read: RunTranscriptBatchRead;
  readonly line: string | undefined;
}

export function runTranscriptGapSentence(
  batch: number,
  read: RunTranscriptBatchRead,
  text: CopyText,
): string {
  switch (read) {
    case "Content":
      return text({ id: "ticket-transcript-gap-content", args: { batch } });
    case "Missing":
      return text({ id: "ticket-transcript-gap-missing", args: { batch } });
    case "Corrupt":
      return text({ id: "ticket-transcript-gap-corrupt", args: { batch } });
  }
}

function runTranscriptLines(
  batch: RunTranscriptBatch,
): readonly RunTranscriptLine[] {
  const at = { batch: batch.batch, recordedAt: batch.recordedAt };
  const drawn =
    batch.read === "Content"
      ? batch.content.split("\n").filter((line) => line.trim().length > 0)
      : [];
  return drawn.length === 0
    ? [{ ...at, read: batch.read, line: undefined }]
    : drawn.map((line) => ({ ...at, read: batch.read, line }));
}

function runTranscriptLineItems(
  ordinal: number,
  held: RunTranscriptLine,
  text: CopyText,
): readonly ConversationItem[] {
  if (held.line === undefined)
    return [
      {
        item: "Marker",
        marker: {
          marker: "Capped",
          sentence: runTranscriptGapSentence(held.batch, held.read, text),
        },
      },
    ];
  return runTranscriptStep(ordinal, held.line, text).map((item) =>
    item.item === "Entry"
      ? { ...item, entry: { ...item.entry, at: held.recordedAt } }
      : item,
  );
}

function runTranscriptEarlierOf(
  held: RunTranscriptHeld,
  batchesBefore: number,
  stepsBefore: number,
): RunTranscriptEarlier | undefined {
  if (batchesBefore === 0 || stepsBefore > 0) return undefined;
  if (held.capacity >= runTranscriptCapacityBatchesMax) return undefined;
  return {
    batches: batchesBefore,
    after: Math.max(batchesBefore - runTranscriptPageBatchesMax, 0),
  };
}

export function runTranscriptRead(
  held: RunTranscriptHeld,
  text: CopyText,
): RunTranscriptReading {
  const lines = held.batches.flatMap(runTranscriptLines);
  const from = Math.max(lines.length - runTranscriptStepsMax, 0);
  const batchesBefore = runTranscriptBatchesBefore(held);
  const earlier = runTranscriptEarlierOf(held, batchesBefore, from);
  const leading: ConversationItem[] = [];
  if (from > 0)
    leading.push({
      item: "Marker",
      marker: { marker: "Dropped", count: from },
    });
  if (batchesBefore > 0 && earlier === undefined)
    leading.push({
      item: "Marker",
      marker: {
        marker: "Capped",
        sentence: text({ id: "ticket-transcript-earlier-not-held" }),
      },
    });
  const items = lines
    .slice(from)
    .flatMap((line, at) => runTranscriptLineItems(from + at + 1, line, text));
  return {
    items: [...leading, ...items],
    stepsBefore: from,
    batchesBefore,
    earlier,
  };
}

function runTranscriptEndedStanding(
  state: AttemptState,
): ConversationStanding | undefined {
  switch (state) {
    case "Placing":
    case "Running":
      return undefined;
    case "Reported":
    case "Carried":
      return { standing: "Answered" };
    case "Lost":
    case "Withdrawn":
    case "Superseded":
      return { standing: "Failed" };
  }
}

export function runTranscriptEnded(
  exchanges: readonly ConversationExchange[],
  state: AttemptState,
): readonly ConversationExchange[] {
  const standing = runTranscriptEndedStanding(state);
  if (standing === undefined) return exchanges;
  const at = exchanges.findLastIndex(
    (exchange) => exchange.standing.standing === "Open",
  );
  return at < 0
    ? exchanges
    : exchanges.map((exchange, place) =>
        place === at ? { ...exchange, standing } : exchange,
      );
}

export const runTranscriptStepsFirst = 3;

export function runTranscriptStepsCut(
  exchanges: readonly ConversationExchange[],
  kept: number,
): {
  readonly exchanges: readonly ConversationExchange[];
  readonly hidden: number;
} {
  let left = kept;
  let hidden = 0;
  const cut = exchanges.map((exchange) => {
    const shown = exchange.work.slice(0, Math.max(left, 0));
    left -= shown.length;
    hidden += exchange.work.length - shown.length;
    return shown.length === exchange.work.length
      ? exchange
      : { ...exchange, work: shown };
  });
  return { exchanges: cut, hidden };
}

export function runTranscriptRawText(held: RunTranscriptHeld): string {
  return held.batches
    .flatMap((batch) => (batch.read === "Content" ? [batch.content] : []))
    .join("\n");
}
