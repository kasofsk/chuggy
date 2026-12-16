import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  asRecoveryEpoch,
  type Acquired,
  type Lease,
  type Lifecycle,
  type OwnerId,
  type Partition,
  type ProjectStanding,
  type RecoveryEpoch,
  type Renewed,
} from "../../interpreter/projectStore.ts";
import { postgresTransaction } from "./pool.ts";
import {
  projectRowHonours,
  projectRowLease,
  projectRowStanding,
  type ProjectRow,
} from "./rows.ts";

export async function postgresOwnershipEpoch(
  client: pg.PoolClient,
): Promise<RecoveryEpoch> {
  const found = await client.query<{ epoch: string }>(
    sql`SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1`,
  );
  const latest = found.rows[0];
  if (latest === undefined) {
    throw new Error(
      "postgres ownership: this database has no recovery epoch, so no lease can be issued under one",
    );
  }
  return asRecoveryEpoch(latest.epoch);
}

export async function postgresOwnershipEstablishEpoch(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
): Promise<RecoveryEpoch> {
  const written = await client.query<{ epoch: string }>(
    sql`INSERT INTO recovery_epoch (epoch) VALUES (${epoch}) ON CONFLICT (epoch) DO NOTHING RETURNING epoch`,
  );
  const row = written.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres ownership: recovery epoch ${epoch} was already established, and an epoch is never reused`,
    );
  }
  return asRecoveryEpoch(row.epoch);
}

export async function postgresOwnershipHonours(
  client: pg.PoolClient,
  row: ProjectRow,
  lease: Lease,
): Promise<boolean> {
  if (!projectRowHonours(row, lease)) return false;
  return (await postgresOwnershipEpoch(client)) === lease.recoveryEpoch;
}

export async function postgresOwnershipLock(
  client: pg.PoolClient,
  partition: Partition,
): Promise<ProjectRow | undefined> {
  const found = await client.query<ProjectRow>(
    sql`SELECT p.tenant, p.project, p.lifecycle, p.lifecycle_generation,
           p.fencing_epoch, p.head, p.owner, p.recovery_epoch,
           (p.owner IS NOT NULL AND p.lease_expires_at > now()) IS TRUE AS lease_live
      FROM project p
     WHERE p.tenant = ${partition.tenant} AND p.project = ${partition.project}
       FOR UPDATE`,
  );
  return found.rows[0];
}

export async function postgresOwnershipLockKnown(
  client: pg.PoolClient,
  partition: Partition,
): Promise<ProjectRow> {
  const row = await postgresOwnershipLock(client, partition);
  if (row === undefined) {
    throw new Error(
      `postgres ownership: ${partition.tenant}/${partition.project} was never provisioned`,
    );
  }
  return row;
}

export async function postgresOwnershipCreate(
  pool: pg.Pool,
  partition: Partition,
): Promise<ProjectStanding> {
  return postgresTransaction(pool, async (client) => {
    await client.query(
      sql`INSERT INTO tenant (tenant, display_name) VALUES (${partition.tenant}, ${partition.tenant}) ON CONFLICT (tenant) DO NOTHING`,
    );
    await client.query(
      sql`INSERT INTO project (tenant, project, lifecycle) VALUES (${partition.tenant}, ${partition.project}, 'Active') ON CONFLICT (tenant, project) DO NOTHING`,
    );
    return projectRowStanding(
      await postgresOwnershipLockKnown(client, partition),
    );
  });
}

export async function postgresOwnershipStanding(
  pool: pg.Pool,
  partition: Partition,
): Promise<ProjectStanding | undefined> {
  const found = await pool.query<ProjectRow>(
    sql`SELECT p.tenant, p.project, p.lifecycle, p.lifecycle_generation,
           p.fencing_epoch, p.head, p.owner, p.recovery_epoch,
           (p.owner IS NOT NULL AND p.lease_expires_at > now()) IS TRUE AS lease_live
      FROM project p
     WHERE p.tenant = ${partition.tenant} AND p.project = ${partition.project}`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : projectRowStanding(row);
}

function postgresOwnershipRequireLeaseSecs(leaseSecs: number): void {
  if (!Number.isFinite(leaseSecs) || leaseSecs <= 0) {
    throw new RangeError(
      `postgres ownership: leaseSecs is ${String(leaseSecs)}, and a lease is granted for a positive finite number of seconds`,
    );
  }
}

async function postgresOwnershipGrant(
  client: pg.PoolClient,
  partition: Partition,
  owner: OwnerId,
  leaseSecs: number,
): Promise<Lease> {
  const epoch = await postgresOwnershipEpoch(client);
  const granted = await client.query<ProjectRow>(
    sql`UPDATE project
        SET owner = ${owner},
            lease_expires_at = now() + make_interval(secs => ${leaseSecs}::double precision),
            fencing_epoch = fencing_epoch + 1,
            recovery_epoch = ${epoch}
      WHERE tenant = ${partition.tenant} AND project = ${partition.project}
      RETURNING tenant, project, lifecycle, lifecycle_generation,
                fencing_epoch, head, owner, recovery_epoch,
                (owner IS NOT NULL AND lease_expires_at > now()) IS TRUE AS lease_live`,
  );
  const lease = projectRowLease(postgresOwnershipRow(granted));
  if (lease === undefined) {
    throw new Error(
      `postgres ownership: ${partition.tenant}/${partition.project} accepted a lease and then reported none`,
    );
  }
  return lease;
}

function postgresOwnershipRow(result: pg.QueryResult<ProjectRow>): ProjectRow {
  const row = result.rows[0];
  if (row === undefined || result.rows.length !== 1) {
    throw new Error(
      `postgres ownership: a partition statement touched ${String(result.rows.length)} rows`,
    );
  }
  return row;
}

export async function postgresOwnershipAcquire(
  pool: pg.Pool,
  partition: Partition,
  owner: OwnerId,
  leaseSecs: number,
): Promise<Acquired> {
  postgresOwnershipRequireLeaseSecs(leaseSecs);
  return postgresTransaction(pool, async (client) => {
    const row = await postgresOwnershipLockKnown(client, partition);
    const standing = projectRowStanding(row);
    if (standing.lifecycle !== "Active") {
      return { acquired: "NotActive", lifecycle: standing.lifecycle };
    }
    const held = projectRowLease(row);
    if (held !== undefined && held.owner !== owner) {
      return { acquired: "HeldByAnother", owner: held.owner };
    }
    return {
      acquired: "Granted",
      lease: await postgresOwnershipGrant(client, partition, owner, leaseSecs),
    };
  });
}

export async function postgresOwnershipRenew(
  pool: pg.Pool,
  lease: Lease,
  leaseSecs: number,
): Promise<Renewed> {
  postgresOwnershipRequireLeaseSecs(leaseSecs);
  return postgresTransaction(pool, async (client) => {
    const row = await postgresOwnershipLockKnown(client, lease.partition);
    const standing = projectRowStanding(row);
    const honoured = await postgresOwnershipHonours(client, row, lease);
    if (standing.lifecycle !== "Active" || !honoured) {
      return { renewed: "Fenced", fencingEpoch: standing.fencingEpoch };
    }
    const extended = await client.query<ProjectRow>(
      sql`UPDATE project
          SET lease_expires_at = now() + make_interval(secs => ${leaseSecs}::double precision)
        WHERE tenant = ${lease.partition.tenant} AND project = ${lease.partition.project}
        RETURNING tenant, project, lifecycle, lifecycle_generation,
                  fencing_epoch, head, owner, recovery_epoch,
                  (owner IS NOT NULL AND lease_expires_at > now()) IS TRUE AS lease_live`,
    );
    const current = projectRowLease(postgresOwnershipRow(extended));
    if (current === undefined) {
      throw new Error(
        `postgres ownership: an extended lease on ${lease.partition.tenant}/${lease.partition.project} reported itself expired`,
      );
    }
    return { renewed: "Extended", lease: current };
  });
}

export async function postgresOwnershipRelease(
  pool: pg.Pool,
  lease: Lease,
): Promise<void> {
  await postgresTransaction(pool, async (client) => {
    const row = await postgresOwnershipLockKnown(client, lease.partition);
    if (!(await postgresOwnershipHonours(client, row, lease))) return;
    await client.query(
      sql`UPDATE project
          SET owner = NULL, lease_expires_at = NULL, recovery_epoch = NULL
        WHERE tenant = ${lease.partition.tenant} AND project = ${lease.partition.project}`,
    );
  });
}

export async function postgresOwnershipFence(
  pool: pg.Pool,
  partition: Partition,
  lifecycle: Lifecycle,
): Promise<ProjectStanding> {
  return postgresTransaction(pool, async (client) => {
    await postgresOwnershipLockKnown(client, partition);
    const fenced = await client.query<ProjectRow>(
      sql`UPDATE project
          SET lifecycle = ${lifecycle},
              lifecycle_generation = lifecycle_generation + 1,
              fencing_epoch = fencing_epoch + 1,
              owner = NULL, lease_expires_at = NULL, recovery_epoch = NULL
        WHERE tenant = ${partition.tenant} AND project = ${partition.project}
        RETURNING tenant, project, lifecycle, lifecycle_generation,
                  fencing_epoch, head, owner, recovery_epoch,
                  (owner IS NOT NULL AND lease_expires_at > now()) IS TRUE AS lease_live`,
    );
    await client.query<{ published: string | null }>(
      sql`SELECT publish_project_notification(${partition.tenant},${partition.project},'Project',${partition.project},NULL,NULL)::text AS published`,
    );
    return projectRowStanding(postgresOwnershipRow(fenced));
  });
}
