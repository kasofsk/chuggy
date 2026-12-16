import {
  attemptRefusalBlock,
  checkedExecutionSchedulerConfig,
  executionOwnsSlot,
  executionRoutes,
  recordScheduler,
  type AttemptEvidenceRecord,
  type AttemptLoss,
  type AttemptOpened,
  type AttemptOpening,
  type BlockedReason,
  type ExecutionPolicy,
  type ExecutionProfile,
  type ExecutionSchedulerConfig,
  type ExecutionSchedulerStore,
  type FencedAttempt,
  type LogicalExecution,
  type PhysicalAttempt,
  type SchedulerOwnerId,
  type SchedulerTelemetry,
  type AttemptPlacement,
  type AttemptPlacementPort,
  type ClusterId,
  type Terminalized,
  type WaitingAttempt,
} from "./executionScheduler.ts";
import type { WorkerImageFault } from "../contract/workerEnvironment.ts";
import type { WorkTaskTargetMerge } from "../contract/workerTask.ts";
import type { FinalizerConfig, RepositoryId } from "./finalizer.ts";
import { finalizerLandingBaseRef } from "./finalizerLanding.ts";
import { runEndedLoss } from "./runEvidence.ts";
import type { RecoveryEpoch } from "./projectStore.ts";
import type { TicketServiceConfig } from "./ticketService.ts";
import {
  composeTaskInvocation,
  type FailedLanding,
  type FailedLandingPort,
  type PinnedConfigurationPort,
  type PinnedConfiguration,
  pinnedWorkloadTaskOf,
  type PracticeCatalog,
  type PriorEvaluationReports,
  type PriorEvaluationReportsPort,
  type PriorWorkReports,
  type PriorWorkReportsPort,
  type ProjectNorthStarPort,
  type ReadOnlyRepositoriesPort,
  type RuntimeFacts,
  type RuntimeFactsPort,
  type TaskInvocation,
  type TaskConfigurationReadFault,
  type TaskPurpose,
} from "./taskBriefing.ts";
import type { PolicyAuthorityGrant } from "./taskAuthority.ts";
import type { DraftBrief, TicketBriefPort } from "./ticketBrief.ts";
import type { ProjectRepositoryBindingRead } from "./repositoryConfiguration.ts";
import type {
  DependencyDeliveriesPort,
  DependencyDelivery,
} from "./dependencyDelivery.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Principal } from "./principal.ts";
import {
  workerPoolOwnerStands,
  type PersonalRunnerRegistered,
  type WorkerPoolRoster,
} from "./workerPool.ts";
import {
  workerPoolIncompatibility,
  workerPoolOutcomeRegistered,
  type WorkerPoolAnswered,
} from "./workerPoolAssignment.ts";
import { workTaskInvocation } from "./workerTask.ts";

export interface ExecutionSchedulerService {
  readonly store: ExecutionSchedulerStore;
  readonly placement: AttemptPlacementPort;
  readonly workerPools: WorkerPoolRoster;
  readonly access: ProjectAccess;
  readonly policy: ExecutionPolicy;
  readonly configurations: PinnedConfigurationPort;
  readonly runtimeFacts: RuntimeFactsPort;
  readonly readOnlyRepositories: ReadOnlyRepositoriesPort;
  readonly northStar: ProjectNorthStarPort;
  readonly dependencyDeliveries: DependencyDeliveriesPort;
  readonly priorWorkReports: PriorWorkReportsPort;
  readonly priorEvaluationReports: PriorEvaluationReportsPort;
  readonly failedLanding: FailedLandingPort;
  readonly ticketBriefs: TicketBriefPort;
  readonly bindings: ProjectRepositoryBindingRead;
  readonly practices: PracticeCatalog;
  readonly pipelinePaths: readonly string[];
  readonly workerRuntime: string;
  readonly poolMemoryMib: number;
  readonly config: ExecutionSchedulerConfig;
  readonly ticketService: TicketServiceConfig;
  readonly finalizer: FinalizerConfig;
  readonly metrics: SchedulerTelemetry;
}

export type SchedulerPassNotice =
  | {
      readonly notice: "SiteFault";
      readonly attempt: FencedAttempt;
      readonly why: string;
    }
  | {
      readonly notice: "ErrorUnwritten";
      readonly attempt: FencedAttempt;
      readonly ended: WorkerImageFault | "RunTimedOut";
      readonly text: string;
      readonly why: string;
    };

export interface SchedulerObserved {
  readonly observed: number;
  readonly notices: readonly SchedulerPassNotice[];
}

export interface SchedulerPassReport {
  readonly fenced: number;
  readonly cleaned: number;
  readonly registered: number;
  readonly cancelled: number;
  readonly admitted: number;
  readonly observed: number;
  readonly placed: number;
  readonly resumed: number;
  readonly notices: readonly SchedulerPassNotice[];
}

export async function executionSchedulerCleanup(
  service: ExecutionSchedulerService,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const attempts = await service.store.attemptsAwaitingCleanup(
    config.attemptsPerPassMax,
  );
  let cleaned = 0;
  for (const attempt of attempts) {
    const cancelled = await service.placement.cancel(attempt);
    if (cancelled.cancelled === "Unavailable")
      throw new Error("execution scheduler: attempt cleanup is unavailable");
    if (await service.store.attemptCleanupCompleted(attempt)) cleaned += 1;
  }
  return cleaned;
}

async function schedulerEndAttempt(
  service: ExecutionSchedulerService,
  attempt: FencedAttempt,
  loss: AttemptLoss,
  evidence: AttemptEvidenceRecord,
): Promise<boolean> {
  const ended = await service.store.attemptEnded(attempt, loss, evidence);
  if (ended) {
    recordScheduler(service.metrics, (metrics) => {
      metrics.attemptEnded(loss, evidence);
    });
  }
  return ended;
}

export async function executionSchedulerFence(
  service: ExecutionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const fenced = await service.store.fenceOldEpochAttempts(
    epoch,
    config.attemptsPerPassMax,
  );
  recordScheduler(service.metrics, (metrics) => {
    metrics.fencing("Epoch", fenced);
  });
  return fenced;
}

export async function executionSchedulerRegister(
  service: ExecutionSchedulerService,
  owner: SchedulerOwnerId,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const claims = await service.store.claimRequests(
    owner,
    ["SpawnWork", "SpawnEvaluation"],
    config.requestsPerPassMax,
    config.requestClaimLeaseSecs,
  );
  let registered = 0;
  for (const claim of claims) {
    const outcome = await service.store.registerSpawn(
      claim,
      config.nTasks,
      executionRoutes(
        service.policy.routing,
        claim.partition,
        await service.store.projectPlacement(claim.partition),
      ),
    );
    recordScheduler(service.metrics, (metrics) => {
      metrics.registration(outcome.registered);
      if (outcome.registered === "Conflicting") {
        metrics.incident("ConflictingRegistration");
      }
    });
    if (outcome.registered === "Registered") registered += 1;
  }
  return registered;
}

export async function executionSchedulerCancel(
  service: ExecutionSchedulerService,
  owner: SchedulerOwnerId,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const claims = await service.store.claimRequests(
    owner,
    ["CancelTicketWork"],
    config.requestsPerPassMax,
    config.requestClaimLeaseSecs,
  );
  let cancelled = 0;
  for (const claim of claims) {
    const outcome = await service.store.registerCancellation(claim);
    recordScheduler(service.metrics, (metrics) => {
      metrics.cancellation(outcome.cancelled);
      if (outcome.cancelled === "Registered") {
        metrics.fencing("Cancellation", outcome.placements.length);
      }
    });
    if (outcome.cancelled !== "Registered") continue;
    cancelled += outcome.fenced;
    for (const placement of outcome.placements) {
      await service.placement.cancel(placement);
    }
  }
  return cancelled;
}

export async function executionSchedulerAdmit(
  service: ExecutionSchedulerService,
  cluster: ClusterId,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  let admitted = 0;
  for (let taken = 0; taken < config.admissionsPerPassMax; taken += 1) {
    const outcome = await service.store.admit(cluster);
    recordScheduler(service.metrics, (metrics) => {
      metrics.admission(outcome.admitted);
    });
    if (outcome.admitted !== "Admitted") return admitted;
    admitted += 1;
  }
  return admitted;
}

async function schedulerBlockExecution(
  service: ExecutionSchedulerService,
  attempt: FencedAttempt,
  reason: BlockedReason,
): Promise<void> {
  const blocked = await service.store.blockExecution(
    attempt.partition,
    attempt.execution,
    reason,
  );
  recordScheduler(service.metrics, (metrics) => {
    metrics.blocking(blocked.blocked, reason);
    if (blocked.blocked === "Conflicting") {
      metrics.incident("ImpossibleState");
    }
  });
}

async function schedulerBlock(
  service: ExecutionSchedulerService,
  attempt: FencedAttempt,
  evidence: AttemptEvidenceRecord,
  reason: BlockedReason,
): Promise<boolean> {
  const ended = await schedulerEndAttempt(
    service,
    attempt,
    "Withdrawn",
    evidence,
  );
  await schedulerBlockExecution(service, attempt, reason);
  return ended;
}

type SchedulerRefused =
  | {
      readonly refused: "Block";
      readonly evidence: AttemptEvidenceRecord;
      readonly reason: BlockedReason;
    }
  | { readonly refused: "Hold"; readonly evidence: AttemptEvidenceRecord };

async function schedulerRefuse(
  service: ExecutionSchedulerService,
  attempt: FencedAttempt,
  refused: SchedulerRefused,
): Promise<void> {
  switch (refused.refused) {
    case "Block":
      await schedulerBlock(service, attempt, refused.evidence, refused.reason);
      return;
    case "Hold":
      await schedulerEndAttempt(
        service,
        attempt,
        "Withdrawn",
        refused.evidence,
      );
      return;
  }
}

async function schedulerPolicyFor(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<
  | {
      readonly profile: ExecutionProfile;
      readonly grant: PolicyAuthorityGrant;
      readonly image?: string;
    }
  | SchedulerRefused
> {
  const resolved = await service.policy.profileFor(execution);
  switch (resolved.resolved) {
    case "Profile":
      return {
        profile: resolved.profile,
        grant: resolved.grant,
        ...(resolved.image === undefined ? {} : { image: resolved.image }),
      };
    case "Denied":
      return {
        refused: "Block",
        evidence: "PolicyDenied",
        reason: resolved.reason,
      };
    case "Unavailable":
      return { refused: "Hold", evidence: "PolicyUnavailable" };
  }
}

type BriefingUnready =
  | { readonly gathered: "Missing" }
  | {
      readonly gathered: "Incompatible";
      readonly fault: TaskConfigurationReadFault;
    }
  | { readonly gathered: "Unavailable" };

async function schedulerConfiguration(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<PinnedConfiguration | BriefingUnready> {
  const read = await service.configurations.configuration(
    execution.partition,
    execution,
  );
  switch (read.read) {
    case "Configuration":
      return read.configuration;
    case "Missing":
      return { gathered: "Missing" };
    case "Incompatible":
      return { gathered: "Incompatible", fault: read.fault };
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerRuntimeFacts(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<RuntimeFacts | BriefingUnready> {
  const read = await service.runtimeFacts.facts(
    execution.partition,
    execution.execution,
  );
  switch (read.read) {
    case "Facts":
      return read.facts;
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerReadOnlyRepositories(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<
  | {
      readonly readOnlyRepositories: readonly RepositoryId[];
      readonly pipelinesWritable?: boolean;
      readonly pushPathsRefused?: readonly string[];
    }
  | BriefingUnready
> {
  const read = await service.readOnlyRepositories.repositories(
    execution.partition,
    execution.execution,
  );
  switch (read.read) {
    case "Repositories":
      return {
        readOnlyRepositories: read.repositories,
        ...(read.pipelinesWritable === undefined
          ? {}
          : { pipelinesWritable: read.pipelinesWritable }),
        ...(read.pipelinesWritable === false && service.pipelinePaths.length > 0
          ? { pushPathsRefused: service.pipelinePaths }
          : {}),
      };
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerDependencyDeliveries(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<
  | { readonly dependencyDeliveries: readonly DependencyDelivery[] }
  | BriefingUnready
> {
  const read = await service.dependencyDeliveries.deliveries(
    execution.partition,
    execution.execution,
  );
  switch (read.read) {
    case "Deliveries":
      return { dependencyDeliveries: read.deliveries };
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerNorthStar(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<{ readonly northStar?: string } | BriefingUnready> {
  const read = await service.northStar.northStar(execution.partition);
  switch (read.read) {
    case "NorthStar":
      return read.northStar === undefined ? {} : { northStar: read.northStar };
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerProjectContext(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<
  | {
      readonly northStar?: string;
      readonly readOnlyRepositories: readonly RepositoryId[];
      readonly pipelinesWritable?: boolean;
      readonly pushPathsRefused?: readonly string[];
      readonly dependencyDeliveries: readonly DependencyDelivery[];
    }
  | BriefingUnready
> {
  const readOnly = await schedulerReadOnlyRepositories(service, execution);
  if ("gathered" in readOnly) return readOnly;
  const dependencies = await schedulerDependencyDeliveries(service, execution);
  if ("gathered" in dependencies) return dependencies;
  const northStar = await schedulerNorthStar(service, execution);
  if ("gathered" in northStar) return northStar;
  return { ...northStar, ...readOnly, ...dependencies };
}

function schedulerUnready(
  service: ExecutionSchedulerService,
  unready: BriefingUnready,
): SchedulerRefused {
  switch (unready.gathered) {
    case "Missing":
      return {
        refused: "Block",
        evidence: "PolicyDenied",
        reason: "TicketConfigIncompatible",
      };
    case "Incompatible":
      recordScheduler(service.metrics, (metrics) => {
        metrics.briefing(unready.fault);
      });
      return {
        refused: "Block",
        evidence: `PolicyDenied: ${unready.fault}`,
        reason: "TicketConfigIncompatible",
      };
    case "Unavailable":
      return { refused: "Hold", evidence: "PolicyUnavailable" };
  }
}

async function schedulerPriorWorkReports(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<PriorWorkReports | BriefingUnready> {
  const read = await service.priorWorkReports.reports(
    execution.partition,
    execution.execution,
  );
  switch (read.read) {
    case "Reports":
      return read.reports;
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerPriorEvaluationReports(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<PriorEvaluationReports | BriefingUnready> {
  if (execution.taskKind !== "Work") return { reports: [] };
  const read = await service.priorEvaluationReports.reports(
    execution.partition,
    execution.execution,
  );
  switch (read.read) {
    case "Reports":
      return read.reports;
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

function schedulerFailedLandingChange(landing: FailedLanding): FailedLanding {
  return landing.changeCommit !== undefined || landing.recheck === undefined
    ? landing
    : { ...landing, changeCommit: landing.recheck };
}

async function schedulerFailedLanding(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<{ readonly landing?: FailedLanding } | BriefingUnready> {
  if (execution.taskKind !== "Work") return {};
  const read = await service.failedLanding.landing(
    execution.partition,
    execution.execution,
  );
  switch (read.read) {
    case "Landing":
      return read.landing === undefined
        ? {}
        : { landing: schedulerFailedLandingChange(read.landing) };
    case "Unavailable":
      return { gathered: "Unavailable" };
  }
}

async function schedulerRework(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<
  | {
      readonly priorEvaluationReports: PriorEvaluationReports;
      readonly failedLanding?: FailedLanding;
    }
  | BriefingUnready
> {
  const priorEvaluationReports = await schedulerPriorEvaluationReports(
    service,
    execution,
  );
  if ("gathered" in priorEvaluationReports) return priorEvaluationReports;
  const failed = await schedulerFailedLanding(service, execution);
  if ("gathered" in failed) return failed;
  return {
    priorEvaluationReports,
    ...(failed.landing === undefined ? {} : { failedLanding: failed.landing }),
  };
}

interface TaskLaunch {
  readonly profile: ExecutionProfile;
  readonly image?: string;
  readonly invocation: TaskInvocation;
  readonly targetMerge?: WorkTaskTargetMerge;
  readonly pushPathsRefused?: readonly string[];
  readonly handoffPaths?: readonly string[];
}

async function schedulerLanding(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  brief: DraftBrief | undefined,
): Promise<string | undefined> {
  if (brief?.repository === undefined) return undefined;
  const binding = await service.bindings.binding(
    execution.partition,
    brief.repository,
  );
  return finalizerLandingBaseRef(brief, binding);
}

function schedulerTargetMerge(
  ref: string | undefined,
  pipelinesWritable: boolean | undefined,
  failedLanding: FailedLanding | undefined,
): WorkTaskTargetMerge | undefined {
  if (ref === undefined) return undefined;
  const change = failedLanding?.changeCommit;
  return {
    ref,
    pipelinesWritable: pipelinesWritable !== false,
    ...(change === undefined ? {} : { change }),
  };
}

function schedulerTaskPurpose(
  execution: LogicalExecution,
  configuration: PinnedConfiguration,
): TaskPurpose {
  if (execution.taskKind === "Work") return "Work";
  if (pinnedWorkloadTaskOf(configuration))
    return configuration.workload.runner === "Commands"
      ? "Check"
      : (configuration.workload.purpose ?? "Review");
  return execution.stage === undefined
    ? "Review"
    : (configuration.evaluations?.[execution.stage]?.purpose ?? "Review");
}

function schedulerHandoffPaths(
  execution: LogicalExecution,
  configuration: PinnedConfiguration,
): readonly string[] | undefined {
  if (execution.taskKind !== "Evaluation") return undefined;
  if (!pinnedWorkloadTaskOf(configuration)) return undefined;
  return configuration.workload.runner === "Commands"
    ? configuration.workload.handoffs
    : undefined;
}

async function schedulerPrepared(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<TaskLaunch | SchedulerRefused> {
  const policy = await schedulerPolicyFor(service, execution);
  if ("refused" in policy) return policy;
  const configuration = await schedulerConfiguration(service, execution);
  if ("gathered" in configuration)
    return schedulerUnready(service, configuration);
  const runtime = await schedulerRuntimeFacts(service, execution);
  if ("gathered" in runtime) return schedulerUnready(service, runtime);
  const context = await schedulerProjectContext(service, execution);
  if ("gathered" in context) return schedulerUnready(service, context);
  const { pipelinesWritable, ...project } = context;
  const priorWorkReports = await schedulerPriorWorkReports(service, execution);
  if ("gathered" in priorWorkReports)
    return schedulerUnready(service, priorWorkReports);
  const rework = await schedulerRework(service, execution);
  if ("gathered" in rework) return schedulerUnready(service, rework);
  const brief = await service.ticketBriefs.brief(
    execution.partition,
    execution.ticket,
  );
  const baseRef = await schedulerLanding(service, execution, brief);
  const targetMerge = schedulerTargetMerge(
    baseRef,
    pipelinesWritable,
    rework.failedLanding,
  );
  const composed = composeTaskInvocation(service.practices, {
    purpose: schedulerTaskPurpose(execution, configuration),
    ...(execution.stage === undefined ? {} : { stage: execution.stage }),
    pin: execution,
    configuration,
    runtime,
    ...project,
    priorWorkReports,
    ...rework,
    ...(brief === undefined ? {} : { brief }),
    grant: policy.grant,
  });
  const handoffPaths = schedulerHandoffPaths(execution, configuration);
  switch (composed.composed) {
    case "Composed":
      return {
        profile: policy.profile,
        ...(policy.image === undefined ? {} : { image: policy.image }),
        invocation: composed.invocation,
        ...(targetMerge === undefined ? {} : { targetMerge }),
        ...(project.pushPathsRefused === undefined
          ? {}
          : { pushPathsRefused: project.pushPathsRefused }),
        ...(handoffPaths === undefined ? {} : { handoffPaths }),
      };
    case "Blocked":
      recordScheduler(service.metrics, (metrics) => {
        metrics.briefing(composed.fault);
      });
      return {
        refused: "Block",
        evidence: `PolicyDenied: ${composed.fault}`,
        reason: "TicketConfigIncompatible",
      };
  }
}

async function schedulerPrepare(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  attempt: PhysicalAttempt,
): Promise<TaskLaunch | undefined> {
  const prepared = await schedulerPrepared(service, execution);
  if (!("refused" in prepared)) return prepared;
  await schedulerRefuse(service, attempt, prepared);
  return undefined;
}

function schedulerPlacement(
  execution: LogicalExecution,
  attempt: PhysicalAttempt,
  launch: TaskLaunch,
): AttemptPlacement {
  return {
    partition: execution.partition,
    execution: execution.execution,
    attempt: attempt.attempt,
    generation: attempt.generation,
    ticket: execution.ticket,
    task: execution.task,
    taskKind: execution.taskKind,
    ...(execution.stage === undefined ? {} : { stage: execution.stage }),
    sourceRequest: execution.sourceRequest,
    inputBundle: execution.inputBundle,
    inputBundleDigest: execution.inputBundleDigest,
    configurationRevision: execution.configurationRevision,
    configurationDigest: execution.configurationDigest,
    requirementIdentity: execution.requirementIdentity,
    requirement: execution.requirement,
    requirementDigest: execution.requirementDigest,
    ...(execution.resources === undefined
      ? {}
      : { resources: execution.resources }),
    profile: launch.profile,
    ...(launch.image === undefined ? {} : { image: launch.image }),
    invocation: launch.invocation,
    ...(launch.targetMerge === undefined
      ? {}
      : { targetMerge: launch.targetMerge }),
    ...(launch.pushPathsRefused === undefined
      ? {}
      : { pushPathsRefused: launch.pushPathsRefused }),
    ...(launch.handoffPaths === undefined
      ? {}
      : { handoffPaths: launch.handoffPaths }),
    capability: attempt.capability,
  };
}

async function schedulerPlace(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  attempt: PhysicalAttempt,
): Promise<boolean> {
  const launch = await schedulerPrepare(service, execution, attempt);
  if (launch === undefined) return false;
  if (
    !(await service.store.attemptInvoked(attempt, workTaskInvocation(launch)))
  )
    return false;
  const placed = await service.placement.place(
    schedulerPlacement(execution, attempt, launch),
  );
  recordScheduler(service.metrics, (metrics) => {
    metrics.placement(placed.placed);
  });
  switch (placed.placed) {
    case "Placed": {
      const recorded = await service.store.attemptPlaced(
        attempt,
        placed.placement,
      );
      if (!recorded) {
        await service.placement.cancel(attempt);
      }
      return recorded;
    }
    case "Denied":
      await schedulerBlock(service, attempt, "PlacementDenied", placed.reason);
      return false;
    case "Unavailable":
      await schedulerEndAttempt(
        service,
        attempt,
        "Withdrawn",
        "PlacementUnavailable",
      );
      return false;
  }
}

interface SchedulerOwnerRunners {
  readonly owner: Principal;
  readonly runners: readonly PersonalRunnerRegistered[];
}

async function schedulerOwnerRunners(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<SchedulerOwnerRunners | undefined> {
  const owner = execution.owner;
  if (owner === undefined) return undefined;
  const runners = await service.workerPools.personal(
    execution.partition,
    owner,
  );
  return runners.length === 0 ? undefined : { owner, runners };
}

async function schedulerOwnerRunnersAnswered(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  { owner, runners }: SchedulerOwnerRunners,
): Promise<readonly WorkerPoolAnswered[]> {
  const revoked = !(await workerPoolOwnerStands(
    service.access,
    owner,
    execution.partition,
  ));
  return runners.map((runner) => ({
    partition: execution.partition,
    pool: owner,
    principal: runner.principal,
    capabilities: runner.capabilities,
    memoryCeilingMib: runner.memoryCeilingMib,
    owner,
    allowlist: runner.allowlist,
    revoked,
  }));
}

async function schedulerPoolsAnswered(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<readonly WorkerPoolAnswered[] | undefined> {
  const owned = await schedulerOwnerRunners(service, execution);
  if (owned === undefined) return [];
  try {
    return await schedulerOwnerRunnersAnswered(service, execution, owned);
  } catch {
    return undefined;
  }
}

type SchedulerPoolsAnswer =
  | { readonly pools: "Offerable" }
  | { readonly pools: "Undecided" }
  | Extract<SchedulerRefused, { readonly refused: "Block" }>;

async function schedulerPoolsAsked(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
): Promise<SchedulerPoolsAnswer> {
  const answered = await schedulerPoolsAnswered(service, execution);
  if (answered === undefined) return { pools: "Undecided" };
  const outcome = workerPoolOutcomeRegistered(
    execution,
    answered,
    service.poolMemoryMib,
  );
  switch (outcome) {
    case "DefinitiveIncompatibility":
      return {
        refused: "Block",
        evidence: "PlacementIncompatible",
        reason: workerPoolIncompatibility(
          execution,
          answered,
          service.poolMemoryMib,
        ),
      };
    case "Placeable":
    case "Unavailable":
      return { pools: "Offerable" };
    case "NotApplicable":
      throw new Error(
        `execution scheduler: ${execution.execution} is routed to pools and no pool outcome applies to it`,
      );
  }
}

async function schedulerOfferable(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  attempt: PhysicalAttempt,
): Promise<boolean> {
  const asked = await schedulerPoolsAsked(service, execution);
  if ("refused" in asked) {
    await schedulerRefuse(service, attempt, asked);
    return false;
  }
  return asked.pools === "Offerable";
}

async function schedulerOffer(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  attempt: PhysicalAttempt,
): Promise<void> {
  if (!(await schedulerOfferable(service, execution, attempt))) return;
  const launch = await schedulerPrepare(service, execution, attempt);
  if (launch === undefined) return;
  if (
    !(await service.store.attemptInvoked(attempt, workTaskInvocation(launch)))
  )
    return;
  recordScheduler(service.metrics, (metrics) => {
    metrics.attemptOffered();
  });
}

async function schedulerLaunchOpened(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  attempt: PhysicalAttempt,
): Promise<boolean> {
  switch (execution.route) {
    case "InCluster":
      return schedulerPlace(service, execution, attempt);
    case "Pool":
      await schedulerOffer(service, execution, attempt);
      return false;
  }
}

async function schedulerLaunchOne(
  service: ExecutionSchedulerService,
  execution: LogicalExecution,
  epoch: RecoveryEpoch,
): Promise<boolean> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const opening: AttemptOpening = {
    partition: execution.partition,
    execution: execution.execution,
    epoch,
    leaseSecs: config.attemptLeaseSecs,
    retriesMax: config.attemptRetriesMax,
    placementBackoffSecs: config.placementBackoffSecs,
    runtime: service.workerRuntime,
  };
  const opened = await service.store.openAttempt(opening);
  recordScheduler(service.metrics, (metrics) => {
    metrics.attemptOpened(opened.opened);
  });
  switch (opened.opened) {
    case "Opened":
      return schedulerLaunchOpened(service, execution, opened.attempt);
    case "NotLaunchable":
    case "BackingOff":
      return false;
    case "RetriesExhausted":
    case "AssignmentEnded":
    case "StepFailed":
    case "Carried": {
      const outcome = await schedulerLaunchConcluded(service, opening, opened);
      recordScheduler(service.metrics, (metrics) => {
        metrics.terminalization(outcome.terminalized);
      });
      return false;
    }
  }
}

type SchedulerConcludingOpening = Extract<
  AttemptOpened,
  {
    readonly opened:
      "RetriesExhausted" | "AssignmentEnded" | "StepFailed" | "Carried";
  }
>;

function schedulerLaunchConcluded(
  service: ExecutionSchedulerService,
  opening: AttemptOpening,
  opened: SchedulerConcludingOpening,
): Promise<Terminalized> {
  const { partition, execution } = opening;
  switch (opened.opened) {
    case "RetriesExhausted":
      return service.store.retriesExhausted(partition, execution);
    case "AssignmentEnded":
      return service.store.assignmentEnded(partition, execution);
    case "StepFailed":
      return service.store.stepFailed(partition, execution);
    case "Carried":
      return service.store.carryVerdict(opening, opened.source);
  }
}

function schedulerBlockUnrun(
  service: ExecutionSchedulerService,
  attempt: FencedAttempt,
  fault: WorkerImageFault | undefined,
): Promise<boolean> {
  const block = attemptRefusalBlock(fault);
  return schedulerBlock(service, attempt, block.evidence, block.reason);
}

async function schedulerBlockRefused(
  service: ExecutionSchedulerService,
  epoch: RecoveryEpoch,
  attemptsMax: number,
): Promise<void> {
  const refused = await service.store.refusedAttempts(epoch, attemptsMax);
  for (const attempt of refused)
    await schedulerBlockUnrun(service, attempt, attempt.fault);
}

async function schedulerObserveOne(
  service: ExecutionSchedulerService,
  attempt: FencedAttempt,
  notices: SchedulerPassNotice[],
): Promise<boolean> {
  const workload = await service.placement.observe(attempt);
  switch (workload.observed) {
    case "Unfaulted":
      return false;
    case "ImageFault": {
      const written = await service.placement.writeError(
        attempt,
        workload.text,
      );
      const ended = await schedulerBlockUnrun(service, attempt, workload.fault);
      if (ended && written.written === "Unwritten")
        notices.push({
          notice: "ErrorUnwritten",
          attempt,
          ended: workload.fault,
          text: workload.text,
          why: written.why,
        });
      await service.placement.cancel(attempt);
      return ended;
    }
    case "TimedOut": {
      const written = await service.placement.writeError(
        attempt,
        workload.text,
      );
      const ended = await schedulerEndAttempt(
        service,
        attempt,
        runEndedLoss("RunTimedOut"),
        "RunTimedOut",
      );
      if (ended && written.written === "Unwritten")
        notices.push({
          notice: "ErrorUnwritten",
          attempt,
          ended: "RunTimedOut",
          text: workload.text,
          why: written.why,
        });
      await service.placement.cancel(attempt);
      return ended;
    }
    case "SiteFault": {
      const ended = await schedulerEndAttempt(
        service,
        attempt,
        "Withdrawn",
        "PlacementUnavailable",
      );
      if (ended)
        notices.push({ notice: "SiteFault", attempt, why: workload.why });
      await service.placement.cancel(attempt);
      return ended;
    }
  }
}

export async function executionSchedulerObserve(
  service: ExecutionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<SchedulerObserved> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const attempts = await service.store.attemptsAwaitingObservation(
    epoch,
    config.attemptsPerPassMax,
  );
  const notices: SchedulerPassNotice[] = [];
  let observed = 0;
  for (const attempt of attempts) {
    if (await schedulerObserveOne(service, attempt, notices)) observed += 1;
  }
  return { observed, notices };
}

async function schedulerWaitingWithdraw(
  service: ExecutionSchedulerService,
  attempt: WaitingAttempt,
  evidence: AttemptEvidenceRecord,
  reason?: BlockedReason,
): Promise<void> {
  if (!(await service.store.waitingAttemptWithdrawn(attempt, evidence))) return;
  recordScheduler(service.metrics, (metrics) => {
    metrics.attemptEnded("Withdrawn", evidence);
  });
  if (reason !== undefined)
    await schedulerBlockExecution(service, attempt, reason);
}

async function schedulerWaitingChecked(
  service: ExecutionSchedulerService,
  attempt: WaitingAttempt,
): Promise<void> {
  if (!attempt.projectActive) {
    await schedulerWaitingWithdraw(service, attempt, "PlacementUnavailable");
    return;
  }
  const execution = await service.store.execution(
    attempt.partition,
    attempt.execution,
  );
  if (execution === undefined || !executionOwnsSlot(execution.status)) return;
  const asked = await schedulerPoolsAsked(service, execution);
  if ("refused" in asked) {
    await schedulerWaitingWithdraw(
      service,
      attempt,
      asked.evidence,
      asked.reason,
    );
    return;
  }
  if (asked.pools === "Undecided") return;
  const prepared = await schedulerPrepared(service, execution);
  if ("refused" in prepared) {
    if (prepared.refused === "Block")
      await schedulerWaitingWithdraw(
        service,
        attempt,
        prepared.evidence,
        prepared.reason,
      );
    return;
  }
  const outdated = await service.store.waitingAttemptOutdated(attempt, {
    invocation: workTaskInvocation(prepared),
    runtime: service.workerRuntime,
  });
  if (outdated)
    recordScheduler(service.metrics, (metrics) => {
      metrics.attemptEnded("Withdrawn", "PlacementUnavailable");
    });
}

async function schedulerWaitingCheck(
  service: ExecutionSchedulerService,
  epoch: RecoveryEpoch,
  attemptsMax: number,
): Promise<void> {
  const waiting = await service.store.waitingAttempts(epoch, attemptsMax);
  for (const attempt of waiting)
    await schedulerWaitingChecked(service, attempt);
}

export async function executionSchedulerLaunch(
  service: ExecutionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  await schedulerBlockRefused(service, epoch, config.attemptsPerPassMax);
  await schedulerWaitingCheck(service, epoch, config.attemptsPerPassMax);
  const reaped = await service.store.reapLapsedAttempts(
    epoch,
    config.attemptsPerPassMax,
  );
  recordScheduler(service.metrics, (metrics) => {
    metrics.reaping(reaped);
  });
  const waiting = await service.store.unlaunched(
    epoch,
    config.launchesPerPassMax,
  );
  let placed = 0;
  for (const execution of waiting) {
    if (await schedulerLaunchOne(service, execution, epoch)) placed += 1;
  }
  return placed;
}

export async function executionSchedulerResume(
  service: ExecutionSchedulerService,
): Promise<number> {
  const config = checkedExecutionSchedulerConfig(
    service.config,
    service.ticketService,
    service.finalizer,
  );
  const lost = await service.store.runnerLostTickets(
    config.attemptRetriesMax,
    config.resumesPerPassMax,
  );
  let resumed = 0;
  for (const ticket of lost) {
    const outcome = await service.store.resumeRunnerLoss({
      ticket,
      lossesMax: config.attemptRetriesMax,
      mailbox: service.ticketService,
    });
    if (outcome.resumed === "Submitted") resumed += 1;
  }
  const limited = await service.store.rateLimitedTickets(
    config.attemptRetriesMax,
    config.attemptRateLimitsMax,
    config.resumesPerPassMax,
  );
  for (const ticket of limited) {
    const outcome = await service.store.resumeRateLimit({
      ticket,
      lossesMax: config.attemptRetriesMax,
      rateLimitsMax: config.attemptRateLimitsMax,
      mailbox: service.ticketService,
    });
    if (outcome.resumed === "Submitted") resumed += 1;
  }
  return resumed;
}

export async function executionSchedulerPass(
  service: ExecutionSchedulerService,
  owner: SchedulerOwnerId,
  epoch: RecoveryEpoch,
  cluster: ClusterId,
): Promise<SchedulerPassReport> {
  const fenced = await executionSchedulerFence(service, epoch);
  const cleaned = await executionSchedulerCleanup(service);
  const cancelled = await executionSchedulerCancel(service, owner);
  const registered = await executionSchedulerRegister(service, owner);
  const admitted = await executionSchedulerAdmit(service, cluster);
  const { observed, notices } = await executionSchedulerObserve(service, epoch);
  const placed = await executionSchedulerLaunch(service, epoch);
  const resumed = await executionSchedulerResume(service);
  return {
    fenced,
    cleaned,
    registered,
    cancelled,
    admitted,
    observed,
    placed,
    resumed,
    notices,
  };
}
