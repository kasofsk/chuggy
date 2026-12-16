import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type { RuntimePrecondition } from "../../interpreter/serviceRuntime.ts";
import {
  offeredImagesMax,
  type OfferedWorker,
  type Worker,
} from "../../interpreter/workerCatalog.ts";

interface AdmittedWorkerRow {
  readonly image: string;
  readonly name: string;
  readonly version: string;
}

export async function postgresWorkerCatalog(
  pool: pg.Pool,
  images: readonly string[],
): Promise<ReadonlyMap<string, Worker>> {
  if (images.length === 0) return new Map();
  const found = await pool.query<AdmittedWorkerRow>(
    sql`SELECT image,name,version FROM admitted_worker
         WHERE image=ANY(${[...images]}::text[])`,
  );
  return new Map(
    found.rows.map((row) => [
      row.image,
      { name: row.name, version: row.version },
    ]),
  );
}

export function postgresWorkerCatalogPrecondition(
  pool: pg.Pool,
  workers: readonly OfferedWorker[],
): RuntimePrecondition {
  if (workers.length > offeredImagesMax)
    throw new RangeError(
      `a worker catalog publishes at most ${String(offeredImagesMax)} named images`,
    );
  const images = workers.map((worker) => worker.image);
  const names = workers.map((worker) => worker.name);
  const versions = workers.map((worker) => worker.version);
  return {
    name: "worker-catalog-published",
    check: async (signal) => {
      signal.throwIfAborted();
      if (workers.length === 0) return { met: "Met" };
      await pool.query(
        sql`INSERT INTO admitted_worker (image,name,version)
            SELECT * FROM unnest(${images}::text[],${names}::text[],${versions}::text[])
            ON CONFLICT (image) DO UPDATE
              SET name=EXCLUDED.name,version=EXCLUDED.version,published_at=now()`,
      );
      signal.throwIfAborted();
      return { met: "Met" };
    },
  };
}
