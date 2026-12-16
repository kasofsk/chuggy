import type { Copy } from "./copy.ts";
import type {
  ContextCompactionMark,
  ContextGrowthView,
  ContextPoint,
} from "./contextView.ts";
import { contextAtLabel, contextCompactionSaid } from "./contextView.ts";
import { groupedDigits, tokenCountText } from "./figures.ts";

export const contextChartHeight = 210;
const contextChartInsetLeft = 36;
const contextChartInsetRight = 8;
const contextChartInsetTop = 18;
const contextChartInsetBottom = 18;

export const contextChartWidthDefault = 640;

const contextChartStepsY = 4;
const contextChartStepsX = 6;

const contextChartTickFirstRoom = 48;

const contextChartStepsNice = [1, 2, 2.5, 5] as const;
const contextChartStepsWhole = [1, 2, 5] as const;
const contextChartDecade = 10;

export interface ContextTick {
  readonly at: number;
  readonly label: string | Copy;
}

export interface ContextChartPiece {
  readonly line: string;
  readonly area: string | undefined;
  readonly ends: readonly { readonly x: number; readonly y: number }[];
}

export interface ContextChart {
  readonly width: number;
  readonly height: number;
  readonly plot: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  };
  readonly yTicks: readonly ContextTick[];
  readonly xTicks: readonly ContextTick[];
  readonly main: readonly ContextChartPiece[];
  readonly subagent: readonly ContextChartPiece[];
  readonly threshold:
    | {
        readonly y: number;
        readonly label: Copy;
        readonly labelY: number;
      }
    | undefined;
  readonly compactions: readonly { readonly x: number; readonly label: Copy }[];
}

function contextChartStep(about: number, steps: readonly number[]): number {
  if (about <= 1) return 1;
  const decade = contextChartDecade ** Math.floor(Math.log10(about));
  const fitting = steps
    .map((step) => step * decade)
    .filter((step) => step <= about);
  return Math.max(...fitting, decade);
}

export function contextChartTop(view: ContextGrowthView): number {
  const highest = Math.max(
    1,
    view.window ?? 0,
    view.threshold ?? 0,
    ...view.points.map((point) => point.tokens),
    ...view.compactions.map((mark) => mark.before),
  );
  if (view.window === highest) return view.window;
  const step = contextChartStep(
    highest / contextChartStepsY,
    contextChartStepsNice,
  );
  return Math.ceil(highest / step) * step;
}

export function contextChartTicksY(top: number): readonly number[] {
  const step = contextChartStep(
    top / contextChartStepsY,
    contextChartStepsNice,
  );
  const ticks: number[] = [];
  for (
    let value = 0;
    value < top && ticks.length <= contextChartStepsY * 2;
    value += step
  )
    ticks.push(value);
  return [...ticks, top];
}

export function contextChartTicksX(count: number): readonly number[] {
  const step = contextChartStep(
    count / contextChartStepsX,
    contextChartStepsWhole,
  );
  const ticks = [1];
  for (
    let at = step;
    at <= count && ticks.length <= contextChartStepsX * 2;
    at += step
  )
    if (at > 1) ticks.push(at);
  return ticks;
}

export function contextChartBroken(
  points: readonly ContextPoint[],
  compactions: readonly ContextCompactionMark[],
): readonly (readonly ContextPoint[])[] {
  const pieces: ContextPoint[][] = [];
  let piece: ContextPoint[] = [];
  for (const point of points) {
    const previous = piece.at(-1);
    const cut =
      previous !== undefined &&
      compactions.some(
        (mark) =>
          mark.ordinal >= previous.ordinal && mark.ordinal < point.ordinal,
      );
    if (cut) {
      pieces.push(piece);
      piece = [];
    }
    piece.push(point);
  }
  if (piece.length > 0) pieces.push(piece);
  return pieces;
}

export function contextChartRuns(
  points: readonly ContextPoint[],
): readonly (readonly ContextPoint[])[] {
  const runs: ContextPoint[][] = [];
  for (const point of points) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (
      run !== undefined &&
      last !== undefined &&
      point.ordinal === last.ordinal + 1 &&
      point.parent === last.parent
    )
      run.push(point);
    else runs.push([point]);
  }
  return runs;
}

export interface ContextChartScale {
  readonly x: (ordinal: number) => number;
  readonly y: (tokens: number) => number;
}

function contextChartScaleOf(
  plot: ContextChart["plot"],
  count: number,
  top: number,
): ContextChartScale {
  const span = Math.max(count - 1, 1);
  return {
    x: (ordinal) =>
      plot.left + ((ordinal - 1) / span) * (plot.right - plot.left),
    y: (tokens) => plot.bottom - (tokens / top) * (plot.bottom - plot.top),
  };
}

function contextChartRounded(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function contextChartPiece(
  points: readonly ContextPoint[],
  scale: ContextChartScale,
  bottom: number | undefined,
): ContextChartPiece {
  const at = points.map((point) => ({
    x: scale.x(point.ordinal),
    y: scale.y(point.tokens),
  }));
  const line = at
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${contextChartRounded(point.x)} ${contextChartRounded(point.y)}`,
    )
    .join(" ");
  const first = at[0];
  const last = at.at(-1);
  const area =
    bottom === undefined || first === undefined || last === undefined
      ? undefined
      : `${line} L${contextChartRounded(last.x)} ${contextChartRounded(bottom)} L${contextChartRounded(first.x)} ${contextChartRounded(bottom)} Z`;
  const ends = first === undefined || last === undefined ? [] : [first, last];
  return { line, area, ends };
}

const contextChartThresholdBelow = 12;
const contextChartThresholdAbove = 4;

const contextChartLabelAscent = 9;
const contextChartLabelDescent = 3;

function contextChartThresholdLabelY(
  y: number,
  grid: readonly number[],
): number {
  const crossed = (baseline: number): boolean =>
    grid.some(
      (at) =>
        at > baseline - contextChartLabelAscent &&
        at < baseline + contextChartLabelDescent,
    );
  const below = y + contextChartThresholdBelow;
  const above = y - contextChartThresholdAbove;
  return crossed(below) && !crossed(above) ? above : below;
}

export function contextChartOf(
  view: ContextGrowthView,
  width: number,
): ContextChart {
  const plot = {
    left: contextChartInsetLeft,
    right: Math.max(width - contextChartInsetRight, contextChartInsetLeft + 1),
    top: contextChartInsetTop,
    bottom: contextChartHeight - contextChartInsetBottom,
  };
  const count = Math.max(view.count, 1);
  const top = contextChartTop(view);
  const scale = contextChartScaleOf(plot, count, top);
  const main = view.points.filter((point) => point.series === "Main");
  const subagent = view.points.filter((point) => point.series === "Subagent");
  const yTicks = contextChartTicksY(top).map((value) => ({
    at: scale.y(value),
    label: tokenCountText(value),
  }));
  const thresholdY =
    view.threshold === undefined ? undefined : scale.y(view.threshold);
  return {
    width,
    height: contextChartHeight,
    plot,
    yTicks,
    xTicks: contextChartTicksX(count)
      .map((ordinal) => ({
        at: scale.x(ordinal),
        label: contextChartTickX(view, ordinal),
      }))
      .filter(
        (tick, index) =>
          index === 0 || tick.at - plot.left >= contextChartTickFirstRoom,
      ),
    main: contextChartBroken(main, view.compactions).map((piece) =>
      contextChartPiece(piece, scale, plot.bottom),
    ),
    subagent: contextChartRuns(subagent).map((run) =>
      contextChartPiece(run, scale, undefined),
    ),
    threshold:
      view.threshold === undefined || thresholdY === undefined
        ? undefined
        : {
            y: thresholdY,
            label: {
              id: "context-compacts-at",
              args: { tokens: tokenCountText(view.threshold) },
            },
            labelY: contextChartThresholdLabelY(
              thresholdY,
              yTicks.map((tick) => tick.at),
            ),
          },
    compactions: view.compactions.map((mark) => ({
      x: contextChartCompactionX(mark, scale, count),
      label: contextCompactionSaid(mark),
    })),
  };
}

function contextChartCompactionX(
  mark: ContextCompactionMark,
  scale: ContextChartScale,
  count: number,
): number {
  return scale.x(Math.min(Math.max(mark.ordinal + 0.5, 1), count));
}

function contextChartTickX(
  view: ContextGrowthView,
  ordinal: number,
): string | Copy {
  return ordinal === 1
    ? contextAtLabel(view.unit, ordinal)
    : groupedDigits(ordinal);
}

export function contextChartNearest(
  view: ContextGrowthView,
  chart: ContextChart,
  x: number,
): ContextPoint | undefined {
  const scale = contextChartScaleOf(
    chart.plot,
    Math.max(view.count, 1),
    contextChartTop(view),
  );
  let nearest: ContextPoint | undefined = undefined;
  let distance = Number.POSITIVE_INFINITY;
  for (const point of view.points) {
    const away = Math.abs(scale.x(point.ordinal) - x);
    if (away < distance) {
      nearest = point;
      distance = away;
    }
  }
  return nearest;
}

const contextChartTipGap = 8;

export interface ContextChartTipAt {
  readonly x: number;
  readonly y: number;
}

export function contextChartTipAt(
  chart: ContextChart,
  at: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
): ContextChartTipAt {
  const gap = contextChartTipGap;
  const { plot } = chart;
  const level = Math.max(
    plot.top,
    Math.min(at.y - size.height / 2, plot.bottom - size.height),
  );
  if (at.x + gap + size.width <= chart.width)
    return { x: at.x + gap, y: level };
  if (at.x - gap - size.width >= 0)
    return { x: at.x - gap - size.width, y: level };
  const x = Math.max(
    0,
    Math.min(at.x - size.width / 2, chart.width - size.width),
  );
  const above = at.y - gap - size.height;
  return { x, y: above >= 0 ? above : at.y + gap };
}

export function contextChartAt(
  view: ContextGrowthView,
  chart: ContextChart,
  point: ContextPoint,
): { readonly x: number; readonly y: number } {
  const scale = contextChartScaleOf(
    chart.plot,
    Math.max(view.count, 1),
    contextChartTop(view),
  );
  return { x: scale.x(point.ordinal), y: scale.y(point.tokens) };
}
