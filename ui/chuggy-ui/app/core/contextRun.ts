import type {
  RunContextReading,
  RunContextResponse,
  RunTurnsResponse,
} from "../../../../src/contract/responses.ts";
import {
  runContextPageReadingsMax,
  runContextReadingsMax,
  runTurnSeriesMax,
} from "../../../../src/contract/http.ts";
import { runTurnsPageLimitMax } from "../../../../src/contract/runTurns.ts";
import type { ApiResult } from "./apiRequest.ts";
import type {
  ContextCompactionMark,
  ContextGrowthView,
  ContextPoint,
  ContextSeries,
  ContextTile,
  ContextWindowView,
} from "./contextView.ts";
import {
  contextAtLabel,
  contextCompactionsTile,
  contextPeakOf,
  contextWindowRead,
  contextWindowUnread,
} from "./contextView.ts";
import { groupedDigits, sharePartFigure, tokenCountText } from "./figures.ts";
import type { Figure } from "./figures.ts";

export type RunTurnRow = RunTurnsResponse["turns"][number];

export interface ContextCall {
  readonly call: number;
  readonly series: ContextSeries;
  readonly parent: string | undefined;
  readonly model: string;
  readonly tokensInput: number;
  readonly tokensCacheRead: number;
  readonly tokensCacheCreation: number;
  readonly tokens: number;
  readonly rowFirst: number;
  readonly rowLast: number;
}

function contextCallSame(
  row: RunTurnRow,
  call: ContextCall | undefined,
): boolean {
  return (
    call !== undefined &&
    call.parent === row.parentToolUseId &&
    call.model === row.model &&
    call.tokensInput === row.tokensInput &&
    call.tokensCacheRead === row.tokensCacheRead &&
    call.tokensCacheCreation === row.tokensCacheCreation
  );
}

function contextRowSeries(row: RunTurnRow): ContextSeries {
  return row.parentToolUseId === undefined ? "Main" : "Subagent";
}

export function contextCallsOf(
  rows: readonly RunTurnRow[],
): readonly ContextCall[] {
  const ordered = [...rows].sort((left, right) => left.ordinal - right.ordinal);
  const calls: ContextCall[] = [];
  for (const row of ordered) {
    const last = calls.at(-1);
    if (last !== undefined && contextCallSame(row, last)) {
      calls[calls.length - 1] = { ...last, rowLast: row.ordinal };
      continue;
    }
    calls.push({
      call: calls.length + 1,
      series: contextRowSeries(row),
      parent: row.parentToolUseId,
      model: row.model,
      tokensInput: row.tokensInput,
      tokensCacheRead: row.tokensCacheRead,
      tokensCacheCreation: row.tokensCacheCreation,
      tokens: row.tokensInput + row.tokensCacheRead + row.tokensCacheCreation,
      rowFirst: row.ordinal,
      rowLast: row.ordinal,
    });
  }
  return calls;
}

export function contextCallAtRow(
  calls: readonly ContextCall[],
  row: number,
): ContextCall | undefined {
  let at: ContextCall | undefined = undefined;
  for (const call of calls) {
    if (call.rowFirst > row) break;
    at = call;
  }
  return at;
}

export function contextReadingLatest(readings: readonly RunContextReading[]):
  | (RunContextReading & {
      readonly window: NonNullable<RunContextReading["window"]>;
    })
  | undefined {
  let latest: ReturnType<typeof contextReadingLatest> = undefined;
  for (const reading of readings)
    if (
      reading.window !== undefined &&
      (latest === undefined || reading.ordinal > latest.ordinal)
    )
      latest = { ...reading, window: reading.window };
  return latest;
}

export function contextRunCompactions(
  calls: readonly ContextCall[],
  readings: readonly RunContextReading[],
): readonly ContextCompactionMark[] {
  return [...readings]
    .sort((left, right) => left.ordinal - right.ordinal)
    .flatMap((reading) => {
      if (reading.cause !== "Compaction" || reading.compaction === undefined)
        return [];
      const call = contextCallAtRow(calls, reading.afterTurn);
      return [
        {
          ordinal: call?.call ?? 1,
          before: reading.compaction.tokensBefore,
          after: reading.compaction.tokensAfter,
        },
      ];
    });
}

export function contextRunWindow(
  calls: readonly ContextCall[],
  readings: readonly RunContextReading[],
  windowNamed: number | undefined,
): ContextWindowView {
  const latest = contextReadingLatest(readings);
  if (latest !== undefined)
    return contextWindowRead(
      "Call",
      contextCallAtRow(calls, latest.afterTurn)?.call,
      latest.window,
    );
  const last = calls.filter((call) => call.series === "Main").at(-1);
  return contextWindowUnread(
    "Call",
    last?.call,
    last?.tokens ?? 0,
    windowNamed,
  );
}

export function contextRunGrowth(
  calls: readonly ContextCall[],
  readings: readonly RunContextReading[],
  window: ContextWindowView,
): ContextGrowthView {
  return {
    unit: "Call",
    points: calls.map((call): ContextPoint => ({
      ordinal: call.call,
      tokens: call.tokens,
      series: call.series,
      parent: call.parent,
    })),
    compactions: contextRunCompactions(calls, readings),
    threshold: window.threshold,
    window: window.window,
    count: calls.length,
  };
}

export function contextCacheRead(calls: readonly ContextCall[]): {
  readonly tokens: number;
  readonly share: Figure | undefined;
} {
  const read = calls.reduce((sum, call) => sum + call.tokensCacheRead, 0);
  const sent = calls.reduce((sum, call) => sum + call.tokens, 0);
  return {
    tokens: read,
    share: sent > 0 ? sharePartFigure(read / sent) : undefined,
  };
}

export function contextRunTiles(
  calls: readonly ContextCall[],
  growth: ContextGrowthView,
): readonly ContextTile[] {
  const peak = contextPeakOf(growth);
  const subagent = calls.filter((call) => call.series === "Subagent").length;
  const cache = contextCacheRead(calls);
  return [
    {
      name: { id: "context-peak" },
      value:
        peak === undefined
          ? { id: "context-none" }
          : groupedDigits(peak.tokens),
      note:
        peak === undefined ? undefined : contextAtLabel("Call", peak.ordinal),
    },
    {
      name: { id: "context-calls" },
      value: groupedDigits(calls.length),
      note:
        subagent === 0
          ? { id: "context-subagents-none" }
          : {
              id: "context-subagent-calls",
              args: { count: groupedDigits(subagent) },
            },
    },
    contextCompactionsTile(growth),
    {
      name: { id: "context-cache-read" },
      value: tokenCountText(cache.tokens),
      note:
        cache.share === undefined
          ? undefined
          : {
              id: "context-cache-share",
              args: {
                share: cache.share.kind === "Quantity" ? cache.share.text : "",
              },
            },
    },
  ];
}

export const contextRunTurnsPageRows = runTurnsPageLimitMax;
const contextRunTurnsPagesMax =
  Math.ceil(runTurnSeriesMax / contextRunTurnsPageRows) + 1;

export const contextRunReadingsPageRows = runContextPageReadingsMax;
const contextRunReadingsPagesMax =
  Math.ceil(runContextReadingsMax / contextRunReadingsPageRows) + 1;

export async function contextRunTurnsPaged(
  read: (after: number | undefined) => Promise<ApiResult<RunTurnsResponse>>,
): Promise<ApiResult<RunTurnsResponse>> {
  const turns: RunTurnRow[] = [];
  let after: number | undefined = undefined;
  for (let page = 0; page < contextRunTurnsPagesMax; page += 1) {
    const answered = await read(after);
    if (answered.outcome !== "Ok") return answered;
    turns.push(...answered.value.turns);
    after = answered.value.nextAfter;
    if (after === undefined) break;
  }
  return { outcome: "Ok", value: { turns } };
}

export async function contextRunReadingsPaged(
  read: (after: number | undefined) => Promise<ApiResult<RunContextResponse>>,
): Promise<ApiResult<RunContextResponse>> {
  const readings: RunContextReading[] = [];
  let after: number | undefined = undefined;
  for (let page = 0; page < contextRunReadingsPagesMax; page += 1) {
    const answered = await read(after);
    if (answered.outcome !== "Ok") return answered;
    readings.push(...answered.value.readings);
    after = answered.value.nextAfter;
    if (after === undefined) break;
  }
  return { outcome: "Ok", value: { readings } };
}
