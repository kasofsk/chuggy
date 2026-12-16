import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type {
  AgentSession,
  AgentSessionOpened,
  AgentSessionOpening,
  AgentSessionStore,
  SessionCapabilitiesSet,
  SessionId,
  SessionTurn,
  SessionTurnEnqueued,
  SessionTurnOffering,
} from "../../interpreter/agentSession.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import { projectRowCounter } from "./rows.ts";
import { agentSessionRowOf, sessionTurnRowOf } from "./sessionRows.ts";

interface AgentSessionStoredRow {
  readonly tenant: string;
  readonly project: string;
  readonly session: string;
  readonly kind: string;
  readonly principal: string;
  readonly agent_reference: string | null;
  readonly capabilities: string[];
  readonly credential_slot: string;
  readonly account: string | null;
  readonly cluster: string | null;
  readonly state: string;
}

interface SessionTurnStoredRow {
  readonly turn: string;
  readonly ordinal: string;
  readonly input_kind: string;
  readonly input: string;
  readonly state: string;
  readonly attempt: string | null;
  readonly attempts_spent: string;
  readonly result: string | null;
  readonly failure: string | null;
  readonly batch_first: string | null;
  readonly batch_last: string | null;
}

function agentSessionOpened(
  value: string | null | undefined,
): AgentSessionOpened {
  if (value === "Opened" || value === "AlreadyOpen" || value === "Conflict")
    return value;
  throw new Error(`postgres agent session: opening answered ${String(value)}`);
}

function sessionTurnEnqueued(
  enqueued: string | null | undefined,
  ordinal: string | null,
): SessionTurnEnqueued {
  if (enqueued === "Closed" || enqueued === "Backlogged") return { enqueued };
  if (
    (enqueued === "Enqueued" || enqueued === "AlreadyEnqueued") &&
    ordinal !== null
  )
    return {
      enqueued,
      ordinal: projectRowCounter(ordinal, "session turn ordinal"),
    };
  throw new Error(
    `postgres agent session: enqueuing answered ${String(enqueued)}`,
  );
}

async function agentSessionOpen(
  pool: pg.Pool,
  opening: AgentSessionOpening,
): Promise<AgentSessionOpened> {
  const opened = await pool.query<{ opened: string | null }>(
    sql`SELECT open_agent_session(
      ${opening.partition.tenant},${opening.partition.project},${opening.session},
      ${opening.kind},${opening.principal},NULL,
      ${[...opening.capabilities]}::text[],${opening.credentialSlot},
      ${opening.systemPrompt ?? null})::text AS opened`,
  );
  return agentSessionOpened(opened.rows[0]?.opened);
}

async function agentSessionEnqueue(
  pool: pg.Pool,
  offering: SessionTurnOffering,
): Promise<SessionTurnEnqueued> {
  const answered = await pool.query<{
    enqueued: string | null;
    ordinal: string | null;
  }>(
    sql`SELECT enqueued,ordinal::text AS ordinal FROM enqueue_session_turn(
      ${offering.partition.tenant},${offering.partition.project},${offering.session},
      ${offering.turn},${offering.inputKind},${offering.input},
      (SELECT r.route FROM agent_session s
         CROSS JOIN LATERAL session_route(s.tenant,s.project,s.kind) r
        WHERE s.tenant=${offering.partition.tenant}
          AND s.project=${offering.partition.project}
          AND s.session=${offering.session}))`,
  );
  const row = answered.rows[0];
  if (row === undefined)
    throw new Error("postgres agent session: enqueuing returned no verdict");
  return sessionTurnEnqueued(row.enqueued, row.ordinal);
}

function sessionCapabilitiesSet(
  value: string | null | undefined,
): SessionCapabilitiesSet {
  if (value === "Set" || value === "Unchanged" || value === "NoSession")
    return value;
  throw new Error(
    `postgres agent session: setting a roster answered ${String(value)}`,
  );
}

async function agentSessionRead(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
): Promise<AgentSession | undefined> {
  const found = await pool.query<AgentSessionStoredRow>(
    sql`SELECT tenant,project,session,kind,principal,agent_reference,
               capabilities,credential_slot,account,cluster,state
          FROM agent_session
         WHERE tenant=${partition.tenant} AND project=${partition.project}
           AND session=${session} AND kind='Thread'`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : agentSessionRowOf(row);
}

async function agentSessionTurns(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
  turnsMax: number,
): Promise<readonly SessionTurn[]> {
  const found = await pool.query<SessionTurnStoredRow>(
    sql`SELECT t.turn,t.ordinal::text AS ordinal,t.input_kind,t.input,t.state,
               t.attempt,t.attempts_spent::text AS attempts_spent,t.result,
               t.failure,t.batch_first::text AS batch_first,
               t.batch_last::text AS batch_last
          FROM session_turn t
          JOIN agent_session s USING (tenant,project,session)
         WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
           AND t.session=${session} AND s.kind='Thread'
         ORDER BY t.ordinal LIMIT ${turnsMax}`,
  );
  return found.rows.map(sessionTurnRowOf(partition, session));
}

export function postgresAgentSessions(pool: pg.Pool): AgentSessionStore {
  return {
    writer: async () => {
      const found = await pool.query<{
        writer_role: string | null;
        can_execute: boolean | null;
      }>(
        sql`SELECT current_user::text AS writer_role,
          has_function_privilege(current_user,
            'open_agent_session(text,text,text,text,text,text,text[],text,text)',
            'EXECUTE')::boolean AS can_execute`,
      );
      const row = found.rows[0];
      if (row?.writer_role === undefined || row.writer_role === null)
        throw new Error(
          "postgres agent session: the server named no current role",
        );
      return { role: row.writer_role, canExecute: row.can_execute === true };
    },

    open: (opening) => agentSessionOpen(pool, opening),

    close: async (partition, session) => {
      const closed = await pool.query<{ closed: boolean | null }>(
        sql`SELECT close_agent_session(
          ${partition.tenant},${partition.project},${session})::boolean AS closed`,
      );
      return closed.rows[0]?.closed === true;
    },

    enqueue: (offering) => agentSessionEnqueue(pool, offering),

    setCapabilities: async (partition, session, capabilities) => {
      const answered = await pool.query<{ answered: string | null }>(
        sql`SELECT set_session_capabilities(
          ${partition.tenant},${partition.project},${session},
          ${[...capabilities]}::text[])::text AS answered`,
      );
      return sessionCapabilitiesSet(answered.rows[0]?.answered);
    },

    session: (partition, session) => agentSessionRead(pool, partition, session),

    turns: (partition, session, turnsMax) =>
      agentSessionTurns(pool, partition, session, turnsMax),
  };
}
