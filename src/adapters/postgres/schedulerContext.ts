import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  executionSchedulerDefaults,
  type ExecutionSchedulerConfig,
} from "../../interpreter/executionScheduler.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type {
  BacklogVerdict,
  ExecutionBacklogGuard,
} from "../../interpreter/schedulerContext.ts";
import { projectRowCounter } from "./rows.ts";

interface BacklogRow {
  readonly project_backlog: string | null;
  readonly installation_backlog: string | null;
}

function schedulerContextCounter(value: string | null, what: string): number {
  if (value === null) {
    throw new Error(
      `postgres scheduler context: ${what} came back as no count`,
    );
  }
  return projectRowCounter(value, what);
}

async function postgresBacklogVerdict(
  pool: pg.Pool,
  config: ExecutionSchedulerConfig,
  partition: Partition,
): Promise<BacklogVerdict> {
  const found = await pool.query<BacklogRow>(
    sql`SELECT project_backlog::text, installation_backlog::text
          FROM execution_backlog(${partition.tenant}, ${partition.project})`,
  );
  const row = found.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres scheduler context: ${partition.tenant}/${partition.project} reported no backlog at all`,
    );
  }
  const retryAfterSeconds = config.backlogRetryAfterSeconds;
  if (
    schedulerContextCounter(row.project_backlog, "project backlog") >=
    config.projectBacklogMax
  ) {
    return { admits: "Backlogged", scope: "Project", retryAfterSeconds };
  }
  if (
    schedulerContextCounter(row.installation_backlog, "installation backlog") >=
    config.installationBacklogMax
  ) {
    return { admits: "Backlogged", scope: "Installation", retryAfterSeconds };
  }
  return { admits: "Admits" };
}

export function postgresExecutionBacklogGuard(
  pool: pg.Pool,
  config: ExecutionSchedulerConfig = executionSchedulerDefaults,
): ExecutionBacklogGuard {
  return {
    admitsDispatch: (partition) =>
      postgresBacklogVerdict(pool, config, partition),
  };
}
