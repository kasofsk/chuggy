import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  asOperationId,
  allPriorityClasses,
  type PriorityClass,
} from "../../interpreter/operationInbox.ts";
import type {
  DecisionInput,
  Readiness,
  ReadinessCleared,
} from "../../interpreter/projectDiscovery.ts";
import { blockedReasons, type BlockedReason } from "../../contract/rosters.ts";
import { parseStoredProjectCommand } from "../../interpreter/wire.ts";
import {
  allNativeActionKinds,
  isEscalationResolution,
  isSchedulerCompletion,
  type FinalizationSubmission,
  type ProjectCommand,
  type StackInvalidationSubmission,
} from "../../interpreter/projectCommand.ts";
import { ticketCommandOf } from "../../interpreter/commandMap.ts";
import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
  draftReleaseReadiness,
  parseDraftAuthoring,
  releaseConfigurationRepositoryOf,
  type ConfigurationRepository,
} from "../../interpreter/authoring.ts";
import { ticketDefinitionMaterial } from "../../interpreter/ticketDefinition.ts";
import {
  draftBriefOf,
  storedOverridesOf,
  storedSelectionOf,
} from "./ticketBrief.ts";
import {
  allFinalizationFailureKinds,
  allInputBundleReferenceKinds,
  asFinalizationAttemptId,
  asGitObjectId,
  asRepositoryId,
  inputBundleReferencesMax,
} from "../../interpreter/finalizer.ts";
import {
  asProjectArtifactId,
  type FinalizationEvidence,
} from "../../interpreter/finalizerPreparation.ts";
import { finalizerRowPresent, finalizerRowValue } from "./finalizerRows.ts";
import { digestFold } from "../../interpreter/resultManifest.ts";
import { asTicketId } from "../../domain/ids.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../interpreter/projectStore.ts";
import { postgresTransaction } from "./pool.ts";
import { projectRowCounter } from "./rows.ts";
import {
  observe,
  silentTicketServiceMetrics,
  sourceDeferralPassesMax,
  type TicketServiceMetrics,
} from "../../interpreter/ticketService.ts";

interface ReadinessRow {
  readonly tenant: string;
  readonly project: string;
  readonly generation: string;
}

interface InboxRow {
  readonly ordinal: string;
  readonly input_kind: string;
  readonly input_id: string;
  readonly base_priority: string;
  readonly command: string | null;
  readonly blocked_reason: string | null;
  readonly deferred_passes: number;
}

function priorityOf(value: string): PriorityClass {
  const found = allPriorityClasses.find((candidate) => candidate === value);
  if (found === undefined)
    throw new Error(`decision input: unknown priority ${value}`);
  return found;
}

function inboxBlockedReason(value: string): BlockedReason {
  const wall = blockedReasons.find((candidate) => candidate === value);
  if (wall === undefined)
    throw new Error(`decision input: unknown blocked reason ${value}`);
  return wall;
}

interface ReleaseDraftRow {
  readonly authoring: string;
  readonly digest: string;
  readonly canonical: string;
  readonly provenance_repository: string | null;
  readonly title: string | null;
  readonly intent: string | null;
  readonly branch: string | null;
  readonly finalization_kind: string | null;
  readonly finalization_mode: string | null;
  readonly finalization_target: string | null;
  readonly finalization_policy: string | null;
  readonly repository: string | null;
  readonly links: string[] | null;
  readonly images: string[] | null;
  readonly checks: string[] | null;
  readonly overrides: string | null;
  readonly selection: string | null;
}

type DraftReleaseCommand = Extract<
  ProjectCommand,
  { readonly command: "ReleaseDraft" | "UpdateTicket" }
>;

async function releaseDraftRow(
  pool: pg.Pool,
  partition: Partition,
  command: DraftReleaseCommand,
): Promise<ReleaseDraftRow> {
  const revision = await pool.query<ReleaseDraftRow>(
    sql`SELECT r.authoring,r.overrides::text AS overrides,r.selection::text AS selection,
           c.digest,c.canonical,
           p.repository AS provenance_repository,
           b.title,b.intent,b.branch,b.finalization_kind,b.finalization_mode,b.finalization_target,b.finalization_policy,b.repository,
           (SELECT array_agg(l.url ORDER BY l.ordinal) FROM draft_brief_link l
             WHERE l.tenant=r.tenant AND l.project=r.project AND l.ticket=r.ticket) AS links,
           (SELECT array_agg(i.artifact ORDER BY i.ordinal) FROM draft_brief_image i
             WHERE i.tenant=r.tenant AND i.project=r.project AND i.ticket=r.ticket) AS images,
           (SELECT array_agg(k.command ORDER BY k.ordinal) FROM draft_brief_check k
             WHERE k.tenant=r.tenant AND k.project=r.project AND k.ticket=r.ticket) AS checks
      FROM draft_revision r
       JOIN configuration_revision c
         ON c.tenant=r.tenant AND c.project=r.project
        AND c.revision=r.configuration_revision
       LEFT JOIN repository_configuration_provenance p
         ON p.tenant=c.tenant AND p.project=c.project AND p.revision=c.revision
       LEFT JOIN draft_brief b
         ON b.tenant=r.tenant AND b.project=r.project AND b.ticket=r.ticket
      WHERE r.tenant=${partition.tenant} AND r.project=${partition.project}
        AND r.ticket=${command.ticket}
        AND r.authoring_version=${command.authoringVersion}
        AND r.configuration_revision=${command.configurationRevision}`,
  );
  const found = revision.rows[0];
  if (found === undefined)
    throw new Error(
      `release draft ${String(command.ticket)} has no retained revision`,
    );
  return found;
}

function releaseDraftRepository(
  command: DraftReleaseCommand,
  found: ReleaseDraftRow,
): ConfigurationRepository | undefined {
  return releaseConfigurationRepositoryOf(
    asConfigurationRevisionId(command.configurationRevision),
    found.provenance_repository === null
      ? undefined
      : asRepositoryId(found.provenance_repository),
  );
}

async function releaseDraftSource(
  pool: pg.Pool,
  partition: Partition,
  operation: string,
  command: DraftReleaseCommand,
): Promise<DecisionInput["source"]> {
  const found = await releaseDraftRow(pool, partition, command);
  const brief = draftBriefOf(found);
  const overrides = storedOverridesOf(found.overrides);
  const selection = storedSelectionOf(found.selection);
  const authoring = parseDraftAuthoring(found.authoring);
  const readiness = draftReleaseReadiness(
    asCanonicalConfiguration(found.canonical),
    brief,
    releaseDraftRepository(command, found),
    overrides,
    selection,
    authoring.prog,
  );
  const material =
    readiness.readiness === "Ready"
      ? ticketDefinitionMaterial({
          authoring,
          ticket: readiness.ticket,
          ...(brief === undefined ? {} : { brief }),
        })
      : undefined;
  return {
    kind: "Operation",
    operation: asOperationId(operation),
    command,
    ...(material === undefined
      ? {}
      : {
          ticketCommand: ticketCommandOf(
            command.command === "UpdateTicket"
              ? {
                  envelope: "UpdateTicket",
                  ticket: asTicketId(command.ticket),
                  expectedRevision: command.expectedRevision,
                  authoring,
                  material,
                }
              : {
                  envelope: "ReleaseDraft",
                  ticket: asTicketId(command.ticket),
                  authoring,
                  material,
                },
          ),
        }),
    draftRelease: {
      release: command.command === "UpdateTicket" ? "Update" : "Release",
      ticket: command.ticket,
      authoringVersion: command.authoringVersion,
      configurationRevision: command.configurationRevision,
      configurationDigest: found.digest,
      configurationCanonical: found.canonical,
      ...(brief === undefined ? {} : { brief }),
      ...(overrides === undefined ? {} : { overrides }),
      ...(selection === undefined ? {} : { selection }),
      program: authoring.prog,
      ...(material === undefined ? {} : { definition: material }),
    },
  };
}

interface FinalizationAttemptRow {
  readonly attempt_digest: string;
  readonly target_commit: string;
  readonly proposal_base_commit: string | null;
  readonly failure_kind: string | null;
  readonly recheck_commit: string | null;
  readonly conflict_manifest: string | null;
  readonly conflict_manifest_digest: string | null;
  readonly input_bundle: string;
}

async function finalizationAttemptOf(
  pool: pg.Pool,
  partition: Partition,
  command: FinalizationSubmission,
  attempted: string,
): Promise<FinalizationAttemptRow> {
  const found = await pool.query<FinalizationAttemptRow>(
    sql`SELECT a.attempt_digest, a.target_commit, a.proposal_base_commit,
            a.failure_kind, a.recheck_commit, a.conflict_manifest,
            a.conflict_manifest_digest, a.input_bundle
       FROM finalization_attempt a
      WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
        AND a.attempt=${attempted} AND a.request=${command.request}`,
  );
  const attempt = found.rows[0];
  if (attempt === undefined)
    throw new Error(
      `finalization attempt ${attempted} does not answer this request`,
    );
  return attempt;
}

async function finalizationEvidenceOf(
  pool: pg.Pool,
  partition: Partition,
  attempted: string,
  attempt: FinalizationAttemptRow,
): Promise<FinalizationEvidence> {
  const pinned = await pool.query<{
    reference_kind: string;
    reference_id: string;
    reference_digest: string | null;
  }>(
    sql`SELECT reference_kind, reference_id, reference_digest
       FROM input_bundle_reference
      WHERE tenant=${partition.tenant} AND project=${partition.project}
        AND bundle=${attempt.input_bundle}
      ORDER BY ordinal LIMIT ${inputBundleReferencesMax}`,
  );
  return {
    attempt: asFinalizationAttemptId(attempted),
    attemptDigest: attempt.attempt_digest,
    targetCommit: asGitObjectId(attempt.target_commit),
    ...(attempt.proposal_base_commit === null
      ? {}
      : { proposalBase: asGitObjectId(attempt.proposal_base_commit) }),
    failureKind: finalizerRowValue(
      allFinalizationFailureKinds,
      finalizerRowPresent(attempt.failure_kind, "attempt failure kind"),
      "attempt failure kind",
    ),
    ...(attempt.recheck_commit === null
      ? {}
      : { recheckCommit: asGitObjectId(attempt.recheck_commit) }),
    ...(attempt.conflict_manifest === null
      ? {}
      : { conflictManifest: asProjectArtifactId(attempt.conflict_manifest) }),
    ...(attempt.conflict_manifest_digest === null
      ? {}
      : { conflictManifestDigest: attempt.conflict_manifest_digest }),
    preparation: pinned.rows.map((row) => ({
      kind: finalizerRowValue(
        allInputBundleReferenceKinds,
        row.reference_kind,
        "bundle reference kind",
      ),
      reference: row.reference_id,
      ...(row.reference_digest === null
        ? {}
        : { digest: row.reference_digest }),
    })),
  };
}

function finalizationResultEvidence(
  command: FinalizationSubmission,
  attempt: FinalizationAttemptRow | undefined,
): number {
  return attempt === undefined
    ? command.requestGeneration
    : digestFold(attempt.attempt_digest);
}

async function finalizationSettledOn(
  pool: pg.Pool,
  partition: Partition,
  command: FinalizationSubmission,
): Promise<{
  readonly reference: number;
  readonly evidence?: FinalizationEvidence;
}> {
  const attempted = command.attempt;
  if (attempted === undefined) {
    if (command.outcome === "FinalizationNeedsWork")
      throw new Error(
        `finalization request ${command.request} failed on no attempt`,
      );
    return { reference: finalizationResultEvidence(command, undefined) };
  }
  const attempt = await finalizationAttemptOf(
    pool,
    partition,
    command,
    attempted,
  );
  return {
    reference: finalizationResultEvidence(command, attempt),
    ...(command.outcome === "FinalizationNeedsWork"
      ? {
          evidence: await finalizationEvidenceOf(
            pool,
            partition,
            attempted,
            attempt,
          ),
        }
      : {}),
  };
}

async function finalizationRequestSource(
  pool: pg.Pool,
  partition: Partition,
  operation: string,
  command: FinalizationSubmission,
): Promise<DecisionInput["source"]> {
  const found = await pool.query<{
    ticket: string;
    state: string;
    request_generation: string;
    work_cycle: string;
    finalization_generation: string;
    epoch_is_current: boolean | null;
  }>(
    sql`SELECT f.ticket::text, f.state, f.request_generation::text,
            f.work_cycle::text, f.finalization_generation::text,
            (${command.recoveryEpoch} = (SELECT e.epoch FROM recovery_epoch e
                    ORDER BY e.ordinal DESC LIMIT 1)) AS epoch_is_current
       FROM finalization_request f
      WHERE f.tenant=${partition.tenant} AND f.project=${partition.project}
        AND f.request=${command.request}`,
  );
  const request = found.rows[0];
  if (request === undefined)
    throw new Error(
      `finalization request ${command.request} does not authorize this result`,
    );
  const ticket = projectRowCounter(request.ticket, "finalization ticket");
  const settled = await finalizationSettledOn(pool, partition, command);
  const evidence = settled.evidence;
  return {
    kind: "Operation",
    operation: asOperationId(operation),
    command,
    ticketCommand: ticketCommandOf({
      envelope: "SubmitFinalizationResult",
      ticket: asTicketId(ticket),
      workCycle: projectRowCounter(request.work_cycle, "finalization cycle"),
      generation: projectRowCounter(
        request.finalization_generation,
        "finalization generation",
      ),
      outcome: command.outcome,
      evidence: settled.reference,
    }),
    finalizationRequest: {
      request: command.request,
      requestGeneration: command.requestGeneration,
      open:
        request.epoch_is_current === true &&
        (request.state === "Open" || request.state === "Registered") &&
        projectRowCounter(
          request.request_generation,
          "finalization request generation",
        ) === command.requestGeneration,
      ...(evidence === undefined ? {} : { evidence }),
    },
  };
}

async function nativeActionSource(
  pool: pg.Pool,
  partition: Partition,
  operation: string,
  command: Extract<ProjectCommand, { readonly command: "ResolveNativeAction" }>,
): Promise<DecisionInput["source"]> {
  const action = await pool.query<{
    ticket: string;
    state: string;
    kind: string;
  }>(
    sql`SELECT a.ticket::text, a.state, a.kind FROM native_action a
      JOIN native_action_resolution r USING (tenant, project, action)
     WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
       AND a.action=${command.action}
       AND a.authorizing_seq=${command.authorizingSeq}
       AND r.resolution=${String(command.resolution)}`,
  );
  const open = action.rows[0];
  if (open === undefined)
    throw new Error(
      `native action ${command.action} is not open at the requested fence`,
    );
  const ticket = projectRowCounter(open.ticket, "native action ticket");
  const kind = allNativeActionKinds.find((each) => each === open.kind);
  if (kind === undefined)
    throw new Error(`native action ${command.action} is of no known kind`);
  const answered = {
    kind: "Operation" as const,
    operation: asOperationId(operation),
    command,
    nativeAction: {
      action: command.action,
      authorizingSeq: command.authorizingSeq,
      kind,
      resolution: command.resolution,
      open: open.state === "Open",
    },
  };
  const resolution = command.resolution;
  if (kind !== "TicketEscalation" || !isEscalationResolution(resolution))
    return answered;
  return {
    ...answered,
    ticketCommand: ticketCommandOf({
      envelope: "ResolveNativeAction",
      ticket: asTicketId(ticket),
      resolution,
    }),
  };
}

function stackInvalidationSource(
  operation: string,
  command: StackInvalidationSubmission,
): DecisionInput["source"] {
  return {
    kind: "Operation",
    operation: asOperationId(operation),
    command,
    ticketCommand: ticketCommandOf({
      envelope: "SubmitStackInvalidation",
      ticket: command.ticket,
      workCycle: command.workCycle,
      evidence: command.evidence,
    }),
  };
}

async function operationSource(
  pool: pg.Pool,
  partition: Partition,
  row: InboxRow,
): Promise<DecisionInput["source"]> {
  if (row.command === null)
    throw new Error(`operation ${row.input_id} has no command`);
  const parsed = parseStoredProjectCommand(row.command);
  if (parsed.parsed === "Refused")
    throw new Error(
      `stored operation ${row.input_id} is unreadable: ${parsed.why}`,
    );
  const command = parsed.value;
  if (command.command === "SubmitFinalizationResult") {
    return finalizationRequestSource(pool, partition, row.input_id, command);
  }
  if (command.command === "SubmitStackInvalidation")
    return stackInvalidationSource(row.input_id, command);
  if (isSchedulerCompletion(command)) {
    return {
      kind: "Operation",
      operation: asOperationId(row.input_id),
      command,
      ticketCommand: ticketCommandOf({ envelope: "Decide", command }),
      ...(row.blocked_reason === null
        ? {}
        : { executionBlockedBy: inboxBlockedReason(row.blocked_reason) }),
    };
  }
  if (command.command === "Decide") {
    return {
      kind: "Operation",
      operation: asOperationId(row.input_id),
      command,
      ticketCommand: ticketCommandOf({ envelope: "Decide", command }),
    };
  }
  if (
    command.command === "ReleaseDraft" ||
    command.command === "UpdateTicket"
  ) {
    return releaseDraftSource(pool, partition, row.input_id, command);
  }
  if (
    command.command === "ManualDispatch" ||
    command.command === "ProposeDispatch"
  ) {
    return {
      kind: "Operation",
      operation: asOperationId(row.input_id),
      command,
    };
  }
  if (command.command === "ChangeTicketOverrides") {
    return {
      kind: "Operation",
      operation: asOperationId(row.input_id),
      command,
    };
  }
  return nativeActionSource(pool, partition, row.input_id, command);
}

function readinessBounded(limit: number, what: string): number {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError(`${what}: ${String(limit)} is not a positive bound`);
  }
  return limit;
}

export async function postgresReadinessReady(
  pool: pg.Pool,
  partitionsMax: number,
  after?: Partition,
): Promise<readonly Readiness[]> {
  const limit = readinessBounded(partitionsMax, "ready partitions");
  const found =
    after === undefined
      ? await pool.query<ReadinessRow>(
          sql`SELECT tenant, project, generation FROM project_readiness
            WHERE ready ORDER BY tenant, project
            LIMIT ${limit}`,
        )
      : await pool.query<ReadinessRow>(
          sql`SELECT tenant, project, generation FROM project_readiness
            WHERE ready AND (tenant, project) > (${after.tenant}, ${after.project})
            ORDER BY tenant, project
            LIMIT ${limit}`,
        );
  return found.rows.map((row) => ({
    partition: {
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    },
    generation: projectRowCounter(row.generation, "readiness generation"),
  }));
}

export async function postgresReadinessConsumable(
  pool: pg.Pool,
  partition: Partition,
  agingIntervalSeconds = 300,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
): Promise<DecisionInput | undefined> {
  if (!Number.isFinite(agingIntervalSeconds) || agingIntervalSeconds <= 0) {
    throw new RangeError("aging interval must be positive");
  }
  const found = await pool.query<InboxRow>(
    sql`WITH heads AS (
       SELECT DISTINCT ON (d.base_priority)
         d.ordinal, d.input_kind, d.input_id, d.base_priority, d.created_at,
         d.deferred_passes
       FROM decision_input d
       WHERE d.tenant=${partition.tenant} AND d.project=${partition.project} AND d.state='Pending'
       ORDER BY d.base_priority, d.ordinal
     )
     SELECT h.ordinal, h.input_kind, h.input_id, h.base_priority,
            o.command, x.blocked_reason, h.deferred_passes
       FROM heads h
       LEFT JOIN operation o ON h.input_kind='Operation' AND o.tenant=${partition.tenant} AND o.project=${partition.project} AND o.operation=h.input_id
       LEFT JOIN execution x ON h.input_kind='Operation' AND x.tenant=${partition.tenant} AND x.project=${partition.project} AND x.completion_operation=h.input_id
      ORDER BY greatest(0,
        CASE h.base_priority WHEN 'Safety' THEN 0 WHEN 'Completion' THEN 1 ELSE 3 END
        - CASE WHEN h.deferred_passes >= ${sourceDeferralPassesMax} THEN 0
               ELSE floor(extract(epoch FROM (statement_timestamp()-h.created_at))/${agingIntervalSeconds})::integer END), h.ordinal
      LIMIT 1`,
  );
  const row = found.rows[0];
  const depths = await pool.query<{
    base_priority: string;
    depth: string;
    oldest_seconds: string;
  }>(
    sql`SELECT base_priority, count(*)::text AS depth,
            coalesce(extract(epoch FROM statement_timestamp()-min(created_at)),0)::text AS oldest_seconds
       FROM decision_input
      WHERE tenant=${partition.tenant} AND project=${partition.project} AND state='Pending'
      GROUP BY base_priority`,
  );
  for (const depth of depths.rows) {
    observe(() => {
      metrics.mailbox(
        priorityOf(depth.base_priority),
        Number(depth.depth),
        Number(depth.oldest_seconds),
      );
    });
  }
  if (row === undefined) return undefined;
  if (row.input_kind !== "Operation")
    throw new Error(`decision input ${row.input_id} has unknown kind`);
  const source = await operationSource(pool, partition, row);
  return {
    partition,
    ordinal: projectRowCounter(row.ordinal, "inbox ordinal"),
    priority: priorityOf(row.base_priority),
    deferredPasses: row.deferred_passes,
    source,
  };
}

async function readinessWorkRemains(
  client: pg.PoolClient,
  partition: Partition,
): Promise<boolean> {
  const remaining = await client.query<{ one: number }>(
    sql`SELECT 1 AS one FROM decision_input
      WHERE tenant = ${partition.tenant} AND project = ${partition.project}
        AND state = 'Pending' LIMIT 1`,
  );
  return remaining.rows.length > 0;
}

export async function postgresReadinessClear(
  pool: pg.Pool,
  readiness: Readiness,
): Promise<ReadinessCleared> {
  return postgresTransaction(pool, async (client) => {
    const locked = await client.query<ReadinessRow>(
      sql`SELECT tenant, project, generation FROM project_readiness
        WHERE tenant = ${readiness.partition.tenant}
          AND project = ${readiness.partition.project} FOR UPDATE`,
    );
    const row = locked.rows[0];
    if (row === undefined) {
      throw new Error(
        `postgres readiness: ${readiness.partition.tenant}/${readiness.partition.project} has never been made ready`,
      );
    }
    const generation = projectRowCounter(
      row.generation,
      "readiness generation",
    );
    if (generation !== readiness.generation) {
      return { cleared: "Superseded", generation };
    }
    if (await readinessWorkRemains(client, readiness.partition)) {
      return { cleared: "WorkRemains" };
    }
    await client.query(
      sql`UPDATE project_readiness SET ready = false
        WHERE tenant = ${readiness.partition.tenant}
          AND project = ${readiness.partition.project}`,
    );
    return { cleared: "Cleared" };
  });
}
