import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type {
  ChatHostKey,
  ChatHostRegistration,
  ChatHostRegistry,
  ChatHostView,
  ChatHostWritten,
} from "../../interpreter/chatHostRegistration.ts";
import { asPrincipal } from "../../interpreter/principal.ts";
import { asTenantId } from "../../interpreter/projectStore.ts";
import { sessionRunnerPolledSecsMax } from "../../interpreter/sessionPlacement.ts";
import type { ChatHostPlaneRegistry } from "../../interpreter/workerPool.ts";
import { postgresTransaction } from "./pool.ts";
import { sessionRowCapabilities } from "./sessionRows.ts";
import { workerPoolRunnerKept } from "./workerPool.ts";

const foreignKeyViolation = "23503";

function tenantAbsent(failure: unknown): boolean {
  return (
    typeof failure === "object" &&
    failure !== null &&
    "code" in failure &&
    failure.code === foreignKeyViolation &&
    "constraint" in failure &&
    failure.constraint === "chat_host_names_a_tenant"
  );
}

async function chatHostLocked(
  client: pg.PoolClient,
  key: ChatHostKey,
): Promise<void> {
  await client.query<{ locked: string | null }>(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(
          'chat-host-registry:' || ${key.tenant} || '/' || ${key.owner}, 0))::text AS locked`,
  );
}

async function chatHostFenced(
  client: pg.PoolClient,
  key: ChatHostKey,
): Promise<void> {
  await client.query<{ fenced: string | null }>(
    sql`SELECT fence_chat_host_attempts(${key.tenant},${key.owner})::text AS fenced`,
  );
}

async function chatHostReplaced(
  client: pg.PoolClient,
  registration: ChatHostRegistration,
): Promise<ChatHostWritten> {
  await chatHostLocked(client, registration);
  const replaced = await client.query<{ client_id: string }>(
    sql`DELETE FROM chat_host h
        WHERE h.tenant=${registration.tenant}
          AND h.owner=${registration.owner}
        RETURNING h.client_id`,
  );
  await client.query(
    sql`INSERT INTO chat_host(tenant,owner,principal,client_id)
        VALUES(${registration.tenant as string},${registration.owner as string},${registration.principal as string},${registration.clientId})`,
  );
  await chatHostFenced(client, registration);
  const previous = replaced.rows[0]?.client_id;
  return previous === undefined
    ? { written: "Registered" }
    : { written: "Registered", replaced: previous };
}

async function chatHostDeleted(
  client: pg.PoolClient,
  key: ChatHostKey,
  clientId: string,
): Promise<boolean> {
  await chatHostLocked(client, key);
  const deleted = await client.query(sql`DELETE FROM chat_host h
    WHERE h.tenant=${key.tenant as string} AND h.owner=${key.owner as string}
      AND h.client_id=${clientId}`);
  if ((deleted.rowCount ?? 0) !== 1) return false;
  await chatHostFenced(client, key);
  return true;
}

async function chatHostRead(
  pool: pg.Pool,
  key: ChatHostKey,
): Promise<ChatHostView | undefined> {
  const found = await pool.query<{
    client_id: string;
    registered_at: Date;
    last_polled_at: Date | null;
    live: boolean | null;
    runner_package: string | null;
    runner_version: string | null;
    session_capabilities: string[] | null;
  }>(sql`SELECT h.client_id,h.registered_at,h.last_polled_at,
      h.runner_package,h.runner_version,h.session_capabilities,
      h.last_polled_at
        > now()-make_interval(secs=>${sessionRunnerPolledSecsMax}::double precision) AS live
    FROM chat_host h
    WHERE h.tenant=${key.tenant} AND h.owner=${key.owner}`);
  const row = found.rows[0];
  if (row === undefined) return undefined;
  return {
    id: row.client_id,
    registeredAt: row.registered_at.toISOString(),
    ...(row.last_polled_at === null
      ? {}
      : { polledAt: row.last_polled_at.toISOString() }),
    live: row.live === true,
    ...workerPoolRunnerKept(row),
    ...(row.session_capabilities === null
      ? {}
      : {
          sessionCapabilities: sessionRowCapabilities(row.session_capabilities),
        }),
  };
}

export function postgresChatHostRegistry(pool: pg.Pool): ChatHostRegistry {
  return {
    clientOf: async (key) => {
      const found = await pool.query<{ client_id: string }>(
        sql`SELECT h.client_id FROM chat_host h
          WHERE h.tenant=${key.tenant} AND h.owner=${key.owner}`,
      );
      return found.rows[0]?.client_id;
    },
    register: async (registration) => {
      try {
        return await postgresTransaction(pool, (client) =>
          chatHostReplaced(client, registration),
        );
      } catch (failure) {
        if (tenantAbsent(failure)) return { written: "NotFound" };
        throw failure;
      }
    },
    deregister: (key, clientId) =>
      postgresTransaction(pool, (client) =>
        chatHostDeleted(client, key, clientId),
      ),
    host: (key) => chatHostRead(pool, key),
  };
}

export function postgresChatHostPlaneRegistry(
  pool: pg.Pool,
): ChatHostPlaneRegistry {
  return {
    identify: async (principal) => {
      const found = await pool.query<{
        tenant: string;
        owner: string;
        principal: string;
      }>(sql`SELECT h.tenant,h.owner,h.principal FROM chat_host h
        WHERE h.principal=${principal}`);
      const row = found.rows[0];
      return row === undefined
        ? undefined
        : {
            tenant: asTenantId(row.tenant),
            owner: asPrincipal(row.owner),
            principal: asPrincipal(row.principal),
          };
    },
  };
}
