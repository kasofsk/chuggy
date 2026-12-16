import { hashKey, useQueryClient } from "@tanstack/react-query";
import type { Query, QueryClient } from "@tanstack/react-query";
import {
  createContext,
  use,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { ProjectChangeKind } from "../../../../src/contract/events.ts";
import { apiBearerOver } from "../core/apiPorts.ts";
import { projectCacheCommands } from "../core/projectCacheCommands.ts";
import type {
  ProjectCacheCommand,
  ProjectResourceArrival,
} from "../core/projectCacheCommands.ts";
import { runProjectFallback } from "../core/projectFallback.ts";
import type { ProjectFallbackTick } from "../core/projectFallback.ts";
import {
  openProjectStream,
  projectStreamCarrying,
  projectStreamHeldInitial,
  projectStreamHolding,
} from "../core/projectStream.ts";
import type {
  ProjectStreamHeld,
  ProjectStreamStatus,
} from "../core/projectStream.ts";
import { projectPartitionKey } from "../core/projectQueryKeys.ts";
import type {
  ProjectList,
  ProjectListChange,
  ProjectListRefresh,
  ProjectQueryKey,
} from "../core/projectQueryKeys.ts";
import type { StreamPorts } from "../core/streamConnection.ts";
import { consoleOutdatedHeard } from "./consoleOutdated.ts";
import { deadlineMs, logWarned, nowMs, sleepMs, streamFetch } from "./ports.ts";
import { useSessionGeneration, useSessionHolder } from "./session.tsx";
import { useConsoleDispatch } from "./store.ts";

export const projectListFoldsMax = 32;
export const streamGraceMs = 10_000;

interface ProjectListRegistration {
  readonly kind: ProjectChangeKind;
  readonly key: ProjectQueryKey;
  readonly refresh: () => ProjectListRefresh<unknown>;
}

interface ProjectStreamWiring {
  readonly ports: StreamPorts;
  readonly folds: Set<ProjectListRegistration>;
}

interface ProjectStreamSaying {
  readonly status: ProjectStreamStatus;
  readonly lapsed: boolean;
  readonly fallbackExhausted: boolean;
}

const streamStatusInitial: ProjectStreamStatus = {
  connection: "Opening",
  source: "unknown",
  cause: undefined,
  answered: false,
};

const ProjectStreamContext = createContext<ProjectStreamWiring | undefined>(
  undefined,
);

const ProjectStreamSayingContext = createContext<
  ProjectStreamSaying | undefined
>(undefined);

function applyListRefresh(
  client: QueryClient,
  registered: ProjectListRegistration,
  change: ProjectListChange,
): void {
  const refresh = registered.refresh();
  switch (refresh.refresh) {
    case "Fold":
      client.setQueryData(registered.key, (previous: unknown) =>
        refresh.fold(previous, change),
      );
      return;
    case "FoldElseReread":
      if (refresh.rereads(client.getQueryData(registered.key), change))
        void client.invalidateQueries({
          queryKey: registered.key,
          exact: true,
        });
      else
        client.setQueryData(registered.key, (previous: unknown) =>
          refresh.fold(previous, change),
        );
      return;
    case "Reread":
      void client.invalidateQueries({
        queryKey: registered.key,
        exact: true,
      });
      return;
    case "RereadNamed":
      if (refresh.names(change, client.getQueryData(registered.key)))
        void client.invalidateQueries({
          queryKey: registered.key,
          exact: true,
        });
      return;
  }
}

export function applyResourceArrival(
  client: QueryClient,
  key: ProjectQueryKey,
  arrival: ProjectResourceArrival,
): void {
  switch (arrival.arrival) {
    case "Write":
      client.setQueryData(key, arrival.representation);
      return;
    case "Keep":
      return;
    case "Reread":
      void client.invalidateQueries({ queryKey: key, exact: true });
      return;
  }
}

function applyCommand(
  client: QueryClient,
  folds: ReadonlySet<ProjectListRegistration>,
  command: ProjectCacheCommand,
): void {
  switch (command.command) {
    case "WriteResource":
      client.setQueryData(command.key, command.representation);
      return;
    case "ReviseResource":
      applyResourceArrival(
        client,
        command.key,
        command.revise(client.getQueryData(command.key)),
      );
      return;
    case "RereadResource":
      void client.invalidateQueries({ queryKey: command.key, exact: true });
      return;
    case "InvalidatePartition":
      void client.invalidateQueries({ queryKey: command.key });
      return;
    case "FoldLists": {
      const change = {
        resource: command.resource,
        representation: command.representation,
      };
      const applied = new Set<string>();
      for (const registered of folds) {
        if (registered.kind !== command.kind) continue;
        const keyed = hashKey(registered.key);
        if (applied.has(keyed)) continue;
        applied.add(keyed);
        applyListRefresh(client, registered, change);
      }
      return;
    }
    default:
      return;
  }
}

function useStreamConnection(
  partition: PartitionIdentity,
  folds: ReadonlySet<ProjectListRegistration>,
  ports: StreamPorts,
): ProjectStreamStatus {
  const client = useQueryClient();
  const dispatch = useConsoleDispatch();
  const generation = useSessionGeneration();
  const [status, setStatus] =
    useState<ProjectStreamStatus>(streamStatusInitial);
  const { tenant, project } = partition;

  const held = useRef<ProjectStreamHeld>(projectStreamHeldInitial());
  useEffect(() => {
    held.current = projectStreamHeldInitial();
  }, [tenant, project]);

  useEffect(() => {
    const opened = openProjectStream(
      ports,
      { tenant, project },
      {
        onEvent: (event) => {
          for (const command of projectCacheCommands(
            { tenant, project },
            event,
          ))
            applyCommand(client, folds, command);
        },
        onStatus: setStatus,
        onSkipped: () => {
          dispatch(consoleOutdatedHeard());
          void client.invalidateQueries({
            queryKey: projectPartitionKey({ tenant, project }),
          });
        },
      },
      held.current,
    );
    return () => {
      opened.stop();
    };
  }, [ports, client, dispatch, folds, tenant, project, generation]);
  return status;
}

function useStreamLapsed(
  partition: PartitionIdentity,
  carrying: boolean,
): boolean {
  const [lapsed, setLapsed] = useState(false);
  const { tenant, project } = partition;
  useEffect(() => {
    if (carrying) return;
    const controller = new AbortController();
    sleepMs(streamGraceMs, controller.signal).then(
      () => {
        setLapsed(true);
      },
      () => undefined,
    );
    return () => {
      controller.abort();
      setLapsed(false);
    };
  }, [carrying, tenant, project]);
  return lapsed;
}

function streamFallbackTick(queries: readonly Query[]): ProjectFallbackTick {
  return queries.length > 0 &&
    queries.every((query) => query.state.status === "error")
    ? "Failed"
    : "Read";
}

function useStreamFallback(
  partition: PartitionIdentity,
  lapsed: boolean,
): boolean {
  const client = useQueryClient();
  const [exhausted, setExhausted] = useState(false);
  const { tenant, project } = partition;
  useEffect(() => {
    if (!lapsed) return;
    const controller = new AbortController();
    const queryKey = projectPartitionKey({ tenant, project });
    void runProjectFallback(
      { sleepMs },
      async () => {
        await client.invalidateQueries({ queryKey });
        return streamFallbackTick(
          client.getQueryCache().findAll({ queryKey, type: "active" }),
        );
      },
      controller.signal,
    ).then((end) => {
      if (end === "Exhausted") setExhausted(true);
    });
    return () => {
      controller.abort();
      setExhausted(false);
    };
  }, [client, lapsed, tenant, project]);
  return exhausted;
}

function useStreamRecovered(
  partition: PartitionIdentity,
  carrying: boolean,
): void {
  const client = useQueryClient();
  const { tenant, project } = partition;
  const carried = useRef(false);
  useEffect(() => {
    carried.current = false;
  }, [tenant, project]);
  useEffect(() => {
    if (!carrying) return;
    if (carried.current)
      void client.invalidateQueries({
        queryKey: projectPartitionKey({ tenant, project }),
        predicate: (query) => query.state.status === "error",
      });
    carried.current = true;
  }, [client, carrying, tenant, project]);
}

function useStreamPortsMade(
  transport: StreamPorts["fetch"] | undefined,
): StreamPorts {
  const holder = useSessionHolder();
  const fetch = transport ?? streamFetch;
  return useMemo<StreamPorts>(
    () => ({
      fetch,
      bearer: apiBearerOver(holder),
      sleepMs,
      deadlineMs,
      nowMs,
    }),
    [fetch, holder],
  );
}

export function ProjectStreamProvider(props: {
  readonly partition: PartitionIdentity;
  readonly transport?: StreamPorts["fetch"];
  readonly children: ReactNode;
}): ReactNode {
  const folds = useMemo(() => new Set<ProjectListRegistration>(), []);
  const ports = useStreamPortsMade(props.transport);
  const status = useStreamConnection(props.partition, folds, ports);
  const carrying = projectStreamCarrying(status);
  const lapsed = useStreamLapsed(props.partition, carrying);
  const fallbackExhausted = useStreamFallback(props.partition, lapsed);
  useStreamRecovered(props.partition, carrying);
  const wiring = useMemo<ProjectStreamWiring>(
    () => ({ ports, folds }),
    [ports, folds],
  );
  const saying = useMemo<ProjectStreamSaying>(
    () => ({ status, lapsed, fallbackExhausted }),
    [status, lapsed, fallbackExhausted],
  );
  return (
    <ProjectStreamContext.Provider value={wiring}>
      <ProjectStreamSayingContext.Provider value={saying}>
        {props.children}
      </ProjectStreamSayingContext.Provider>
    </ProjectStreamContext.Provider>
  );
}

function useProjectStreamSaying(): ProjectStreamSaying {
  const saying = useContext(ProjectStreamSayingContext);
  if (saying === undefined)
    throw new Error("the stream was read outside the provider that holds it");
  return saying;
}

export function useProjectStreamStatus(): ProjectStreamStatus {
  return useProjectStreamSaying().status;
}

export function useProjectStreamHolding(): boolean {
  const saying = useContext(ProjectStreamSayingContext);
  return saying !== undefined && projectStreamHolding(saying.status);
}

export function useProjectStreamHoldingAsked(asked: boolean): boolean {
  if (!asked) return false;
  const saying = use(ProjectStreamSayingContext);
  return saying !== undefined && projectStreamHolding(saying.status);
}

export function useProjectStreamLapsed(): boolean {
  return useProjectStreamSaying().lapsed;
}

const StreamPortsContext = createContext<StreamPorts | undefined>(undefined);

export function StreamPortsProvider(props: {
  readonly transport?: StreamPorts["fetch"];
  readonly children: ReactNode;
}): ReactNode {
  const ports = useStreamPortsMade(props.transport);
  return (
    <StreamPortsContext.Provider value={ports}>
      {props.children}
    </StreamPortsContext.Provider>
  );
}

export function useStreamPorts(): StreamPorts {
  const project = useContext(ProjectStreamContext);
  const outside = useContext(StreamPortsContext);
  const ports = project?.ports ?? outside;
  if (ports === undefined)
    throw new Error("a stream was opened outside a provider of its ports");
  return ports;
}

export function useProjectFallbackExhausted(): boolean {
  return useProjectStreamSaying().fallbackExhausted;
}

function projectListRefreshErased<T>(
  current: ProjectListRefresh<T>,
): ProjectListRefresh<unknown> {
  switch (current.refresh) {
    case "Reread":
      return current;
    case "RereadNamed":
      return {
        refresh: "RereadNamed",
        names: (change, previous) =>
          current.names(change, previous as T | undefined),
      };
    case "Fold":
      return {
        refresh: "Fold",
        fold: (previous, change) =>
          current.fold(previous as T | undefined, change),
      };
    case "FoldElseReread":
      return {
        refresh: "FoldElseReread",
        fold: (previous, change) =>
          current.fold(previous as T | undefined, change),
        rereads: (previous, change) =>
          current.rereads(previous as T | undefined, change),
      };
  }
}

export function useProjectListRefresh<T>(
  list: ProjectList<T> | undefined,
): void {
  const wiring = useContext(ProjectStreamContext);
  if (list !== undefined && wiring === undefined)
    throw new Error("the stream was read outside the provider that holds it");
  const folds = wiring?.folds;
  const held = useRef(list);
  useEffect(() => {
    held.current = list;
  }, [list]);
  const kind = list?.kind;
  const named = list === undefined ? undefined : JSON.stringify(list.key);
  const alongside =
    list === undefined
      ? ""
      : (Object.keys(list.alongside) as ProjectChangeKind[]).sort().join(",");
  useEffect(() => {
    if (folds === undefined || kind === undefined || named === undefined)
      return;
    if (folds.size >= projectListFoldsMax)
      logWarned(
        `more than ${String(projectListFoldsMax)} list folds are registered, which is a leak`,
      );
    const key = JSON.parse(named) as ProjectQueryKey;
    const registrations: ProjectListRegistration[] = [
      {
        kind,
        key,
        refresh: () => projectListRefreshHeld(held.current?.refresh),
      },
      ...(alongside === ""
        ? []
        : (alongside.split(",") as ProjectChangeKind[])
      ).map((other): ProjectListRegistration => ({
        kind: other,
        key,
        refresh: () => projectListRefreshHeld(held.current?.alongside[other]),
      })),
    ];
    for (const registration of registrations) folds.add(registration);
    return () => {
      for (const registration of registrations) folds.delete(registration);
    };
  }, [folds, kind, named, alongside]);
}

function projectListRefreshHeld<T>(
  refresh: ProjectListRefresh<T> | undefined,
): ProjectListRefresh<unknown> {
  return refresh === undefined
    ? { refresh: "Fold", fold: (previous) => previous }
    : projectListRefreshErased(refresh);
}
