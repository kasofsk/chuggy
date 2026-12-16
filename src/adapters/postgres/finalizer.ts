import { randomUUID } from "node:crypto";
import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import { assertNever } from "../../domain/assertNever.ts";
import { asTicketId, type TicketId } from "../../domain/ids.ts";
import {
  allCommitPermitStates,
  allFinalizationAttemptOutcomes,
  allFinalizationFailureKinds,
  allFinalizationRequestStates,
  allFinalizationRequestKinds,
  allIntegrationStrategies,
  allReconciliationVerdicts,
  asCommitPermitId,
  asFinalizationAttemptId,
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type CommitPermitId,
  type FinalizationAttempt,
  type FinalizationClaim,
  type FinalizationConclusion,
  type FinalizationHeld,
  type FinalizationHoldRecord,
  type FinalizationOffer,
  type FinalizationSubmitted,
  type FinalizationView,
  type FinalizerOwnerId,
  type FinalizerStore,
} from "../../interpreter/finalizer.ts";
import type { FinalizerProposalStore } from "../../interpreter/finalizationProposal.ts";
import type { FinalizerPreparationStore } from "../../interpreter/finalizerPreparation.ts";
import {
  serializedQueues,
  serializedWaiting,
  type SerializedCandidate,
} from "../../interpreter/serializedHolder.ts";
import {
  allLifecycles,
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type Partition,
  type RecoveryEpoch,
} from "../../interpreter/projectStore.ts";
import { postgresOwnershipEpoch } from "./ownership.ts";
import { postgresTransaction } from "./pool.ts";
import { projectRowCounter } from "./rows.ts";
import { serializedCandidateOfRow } from "./serializedCandidates.ts";
import {
  finalizerChangeProposalAttempt,
  finalizerChangeProposalDecline,
  finalizerChangeProposalEnqueueMark,
  finalizerChangeProposalEnqueueRecord,
  finalizerChangeProposalMergeAttempt,
  finalizerChangeProposalMergeDecline,
  finalizerChangeProposalMergeRecord,
  finalizerChangeProposalMergeRefuse,
  finalizerChangeProposalMergeWait,
  finalizerChangeProposalQueueRecord,
  finalizerChangeProposalQueueUnread,
  finalizerChangeProposalRead,
  finalizerChangeProposalRecord,
  finalizerChangeProposalRefuse,
  finalizerChangeProposalAdopt,
  finalizerChangeProposalAdoption,
  finalizerChangeProposalAnswerRecord,
  finalizerChangeProposalTicket,
  finalizerChangeProposalQueueChecksFailures,
  finalizerChangeProposalUpdateMark,
  finalizerChangeProposalUpdateRecord,
} from "./finalizerChangeProposal.ts";
import {
  finalizerPermitGrant,
  finalizerPermitHolds,
  finalizerPermitReconcile,
} from "./finalizerPermit.ts";
import {
  finalizerPreparationGathering,
  finalizerPreparationRecord,
} from "./finalizerPreparation.ts";
import {
  finalizerBounded,
  finalizerRowDeclined,
  finalizerRowPresent,
  finalizerRowValue,
} from "./finalizerRows.ts";
import { finalizerRole } from "./schema.ts";

interface ClaimRow {
  readonly tenant: string;
  readonly project: string;
  readonly request: string;
  readonly ticket: string | null;
  readonly authorizing_seq: string | null;
  readonly request_generation: string | null;
  readonly claim_generation: string | null;
  readonly state: string;
  readonly kind: string;
}

interface ViewRow {
  readonly state: string;
  readonly lifecycle: string;
  readonly repository: string | null;
  readonly binding_epoch: string | null;
  readonly pipelines_writable: boolean | null;
  readonly attempt: string | null;
  readonly target_ref: string | null;
  readonly target_commit: string | null;
  readonly target_base_ref: string | null;
  readonly strategy: string | null;
  readonly configuration_revision: string | null;
  readonly configuration_digest: string | null;
  readonly outcome: string | null;
  readonly candidate_commit: string | null;
  readonly failure_kind: string | null;
  readonly attempt_digest: string | null;
  readonly permit: string | null;
  readonly permit_epoch: string | null;
  readonly lifecycle_generation: string | null;
  readonly permit_state: string | null;
  readonly verdict: string | null;
  readonly reconciled_candidate: string | null;
  readonly reconciled_ref: string | null;
  readonly observed_commit: string | null;
  readonly declined: string | null;
  readonly attempts_made: string | null;
  readonly held_permit: string | null;
}

function finalizerRowRepository(
  row: ViewRow,
  claim: FinalizationClaim,
): FinalizationView["repository"] {
  if (row.repository === null || row.binding_epoch === null) return undefined;
  return {
    partition: claim.partition,
    repository: asRepositoryId(row.repository),
    recoveryEpoch: asRecoveryEpoch(row.binding_epoch),
  };
}

function finalizerViewOf(
  row: ViewRow,
  claim: FinalizationClaim,
): FinalizationView {
  const attempt = finalizerRowAttempt(row, claim.request, claim.ticket);
  const repository = finalizerRowRepository(row, claim);
  return {
    claim: {
      ...claim,
      state: finalizerRowValue(
        allFinalizationRequestStates,
        row.state,
        "delivery state",
      ),
    },
    lifecycle: finalizerRowValue(allLifecycles, row.lifecycle, "lifecycle"),
    ...(repository === undefined ? {} : { repository }),
    ...(row.pipelines_writable === null
      ? {}
      : { pipelinesWritable: row.pipelines_writable }),
    ...(attempt === undefined ? {} : { attempt }),
    ...finalizerRowPermit(row),
    ...(row.held_permit === null
      ? {}
      : { heldPermit: asCommitPermitId(row.held_permit) }),
    attemptsMade: projectRowCounter(
      finalizerRowPresent(row.attempts_made, "attempts made"),
      "attempts made",
    ),
  };
}

interface SubmissionRow {
  readonly result: string | null;
  readonly operation: string | null;
}

interface HoldRow {
  readonly result: string | null;
  readonly hold_passes: number | null;
}

function finalizerRowClaim(
  row: ClaimRow,
  owner: FinalizerOwnerId,
  epoch: RecoveryEpoch,
): FinalizationClaim {
  return {
    partition: {
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    },
    request: row.request,
    ticket: asTicketId(
      projectRowCounter(
        finalizerRowPresent(row.ticket, "request ticket"),
        "request ticket",
      ),
    ),
    authorizingSeq: projectRowCounter(
      finalizerRowPresent(row.authorizing_seq, "authorizing sequence"),
      "authorizing sequence",
    ),
    requestGeneration: projectRowCounter(
      finalizerRowPresent(row.request_generation, "request generation"),
      "request generation",
    ),
    claimGeneration: projectRowCounter(
      finalizerRowPresent(row.claim_generation, "claim generation"),
      "claim generation",
    ),
    state: finalizerRowValue(
      allFinalizationRequestStates,
      row.state,
      "delivery state",
    ),
    kind: finalizerRowValue(
      allFinalizationRequestKinds,
      row.kind,
      "finalization request kind",
    ),
    recoveryEpoch: epoch,
    owner,
  };
}

interface SerializedRow {
  readonly tenant: string;
  readonly project: string;
  readonly ticket: string;
  readonly phase: string;
  readonly brief: string | null;
  readonly rank: string | null;
}

async function finalizerSerializedCandidates(
  client: pg.PoolClient,
): Promise<readonly SerializedCandidate[]> {
  const found = await client.query<SerializedRow>(
    sql`SELECT d.tenant, d.project, d.ticket::text AS ticket, p.phase,
               d.brief::text AS brief,
               ticket_finalization_rank(d.tenant, d.project, d.ticket)::text AS rank
          FROM ticket_definition d
          JOIN ticket_projection p
            ON p.tenant = d.tenant AND p.project = d.project AND p.ticket = d.ticket
         WHERE d.brief->>'landing' IN ('Serialized', 'Stacked')
           AND d.brief->'finalization'->>'mode' IN ('Push', 'PullRequestMerge')
           AND p.phase IN ('Work', 'Evaluation', 'Finalization')`,
  );
  return found.rows.map((row) =>
    serializedCandidateOfRow(
      { tenant: asTenantId(row.tenant), project: asProjectId(row.project) },
      row,
    ),
  );
}

async function finalizerClaimRequests(
  client: pg.PoolClient,
  owner: FinalizerOwnerId,
  epoch: RecoveryEpoch,
  requestsMax: number,
  leaseSecs: number,
): Promise<readonly FinalizationClaim[]> {
  finalizerBounded(requestsMax, "requestsMax");
  finalizerBounded(leaseSecs, "leaseSecs");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return [];
  const waiting = serializedWaiting(
    serializedQueues(await finalizerSerializedCandidates(client)),
  );
  const waitingTenants = waiting.map((entry) => entry.partition.tenant);
  const waitingProjects = waiting.map((entry) => entry.partition.project);
  const waitingTickets = waiting.map((entry) => entry.ticket);
  const claimed = await client.query<ClaimRow>(
    sql`UPDATE finalization_request r
        SET state = 'Registered', claim_owner = ${owner},
            claim_generation = r.claim_generation + 1,
            claim_expires_at = now() + make_interval(secs => ${leaseSecs}::double precision),
            recovery_epoch = ${epoch}
      WHERE (r.tenant, r.project, r.request) IN (
              SELECT q.tenant, q.project, q.request FROM finalization_request q
               WHERE q.state = 'Open'
                 AND (q.claim_owner IS NULL OR q.claim_expires_at <= now())
                 AND NOT (q.kind = 'RunFinalizer' AND EXISTS (
                   SELECT FROM unnest(${waitingTenants}::text[], ${waitingProjects}::text[],
                                      ${waitingTickets}::bigint[]) AS w(tenant, project, ticket)
                    WHERE w.tenant = q.tenant AND w.project = q.project AND w.ticket = q.ticket)
                   AND NOT EXISTS (
                     SELECT FROM finalization_attempt a
                      WHERE a.tenant = q.tenant AND a.project = q.project
                        AND a.request = q.request AND a.outcome = 'Failed'))
               ORDER BY q.authorizing_seq, q.request
               LIMIT ${requestsMax} FOR UPDATE SKIP LOCKED)
      RETURNING r.tenant, r.project, r.request, r.ticket::text AS ticket,
                r.authorizing_seq::text AS authorizing_seq,
                r.request_generation::text AS request_generation,
                r.claim_generation::text AS claim_generation, r.state, r.kind`,
  );
  return claimed.rows.map((row) => finalizerRowClaim(row, owner, epoch));
}

async function finalizerClaimUnattempted(
  client: pg.PoolClient,
  owner: FinalizerOwnerId,
  epoch: RecoveryEpoch,
  partition: Partition,
  ticket: TicketId,
  leaseSecs: number,
): Promise<FinalizationClaim | undefined> {
  finalizerBounded(leaseSecs, "leaseSecs");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return undefined;
  const claimed = await client.query<ClaimRow>(
    sql`UPDATE finalization_request r
        SET state = 'Registered', claim_owner = ${owner},
            claim_generation = r.claim_generation + 1,
            claim_expires_at = now() + make_interval(secs => ${leaseSecs}::double precision),
            recovery_epoch = ${epoch}
      WHERE (r.tenant, r.project, r.request) IN (
              SELECT q.tenant, q.project, q.request FROM finalization_request q
               WHERE q.tenant = ${partition.tenant} AND q.project = ${partition.project}
                 AND q.ticket = ${ticket} AND q.kind = 'RunFinalizer'
                 AND q.state = 'Open'
                 AND (q.claim_owner IS NULL OR q.claim_expires_at <= now())
                 AND NOT EXISTS (
                   SELECT FROM finalization_attempt a
                    WHERE a.tenant = q.tenant AND a.project = q.project
                      AND a.request = q.request)
               ORDER BY q.authorizing_seq, q.request
               LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING r.tenant, r.project, r.request, r.ticket::text AS ticket,
                r.authorizing_seq::text AS authorizing_seq,
                r.request_generation::text AS request_generation,
                r.claim_generation::text AS claim_generation, r.state, r.kind`,
  );
  const [row] = claimed.rows;
  return row === undefined ? undefined : finalizerRowClaim(row, owner, epoch);
}

async function finalizerExtendClaim(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  leaseSecs: number,
): Promise<boolean> {
  finalizerBounded(leaseSecs, "leaseSecs");
  if ((await postgresOwnershipEpoch(client)) !== claim.recoveryEpoch)
    return false;
  const held = await client.query(
    sql`UPDATE finalization_request
        SET claim_expires_at = now() + make_interval(secs => ${leaseSecs}::double precision)
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND claim_owner = ${claim.owner} AND claim_generation = ${claim.claimGeneration}
        AND recovery_epoch = ${claim.recoveryEpoch}
        AND state IN ('Open', 'Registered')`,
  );
  return held.rowCount === 1;
}

async function finalizerSettleClaim(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<boolean> {
  if ((await postgresOwnershipEpoch(client)) !== claim.recoveryEpoch)
    return false;
  const released = await client.query(
    sql`UPDATE finalization_request
        SET claim_owner = NULL, claim_expires_at = NULL, recovery_epoch = NULL,
            claim_generation = claim_generation + 1
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND claim_owner = ${claim.owner} AND claim_generation = ${claim.claimGeneration}
        AND state IN ('Fulfilled', 'Invalidated')`,
  );
  return released.rowCount === 1;
}

async function finalizerReleaseClaim(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<boolean> {
  if ((await postgresOwnershipEpoch(client)) !== claim.recoveryEpoch)
    return false;
  const released = await client.query(
    sql`UPDATE finalization_request
        SET state = 'Open', claim_owner = NULL, claim_expires_at = NULL,
            recovery_epoch = NULL, claim_generation = claim_generation + 1
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND claim_owner = ${claim.owner} AND claim_generation = ${claim.claimGeneration}
        AND recovery_epoch = ${claim.recoveryEpoch}
        AND state = 'Registered'`,
  );
  return released.rowCount === 1;
}

interface CondemnedClaim {
  readonly tenant: string;
  readonly project: string;
  readonly request: string;
}

async function finalizerCondemnedLapsed(
  client: pg.PoolClient,
  requestsMax: number,
): Promise<readonly CondemnedClaim[]> {
  const found = await client.query<CondemnedClaim>(
    sql`SELECT r.tenant, r.project, r.request FROM finalization_request r
      WHERE r.claim_owner IS NOT NULL AND r.claim_expires_at <= now()
      ORDER BY r.tenant, r.project, r.request LIMIT ${requestsMax} FOR UPDATE`,
  );
  return found.rows;
}

async function finalizerCondemnedStaleEpoch(
  client: pg.PoolClient,
  epoch: RecoveryEpoch,
  requestsMax: number,
): Promise<readonly CondemnedClaim[]> {
  const found = await client.query<CondemnedClaim>(
    sql`SELECT r.tenant, r.project, r.request FROM finalization_request r
      WHERE r.claim_owner IS NOT NULL
        AND r.recovery_epoch IS DISTINCT FROM ${epoch}
      ORDER BY r.tenant, r.project, r.request LIMIT ${requestsMax} FOR UPDATE`,
  );
  return found.rows;
}

async function finalizerReclaim(
  client: pg.PoolClient,
  condemn: (
    client: pg.PoolClient,
    requestsMax: number,
  ) => Promise<readonly CondemnedClaim[]>,
  epoch: RecoveryEpoch,
  requestsMax: number,
): Promise<number> {
  finalizerBounded(requestsMax, "requestsMax");
  if ((await postgresOwnershipEpoch(client)) !== epoch) return 0;
  const condemned = await condemn(client, requestsMax);
  if (condemned.length === 0) return 0;
  const tenants = condemned.map((row) => row.tenant);
  const projects = condemned.map((row) => row.project);
  const requests = condemned.map((row) => row.request);
  const reopened = await client.query(
    sql`UPDATE finalization_request r
        SET state = CASE WHEN r.state = 'Registered' THEN 'Open' ELSE r.state END,
            claim_owner = NULL, claim_expires_at = NULL, recovery_epoch = NULL,
            claim_generation = r.claim_generation + 1
       FROM unnest(${tenants}::text[], ${projects}::text[], ${requests}::text[])
         AS h(tenant, project, request)
      WHERE r.tenant = h.tenant AND r.project = h.project AND r.request = h.request`,
  );
  return reopened.rowCount ?? 0;
}

function finalizerRowAttempt(
  row: ViewRow,
  request: string,
  ticket: TicketId,
): FinalizationAttempt | undefined {
  if (
    row.attempt === null ||
    row.repository === null ||
    row.target_ref === null ||
    row.target_commit === null ||
    row.strategy === null ||
    row.configuration_revision === null ||
    row.configuration_digest === null ||
    row.outcome === null ||
    row.attempt_digest === null
  ) {
    return undefined;
  }
  return {
    attempt: asFinalizationAttemptId(row.attempt),
    request,
    ticket,
    repository: asRepositoryId(row.repository),
    target: {
      ref: asGitRefName(row.target_ref),
      commit: asGitObjectId(row.target_commit),
      ...(row.target_base_ref === null
        ? {}
        : { baseRef: asGitRefName(row.target_base_ref) }),
    },
    strategy: finalizerRowValue(
      allIntegrationStrategies,
      row.strategy,
      "integration strategy",
    ),
    configurationRevision: row.configuration_revision,
    configurationDigest: row.configuration_digest,
    outcome: finalizerRowValue(
      allFinalizationAttemptOutcomes,
      row.outcome,
      "attempt outcome",
    ),
    ...(row.candidate_commit === null
      ? {}
      : { candidate: asGitObjectId(row.candidate_commit) }),
    ...(row.failure_kind === null
      ? {}
      : {
          failureKind: finalizerRowValue(
            allFinalizationFailureKinds,
            row.failure_kind,
            "failure kind",
          ),
        }),
    attemptDigest: row.attempt_digest,
  };
}

function finalizerRowReconciliation(
  row: ViewRow,
  permit: CommitPermitId,
): Pick<FinalizationView, "reconciliation"> {
  if (
    row.verdict === null ||
    row.reconciled_candidate === null ||
    row.reconciled_ref === null
  ) {
    return {};
  }
  return {
    reconciliation: {
      permit,
      candidate: asGitObjectId(row.reconciled_candidate),
      target: asGitRefName(row.reconciled_ref),
      verdict: finalizerRowValue(
        allReconciliationVerdicts,
        row.verdict,
        "reconciliation verdict",
      ),
      ...(row.observed_commit === null
        ? {}
        : { observed: asGitObjectId(row.observed_commit) }),
      ...finalizerRowDeclined(row.declined),
    },
  };
}

function finalizerRowPermit(
  row: ViewRow,
): Pick<FinalizationView, "permit" | "reconciliation"> {
  if (
    row.permit === null ||
    row.permit_epoch === null ||
    row.lifecycle_generation === null ||
    row.permit_state === null ||
    row.attempt === null
  ) {
    return {};
  }
  const permit = asCommitPermitId(row.permit);
  return {
    permit: {
      permit,
      attempt: asFinalizationAttemptId(row.attempt),
      recoveryEpoch: asRecoveryEpoch(row.permit_epoch),
      lifecycleGeneration: projectRowCounter(
        row.lifecycle_generation,
        "lifecycle generation",
      ),
      state: finalizerRowValue(
        allCommitPermitStates,
        row.permit_state,
        "permit state",
      ),
    },
    ...finalizerRowReconciliation(row, permit),
  };
}

async function finalizerDurableView(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<FinalizationView | undefined> {
  const found = await client.query<ViewRow>(
    sql`SELECT
  f.state, j.lifecycle, b.repository, b.recovery_epoch AS binding_epoch,
  b.pipelines_writable, a.attempt, a.target_ref, a.target_commit, a.target_base_ref, a.strategy,
  a.configuration_revision, a.configuration_digest,
  a.outcome, a.candidate_commit, a.failure_kind, a.attempt_digest,
  p.permit, p.recovery_epoch AS permit_epoch,
  p.lifecycle_generation::text AS lifecycle_generation, p.state AS permit_state,
  r.verdict, r.candidate_commit AS reconciled_candidate,
  r.target_ref AS reconciled_ref, r.observed_commit, r.declined,
  c.made::text AS attempts_made, h.permit AS held_permit
      FROM finalization_request f
  JOIN project j ON j.tenant = f.tenant AND j.project = f.project
  LEFT JOIN ticket_definition w
    ON w.tenant=f.tenant AND w.project=f.project AND w.ticket=f.ticket
  LEFT JOIN LATERAL (
    SELECT x.* FROM finalization_attempt x
     WHERE x.tenant = f.tenant AND x.project = f.project AND x.request = f.request
     ORDER BY x.prepared_at DESC, x.attempt DESC LIMIT 1) a ON true
  LEFT JOIN LATERAL (
    SELECT x.* FROM project_repository x
     WHERE x.tenant=f.tenant AND x.project=f.project
       AND x.repository=coalesce(a.repository,w.brief->>'repository')
     LIMIT 1) b ON true
  LEFT JOIN commit_permit p
    ON p.tenant = a.tenant AND p.project = a.project AND p.attempt = a.attempt
  LEFT JOIN finalization_reconciliation r
    ON r.tenant = p.tenant AND r.project = p.project AND r.permit = p.permit
  LEFT JOIN LATERAL (
    SELECT count(*) AS made FROM finalization_attempt y
     WHERE y.tenant = f.tenant AND y.project = f.project AND y.request = f.request) c
    ON true
  LEFT JOIN LATERAL (
    SELECT q.permit FROM commit_permit q
      JOIN finalization_attempt y
        ON y.tenant = q.tenant AND y.project = q.project AND y.attempt = q.attempt
      JOIN finalization_reconciliation z
        ON z.tenant = q.tenant AND z.project = q.project AND z.permit = q.permit
     WHERE q.tenant = f.tenant AND q.project = f.project AND q.state = 'Granted'
       AND z.verdict = 'Unreadable' AND y.ticket = f.ticket
       AND y.request <> f.request AND q.recovery_epoch = ${claim.recoveryEpoch}
     ORDER BY q.permit LIMIT 1) h ON true
      WHERE f.tenant = ${claim.partition.tenant} AND f.project = ${claim.partition.project}
        AND f.request = ${claim.request}`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : finalizerViewOf(row, claim);
}

async function finalizerInvalidate(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<void> {
  await client.query(
    sql`UPDATE finalization_request SET state = 'Invalidated'
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND state IN ('Open', 'Registered')`,
  );
}

async function finalizerRecordHold(
  client: pg.PoolClient,
  record: FinalizationHoldRecord,
): Promise<FinalizationHeld> {
  const { claim } = record;
  const held = await client.query<HoldRow>(
    sql`SELECT result, hold_passes FROM record_finalization_hold(
      ${claim.partition.tenant},${claim.partition.project},${claim.request},
      ${record.kind ?? null},${claim.owner},${claim.claimGeneration},
      ${claim.requestGeneration},${claim.recoveryEpoch},
      ${record.refused === undefined ? null : [...record.refused.paths]}::text[],
      ${record.refused?.truncated ?? null}::boolean,
      ${record.failedChecks === undefined ? null : [...record.failedChecks.names]}::text[],
      ${record.failedChecks?.truncated ?? null}::boolean)`,
  );
  const row = held.rows[0];
  if (row === undefined)
    throw new Error("postgres finalizer: the hold door returned no verdict");
  if (row.result === "UnknownRequest") return { held: "UnknownRequest" };
  if (row.result === "BindingMismatch") return { held: "BindingMismatch" };
  if (row.result === "Recorded" && row.hold_passes !== null)
    return { held: "Recorded", passes: row.hold_passes };
  throw new Error(
    `postgres finalizer: ${String(row.result)} is not a verdict this door returns`,
  );
}

function finalizerSubmissionOf(row: SubmissionRow): FinalizationSubmitted {
  if (row.result === "Submitted" || row.result === "AlreadySubmitted") {
    if (row.operation === null) {
      throw new Error(
        `postgres finalizer: the door said ${row.result} and named no operation`,
      );
    }
    return row.result === "Submitted"
      ? { submitted: "Submitted", operation: row.operation }
      : { submitted: "AlreadySubmitted", operation: row.operation };
  }
  if (row.result === "UnknownRequest") return { submitted: "UnknownRequest" };
  if (row.result === "NotAdmitted") return { submitted: "NotAdmitted" };
  if (row.result === "BindingMismatch") return { submitted: "BindingMismatch" };
  throw new Error(
    `postgres finalizer: ${row.result} is not a verdict this door returns`,
  );
}

function finalizerFailureKindOf(
  conclusion: FinalizationConclusion,
): string | null {
  switch (conclusion.outcome) {
    case "FinalizationSucceeded":
      return null;
    case "FinalizationNeedsWork":
      return conclusion.kind;
    case "FinalizationResultUnavailable":
      return conclusion.kind;
    default:
      return assertNever(conclusion);
  }
}

async function finalizerSubmitResult(
  client: pg.PoolClient,
  offer: FinalizationOffer,
): Promise<FinalizationSubmitted> {
  const { claim, conclusion } = offer;
  const failure = finalizerFailureKindOf(conclusion);
  const operation = `finalization-${randomUUID()}`;
  const submitted = await client.query<SubmissionRow>(
    sql`SELECT result, operation FROM submit_finalization_result(
      ${claim.partition.tenant},${claim.partition.project},${claim.request},
      ${offer.attempt ?? null},${conclusion.outcome},${failure},
      ${claim.requestGeneration},${claim.recoveryEpoch},${operation},
      ${finalizerRole})`,
  );
  const row = submitted.rows[0];
  if (row === undefined) {
    throw new Error(
      "postgres finalizer: the finalization door returned no verdict at all",
    );
  }
  const verdict = finalizerSubmissionOf(row);
  if (verdict.submitted === "NotAdmitted")
    await finalizerInvalidate(client, claim);
  return verdict;
}

function postgresFinalizerPreparation(
  pool: pg.Pool,
): FinalizerPreparationStore {
  return {
    handoffGathering: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerPreparationGathering(client, claim),
      ),
    recordAttempt: (record) =>
      postgresTransaction(pool, (client) =>
        finalizerPreparationRecord(client, record),
      ),
  };
}

function postgresFinalizerProposals(pool: pg.Pool): FinalizerProposalStore {
  return {
    changeProposal: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalRead(client, claim),
      ),
    ticketChangeProposal: (claim, place) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalTicket(client, claim, place),
      ),
    ticketQueueChecksFailures: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalQueueChecksFailures(client, claim),
      ),
    adoptChangeProposal: (record, evidence) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalAdoption(client, record, evidence),
      ),
    markChangeProposalAttempt: (record) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalAttempt(client, record),
      ),
    refuseChangeProposalAttempt: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalRefuse(client, claim),
      ),
    declineChangeProposalAttempt: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalDecline(client, claim),
      ),
    recordChangeProposal: (record) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalRecord(client, record),
      ),
    markChangeProposalMergeAttempt: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalMergeAttempt(client, claim),
      ),
    refuseChangeProposalMergeAttempt: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalMergeRefuse(client, claim),
      ),
    declineChangeProposalMergeAttempt: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalMergeDecline(client, claim),
      ),
    waitChangeProposalMergeAttempt: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalMergeWait(client, claim),
      ),
    recordChangeProposalMerge: (record) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalMergeRecord(client, record),
      ),
    markChangeProposalUpdate: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalUpdateMark(client, claim),
      ),
    recordChangeProposalUpdate: (claim, write) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalUpdateRecord(client, claim, write),
      ),
    adoptChangeProposalHead: (claim, head) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalAdopt(client, claim, head),
      ),
    ...postgresFinalizerProposalQueue(pool),
    ...postgresFinalizerProposalAnswers(pool),
  };
}

function postgresFinalizerProposalAnswers(
  pool: pg.Pool,
): Pick<FinalizerProposalStore, "recordChangeProposalAnswer"> {
  return {
    recordChangeProposalAnswer: (claim, act, answer) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalAnswerRecord(client, claim, act, answer),
      ),
  };
}

function postgresFinalizerProposalQueue(
  pool: pg.Pool,
): Pick<
  FinalizerProposalStore,
  | "markChangeProposalQueueUnread"
  | "recordChangeProposalQueue"
  | "markChangeProposalEnqueue"
  | "recordChangeProposalEnqueue"
> {
  return {
    markChangeProposalQueueUnread: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalQueueUnread(client, claim),
      ),
    recordChangeProposalQueue: (claim, standing) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalQueueRecord(client, claim, standing),
      ),
    markChangeProposalEnqueue: (claim, requeuedAfterMs) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalEnqueueMark(client, claim, requeuedAfterMs),
      ),
    recordChangeProposalEnqueue: (claim, write) =>
      postgresTransaction(pool, (client) =>
        finalizerChangeProposalEnqueueRecord(client, claim, write),
      ),
  };
}

function postgresFinalizerClaims(
  pool: pg.Pool,
): Pick<
  FinalizerStore,
  | "claimRequests"
  | "claimUnattempted"
  | "extendClaim"
  | "settleClaim"
  | "releaseClaim"
> {
  return {
    claimRequests: (owner, epoch, requestsMax, leaseSecs) =>
      postgresTransaction(pool, (client) =>
        finalizerClaimRequests(client, owner, epoch, requestsMax, leaseSecs),
      ),
    claimUnattempted: (owner, epoch, partition, ticket, leaseSecs) =>
      postgresTransaction(pool, (client) =>
        finalizerClaimUnattempted(
          client,
          owner,
          epoch,
          partition,
          ticket,
          leaseSecs,
        ),
      ),
    extendClaim: (claim, leaseSecs) =>
      postgresTransaction(pool, (client) =>
        finalizerExtendClaim(client, claim, leaseSecs),
      ),
    settleClaim: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerSettleClaim(client, claim),
      ),
    releaseClaim: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerReleaseClaim(client, claim),
      ),
  };
}

export function postgresFinalizer(
  pool: pg.Pool,
): FinalizerStore & FinalizerPreparationStore & FinalizerProposalStore {
  return {
    ...postgresFinalizerPreparation(pool),
    ...postgresFinalizerProposals(pool),
    ...postgresFinalizerClaims(pool),
    durableView: (claim) =>
      postgresTransaction(pool, (client) =>
        finalizerDurableView(client, claim),
      ),
    grantPermit: (request) =>
      postgresTransaction(pool, (client) =>
        finalizerPermitGrant(client, request),
      ),
    recordReconciliation: (record) =>
      postgresTransaction(pool, (client) =>
        finalizerPermitReconcile(client, record),
      ),
    heldPermits: (epoch, permitsMax) => {
      finalizerBounded(permitsMax, "permitsMax");
      return postgresTransaction(pool, (client) =>
        finalizerPermitHolds(client, epoch, permitsMax),
      );
    },
    recordHold: (record) =>
      postgresTransaction(pool, (client) =>
        finalizerRecordHold(client, record),
      ),
    submitResult: (offer) =>
      postgresTransaction(pool, (client) =>
        finalizerSubmitResult(client, offer),
      ),
    reclaimLapsed: (epoch, requestsMax) =>
      postgresTransaction(pool, (client) =>
        finalizerReclaim(client, finalizerCondemnedLapsed, epoch, requestsMax),
      ),
    reclaimStaleEpoch: (epoch, requestsMax) =>
      postgresTransaction(pool, (client) =>
        finalizerReclaim(
          client,
          (held, bound) => finalizerCondemnedStaleEpoch(held, epoch, bound),
          epoch,
          requestsMax,
        ),
      ),
  };
}
