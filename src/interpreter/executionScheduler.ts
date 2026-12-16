import type { Workload } from "../contract/workloadConfiguration.ts";
import type {
  WorkTaskDocument,
  WorkTaskTargetMerge,
} from "../contract/workerTask.ts";
import { placementRoutes, placementRouteSources } from "../contract/rosters.ts";
import {
  workerImageFaults,
  type WorkerImageFault,
} from "../contract/workerEnvironment.ts";
import type { Config as DomainConfig } from "../domain/config.ts";
import type { TaskId, TicketId } from "../domain/ids.ts";
import type { TaskPurpose } from "./briefingTemplate.ts";
import { checkedFinalizerConfig } from "./finalizer.ts";
import type { FinalizerConfig } from "./finalizer.ts";
import type { OperationId } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import { mailboxCompletionRoom, observe } from "./ticketService.ts";
import type { TicketServiceConfig } from "./ticketService.ts";
import type {
  Partition,
  ProjectId,
  RecoveryEpoch,
  TenantId,
} from "./projectStore.ts";
import type { ResultManifest, ResultManifestId } from "./resultManifest.ts";
import type {
  BriefingFault,
  TaskConfigurationReadFault,
  TaskInvocation,
} from "./taskBriefing.ts";
import type { PolicyAuthorityGrant } from "./taskAuthority.ts";
import type { TaskResources } from "./taskResources.ts";
import type {
  ExecutionCapability,
  ExecutionRequirement,
  ExecutionTaskKind,
  RequirementSource,
} from "../contract/executionRequirement.ts";
export type { ExecutionTaskKind } from "../contract/executionRequirement.ts";
export {
  asAttemptId,
  asCapacityAccountId,
  asClusterId,
  asExecutionId,
  asSchedulerOwnerId,
  asPlacementId,
  schedulerIdentityCharsMax,
  type AttemptId,
  type CapacityAccountId,
  type ClusterId,
  type ExecutionId,
  type SchedulerOwnerId,
  type PlacementId,
} from "./schedulerIdentity.ts";
import type {
  AttemptId,
  CapacityAccountId,
  ClusterId,
  ExecutionId,
  SchedulerOwnerId,
  PlacementId,
} from "./schedulerIdentity.ts";

export type ExecutionStatus =
  "Queued" | "Admitted" | "Launching" | "Running" | "Terminal" | "Cancelled";

export const allExecutionStatuses: readonly ExecutionStatus[] = [
  "Queued",
  "Admitted",
  "Launching",
  "Running",
  "Terminal",
  "Cancelled",
];

export type ExecutionStanding = ExecutionStatus | "Awaiting";

export const allExecutionStandings: readonly ExecutionStanding[] = [
  ...allExecutionStatuses,
  "Awaiting",
];

export type ExecutionOutcome =
  "Passed" | "Failed" | "Blocked" | "ProcessFailed";

export const allExecutionOutcomes: readonly ExecutionOutcome[] = [
  "Passed",
  "Failed",
  "Blocked",
  "ProcessFailed",
];

export function taskPurposeForKind(kind: ExecutionTaskKind): TaskPurpose {
  switch (kind) {
    case "Work":
      return "Work";
    case "Evaluation":
      return "Review";
  }
}

export interface Entitlement {
  readonly reserved: number;
  readonly maximum: number;
}

export interface CapacityExecution {
  readonly project: string;
  readonly ticket: number;
  readonly task: number;
  readonly account: string;
  readonly sourceSeq: number;
  readonly sourceEffect: number;
  readonly status: ExecutionStatus;
}

export function executionOwnsSlot(status: ExecutionStatus): boolean {
  switch (status) {
    case "Admitted":
    case "Launching":
    case "Running":
      return true;
    case "Queued":
    case "Terminal":
    case "Cancelled":
      return false;
  }
}

export function executionLegalMove(
  before: ExecutionStatus,
  after: ExecutionStatus,
  requirementNamed: boolean,
): boolean {
  switch (before) {
    case "Queued":
      return (
        after === "Admitted" ||
        after === "Cancelled" ||
        (after === "Terminal" && !requirementNamed)
      );
    case "Admitted":
      return (
        after === "Launching" || after === "Terminal" || after === "Cancelled"
      );
    case "Launching":
      return (
        after === "Running" || after === "Terminal" || after === "Cancelled"
      );
    case "Running":
      return after === "Terminal" || after === "Cancelled";
    case "Terminal":
      return after === "Terminal";
    case "Cancelled":
      return after === "Cancelled";
  }
}

export function executionActiveCount(
  executions: readonly CapacityExecution[],
): number {
  return executions.filter((each) => executionOwnsSlot(each.status)).length;
}

export function executionAccountActiveCount(
  executions: readonly CapacityExecution[],
  account: string,
): number {
  return executions.filter(
    (each) => each.account === account && executionOwnsSlot(each.status),
  ).length;
}

export function executionEntitlementOf(
  entitlements: ReadonlyMap<string, Entitlement>,
  account: string,
): Entitlement {
  const found = entitlements.get(account);
  if (found === undefined) {
    throw new Error(
      `execution capacity: account ${account} has no entitlement in the current policy revision`,
    );
  }
  return found;
}

export function executionReservationDeficit(
  entitlements: ReadonlyMap<string, Entitlement>,
  executions: readonly CapacityExecution[],
  account: string,
): number {
  const left =
    executionEntitlementOf(entitlements, account).reserved -
    executionAccountActiveCount(executions, account);
  return left > 0 ? left : 0;
}

export function executionMayAdmit(
  clusterSlotsMax: number,
  entitlements: ReadonlyMap<string, Entitlement>,
  executions: readonly CapacityExecution[],
  candidate: CapacityExecution,
): boolean {
  return (
    candidate.status === "Queued" &&
    executionActiveCount(executions) < clusterSlotsMax &&
    executionAccountActiveCount(executions, candidate.account) <
      executionEntitlementOf(entitlements, candidate.account).maximum
  );
}

export function executionPreferredOver(
  entitlements: ReadonlyMap<string, Entitlement>,
  executions: readonly CapacityExecution[],
  left: CapacityExecution,
  right: CapacityExecution,
): boolean {
  return (
    executionReservationDeficit(entitlements, executions, left.account) > 0 &&
    executionReservationDeficit(entitlements, executions, right.account) === 0
  );
}

export function executionIdentityUnique(
  executions: readonly CapacityExecution[],
): boolean {
  const keys = executions.map(
    (each) =>
      `${String(each.project.length)}:${each.project}/${String(each.ticket)}/${String(each.task)}`,
  );
  return new Set(keys).size === executions.length;
}

export function executionProvenanceWellFormed(
  executions: readonly CapacityExecution[],
): boolean {
  return executions.every(
    (each) =>
      each.project.length > 0 && each.sourceSeq >= 1 && each.sourceEffect >= 0,
  );
}

export function executionCapacitySafe(
  clusterSlotsMax: number,
  entitlements: ReadonlyMap<string, Entitlement>,
  executions: readonly CapacityExecution[],
): boolean {
  return (
    executionActiveCount(executions) <= clusterSlotsMax &&
    executionIdentityUnique(executions) &&
    executionProvenanceWellFormed(executions) &&
    executions.every((each) => {
      const entitlement = executionEntitlementOf(entitlements, each.account);
      return (
        entitlement.reserved >= 0 &&
        entitlement.maximum >= entitlement.reserved &&
        executionAccountActiveCount(executions, each.account) <=
          entitlement.maximum
      );
    })
  );
}

export const allExecutionRoutes = placementRoutes;
export type ExecutionRoute = (typeof allExecutionRoutes)[number];

export type ExecutionRoutes = Readonly<
  Record<ExecutionTaskKind, ExecutionRoute>
>;

export interface ExecutionRouting {
  readonly routes: ExecutionRoutes;
  readonly projectRoutes: ReadonlyMap<
    TenantId,
    ReadonlyMap<ProjectId, Partial<ExecutionRoutes>>
  >;
}

export const allExecutionRouteSources = placementRouteSources;
export type ExecutionRouteSource = (typeof allExecutionRouteSources)[number];

export interface ExecutionRouteResolved {
  readonly route: ExecutionRoute;
  readonly source: ExecutionRouteSource;
}

export type ExecutionRoutesResolved = Readonly<
  Record<ExecutionTaskKind, ExecutionRouteResolved>
>;

export function executionRouteOverride(
  routing: ExecutionRouting,
  partition: Partition,
): Partial<ExecutionRoutes> | undefined {
  return routing.projectRoutes.get(partition.tenant)?.get(partition.project);
}

export function executionRoutesResolved(
  defaults: ExecutionRoutes,
  override: Partial<ExecutionRoutes> | undefined,
  placement: ExecutionRoutes | undefined,
): ExecutionRoutesResolved {
  const resolved = (kind: ExecutionTaskKind): ExecutionRouteResolved => {
    const overridden = override?.[kind];
    if (overridden !== undefined)
      return { route: overridden, source: "Override" };
    if (placement !== undefined)
      return { route: placement[kind], source: "Project" };
    return { route: defaults[kind], source: "Default" };
  };
  return { Work: resolved("Work"), Evaluation: resolved("Evaluation") };
}

export function executionRoutes(
  routing: ExecutionRouting,
  partition: Partition,
  placement: ExecutionRoutes | undefined,
): ExecutionRoutes {
  const resolved = executionRoutesResolved(
    routing.routes,
    executionRouteOverride(routing, partition),
    placement,
  );
  return { Work: resolved.Work.route, Evaluation: resolved.Evaluation.route };
}

export function executionTaskRoute(
  routes: ExecutionRoutes,
  kind: ExecutionTaskKind,
  workload: Workload | undefined,
): ExecutionRoute {
  if (workload === undefined || workload.runner === "Approval")
    return routes[kind];
  return workload.route ?? routes[kind];
}

export interface LogicalExecution {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly route: ExecutionRoute;
  readonly owner?: Principal;
  readonly ticket: TicketId;
  readonly task: TaskId;
  readonly taskKind: ExecutionTaskKind;
  readonly stage?: number;
  readonly evaluator?: number;
  readonly sourceRequest: string;
  readonly inputBundle: string;
  readonly inputBundleDigest: string;
  readonly sourceSeq: number;
  readonly sourceEffect: number;
  readonly ticketVersion: number;
  readonly account: CapacityAccountId;
  readonly cluster: ClusterId;
  readonly configurationRevision: string;
  readonly configurationDigest: string;
  readonly requirementIdentity: string;
  readonly requirement: ExecutionRequirement;
  readonly requirementDigest: string;
  readonly requirementSource: RequirementSource;
  readonly agentCapability?: ExecutionCapability;
  readonly platformDefaultVersion: number;
  readonly resources?: TaskResources;
  readonly status: ExecutionStatus;
  readonly outcome?: ExecutionOutcome;
  readonly resultManifest?: ResultManifestId;
  readonly completionOperation?: OperationId;
  readonly attemptsOpened: number;
  readonly retriesSpent: number;
}

export interface FencedAttempt {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly generation: number;
}

declare const attemptCapabilityIdBrand: unique symbol;
declare const attemptCapabilitySecretBrand: unique symbol;

export type AttemptCapabilityId = string & {
  readonly [attemptCapabilityIdBrand]: true;
};

export type AttemptCapabilitySecret = string & {
  readonly [attemptCapabilitySecretBrand]: true;
};

export interface AttemptCapability {
  readonly id: AttemptCapabilityId;
  readonly secret: AttemptCapabilitySecret;
  readonly manifest: ResultManifestId;
}

export function asAttemptCapabilityId(value: string): AttemptCapabilityId {
  return value as AttemptCapabilityId;
}

export function asAttemptCapabilitySecret(
  value: string,
): AttemptCapabilitySecret {
  return value as AttemptCapabilitySecret;
}

export interface PhysicalAttempt extends FencedAttempt {
  readonly attemptNumber: number;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly state: AttemptState;
  readonly authoritative: boolean;
  readonly placement?: PlacementId;
  readonly capability: AttemptCapability;
}

export type AttemptState =
  | "Placing"
  | "Running"
  | "Reported"
  | "Lost"
  | "Withdrawn"
  | "Superseded"
  | "Carried";

export const allAttemptStates: readonly AttemptState[] = [
  "Placing",
  "Running",
  "Reported",
  "Lost",
  "Withdrawn",
  "Superseded",
  "Carried",
];

export type AttemptLoss = "Lost" | "Withdrawn";

export type AttemptEvidence =
  | "PolicyDenied"
  | "PolicyUnavailable"
  | "PlacementDenied"
  | "PlacementUnavailable"
  | "PlacementIncompatible"
  | "PlacementRefused"
  | "Evicted"
  | "Vanished"
  | "LeaseExpired"
  | "ManifestInvalid"
  | "Fenced"
  | "RunFailed"
  | "RunRateLimited"
  | "RunCreditsExhausted"
  | "RunTurnsExhausted"
  | "RunUploadRefused"
  | "RunCloneFailed"
  | "RunSetupFailed"
  | "RunCommitFailed"
  | "RunPushFailed"
  | "RunTimedOut"
  | "RunDiskLow"
  | "RunCredentialAbsent"
  | WorkerImageFault;

export const allAttemptEvidence: readonly AttemptEvidence[] = [
  "PolicyDenied",
  "PolicyUnavailable",
  "PlacementDenied",
  "PlacementUnavailable",
  "PlacementIncompatible",
  "PlacementRefused",
  "Evicted",
  "Vanished",
  "LeaseExpired",
  "ManifestInvalid",
  "Fenced",
  "RunFailed",
  "RunRateLimited",
  "RunCreditsExhausted",
  "RunTurnsExhausted",
  "RunUploadRefused",
  "RunCloneFailed",
  "RunSetupFailed",
  "RunCommitFailed",
  "RunPushFailed",
  "RunTimedOut",
  "RunDiskLow",
  "RunCredentialAbsent",
  ...workerImageFaults,
];

export type AttemptEvidenceRecord =
  | AttemptEvidence
  | `${AttemptEvidence}: ${BriefingFault | TaskConfigurationReadFault}`;

export function attemptEvidenceLabel(
  recorded: string,
): AttemptEvidence | undefined {
  const label = recorded.split(": ", 1)[0];
  return allAttemptEvidence.find((known) => known === label);
}

export type SpawnRegistered =
  | { readonly registered: "Registered"; readonly created: number }
  | { readonly registered: "AlreadyRegistered"; readonly created: 0 }
  | { readonly registered: "Superseded" }
  | { readonly registered: "Conflicting"; readonly incident: string };

export type CancellationRegistered =
  | {
      readonly cancelled: "Registered";
      readonly fenced: number;
      readonly placements: readonly FencedAttempt[];
    }
  | { readonly cancelled: "AlreadyFulfilled" };

export type Admitted =
  | { readonly admitted: "Admitted"; readonly execution: ExecutionId }
  | { readonly admitted: "NoCandidate" }
  | { readonly admitted: "ClusterFull" }
  | { readonly admitted: "AccountAtMaximum" }
  | { readonly admitted: "HeldBetweenStages" };

export interface AttemptOpening {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly epoch: RecoveryEpoch;
  readonly leaseSecs: number;
  readonly retriesMax: number;
  readonly placementBackoffSecs: number;
  readonly runtime: string;
}

export type AttemptOpened =
  | { readonly opened: "Opened"; readonly attempt: PhysicalAttempt }
  | { readonly opened: "NotLaunchable"; readonly status: ExecutionStatus }
  | { readonly opened: "BackingOff" }
  | { readonly opened: "RetriesExhausted" }
  | { readonly opened: "AssignmentEnded" }
  | { readonly opened: "StepFailed" }
  | { readonly opened: "Carried"; readonly source: ExecutionId };

export interface AttemptReport extends FencedAttempt {
  readonly manifest: ResultManifest;
  readonly treeHeld?: boolean;
}

export type Terminalized =
  | {
      readonly terminalized: "Terminalized";
      readonly outcome: ExecutionOutcome;
      readonly operation: OperationId;
    }
  | {
      readonly terminalized: "AlreadyTerminal";
      readonly outcome: ExecutionOutcome;
      readonly operation: OperationId;
    }
  | { readonly terminalized: "Fenced" }
  | { readonly terminalized: "Cancelled" }
  | { readonly terminalized: "NotAdmitted" }
  | { readonly terminalized: "Conflicting"; readonly incident: string };

export type Blocked =
  | { readonly blocked: "Blocked"; readonly operation: OperationId }
  | { readonly blocked: "AlreadyBlocked"; readonly operation: OperationId }
  | { readonly blocked: "AlreadyTerminal"; readonly outcome: ExecutionOutcome }
  | { readonly blocked: "Cancelled" }
  | { readonly blocked: "NotAdmitted" }
  | { readonly blocked: "Conflicting"; readonly incident: string };

export type BlockedReason =
  | "ExecutionPolicyDenied"
  | "TicketConfigIncompatible"
  | "ExecutionProfileUnavailable"
  | "RuntimeVersionUnsupported"
  | "RequiredCapabilityUnavailable"
  | "RequiredMemoryUnavailable"
  | "EvaluatedTreeNotExpected";

export const allBlockedReasons: readonly BlockedReason[] = [
  "ExecutionPolicyDenied",
  "TicketConfigIncompatible",
  "ExecutionProfileUnavailable",
  "RuntimeVersionUnsupported",
  "RequiredCapabilityUnavailable",
  "RequiredMemoryUnavailable",
  "EvaluatedTreeNotExpected",
];

export function attemptRefusalBlock(fault: WorkerImageFault | undefined): {
  readonly evidence: AttemptEvidence;
  readonly reason: BlockedReason;
} {
  return fault === undefined
    ? { evidence: "PlacementRefused", reason: "RequiredCapabilityUnavailable" }
    : { evidence: fault, reason: "TicketConfigIncompatible" };
}

export interface RefusedAttempt extends FencedAttempt {
  readonly fault?: WorkerImageFault;
}

export interface WaitingAttempt extends FencedAttempt {
  readonly projectActive: boolean;
}

export interface WaitingAttemptRecord {
  readonly invocation: WorkTaskInvocation;
  readonly runtime: string;
}

export interface RequestClaim {
  readonly partition: Partition;
  readonly request: string;
  readonly kind: "SpawnWork" | "SpawnEvaluation" | "CancelTicketWork";
  readonly ticket: TicketId;
  readonly authorizingSeq: number;
  readonly generation: number;
  readonly owner: SchedulerOwnerId;
}

export interface RunnerLostTicket {
  readonly partition: Partition;
  readonly ticket: TicketId;
}

export interface RunnerLossResume {
  readonly ticket: RunnerLostTicket;
  readonly lossesMax: number;
  readonly mailbox: Pick<
    TicketServiceConfig,
    "ordinarySoftLimit" | "mailboxHardLimit"
  >;
}

export interface RateLimitedTicket {
  readonly partition: Partition;
  readonly ticket: TicketId;
}

export interface RateLimitResume {
  readonly ticket: RateLimitedTicket;
  readonly lossesMax: number;
  readonly rateLimitsMax: number;
  readonly mailbox: Pick<
    TicketServiceConfig,
    "ordinarySoftLimit" | "mailboxHardLimit"
  >;
}

export type RunnerLossResumed =
  | { readonly resumed: "Submitted"; readonly operation: OperationId }
  | { readonly resumed: "AlreadySubmitted"; readonly operation: OperationId }
  | { readonly resumed: "NotResumable" }
  | { readonly resumed: "Backpressure" }
  | { readonly resumed: "NotAdmitted" };

export interface ExecutionSchedulerStore {
  claimRequests(
    owner: SchedulerOwnerId,
    kinds: readonly RequestClaim["kind"][],
    requestsMax: number,
    leaseSecs: number,
  ): Promise<readonly RequestClaim[]>;

  projectPlacement(partition: Partition): Promise<ExecutionRoutes | undefined>;

  registerSpawn(
    claim: RequestClaim,
    tasksMax: DomainConfig["nTasks"],
    routes: ExecutionRoutes,
  ): Promise<SpawnRegistered>;

  registerCancellation(claim: RequestClaim): Promise<CancellationRegistered>;

  admit(cluster: ClusterId): Promise<Admitted>;

  openAttempt(opening: AttemptOpening): Promise<AttemptOpened>;

  attemptInvoked(
    attempt: FencedAttempt,
    invocation: WorkTaskInvocation,
  ): Promise<boolean>;

  attemptPlaced(
    attempt: FencedAttempt,
    placement: PlacementId,
  ): Promise<boolean>;

  attemptEnded(
    attempt: FencedAttempt,
    loss: AttemptLoss,
    evidence: AttemptEvidenceRecord,
  ): Promise<boolean>;

  retriesExhausted(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<Terminalized>;

  assignmentEnded(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<Terminalized>;

  stepFailed(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<Terminalized>;

  carryVerdict(
    opening: AttemptOpening,
    source: ExecutionId,
  ): Promise<Terminalized>;

  terminalize(report: AttemptReport): Promise<Terminalized>;

  blockExecution(
    partition: Partition,
    execution: ExecutionId,
    reason: BlockedReason,
  ): Promise<Blocked>;

  execution(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<LogicalExecution | undefined>;

  refusedAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly RefusedAttempt[]>;

  waitingAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly WaitingAttempt[]>;

  waitingAttemptWithdrawn(
    attempt: FencedAttempt,
    evidence: AttemptEvidenceRecord,
  ): Promise<boolean>;

  waitingAttemptOutdated(
    attempt: FencedAttempt,
    current: WaitingAttemptRecord,
  ): Promise<boolean>;

  reapLapsedAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<number>;

  attemptsAwaitingObservation(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly FencedAttempt[]>;

  attemptsAwaitingCleanup(
    attemptsMax: number,
  ): Promise<readonly FencedAttempt[]>;

  attemptCleanupCompleted(attempt: FencedAttempt): Promise<boolean>;

  unlaunched(
    epoch: RecoveryEpoch,
    executionsMax: number,
  ): Promise<readonly LogicalExecution[]>;

  fenceOldEpochAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<number>;

  runnerLostTickets(
    lossesMax: number,
    ticketsMax: number,
  ): Promise<readonly RunnerLostTicket[]>;

  resumeRunnerLoss(resume: RunnerLossResume): Promise<RunnerLossResumed>;

  rateLimitedTickets(
    lossesMax: number,
    rateLimitsMax: number,
    ticketsMax: number,
  ): Promise<readonly RateLimitedTicket[]>;

  resumeRateLimit(resume: RateLimitResume): Promise<RunnerLossResumed>;
}

export interface ExecutionProfile {
  readonly profile: string;
  readonly runtimeVersion: string;
}

export type WorkTaskInvocation = Pick<
  WorkTaskDocument,
  | "profile"
  | "briefing"
  | "authority"
  | "credentialsListed"
  | "worker"
  | "targetRef"
  | "targetMerge"
  | "pushPathsRefused"
  | "handoffPaths"
>;

export interface AttemptPlacement extends FencedAttempt {
  readonly ticket: TicketId;
  readonly task: TaskId;
  readonly taskKind: ExecutionTaskKind;
  readonly stage?: number;
  readonly sourceRequest: string;
  readonly inputBundle: string;
  readonly inputBundleDigest: string;
  readonly configurationRevision: string;
  readonly configurationDigest: string;
  readonly requirementIdentity: string;
  readonly requirement: ExecutionRequirement;
  readonly requirementDigest: string;
  readonly resources?: TaskResources;
  readonly profile: ExecutionProfile;
  readonly image?: string;
  readonly invocation: TaskInvocation;
  readonly targetMerge?: WorkTaskTargetMerge;
  readonly pushPathsRefused?: readonly string[];
  readonly handoffPaths?: readonly string[];
  readonly capability: AttemptCapability;
}

export type AttemptPlacementOutcome =
  | { readonly placed: "Placed"; readonly placement: PlacementId }
  | { readonly placed: "Denied"; readonly reason: BlockedReason }
  | { readonly placed: "Unavailable" };

export type AttemptWorkloadObserved =
  | {
      readonly observed: "ImageFault";
      readonly fault: WorkerImageFault;
      readonly text: string;
    }
  | { readonly observed: "TimedOut"; readonly text: string }
  | { readonly observed: "SiteFault"; readonly why: string }
  | { readonly observed: "Unfaulted" };

export type AttemptErrorWritten =
  | { readonly written: "Written" }
  | { readonly written: "Unwritten"; readonly why: string };

export interface ExecutionPolicy {
  readonly routing: ExecutionRouting;
  profileFor(execution: LogicalExecution): Promise<ProfileResolved>;
}

export type ProfileResolved =
  | {
      readonly resolved: "Profile";
      readonly profile: ExecutionProfile;
      readonly grant: PolicyAuthorityGrant;
      readonly image?: string;
    }
  | { readonly resolved: "Denied"; readonly reason: BlockedReason }
  | { readonly resolved: "Unavailable" };

export interface AttemptPlacementPort {
  place(placement: AttemptPlacement): Promise<AttemptPlacementOutcome>;

  cancel(
    attempt: FencedAttempt,
  ): Promise<
    { readonly cancelled: "Accepted" } | { readonly cancelled: "Unavailable" }
  >;

  observe(attempt: FencedAttempt): Promise<AttemptWorkloadObserved>;

  writeError(
    attempt: FencedAttempt,
    text: string,
  ): Promise<AttemptErrorWritten>;
}

export const executionSchedulerAuthorityKind = "ExecutionScheduler";

export const schedulerEvidenceCharsMax = 1_024;

export const executionCapacityDefaults = {
  cluster: "default",
  clusterSlotsMax: 64,
  accountReserved: 1,
  accountMaximum: 8,
} as const;

export interface ExecutionSchedulerConfig extends Pick<DomainConfig, "nTasks"> {
  readonly requestClaimLeaseSecs: number;
  readonly requestsPerPassMax: number;
  readonly attemptLeaseSecs: number;
  readonly attemptRetriesMax: number;
  readonly attemptRateLimitsMax: number;
  readonly attemptsPerPassMax: number;
  readonly placementBackoffSecs: number;
  readonly admissionsPerPassMax: number;
  readonly launchesPerPassMax: number;
  readonly resumesPerPassMax: number;
  readonly projectBacklogMax: number;
  readonly installationBacklogMax: number;
  readonly backlogRetryAfterSeconds: number;
}

export const executionSchedulerDefaults: ExecutionSchedulerConfig = {
  nTasks: 200,
  requestClaimLeaseSecs: 30,
  requestsPerPassMax: 32,
  attemptLeaseSecs: 300,
  attemptRetriesMax: 3,
  attemptRateLimitsMax: 3,
  attemptsPerPassMax: 256,
  placementBackoffSecs: 15,
  admissionsPerPassMax: 32,
  launchesPerPassMax: 32,
  resumesPerPassMax: 32,
  projectBacklogMax: 200,
  installationBacklogMax: 5_000,
  backlogRetryAfterSeconds: 5,
};

const executionSchedulerBounds = Object.keys(
  executionSchedulerDefaults,
) as readonly (keyof ExecutionSchedulerConfig)[];

export function checkedExecutionSchedulerConfig(
  config: ExecutionSchedulerConfig,
  service: TicketServiceConfig,
  finalizer: FinalizerConfig,
): ExecutionSchedulerConfig {
  for (const name of executionSchedulerBounds) {
    const value: number = config[name];
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new RangeError(
        `execution scheduler configuration: ${name} must be a positive safe integer`,
      );
    }
  }
  const claimed = checkedFinalizerConfig(finalizer).requestsPerPassMax;
  if (config.projectBacklogMax + claimed >= mailboxCompletionRoom(service)) {
    throw new RangeError(
      "execution scheduler configuration: projectBacklogMax and the finalizer's requestsPerPassMax together reserve no mailbox room for the completions they can submit",
    );
  }
  return config;
}

export type BacklogScope = "Project" | "Installation";

export const allBacklogScopes: readonly BacklogScope[] = [
  "Project",
  "Installation",
];

export type SchedulerFenceScope = "Epoch" | "Cancellation";

export interface ExecutionSchedulerMetrics {
  registration(outcome: SpawnRegistered["registered"]): void;
  cancellation(outcome: CancellationRegistered["cancelled"]): void;
  fencing(scope: SchedulerFenceScope, attempts: number): void;
  reaping(attempts: number): void;
  admission(outcome: Admitted["admitted"]): void;
  attemptOpened(outcome: AttemptOpened["opened"]): void;
  attemptOffered(): void;
  briefing(fault: BriefingFault | TaskConfigurationReadFault): void;
  placement(outcome: AttemptPlacementOutcome["placed"]): void;
  attemptEnded(loss: AttemptLoss, evidence: AttemptEvidenceRecord): void;
  manifest(outcome: "Accepted" | "Rejected"): void;
  terminalization(outcome: Terminalized["terminalized"]): void;
  blocking(outcome: Blocked["blocked"], reason: BlockedReason): void;
  incident(kind: SchedulerIncidentKind): void;
  backlog(admits: "Admits" | "Backlogged", scope?: BacklogScope): void;
}

export type SchedulerIncidentKind =
  | "ConflictingResult"
  | "ConflictingRegistration"
  | "ImpossibleState"
  | "CrossProjectReference";

export const allSchedulerIncidentKinds: readonly SchedulerIncidentKind[] = [
  "ConflictingResult",
  "ConflictingRegistration",
  "ImpossibleState",
  "CrossProjectReference",
];

export const silentExecutionSchedulerMetrics: ExecutionSchedulerMetrics = {
  registration: () => undefined,
  cancellation: () => undefined,
  fencing: () => undefined,
  reaping: () => undefined,
  admission: () => undefined,
  attemptOpened: () => undefined,
  attemptOffered: () => undefined,
  briefing: () => undefined,
  placement: () => undefined,
  attemptEnded: () => undefined,
  manifest: () => undefined,
  terminalization: () => undefined,
  blocking: () => undefined,
  incident: () => undefined,
  backlog: () => undefined,
};

const schedulerSink: unique symbol = Symbol("chuggy:scheduler-telemetry");

export interface SchedulerTelemetry {
  readonly [schedulerSink]: ExecutionSchedulerMetrics;
}

export function schedulerTelemetry(
  metrics: ExecutionSchedulerMetrics,
): SchedulerTelemetry {
  return { [schedulerSink]: metrics };
}

export function recordScheduler(
  telemetry: SchedulerTelemetry,
  observation: (metrics: ExecutionSchedulerMetrics) => void,
): void {
  observe(() => {
    observation(telemetry[schedulerSink]);
  });
}

export const silentSchedulerTelemetry: SchedulerTelemetry = schedulerTelemetry(
  silentExecutionSchedulerMetrics,
);
