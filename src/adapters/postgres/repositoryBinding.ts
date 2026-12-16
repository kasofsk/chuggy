import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import { projectRepositoriesAnsweredMax } from "../../contract/http.ts";

import { postgresOwnershipEpoch } from "./ownership.ts";
import { postgresTransaction } from "./pool.ts";

import {
  asRepositoryId,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../interpreter/projectStore.ts";
import type { RepositoryBindingListing } from "../../interpreter/repositoryConfiguration.ts";
import type {
  ProjectNorthStarPort,
  ProjectNorthStarRead,
  ReadOnlyRepositoriesPort,
  ReadOnlyRepositoriesRead,
} from "../../interpreter/taskBriefing.ts";
import {
  asRepositoryFinalization,
  type ProjectRepositoryBindings,
  type ProjectRepositoryBound,
  type ProjectRepositoryLandingOutcome,
  type ProjectRepositoryLandingStore,
  type ProjectRepositoryRetirementOutcome,
  type ProjectRepositoryRetirementStore,
  type RepositoryBindingAdministration,
  type RepositoryBindingOutcome,
  type RepositoryFinalization,
} from "../../interpreter/repositoryBinding.ts";

const allOutcomes: readonly RepositoryBindingOutcome[] = [
  "Bound",
  "AlreadyBound",
  "OperationConflict",
  "RecoveryEpochMismatch",
  "RepositoryBoundElsewhere",
];

const projectAbsentCode = "23503";
const projectAbsentMessage = "repository binding project is absent";

function repositoryBindingProjectAbsent(failure: unknown): boolean {
  return (
    typeof failure === "object" &&
    failure !== null &&
    "code" in failure &&
    failure.code === projectAbsentCode &&
    "message" in failure &&
    failure.message === projectAbsentMessage
  );
}

interface ProjectRepositoryBoundRow {
  readonly repository: string | null;
  readonly bound_at: string | null;
  readonly landing_kind: string | null;
  readonly landing_mode: string | null;
  readonly landing_policy: string | null;
  readonly pipelines_writable: boolean | null;
  readonly pipelines_runnable: boolean | null;
  readonly retired_at: string | null;
}

function projectRepositoryBoundOf(
  row: ProjectRepositoryBoundRow,
): ProjectRepositoryBound {
  if (
    row.repository === null ||
    row.bound_at === null ||
    row.landing_kind === null ||
    row.pipelines_writable === null ||
    row.pipelines_runnable === null
  )
    throw new Error("repository binding: a binding is half a row");
  return {
    repository: asRepositoryId(row.repository),
    boundAt: row.bound_at,
    landing: asRepositoryFinalization({
      kind: row.landing_kind,
      mode: row.landing_mode ?? undefined,
      policy: row.landing_policy ?? undefined,
    }),
    pipelinesWritable: row.pipelines_writable,
    pipelinesRunnable: row.pipelines_runnable,
    ...(row.retired_at === null ? {} : { retiredAt: row.retired_at }),
  };
}

export function postgresProjectRepositoryBindings(
  pool: pg.Pool,
): ProjectRepositoryBindings {
  return {
    bindings: async (
      partition: Partition,
    ): Promise<readonly ProjectRepositoryBound[]> => {
      const found = await pool.query<ProjectRepositoryBoundRow>(
        sql`SELECT repository,to_char(bound_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS bound_at,landing_kind,landing_mode,landing_policy,
                   pipelines_writable,pipelines_runnable,to_char(retired_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS retired_at
              FROM list_project_repository_bindings(
                ${partition.tenant},${partition.project},
                ${projectRepositoriesAnsweredMax})`,
      );
      return found.rows.map(projectRepositoryBoundOf);
    },
  };
}

export function postgresReadOnlyRepositories(
  pool: pg.Pool,
): ReadOnlyRepositoriesPort {
  return {
    repositories: async (
      partition,
      execution,
    ): Promise<ReadOnlyRepositoriesRead> => {
      let found: pg.QueryResult<ReadOnlyRepositoryRow>;
      try {
        found = await pool.query<ReadOnlyRepositoryRow>(
          sql`SELECT l.repository,l.pipelines_writable,
                     EXISTS (
                       SELECT 1
                         FROM execution e
                         JOIN execution_request q
                           ON q.tenant=e.tenant AND q.project=e.project
                          AND q.request=e.source_request
                         JOIN input_bundle_reference b
                           ON b.tenant=q.tenant AND b.project=q.project
                          AND b.bundle=q.input_bundle AND b.reference_kind='Repository'
                        WHERE e.tenant=${partition.tenant} AND e.project=${partition.project}
                          AND e.execution=${execution}
                          AND b.reference_id=l.repository) AS own
                FROM list_project_repository_bindings(
                  ${partition.tenant},${partition.project},
                  ${projectRepositoriesAnsweredMax}) l
               WHERE l.retired_at IS NULL
               ORDER BY l.bound_at,l.repository`,
        );
      } catch {
        return { read: "Unavailable" };
      }
      return postgresReadOnlyRepositoriesRead(found.rows);
    },
  };
}

export function postgresProjectNorthStar(pool: pg.Pool): ProjectNorthStarPort {
  return {
    northStar: async (partition): Promise<ProjectNorthStarRead> => {
      let found: pg.QueryResult<{ north_star: string | null }>;
      try {
        found = await pool.query<{ north_star: string | null }>(
          sql`SELECT north_star
                FROM selector_project_settings
               WHERE tenant=${partition.tenant} AND project=${partition.project}`,
        );
      } catch {
        return { read: "Unavailable" };
      }
      const northStar = found.rows[0]?.north_star ?? null;
      return northStar === null
        ? { read: "NorthStar" }
        : { read: "NorthStar", northStar };
    },
  };
}

interface ReadOnlyRepositoryRow {
  readonly repository: string | null;
  readonly pipelines_writable: boolean | null;
  readonly own: boolean;
}

function postgresReadOnlyRepositoriesRead(
  rows: readonly ReadOnlyRepositoryRow[],
): ReadOnlyRepositoriesRead {
  const repositories: RepositoryId[] = [];
  let pipelinesWritable: boolean | undefined;
  for (const row of rows) {
    if (row.repository === null || row.pipelines_writable === null)
      throw new Error("repository binding: a binding is half a row");
    if (!row.own) repositories.push(asRepositoryId(row.repository));
    else
      pipelinesWritable = (pipelinesWritable ?? true) && row.pipelines_writable;
  }
  return {
    read: "Repositories",
    repositories,
    ...(pipelinesWritable === undefined ? {} : { pipelinesWritable }),
  };
}

export function postgresRepositoryBindingListing(
  pool: pg.Pool,
): RepositoryBindingListing {
  return {
    bindings: async (max: number) => {
      const found = await pool.query<{
        tenant: string | null;
        project: string | null;
        repository: string | null;
        bound_at: string | null;
      }>(
        sql`SELECT tenant,project,repository,to_char(bound_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS bound_at
              FROM list_repository_bindings(${max})`,
      );
      return found.rows.map((row) => {
        if (
          row.tenant === null ||
          row.project === null ||
          row.repository === null ||
          row.bound_at === null
        )
          throw new Error("repository binding: a binding is half a row");
        return {
          partition: {
            tenant: asTenantId(row.tenant),
            project: asProjectId(row.project),
          },
          repository: asRepositoryId(row.repository),
          boundAt: row.bound_at,
        };
      });
    },
  };
}

export function postgresRepositoryBinding(
  pool: pg.Pool,
): RepositoryBindingAdministration {
  return {
    writer: async () => {
      const found = await pool.query<{
        writer_role: string | null;
        can_execute: boolean | null;
      }>(
        sql`SELECT current_user::text AS writer_role,
          has_function_privilege(current_user,
            'bind_project_repository(text,text,text,text,text,text,text)',
            'EXECUTE')::boolean AS can_execute`,
      );
      const row = found.rows[0];
      if (row?.writer_role === undefined || row.writer_role === null)
        throw new Error("repository binding: the server named no current role");
      return { role: row.writer_role, canExecute: row.can_execute === true };
    },
    currentRecoveryEpoch: () =>
      postgresTransaction(pool, postgresOwnershipEpoch),
    bind: async (command) => {
      let result: pg.QueryResult<{ outcome: string | null }>;
      try {
        result = await pool.query<{ outcome: string | null }>(
          sql`SELECT bind_project_repository(
            ${command.partition.tenant},${command.partition.project},
            ${command.repository},${command.recoveryEpoch},${command.operation},
            ${command.authority.kind},${command.authority.subject})::text AS outcome`,
        );
      } catch (failure) {
        if (repositoryBindingProjectAbsent(failure)) return "ProjectAbsent";
        throw failure;
      }
      const outcome = result.rows[0]?.outcome;
      if (
        outcome === null ||
        outcome === undefined ||
        !allOutcomes.includes(outcome as RepositoryBindingOutcome)
      )
        throw new Error(
          `repository binding: unknown outcome ${String(outcome)}`,
        );
      return outcome as RepositoryBindingOutcome;
    },
  };
}

const bindingIncompleteWriteCodes: readonly string[] = ["57014", "40P01"];

function repositoryBindingWriteIncomplete(failure: unknown): boolean {
  if (typeof failure !== "object" || failure === null) return false;
  const code = (failure as { readonly code?: unknown }).code;
  return typeof code === "string" && bindingIncompleteWriteCodes.includes(code);
}

interface ProjectRepositoryWrittenRow extends ProjectRepositoryBoundRow {
  readonly outcome: string | null;
}

function postgresRepositoryLandingOutcome(
  row: ProjectRepositoryWrittenRow | undefined,
): ProjectRepositoryLandingOutcome {
  if (row === undefined)
    throw new Error("repository landing: the door answered no row");
  if (row.outcome === "NotBound") return { outcome: "NotBound" };
  if (row.outcome !== "Written" && row.outcome !== "LandingMoved")
    throw new Error(
      `repository landing: unknown outcome ${String(row.outcome)}`,
    );
  return { outcome: row.outcome, binding: projectRepositoryBoundOf(row) };
}

function repositoryFinalizationMode(
  finalization: RepositoryFinalization,
): string | null {
  return finalization.kind === "GitMerge" ? finalization.mode : null;
}

function repositoryFinalizationPolicy(
  finalization: RepositoryFinalization,
): string | null {
  return finalization.kind === "GitMerge" ? finalization.policy : null;
}

export function postgresProjectRepositoryLanding(
  pool: pg.Pool,
): ProjectRepositoryLandingStore {
  return {
    landing: async (partition, repository) => {
      const found = await pool.query<ProjectRepositoryBoundRow>(
        sql`SELECT repository,to_char(bound_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS bound_at,landing_kind,landing_mode,landing_policy,
                   pipelines_writable,pipelines_runnable,to_char(retired_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS retired_at
              FROM read_project_repository_landing(
                ${partition.tenant},${partition.project},${repository})`,
      );
      const row = found.rows[0];
      return row === undefined ? undefined : projectRepositoryBoundOf(row);
    },
    setLanding: async (command) => {
      let found: pg.QueryResult<ProjectRepositoryWrittenRow>;
      try {
        found = await pool.query<ProjectRepositoryWrittenRow>(
          sql`SELECT outcome,repository,to_char(bound_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS bound_at,landing_kind,landing_mode,landing_policy,
                     pipelines_writable,pipelines_runnable,to_char(retired_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS retired_at
                FROM set_project_repository_landing(
                  ${command.partition.tenant},${command.partition.project},
                  ${command.repository},
                  ${command.expected.kind},${repositoryFinalizationMode(command.expected)},
                  ${repositoryFinalizationPolicy(command.expected)},
                  ${command.landing.kind},${repositoryFinalizationMode(command.landing)},
                  ${repositoryFinalizationPolicy(command.landing)},
                  ${command.pipelinesWritable.expected},
                  ${command.pipelinesWritable.wanted},
                  ${command.pipelinesRunnable?.expected ?? null}::boolean,
                  ${command.pipelinesRunnable?.wanted ?? null}::boolean)`,
        );
      } catch (failure) {
        if (repositoryBindingWriteIncomplete(failure))
          return { outcome: "Unavailable" };
        throw failure;
      }
      return postgresRepositoryLandingOutcome(found.rows[0]);
    },
  };
}

function postgresRepositoryRetirementOutcome(
  row: ProjectRepositoryWrittenRow | undefined,
): ProjectRepositoryRetirementOutcome {
  if (row === undefined)
    throw new Error("repository retirement: the door answered no row");
  if (row.outcome === "NotBound") return { outcome: "NotBound" };
  if (row.outcome !== "Retired")
    throw new Error(
      `repository retirement: unknown outcome ${String(row.outcome)}`,
    );
  return { outcome: row.outcome, binding: projectRepositoryBoundOf(row) };
}

export function postgresProjectRepositoryRetirement(
  pool: pg.Pool,
): ProjectRepositoryRetirementStore {
  return {
    retire: async (command) => {
      let found: pg.QueryResult<ProjectRepositoryWrittenRow>;
      try {
        found = await pool.query<ProjectRepositoryWrittenRow>(
          sql`SELECT outcome,repository,to_char(bound_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS bound_at,landing_kind,landing_mode,landing_policy,
                     pipelines_writable,pipelines_runnable,to_char(retired_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS retired_at
                FROM retire_project_repository(
                  ${command.partition.tenant},${command.partition.project},
                  ${command.repository})`,
        );
      } catch (failure) {
        if (repositoryBindingWriteIncomplete(failure))
          return { outcome: "Unavailable" };
        throw failure;
      }
      return postgresRepositoryRetirementOutcome(found.rows[0]);
    },
  };
}
