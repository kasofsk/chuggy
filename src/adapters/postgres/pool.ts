import { sql } from "@ts-safeql/sql-tag";
import pg from "pg";

import {
  runtimeMigrationPlan,
  type RuntimeDeploymentSchema,
  type RuntimeSchemaMigration,
} from "../../interpreter/serviceRuntime.ts";
import { migrationLedger, migrations, type Migration } from "./schema.ts";

export interface PostgresLimits {
  readonly connectionsMax: number;
  readonly connectionWaitMs: number;
  readonly statementTimeoutMs: number;
}

export const postgresLimitsDefault: PostgresLimits = {
  connectionsMax: 8,
  connectionWaitMs: 5_000,
  statementTimeoutMs: 10_000,
};

const migrationLockKey = 0x63687567;

export type PostgresIdleFailure = (failure: Error) => void;

export const postgresIdleFailureDefault: PostgresIdleFailure = (failure) => {
  process.stderr.write(`postgres: an idle client failed: ${failure.message}\n`);
};

export function postgresPool(
  url: string,
  limits: PostgresLimits = postgresLimitsDefault,
  onIdleFailure: PostgresIdleFailure = postgresIdleFailureDefault,
): pg.Pool {
  const config: PostgresPoolConfig = {
    connectionString: url,
    max: limits.connectionsMax,
    connectionTimeoutMillis: limits.connectionWaitMs,
    statement_timeout: limits.statementTimeoutMs,
    onConnect: postgresPoolSessionOpened,
  };
  const pool = new pg.Pool(config);
  pool.on("error", onIdleFailure);
  return pool;
}

type PostgresPoolConfig = Omit<pg.PoolConfig, "onConnect"> & {
  readonly onConnect: (client: pg.ClientBase) => Promise<void>;
};

async function postgresPoolSessionOpened(client: pg.ClientBase): Promise<void> {
  await client.query(sql`SET jit = off`);
}

export function postgresTextParameter(value: string): string {
  return value;
}

export async function postgresTransaction<Result>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<Result>,
): Promise<Result> {
  const client = await pool.connect();
  const held = (): void => undefined;
  client.on("error", held);
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (failure) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw failure;
  } finally {
    client.removeListener("error", held);
    client.release();
  }
}

async function postgresMigrateOne(
  client: pg.PoolClient,
  migration: Migration,
): Promise<void> {
  for (const statement of migration.statements) {
    await client.query(statement);
  }
  await client.query(
    sql`INSERT INTO schema_migration (version, name) VALUES (${migration.version}, ${migration.name})`,
  );
}

async function postgresAppliedMigrations(
  client: pg.PoolClient,
): Promise<readonly RuntimeSchemaMigration[]> {
  const applied = await client.query<{ version: number; name: string }>(
    sql`SELECT version,name FROM schema_migration ORDER BY version`,
  );
  return applied.rows;
}

export async function postgresMigrate(
  pool: pg.Pool,
): Promise<readonly number[]> {
  const declared = migrations.map(({ version, name }) => ({ version, name }));
  const contract = { required: declared, compatible: declared };
  const outcome = await postgresMigrateCompatible(pool, {
    current: contract,
    retainedPrevious: contract,
  });
  if (outcome.migrated === "CouldNotRun")
    throw new Error(
      "the database migration ledger is incompatible with this image",
    );
  return outcome.versions;
}

export type PostgresCompatibleMigration =
  | { readonly migrated: "Applied"; readonly versions: readonly number[] }
  | { readonly migrated: "CouldNotRun" };

class IncompatibleMigration extends Error {}

function postgresMigrateCompatibleTarget(
  deployment: RuntimeDeploymentSchema,
): readonly RuntimeSchemaMigration[] {
  const length = Math.min(
    deployment.current.compatible.length,
    deployment.retainedPrevious.compatible.length,
  );
  return migrations
    .slice(0, length)
    .map(({ version, name }) => ({ version, name }));
}

export async function postgresMigrateCompatible(
  pool: pg.Pool,
  deployment: RuntimeDeploymentSchema,
): Promise<PostgresCompatibleMigration> {
  try {
    return await postgresTransaction(pool, async (client) => {
      await client.query<{ locked: string | null }>(
        sql`SELECT pg_advisory_xact_lock(${migrationLockKey})::text AS locked`,
      );
      await client.query(migrationLedger);
      const applied = await postgresAppliedMigrations(client);
      const target = postgresMigrateCompatibleTarget(deployment);
      const plan = runtimeMigrationPlan(applied, target, deployment);
      if (plan.planned === "Incompatible") throw new IncompatibleMigration();
      const pending = new Set(plan.pending.map(({ version }) => version));
      const versions: number[] = [];
      for (const migration of migrations) {
        if (!pending.has(migration.version)) continue;
        await postgresMigrateOne(client, migration);
        versions.push(migration.version);
      }
      return { migrated: "Applied", versions };
    });
  } catch (failure) {
    if (failure instanceof IncompatibleMigration)
      return { migrated: "CouldNotRun" };
    throw failure;
  }
}
