import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";
import { sessionEfforts } from "../../contract/http.ts";

import {
  placementRoutes,
  sessionRunnerStandings,
  type PlacementRoute,
} from "../../contract/rosters.ts";
import {
  allSessionScopes,
  allSessionStates,
  asSessionId,
  type SessionCapability,
  type SessionId,
  type SessionTurnId,
} from "../../interpreter/agentSession.ts";
import { asPrincipal, type Principal } from "../../interpreter/principal.ts";
import { asPublicInstant } from "../../interpreter/publicResource.ts";
import { sessionRunnerPolledSecsMax } from "../../interpreter/sessionPlacement.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
  type TenantId,
} from "../../interpreter/projectStore.ts";
import {
  allThreadTicketWakeReasons,
  type ThreadProjectTexts,
  type ThreadSeededDraft,
} from "../../interpreter/thread.ts";
import type {
  ThreadJobWakeStore,
  ThreadJobWakeUnbound,
  ThreadJobWakeView,
  ThreadWakeCandidate,
  ThreadWakeOffered,
  ThreadWakeRead,
  ThreadWakeStore,
} from "../../interpreter/threadWake.ts";
import type {
  ThreadClosed,
  MemberThreadRecord,
  ThreadHidden,
  ThreadMessageEnqueued,
  ThreadOpened,
  ThreadRecord,
  ThreadRenamed,
  ThreadSeedingRead,
  ThreadStandingRecord,
  ThreadStore,
  ThreadTurnRecord,
  ThreadTurnStopped,
} from "../../interpreter/threadRead.ts";
import { projectRowCounter } from "./rows.ts";
import { sessionSecretDigest } from "./sessionPlane.ts";
import { sessionStoreStreamRows } from "./sessionStoreReads.ts";
import {
  sessionRowCapabilities,
  sessionRowMember,
  sessionRowText,
  sessionTurnStandingOf,
  threadTicketWakesOf,
  type SessionTurnStandingRow,
} from "./sessionRows.ts";

const draftWithoutABrief = "no brief yet";

interface ThreadIdentityRow {
  readonly session: string | null;
  readonly principal: string | null;
  readonly agent_reference: string | null;
  readonly turns: string | null;
  readonly first_message: string | null;
  readonly member_title: string | null;
  readonly opened_at: string | null;
  readonly last_activity_at: string | null;
  readonly hidden_at: string | null;
}

interface ThreadListingRow extends ThreadIdentityRow {
  readonly state: string | null;
}

interface ThreadStandingRow extends ThreadIdentityRow, SessionTurnStandingRow {
  readonly session_state: string | null;
  readonly next_before: string | null;
  readonly input: string | null;
  readonly result: string | null;
}

function threadRecordOf(
  row: ThreadIdentityRow,
  state: string | null,
): ThreadRecord {
  return {
    session: asSessionId(sessionRowText(row.session, "session")),
    principal: asPrincipal(sessionRowText(row.principal, "principal")),
    state: sessionRowMember(allSessionStates, state, "session state"),
    turns: projectRowCounter(
      sessionRowText(row.turns, "thread turns"),
      "thread turns",
    ),
    ...(row.agent_reference === null
      ? {}
      : { agentReference: row.agent_reference }),
    ...(row.first_message === null ? {} : { firstMessage: row.first_message }),
    ...(row.member_title === null ? {} : { memberTitle: row.member_title }),
    openedAt: asPublicInstant(sessionRowText(row.opened_at, "thread opening")),
    lastActivityAt: asPublicInstant(
      sessionRowText(row.last_activity_at, "thread activity"),
    ),
    hidden: row.hidden_at !== null,
  };
}

function threadTurnRecordOf(
  row: ThreadStandingRow,
): ThreadTurnRecord | undefined {
  const standing = sessionTurnStandingOf(row);
  if (standing === undefined) return undefined;
  return {
    ...standing,
    input: sessionRowText(row.input, "turn input"),
    ...(row.result === null ? {} : { result: row.result }),
  };
}

async function threadStandingRows(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
  before: number | undefined,
  limit: number,
): Promise<readonly ThreadStandingRow[]> {
  const found = await pool.query<ThreadStandingRow>(
    sql`SELECT session,principal,session_state,agent_reference,
               turns::text AS turns,first_message,member_title,
               to_char(opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS opened_at,
               to_char(last_activity_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS last_activity_at,
               hidden_at::text AS hidden_at,
               next_before::text AS next_before,
               turn,turn_ordinal::text AS turn_ordinal,input_kind,
               turn_state,input,result,failure,model,tokens::text AS tokens,
               cost_micros::text AS cost_micros,
               duration_ms::text AS duration_ms,tools,
               batch_first::text AS batch_first,batch_last::text AS batch_last
          FROM read_thread_standing(
                 ${partition.tenant},${partition.project},${session},
                 ${before ?? null},${limit})`,
  );
  return found.rows;
}

async function threadJobsStanding(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
): Promise<boolean> {
  const found = await pool.query<{ standing: boolean | null }>(
    sql`SELECT thread_jobs_standing(
          ${partition.tenant},${partition.project},${session})::boolean AS standing`,
  );
  return found.rows[0]?.standing === true;
}

async function threadChatHostCapabilities(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
): Promise<readonly SessionCapability[] | undefined> {
  const found = await pool.query<{ capabilities: string[] | null }>(
    sql`SELECT thread_chat_host_capabilities(
          ${partition.tenant},${partition.project},${session})::text[] AS capabilities`,
  );
  const held = found.rows[0]?.capabilities ?? null;
  return held === null ? undefined : sessionRowCapabilities(held);
}

async function threadStanding(
  pool: pg.Pool,
  partition: Partition,
  session: SessionId,
  before: number | undefined,
  limit: number,
  streamsMax: number,
): Promise<ThreadStandingRecord | undefined> {
  const rows = await threadStandingRows(
    pool,
    partition,
    session,
    before,
    limit,
  );
  const head = rows[0];
  if (head === undefined) return undefined;
  const chatHostCapabilities = await threadChatHostCapabilities(
    pool,
    partition,
    session,
  );
  const nextBefore =
    head.next_before === null
      ? undefined
      : projectRowCounter(head.next_before, "thread mailbox cursor");
  return {
    thread: threadRecordOf(head, head.session_state),
    turns: rows.flatMap((row) => {
      const turn = threadTurnRecordOf(row);
      return turn === undefined ? [] : [turn];
    }),
    ...(nextBefore === undefined ? {} : { nextBefore }),
    streams: await sessionStoreStreamRows(pool, partition, session, streamsMax),
    jobsStanding: await threadJobsStanding(pool, partition, session),
    ...(chatHostCapabilities === undefined ? {} : { chatHostCapabilities }),
  };
}

async function threadReadBack(
  pool: pg.Pool,
  streamsMax: number,
  partition: Partition,
  session: SessionId,
  what: string,
): Promise<ThreadRecord> {
  const standing = await threadStanding(
    pool,
    partition,
    session,
    undefined,
    1,
    streamsMax,
  );
  if (standing === undefined)
    throw new Error(`postgres thread: ${session} was ${what} and is not there`);
  return standing.thread;
}

function threadMessageEnqueued(row: {
  readonly enqueued: string | null;
  readonly ordinal: string | null;
}): ThreadMessageEnqueued {
  const { enqueued } = row;
  if (
    enqueued === "NoThread" ||
    enqueued === "NotYourThread" ||
    enqueued === "Closed" ||
    enqueued === "Backlogged"
  )
    return { enqueued };
  if (
    (enqueued === "Enqueued" || enqueued === "AlreadyEnqueued") &&
    row.ordinal !== null
  )
    return {
      enqueued,
      ordinal: projectRowCounter(row.ordinal, "thread turn ordinal"),
    };
  throw new Error(`postgres thread: the mailbox answered ${String(enqueued)}`);
}

async function threadListing(
  pool: pg.Pool,
  partition: Partition,
  reader: Principal,
  limit: number,
): Promise<readonly ThreadRecord[]> {
  const found = await pool.query<ThreadListingRow>(
    sql`SELECT session,principal,state,agent_reference,
               turns::text AS turns,first_message,member_title,
               to_char(opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS opened_at,
               to_char(last_activity_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS last_activity_at,
               hidden_at::text AS hidden_at
          FROM read_project_threads(
                 ${partition.tenant},${partition.project},${reader},${limit})`,
  );
  return found.rows.map((row) => threadRecordOf(row, row.state));
}

interface MemberThreadRow extends ThreadListingRow {
  readonly project: string | null;
  readonly scope: string | null;
}

async function threadMemberListing(
  pool: pg.Pool,
  input: {
    readonly tenant: TenantId;
    readonly principal: Principal;
    readonly limit: number;
  },
): Promise<readonly MemberThreadRecord[]> {
  const found = await pool.query<MemberThreadRow>(
    sql`SELECT project,scope,session,principal,state,agent_reference,
               turns::text AS turns,first_message,member_title,
               to_char(opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS opened_at,
               to_char(last_activity_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS last_activity_at,
               hidden_at::text AS hidden_at
          FROM read_member_threads(
                 ${input.tenant},${input.principal},${input.limit})`,
  );
  return found.rows.map((row) => ({
    ...threadRecordOf(row, row.state),
    project: asProjectId(sessionRowText(row.project, "thread project")),
    scope: sessionRowMember(allSessionScopes, row.scope, "session scope"),
  }));
}

function threadOpening(row: {
  readonly opened: string | null;
  readonly session: string | null;
  readonly threads_max: string | null;
}):
  | { readonly opened: "Opened" | "AlreadyOpen"; readonly session: SessionId }
  | { readonly opened: "ThreadLimitReached"; readonly threadsMax: number } {
  if (row.opened === "ThreadLimitReached")
    return {
      opened: row.opened,
      threadsMax: projectRowCounter(
        sessionRowText(row.threads_max, "thread limit"),
        "thread limit",
      ),
    };
  if (row.opened !== "Opened" && row.opened !== "AlreadyOpen")
    throw new Error(`postgres thread: opening answered ${String(row.opened)}`);
  return {
    opened: row.opened,
    session: asSessionId(sessionRowText(row.session, "thread session")),
  };
}

interface ThreadOpeningRow {
  readonly opened: string | null;
  readonly session: string | null;
  readonly threads_max: string | null;
}

async function threadOpenAnswered(
  pool: pg.Pool,
  streamsMax: number,
  partition: Partition,
  rows: readonly ThreadOpeningRow[],
): Promise<ThreadOpened> {
  const row = rows[0];
  if (row === undefined)
    throw new Error("postgres thread: opening returned no verdict");
  const opening = threadOpening(row);
  if (opening.opened === "ThreadLimitReached") return opening;
  return {
    opened: opening.opened,
    thread: await threadReadBack(
      pool,
      streamsMax,
      partition,
      opening.session,
      "opened",
    ),
  };
}

async function threadOpen(
  pool: pg.Pool,
  streamsMax: number,
  input: Parameters<ThreadStore["open"]>[0],
): Promise<ThreadOpened> {
  const answered = await pool.query<ThreadOpeningRow>(
    sql`SELECT opened,session,threads_max::text AS threads_max
          FROM open_member_thread(
            ${input.partition.tenant},${input.partition.project},
            ${input.principal},${input.session},${input.key},
            ${input.credentialSlot},${input.systemPrompt},
            ${input.model ?? null},${input.effort ?? null})`,
  );
  return threadOpenAnswered(pool, streamsMax, input.partition, answered.rows);
}

async function threadOpenUnscoped(
  pool: pg.Pool,
  streamsMax: number,
  input: Parameters<ThreadStore["openUnscoped"]>[0],
): Promise<ThreadOpened> {
  const answered = await pool.query<ThreadOpeningRow>(
    sql`SELECT opened,session,threads_max::text AS threads_max
          FROM open_unscoped_thread(
            ${input.partition.tenant},${input.principal},${input.session},
            ${input.key},${input.credentialSlot},${input.systemPrompt})`,
  );
  return threadOpenAnswered(pool, streamsMax, input.partition, answered.rows);
}

interface ThreadEnqueueInput {
  readonly partition: Partition;
  readonly principal: Principal;
  readonly session: SessionId;
  readonly turn: SessionTurnId;
  readonly input: string;
  readonly route: PlacementRoute;
}

async function threadEnqueue(
  pool: pg.Pool,
  input: ThreadEnqueueInput,
): Promise<ThreadMessageEnqueued> {
  const answered = await pool.query<{
    enqueued: string | null;
    ordinal: string | null;
  }>(
    sql`SELECT enqueued,ordinal::text AS ordinal
          FROM enqueue_thread_message(
            ${input.partition.tenant},${input.partition.project},
            ${input.principal},${input.session},
            ${input.turn},${input.input},${input.route})`,
  );
  const row = answered.rows[0];
  if (row === undefined)
    throw new Error("postgres thread: the message door returned no verdict");
  return threadMessageEnqueued(row);
}

async function threadOfferReplyEnqueue(
  pool: pg.Pool,
  input: ThreadEnqueueInput,
): Promise<ThreadMessageEnqueued> {
  const answered = await pool.query<{
    enqueued: string | null;
    ordinal: string | null;
  }>(
    sql`SELECT enqueued,ordinal::text AS ordinal
          FROM enqueue_thread_offer_reply(
            ${input.partition.tenant},${input.partition.project},
            ${input.principal},${input.session},
            ${input.turn},${input.input},${input.route})`,
  );
  const row = answered.rows[0];
  if (row === undefined)
    throw new Error(
      "postgres thread: the offer reply door returned no verdict",
    );
  return threadMessageEnqueued(row);
}

const stoppedArms: readonly ThreadTurnStopped[] = [
  "Stopped",
  "AlreadyEnded",
  "NoThread",
  "NotYourThread",
  "Closed",
  "NoTurn",
];

async function threadTurnStop(
  pool: pg.Pool,
  input: {
    readonly partition: Partition;
    readonly principal: Principal;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
  },
): Promise<ThreadTurnStopped> {
  const answered = await pool.query<{ stopped: string | null }>(
    sql`SELECT stop_thread_turn(
          ${input.partition.tenant},${input.partition.project},
          ${input.principal},${input.session},${input.turn})::text AS stopped`,
  );
  const stopped = stoppedArms.find((arm) => arm === answered.rows[0]?.stopped);
  if (stopped === undefined)
    throw new Error(
      `postgres thread: stopping a turn answered ${String(answered.rows[0]?.stopped)}`,
    );
  return stopped;
}

async function threadClose(
  pool: pg.Pool,
  streamsMax: number,
  input: {
    readonly partition: Partition;
    readonly session: SessionId;
  },
): Promise<ThreadClosed> {
  const answered = await pool.query<{ closed: string | null }>(
    sql`SELECT close_member_thread(
          ${input.partition.tenant},${input.partition.project},
          ${input.session})::text AS closed`,
  );
  const closed = answered.rows[0]?.closed;
  if (closed === "NoThread") return { closed };
  if (closed !== "Closed" && closed !== "AlreadyClosed")
    throw new Error(`postgres thread: closing answered ${String(closed)}`);
  return {
    closed,
    thread: await threadReadBack(
      pool,
      streamsMax,
      input.partition,
      input.session,
      "closed",
    ),
  };
}

async function threadRename(
  pool: pg.Pool,
  streamsMax: number,
  input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly title: string;
  },
): Promise<ThreadRenamed> {
  const answered = await pool.query<{ renamed: string | null }>(
    sql`SELECT rename_member_thread(
          ${input.partition.tenant},${input.partition.project},
          ${input.session},${input.title})::text AS renamed`,
  );
  const renamed = answered.rows[0]?.renamed;
  if (renamed === "NoThread") return { renamed };
  if (renamed !== "Renamed")
    throw new Error(`postgres thread: renaming answered ${String(renamed)}`);
  return {
    renamed,
    thread: await threadReadBack(
      pool,
      streamsMax,
      input.partition,
      input.session,
      "renamed",
    ),
  };
}

async function threadHide(
  pool: pg.Pool,
  streamsMax: number,
  input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly hidden: boolean;
  },
): Promise<ThreadHidden> {
  const answered = await pool.query<{ hidden: string | null }>(
    sql`SELECT hide_member_thread(
          ${input.partition.tenant},${input.partition.project},
          ${input.session},${input.hidden})::text AS hidden`,
  );
  const hidden = answered.rows[0]?.hidden;
  if (hidden === "NoThread") return { hidden };
  if (hidden !== "Hidden" && hidden !== "Shown")
    throw new Error(`postgres thread: hiding answered ${String(hidden)}`);
  return {
    hidden,
    thread: await threadReadBack(
      pool,
      streamsMax,
      input.partition,
      input.session,
      hidden === "Hidden" ? "hidden" : "shown",
    ),
  };
}

export function postgresThreads(
  pool: pg.Pool,
  bounds: {
    readonly streamsMax: number;
  },
): ThreadStore {
  return {
    threads: (partition, reader, limit) =>
      threadListing(pool, partition, reader, limit),
    open: (input) => threadOpen(pool, bounds.streamsMax, input),
    openUnscoped: (input) => threadOpenUnscoped(pool, bounds.streamsMax, input),
    memberThreads: (input) => threadMemberListing(pool, input),
    standing: (input) =>
      threadStanding(
        pool,
        input.partition,
        input.session,
        input.query.before,
        input.query.limit,
        bounds.streamsMax,
      ),
    enqueueMessage: (input) => threadEnqueue(pool, input),
    enqueueOfferReply: (input) => threadOfferReplyEnqueue(pool, input),
    stopTurn: (input) => threadTurnStop(pool, input),
    close: (input) => threadClose(pool, bounds.streamsMax, input),
    rename: (input) => threadRename(pool, bounds.streamsMax, input),
    hide: (input) => threadHide(pool, bounds.streamsMax, input),
  };
}

async function threadProjectTexts(
  pool: pg.Pool,
  partition: Partition,
): Promise<ThreadProjectTexts> {
  const found = await pool.query<{
    north_star: string | null;
    thread_standing_rules: string | null;
    thread_model: string | null;
    thread_effort: string | null;
  }>(
    sql`SELECT north_star,thread_standing_rules,thread_model,thread_effort
            FROM selector_project_settings
           WHERE tenant=${partition.tenant} AND project=${partition.project}`,
  );
  const row = found.rows[0];
  if (row === undefined) return {};
  return {
    ...(row.north_star === null ? {} : { northStar: row.north_star }),
    ...(row.thread_standing_rules === null
      ? {}
      : { standingRules: row.thread_standing_rules }),
    ...(row.thread_model === null ? {} : { model: row.thread_model }),
    ...(row.thread_effort === null
      ? {}
      : {
          effort: sessionRowMember(
            sessionEfforts,
            row.thread_effort,
            "thread effort",
          ),
        }),
  };
}

export function postgresThreadSeeding(pool: pg.Pool): ThreadSeedingRead {
  return {
    projectTexts: (partition) => threadProjectTexts(pool, partition),

    drafts: async (partition, author, limit) => {
      const found = await pool.query<{
        ticket: string;
        intent: string | null;
      }>(
        sql`SELECT open.ticket::text AS ticket,open.intent
              FROM read_project_drafts(
                     ${partition.tenant},${partition.project},NULL,${limit}) open
              JOIN draft_revision authored
                ON authored.tenant=${partition.tenant}
               AND authored.project=${partition.project}
               AND authored.ticket=open.ticket
               AND authored.authoring_version=open.authoring_version
             WHERE authored.authority_kind=${author.kind}
               AND authored.authority_subject=${author.subject}
             ORDER BY open.ticket`,
      );
      return found.rows.map((row): ThreadSeededDraft => ({
        ticket: projectRowCounter(
          sessionRowText(row.ticket, "draft ticket"),
          "draft ticket",
        ),
        summary: row.intent ?? draftWithoutABrief,
      }));
    },
  };
}

function threadWokenRow(row: {
  readonly enqueued: string | null;
  readonly ordinal: string | null;
}): ThreadWakeOffered {
  const woken = row.enqueued;
  if (woken === "NoThread" || woken === "Closed" || woken === "Backlogged")
    return { woken };
  if ((woken === "Woken" || woken === "AlreadyWoken") && row.ordinal !== null)
    return {
      woken,
      ordinal: projectRowCounter(row.ordinal, "wake turn ordinal"),
    };
  throw new Error(
    `postgres thread wake: the mailbox answered ${String(woken)}`,
  );
}

function threadWakeCandidateOf(row: {
  readonly sequence: string | null;
  readonly tenant: string | null;
  readonly project: string | null;
  readonly resource: string | null;
  readonly reason: string | null;
  readonly principal: string | null;
  readonly session: string | null;
  readonly route: string | null;
  readonly runner: string | null;
  readonly thread_standing_rules: string | null;
  readonly ticket_wakes_thread: string | null;
  readonly ticket_wakes_host: string | null;
}): ThreadWakeCandidate {
  return {
    ...(row.thread_standing_rules === null
      ? {}
      : { standingRules: row.thread_standing_rules }),
    sequence: projectRowCounter(
      sessionRowText(row.sequence, "change sequence"),
      "change sequence",
    ),
    partition: {
      tenant: asTenantId(sessionRowText(row.tenant, "tenant")),
      project: asProjectId(sessionRowText(row.project, "project")),
    },
    resource: sessionRowText(row.resource, "change resource"),
    reason: sessionRowMember(
      allThreadTicketWakeReasons,
      row.reason,
      "thread wake reason",
    ),
    principal: asPrincipal(sessionRowText(row.principal, "principal")),
    session: asSessionId(sessionRowText(row.session, "session")),
    route: sessionRowMember(placementRoutes, row.route, "thread route"),
    runner: sessionRowMember(
      sessionRunnerStandings,
      row.runner,
      "runner standing",
    ),
    ticketWakes: threadTicketWakesOf(
      row.ticket_wakes_thread,
      row.ticket_wakes_host,
    ),
  };
}

async function threadWakeCandidates(
  pool: pg.Pool,
  after: number,
  limit: number,
): Promise<ThreadWakeRead> {
  const horizon = await pool.query<{ through: string | null }>(
    sql`SELECT thread_wake_horizon()::text AS through`,
  );
  const through = projectRowCounter(
    sessionRowText(horizon.rows[0]?.through ?? null, "wake horizon"),
    "wake horizon",
  );
  const found = await pool.query<{
    sequence: string | null;
    tenant: string | null;
    project: string | null;
    resource: string | null;
    reason: string | null;
    principal: string | null;
    session: string | null;
    route: string | null;
    runner: string | null;
    thread_standing_rules: string | null;
    ticket_wakes_thread: string | null;
    ticket_wakes_host: string | null;
  }>(
    sql`SELECT candidate.sequence::text AS sequence,candidate.tenant,
               candidate.project,candidate.resource,candidate.reason,
               candidate.principal,candidate.session,routed.route,
               runners.member_standing AS runner,
               settings.thread_standing_rules,
               wakes.thread AS ticket_wakes_thread,
               wakes.host AS ticket_wakes_host
          FROM thread_wake_candidates(${after},${through},${limit}) candidate
          CROSS JOIN LATERAL session_route(candidate.tenant,candidate.project,
                                           'Thread') routed
          CROSS JOIN LATERAL session_runner_standing(
            candidate.tenant,candidate.project,candidate.principal,
            ${sessionRunnerPolledSecsMax}) runners
          LEFT JOIN selector_project_settings settings
            ON settings.tenant=candidate.tenant
           AND settings.project=candidate.project
          LEFT JOIN LATERAL thread_ticket_wakes(candidate.tenant,
            candidate.project,candidate.session) wakes ON true
         ORDER BY candidate.sequence,candidate.session`,
  );
  return { page: found.rows.map(threadWakeCandidateOf), through };
}

async function threadWake(
  pool: pg.Pool,
  input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
    readonly input: string;
    readonly route: PlacementRoute;
  },
): Promise<ThreadWakeOffered> {
  const answered = await pool.query<{
    enqueued: string | null;
    ordinal: string | null;
  }>(
    sql`SELECT enqueued,ordinal::text AS ordinal FROM wake_member_thread(
          ${input.partition.tenant},${input.partition.project},
          ${input.session},${input.turn},${input.input},${input.route})`,
  );
  const row = answered.rows[0];
  if (row === undefined)
    throw new Error("postgres thread wake: the door returned no verdict");
  return threadWokenRow(row);
}

export function postgresThreadWakes(pool: pg.Pool): ThreadWakeStore {
  return {
    cursor: async () => {
      const found = await pool.query<{ sequence: string }>(
        sql`SELECT sequence::text AS sequence FROM thread_wake_cursor`,
      );
      const row = found.rows[0];
      if (row === undefined)
        throw new Error("postgres thread wake: the cursor row is missing");
      return projectRowCounter(
        sessionRowText(row.sequence, "wake cursor"),
        "wake cursor",
      );
    },
    candidates: (after, limit) => threadWakeCandidates(pool, after, limit),
    wake: (input) => threadWake(pool, input),
    advance: async (sequence) => {
      const moved = await pool.query<{ sequence: string | null }>(
        sql`SELECT advance_thread_wake_cursor(${sequence})::text AS sequence`,
      );
      return projectRowCounter(
        sessionRowText(moved.rows[0]?.sequence ?? null, "wake cursor"),
        "wake cursor",
      );
    },
  };
}

function threadJobWakeViewOf(row: {
  readonly verdict: string | null;
  readonly tenant: string | null;
  readonly project: string | null;
  readonly session: string | null;
  readonly principal: string | null;
  readonly route: string | null;
  readonly runner: string | null;
  readonly inquiry_runner: string | null;
  readonly standing_rules: string | null;
}): ThreadJobWakeView | ThreadJobWakeUnbound {
  if (row.verdict === "Fenced" || row.verdict === "NotChatHostThread")
    return row.verdict;
  if (row.verdict !== "Viewed")
    throw new Error(
      `postgres thread job wake: the view answered ${String(row.verdict)}`,
    );
  return {
    ...(row.standing_rules === null
      ? {}
      : { standingRules: row.standing_rules }),
    partition: {
      tenant: asTenantId(sessionRowText(row.tenant, "tenant")),
      project: asProjectId(sessionRowText(row.project, "project")),
    },
    principal: asPrincipal(sessionRowText(row.principal, "principal")),
    session: asSessionId(sessionRowText(row.session, "session")),
    route: sessionRowMember(placementRoutes, row.route, "thread route"),
    runner: sessionRowMember(
      sessionRunnerStandings,
      row.runner,
      "runner standing",
    ),
    inquiryRunner: sessionRowMember(
      sessionRunnerStandings,
      row.inquiry_runner,
      "inquiry runner standing",
    ),
  };
}

export function postgresThreadJobWakes(pool: pg.Pool): ThreadJobWakeStore {
  return {
    wakeView: async (bearer) => {
      const found = await pool.query<{
        verdict: string | null;
        tenant: string | null;
        project: string | null;
        session: string | null;
        principal: string | null;
        route: string | null;
        runner: string | null;
        inquiry_runner: string | null;
        standing_rules: string | null;
      }>(
        sql`SELECT verdict,tenant,project,session,principal,route,runner,
                   inquiry_runner,standing_rules
              FROM thread_job_wake_view(${sessionSecretDigest(bearer.secret)},
                     ${bearer.generation},${sessionRunnerPolledSecsMax})`,
      );
      const row = found.rows[0];
      if (row === undefined)
        throw new Error("postgres thread job wake: the view returned no row");
      return threadJobWakeViewOf(row);
    },
    wakeThread: async (input) => {
      const answered = await pool.query<{
        verdict: string | null;
        ordinal: string | null;
      }>(
        sql`SELECT verdict,ordinal::text AS ordinal FROM wake_thread_job(
              ${sessionSecretDigest(input.secret)},${input.generation},
              ${input.turn},${input.input},${input.route})`,
      );
      const row = answered.rows[0];
      if (row === undefined)
        throw new Error(
          "postgres thread job wake: the door returned no verdict",
        );
      return row.verdict === "Fenced" || row.verdict === "NotChatHostThread"
        ? row.verdict
        : threadWokenRow({ enqueued: row.verdict, ordinal: row.ordinal });
    },
  };
}
