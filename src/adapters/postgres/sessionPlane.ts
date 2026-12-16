import { createHash } from "node:crypto";

import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  sessionEfforts,
  sessionStoreStreamsAnswered,
} from "../../contract/http.ts";
import type { ThreadTicketWakes } from "../../contract/threadWake.ts";
import {
  allSessionKinds,
  allSessionScopes,
  allSessionTurnInputKinds,
  asSessionAttemptId,
  asSessionId,
  asSessionStoreStream,
  asSessionTurnId,
  type SessionBearerAuthority,
  type SessionBearerIdentity,
  type SessionBearerSecret,
} from "../../interpreter/agentSession.ts";
import { asPrincipal } from "../../interpreter/principal.ts";
import { asProjectId, asTenantId } from "../../interpreter/projectStore.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type {
  SessionAttemptBindingPort,
  SessionAttemptHoldPort,
  SessionAttemptLossPort,
  SessionHeartbeatPort,
  SessionPlaneAuthority,
  SessionPlaneIdentity,
  SessionReferenceBound,
  SessionReferencePort,
  SessionStandingPort,
  SessionStandingRecorded,
  SessionStoreBatchWritten,
  SessionTicketWakesChosen,
  SessionTicketWakesPort,
  SessionStoreQueryPort,
  SessionStoreRecordPort,
  SessionStoreStreamRow,
  SessionTurnAnswered,
  SessionTurnClaimed,
  SessionTurnClaimPort,
  SessionTurnFailed,
  SessionTurnSettlePort,
  SessionTurnWatched,
  SessionTurnWatchPort,
} from "../../interpreter/sessionPlane.ts";
import type { SessionStoreRecorded } from "../../interpreter/sessionStore.ts";
import { projectRowCounter } from "./rows.ts";
import {
  sessionRowCapabilities,
  sessionRowMember,
  sessionRowText,
  sessionPodEndingOf,
  threadTicketWakesOf,
} from "./sessionRows.ts";

export type SessionPlaneStore = SessionPlaneAuthority &
  SessionAttemptBindingPort &
  SessionAttemptHoldPort &
  SessionAttemptLossPort &
  SessionHeartbeatPort &
  SessionReferencePort &
  SessionStandingPort &
  SessionTicketWakesPort &
  SessionTurnClaimPort &
  SessionTurnSettlePort &
  SessionTurnWatchPort &
  SessionStoreRecordPort &
  SessionStoreQueryPort;

export function sessionSecretDigest(secret: SessionBearerSecret): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

interface SessionIdentityRow {
  readonly tenant: string | null;
  readonly project: string | null;
  readonly session: string | null;
  readonly kind: string;
  readonly principal: string | null;
}

interface SessionBearerRow extends SessionIdentityRow {
  readonly scope: string | null;
  readonly capabilities: string[] | null;
}

interface SessionAuthorityRow extends SessionIdentityRow {
  readonly attempt: string | null;
  readonly generation: string | null;
  readonly capabilities: string[] | null;
  readonly credential_slot: string | null;
  readonly agent_reference: string | null;
  readonly system_prompt: string | null;
  readonly model: string | null;
  readonly effort: string | null;
  readonly shell_credential_handed: boolean | null;
  readonly live: boolean | null;
}

interface ClaimedTurnRow {
  readonly turn: string | null;
  readonly ordinal: string | null;
  readonly input_kind: string | null;
  readonly input: string | null;
}

function sessionPartitionOf(row: SessionIdentityRow): Partition {
  return {
    tenant: asTenantId(sessionRowText(row.tenant, "tenant")),
    project: asProjectId(sessionRowText(row.project, "project")),
  };
}

function sessionIdentityOf(
  row: SessionIdentityRow,
): Omit<SessionBearerIdentity, "scope" | "capabilities"> {
  return {
    partition: sessionPartitionOf(row),
    session: asSessionId(sessionRowText(row.session, "session")),
    kind: sessionRowMember(allSessionKinds, row.kind, "session kind"),
    principal: asPrincipal(sessionRowText(row.principal, "principal")),
  };
}

function sessionAuthorityOf(row: SessionAuthorityRow): SessionPlaneIdentity {
  return {
    partition: sessionPartitionOf(row),
    session: asSessionId(sessionRowText(row.session, "session")),
    attempt: asSessionAttemptId(sessionRowText(row.attempt, "attempt")),
    generation: projectRowCounter(
      sessionRowText(row.generation, "generation"),
      "session attempt generation",
    ),
    kind: sessionRowMember(allSessionKinds, row.kind, "session kind"),
    capabilities: sessionRowCapabilities(row.capabilities),
    credentialSlot: sessionRowText(row.credential_slot, "credential slot"),
    ...(row.agent_reference === null
      ? {}
      : { agentReference: row.agent_reference }),
    ...(row.system_prompt === null ? {} : { systemPrompt: row.system_prompt }),
    ...(row.model === null ? {} : { model: row.model }),
    ...(row.effort === null
      ? {}
      : {
          effort: sessionRowMember(
            sessionEfforts,
            row.effort,
            "session effort",
          ),
        }),
    ...(row.shell_credential_handed === true
      ? { shellCredentialHanded: true }
      : {}),
    live: row.live === true,
  };
}

function sessionVerdict<Arm extends string>(
  arms: readonly Arm[],
  value: string | null | undefined,
  what: string,
): Arm {
  const found = arms.find((arm) => arm === value);
  if (found === undefined)
    throw new Error(
      `postgres session plane: ${what} answered ${String(value)}`,
    );
  return found;
}

const referenceArms = [
  "Bound",
  "AlreadyBound",
  "Conflict",
  "Fenced",
] as const satisfies readonly SessionReferenceBound[];

const standingArms = [
  "Recorded",
  "Fenced",
  "NotChatHostThread",
] as const satisfies readonly SessionStandingRecorded[];

const answerArms = [
  "Answered",
  "AlreadyAnswered",
  "Stopped",
  "Conflict",
  "Fenced",
] as const satisfies readonly SessionTurnAnswered[];

const failureArms = [
  "Failed",
  "AlreadyFailed",
  "Stopped",
  "Conflict",
  "Fenced",
] as const satisfies readonly SessionTurnFailed[];

const watchedArms = [
  "Stopped",
  "Held",
] as const satisfies readonly SessionTurnWatched[];

const recordedArms = [
  "Stored",
  "AlreadyStored",
  "OutOfOrder",
  "Conflict",
  "QuotaExceeded",
  "Fenced",
] as const satisfies readonly SessionStoreRecorded[];

async function sessionPlaneAuthenticate(
  pool: pg.Pool,
  secret: SessionBearerSecret,
): Promise<SessionPlaneIdentity | undefined> {
  const found = await pool.query<SessionAuthorityRow>(
    sql`SELECT tenant,project,session,attempt,generation::text AS generation,
               kind,principal,capabilities,credential_slot,agent_reference,
               system_prompt,model,effort,shell_credential_handed,live
          FROM read_session_attempt(${sessionSecretDigest(secret)})
         WHERE kind = 'Thread'`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : sessionAuthorityOf(row);
}

async function sessionPlaneBinding(
  pool: pg.Pool,
  secret: SessionBearerSecret,
  generation: number,
): Promise<Omit<SessionBearerIdentity, "scope" | "capabilities"> | undefined> {
  const found = await pool.query<SessionIdentityRow>(
    sql`SELECT tenant,project,session,kind,principal
          FROM session_attempt_binding(
                 ${sessionSecretDigest(secret)},${generation})
         WHERE kind = 'Thread'`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : sessionIdentityOf(row);
}

async function sessionPlaneClaim(
  pool: pg.Pool,
  secret: SessionBearerSecret,
  generation: number,
): Promise<SessionTurnClaimed | undefined> {
  const claimed = await pool.query<ClaimedTurnRow>(
    sql`SELECT turn,ordinal::text AS ordinal,input_kind,input
          FROM claim_session_turn(${sessionSecretDigest(secret)},${generation})`,
  );
  const row = claimed.rows[0];
  if (row === undefined) return undefined;
  return {
    turn: asSessionTurnId(sessionRowText(row.turn, "turn")),
    ordinal: projectRowCounter(
      sessionRowText(row.ordinal, "turn ordinal"),
      "session turn ordinal",
    ),
    inputKind: sessionRowMember(
      allSessionTurnInputKinds,
      row.input_kind,
      "session turn input kind",
    ),
    input: sessionRowText(row.input, "turn input"),
  };
}

async function sessionPlaneRead(
  pool: pg.Pool,
  secret: SessionBearerSecret,
  generation: number,
  page: {
    readonly stream: string;
    readonly after: number;
    readonly limit: number;
  },
): Promise<readonly SessionStoreBatchWritten[]> {
  const found = await pool.query<{
    session: string | null;
    batch: string | null;
    digest: string | null;
    bytes: string | null;
  }>(
    sql`SELECT session,batch::text AS batch,digest,bytes::text AS bytes
          FROM read_session_store(${sessionSecretDigest(secret)},${generation},
            ${page.stream},${page.after},${page.limit})`,
  );
  return found.rows.map((row) => ({
    session: asSessionId(sessionRowText(row.session, "batch session")),
    batch: projectRowCounter(sessionRowText(row.batch, "batch"), "store batch"),
    digest: sessionRowText(row.digest, "batch digest"),
    bytes: projectRowCounter(
      sessionRowText(row.bytes, "batch bytes"),
      "store batch bytes",
    ),
  }));
}

async function sessionPlaneStreams(
  pool: pg.Pool,
  secret: SessionBearerSecret,
  generation: number,
): Promise<readonly SessionStoreStreamRow[]> {
  const found = await pool.query<{
    stream: string | null;
    batches: string | null;
  }>(
    sql`SELECT stream,batches::text AS batches
          FROM list_session_streams(${sessionSecretDigest(secret)},${generation},
            ${sessionStoreStreamsAnswered})`,
  );
  return found.rows.map((row) => ({
    stream: asSessionStoreStream(sessionRowText(row.stream, "stream")),
    batches: projectRowCounter(
      sessionRowText(row.batches, "stream batches"),
      "stream batches",
    ),
  }));
}

async function sessionPlaneAnswer(
  pool: pg.Pool,
  input: Parameters<SessionTurnSettlePort["answer"]>[0],
): Promise<SessionTurnAnswered> {
  const measured = input.measured;
  const answered = await pool.query<{ answered: string | null }>(
    sql`SELECT answer_session_turn(${sessionSecretDigest(input.secret)},
      ${input.generation},${input.turn},${input.result},
      ${input.batchFirst ?? null},${input.batchLast ?? null},
      ${measured?.model ?? null},${measured?.tokens ?? null},
      ${measured?.costMicros ?? null},${measured?.durationMs ?? null},
      ${measured === undefined ? null : [...measured.tools]},
      ${input.readings === undefined ? null : JSON.stringify(input.readings)}::jsonb)::text AS answered`,
  );
  return sessionVerdict(
    answerArms,
    answered.rows[0]?.answered,
    "answering a turn",
  );
}

async function sessionPlaneFail(
  pool: pg.Pool,
  input: Parameters<SessionTurnSettlePort["fail"]>[0],
): Promise<SessionTurnFailed> {
  const failed = await pool.query<{ failed: string | null }>(
    sql`SELECT fail_session_turn(${sessionSecretDigest(input.secret)},
      ${input.generation},${input.turn},${input.failure})::text AS failed`,
  );
  return sessionVerdict(failureArms, failed.rows[0]?.failed, "failing a turn");
}

async function sessionPlaneWatched(
  pool: pg.Pool,
  input: Parameters<SessionTurnWatchPort["watched"]>[0],
): Promise<SessionTurnWatched | undefined> {
  const watched = await pool.query<{ watched: string | null }>(
    sql`SELECT session_turn_stopped(${sessionSecretDigest(input.secret)},
      ${input.generation},${input.turn})::text AS watched`,
  );
  const found = watched.rows[0]?.watched;
  return found === null || found === undefined
    ? undefined
    : sessionVerdict(watchedArms, found, "watching a turn");
}

async function sessionPlaneRecord(
  pool: pg.Pool,
  input: Parameters<SessionStoreRecordPort["record"]>[0],
): Promise<SessionStoreRecorded> {
  const stored = await pool.query<{ stored: string | null }>(
    sql`SELECT record_session_store_batch(
      ${sessionSecretDigest(input.secret)},${input.generation},
      ${input.stream},${input.batch},${input.digest},
      ${input.bytes},${input.events})::text AS stored`,
  );
  return sessionVerdict(recordedArms, stored.rows[0]?.stored, "a store batch");
}

async function sessionPlaneStand(
  pool: pg.Pool,
  input: Parameters<SessionStandingPort["stand"]>[0],
): Promise<SessionStandingRecorded> {
  const stood = await pool.query<{ stood: string | null }>(
    sql`SELECT report_session_standing(${sessionSecretDigest(input.secret)},
      ${input.generation},${input.standing})::text AS stood`,
  );
  return sessionVerdict(
    standingArms,
    stood.rows[0]?.stood,
    "recording a thread's standing",
  );
}

const ticketWakesArms = ["Recorded", "Fenced", "NotThread"] as const;

async function sessionPlaneTicketWakesRead(
  pool: pg.Pool,
  input: Parameters<SessionTicketWakesPort["readTicketWakes"]>[0],
): Promise<ThreadTicketWakes | undefined> {
  const found = await pool.query<{
    thread: string | null;
    host: string | null;
  }>(
    sql`SELECT thread,host FROM read_session_ticket_wakes(
      ${sessionSecretDigest(input.secret)},${input.generation})`,
  );
  const row = found.rows[0];
  return row === undefined
    ? undefined
    : threadTicketWakesOf(row.thread, row.host);
}

async function sessionPlaneTicketWakesChoose(
  pool: pg.Pool,
  input: Parameters<SessionTicketWakesPort["chooseTicketWakes"]>[0],
): Promise<SessionTicketWakesChosen> {
  const found = await pool.query<{
    verdict: string | null;
    thread: string | null;
    host: string | null;
  }>(
    sql`SELECT verdict,thread,host FROM choose_session_ticket_wakes(
      ${sessionSecretDigest(input.secret)},${input.generation},
      ${input.thread ?? null}::text)`,
  );
  const row = found.rows[0];
  if (row === undefined)
    throw new Error(
      "postgres session plane: choosing a thread's ticket wakes answered no row",
    );
  const chosen = sessionVerdict(
    ticketWakesArms,
    row.verdict,
    "choosing a thread's ticket wakes",
  );
  return chosen === "Recorded"
    ? { chosen, wakes: threadTicketWakesOf(row.thread, row.host) }
    : { chosen };
}

export function postgresSessionPlane(pool: pg.Pool): SessionPlaneStore {
  return {
    authenticate: (secret) => sessionPlaneAuthenticate(pool, secret),

    binding: (input) =>
      sessionPlaneBinding(pool, input.secret, input.generation),

    heartbeat: async (secret, generation, leaseSecs) => {
      const renewed = await pool.query<{ renewed: boolean | null }>(
        sql`SELECT heartbeat_session_attempt(${sessionSecretDigest(secret)},
          ${generation},${leaseSecs})::boolean AS renewed`,
      );
      return renewed.rows[0]?.renewed === true;
    },

    lose: async (secret, generation, evidence) => {
      const lost = await pool.query<{ lost: boolean | null }>(
        sql`SELECT lose_session_attempt(${sessionSecretDigest(secret)},
          ${generation},${evidence})::boolean AS lost`,
      );
      return lost.rows[0]?.lost === true;
    },

    turnFailure: async (secret, generation) => {
      const found = await pool.query<{
        failure: string | null;
        closed: boolean | null;
      }>(
        sql`SELECT failure,closed FROM session_bearer_turn_failure(
          ${sessionSecretDigest(secret)},${generation})`,
      );
      return sessionPodEndingOf(found.rows[0]);
    },

    hold: async (secret, generation) => {
      const held = await pool.query<{ held: boolean | null }>(
        sql`SELECT withdraw_session_attempt(${sessionSecretDigest(secret)},
          ${generation})::boolean AS held`,
      );
      return held.rows[0]?.held === true;
    },

    bind: async (input) => {
      const bound = await pool.query<{ bound: string | null }>(
        sql`SELECT bind_session_reference(${sessionSecretDigest(input.secret)},
          ${input.generation},${input.reference})::text AS bound`,
      );
      return sessionVerdict(
        referenceArms,
        bound.rows[0]?.bound,
        "binding a runtime session",
      );
    },

    stand: (input) => sessionPlaneStand(pool, input),

    readTicketWakes: (input) => sessionPlaneTicketWakesRead(pool, input),

    chooseTicketWakes: (input) => sessionPlaneTicketWakesChoose(pool, input),

    claim: (input) => sessionPlaneClaim(pool, input.secret, input.generation),

    answer: (input) => sessionPlaneAnswer(pool, input),

    fail: (input) => sessionPlaneFail(pool, input),

    watched: (input) => sessionPlaneWatched(pool, input),

    record: (input) => sessionPlaneRecord(pool, input),

    batches: (input) =>
      sessionPlaneRead(pool, input.secret, input.generation, {
        stream: input.stream,
        after: input.after,
        limit: input.limit,
      }),

    streams: (input) =>
      sessionPlaneStreams(pool, input.secret, input.generation),
  };
}

export function postgresSessionBearerAuthority(
  pool: pg.Pool,
): SessionBearerAuthority {
  return {
    authenticate: async (secret) => {
      const found = await pool.query<SessionBearerRow>(
        sql`SELECT tenant,project,session,kind,principal,scope,capabilities
              FROM authenticate_session_bearer(${sessionSecretDigest(secret)})
             WHERE kind = 'Thread'`,
      );
      const row = found.rows[0];
      return row === undefined
        ? undefined
        : {
            ...sessionIdentityOf(row),
            scope: sessionRowMember(
              allSessionScopes,
              row.scope,
              "session scope",
            ),
            capabilities: sessionRowCapabilities(row.capabilities),
          };
    },
  };
}
