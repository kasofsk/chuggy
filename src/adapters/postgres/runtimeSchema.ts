import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type { RuntimeSchemaVersionSource } from "../../interpreter/serviceRuntime.ts";
import type {
  RuntimeSchemaContract,
  RuntimeSchemaMigration,
} from "../../interpreter/serviceRuntime.ts";
import { migrations } from "./schema.ts";

const declaredMigrations: readonly RuntimeSchemaMigration[] = migrations.map(
  ({ version, name }) => ({ version, name }),
);

export const currentRuntimeSchemaContract: RuntimeSchemaContract = {
  required: declaredMigrations,
  compatible: declaredMigrations,
};

export function runtimeSchemaContract(
  required: readonly RuntimeSchemaMigration[],
  compatible: readonly RuntimeSchemaMigration[] = required,
): RuntimeSchemaContract {
  return { required, compatible };
}

export function postgresRuntimeSchema(
  pool: pg.Pool,
): RuntimeSchemaVersionSource {
  return {
    applied: async (signal) => {
      signal.throwIfAborted();
      const found = await pool.query<{ version: number; name: string }>(
        sql`SELECT version,name FROM schema_migration ORDER BY version`,
      );
      signal.throwIfAborted();
      return found.rows;
    },
  };
}
