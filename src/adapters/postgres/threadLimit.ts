import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type { ThreadLimitStore } from "../../interpreter/threadLimit.ts";
import { placementWriteOutcome } from "./executionPlacement.ts";
import { projectRowCounter } from "./rows.ts";
import { sessionRowText } from "./sessionRows.ts";

export function postgresThreadLimits(pool: pg.Pool): ThreadLimitStore {
  return {
    limit: async (partition, member) => {
      const found = await pool.query<{ threads_max: string | null }>(
        sql`SELECT member_thread_limit(
              ${partition.tenant},${partition.project},${member})::text AS threads_max`,
      );
      return projectRowCounter(
        sessionRowText(found.rows[0]?.threads_max ?? null, "thread limit"),
        "thread limit",
      );
    },
    write: async (partition, member, threadsMax, authority) => {
      const found = await pool.query<{ outcome: string | null }>(
        sql`SELECT set_member_thread_limit(
              ${partition.tenant},${partition.project},${member},
              ${threadsMax},${authority.kind},${authority.subject})::text AS outcome`,
      );
      return placementWriteOutcome(found.rows[0]?.outcome);
    },
  };
}
