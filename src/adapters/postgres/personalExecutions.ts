import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import { asExecutionRequirement } from "../../contract/executionRequirement.ts";
import { asProjectId, type ProjectId } from "../../interpreter/projectStore.ts";
import type { WorkerPoolCredentialOutcome } from "../../contract/workerPool.ts";
import type {
  PersonalRunnerIdentity,
  WorkerPoolClaimed,
  WorkerPoolClaimTerms,
  WorkerPoolExecutionHolds,
  WorkerPoolPersonalClaimed,
  WorkerPoolPersonalClaimTerms,
} from "../../interpreter/workerPool.ts";
import { executionRowResources } from "./schedulerRows.ts";

export interface PersonalExecutionClaim {
  readonly assignment: string;
  readonly digest: string;
  readonly projects: readonly ProjectId[];
}

async function personalExecutionClaimLocked(
  client: pg.PoolClient,
  identity: PersonalRunnerIdentity,
): Promise<void> {
  await client.query<{ locked: string | null }>(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(
          'personal-runner-claim:' || ${identity.tenant} || '/' || ${identity.owner}, 0))::text AS locked`,
  );
}

async function personalExecutionHoldFree(
  client: pg.Pool | pg.PoolClient,
  identity: PersonalRunnerIdentity,
  terms: WorkerPoolClaimTerms,
): Promise<boolean> {
  const found = await client.query<{ holding: string | null }>(
    sql`SELECT personal_runner_holding_completions(r.tenant,r.owner,r.principal,
          r.capabilities,r.memory_ceiling_mib,${terms.memoryMibDefault}::bigint)::text AS holding
        FROM personal_runner r
        WHERE r.tenant=${identity.tenant} AND r.owner=${identity.owner}
          AND r.principal=${identity.principal}`,
  );
  return Number(found.rows[0]?.holding ?? 0) < terms.jobsLeft;
}

interface PersonalExecutionClaimedRow {
  readonly requirement: unknown;
  readonly runtime: string | null;
  readonly cpu_millis: number | null;
  readonly memory_mib: number | null;
  readonly project: string;
}

export async function personalExecutionClaimed(
  client: pg.PoolClient,
  identity: PersonalRunnerIdentity,
  terms: WorkerPoolPersonalClaimTerms,
  claim: PersonalExecutionClaim,
): Promise<WorkerPoolPersonalClaimed | undefined> {
  const room = terms.memoryRoomMib ?? null;
  await personalExecutionClaimLocked(client, identity);
  const unstarted = await personalExecutionHoldFree(client, identity, terms);
  const found = await client.query<PersonalExecutionClaimedRow>(
    sql`WITH chosen AS (
        SELECT q.tenant,q.project,q.execution,q.attempt,q.agent,held.admitted_by_press
        FROM execution_attempt q
        JOIN execution x
          ON x.tenant=q.tenant AND x.project=q.project AND x.execution=q.execution
        JOIN personal_runner r ON r.tenant=q.tenant
        JOIN personal_runner_project l
          ON l.tenant=r.tenant AND l.owner=r.owner AND l.project=q.project
        CROSS JOIN LATERAL (SELECT h.paused_until,h.admitted_by_press FROM agent_account_pause(r.owner,q.agent) h
            WHERE r.credentials_named->q.agent IS NULL
          UNION ALL SELECT h.paused_until,h.admitted_by_press FROM agent_account_named_pause(r.owner,q.agent,
            ARRAY(SELECT jsonb_array_elements_text(r.credentials_named->q.agent))) h
            WHERE r.credentials_named->q.agent IS NOT NULL) held
        WHERE q.tenant=${identity.tenant} AND r.owner=${identity.owner}
          AND r.principal=${identity.principal}
          AND q.project=ANY(${[...claim.projects] as string[]}::text[])
          AND q.state='Placing' AND q.pool IS NULL AND q.invoked
          AND x.placement='Pool' AND x.status='Launching'
          AND x.owner=r.owner
          AND q.recovery_epoch=(SELECT e.epoch FROM recovery_epoch e ORDER BY e.ordinal DESC LIMIT 1)
          AND worker_pool_inventory_matches(x.requirement_value,r.capabilities) AND worker_pool_agent_offered(q.agent,r.capabilities,r.agents_advertised)
          AND (r.memory_ceiling_mib IS NULL
               OR COALESCE(x.memory_mib,${terms.memoryMibDefault}::bigint)<=r.memory_ceiling_mib)
          AND (${room}::bigint IS NULL
               OR COALESCE(x.memory_mib,${terms.memoryMibDefault}::bigint)<=${room}::bigint)
          AND (SELECT count(*) FROM execution_attempt h
                WHERE h.tenant=q.tenant AND h.personal AND h.pool=r.owner
                  AND h.pool_principal=r.principal
                  AND h.state IN ('Placing','Running')) < ${terms.heldMax}::bigint
          AND EXISTS(SELECT 1 FROM project p
            WHERE p.tenant=q.tenant AND p.project=q.project AND p.lifecycle='Active')
          AND (held.paused_until IS NULL OR held.admitted_by_press)
          AND (${unstarted}::boolean
               OR execution_attempt_started(q.tenant,q.project,q.execution,q.attempt))
        ORDER BY execution_attempt_started(q.tenant,q.project,q.execution,q.attempt) DESC,
          CASE l.priority WHEN 'High' THEN 0 WHEN 'Normal' THEN 1 ELSE 2 END,
          execution_ticket_registered(x.tenant,x.project,x.ticket),q.opened_at,q.attempt
        LIMIT 1 FOR UPDATE OF q, x SKIP LOCKED),
      spent AS (UPDATE agent_account_press p SET spent_at=now() FROM chosen c
        WHERE c.admitted_by_press AND p.principal=${identity.owner} AND p.agent=c.agent
          AND p.spent_at IS NULL RETURNING p.principal)
      UPDATE execution_attempt a SET
        pool=${identity.owner},pool_principal=${identity.principal},
        personal=true,assignment=${claim.assignment},pool_refusal=NULL,
        runner_benches_credential=${terms.runnerBenchesCredential === true},
        capability_secret_digest=${claim.digest},
        lease_owner=${identity.owner},
        lease_expires_at=now()+make_interval(secs=>${terms.leaseSecs}::double precision),
        claimed_at=now()
      FROM execution e, chosen c
      WHERE e.tenant=a.tenant AND e.project=a.project AND e.execution=a.execution
        AND (a.tenant,a.project,a.execution,a.attempt)=(c.tenant,c.project,c.execution,c.attempt)
        AND (NOT c.admitted_by_press OR EXISTS(SELECT 1 FROM spent))
      RETURNING e.requirement_value AS requirement, a.runtime, e.cpu_millis, e.memory_mib, a.project`,
  );
  const row = found.rows[0];
  return row === undefined
    ? undefined
    : { ...workerPoolClaimedRow(row), project: asProjectId(row.project) };
}

export async function personalExecutionWaiting(
  pool: pg.Pool,
  identity: PersonalRunnerIdentity,
  terms: WorkerPoolClaimTerms,
  projects: readonly ProjectId[],
): Promise<boolean> {
  const room = terms.memoryRoomMib ?? null;
  const unstarted = await personalExecutionHoldFree(pool, identity, terms);
  const found = await pool.query<{ waiting: boolean }>(
    sql`SELECT EXISTS(
        SELECT 1
        FROM execution_attempt q
        JOIN execution x
          ON x.tenant=q.tenant AND x.project=q.project AND x.execution=q.execution
        JOIN personal_runner r ON r.tenant=q.tenant
        JOIN personal_runner_project l
          ON l.tenant=r.tenant AND l.owner=r.owner AND l.project=q.project
        CROSS JOIN LATERAL (SELECT h.paused_until,h.admitted_by_press FROM agent_account_pause(r.owner,q.agent) h
            WHERE r.credentials_named->q.agent IS NULL
          UNION ALL SELECT h.paused_until,h.admitted_by_press FROM agent_account_named_pause(r.owner,q.agent,
            ARRAY(SELECT jsonb_array_elements_text(r.credentials_named->q.agent))) h
            WHERE r.credentials_named->q.agent IS NOT NULL) held
        WHERE q.tenant=${identity.tenant} AND r.owner=${identity.owner}
          AND r.principal=${identity.principal}
          AND q.project=ANY(${[...projects] as string[]}::text[])
          AND q.state='Placing' AND q.pool IS NULL AND q.invoked
          AND x.placement='Pool' AND x.status='Launching'
          AND x.owner=r.owner
          AND q.recovery_epoch=(SELECT e.epoch FROM recovery_epoch e ORDER BY e.ordinal DESC LIMIT 1)
          AND worker_pool_inventory_matches(x.requirement_value,r.capabilities) AND worker_pool_agent_offered(q.agent,r.capabilities,r.agents_advertised)
          AND (r.memory_ceiling_mib IS NULL
               OR COALESCE(x.memory_mib,${terms.memoryMibDefault}::bigint)<=r.memory_ceiling_mib)
          AND (${room}::bigint IS NULL
               OR COALESCE(x.memory_mib,${terms.memoryMibDefault}::bigint)<=${room}::bigint)
          AND (SELECT count(*) FROM execution_attempt h
                WHERE h.tenant=q.tenant AND h.personal AND h.pool=r.owner
                  AND h.pool_principal=r.principal
                  AND h.state IN ('Placing','Running')) < ${terms.heldMax}::bigint
          AND EXISTS(SELECT 1 FROM project p
            WHERE p.tenant=q.tenant AND p.project=q.project AND p.lifecycle='Active')
          AND (held.paused_until IS NULL OR held.admitted_by_press)
          AND (${unstarted}::boolean
               OR execution_attempt_started(q.tenant,q.project,q.execution,q.attempt))
      ) AS waiting`,
  );
  return found.rows[0]?.waiting === true;
}

export async function personalExecutionCredentialOutcomes(
  pool: pg.Pool,
  identity: PersonalRunnerIdentity,
  assignments: readonly string[],
): Promise<WorkerPoolCredentialOutcome[]> {
  if (assignments.length === 0) return [];
  const found = await pool.query<{
    assignment: string | null;
    evidence: string | null;
    resets_at: string | null;
  }>(
    sql`SELECT a.assignment,a.evidence,
          extract(epoch FROM l.resets_at)::bigint::text AS resets_at
        FROM execution_attempt a
        LEFT JOIN execution_attempt_limit l
          ON l.tenant=a.tenant AND l.project=a.project
         AND l.execution=a.execution AND l.attempt=a.attempt
        WHERE a.tenant=${identity.tenant} AND a.personal AND a.pool=${identity.owner}
          AND a.pool_principal=${identity.principal}
          AND a.runner_benches_credential
          AND a.assignment=ANY(${[...assignments]}::text[])
          AND ((a.state='Withdrawn' AND a.evidence='RunRateLimited')
               OR (a.state='Lost' AND a.evidence='RunCreditsExhausted'))
        ORDER BY a.assignment`,
  );
  return found.rows.map(personalExecutionCredentialOutcome);
}

function personalExecutionCredentialOutcome(row: {
  readonly assignment: string | null;
  readonly evidence: string | null;
  readonly resets_at: string | null;
}): WorkerPoolCredentialOutcome {
  if (row.assignment === null)
    throw new Error("a credential outcome's attempt names no assignment");
  if (row.evidence === "RunCreditsExhausted")
    return { assignment: row.assignment, outcome: "CreditsExhausted" };
  if (row.evidence !== "RunRateLimited")
    throw new Error(`no credential outcome is read as ${String(row.evidence)}`);
  return {
    assignment: row.assignment,
    outcome: "UsageLimited",
    ...(row.resets_at === null ? {} : { resetsAt: Number(row.resets_at) }),
  };
}

function workerPoolClaimedRow(row: {
  readonly requirement: unknown;
  readonly runtime: string | null;
  readonly cpu_millis: number | null;
  readonly memory_mib: number | null;
}): WorkerPoolClaimed {
  return {
    requirement: asExecutionRequirement(row.requirement),
    ...executionRowResources(row),
    ...(row.runtime === null ? {} : { runtime: row.runtime }),
  };
}

function workerPoolHeldPulls(
  rows: readonly {
    readonly image: string | null;
    readonly runtime: string | null;
  }[],
): string[] {
  return [
    ...new Set(
      rows.flatMap((row) =>
        [row.image, row.runtime].filter((named) => named !== null),
      ),
    ),
  ];
}

export async function personalExecutionsAllowlisted(
  pool: pg.Pool,
  identity: PersonalRunnerIdentity,
): Promise<readonly ProjectId[]> {
  const found = await pool.query<{ project: string }>(
    sql`SELECT l.project FROM personal_runner r
      JOIN personal_runner_project l ON l.tenant=r.tenant AND l.owner=r.owner
      WHERE r.tenant=${identity.tenant} AND r.owner=${identity.owner}
        AND r.principal=${identity.principal}
      ORDER BY l.project`,
  );
  return found.rows.map((row) => asProjectId(row.project));
}

export async function personalExecutionsPolled(
  pool: pg.Pool,
  identity: PersonalRunnerIdentity,
  executions: boolean,
  memoryRoomMib: number | undefined,
): Promise<void> {
  await pool.query(
    sql`UPDATE personal_runner r SET last_polled_at=now(),
          executions_polled_at=CASE WHEN ${executions}::boolean THEN now()
                                    ELSE r.executions_polled_at END,
          memory_room_mib=${memoryRoomMib ?? null}::bigint
          WHERE r.tenant=${identity.tenant} AND r.owner=${identity.owner}
            AND r.principal=${identity.principal}`,
  );
}

async function personalExecutionImages(
  pool: pg.Pool,
  identity: PersonalRunnerIdentity,
  heldMax: number,
): Promise<string[]> {
  if (!Number.isSafeInteger(heldMax) || heldMax < 1)
    throw new RangeError("invalid personal runner held bound");
  const found = await pool.query<{
    image: string | null;
    runtime: string | null;
  }>(
    sql`SELECT DISTINCT e.requirement_value->>'image' AS image, a.runtime
      FROM execution_attempt a
      JOIN execution e
        ON e.tenant=a.tenant AND e.project=a.project AND e.execution=a.execution
      WHERE a.tenant=${identity.tenant} AND a.personal AND a.pool=${identity.owner}
        AND a.pool_principal=${identity.principal}
        AND EXISTS(SELECT 1 FROM personal_runner r
          JOIN personal_runner_project l ON l.tenant=r.tenant AND l.owner=r.owner
          WHERE r.tenant=a.tenant AND r.owner=a.pool AND r.principal=${identity.principal}
            AND l.project=a.project)
        AND a.state IN ('Placing','Running')
        AND a.lease_expires_at>now() AND a.pool_refusal IS NULL
        AND a.recovery_epoch=(SELECT r.epoch FROM recovery_epoch r ORDER BY r.ordinal DESC LIMIT 1)
        AND EXISTS(SELECT 1 FROM project p
          WHERE p.tenant=a.tenant AND p.project=a.project AND p.lifecycle='Active')
        AND (e.requirement_value->>'image' IS NOT NULL OR a.runtime IS NOT NULL)
      ORDER BY image, a.runtime LIMIT ${heldMax}`,
  );
  return workerPoolHeldPulls(found.rows);
}

export function postgresPersonalExecutionHolds(
  pool: pg.Pool,
): WorkerPoolExecutionHolds<PersonalRunnerIdentity> {
  return {
    renew: async (identity, assignment, leaseSecs) => {
      if (!Number.isSafeInteger(leaseSecs) || leaseSecs < 1)
        throw new RangeError("invalid personal runner lease");
      const updated =
        await pool.query(sql`UPDATE execution_attempt a SET lease_expires_at=now()+make_interval(secs=>${leaseSecs}::double precision)
        WHERE a.tenant=${identity.tenant as string} AND a.assignment=${assignment}
          AND a.personal AND a.pool=${identity.owner as string}
          AND a.pool_principal=${identity.principal as string}
          AND EXISTS(SELECT 1 FROM personal_runner r
            JOIN personal_runner_project l ON l.tenant=r.tenant AND l.owner=r.owner
            WHERE r.tenant=a.tenant AND r.owner=a.pool AND r.principal=${identity.principal as string}
              AND l.project=a.project)
          AND a.state IN ('Placing','Running')
          AND a.lease_expires_at>now() AND a.pool_refusal IS NULL
          AND a.recovery_epoch=(SELECT r.epoch FROM recovery_epoch r ORDER BY r.ordinal DESC LIMIT 1)
          AND EXISTS(SELECT 1 FROM project p
            WHERE p.tenant=a.tenant AND p.project=a.project AND p.lifecycle='Active')`);
      return (updated.rowCount ?? 0) === 1;
    },
    refuse: async (identity, assignment, evidence, fault) => {
      const updated =
        await pool.query(sql`UPDATE execution_attempt a SET pool_refusal=${evidence},pool_refusal_fault=${fault ?? null}
        WHERE a.tenant=${identity.tenant as string} AND a.assignment=${assignment}
          AND a.personal AND a.pool=${identity.owner as string}
          AND a.pool_principal=${identity.principal as string}
          AND EXISTS(SELECT 1 FROM personal_runner r
            JOIN personal_runner_project l ON l.tenant=r.tenant AND l.owner=r.owner
            WHERE r.tenant=a.tenant AND r.owner=a.pool AND r.principal=${identity.principal as string}
              AND l.project=a.project)
          AND a.state IN ('Placing','Running')
          AND a.lease_expires_at>now() AND a.pool_refusal IS NULL
          AND a.recovery_epoch=(SELECT r.epoch FROM recovery_epoch r ORDER BY r.ordinal DESC LIMIT 1)`);
      return (updated.rowCount ?? 0) === 1;
    },
    release: async (identity, assignment) => {
      const released = await pool.query<{ released: boolean | null }>(
        sql`SELECT release_personal_execution_assignment(${identity.tenant},${identity.owner},
              ${identity.principal},${assignment})::boolean AS released`,
      );
      return released.rows[0]?.released === true;
    },
    held: async (identity, assignment) => {
      const found = await pool.query<{ held: number }>(sql`SELECT 1 AS held
        FROM execution_attempt a
        WHERE a.tenant=${identity.tenant} AND a.assignment=${assignment}
          AND a.personal AND a.pool=${identity.owner}
          AND a.pool_principal=${identity.principal}
          AND EXISTS(SELECT 1 FROM personal_runner r
            JOIN personal_runner_project l ON l.tenant=r.tenant AND l.owner=r.owner
            WHERE r.tenant=a.tenant AND r.owner=a.pool AND r.principal=${identity.principal}
              AND l.project=a.project)
          AND a.state IN ('Placing','Running')
          AND a.lease_expires_at>now()
          AND a.recovery_epoch=(SELECT r.epoch FROM recovery_epoch r ORDER BY r.ordinal DESC LIMIT 1)`);
      return found.rows.length === 1;
    },
    heldImages: (identity, heldMax) =>
      personalExecutionImages(pool, identity, heldMax),
  };
}
