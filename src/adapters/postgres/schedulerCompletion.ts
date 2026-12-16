import { sql } from "@ts-safeql/sql-tag";
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";

import { resultManifestSchemaVersion } from "../../contract/workerDocuments.ts";
import { assertNever } from "../../domain/assertNever.ts";
import {
  asAttemptId,
  attemptRefusalBlock,
  type Blocked,
  type BlockedReason,
  type ExecutionId,
  type ExecutionOutcome,
  type AttemptReport,
  type LogicalExecution,
  type SchedulerIncidentKind,
  type Terminalized,
} from "../../interpreter/executionScheduler.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import {
  runStepEvidences,
  type RunStepEvidence,
} from "../../interpreter/runEvidence.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import {
  acceptResultManifest,
  asResultManifestId,
  type ArtifactRole,
  type ArtifactRow,
  type ResultManifest,
} from "../../interpreter/resultManifest.ts";
import {
  attemptRowImageFault,
  executionRowLogical,
  type ExecutionRow,
} from "./schedulerRows.ts";
import {
  schedulerRole,
  sourceUnrecordedResult,
  workResultUnrecordedResult,
} from "./schema.ts";

function schedulerUnreportedManifestText(report: string): string {
  return JSON.stringify({
    version: resultManifestSchemaVersion,
    verdict: "Fail",
    report,
    handoffs: [],
    diagnostics: [],
    source: null,
  });
}

export const schedulerEvidence = {
  ConflictingResult:
    "a second terminal result contradicts the one already recorded",
  ConflictingRegistration:
    "a logical task is already registered under another spawn request",
  PartialRegistration:
    "a registration left fewer executions than its request declares",
  TooManyTasks:
    "a registration declares more tasks than one request may materialize",
  NoReporter: "an exhausted execution has no attempt that could have reported",
  NoAssignment:
    "an execution concluded as a pool's has no attempt a pool claimed",
  NoStepFailure:
    "an execution concluded on a failed step has no attempt that could have reported",
  RefusedBinding:
    "the completion boundary refused a binding built from its own rows",
  SourceUnrecorded:
    "a passed work result names a commit no source row of its ticket records",
  WorkResultUnrecorded:
    "an evaluator reports on a work cycle that records no passed result",
  ForeignManifest:
    "a manifest is bound to an execution other than the one reporting it",
  CarriedUnpassed: "a carried verdict names an execution that did not pass",
} as const;

interface CompletionRow {
  readonly result: string | null;
  readonly operation: string | null;
}

export async function schedulerLockExecution(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
): Promise<LogicalExecution | undefined> {
  const found = await client.query<ExecutionRow>(
    sql`SELECT
          e.tenant, e.project, e.execution, e.placement, e.owner, e.ticket::text AS ticket,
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
          e.platform_default_version::text AS platform_default_version, e.cpu_millis, e.memory_mib, e.status, e.outcome,
          e.result_manifest, e.completion_operation,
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
          AND e.execution = ${execution}
        FOR UPDATE OF e`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : executionRowLogical(row);
}

async function schedulerProjectAdmits(
  client: pg.PoolClient,
  partition: Partition,
): Promise<boolean> {
  const found = await client.query<{ lifecycle: string }>(
    sql`SELECT lifecycle FROM project
         WHERE tenant = ${partition.tenant} AND project = ${partition.project}
         FOR UPDATE`,
  );
  const row = found.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres scheduler: ${partition.tenant}/${partition.project} was never provisioned`,
    );
  }
  return row.lifecycle !== "Retention";
}

export async function schedulerRecordIncident(
  client: pg.PoolClient,
  partition: Partition,
  kind: SchedulerIncidentKind,
  evidence: string,
  subject: { readonly execution?: string; readonly attempt?: string } = {},
): Promise<string> {
  const incident = `incident-${randomUUID()}`;
  await client.query(
    sql`INSERT INTO scheduler_incident
         (tenant, project, incident, kind, execution, attempt, evidence)
       VALUES (${partition.tenant},${partition.project},${incident},${kind},
               ${subject.execution ?? null},${subject.attempt ?? null},
               ${evidence})`,
  );
  return incident;
}

export async function schedulerFulfilRequest(
  client: pg.PoolClient,
  partition: Partition,
  request: string,
): Promise<void> {
  await client.query(
    sql`UPDATE execution_request q SET state = 'Fulfilled'
         WHERE q.tenant = ${partition.tenant} AND q.project = ${partition.project}
           AND q.request = ${request}
           AND q.state = 'Registered'
           AND NOT EXISTS (SELECT 1 FROM execution e
                            WHERE e.tenant = q.tenant AND e.project = q.project
                              AND e.source_request = q.request
                              AND e.status NOT IN ('Terminal', 'Cancelled'))`,
  );
}

async function schedulerSubmit(
  client: pg.PoolClient,
  execution: LogicalExecution,
  outcome: ExecutionOutcome,
  manifest: { readonly id: string; readonly digest: string } | undefined,
  reason: BlockedReason | undefined,
): Promise<CompletionRow> {
  const operation = `completion-${randomUUID()}`;
  const submitted = await client.query<CompletionRow>(
    sql`SELECT result, operation FROM submit_task_completion(
          ${execution.partition.tenant},${execution.partition.project},
          ${execution.execution},${execution.ticket},${execution.task},
          ${execution.sourceEffect},${outcome},${manifest?.id ?? null},
          ${manifest?.digest ?? null},${reason ?? null},${operation},
          ${schedulerRole})`,
  );
  const row = submitted.rows[0];
  if (row === undefined) {
    throw new Error(
      "postgres scheduler: the completion boundary returned no verdict at all",
    );
  }
  return row;
}

async function schedulerManifestOrdinal(
  client: pg.PoolClient,
  partition: Partition,
): Promise<string> {
  const taken = await client.query<{ ordinal: string | null }>(
    sql`UPDATE project SET manifest_next = manifest_next + 1
         WHERE tenant = ${partition.tenant} AND project = ${partition.project}
         RETURNING (manifest_next - 1)::text AS ordinal`,
  );
  const ordinal = taken.rows[0]?.ordinal;
  if (ordinal === undefined || ordinal === null) {
    throw new Error(
      `postgres scheduler: ${partition.tenant}/${partition.project} handed out no manifest ordinal`,
    );
  }
  return ordinal;
}

async function schedulerWriteArtifacts(
  client: pg.PoolClient,
  manifest: ResultManifest,
  rows: readonly ArtifactRow[],
  role: ArtifactRole,
  from: number,
): Promise<number> {
  let ordinal = from;
  for (const artifact of rows) {
    await client.query(
      sql`INSERT INTO execution_result_artifact
           (tenant, project, manifest, ordinal, role, path, digest, bytes)
         VALUES (${manifest.binding.partition.tenant},
                 ${manifest.binding.partition.project},${manifest.manifest},
                 ${ordinal},${role},${artifact.path},${artifact.digest},
                 ${artifact.bytes})`,
    );
    ordinal += 1;
  }
  return ordinal;
}

async function schedulerWriteManifest(
  client: pg.PoolClient,
  manifest: ResultManifest,
  ordinal: string,
): Promise<void> {
  await client.query(
    sql`INSERT INTO execution_result
         (tenant, project, manifest, execution, attempt, manifest_ordinal,
          schema_version, digest, verdict)
       VALUES (${manifest.binding.partition.tenant},
               ${manifest.binding.partition.project},${manifest.manifest},
               ${manifest.binding.execution},${manifest.binding.attempt},
               ${ordinal}::bigint,${manifest.schemaVersion},${manifest.digest},
               ${manifest.verdict})`,
  );
  if (manifest.report !== undefined) {
    await client.query(
      sql`INSERT INTO execution_result_report(tenant,project,manifest,report)
          VALUES (${manifest.binding.partition.tenant},${manifest.binding.partition.project},
                  ${manifest.manifest},${manifest.report})`,
    );
  }
  if (manifest.source !== undefined) {
    await client.query(
      sql`INSERT INTO execution_result_source
           (tenant,project,manifest,repository,ref,commit,base,expected_base)
         SELECT e.tenant,e.project,${manifest.manifest},${manifest.source.repository},
                ${manifest.source.ref},${manifest.source.commit},${manifest.source.base},
                b.reference_id
           FROM execution e
           JOIN execution_request q
             ON q.tenant=e.tenant AND q.project=e.project AND q.request=e.source_request
           JOIN input_bundle_reference b
             ON b.tenant=q.tenant AND b.project=q.project AND b.bundle=q.input_bundle
                AND b.reference_kind='TargetCommit'
          WHERE e.tenant=${manifest.binding.partition.tenant}
            AND e.project=${manifest.binding.partition.project}
            AND e.execution=${manifest.binding.execution}`,
    );
  }
  const handoffs = await schedulerWriteArtifacts(
    client,
    manifest,
    manifest.handoffs,
    "Handoff",
    1,
  );
  await schedulerWriteArtifacts(
    client,
    manifest,
    manifest.diagnostics,
    "Diagnostic",
    handoffs,
  );
}

function schedulerOutcomeOf(manifest: ResultManifest): ExecutionOutcome {
  return manifest.verdict === "Pass" ? "Passed" : "Failed";
}

async function schedulerTerminalized(
  client: pg.PoolClient,
  execution: LogicalExecution,
  outcome: ExecutionOutcome,
  submitted: CompletionRow,
): Promise<Terminalized> {
  if (
    submitted.result === "Submitted" ||
    submitted.result === "AlreadySubmitted"
  ) {
    if (submitted.operation === null) {
      throw new Error(
        "postgres scheduler: the completion boundary submitted without naming an operation",
      );
    }
    await schedulerFulfilRequest(
      client,
      execution.partition,
      execution.sourceRequest,
    );
    return {
      terminalized:
        submitted.result === "Submitted" ? "Terminalized" : "AlreadyTerminal",
      outcome,
      operation: asOperationId(submitted.operation),
    };
  }
  return {
    terminalized: "Conflicting",
    incident: await schedulerRecordIncident(
      client,
      execution.partition,
      "ImpossibleState",
      schedulerRefusalEvidence(submitted.result),
      { execution: execution.execution },
    ),
  };
}

function schedulerRefusalEvidence(result: string | null): string {
  if (result === sourceUnrecordedResult)
    return schedulerEvidence.SourceUnrecorded;
  if (result === workResultUnrecordedResult)
    return schedulerEvidence.WorkResultUnrecorded;
  return schedulerEvidence.RefusedBinding;
}

async function schedulerManifestAlreadyStands(
  client: pg.PoolClient,
  execution: LogicalExecution,
  offered: ResultManifest,
): Promise<boolean> {
  if (execution.resultManifest !== offered.manifest) return false;
  const stored = await client.query<{ digest: string }>(
    sql`SELECT digest FROM execution_result
         WHERE tenant = ${execution.partition.tenant}
           AND project = ${execution.partition.project}
           AND manifest = ${execution.resultManifest}`,
  );
  return stored.rows[0]?.digest === offered.digest;
}

async function schedulerAbsorb(
  client: pg.PoolClient,
  execution: LogicalExecution,
  offered: ResultManifest,
): Promise<Terminalized> {
  const outcome = execution.outcome;
  const operation = execution.completionOperation;
  if (
    outcome !== undefined &&
    operation !== undefined &&
    (await schedulerManifestAlreadyStands(client, execution, offered))
  ) {
    return { terminalized: "AlreadyTerminal", outcome, operation };
  }
  return {
    terminalized: "Conflicting",
    incident: await schedulerRecordIncident(
      client,
      execution.partition,
      "ConflictingResult",
      schedulerEvidence.ConflictingResult,
      { execution: execution.execution, attempt: offered.binding.attempt },
    ),
  };
}

function schedulerManifestBinds(report: AttemptReport): boolean {
  const binding = report.manifest.binding;
  return (
    binding.partition.tenant === report.partition.tenant &&
    binding.partition.project === report.partition.project &&
    binding.execution === report.execution &&
    binding.attempt === report.attempt
  );
}

async function schedulerReporterReported(
  client: pg.PoolClient,
  report: AttemptReport,
): Promise<boolean> {
  const reported = await client.query(
    sql`UPDATE execution_attempt
           SET state = 'Reported', ended_at = now(),
               lease_owner = NULL, lease_expires_at = NULL
         WHERE tenant = ${report.partition.tenant}
           AND project = ${report.partition.project}
           AND execution = ${report.execution} AND attempt = ${report.attempt}
           AND generation = ${report.generation}
           AND state IN ('Placing', 'Running')`,
  );
  return reported.rowCount === 1;
}

export async function schedulerSettle(
  client: pg.PoolClient,
  execution: LogicalExecution,
  manifest: ResultManifest,
  reported?: ExecutionOutcome,
): Promise<Terminalized> {
  const ordinal = await schedulerManifestOrdinal(client, execution.partition);
  await schedulerWriteManifest(client, manifest, ordinal);
  const outcome = reported ?? schedulerOutcomeOf(manifest);
  const submitted = await schedulerSubmit(
    client,
    execution,
    outcome,
    { id: manifest.manifest, digest: manifest.digest },
    undefined,
  );
  return schedulerTerminalized(client, execution, outcome, submitted);
}

export type TerminalStanding =
  | { readonly standing: "Open"; readonly execution: LogicalExecution }
  | { readonly standing: "Settled"; readonly execution: LogicalExecution }
  | { readonly standing: "Retired" }
  | { readonly standing: "NotAdmitted" };

async function schedulerLockSourceRequest(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
): Promise<void> {
  await client.query<{ request: string }>(
    sql`SELECT q.request FROM execution_request q
          JOIN execution e ON e.tenant = q.tenant AND e.project = q.project
                          AND e.source_request = q.request
         WHERE e.tenant = ${partition.tenant} AND e.project = ${partition.project}
           AND e.execution = ${execution}
         FOR UPDATE OF q`,
  );
}

export async function schedulerTerminalStanding(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
): Promise<TerminalStanding> {
  await schedulerLockSourceRequest(client, partition, execution);
  const found = await schedulerLockExecution(client, partition, execution);
  if (found === undefined) {
    throw new Error(
      `postgres scheduler: ${partition.tenant}/${partition.project} has no execution ${execution} to settle`,
    );
  }
  if (found.status === "Cancelled") return { standing: "Retired" };
  if (found.status === "Terminal") {
    return { standing: "Settled", execution: found };
  }
  return (await schedulerProjectAdmits(client, partition))
    ? { standing: "Open", execution: found }
    : { standing: "NotAdmitted" };
}

async function schedulerTreeNotExpected(
  client: pg.PoolClient,
  execution: LogicalExecution,
  report: AttemptReport,
): Promise<boolean> {
  if (report.treeHeld === false) return false;
  const pinned = await client.query<{ reference_id: string }>(
    sql`SELECT b.reference_id
          FROM execution e
          JOIN execution_request q
            ON q.tenant=e.tenant AND q.project=e.project AND q.request=e.source_request
          JOIN input_bundle_reference b
            ON b.tenant=q.tenant AND b.project=q.project AND b.bundle=q.input_bundle
               AND b.reference_kind='ExpectedTree'
         WHERE e.tenant=${execution.partition.tenant}
           AND e.project=${execution.partition.project}
           AND e.execution=${execution.execution}`,
  );
  const expected = pinned.rows[0]?.reference_id;
  return expected !== undefined && expected !== report.manifest.evaluatedTree;
}

export async function schedulerTerminalize(
  client: pg.PoolClient,
  report: AttemptReport,
): Promise<Terminalized> {
  const standing = await schedulerTerminalStanding(
    client,
    report.partition,
    report.execution,
  );
  switch (standing.standing) {
    case "Retired":
      return { terminalized: "Cancelled" };
    case "NotAdmitted":
      return { terminalized: "NotAdmitted" };
    case "Settled":
      return schedulerAbsorb(client, standing.execution, report.manifest);
    case "Open":
      break;
    default:
      return assertNever(standing);
  }
  if (!schedulerManifestBinds(report)) {
    return {
      terminalized: "Conflicting",
      incident: await schedulerRecordIncident(
        client,
        report.partition,
        "CrossProjectReference",
        schedulerEvidence.ForeignManifest,
        { execution: report.execution, attempt: report.attempt },
      ),
    };
  }
  if (!(await schedulerReporterReported(client, report))) {
    return { terminalized: "Fenced" };
  }
  if (await schedulerTreeNotExpected(client, standing.execution, report)) {
    return schedulerBlockOpen(
      client,
      standing.execution,
      "EvaluatedTreeNotExpected",
    );
  }
  return schedulerSettle(client, standing.execution, report.manifest);
}

interface SchedulerUnreportedAttempt {
  readonly attempt: string;
  readonly refused: boolean;
  readonly fault: string | null;
  readonly evidence: string | null;
}

async function schedulerLastReporter(
  client: pg.PoolClient,
  execution: LogicalExecution,
): Promise<SchedulerUnreportedAttempt | undefined> {
  const found = await client.query<SchedulerUnreportedAttempt>(
    sql`SELECT attempt, pool_refusal IS NOT NULL AS refused,
               pool_refusal_fault AS fault, evidence FROM execution_attempt
         WHERE tenant = ${execution.partition.tenant}
           AND project = ${execution.partition.project}
           AND execution = ${execution.execution}
           AND state <> 'Superseded'
         ORDER BY attempt_number DESC LIMIT 1`,
  );
  return found.rows[0];
}

async function schedulerLastAssigned(
  client: pg.PoolClient,
  execution: LogicalExecution,
): Promise<SchedulerUnreportedAttempt | undefined> {
  const found = await client.query<SchedulerUnreportedAttempt>(
    sql`SELECT attempt, pool_refusal IS NOT NULL AS refused,
               pool_refusal_fault AS fault, evidence FROM execution_attempt
         WHERE tenant = ${execution.partition.tenant}
           AND project = ${execution.partition.project}
           AND execution = ${execution.execution}
           AND pool IS NOT NULL
         ORDER BY attempt_number DESC LIMIT 1`,
  );
  return found.rows[0];
}

function schedulerEmptyManifest(
  execution: LogicalExecution,
  attempt: string,
  report: string,
): ResultManifest {
  const accepted = acceptResultManifest(
    {
      partition: execution.partition,
      execution: execution.execution,
      attempt: asAttemptId(attempt),
    },
    asResultManifestId(`manifest-${randomUUID()}`),
    schedulerUnreportedManifestText(report),
    (canonical) => createHash("sha256").update(canonical).digest("hex"),
  );
  if (accepted.accepted === "Rejected") {
    throw new Error(
      `postgres scheduler: the empty manifest this adapter composes was refused as ${accepted.code}`,
    );
  }
  return accepted.manifest;
}

function schedulerStepReport(step: RunStepEvidence): string {
  switch (step) {
    case "RunCloneFailed":
      return "The clone failed.";
    case "RunSetupFailed":
      return "A setup line failed.";
    case "RunCommitFailed":
      return "The commit failed.";
    case "RunPushFailed":
      return "The push failed.";
    case "RunTimedOut":
      return "The run passed its deadline.";
    case "RunDiskLow":
      return "Its runner stopped the run because its disk ran low.";
    case "RunCredentialAbsent":
      return "A credential its job lists was not delivered.";
    default:
      return assertNever(step);
  }
}

function schedulerStepOf(evidence: string | null): RunStepEvidence | undefined {
  return runStepEvidences.find((step) => step === evidence);
}

function schedulerEndedReport(evidence: string | null): string | undefined {
  if (evidence === "RunRateLimited")
    return "The account's usage limit stopped the run.";
  if (evidence === "RunCreditsExhausted")
    return "The account ran out of credits.";
  const step = schedulerStepOf(evidence);
  return step === undefined ? undefined : schedulerStepReport(step);
}

interface SchedulerUnreported {
  readonly reporter: (
    client: pg.PoolClient,
    execution: LogicalExecution,
  ) => Promise<SchedulerUnreportedAttempt | undefined>;
  readonly missing: string;
  readonly report: string;
}

async function schedulerSettleUnreported(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
  unreported: SchedulerUnreported,
): Promise<Terminalized> {
  const standing = await schedulerTerminalStanding(
    client,
    partition,
    execution,
  );
  switch (standing.standing) {
    case "Retired":
      return { terminalized: "Cancelled" };
    case "NotAdmitted":
      return { terminalized: "NotAdmitted" };
    case "Settled":
      return schedulerSettledAlready(standing.execution);
    case "Open":
      break;
    default:
      return assertNever(standing);
  }
  const reporter = await unreported.reporter(client, standing.execution);
  if (reporter === undefined) {
    return {
      terminalized: "Conflicting",
      incident: await schedulerRecordIncident(
        client,
        partition,
        "ImpossibleState",
        unreported.missing,
        { execution },
      ),
    };
  }
  if (reporter.refused) {
    return schedulerBlockOpen(
      client,
      standing.execution,
      attemptRefusalBlock(
        reporter.fault === null
          ? undefined
          : attemptRowImageFault(reporter.fault),
      ).reason,
    );
  }
  return schedulerSettle(
    client,
    standing.execution,
    schedulerEmptyManifest(
      standing.execution,
      reporter.attempt,
      schedulerEndedReport(reporter.evidence) ?? unreported.report,
    ),
    "ProcessFailed",
  );
}

export function schedulerRetriesExhausted(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
): Promise<Terminalized> {
  return schedulerSettleUnreported(client, partition, execution, {
    reporter: schedulerLastReporter,
    missing: schedulerEvidence.NoReporter,
    report:
      "The safe retry budget was exhausted before a worker reported a result.",
  });
}

export function schedulerAssignmentEnded(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
): Promise<Terminalized> {
  return schedulerSettleUnreported(client, partition, execution, {
    reporter: schedulerLastAssigned,
    missing: schedulerEvidence.NoAssignment,
    report: "The attempt a pool claimed ended before it reported a result.",
  });
}

export function schedulerStepFailed(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
): Promise<Terminalized> {
  return schedulerSettleUnreported(client, partition, execution, {
    reporter: schedulerLastReporter,
    missing: schedulerEvidence.NoStepFailure,
    report: "The attempt's run ended on a failed step.",
  });
}

export function schedulerSettledAlready(
  execution: LogicalExecution,
): Terminalized {
  const outcome = execution.outcome;
  const operation = execution.completionOperation;
  if (outcome === undefined || operation === undefined) {
    throw new Error(
      `postgres scheduler: execution ${execution.execution} is terminal and names no outcome`,
    );
  }
  return { terminalized: "AlreadyTerminal", outcome, operation };
}

async function schedulerBlockOpen(
  client: pg.PoolClient,
  execution: LogicalExecution,
  reason: BlockedReason,
): Promise<Terminalized> {
  const submitted = await schedulerSubmit(
    client,
    execution,
    "Blocked",
    undefined,
    reason,
  );
  return schedulerTerminalized(client, execution, "Blocked", submitted);
}

export async function schedulerBlockExecution(
  client: pg.PoolClient,
  partition: Partition,
  execution: ExecutionId,
  reason: BlockedReason,
): Promise<Blocked> {
  const standing = await schedulerTerminalStanding(
    client,
    partition,
    execution,
  );
  switch (standing.standing) {
    case "Retired":
      return { blocked: "Cancelled" };
    case "NotAdmitted":
      return { blocked: "NotAdmitted" };
    case "Settled":
      return schedulerBlockedAlready(standing.execution);
    case "Open":
      break;
    default:
      return assertNever(standing);
  }
  const settled = await schedulerBlockOpen(client, standing.execution, reason);
  if (
    settled.terminalized === "Terminalized" ||
    settled.terminalized === "AlreadyTerminal"
  ) {
    return { blocked: "Blocked", operation: settled.operation };
  }
  if (settled.terminalized === "Conflicting") {
    return { blocked: "Conflicting", incident: settled.incident };
  }
  throw new Error(
    `postgres scheduler: blocking execution ${execution} under a locked open row answered ${settled.terminalized}`,
  );
}

function schedulerBlockedAlready(execution: LogicalExecution): Blocked {
  const settled = schedulerSettledAlready(execution);
  if (settled.terminalized !== "AlreadyTerminal") {
    throw new Error(
      `postgres scheduler: execution ${execution.execution} settled without an outcome`,
    );
  }
  return settled.outcome === "Blocked"
    ? { blocked: "AlreadyBlocked", operation: settled.operation }
    : { blocked: "AlreadyTerminal", outcome: settled.outcome };
}
