import { sql } from "@ts-safeql/sql-tag";
import { randomUUID } from "node:crypto";
import type pg from "pg";

import { asTicketId } from "../../domain/ids.ts";
import type {
  RateLimitedTicket,
  RateLimitResume,
  RunnerLossResume,
  RunnerLossResumed,
  RunnerLostTicket,
} from "../../interpreter/executionScheduler.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import { asProjectId, asTenantId } from "../../interpreter/projectStore.ts";
import { projectRowCounter } from "./rows.ts";
import { schedulerRole } from "./schema.ts";

interface RunnerLostTicketRow {
  readonly tenant: string | null;
  readonly project: string | null;
  readonly ticket: string | null;
}

export async function schedulerRunnerLostTickets(
  pool: pg.Pool,
  lossesMax: number,
  ticketsMax: number,
): Promise<readonly RunnerLostTicket[]> {
  const found = await pool.query<RunnerLostTicketRow>(
    sql`SELECT tenant, project, ticket::text AS ticket
          FROM runner_lost_tickets(${lossesMax}::bigint, ${ticketsMax}::integer)`,
  );
  return found.rows.map((row) => schedulerResumeTicket(row, "lost ticket"));
}

export async function schedulerRateLimitedTickets(
  pool: pg.Pool,
  lossesMax: number,
  rateLimitsMax: number,
  ticketsMax: number,
): Promise<readonly RateLimitedTicket[]> {
  const found = await pool.query<RunnerLostTicketRow>(
    sql`SELECT tenant, project, ticket::text AS ticket
          FROM rate_limited_tickets(${lossesMax}::bigint,
            ${rateLimitsMax}::bigint, ${ticketsMax}::integer)`,
  );
  return found.rows.map((row) =>
    schedulerResumeTicket(row, "rate-limited ticket"),
  );
}

function schedulerResumeTicket(
  row: RunnerLostTicketRow,
  label: string,
): RunnerLostTicket {
  if (row.tenant === null || row.project === null || row.ticket === null)
    throw new Error(`postgres scheduler: a ${label} names no ticket`);
  return {
    partition: {
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    },
    ticket: asTicketId(projectRowCounter(row.ticket, label)),
  };
}

interface RunnerLossResumeRow {
  readonly result: string | null;
  readonly operation: string | null;
}

function schedulerResumeOperation(row: RunnerLossResumeRow): string {
  if (row.operation === null)
    throw new Error(
      `postgres scheduler: an answer the mailbox kept as ${String(row.result)} names no operation`,
    );
  return row.operation;
}

export async function schedulerResumeRunnerLoss(
  pool: pg.Pool,
  resume: RunnerLossResume,
): Promise<RunnerLossResumed> {
  const { partition, ticket } = resume.ticket;
  const operation = `resume-${randomUUID()}`;
  const submitted = await pool.query<RunnerLossResumeRow>(
    sql`SELECT result, operation FROM submit_runner_loss_resume(
          ${partition.tenant},${partition.project},${ticket}::bigint,
          ${resume.lossesMax}::bigint,${operation},${schedulerRole},
          ${resume.mailbox.ordinarySoftLimit}::bigint,
          ${resume.mailbox.mailboxHardLimit}::bigint)`,
  );
  return schedulerResumeAnswered(submitted.rows);
}

export async function schedulerResumeRateLimit(
  pool: pg.Pool,
  resume: RateLimitResume,
): Promise<RunnerLossResumed> {
  const { partition, ticket } = resume.ticket;
  const operation = `resume-${randomUUID()}`;
  const submitted = await pool.query<RunnerLossResumeRow>(
    sql`SELECT result, operation FROM submit_rate_limit_resume(
          ${partition.tenant},${partition.project},${ticket}::bigint,
          ${resume.lossesMax}::bigint,${resume.rateLimitsMax}::bigint,
          ${operation},${schedulerRole},
          ${resume.mailbox.ordinarySoftLimit}::bigint,
          ${resume.mailbox.mailboxHardLimit}::bigint)`,
  );
  return schedulerResumeAnswered(submitted.rows);
}

function schedulerResumeAnswered(
  rows: readonly RunnerLossResumeRow[],
): RunnerLossResumed {
  const row = rows[0];
  if (row === undefined || rows.length !== 1)
    throw new Error(
      `postgres scheduler: the resume door returned ${String(rows.length)} rows`,
    );
  switch (row.result) {
    case "Accepted":
      return {
        resumed: "Submitted",
        operation: asOperationId(schedulerResumeOperation(row)),
      };
    case "Original":
      return {
        resumed: "AlreadySubmitted",
        operation: asOperationId(schedulerResumeOperation(row)),
      };
    case "NotResumable":
      return { resumed: "NotResumable" };
    case "Backpressure":
    case "Unavailable":
      return { resumed: "Backpressure" };
    case "NotAdmitted":
      return { resumed: "NotAdmitted" };
    case null:
    default:
      throw new Error(
        `postgres scheduler: the resume door answered ${String(row.result)}`,
      );
  }
}
