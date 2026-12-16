import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type { SessionId } from "../../interpreter/agentSession.ts";
import type { SessionStoreRowsRead } from "../../interpreter/sessionTranscriptPage.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type {
  SessionStoreBatchRow,
  SessionStoreStreamRow,
} from "../../interpreter/sessionPlane.ts";
import { projectRowCounter } from "./rows.ts";
import { sessionRowText, sessionStoreStreamRowsOf } from "./sessionRows.ts";

export async function sessionStoreBatchRows(
  pool: pg.Pool,
  query: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly stream: string;
    readonly after: number;
    readonly limit: number;
  },
): Promise<readonly SessionStoreBatchRow[]> {
  const found = await pool.query<{
    batch: string | null;
    digest: string | null;
    bytes: string | null;
  }>(
    sql`SELECT batch::text AS batch,digest,bytes::text AS bytes
          FROM read_session_store_batches(${query.partition.tenant},
            ${query.partition.project},${query.session},
            ${query.stream},${query.after},${query.limit})`,
  );
  return found.rows.map((row) => ({
    batch: projectRowCounter(sessionRowText(row.batch, "batch"), "store batch"),
    digest: sessionRowText(row.digest, "batch digest"),
    bytes: projectRowCounter(
      sessionRowText(row.bytes, "batch bytes"),
      "store batch bytes",
    ),
  }));
}

export async function sessionStoreStreamRows(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
  max: number,
): Promise<readonly SessionStoreStreamRow[]> {
  const found = await pool.query<{
    stream: string | null;
    batches: string | null;
  }>(
    sql`SELECT stream,batches::text AS batches
          FROM list_session_store_streams(
                 ${partition.tenant},${partition.project},${session},${max})`,
  );
  return sessionStoreStreamRowsOf(found.rows);
}

export function postgresSessionStoreRows(pool: pg.Pool): SessionStoreRowsRead {
  return { batches: (query) => sessionStoreBatchRows(pool, query) };
}
