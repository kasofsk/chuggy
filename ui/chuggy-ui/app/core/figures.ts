import type { RunTotals } from "../../../../src/contract/responses.ts";
import type { RunRollupBasis, RunTime } from "./runTotals.ts";
import type { Copy, CopyOrData, CopyText } from "./copy.ts";

export const figureKinds = [
  "Cost",
  "Tokens",
  "Duration",
  "Quantity",
  "Instant",
  "Ago",
  "Span",
  "Absent",
] as const;

export type Figure =
  | { readonly kind: "Cost"; readonly text: string; readonly basis?: Copy }
  | { readonly kind: "Tokens"; readonly text: string; readonly unit?: Copy }
  | { readonly kind: "Duration"; readonly text: string }
  | {
      readonly kind: "Quantity";
      readonly text: string;
      readonly unit: Copy;
    }
  | {
      readonly kind: "Instant";
      readonly text: CopyOrData;
      readonly iso: string;
    }
  | { readonly kind: "Ago"; readonly text: Copy; readonly full: string }
  | {
      readonly kind: "Span";
      readonly parts: readonly string[];
      readonly open: boolean;
      readonly title: string;
    }
  | { readonly kind: "Absent"; readonly why: Copy };

export interface Spend {
  readonly cost: Figure;
  readonly tokens: Figure;
}

const costUsdMicrosPerUsd = 1_000_000;

const costUsdCent = 0.01;

const costDecimalsCents = 2;
const costDecimalsFine = 4;

const msPerSecond = 1_000;
const secondsPerMinute = 60;
const minutesPerHour = 60;
const hoursPerDay = 24;

const thousand = 1_000;
const million = 1_000_000;

const scaledDecimalBelow = 10;

const monthLabels: readonly Copy[] = [
  { id: "figures-month-january" },
  { id: "figures-month-february" },
  { id: "figures-month-march" },
  { id: "figures-month-april" },
  { id: "figures-month-may" },
  { id: "figures-month-june" },
  { id: "figures-month-july" },
  { id: "figures-month-august" },
  { id: "figures-month-september" },
  { id: "figures-month-october" },
  { id: "figures-month-november" },
  { id: "figures-month-december" },
];

function costBasisTag(basis: RunRollupBasis): Copy {
  switch (basis) {
    case "List":
      return { id: "figures-basis-list" };
    case "Mixed":
      return { id: "figures-basis-mixed" };
  }
}

function costText(costUsdMicros: number): string {
  const usd = costUsdMicros / costUsdMicrosPerUsd;
  const decimals =
    usd === 0 || usd >= costUsdCent ? costDecimalsCents : costDecimalsFine;
  return `$${usd.toFixed(decimals)}`;
}

export function costFigure(
  costUsdMicros: number,
  basis: RunRollupBasis,
): Figure {
  return {
    kind: "Cost",
    text: costText(costUsdMicros),
    basis: costBasisTag(basis),
  };
}

export function costAmountFigure(costUsdMicros: number): Figure {
  return { kind: "Cost", text: costText(costUsdMicros) };
}

export function costCappedText(spentMicros: number, capMicros: number): Copy {
  return {
    id: "figures-cost-capped",
    args: { spent: costText(spentMicros), cap: costText(capMicros) },
  };
}

function scaled(value: number, unit: number, suffix: string): string {
  const scaledValue = value / unit;
  const oneDecimal = Number(scaledValue.toFixed(1));
  return oneDecimal < scaledDecimalBelow
    ? `${oneDecimal.toFixed(1)}${suffix}`
    : `${String(Math.round(scaledValue))}${suffix}`;
}

function scaledUnit(
  count: number,
): { unit: number; suffix: string } | undefined {
  if (count >= million || Math.round(count / thousand) >= thousand)
    return { unit: million, suffix: "M" };
  if (count >= thousand) return { unit: thousand, suffix: "k" };
  return undefined;
}

export type TokenCounts = Pick<
  RunTotals,
  "tokensInput" | "tokensOutput" | "tokensCacheCreation" | "tokensCacheRead"
>;

export type SpentTotals = TokenCounts & Pick<RunTotals, "costUsdMicros">;

export function tokenCountText(count: number): string {
  const held = scaledUnit(count);
  return held === undefined
    ? String(Math.trunc(count))
    : scaled(count, held.unit, held.suffix);
}

export function tokenCountFigure(count: number): Figure {
  return { kind: "Tokens", text: tokenCountText(count) };
}

export function tokenCountUnitFigure(count: number): Figure {
  return {
    kind: "Tokens",
    text: tokenCountText(count),
    unit: { id: "figures-tokens" },
  };
}

export function tokensTotal(totals: TokenCounts): number {
  return (
    totals.tokensInput +
    totals.tokensOutput +
    totals.tokensCacheCreation +
    totals.tokensCacheRead
  );
}

export function tokensFigure(totals: TokenCounts): Figure {
  return tokenCountUnitFigure(tokensTotal(totals));
}

const paddedBelow = 10;

function padded(value: number): string {
  return value < paddedBelow ? `0${String(value)}` : String(value);
}

function twoUnits(
  large: number,
  largeUnit: string,
  small: number,
  smallUnit: string,
  pad: boolean,
): string {
  const drawn = `${String(large)}${largeUnit}`;
  if (small === 0) return drawn;
  return `${drawn} ${pad ? padded(small) : String(small)}${smallUnit}`;
}

export function durationText(durationMs: number): string {
  const seconds = Math.max(Math.floor(durationMs / msPerSecond), 0);
  if (seconds < 1) return "<1s";
  const minutes = Math.floor(seconds / secondsPerMinute);
  const hours = Math.floor(minutes / minutesPerHour);
  const days = Math.floor(hours / hoursPerDay);
  if (days > 0) return twoUnits(days, "d", hours % hoursPerDay, "h", false);
  if (hours > 0)
    return twoUnits(hours, "h", minutes % minutesPerHour, "m", true);
  if (minutes > 0)
    return twoUnits(minutes, "m", seconds % secondsPerMinute, "s", true);
  return `${String(seconds)}s`;
}

export function durationFigure(durationMs: number): Figure {
  return { kind: "Duration", text: durationText(durationMs) };
}

const digitsPerGroup = 3;

const bytesPerKibibyte = 1024;

const bytesPerMebibyte = bytesPerKibibyte * bytesPerKibibyte;

export function groupedDigits(count: number): string {
  const whole = String(Math.trunc(Math.abs(count)));
  const groups: string[] = [];
  for (let end = whole.length; end > 0; end -= digitsPerGroup)
    groups.unshift(whole.slice(Math.max(end - digitsPerGroup, 0), end));
  return `${count < 0 ? "-" : ""}${groups.join(",")}`;
}

export function countFigure(count: number, unit: Copy): Figure {
  return { kind: "Quantity", text: groupedDigits(count), unit };
}

const percentPerWhole = 100;

const shareDigits = 12;

export function sharePercent(share: number): number {
  return Math.floor(Number((share * percentPerWhole).toPrecision(shareDigits)));
}

export function shareFigure(share: number): Figure {
  return countFigure(sharePercent(share), { id: "figures-unit-percent" });
}

export function sharePartFigure(share: number): Figure {
  const whole = shareFigure(share);
  return share > 0 && whole.kind === "Quantity" && whole.text === "0"
    ? { ...whole, text: "<1" }
    : whole;
}

const msPerMinute = msPerSecond * secondsPerMinute;

const msPerHour = msPerMinute * minutesPerHour;

export function spanSetFigure(durationMs: number): Figure {
  if (durationMs >= msPerHour && durationMs % msPerHour === 0)
    return countFigure(durationMs / msPerHour, { id: "figures-unit-hours" });
  if (durationMs >= msPerMinute && durationMs % msPerMinute === 0)
    return countFigure(durationMs / msPerMinute, {
      id: "figures-unit-minutes",
    });
  if (durationMs >= msPerSecond && durationMs % msPerSecond === 0)
    return countFigure(durationMs / msPerSecond, {
      id: "figures-unit-seconds",
    });
  return countFigure(durationMs, { id: "figures-unit-milliseconds" });
}

export function bytesSetFigure(bytes: number): Figure {
  if (bytes >= bytesPerMebibyte && bytes % bytesPerMebibyte === 0)
    return countFigure(bytes / bytesPerMebibyte, {
      id: "figures-unit-mebibytes",
    });
  if (bytes >= bytesPerKibibyte && bytes % bytesPerKibibyte === 0)
    return countFigure(bytes / bytesPerKibibyte, {
      id: "figures-unit-kibibytes",
    });
  return countFigure(bytes, { id: "figures-unit-bytes" });
}

const mebibytesPerGibibyte = 1024;

const tenthsPerWhole = 10;

export type QuantityFigure = Extract<Figure, { kind: "Quantity" }>;

export function memoryMibFigure(mib: number): QuantityFigure {
  if (mib < mebibytesPerGibibyte)
    return {
      kind: "Quantity",
      text: groupedDigits(mib),
      unit: { id: "figures-unit-mebibytes" },
    };
  const tenths = Math.round((mib * tenthsPerWhole) / mebibytesPerGibibyte);
  const whole = groupedDigits(Math.trunc(tenths / tenthsPerWhole));
  const tenth = tenths % tenthsPerWhole;
  return {
    kind: "Quantity",
    text: tenth === 0 ? whole : `${whole}.${String(tenth)}`,
    unit: { id: "figures-unit-gibibytes" },
  };
}

export function quantityFigureCopy(figure: QuantityFigure): Copy {
  return {
    id: "figures-quantity",
    args: { figure: figure.text, unit: figure.unit },
  };
}

export function quantityFigureText(
  figure: QuantityFigure,
  text: CopyText,
): string {
  return text(quantityFigureCopy(figure));
}

function clockOf(at: Date): string {
  return `${padded(at.getHours())}:${padded(at.getMinutes())}`;
}

function instantFullText(at: Date): string {
  return `${instantDateText(at)} ${clockOf(at)}`;
}

function instantDateText(at: Date): string {
  return `${String(at.getFullYear())}-${padded(at.getMonth() + 1)}-${padded(at.getDate())}`;
}

export function instantText(at: Date, now: Date): CopyOrData {
  return instantTextClocked(at, now, clockOf(at));
}

function instantTextClocked(at: Date, now: Date, clock: string): CopyOrData {
  if (
    at.getFullYear() === now.getFullYear() &&
    at.getMonth() === now.getMonth() &&
    at.getDate() === now.getDate()
  )
    return clock;
  const month = monthLabels[at.getMonth()];
  if (month === undefined)
    throw new Error(`no month ${String(at.getMonth())} in a year`);
  if (at.getFullYear() === now.getFullYear())
    return {
      id: "figures-instant-in-year",
      args: { month, day: String(at.getDate()), clock },
    };
  return `${instantDateText(at)} ${clock}`;
}

export function instantFigureAtMs(atMs: number, nowMs: number): Figure {
  const at = new Date(atMs);
  if (!Number.isFinite(at.getTime()))
    return { kind: "Absent", why: { id: "figures-absent-instant" } };
  return {
    kind: "Instant",
    text: instantText(at, new Date(nowMs)),
    iso: at.toISOString(),
  };
}

export function instantSpanFigure(
  fromStated: string,
  toStated: string,
  nowMs: number,
): Figure {
  const from = new Date(Date.parse(fromStated));
  const to = new Date(Date.parse(toStated));
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()))
    return { kind: "Absent", why: { id: "figures-absent-instant" } };
  const now = new Date(nowMs);
  const sameDay =
    from.getFullYear() === to.getFullYear() &&
    from.getMonth() === to.getMonth() &&
    from.getDate() === to.getDate();
  return {
    kind: "Instant",
    text: sameDay
      ? instantTextClocked(from, now, `${clockOf(from)}–${clockOf(to)}`)
      : {
          id: "figures-instant-span",
          args: { from: instantText(from, now), to: instantText(to, now) },
        },
    iso: `${from.toISOString()}/${to.toISOString()}`,
  };
}

export function instantFigure(stated: string, nowMs: number): Figure {
  return instantFigureAtMs(Date.parse(stated), nowMs);
}

export function agoText(nowMs: number, sinceMs: number): string {
  const elapsedSeconds = Math.max(
    Math.floor((nowMs - sinceMs) / msPerSecond),
    0,
  );
  if (elapsedSeconds < secondsPerMinute) return `${String(elapsedSeconds)}s`;
  const minutes = Math.floor(elapsedSeconds / secondsPerMinute);
  if (minutes < minutesPerHour) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / minutesPerHour);
  if (hours < hoursPerDay) return `${String(hours)}h`;
  return `${String(Math.floor(hours / hoursPerDay))}d`;
}

export function agoFigure(stated: string, nowMs: number): Figure {
  const at = Date.parse(stated);
  if (!Number.isFinite(at))
    return { kind: "Absent", why: { id: "figures-absent-instant" } };
  return {
    kind: "Ago",
    text: { id: "figures-ago", args: { elapsed: agoText(nowMs, at) } },
    full: instantFullText(new Date(at)),
  };
}

export function instantExactText(at: Date): string {
  return `${instantFullText(at)}:${padded(at.getSeconds())}`;
}

function parsedMs(stated: string | undefined): number | undefined {
  if (stated === undefined) return undefined;
  const at = Date.parse(stated);
  return Number.isFinite(at) ? at : undefined;
}

function sinceText(
  nowMs: number,
  atMs: number,
  happened: Copy | undefined,
): Copy {
  const elapsed = durationText(nowMs - atMs);
  return happened === undefined
    ? { id: "figures-ago", args: { elapsed } }
    : { id: "figures-since", args: { happened, elapsed } };
}

export function sinceFigure(
  stated: string,
  nowMs: number,
  happened?: Copy,
): Figure {
  const atMs = parsedMs(stated);
  if (atMs === undefined)
    return { kind: "Absent", why: { id: "figures-absent-instant" } };
  return {
    kind: "Ago",
    text: sinceText(nowMs, atMs, happened),
    full: instantExactText(new Date(atMs)),
  };
}

export const runTimeWaitedShownMsMin = msPerSecond * secondsPerMinute;

export type RunTimeLine =
  | { readonly line: "Waiting"; readonly waited: Figure }
  | {
      readonly line: "Ran";
      readonly ran: Figure;
      readonly waited: Figure | undefined;
    };

export function runTimeLineOf(time: RunTime): RunTimeLine {
  if (time.ranMs === undefined)
    return { line: "Waiting", waited: durationFigure(time.waitedMs) };
  return {
    line: "Ran",
    ran: durationFigure(time.ranMs),
    waited:
      time.waitedMs >= runTimeWaitedShownMsMin
        ? durationFigure(time.waitedMs)
        : undefined,
  };
}

export function spendAbsent(why: Copy): Spend {
  return { cost: { kind: "Absent", why }, tokens: { kind: "Absent", why } };
}

export function spendFigures(
  totals: SpentTotals | undefined,
  basis: RunRollupBasis | undefined,
): Spend {
  if (totals === undefined || basis === undefined)
    return spendAbsent({ id: "figures-absent-run" });
  return {
    cost: costFigure(totals.costUsdMicros, basis),
    tokens: tokensFigure(totals),
  };
}
