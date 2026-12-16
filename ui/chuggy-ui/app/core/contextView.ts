import type { RunContextWindow } from "../../../../src/contract/responses.ts";
import type { RunContextCategoryKind } from "../../../../src/contract/rosters.ts";
import type { Copy } from "./copy.ts";
import { groupedDigits, sharePartFigure, tokenCountText } from "./figures.ts";
import type { Figure } from "./figures.ts";

export type ContextUnit = "Call" | "Turn";

export const contextSlots = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type ContextSlot = (typeof contextSlots)[number];

export type ContextName = Copy | string;

const contextCategoriesKnown: readonly {
  readonly said: string;
  readonly name: Copy;
  readonly slot: ContextSlot | undefined;
}[] = [
  {
    said: "system prompt",
    name: { id: "context-category-system-prompt" },
    slot: 1,
  },
  {
    said: "system tools",
    name: { id: "context-category-system-tools" },
    slot: 2,
  },
  {
    said: "memory files",
    name: { id: "context-category-memory-files" },
    slot: 3,
  },
  { said: "skills", name: { id: "context-category-skills" }, slot: 4 },
  { said: "messages", name: { id: "context-category-messages" }, slot: 5 },
  { said: "mcp tools", name: { id: "context-category-mcp-tools" }, slot: 6 },
  { said: "custom agents", name: { id: "context-category-agents" }, slot: 7 },
  {
    said: "free space",
    name: { id: "context-category-free" },
    slot: undefined,
  },
  { said: "free", name: { id: "context-category-free" }, slot: undefined },
  {
    said: "autocompact buffer",
    name: { id: "context-category-buffer" },
    slot: undefined,
  },
  {
    said: "deferred tools",
    name: { id: "context-category-deferred" },
    slot: undefined,
  },
];

const contextSlotOther: ContextSlot = 8;

const contextCategoriesUnrecorded: readonly Copy[] = [
  { id: "context-category-system-prompt" },
  { id: "context-category-system-tools" },
  { id: "context-category-memory-files" },
  { id: "context-category-skills" },
  { id: "context-category-messages" },
];

export interface ContextCategoryRow {
  readonly name: ContextName;
  readonly kind: RunContextCategoryKind | "Unrecorded" | "Window";
  readonly slot: ContextSlot | undefined;
  readonly tokens: number | undefined;
  readonly share: Figure | undefined;
}

export interface ContextSegment {
  readonly kind: "Used" | "Free" | "Buffer";
  readonly name: ContextName;
  readonly slot: ContextSlot | undefined;
  readonly tokens: number;
  readonly start: number;
  readonly width: number;
}

export interface ContextWindowView {
  readonly unit: ContextUnit;
  readonly at: number | undefined;
  readonly reading: boolean;
  readonly used: number;
  readonly window: number | undefined;
  readonly threshold: number | undefined;
  readonly rows: readonly ContextCategoryRow[];
  readonly segments: readonly ContextSegment[];
}

export const contextSegmentWidthMin = 0.006;

export function contextCategoryOf(
  said: string,
  kind: RunContextCategoryKind,
): { readonly name: ContextName; readonly slot: ContextSlot | undefined } {
  const known = contextCategoriesKnown.find(
    (category) => category.said === said.trim().toLowerCase(),
  );
  const slot = kind === "Used" ? (known?.slot ?? contextSlotOther) : undefined;
  return { name: known?.name ?? said, slot };
}

function contextShareOf(
  tokens: number,
  window: number | undefined,
): Figure | undefined {
  return window === undefined || window <= 0
    ? undefined
    : sharePartFigure(tokens / window);
}

function contextReadRows(
  window: RunContextWindow,
): readonly ContextCategoryRow[] {
  const rows = window.categories.map((category): ContextCategoryRow => {
    const { name, slot } = contextCategoryOf(category.name, category.kind);
    return {
      name,
      kind: category.kind,
      slot,
      tokens: category.tokens,
      share:
        category.kind === "Deferred"
          ? undefined
          : contextShareOf(category.tokens, window.maxTokens),
    };
  });
  return [...rows, contextWindowRow(window.maxTokens)];
}

function contextWindowRow(window: number): ContextCategoryRow {
  return {
    name: { id: "context-category-window" },
    kind: "Window",
    slot: undefined,
    tokens: window,
    share: contextShareOf(window, window),
  };
}

function contextUnreadRows(
  used: number,
  window: number | undefined,
): readonly ContextCategoryRow[] {
  const unrecorded = contextCategoriesUnrecorded.map(
    (name): ContextCategoryRow => ({
      name,
      kind: "Unrecorded",
      slot: undefined,
      tokens: undefined,
      share: undefined,
    }),
  );
  const usedRow: ContextCategoryRow = {
    name: { id: "context-category-used" },
    kind: "Used",
    slot: undefined,
    tokens: used,
    share: contextShareOf(used, window),
  };
  if (window === undefined) return [...unrecorded, usedRow];
  const free = Math.max(window - used, 0);
  return [
    ...unrecorded,
    usedRow,
    {
      name: { id: "context-category-free" },
      kind: "Free",
      slot: undefined,
      tokens: free,
      share: contextShareOf(free, window),
    },
    contextWindowRow(window),
  ];
}

interface ContextSpan {
  readonly kind: ContextSegment["kind"];
  readonly name: ContextName;
  readonly slot: ContextSlot | undefined;
  readonly tokens: number;
}

function contextReadSpans(window: RunContextWindow): readonly ContextSpan[] {
  const used = window.categories
    .filter((category) => category.kind === "Used" && category.tokens > 0)
    .map((category): ContextSpan => {
      const { name, slot } = contextCategoryOf(category.name, "Used");
      return { kind: "Used", name, slot, tokens: category.tokens };
    });
  const buffer = window.categories
    .filter((category) => category.kind === "Buffer")
    .reduce((sum, category) => sum + category.tokens, 0);
  const free =
    window.categories.find((category) => category.kind === "Free")?.tokens ??
    Math.max(
      window.maxTokens -
        buffer -
        used.reduce((sum, span) => sum + span.tokens, 0),
      0,
    );
  return [
    ...used,
    {
      kind: "Free",
      name: { id: "context-category-free" },
      slot: undefined,
      tokens: free,
    },
    ...(buffer > 0
      ? [
          {
            kind: "Buffer",
            name: { id: "context-category-buffer" },
            slot: undefined,
            tokens: buffer,
          } as const,
        ]
      : []),
  ];
}

export function contextSegmentsOf(
  spans: readonly ContextSpan[],
  whole: number,
): readonly ContextSegment[] {
  if (whole <= 0) return [];
  const widths = spans.map((span) =>
    span.kind === "Used" && span.tokens > 0
      ? Math.max(span.tokens / whole, contextSegmentWidthMin)
      : span.tokens / whole,
  );
  const over = widths.reduce((sum, width) => sum + width, 0) - 1;
  if (over > 0) {
    const free = spans.findIndex((span) => span.kind === "Free");
    const widest = widths.indexOf(Math.max(...widths));
    const from =
      free >= 0 && (widths[free] ?? 0) >= over ? free : Math.max(widest, 0);
    widths[from] = Math.max((widths[from] ?? 0) - over, 0);
  }
  let start = 0;
  return spans.map((span, index) => {
    const width = widths[index] ?? 0;
    const segment = { ...span, start, width };
    start += width;
    return segment;
  });
}

export function contextWindowRead(
  unit: ContextUnit,
  at: number | undefined,
  window: RunContextWindow,
): ContextWindowView {
  return {
    unit,
    at,
    reading: true,
    used: window.totalTokens,
    window: window.maxTokens,
    threshold: window.autoCompactThreshold,
    rows: contextReadRows(window),
    segments: contextSegmentsOf(contextReadSpans(window), window.maxTokens),
  };
}

export function contextWindowUnread(
  unit: ContextUnit,
  at: number | undefined,
  used: number,
  window: number | undefined,
): ContextWindowView {
  const spans: readonly ContextSpan[] = [
    {
      kind: "Used",
      name: { id: "context-category-used" },
      slot: undefined,
      tokens: used,
    },
    {
      kind: "Free",
      name: { id: "context-category-free" },
      slot: undefined,
      tokens: Math.max((window ?? 0) - used, 0),
    },
  ];
  return {
    unit,
    at,
    reading: false,
    used,
    window,
    threshold: undefined,
    rows: contextUnreadRows(used, window),
    segments: window === undefined ? [] : contextSegmentsOf(spans, window),
  };
}

export function contextAtLabel(unit: ContextUnit, at: number): Copy {
  return {
    id: "context-at",
    args: { unit: contextUnitWord(unit), at: groupedDigits(at) },
  };
}

export function contextUnitWord(unit: ContextUnit): string {
  return unit === "Call" ? "call" : "turn";
}

export function contextSegmentLabel(segment: ContextSegment): {
  readonly name: ContextName;
  readonly tokens: string;
} {
  return { name: segment.name, tokens: tokenCountText(segment.tokens) };
}

export type ContextSeries = "Main" | "Subagent";

export interface ContextPoint {
  readonly ordinal: number;
  readonly tokens: number;
  readonly series: ContextSeries;
  readonly parent?: string | undefined;
}

export interface ContextCompactionMark {
  readonly ordinal: number;
  readonly before: number;
  readonly after: number | undefined;
}

export interface ContextGrowthView {
  readonly unit: ContextUnit;
  readonly points: readonly ContextPoint[];
  readonly compactions: readonly ContextCompactionMark[];
  readonly threshold: number | undefined;
  readonly window: number | undefined;
  readonly count: number;
}

export function contextPeakOf(
  view: ContextGrowthView,
): ContextPoint | undefined {
  const reached = [
    ...view.points.filter((point) => point.series === "Main"),
    ...view.compactions.map((mark): ContextPoint => ({
      ordinal: mark.ordinal,
      tokens: mark.before,
      series: "Main",
    })),
  ];
  let peak: ContextPoint | undefined = undefined;
  for (const point of reached)
    if (peak === undefined || point.tokens > peak.tokens) peak = point;
  return peak;
}

export function contextPointPrevious(
  points: readonly ContextPoint[],
  point: ContextPoint,
): ContextPoint | undefined {
  let previous: ContextPoint | undefined = undefined;
  for (const each of points) {
    if (each.ordinal >= point.ordinal) break;
    if (each.series === point.series && each.parent === point.parent)
      previous = each;
  }
  return previous;
}

export function contextPointSaid(
  view: ContextGrowthView,
  point: ContextPoint,
): readonly Copy[] {
  const previous = contextPointPrevious(view.points, point);
  const lines: Copy[] = [
    { id: "context-tokens", args: { tokens: groupedDigits(point.tokens) } },
    contextAtLabel(view.unit, point.ordinal),
  ];
  if (point.series === "Subagent") lines.push({ id: "context-point-subagent" });
  if (previous === undefined) return lines;
  const moved = point.tokens - previous.tokens;
  lines.push({
    id: "context-point-moved",
    args: {
      moved: moved >= 0 ? "rose" : "fell",
      growth: groupedDigits(Math.abs(moved)),
      unit: contextUnitWord(view.unit),
      previous: groupedDigits(previous.ordinal),
    },
  });
  return lines;
}

export function contextCompactionSaid(mark: ContextCompactionMark): Copy {
  return mark.after === undefined
    ? {
        id: "context-compacted-from",
        args: { before: groupedDigits(mark.before) },
      }
    : {
        id: "context-compacted",
        args: {
          before: groupedDigits(mark.before),
          after: groupedDigits(mark.after),
        },
      };
}

export interface ContextTile {
  readonly name: Copy;
  readonly value: string | Copy;
  readonly note: Copy | undefined;
}

function contextCompactionsNote(view: ContextGrowthView): Copy {
  const last = view.compactions.at(-1);
  if (last !== undefined)
    return {
      id: "context-compactions-after",
      args: {
        unit: contextUnitWord(view.unit),
        at: groupedDigits(last.ordinal),
      },
    };
  return view.threshold === undefined
    ? { id: "context-threshold-unrecorded" }
    : {
        id: "context-compactions-at",
        args: { tokens: groupedDigits(view.threshold) },
      };
}

export function contextCompactionsTile(view: ContextGrowthView): ContextTile {
  const count = view.compactions.length;
  return {
    name: { id: "context-compactions" },
    value: count === 0 ? { id: "context-none" } : groupedDigits(count),
    note: contextCompactionsNote(view),
  };
}
