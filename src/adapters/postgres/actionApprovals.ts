/**
 * PostgreSQL reads for what was approved for a commit of the repository that
 * declares an action: the live binding declaring it with its newest success,
 * the tickets landed in that binding, and the approval positions of the cycle
 * each landed through.
 *
 * THE BINDING AND THE LANDINGS ARE READ THROUGH DOORS, since the rows they are
 * read from are the project's bindings and the finalizer's.
 *
 * A POSITION IS ITS NEWEST EXECUTION in the landed cycle, as the approval's
 * own read orders runs, and what that execution's approval asks is read as
 * the approval's own read reads it (`./nativeReads.ts`).
 */

import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import { asTicketId, type TicketId } from "../../domain/ids.ts";
import type {
  ActionApprovalsDeclared,
  ActionApprovalsLanded,
  ActionApprovalsPosition,
  ActionApprovalsStore,
} from "../../interpreter/actionApprovals.ts";
import {
  asGitObjectId,
  asRepositoryId,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import {
  asRecoveryEpoch,
  type Partition,
} from "../../interpreter/projectStore.ts";
import type { RepositoryActionId } from "../../interpreter/repositoryAction.ts";
import { evaluationApprovalsAsked } from "./nativeReads.ts";
import { projectRowCounter } from "./rows.ts";

async function actionApprovalsDeclared(
  pool: pg.Pool,
  partition: Partition,
  action: RepositoryActionId,
): Promise<ActionApprovalsDeclared | undefined> {
  const found = await pool.query<{
    repository: string | null;
    recovery_epoch: string | null;
    success: string | null;
  }>(
    sql`SELECT d.repository,d.recovery_epoch,
               (SELECT s.repository_commit FROM action_observation s
                 WHERE s.tenant=${partition.tenant} AND s.project=${partition.project}
                   AND s.action=${action} AND s.outcome='Succeeded'
                 ORDER BY s.ordinal DESC LIMIT 1) AS success
          FROM read_action_declaring_binding(${partition.tenant},${partition.project},${action}) d`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  if (found.rows.length > 1)
    throw new Error("action approvals read: an action declared twice");
  if (row.repository === null || row.recovery_epoch === null)
    throw new Error("action approvals read: a partial declaring binding");
  return {
    repository: {
      partition,
      repository: asRepositoryId(row.repository),
      recoveryEpoch: asRecoveryEpoch(row.recovery_epoch),
    },
    ...(row.success === null ? {} : { success: asGitObjectId(row.success) }),
  };
}

async function actionApprovalsLanded(
  pool: pg.Pool,
  partition: Partition,
  repository: RepositoryId,
  count: number,
): Promise<readonly ActionApprovalsLanded[]> {
  const found = await pool.query<{
    ticket: string | null;
    repository_commit: string | null;
    work_cycle: string | null;
  }>(
    sql`SELECT l.ticket::text AS ticket,l.repository_commit,
               l.work_cycle::text AS work_cycle
          FROM read_repository_landed_tickets(${partition.tenant},${partition.project},${repository},${count}::integer) l`,
  );
  return found.rows.map((row) => {
    if (
      row.ticket === null ||
      row.repository_commit === null ||
      row.work_cycle === null
    )
      throw new Error("action approvals read: a partial landing");
    return {
      ticket: asTicketId(projectRowCounter(row.ticket, "landed ticket")),
      commit: asGitObjectId(row.repository_commit),
      workCycle: projectRowCounter(row.work_cycle, "landed work cycle"),
    };
  });
}

async function actionApprovalsPositions(
  pool: pg.Pool,
  partition: Partition,
  landed: readonly ActionApprovalsLanded[],
): Promise<ReadonlyMap<TicketId, readonly ActionApprovalsPosition[]>> {
  if (landed.length === 0) return new Map();
  const found = await pool.query<{
    ticket: string;
    action: string;
    approve: boolean;
  }>(
    sql`SELECT q.ticket::text AS ticket,a.action,
               (a.state='Resolved' AND a.resolution='Approve') AS approve
          FROM unnest(${landed.map((each) => each.ticket)}::bigint[],
                      ${landed.map((each) => each.workCycle)}::bigint[])
            AS q(ticket,cycle)
          CROSS JOIN LATERAL (
            SELECT DISTINCT ON (k.stage,k.evaluator) e.execution
              FROM execution e
              JOIN execution_request_task k
                ON k.tenant=e.tenant AND k.project=e.project
               AND k.request=e.source_request AND k.task=e.task
             WHERE e.tenant=${partition.tenant} AND e.project=${partition.project}
               AND e.ticket=q.ticket AND k.kind='Evaluation' AND k.cycle=q.cycle
             ORDER BY k.stage,k.evaluator,k.generation DESC,e.task DESC) x
          JOIN native_action a
            ON a.tenant=${partition.tenant} AND a.project=${partition.project}
           AND a.execution=x.execution AND a.kind='EvaluationApproval'
         ORDER BY q.ticket,a.action`,
  );
  const asked = await evaluationApprovalsAsked(
    pool,
    partition,
    found.rows.map((row) => ({
      action: row.action,
      kind: "EvaluationApproval",
    })),
  );
  const positions = new Map<TicketId, ActionApprovalsPosition[]>();
  for (const row of found.rows) {
    const approval = asked.get(row.action);
    if (approval === undefined)
      throw new Error("action approvals read: an approval asks nothing");
    const ticket = asTicketId(projectRowCounter(row.ticket, "approval ticket"));
    const listed = positions.get(ticket) ?? [];
    listed.push({
      approve: row.approve,
      approvers: approval.approvers,
      ...(approval.destructive === undefined
        ? {}
        : { destructive: approval.destructive }),
      ...(approval.changesAt === undefined
        ? {}
        : { changesAt: approval.changesAt }),
    });
    positions.set(ticket, listed);
  }
  return positions;
}

export function postgresActionApprovals(pool: pg.Pool): ActionApprovalsStore {
  return {
    declared: (partition, action) =>
      actionApprovalsDeclared(pool, partition, action),
    landed: (partition, repository, count) =>
      actionApprovalsLanded(pool, partition, repository, count),
    positions: (partition, landed) =>
      actionApprovalsPositions(pool, partition, landed),
  };
}
