import { sql } from "@ts-safeql/sql-tag";
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";

import { resultManifestSchemaVersion } from "../../contract/workerDocuments.ts";
import { assertNever } from "../../domain/assertNever.ts";
import { asTicketId } from "../../domain/ids.ts";
import {
  allExecutionOutcomes,
  asAttemptId,
  asExecutionId,
  executionOwnsSlot,
  type AttemptOpening,
  type ExecutionId,
  type LogicalExecution,
  type Terminalized,
} from "../../interpreter/executionScheduler.ts";
import {
  acceptResultManifest,
  asResultManifestId,
  type ResultManifest,
} from "../../interpreter/resultManifest.ts";
import {
  allVerdictCarryStacks,
  verdictCarryReevaluation,
  verdictCarryRunsCommands,
  verdictCarrySource,
  type VerdictCarryEarlier,
  type VerdictCarryStack,
  type VerdictCarryTask,
} from "../../interpreter/verdictCarry.ts";
import { projectRowCounter } from "./rows.ts";
import {
  schedulerEvidence,
  schedulerRecordIncident,
  schedulerSettle,
  schedulerSettledAlready,
  schedulerTerminalStanding,
} from "./schedulerCompletion.ts";
import {
  executionRowTaskKind,
  schedulerRowWorkloadTask,
  type ExecutionRow,
} from "./schedulerRows.ts";

const schedulerCarryCandidatesMax = 64;

interface CarryRow {
  readonly execution: string;
  readonly stage: string;
  readonly evaluator: string;
  readonly cycle: string;
  readonly generation: string | null;
  readonly outcome: string | null;
  readonly workload_digest: string | null;
  readonly handoffs: string;
  readonly change_identity: string | null;
  readonly stack: string | null;
}

function schedulerCarryStack(value: string | null): VerdictCarryStack {
  const found = allVerdictCarryStacks.find((stack) => stack === value);
  if (found === undefined)
    throw new Error(
      `postgres scheduler: ${String(value)} is not a stack answer this code knows`,
    );
  return found;
}

function schedulerCarryTask(
  row: CarryRow,
  ticket: ExecutionRow["ticket"],
): VerdictCarryTask {
  return {
    execution: asExecutionId(row.execution),
    ticket: asTicketId(projectRowCounter(ticket, "carry ticket")),
    stage: projectRowCounter(row.stage, "carry stage"),
    evaluator: projectRowCounter(row.evaluator, "carry evaluator"),
    workCycle: projectRowCounter(row.cycle, "carry work cycle"),
    generation: projectRowCounter(row.generation ?? "", "carry generation"),
    workloadDigest: row.workload_digest ?? undefined,
    changeIdentity: row.change_identity ?? undefined,
    stack: schedulerCarryStack(row.stack),
  };
}

function schedulerCarryEarlier(
  row: CarryRow,
  ticket: ExecutionRow["ticket"],
): VerdictCarryEarlier {
  return {
    ...schedulerCarryTask(row, ticket),
    outcome: allExecutionOutcomes.find((outcome) => outcome === row.outcome),
    handoffs: projectRowCounter(row.handoffs, "carry handoffs"),
  };
}

async function schedulerCarryRows(
  client: pg.PoolClient,
  row: ExecutionRow,
): Promise<readonly CarryRow[]> {
  const found = await client.query<CarryRow>(
    sql`SELECT e.execution, t.stage::text AS stage, t.evaluator::text AS evaluator,
               t.cycle::text AS cycle, t.generation::text AS generation,
               e.outcome, e.workload_digest,
               (SELECT count(*) FROM execution_result_artifact x
                 WHERE x.tenant = e.tenant AND x.project = e.project
                   AND x.manifest = e.result_manifest AND x.role = 'Handoff')::text AS handoffs,
               (SELECT b.reference_id FROM input_bundle_reference b
                 WHERE b.tenant = q.tenant AND b.project = q.project
                   AND b.bundle = q.input_bundle AND b.reference_kind = 'ChangeIdentity'
                 ORDER BY b.ordinal LIMIT 1) AS change_identity,
               ticket_cycle_beneath_landed(e.tenant, e.project, e.ticket, t.cycle)::text AS stack
          FROM execution e
          JOIN execution_request q
            ON q.tenant = e.tenant AND q.project = e.project AND q.request = e.source_request
          JOIN execution_request_task t
            ON t.tenant = e.tenant AND t.project = e.project
           AND t.request = e.source_request AND t.task = e.task
          JOIN execution_request_task c
            ON c.tenant = e.tenant AND c.project = e.project
           AND c.request = ${row.source_request} AND c.task = ${row.task}::bigint
         WHERE e.tenant = ${row.tenant} AND e.project = ${row.project}
           AND e.ticket = ${row.ticket}::bigint AND t.kind = 'Evaluation'
           AND t.stage = c.stage AND t.evaluator = c.evaluator
           AND (e.execution = ${row.execution} OR t.cycle < c.cycle)
         ORDER BY e.execution = ${row.execution} DESC, t.cycle DESC, t.generation DESC, e.execution
         LIMIT ${schedulerCarryCandidatesMax + 1}`,
  );
  return found.rows;
}

async function schedulerCarryQueueChecksFailedCycle(
  client: pg.PoolClient,
  row: ExecutionRow,
): Promise<number | undefined> {
  const found = await client.query<{ cycle: string | null }>(
    sql`SELECT max(w.cycle)::text AS cycle
          FROM execution_request q
          JOIN execution_request_task w
            ON w.tenant = q.tenant AND w.project = q.project
           AND w.request = q.request AND w.kind = 'Work'
          JOIN execution_request_task c
            ON c.tenant = q.tenant AND c.project = q.project
           AND c.request = ${row.source_request} AND c.task = ${row.task}::bigint
         WHERE q.tenant = ${row.tenant} AND q.project = ${row.project}
           AND q.ticket = ${row.ticket}::bigint AND q.kind = 'SpawnWork'
           AND w.cycle <= c.cycle
           AND EXISTS (SELECT 1 FROM input_bundle_reference a
                         JOIN finalization_attempt f
                           ON f.tenant = a.tenant AND f.project = a.project
                          AND f.attempt = a.reference_id
                        WHERE a.tenant = q.tenant AND a.project = q.project
                          AND a.bundle = q.input_bundle
                          AND a.reference_kind = 'FinalizationAttempt'
                          AND f.failure_kind = 'QueueChecksFailed')`,
  );
  const cycle = found.rows[0]?.cycle ?? null;
  return cycle === null
    ? undefined
    : projectRowCounter(cycle, "carry queue checks failure cycle");
}

export async function schedulerCarrySource(
  client: pg.PoolClient,
  row: ExecutionRow,
): Promise<ExecutionId | undefined> {
  const kind = executionRowTaskKind(row.task_kind);
  if (kind !== "Evaluation") return undefined;
  const task = schedulerRowWorkloadTask(row, kind);
  const reevaluate = verdictCarryReevaluation(task);
  if (reevaluate === "Always") return undefined;
  const rows = await schedulerCarryRows(client, row);
  const queueChecksFailedCycle = await schedulerCarryQueueChecksFailedCycle(
    client,
    row,
  );
  const [launching, ...earlier] = rows;
  if (launching?.execution !== row.execution)
    throw new Error(
      `postgres scheduler: the carry read did not find execution ${row.execution} itself`,
    );
  return verdictCarrySource(
    {
      ...schedulerCarryTask(launching, row.ticket),
      reevaluate,
      runsCommands: verdictCarryRunsCommands(task),
      queueChecksFailedCycle,
    },
    earlier.map((each) => schedulerCarryEarlier(each, row.ticket)),
  );
}

async function schedulerCarriedResult(
  client: pg.PoolClient,
  execution: LogicalExecution,
  source: ExecutionId,
): Promise<{ readonly passed: boolean; readonly report: string }> {
  const found = await client.query<{
    outcome: string | null;
    report: string | null;
  }>(
    sql`SELECT s.outcome, r.report
          FROM execution s
          LEFT JOIN execution_result_report r
            ON r.tenant = s.tenant AND r.project = s.project AND r.manifest = s.result_manifest
         WHERE s.tenant = ${execution.partition.tenant}
           AND s.project = ${execution.partition.project}
           AND s.execution = ${source} AND s.ticket = ${execution.ticket}`,
  );
  const row = found.rows[0];
  return {
    passed: row?.outcome === "Passed",
    report:
      row?.report ??
      `The passing verdict of ${source} was carried, and it kept no report.`,
  };
}

async function schedulerCarriedAttempt(
  client: pg.PoolClient,
  opening: AttemptOpening,
): Promise<{ readonly attempt: string; readonly manifest: string }> {
  const attempt = `attempt-${randomUUID()}`;
  const manifest = `manifest-${randomUUID()}`;
  const opened = await client.query(
    sql`WITH numbered AS (
          UPDATE execution SET attempt_next = attempt_next + 1
           WHERE tenant = ${opening.partition.tenant} AND project = ${opening.partition.project}
             AND execution = ${opening.execution}
          RETURNING attempt_next - 1 AS attempt_number)
        INSERT INTO execution_attempt
          (tenant, project, execution, attempt, attempt_number, recovery_epoch,
           state, ended_at, capability, manifest, runtime)
        SELECT ${opening.partition.tenant}, ${opening.partition.project}, ${opening.execution},
               ${attempt}, attempt_number, ${opening.epoch}, 'Carried', now(),
               ${`capability-${randomUUID()}`}, ${manifest}, ${opening.runtime}
          FROM numbered`,
  );
  if (opened.rowCount !== 1)
    throw new Error(
      `postgres scheduler: carrying a verdict to ${opening.execution} opened no attempt`,
    );
  return { attempt, manifest };
}

function schedulerCarriedManifest(
  execution: LogicalExecution,
  attempt: { readonly attempt: string; readonly manifest: string },
  report: string,
): ResultManifest {
  const accepted = acceptResultManifest(
    {
      partition: execution.partition,
      execution: execution.execution,
      attempt: asAttemptId(attempt.attempt),
    },
    asResultManifestId(attempt.manifest),
    JSON.stringify({
      version: resultManifestSchemaVersion,
      verdict: "Pass",
      report,
      handoffs: [],
      diagnostics: [],
      source: null,
    }),
    (canonical) => createHash("sha256").update(canonical).digest("hex"),
  );
  if (accepted.accepted === "Rejected")
    throw new Error(
      `postgres scheduler: the carried manifest this adapter composes was refused as ${accepted.code}`,
    );
  return accepted.manifest;
}

export async function schedulerCarryVerdict(
  client: pg.PoolClient,
  opening: AttemptOpening,
  source: ExecutionId,
): Promise<Terminalized> {
  const standing = await schedulerTerminalStanding(
    client,
    opening.partition,
    opening.execution,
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
  const execution = standing.execution;
  if (execution.attemptsOpened !== 0 || !executionOwnsSlot(execution.status))
    return { terminalized: "Fenced" };
  const carried = await schedulerCarriedResult(client, execution, source);
  if (!carried.passed)
    return {
      terminalized: "Conflicting",
      incident: await schedulerRecordIncident(
        client,
        execution.partition,
        "ImpossibleState",
        schedulerEvidence.CarriedUnpassed,
        { execution: execution.execution },
      ),
    };
  const attempt = await schedulerCarriedAttempt(client, opening);
  const settled = await schedulerSettle(
    client,
    execution,
    schedulerCarriedManifest(execution, attempt, carried.report),
  );
  if (settled.terminalized === "Terminalized")
    await client.query(
      sql`INSERT INTO execution_verdict_carry (tenant, project, execution, source_execution)
          VALUES (${execution.partition.tenant}, ${execution.partition.project},
                  ${execution.execution}, ${source})`,
    );
  return settled;
}
