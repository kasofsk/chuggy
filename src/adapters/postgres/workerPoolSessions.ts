import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";
import { z } from "zod";

import type { WorkerPoolThreadClosed } from "../../contract/workerPool.ts";
import { sessionTaskDocumentSchema } from "../../contract/workerTask.ts";
import {
  allSessionKinds,
  asSessionId,
} from "../../interpreter/agentSession.ts";
import { asRepositoryId } from "../../interpreter/finalizer.ts";
import type { RuntimePrecondition } from "../../interpreter/serviceRuntime.ts";
import { asProjectId } from "../../interpreter/projectStore.ts";
import type { ChatHostIdentity } from "../../interpreter/workerPoolIdentity.ts";
import type {
  SessionLaunchFacts,
  WorkerPoolSessionCandidate,
  WorkerPoolSessionOpened,
  WorkerPoolSessionOpening,
  WorkerPoolSessionRows,
  WorkerPoolSessions,
} from "../../interpreter/workerPoolSessions.ts";
import { projectRowCounter } from "./rows.ts";
import {
  sessionRowCapabilities,
  sessionRowMember,
  sessionRowText,
} from "./sessionRows.ts";

export function postgresSessionLaunchPrecondition(
  pool: pg.Pool,
  launch: SessionLaunchFacts,
): RuntimePrecondition {
  return {
    name: "session-launch-published",
    check: async (signal) => {
      signal.throwIfAborted();
      await pool.query(
        sql`INSERT INTO session_launch
              (singleton,image,authority,mirrors,bounds,model,deadline_secs,
               backoff_secs,published_at)
            VALUES (1,${launch.image},${JSON.stringify(launch.authority)}::jsonb,
                    ${JSON.stringify(launch.mirrors)}::jsonb,
                    ${JSON.stringify(launch.bounds)}::jsonb,${launch.model},
                    ${launch.deadlineSecs},${launch.placementBackoffSecs},now())
            ON CONFLICT (singleton) DO UPDATE
              SET image=EXCLUDED.image,authority=EXCLUDED.authority,
                  mirrors=EXCLUDED.mirrors,bounds=EXCLUDED.bounds,
                  model=EXCLUDED.model,deadline_secs=EXCLUDED.deadline_secs,
                  backoff_secs=EXCLUDED.backoff_secs,
                  published_at=EXCLUDED.published_at`,
      );
      signal.throwIfAborted();
      return { met: "Met" };
    },
  };
}

const sessionLaunchDocumentsSchema = z.strictObject({
  authority: sessionTaskDocumentSchema.shape.authority,
  mirrors: z.record(z.string(), z.string()),
  bounds: sessionTaskDocumentSchema.shape.bounds.required(),
});

async function sessionLaunch(
  pool: pg.Pool,
): Promise<SessionLaunchFacts | undefined> {
  const found = await pool.query<{
    image: string;
    authority: unknown;
    mirrors: unknown;
    bounds: unknown;
    model: string;
    deadline_secs: string;
    backoff_secs: string;
  }>(
    sql`SELECT image,authority,mirrors,bounds,model,
               deadline_secs::text AS deadline_secs,
               backoff_secs::text AS backoff_secs
          FROM session_launch WHERE singleton=1`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  const documents = sessionLaunchDocumentsSchema.parse({
    authority: row.authority,
    mirrors: row.mirrors,
    bounds: row.bounds,
  });
  return {
    image: row.image,
    authority: documents.authority,
    mirrors: Object.fromEntries(
      Object.entries(documents.mirrors).map(([bound, mirror]) => [
        asRepositoryId(bound),
        asRepositoryId(mirror),
      ]),
    ),
    bounds: documents.bounds,
    model: row.model,
    deadlineSecs: projectRowCounter(
      row.deadline_secs,
      "session launch deadline",
    ),
    placementBackoffSecs: projectRowCounter(
      row.backoff_secs,
      "session launch backoff",
    ),
  };
}

function workerPoolSessionBound(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError(`invalid pool session ${what}`);
  return value;
}

function sessionAssignmentsAnswered(
  found: pg.QueryResult<{ assignment: string | null }>,
): ReadonlySet<string> {
  return new Set(
    found.rows.flatMap((row) =>
      row.assignment === null ? [] : [row.assignment],
    ),
  );
}

function sessionCandidatesOf(
  rows: readonly {
    project: string | null;
    session: string | null;
    kind: string | null;
    capabilities: string[] | null;
    agent_reference: string | null;
  }[],
): readonly WorkerPoolSessionCandidate[] {
  return rows.map((row) => ({
    project: asProjectId(sessionRowText(row.project, "project")),
    session: asSessionId(sessionRowText(row.session, "session")),
    kind: sessionRowMember(allSessionKinds, row.kind, "session kind"),
    capabilities: sessionRowCapabilities(row.capabilities),
    ...(row.agent_reference === null
      ? {}
      : { agentReference: row.agent_reference }),
  }));
}

function sessionOpeningTerms(opening: WorkerPoolSessionOpening): {
  readonly capabilities: string[];
  readonly agentReference: string | null;
  readonly leaseSecs: number;
  readonly heldMax: number;
  readonly invocation: string;
  readonly launch: string;
} {
  return {
    capabilities: [...opening.candidate.capabilities],
    agentReference: opening.candidate.agentReference ?? null,
    leaseSecs: workerPoolSessionBound(opening.leaseSecs, "lease"),
    heldMax: workerPoolSessionBound(opening.heldMax, "held bound"),
    invocation: JSON.stringify(opening.invocation),
    launch: JSON.stringify(opening.launch),
  };
}

const sessionOpenedArms = ["Opened", "NotClaimable", "PoolFull"] as const;

function sessionOpenedOf(
  opened: pg.QueryResult<{ opened: string | null }>,
): WorkerPoolSessionOpened {
  return sessionRowMember(
    sessionOpenedArms,
    opened.rows[0]?.opened ?? null,
    "pool session opening",
  );
}

function sessionAnswered(
  found: pg.QueryResult<{ answered: boolean | null }>,
): boolean {
  return found.rows[0]?.answered === true;
}

function sessionImagesOf(
  found: pg.QueryResult<{ image: string | null }>,
): readonly string[] {
  return found.rows.flatMap((row) => (row.image === null ? [] : [row.image]));
}

type SessionClaimRows<Identity> = Pick<
  WorkerPoolSessionRows<Identity>,
  "among" | "awaiting" | "open"
>;

type SessionHoldRows<Identity> = Omit<
  WorkerPoolSessionRows<Identity>,
  keyof SessionClaimRows<Identity>
>;

function postgresChatHostSessionClaims(
  pool: pg.Pool,
): SessionClaimRows<ChatHostIdentity> {
  return {
    among: async (identity, assignments) =>
      assignments.length === 0
        ? new Set()
        : sessionAssignmentsAnswered(
            await pool.query<{ assignment: string | null }>(
              sql`SELECT a AS assignment FROM chat_host_session_assignments(
                    ${identity.tenant},${identity.owner},${identity.principal},
                    ${[...assignments]}::text[]) AS a`,
            ),
          ),
    awaiting: async (identity, backoffSecs, max, memberScope) =>
      sessionCandidatesOf(
        (
          await pool.query<{
            project: string | null;
            session: string | null;
            kind: string;
            capabilities: string[] | null;
            agent_reference: string | null;
          }>(
            sql`SELECT project,session,kind,capabilities,agent_reference
                  FROM chat_host_sessions_awaiting_claim(
                    ${identity.tenant},${identity.owner},${identity.principal},
                    ${backoffSecs},${workerPoolSessionBound(max, "claim bound")},
                    ${memberScope})
                 WHERE kind = 'Thread'`,
          )
        ).rows,
      ),
    open: async (identity, opening) => {
      const { candidate } = opening;
      const terms = sessionOpeningTerms(opening);
      const idleSecs =
        opening.idleSecs === undefined
          ? null
          : workerPoolSessionBound(opening.idleSecs, "idle bound");
      const hostCapabilities =
        opening.hostCapabilities === undefined
          ? null
          : [...opening.hostCapabilities];
      return sessionOpenedOf(
        await pool.query<{ opened: string | null }>(
          sql`SELECT open_chat_host_session_attempt(
                ${identity.tenant},${identity.owner},${identity.principal},
                ${candidate.project},${candidate.session},
                ${terms.capabilities}::text[],${terms.agentReference}::text,
                ${opening.attempt},${opening.assignment},${opening.bearer},
                ${opening.bearerSecretDigest},${terms.leaseSecs},
                ${opening.placementBackoffSecs},${terms.heldMax},
                ${terms.invocation}::jsonb,${opening.image},
                ${terms.launch}::jsonb,${idleSecs}::bigint,
                ${hostCapabilities}::text[])::text AS opened`,
        ),
      );
    },
  };
}

async function chatHostThreadsClosed(
  pool: pg.Pool,
  identity: ChatHostIdentity,
  max: number,
): Promise<readonly WorkerPoolThreadClosed[]> {
  const found = await pool.query<{
    project: string | null;
    session: string | null;
  }>(
    sql`SELECT project,session FROM chat_host_threads_closed(
          ${identity.tenant},${identity.owner},${identity.principal},
          ${workerPoolSessionBound(max, "closed thread bound")})`,
  );
  return found.rows.map((row) => ({
    project: sessionRowText(row.project, "project"),
    session: sessionRowText(row.session, "session"),
  }));
}

async function chatHostUnlistedEnded(
  pool: pg.Pool,
  identity: ChatHostIdentity,
  listed: readonly string[],
  max: number,
): Promise<number> {
  const found = await pool.query<{ ended: string | null }>(
    sql`SELECT end_unlisted_chat_host_session_attempts(
          ${identity.tenant},${identity.owner},${identity.principal},
          ${[...listed]}::text[],
          ${workerPoolSessionBound(max, "unlisted bound")})::text AS ended`,
  );
  return projectRowCounter(
    sessionRowText(found.rows[0]?.ended ?? null, "unlisted attempts ended"),
    "unlisted attempts ended",
  );
}

function postgresChatHostSessionHolds(
  pool: pg.Pool,
): SessionHoldRows<ChatHostIdentity> {
  return {
    renew: async (identity, assignment, leaseSecs) =>
      sessionAnswered(
        await pool.query<{ answered: boolean | null }>(
          sql`SELECT renew_chat_host_session_attempt(
                ${identity.tenant},${identity.owner},${identity.principal},
                ${assignment},
                ${workerPoolSessionBound(leaseSecs, "lease")})::boolean AS answered`,
        ),
      ),
    held: async (identity, assignment) =>
      sessionAnswered(
        await pool.query<{ answered: boolean | null }>(
          sql`SELECT chat_host_session_attempt_held(
                ${identity.tenant},${identity.owner},${identity.principal},
                ${assignment})::boolean AS answered`,
        ),
      ),
    refuse: async (identity, assignment, evidence) =>
      sessionAnswered(
        await pool.query<{ answered: boolean | null }>(
          sql`SELECT refuse_chat_host_session_attempt(
                ${identity.tenant},${identity.owner},${identity.principal},
                ${assignment},${evidence})::boolean AS answered`,
        ),
      ),
    release: async (identity, assignment) =>
      sessionAnswered(
        await pool.query<{ answered: boolean | null }>(
          sql`SELECT release_chat_host_session_attempt(
                ${identity.tenant},${identity.owner},${identity.principal},
                ${assignment})::boolean AS answered`,
        ),
      ),
    heldImages: async (identity, max) =>
      sessionImagesOf(
        await pool.query<{ image: string | null }>(
          sql`SELECT i AS image FROM chat_host_session_images(
                ${identity.tenant},${identity.owner},${identity.principal},
                ${workerPoolSessionBound(max, "held bound")}) AS i`,
        ),
      ),
    polled: async (identity) => {
      await pool.query(
        sql`UPDATE chat_host h SET last_polled_at=now()
              WHERE h.tenant=${identity.tenant} AND h.owner=${identity.owner}
                AND h.principal=${identity.principal}`,
      );
    },
  };
}

export function postgresWorkerPoolSessions(pool: pg.Pool): WorkerPoolSessions {
  return {
    launch: () => sessionLaunch(pool),
    threadsClosed: (identity, max) =>
      chatHostThreadsClosed(pool, identity, max),
    unlistedEnded: (identity, listed, max) =>
      chatHostUnlistedEnded(pool, identity, listed, max),
    ...postgresChatHostSessionClaims(pool),
    ...postgresChatHostSessionHolds(pool),
  };
}
