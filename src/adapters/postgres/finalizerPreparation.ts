import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import type {
  AttemptRecord,
  AttemptRecorded,
  HandoffArtifact,
  HandoffGathering,
  HandoffSource,
  HandoffWork,
} from "../../interpreter/finalizerPreparation.ts";
import type { FinalizationClaim } from "../../interpreter/finalizer.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  candidateExecutionsMax,
  candidateFilesMax,
} from "../../interpreter/finalizer.ts";
import {
  asArtifactDigest,
  asArtifactPath,
  asResultManifestId,
} from "../../interpreter/resultManifest.ts";
import {
  asAttemptId,
  asExecutionId,
  type AttemptId,
} from "../../interpreter/schedulerIdentity.ts";
import { postgresInputBundleWrite } from "./inputBundle.ts";
import { postgresOwnershipEpoch } from "./ownership.ts";
import { projectRowCounter } from "./rows.ts";

interface WorkRow {
  readonly execution: string;
  readonly attempt: string | null;
  readonly spawn: string;
  readonly task: string;
  readonly manifest: string;
  readonly configuration_revision: string;
  readonly configuration_digest: string;
}

interface ArtifactRow {
  readonly execution: string;
  readonly attempt: string | null;
  readonly path: string;
  readonly digest: string;
  readonly bytes: string;
}

interface SourceRow {
  readonly execution: string;
  readonly attempt: string | null;
  readonly repository: string;
  readonly ref: string;
  readonly commit: string;
  readonly base: string;
  readonly expected_base: string;
}

async function preparationPassedWork(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<readonly WorkRow[]> {
  const { tenant, project } = claim.partition;
  const found = await client.query<WorkRow>(
    sql`WITH passed AS (
    SELECT e.tenant, e.project, e.execution, r.attempt, r.manifest,
           e.source_request, e.task,
           e.configuration_revision, e.configuration_digest
      FROM execution e
      JOIN execution_request_task t
        ON t.tenant = e.tenant AND t.project = e.project
           AND t.request = e.source_request AND t.task = e.task
      JOIN execution_result r
        ON r.tenant = e.tenant AND r.project = e.project
           AND r.execution = e.execution
      JOIN configuration_revision c
        ON c.tenant = e.tenant AND c.project = e.project
           AND c.revision = e.configuration_revision
           AND c.digest = e.configuration_digest
     WHERE e.tenant = ${tenant} AND e.project = ${project} AND e.ticket = ${claim.ticket}
       AND t.kind = 'Work' AND e.status = 'Terminal' AND e.outcome = 'Passed'
       AND r.verdict = 'Pass')
     SELECT execution, attempt, source_request AS spawn, task::text AS task,
            manifest, configuration_revision, configuration_digest
       FROM passed ORDER BY passed.task DESC LIMIT ${candidateExecutionsMax + 1}`,
  );
  return found.rows;
}

async function preparationPassedArtifacts(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<readonly ArtifactRow[]> {
  const { tenant, project } = claim.partition;
  const found = await client.query<ArtifactRow>(
    sql`WITH passed AS (
    SELECT e.tenant, e.project, e.execution, e.task, r.attempt, r.manifest
      FROM execution e
      JOIN execution_request_task t
        ON t.tenant = e.tenant AND t.project = e.project
           AND t.request = e.source_request AND t.task = e.task
      JOIN execution_result r
        ON r.tenant = e.tenant AND r.project = e.project
           AND r.execution = e.execution
      JOIN configuration_revision c
        ON c.tenant = e.tenant AND c.project = e.project
           AND c.revision = e.configuration_revision
           AND c.digest = e.configuration_digest
     WHERE e.tenant = ${tenant} AND e.project = ${project} AND e.ticket = ${claim.ticket}
       AND t.kind = 'Work' AND e.status = 'Terminal' AND e.outcome = 'Passed'
       AND r.verdict = 'Pass')
     SELECT p.execution, p.attempt, a.path, a.digest, a.bytes::text AS bytes
       FROM passed p
       JOIN execution_result_artifact a
         ON a.tenant = p.tenant AND a.project = p.project
            AND a.manifest = p.manifest
      WHERE a.role = 'Handoff' ORDER BY p.task DESC, a.path
      LIMIT ${candidateFilesMax + 1}`,
  );
  return found.rows;
}

async function preparationPassedSources(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<readonly SourceRow[]> {
  const { tenant, project } = claim.partition;
  const found = await client.query<SourceRow>(
    sql`SELECT e.execution, r.attempt, s.repository, s.ref, s.commit, s.base,
               s.expected_base
      FROM execution e
      JOIN execution_request_task t
        ON t.tenant = e.tenant AND t.project = e.project
           AND t.request = e.source_request AND t.task = e.task
      JOIN execution_result r
        ON r.tenant = e.tenant AND r.project = e.project
           AND r.execution = e.execution
      JOIN execution_result_source s
        ON s.tenant = r.tenant AND s.project = r.project
           AND s.manifest = r.manifest
     WHERE e.tenant = ${tenant} AND e.project = ${project} AND e.ticket = ${claim.ticket}
       AND t.kind = 'Work' AND e.status = 'Terminal' AND e.outcome = 'Passed'
       AND r.verdict = 'Pass'
     ORDER BY e.task DESC LIMIT ${candidateExecutionsMax + 1}`,
  );
  return found.rows;
}

function preparationWorkAttempt(attempt: string | null): AttemptId {
  if (attempt === null)
    throw new Error("finalizer preparation: a work result names no attempt");
  return asAttemptId(attempt);
}

export async function finalizerPreparationGathering(
  client: pg.PoolClient,
  claim: FinalizationClaim,
): Promise<HandoffGathering> {
  const work = await preparationPassedWork(client, claim);
  const artifacts = await preparationPassedArtifacts(client, claim);
  const sources = await preparationPassedSources(client, claim);
  return {
    work: work.map((row): HandoffWork => ({
      execution: asExecutionId(row.execution),
      attempt: preparationWorkAttempt(row.attempt),
      spawn: row.spawn,
      task: projectRowCounter(row.task, "execution task"),
      manifest: asResultManifestId(row.manifest),
      configuration: {
        revision: row.configuration_revision,
        digest: row.configuration_digest,
      },
    })),
    artifacts: artifacts.map((row): HandoffArtifact => ({
      execution: asExecutionId(row.execution),
      attempt: preparationWorkAttempt(row.attempt),
      path: asArtifactPath(row.path),
      digest: asArtifactDigest(row.digest),
      bytes: projectRowCounter(row.bytes, "artifact bytes"),
    })),
    sources: sources.map((row): HandoffSource => ({
      execution: asExecutionId(row.execution),
      attempt: preparationWorkAttempt(row.attempt),
      repository: asRepositoryId(row.repository),
      ref: asGitRefName(row.ref),
      commit: asGitObjectId(row.commit),
      base: asGitObjectId(row.base),
      expectedBase: asGitObjectId(row.expected_base),
    })),
  };
}

export async function finalizerPreparationRecord(
  client: pg.PoolClient,
  record: AttemptRecord,
): Promise<AttemptRecorded> {
  const { claim } = record;
  if ((await postgresOwnershipEpoch(client)) !== claim.recoveryEpoch) {
    return { recorded: "Fenced" };
  }
  const held = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM finalization_request
      WHERE tenant = ${claim.partition.tenant} AND project = ${claim.partition.project}
        AND request = ${claim.request}
        AND claim_owner = ${claim.owner} AND claim_generation = ${claim.claimGeneration}
        AND recovery_epoch = ${claim.recoveryEpoch}
        AND state IN ('Open', 'Registered')
      FOR UPDATE`,
  );
  if (held.rowCount !== 1) return { recorded: "Fenced" };
  await postgresInputBundleWrite(client, claim.partition, record.bundle);
  await client.query(
    sql`INSERT INTO finalization_attempt
       (tenant, project, attempt, request, ticket, repository, input_bundle,
        input_bundle_digest, target_ref,
        target_commit, target_base_ref, strategy, configuration_revision,
        configuration_digest, outcome, candidate_commit,
        failure_kind, conflict_manifest, conflict_manifest_digest,
        proposal_base_ref, proposal_base_commit, queue_group_commit,
        queue_failed_checks, queue_failed_checks_truncated,
        recheck_commit, recheck_reason, recheck_base_ref, restack_tickets,
        restack_commits, attempt_digest)
     VALUES (${claim.partition.tenant},${claim.partition.project},${record.attempt},
             ${claim.request},${claim.ticket},${record.repository},
             ${record.bundle.bundle},${record.bundle.digest},${record.target.ref},
             ${record.target.commit},${record.target.baseRef ?? null},${record.strategy},
             ${record.configuration.revision},${record.configuration.digest},
             ${record.outcome},
             ${record.candidate ?? null},${record.failureKind ?? null},
             ${record.conflictManifest ?? null},${record.conflictDigest ?? null},
             ${record.proposalBase?.ref ?? null},
             ${record.proposalBase?.commit ?? null},
             ${record.groupCommit ?? null},
             ${record.failedChecks === undefined ? null : [...record.failedChecks.names]}::text[],
             ${record.failedChecks?.truncated ?? null}::boolean,
             ${record.recheckCommit ?? null},
             ${record.recheckReason ?? null},
             ${record.recheckBaseRef ?? null},
             ${record.restackBeneath?.map((member) => member.ticket) ?? null}::bigint[],
             ${record.restackBeneath?.map((member) => member.commit) ?? null}::text[],
             ${record.attemptDigest})`,
  );
  return { recorded: "Attempt" };
}
