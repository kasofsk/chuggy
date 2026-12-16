import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";
import { z } from "zod";

import { assertNever } from "../../domain/assertNever.ts";
import { textCodePointsCount } from "../../contract/http.ts";
import {
  allChangeProposalContradictions,
  allChangeProposalCreationsStored,
  allChangeProposalMergeabilities,
  allChangeProposalMergeAnswers,
  allChangeProposalMergeReconciliationsStored,
  allChangeProposalQueueRemovalKinds,
  allChangeProposalReconciliationsStored,
  allChangeProposalStatuses,
  allChangeProposalUnmergeableSettled,
  asChangeProposalRequestIdentity,
  asForgeBindingId,
  asProposalDisplayUrl,
  asProposalMarker,
  asProposalMergeState,
  asProposalNumber,
  asProposalQueueInstant,
  asProposalQueueWord,
  asProposalRemoteIdentity,
  proposalEvidenceCharsMax,
  type ChangeProposalContradiction,
  type ChangeProposalCreationAnswer,
  type ChangeProposalCreationStored,
  type ChangeProposalEvidence,
  type ChangeProposalIdentity,
  type ChangeProposalMergeAnswer,
  type ChangeProposalMergeConcluded,
  type ChangeProposalMergeReconciliationAnswer,
  type ChangeProposalMergeReconciliationStored,
  type ChangeProposalMerging,
  type ChangeProposalQueueing,
  type ChangeProposalQueueStanding,
  type ChangeProposalReconciliationAnswer,
  type ChangeProposalReconciliationStored,
  type ChangeProposalRequest,
  type ChangeProposalUpdating,
  type OpenedChangeProposalPublication,
  type ProposalQueueInstant,
} from "../../interpreter/changeProposal.ts";
import type {
  ChangeProposalAnswer,
  ChangeProposalAnsweredAct,
  ChangeProposalAsked,
  ChangeProposalEnqueueWrite,
  ChangeProposalUpdateWrite,
  ChangeProposalMergeResult,
  ChangeProposalRecord,
  ChangeProposalResult,
  ChangeProposalWritten,
  FinalizationQueueChecksFailures,
  StoredChangeProposal,
} from "../../interpreter/finalizationProposal.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type FinalizationClaim,
  type GitObjectId,
} from "../../interpreter/finalizer.ts";
import { projectRowCounter } from "./rows.ts";
import { finalizerRowValue } from "./finalizerRows.ts";
import { postgresOwnershipEpoch } from "./ownership.ts";

interface ChangeProposalRow {
  readonly proposal_request: string;
  readonly head_ref: string;
  readonly head_commit: string;
  readonly base_ref: string;
  readonly base_commit: string;
  readonly title: string;
  readonly body: string;
  readonly creation: string | null;
  readonly creation_contradiction: string | null;
  readonly creation_evidence: unknown;
  readonly reconciliation: string | null;
  readonly reconciliation_contradiction: string | null;
  readonly reconciliation_evidence: unknown;
  readonly attempts: string;
  readonly refusals: string;
  readonly declines: string;
  readonly reconciliations: string;
  readonly merge: string | null;
  readonly merge_reason: string | null;
  readonly merge_commit: string | null;
  readonly merge_reading: string | null;
  readonly merge_reading_contradiction: string | null;
  readonly merge_reading_evidence: unknown;
  readonly merge_attempts: string;
  readonly merge_refusals: string;
  readonly merge_declines: string;
  readonly merge_readings: string;
  readonly merge_heard_secs: string | null;
  readonly merge_head: string | null;
  readonly merge_updates: string;
  readonly merge_update_declines: string;
  readonly merge_update_unread: boolean;
  readonly update_turn: boolean;
  readonly merge_queue_standing: unknown;
  readonly merge_queue_unread: boolean;
  readonly merge_queue_refused: boolean;
  readonly merge_queue_entered: boolean;
  readonly merge_queue_requeued_after_ms: string | null;
}

interface ChangeProposalResultColumns {
  readonly kind: string;
  readonly contradiction: string | null;
  readonly evidence: string | null;
}

const changeProposalStoredRef = z.object({
  ref: z.string(),
  commit: z.string(),
});

const changeProposalStoredEvidenceSchema = z.object({
  identity: z.object({
    forge: z.string(),
    remote: z.string(),
    number: z.number().optional(),
  }),
  repository: z.string(),
  marker: z.string(),
  head: changeProposalStoredRef,
  base: changeProposalStoredRef,
  title: z.string(),
  body: z.string(),
  status: z.string(),
  mergeability: z.string().optional(),
  mergeState: z.string().optional(),
  mergeCommit: z.string().optional(),
  url: z.string().optional(),
});

function changeProposalEvidenceOf(
  stored: unknown,
  what: string,
): ChangeProposalEvidence {
  const parsed = changeProposalStoredEvidenceSchema.safeParse(stored);
  if (!parsed.success) {
    throw new Error(`finalizer row: ${what} carries no evidence to compare`);
  }
  const value = parsed.data;
  return {
    identity: {
      forge: asForgeBindingId(value.identity.forge),
      remote: asProposalRemoteIdentity(value.identity.remote),
      ...(value.identity.number === undefined
        ? {}
        : { number: asProposalNumber(value.identity.number) }),
    },
    repository: asRepositoryId(value.repository),
    marker: asProposalMarker(value.marker),
    head: {
      ref: asGitRefName(value.head.ref),
      commit: asGitObjectId(value.head.commit),
    },
    base: {
      ref: asGitRefName(value.base.ref),
      commit: asGitObjectId(value.base.commit),
    },
    title: value.title,
    body: value.body,
    status: finalizerRowValue(
      allChangeProposalStatuses,
      value.status,
      "change proposal status",
    ),
    ...(value.mergeability === undefined
      ? {}
      : {
          mergeability: finalizerRowValue(
            allChangeProposalMergeabilities,
            value.mergeability,
            "change proposal mergeability",
          ),
        }),
    ...(value.mergeState === undefined
      ? {}
      : { mergeState: asProposalMergeState(value.mergeState) }),
    ...(value.mergeCommit === undefined
      ? {}
      : { mergeCommit: asGitObjectId(value.mergeCommit) }),
    ...(value.url === undefined
      ? {}
      : { url: asProposalDisplayUrl(value.url) }),
  };
}

function changeProposalContradictionOf(
  stored: string | null,
  what: string,
): ChangeProposalContradiction {
  if (stored === null) {
    throw new Error(`finalizer row: ${what} names no contradiction`);
  }
  return finalizerRowValue(
    allChangeProposalContradictions,
    stored,
    "change proposal contradiction",
  );
}

function changeProposalCreatedOf(
  row: ChangeProposalRow & { readonly creation: string },
): ChangeProposalCreationStored {
  const created = finalizerRowValue(
    allChangeProposalCreationsStored,
    row.creation,
    "change proposal creation",
  );
  switch (created) {
    case "Created":
    case "AlreadyExists":
    case "Adopted":
      return {
        created,
        evidence: changeProposalEvidenceOf(row.creation_evidence, created),
      };
    case "Contradictory":
      return {
        created,
        contradiction: changeProposalContradictionOf(
          row.creation_contradiction,
          created,
        ),
        evidence: changeProposalEvidenceOf(row.creation_evidence, created),
      };
    case "Unstorable":
      return { created };
    default:
      return assertNever(created);
  }
}

function changeProposalReconciledOf(
  row: ChangeProposalRow & { readonly reconciliation: string },
): ChangeProposalReconciliationStored {
  const reconciled = finalizerRowValue(
    allChangeProposalReconciliationsStored,
    row.reconciliation,
    "change proposal reconciliation",
  );
  switch (reconciled) {
    case "Accepted":
      return {
        reconciled,
        evidence: changeProposalEvidenceOf(
          row.reconciliation_evidence,
          reconciled,
        ),
      };
    case "Contradictory":
      return {
        reconciled,
        contradiction: changeProposalContradictionOf(
          row.reconciliation_contradiction,
          reconciled,
        ),
        evidence: changeProposalEvidenceOf(
          row.reconciliation_evidence,
          reconciled,
        ),
      };
    case "Absent":
    case "Unstorable":
      return { reconciled };
    default:
      return assertNever(reconciled);
  }
}

function changeProposalMergedOf(
  row: ChangeProposalRow,
  merged: ChangeProposalMergeConcluded["merged"],
): ChangeProposalMergeConcluded {
  switch (merged) {
    case "Merged": {
      if (row.merge_commit === null) {
        throw new Error("finalizer row: a merge names no commit it left");
      }
      return { merged, mergeCommit: asGitObjectId(row.merge_commit) };
    }
    case "NotMergeable": {
      if (row.merge_reason === null) {
        throw new Error("finalizer row: a refused merge names no reason");
      }
      return {
        merged,
        reason: finalizerRowValue(
          allChangeProposalUnmergeableSettled,
          row.merge_reason,
          "change proposal merge reason",
        ),
      };
    }
    default:
      return assertNever(merged);
  }
}

function changeProposalMergeReadOf(
  row: ChangeProposalRow & { readonly merge_reading: string },
): ChangeProposalMergeReconciliationStored {
  const reconciled = finalizerRowValue(
    allChangeProposalMergeReconciliationsStored,
    row.merge_reading,
    "change proposal merge reading",
  );
  switch (reconciled) {
    case "Accepted":
    case "Unmerged":
      return {
        reconciled,
        evidence: changeProposalEvidenceOf(
          row.merge_reading_evidence,
          reconciled,
        ),
      };
    case "Contradictory":
      return {
        reconciled,
        contradiction: changeProposalContradictionOf(
          row.merge_reading_contradiction,
          reconciled,
        ),
        evidence: changeProposalEvidenceOf(
          row.merge_reading_evidence,
          reconciled,
        ),
      };
    case "Absent":
    case "Unstorable":
      return { reconciled };
    default:
      return assertNever(reconciled);
  }
}

function changeProposalMergeReadingOf(
  row: ChangeProposalRow,
): ChangeProposalMergeReconciliationStored | undefined {
  const reading = row.merge_reading;
  return reading === null
    ? undefined
    : changeProposalMergeReadOf({ ...row, merge_reading: reading });
}

function changeProposalMergeHeardAgeOf(row: ChangeProposalRow): number {
  if (row.merge_heard_secs === null) {
    throw new Error("finalizer row: a waiting merge was never heard about");
  }
  const age = Number(row.merge_heard_secs);
  if (!Number.isSafeInteger(age)) {
    throw new Error("finalizer row: a waiting merge's age is not a count");
  }
  return age;
}

function mergingAnsweredOf(
  row: ChangeProposalRow & { readonly merge: string },
): ChangeProposalMerging {
  const merged = finalizerRowValue(
    allChangeProposalMergeAnswers,
    row.merge,
    "change proposal merge",
  );
  return merged === "HeadMoved"
    ? {
        merging: "Moved",
        reading: changeProposalMergeReadingOf(row),
        heardAgeSecs: changeProposalMergeHeardAgeOf(row),
      }
    : { merging: "Answered", merge: changeProposalMergedOf(row, merged) };
}

function mergingOf(row: ChangeProposalRow): ChangeProposalMerging {
  const merge = row.merge;
  if (merge !== null) return mergingAnsweredOf({ ...row, merge });
  const attempts = projectRowCounter(
    row.merge_attempts,
    "change proposal merge attempts",
  );
  if (attempts === 0) return { merging: "Unasked" };
  const refusals = projectRowCounter(
    row.merge_refusals,
    "change proposal merge refusals",
  );
  const declines = projectRowCounter(
    row.merge_declines,
    "change proposal merge declines",
  );
  const merges = attempts - declines;
  const reading = changeProposalMergeReadingOf(row);
  if (attempts === refusals + declines)
    return reading === undefined
      ? { merging: "Idle", merges }
      : {
          merging: "Waiting",
          merges,
          reading,
          heardAgeSecs: changeProposalMergeHeardAgeOf(row),
        };
  if (attempts !== refusals + declines + 1) {
    throw new Error(
      "finalizer row: a change proposal counts more merges in flight than one",
    );
  }
  return {
    merging: "Unanswered",
    merges,
    readings: projectRowCounter(
      row.merge_readings,
      "change proposal merge readings",
    ),
    reading,
  };
}

function changeProposalAskedOf(row: ChangeProposalRow): ChangeProposalAsked {
  return {
    request: asChangeProposalRequestIdentity(row.proposal_request),
    head: {
      ref: asGitRefName(row.head_ref),
      commit: asGitObjectId(row.head_commit),
    },
    base: {
      ref: asGitRefName(row.base_ref),
      commit: asGitObjectId(row.base_commit),
    },
    title: row.title,
    body: row.body,
  };
}

function changeProposalReadingOf(
  row: ChangeProposalRow,
): ChangeProposalReconciliationStored | undefined {
  const reconciliation = row.reconciliation;
  return reconciliation === null
    ? undefined
    : changeProposalReconciledOf({ ...row, reconciliation });
}

function publicationOf(
  row: ChangeProposalRow,
): OpenedChangeProposalPublication {
  const creation = row.creation;
  if (creation !== null)
    return {
      publication: "Answered",
      creation: changeProposalCreatedOf({ ...row, creation }),
    };
  const attempts = projectRowCounter(row.attempts, "change proposal attempts");
  const refusals = projectRowCounter(row.refusals, "change proposal refusals");
  const declines = projectRowCounter(row.declines, "change proposal declines");
  const creations = attempts - declines;
  if (attempts === refusals + declines)
    return { publication: "Idle", creations };
  if (attempts !== refusals + declines + 1) {
    throw new Error(
      "finalizer row: a change proposal counts more creates in flight than one",
    );
  }
  return {
    publication: "Unanswered",
    creations,
    reconciliations: projectRowCounter(
      row.reconciliations,
      "change proposal reconciliations",
    ),
    reading: changeProposalReadingOf(row),
  };
}

function changeProposalUpdatingOf(
  row: ChangeProposalRow,
): ChangeProposalUpdating {
  const updates = projectRowCounter(
    row.merge_updates,
    "change proposal updates",
  );
  const declines = projectRowCounter(
    row.merge_update_declines,
    "change proposal update declines",
  );
  return {
    updates: updates - declines,
    unread: row.merge_update_unread,
    turn: row.update_turn,
  };
}

const changeProposalStoredStandingSchema = z.object({
  enabled: z.boolean(),
  open: z.boolean(),
  queued: z.boolean(),
  head: z.string(),
  entry: z.string().optional(),
  enqueuedAtMs: z.number().optional(),
  removal: z
    .object({
      atMs: z.number(),
      kind: z.string(),
      reason: z.string(),
      actor: z.string().optional(),
      groupCommit: z.string().optional(),
    })
    .optional(),
});

function changeProposalStandingOf(
  stored: unknown,
): ChangeProposalQueueStanding {
  const parsed = changeProposalStoredStandingSchema.safeParse(stored);
  if (!parsed.success) {
    throw new Error(
      "finalizer row: a standing read is not one this code wrote",
    );
  }
  const { removal, entry, enqueuedAtMs, ...value } = parsed.data;
  return {
    enabled: value.enabled,
    open: value.open,
    queued: value.queued,
    head: asGitObjectId(value.head),
    ...(entry === undefined ? {} : { entry: asProposalQueueWord(entry) }),
    ...(enqueuedAtMs === undefined
      ? {}
      : { enqueuedAtMs: asProposalQueueInstant(enqueuedAtMs) }),
    ...(removal === undefined
      ? {}
      : {
          removal: {
            atMs: asProposalQueueInstant(removal.atMs),
            kind: finalizerRowValue(
              allChangeProposalQueueRemovalKinds,
              removal.kind,
              "change proposal queue removal",
            ),
            reason: asProposalQueueWord(removal.reason),
            ...(removal.actor === undefined
              ? {}
              : { actor: asProposalQueueWord(removal.actor) }),
            ...(removal.groupCommit === undefined
              ? {}
              : { groupCommit: asGitObjectId(removal.groupCommit) }),
          },
        }),
  };
}

function changeProposalQueueingOf(
  row: ChangeProposalRow,
): ChangeProposalQueueing {
  const standing =
    row.merge_queue_standing === null
      ? undefined
      : changeProposalStandingOf(row.merge_queue_standing);
  return {
    unread: row.merge_queue_unread,
    refused: row.merge_queue_refused,
    entered: row.merge_queue_entered,
    ...(standing === undefined
      ? {}
      : { standing, heardAgeSecs: changeProposalMergeHeardAgeOf(row) }),
    ...(row.merge_queue_requeued_after_ms === null
      ? {}
      : {
          requeuedAfterMs: asProposalQueueInstant(
            projectRowCounter(
              row.merge_queue_requeued_after_ms,
              "change proposal requeued after",
            ),
          ),
        }),
  };
}

export async function finalizerChangeProposalRead(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<StoredChangeProposal | undefined> {
  const found = await client.query<ChangeProposalRow>(
    sql`SELECT proposal_request, head_ref, head_commit, base_ref, base_commit,
            title, body,
            creation, creation_contradiction, creation_evidence,
            reconciliation, reconciliation_contradiction, reconciliation_evidence,
            attempts::text AS attempts, refusals::text AS refusals,
            declines::text AS declines,
            reconciliations::text AS reconciliations,
            merge, merge_reason, merge_commit,
            merge_reading, merge_reading_contradiction, merge_reading_evidence,
            merge_attempts::text AS merge_attempts,
            merge_refusals::text AS merge_refusals,
            merge_declines::text AS merge_declines,
            merge_readings::text AS merge_readings,
            CASE WHEN merge_heard_at IS NOT NULL
                 THEN floor(extract(epoch FROM (now() - merge_heard_at)))
                        ::bigint::text END AS merge_heard_secs,
            merge_head,
            merge_updates::text AS merge_updates,
            merge_update_declines::text AS merge_update_declines,
            merge_update_unread,
            merge_queue_standing, merge_queue_unread, merge_queue_refused,
            merge_queue_entered,
            merge_queue_requeued_after_ms::text AS merge_queue_requeued_after_ms,
            NOT EXISTS (
              SELECT 1 FROM finalization_change_proposal s
                JOIN finalization_request f
                  ON f.tenant = s.tenant AND f.project = s.project
                 AND f.request = s.request
               WHERE s.base_ref = c.base_ref
                 AND s.merge_reading_evidence->>'repository'
                     = c.merge_reading_evidence->>'repository'
                 AND (s.tenant, s.project, s.request)
                     <> (c.tenant, c.project, c.request)
                 AND f.state IN ('Open', 'Registered')
                 AND s.merge IS NULL
                 AND (s.merge_update_unread
                      OR (s.merge_reading = 'Unmerged'
                          AND s.merge_reading_evidence->>'mergeability' = 'Behind'
                          AND (s.opened_at, s.tenant, s.project, s.request)
                              < (c.opened_at, c.tenant, c.project, c.request)))
            ) AS update_turn
       FROM finalization_change_proposal c
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  return {
    asked: changeProposalAskedOf(row),
    publication: publicationOf(row),
    merging: mergingOf(row),
    ...(row.merge_head === null
      ? {}
      : { adopted: asGitObjectId(row.merge_head) }),
    updating: changeProposalUpdatingOf(row),
    queueing: changeProposalQueueingOf(row),
  };
}

async function finalizerChangeProposalClaimStands(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<boolean> {
  if ((await postgresOwnershipEpoch(client)) !== claim.recoveryEpoch)
    return false;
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

const changeProposalStoredIdentitySchema =
  changeProposalStoredEvidenceSchema.shape.identity;

export async function finalizerChangeProposalTicket(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  place: Pick<ChangeProposalRequest, "head" | "base">,
): Promise<ChangeProposalIdentity | undefined> {
  const found = await client.query<{ identity: unknown }>(
    sql`SELECT coalesce(
              CASE WHEN c.creation IN ('Created', 'AlreadyExists', 'Adopted')
                   THEN c.creation_evidence END,
              CASE WHEN c.reconciliation = 'Accepted'
                   THEN c.reconciliation_evidence END)->'identity' AS identity
         FROM finalization_change_proposal c
         JOIN finalization_request f
           ON f.tenant = c.tenant AND f.project = c.project
          AND f.request = c.request
        WHERE c.tenant = ${claim.partition.tenant} AND c.project = ${claim.partition.project}
          AND f.ticket = ${claim.ticket}
          AND c.request <> ${claim.request}
          AND c.head_ref = ${place.head.ref} AND c.base_ref = ${place.base.ref}
          AND (c.creation IN ('Created', 'AlreadyExists', 'Adopted')
               OR c.reconciliation = 'Accepted')
        ORDER BY c.opened_at DESC, c.request DESC
        LIMIT 1`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  const parsed = changeProposalStoredIdentitySchema.safeParse(row.identity);
  if (!parsed.success) {
    throw new Error("finalizer row: a proved proposal carries no identity");
  }
  const identity = parsed.data;
  return {
    forge: asForgeBindingId(identity.forge),
    remote: asProposalRemoteIdentity(identity.remote),
    ...(identity.number === undefined
      ? {}
      : { number: asProposalNumber(identity.number) }),
  };
}

export async function finalizerChangeProposalQueueChecksFailures(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<FinalizationQueueChecksFailures> {
  const { tenant, project } = claim.partition;
  const found = await client.query<{ sendbacks: string; rechecked: boolean }>(
    sql`SELECT (SELECT count(*)
                  FROM finalization_attempt a
                 WHERE a.tenant = ${tenant} AND a.project = ${project}
                   AND a.ticket = ${claim.ticket}
                   AND a.failure_kind = 'QueueChecksFailed'
                   AND a.recheck_commit IS NULL) AS sendbacks,
               COALESCE((SELECT a.recheck_commit IS NOT NULL
                                AND f.work_cycle + 1 = r.work_cycle
                           FROM finalization_attempt a
                           JOIN finalization_request f
                             ON f.tenant = a.tenant AND f.project = a.project
                            AND f.request = a.request
                          WHERE a.tenant = ${tenant} AND a.project = ${project}
                            AND a.ticket = ${claim.ticket}
                            AND a.failure_kind = 'QueueChecksFailed'
                          ORDER BY f.work_cycle DESC, a.prepared_at DESC, a.attempt DESC
                          LIMIT 1), false) AS rechecked
          FROM finalization_request r
         WHERE r.tenant = ${tenant} AND r.project = ${project}
           AND r.request = ${claim.request}`,
  );
  const row = found.rows[0];
  if (row === undefined)
    throw new Error("finalizer row: a claimed request was not found");
  return {
    sendbacks: projectRowCounter(row.sendbacks, "ticket queue sendbacks"),
    rechecked: row.rechecked,
  };
}

export async function finalizerChangeProposalAdoption(
  client: pg.PoolClient,
  record: ChangeProposalRecord,
  evidence: ChangeProposalEvidence,
): Promise<ChangeProposalWritten> {
  const { claim, request } = record;
  const document = changeProposalStoredEvidence(evidence);
  if (document === undefined) return { wrote: "Nothing" };
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const started = await client.query(
    sql`INSERT INTO finalization_change_proposal
       (tenant, project, request, permit, proposal_request,
        head_ref, head_commit, base_ref, base_commit, title, body)
     VALUES (${claim.partition.tenant},${claim.partition.project},${claim.request},
             ${record.permit},${request.request},
             ${request.head.ref},${request.head.commit},
             ${request.base.ref},${request.base.commit},
             ${request.title},${request.body})
     ON CONFLICT (tenant, project, request) DO NOTHING`,
  );
  if (started.rowCount !== 1) return { wrote: "Nothing" };
  const adopted = await client.query(
    sql`UPDATE finalization_change_proposal
        SET creation = 'Adopted', creation_evidence = ${document}::jsonb
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND creation IS NULL AND attempts = 0`,
  );
  if (adopted.rowCount !== 1)
    throw new Error(
      "postgres finalizer: the row just started took no adoption",
    );
  return { wrote: "Row" };
}

export async function finalizerChangeProposalAttempt(
  client: pg.PoolClient,
  record: ChangeProposalRecord,
): Promise<ChangeProposalWritten> {
  const { claim, request } = record;
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const marked = await client.query(
    sql`INSERT INTO finalization_change_proposal
       (tenant, project, request, permit, proposal_request,
        head_ref, head_commit, base_ref, base_commit, title, body, attempts)
     VALUES (${claim.partition.tenant},${claim.partition.project},${claim.request},
             ${record.permit},${request.request},
             ${request.head.ref},${request.head.commit},
             ${request.base.ref},${request.base.commit},
             ${request.title},${request.body},1)
     ON CONFLICT (tenant, project, request) DO UPDATE
        SET attempts = finalization_change_proposal.attempts + 1
      WHERE finalization_change_proposal.creation IS NULL
        AND finalization_change_proposal.attempts
            = finalization_change_proposal.refusals
              + finalization_change_proposal.declines`,
  );
  return marked.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

async function finalizerChangeProposalReleased(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  released: "Refused" | "Declined",
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET refusals = refusals + ${released === "Refused" ? 1 : 0},
            declines = declines + ${released === "Declined" ? 1 : 0},
            reconciliation = NULL,
            reconciliation_contradiction = NULL,
            reconciliation_evidence = NULL
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND creation IS NULL AND attempts = refusals + declines + 1`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export function finalizerChangeProposalRefuse(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  return finalizerChangeProposalReleased(client, claim, "Refused");
}

export function finalizerChangeProposalDecline(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  return finalizerChangeProposalReleased(client, claim, "Declined");
}

function changeProposalStoredEvidence(
  evidence: ChangeProposalEvidence,
): string | undefined {
  let holdable = true;
  const document = JSON.stringify(evidence, (_key: string, value: unknown) => {
    if (
      typeof value === "string" &&
      (value.includes("\u0000") || !value.isWellFormed())
    ) {
      holdable = false;
    }
    return value;
  });
  return holdable && textCodePointsCount(document) <= proposalEvidenceCharsMax
    ? document
    : undefined;
}

function changeProposalEvidenceColumns(
  kind: string,
  contradiction: ChangeProposalContradiction | null,
  evidence: ChangeProposalEvidence,
): ChangeProposalResultColumns {
  const document = changeProposalStoredEvidence(evidence);
  return document === undefined
    ? { kind: "Unstorable", contradiction: null, evidence: null }
    : { kind, contradiction, evidence: document };
}

function changeProposalCreationColumns(
  created: ChangeProposalCreationAnswer,
): ChangeProposalResultColumns {
  return changeProposalEvidenceColumns(
    created.created,
    created.created === "Contradictory" ? created.contradiction : null,
    created.evidence,
  );
}

function changeProposalReconciliationColumns(
  reconciled: ChangeProposalReconciliationAnswer,
): ChangeProposalResultColumns {
  if (reconciled.reconciled === "Absent")
    return { kind: reconciled.reconciled, contradiction: null, evidence: null };
  return changeProposalEvidenceColumns(
    reconciled.reconciled,
    reconciled.reconciled === "Contradictory" ? reconciled.contradiction : null,
    reconciled.evidence,
  );
}

async function finalizerChangeProposalCreated(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  created: ChangeProposalCreationAnswer,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const columns = changeProposalCreationColumns(created);
  const recorded = await client.query(
    sql`UPDATE finalization_change_proposal
        SET creation = ${columns.kind},
            creation_contradiction = ${columns.contradiction},
            creation_evidence = ${columns.evidence}::jsonb
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND creation IS NULL AND attempts = refusals + declines + 1`,
  );
  return recorded.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

async function finalizerChangeProposalReconciled(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  reconciled: ChangeProposalReconciliationAnswer,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const columns = changeProposalReconciliationColumns(reconciled);
  const recorded = await client.query(
    sql`UPDATE finalization_change_proposal
        SET reconciliation = ${columns.kind},
            reconciliation_contradiction = ${columns.contradiction},
            reconciliation_evidence = ${columns.evidence}::jsonb,
            reconciliations = reconciliations + 1
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND creation IS NULL AND attempts = refusals + declines + 1`,
  );
  return recorded.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export function finalizerChangeProposalRecord(
  client: pg.PoolClient,
  record: ChangeProposalResult,
): Promise<ChangeProposalWritten> {
  return record.result.records === "Creation"
    ? finalizerChangeProposalCreated(
        client,
        record.claim,
        record.result.created,
      )
    : finalizerChangeProposalReconciled(
        client,
        record.claim,
        record.result.reconciled,
      );
}

export async function finalizerChangeProposalMergeAttempt(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const marked = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_attempts = merge_attempts + 1,
            forge_answers = forge_answers || jsonb_build_object('merge',
              jsonb_build_object('askedAt',
                to_char(now() AT TIME ZONE 'UTC',
                        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))),
            merge_reading = NULL,
            merge_reading_contradiction = NULL,
            merge_reading_evidence = NULL
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_attempts = merge_refusals + merge_declines
        AND (creation_evidence IS NOT NULL
             OR reconciliation_evidence IS NOT NULL)`,
  );
  return marked.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

async function finalizerChangeProposalMergeReleased(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  released: "Refused" | "Declined",
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_refusals = merge_refusals + ${released === "Refused" ? 1 : 0},
            merge_declines = merge_declines + ${released === "Declined" ? 1 : 0},
            merge_reading = NULL,
            merge_reading_contradiction = NULL,
            merge_reading_evidence = NULL
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_attempts = merge_refusals + merge_declines + 1`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export function finalizerChangeProposalMergeRefuse(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  return finalizerChangeProposalMergeReleased(client, claim, "Refused");
}

export function finalizerChangeProposalMergeDecline(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  return finalizerChangeProposalMergeReleased(client, claim, "Declined");
}

export async function finalizerChangeProposalMergeWait(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_refusals = merge_refusals + 1
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_attempts = merge_refusals + merge_declines + 1
        AND (merge_reading = 'Unmerged'
             OR merge_reading_contradiction = 'Closed')`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

async function finalizerChangeProposalMerged(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  merged: ChangeProposalMergeAnswer,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const recorded = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge = ${merged.merged},
            merge_reason = ${merged.merged === "NotMergeable" ? merged.reason : null},
            merge_commit = ${merged.merged === "Merged" ? merged.mergeCommit : null},
            merge_heard_at = now()
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_attempts = merge_refusals + merge_declines + 1`,
  );
  return recorded.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

function changeProposalMergeReadingColumns(
  reconciled: ChangeProposalMergeReconciliationAnswer,
): ChangeProposalResultColumns {
  if (reconciled.reconciled === "Absent")
    return { kind: reconciled.reconciled, contradiction: null, evidence: null };
  return changeProposalEvidenceColumns(
    reconciled.reconciled,
    reconciled.reconciled === "Contradictory" ? reconciled.contradiction : null,
    reconciled.evidence,
  );
}

async function finalizerChangeProposalMergeRead(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  reconciled: ChangeProposalMergeReconciliationAnswer,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const columns = changeProposalMergeReadingColumns(reconciled);
  const recorded = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_reading = ${columns.kind},
            merge_reading_contradiction = ${columns.contradiction},
            merge_reading_evidence = ${columns.evidence}::jsonb,
            merge_readings = merge_readings
              + CASE WHEN merge IS NULL
                      AND merge_attempts = merge_refusals + merge_declines + 1
                     THEN 1 ELSE 0 END,
            merge_update_unread = false,
            merge_heard_at = now()
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND ((merge IS NULL
              AND merge_attempts = merge_refusals + merge_declines + 1)
             OR (merge IS NULL
                 AND merge_attempts = merge_refusals + merge_declines
                 AND (merge_reading IS NOT NULL
                      OR merge_queue_standing IS NOT NULL))
             OR merge = 'HeadMoved')`,
  );
  return recorded.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export function finalizerChangeProposalMergeRecord(
  client: pg.PoolClient,
  record: ChangeProposalMergeResult,
): Promise<ChangeProposalWritten> {
  return record.result.records === "Merge"
    ? finalizerChangeProposalMerged(client, record.claim, record.result.merged)
    : finalizerChangeProposalMergeRead(
        client,
        record.claim,
        record.result.reconciled,
      );
}

export async function finalizerChangeProposalUpdateMark(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  await client.query<{ locked: string | null }>(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(
              coalesce(merge_reading_evidence->>'repository', '') || ' ' || base_ref,
              0))::text AS locked
         FROM finalization_change_proposal
        WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
          AND request = ${claim.request}`,
  );
  const marked = await client.query(
    sql`UPDATE finalization_change_proposal c
        SET merge_updates = merge_updates + 1,
            merge_update_unread = true,
            forge_answers = c.forge_answers || jsonb_build_object('updateBranch',
              jsonb_build_object('askedAt',
                to_char(now() AT TIME ZONE 'UTC',
                        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
      WHERE c.tenant = ${claim.partition.tenant} AND c.project = ${claim.partition.project}
        AND c.request = ${claim.request}
        AND c.merge IS NULL
        AND c.merge_attempts = c.merge_refusals + c.merge_declines
        AND c.merge_reading = 'Unmerged'
        AND NOT c.merge_update_unread
        AND NOT EXISTS (
          SELECT 1 FROM finalization_change_proposal s
            JOIN finalization_request f
              ON f.tenant = s.tenant AND f.project = s.project
             AND f.request = s.request
           WHERE s.base_ref = c.base_ref
             AND s.merge_reading_evidence->>'repository'
                 = c.merge_reading_evidence->>'repository'
             AND f.state IN ('Open', 'Registered')
             AND s.merge IS NULL
             AND s.merge_update_unread)`,
  );
  return marked.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export async function finalizerChangeProposalUpdateRecord(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  write: ChangeProposalUpdateWrite,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_update_unread = ${write === "Asked"},
            merge_update_declines = merge_update_declines
              + ${write === "Declined" ? 1 : 0},
            merge_heard_at = CASE WHEN ${write === "Declined"}
                                  THEN merge_heard_at ELSE now() END
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_update_unread`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

const changeProposalAnswerCharsMax = 2048;

function finalizerChangeProposalAnswerRecordDocument(
  answer: ChangeProposalAnswer,
): string {
  const reply = answer.reply;
  return JSON.stringify({
    outcome: answer.outcome,
    ...(reply === undefined
      ? {}
      : reply.reached === "Unreached"
        ? { failure: reply.failure }
        : {
            status: reply.status,
            ...(reply.message === undefined ? {} : { message: reply.message }),
            ...(reply.messageCut === true ? { messageCut: true } : {}),
          }),
  });
}

export async function finalizerChangeProposalAnswerRecord(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  act: ChangeProposalAnsweredAct,
  answer: ChangeProposalAnswer,
): Promise<ChangeProposalWritten> {
  const document = finalizerChangeProposalAnswerRecordDocument(answer);
  if (textCodePointsCount(document) > changeProposalAnswerCharsMax)
    return { wrote: "Nothing" };
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET forge_answers = forge_answers || jsonb_build_object(${act}::text,
              (forge_answers->${act}::text) || ${document}::jsonb
                || jsonb_build_object('answeredAt',
                     to_char(now() AT TIME ZONE 'UTC',
                             'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND forge_answers->${act}::text->>'askedAt' IS NOT NULL
        AND forge_answers->${act}::text->>'answeredAt' IS NULL`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export async function finalizerChangeProposalAdopt(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  head: GitObjectId,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_head = ${head},
            merge = NULL,
            merge_refusals = merge_refusals
              + CASE WHEN merge = 'HeadMoved' THEN 1 ELSE 0 END
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge_reading = 'Unmerged'
        AND merge_reading_evidence->'head'->>'commit' = ${head}
        AND merge_head IS DISTINCT FROM ${head}
        AND ((merge IS NULL
              AND merge_attempts = merge_refusals + merge_declines)
             OR merge = 'HeadMoved')`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export async function finalizerChangeProposalQueueUnread(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_queue_unread = true
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_attempts = merge_refusals + merge_declines + 1`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export async function finalizerChangeProposalQueueRecord(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  standing: ChangeProposalQueueStanding,
): Promise<ChangeProposalWritten> {
  const document = JSON.stringify(standing);
  if (textCodePointsCount(document) > proposalEvidenceCharsMax)
    return { wrote: "Nothing" };
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_queue_standing = ${document}::jsonb,
            merge_queue_unread = false,
            merge_queue_entered = merge_queue_entered
              OR (${standing.queued}
                  AND ${standing.head} = coalesce(merge_head, head_commit)),
            merge_declines = merge_declines
              + CASE WHEN ${standing.enabled}
                      AND merge_attempts = merge_refusals + merge_declines + 1
                     THEN 1 ELSE 0 END,
            merge_reading =
              CASE WHEN NOT ${standing.enabled}
                      AND merge_attempts = merge_refusals + merge_declines + 1
                   THEN merge_reading END,
            merge_reading_contradiction =
              CASE WHEN NOT ${standing.enabled}
                      AND merge_attempts = merge_refusals + merge_declines + 1
                   THEN merge_reading_contradiction END,
            merge_reading_evidence =
              CASE WHEN NOT ${standing.enabled}
                      AND merge_attempts = merge_refusals + merge_declines + 1
                   THEN merge_reading_evidence END,
            merge_heard_at = now()
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export async function finalizerChangeProposalEnqueueMark(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  requeuedAfterMs: ProposalQueueInstant | undefined,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_queue_unread = true,
            merge_queue_requeued_after_ms =
              coalesce(${requeuedAfterMs ?? null}::bigint,
                       merge_queue_requeued_after_ms)
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_attempts = merge_refusals + merge_declines
        AND merge_queue_standing IS NOT NULL
        AND NOT merge_queue_unread`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}

export async function finalizerChangeProposalEnqueueRecord(
  client: pg.PoolClient,
  claim: FinalizationClaim,
  write: ChangeProposalEnqueueWrite,
): Promise<ChangeProposalWritten> {
  if (!(await finalizerChangeProposalClaimStands(client, claim)))
    return { wrote: "Nothing" };
  const declined = write === "Declined";
  const wrote = await client.query(
    sql`UPDATE finalization_change_proposal
        SET merge_queue_entered = merge_queue_entered OR ${write === "Queued"},
            merge_queue_refused = CASE WHEN ${declined}
                                       THEN merge_queue_refused
                                       ELSE ${write === "Refused"} END,
            merge_queue_unread = ${!declined},
            merge_heard_at = CASE WHEN ${declined}
                                  THEN merge_heard_at ELSE now() END
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND merge IS NULL
        AND merge_queue_unread`,
  );
  return wrote.rowCount === 1 ? { wrote: "Row" } : { wrote: "Nothing" };
}
