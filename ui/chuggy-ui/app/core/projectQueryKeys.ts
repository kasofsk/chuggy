import type { DataTag } from "@tanstack/query-core";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { ProjectChangeKind } from "../../../../src/contract/events.ts";

export const projectQueryScope = "project";
export const projectsQueryScope = "projects";
export const tenantQueryScope = "tenant";
export const callerQueryScope = "caller";
export const projectListMarker = "list";
export const projectPartitionMarker = "partition";

export type ProjectQueryKey = readonly unknown[];

export type ProjectQueryKeyOf<T> = DataTag<ProjectQueryKey, T>;

export function projectsInventoryKey(): ProjectQueryKey {
  return [projectsQueryScope];
}

export function tenantResourceKey(
  tenant: string,
  resource: string,
): ProjectQueryKey {
  return [tenantQueryScope, tenant, resource];
}

export function callerResourceKey(resource: string): ProjectQueryKey {
  return [callerQueryScope, resource];
}

export function projectPartitionKey(
  partition: PartitionIdentity,
): ProjectQueryKey {
  return [projectQueryScope, partition.tenant, partition.project];
}

export function projectResourceKey(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  resource: string,
): ProjectQueryKey {
  return [...projectPartitionKey(partition), kind, resource];
}

export function projectPartitionResourceKey(
  partition: PartitionIdentity,
  resource: string,
): ProjectQueryKey {
  return [...projectPartitionKey(partition), projectPartitionMarker, resource];
}

const projectStreamedTicket = /^[1-9][0-9]*$/u;
const projectStreamedIdentity = /^[^/=]+$/u;

export const projectStreamedResources: Readonly<
  Partial<Record<ProjectChangeKind, RegExp>>
> = {
  Ticket: projectStreamedTicket,
  Draft: projectStreamedTicket,
  Configuration: projectStreamedIdentity,
  Operation: projectStreamedIdentity,
  Execution: projectStreamedIdentity,
};

export function projectStreamedNamed(
  kind: ProjectChangeKind,
  resource: string,
): boolean {
  const pattern = projectStreamedResources[kind];
  return (
    pattern !== undefined &&
    resource !== projectListMarker &&
    pattern.test(resource)
  );
}

function projectListKey(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  name: string,
): ProjectQueryKey {
  return [...projectPartitionKey(partition), kind, projectListMarker, name];
}

export interface ProjectListChange {
  readonly resource: string;
  readonly representation: unknown;
}

export type ProjectListRefresh<T> =
  | {
      readonly refresh: "Fold";
      readonly fold: (
        previous: T | undefined,
        change: ProjectListChange,
      ) => T | undefined;
    }
  | { readonly refresh: "Reread" }
  | {
      readonly refresh: "FoldElseReread";
      readonly fold: (
        previous: T | undefined,
        change: ProjectListChange,
      ) => T | undefined;
      readonly rereads: (
        previous: T | undefined,
        change: ProjectListChange,
      ) => boolean;
    }
  | {
      readonly refresh: "RereadNamed";
      readonly names: (
        change: ProjectListChange,
        previous: T | undefined,
      ) => boolean;
    };

const projectListWitness: unique symbol = Symbol("projectListWitness");

export type ProjectListFold<T> = (
  previous: T | undefined,
  change: ProjectListChange,
) => T | undefined;

export interface ProjectList<T> {
  readonly kind: ProjectChangeKind;
  readonly key: ProjectQueryKeyOf<T>;
  readonly refresh: ProjectListRefresh<T>;
  readonly alongside: Partial<Record<ProjectChangeKind, ProjectListRefresh<T>>>;
  readonly [projectListWitness]: true;
}

function projectListOf<T>(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  name: string,
  refresh: ProjectListRefresh<T>,
): ProjectList<T> {
  return {
    kind,
    key: projectListKey(partition, kind, name) as ProjectQueryKeyOf<T>,
    refresh,
    alongside: {},
    [projectListWitness]: true,
  };
}

export function projectListFolded<T>(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  name: string,
  fold: (previous: T | undefined, change: ProjectListChange) => T | undefined,
): ProjectList<T> {
  return projectListOf(partition, kind, name, { refresh: "Fold", fold });
}

export function projectListFoldedElseReread<T>(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  name: string,
  fold: (previous: T | undefined, change: ProjectListChange) => T | undefined,
  rereads: (previous: T | undefined, change: ProjectListChange) => boolean,
): ProjectList<T> {
  return projectListOf(partition, kind, name, {
    refresh: "FoldElseReread",
    fold,
    rereads,
  });
}

export function projectListReread<T>(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  name: string,
): ProjectList<T> {
  return projectListOf(partition, kind, name, { refresh: "Reread" });
}

export function projectListRereadNamed<T>(
  partition: PartitionIdentity,
  kind: ProjectChangeKind,
  name: string,
  names: (change: ProjectListChange, previous: T | undefined) => boolean,
): ProjectList<T> {
  return projectListOf(partition, kind, name, {
    refresh: "RereadNamed",
    names,
  });
}

export function projectListAlongside<T>(
  list: ProjectList<T>,
  kind: ProjectChangeKind,
  fold: ProjectListFold<T>,
): ProjectList<T> {
  return projectListAlongsideOf(list, kind, { refresh: "Fold", fold });
}

export function projectListAlongsideReread<T>(
  list: ProjectList<T>,
  kind: ProjectChangeKind,
): ProjectList<T> {
  return projectListAlongsideOf(list, kind, { refresh: "Reread" });
}

function projectListAlongsideOf<T>(
  list: ProjectList<T>,
  kind: ProjectChangeKind,
  refresh: ProjectListRefresh<T>,
): ProjectList<T> {
  if (kind === list.kind)
    throw new RangeError(`a list's own kind ${kind} folds by its own refresh`);
  return { ...list, alongside: { ...list.alongside, [kind]: refresh } };
}
