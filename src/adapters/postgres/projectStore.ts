import type pg from "pg";

import type { StoredEntry } from "../../actor/journal.ts";
import type {
  Acquired,
  Lease,
  Lifecycle,
  OwnerId,
  Partition,
  ProjectStanding,
  ProjectStore,
  RecoveryEpoch,
  Renewed,
} from "../../interpreter/projectStore.ts";
import type { Parsed } from "../../interpreter/wire.ts";
import {
  postgresJournalDispatchContracts,
  postgresJournalLoad,
} from "./journal.ts";
import {
  postgresOwnershipAcquire,
  postgresOwnershipCreate,
  postgresOwnershipEpoch,
  postgresOwnershipEstablishEpoch,
  postgresOwnershipFence,
  postgresOwnershipRelease,
  postgresOwnershipRenew,
  postgresOwnershipStanding,
} from "./ownership.ts";
import { postgresTransaction } from "./pool.ts";

export function postgresProjectStore(pool: pg.Pool): ProjectStore {
  return {
    currentRecoveryEpoch: (): Promise<RecoveryEpoch> =>
      postgresTransaction(pool, postgresOwnershipEpoch),

    establishRecoveryEpoch: (epoch: RecoveryEpoch): Promise<RecoveryEpoch> =>
      postgresTransaction(pool, (client) =>
        postgresOwnershipEstablishEpoch(client, epoch),
      ),

    createProject: (partition: Partition): Promise<ProjectStanding> =>
      postgresOwnershipCreate(pool, partition),

    standing: (partition: Partition): Promise<ProjectStanding | undefined> =>
      postgresOwnershipStanding(pool, partition),

    acquire: (
      partition: Partition,
      owner: OwnerId,
      leaseSecs: number,
    ): Promise<Acquired> =>
      postgresOwnershipAcquire(pool, partition, owner, leaseSecs),

    renew: (lease: Lease, leaseSecs: number): Promise<Renewed> =>
      postgresOwnershipRenew(pool, lease, leaseSecs),

    release: (lease: Lease): Promise<void> =>
      postgresOwnershipRelease(pool, lease),

    load: (lease: Lease): Promise<Parsed<readonly StoredEntry[]>> =>
      postgresJournalLoad(pool, lease),

    loadDispatchContracts: (lease) =>
      postgresJournalDispatchContracts(pool, lease),

    fence: (
      partition: Partition,
      lifecycle: Lifecycle,
    ): Promise<ProjectStanding> =>
      postgresOwnershipFence(pool, partition, lifecycle),
  };
}
