import { configurationWithOverrides } from "../../contract/configurationOverrides.ts";
import {
  workerImageFaults,
  type WorkerImageFault,
} from "../../contract/workerEnvironment.ts";
import {
  asStageIndex,
  asTaskId,
  asTicketId,
  type StageIndex,
} from "../../domain/ids.ts";
import {
  allAttemptStates,
  allExecutionOutcomes,
  allExecutionRoutes,
  allExecutionStatuses,
  asAttemptId,
  asAttemptCapabilityId,
  asAttemptCapabilitySecret,
  asCapacityAccountId,
  asClusterId,
  asExecutionId,
  asPlacementId,
  type AttemptState,
  type ExecutionOutcome,
  type ExecutionRoute,
  type ExecutionStatus,
  type ExecutionTaskKind,
  type LogicalExecution,
  type PhysicalAttempt,
} from "../../interpreter/executionScheduler.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import { asPrincipal } from "../../interpreter/principal.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type Partition,
} from "../../interpreter/projectStore.ts";
import { asResultManifestId } from "../../interpreter/resultManifest.ts";
import { projectRowCounter } from "./rows.ts";
import { storedOverridesOf, storedSelectionOf } from "./ticketBrief.ts";
import {
  asExecutionRequirement,
  executionAgentCapability,
  type RequirementSource,
} from "../../contract/executionRequirement.ts";
import type { TaskResources } from "../../interpreter/taskResources.ts";
import { declaredConfigurationIsCatalog } from "../../interpreter/authoring.ts";
import {
  catalogWorkloadTask,
  workloadTaskPositionOf,
  type WorkloadTask,
} from "../../interpreter/workloadTask.ts";

export interface ExecutionRow {
  readonly tenant: string;
  readonly project: string;
  readonly execution: string;
  readonly placement: string;
  readonly owner: string | null;
  readonly ticket: string;
  readonly task: string;
  readonly task_kind: string;
  readonly stage: string | null;
  readonly evaluator: string | null;
  readonly source_request: string;
  readonly input_bundle: string | null;
  readonly input_bundle_digest: string | null;
  readonly source_seq: string;
  readonly source_effect: string;
  readonly ticket_version: string;
  readonly account: string;
  readonly cluster: string;
  readonly configuration_revision: string;
  readonly configuration_digest: string;
  readonly configuration_canonical: string;
  readonly configuration_overrides: string | null;
  readonly configuration_selection: string | null;
  readonly requirement_identity: string;
  readonly requirement_value: string | null;
  readonly requirement_digest: string | null;
  readonly requirement_source: string | null;
  readonly platform_default_version: string | null;
  readonly cpu_millis: number | null;
  readonly memory_mib: number | null;
  readonly status: string;
  readonly outcome: string | null;
  readonly result_manifest: string | null;
  readonly completion_operation: string | null;
  readonly attempts_opened: string;
  readonly retries_spent: string;
}

export interface AttemptRow {
  readonly tenant: string;
  readonly project: string;
  readonly execution: string;
  readonly attempt: string;
  readonly attempt_number: string;
  readonly generation: string;
  readonly recovery_epoch: string;
  readonly state: string;
  readonly workload: string | null;
  readonly authoritative: boolean;
  readonly capability: string;
  readonly capability_secret: string;
  readonly manifest: string;
}

export function schedulerRowPartition(row: {
  readonly tenant: string;
  readonly project: string;
}): Partition {
  return { tenant: asTenantId(row.tenant), project: asProjectId(row.project) };
}

function executionRowStatus(value: string): ExecutionStatus {
  const found = allExecutionStatuses.find((status) => status === value);
  if (found === undefined) {
    throw new Error(
      `execution row: ${value} is not a logical status this code knows`,
    );
  }
  return found;
}

function executionRowOutcome(value: string): ExecutionOutcome {
  const found = allExecutionOutcomes.find((outcome) => outcome === value);
  if (found === undefined) {
    throw new Error(
      `execution row: ${value} is not a terminal outcome this code knows`,
    );
  }
  return found;
}

function executionRowRoute(value: string): ExecutionRoute {
  const found = allExecutionRoutes.find((route) => route === value);
  if (found === undefined) {
    throw new Error(`execution row: ${value} is not a route this code knows`);
  }
  return found;
}

function attemptRowState(value: string): AttemptState {
  const found = allAttemptStates.find((state) => state === value);
  if (found === undefined) {
    throw new Error(
      `execution attempt row: ${value} is not an attempt state this code knows`,
    );
  }
  return found;
}

export function attemptRowImageFault(value: string): WorkerImageFault {
  const found = workerImageFaults.find((fault) => fault === value);
  if (found === undefined) {
    throw new Error(
      `execution attempt row: ${value} is not an image fault this code knows`,
    );
  }
  return found;
}

export function executionRowTaskKind(value: string): ExecutionTaskKind {
  if (value !== "Work" && value !== "Evaluation") {
    throw new Error(
      `execution row: ${value} is not a task kind a spawn request declares`,
    );
  }
  return value;
}

function executionRowRequirementSource(value: string): RequirementSource {
  if (
    value !== "TaskKindDefault" &&
    value !== "TicketDefault" &&
    value !== "PlatformDefault"
  )
    throw new Error(`execution row: ${value} is not a requirement source`);
  return value;
}

function executionRowSettlement(row: ExecutionRow) {
  return {
    ...(row.outcome === null
      ? {}
      : { outcome: executionRowOutcome(row.outcome) }),
    ...(row.result_manifest === null
      ? {}
      : { resultManifest: asResultManifestId(row.result_manifest) }),
    ...(row.completion_operation === null
      ? {}
      : { completionOperation: asOperationId(row.completion_operation) }),
  };
}

function executionRowAgentCapability(row: ExecutionRow) {
  const configuration = JSON.parse(row.configuration_canonical) as unknown;
  const capability = declaredConfigurationIsCatalog(configuration)
    ? executionRowWorkloadCapability(row, configuration)
    : executionAgentCapability(
        configurationWithOverrides(
          configuration,
          storedOverridesOf(row.configuration_overrides),
        ),
      );
  return capability === undefined ? {} : { agentCapability: capability };
}

function executionRowWorkloadCapability(
  row: ExecutionRow,
  configuration: unknown,
) {
  const task = schedulerRowWorkloadTask(
    row,
    executionRowTaskKind(row.task_kind),
    configuration,
  );
  return task === undefined || task.workload.runner === "Approval"
    ? undefined
    : executionAgentCapability({ worker: task.workload.worker });
}

export interface SchedulerWorkloadColumns {
  readonly configuration_canonical: string;
  readonly configuration_overrides: string | null;
  readonly configuration_selection: string | null;
  readonly stage: string | null;
  readonly evaluator: string | null;
}

export function schedulerRowWorkloadTask(
  row: SchedulerWorkloadColumns,
  kind: ExecutionTaskKind,
  configuration: unknown = JSON.parse(row.configuration_canonical) as unknown,
): WorkloadTask | undefined {
  if (!declaredConfigurationIsCatalog(configuration)) return undefined;
  const position = workloadTaskPositionOf(
    kind,
    taskRowStage(row.stage).stage,
    taskRowEvaluator(row.evaluator).evaluator,
  );
  return position === undefined
    ? undefined
    : catalogWorkloadTask(
        configuration,
        storedOverridesOf(row.configuration_overrides),
        storedSelectionOf(row.configuration_selection),
        position,
      );
}

export function executionRowResources(row: {
  readonly cpu_millis: number | null;
  readonly memory_mib: number | null;
}): { readonly resources?: TaskResources } {
  return row.cpu_millis === null && row.memory_mib === null
    ? {}
    : {
        resources: {
          ...(row.cpu_millis === null ? {} : { cpuMillis: row.cpu_millis }),
          ...(row.memory_mib === null ? {} : { memoryMib: row.memory_mib }),
        },
      };
}

export function taskRowStage(stage: string | null): {
  readonly stage?: StageIndex;
} {
  return stage === null
    ? {}
    : { stage: asStageIndex(projectRowCounter(stage, "task stage") - 1) };
}

export function taskRowEvaluator(evaluator: string | null): {
  readonly evaluator?: number;
} {
  return evaluator === null
    ? {}
    : { evaluator: projectRowCounter(evaluator, "task evaluator") };
}

export function executionRowLogical(row: ExecutionRow): LogicalExecution {
  if (row.input_bundle === null || row.input_bundle_digest === null)
    throw new Error("execution row: a registered task has no input bundle");
  return {
    partition: schedulerRowPartition(row),
    execution: asExecutionId(row.execution),
    route: executionRowRoute(row.placement),
    ...(row.owner === null ? {} : { owner: asPrincipal(row.owner) }),
    ticket: asTicketId(projectRowCounter(row.ticket, "execution ticket")),
    task: asTaskId(projectRowCounter(row.task, "execution task")),
    taskKind: executionRowTaskKind(row.task_kind),
    ...taskRowStage(row.stage),
    ...taskRowEvaluator(row.evaluator),
    sourceRequest: row.source_request,
    inputBundle: row.input_bundle,
    inputBundleDigest: row.input_bundle_digest,
    sourceSeq: projectRowCounter(row.source_seq, "authorizing sequence"),
    sourceEffect: projectRowCounter(row.source_effect, "effect position"),
    ticketVersion: projectRowCounter(row.ticket_version, "ticket version"),
    account: asCapacityAccountId(row.account),
    cluster: asClusterId(row.cluster),
    configurationRevision: row.configuration_revision,
    configurationDigest: row.configuration_digest,
    requirementIdentity: row.requirement_identity,
    ...executionRowRequirement(row),
    ...executionRowAgentCapability(row),
    ...executionRowResources(row),
    status: executionRowStatus(row.status),
    ...executionRowSettlement(row),
    attemptsOpened: projectRowCounter(row.attempts_opened, "attempts opened"),
    retriesSpent: projectRowCounter(row.retries_spent, "retries spent"),
  };
}

function executionRowRequirement(
  row: ExecutionRow,
): Pick<
  LogicalExecution,
  | "requirement"
  | "requirementDigest"
  | "requirementSource"
  | "platformDefaultVersion"
> {
  if (
    row.requirement_value === null ||
    row.requirement_digest === null ||
    row.requirement_source === null ||
    row.platform_default_version === null
  )
    throw new Error(
      `postgres scheduler: execution ${row.execution} awaits a person and names no requirement to place`,
    );
  return {
    requirement: asExecutionRequirement(
      JSON.parse(row.requirement_value) as unknown,
    ),
    requirementDigest: row.requirement_digest,
    requirementSource: executionRowRequirementSource(row.requirement_source),
    platformDefaultVersion: projectRowCounter(
      row.platform_default_version,
      "platform default version",
    ),
  };
}

export function attemptRowPhysical(row: AttemptRow): PhysicalAttempt {
  return {
    partition: schedulerRowPartition(row),
    execution: asExecutionId(row.execution),
    attempt: asAttemptId(row.attempt),
    generation: projectRowCounter(row.generation, "attempt generation"),
    attemptNumber: projectRowCounter(row.attempt_number, "attempt number"),
    recoveryEpoch: asRecoveryEpoch(row.recovery_epoch),
    state: attemptRowState(row.state),
    authoritative: row.authoritative,
    capability: {
      id: asAttemptCapabilityId(row.capability),
      secret: asAttemptCapabilitySecret(row.capability_secret),
      manifest: asResultManifestId(row.manifest),
    },
    ...(row.workload === null
      ? {}
      : { placement: asPlacementId(row.workload) }),
  };
}
