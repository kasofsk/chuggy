import { createHash, randomUUID } from "node:crypto";
import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  sessionTaskAnswerSchema,
  sessionTaskDocumentSchema,
  workTaskDocumentSchema,
} from "../../contract/workerTask.ts";
import { asTaskId, asTicketId } from "../../domain/ids.ts";
import {
  allSessionKinds,
  asSessionAttemptId,
  asSessionId,
  type SessionBearerSecret,
} from "../../interpreter/agentSession.ts";
import {
  asAttemptId,
  asExecutionId,
  type AttemptCapabilitySecret,
  type AttemptEvidence,
  type AttemptLoss,
  type AttemptReport,
  type ExecutionSchedulerStore,
  type Terminalized,
} from "../../interpreter/executionScheduler.ts";
import { inputBundleReferencesMax } from "../../interpreter/finalizer.ts";
import { asProjectId, asTenantId } from "../../interpreter/projectStore.ts";
import { asResultManifestId } from "../../interpreter/resultManifest.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import {
  allRunEvidenceStored,
  runConfigurationPath,
  runEndedLoss,
  runTranscriptBatchPath,
  type RunEvidenceStored,
  type WorkerRunConfigurationPort,
  type WorkerRunContextPort,
  type WorkerRunEndedPort,
  type WorkerRunTotalPort,
  type WorkerRunTranscriptPort,
  type WorkerRunTurnsPort,
} from "../../interpreter/runEvidence.ts";
import type {
  SessionTaskRead,
  WorkerAttemptAuthority,
  WorkerAttemptHeartbeatPort,
  WorkerArtifactReservationPort,
  WorkerInputReference,
  WorkerPlaneAuthority,
  WorkerTaskPort,
  WorkerTaskRead,
  WorkerTaskWorkload,
} from "../../interpreter/workerPlane.ts";
import {
  catalogNamedWorkloadTask,
  workloadTaskPositionOf,
  type WorkloadTaskPosition,
} from "../../interpreter/workloadTask.ts";
import { declaredConfigurationIsCatalog } from "../../interpreter/authoring.ts";
import { overridesNamed } from "../../interpreter/overridesAccess.ts";
import { projectRowCounter } from "./rows.ts";
import {
  executionRowTaskKind,
  taskRowEvaluator,
  taskRowStage,
} from "./schedulerRows.ts";
import { storedOverridesOf, storedSelectionOf } from "./ticketBrief.ts";
import { sessionRowMember, sessionRowText } from "./sessionRows.ts";
import { postgresTransaction } from "./pool.ts";

/** The digest either kind of bearer is keyed by, which is all the database holds of it. */
function workerSecretDigest(
  secret: AttemptCapabilitySecret | SessionBearerSecret,
): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

/** The verdict one run-evidence write answered with, refusing anything else. */
function workerRunStored(
  verdict: string | null | undefined,
  what: string,
): RunEvidenceStored {
  const stored = allRunEvidenceStored.find((known) => known === verdict);
  if (stored === undefined)
    throw new Error(
      `postgres worker plane: ${what} answered ${String(verdict)}`,
    );
  return stored;
}

interface WorkerAuthorityRow {
  readonly tenant: string | null;
  readonly project: string | null;
  readonly execution: string | null;
  readonly attempt: string | null;
  readonly generation: string | null;
  readonly task_kind: string | null;
  readonly manifest: string | null;
  readonly input_bundle: string | null;
  readonly input_bundle_digest: string | null;
  readonly live: boolean | null;
  readonly inputs: unknown;
}

function workerInput(
  row: Readonly<Record<string, unknown>>,
): WorkerInputReference {
  if (
    typeof row["ordinal"] !== "number" ||
    typeof row["kind"] !== "string" ||
    typeof row["reference"] !== "string"
  )
    throw new Error(
      "postgres worker plane: input reference has an invalid shape",
    );
  return {
    ordinal: projectRowCounter(
      String(row["ordinal"]),
      "input reference ordinal",
    ),
    kind: row["kind"],
    reference: row["reference"],
    ...(typeof row["digest"] === "string" ? { digest: row["digest"] } : {}),
  };
}

/** An attempt's input references as a read answers them, refused past their bound. */
function workerInputs(inputs: unknown): readonly WorkerInputReference[] {
  if (!Array.isArray(inputs) || inputs.length > inputBundleReferencesMax)
    throw new Error(
      "postgres worker plane: input references exceed their bound",
    );
  return inputs.map((input) =>
    workerInput(input as Readonly<Record<string, unknown>>),
  );
}

async function workerAuthenticate(
  pool: pg.Pool,
  secret: AttemptCapabilitySecret,
): Promise<WorkerAttemptAuthority | undefined> {
  const digest = createHash("sha256").update(secret, "utf8").digest("hex");
  const found = await pool.query<WorkerAuthorityRow>(
    sql`SELECT tenant,project,execution,attempt,generation::text AS generation,
               task_kind,manifest,input_bundle,input_bundle_digest,live,inputs
          FROM read_worker_attempt(${digest})`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  if (
    row.tenant === null ||
    row.project === null ||
    row.execution === null ||
    row.attempt === null ||
    row.generation === null ||
    row.task_kind === null ||
    row.manifest === null ||
    row.input_bundle === null ||
    row.input_bundle_digest === null ||
    row.live === null
  )
    throw new Error("postgres worker plane: authority has an invalid shape");
  return {
    partition: {
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    },
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(row.generation, "attempt generation"),
    live: row.live,
    taskKind: executionRowTaskKind(row.task_kind),
    manifest: asResultManifestId(row.manifest),
    inputBundle: row.input_bundle,
    inputBundleDigest: row.input_bundle_digest,
    inputs: workerInputs(row.inputs),
  };
}

export function postgresWorkerPlaneAuthority(
  pool: pg.Pool,
): WorkerPlaneAuthority {
  return { authenticate: (secret) => workerAuthenticate(pool, secret) };
}

interface WorkerTaskRow {
  readonly tenant: string | null;
  readonly project: string | null;
  readonly execution: string | null;
  readonly attempt: string | null;
  readonly generation: string | null;
  readonly ticket: string | null;
  readonly task: string | null;
  readonly task_kind: string | null;
  readonly stage: string | null;
  readonly source_request: string | null;
  readonly input_bundle: string | null;
  readonly input_bundle_digest: string | null;
  readonly configuration_revision: string | null;
  readonly configuration_digest: string | null;
  readonly requirement_identity: string | null;
  readonly requirement_digest: string | null;
  readonly live: boolean | null;
  readonly invocation: unknown;
  readonly inputs: unknown;
}

/** A recorded invocation, which the scheduler wrote in the shape of the pod document it came from. */
const workerTaskInvocationSchema = workTaskDocumentSchema
  .pick({
    profile: true,
    briefing: true,
    authority: true,
    credentialsListed: true,
    worker: true,
    targetRef: true,
    targetMerge: true,
    pushPathsRefused: true,
    handoffPaths: true,
  })
  .strict();

async function workerTask(
  pool: pg.Pool,
  secret: AttemptCapabilitySecret,
): Promise<WorkerTaskRead | undefined> {
  const found = await pool.query<WorkerTaskRow>(
    sql`SELECT tenant,project,execution,attempt,generation::text AS generation,
               ticket::text AS ticket,task::text AS task,task_kind,
               stage::text AS stage,source_request,input_bundle,input_bundle_digest,
               configuration_revision,configuration_digest,
               requirement_identity,requirement_digest,live,invocation,inputs
          FROM read_worker_task(${workerSecretDigest(secret)})`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  if (
    row.tenant === null ||
    row.project === null ||
    row.execution === null ||
    row.attempt === null ||
    row.generation === null ||
    row.ticket === null ||
    row.task === null ||
    row.task_kind === null ||
    row.source_request === null ||
    row.input_bundle === null ||
    row.input_bundle_digest === null ||
    row.configuration_revision === null ||
    row.configuration_digest === null ||
    row.requirement_identity === null ||
    row.requirement_digest === null ||
    row.live === null
  )
    throw new Error("postgres worker plane: task has an invalid shape");
  return {
    live: row.live,
    identity: {
      partition: {
        tenant: asTenantId(row.tenant),
        project: asProjectId(row.project),
      },
      execution: asExecutionId(row.execution),
      attempt: asAttemptId(row.attempt),
      generation: projectRowCounter(row.generation, "attempt generation"),
      ticket: asTicketId(projectRowCounter(row.ticket, "execution ticket")),
      task: asTaskId(projectRowCounter(row.task, "execution task")),
      taskKind: executionRowTaskKind(row.task_kind),
      ...taskRowStage(row.stage),
      sourceRequest: row.source_request,
      inputBundle: row.input_bundle,
      inputBundleDigest: row.input_bundle_digest,
      configurationRevision: row.configuration_revision,
      configurationDigest: row.configuration_digest,
      requirementIdentity: row.requirement_identity,
      requirementDigest: row.requirement_digest,
    },
    ...(row.invocation === null
      ? {}
      : { invocation: workerTaskInvocationSchema.parse(row.invocation) }),
    inputs: workerInputs(row.inputs),
  };
}

interface WorkerTaskWorkloadRow {
  readonly task_kind: string | null;
  readonly stage: string | null;
  readonly evaluator: string | null;
  readonly canonical: string | null;
  readonly overrides: string | null;
  readonly selection: string | null;
  readonly personal: boolean | null;
}

/** The name of the one workload of a catalog a task runs, or none where the revision is no catalog or names none there. */
function workerTaskWorkloadName(
  canonical: string,
  row: Pick<WorkerTaskWorkloadRow, "overrides" | "selection">,
  position: WorkloadTaskPosition,
): string | undefined {
  const configuration = JSON.parse(canonical) as unknown;
  if (!declaredConfigurationIsCatalog(configuration)) return undefined;
  return catalogNamedWorkloadTask(
    configuration,
    storedOverridesOf(row.overrides),
    storedSelectionOf(row.selection),
    position,
  )?.name;
}

async function workerTaskWorkload(
  pool: pg.Pool,
  secret: AttemptCapabilitySecret,
): Promise<WorkerTaskWorkload | undefined> {
  const found = await pool.query<WorkerTaskWorkloadRow>(
    sql`SELECT task_kind,stage::text AS stage,evaluator::text AS evaluator,
               canonical,overrides,selection,personal
          FROM read_worker_task_workload(${workerSecretDigest(secret)})`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  if (row.task_kind === null || row.canonical === null || row.personal === null)
    throw new Error(
      "postgres worker plane: task workload has an invalid shape",
    );
  const position = workloadTaskPositionOf(
    executionRowTaskKind(row.task_kind),
    taskRowStage(row.stage).stage,
    taskRowEvaluator(row.evaluator).evaluator,
  );
  if (position === undefined)
    throw new Error("postgres worker plane: evaluation names no evaluator");
  const workload = workerTaskWorkloadName(row.canonical, row, position);
  return {
    ...(position.taskKind === "Work"
      ? { taskKind: "Work" as const }
      : { taskKind: "Evaluation" as const, evaluator: position.evaluator }),
    ...(workload === undefined ? {} : { workload }),
    personal: row.personal,
    overridden: overridesNamed(storedOverridesOf(row.overrides)),
  };
}

interface SessionTaskRow {
  readonly tenant: string | null;
  readonly project: string | null;
  readonly session: string | null;
  readonly attempt: string | null;
  readonly generation: string | null;
  readonly kind: string;
  readonly credential_slot: string | null;
  readonly live: boolean | null;
  readonly invocation: unknown;
  readonly launch: unknown;
}

/** A recorded session invocation, which the scheduler wrote in the shape of the pod document it came from. */
const sessionTaskInvocationSchema = sessionTaskDocumentSchema
  .pick({
    capabilities: true,
    agentReference: true,
    authority: true,
    repository: true,
  })
  .strict();

/** What a pool-held attempt's claim recorded beside its invocation, which its runner is launched with nothing else to name. */
const sessionTaskLaunchSchema = sessionTaskDocumentSchema
  .pick({ api: true, bounds: true })
  .extend({ model: sessionTaskAnswerSchema.shape.model.unwrap() })
  .strict();

async function sessionTask(
  pool: pg.Pool,
  secret: SessionBearerSecret,
): Promise<SessionTaskRead | undefined> {
  const found = await pool.query<SessionTaskRow>(
    sql`SELECT tenant,project,session,attempt,generation::text AS generation,
               kind,credential_slot,live,invocation,launch
          FROM read_session_task(${workerSecretDigest(secret)})
         WHERE kind = 'Thread'`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  if (row.live === null)
    throw new Error("postgres worker plane: session task has no liveness");
  return {
    live: row.live,
    identity: {
      partition: {
        tenant: asTenantId(sessionRowText(row.tenant, "tenant")),
        project: asProjectId(sessionRowText(row.project, "project")),
      },
      session: asSessionId(sessionRowText(row.session, "session")),
      attempt: asSessionAttemptId(sessionRowText(row.attempt, "attempt")),
      generation: projectRowCounter(
        sessionRowText(row.generation, "generation"),
        "session attempt generation",
      ),
      kind: sessionRowMember(allSessionKinds, row.kind, "session kind"),
      credentialSlot: sessionRowText(row.credential_slot, "credential slot"),
    },
    ...(row.invocation === null
      ? {}
      : { invocation: sessionTaskInvocationSchema.parse(row.invocation) }),
    ...(row.launch === null
      ? {}
      : { launch: sessionTaskLaunchSchema.parse(row.launch) }),
  };
}

export function postgresWorkerTasks(pool: pg.Pool): WorkerTaskPort {
  return {
    work: (secret) => workerTask(pool, secret),
    workload: (secret) => workerTaskWorkload(pool, secret),
    session: (secret) => sessionTask(pool, secret),
  };
}

export function postgresWorkerAttemptHeartbeats(
  pool: pg.Pool,
): WorkerAttemptHeartbeatPort {
  return {
    heartbeat: async (secret, generation, leaseSecs) => {
      const digest = createHash("sha256").update(secret, "utf8").digest("hex");
      const answered = await pool.query<{ live: boolean | null }>(
        sql`SELECT heartbeat_worker_attempt(
          ${digest},${generation},${leaseSecs})::boolean AS live`,
      );
      return answered.rows[0]?.live === true;
    },
  };
}

export function postgresWorkerArtifactReservations(
  pool: pg.Pool,
): WorkerArtifactReservationPort {
  return {
    reserve: async (input) => {
      const secretDigest = createHash("sha256")
        .update(input.secret, "utf8")
        .digest("hex");
      const reserved = await pool.query<{ reserved: string | null }>(
        sql`SELECT reserve_worker_artifact(
          ${secretDigest},${input.path},${input.digest},${input.bytes})::text AS reserved`,
      );
      const verdict = reserved.rows[0]?.reserved;
      switch (verdict) {
        case "Reserved":
          return { reserved: "Reserved" };
        case "Conflict":
          return { reserved: "Conflict" };
        case "Fenced":
          return { reserved: "Fenced" };
        case "QuotaExceeded":
          return { reserved: "QuotaExceeded" };
        case undefined:
          throw new Error(
            "postgres worker plane: artifact reservation returned no verdict",
          );
        case null:
          throw new Error(
            "postgres worker plane: artifact reservation returned a null verdict",
          );
        default:
          throw new Error(
            `postgres worker plane: unknown artifact reservation ${String(verdict)}`,
          );
      }
    },
  };
}

export function postgresWorkerRunConfiguration(
  pool: pg.Pool,
): WorkerRunConfigurationPort {
  return {
    record: async (input) => {
      const stored = await pool.query<{ stored: string | null }>(
        sql`SELECT record_worker_run_configuration(
          ${workerSecretDigest(input.secret)},${input.generation},
          ${runConfigurationPath()},${input.digest},${input.bytes})::text AS stored`,
      );
      return workerRunStored(stored.rows[0]?.stored, "a run configuration");
    },
  };
}

export function postgresWorkerRunTranscript(
  pool: pg.Pool,
): WorkerRunTranscriptPort {
  return {
    record: async (input) => {
      const stored = await pool.query<{ stored: string | null }>(
        sql`SELECT record_worker_run_transcript_batch(
          ${workerSecretDigest(input.secret)},${input.generation},${input.batch},
          ${runTranscriptBatchPath(input.batch)},${input.digest},${input.bytes},
          ${input.events})::text AS stored`,
      );
      return workerRunStored(stored.rows[0]?.stored, "a transcript batch");
    },
  };
}

export function postgresWorkerRunTurns(pool: pg.Pool): WorkerRunTurnsPort {
  return {
    record: async (input) => {
      const recorded = await pool.query<{
        recorded: string | null;
        turns: string | null;
      }>(
        sql`SELECT recorded,turns::text AS turns FROM record_worker_run_turns(
          ${workerSecretDigest(input.secret)},${input.generation},
          ${JSON.stringify(input.turns)}::jsonb)`,
      );
      const row = recorded.rows[0];
      if (row?.recorded === "Conflict" || row?.recorded === "Fenced")
        return { recorded: row.recorded };
      if (row?.recorded !== "Recorded" || row.turns === null)
        throw new Error(
          `postgres worker plane: a run turn page answered ${String(row?.recorded)}`,
        );
      return {
        recorded: "Recorded",
        turnsRecorded: projectRowCounter(row.turns, "recorded run turns"),
      };
    },
  };
}

export function postgresWorkerRunContext(pool: pg.Pool): WorkerRunContextPort {
  return {
    record: async (input) => {
      const found = await pool.query<{ stored: string | null }>(
        sql`SELECT record_worker_run_context(
          ${workerSecretDigest(input.secret)},${input.generation},
          ${JSON.stringify(input.readings)}::jsonb)::text AS stored`,
      );
      const stored = workerRunStored(found.rows[0]?.stored, "a context page");
      if (stored === "QuotaExceeded")
        throw new Error(
          "postgres worker plane: a context page answered a quota it has none of",
        );
      return stored;
    },
  };
}

/**
 * A run's totals with the credential the run named, and in the same
 * transaction the account usage they arrived with under that credential,
 * wherever the totals are stored or already were, so a repeated post offers
 * its readings again and the boundary keeps whichever was observed later.
 */
export function postgresWorkerRunTotal(pool: pg.Pool): WorkerRunTotalPort {
  return {
    record: (input) =>
      postgresTransaction(pool, async (client) => {
        const digest = workerSecretDigest(input.secret);
        const totals = input.totals;
        const found = await client.query<{ stored: string | null }>(
          sql`SELECT record_worker_run_total(
            ${digest},${input.generation},${totals.turns},
            ${totals.durationMs},${totals.durationApiMs},${totals.tokensInput},
            ${totals.tokensOutput},${totals.tokensCacheCreation},
            ${totals.tokensCacheRead},${totals.costUsdMicros},${totals.costBasis},
            ${totals.permissionDenials},${totals.resultSubtype ?? null},
            ${totals.stopReason ?? null},
            ${JSON.stringify(totals.models)}::jsonb,
            ${totals.credential ?? null})::text AS stored`,
        );
        const stored = workerRunStored(found.rows[0]?.stored, "a run total");
        if (
          input.usage !== undefined &&
          (stored === "Stored" || stored === "AlreadyStored")
        )
          await client.query<{ recorded: string | null }>(
            sql`SELECT record_worker_run_usage(${digest},${input.generation},
              ${JSON.stringify(input.usage)}::jsonb,
              ${totals.credential ?? null})::text AS recorded`,
          );
        return stored;
      }),
  };
}

/**
 * Narrowing a live attempt to the label its own run ended under, and to the
 * credential not delivered and why where it names one, through the boundary
 * that already ends one; the lease sweep ends it either way.
 *
 * Which of the two boundaries is `runEndedLoss`'s answer to the label rather
 * than the pod's: `lose_worker_attempt` spends a retry because the attempt ran,
 * and `withdraw_worker_attempt` spends none because a provider that refused
 * every request held the work rather than failing it.
 */
export function postgresWorkerRunEnded(pool: pg.Pool): WorkerRunEndedPort {
  return {
    end: async (input) => {
      const digest = workerSecretDigest(input.secret);
      if (runEndedLoss(input.evidence) === "Withdrawn")
        return postgresTransaction(pool, (client) =>
          postgresWorkerRunEndedWithdrawn(client, digest, input),
        );
      const ended = await pool.query<{ ended: boolean | null }>(
        sql`SELECT lose_worker_attempt(${digest},
          ${input.generation},${input.evidence},
          ${input.absent?.credential ?? null},
          ${input.absent?.reason ?? null})::boolean AS ended`,
      );
      return ended.rows[0]?.ended === true;
    },
  };
}

/**
 * Withdrawing an attempt its run ended under a label that spends no retry, and
 * where that label is `RunRateLimited`, keeping that the provider refused the
 * account in the same transaction, with the limit where the run named one.
 */
async function postgresWorkerRunEndedWithdrawn(
  client: pg.PoolClient,
  digest: string,
  input: Parameters<WorkerRunEndedPort["end"]>[0],
): Promise<boolean> {
  const found = await client.query<{ withdrawn: boolean | null }>(
    sql`SELECT withdraw_worker_attempt(${digest},
      ${input.generation},${input.evidence})::boolean AS withdrawn`,
  );
  const withdrawn = found.rows[0]?.withdrawn === true;
  if (withdrawn && input.evidence === "RunRateLimited")
    await client.query<{ recorded: string | null }>(
      sql`SELECT record_worker_run_limit(${digest},${input.generation},
        ${input.limit?.window ?? null},${input.limit?.resetsAt ?? null},
        ${input.limit?.credential ?? null})::text AS recorded`,
    );
  return withdrawn;
}

interface WorkerResultRow {
  readonly terminalized: string | null;
  readonly outcome: string | null;
  readonly operation: string | null;
  readonly incident: string | null;
}

function workerTerminalized(row: WorkerResultRow): Terminalized {
  switch (row.terminalized) {
    case "Terminalized":
    case "AlreadyTerminal":
      if (
        (row.outcome !== "Passed" &&
          row.outcome !== "Failed" &&
          row.outcome !== "Blocked") ||
        row.operation === null
      )
        throw new Error(
          "postgres worker plane: terminal result omitted its settlement",
        );
      return {
        terminalized: row.terminalized,
        outcome: row.outcome,
        operation: asOperationId(row.operation),
      };
    case "Fenced":
    case "Cancelled":
    case "NotAdmitted":
      return { terminalized: row.terminalized };
    case "Conflicting":
      if (row.incident === null)
        throw new Error("postgres worker plane: conflict omitted its incident");
      return { terminalized: "Conflicting", incident: row.incident };
    case null:
      throw new Error(
        "postgres worker plane: terminal result omitted its verdict",
      );
    default:
      throw new Error(
        `postgres worker plane: unknown terminal result ${row.terminalized}`,
      );
  }
}

async function workerTerminalizeReport(
  pool: pg.Pool,
  secretDigest: string,
  report: AttemptReport,
): Promise<Terminalized> {
  const artifacts = [
    ...report.manifest.handoffs.map((artifact, index) => ({
      ordinal: index + 1,
      role: "Handoff",
      path: artifact.path,
      digest: artifact.digest,
      bytes: artifact.bytes,
    })),
    ...report.manifest.diagnostics.map((artifact, index) => ({
      ordinal: report.manifest.handoffs.length + index + 1,
      role: "Diagnostic",
      path: artifact.path,
      digest: artifact.digest,
      bytes: artifact.bytes,
    })),
  ];
  const operation = `completion-${randomUUID()}`;
  const source =
    report.manifest.source === undefined
      ? null
      : JSON.stringify(report.manifest.source);
  return postgresTransaction(pool, async (client) => {
    const result =
      report.treeHeld === false
        ? await client.query<WorkerResultRow>(
            sql`SELECT terminalized,outcome,operation,incident FROM submit_worker_result(
              ${secretDigest},${report.generation},${report.manifest.manifest},
              ${report.manifest.schemaVersion},${report.manifest.digest},${report.manifest.verdict},
              ${JSON.stringify(artifacts)}::jsonb,${source}::jsonb,${operation})`,
          )
        : await client.query<WorkerResultRow>(
            sql`SELECT terminalized,outcome,operation,incident FROM submit_worker_result(
              ${secretDigest},${report.generation},${report.manifest.manifest},
              ${report.manifest.schemaVersion},${report.manifest.digest},${report.manifest.verdict},
              ${JSON.stringify(artifacts)}::jsonb,${source}::jsonb,
              ${operation},${report.manifest.evaluatedTree ?? null})`,
          );
    const row = result.rows[0];
    if (row === undefined)
      throw new Error(
        "postgres worker plane: result boundary returned no outcome",
      );
    const terminalized = workerTerminalized(row);
    if (
      report.manifest.report !== undefined &&
      row.outcome !== "Blocked" &&
      (terminalized.terminalized === "Terminalized" ||
        terminalized.terminalized === "AlreadyTerminal")
    ) {
      const stored = await client.query<{ stored: boolean | null }>(
        sql`SELECT store_worker_result_report(
              ${secretDigest},${report.manifest.manifest},${report.manifest.report})::boolean AS stored`,
      );
      if (stored.rows[0]?.stored !== true)
        throw new Error("postgres worker plane: result report was refused");
    }
    return terminalized;
  });
}

export function postgresWorkerReportStore(
  pool: pg.Pool,
  secret: AttemptCapabilitySecret,
): Pick<ExecutionSchedulerStore, "attemptEnded" | "terminalize"> {
  const secretDigest = createHash("sha256")
    .update(secret, "utf8")
    .digest("hex");
  return {
    attemptEnded: async (
      _attempt,
      loss: AttemptLoss,
      evidence: AttemptEvidence,
    ) => {
      if (loss !== "Lost")
        throw new Error(
          "postgres worker plane: ingress may only lose a reporting attempt",
        );
      const ended = await pool.query<{ ended: boolean | null }>(
        sql`SELECT lose_worker_attempt(${secretDigest},${_attempt.generation},${evidence})::boolean AS ended`,
      );
      return ended.rows[0]?.ended === true;
    },
    terminalize: (report) =>
      workerTerminalizeReport(pool, secretDigest, report),
  };
}
