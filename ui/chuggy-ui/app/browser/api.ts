import {
  hashKey,
  notifyManager,
  onlineManager,
  queryOptions,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  QueryClient,
  QueryKey,
  UseQueryResult,
  keepPreviousData,
} from "@tanstack/react-query";
import {
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { apiPortsOver } from "../core/apiPorts.ts";
import { apiOrThrow } from "../core/apiRequest.ts";
import type { ApiPorts } from "../core/apiRequest.ts";
import type { ConsoleQuery } from "../core/consoleQuery.ts";
import { panelStateFromQuery } from "../core/freshness.ts";
import type { PanelState } from "../core/freshness.ts";
import { AgreementRequiredHeard } from "./agreementGate.ts";
import { apiFetch, sleepMs } from "./ports.ts";
import { useSessionHolder } from "./session.tsx";
import {
  useProjectListRefresh,
  useProjectStreamHolding,
  useProjectStreamHoldingAsked,
} from "./stream.tsx";

export function useApiPorts(): ApiPorts {
  const holder = useSessionHolder();
  const agreementRequired = useContext(AgreementRequiredHeard);
  return useMemo<ApiPorts>(() => {
    const ports = apiPortsOver(holder, apiFetch, sleepMs);
    return agreementRequired === undefined
      ? ports
      : { ...ports, agreementRequired };
  }, [holder, agreementRequired]);
}

export function useApiOnline(): boolean {
  return useSyncExternalStore(
    (changed) => onlineManager.subscribe(changed),
    () => onlineManager.isOnline(),
  );
}

export function panelQueryOptions<T>(
  ports: ApiPorts,
  streamHolding: boolean,
  query: ConsoleQuery<T>,
) {
  return queryOptions({
    queryKey: query.queryKey,
    queryFn: async ({ signal, client }) =>
      apiOrThrow(
        await query.read(ports, signal, client.getQueryData(query.queryKey)),
        (failure) => failure.outcome,
      ),
    refetchInterval: query.polledMs ?? false,
    staleTime: query.kept === "Streamed" && streamHolding ? Infinity : 0,
  });
}

export function panelReadRestarted(client: QueryClient, key: QueryKey): void {
  if (client.isFetching({ queryKey: key, exact: true }) === 0) return;
  void client.invalidateQueries({ queryKey: key, exact: true });
}

export function usePanelQueryOptions(): <T>(
  query: ConsoleQuery<T>,
) => ReturnType<typeof panelQueryOptions<T>> {
  const ports = useApiPorts();
  const streamHolding = useProjectStreamHolding();
  return (query) => panelQueryOptions(ports, streamHolding, query);
}

export function panelQueryState<T>(query: UseQueryResult<T>): PanelState<T> {
  const state = panelStateFromQuery<T>({
    data: query.data,
    error: query.error,
    isPending: query.isPending,
    dataUpdatedAt: query.dataUpdatedAt,
  });
  const retry = (): void => {
    void query.refetch();
  };
  if (state.state === "Failed") return { ...state, retry };
  if (state.state === "Ready" && state.rereadFailed === true)
    return { ...state, retry };
  return state;
}

function usePanelAbsenceKept<T>(
  key: QueryKey,
  query: UseQueryResult<T>,
  state: PanelState<T>,
): PanelState<T> {
  const keyed = hashKey(key);
  const [kept, setKept] = useState<string | undefined>(undefined);
  const stands = state.state === "Pending" || state.state === "Failed";
  if (state.state === "Absent") {
    if (kept !== keyed) setKept(keyed);
  } else if (!stands && kept !== undefined) setKept(undefined);
  return stands && query.isFetched && kept === keyed
    ? { state: "Absent" }
    : state;
}

export type PanelQueryObserved<T> = ConsoleQuery<T> & {
  readonly enabled?: boolean;
  readonly placeholderData?: typeof keepPreviousData;
};

export function usePanelState<T>(query: PanelQueryObserved<T>): PanelState<T>;
export function usePanelState<T, S>(
  query: PanelQueryObserved<T>,
  combine: (state: PanelState<T>, answer: UseQueryResult<T>) => S,
): S;
export function usePanelState<T, S>(
  query: PanelQueryObserved<T>,
  combine?: (state: PanelState<T>, answer: UseQueryResult<T>) => S,
): PanelState<T> | S {
  useProjectListRefresh("list" in query ? query.list : undefined);
  const ports = useApiPorts();
  const streamHolding = useProjectStreamHoldingAsked(query.kept === "Streamed");
  const answer = useQuery({
    ...panelQueryOptions(ports, streamHolding, query),
    enabled: query.enabled ?? true,
    ...(query.placeholderData === undefined
      ? {}
      : { placeholderData: query.placeholderData }),
  });
  const state = usePanelAbsenceKept(
    query.queryKey,
    answer,
    panelQueryState(answer),
  );
  return combine === undefined ? state : combine(state, answer);
}

export function usePanelAnswers(key: QueryKey): number {
  const client = useQueryClient();
  const keyed = hashKey(key);
  const subscribe = useCallback(
    (changed: () => void) =>
      client.getQueryCache().subscribe(
        notifyManager.batchCalls((event) => {
          if (event.query.queryHash === keyed) changed();
        }),
      ),
    [client, keyed],
  );
  return useSyncExternalStore(
    subscribe,
    () => client.getQueryState(key)?.dataUpdateCount ?? 0,
  );
}
