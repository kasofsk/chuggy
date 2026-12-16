import { ApiOutcomeError } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import type { ApiFailure } from "./apiRequest.ts";
import { agoText } from "./figures.ts";
import { failureOfThrown } from "./failureWords.ts";

export const freshnessStaleAfterMs = 60_000;

export type PanelState<T> =
  | { readonly state: "Pending" }
  | {
      readonly state: "Ready";
      readonly value: T;
      readonly observedAtMs: number | undefined;
      readonly rereadFailed?: boolean;
      readonly retry?: () => void;
    }
  | { readonly state: "Absent" }
  | {
      readonly state: "Failed";
      readonly failure: ApiFailure;
      readonly retry?: () => void;
    };

export function readValue<T>(state: PanelState<T>): T | undefined {
  return state.state === "Ready" ? state.value : undefined;
}

export function panelObservedAtMs(
  value: unknown,
  dataUpdatedAtMs: number | undefined,
): number | undefined {
  if (value !== null && typeof value === "object" && "observedAt" in value) {
    const stated = (value as { readonly observedAt: unknown }).observedAt;
    if (typeof stated === "string") {
      const parsed = Date.parse(stated);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return dataUpdatedAtMs;
}

export interface PanelQuery<T> {
  readonly data: T | undefined;
  readonly error: unknown;
  readonly isPending: boolean;
  readonly dataUpdatedAt: number;
}

function panelFailure(error: unknown): ApiFailure | undefined {
  if (error instanceof ApiOutcomeError) return error.result;
  if (error === null || error === undefined) return undefined;
  return failureOfThrown(error);
}

export function panelStateFromQuery<T>(query: PanelQuery<T>): PanelState<T> {
  const failure = panelFailure(query.error);
  if (failure?.outcome === "Absent") return { state: "Absent" };
  if (!query.isPending && query.data !== undefined) {
    const observedAtMs = panelObservedAtMs(
      query.data,
      query.dataUpdatedAt === 0 ? undefined : query.dataUpdatedAt,
    );
    return failure === undefined
      ? { state: "Ready", value: query.data, observedAtMs }
      : { state: "Ready", value: query.data, observedAtMs, rereadFailed: true };
  }
  if (failure !== undefined) return { state: "Failed", failure };
  return { state: "Pending" };
}

export function freshnessLabel(
  nowMs: number,
  observedAtMs: number | undefined,
): Copy {
  if (observedAtMs === undefined) return { id: "panel-freshness-unknown" };
  return {
    id: "panel-freshness-ago",
    args: { ago: agoText(nowMs, observedAtMs) },
  };
}

export function freshnessIsStale(
  nowMs: number,
  observedAtMs: number | undefined,
): boolean {
  return (
    observedAtMs === undefined || nowMs - observedAtMs >= freshnessStaleAfterMs
  );
}
