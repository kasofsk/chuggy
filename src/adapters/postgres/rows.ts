import { asSafeInteger } from "../../domain/ids.ts";
import {
  asPublicInstant,
  type PublicInstant,
} from "../../interpreter/publicResource.ts";
import {
  allLifecycles,
  asOwnerId,
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type Lease,
  type Lifecycle,
  type Partition,
  type ProjectStanding,
} from "../../interpreter/projectStore.ts";

export interface ProjectRow {
  readonly tenant: string;
  readonly project: string;
  readonly lifecycle: string;
  readonly lifecycle_generation: string;
  readonly fencing_epoch: string;
  readonly head: string;
  readonly owner: string | null;
  readonly recovery_epoch: string | null;
  readonly lease_live: boolean | null;
}

export function projectRowCounter(value: string, what: string): number {
  const counter = Number(value);
  asSafeInteger(counter, what);
  return counter;
}

export function projectRowInstant(
  value: string | null,
  what: string,
): PublicInstant {
  if (value === null) throw new Error(`project row: ${what} is null`);
  return asPublicInstant(value);
}

export function projectRowLifecycle(value: string): Lifecycle {
  const found = allLifecycles.find((lifecycle) => lifecycle === value);
  if (found === undefined) {
    throw new Error(`project row: ${value} is not a lifecycle this code knows`);
  }
  return found;
}

export function projectRowPartition(row: ProjectRow): Partition {
  return { tenant: asTenantId(row.tenant), project: asProjectId(row.project) };
}

export function projectRowStanding(row: ProjectRow): ProjectStanding {
  return {
    partition: projectRowPartition(row),
    lifecycle: projectRowLifecycle(row.lifecycle),
    lifecycleGeneration: projectRowCounter(
      row.lifecycle_generation,
      "lifecycle generation",
    ),
    fencingEpoch: projectRowCounter(row.fencing_epoch, "fencing epoch"),
    head: projectRowCounter(row.head, "journal head"),
  };
}

export function projectRowLease(row: ProjectRow): Lease | undefined {
  if (!row.lease_live || row.owner === null || row.recovery_epoch === null) {
    return undefined;
  }
  return {
    partition: projectRowPartition(row),
    owner: asOwnerId(row.owner),
    fencingEpoch: projectRowCounter(row.fencing_epoch, "fencing epoch"),
    recoveryEpoch: asRecoveryEpoch(row.recovery_epoch),
    head: projectRowCounter(row.head, "journal head"),
  };
}

export function projectRowHonours(row: ProjectRow, lease: Lease): boolean {
  const current = projectRowLease(row);
  return (
    current !== undefined &&
    current.owner === lease.owner &&
    current.fencingEpoch === lease.fencingEpoch &&
    current.recoveryEpoch === lease.recoveryEpoch
  );
}
