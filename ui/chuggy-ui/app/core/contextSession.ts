import { sessionContextPageTurnsMax } from "../../../../src/contract/http.ts";
import type {
  RunContextWindow,
  SessionContextResponse,
} from "../../../../src/contract/responses.ts";
import type { ApiResult } from "./apiRequest.ts";
import type {
  ContextCompactionMark,
  ContextGrowthView,
  ContextPoint,
  ContextWindowView,
} from "./contextView.ts";
import { conversationAskMessage } from "./conversation.ts";
import { contextNumber, contextRecord } from "./contextRecord.ts";
import { contextWindowRead, contextWindowUnread } from "./contextView.ts";
import type {
  SessionTranscriptCut,
  SessionTranscriptEntry,
} from "./sessionTranscript.ts";

export type SessionContextTurn = SessionContextResponse["turns"][number];

export const contextSessionTurnsMax = 64;

const contextSessionPagesMax =
  Math.ceil(contextSessionTurnsMax / sessionContextPageTurnsMax) + 2;

export async function contextSessionPaged(
  read: (after: number) => Promise<ApiResult<SessionContextResponse>>,
  newest: number,
): Promise<ApiResult<SessionContextResponse>> {
  const first = await read(0);
  if (first.outcome !== "Ok") return first;
  const turns = [...first.value.turns];
  let after = first.value.nextAfter;
  for (
    let page = 1;
    page < contextSessionPagesMax && after !== undefined;
    page += 1
  ) {
    const from = Math.max(after, newest - contextSessionTurnsMax);
    const answered = await read(from);
    if (answered.outcome !== "Ok") return answered;
    turns.push(...answered.value.turns.filter((turn) => turn.ordinal > from));
    after = answered.value.nextAfter;
  }
  const { systemPrompt } = first.value;
  return {
    outcome: "Ok",
    value: {
      turns: turns.slice(-contextSessionTurnsMax),
      ...(systemPrompt === undefined ? {} : { systemPrompt }),
    },
  };
}

function contextTurnWindow(
  turn: SessionContextTurn,
): RunContextWindow | undefined {
  return turn.readings.findLast((reading) => reading.window !== undefined)
    ?.window;
}

interface ContextTranscriptTurn {
  readonly ordinal: number;
  readonly tokens: number | undefined;
}

function contextEntryAsks(entry: SessionTranscriptEntry): boolean {
  if (entry.type !== "user") return false;
  const content = contextRecord(entry.message)?.["content"];
  if (typeof content === "string") return true;
  return (
    Array.isArray(content) &&
    content.some((block) => contextRecord(block)?.["type"] === "text")
  );
}

export function contextEntryTokens(
  entry: SessionTranscriptEntry,
): number | undefined {
  if (entry.type !== "assistant") return undefined;
  const usage = contextRecord(contextRecord(entry.message)?.["usage"]);
  if (usage === undefined) return undefined;
  return (
    contextNumber(usage["input_tokens"]) +
    contextNumber(usage["cache_read_input_tokens"]) +
    contextNumber(usage["cache_creation_input_tokens"])
  );
}

export interface ContextTranscriptTurns {
  readonly turns: readonly ContextTranscriptTurn[];
  readonly compactions: readonly ContextCompactionMark[];
}

function contextCutMark(
  turn: number,
  before: number,
  after: number | undefined,
): ContextCompactionMark {
  return { ordinal: turn - 1, before, after };
}

export function contextTranscriptTurns(
  entries: readonly SessionTranscriptEntry[],
  cuts: readonly SessionTranscriptCut[],
): ContextTranscriptTurns {
  const turns: { ordinal: number; tokens: number | undefined }[] = [];
  const compactions: ContextCompactionMark[] = [];
  const first = entries.find((entry) => entry.timestamp !== undefined);
  const heldFrom =
    first?.timestamp === undefined ? Infinity : Date.parse(first.timestamp);
  const pending = cuts
    .flatMap((cut) => {
      if (cut.at === undefined || cut.tokensBefore === undefined) return [];
      const at = Date.parse(cut.at);
      return at < heldFrom
        ? []
        : [{ at, before: cut.tokensBefore, after: cut.tokensAfter }];
    })
    .sort((one, other) => one.at - other.at);
  let placed = 0;
  for (const entry of entries) {
    const at =
      entry.timestamp === undefined ? undefined : Date.parse(entry.timestamp);
    const from = placed;
    while (at !== undefined && (pending[placed]?.at ?? Infinity) <= at)
      placed += 1;
    const crossed = pending.slice(from, placed);
    const summary = crossed.length > 0 && entry.type === "user";
    if (turns.length === 0 || (!summary && contextEntryAsks(entry)))
      turns.push({ ordinal: turns.length + 1, tokens: undefined });
    const turn = turns.at(-1);
    if (turn === undefined) continue;
    for (const cut of crossed)
      compactions.push(contextCutMark(turn.ordinal, cut.before, cut.after));
    turn.tokens = contextEntryTokens(entry) ?? turn.tokens;
  }
  return { turns, compactions };
}

export interface ContextSessionRead {
  readonly context: SessionContextResponse | undefined;
  readonly entries: readonly SessionTranscriptEntry[];
  readonly cuts: readonly SessionTranscriptCut[];
}

function contextCutsByReadings(
  cuts: readonly SessionTranscriptCut[],
  turns: readonly SessionContextTurn[],
): readonly ContextCompactionMark[] {
  return cuts.flatMap((cut) => {
    if (cut.tokensBefore === undefined || cut.at === undefined) return [];
    const at = Date.parse(cut.at);
    const index = turns.findIndex((each) =>
      each.readings.some((reading) => Date.parse(reading.recordedAt) >= at),
    );
    const turn = turns[index];
    if (turn === undefined || (index === 0 && turn.ordinal > 1)) return [];
    return [contextCutMark(turn.ordinal, cut.tokensBefore, cut.tokensAfter)];
  });
}

function contextCutsReadings(
  turns: readonly SessionContextTurn[],
): readonly ContextCompactionMark[] {
  return turns.flatMap((turn) =>
    turn.readings.flatMap((reading) =>
      reading.cause === "Compaction" && reading.compaction !== undefined
        ? [
            contextCutMark(
              turn.ordinal,
              reading.compaction.tokensBefore,
              reading.compaction.tokensAfter,
            ),
          ]
        : [],
    ),
  );
}

export interface ContextSessionView {
  readonly window: ContextWindowView;
  readonly growth: ContextGrowthView;
}

function contextSessionRead(
  read: ContextSessionRead,
  turns: readonly SessionContextTurn[],
): ContextSessionView {
  const points = turns.flatMap((turn): ContextPoint[] => {
    const window = contextTurnWindow(turn);
    return window === undefined
      ? []
      : [{ ordinal: turn.ordinal, tokens: window.totalTokens, series: "Main" }];
  });
  const latest = turns.findLast(
    (turn) => contextTurnWindow(turn) !== undefined,
  );
  const latestWindow =
    latest === undefined ? undefined : contextTurnWindow(latest);
  const window =
    latest === undefined || latestWindow === undefined
      ? contextWindowUnread("Turn", undefined, 0, undefined)
      : contextWindowRead("Turn", latest.ordinal, latestWindow);
  const transcribed = contextCutsByReadings(read.cuts, turns);
  return {
    window,
    growth: {
      unit: "Turn",
      points,
      compactions:
        transcribed.length > 0 ? transcribed : contextCutsReadings(turns),
      threshold: window.threshold,
      window: window.window,
      count: Math.max(0, ...turns.map((turn) => turn.ordinal)),
    },
  };
}

function contextSessionTranscribed(
  read: ContextSessionRead,
): ContextSessionView {
  const { turns, compactions } = contextTranscriptTurns(
    read.entries,
    read.cuts,
  );
  const points = turns.flatMap((turn): ContextPoint[] =>
    turn.tokens === undefined
      ? []
      : [{ ordinal: turn.ordinal, tokens: turn.tokens, series: "Main" }],
  );
  const last = points.at(-1);
  const window = contextWindowUnread(
    "Turn",
    last?.ordinal,
    last?.tokens ?? 0,
    undefined,
  );
  return {
    window,
    growth: {
      unit: "Turn",
      points,
      compactions,
      threshold: undefined,
      window: window.window,
      count: turns.length,
    },
  };
}

export function contextSessionOf(read: ContextSessionRead): ContextSessionView {
  const turns = read.context?.turns ?? [];
  return turns.some((turn) => contextTurnWindow(turn) !== undefined)
    ? contextSessionRead(read, turns)
    : contextSessionTranscribed(read);
}

export interface ContextSessionInputs {
  readonly seed: string | undefined;
  readonly prompt: string | undefined;
  readonly window: number | undefined;
}

export function contextSessionInputsOf(
  context: SessionContextResponse | undefined,
  seed: string | undefined,
  window: ContextWindowView,
): ContextSessionInputs {
  return {
    seed,
    prompt: context?.systemPrompt,
    window: window.window,
  };
}

export interface SessionContextMark {
  readonly newest: number;
  readonly mark: string;
}

export function contextSessionMarkOf(
  turns: readonly { readonly ordinal: number; readonly state: string }[],
): SessionContextMark {
  const newest = turns.reduce<
    { readonly ordinal: number; readonly state: string } | undefined
  >(
    (held, turn) =>
      held === undefined || turn.ordinal > held.ordinal ? turn : held,
    undefined,
  );
  return newest === undefined
    ? { newest: 0, mark: "0" }
    : {
        newest: newest.ordinal,
        mark: `${String(newest.ordinal)}-${newest.state}`,
      };
}

export function contextThreadSeedOf(
  turns: readonly {
    readonly ordinal: number;
    readonly inputKind: string;
    readonly input: string;
  }[],
): string | undefined {
  const first = turns.find((turn) => turn.ordinal === 1);
  if (first?.inputKind !== "UserMessage") return undefined;
  const asked = conversationAskMessage(first.input);
  return asked.ask === "Message" ? asked.context : undefined;
}
