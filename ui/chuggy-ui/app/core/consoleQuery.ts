import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { ProjectChangeKind } from "../../../../src/contract/events.ts";
import type { ApiPorts, ApiResult } from "./apiRequest.ts";
import {
  callerResourceKey,
  projectPartitionResourceKey,
  projectResourceKey,
  projectStreamedNamed,
  projectsInventoryKey,
  tenantResourceKey,
} from "./projectQueryKeys.ts";
import type {
  ProjectList,
  ProjectQueryKey,
  ProjectQueryKeyOf,
} from "./projectQueryKeys.ts";

export type ConsoleQueryKept = "Streamed" | "Read";

export type ConsoleRead<T> = (
  ports: ApiPorts,
  signal: AbortSignal,
  held: T | undefined,
) => Promise<ApiResult<T>>;

export interface ConsoleResourceQuery<T> {
  readonly queryKey: ProjectQueryKeyOf<T>;
  readonly read: ConsoleRead<T>;
  readonly kept: ConsoleQueryKept;
  readonly polledMs: number | undefined;
}

export interface ConsoleListQuery<T> {
  readonly queryKey: ProjectQueryKeyOf<T>;
  readonly list: ProjectList<T>;
  readonly read: ConsoleRead<T>;
  readonly kept: "Read";
  readonly polledMs: number | undefined;
}

export type ConsoleQuery<T> = ConsoleResourceQuery<T> | ConsoleListQuery<T>;

function consoleResourceQueryOf<T>(
  key: ProjectQueryKey,
  read: ConsoleRead<T>,
  polledMs: number | undefined,
  kept: ConsoleQueryKept = "Read",
): ConsoleResourceQuery<T> {
  return {
    queryKey: key as ProjectQueryKeyOf<T>,
    read,
    kept,
    polledMs,
  };
}

export function consoleProjectQuery<T>(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  resource: string,
  read: ConsoleRead<T>,
  polledMs?: number,
  kept: ConsoleQueryKept = "Read",
): ConsoleResourceQuery<T> {
  if (kept === "Streamed" && !projectStreamedNamed(kind, resource))
    throw new Error(
      `a ${kind} read of ${resource} is kept, and no frame names it`,
    );
  return consoleResourceQueryOf(
    projectResourceKey(partition, kind, resource),
    read,
    polledMs,
    kept,
  );
}

export function consolePartitionQuery<T>(
  partition: PartitionIdentity,
  resource: string,
  read: ConsoleRead<T>,
  polledMs?: number,
): ConsoleResourceQuery<T> {
  return consoleResourceQueryOf(
    projectPartitionResourceKey(partition, resource),
    read,
    polledMs,
  );
}

export function consoleListQuery<T>(
  list: ProjectList<T>,
  read: ConsoleRead<T>,
  polledMs?: number,
): ConsoleListQuery<T> {
  return { queryKey: list.key, list, read, kept: "Read", polledMs };
}

export function consoleTenantQuery<T>(
  tenant: string,
  resource: string,
  read: ConsoleRead<T>,
  polledMs?: number,
): ConsoleResourceQuery<T> {
  return consoleResourceQueryOf(
    tenantResourceKey(tenant, resource),
    read,
    polledMs,
  );
}

export function consoleCallerQuery<T>(
  resource: string,
  read: ConsoleRead<T>,
  polledMs?: number,
): ConsoleResourceQuery<T> {
  return consoleResourceQueryOf(callerResourceKey(resource), read, polledMs);
}

export function consoleInventoryQuery<T>(
  read: ConsoleRead<T>,
): ConsoleResourceQuery<T> {
  return consoleResourceQueryOf(projectsInventoryKey(), read, undefined);
}
