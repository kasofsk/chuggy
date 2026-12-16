import { ApiOutcomeError } from "./apiRequest.ts";

export const panelQueryRetriesMax = 2;

interface PanelQueryStatus {
  readonly state: { readonly status: string };
}

export function panelQueryFailedRefetched(query: PanelQueryStatus): boolean {
  return query.state.status === "error";
}

export function panelQueryRetried(failures: number, error: unknown): boolean {
  if (failures >= panelQueryRetriesMax) return false;
  if (!(error instanceof ApiOutcomeError)) return false;
  switch (error.result.outcome) {
    case "Unreachable":
    case "Fault":
      return true;
    case "Absent":
    case "Rejected":
    case "Conflict":
    case "Unauthenticated":
    case "Retryable":
    case "Unreadable":
      return false;
  }
}

export const panelQueryDefaults = {
  refetchOnWindowFocus: panelQueryFailedRefetched,
  refetchOnReconnect: panelQueryFailedRefetched,
  retry: panelQueryRetried,
} as const;
