import { pathToFileURL } from "node:url";

import {
  postgresLimitsDefault,
  postgresMigrateCompatible,
  postgresPool,
  type PostgresCompatibleMigration,
  type PostgresLimits,
} from "../adapters/postgres/pool.ts";
import { currentRuntimeSchemaContract } from "../adapters/postgres/runtimeSchema.ts";
import type { RuntimeDeploymentSchema } from "../interpreter/serviceRuntime.ts";

export type MigrateEnvironment = Readonly<Record<string, string | undefined>>;

const databaseUrlVariable = "CHUG_MIGRATE_DATABASE_URL";
const statementTimeoutVariable = "CHUG_MIGRATE_STATEMENT_TIMEOUT_MS";

const migrateStatementTimeoutMsDefault = 300_000;

export interface MigrateExit {
  readonly code: 0 | 1 | 2;
  readonly report: string;
}

export interface MigrateSettings {
  readonly databaseUrl: string;
  readonly limits: PostgresLimits;
  readonly deployment: RuntimeDeploymentSchema;
}

function migrateSettingsRequired(
  environment: MigrateEnvironment,
  name: string,
): string {
  const value = environment[name];
  if (value === undefined || value.length === 0)
    throw new Error(`${name} is required`);
  return value;
}

function migrateSettingsBoundOr(
  environment: MigrateEnvironment,
  name: string,
  fallback: number,
): number {
  const value = environment[name];
  if (value === undefined || value.length === 0) return fallback;
  if (!/^[1-9][0-9]*$/u.test(value))
    throw new RangeError(`${name} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new RangeError(`${name} is too big`);
  return parsed;
}

export function migrateSettingsOf(
  environment: MigrateEnvironment,
): MigrateSettings {
  return {
    databaseUrl: migrateSettingsRequired(environment, databaseUrlVariable),
    limits: {
      connectionsMax: 1,
      connectionWaitMs: postgresLimitsDefault.connectionWaitMs,
      statementTimeoutMs: migrateSettingsBoundOr(
        environment,
        statementTimeoutVariable,
        migrateStatementTimeoutMsDefault,
      ),
    },
    deployment: {
      current: currentRuntimeSchemaContract,
      retainedPrevious: currentRuntimeSchemaContract,
    },
  };
}

class MigrateUnreachable extends Error {}

export async function migrateRun(
  settings: MigrateSettings,
): Promise<PostgresCompatibleMigration> {
  const pool = postgresPool(settings.databaseUrl, settings.limits);
  try {
    const proved = await pool.connect().catch((failure: unknown) => {
      throw new MigrateUnreachable(
        failure instanceof Error
          ? failure.message
          : "the server did not answer",
      );
    });
    proved.release();
    return await postgresMigrateCompatible(pool, settings.deployment);
  } finally {
    await pool.end();
  }
}

export function migrateExitOf(
  outcome: PostgresCompatibleMigration,
): MigrateExit {
  if (outcome.migrated === "CouldNotRun")
    return {
      code: 2,
      report:
        "the applied ledger is not a prefix of the schema this image declares, so nothing was applied",
    };
  if (outcome.versions.length === 0)
    return { code: 0, report: "the schema was already current" };
  return { code: 0, report: `applied ${outcome.versions.join(",")}` };
}

export async function migrateMain(
  environment: MigrateEnvironment,
  run: (
    settings: MigrateSettings,
  ) => Promise<PostgresCompatibleMigration> = migrateRun,
): Promise<MigrateExit> {
  let settings: MigrateSettings;
  try {
    settings = migrateSettingsOf(environment);
  } catch (failure) {
    const message =
      failure instanceof Error ? failure.message : "invalid configuration";
    return { code: 1, report: message };
  }
  try {
    return migrateExitOf(await run(settings));
  } catch (failure) {
    const message =
      failure instanceof Error ? failure.message : "unknown migration failure";
    return {
      code: failure instanceof MigrateUnreachable ? 2 : 1,
      report: message,
    };
  }
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await migrateMain(process.env).then((exit) => {
    const stream = exit.code === 0 ? process.stdout : process.stderr;
    stream.write(`migrate: ${exit.report}\n`);
    process.exitCode = exit.code;
  });
