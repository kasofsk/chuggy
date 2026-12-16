import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type { Config } from "../../domain/config.ts";
import {
  runtimePreconditionAnswer,
  type RuntimePrecondition,
} from "../../interpreter/serviceRuntime.ts";

export function postgresDomainConfigurationPrecondition(
  pool: pg.Pool,
  domain: Config,
): RuntimePrecondition {
  const encoded = JSON.stringify(domain);
  return {
    name: "authoritative domain configuration",
    check: async () => {
      const found = await pool.query<{ matches: boolean | null }>(
        sql`INSERT INTO deployment_authoring_policy (singleton,domain_configuration)
          VALUES (true,${encoded})
          ON CONFLICT (singleton) DO UPDATE
            SET domain_configuration=deployment_authoring_policy.domain_configuration
          RETURNING domain_configuration::jsonb IS NOT DISTINCT FROM ${encoded}::jsonb AS matches`,
      );
      return runtimePreconditionAnswer(
        found.rows[0]?.matches === true,
        "the installed deployment authoring policy is not the one this image carries",
      );
    },
  };
}
