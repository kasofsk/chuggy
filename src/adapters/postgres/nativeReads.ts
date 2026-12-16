import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import { briefTitleCharsMax } from "../../contract/brief.ts";
import {
  nativeHttpDraftEvaluatorsMax,
  ticketActiveFinishedHours,
} from "../../contract/http.ts";
import {
  blockedReasons,
  escalationKinds,
  finalizationUnavailableKinds,
  gitEvidences,
  type EscalationKind,
} from "../../contract/rosters.ts";
import {
  nonTerminalPhaseTags,
  phaseTags,
  type Phase,
} from "../../domain/phase.ts";
import { asSafeInteger, asTicketId, type TicketId } from "../../domain/ids.ts";
import {
  asPublicInstant,
  type EvaluationApprovalAsked,
  type NativeActionAskedPage,
  type NativeActionPageQuery,
  type NativeReadStore,
  type OperationResource,
  type ProjectRead,
  type ProjectReadQuery,
  type ProjectResource,
  ticketEscalationResource,
  type RunnerLossResource,
  type RunStepFailureResource,
  type TicketNativeActionAsked,
  type TicketNativeActionHistoryPage,
  type TicketNativeActionRecord,
  type TicketDependencyResource,
  type TicketPhaseFilter,
  type TicketResource,
  ticketSearchNumber,
  type TicketUsageResumeResource,
} from "../../interpreter/nativeWeb.ts";
import {
  allNativeActionKinds,
  nativeActionResolutions,
  type NativeActionKind,
  type NativeActionResolution,
} from "../../interpreter/projectCommand.ts";
import type {
  InboxReadPage,
  InboxReadQuery,
  InboxReadStore,
} from "../../interpreter/projectInbox.ts";
import {
  allOperationStates,
  asOperationId,
  type OperationState,
} from "../../interpreter/operationInbox.ts";
import { memberAuthorityKind } from "../../interpreter/projectAccess.ts";
import {
  attemptEvidenceLabel,
  executionSchedulerDefaults,
} from "../../interpreter/executionScheduler.ts";
import { asPrincipal } from "../../interpreter/principal.ts";
import { runStepEvidences } from "../../interpreter/runEvidence.ts";
import { workerHeldCredentialAbsences } from "../../contract/rosters.ts";
import {
  asAttemptId,
  asExecutionId,
} from "../../interpreter/schedulerIdentity.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type { Refusal } from "../../interpreter/refusal.ts";
import { parseStoredRefusal } from "../../interpreter/wire.ts";
import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
  parseDraftAuthoring,
  type ReleaseAuthoring,
} from "../../interpreter/authoring.ts";
import {
  configurationFollowingRead,
  type ConfigurationFollowingTicket,
} from "../../interpreter/configurationFollowing.ts";
import { asRepositoryId } from "../../interpreter/finalizer.ts";
import {
  approvalWorkloadApprovers,
  selectedEvaluatorPositionsBefore,
} from "../../contract/workloadConfiguration.ts";
import type { NativeActionAsked } from "../../interpreter/nativeActionAnswer.ts";
import {
  catalogNamedWorkloadTask,
  catalogSelected,
} from "../../interpreter/workloadTask.ts";
import {
  evaluationApprovalChangesAt,
  evaluationApprovalShown,
  type EvaluationApprovalShownRun,
  type EvaluationApprovalShows,
} from "../../interpreter/evaluationApprovalShown.ts";
import { configuredOutputs } from "../../interpreter/operationsView.ts";
import type { HandoffArtifact } from "../../interpreter/finalizerPreparation.ts";
import {
  asArtifactDigest,
  asArtifactPath,
} from "../../interpreter/resultManifest.ts";
import {
  configurationVersionOf,
  type ConfigurationVersionRow,
} from "./configurationVersion.ts";
import { epicsForTickets } from "./epics.ts";
import { projectRowCounter, projectRowInstant } from "./rows.ts";
import { postgresTicketRunTotals } from "./runEvidence.ts";
import {
  releasedBriefOf,
  storedOverridesOf,
  storedSelectionOf,
} from "./ticketBrief.ts";

export interface TicketUsageResumeBounds {
  readonly lossesMax: number;
  readonly rateLimitsMax: number;
}

export const ticketUsageResumeBoundsDefault: TicketUsageResumeBounds = {
  lossesMax: executionSchedulerDefaults.attemptRetriesMax,
  rateLimitsMax: executionSchedulerDefaults.attemptRateLimitsMax,
};

type TicketUsageResumes = ReadonlyMap<string, TicketUsageResumeResource>;

interface PublicOperationRow {
  readonly operation: string;
  readonly accepted_at: string | null;
  readonly state: string;
  readonly decided_seq: string | null;
  readonly outcome_code: string | null;
  readonly refusal: string | null;
  readonly refused_head: string | null;
  readonly refused_lifecycle_generation: string | null;
}

interface TicketProjectionRow {
  readonly ticket: string;
  readonly ticket_title: string;
  readonly ticket_repository: string | null;
  readonly revision: string;
  readonly creator: string | null;
  readonly owner: string | null;
  readonly phase: string;
  readonly seq: string;
  readonly escalation: string;
  readonly escalation_evidence: string | null;
  readonly lost: string | null;
  readonly failed: string | null;
  readonly released_at: string | null;
  readonly changed_at: string | null;
  readonly revoked_dependencies: string[] | null;
  readonly open_dependencies: string | null;
}

interface ReleasedBriefRow extends ConfigurationVersionRow {
  readonly brief: string | null;
  readonly overrides: string | null;
  readonly selection: string | null;
  readonly configuration_revision: string | null;
  readonly released_authoring: string | null;
}

interface OpenNativeActionRow {
  readonly action: string | null;
  readonly kind: string | null;
  readonly authorizing_seq: string | null;
  readonly resolutions: (string | null)[] | null;
}

interface ProjectNativeActionRow {
  readonly ticket: string;
  readonly action: string;
  readonly kind: string;
  readonly authorizing_seq: string;
  readonly resolutions: string[] | null;
}

interface NativeActionHistoryRow {
  readonly action: string | null;
  readonly kind: string | null;
  readonly authorizing_seq: string | null;
  readonly state: string | null;
  readonly resolution: string | null;
  readonly execution: string | null;
  readonly answered_by: string | null;
  readonly answered_at: string | null;
}

interface EvaluationApprovalRow {
  readonly action: string;
  readonly execution: string;
  readonly ticket: string;
  readonly cycle: string;
  readonly stage: string | null;
  readonly generation: string | null;
  readonly evaluator: string | null;
  readonly canonical: string;
  readonly overrides: string | null;
  readonly selection: string | null;
}

function operationState(value: string): OperationState {
  if (value === "Journaled") return "Succeeded";
  const state = allOperationStates.find((candidate) => candidate === value);
  if (state === undefined)
    throw new Error(`native read: ${value} is not a public operation state`);
  return state;
}

function storedRefusal(code: string, text: string | null): Refusal {
  const refusal = parseStoredRefusal(code, text);
  if (refusal.parsed === "Refused")
    throw new Error(`native read: ${refusal.why}`);
  return refusal.value;
}

function requiredCounter(value: string | null, what: string): number {
  if (value === null) throw new Error(`native read: ${what} is absent`);
  return projectRowCounter(value, what);
}

function nativeReadInstant(value: string): ReturnType<typeof asPublicInstant> {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value))
    throw new TypeError("native read: an instant is not UTC ISO 8601 text");
  return asPublicInstant(value);
}

export function publicOperation(row: PublicOperationRow): OperationResource {
  const base = {
    operation: asOperationId(row.operation),
    acceptedAt: nativeReadInstant(
      projectRowInstant(row.accepted_at, "acceptance time"),
    ),
  };
  const state = operationState(row.state);
  switch (state) {
    case "Pending":
      return { ...base, state };
    case "Succeeded":
      return {
        ...base,
        state,
        decidedSequence: requiredCounter(row.decided_seq, "decided sequence"),
      };
    case "Refused":
      if (row.outcome_code === null)
        throw new Error("native read: refused operation has no code");
      return {
        ...base,
        state,
        refusal: storedRefusal(row.outcome_code, row.refusal),
        refusedHead: requiredCounter(row.refused_head, "refused head"),
        refusedLifecycleGeneration: requiredCounter(
          row.refused_lifecycle_generation,
          "refused lifecycle generation",
        ),
      };
    case "Answered":
    case "Cancelled":
      return { ...base, state };
  }
}

function projectionPhase(value: string): Phase {
  const phase = phaseTags.find((candidate) => candidate === value);
  if (phase === undefined)
    throw new Error(`native read: ${value} is not a ticket phase`);
  return phase;
}

type TicketEpics = Awaited<ReturnType<typeof epicsForTickets>>;

function ticketResourceWithEpics(
  row: TicketProjectionRow,
  resumes: TicketUsageResumes,
  epics: TicketEpics,
): TicketResource {
  const resource = ticketResource(row, resumes);
  const held = epics.get(resource.ticket);
  return held === undefined ? resource : { ...resource, epics: held };
}

interface ProjectTicketPage {
  readonly rows: readonly TicketProjectionRow[];
  readonly next: TicketPosition | undefined;
  readonly matched: number | undefined;
}

interface TicketPosition {
  readonly ticket: string;
  readonly seq: string;
}

function projectResource(
  partition: Partition,
  head: string,
  page: ProjectTicketPage,
  order: ProjectReadQuery["order"],
  resumes: TicketUsageResumes,
  epics: TicketEpics,
): ProjectResource {
  return {
    partition,
    sequence: projectRowCounter(head, "project projection watermark"),
    tickets: page.rows.map((row) =>
      ticketResourceWithEpics(row, resumes, epics),
    ),
    ...(page.next === undefined
      ? {}
      : projectResourceNext(page.next, order ?? "Identity")),
    ...(page.matched === undefined ? {} : { matched: page.matched }),
  };
}

function projectResourceNext(
  next: TicketPosition,
  order: NonNullable<ProjectReadQuery["order"]>,
): Pick<
  ProjectResource,
  "nextAfter" | "nextRecentActivityAfter" | "nextNumberAfter"
> {
  const ticket = asTicketId(
    projectRowCounter(next.ticket, "ticket page cursor"),
  );
  switch (order) {
    case "Identity":
      return { nextAfter: ticket };
    case "RecentActivity":
      return {
        nextRecentActivityAfter: {
          sequence: projectRowCounter(next.seq, "ticket activity cursor"),
          ticket,
        },
      };
    case "Newest":
    case "Oldest":
      return { nextNumberAfter: { order, ticket } };
  }
}

function projectTicketPageOf(
  rows: readonly TicketProjectionRow[],
  limit: number,
): ProjectTicketPage {
  const page = rows.slice(0, limit);
  return {
    rows: page,
    next: rows.length > limit ? page.at(-1) : undefined,
    matched: undefined,
  };
}

function selectedPhases(
  filter: TicketPhaseFilter | undefined,
): readonly Phase[] {
  if (filter === undefined) return phaseTags;
  return filter.selection === "NonTerminal"
    ? nonTerminalPhaseTags
    : filter.phases;
}

function projectionEscalation(value: string): EscalationKind | undefined {
  if (value === "NoEscalation") return undefined;
  const kind = escalationKinds.find((candidate) => candidate === value);
  if (kind === undefined)
    throw new Error(`native read: ${value} is not an escalation`);
  return kind;
}

function projectionEvidence(value: string | null): string | undefined {
  if (value === null) return undefined;
  const known = [
    ...blockedReasons,
    ...gitEvidences,
    ...finalizationUnavailableKinds,
  ].find((candidate) => candidate === value);
  if (known === undefined)
    throw new Error(`native read: ${value} is not escalation evidence`);
  return known;
}

function ticketResourceChangedAt(
  value: string | null,
): ReturnType<typeof asPublicInstant> {
  if (value === null)
    throw new Error("native read: the journal dates no change for a ticket");
  return nativeReadInstant(value);
}

function ticketResourceOpenDependencies(
  value: string | null,
): readonly TicketDependencyResource[] {
  if (value === null) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed))
    throw new Error("native read: open dependencies are not an array");
  return parsed.map((each: unknown) => {
    const { ticket, phase } = (each ?? {}) as {
      readonly ticket?: unknown;
      readonly phase?: unknown;
    };
    if (typeof ticket !== "string" || typeof phase !== "string")
      throw new Error(
        "native read: an open dependency is not a ticket and phase",
      );
    return {
      ticket: asTicketId(projectRowCounter(ticket, "open dependency")),
      phase: projectionPhase(phase),
    };
  });
}

interface StoredRunnerLoss {
  readonly execution?: unknown;
  readonly attempt?: unknown;
  readonly runner?: unknown;
  readonly personal?: unknown;
  readonly evidence?: unknown;
  readonly error_bytes?: unknown;
  readonly losses?: unknown;
  readonly resumed?: unknown;
}

function escalationRowCount(value: unknown, what: string): number {
  if (typeof value !== "number" || value < 0)
    throw new Error(`native read: ${what} is not a count`);
  return asSafeInteger(value, what);
}

function projectionRunnerLoss(
  value: string | null,
): RunnerLossResource | undefined {
  if (value === null) return undefined;
  const lost = JSON.parse(value) as StoredRunnerLoss;
  const evidence =
    typeof lost.evidence === "string"
      ? attemptEvidenceLabel(lost.evidence)
      : undefined;
  if (
    typeof lost.execution !== "string" ||
    typeof lost.attempt !== "string" ||
    typeof lost.runner !== "string" ||
    typeof lost.personal !== "boolean" ||
    evidence === undefined
  )
    throw new Error("native read: a runner loss is not whole");
  return {
    runner: lost.personal
      ? { kind: "Personal", owner: asPrincipal(lost.runner) }
      : { kind: "Pool", pool: lost.runner },
    execution: asExecutionId(lost.execution),
    attempt: asAttemptId(lost.attempt),
    evidence,
    ...(lost.error_bytes === null
      ? {}
      : {
          error: {
            bytes: escalationRowCount(lost.error_bytes, "lost run error"),
          },
        }),
    losses: escalationRowCount(lost.losses, "runner losses"),
    resumed: escalationRowCount(lost.resumed, "runner loss resumes"),
  };
}

interface StoredRunStepFailure {
  readonly execution?: unknown;
  readonly attempt?: unknown;
  readonly evidence?: unknown;
  readonly error_bytes?: unknown;
  readonly credential_absent?: unknown;
  readonly credential_absent_reason?: unknown;
}

function projectionRunStepFailure(
  value: string | null,
): RunStepFailureResource | undefined {
  if (value === null) return undefined;
  const failed = JSON.parse(value) as StoredRunStepFailure;
  const evidence = runStepEvidences.find((step) => step === failed.evidence);
  if (
    typeof failed.execution !== "string" ||
    typeof failed.attempt !== "string" ||
    evidence === undefined
  )
    throw new Error("native read: a run step failure is not whole");
  return {
    evidence,
    execution: asExecutionId(failed.execution),
    attempt: asAttemptId(failed.attempt),
    ...(failed.error_bytes === null
      ? {}
      : {
          error: {
            bytes: escalationRowCount(
              failed.error_bytes,
              "failed run step error",
            ),
          },
        }),
    ...projectionRunStepAbsent(failed),
  };
}

function projectionRunStepAbsent(
  failed: StoredRunStepFailure,
): Pick<RunStepFailureResource, "absent"> {
  const credential = failed.credential_absent;
  const reason = workerHeldCredentialAbsences.find(
    (each) => each === failed.credential_absent_reason,
  );
  if (credential === null && failed.credential_absent_reason === null)
    return {};
  if (typeof credential !== "string" || reason === undefined)
    throw new Error("native read: a run step's absent credential is not whole");
  return { absent: { credential, reason } };
}

function ticketUsageResumeTicket(ticket: string | null): string {
  if (ticket === null)
    throw new Error("native read: a usage resume names no ticket");
  return ticket;
}

async function ticketUsageResumes(
  client: pg.Pool | pg.PoolClient,
  partition: Partition,
  rows: readonly TicketProjectionRow[],
  bounds: TicketUsageResumeBounds,
): Promise<TicketUsageResumes> {
  if (rows.length === 0) return new Map();
  const tickets = rows.map((row) => row.ticket);
  const found = await client.query<{
    ticket: string | null;
    paused_until: string | null;
    off: boolean;
  }>(
    sql`SELECT t.ticket::text AS ticket,
               to_char(x.paused_until AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS paused_until,
               COALESCE(x.off,false) AS off
          FROM unnest(${tickets}::bigint[]) AS t(ticket)
         CROSS JOIN LATERAL ticket_usage_resume(${partition.tenant},${partition.project},
               t.ticket,${bounds.lossesMax},${bounds.rateLimitsMax}) x`,
  );
  return new Map(
    found.rows.map((row) => [
      ticketUsageResumeTicket(row.ticket),
      row.off === true
        ? { off: true }
        : row.paused_until === null
          ? {}
          : { until: nativeReadInstant(row.paused_until) },
    ]),
  );
}

function ticketResource(
  row: TicketProjectionRow,
  resumes: TicketUsageResumes,
): TicketResource {
  const kind = projectionEscalation(row.escalation);
  return {
    ticket: asTicketId(projectRowCounter(row.ticket, "ticket identity")),
    ...(row.ticket_title === "" ? {} : { title: row.ticket_title }),
    ...(row.ticket_repository === null
      ? {}
      : { repository: row.ticket_repository }),
    revision: projectRowCounter(row.revision, "ticket revision"),
    ...(row.creator === null ? {} : { creator: row.creator }),
    ...(row.owner === null ? {} : { owner: row.owner }),
    phase: projectionPhase(row.phase),
    sequence: projectRowCounter(row.seq, "ticket projection sequence"),
    changedAt: ticketResourceChangedAt(row.changed_at),
    ...(row.released_at === null
      ? {}
      : { releasedAt: nativeReadInstant(row.released_at) }),
    ...(kind === undefined
      ? {}
      : {
          escalation: ticketEscalationResource(
            kind,
            projectionEvidence(row.escalation_evidence),
            {
              lost: projectionRunnerLoss(row.lost),
              failed: projectionRunStepFailure(row.failed),
              usageResume: resumes.get(row.ticket),
            },
          ),
        }),
    revokedDependencies: (row.revoked_dependencies ?? []).map((dependency) =>
      asTicketId(projectRowCounter(dependency, "revoked dependency")),
    ),
    openDependencies: ticketResourceOpenDependencies(row.open_dependencies),
  };
}

function nativeActionKind(value: string): NativeActionKind {
  const kind = allNativeActionKinds.find((candidate) => candidate === value);
  if (kind === undefined)
    throw new Error(`native read: ${value} is not a native action kind`);
  return kind;
}

function nativeActionAdmits(
  kind: NativeActionKind,
  stored: readonly (string | null)[],
): readonly NativeActionResolution[] {
  const admits = nativeActionResolutions[kind].filter((resolution) =>
    stored.includes(resolution),
  );
  if (admits.length !== stored.length)
    throw new Error(
      `native read: a ${kind} offers an answer it cannot ask for`,
    );
  return admits;
}

interface EvaluationApprovalShownRow {
  readonly action: string | null;
  readonly execution: string;
  readonly cycle: string;
  readonly stage: string;
  readonly generation: string | null;
  readonly evaluator: string;
  readonly passed: boolean;
  readonly ordinal: number | null;
  readonly bytes: string | null;
  readonly canonical: string;
  readonly attempt: string | null;
  readonly changes_digest: string | null;
  readonly changes_bytes: string | null;
}

interface EvaluationApprovalShowing {
  readonly action: string;
  readonly ticket: number;
  readonly document: string;
  readonly changes?: string;
  readonly shows: EvaluationApprovalShows;
}

interface EvaluationApprovalPending {
  readonly action: string;
  readonly asked: EvaluationApprovalAsked;
  readonly showing?: EvaluationApprovalShowing;
}

function evaluationApprovalPending(
  row: EvaluationApprovalRow,
): EvaluationApprovalPending {
  if (row.stage === null || row.generation === null || row.evaluator === null)
    throw new Error("native read: an evaluation approval names no evaluator");
  const stage = projectRowCounter(row.stage, "evaluation approval stage");
  const evaluator = projectRowCounter(
    row.evaluator,
    "evaluation approval evaluator",
  );
  const value = JSON.parse(row.canonical) as unknown;
  const overrides = storedOverridesOf(row.overrides);
  const selection = storedSelectionOf(row.selection);
  const task = catalogNamedWorkloadTask(value, overrides, selection, {
    taskKind: "Evaluation",
    stage: stage - 1,
    evaluator,
  });
  if (task?.workload.runner !== "Approval")
    throw new Error(
      "native read: an evaluation approval's configuration names no approval",
    );
  const workCycle = projectRowCounter(row.cycle, "evaluation approval cycle");
  const asked = {
    execution: asExecutionId(row.execution),
    workCycle,
    stage,
    generation: projectRowCounter(
      row.generation,
      "evaluation approval generation",
    ),
    evaluator,
    ...(task.workload.instructions === undefined
      ? {}
      : { instructions: task.workload.instructions }),
    approvers: approvalWorkloadApprovers(task.workload),
    ...(task.workload.destructive === undefined
      ? {}
      : { destructive: { approvers: task.workload.destructive.approvers } }),
  };
  const shows = task.workload.shows;
  if (shows === undefined) return { action: row.action, asked };
  const selected = catalogSelected(value, overrides, selection);
  if (selected === undefined)
    throw new Error("native read: an evaluation approval's plan is unread");
  return {
    action: row.action,
    asked,
    showing: {
      action: row.action,
      ticket: projectRowCounter(row.ticket, "evaluation approval ticket"),
      document: shows.document,
      ...(shows.changes === undefined ? {} : { changes: shows.changes }),
      shows: {
        workCycle,
        stage,
        positions: selectedEvaluatorPositionsBefore(
          selected,
          shows.evaluator,
          stage,
        ),
      },
    },
  };
}

function evaluationApprovalShownChanges(
  row: EvaluationApprovalShownRow,
  changes: string | undefined,
): HandoffArtifact | undefined {
  if (
    changes === undefined ||
    row.attempt === null ||
    row.changes_digest === null ||
    row.changes_bytes === null
  )
    return undefined;
  return {
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    path: asArtifactPath(changes),
    digest: asArtifactDigest(row.changes_digest),
    bytes: projectRowCounter(row.changes_bytes, "shown change summary bytes"),
  };
}

function evaluationApprovalShownRun(
  row: EvaluationApprovalShownRow,
  showing: EvaluationApprovalShowing,
): EvaluationApprovalShownRun {
  const document = showing.document;
  const changes = evaluationApprovalShownChanges(row, showing.changes);
  if (row.generation === null)
    throw new Error("native read: a shown run has no generation");
  const output = configuredOutputs(
    asCanonicalConfiguration(row.canonical),
  ).find((candidate) => candidate.path === document);
  return {
    execution: asExecutionId(row.execution),
    workCycle: projectRowCounter(row.cycle, "shown run cycle"),
    stage: projectRowCounter(row.stage, "shown run stage"),
    generation: projectRowCounter(row.generation, "shown run generation"),
    evaluator: projectRowCounter(row.evaluator, "shown run evaluator"),
    passed: row.passed,
    ...(row.ordinal === null || row.bytes === null
      ? {}
      : {
          document: {
            ordinal: row.ordinal,
            bytes: projectRowCounter(row.bytes, "shown artifact bytes"),
            ...(output === undefined ? {} : { output: output.name }),
          },
        }),
    ...(changes === undefined ? {} : { changes }),
  };
}

async function evaluationApprovalShownRuns(
  client: pg.Pool | pg.PoolClient,
  partition: Partition,
  showing: readonly EvaluationApprovalShowing[],
): Promise<ReadonlyMap<string, readonly EvaluationApprovalShownRun[]>> {
  const at = showing.flatMap((each) =>
    each.shows.positions.map((position) => ({ ...each, ...position })),
  );
  if (at.length === 0) return new Map();
  const found = await client.query<EvaluationApprovalShownRow>(
    sql`SELECT q.action,x.execution,x.cycle::text AS cycle,x.stage::text AS stage,
               x.generation::text AS generation,x.evaluator::text AS evaluator,
               x.passed,x.ordinal,x.bytes::text AS bytes,x.canonical,
               x.attempt,x.changes_digest,x.changes_bytes::text AS changes_bytes
          FROM unnest(${at.map((each) => each.action)}::text[],
                      ${at.map((each) => each.ticket)}::bigint[],
                      ${at.map((each) => each.shows.workCycle)}::bigint[],
                      ${at.map((each) => each.stage)}::bigint[],
                      ${at.map((each) => each.evaluator)}::bigint[],
                      ${at.map((each) => each.document)}::text[],
                      ${at.map((each) => each.changes ?? null)}::text[])
            AS q(action,ticket,cycle,stage,evaluator,document,changes)
          CROSS JOIN LATERAL (
            SELECT e.execution,k.cycle,k.stage,k.generation,k.evaluator,
                   (e.status='Terminal' AND e.outcome IS NOT DISTINCT FROM 'Passed'
                     AND r.attempt IS NOT NULL) AS passed,
                   t.ordinal,t.bytes,c.canonical,r.attempt,
                   u.digest AS changes_digest,u.bytes AS changes_bytes
              FROM execution e
              JOIN execution_request_task k
                ON k.tenant=e.tenant AND k.project=e.project
               AND k.request=e.source_request AND k.task=e.task
              JOIN configuration_revision c
                ON c.tenant=e.tenant AND c.project=e.project
               AND c.revision=e.configuration_revision
              LEFT JOIN execution_result r
                ON r.tenant=e.tenant AND r.project=e.project
               AND r.manifest=e.result_manifest
              LEFT JOIN execution_result_artifact t
                ON t.tenant=r.tenant AND t.project=r.project
               AND t.manifest=r.manifest AND t.path=q.document
              LEFT JOIN execution_result_artifact u
                ON u.tenant=r.tenant AND u.project=r.project
               AND u.manifest=r.manifest AND u.path=q.changes
               AND u.role='Handoff'
             WHERE e.tenant=${partition.tenant} AND e.project=${partition.project}
               AND e.ticket=q.ticket AND k.kind='Evaluation' AND k.cycle=q.cycle
               AND k.stage=q.stage AND k.evaluator=q.evaluator
             ORDER BY k.generation DESC,e.task DESC LIMIT 1) x`,
  );
  const showings = new Map(showing.map((each) => [each.action, each]));
  const runs = new Map<string, EvaluationApprovalShownRun[]>();
  for (const row of found.rows) {
    const shows = row.action === null ? undefined : showings.get(row.action);
    if (row.action === null || shows === undefined)
      throw new Error("native read: a shown run answers no approval");
    const listed = runs.get(row.action) ?? [];
    listed.push(evaluationApprovalShownRun(row, shows));
    runs.set(row.action, listed);
  }
  return runs;
}

export async function evaluationApprovalsAsked(
  client: pg.Pool | pg.PoolClient,
  partition: Partition,
  actions: readonly { readonly action: string; readonly kind: string }[],
): Promise<ReadonlyMap<string, EvaluationApprovalAsked>> {
  const asked = actions
    .filter((action) => action.kind === "EvaluationApproval")
    .map((action) => action.action);
  if (asked.length === 0) return new Map();
  const found = await client.query<EvaluationApprovalRow>(
    sql`SELECT a.action,e.execution,e.ticket::text AS ticket,k.cycle::text AS cycle,k.stage::text AS stage,
               k.generation::text AS generation,k.evaluator::text AS evaluator,
               c.canonical,d.overrides::text AS overrides,
               d.selection::text AS selection
          FROM native_action a
          JOIN execution e
            ON e.tenant=a.tenant AND e.project=a.project AND e.execution=a.execution
          JOIN execution_request_task k
            ON k.tenant=e.tenant AND k.project=e.project
           AND k.request=e.source_request AND k.task=e.task
          JOIN configuration_revision c
            ON c.tenant=e.tenant AND c.project=e.project
           AND c.revision=e.configuration_revision
          JOIN ticket_definition d
            ON d.tenant=e.tenant AND d.project=e.project AND d.ticket=e.ticket
         WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
           AND a.action = ANY(${[...asked]}::text[])`,
  );
  const pending = found.rows.map(evaluationApprovalPending);
  const runs = await evaluationApprovalShownRuns(
    client,
    partition,
    pending.flatMap((each) =>
      each.showing === undefined ? [] : [each.showing],
    ),
  );
  return new Map(
    pending.map(({ action, asked, showing }) => [
      action,
      showing === undefined
        ? asked
        : {
            ...asked,
            shown: evaluationApprovalShown(
              showing.shows,
              runs.get(action) ?? [],
            ),
            ...(showing.changes === undefined
              ? {}
              : {
                  changesAt: evaluationApprovalChangesAt(
                    showing.shows,
                    runs.get(action) ?? [],
                  ),
                }),
          },
    ]),
  );
}

async function nativeActionsAsking<T extends TicketNativeActionAsked>(
  client: pg.Pool | pg.PoolClient,
  partition: Partition,
  actions: readonly T[],
): Promise<readonly T[]> {
  const asked = await evaluationApprovalsAsked(client, partition, actions);
  return actions.map((action) => {
    if (action.kind !== "EvaluationApproval") return action;
    const approval = asked.get(action.action);
    if (approval === undefined)
      throw new Error("native read: an evaluation approval stands for nothing");
    return { ...action, approval };
  });
}

function openNativeAction(row: OpenNativeActionRow): TicketNativeActionAsked {
  if (
    row.action === null ||
    row.kind === null ||
    row.authorizing_seq === null ||
    row.resolutions === null
  )
    throw new Error("native read: an open action is missing its fence");
  const kind = nativeActionKind(row.kind);
  return {
    action: row.action,
    kind,
    authorizingSequence: projectRowCounter(
      row.authorizing_seq,
      "native action authorizing sequence",
    ),
    admits: nativeActionAdmits(kind, row.resolutions),
  };
}

function nativeActionPage(
  rows: readonly ProjectNativeActionRow[],
  limit: number,
): NativeActionAskedPage {
  const listed = rows.slice(0, limit).map((row) => ({
    ticket: asTicketId(projectRowCounter(row.ticket, "native action ticket")),
    ...openNativeAction(row),
  }));
  const next = rows.length > limit ? listed.at(-1) : undefined;
  return {
    actions: listed,
    ...(next === undefined
      ? {}
      : {
          nextAfter: {
            authorizingSequence: next.authorizingSequence,
            action: next.action,
          },
        }),
  };
}

async function readProject(
  pool: pg.Pool,
  partition: Partition,
  query: ProjectReadQuery,
  bounds: TicketUsageResumeBounds,
): Promise<ProjectRead> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const project = await client.query<{ head: string }>(
      sql`SELECT head FROM project WHERE tenant=${partition.tenant} AND project=${partition.project}`,
    );
    const standing = project.rows[0];
    if (standing === undefined) {
      await client.query("COMMIT");
      return { result: "NotFound" };
    }
    const head = projectRowCounter(
      standing.head,
      "project projection watermark",
    );
    if (query.minimumSequence !== undefined && head < query.minimumSequence) {
      await client.query("COMMIT");
      return { result: "Behind", observedSequence: head };
    }
    const page = await readProjectTickets(client, partition, query);
    const resumes = await ticketUsageResumes(
      client,
      partition,
      page.rows,
      bounds,
    );
    const epics = await epicsForTickets(
      client,
      partition,
      page.rows.map((row) => projectRowCounter(row.ticket, "ticket identity")),
    );
    await client.query("COMMIT");
    return {
      result: "Found",
      project: projectResource(
        partition,
        standing.head,
        page,
        query.order,
        resumes,
        epics,
      ),
    };
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}

async function readProjectTickets(
  client: pg.PoolClient,
  partition: Partition,
  query: ProjectReadQuery,
): Promise<ProjectTicketPage> {
  if (
    query.search === undefined &&
    query.epic === undefined &&
    query.creator === undefined &&
    query.owner === undefined &&
    query.active !== true &&
    (query.order === undefined ||
      query.order === "Identity" ||
      query.order === "RecentActivity")
  )
    return projectTicketPageOf(
      query.order === "RecentActivity"
        ? await readTicketsByActivity(client, partition, query)
        : await readTicketsByIdentity(client, partition, query),
      query.limit,
    );
  return readTicketsByPosition(client, partition, query);
}

interface TicketPositionsRow {
  readonly matched: string;
  readonly tickets: string[] | null;
  readonly seqs: string[] | null;
}

async function readTicketPositions(
  client: pg.PoolClient,
  partition: Partition,
  query: ProjectReadQuery,
): Promise<{
  readonly matched: number;
  readonly positions: readonly TicketPosition[];
}> {
  const order =
    query.order === "Identity" ? "Oldest" : (query.order ?? "Oldest");
  const afterTicket =
    query.after ??
    query.numberAfter?.ticket ??
    query.recentActivityAfter?.ticket ??
    null;
  const found = await client.query<TicketPositionsRow>(
    sql`WITH selected AS (
          SELECT t.ticket,t.seq
            FROM ticket_projection t
            LEFT JOIN ticket_definition b
              ON b.tenant=t.tenant AND b.project=t.project AND b.ticket=t.ticket
            LEFT JOIN draft_revision m
              ON m.tenant=t.tenant AND m.project=t.project AND m.ticket=t.ticket
             AND m.authoring_version=1 AND m.authority_kind=${memberAuthorityKind}
           WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
             AND t.phase = ANY(${[...selectedPhases(query.phaseFilter)]}::text[])
             AND (${query.epic ?? null}::bigint IS NULL
               OR EXISTS (SELECT 1 FROM epic_ticket e
                           WHERE e.tenant=t.tenant AND e.project=t.project
                             AND e.ticket=t.ticket AND e.epic=${query.epic ?? null}::bigint))
             AND (${query.creator ?? null}::text IS NULL
               OR m.authority_subject = ${query.creator ?? null}::text)
             AND (${query.owner ?? null}::text IS NULL
               OR ticket_owner(${partition.tenant},${partition.project},t.ticket) = ${query.owner ?? null}::text)
             AND (${query.active === true}::boolean IS FALSE
               OR t.phase NOT IN ('Done','Revoked')
               OR (SELECT c.committed_at FROM journal_entry c
                    WHERE c.tenant=t.tenant AND c.project=t.project AND c.seq=t.seq)
                  >= now() - make_interval(hours => ${ticketActiveFinishedHours}::int))
             AND (${query.search ?? null}::text IS NULL
               OR strpos(lower(coalesce(b.brief->>'title',left(substring(b.brief->>'intent' from
                    '[^\\n]*[^[:space:]][^\\n]*'),${briefTitleCharsMax}::int),'')),
                    lower(${query.search ?? null}::text)) > 0
               OR t.ticket = ${query.search === undefined ? null : (ticketSearchNumber(query.search) ?? null)}::bigint)),
        page AS (
          SELECT s.ticket,s.seq,
                 row_number() OVER (ORDER BY
                   CASE WHEN ${order}::text='Oldest' THEN s.ticket END,
                   CASE WHEN ${order}::text='Newest' THEN s.ticket END DESC,
                   s.seq DESC,s.ticket DESC) AS place
            FROM selected s
           WHERE ${afterTicket}::bigint IS NULL
              OR CASE ${order}::text
                   WHEN 'Oldest' THEN s.ticket>${afterTicket}::bigint
                   WHEN 'Newest' THEN s.ticket<${afterTicket}::bigint
                   ELSE (s.seq,s.ticket) <
                        (${query.recentActivityAfter?.sequence ?? null}::bigint,${afterTicket}::bigint)
                 END
           ORDER BY place LIMIT ${query.limit + 1})
        SELECT (SELECT count(*) FROM selected)::text AS matched,
               (SELECT array_agg(p.ticket::text ORDER BY p.place) FROM page p) AS tickets,
               (SELECT array_agg(p.seq::text ORDER BY p.place) FROM page p) AS seqs`,
  );
  return readTicketPositionsOf(found.rows[0]);
}

function readTicketPositionsOf(row: TicketPositionsRow | undefined): {
  readonly matched: number;
  readonly positions: readonly TicketPosition[];
} {
  if (row === undefined) throw new Error("native read: no positions row");
  const seqs = row.seqs ?? [];
  return {
    matched: projectRowCounter(row.matched, "tickets matched"),
    positions: (row.tickets ?? []).map((ticket, place) => {
      const seq = seqs[place];
      if (seq === undefined)
        throw new Error("native read: a ticket's position has no sequence");
      return { ticket, seq };
    }),
  };
}

async function readTicketsByPosition(
  client: pg.PoolClient,
  partition: Partition,
  query: ProjectReadQuery,
): Promise<ProjectTicketPage> {
  const { matched, positions } = await readTicketPositions(
    client,
    partition,
    query,
  );
  const page = positions.slice(0, query.limit);
  const rows = await readTicketsByIdentity(client, partition, {
    limit: page.length,
    tickets: page.map((position) => position.ticket),
  });
  const byTicket = new Map(rows.map((row) => [row.ticket, row]));
  return {
    rows: page.map((position) => {
      const row = byTicket.get(position.ticket);
      if (row === undefined)
        throw new Error("native read: a ticket's position has no row");
      return row;
    }),
    next: positions.length > query.limit ? page.at(-1) : undefined,
    matched:
      query.search === undefined &&
      query.creator === undefined &&
      query.owner === undefined
        ? undefined
        : matched,
  };
}

async function readTicketsByActivity(
  client: pg.PoolClient,
  partition: Partition,
  query: ProjectReadQuery,
): Promise<readonly TicketProjectionRow[]> {
  const found = await client.query<TicketProjectionRow>(
    sql`SELECT t.ticket,t.revision,t.phase,t.seq,t.escalation,t.escalation_evidence,
                 to_jsonb(l)::text AS lost, to_jsonb(f)::text AS failed,
                 coalesce(b.brief->>'title',left(substring(b.brief->>'intent' from
                   '[^\\n]*[^[:space:]][^\\n]*'),${briefTitleCharsMax}::int),'')
                   AS ticket_title,
                 b.brief->>'repository' AS ticket_repository, m.authority_subject AS creator,
               ticket_owner(t.tenant,t.project,t.ticket)::text AS owner,
                 to_char(r.committed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS released_at,
                 to_char(c.committed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS changed_at,
                 (SELECT array_agg(d.ticket::text ORDER BY d.ticket)
                    FROM ticket_projection d
                   WHERE t.phase='Pending' AND d.tenant=t.tenant AND d.project=t.project
                     AND d.phase='Revoked'
                     AND coalesce(w.deps,r.deps,'[]'::jsonb) @> to_jsonb(d.ticket))
                   AS revoked_dependencies,
                 (SELECT json_agg(json_build_object('ticket',d.ticket::text,'phase',d.phase)
                                  ORDER BY d.ticket)
                    FROM ticket_projection d
                   WHERE t.phase='Pending' AND d.tenant=t.tenant AND d.project=t.project
                     AND d.phase NOT IN ('Done','Revoked')
                     AND coalesce(w.deps,r.deps,'[]'::jsonb) @> to_jsonb(d.ticket))::text
                   AS open_dependencies
          FROM ticket_projection t
          LEFT JOIN ticket_definition b
            ON b.tenant=t.tenant AND b.project=t.project AND b.ticket=t.ticket
          LEFT JOIN draft_revision m
            ON m.tenant=t.tenant AND m.project=t.project AND m.ticket=t.ticket
           AND m.authoring_version=1 AND m.authority_kind=${memberAuthorityKind}
          LEFT JOIN journal_entry c
            ON c.tenant=t.tenant AND c.project=t.project AND c.seq=t.seq
          LEFT JOIN LATERAL (
            SELECT j.committed_at,
                   (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->'value'->'dependencies' END) AS deps
              FROM journal_entry j
             WHERE j.tenant=t.tenant AND j.project=t.project
               AND (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->>'type' END)
                     = 'TicketCreated'
               AND (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->'value'->'id' END)=to_jsonb(t.ticket)
             ORDER BY j.seq LIMIT 1) r ON true
          LEFT JOIN LATERAL ticket_updated_dependencies(t.tenant,t.project,t.ticket) w ON true
          LEFT JOIN LATERAL ticket_runner_loss(t.tenant,t.project,t.ticket) l ON true
          LEFT JOIN LATERAL ticket_run_step_failure(t.tenant,t.project,t.ticket) f ON true
        WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
          AND (${query.recentActivityAfter?.sequence ?? null}::bigint IS NULL
            OR (t.seq,t.ticket) < (${query.recentActivityAfter?.sequence ?? null},${query.recentActivityAfter?.ticket ?? null}))
          AND t.phase = ANY(${[...selectedPhases(query.phaseFilter)]}::text[])
        ORDER BY t.seq DESC,t.ticket DESC LIMIT ${query.limit + 1}`,
  );
  return found.rows;
}

async function readTicketsByIdentity(
  client: pg.PoolClient,
  partition: Partition,
  query:
    | ProjectReadQuery
    | { readonly limit: number; readonly tickets: readonly string[] },
): Promise<readonly TicketProjectionRow[]> {
  const after = "after" in query ? query.after : undefined;
  const phaseFilter = "phaseFilter" in query ? query.phaseFilter : undefined;
  const tickets = "tickets" in query ? [...query.tickets] : null;
  const found = await client.query<TicketProjectionRow>(
    sql`SELECT t.ticket,t.revision,t.phase,t.seq,t.escalation,t.escalation_evidence,
               to_jsonb(l)::text AS lost, to_jsonb(f)::text AS failed,
               coalesce(b.brief->>'title',left(substring(b.brief->>'intent' from
                 '[^\\n]*[^[:space:]][^\\n]*'),${briefTitleCharsMax}::int),'')
                 AS ticket_title,
               b.brief->>'repository' AS ticket_repository, m.authority_subject AS creator,
               ticket_owner(${partition.tenant},${partition.project},t.ticket)::text AS owner,
               to_char(r.committed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS released_at,
               to_char(c.committed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS changed_at,
               (SELECT array_agg(d.ticket::text ORDER BY d.ticket)
                  FROM ticket_projection d
                 WHERE t.phase='Pending' AND d.tenant=${partition.tenant} AND d.project=${partition.project}
                   AND d.phase='Revoked'
                   AND coalesce(w.deps,r.deps,'[]'::jsonb) @> to_jsonb(d.ticket))
                 AS revoked_dependencies,
               (SELECT json_agg(json_build_object('ticket',d.ticket::text,'phase',d.phase)
                                ORDER BY d.ticket)
                  FROM ticket_projection d
                 WHERE t.phase='Pending' AND d.tenant=${partition.tenant} AND d.project=${partition.project}
                   AND d.phase NOT IN ('Done','Revoked')
                   AND coalesce(w.deps,r.deps,'[]'::jsonb) @> to_jsonb(d.ticket))::text
                 AS open_dependencies
          FROM ticket_projection t
          LEFT JOIN ticket_definition b
            ON b.tenant=t.tenant AND b.project=t.project AND b.ticket=t.ticket
          LEFT JOIN draft_revision m
            ON m.tenant=t.tenant AND m.project=t.project AND m.ticket=t.ticket
           AND m.authoring_version=1 AND m.authority_kind=${memberAuthorityKind}
          LEFT JOIN journal_entry c
            ON c.tenant=t.tenant AND c.project=t.project AND c.seq=t.seq
          LEFT JOIN LATERAL (
            SELECT j.committed_at,
                   (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->'value'->'dependencies' END) AS deps
              FROM journal_entry j
             WHERE j.tenant=${partition.tenant} AND j.project=${partition.project}
               AND (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->>'type' END)
                     = 'TicketCreated'
               AND (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->'value'->'id' END)=to_jsonb(t.ticket)
             ORDER BY j.seq LIMIT 1) r ON true
          LEFT JOIN LATERAL ticket_updated_dependencies(${partition.tenant},${partition.project},t.ticket) w ON true
          LEFT JOIN LATERAL ticket_runner_loss(${partition.tenant},${partition.project},t.ticket) l ON true
          LEFT JOIN LATERAL ticket_run_step_failure(${partition.tenant},${partition.project},t.ticket) f ON true
        WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
          AND t.ticket>${after ?? 0}
          AND (${tickets}::bigint[] IS NULL OR t.ticket = ANY(${tickets}::bigint[]))
          AND t.phase = ANY(${[...selectedPhases(phaseFilter)]}::text[])
        ORDER BY t.ticket LIMIT ${query.limit + 1}`,
  );
  return found.rows;
}

async function readTicketRow(
  pool: pg.Pool,
  partition: Partition,
  ticket: TicketId,
): Promise<(TicketProjectionRow & ReleasedBriefRow) | undefined> {
  const found = await pool.query<TicketProjectionRow & ReleasedBriefRow>(
    sql`SELECT t.ticket,t.revision,t.phase,t.seq,t.escalation,t.escalation_evidence,
               to_jsonb(l)::text AS lost, to_jsonb(f)::text AS failed,
               coalesce(b.brief->>'title',left(substring(b.brief->>'intent' from
                 '[^\\n]*[^[:space:]][^\\n]*'),${briefTitleCharsMax}::int),'')
                 AS ticket_title,
               b.brief->>'repository' AS ticket_repository, m.authority_subject AS creator,
               ticket_owner(t.tenant,t.project,t.ticket)::text AS owner, b.brief::text AS brief,
               b.overrides::text AS overrides, b.selection::text AS selection,
               t.configuration_revision,
               v.name AS version_name,v.number::text AS version_number,
               a.authoring AS released_authoring,
               to_char(r.committed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS released_at,to_char(c.committed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS changed_at,
               (SELECT array_agg(d.ticket::text ORDER BY d.ticket)
                  FROM ticket_projection d
                 WHERE t.phase='Pending' AND d.tenant=t.tenant AND d.project=t.project
                   AND d.phase='Revoked'
                   AND coalesce(w.deps,r.deps,'[]'::jsonb) @> to_jsonb(d.ticket))
                 AS revoked_dependencies,
               (SELECT json_agg(json_build_object('ticket',d.ticket::text,'phase',d.phase)
                                ORDER BY d.ticket)
                  FROM ticket_projection d
                 WHERE t.phase='Pending' AND d.tenant=t.tenant AND d.project=t.project
                   AND d.phase NOT IN ('Done','Revoked')
                   AND coalesce(w.deps,r.deps,'[]'::jsonb) @> to_jsonb(d.ticket))::text
                 AS open_dependencies
          FROM ticket_projection t
          LEFT JOIN journal_entry c
            ON c.tenant=t.tenant AND c.project=t.project AND c.seq=t.seq
          LEFT JOIN LATERAL (
            SELECT j.committed_at,
                   (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->'value'->'dependencies' END) AS deps
              FROM journal_entry j
             WHERE j.tenant=t.tenant AND j.project=t.project
               AND (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->>'type' END)
                     = 'TicketCreated'
               AND (CASE WHEN j.entry IS JSON OBJECT
                         THEN j.entry::jsonb->'event'->'value'->'id' END)=to_jsonb(t.ticket)
             ORDER BY j.seq LIMIT 1) r ON true
          LEFT JOIN LATERAL ticket_updated_dependencies(t.tenant,t.project,t.ticket) w ON true
          LEFT JOIN ticket_definition b
            ON b.tenant=t.tenant AND b.project=t.project AND b.ticket=t.ticket
          LEFT JOIN draft_revision m
            ON m.tenant=t.tenant AND m.project=t.project AND m.ticket=t.ticket
           AND m.authoring_version=1 AND m.authority_kind=${memberAuthorityKind}
          LEFT JOIN repository_configuration_provenance p
            ON p.tenant=t.tenant AND p.project=t.project
           AND p.revision=t.configuration_revision
          LEFT JOIN repository_configuration_version v
            ON v.tenant=t.tenant AND v.project=t.project
           AND v.name=p.name AND v.digest=p.digest
          LEFT JOIN draft e
            ON e.tenant=t.tenant AND e.project=t.project AND e.ticket=t.ticket
          LEFT JOIN draft_revision a
            ON a.tenant=e.tenant AND a.project=e.project AND a.ticket=e.ticket
           AND a.authoring_version=e.released_authoring_version
          LEFT JOIN LATERAL ticket_runner_loss(t.tenant,t.project,t.ticket) l ON true
          LEFT JOIN LATERAL ticket_run_step_failure(t.tenant,t.project,t.ticket) f ON true
         WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
           AND t.ticket=${ticket}`,
  );
  return found.rows[0];
}

function ticketReleasedAuthoring(
  authoring: ReleaseAuthoring,
): Pick<TicketResource, "program" | "dependencies"> {
  return {
    program: authoring.prog,
    dependencies: [...authoring.deps]
      .sort((left, right) => left - right)
      .map((dependency) => asTicketId(dependency)),
  };
}

interface TicketFollowingRow {
  readonly repository: string;
  readonly held: string;
  readonly head: string;
  readonly holds_head: boolean;
}

async function readTicketFollowing(
  pool: pg.Pool,
  partition: Partition,
  revision: string,
  ticket: Omit<ConfigurationFollowingTicket, "held" | "head" | "repository">,
): Promise<TicketResource["following"]> {
  const found = await pool.query<TicketFollowingRow>(
    sql`SELECT p.repository, c.canonical AS held, k.canonical AS head,
               k.revision=p.revision AS holds_head
          FROM repository_configuration_provenance p
          JOIN configuration_revision c
            ON c.tenant=p.tenant AND c.project=p.project AND c.revision=p.revision
          JOIN repository_configuration_import i
            ON i.tenant=p.tenant AND i.project=p.project
           AND i.repository=p.repository AND i.result='Imported'
          JOIN configuration_revision k
            ON k.tenant=p.tenant AND k.project=p.project
           AND k.revision='repository:'||i.repository_commit||':'||p.name
         WHERE p.tenant=${partition.tenant} AND p.project=${partition.project}
           AND p.revision=${revision}`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  return configurationFollowingRead(
    {
      ...ticket,
      held: asCanonicalConfiguration(row.held),
      head: asCanonicalConfiguration(row.head),
      repository: asRepositoryId(row.repository),
    },
    row.holds_head,
  );
}

async function readTicket(
  pool: pg.Pool,
  partition: Partition,
  ticket: TicketId,
  bounds: TicketUsageResumeBounds,
): Promise<TicketResource | undefined> {
  const row = await readTicketRow(pool, partition, ticket);
  if (row === undefined) return undefined;
  const brief = releasedBriefOf(row.brief);
  const overrides = storedOverridesOf(row.overrides);
  const selection = storedSelectionOf(row.selection);
  const configurationVersion = configurationVersionOf(row);
  const authoring =
    row.released_authoring === null
      ? undefined
      : parseDraftAuthoring(row.released_authoring);
  const following =
    row.phase !== "Pending" ||
    row.configuration_revision === null ||
    authoring === undefined
      ? undefined
      : await readTicketFollowing(pool, partition, row.configuration_revision, {
          brief,
          overrides,
          selection,
          program: authoring.prog,
          dependencies: authoring.deps,
        });
  const runTotals = await postgresTicketRunTotals(pool, partition, ticket);
  const epics = await epicsForTickets(pool, partition, [ticket]);
  return {
    ...ticketResourceWithEpics(
      row,
      await ticketUsageResumes(pool, partition, [row], bounds),
      epics,
    ),
    ...(brief === undefined ? {} : { brief }),
    ...(row.configuration_revision === null
      ? {}
      : {
          configurationRevision: asConfigurationRevisionId(
            row.configuration_revision,
          ),
        }),
    ...(configurationVersion === undefined ? {} : { configurationVersion }),
    ...(overrides === undefined ? {} : { overrides }),
    ...(selection === undefined ? {} : { selection }),
    ...(authoring === undefined ? {} : ticketReleasedAuthoring(authoring)),
    ...(following === undefined ? {} : { following }),
    ...(runTotals === undefined ? {} : { runTotals }),
  };
}

function nativeReadsResources(
  pool: pg.Pool,
  bounds: TicketUsageResumeBounds,
): Pick<NativeReadStore, "operation" | "project" | "ticket"> {
  return {
    operation: async (partition, operation) => {
      const found = await pool.query<PublicOperationRow>(
        sql`SELECT o.operation,to_char(o.accepted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS accepted_at,
                d.state,d.decided_seq,d.outcome_code,d.refusal,
                d.refused_head,d.refused_lifecycle_generation
           FROM operation o JOIN decision_input d
             ON d.tenant=o.tenant AND d.project=o.project
            AND d.input_kind='Operation' AND d.input_id=o.operation
          WHERE o.tenant=${partition.tenant} AND o.project=${partition.project}
            AND o.operation=${operation}`,
      );
      const row = found.rows[0];
      return row === undefined ? undefined : publicOperation(row);
    },
    project: (partition, query) => readProject(pool, partition, query, bounds),
    ticket: (partition, ticket) => readTicket(pool, partition, ticket, bounds),
  };
}

async function nativeReadsActionAsked(
  pool: pg.Pool,
  partition: Partition,
  action: string,
): Promise<NativeActionAsked | undefined> {
  const found = await pool.query<{ action: string; kind: string }>(
    sql`SELECT a.action,a.kind FROM native_action a
      WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
        AND a.action=${action}`,
  );
  const row = found.rows[0];
  if (row === undefined) return undefined;
  const kind = nativeActionKind(row.kind);
  if (kind !== "EvaluationApproval") return { kind };
  const approval = (await evaluationApprovalsAsked(pool, partition, [row])).get(
    row.action,
  );
  if (approval === undefined)
    throw new Error("native read: an evaluation approval stands for nothing");
  return {
    kind,
    approvers: approval.approvers,
    ...(approval.destructive === undefined
      ? {}
      : { destructive: approval.destructive }),
    ...(approval.shown === undefined ? {} : { shown: approval.shown }),
    ...(approval.changesAt === undefined
      ? {}
      : { changesAt: approval.changesAt }),
  };
}

function nativeActionRecord(
  row: NativeActionHistoryRow,
): TicketNativeActionRecord {
  if (
    row.action === null ||
    row.kind === null ||
    row.authorizing_seq === null ||
    row.state === null
  )
    throw new Error("native read: a ticket's action is missing its fence");
  const kind = nativeActionKind(row.kind);
  const named = {
    action: row.action,
    kind,
    authorizingSequence: projectRowCounter(
      row.authorizing_seq,
      "native action authorizing sequence",
    ),
    ...(row.execution === null
      ? {}
      : { execution: asExecutionId(row.execution) }),
  };
  if (row.state === "Open" || row.state === "Withdrawn") {
    if (row.resolution !== null || row.answered_by !== null)
      throw new Error(`native read: a ${row.state} action records an answer`);
    return { ...named, state: row.state };
  }
  if (row.state !== "Resolved")
    throw new Error(`native read: ${row.state} is not a native action state`);
  const resolution = nativeActionResolutions[kind].find(
    (each) => each === row.resolution,
  );
  if (resolution === undefined)
    throw new Error(
      `native read: a resolved ${kind} names an answer it cannot ask for`,
    );
  return {
    ...named,
    state: "Resolved",
    resolution,
    ...(row.answered_by === null
      ? {}
      : {
          answeredBy: asPrincipal(row.answered_by),
          answeredAt: projectRowInstant(row.answered_at, "answering time"),
        }),
  };
}

async function nativeReadsActionHistory(
  pool: pg.Pool,
  partition: Partition,
  ticket: TicketId,
  query: NativeActionPageQuery,
): Promise<TicketNativeActionHistoryPage | undefined> {
  const found = await pool.query<NativeActionHistoryRow>(
    sql`SELECT a.action,a.kind,a.authorizing_seq::text AS authorizing_seq,
               a.state,a.resolution,a.execution,a.answered_by,
               to_char(a.answered_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS answered_at
          FROM ticket_projection t
          LEFT JOIN native_action a
            ON a.tenant=t.tenant AND a.project=t.project AND a.ticket=t.ticket
           AND (${query.after?.authorizingSequence ?? null}::bigint IS NULL
             OR (a.authorizing_seq,a.action) >
                (${query.after?.authorizingSequence ?? null},${query.after?.action ?? null}))
         WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
           AND t.ticket=${ticket}
         ORDER BY a.authorizing_seq,a.action
         LIMIT ${query.limit + 1}`,
  );
  if (found.rows.length === 0) return undefined;
  const actions = found.rows
    .filter((row) => row.action !== null)
    .map(nativeActionRecord);
  const listed = actions.slice(0, query.limit);
  const next = actions.length > query.limit ? listed.at(-1) : undefined;
  return {
    actions: listed,
    ...(next === undefined
      ? {}
      : {
          nextAfter: {
            authorizingSequence: next.authorizingSequence,
            action: next.action,
          },
        }),
  };
}

function nativeReadsActions(
  pool: pg.Pool,
): Pick<
  NativeReadStore,
  | "ticketNativeActions"
  | "nativeActions"
  | "nativeActionAsked"
  | "ticketNativeActionHistory"
> {
  return {
    ticketNativeActionHistory: (partition, ticket, query) =>
      nativeReadsActionHistory(pool, partition, ticket, query),
    nativeActionAsked: (partition, action) =>
      nativeReadsActionAsked(pool, partition, action),
    ticketNativeActions: async (partition, ticket) => {
      const found = await pool.query<OpenNativeActionRow>(
        sql`SELECT a.action,a.kind,a.authorizing_seq::text AS authorizing_seq,
                array_agg(r.resolution) FILTER (WHERE r.resolution IS NOT NULL)
                  AS resolutions
           FROM ticket_projection t
           LEFT JOIN native_action a
             ON a.tenant=t.tenant AND a.project=t.project
            AND a.ticket=t.ticket AND a.state='Open'
           LEFT JOIN native_action_resolution r
             ON r.tenant=a.tenant AND r.project=a.project AND r.action=a.action
          WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
            AND t.ticket=${ticket}
          GROUP BY a.action,a.kind,a.authorizing_seq
          ORDER BY a.action`,
      );
      if (found.rows.length === 0) return undefined;
      return nativeActionsAsking(
        pool,
        partition,
        found.rows.filter((row) => row.action !== null).map(openNativeAction),
      );
    },
    nativeActions: async (partition, query) => {
      const found = await pool.query<ProjectNativeActionRow>(
        sql`SELECT a.ticket::text AS ticket,a.action,a.kind,
                a.authorizing_seq::text AS authorizing_seq,
                array_agg(r.resolution) AS resolutions
           FROM native_action a
           JOIN native_action_resolution r
             ON r.tenant=a.tenant AND r.project=a.project AND r.action=a.action
          WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
            AND a.state='Open'
            AND (${query.after?.authorizingSequence ?? null}::bigint IS NULL
              OR (a.authorizing_seq,a.action) <
                 (${query.after?.authorizingSequence ?? null},${query.after?.action ?? null}))
          GROUP BY a.ticket,a.action,a.kind,a.authorizing_seq
          ORDER BY a.authorizing_seq DESC,a.action DESC
          LIMIT ${query.limit + 1}`,
      );
      const page = nativeActionPage(found.rows, query.limit);
      return {
        ...page,
        actions: await nativeActionsAsking(pool, partition, page.actions),
      };
    },
  };
}

async function readInboxPositions(
  client: pg.PoolClient,
  partition: Partition,
  query: InboxReadQuery,
): Promise<{
  readonly count: number;
  readonly positions: readonly TicketPosition[];
}> {
  const found = await client.query<TicketPositionsRow>(
    sql`WITH acted AS (
          SELECT a.ticket FROM native_action a
           WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
             AND a.state='Open'),
        selected AS (
          SELECT t.ticket,t.seq FROM ticket_projection t
           WHERE t.tenant=${partition.tenant} AND t.project=${partition.project}
             AND (t.phase = ANY(${[...query.phases]}::text[])
               OR t.ticket IN (SELECT a.ticket FROM acted a))),
        page AS (
          SELECT s.ticket,s.seq FROM selected s
           WHERE ${query.after?.sequence ?? null}::bigint IS NULL
              OR (s.seq,s.ticket) <
                 (${query.after?.sequence ?? null}::bigint,${query.after?.ticket ?? null}::bigint)
           ORDER BY s.seq DESC,s.ticket DESC LIMIT ${query.limit + 1})
        SELECT (SELECT count(*) FROM selected)::text AS matched,
               (SELECT array_agg(p.ticket::text ORDER BY p.seq DESC,p.ticket DESC) FROM page p) AS tickets,
               (SELECT array_agg(p.seq::text ORDER BY p.seq DESC,p.ticket DESC) FROM page p) AS seqs`,
  );
  const row = found.rows[0];
  if (row === undefined) throw new Error("inbox read: no positions row");
  const seqs = row.seqs ?? [];
  return {
    count: projectRowCounter(row.matched, "inbox tickets"),
    positions: (row.tickets ?? []).map((ticket, place) => {
      const seq = seqs[place];
      if (seq === undefined)
        throw new Error("inbox read: a ticket's position has no sequence");
      return { ticket, seq };
    }),
  };
}

async function readInboxActions(
  client: pg.PoolClient,
  partition: Partition,
  tickets: readonly string[],
): Promise<InboxReadPage["actions"]> {
  const held = tickets.length * nativeHttpDraftEvaluatorsMax;
  const found = await client.query<ProjectNativeActionRow>(
    sql`SELECT a.ticket::text AS ticket,a.action,a.kind,
               a.authorizing_seq::text AS authorizing_seq,
               array_agg(r.resolution) AS resolutions
          FROM native_action a
          JOIN native_action_resolution r
            ON r.tenant=a.tenant AND r.project=a.project AND r.action=a.action
         WHERE a.tenant=${partition.tenant} AND a.project=${partition.project}
           AND a.state='Open' AND a.ticket = ANY(${[...tickets]}::bigint[])
         GROUP BY a.ticket,a.action,a.kind,a.authorizing_seq
         ORDER BY a.authorizing_seq DESC,a.action DESC
         LIMIT ${held + 1}`,
  );
  if (found.rows.length > held)
    throw new Error(
      "inbox read: a ticket has more open actions than a stage has evaluators",
    );
  return nativeActionsAsking(
    client,
    partition,
    nativeActionPage(found.rows, held).actions,
  );
}

async function readInboxPage(
  client: pg.PoolClient,
  partition: Partition,
  query: InboxReadQuery,
  bounds: TicketUsageResumeBounds,
): Promise<InboxReadPage> {
  const { count, positions } = await readInboxPositions(
    client,
    partition,
    query,
  );
  const page = positions.slice(0, query.limit);
  if (page.length === 0) return { count, tickets: [], actions: [] };
  const tickets = page.map((position) => position.ticket);
  const rows = await readTicketsByIdentity(client, partition, {
    limit: page.length,
    tickets,
  });
  const byTicket = new Map(rows.map((row) => [row.ticket, row]));
  const resumes = await ticketUsageResumes(client, partition, rows, bounds);
  const next = positions.length > query.limit ? page.at(-1) : undefined;
  return {
    count,
    tickets: page.map((position) => {
      const row = byTicket.get(position.ticket);
      if (row === undefined)
        throw new Error("inbox read: a ticket's position has no row");
      return ticketResource(row, resumes);
    }),
    actions: await readInboxActions(client, partition, tickets),
    ...(next === undefined
      ? {}
      : {
          nextAfter: {
            sequence: projectRowCounter(next.seq, "inbox cursor"),
            ticket: asTicketId(projectRowCounter(next.ticket, "inbox cursor")),
          },
        }),
  };
}

export function postgresInboxReads(
  pool: pg.Pool,
  bounds: TicketUsageResumeBounds = ticketUsageResumeBoundsDefault,
): InboxReadStore {
  return {
    inbox: async (partition, query) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const page = await readInboxPage(client, partition, query, bounds);
        await client.query("COMMIT");
        return page;
      } catch (cause) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw cause;
      } finally {
        client.release();
      }
    },
  };
}

export function postgresNativeReads(
  pool: pg.Pool,
  bounds: TicketUsageResumeBounds = ticketUsageResumeBoundsDefault,
): NativeReadStore {
  return {
    ...nativeReadsResources(pool, bounds),
    ...nativeReadsActions(pool),
  };
}
