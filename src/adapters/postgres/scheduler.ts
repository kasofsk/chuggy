import { sql } from "@ts-safeql/sql-tag";
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import {
  ticketTaskAwaitsPerson,
  ticketTaskKey,
  ticketTaskRequirement,
  ticketTaskResources,
  type TicketTaskKey,
} from "../../interpreter/ticketDefinition.ts";

import {
  asAttemptId,
  asExecutionId,
  executionOwnsSlot,
  executionTaskRoute,
  type Admitted,
  type AttemptEvidence,
  type AttemptEvidenceRecord,
  type AttemptLoss,
  type AttemptOpened,
  type AttemptOpening,
  type CancellationRegistered,
  type ClusterId,
  type ExecutionId,
  type ExecutionRoutes,
  type ExecutionSchedulerStore,
  type FencedAttempt,
  type LogicalExecution,
  type RequestClaim,
  type SchedulerIncidentKind,
  type SchedulerOwnerId,
  type SpawnRegistered,
  type PlacementId,
  type RefusedAttempt,
  type WaitingAttempt,
  type WaitingAttemptRecord,
  type WorkTaskInvocation,
} from "../../interpreter/executionScheduler.ts";
import type {
  Partition,
  RecoveryEpoch,
} from "../../interpreter/projectStore.ts";
import { runStepEvidences } from "../../interpreter/runEvidence.ts";
import { asProjectId, asTenantId } from "../../interpreter/projectStore.ts";
import { asTicketId } from "../../domain/ids.ts";
import { postgresProjectPlacement } from "./executionPlacement.ts";
import { postgresOwnershipEpoch } from "./ownership.ts";
import { postgresTransaction } from "./pool.ts";
import { projectRowCounter } from "./rows.ts";
import {
  schedulerRateLimitedTickets,
  schedulerResumeRateLimit,
  schedulerResumeRunnerLoss,
  schedulerRunnerLostTickets,
} from "./schedulerResume.ts";
import {
  schedulerCarrySource,
  schedulerCarryVerdict,
} from "./schedulerCarry.ts";
import {
  schedulerAssignmentEnded,
  schedulerBlockExecution,
  schedulerEvidence,
  schedulerFulfilRequest,
  schedulerRecordIncident,
  schedulerRetriesExhausted,
  schedulerStepFailed,
  schedulerTerminalize,
} from "./schedulerCompletion.ts";
import { verdictCarryWorkloadDigest } from "../../interpreter/verdictCarry.ts";
import {
  attemptRowImageFault,
  attemptRowPhysical,
  executionRowLogical,
  executionRowTaskKind,
  schedulerRowPartition,
  schedulerRowWorkloadTask,
  type AttemptRow,
  type ExecutionRow,
} from "./schedulerRows.ts";

const admissionLockNamespace = 0x63687536;

interface SchedulerRowKey {
  readonly tenant: string;
  readonly project: string;
  readonly execution: string;
}

function schedulerRowKeys(
  rows: readonly SchedulerRowKey[],
): [readonly string[], readonly string[], readonly string[]] {
  return [
    rows.map((row) => row.tenant),
    rows.map((row) => row.project),
    rows.map((row) => row.execution),
  ];
}

interface ClaimRow {
  readonly tenant: string;
  readonly project: string;
  readonly request: string;
  readonly kind: string;
  readonly ticket: string | null;
  readonly authorizing_seq: string | null;
  readonly claim_generation: string | null;
}

function claimRowRequired(value: string | null, what: string): string {
  if (value === null) {
    throw new Error(`execution request row: claimed ${what} is null`);
  }
  return value;
}

interface RequestRow {
  readonly state: string;
  readonly authorizing_seq: string;
}

function schedulerRequirePositive(value: number, what: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(
      `postgres scheduler: ${what} is ${String(value)}, and a bound is a positive safe integer`,
    );
  }
}

function claimRowKind(value: string): RequestClaim["kind"] {
  if (
    value !== "SpawnWork" &&
    value !== "SpawnEvaluation" &&
    value !== "CancelTicketWork"
  ) {
    throw new Error(
      `execution request row: ${value} is not a focused request kind this code knows`,
    );
  }
  return value;
}

function claimRowClaim(row: ClaimRow, owner: SchedulerOwnerId): RequestClaim {
  return {
    partition: schedulerRowPartition(row),
    request: row.request,
    kind: claimRowKind(row.kind),
    ticket: asTicketId(
      projectRowCounter(
        claimRowRequired(row.ticket, "ticket"),
        "request ticket",
      ),
    ),
    authorizingSeq: projectRowCounter(
      claimRowRequired(row.authorizing_seq, "authorizing sequence"),
      "authorizing sequence",
    ),
    generation: projectRowCounter(
      claimRowRequired(row.claim_generation, "claim generation"),
      "claim generation",
    ),
    owner,
  };
}

async function schedulerClaimRequests(
  pool: pg.Pool,
  owner: SchedulerOwnerId,
  kinds: readonly RequestClaim["kind"][],
  requestsMax: number,
  leaseSecs: number,
): Promise<readonly RequestClaim[]> {
  schedulerRequirePositive(requestsMax, "requestsMax");
  schedulerRequirePositive(leaseSecs, "leaseSecs");
  const claimed = await pool.query<ClaimRow>(
    sql`UPDATE execution_request r
        SET claim_owner = ${owner},
            claim_generation = r.claim_generation + 1,
            claim_expires_at = now() + make_interval(secs => ${leaseSecs}::double precision)
      WHERE (r.tenant, r.project, r.request) IN (
              SELECT q.tenant, q.project, q.request FROM execution_request q
               WHERE q.kind = ANY(${[...kinds]}::text[]) AND q.state = 'Open'
                 AND (q.claim_owner IS NULL OR q.claim_expires_at <= now())
               ORDER BY q.authorizing_seq, q.request
               LIMIT ${requestsMax} FOR UPDATE SKIP LOCKED)
      RETURNING r.tenant, r.project, r.request, r.kind, r.ticket::text AS ticket,
                r.authorizing_seq::text AS authorizing_seq,
                r.claim_generation::text AS claim_generation`,
  );
  return claimed.rows.map((row) => claimRowClaim(row, owner));
}

async function schedulerLockRequest(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<RequestRow> {
  const found = await client.query<RequestRow>(
    sql`SELECT state, authorizing_seq::text AS authorizing_seq FROM execution_request
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request} FOR UPDATE`,
  );
  const row = found.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres scheduler: ${claim.partition.tenant}/${claim.partition.project} has no request ${claim.request}`,
    );
  }
  return row;
}

async function schedulerLockTicketRequests(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<RequestRow> {
  const found = await client.query<RequestRow & { request: string }>(
    sql`SELECT request, state, authorizing_seq::text AS authorizing_seq
       FROM execution_request
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND ticket = ${claim.ticket}
      ORDER BY request FOR UPDATE`,
  );
  const row = found.rows.find((each) => each.request === claim.request);
  if (row === undefined) {
    throw new Error(
      `postgres scheduler: ${claim.partition.tenant}/${claim.partition.project} has no request ${claim.request}`,
    );
  }
  return row;
}

async function schedulerRequestState(
  client: pg.PoolClient,
  claim: RequestClaim,
  state: "Registered" | "Fulfilled" | "Invalidated",
): Promise<void> {
  await client.query(
    sql`UPDATE execution_request
        SET state = ${state}, claim_owner = NULL, claim_expires_at = NULL
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}`,
  );
}

async function schedulerTicketRetired(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<boolean> {
  const found = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM execution_request
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND ticket = ${claim.ticket}
        AND kind = 'CancelTicketWork' AND authorizing_seq > ${claim.authorizingSeq}`,
  );
  return found.rows.length > 0;
}

async function schedulerRegistrationConflict(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<string | undefined> {
  const found = await client.query<{ execution: string }>(
    sql`SELECT e.execution FROM execution e
       JOIN execution_request_task t
         ON t.tenant = e.tenant AND t.project = e.project AND t.task = e.task
      WHERE e.tenant = ${claim.partition.tenant} AND e.project = ${claim.partition.project}
        AND e.ticket = ${claim.ticket}
        AND t.request = ${claim.request} AND e.source_request <> ${claim.request} LIMIT 1`,
  );
  return found.rows[0]?.execution;
}

interface ExecutionCreateInput {
  task: string;
  kind: string;
  stage: string | null;
  evaluator: string | null;
  definition: string;
  configuration_canonical: string;
  configuration_overrides: string | null;
  configuration_selection: string | null;
  configuration_revision: string;
  configuration_digest: string;
  capacity_account: string;
  cluster: string;
  owner: string | null;
}

async function schedulerCreatePlaced(
  client: pg.PoolClient,
  claim: RequestClaim,
  input: ExecutionCreateInput,
  registered: {
    readonly execution: string;
    readonly task: number;
    readonly definition: unknown;
    readonly key: TicketTaskKey;
    readonly route: string;
    readonly workloadDigest: string | undefined;
  },
): Promise<number> {
  const { execution, task, definition, key, route, workloadDigest } =
    registered;
  const materialized = ticketTaskRequirement(definition, key);
  const resources = ticketTaskResources(definition, key);
  const requirementValue = JSON.stringify(materialized.stored);
  const inserted = await client.query(sql`INSERT INTO execution
       (tenant,project,execution,ticket,task,source_request,account,cluster,
        configuration_revision,configuration_digest,requirement_identity,requirement_value,
        requirement_digest,requirement_source,platform_default_version,placement,
        owner,cpu_millis,memory_mib,workload_digest)
       VALUES (${claim.partition.tenant},${claim.partition.project},${execution},${claim.ticket},
        ${task},${claim.request},${input.capacity_account},${input.cluster},
        ${input.configuration_revision},${input.configuration_digest},${execution},
        ${requirementValue}::jsonb,${materialized.digest},${materialized.source},
        ${materialized.platformDefaultVersion},${route},
        ${input.owner},${resources?.cpuMillis ?? null},${resources?.memoryMib ?? null},
        ${workloadDigest ?? null})
       ON CONFLICT (tenant,project,ticket,task) DO NOTHING`);
  return inserted.rowCount ?? 0;
}

async function schedulerCreateAwaiting(
  client: pg.PoolClient,
  claim: RequestClaim,
  input: ExecutionCreateInput,
  registered: {
    readonly execution: string;
    readonly task: number;
    readonly route: string;
  },
): Promise<number> {
  const { execution, task, route } = registered;
  const inserted = await client.query(sql`INSERT INTO execution
       (tenant,project,execution,ticket,task,source_request,account,cluster,
        configuration_revision,configuration_digest,requirement_identity,
        placement,owner)
       VALUES (${claim.partition.tenant},${claim.partition.project},${execution},${claim.ticket},
        ${task},${claim.request},${input.capacity_account},${input.cluster},
        ${input.configuration_revision},${input.configuration_digest},${execution},
        ${route},${input.owner})
       ON CONFLICT (tenant,project,ticket,task) DO NOTHING`);
  return inserted.rowCount ?? 0;
}

async function schedulerCreateExecutions(
  client: pg.PoolClient,
  claim: RequestClaim,
  tasksMax: number,
  routes: ExecutionRoutes,
): Promise<number | undefined> {
  const inputs =
    await client.query<ExecutionCreateInput>(sql`SELECT t.task::text AS task,t.kind,t.stage::text AS stage,
       t.evaluator::text AS evaluator,
       d.definition::text AS definition,c.canonical AS configuration_canonical,
       d.overrides::text AS configuration_overrides,
       d.selection::text AS configuration_selection,q.configuration_revision,
       q.configuration_digest,q.capacity_account,a.cluster,
       ticket_owner(q.tenant,q.project,q.ticket)::text AS owner
     FROM execution_request q
     JOIN execution_request_task t
       ON t.tenant=q.tenant AND t.project=q.project AND t.request=q.request
     JOIN configuration_revision c
       ON c.tenant=q.tenant AND c.project=q.project
      AND c.revision=q.configuration_revision AND c.digest=q.configuration_digest
     JOIN ticket_definition d
       ON d.tenant=q.tenant AND d.project=q.project AND d.ticket=q.ticket
     JOIN capacity_account a ON a.account=q.capacity_account
     WHERE q.tenant=${claim.partition.tenant} AND q.project=${claim.partition.project}
       AND q.request=${claim.request} ORDER BY t.task
     LIMIT ${tasksMax + 1}`);
  if (inputs.rows.length > tasksMax) return undefined;
  let created = 0;
  const executionStem = `execution-${randomUUID()}`;
  for (const input of inputs.rows) {
    const task = projectRowCounter(input.task, "execution task");
    const kind = executionRowTaskKind(input.kind);
    const definition = JSON.parse(input.definition) as unknown;
    const key = ticketTaskKey(
      definition,
      kind,
      input.stage === null
        ? undefined
        : projectRowCounter(input.stage, "task stage"),
      input.evaluator === null
        ? undefined
        : projectRowCounter(input.evaluator, "task evaluator"),
    );
    const execution = `${executionStem}-${input.task}`;
    const workloadTask = schedulerRowWorkloadTask(input, kind);
    const route = executionTaskRoute(routes, kind, workloadTask?.workload);
    created += ticketTaskAwaitsPerson(definition, key)
      ? await schedulerCreateAwaiting(client, claim, input, {
          execution,
          task,
          route,
        })
      : await schedulerCreatePlaced(client, claim, input, {
          execution,
          task,
          definition,
          key,
          route,
          workloadDigest: verdictCarryWorkloadDigest(workloadTask),
        });
  }
  return created;
}

async function schedulerUnregisteredTasks(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<number> {
  const found = await client.query<{ owed: string }>(
    sql`SELECT count(*)::text AS owed FROM execution_request_task t
      WHERE t.tenant = ${claim.partition.tenant} AND t.project = ${claim.partition.project}
        AND t.request = ${claim.request}
        AND NOT EXISTS (SELECT 1 FROM execution e
                         WHERE e.tenant = t.tenant AND e.project = t.project
                           AND e.source_request = t.request AND e.task = t.task)`,
  );
  return projectRowCounter(found.rows[0]?.owed ?? "0", "unregistered tasks");
}

async function schedulerContradicted(
  client: pg.PoolClient,
  claim: RequestClaim,
  kind: SchedulerIncidentKind,
  evidence: string,
  subject: { readonly execution?: string } = {},
): Promise<SpawnRegistered> {
  const incident = await schedulerRecordIncident(
    client,
    claim.partition,
    kind,
    evidence,
    subject,
  );
  await schedulerRequestState(client, claim, "Invalidated");
  return { registered: "Conflicting", incident };
}

async function schedulerRegisterSpawn(
  client: pg.PoolClient,
  claim: RequestClaim,
  tasksMax: number,
  routes: ExecutionRoutes,
): Promise<SpawnRegistered> {
  schedulerRequirePositive(tasksMax, "tasksMax");
  const request = await schedulerLockRequest(client, claim);
  if (request.state === "Invalidated") return { registered: "Superseded" };
  if (request.state !== "Open") {
    return { registered: "AlreadyRegistered", created: 0 };
  }
  if (await schedulerTicketRetired(client, claim)) {
    await schedulerRequestState(client, claim, "Invalidated");
    return { registered: "Superseded" };
  }
  const conflict = await schedulerRegistrationConflict(client, claim);
  if (conflict !== undefined) {
    return schedulerContradicted(
      client,
      claim,
      "ConflictingRegistration",
      schedulerEvidence.ConflictingRegistration,
      { execution: conflict },
    );
  }
  const created = await schedulerCreateExecutions(
    client,
    claim,
    tasksMax,
    routes,
  );
  if (created === undefined) {
    return schedulerContradicted(
      client,
      claim,
      "ImpossibleState",
      schedulerEvidence.TooManyTasks,
    );
  }
  if ((await schedulerUnregisteredTasks(client, claim)) > 0) {
    return schedulerContradicted(
      client,
      claim,
      "ImpossibleState",
      schedulerEvidence.PartialRegistration,
    );
  }
  await schedulerRequestState(client, claim, "Registered");
  await schedulerFulfilRequest(client, claim.partition, claim.request);
  return created > 0
    ? { registered: "Registered", created }
    : { registered: "AlreadyRegistered", created: 0 };
}

interface RetiredRow {
  readonly execution: string;
  readonly source_request: string;
}

async function schedulerRetireTicket(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<readonly RetiredRow[]> {
  await client.query<{ execution: string }>(
    sql`SELECT e.execution FROM execution e
      WHERE e.tenant = ${claim.partition.tenant} AND e.project = ${claim.partition.project}
        AND e.ticket = ${claim.ticket}
        AND e.status NOT IN ('Terminal', 'Cancelled')
      ORDER BY e.tenant, e.project, e.execution FOR UPDATE`,
  );
  const retired = await client.query<RetiredRow>(
    sql`UPDATE execution SET status = 'Cancelled', terminal_at = now()
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND ticket = ${claim.ticket}
        AND status NOT IN ('Terminal', 'Cancelled')
      RETURNING execution, source_request`,
  );
  return retired.rows;
}

async function schedulerFenceRetired(
  client: pg.PoolClient,
  claim: RequestClaim,
  retired: readonly RetiredRow[],
): Promise<readonly FencedAttempt[]> {
  const executions = retired.map((row) => row.execution);
  await client.query<{ attempt: string }>(
    sql`SELECT a.attempt FROM execution_attempt a
      WHERE a.tenant = ${claim.partition.tenant} AND a.project = ${claim.partition.project}
        AND a.execution = ANY(${executions}::text[])
        AND a.state IN ('Placing', 'Running')
      ORDER BY a.tenant, a.project, a.execution, a.attempt FOR UPDATE`,
  );
  const fenced = await client.query<{
    execution: string;
    attempt: string;
    generation: string | null;
  }>(
    sql`UPDATE execution_attempt a
        SET state = 'Superseded', generation = a.generation + 1,
            evidence = 'Fenced', ended_at = now(),
            lease_owner = NULL, lease_expires_at = NULL
      WHERE a.tenant = ${claim.partition.tenant} AND a.project = ${claim.partition.project}
        AND a.execution = ANY(${executions}::text[])
        AND a.state IN ('Placing', 'Running')
      RETURNING a.execution, a.attempt,
                (a.generation - 1)::text AS generation`,
  );
  return fenced.rows.map((row) => ({
    partition: claim.partition,
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(
      claimRowRequired(row.generation, "attempt generation"),
      "attempt generation",
    ),
  }));
}

async function schedulerInvalidateSpawns(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<void> {
  await client.query(
    sql`UPDATE execution_request
        SET state = 'Invalidated', claim_owner = NULL, claim_expires_at = NULL
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND ticket = ${claim.ticket}
        AND kind IN ('SpawnWork', 'SpawnEvaluation') AND state = 'Open'
        AND authorizing_seq < ${claim.authorizingSeq}`,
  );
}

async function schedulerRegisterCancellation(
  client: pg.PoolClient,
  claim: RequestClaim,
): Promise<CancellationRegistered> {
  const request = await schedulerLockTicketRequests(client, claim);
  if (request.state !== "Open") return { cancelled: "AlreadyFulfilled" };
  const retired = await schedulerRetireTicket(client, claim);
  const placements = await schedulerFenceRetired(client, claim, retired);
  await schedulerInvalidateSpawns(client, claim);
  for (const source of new Set(retired.map((row) => row.source_request))) {
    await schedulerFulfilRequest(client, claim.partition, source);
  }
  await schedulerRequestState(client, claim, "Fulfilled");
  return {
    cancelled: "Registered",
    fenced: retired.length,
    placements,
  };
}

async function schedulerClusterLedger(
  client: pg.PoolClient,
  cluster: ClusterId,
): Promise<{ readonly slotsMax: number; readonly active: number }> {
  await client.query<{ locked: string | null }>(
    sql`SELECT pg_advisory_xact_lock(${admissionLockNamespace},
          ('x' || substr(md5(${cluster}), 1, 8))::bit(32)::integer)::text AS locked`,
  );
  const found = await client.query<{ slots_max: string; active: string }>(
    sql`SELECT c.slots_max::text AS slots_max,
            (SELECT count(*)::text FROM execution e
              WHERE e.cluster = c.cluster
                AND e.status IN ('Admitted', 'Launching', 'Running')) AS active
       FROM execution_cluster c WHERE c.cluster = ${cluster}`,
  );
  const row = found.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres scheduler: cluster ${cluster} has no ledger to admit against`,
    );
  }
  return {
    slotsMax: projectRowCounter(row.slots_max, "cluster slots"),
    active: projectRowCounter(row.active, "cluster active count"),
  };
}

async function schedulerAdmit(
  client: pg.PoolClient,
  cluster: ClusterId,
): Promise<Admitted> {
  const ledger = await schedulerClusterLedger(client, cluster);
  if (ledger.active >= ledger.slotsMax) return { admitted: "ClusterFull" };
  const candidate = await client.query<{
    tenant: string;
    project: string;
    execution: string;
    held_back: boolean;
  }>(
    sql`WITH awaiting AS MATERIALIZED (
         SELECT s.account FROM execution_between_stages(${cluster}) s),
     awaiting_usable AS MATERIALIZED (
         SELECT coalesce(sum(least(b.awaiting, greatest(a.maximum - h.held, 0))), 0) AS slots
           FROM (SELECT account, count(*) AS awaiting FROM awaiting GROUP BY account) b
           JOIN capacity_account a ON a.account = b.account
           CROSS JOIN LATERAL (SELECT count(*) AS held FROM execution x
                                WHERE x.account = b.account
                                  AND x.status IN ('Admitted', 'Launching', 'Running')) h)
     SELECT e.tenant, e.project, e.execution,
            NOT (execution_attempt_started(e.tenant, e.project, e.execution, NULL::text)
                 OR h.held < a.reserved
                 OR (h.held + w.awaiting < a.maximum
                     AND ${ledger.active}::bigint + (SELECT u.slots FROM awaiting_usable u) < ${ledger.slotsMax}::bigint)) AS held_back
       FROM execution e
       JOIN capacity_account a ON a.account = e.account
       LEFT JOIN LATERAL (SELECT count(*) AS held FROM execution x
                           WHERE x.account = e.account
                             AND x.status IN ('Admitted', 'Launching', 'Running')) h ON true
       LEFT JOIN LATERAL (SELECT count(*) AS awaiting FROM awaiting b
                           WHERE b.account = e.account) w ON true
      WHERE e.cluster = ${cluster} AND e.status = 'Queued'
        AND e.requirement_value IS NOT NULL AND h.held < a.maximum
      ORDER BY held_back,
               (greatest(a.reserved - h.held, 0) > 0) DESC,
               execution_attempt_started(e.tenant, e.project, e.execution, NULL::text) DESC,
               execution_ticket_registered(e.tenant, e.project, e.ticket),
               e.registered_at, e.execution LIMIT 1
      FOR UPDATE OF e`,
  );
  const row = candidate.rows[0];
  if (row === undefined) return schedulerNoCandidate(client, cluster);
  if (row.held_back) return { admitted: "HeldBetweenStages" };
  const taken = await client.query(
    sql`UPDATE execution SET status = 'Admitted'
      WHERE tenant = ${row.tenant} AND project = ${row.project}
        AND execution = ${row.execution} AND status = 'Queued'`,
  );
  if (taken.rowCount !== 1) {
    throw new Error(
      `postgres scheduler: execution ${row.execution} was locked queued and then took no slot`,
    );
  }
  return { admitted: "Admitted", execution: asExecutionId(row.execution) };
}

async function schedulerNoCandidate(
  client: pg.PoolClient,
  cluster: ClusterId,
): Promise<Admitted> {
  const queued = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM execution
      WHERE cluster = ${cluster} AND status = 'Queued' AND requirement_value IS NOT NULL
      LIMIT 1`,
  );
  return queued.rows.length > 0
    ? { admitted: "AccountAtMaximum" }
    : { admitted: "NoCandidate" };
}

interface LaunchRow extends ExecutionRow {
  readonly backing_off: boolean | null;
  readonly attempt_live: boolean;
  readonly assignment_made: boolean;
  readonly step_failed: boolean;
}

interface OpenedAttemptRow extends Omit<
  AttemptRow,
  "attempt_number" | "generation" | "authoritative" | "capability_secret"
> {
  readonly attempt_number: string | null;
  readonly generation: string | null;
  readonly authoritative: boolean | null;
  readonly capability_secret: string | null;
}

function schedulerOpenedAttempt(row: OpenedAttemptRow): AttemptRow {
  if (row.authoritative === null) {
    throw new Error("postgres scheduler: opened attempt authority is null");
  }
  if (row.capability_secret === null) {
    throw new Error("postgres scheduler: opened attempt secret is null");
  }
  return {
    ...row,
    attempt_number: claimRowRequired(row.attempt_number, "attempt number"),
    generation: claimRowRequired(row.generation, "attempt generation"),
    authoritative: row.authoritative,
    capability_secret: row.capability_secret,
  };
}

async function schedulerLockForLaunch(
  client: pg.PoolClient,
  opening: AttemptOpening,
): Promise<LaunchRow> {
  const found = await client.query<LaunchRow>(
    sql`SELECT e.tenant, e.project, e.execution, e.placement, e.owner, e.ticket::text AS ticket, e.task::text AS task,
            t.kind AS task_kind, t.stage::text AS stage, t.evaluator::text AS evaluator, e.source_request,
            q.input_bundle, q.input_bundle_digest,
            q.authorizing_seq::text AS source_seq, q.effect_position::text AS source_effect,
            q.ticket_version::text AS ticket_version, e.account, e.cluster,
            e.configuration_revision, e.configuration_digest,
            c.canonical AS configuration_canonical,
            d.overrides::text AS configuration_overrides,
            d.selection::text AS configuration_selection, e.requirement_identity,
            e.requirement_value::text AS requirement_value, e.requirement_digest, e.requirement_source,
            e.platform_default_version::text AS platform_default_version, e.cpu_millis, e.memory_mib, e.status, e.outcome,
            e.result_manifest, e.completion_operation,
            (e.attempt_next - 1)::text AS attempts_opened,
            e.retries_spent::text AS retries_spent,
            (e.placement_backoff_from IS NOT NULL
             AND e.placement_backoff_from
                 + make_interval(secs => ${opening.placementBackoffSecs}::double precision)
                 > now()) IS TRUE AS backing_off,
            EXISTS (SELECT 1 FROM execution_attempt a
                     WHERE a.tenant = e.tenant AND a.project = e.project
                       AND a.execution = e.execution
                       AND a.state IN ('Placing', 'Running')) AS attempt_live,
            EXISTS (SELECT 1 FROM execution_attempt a
                     WHERE a.tenant = e.tenant AND a.project = e.project
                       AND a.execution = e.execution
                       AND a.pool IS NOT NULL) AS assignment_made,
            EXISTS (SELECT 1 FROM (SELECT a.state, a.evidence FROM execution_attempt a
                                    WHERE a.tenant = e.tenant AND a.project = e.project
                                      AND a.execution = e.execution
                                      AND a.state <> 'Superseded'
                                    ORDER BY a.attempt_number DESC LIMIT 1) n
                     WHERE n.state = 'Lost'
                       AND n.evidence = ANY(${[...runStepEvidences]}::text[])) AS step_failed
       FROM execution e
       JOIN execution_request q
         ON q.tenant = e.tenant AND q.project = e.project AND q.request = e.source_request
       JOIN execution_request_task t
         ON t.tenant = e.tenant AND t.project = e.project
        AND t.request = e.source_request AND t.task = e.task
       JOIN configuration_revision c
         ON c.tenant = e.tenant AND c.project = e.project
        AND c.revision = e.configuration_revision AND c.digest = e.configuration_digest
       LEFT JOIN ticket_definition d
         ON d.tenant = e.tenant AND d.project = e.project AND d.ticket = e.ticket
      WHERE e.tenant = ${opening.partition.tenant} AND e.project = ${opening.partition.project}
        AND e.execution = ${opening.execution}
      FOR UPDATE OF e`,
  );
  const row = found.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres scheduler: ${opening.partition.tenant}/${opening.partition.project} has no execution ${opening.execution} to launch`,
    );
  }
  return row;
}

async function schedulerTakeAttemptNumber(
  client: pg.PoolClient,
  opening: AttemptOpening,
): Promise<string> {
  const taken = await client.query<{ attempt_number: string | null }>(
    sql`UPDATE execution
        SET attempt_next = attempt_next + 1,
            status = CASE WHEN status = 'Admitted' THEN 'Launching' ELSE status END
      WHERE tenant = ${opening.partition.tenant} AND project = ${opening.partition.project}
        AND execution = ${opening.execution}
      RETURNING (attempt_next - 1)::text AS attempt_number`,
  );
  const row = taken.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres scheduler: execution ${opening.execution} handed out no attempt number`,
    );
  }
  if (row.attempt_number === null) {
    throw new Error(
      `postgres scheduler: execution ${opening.execution} handed out a null attempt number`,
    );
  }
  return row.attempt_number;
}

async function schedulerOpenAttempt(
  client: pg.PoolClient,
  opening: AttemptOpening,
): Promise<AttemptOpened> {
  schedulerRequirePositive(opening.leaseSecs, "leaseSecs");
  schedulerRequirePositive(opening.retriesMax, "retriesMax");
  schedulerRequirePositive(
    opening.placementBackoffSecs,
    "placementBackoffSecs",
  );
  const row = await schedulerLockForLaunch(client, opening);
  const execution = executionRowLogical(row);
  if (!executionOwnsSlot(execution.status) || row.attempt_live) {
    return { opened: "NotLaunchable", status: execution.status };
  }
  if (execution.attemptsOpened === 0) {
    const source = await schedulerCarrySource(client, row);
    if (source !== undefined) return { opened: "Carried", source };
  }
  if (row.assignment_made) return { opened: "AssignmentEnded" };
  if (row.step_failed) return { opened: "StepFailed" };
  if (execution.retriesSpent >= opening.retriesMax) {
    return { opened: "RetriesExhausted" };
  }
  if (row.backing_off === true) return { opened: "BackingOff" };
  const attempt = `attempt-${randomUUID()}`;
  const capability = `capability-${randomUUID()}`;
  const capabilitySecret = randomUUID();
  const capabilitySecretDigest = createHash("sha256")
    .update(capabilitySecret, "utf8")
    .digest("hex");
  const manifest = `manifest-${randomUUID()}`;
  const attemptNumber = await schedulerTakeAttemptNumber(client, opening);
  const opened = await client.query<OpenedAttemptRow>(
    sql`INSERT INTO execution_attempt
       (tenant, project, execution, attempt, attempt_number, generation,
        recovery_epoch, state, lease_owner, lease_expires_at,
        capability, capability_secret_digest, manifest, runtime)
     VALUES (${opening.partition.tenant},${opening.partition.project},${opening.execution},
             ${attempt},${attemptNumber}::bigint,1,${opening.epoch},'Placing',${attempt},
             now() + make_interval(secs => ${opening.leaseSecs}::double precision),
             ${capability},${capabilitySecretDigest},${manifest},${opening.runtime})
     RETURNING tenant, project, execution, attempt,
               attempt_number::text AS attempt_number,
               generation::text AS generation, recovery_epoch, state, workload,
               (state IN ('Placing', 'Running')) AS authoritative,
               capability, ${capabilitySecret}::text AS capability_secret, manifest`,
  );
  const written = opened.rows[0];
  if (written === undefined) {
    throw new Error(
      `postgres scheduler: opening an attempt on ${opening.execution} wrote no row`,
    );
  }
  return {
    opened: "Opened",
    attempt: attemptRowPhysical(schedulerOpenedAttempt(written)),
  };
}

async function schedulerLockAttemptExecution(
  client: pg.PoolClient,
  attempt: FencedAttempt,
): Promise<void> {
  await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM execution
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution} FOR UPDATE`,
  );
}

async function schedulerAttemptInvoked(
  client: pg.PoolClient,
  attempt: FencedAttempt,
  invocation: WorkTaskInvocation,
): Promise<boolean> {
  await schedulerLockAttemptExecution(client, attempt);
  const invoked = await client.query(
    sql`UPDATE execution_attempt a SET invocation = ${JSON.stringify(invocation)}::jsonb,
            lease_owner = CASE WHEN e.placement = 'Pool' THEN NULL ELSE a.lease_owner END,
            lease_expires_at = CASE WHEN e.placement = 'Pool' THEN NULL ELSE a.lease_expires_at END
       FROM execution e
      WHERE e.tenant = a.tenant AND e.project = a.project AND e.execution = a.execution
        AND a.tenant = ${attempt.partition.tenant} AND a.project = ${attempt.partition.project}
        AND a.execution = ${attempt.execution} AND a.attempt = ${attempt.attempt}
        AND a.generation = ${attempt.generation} AND a.state = 'Placing'
        AND a.invocation IS NULL`,
  );
  return invoked.rowCount === 1;
}

async function schedulerAttemptPlaced(
  client: pg.PoolClient,
  attempt: FencedAttempt,
  placement: PlacementId,
): Promise<boolean> {
  await schedulerLockAttemptExecution(client, attempt);
  const placed = await client.query(
    sql`UPDATE execution_attempt SET state = 'Running', workload = ${placement}
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution} AND attempt = ${attempt.attempt}
        AND generation = ${attempt.generation} AND state = 'Placing'`,
  );
  if (placed.rowCount !== 1) return false;
  await client.query(
    sql`UPDATE execution SET status = 'Running'
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution} AND status = 'Launching'`,
  );
  return true;
}

async function schedulerAttemptEnded(
  client: pg.PoolClient,
  attempt: FencedAttempt,
  loss: AttemptLoss,
  evidence: AttemptEvidenceRecord,
): Promise<boolean> {
  await schedulerLockAttemptExecution(client, attempt);
  const ended = await client.query(
    sql`UPDATE execution_attempt
        SET state = ${loss}, evidence = ${evidence}, ended_at = now(),
            lease_owner = NULL, lease_expires_at = NULL
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution} AND attempt = ${attempt.attempt}
        AND generation = ${attempt.generation} AND state IN ('Placing', 'Running')`,
  );
  if (ended.rowCount !== 1) return false;
  await client.query(
    sql`UPDATE execution
        SET retries_spent = retries_spent + ${loss === "Lost" ? 1 : 0},
            placement_backoff_from = now()
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution}
        AND status NOT IN ('Terminal', 'Cancelled')`,
  );
  return true;
}

async function schedulerRefusedAttempts(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  attemptsMax: number,
): Promise<readonly RefusedAttempt[]> {
  schedulerRequirePositive(attemptsMax, "attemptsMax");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return [];
  const refused = await client.query<
    SchedulerRowKey & {
      attempt: string;
      generation: string;
      fault: string | null;
    }
  >(
    sql`SELECT a.tenant, a.project, a.execution, a.attempt,
               a.generation::text AS generation, a.pool_refusal_fault AS fault
          FROM execution_attempt a
         WHERE a.state IN ('Placing', 'Running') AND a.pool_refusal IS NOT NULL
           AND a.recovery_epoch = ${epoch}
         ORDER BY a.tenant, a.project, a.execution, a.attempt
         LIMIT ${attemptsMax}`,
  );
  return refused.rows.map((row) => ({
    partition: schedulerRowPartition(row),
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(row.generation, "attempt generation"),
    ...(row.fault === null ? {} : { fault: attemptRowImageFault(row.fault) }),
  }));
}

async function schedulerAttemptsAwaitingObservation(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  attemptsMax: number,
): Promise<readonly FencedAttempt[]> {
  schedulerRequirePositive(attemptsMax, "attemptsMax");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return [];
  const placed = await client.query<
    SchedulerRowKey & { attempt: string; generation: string }
  >(
    sql`SELECT a.tenant, a.project, a.execution, a.attempt,
               a.generation::text AS generation
          FROM execution_attempt a
          JOIN execution e
            ON e.tenant = a.tenant AND e.project = a.project
           AND e.execution = a.execution
         WHERE a.state = 'Running' AND a.workload IS NOT NULL
           AND a.recovery_epoch = ${epoch} AND e.placement = 'InCluster'
         ORDER BY a.tenant, a.project, a.execution, a.attempt
         LIMIT ${attemptsMax}`,
  );
  return placed.rows.map((row) => ({
    partition: schedulerRowPartition(row),
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(row.generation, "attempt generation"),
  }));
}

async function schedulerReapLapsedAttempts(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  attemptsMax: number,
): Promise<number> {
  schedulerRequirePositive(attemptsMax, "attemptsMax");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return 0;
  const held = await client.query<SchedulerRowKey>(
    sql`SELECT e.tenant, e.project, e.execution FROM execution e
      WHERE EXISTS (SELECT 1 FROM execution_attempt a
                     WHERE a.tenant = e.tenant AND a.project = e.project
                       AND a.execution = e.execution
                       AND a.state IN ('Placing', 'Running')
                       AND a.lease_expires_at <= now()
                       AND a.pool_refusal IS NULL)
      ORDER BY e.tenant, e.project, e.execution
      LIMIT ${attemptsMax} FOR UPDATE`,
  );
  if (held.rows.length === 0) return 0;
  const [heldTenants, heldProjects, heldExecutions] = schedulerRowKeys(
    held.rows,
  );
  const lapsed = await client.query<
    SchedulerRowKey & { attempt: string; unclaimed: boolean }
  >(
    sql`SELECT a.tenant, a.project, a.execution, a.attempt,
               (e.placement = 'Pool' AND a.pool IS NULL) AS unclaimed
          FROM execution_attempt a
          JOIN unnest(${heldTenants}::text[], ${heldProjects}::text[], ${heldExecutions}::text[])
            AS h(tenant, project, execution)
            ON a.tenant = h.tenant AND a.project = h.project AND a.execution = h.execution
          JOIN execution e
            ON e.tenant = a.tenant AND e.project = a.project AND e.execution = a.execution
         WHERE a.state IN ('Placing', 'Running') AND a.lease_expires_at <= now()
           AND a.pool_refusal IS NULL
         ORDER BY a.tenant, a.project, a.execution, a.attempt FOR UPDATE OF a`,
  );
  if (lapsed.rows.length === 0) return 0;
  const [tenants, projects, executions] = schedulerRowKeys(lapsed.rows);
  const spent = lapsed.rows.map((row) => (row.unclaimed ? 0 : 1));
  await client.query(
    sql`UPDATE execution e
        SET retries_spent = e.retries_spent + h.spent, placement_backoff_from = now()
       FROM unnest(${tenants}::text[], ${projects}::text[], ${executions}::text[], ${spent}::int[])
         AS h(tenant, project, execution, spent)
      WHERE e.tenant = h.tenant AND e.project = h.project AND e.execution = h.execution
        AND e.status NOT IN ('Terminal', 'Cancelled')`,
  );
  const withdrawn = lapsed.rows.filter((row) => row.unclaimed);
  const lost = lapsed.rows.filter((row) => !row.unclaimed);
  return (
    (await schedulerEndLapsed(client, lost, "Lost", "LeaseExpired")) +
    (await schedulerEndLapsed(
      client,
      withdrawn,
      "Withdrawn",
      "PlacementUnavailable",
    ))
  );
}

async function schedulerEndLapsed(
  client: pg.PoolClient,
  lapsed: readonly { readonly attempt: string }[],
  loss: AttemptLoss,
  evidence: AttemptEvidence,
): Promise<number> {
  if (lapsed.length === 0) return 0;
  const ended = await client.query(
    sql`UPDATE execution_attempt
        SET state = ${loss}, evidence = ${evidence}, ended_at = now(),
            lease_owner = NULL, lease_expires_at = NULL
      WHERE attempt = ANY(${lapsed.map((row) => row.attempt)}::text[])`,
  );
  return ended.rowCount ?? 0;
}

async function schedulerWaitingAttempts(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  attemptsMax: number,
  after: WaitingAttempt | undefined,
): Promise<readonly WaitingAttempt[]> {
  schedulerRequirePositive(attemptsMax, "attemptsMax");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return [];
  const waiting = await client.query<
    SchedulerRowKey & {
      attempt: string;
      generation: string;
      active: boolean;
    }
  >(
    sql`SELECT a.tenant, a.project, a.execution, a.attempt,
               a.generation::text AS generation, (p.lifecycle = 'Active') AS active
          FROM execution_attempt a
          JOIN execution e
            ON e.tenant = a.tenant AND e.project = a.project
           AND e.execution = a.execution
          JOIN project p ON p.tenant = a.tenant AND p.project = a.project
         WHERE a.state = 'Placing' AND a.pool IS NULL AND a.invoked
           AND a.lease_owner IS NULL AND a.pool_refusal IS NULL
           AND a.recovery_epoch = ${epoch} AND e.placement = 'Pool'
           AND (${after === undefined}::boolean
                OR (a.tenant, a.project, a.execution, a.attempt)
                   > (${after?.partition.tenant ?? null}::text,
                      ${after?.partition.project ?? null}::text,
                      ${after?.execution ?? null}::text,
                      ${after?.attempt ?? null}::text))
         ORDER BY a.tenant, a.project, a.execution, a.attempt
         LIMIT ${attemptsMax}`,
  );
  return waiting.rows.map((row) => ({
    partition: schedulerRowPartition(row),
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(row.generation, "attempt generation"),
    projectActive: row.active,
  }));
}

async function schedulerWaitingWithdrawn(
  client: pg.PoolClient,
  attempt: FencedAttempt,
  evidence: AttemptEvidenceRecord,
  current: WaitingAttemptRecord | undefined,
): Promise<boolean> {
  await schedulerLockAttemptExecution(client, attempt);
  const invocation =
    current === undefined ? null : JSON.stringify(current.invocation);
  const ended = await client.query(
    sql`UPDATE execution_attempt
        SET state = 'Withdrawn', evidence = ${evidence}, ended_at = now()
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution} AND attempt = ${attempt.attempt}
        AND generation = ${attempt.generation} AND state = 'Placing'
        AND pool IS NULL AND lease_owner IS NULL AND invoked
        AND (${invocation}::jsonb IS NULL
             OR invocation IS DISTINCT FROM ${invocation}::jsonb
             OR runtime IS DISTINCT FROM ${current?.runtime ?? null}::text)`,
  );
  if (ended.rowCount !== 1) return false;
  await client.query(
    sql`UPDATE execution SET placement_backoff_from = now()
      WHERE tenant = ${attempt.partition.tenant} AND project = ${attempt.partition.project}
        AND execution = ${attempt.execution}
        AND status NOT IN ('Terminal', 'Cancelled')`,
  );
  return true;
}

async function schedulerUnlaunched(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  executionsMax: number,
): Promise<readonly LogicalExecution[]> {
  schedulerRequirePositive(executionsMax, "executionsMax");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return [];
  const waiting = await client.query<ExecutionRow>(
    sql`SELECT e.tenant, e.project, e.execution, e.placement, e.owner, e.ticket::text AS ticket, e.task::text AS task,
            t.kind AS task_kind, t.stage::text AS stage, t.evaluator::text AS evaluator, e.source_request,
            q.input_bundle, q.input_bundle_digest,
            q.authorizing_seq::text AS source_seq, q.effect_position::text AS source_effect,
            q.ticket_version::text AS ticket_version, e.account, e.cluster,
            e.configuration_revision, e.configuration_digest,
            c.canonical AS configuration_canonical,
            d.overrides::text AS configuration_overrides,
            d.selection::text AS configuration_selection, e.requirement_identity,
            e.requirement_value::text AS requirement_value, e.requirement_digest, e.requirement_source,
            e.platform_default_version::text AS platform_default_version, e.cpu_millis, e.memory_mib, e.status, e.outcome,
            e.result_manifest, e.completion_operation,
            (e.attempt_next - 1)::text AS attempts_opened,
            e.retries_spent::text AS retries_spent
       FROM execution e
       JOIN execution_request q
         ON q.tenant = e.tenant AND q.project = e.project AND q.request = e.source_request
       JOIN execution_request_task t
         ON t.tenant = e.tenant AND t.project = e.project
        AND t.request = e.source_request AND t.task = e.task
       JOIN configuration_revision c
         ON c.tenant = e.tenant AND c.project = e.project
        AND c.revision = e.configuration_revision AND c.digest = e.configuration_digest
       LEFT JOIN ticket_definition d
         ON d.tenant = e.tenant AND d.project = e.project AND d.ticket = e.ticket
       JOIN project p ON p.tenant = e.tenant AND p.project = e.project
      WHERE e.status IN ('Admitted', 'Launching', 'Running')
        AND (e.placement <> 'Pool' OR p.lifecycle = 'Active')
        AND NOT EXISTS (SELECT 1 FROM execution_attempt a
                         WHERE a.tenant = e.tenant AND a.project = e.project
                           AND a.execution = e.execution
                           AND a.state IN ('Placing', 'Running'))
      ORDER BY execution_attempt_started(e.tenant, e.project, e.execution, NULL::text) DESC,
               execution_ticket_registered(e.tenant, e.project, e.ticket),
               e.registered_at, e.execution LIMIT ${executionsMax}`,
  );
  return waiting.rows.map(executionRowLogical);
}

async function schedulerFenceOldEpochs(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  attemptsMax: number,
): Promise<number> {
  schedulerRequirePositive(attemptsMax, "attemptsMax");
  const superseded = await client.query<{ attempt: string }>(
    sql`SELECT a.attempt FROM execution_attempt a
      WHERE a.state IN ('Placing', 'Running') AND a.recovery_epoch <> ${epoch}
      ORDER BY a.tenant, a.project, a.execution, a.attempt
      LIMIT ${attemptsMax} FOR UPDATE`,
  );
  if (superseded.rows.length === 0) return 0;
  const attempts = superseded.rows.map((row) => row.attempt);
  const fenced = await client.query(
    sql`UPDATE execution_attempt
        SET state = CASE WHEN pool IS NULL THEN 'Superseded' ELSE 'Lost' END,
            generation = generation + 1,
            evidence = 'Fenced', ended_at = now(),
            lease_owner = NULL, lease_expires_at = NULL
      WHERE attempt = ANY(${attempts}::text[])`,
  );
  return fenced.rowCount ?? 0;
}

interface CleanupAttemptRow {
  readonly tenant: string;
  readonly project: string;
  readonly execution: string;
  readonly attempt: string;
  readonly generation: string;
}

async function schedulerAttemptsAwaitingCleanup(
  pool: pg.Pool,
  attemptsMax: number,
): Promise<readonly FencedAttempt[]> {
  schedulerRequirePositive(attemptsMax, "attemptsMax");
  const found = await pool.query<CleanupAttemptRow>(
    sql`SELECT tenant,project,execution,attempt,generation::text AS generation
          FROM execution_attempt
         WHERE state IN ('Reported','Lost','Withdrawn','Superseded')
           AND cleanup_completed_at IS NULL
         ORDER BY tenant,project,execution,attempt LIMIT ${attemptsMax}`,
  );
  return found.rows.map((row) => ({
    partition: {
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    },
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(row.generation, "attempt generation"),
  }));
}

async function schedulerAttemptCleanupCompleted(
  pool: pg.Pool,
  attempt: FencedAttempt,
): Promise<boolean> {
  const completed = await pool.query(
    sql`UPDATE execution_attempt SET cleanup_completed_at=now()
         WHERE tenant=${attempt.partition.tenant} AND project=${attempt.partition.project}
           AND execution=${attempt.execution} AND attempt=${attempt.attempt}
           AND generation=${attempt.generation}
           AND state IN ('Reported','Lost','Withdrawn','Superseded')
           AND cleanup_completed_at IS NULL`,
  );
  return completed.rowCount === 1;
}

async function schedulerExecution(
  pool: pg.Pool,
  partition: Partition,
  execution: ExecutionId,
): Promise<LogicalExecution | undefined> {
  const found = await pool.query<ExecutionRow>(
    sql`SELECT e.tenant, e.project, e.execution, e.placement, e.owner, e.ticket::text AS ticket,
               e.task::text AS task, t.kind AS task_kind, t.stage::text AS stage, t.evaluator::text AS evaluator,
               e.source_request, q.input_bundle, q.input_bundle_digest,
               q.authorizing_seq::text AS source_seq,
               q.effect_position::text AS source_effect,
               q.ticket_version::text AS ticket_version, e.account, e.cluster,
               e.configuration_revision, e.configuration_digest,
               c.canonical AS configuration_canonical,
            d.overrides::text AS configuration_overrides,
            d.selection::text AS configuration_selection, e.requirement_identity,
               e.requirement_value::text AS requirement_value, e.requirement_digest, e.requirement_source,
               e.platform_default_version::text AS platform_default_version, e.cpu_millis, e.memory_mib, e.status,
               e.outcome, e.result_manifest, e.completion_operation,
               (e.attempt_next - 1)::text AS attempts_opened,
               e.retries_spent::text AS retries_spent
          FROM execution e
          JOIN execution_request q
            ON q.tenant = e.tenant AND q.project = e.project
           AND q.request = e.source_request
          JOIN execution_request_task t
            ON t.tenant = e.tenant AND t.project = e.project
           AND t.request = e.source_request AND t.task = e.task
          JOIN configuration_revision c
            ON c.tenant = e.tenant AND c.project = e.project
           AND c.revision = e.configuration_revision AND c.digest = e.configuration_digest
          LEFT JOIN ticket_definition d
            ON d.tenant = e.tenant AND d.project = e.project AND d.ticket = e.ticket
         WHERE e.tenant = ${partition.tenant} AND e.project = ${partition.project}
           AND e.execution = ${execution}`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : executionRowLogical(row);
}

export function postgresExecutionScheduler(
  pool: pg.Pool,
): ExecutionSchedulerStore {
  return {
    claimRequests: (owner, kinds, requestsMax, leaseSecs) =>
      schedulerClaimRequests(pool, owner, kinds, requestsMax, leaseSecs),
    projectPlacement: (partition) => postgresProjectPlacement(pool, partition),
    registerSpawn: (claim, tasksMax, routes) =>
      postgresTransaction(pool, (client) =>
        schedulerRegisterSpawn(client, claim, tasksMax, routes),
      ),
    registerCancellation: (claim) =>
      postgresTransaction(pool, (client) =>
        schedulerRegisterCancellation(client, claim),
      ),
    admit: (cluster) =>
      postgresTransaction(pool, (client) => schedulerAdmit(client, cluster)),
    openAttempt: (opening) =>
      postgresTransaction(pool, (client) =>
        schedulerOpenAttempt(client, opening),
      ),
    attemptInvoked: (attempt, invocation) =>
      postgresTransaction(pool, (client) =>
        schedulerAttemptInvoked(client, attempt, invocation),
      ),
    attemptPlaced: (attempt, workload) =>
      postgresTransaction(pool, (client) =>
        schedulerAttemptPlaced(client, attempt, workload),
      ),
    attemptEnded: (attempt, loss, evidence) =>
      postgresTransaction(pool, (client) =>
        schedulerAttemptEnded(client, attempt, loss, evidence),
      ),
    retriesExhausted: (partition, execution) =>
      postgresTransaction(pool, (client) =>
        schedulerRetriesExhausted(client, partition, execution),
      ),
    assignmentEnded: (partition, execution) =>
      postgresTransaction(pool, (client) =>
        schedulerAssignmentEnded(client, partition, execution),
      ),
    stepFailed: (partition, execution) =>
      postgresTransaction(pool, (client) =>
        schedulerStepFailed(client, partition, execution),
      ),
    carryVerdict: (opening, source) =>
      postgresTransaction(pool, (client) =>
        schedulerCarryVerdict(client, opening, source),
      ),
    terminalize: (report) =>
      postgresTransaction(pool, (client) =>
        schedulerTerminalize(client, report),
      ),
    blockExecution: (partition, execution, reason) =>
      postgresTransaction(pool, (client) =>
        schedulerBlockExecution(client, partition, execution, reason),
      ),
    execution: (partition, execution) =>
      schedulerExecution(pool, partition, execution),
    resumeRunnerLoss: (resume) => schedulerResumeRunnerLoss(pool, resume),
    resumeRateLimit: (resume) => schedulerResumeRateLimit(pool, resume),
    ...postgresExecutionSchedulerSweeps(pool),
  };
}

function postgresExecutionSchedulerSweeps(
  pool: pg.Pool,
): Pick<
  ExecutionSchedulerStore,
  | "refusedAttempts"
  | "attemptsAwaitingObservation"
  | "reapLapsedAttempts"
  | "attemptsAwaitingCleanup"
  | "attemptCleanupCompleted"
  | "waitingAttempts"
  | "waitingAttemptWithdrawn"
  | "waitingAttemptOutdated"
  | "unlaunched"
  | "fenceOldEpochAttempts"
  | "runnerLostTickets"
  | "rateLimitedTickets"
> {
  let waitingAfter: WaitingAttempt | undefined;
  return {
    refusedAttempts: (epoch, attemptsMax) =>
      postgresTransaction(pool, (client) =>
        schedulerRefusedAttempts(client, epoch, attemptsMax),
      ),
    attemptsAwaitingObservation: (epoch, attemptsMax) =>
      postgresTransaction(pool, (client) =>
        schedulerAttemptsAwaitingObservation(client, epoch, attemptsMax),
      ),
    reapLapsedAttempts: (epoch, attemptsMax) =>
      postgresTransaction(pool, (client) =>
        schedulerReapLapsedAttempts(client, epoch, attemptsMax),
      ),
    attemptsAwaitingCleanup: (attemptsMax) =>
      schedulerAttemptsAwaitingCleanup(pool, attemptsMax),
    attemptCleanupCompleted: (attempt) =>
      schedulerAttemptCleanupCompleted(pool, attempt),
    waitingAttempts: async (epoch, attemptsMax) => {
      const waiting = await postgresTransaction(pool, (client) =>
        schedulerWaitingAttempts(client, epoch, attemptsMax, waitingAfter),
      );
      waitingAfter = waiting.length < attemptsMax ? undefined : waiting.at(-1);
      return waiting;
    },
    waitingAttemptWithdrawn: (attempt, evidence) =>
      postgresTransaction(pool, (client) =>
        schedulerWaitingWithdrawn(client, attempt, evidence, undefined),
      ),
    waitingAttemptOutdated: (attempt, current) =>
      postgresTransaction(pool, (client) =>
        schedulerWaitingWithdrawn(
          client,
          attempt,
          "PlacementUnavailable",
          current,
        ),
      ),
    unlaunched: (epoch, executionsMax) =>
      postgresTransaction(pool, (client) =>
        schedulerUnlaunched(client, epoch, executionsMax),
      ),
    fenceOldEpochAttempts: (epoch, attemptsMax) =>
      postgresTransaction(pool, (client) =>
        schedulerFenceOldEpochs(client, epoch, attemptsMax),
      ),
    runnerLostTickets: (lossesMax, ticketsMax) =>
      schedulerRunnerLostTickets(pool, lossesMax, ticketsMax),
    rateLimitedTickets: (lossesMax, rateLimitsMax, ticketsMax) =>
      schedulerRateLimitedTickets(pool, lossesMax, rateLimitsMax, ticketsMax),
  };
}
