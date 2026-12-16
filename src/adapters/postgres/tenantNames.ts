import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type { AccessTenantNameStore } from "../../interpreter/accessTenantNames.ts";
import { asTenantId, type TenantId } from "../../interpreter/projectStore.ts";

export function postgresTenantNames(pool: pg.Pool): AccessTenantNameStore {
  return {
    named: async (tenants) => {
      const found = await pool.query<{ tenant: string; display_name: string }>(
        sql`SELECT t.tenant,t.display_name FROM tenant t
        WHERE t.tenant=ANY(${[...tenants]}::text[])`,
      );
      return new Map<TenantId, string>(
        found.rows.map((row) => [asTenantId(row.tenant), row.display_name]),
      );
    },
    renamed: async (tenant, displayName) => {
      await pool.query(sql`INSERT INTO tenant AS t (tenant,display_name)
        VALUES (${tenant},${displayName})
        ON CONFLICT (tenant) DO UPDATE SET display_name=EXCLUDED.display_name`);
    },
  };
}
