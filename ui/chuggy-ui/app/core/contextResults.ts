import type { RunContextWindow } from "../../../../src/contract/responses.ts";
import type { ContextCall } from "./contextRun.ts";
import type { ContextCompactionMark, ContextSeries } from "./contextView.ts";
import type { RunTranscriptHeld } from "./runTranscript.ts";
import { runTranscriptBatchesBefore } from "./runTranscript.ts";
import { contextNumber, contextRecord } from "./contextRecord.ts";
import { sharePartFigure } from "./figures.ts";
import type { Figure } from "./figures.ts";

export const contextBytesPerToken = 4;

export const contextResultsLargestMax = 5;

const contextResultInputCharsMax = 240;

export interface ContextGrowth {
  readonly call: ContextCall;
  readonly before: ContextCall;
  readonly tokens: number;
}

export interface ContextToolCall {
  readonly id: string;
  readonly tool: string;
  readonly input: string;
  readonly call: number | undefined;
  readonly result: { readonly bytes: number | undefined } | undefined;
}

export interface ContextToolCallsHeld {
  readonly asked: readonly ContextToolCall[];
  readonly unasked: number;
}

export interface ContextLargestRow {
  readonly call: number;
  readonly series: ContextSeries;
  readonly growth: number;
  readonly asked: ContextToolCall | undefined;
}

interface ContextToolShare {
  readonly tool: string;
  readonly share: Figure | undefined;
  readonly fraction: number | undefined;
}

export type ContextToolRead = ContextToolShare & { readonly tokens: number };

export type ContextToolEstimated = ContextToolShare & {
  readonly results: number;
  readonly bytes: number | undefined;
};

export type ContextByTool =
  | { readonly from: "Reading"; readonly tools: readonly ContextToolRead[] }
  | {
      readonly from: "Transcript";
      readonly tools: readonly ContextToolEstimated[];
      readonly results: number;
      readonly unasked: number;
      readonly unweighed: boolean;
      readonly latestOnly: boolean;
    };

export interface ContextHeaviest {
  readonly calls: number;
  readonly byTool: ContextByTool;
  readonly largest: readonly ContextLargestRow[];
}

export function contextGrowthsOf(
  calls: readonly ContextCall[],
  compactions: readonly ContextCompactionMark[],
): readonly ContextGrowth[] {
  const last = new Map<string | undefined, ContextCall>();
  const growths: ContextGrowth[] = [];
  for (const call of calls) {
    const before = last.get(call.parent);
    last.set(call.parent, call);
    if (before === undefined) continue;
    const tokens = call.tokens - before.tokens;
    const compacted =
      call.series === "Main" &&
      compactions.some(
        (mark) => mark.ordinal >= before.call && mark.ordinal < call.call,
      );
    if (tokens > 0 && !compacted) growths.push({ call, before, tokens });
  }
  return growths;
}

export function contextGrowthLargest(
  growths: readonly ContextGrowth[],
): readonly ContextGrowth[] {
  return [...growths]
    .sort(
      (left, right) =>
        right.tokens - left.tokens || left.call.call - right.call.call,
    )
    .slice(0, contextResultsLargestMax);
}

function contextBlocks(message: unknown): readonly Record<string, unknown>[] {
  const content = contextRecord(message)?.["content"];
  return Array.isArray(content)
    ? content.flatMap((block) => {
        const record = contextRecord(block);
        return record === undefined ? [] : [record];
      })
    : [];
}

function contextCallKey(
  input: number,
  read: number,
  created: number,
  parent: string | undefined,
): string {
  return JSON.stringify([input, read, created, parent ?? null]);
}

function contextCallsKeyed(
  calls: readonly ContextCall[],
): ReadonlyMap<string, number> {
  const keyed = new Map<string, number>();
  for (const call of calls) {
    const key = contextCallKey(
      call.tokensInput,
      call.tokensCacheRead,
      call.tokensCacheCreation,
      call.parent,
    );
    if (!keyed.has(key)) keyed.set(key, call.call);
  }
  return keyed;
}

function contextCallOfLine(
  event: Record<string, unknown>,
  keyed: ReadonlyMap<string, number>,
): number | undefined {
  const usage = contextRecord(contextRecord(event["message"])?.["usage"]);
  if (usage === undefined) return undefined;
  const parent = event["parent_tool_use_id"];
  return keyed.get(
    contextCallKey(
      contextNumber(usage["input_tokens"]),
      contextNumber(usage["cache_read_input_tokens"]),
      contextNumber(usage["cache_creation_input_tokens"]),
      typeof parent === "string" ? parent : undefined,
    ),
  );
}

export function contextInputSaid(input: unknown): string {
  const record = contextRecord(input);
  if (record === undefined) return "";
  const named = ["command", "file_path", "path", "pattern", "url", "query"]
    .map((key) => record[key])
    .find((value) => typeof value === "string");
  const said =
    typeof named === "string"
      ? named
      : Object.values(record).find((value) => typeof value === "string");
  return typeof said === "string"
    ? said.replace(/\s+/gu, " ").slice(0, contextResultInputCharsMax)
    : "";
}

const contextEncoder = new TextEncoder();

function contextResultBytes(
  block: Record<string, unknown>,
): number | undefined {
  const content = block["content"];
  if (typeof content === "string") return contextEncoder.encode(content).length;
  if (!Array.isArray(content) || content.length === 0) return 0;
  const texts = content.flatMap((part) => {
    const text = contextRecord(part)?.["text"];
    return typeof text === "string" ? [text] : [];
  });
  return texts.length === 0
    ? undefined
    : contextEncoder.encode(texts.join("")).length;
}

function contextBytesSummed(
  sizes: readonly (number | undefined)[],
): number | undefined {
  return sizes.reduce<number | undefined>(
    (sum, size) => (size === undefined ? sum : (sum ?? 0) + size),
    undefined,
  );
}

function contextToolCallsAsked(
  event: Record<string, unknown>,
  keyed: ReadonlyMap<string, number>,
): readonly ContextToolCall[] {
  const call = contextCallOfLine(event, keyed);
  return contextBlocks(event["message"]).flatMap((block) => {
    const { id, name } = block;
    return block["type"] === "tool_use" &&
      typeof id === "string" &&
      typeof name === "string" &&
      name !== ""
      ? [
          {
            id,
            tool: name,
            input: contextInputSaid(block["input"]),
            call,
            result: undefined,
          },
        ]
      : [];
  });
}

export function contextToolCallsOf(
  lines: readonly unknown[],
  calls: readonly ContextCall[],
): ContextToolCallsHeld {
  const keyed = contextCallsKeyed(calls);
  const asked = new Map<string, ContextToolCall>();
  let unasked = 0;
  for (const line of lines) {
    const event = contextRecord(line);
    if (event?.["type"] === "assistant")
      for (const each of contextToolCallsAsked(event, keyed))
        asked.set(each.id, each);
    if (event?.["type"] !== "user") continue;
    for (const block of contextBlocks(event["message"])) {
      const id = block["tool_use_id"];
      if (block["type"] !== "tool_result" || typeof id !== "string") continue;
      const by = asked.get(id);
      if (by === undefined) unasked += 1;
      else
        asked.set(id, { ...by, result: { bytes: contextResultBytes(block) } });
    }
  }
  return { asked: [...asked.values()], unasked };
}

function contextAskedIn(
  held: ContextToolCallsHeld,
  call: number,
): ContextToolCall | undefined {
  let heaviest: ContextToolCall | undefined = undefined;
  for (const asked of held.asked)
    if (
      asked.call === call &&
      (heaviest === undefined ||
        (asked.result?.bytes ?? -1) > (heaviest.result?.bytes ?? -1))
    )
      heaviest = asked;
  return heaviest;
}

export function contextLargestOf(
  largest: readonly ContextGrowth[],
  held: ContextToolCallsHeld,
): readonly ContextLargestRow[] {
  return largest.map((growth) => ({
    call: growth.call.call,
    series: growth.call.series,
    growth: growth.tokens,
    asked: contextAskedIn(held, growth.before.call),
  }));
}

export function contextLinesLatestOnly(held: RunTranscriptHeld): boolean {
  return runTranscriptBatchesBefore(held) > 0;
}

export function contextLinesOf(held: RunTranscriptHeld): readonly unknown[] {
  return held.batches.flatMap((batch) =>
    batch.read === "Content"
      ? batch.content.split("\n").flatMap((line) => {
          try {
            return [JSON.parse(line) as unknown];
          } catch {
            return [];
          }
        })
      : [],
  );
}

function contextToolShareOf(
  part: number | undefined,
  whole: number | undefined,
): Pick<ContextToolShare, "share" | "fraction"> {
  const fraction =
    part === undefined || whole === undefined || whole <= 0
      ? undefined
      : part / whole;
  return {
    share: fraction === undefined ? undefined : sharePartFigure(fraction),
    fraction,
  };
}

function contextToolsEstimated(
  held: ContextToolCallsHeld,
  peak: number | undefined,
  latestOnly: boolean,
): ContextByTool {
  const answered = held.asked.flatMap((asked) =>
    asked.result === undefined ? [] : [{ ...asked, result: asked.result }],
  );
  const byTool = new Map<
    string,
    { results: number; bytes: number | undefined }
  >();
  for (const asked of answered) {
    const summed = byTool.get(asked.tool) ?? { results: 0, bytes: undefined };
    byTool.set(asked.tool, {
      results: summed.results + 1,
      bytes: contextBytesSummed([summed.bytes, asked.result.bytes]),
    });
  }
  const tools = [...byTool.entries()]
    .sort(
      ([, left], [, right]) =>
        (right.bytes ?? -1) - (left.bytes ?? -1) ||
        right.results - left.results,
    )
    .map(([tool, summed]) => ({
      tool,
      ...summed,
      ...contextToolShareOf(
        summed.bytes === undefined
          ? undefined
          : summed.bytes / contextBytesPerToken,
        peak,
      ),
    }));
  return {
    from: "Transcript",
    tools,
    results: answered.length,
    unasked: held.unasked,
    unweighed: answered.some((asked) => asked.result.bytes === undefined),
    latestOnly,
  };
}

function contextToolsRead(
  window: RunContextWindow,
): readonly ContextToolRead[] {
  return (window.messages?.byTool ?? [])
    .map((tool) => {
      const tokens = tool.callTokens + tool.resultTokens;
      return {
        tool: tool.name,
        tokens,
        ...contextToolShareOf(tokens, window.totalTokens),
      };
    })
    .sort((left, right) => right.tokens - left.tokens);
}

export interface ContextHeaviestRead {
  readonly calls: readonly ContextCall[];
  readonly compactions: readonly ContextCompactionMark[];
  readonly held: ContextToolCallsHeld;
  readonly latestOnly: boolean;
  readonly window: RunContextWindow | undefined;
  readonly peak: number | undefined;
}

export function contextHeaviestOf(read: ContextHeaviestRead): ContextHeaviest {
  const weighed =
    read.window === undefined ? [] : contextToolsRead(read.window);
  return {
    calls: read.calls.length,
    byTool:
      weighed.length > 0
        ? { from: "Reading", tools: weighed }
        : contextToolsEstimated(read.held, read.peak, read.latestOnly),
    largest: contextLargestOf(
      contextGrowthLargest(contextGrowthsOf(read.calls, read.compactions)),
      read.held,
    ),
  };
}
