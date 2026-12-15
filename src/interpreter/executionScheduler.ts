/**
 * The execution scheduler's own vocabulary: the capacity arithmetic
 * `model/capacity.qnt` proves, the durable logical execution that arithmetic
 * ranges over, and the ports the scheduler service reaches the world through.
 *
 * THE CAPACITY FUNCTIONS BELOW MIRROR THE MODEL AND ARE NOT A SECOND OPINION.
 * `model/capacity.qnt` defines `ownsSlot`, `activeCount`, `accountActiveCount`,
 * `reservationDeficit`, `legalStatusMove`, `mayAdmit`, `preferredOver` and
 * `capacitySafe` over a set of registrations, and every one of them has a
 * counterpart here with the same name and the same arms. The adapter enforces
 * the same rules again in PostgreSQL, because a check in this layer is a check
 * a direct table write walks past; these exist so the rules can be unit-tested
 * and so the adapter has something to be compared against.
 *
 * A QUEUED EXECUTION OWNS NO SLOT AND AN ATTEMPT NEVER OWNS ONE. Slot
 * ownership is a function of the logical status, so it is derived at every
 * site rather than stored beside the status — standing rule 3 — and
 * terminalization and cancellation release exactly one slot because the status
 * they move to is absorbing.
 *
 * PHYSICAL ATTEMPTS LIVE BELOW THE LOGICAL GRAIN. An execution is one logical
 * task, keyed by `(tenant, project, ticket, task)`; its attempts are
 * sequential, never reuse an identity, and only the current unfenced one may
 * report authoritatively. `TicketGraph` never sees an attempt, and no attempt
 * allocates a second slot.
 *
 * EVERY REFUSAL IS A VALUE, as elsewhere in this layer. A superseded spawn, a
 * fenced attempt, a conflicting result and a cluster with no headroom are
 * outcomes a caller must handle, not exceptions it may ignore.
 *
 * NOTHING HERE DECIDES A TICKET. The scheduler submits `ReportTaskTerminal` through the
 * narrow completion boundary and cannot append a journal entry, settle an
 * operation or move a ticket projection.
 *
 * THE IMMUTABLE INPUT CONTRACT IS THE SPAWN REQUEST ITSELF, at this point in
 * the tree. 006 has every registration pin its input bundle, and a bundle
 * relation today would hold the request's own ticket, task set, provenance and
 * pinned configuration revision and a digest derived from them — a stored
 * duplicate of derivable facts, which standing rule 3 rejects. So an execution
 * pins the request identity and the configuration revision and digest, and the
 * bundle relation arrives with the slice that gives it upstream handoff and
 * artifact references of its own to hold.
 *
 * TELEMETRY IS NOT AN AUTHORITY, AND THE SHAPE IS WHAT SAYS SO. A deployment's
 * sink is sealed into a `SchedulerTelemetry` this module holds under a symbol it
 * does not export, so the only way to reach the sink is `recordScheduler` — which
 * answers nothing and raises nothing. There is therefore no expression in which a
 * metric returns a value a branch could read, and no observation whose failure
 * can abort or redirect the move that produced it. Every method of the sink
 * itself returns nothing for the same reason, so even a caller holding one
 * directly can learn from it only that it was called.
 *
 * AN ABSORPTION IS AN ARM AND NOT A COUNTER OF ITS OWN. `AlreadyRegistered`,
 * `AlreadyFulfilled`, `AlreadyTerminal` and `AlreadyBlocked` are what this
 * scheduler's idempotence looks like from outside, so they are observed by the
 * same metric as the move they absorbed rather than by a separate one that could
 * disagree with it about how many there were.
 *
 * A BACKLOG CEILING IS A PROMISE ABOUT A MAILBOX, so the configuration that
 * states one is checked against the configuration that bounds the other. Every
 * execution a project's backlog holds may later submit exactly one completion,
 * and a completion is admitted above the ordinary ceiling rather than refused —
 * so a backlog ceiling wider than the room the mailbox keeps above that ceiling
 * lets one project's finished work fill its own mailbox and stop every ordinary
 * ingress behind it, a cancellation included. 006 puts the obligation on
 * admission rather than on the completion boundary, because refusing a
 * completion would hold the slot the completion was going to release; so the
 * reservation is made where the work is admitted, and
 * `checkedExecutionSchedulerConfig` is where a deployment that has not made it
 * is refused before it runs a pass.
 *
 * THAT ROOM HAS TWO CLAIMANTS AND NEITHER IS SIZED ALONE. A finalization result
 * is a `Completion` too and the request that submits one sits in no backlog, so
 * a backlog sized against the whole room leaves the finalizer none of it. The
 * reservation is the sum of the two ceilings, and what the finalizer's ceiling
 * contributes is one pass's draw: `requestsPerPassMax` bounds what a pass claims
 * and not what stands claimed, since a claimed request is `Registered` until it
 * settles or a sweep reopens its lapsed lease, and that draw is
 * installation-wide where both ceilings are per project. The sum is therefore
 * the room a deployment must keep clear and not a proof that no more is ever
 * wanted, and a configuration failing it promises room it does not have. It is a
 * sum here rather than a wider `execution_backlog`: that function is the hard
 * dispatch guard, and a count grown by finalizations would refuse a project's
 * dispatch for work no dispatch relieves.
 *
 * A BLOCK RETIRES ONE EXECUTION AND SAYS NOTHING ABOUT ITS SIBLINGS. The
 * completion it submits names the task whose wall it was, so the siblings
 * still running are still owed: each finishes or hits its own wall, and the
 * stage decides what their answers add up to. Retiring them here would make
 * the scheduler decide a ticket-wide fact it is not the authority for.
 */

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

/** The logical states of `model/capacity.qnt`, in the order that module declares them. */
export type ExecutionStatus =
  "Queued" | "Admitted" | "Launching" | "Running" | "Terminal" | "Cancelled";

/** Every logical status, so a suite and a database CHECK iterate rather than restate. */
export const allExecutionStatuses: readonly ExecutionStatus[] = [
  "Queued",
  "Admitted",
  "Launching",
  "Running",
  "Terminal",
  "Cancelled",
];

/**
 * Where an execution stands as its readers are told: its capacity status, but
 * `Awaiting` for an approval evaluator's queued execution, which waits on a
 * person, is never admitted and holds no slot.
 */
export type ExecutionStanding = ExecutionStatus | "Awaiting";

/** Every standing a reader is told, the capacity statuses first. */
export const allExecutionStandings: readonly ExecutionStanding[] = [
  ...allExecutionStatuses,
  "Awaiting",
];

/**
 * What one logical task settled as. `ProcessFailed` is the death of the
 * process behind a failed manifest this scheduler authored itself, which is
 * not the verdict `Failed` reports: what the ticket is told of either is the
 * report the door builds, and the row is where a reader tells them apart.
 */
export type ExecutionOutcome =
  "Passed" | "Failed" | "Blocked" | "ProcessFailed";

/** Every terminal outcome, so a suite and a database CHECK iterate rather than restate. */
export const allExecutionOutcomes: readonly ExecutionOutcome[] = [
  "Passed",
  "Failed",
  "Blocked",
  "ProcessFailed",
];

/** The kind of logical task an execution runs, mirroring the spawn request's child rows. */
/** Which briefing template a logical task's kind is briefed from, which is total and never a lookup. */
export function taskPurposeForKind(kind: ExecutionTaskKind): TaskPurpose {
  switch (kind) {
    case "Work":
      return "Work";
    case "Evaluation":
      return "Review";
  }
}

/** What an account may reserve and may borrow up to, as `model/capacity.qnt` states it. */
export interface Entitlement {
  readonly reserved: number;
  readonly maximum: number;
}

/**
 * The fields the capacity arithmetic reads of a registration, which is every
 * field `model/capacity.qnt` gives its `Execution` record.
 */
export interface CapacityExecution {
  readonly project: string;
  readonly ticket: number;
  readonly task: number;
  readonly account: string;
  readonly sourceSeq: number;
  readonly sourceEffect: number;
  readonly status: ExecutionStatus;
}

/** Whether this status owns one logical slot, which is the model's `ownsSlot`. */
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

/**
 * Whether the move is one the model permits for an execution that does or
 * does not name a requirement, which is the model's `legalStatusMove`.
 */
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

/** How many of these registrations own a slot, which is the model's `activeCount`. */
export function executionActiveCount(
  executions: readonly CapacityExecution[],
): number {
  return executions.filter((each) => executionOwnsSlot(each.status)).length;
}

/** How many of one account's registrations own a slot, which is the model's `accountActiveCount`. */
export function executionAccountActiveCount(
  executions: readonly CapacityExecution[],
  account: string,
): number {
  return executions.filter(
    (each) => each.account === account && executionOwnsSlot(each.status),
  ).length;
}

/** The entitlement an account was granted, refusing an account no policy revision covers. */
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

/** How far below its reservation an account currently sits, which is the model's `reservationDeficit`. */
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

/** Whether this queued registration may take a slot now, which is the model's `mayAdmit`. */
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

/** Whether a deficit-bearing account dominates a borrower, which is the model's `preferredOver`. */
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

/** Whether one logical task names at most one registration, which is the model's `identityUnique`. */
export function executionIdentityUnique(
  executions: readonly CapacityExecution[],
): boolean {
  const keys = executions.map(
    (each) =>
      `${String(each.project.length)}:${each.project}/${String(each.ticket)}/${String(each.task)}`,
  );
  return new Set(keys).size === executions.length;
}

/** Whether every registration names a journaled effect, which is the model's `provenanceWellFormed`. */
export function executionProvenanceWellFormed(
  executions: readonly CapacityExecution[],
): boolean {
  return executions.every(
    (each) =>
      each.project.length > 0 && each.sourceSeq >= 1 && each.sourceEffect >= 0,
  );
}

/** Whether the whole ledger is safe, which is the model's `capacitySafe`. */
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

/** The model's `ExecutionRoute` in the words `execution.placement` stores, `InCluster` for `Kubernetes` and `Pool` for `RegisteredRunner`. */
export const allExecutionRoutes = placementRoutes;
export type ExecutionRoute = (typeof allExecutionRoutes)[number];

/** The route each task kind registers with where its workload names none. */
export type ExecutionRoutes = Readonly<
  Record<ExecutionTaskKind, ExecutionRoute>
>;

/**
 * Where a deployment routes each task kind, and the projects it routes
 * otherwise. An override names only the kinds it changes.
 */
export interface ExecutionRouting {
  readonly routes: ExecutionRoutes;
  readonly projectRoutes: ReadonlyMap<
    TenantId,
    ReadonlyMap<ProjectId, Partial<ExecutionRoutes>>
  >;
}

/** Which of the three places a kind's route came from, strongest first. */
export const allExecutionRouteSources = placementRouteSources;
export type ExecutionRouteSource = (typeof allExecutionRouteSources)[number];

/** One kind's route and the place it came from. */
export interface ExecutionRouteResolved {
  readonly route: ExecutionRoute;
  readonly source: ExecutionRouteSource;
}

export type ExecutionRoutesResolved = Readonly<
  Record<ExecutionTaskKind, ExecutionRouteResolved>
>;

/** The kinds a deployment routes one project otherwise, absent where it names none. */
export function executionRouteOverride(
  routing: ExecutionRouting,
  partition: Partition,
): Partial<ExecutionRoutes> | undefined {
  return routing.projectRoutes.get(partition.tenant)?.get(partition.project);
}

/**
 * Each kind's route for one project: the deployment's override for it, else
 * the project's own placement, else the deployment's default.
 */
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

/**
 * The routes one project's tasks register with by kind, each in place of
 * which a workload may name its own. The route is written with the execution,
 * so a policy or a placement that moves later moves only the executions
 * registered after it.
 */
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

/** The route one task registers with: its workload's where it names one, else its kind's. */
export function executionTaskRoute(
  routes: ExecutionRoutes,
  kind: ExecutionTaskKind,
  workload: Workload | undefined,
): ExecutionRoute {
  if (workload === undefined || workload.runner === "Approval")
    return routes[kind];
  return workload.route ?? routes[kind];
}

/** One durable logical execution as the scheduler holds it, provenance included. */
export interface LogicalExecution {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  /** Where its attempts run: placed by this scheduler, or offered on the pool plane. */
  readonly route: ExecutionRoute;
  /** Who created its ticket, absent where no member did or it was registered before owners were recorded. */
  readonly owner?: Principal;
  readonly ticket: TicketId;
  readonly task: TaskId;
  readonly taskKind: ExecutionTaskKind;
  /** Which stage of the released program an evaluation runs, zero-based. */
  readonly stage?: number;
  /** Which evaluator of its stage an evaluation is, by the key its program draws, which counts from one. */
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
  /**
   * The agent the configuration this registration pins names, absent where it
   * names none. It is a constraint on the requirement and never a substitute
   * for one: a pinned image runs, and this is what that image has to provide.
   */
  readonly agentCapability?: ExecutionCapability;
  readonly platformDefaultVersion: number;
  /** The size its task was released with, absent where it names none and the deployment's is used. */
  readonly resources?: TaskResources;
  readonly status: ExecutionStatus;
  readonly outcome?: ExecutionOutcome;
  readonly resultManifest?: ResultManifestId;
  readonly completionOperation?: OperationId;
  readonly attemptsOpened: number;
  readonly retriesSpent: number;
}

/**
 * The identity every durable move against one attempt is fenced by. The
 * generation travels with the identity rather than being read first and trusted
 * after, so the fence is applied where the row is locked: a process that
 * checked it itself would be checking a value it read before the takeover it is
 * being fenced by.
 */
export interface FencedAttempt {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly generation: number;
}

declare const attemptCapabilityIdBrand: unique symbol;
declare const attemptCapabilitySecretBrand: unique symbol;

/** The public identity of one attempt-scoped worker-plane capability. */
export type AttemptCapabilityId = string & {
  readonly [attemptCapabilityIdBrand]: true;
};

/** The bearer secret returned exactly once when its durable capability is minted. */
export type AttemptCapabilitySecret = string & {
  readonly [attemptCapabilitySecretBrand]: true;
};

/** The authority minted atomically with an attempt and handed only to its launcher. */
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

/** One physical attempt: its fenced identity, its lease, and what it has reported. */
export interface PhysicalAttempt extends FencedAttempt {
  readonly attemptNumber: number;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly state: AttemptState;
  readonly authoritative: boolean;
  readonly placement?: PlacementId;
  readonly capability: AttemptCapability;
}

/** What an attempt is doing, which is below the logical grain and never reaches `TicketGraph`. */
export type AttemptState =
  | "Placing"
  | "Running"
  | "Reported"
  | "Lost"
  | "Withdrawn"
  | "Superseded"
  | "Carried";

/** Every attempt state, so a suite and a database CHECK iterate rather than restate. */
export const allAttemptStates: readonly AttemptState[] = [
  "Placing",
  "Running",
  "Reported",
  "Lost",
  "Withdrawn",
  "Superseded",
  "Carried",
];

/**
 * Why an attempt ended without a result. `Lost` spends the safe retry budget
 * because the attempt ran, and `Withdrawn` does not, because a fabric that never
 * took the work and a provider that refused the account are both holds rather
 * than work failures.
 */
export type AttemptLoss = "Lost" | "Withdrawn";

/**
 * The closed vocabulary an attempt records instead of free text, so a label is
 * never a payload. An image's faults are the worker contract's, which names
 * them for the site and the runner that find them.
 */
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

/** Every evidence label, so a suite and a database CHECK iterate rather than restate. */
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

/**
 * What an ended attempt records: a label, or a label the fault that caused it
 * qualifies. Both arms are closed and their longest inhabitant is shorter than
 * the evidence column admits, so the diagnostic that explains a
 * `TicketConfigIncompatible` block survives the attempt without the reason
 * vocabulary or the label set growing to carry it.
 */
export type AttemptEvidenceRecord =
  | AttemptEvidence
  | `${AttemptEvidence}: ${BriefingFault | TaskConfigurationReadFault}`;

/**
 * The label a recorded evidence begins with, which is what a reader outside the
 * scheduler is shown; a stored value naming no label at all is nothing this
 * layer can speak for.
 */
export function attemptEvidenceLabel(
  recorded: string,
): AttemptEvidence | undefined {
  const label = recorded.split(": ", 1)[0];
  return allAttemptEvidence.find((known) => known === label);
}

/** What a registration pass found for one focused spawn request. */
export type SpawnRegistered =
  | { readonly registered: "Registered"; readonly created: number }
  | { readonly registered: "AlreadyRegistered"; readonly created: 0 }
  | { readonly registered: "Superseded" }
  | { readonly registered: "Conflicting"; readonly incident: string };

/**
 * What a cancellation pass found for one focused cancellation request. It
 * names the attempts it fenced as well as counting the logical tasks it
 * retired, because the placements behind those attempts are what the backend
 * is asked to cancel afterwards and a count cannot name them.
 */
export type CancellationRegistered =
  | {
      readonly cancelled: "Registered";
      readonly fenced: number;
      readonly placements: readonly FencedAttempt[];
    }
  | { readonly cancelled: "AlreadyFulfilled" };

/** What an admission attempt found, naming the bound that stopped it. */
export type Admitted =
  | { readonly admitted: "Admitted"; readonly execution: ExecutionId }
  | { readonly admitted: "NoCandidate" }
  | { readonly admitted: "ClusterFull" }
  | { readonly admitted: "AccountAtMaximum" }
  | { readonly admitted: "HeldBetweenStages" };

/** What opening an attempt is asked for, every bound of it an operational choice. */
export interface AttemptOpening {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly epoch: RecoveryEpoch;
  readonly leaseSecs: number;
  readonly retriesMax: number;
  readonly placementBackoffSecs: number;
  /** The image chuggy's runtime is copied from, which the attempt keeps for a pool that claims it to start its workload from. */
  readonly runtime: string;
}

/**
 * What a placement reservation produced: the fenced physical attempt, or why
 * none was opened. `AssignmentEnded` is an execution a pool has claimed an
 * attempt of, and `StepFailed` one whose last attempt's run ended on a failed
 * step, for each of which no other is opened; `Carried` is an evaluation that
 * carries the passing verdict of `source`, an earlier work cycle's, rather than
 * running.
 */
export type AttemptOpened =
  | { readonly opened: "Opened"; readonly attempt: PhysicalAttempt }
  | { readonly opened: "NotLaunchable"; readonly status: ExecutionStatus }
  | { readonly opened: "BackingOff" }
  | { readonly opened: "RetriesExhausted" }
  | { readonly opened: "AssignmentEnded" }
  | { readonly opened: "StepFailed" }
  | { readonly opened: "Carried"; readonly source: ExecutionId };

/**
 * What the scheduler reports of one attempt, which the terminal transaction
 * reduces. `treeHeld` is false where the reporter speaks a release whose
 * manifest cannot name the tree it evaluated, which holds the report to no
 * tree; absent, the report is held to the tree its bundle pinned.
 */
export interface AttemptReport extends FencedAttempt {
  readonly manifest: ResultManifest;
  readonly treeHeld?: boolean;
}

/**
 * What a terminal report found, distinguishing the first outcome from every
 * later claim. `Cancelled` is a fact about this logical task and `NotAdmitted`
 * one about the whole project, which are different holds on different things.
 */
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

/**
 * What blocking one execution found. A second denial under the same ticket
 * submits its own operation, which the writer refuses without a journal entry.
 */
export type Blocked =
  | { readonly blocked: "Blocked"; readonly operation: OperationId }
  | { readonly blocked: "AlreadyBlocked"; readonly operation: OperationId }
  | { readonly blocked: "AlreadyTerminal"; readonly outcome: ExecutionOutcome }
  | { readonly blocked: "Cancelled" }
  | { readonly blocked: "NotAdmitted" }
  | { readonly blocked: "Conflicting"; readonly incident: string };

/**
 * A definitive inability to run the immutable contract. The domain has one
 * reason for all of them, because no decider ever read which it was; which
 * refusal it was is evidence this layer records beside the execution, so the
 * roster is its own rather than a slice of the model's.
 */
export type BlockedReason =
  | "ExecutionPolicyDenied"
  | "TicketConfigIncompatible"
  | "ExecutionProfileUnavailable"
  | "RuntimeVersionUnsupported"
  | "RequiredCapabilityUnavailable"
  | "RequiredMemoryUnavailable"
  | "EvaluatedTreeNotExpected";

/** Every blocking reason, in the order `execution_blocked_reason_is_known` declares them. */
export const allBlockedReasons: readonly BlockedReason[] = [
  "ExecutionPolicyDenied",
  "TicketConfigIncompatible",
  "ExecutionProfileUnavailable",
  "RuntimeVersionUnsupported",
  "RequiredCapabilityUnavailable",
  "RequiredMemoryUnavailable",
  "EvaluatedTreeNotExpected",
];

/**
 * What an attempt whose workload could not be run blocks its execution as: an
 * image fault as its configuration's, under the fault's own label, and a
 * pool's refusal naming no fault as a capability that pool lacks.
 */
export function attemptRefusalBlock(fault: WorkerImageFault | undefined): {
  readonly evidence: AttemptEvidence;
  readonly reason: BlockedReason;
} {
  return fault === undefined
    ? { evidence: "PlacementRefused", reason: "RequiredCapabilityUnavailable" }
    : { evidence: fault, reason: "TicketConfigIncompatible" };
}

/** An attempt a pool refused, with the image fault its refusal named where it named one. */
export interface RefusedAttempt extends FencedAttempt {
  readonly fault?: WorkerImageFault;
}

/**
 * An attempt offered to pools that no runner holds: invoked, unleased and
 * `Placing`, waiting for a runner to claim it. Whether its project is still
 * `Active` is read beside it, since no claim takes one of a project that is not.
 */
export interface WaitingAttempt extends FencedAttempt {
  readonly projectActive: boolean;
}

/** What a waiting attempt records of the job it runs, which a fresh preparation is compared against. */
export interface WaitingAttemptRecord {
  readonly invocation: WorkTaskInvocation;
  readonly runtime: string;
}

/** One claim of a focused request, held for a bounded stretch of database time. */
export interface RequestClaim {
  readonly partition: Partition;
  readonly request: string;
  readonly kind: "SpawnWork" | "SpawnEvaluation" | "CancelTicketWork";
  readonly ticket: TicketId;
  readonly authorizingSeq: number;
  readonly generation: number;
  readonly owner: SchedulerOwnerId;
}

/**
 * A ticket whose open escalation waits only on tasks lost on the runners that
 * claimed them, and that the scheduler has not answered.
 */
export interface RunnerLostTicket {
  readonly partition: Partition;
  readonly ticket: TicketId;
}

/**
 * What answering one such escalation is asked for: the ticket, the losses at
 * which a person is left to answer it, and the mailbox's bounds, which the
 * answer is admitted under as a person's is.
 */
export interface RunnerLossResume {
  readonly ticket: RunnerLostTicket;
  readonly lossesMax: number;
  readonly mailbox: Pick<
    TicketServiceConfig,
    "ordinarySoftLimit" | "mailboxHardLimit"
  >;
}

/**
 * A ticket whose open escalation waits only on tasks a usage limit stopped on
 * the runners that claimed them, or lost there, at least one of them the
 * first and each free to run again, and that the scheduler has not answered.
 */
export interface RateLimitedTicket {
  readonly partition: Partition;
  readonly ticket: TicketId;
}

/**
 * What answering one such escalation is asked for: the ticket, the losses and
 * the rate-limited tasks at which a person is left to answer it, and the
 * mailbox's bounds.
 */
export interface RateLimitResume {
  readonly ticket: RateLimitedTicket;
  readonly lossesMax: number;
  readonly rateLimitsMax: number;
  readonly mailbox: Pick<
    TicketServiceConfig,
    "ordinarySoftLimit" | "mailboxHardLimit"
  >;
}

/**
 * What answering either kind found: the answer is the resume a person would
 * send at the escalation's desk, so the writer still decides it and refuses it
 * where the desk closed first. `NotResumable` is a desk that closed, or one no
 * longer resumable under its rule and bounds, before the answer reached it.
 */
export type RunnerLossResumed =
  | { readonly resumed: "Submitted"; readonly operation: OperationId }
  | { readonly resumed: "AlreadySubmitted"; readonly operation: OperationId }
  | { readonly resumed: "NotResumable" }
  | { readonly resumed: "Backpressure" }
  | { readonly resumed: "NotAdmitted" };

/**
 * The durable execution authority for one installation. Every call names its
 * partition except admission, which is a cluster-wide decision over durable
 * logical allocations and reads no project's tickets.
 */
export interface ExecutionSchedulerStore {
  /** Claims at most `requestsMax` unclaimed or lapsed focused requests of the named kinds. */
  claimRequests(
    owner: SchedulerOwnerId,
    kinds: readonly RequestClaim["kind"][],
    requestsMax: number,
    leaseSecs: number,
  ): Promise<readonly RequestClaim[]>;

  /** The routes a project chose for its own executions, absent where it chose none. */
  projectPlacement(partition: Partition): Promise<ExecutionRoutes | undefined>;

  /** Creates or finds the exact logical executions one spawn request authorized, each created on the route `executionTaskRoute` gives it. */
  registerSpawn(
    claim: RequestClaim,
    tasksMax: DomainConfig["nTasks"],
    routes: ExecutionRoutes,
  ): Promise<SpawnRegistered>;

  /** Fences every task a cancellation request names, then fulfills the request. */
  registerCancellation(claim: RequestClaim): Promise<CancellationRegistered>;

  /** Takes one slot for the preferred queued execution under the locked cluster ledger. */
  admit(cluster: ClusterId): Promise<Admitted>;

  /**
   * Opens the next sequential attempt for an execution that owns a slot, has no
   * live attempt, no pool's claim and no last attempt whose run ended on a
   * failed step, and is not inside its placement backoff.
   */
  openAttempt(opening: AttemptOpening): Promise<AttemptOpened>;

  /**
   * Records what a `Placing` attempt is invoked with, once and only for its
   * current generation. One whose execution is routed to pools gives up its
   * lease in the same move, so it waits for a runner rather than lapsing.
   */
  attemptInvoked(
    attempt: FencedAttempt,
    invocation: WorkTaskInvocation,
  ): Promise<boolean>;

  /** Records that the placement port accepted the attempt, moving it to `Running`. */
  attemptPlaced(
    attempt: FencedAttempt,
    placement: PlacementId,
  ): Promise<boolean>;

  /** Records that an attempt ended without a result, leaving the slot with its execution. */
  attemptEnded(
    attempt: FencedAttempt,
    loss: AttemptLoss,
    evidence: AttemptEvidenceRecord,
  ): Promise<boolean>;

  /**
   * Terminalizes an execution whose safe retry budget is spent, pinning the
   * explicit empty manifest that says it produced no handoffs.
   */
  retriesExhausted(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<Terminalized>;

  /**
   * Terminalizes an execution whose attempt a pool claimed and that ended
   * without a verified report, as `retriesExhausted` settles a spent budget,
   * or blocks it as `RequiredCapabilityUnavailable` where the pool refused
   * that attempt.
   */
  assignmentEnded(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<Terminalized>;

  /**
   * Terminalizes an execution whose last attempt's run ended on a failed step,
   * as `retriesExhausted` settles a spent budget, under the step's own report.
   */
  stepFailed(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<Terminalized>;

  /**
   * Terminalizes an evaluation that carries `source`'s passing verdict as
   * `Passed`, under an attempt that never places and a manifest of its own
   * holding `source`'s report, and records the carry, as `retriesExhausted`
   * settles a spent budget. An execution that has opened an attempt since is
   * not carried, and answers `Fenced`.
   */
  carryVerdict(
    opening: AttemptOpening,
    source: ExecutionId,
  ): Promise<Terminalized>;

  /**
   * Pins the verified manifest, records the one terminal outcome, releases the
   * slot and creates the completion operation in one indivisible transaction.
   */
  terminalize(report: AttemptReport): Promise<Terminalized>;

  /**
   * Retires one execution that definitively cannot run and submits the
   * completion naming its wall, releasing the slot in the same transaction.
   */
  blockExecution(
    partition: Partition,
    execution: ExecutionId,
    reason: BlockedReason,
  ): Promise<Blocked>;

  /** What one execution durably says about itself, which resolves an ambiguous commit. */
  execution(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<LogicalExecution | undefined>;

  /**
   * At most `attemptsMax` live attempts of this epoch that the pool holding
   * them refused, each with the image fault its refusal named, and nothing
   * under a superseded epoch.
   */
  refusedAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly RefusedAttempt[]>;

  /**
   * At most `attemptsMax` waiting attempts of this epoch, in key order after
   * the last one the previous call answered, or from the first where that call
   * answered fewer than `attemptsMax`, so successive calls reach every one; and
   * nothing under a superseded epoch.
   */
  waitingAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly WaitingAttempt[]>;

  /**
   * Withdraws a waiting attempt without spending the budget, backing its
   * execution off, where it is still waiting: one a runner claimed since it was
   * read is left alone.
   */
  waitingAttemptWithdrawn(
    attempt: FencedAttempt,
    evidence: AttemptEvidenceRecord,
  ): Promise<boolean>;

  /**
   * Withdraws a waiting attempt as `PlacementUnavailable`, as
   * `waitingAttemptWithdrawn` does, where what it records differs from
   * `current`.
   */
  waitingAttemptOutdated(
    attempt: FencedAttempt,
    current: WaitingAttemptRecord,
  ): Promise<boolean>;

  /**
   * Ends at most `attemptsMax` attempts whose lease has run out and that no
   * pool refused, backing their executions off. One that ran and vanished is
   * `Lost` and spends the safe retry budget, and one offered to pools that was
   * never invoked is withdrawn as `PlacementUnavailable` without spending it.
   */
  reapLapsedAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<number>;

  /**
   * At most `attemptsMax` live attempts of this epoch placed in the cluster,
   * which are the ones with a workload to observe, whatever their lease.
   */
  attemptsAwaitingObservation(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly FencedAttempt[]>;

  /** Ended physical attempts whose external workload still needs idempotent removal. */
  attemptsAwaitingCleanup(
    attemptsMax: number,
  ): Promise<readonly FencedAttempt[]>;

  /** Acknowledges external cleanup only after the placement backend accepted removal. */
  attemptCleanupCompleted(attempt: FencedAttempt): Promise<boolean>;

  /**
   * At most `executionsMax` executions that own a slot and have no live
   * attempt, and none routed to pools whose project is not `Active`.
   */
  unlaunched(
    epoch: RecoveryEpoch,
    executionsMax: number,
  ): Promise<readonly LogicalExecution[]>;

  /**
   * Marks at most `attemptsMax` attempts issued under an older recovery epoch
   * unable to report, which a later pass resumes where this one stopped.
   */
  fenceOldEpochAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<number>;

  /**
   * At most `ticketsMax` tickets of active projects whose escalation waits
   * only on tasks lost on their runners, each lost fewer than `lossesMax`
   * times where it stands in its ticket.
   */
  runnerLostTickets(
    lossesMax: number,
    ticketsMax: number,
  ): Promise<readonly RunnerLostTicket[]>;

  /** Answers one such ticket's escalation with a resume, once, where it is still one. */
  resumeRunnerLoss(resume: RunnerLossResume): Promise<RunnerLossResumed>;

  /**
   * At most `ticketsMax` tickets of active projects whose escalation waits
   * only on tasks a usage limit stopped on their runners, or lost there, at
   * least one the first: each loss under `lossesMax` where it stands, each
   * such task one of fewer than `rateLimitsMax` where it stands, and the
   * account it spent no longer paused.
   */
  rateLimitedTickets(
    lossesMax: number,
    rateLimitsMax: number,
    ticketsMax: number,
  ): Promise<readonly RateLimitedTicket[]>;

  /** Answers one such ticket's escalation with a resume, once, where it is still one. */
  resumeRateLimit(resume: RateLimitResume): Promise<RunnerLossResumed>;
}

/** The execution profile a backend enforces, resolved by policy and never weakened by authored content. */
export interface ExecutionProfile {
  readonly profile: string;
  readonly runtimeVersion: string;
}

/** What one attempt is invoked with, as its worker is handed it. */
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

/**
 * One placement asked of a backend, carrying only what an executor may be
 * told. The invocation is its briefing and bounds what it may
 * do; a placement that named a briefing and no authority, or the other way
 * round, is not a shape this port has.
 */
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
  /** The size the execution's task was released with, which a backend gives it in place of its own where named. */
  readonly resources?: TaskResources;
  readonly profile: ExecutionProfile;
  readonly image?: string;
  readonly invocation: TaskInvocation;
  /** What the work task's core merges in, where it merges anything. */
  readonly targetMerge?: WorkTaskTargetMerge;
  /** The paths a work task's push may not change, where its binding withholds pipelines and its forge names some. */
  readonly pushPathsRefused?: readonly string[];
  /** The files an evaluation task hands back, where its commands workload names any. */
  readonly handoffPaths?: readonly string[];
  readonly capability: AttemptCapability;
}

/**
 * What a placement found. `Denied` is a definitive inability to run the
 * immutable contract and becomes the task's wall; `Unavailable` is temporary
 * and leaves the execution visibly held.
 */
export type AttemptPlacementOutcome =
  | { readonly placed: "Placed"; readonly placement: PlacementId }
  | { readonly placed: "Denied"; readonly reason: BlockedReason }
  | { readonly placed: "Unavailable" };

/**
 * What one look at a placed attempt's workload found that its own worker could
 * not report. A fault of the image and a run its site stopped at its deadline
 * carry the text their person is shown, and a fault of the site says what an
 * operator has to mend; `Unfaulted` is every other answer together, because
 * the lease is what collects all of them.
 */
export type AttemptWorkloadObserved =
  | {
      readonly observed: "ImageFault";
      readonly fault: WorkerImageFault;
      readonly text: string;
    }
  | { readonly observed: "TimedOut"; readonly text: string }
  | { readonly observed: "SiteFault"; readonly why: string }
  | { readonly observed: "Unfaulted" };

/** Whether a workload's error text was stored, and where it was not, why. */
export type AttemptErrorWritten =
  | { readonly written: "Written" }
  | { readonly written: "Unwritten"; readonly why: string };

/**
 * The mandatory execution policy, evaluated separately from the pinned release
 * briefing. A denial is definitive and becomes the task's wall; an unavailable
 * policy is a hold that leaves the execution exactly as it was.
 */
export interface ExecutionPolicy {
  /** Read when an execution registers, and never again. */
  readonly routing: ExecutionRouting;
  profileFor(execution: LogicalExecution): Promise<ProfileResolved>;
}

/**
 * What resolving the execution profile found, which is where 006's two
 * inabilities part. The grant travels with the profile because they are one
 * policy answer, and asking twice is asking a policy that may have moved.
 */
export type ProfileResolved =
  | {
      readonly resolved: "Profile";
      readonly profile: ExecutionProfile;
      readonly grant: PolicyAuthorityGrant;
      readonly image?: string;
    }
  | { readonly resolved: "Denied"; readonly reason: BlockedReason }
  | { readonly resolved: "Unavailable" };

/**
 * Physical attempt placement, behind a backend-neutral port. A Kubernetes
 * adapter and a registered-runner adapter consume the same immutable request;
 * neither backend's inventory or protocol is part of the capacity ledger.
 */
export interface AttemptPlacementPort {
  /** Places one fenced attempt, or says why the immutable contract cannot be run. */
  place(placement: AttemptPlacement): Promise<AttemptPlacementOutcome>;

  /** Cancels this exact generation; correctness never waits on the backend. */
  cancel(
    attempt: FencedAttempt,
  ): Promise<
    { readonly cancelled: "Accepted" } | { readonly cancelled: "Unavailable" }
  >;

  /** What the workload placed for this attempt has met that its own worker cannot report. */
  observe(attempt: FencedAttempt): Promise<AttemptWorkloadObserved>;

  /** Stores the error text of a workload that never ran, as that workload would have under this attempt's own capability. */
  writeError(
    attempt: FencedAttempt,
    text: string,
  ): Promise<AttemptErrorWritten>;
}

/** The authority kind every completion and resume the scheduler submits is scoped and audited under. */
export const executionSchedulerAuthorityKind = "ExecutionScheduler";

/** The longest bounded evidence label a stored attempt or incident row carries. */
export const schedulerEvidenceCharsMax = 1_024;

/** The capacity a fresh installation starts with, which is configuration and not semantics. */
export const executionCapacityDefaults = {
  cluster: "default",
  clusterSlotsMax: 64,
  accountReserved: 1,
  accountMaximum: 8,
} as const;

/**
 * The scheduler's bounded configuration, every value of it an operational
 * choice. The two backlog ceilings live here because the guard that reads them
 * is the scheduler's authority wherever it is mounted, and both sweeps share one
 * per-pass bound because both of them end attempts.
 */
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

/** The values a deployment starts from when it names none. */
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

/**
 * Every bound a configuration must name, read from the defaults so that a bound
 * added to the interface has a default and a required name at once. Reading the
 * offered configuration's own keys instead would check the bounds it happens to
 * carry rather than the ones it owes, and a deployment that named none would
 * pass.
 */
const executionSchedulerBounds = Object.keys(
  executionSchedulerDefaults,
) as readonly (keyof ExecutionSchedulerConfig)[];

/**
 * Refuses a configuration whose bounds are not positive safe integers, and one
 * whose project backlog ceiling and the finalizer's claim ceiling together
 * reserve no mailbox room for the completions they can submit. It takes all
 * three configurations because the relationship among them is what is being
 * checked, and it checks the finalizer's own bounds so that the sum is over
 * operands something has already refused a non-number for.
 */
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

/** Which ceiling stopped a dispatch, which is the whole of what a submitter learns. */
export type BacklogScope = "Project" | "Installation";

/** Every backlog scope, so a suite iterates rather than restates. */
export const allBacklogScopes: readonly BacklogScope[] = [
  "Project",
  "Installation",
];

/** Which sweep made a batch of attempts unable to report. */
export type SchedulerFenceScope = "Epoch" | "Cancellation";

/** Closed, identifier-free observations emitted by the execution scheduler. */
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

/** What the scheduler records when durable evidence contradicts itself. */
export type SchedulerIncidentKind =
  | "ConflictingResult"
  | "ConflictingRegistration"
  | "ImpossibleState"
  | "CrossProjectReference";

/** Every incident kind, so a suite and a database CHECK iterate rather than restate. */
export const allSchedulerIncidentKinds: readonly SchedulerIncidentKind[] = [
  "ConflictingResult",
  "ConflictingRegistration",
  "ImpossibleState",
  "CrossProjectReference",
];

/** Emits nothing, which is what a caller that supplies no telemetry gets. */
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

/**
 * The key a sealed sink is held under. It is not exported, so no module but
 * this one can read a sink back out of the value below or build one of its own.
 */
const schedulerSink: unique symbol = Symbol("chuggy:scheduler-telemetry");

/** A sink the scheduler may write to and cannot read, gate on, or be interrupted by. */
export interface SchedulerTelemetry {
  readonly [schedulerSink]: ExecutionSchedulerMetrics;
}

/** Seals a deployment's sink, which is the only way one enters the scheduler. */
export function schedulerTelemetry(
  metrics: ExecutionSchedulerMetrics,
): SchedulerTelemetry {
  return { [schedulerSink]: metrics };
}

/**
 * Records one observation. It answers nothing and raises nothing, so nothing a
 * sink does can reach the move that observed it.
 */
export function recordScheduler(
  telemetry: SchedulerTelemetry,
  observation: (metrics: ExecutionSchedulerMetrics) => void,
): void {
  observe(() => {
    observation(telemetry[schedulerSink]);
  });
}

/** The sealed sink a caller that supplies no telemetry gets. */
export const silentSchedulerTelemetry: SchedulerTelemetry = schedulerTelemetry(
  silentExecutionSchedulerMetrics,
);
