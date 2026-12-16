import { randomUUID } from "node:crypto";
import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  allCommitPermitStates,
  asCommitPermitId,
  asFinalizationAttemptId,
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type CommitPermit,
  type FinalizationClaim,
  type HeldPermit,
  type PermitGranted,
  type PermitRefusal,
  type PermitRequest,
  type Reconciled,
  type ReconciliationRecord,
} from "../../interpreter/finalizer.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type Partition,
  type RecoveryEpoch,
} from "../../interpreter/projectStore.ts";
import { postgresOwnershipEpoch } from "./ownership.ts";
import { projectRowCounter } from "./rows.ts";
import {
  finalizerRowDeclined,
  finalizerRowPresent,
  finalizerRowValue,
} from "./finalizerRows.ts";

const finalizerPermitLockNamespace = 0x63687537;

const promotableLifecycle = "Active";

interface PermitProjectRow {
  readonly lifecycle: string;
  readonly lifecycle_generation: string;
}

interface PermitRow {
  readonly permit: string;
  readonly attempt: string;
  readonly recovery_epoch: string;
  readonly lifecycle_generation: string;
  readonly state: string;
}

interface GrantedPermitRow {
  readonly permit: string;
  readonly attempt: string;
  readonly recovery_epoch: string;
  readonly lifecycle_generation: string | null;
  readonly state: string;
}

interface HeldPermitRow {
  readonly tenant: string;
  readonly project: string;
  readonly permit: string;
  readonly repository: string;
  readonly binding_epoch: string;
  readonly target_ref: string;
  readonly target_base_ref: string | null;
  readonly candidate_commit: string;
  readonly declined: string | null;
}

function finalizerPermitRefused(refusal: PermitRefusal): PermitGranted {
  return { granted: "Refused", refusal };
}

function finalizerPermitOf(row: PermitRow): CommitPermit {
  return {
    permit: asCommitPermitId(row.permit),
    attempt: asFinalizationAttemptId(row.attempt),
    recoveryEpoch: asRecoveryEpoch(row.recovery_epoch),
    lifecycleGeneration: projectRowCounter(
      row.lifecycle_generation,
      "lifecycle generation",
    ),
    state: finalizerRowValue(allCommitPermitStates, row.state, "permit state"),
  };
}

async function finalizerPermitClaimStands(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<boolean> {
  const held = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM finalization_request
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND claim_owner = ${claim.owner} AND claim_generation = ${claim.claimGeneration}
        AND recovery_epoch = ${claim.recoveryEpoch}
        AND state IN ('Open', 'Registered')
      FOR UPDATE`,
  );
  return held.rowCount === 1;
}

async function finalizerPermitProjectStanding(
  client: pg.PoolClient,
  partition: Partition,
): Promise<PermitProjectRow | undefined> {
  await client.query<{ locked: string | null }>(
    sql`SELECT pg_advisory_xact_lock(
       ${finalizerPermitLockNamespace},
       ('x' || substr(md5(${partition.tenant} || ':' || ${partition.project}), 1, 8))::bit(32)::integer
     )::text AS locked`,
  );
  const found = await client.query<PermitProjectRow>(
    sql`SELECT lifecycle, lifecycle_generation::text AS lifecycle_generation
       FROM project WHERE tenant = ${partition.tenant} AND project = ${partition.project}`,
  );
  return found.rows[0];
}

async function finalizerPermitForAttempt(
  client: pg.PoolClient,
  partition: Partition,
  attempt: string,
): Promise<PermitRow | undefined> {
  const found = await client.query<PermitRow>(
    sql`SELECT permit, attempt, recovery_epoch,
            lifecycle_generation::text AS lifecycle_generation, state
       FROM commit_permit
      WHERE tenant = ${partition.tenant} AND project = ${partition.project}
        AND attempt = ${attempt}`,
  );
  return found.rows[0];
}

async function finalizerPermitLiveIn(
  client: pg.PoolClient,
  partition: Partition,
): Promise<boolean> {
  const found = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM commit_permit
      WHERE tenant = ${partition.tenant} AND project = ${partition.project}
        AND state = 'Granted'`,
  );
  return found.rowCount === 1;
}

async function finalizerPermitAttemptIsPrepared(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  attempt: string,
): Promise<boolean> {
  const found = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM finalization_attempt
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND attempt = ${attempt} AND request = ${claim.request}
        AND outcome = 'Prepared' AND candidate_commit IS NOT NULL`,
  );
  return found.rowCount === 1;
}

export async function finalizerPermitGrant(
  client: pg.PoolClient,
  request: PermitRequest,
): Promise<PermitGranted> {
  const { claim, attempt } = request;
  if ((await postgresOwnershipEpoch(client)) !== claim.recoveryEpoch) {
    return finalizerPermitRefused("Fenced");
  }
  if (!(await finalizerPermitClaimStands(client, claim)))
    return finalizerPermitRefused("Fenced");
  const standing = await finalizerPermitProjectStanding(
    client,
    claim.partition,
  );
  if (standing === undefined || standing.lifecycle !== promotableLifecycle) {
    return finalizerPermitRefused("ProjectClosed");
  }
  const already = await finalizerPermitForAttempt(
    client,
    claim.partition,
    attempt,
  );
  if (already !== undefined) {
    return already.state === "Granted"
      ? { granted: "Permit", permit: finalizerPermitOf(already) }
      : finalizerPermitRefused("PermitSpent");
  }
  if (await finalizerPermitLiveIn(client, claim.partition)) {
    return finalizerPermitRefused("PermitLive");
  }
  if (!(await finalizerPermitAttemptIsPrepared(client, claim, attempt))) {
    return finalizerPermitRefused("AttemptUnprepared");
  }
  const permit = `permit-${randomUUID()}`;
  const granted = await client.query<GrantedPermitRow>(
    sql`INSERT INTO commit_permit
       (tenant, project, permit, attempt, recovery_epoch, lifecycle_generation)
     VALUES (${claim.partition.tenant},${claim.partition.project},${permit},
             ${attempt},${claim.recoveryEpoch},
             ${standing.lifecycle_generation}::bigint)
     RETURNING permit, attempt, recovery_epoch,
               lifecycle_generation::text AS lifecycle_generation, state`,
  );
  const row = granted.rows[0];
  if (row === undefined) {
    throw new Error("postgres finalizer: the permit insert returned no permit");
  }
  return {
    granted: "Permit",
    permit: finalizerPermitOf({
      ...row,
      lifecycle_generation: finalizerRowPresent(
        row.lifecycle_generation,
        "lifecycle generation",
      ),
    }),
  };
}

async function finalizerPermitReadingWritten(
  client: pg.PoolClient,
  record: ReconciliationRecord,
): Promise<boolean> {
  const { partition, reconciliation } = record;
  const written = await client.query(
    sql`INSERT INTO finalization_reconciliation
       (tenant, project, permit, candidate_commit, target_ref, verdict, observed_commit,
        declined)
     VALUES (${partition.tenant},${partition.project},${reconciliation.permit},
             ${reconciliation.candidate},${reconciliation.target},
             ${reconciliation.verdict},${reconciliation.observed ?? null},
             ${reconciliation.declined ?? null})
     ON CONFLICT (tenant, project, permit) DO UPDATE
        SET verdict = EXCLUDED.verdict,
            observed_commit = EXCLUDED.observed_commit,
            declined = EXCLUDED.declined,
            reconciled_at = now()
      WHERE finalization_reconciliation.verdict = 'Unreadable'`,
  );
  return written.rowCount === 1;
}

export async function finalizerPermitReconcile(
  client: pg.PoolClient,
  record: ReconciliationRecord,
): Promise<Reconciled> {
  const { partition, reconciliation } = record;
  if ((await postgresOwnershipEpoch(client)) !== record.recoveryEpoch) {
    return { recorded: "Refused" };
  }
  const held = await client.query<{ state: string }>(
    sql`SELECT state FROM commit_permit
      WHERE tenant = ${partition.tenant} AND project = ${partition.project}
        AND permit = ${reconciliation.permit} AND recovery_epoch = ${record.recoveryEpoch}
      FOR UPDATE`,
  );
  if (held.rows[0]?.state !== "Granted") return { recorded: "Refused" };
  if (!(await finalizerPermitReadingWritten(client, record))) {
    return { recorded: "Refused" };
  }
  if (reconciliation.verdict === "Unreadable") return { recorded: "Held" };
  const spent = await client.query(
    sql`UPDATE commit_permit SET state = 'Concluded', concluded_at = now()
      WHERE tenant = ${partition.tenant} AND project = ${partition.project}
        AND permit = ${reconciliation.permit} AND state = 'Granted'`,
  );
  if (spent.rowCount !== 1) {
    throw new Error(
      "postgres finalizer: a locked granted permit refused its own conclusion",
    );
  }
  return { recorded: "Concluded" };
}

export async function finalizerPermitHolds(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  permitsMax: number,
): Promise<readonly HeldPermit[]> {
  const found = await client.query<HeldPermitRow>(
    sql`SELECT p.tenant, p.project, p.permit, b.repository,
            b.recovery_epoch AS binding_epoch,
            r.target_ref, a.target_base_ref, r.candidate_commit, r.declined
       FROM commit_permit p
       JOIN finalization_attempt a
         ON a.tenant=p.tenant AND a.project=p.project AND a.attempt=p.attempt
       JOIN finalization_reconciliation r
         ON r.tenant = p.tenant AND r.project = p.project AND r.permit = p.permit
       JOIN project_repository b
         ON b.tenant = p.tenant AND b.project = p.project
        AND b.repository = a.repository
      WHERE p.state = 'Granted' AND r.verdict = 'Unreadable'
        AND p.recovery_epoch = ${epoch}
      ORDER BY p.tenant, p.project, p.permit LIMIT ${permitsMax}`,
  );
  return found.rows.map((row) => {
    const partition: Partition = {
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    };
    return {
      partition,
      permit: asCommitPermitId(row.permit),
      repository: {
        partition,
        repository: asRepositoryId(row.repository),
        recoveryEpoch: asRecoveryEpoch(row.binding_epoch),
      },
      target: asGitRefName(row.target_ref),
      ...(row.target_base_ref === null
        ? {}
        : { baseRef: asGitRefName(row.target_base_ref) }),
      candidate: asGitObjectId(row.candidate_commit),
      ...finalizerRowDeclined(row.declined),
    };
  });
}
