import type { StoredEntry } from "../actor/journal.ts";
import type { Parsed } from "./wire.ts";
import type { DispatchContractPin } from "./dispatchView.ts";

declare const tenantIdBrand: unique symbol;
declare const projectIdBrand: unique symbol;
declare const ownerIdBrand: unique symbol;
declare const recoveryEpochBrand: unique symbol;

export type TenantId = string & { readonly [tenantIdBrand]: true };

export type ProjectId = string & { readonly [projectIdBrand]: true };

export type OwnerId = string & { readonly [ownerIdBrand]: true };

export type RecoveryEpoch = string & { readonly [recoveryEpochBrand]: true };

function asOpaqueIdentity(value: string, what: string): string {
  if (value.length === 0) throw new RangeError(`${what}: an identity is empty`);
  if (!value.isWellFormed()) {
    throw new RangeError(
      `${what}: an unpaired surrogate is not a value a digest can separate`,
    );
  }
  return value;
}

export function asTenantId(value: string): TenantId {
  return asOpaqueIdentity(value, "tenant id") as TenantId;
}

export function asProjectId(value: string): ProjectId {
  return asOpaqueIdentity(value, "project id") as ProjectId;
}

export function asOwnerId(value: string): OwnerId {
  return asOpaqueIdentity(value, "owner id") as OwnerId;
}

export function asRecoveryEpoch(value: string): RecoveryEpoch {
  return asOpaqueIdentity(value, "recovery epoch") as RecoveryEpoch;
}

export interface Partition {
  readonly tenant: TenantId;
  readonly project: ProjectId;
}

export interface NamedPartition extends Partition {
  readonly name: string;
}

export const allLifecycles = [
  "Active",
  "Suspended",
  "IntegrityBlocked",
  "Deleting",
  "Retention",
] as const;

export type Lifecycle = (typeof allLifecycles)[number];

export interface Lease {
  readonly partition: Partition;
  readonly owner: OwnerId;
  readonly fencingEpoch: number;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly head: number;
}

export type Acquired =
  | { readonly acquired: "Granted"; readonly lease: Lease }
  | { readonly acquired: "HeldByAnother"; readonly owner: OwnerId }
  | { readonly acquired: "NotActive"; readonly lifecycle: Lifecycle };

export type Renewed =
  | { readonly renewed: "Extended"; readonly lease: Lease }
  | { readonly renewed: "Fenced"; readonly fencingEpoch: number };

export interface ProjectStanding {
  readonly partition: Partition;
  readonly lifecycle: Lifecycle;
  readonly lifecycleGeneration: number;
  readonly fencingEpoch: number;
  readonly head: number;
}

export interface ProjectStore {
  currentRecoveryEpoch(): Promise<RecoveryEpoch>;

  establishRecoveryEpoch(epoch: RecoveryEpoch): Promise<RecoveryEpoch>;

  createProject(partition: Partition): Promise<ProjectStanding>;

  standing(partition: Partition): Promise<ProjectStanding | undefined>;

  acquire(
    partition: Partition,
    owner: OwnerId,
    leaseSecs: number,
  ): Promise<Acquired>;

  renew(lease: Lease, leaseSecs: number): Promise<Renewed>;

  release(lease: Lease): Promise<void>;

  load(lease: Lease): Promise<Parsed<readonly StoredEntry[]>>;

  loadDispatchContracts?(
    lease: Lease,
  ): Promise<ReadonlyMap<number, DispatchContractPin>>;

  fence(partition: Partition, lifecycle: Lifecycle): Promise<ProjectStanding>;
}
