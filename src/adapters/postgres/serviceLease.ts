/**
 * The service lease in PostgreSQL: one row per service, taken, extended and
 * given back by single statements, so two copies asking at once serialize on
 * the row and exactly one is answered as its holder.
 *
 * A LAPSED LEASE IS TAKEN IN THE STATEMENT THAT FINDS IT LAPSED. The upsert
 * replaces the row only where its holder is the one asking or its expiry has
 * passed in database time, and answers with the row it wrote, so a copy that
 * lost the race is answered with nothing rather than with a row it read.
 */

import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type {
  ServiceLeasePort,
  ServiceLeaseService,
} from "../../interpreter/serviceLease.ts";
import { postgresTextParameter } from "./pool.ts";

function postgresServiceLeaseSecs(leaseSecs: number): number {
  if (!Number.isFinite(leaseSecs) || leaseSecs <= 0)
    throw new RangeError(
      `postgres service lease: leaseSecs is ${String(leaseSecs)}, and a lease is granted for a positive finite number of seconds`,
    );
  return leaseSecs;
}

/** The lease `service`'s copies take turns under, through a pool holding that service's role. */
export function postgresServiceLease(
  pool: pg.Pool,
  service: ServiceLeaseService,
): ServiceLeasePort {
  return {
    hold: async (holder, leaseSecs) => {
      const held = await pool.query<{ holder: string }>(
        sql`INSERT INTO service_lease (service, holder, expires_at)
            VALUES (${postgresTextParameter(service)}, ${holder},
                    now() + make_interval(secs => ${postgresServiceLeaseSecs(leaseSecs)}::double precision))
            ON CONFLICT (service) DO UPDATE
               SET holder = excluded.holder, expires_at = excluded.expires_at
             WHERE service_lease.holder = excluded.holder
                OR service_lease.expires_at <= now()
            RETURNING holder`,
      );
      return held.rows.length === 1;
    },
    release: async (holder) => {
      await pool.query(
        sql`UPDATE service_lease SET expires_at = now()
             WHERE service = ${postgresTextParameter(service)} AND holder = ${holder}
               AND expires_at > now()`,
      );
    },
  };
}
