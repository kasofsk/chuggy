import type { AccessTokenAccess } from "../contract/accessToken.ts";
import { isSessionStoreStream } from "../contract/sessionPlane.ts";
import {
  asSessionStoreStream,
  type SessionId,
  type SessionStoreStream,
  type SessionTurnId,
} from "./agentSession.ts";
import {
  authorizedProjectMutation,
  authorizedProjectRead,
  authorizedProjectValue,
  type AuthorizedResult,
} from "./authorizedProject.ts";
import {
  overridesAccess,
  overridesNamed,
  overridesRevisionAccess,
} from "./overridesAccess.ts";
export type { AuthorizedResult } from "./authorizedProject.ts";

import { nativeEpicMethods, type NativeEpics } from "./epics.ts";
import type { EpicReference, EpicStore } from "./epicStore.ts";
import { asPrincipal, type Principal } from "./principal.ts";
import type { ReleaseAuthoringProgram } from "../contract/authoring.ts";
import type { ConfigurationOverrides } from "../contract/configurationOverrides.ts";
import type { ConsolePage } from "../contract/consolePage.ts";
import {
  threadOfferReplyText,
  type ThreadOfferReply,
} from "../contract/threadOffers.ts";
import type {
  EscalationKind,
  NativeActionAnswerRefusalCode,
  ResumePoint,
} from "../contract/rosters.ts";
import {
  nativeActionAccessOnce,
  nativeActionAnswerer,
  nativeActionCallerOf,
  nativeActionFeedbackRefusal,
  nativeActionJudged,
  nativeActionShownRefusal,
  nativeActionsAnswerable,
  type NativeActionAsked,
  type NativeActionCaller,
} from "./nativeActionAnswer.ts";
import type { EvaluationApprovalShown } from "./evaluationApprovalShown.ts";
import {
  evaluationApprovalsChangesRead,
  type EvaluationApprovalChangesAt,
  type EvaluationApprovalChangesRead,
} from "./evaluationApprovalChanges.ts";
import type { HandoffContentPort } from "./finalizerPreparation.ts";
import type {
  EvaluationApprovalDestructive,
  EvaluationApprovalRule,
} from "./evaluationApprovalRule.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { ApprovalApprovers } from "../contract/workloadConfiguration.ts";
import { phaseTags, type Phase } from "../domain/phase.ts";
import { asTicketId, type TicketId } from "../domain/ids.ts";
import type {
  Accepted,
  Cancelled,
  IdempotencyKey,
  OperationId,
  OperationState,
  Submission,
} from "./operationInbox.ts";
import type { AccessTokenVia, OperationInbox } from "./operationInbox.ts";
import type { NamedPartition, Partition } from "./projectStore.ts";
import type {
  NativeActionKind,
  NativeActionResolution,
  ProjectCommand,
} from "./projectCommand.ts";
import type { Refusal } from "./refusal.ts";
import type {
  AuthoringStore,
  ConfigurationPage,
  ConfigurationPageQuery,
  ConfigurationRevisionResource,
  ConfigurationRevisionId,
  DraftCreated,
  DraftInitializationRead,
  DraftDeleted,
  DraftLanding,
  DraftPage,
  DraftPageQuery,
  DraftResource,
  DraftRevised,
  ReleaseAuthoring,
} from "./authoring.ts";
import {
  checkedConfigurationPageQuery,
  checkedDraftPageQuery,
  draftInitializationPolicy,
  ticketCommandedCheckStage,
  ticketCommandedCheckStageNote,
  ticketConfigurationReadiness,
  ticketRunsLessThanPlanned,
} from "./authoring.ts";
import type { ConfigurationSelection } from "../contract/configurationSelection.ts";
import { asBriefFinalization, type DraftBrief } from "./ticketBrief.ts";
import { catalogSelectedFinalizer } from "../contract/workloadConfiguration.ts";
import type { ConfigurationVersion } from "./repositoryConfigurationIdentity.ts";
import {
  dispatchNeedsExecutionHeadroom,
  type BacklogScope,
  type ExecutionBacklogGuard,
} from "./schedulerContext.ts";
import {
  checkedNotificationCursor,
  type NotificationBatch,
  type NotificationCursor,
  type NotificationStore,
} from "./notifications.ts";
import type {
  DispatchViewPage,
  DispatchViewQuery,
  DispatchViewStore,
} from "./dispatchView.ts";
import { checkedDispatchViewQuery } from "./dispatchView.ts";
import {
  checkedExecutionListQuery,
  checkedLatestExecutionListQuery,
  type ExecutionListQuery,
  type ExecutionPage,
  type ExecutionResource,
  type ExecutionSummary,
  type LatestExecutionListQuery,
  type LatestExecutionPage,
  type OperationalReadStore,
  type OutputContentPort,
  type OutputContentRead,
  type ProjectOperationalStatus,
  type TicketLatestExecution,
  ticketLatestExecution,
} from "./operationsView.ts";
import {
  checkedRunTranscriptAfter,
  checkedRunContextQuery,
  checkedRunTurnsQuery,
  runConfigurationPath,
  type RunConfigurationRead,
  type RunEvidenceContentPort,
  type RunEvidenceContentRead,
  type RunEvidenceReadStore,
  type RunTotals,
  type RunTranscriptBatch,
  type RunTranscriptRead,
  type RunContextPage,
  type RunContextQuery,
  type RunTurnsPage,
  type RunTurnsQuery,
} from "./runEvidence.ts";
import type { AttemptId, ExecutionId } from "./schedulerIdentity.ts";
import type { AttemptEvidence } from "./executionScheduler.ts";
import type { RunCredentialAbsence, RunStepEvidence } from "./runEvidence.ts";
import { type PublicInstant } from "./publicResource.ts";
import { hostedRunsGranted, memberAuthorities } from "./projectAccess.ts";
import { projectAbilities } from "./projectAbilities.ts";
import type {
  ProjectAbilitiesResponse,
  TicketFollowing,
} from "../contract/responses.ts";
import type { ProjectAccess, ProjectAccessKind } from "./projectAccess.ts";
import type { Authority } from "./operationInbox.ts";
import {
  sessionSpendRoute,
  type SessionRouteReads,
} from "./sessionPlacement.ts";
import {
  checkedSessionTranscriptQuery,
  sessionHeldWalk,
  sessionHeldWalkAsks,
  sessionTranscriptPage,
  type SessionHeldWalk,
  type SessionStoreRowsRead,
  type SessionTranscriptQuery,
  type SessionTranscriptRead,
  type SessionTranscriptSubject,
} from "./sessionTranscriptPage.ts";
import {
  sessionContextPage,
  type SessionContextPageRead,
  type SessionContextQuery,
  type SessionContextRead,
} from "./sessionContext.ts";
import type { SessionStoreReadPort, SessionStoreRead } from "./sessionStore.ts";
import { workerErrorPath } from "../contract/http.ts";
import type { RepositoryId } from "./finalizer.ts";
import type { ProjectRepositoryLandingStore } from "./repositoryBinding.ts";
import {
  importRepositoryConfigurationsAtHead,
  readRepositoryConfigurationHead,
  type RepositoryConfigurationHeadImportPorts,
  type RepositoryConfigurationHeadOutcome,
  type RepositoryConfigurationImportOutcome,
} from "./repositoryConfiguration.ts";
import {
  threadSystemPrompt,
  threadTurnInput,
  threadTurnInputCharsMax,
  type ThreadSeededImage,
} from "./thread.ts";
import {
  checkedThreadMailboxQuery,
  checkedThreadMessage,
  checkedThreadMessageImages,
  checkedThreadMessagePage,
  checkedThreadOfferReply,
  checkedThreadsLimit,
  threadEntry,
  threadMessageImages,
  threadMessageSent,
  threadSeeding,
  threadTurnStopping,
  type ThreadClosing,
  type ThreadEntry,
  type ThreadHiding,
  type ThreadRenaming,
  type ThreadMailboxQuery,
  type ThreadMessageImagesChecked,
  type ThreadMessageSent,
  type ThreadOfferReplied,
  type ThreadOpenKey,
  type ThreadOpening,
  type ThreadRead,
  type ThreadRecord,
  type ThreadSeedingRead,
  type ThreadSessionMint,
  type ThreadTurnStopping,
  type ThreadStore,
  type ThreadsRead,
} from "./threadRead.ts";
import {
  isBoundedText,
  threadsAnsweredMax,
  ticketSearchCharsMax,
} from "../contract/http.ts";
import { resolvedThreadStandingRules } from "../contract/threadSeeding.ts";
import {
  projectArtifactFetched,
  projectArtifactUploaded,
  type ProjectArtifactFetched,
  type ProjectArtifactMinting,
  type ProjectArtifactUploaded,
} from "./projectArtifact.ts";
import type {
  ProjectArtifactId,
  ProjectArtifactPort,
} from "./finalizerPreparation.ts";
export { asPublicInstant, type PublicInstant } from "./publicResource.ts";
export { asPrincipal, oidcPrincipal, type Principal } from "./principal.ts";
export {
  allProjectAccessKinds,
  asProjectAccessKind,
  type ProjectAccess,
  type ProjectAccessKind,
} from "./projectAccess.ts";

export interface ProjectInventory {
  projects(
    principal: Principal,
    after: Partition | undefined,
    limit: number,
  ): Promise<ProjectInventoryPage>;
}

export interface InventoryPartition extends NamedPartition {
  readonly icon?: ProjectArtifactId;
}

export interface ProjectInventoryPage {
  readonly projects: readonly InventoryPartition[];
  readonly nextAfter?: Partition;
}

interface OperationResourceBase {
  readonly operation: OperationId;
  readonly acceptedAt: PublicInstant;
  readonly state: OperationState;
}

export type OperationResource =
  | (OperationResourceBase & { readonly state: "Pending" })
  | (OperationResourceBase & {
      readonly state: "Succeeded";
      readonly decidedSequence: number;
    })
  | (OperationResourceBase & {
      readonly state: "Refused";
      readonly refusal: Refusal;
      readonly refusedHead: number;
      readonly refusedLifecycleGeneration: number;
    })
  | (OperationResourceBase & { readonly state: "Answered" })
  | (OperationResourceBase & { readonly state: "Cancelled" });

export type RunnerResource =
  | { readonly kind: "Pool"; readonly pool: string }
  | { readonly kind: "Personal"; readonly owner: Principal };

export interface RunnerLossResource {
  readonly runner: RunnerResource;
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly evidence: AttemptEvidence;
  readonly error?: { readonly bytes: number };
  readonly losses: number;
  readonly resumed: number;
}

export interface RunStepFailureResource {
  readonly evidence: RunStepEvidence;
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly error?: { readonly bytes: number };
  readonly absent?: RunCredentialAbsence;
}

export interface TicketUsageResumeResource {
  readonly until?: PublicInstant;
  readonly off?: true;
}

export interface TicketEscalationResource {
  readonly kind: EscalationKind;
  readonly evidence?: string;
  readonly resumeAt: ResumePoint;
  readonly lost?: RunnerLossResource;
  readonly failed?: RunStepFailureResource;
  readonly usageResume?: TicketUsageResumeResource;
}

export function ticketEscalationResumeAt(kind: EscalationKind): ResumePoint {
  switch (kind) {
    case "WorkFailureEscalated":
    case "WorkExecutionUnavailableEscalated":
      return "ResumeWork";
    case "EvaluationFailureEscalated":
      return "ResumeRework";
    case "EvaluationBlockedEscalated":
      return "ResumeEvaluation";
    case "FinalizationUnavailableEscalated":
      return "ResumeFinalization";
    default:
      return assertNever(kind);
  }
}

export function ticketEscalationResource(
  kind: EscalationKind,
  evidence?: string,
  waiting: {
    readonly lost?: RunnerLossResource | undefined;
    readonly failed?: RunStepFailureResource | undefined;
    readonly usageResume?: TicketUsageResumeResource | undefined;
  } = {},
): TicketEscalationResource {
  const resumeAt = ticketEscalationResumeAt(kind);
  return {
    kind,
    ...(evidence === undefined ? {} : { evidence }),
    resumeAt,
    ...(waiting.lost === undefined ? {} : { lost: waiting.lost }),
    ...(waiting.failed === undefined ? {} : { failed: waiting.failed }),
    ...(waiting.usageResume === undefined
      ? {}
      : { usageResume: waiting.usageResume }),
  };
}

export interface TicketDependencyResource {
  readonly ticket: TicketId;
  readonly phase: Phase;
}

export interface TicketResource {
  readonly ticket: TicketId;
  readonly title?: string;
  readonly repository?: string;
  readonly revision: number;
  readonly creator?: string;
  readonly owner?: string;
  readonly phase: Phase;
  readonly sequence: number;
  readonly changedAt: PublicInstant;
  readonly releasedAt?: PublicInstant;
  readonly escalation?: TicketEscalationResource;
  readonly revokedDependencies: readonly TicketId[];
  readonly openDependencies: readonly TicketDependencyResource[];
  readonly brief?: DraftBrief;
  readonly configurationRevision?: ConfigurationRevisionId;
  readonly configurationVersion?: ConfigurationVersion;
  readonly overrides?: ConfigurationOverrides;
  readonly selection?: ConfigurationSelection;
  readonly program?: ReleaseAuthoringProgram;
  readonly dependencies?: readonly TicketId[];
  readonly following?: TicketFollowing;
  readonly runTotals?: RunTotals;
  readonly epics?: readonly EpicReference[];
  readonly latestExecution?: TicketLatestExecution;
}

export interface TicketNativeActionAsked {
  readonly action: string;
  readonly kind: NativeActionKind;
  readonly authorizingSequence: number;
  readonly admits: readonly NativeActionResolution[];
  readonly approval?: EvaluationApprovalAsked;
}

export interface TicketNativeAction extends Omit<
  TicketNativeActionAsked,
  "approval"
> {
  readonly approval?: EvaluationApprovalChangesRead<EvaluationApprovalAsked> & {
    readonly rule: EvaluationApprovalRule;
  };
  readonly answerable: boolean;
}

export interface EvaluationApprovalAsked {
  readonly execution: ExecutionId;
  readonly workCycle: number;
  readonly stage: number;
  readonly generation: number;
  readonly evaluator: number;
  readonly instructions?: string;
  readonly approvers: ApprovalApprovers;
  readonly destructive?: EvaluationApprovalDestructive;
  readonly shown?: EvaluationApprovalShown;
  readonly changesAt?: EvaluationApprovalChangesAt;
}

export interface ProjectNativeActionAsked extends TicketNativeActionAsked {
  readonly ticket: TicketId;
}

export interface ProjectNativeAction extends TicketNativeAction {
  readonly ticket: TicketId;
}

export interface NativeActionPosition {
  readonly authorizingSequence: number;
  readonly action: string;
}

export interface NativeActionPageQuery {
  readonly after?: NativeActionPosition;
  readonly limit: number;
}

export interface NativeActionAskedPage {
  readonly actions: readonly ProjectNativeActionAsked[];
  readonly nextAfter?: NativeActionPosition;
}

export interface NativeActionPage {
  readonly actions: readonly ProjectNativeAction[];
  readonly nextAfter?: NativeActionPosition;
}

export type TicketNativeActionRecord = {
  readonly action: string;
  readonly kind: NativeActionKind;
  readonly authorizingSequence: number;
  readonly execution?: ExecutionId;
} & (
  | { readonly state: "Open" | "Withdrawn" }
  | {
      readonly state: "Resolved";
      readonly resolution: NativeActionResolution;
      readonly answeredBy?: Principal;
      readonly answeredAt?: PublicInstant;
    }
);

export interface TicketNativeActionHistoryPage {
  readonly actions: readonly TicketNativeActionRecord[];
  readonly nextAfter?: NativeActionPosition;
}

export const nativeActionPageLimitMax = 100;

export function checkedNativeActionPageQuery(
  query: NativeActionPageQuery,
): NativeActionPageQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > nativeActionPageLimitMax
  )
    throw new RangeError(
      `native action page limit must be between 1 and ${String(nativeActionPageLimitMax)}`,
    );
  if (
    query.after !== undefined &&
    (!Number.isSafeInteger(query.after.authorizingSequence) ||
      query.after.authorizingSequence < 1 ||
      query.after.action.length === 0)
  )
    throw new RangeError("native action page cursor is invalid");
  return query;
}

export interface ProjectResource {
  readonly partition: Partition;
  readonly sequence: number;
  readonly tickets: readonly TicketResource[];
  readonly nextAfter?: TicketId;
  readonly nextRecentActivityAfter?: TicketActivityPosition;
  readonly nextNumberAfter?: TicketNumberPosition;
  readonly matched?: number;
}

export interface TicketActivityPosition {
  readonly sequence: number;
  readonly ticket: TicketId;
}

export interface TicketNumberPosition {
  readonly order: TicketNumberOrder;
  readonly ticket: TicketId;
}

export type TicketNumberOrder = "Newest" | "Oldest";

export type TicketListOrder = "Identity" | "RecentActivity" | TicketNumberOrder;

export interface ProjectReadQuery {
  readonly after?: TicketId;
  readonly recentActivityAfter?: TicketActivityPosition;
  readonly numberAfter?: TicketNumberPosition;
  readonly order?: TicketListOrder;
  readonly limit: number;
  readonly minimumSequence?: number;
  readonly phaseFilter?: TicketPhaseFilter;
  readonly search?: string;
  readonly creator?: Principal;
  readonly owner?: Principal;
  readonly active?: boolean;
  readonly epic?: number;
}

export type TicketPhaseFilter =
  | { readonly selection: "NonTerminal" }
  | { readonly selection: "Selected"; readonly phases: readonly Phase[] };

export type ProjectRead =
  | { readonly result: "NotFound" }
  | { readonly result: "Behind"; readonly observedSequence: number }
  | { readonly result: "Found"; readonly project: ProjectResource };

export const projectPageLimitMax = 100;

export function checkedProjectReadQuery(
  query: ProjectReadQuery,
): ProjectReadQuery {
  if (
    query.order !== undefined &&
    query.order !== "Identity" &&
    query.order !== "RecentActivity" &&
    query.order !== "Newest" &&
    query.order !== "Oldest"
  )
    throw new RangeError("ticket list order is invalid");
  if (
    query.order !== undefined &&
    query.order !== "Identity" &&
    query.after !== undefined
  )
    throw new RangeError("ticket identity cursor orders identity alone");
  if (
    query.numberAfter !== undefined &&
    query.numberAfter.order !== query.order
  )
    throw new RangeError("ticket number cursor belongs to another order");
  checkedProjectReadQueryNarrowing(query);
  if (
    query.order !== "RecentActivity" &&
    query.recentActivityAfter !== undefined
  )
    throw new RangeError(
      "ticket activity cursor requires recent activity order",
    );
  if (
    query.recentActivityAfter !== undefined &&
    (!Number.isSafeInteger(query.recentActivityAfter.sequence) ||
      query.recentActivityAfter.sequence < 0)
  )
    throw new RangeError("ticket activity sequence is invalid");
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > projectPageLimitMax
  )
    throw new RangeError(
      `project page limit must be between 1 and ${String(projectPageLimitMax)}`,
    );
  if (
    query.minimumSequence !== undefined &&
    (!Number.isSafeInteger(query.minimumSequence) || query.minimumSequence < 0)
  )
    throw new RangeError(
      "minimum project sequence must be a non-negative safe integer",
    );
  if (query.phaseFilter?.selection === "Selected") {
    const phases = query.phaseFilter.phases;
    if (
      phases.length < 1 ||
      phases.length > phaseTags.length ||
      new Set(phases).size !== phases.length ||
      phases.some((phase) => !phaseTags.includes(phase))
    )
      throw new RangeError("ticket phase selection is invalid");
  }
  return query;
}

function checkedProjectReadQueryNarrowing(query: ProjectReadQuery): void {
  if (
    query.search !== undefined &&
    (query.search.trim() !== query.search ||
      !isBoundedText(query.search, ticketSearchCharsMax))
  )
    throw new RangeError(
      `ticket search must be from 1 to ${String(ticketSearchCharsMax)} characters, trimmed`,
    );
  if (query.creator !== undefined) asPrincipal(query.creator);
  if (query.owner !== undefined) asPrincipal(query.owner);
}

export function ticketSearchNumber(search: string): TicketId | undefined {
  const digits = /^#?(\d+)$/u.exec(search)?.[1];
  if (digits === undefined) return undefined;
  const number = Number(digits);
  return Number.isSafeInteger(number) && number >= 1
    ? asTicketId(number)
    : undefined;
}

export interface NativeReadStore {
  operation(
    partition: Partition,
    operation: OperationId,
  ): Promise<OperationResource | undefined>;
  project(partition: Partition, query: ProjectReadQuery): Promise<ProjectRead>;
  ticket(
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketResource | undefined>;
  ticketNativeActions(
    partition: Partition,
    ticket: TicketId,
  ): Promise<readonly TicketNativeActionAsked[] | undefined>;
  nativeActions(
    partition: Partition,
    query: NativeActionPageQuery,
  ): Promise<NativeActionAskedPage>;
  ticketNativeActionHistory(
    partition: Partition,
    ticket: TicketId,
    query: NativeActionPageQuery,
  ): Promise<TicketNativeActionHistoryPage | undefined>;
  nativeActionAsked(
    partition: Partition,
    action: string,
  ): Promise<NativeActionAsked | undefined>;
}

export type NativeSubmittedCommand = Exclude<
  ProjectCommand,
  { readonly command: "ProposeDispatch" }
>;

export interface NativeSubmission {
  readonly partition: Partition;
  readonly operation: OperationId;
  readonly key: IdempotencyKey;
  readonly command: NativeSubmittedCommand;
  readonly viaSession?: SessionId;
  readonly viaToken?: AccessTokenVia;
}

export type NativeSubmissionResult =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Backlogged";
      readonly scope: BacklogScope;
      readonly retryAfterSeconds: number;
    }
  | { readonly result: "ProgramSkipsPlannedEvaluations" }
  | {
      readonly result: "AnswerRefused";
      readonly code: NativeActionAnswerRefusalCode;
    }
  | { readonly result: "ApprovalRuleUnavailable" }
  | { readonly result: "Authorized"; readonly acceptance: Accepted };

export type NativeCancellation =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly cancellation: Cancelled };

export type NativeDraftCreated =
  | Exclude<DraftCreated, { readonly created: "Created" }>
  | {
      readonly created: "Created";
      readonly draft: DraftResource;
      readonly landing: DraftLanding;
    };

export type NativeDraftRevised =
  | Exclude<DraftRevised, { readonly revised: "Revised" }>
  | {
      readonly revised: "Revised";
      readonly draft: DraftResource;
      readonly landing: DraftLanding;
    };

export interface NativeWeb extends NativeEpics {
  submit(
    principal: Principal,
    submission: NativeSubmission,
  ): Promise<NativeSubmissionResult>;
  operation(
    principal: Principal,
    partition: Partition,
    operation: OperationId,
  ): Promise<OperationResource | undefined>;
  project(
    principal: Principal,
    partition: Partition,
    query: ProjectReadQuery,
  ): Promise<ProjectRead>;
  ticket(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketResource | undefined>;
  ticketNativeActions(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
    viaSession?: SessionId,
    viaToken?: AccessTokenVia,
  ): Promise<readonly TicketNativeAction[] | undefined>;
  nativeActions(
    principal: Principal,
    partition: Partition,
    query: NativeActionPageQuery,
    viaSession?: SessionId,
    viaToken?: AccessTokenVia,
  ): Promise<AuthorizedResult<NativeActionPage>>;
  ticketNativeActionHistory(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
    query: NativeActionPageQuery,
  ): Promise<TicketNativeActionHistoryPage | undefined>;
  operationalStatus(
    principal: Principal,
    partition: Partition,
  ): Promise<AuthorizedResult<ProjectOperationalStatus>>;
  hostedRuns(
    principal: Principal,
    partition: Partition,
  ): Promise<AuthorizedResult<boolean>>;
  abilities(
    principal: Principal,
    partition: Partition,
    viaToken?: AccessTokenAccess,
  ): Promise<AuthorizedResult<ProjectAbilitiesResponse>>;
  executions(
    principal: Principal,
    partition: Partition,
    query: ExecutionListQuery,
  ): Promise<AuthorizedResult<ExecutionPage>>;
  latestExecutions(
    principal: Principal,
    partition: Partition,
    query: LatestExecutionListQuery,
  ): Promise<AuthorizedResult<LatestExecutionPage>>;
  execution(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
  ): Promise<ExecutionResource | undefined>;
  executionSummary(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
  ): Promise<ExecutionSummary | undefined>;
  outputContent(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
    ordinal: number,
  ): Promise<OutputContentRead>;
  mayUploadProjectArtifact(
    principal: Principal,
    partition: Partition,
  ): Promise<boolean>;
  uploadProjectArtifact(
    principal: Principal,
    partition: Partition,
    mediaType: string,
    content: Uint8Array,
  ): Promise<AuthorizedResult<ProjectArtifactUploaded>>;
  projectArtifact(
    principal: Principal,
    partition: Partition,
    artifact: ProjectArtifactId,
  ): Promise<ProjectArtifactFetched>;
  runTurns(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
    query: RunTurnsQuery,
  ): Promise<RunTurnsPage | undefined>;
  runContext(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
    query: RunContextQuery,
  ): Promise<RunContextPage | undefined>;
  runTranscript(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
    after: number,
  ): Promise<RunTranscriptRead>;
  runConfiguration(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
  ): Promise<RunConfigurationRead>;
  runError(
    principal: Principal,
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
  ): Promise<RunEvidenceContentRead>;
  cancel(
    principal: Principal,
    partition: Partition,
    operation: OperationId,
  ): Promise<NativeCancellation>;
  configurations(
    principal: Principal,
    partition: Partition,
    query: ConfigurationPageQuery,
  ): Promise<AuthorizedResult<ConfigurationPage>>;
  importRepositoryConfigurations(
    principal: Principal,
    partition: Partition,
    source: { readonly repository: RepositoryId },
  ): Promise<RepositoryConfigurationImportOutcome>;
  repositoryConfigurationHead(
    principal: Principal,
    partition: Partition,
    repository: RepositoryId,
  ): Promise<RepositoryConfigurationHeadOutcome>;
  createDraft(
    principal: Principal,
    input: {
      readonly partition: Partition;
      readonly configurationRevision: ConfigurationRevisionId;
      readonly configurationDigest: string;
      readonly expectedProjectSequence: number;
      readonly authoring: ReleaseAuthoring;
      readonly brief: DraftBrief;
      readonly overrides?: ConfigurationOverrides;
      readonly selection?: ConfigurationSelection;
      readonly epic?: number;
      readonly originSession?: SessionId;
    },
  ): Promise<AuthorizedResult<NativeDraftCreated>>;
  initializeDraft(
    principal: Principal,
    partition: Partition,
    revision: ConfigurationRevisionId,
    selection?: ConfigurationSelection,
  ): Promise<AuthorizedResult<DraftInitializationRead>>;
  reviseDraft(
    principal: Principal,
    input: {
      readonly partition: Partition;
      readonly ticket: TicketId;
      readonly expectedVersion: number;
      readonly configurationRevision: ConfigurationRevisionId;
      readonly authoring: ReleaseAuthoring;
      readonly brief: DraftBrief;
      readonly overrides?: ConfigurationOverrides;
      readonly selection?: ConfigurationSelection;
    },
  ): Promise<AuthorizedResult<NativeDraftRevised>>;
  deleteDraft(
    principal: Principal,
    input: {
      readonly partition: Partition;
      readonly ticket: TicketId;
      readonly expectedVersion: number;
    },
  ): Promise<AuthorizedResult<DraftDeleted>>;
  notifications(
    principal: Principal,
    partition: Partition,
    cursor: NotificationCursor,
  ): Promise<AuthorizedResult<NotificationBatch>>;
  dispatchView(
    principal: Principal,
    partition: Partition,
    query: DispatchViewQuery,
  ): Promise<AuthorizedResult<DispatchViewPage>>;
  projectInventory(
    principal: Principal,
    after: Partition | undefined,
    limit: number,
  ): Promise<ProjectInventoryPage>;
  configuration(
    principal: Principal,
    partition: Partition,
    revision: ConfigurationRevisionId,
  ): Promise<ConfigurationRevisionResource | undefined>;
  draft(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
  ): Promise<DraftResource | undefined>;
  drafts(
    principal: Principal,
    partition: Partition,
    query: DraftPageQuery,
  ): Promise<AuthorizedResult<DraftPage>>;
  threads(principal: Principal, partition: Partition): Promise<ThreadsRead>;
  thread(
    principal: Principal,
    partition: Partition,
    session: SessionId,
    query: ThreadMailboxQuery,
  ): Promise<ThreadRead>;
  threadTranscript(
    principal: Principal,
    partition: Partition,
    session: SessionId,
    query: SessionTranscriptQuery,
  ): Promise<SessionTranscriptRead>;
  threadContext(
    principal: Principal,
    partition: Partition,
    session: SessionId,
    query: SessionContextQuery,
  ): Promise<SessionContextPageRead>;
  openThread(
    principal: Principal,
    partition: Partition,
    key: ThreadOpenKey,
  ): Promise<ThreadOpening>;
  sendThreadMessage(
    principal: Principal,
    partition: Partition,
    input: {
      readonly session: SessionId;
      readonly turn: SessionTurnId;
      readonly message: string;
      readonly images?: readonly string[];
      readonly page?: ConsolePage;
    },
  ): Promise<ThreadMessageSent>;
  replyThreadOffer(
    principal: Principal,
    partition: Partition,
    input: {
      readonly session: SessionId;
      readonly turn: SessionTurnId;
      readonly reply: ThreadOfferReply;
    },
  ): Promise<ThreadOfferReplied>;
  stopThreadTurn(
    principal: Principal,
    partition: Partition,
    input: { readonly session: SessionId; readonly turn: SessionTurnId },
  ): Promise<ThreadTurnStopping>;
  closeThread(
    principal: Principal,
    partition: Partition,
    session: SessionId,
  ): Promise<ThreadClosing>;
  renameThread(
    principal: Principal,
    partition: Partition,
    input: { readonly session: SessionId; readonly title: string },
  ): Promise<ThreadRenaming>;
  hideThread(
    principal: Principal,
    partition: Partition,
    input: { readonly session: SessionId; readonly hidden: boolean },
  ): Promise<ThreadHiding>;
}

function submissionAccess(command: NativeSubmittedCommand): ProjectAccessKind {
  if (command.command === "ChangeTicketOverrides")
    return overridesAccess(command.overrides);
  if (command.command === "ManualDispatch") return "DispatchTicket";
  return "Mutate";
}

function checkedInventoryLimit(limit: number): number {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("project inventory limit must be between 1 and 100");
  return limit;
}

type NativeAuthoringMethods = Pick<
  NativeWeb,
  "draft" | "drafts" | "createDraft" | "reviseDraft" | "deleteDraft"
>;

function nativeDraftInitializationMethod(
  access: ProjectAccess,
  authoring: AuthoringStore,
): Pick<NativeWeb, "initializeDraft"> {
  return {
    initializeDraft: async (principal, partition, revision, selection) => {
      const authority = await access.authorize(principal, partition, "Mutate");
      if (authority === undefined) return { result: "NotFound" };
      const snapshot = await authoring.initializeDraft(
        partition,
        revision,
        100,
      );
      if (snapshot === undefined)
        return {
          result: "Authorized",
          value: { initialized: "ConfigurationNotFound" },
        };
      if (snapshot === "PolicyUnavailable")
        return {
          result: "Authorized",
          value: { initialized: "PolicyUnavailable" },
        };
      const readiness = ticketConfigurationReadiness(
        snapshot.configuration.canonical,
        undefined,
        undefined,
        selection,
      );
      if (readiness.readiness === "Incomplete")
        return {
          result: "Authorized",
          value: {
            initialized:
              readiness.fault === "SelectionUnknown" ||
              readiness.fault === "SelectionUnsupported"
                ? "SelectionUnknown"
                : readiness.fault === "ApprovalAsWork"
                  ? "ApprovalAsWork"
                  : "ConfigurationIncomplete",
          },
        };
      const commandedCheckStage = ticketCommandedCheckStage(readiness.ticket);
      return {
        result: "Authorized",
        value: {
          initialized: "Initialized",
          value: {
            configuration: snapshot.configuration,
            projectSequence: snapshot.projectSequence,
            dependencyCandidates: snapshot.dependencyCandidates,
            dependencyCandidatesTruncated:
              snapshot.dependencyCandidatesTruncated,
            ...(commandedCheckStage === undefined
              ? {}
              : { commandedCheckStage }),
            commandedCheckStageNote: ticketCommandedCheckStageNote(
              readiness.ticket,
            ),
            ...draftInitializationPolicy(snapshot.domain, readiness.ticket),
          },
        },
      };
    },
  };
}

function nativeConfigurationMethods(
  access: ProjectAccess,
  authoring: AuthoringStore,
): Pick<NativeWeb, "configuration" | "configurations"> {
  return {
    configurations: authorizedProjectValue(access, (partition, query) =>
      authoring.configurations(partition, checkedConfigurationPageQuery(query)),
    ),
    configuration: authorizedProjectRead(access, (partition, revision) =>
      authoring.configuration(partition, revision),
    ),
  };
}

export interface NativeRepositoryConfigurationImportPorts extends RepositoryConfigurationHeadImportPorts {
  readonly landing: Pick<ProjectRepositoryLandingStore, "landing">;
}

function nativeRepositoryConfigurationImportMethod(
  access: ProjectAccess,
  ports?: NativeRepositoryConfigurationImportPorts,
): NativeWeb["importRepositoryConfigurations"] {
  return async (principal, partition, source) => {
    const authority = await access.authorize(principal, partition, "Mutate");
    if (authority === undefined) return { result: "NotFound" };
    if (ports === undefined)
      return { result: "Unavailable", unavailable: "Repository" };
    const bound = await ports.landing.landing(partition, source.repository);
    if (bound === undefined || bound.retiredAt !== undefined)
      return { result: "RepositoryAbsent" };
    return importRepositoryConfigurationsAtHead({
      partition,
      repository: source.repository,
      authority,
      ports,
    });
  };
}

function nativeRepositoryConfigurationHeadMethod(
  access: ProjectAccess,
  ports?: NativeRepositoryConfigurationImportPorts,
): NativeWeb["repositoryConfigurationHead"] {
  return async (principal, partition, repository) => {
    const authority = await access.authorize(principal, partition, "Read");
    if (authority === undefined) return { result: "NotFound" };
    if (ports === undefined)
      return { result: "Unavailable", unavailable: "Repository" };
    const bound = await ports.landing.landing(partition, repository);
    if (bound === undefined || bound.retiredAt !== undefined)
      return { result: "RepositoryAbsent" };
    return readRepositoryConfigurationHead({ partition, repository, ports });
  };
}

function nativeDraftReadMethods(
  access: ProjectAccess,
  authoring: AuthoringStore,
): Pick<NativeWeb, "draft" | "drafts"> {
  return {
    draft: authorizedProjectRead(access, (partition, ticket) =>
      authoring.draft(partition, ticket),
    ),
    drafts: authorizedProjectValue(access, (partition, query) =>
      authoring.drafts(partition, checkedDraftPageQuery(query)),
    ),
  };
}

type BriefImagesBound =
  | { readonly bound: "Bound" }
  | { readonly bound: "NotBound" }
  | { readonly bound: "Unavailable"; readonly retryAfterSeconds: number };

async function nativeBriefImagesBound(
  artifacts: ProjectArtifactPort | undefined,
  partition: Partition,
  images: readonly ProjectArtifactId[],
): Promise<BriefImagesBound> {
  if (images.length === 0) return { bound: "Bound" };
  if (artifacts === undefined)
    throw new Error("native web: no project artifact store was composed");
  for (const artifact of images) {
    const read = await artifacts.readArtifact({ partition, artifact });
    if (read.read === "NotFound") return { bound: "NotBound" };
    if (read.read === "Unavailable")
      return {
        bound: "Unavailable",
        retryAfterSeconds: read.retryAfterSeconds,
      };
  }
  return { bound: "Bound" };
}

function draftCreationImagesRefusal(
  bound: Exclude<BriefImagesBound, { bound: "Bound" }>,
): Extract<DraftCreated, { created: "ArtifactNotBound" | "Unavailable" }> {
  return bound.bound === "NotBound"
    ? { created: "ArtifactNotBound" }
    : { created: "Unavailable", retryAfterSeconds: bound.retryAfterSeconds };
}

function draftRevisionImagesRefusal(
  bound: Exclude<BriefImagesBound, { bound: "Bound" }>,
): Extract<DraftRevised, { revised: "ArtifactNotBound" | "Unavailable" }> {
  return bound.bound === "NotBound"
    ? { revised: "ArtifactNotBound" }
    : { revised: "Unavailable", retryAfterSeconds: bound.retryAfterSeconds };
}

interface NativeDraftBriefLanded {
  readonly brief: DraftBrief;
  readonly source?: Extract<DraftLanding["source"], "Brief" | "Finalizer">;
}

async function nativeDraftBriefLanded(
  authoring: AuthoringStore,
  input: {
    readonly partition: Partition;
    readonly configurationRevision: ConfigurationRevisionId;
    readonly brief: DraftBrief;
    readonly selection?: ConfigurationSelection;
    readonly overrides?: ConfigurationOverrides;
  },
): Promise<NativeDraftBriefLanded> {
  if (input.brief.finalization !== undefined)
    return { brief: input.brief, source: "Brief" };
  const configuration = await authoring.configuration(
    input.partition,
    input.configurationRevision,
  );
  const finalization =
    configuration === undefined
      ? undefined
      : catalogSelectedFinalizer(
          JSON.parse(configuration.canonical),
          input.selection,
          input.overrides,
        )?.finalizer?.finalization;
  return finalization === undefined
    ? { brief: input.brief }
    : {
        brief: {
          ...input.brief,
          finalization: asBriefFinalization(finalization),
        },
        source: "Finalizer",
      };
}

function nativeDraftLanding(
  landed: NativeDraftBriefLanded,
  draft: DraftResource,
): DraftLanding {
  const stored = draft.brief?.finalization;
  if (stored === undefined)
    throw new Error("native web: a written draft answered no landing");
  return {
    ...stored,
    source:
      landed.source ??
      (landed.brief.repository === undefined ? "Default" : "Repository"),
  };
}

function nativeDraftCreationMethod(
  access: ProjectAccess,
  authoring: AuthoringStore,
  projectArtifacts?: ProjectArtifactPort,
): NativeWeb["createDraft"] {
  return (principal, input) =>
    authorizedProjectMutation(
      access,
      principal,
      input.partition,
      async (authority): Promise<NativeDraftCreated> => {
        const bound = await nativeBriefImagesBound(
          projectArtifacts,
          input.partition,
          input.brief.images,
        );
        if (bound.bound !== "Bound") return draftCreationImagesRefusal(bound);
        const landed = await nativeDraftBriefLanded(authoring, input);
        const created = await authoring.createDraft({
          ...input,
          brief: landed.brief,
          authority,
        });
        return created.created === "Created"
          ? { ...created, landing: nativeDraftLanding(landed, created.draft) }
          : created;
      },
      overridesAccess(input.overrides),
    );
}

function nativeDraftRevisionMethod(
  access: ProjectAccess,
  authoring: AuthoringStore,
  projectArtifacts?: ProjectArtifactPort,
): NativeWeb["reviseDraft"] {
  return async (principal, input) =>
    authorizedProjectMutation(
      access,
      principal,
      input.partition,
      async (authority): Promise<NativeDraftRevised> => {
        const bound = await nativeBriefImagesBound(
          projectArtifacts,
          input.partition,
          input.brief.images,
        );
        if (bound.bound !== "Bound") return draftRevisionImagesRefusal(bound);
        const landed = await nativeDraftBriefLanded(authoring, input);
        const revised = await authoring.reviseDraft({
          ...input,
          brief: landed.brief,
          authority,
        });
        return revised.revised === "Revised"
          ? { ...revised, landing: nativeDraftLanding(landed, revised.draft) }
          : revised;
      },
      overridesNamed(input.overrides)
        ? overridesRevisionAccess(
            await authoring.draft(input.partition, input.ticket),
            input,
          )
        : "Mutate",
    );
}

function nativeAuthoringMethods(
  access: ProjectAccess,
  authoring: AuthoringStore,
  projectArtifacts?: ProjectArtifactPort,
): NativeAuthoringMethods {
  return {
    ...nativeDraftReadMethods(access, authoring),
    createDraft: nativeDraftCreationMethod(access, authoring, projectArtifacts),
    reviseDraft: nativeDraftRevisionMethod(access, authoring, projectArtifacts),
    deleteDraft: (principal, input) =>
      authorizedProjectMutation(
        access,
        principal,
        input.partition,
        (authority) => authoring.deleteDraft({ ...input, authority }),
      ),
  };
}

async function nativeSubmitRunsLessThanPlan(
  authoring: AuthoringStore,
  partition: Partition,
  command: Extract<
    ProjectCommand,
    { readonly command: "ReleaseDraft" | "UpdateTicket" }
  >,
): Promise<boolean | "Unretained"> {
  const revision = await authoring.draftRevision(partition, command);
  if (revision === undefined) return "Unretained";
  const readiness = ticketConfigurationReadiness(
    revision.canonical,
    undefined,
    revision.overrides,
    revision.selection,
  );
  return (
    readiness.readiness === "Ready" &&
    ticketRunsLessThanPlanned(
      revision.canonical,
      revision.overrides,
      revision.selection,
      readiness.ticket,
      revision.program,
    )
  );
}

async function nativeSubmitPlanRefusal(
  access: ProjectAccess,
  authoring: AuthoringStore,
  principal: Principal,
  submission: NativeSubmission,
): Promise<NativeSubmissionResult | undefined> {
  const command = submission.command;
  if (command.command !== "ReleaseDraft" && command.command !== "UpdateTicket")
    return undefined;
  const short = await nativeSubmitRunsLessThanPlan(
    authoring,
    submission.partition,
    command,
  );
  if (short === "Unretained")
    return {
      result: "Authorized",
      acceptance: { accepted: "InvalidCommand" },
    };
  if (!short) return undefined;
  const skips = await access.authorize(
    principal,
    submission.partition,
    "SkipPlannedEvaluations",
  );
  return skips === undefined
    ? { result: "ProgramSkipsPlannedEvaluations" }
    : undefined;
}

interface NativeSubmitAnswers {
  readonly reads: Pick<NativeReadStore, "nativeActionAsked">;
  readonly handoffs: HandoffContentPort | undefined;
}

async function nativeSubmitAuthority(
  access: ProjectAccess,
  answers: NativeSubmitAnswers,
  principal: Principal,
  submission: NativeSubmission,
): Promise<{ readonly authority: Authority } | NativeSubmissionResult> {
  const command = submission.command;
  const asked =
    command.command === "ResolveNativeAction"
      ? await answers.reads.nativeActionAsked(
          submission.partition,
          command.action,
        )
      : undefined;
  if (command.command !== "ResolveNativeAction" || asked === undefined) {
    const authority = await access.authorize(
      principal,
      submission.partition,
      submissionAccess(command),
    );
    return authority === undefined ? { result: "NotFound" } : { authority };
  }
  const once = nativeActionAccessOnce(access);
  if (
    asked.kind === "EvaluationApproval" &&
    (await once.authorize(principal, submission.partition, "Read")) ===
      undefined
  )
    return { result: "NotFound" };
  const judged = await nativeActionJudged(
    answers.handoffs,
    submission.partition,
    asked,
  );
  const answerer = await nativeActionAnswerer(
    once,
    nativeActionCallerOf(principal, submission.viaSession, submission.viaToken),
    submission.partition,
    judged,
  );
  if (answerer.answerer === "NotFound") return { result: "NotFound" };
  if (answerer.answerer === "RuleUnknown")
    return { result: "ApprovalRuleUnavailable" };
  if (answerer.answerer === "Refused")
    return { result: "AnswerRefused", code: answerer.code };
  const shown = nativeActionShownRefusal(judged, command.resolution);
  if (shown !== undefined) return { result: "AnswerRefused", code: shown };
  const feedback = nativeActionFeedbackRefusal(
    judged.kind,
    command.resolution,
    command.feedback,
  );
  return feedback === undefined
    ? { authority: answerer.authority }
    : { result: "AnswerRefused", code: feedback };
}

function nativeSubmitMethod(
  access: ProjectAccess,
  inbox: OperationInbox,
  backlog: ExecutionBacklogGuard,
  authoring: AuthoringStore,
  answers: NativeSubmitAnswers,
): NativeWeb["submit"] {
  return async (principal, submission) => {
    const authorized = await nativeSubmitAuthority(
      access,
      answers,
      principal,
      submission,
    );
    if ("result" in authorized) return authorized;
    const authority = authorized.authority;
    const refused = await nativeSubmitPlanRefusal(
      access,
      authoring,
      principal,
      submission,
    );
    if (refused !== undefined) return refused;
    if (dispatchNeedsExecutionHeadroom(submission.command)) {
      const verdict = await backlog.admitsDispatch(submission.partition);
      if (verdict.admits === "Backlogged")
        return {
          result: "Backlogged",
          scope: verdict.scope,
          retryAfterSeconds: verdict.retryAfterSeconds,
        };
    }
    const accepted: Submission = { ...submission, authority };
    return { result: "Authorized", acceptance: await inbox.accept(accepted) };
  };
}

type NativeOperationalMethods = Pick<
  NativeWeb,
  | "operationalStatus"
  | "executions"
  | "latestExecutions"
  | "execution"
  | "executionSummary"
  | "outputContent"
>;

function nativeOperationalOutputContent(
  access: ProjectAccess,
  operations: () => OperationalReadStore,
  contents: () => OutputContentPort,
): NativeWeb["outputContent"] {
  return async (principal, partition, execution, ordinal) => {
    if ((await access.authorize(principal, partition, "Read")) === undefined)
      return { read: "NotFound" };
    if (!Number.isSafeInteger(ordinal) || ordinal < 1 || ordinal > 256)
      throw new RangeError("artifact ordinal is invalid");
    const resource = await operations().execution(
      partition,
      execution,
      principal,
    );
    const artifact = resource?.result?.artifacts.find(
      (candidate) => candidate.ordinal === ordinal,
    );
    const attempt = resource?.result?.attempt;
    if (attempt === undefined || artifact === undefined)
      return { read: "NotFound" };
    return contents().read({ partition, execution, attempt, artifact });
  };
}

function nativeOperationalMethods(
  access: ProjectAccess,
  operationalReads?: OperationalReadStore,
  outputContents?: OutputContentPort,
): NativeOperationalMethods {
  const operations = () => {
    if (operationalReads === undefined)
      throw new Error("native web: no operational read store was composed");
    return operationalReads;
  };
  const contents = () => {
    if (outputContents === undefined)
      throw new Error("native web: no output content store was composed");
    return outputContents;
  };
  return {
    operationalStatus: authorizedProjectValue(access, (partition) =>
      operations().status(partition),
    ),
    executions: async (principal, partition, query) =>
      (await access.authorize(principal, partition, "Read")) === undefined
        ? { result: "NotFound" }
        : {
            result: "Authorized",
            value: await operations().executions(
              partition,
              checkedExecutionListQuery(query),
              principal,
            ),
          },
    latestExecutions: async (principal, partition, query) =>
      (await access.authorize(principal, partition, "Read")) === undefined
        ? { result: "NotFound" }
        : {
            result: "Authorized",
            value: await operations().latestExecutions(
              partition,
              checkedLatestExecutionListQuery(query),
              principal,
            ),
          },
    execution: async (principal, partition, execution) =>
      (await access.authorize(principal, partition, "Read")) === undefined
        ? undefined
        : operations().execution(partition, execution, principal),
    executionSummary: async (principal, partition, execution) =>
      (await access.authorize(principal, partition, "Read")) === undefined
        ? undefined
        : operations().executionSummary(partition, execution, principal),
    outputContent: nativeOperationalOutputContent(access, operations, contents),
  };
}

type NativeProjectArtifactMethods = Pick<
  NativeWeb,
  "mayUploadProjectArtifact" | "uploadProjectArtifact" | "projectArtifact"
>;

function nativeProjectArtifactMethods(
  access: ProjectAccess,
  store?: ProjectArtifactPort,
  minting?: ProjectArtifactMinting,
): NativeProjectArtifactMethods {
  const composed = () => {
    if (store === undefined || minting === undefined) {
      throw new Error("native web: no project artifact store was composed");
    }
    return { store, minting };
  };
  return {
    mayUploadProjectArtifact: async (principal, partition) =>
      (await access.authorize(principal, partition, "Mutate")) !== undefined,
    uploadProjectArtifact: (principal, partition, mediaType, content) =>
      authorizedProjectMutation(access, principal, partition, () => {
        const { store: artifacts, minting: mint } = composed();
        return projectArtifactUploaded(
          mint,
          artifacts,
          partition,
          mediaType,
          content,
        );
      }),
    projectArtifact: async (principal, partition, artifact) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { fetched: "NotFound" };
      return projectArtifactFetched(composed().store, partition, artifact);
    },
  };
}

type NativeRunEvidenceMethods = Pick<
  NativeWeb,
  "runTurns" | "runContext" | "runTranscript" | "runConfiguration" | "runError"
>;

async function nativeRunTranscriptBatches(
  contents: RunEvidenceContentPort,
  stored: Awaited<ReturnType<RunEvidenceReadStore["transcript"]>>,
): Promise<RunTranscriptRead> {
  if (stored === undefined) return { read: "NotFound" };
  const batches: RunTranscriptBatch[] = [];
  for (const object of stored.objects) {
    const drawn = await contents.readEvidence(object);
    if (drawn.read === "Unavailable") return drawn;
    const at = {
      batch: object.batch,
      recordedAt: object.recordedAt,
      bytes: object.bytes,
    };
    batches.push(
      drawn.read === "Content"
        ? { ...at, read: "Content", content: drawn.content }
        : { ...at, read: drawn.read === "NotFound" ? "Missing" : "Corrupt" },
    );
  }
  return {
    read: "Page",
    page: {
      batches,
      observedAt: stored.observedAt,
      complete: stored.complete,
      ...(stored.nextAfter === undefined
        ? {}
        : { nextAfter: stored.nextAfter }),
    },
  };
}

function nativeRunEvidenceSeries(
  access: ProjectAccess,
  reads: () => RunEvidenceReadStore,
): Pick<NativeWeb, "runTurns" | "runContext"> {
  return {
    runTurns: authorizedProjectRead(
      access,
      (partition, execution, attempt, query) =>
        reads().turns(
          partition,
          execution,
          attempt,
          checkedRunTurnsQuery(query),
        ),
    ),
    runContext: authorizedProjectRead(
      access,
      (partition, execution, attempt, query) =>
        reads().context(
          partition,
          execution,
          attempt,
          checkedRunContextQuery(query),
        ),
    ),
  };
}

function nativeRunEvidenceMethods(
  access: ProjectAccess,
  evidenceReads?: RunEvidenceReadStore,
  evidenceContents?: RunEvidenceContentPort,
): NativeRunEvidenceMethods {
  const reads = () => {
    if (evidenceReads === undefined)
      throw new Error("native web: no run evidence read store was composed");
    return evidenceReads;
  };
  const contents = () => {
    if (evidenceContents === undefined)
      throw new Error("native web: no run evidence content store was composed");
    return evidenceContents;
  };
  return {
    ...nativeRunEvidenceSeries(access, reads),
    runTranscript: async (principal, partition, execution, attempt, after) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { read: "NotFound" };
      return nativeRunTranscriptBatches(
        contents(),
        await reads().transcript(
          partition,
          execution,
          attempt,
          checkedRunTranscriptAfter(after),
        ),
      );
    },
    runConfiguration: async (principal, partition, execution, attempt) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { read: "NotFound" };
      const stored = await reads().configuration(partition, execution, attempt);
      if (stored === undefined) return { read: "NotFound" };
      if (stored.object.path !== runConfigurationPath())
        throw new Error("native web: a snapshot is stored off its own path");
      const drawn = await contents().readEvidence(stored.object);
      return drawn.read === "Content"
        ? {
            read: "Content",
            digest: stored.object.digest,
            bytes: stored.object.bytes,
            content: drawn.content,
          }
        : drawn;
    },
    runError: async (principal, partition, execution, attempt) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { read: "NotFound" };
      const stored = await reads().error(partition, execution, attempt);
      if (stored === undefined) return { read: "NotFound" };
      if (stored.path !== workerErrorPath)
        throw new Error("native web: an error text is stored off its own path");
      return contents().readEvidence(stored);
    },
  };
}

function nativeActionsReader(
  access: ProjectAccess,
  handoffs: HandoffContentPort | undefined,
) {
  return async <Action extends TicketNativeActionAsked>(
    caller: NativeActionCaller,
    partition: Partition,
    actions: readonly Action[],
  ) =>
    nativeActionsAnswerable(
      access,
      caller,
      partition,
      await evaluationApprovalsChangesRead(handoffs, partition, actions),
    );
}

function nativeTicketMethods(
  access: ProjectAccess,
  reads: NativeReadStore,
  handoffs: HandoffContentPort | undefined,
): Pick<
  NativeWeb,
  | "ticket"
  | "ticketNativeActions"
  | "nativeActions"
  | "ticketNativeActionHistory"
> {
  const actionsRead = nativeActionsReader(access, handoffs);
  return {
    ticket: authorizedProjectRead(access, (partition, ticket) =>
      reads.ticket(partition, ticket),
    ),
    ticketNativeActionHistory: async (principal, partition, ticket, query) =>
      (await access.authorize(principal, partition, "Read")) === undefined
        ? undefined
        : reads.ticketNativeActionHistory(
            partition,
            ticket,
            checkedNativeActionPageQuery(query),
          ),
    ticketNativeActions: async (
      principal,
      partition,
      ticket,
      viaSession,
      viaToken,
    ) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return undefined;
      const actions = await reads.ticketNativeActions(partition, ticket);
      return actions === undefined
        ? undefined
        : actionsRead(
            nativeActionCallerOf(principal, viaSession, viaToken),
            partition,
            actions,
          );
    },
    nativeActions: async (
      principal,
      partition,
      query,
      viaSession,
      viaToken,
    ) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { result: "NotFound" };
      const page = await reads.nativeActions(
        partition,
        checkedNativeActionPageQuery(query),
      );
      return {
        result: "Authorized",
        value: {
          ...page,
          actions: await actionsRead(
            nativeActionCallerOf(principal, viaSession, viaToken),
            partition,
            page.actions,
          ),
        },
      };
    },
  };
}

function nativeSessionStream(
  subject: SessionTranscriptSubject,
): SessionStoreStream | undefined {
  const reference = subject.agentReference;
  return reference !== undefined && isSessionStoreStream(reference)
    ? asSessionStoreStream(reference)
    : undefined;
}

async function nativeSessionHeldWalk(
  rows: SessionStoreRowsRead,
  store: SessionStoreReadPort,
  partition: Partition,
  subject: SessionTranscriptSubject,
  stream: SessionStoreStream,
): Promise<SessionHeldWalk | "Undecided"> {
  const texts: { readonly batch: number; readonly content: string }[] = [];
  let after = 0;
  let batchesRead = 0;
  for (;;) {
    const asks = sessionHeldWalkAsks(batchesRead);
    if (asks === 0) return "Undecided";
    const page = await rows.batches({
      partition,
      session: subject.session,
      stream,
      after,
      limit: asks,
    });
    for (const row of page) {
      const read = await store.readBatch({
        partition,
        session: subject.session,
        stream,
        batch: row.batch,
      });
      if (read.read !== "Content") return "Undecided";
      texts.push({ batch: row.batch, content: read.content });
    }
    batchesRead += page.length;
    const last = page.at(-1)?.batch;
    if (page.length < asks || last === undefined) return sessionHeldWalk(texts);
    after = last;
  }
}

async function nativeSessionTranscriptPage(
  rows: SessionStoreRowsRead,
  store: SessionStoreReadPort,
  partition: Partition,
  subject: SessionTranscriptSubject,
  query: SessionTranscriptQuery,
): Promise<SessionTranscriptRead> {
  const stream = query.stream ?? nativeSessionStream(subject);
  if (stream === undefined) return { read: "NotFound" };
  const page = await rows.batches({
    partition,
    session: subject.session,
    stream,
    after: query.after,
    limit: query.limit,
  });
  const drawn: SessionStoreRead[] = [];
  for (const row of page) {
    const read = await store.readBatch({
      partition,
      session: subject.session,
      stream,
      batch: row.batch,
    });
    if (read.read === "Unavailable") return read;
    drawn.push(read);
  }
  const held = await nativeSessionHeldWalk(
    rows,
    store,
    partition,
    subject,
    stream,
  );
  const last = page.at(-1)?.batch;
  return {
    read: "Page",
    page: sessionTranscriptPage({
      stream,
      drawn,
      ...(held === "Undecided" ? {} : { walk: held }),
      ...(page.length < query.limit || last === undefined
        ? {}
        : { nextAfter: last }),
    }),
  };
}

export interface NativeThreadPorts {
  readonly threads: ThreadStore;
  readonly sessions: ThreadSessionMint;
  readonly seeding: ThreadSeedingRead;
  readonly rows: SessionStoreRowsRead;
  readonly store: SessionStoreReadPort;
  readonly context: SessionContextRead;
  readonly credentialSlot: string;
}

function composedThreadPorts(ports?: NativeThreadPorts): NativeThreadPorts {
  if (ports === undefined)
    throw new Error("native web: no thread ports were composed");
  return ports;
}

function composedSessionRoutes(routes?: SessionRouteReads): SessionRouteReads {
  if (routes === undefined)
    throw new Error("native web: no session route port was composed");
  return routes;
}

async function nativeThreadTurnInput(
  ports: NativeThreadPorts,
  partition: Partition,
  authority: Authority,
  seeded: boolean,
  message: string,
  images: readonly ThreadSeededImage[] | undefined,
  page: ConsolePage | undefined,
): Promise<string | { readonly charsMax: number }> {
  const seeding = seeded
    ? await threadSeeding(ports.seeding, partition, authority)
    : undefined;
  try {
    return threadTurnInput(message, seeding, images, page);
  } catch (failure) {
    if (failure instanceof RangeError)
      return { charsMax: threadTurnInputCharsMax };
    throw failure;
  }
}

async function nativeThreadOwner(
  access: ProjectAccess,
  partition: Partition,
  record: ThreadRecord,
): Promise<string | undefined> {
  return (await access.authorize(record.principal, partition, "Read"))?.subject;
}

async function nativeThreadEntries(
  access: ProjectAccess,
  partition: Partition,
  records: readonly ThreadRecord[],
  reader: Principal,
): Promise<readonly ThreadEntry[]> {
  const owners = await memberAuthorities(
    access,
    partition,
    records.map((record) => record.principal),
    threadsAnsweredMax,
  );
  return records.map((record) =>
    threadEntry(record, reader, owners.get(record.principal)?.subject),
  );
}

function nativeOpenThreadMethod(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
  routes?: SessionRouteReads,
): NativeWeb["openThread"] {
  return async (principal, partition, key) => {
    const authority = await access.authorize(principal, partition, "Mutate");
    if (authority === undefined) return { result: "NotFound" };
    const spend = await sessionSpendRoute(
      access,
      composedSessionRoutes(routes),
      principal,
      partition,
    );
    if (spend.spend !== "Admitted") return { result: spend.spend };
    const ports = composedThreadPorts(threads);
    const texts = await ports.seeding.projectTexts(partition);
    const opened = await ports.threads.open({
      partition,
      principal,
      session: ports.sessions.session(),
      key,
      systemPrompt: threadSystemPrompt({
        partition,
        owner: authority.subject,
        ...(texts.northStar === undefined
          ? {}
          : { northStar: texts.northStar }),
        standingRules: resolvedThreadStandingRules(texts.standingRules),
      }),
      credentialSlot: ports.credentialSlot,
      ...(texts.model === undefined ? {} : { model: texts.model }),
      ...(texts.effort === undefined ? {} : { effort: texts.effort }),
    });
    if (opened.opened === "ThreadLimitReached")
      return { result: opened.opened, threadsMax: opened.threadsMax };
    return {
      result: opened.opened,
      thread: threadEntry(opened.thread, principal, authority.subject),
    };
  };
}

function nativeHostedRunsMethod(
  access: ProjectAccess,
): NativeWeb["hostedRuns"] {
  return async (principal, partition) =>
    (await access.authorize(principal, partition, "Read")) === undefined
      ? { result: "NotFound" }
      : {
          result: "Authorized",
          value: await hostedRunsGranted(access, principal, partition.tenant),
        };
}

function composedThreadArtifactStore(
  store?: ProjectArtifactPort,
): ProjectArtifactPort {
  if (store === undefined)
    throw new Error("native web: no project artifact store was composed");
  return store;
}

function nativeSendThreadMessageMethod(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
  routes?: SessionRouteReads,
  projectArtifacts?: ProjectArtifactPort,
): NativeWeb["sendThreadMessage"] {
  return async (principal, partition, input) => {
    const authority = await access.authorize(principal, partition, "Mutate");
    if (authority === undefined) return { result: "NotFound" };
    const spend = await sessionSpendRoute(
      access,
      composedSessionRoutes(routes),
      principal,
      partition,
    );
    if (spend.spend !== "Admitted") return { result: spend.spend };
    const ports = composedThreadPorts(threads);
    const message = checkedThreadMessage(input.message);
    const named = checkedThreadMessageImages(input.images ?? []);
    const page = checkedThreadMessagePage(input.page);
    const mine = await ports.threads.standing({
      partition,
      session: input.session,
      query: { limit: 1 },
    });
    if (mine === undefined) return { result: "NotFound" };
    if (mine.thread.principal !== principal) return { result: "NotYourThread" };
    if (mine.thread.state === "Closed") return { result: "Closed" };
    const checked: ThreadMessageImagesChecked =
      named.length === 0
        ? { checked: "Images", images: [] }
        : await threadMessageImages(
            composedThreadArtifactStore(projectArtifacts),
            partition,
            named,
          );
    if (checked.checked === "Unknown") return { result: "ImageUnknown" };
    if (checked.checked === "Unavailable")
      return {
        result: "ImagesUnavailable",
        retryAfterSeconds: checked.retryAfterSeconds,
      };
    const turnInput = await nativeThreadTurnInput(
      ports,
      partition,
      authority,
      mine.thread.agentReference === undefined,
      message,
      checked.images.length === 0 ? undefined : checked.images,
      page,
    );
    if (typeof turnInput !== "string")
      return { result: "TooLarge", charsMax: turnInput.charsMax };
    return threadMessageSent(
      await ports.threads.enqueueMessage({
        partition,
        principal,
        session: input.session,
        turn: input.turn,
        input: turnInput,
        route: spend.route,
      }),
      input.turn,
    );
  };
}

function nativeReplyThreadOfferMethod(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
  routes?: SessionRouteReads,
): NativeWeb["replyThreadOffer"] {
  return async (principal, partition, input) => {
    if ((await access.authorize(principal, partition, "Mutate")) === undefined)
      return { result: "NotFound" };
    const spend = await sessionSpendRoute(
      access,
      composedSessionRoutes(routes),
      principal,
      partition,
    );
    if (spend.spend !== "Admitted") return { result: spend.spend };
    const ports = composedThreadPorts(threads);
    const reply = checkedThreadOfferReply(input.reply);
    return threadMessageSent(
      await ports.threads.enqueueOfferReply({
        partition,
        principal,
        session: input.session,
        turn: input.turn,
        input: threadOfferReplyText(reply),
        route: spend.route,
      }),
      input.turn,
    );
  };
}

function nativeStopThreadTurnMethod(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
): NativeWeb["stopThreadTurn"] {
  return async (principal, partition, input) => {
    if ((await access.authorize(principal, partition, "Mutate")) === undefined)
      return { result: "NotFound" };
    return threadTurnStopping(
      await composedThreadPorts(threads).threads.stopTurn({
        partition,
        principal,
        session: input.session,
        turn: input.turn,
      }),
    );
  };
}

function nativeCloseThreadMethod(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
): NativeWeb["closeThread"] {
  return async (principal, partition, session) => {
    if ((await access.authorize(principal, partition, "Mutate")) === undefined)
      return { result: "NotFound" };
    const ports = composedThreadPorts(threads);
    const closed = await ports.threads.close({ partition, session });
    if (closed.closed === "NoThread") return { result: "NotFound" };
    return {
      result: closed.closed,
      thread: threadEntry(
        closed.thread,
        principal,
        await nativeThreadOwner(access, partition, closed.thread),
      ),
    };
  };
}

async function nativeOwnedThread(
  access: ProjectAccess,
  threads: NativeThreadPorts | undefined,
  principal: Principal,
  partition: Partition,
  session: SessionId,
): Promise<
  | {
      readonly owned: true;
      readonly ports: NativeThreadPorts;
      readonly authority: Authority;
    }
  | { readonly owned: false; readonly result: "NotFound" | "NotYourThread" }
> {
  const authority = await access.authorize(principal, partition, "Mutate");
  if (authority === undefined) return { owned: false, result: "NotFound" };
  const ports = composedThreadPorts(threads);
  const mine = await ports.threads.standing({
    partition,
    session,
    query: { limit: 1 },
  });
  if (mine === undefined) return { owned: false, result: "NotFound" };
  if (mine.thread.principal !== principal)
    return { owned: false, result: "NotYourThread" };
  return { owned: true, ports, authority };
}

function nativeThreadViewMethods(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
): Pick<NativeWeb, "renameThread" | "hideThread"> {
  return {
    renameThread: async (principal, partition, input) => {
      const owned = await nativeOwnedThread(
        access,
        threads,
        principal,
        partition,
        input.session,
      );
      if (!owned.owned) return { result: owned.result };
      const renamed = await owned.ports.threads.rename({
        partition,
        session: input.session,
        title: input.title,
      });
      if (renamed.renamed === "NoThread") return { result: "NotFound" };
      return {
        result: renamed.renamed,
        thread: threadEntry(renamed.thread, principal, owned.authority.subject),
      };
    },
    hideThread: async (principal, partition, input) => {
      const owned = await nativeOwnedThread(
        access,
        threads,
        principal,
        partition,
        input.session,
      );
      if (!owned.owned) return { result: owned.result };
      const hidden = await owned.ports.threads.hide({
        partition,
        session: input.session,
        hidden: input.hidden,
      });
      if (hidden.hidden === "NoThread") return { result: "NotFound" };
      return {
        result: hidden.hidden,
        thread: threadEntry(hidden.thread, principal, owned.authority.subject),
      };
    },
  };
}

async function nativeThreadSessionRead(
  access: ProjectAccess,
  threads: NativeThreadPorts | undefined,
  principal: Principal,
  partition: Partition,
  session: SessionId,
): Promise<
  | {
      readonly ports: NativeThreadPorts;
      readonly thread: SessionTranscriptSubject;
    }
  | undefined
> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return undefined;
  const ports = composedThreadPorts(threads);
  const found = await ports.threads.standing({
    partition,
    session,
    query: { limit: 1 },
  });
  return found === undefined ? undefined : { ports, thread: found.thread };
}

function nativeThreadReadMethods(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
): Pick<NativeWeb, "threads" | "thread"> {
  return {
    threads: async (principal, partition) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { result: "NotFound" };
      const ports = composedThreadPorts(threads);
      const found = await ports.threads.threads(
        partition,
        principal,
        checkedThreadsLimit(threadsAnsweredMax),
      );
      return {
        result: "Found",
        threads: await nativeThreadEntries(access, partition, found, principal),
      };
    },
    thread: async (principal, partition, session, query) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { result: "NotFound" };
      const ports = composedThreadPorts(threads);
      const found = await ports.threads.standing({
        partition,
        session,
        query: checkedThreadMailboxQuery(query),
      });
      if (found === undefined) return { result: "NotFound" };
      return {
        result: "Found",
        thread: threadEntry(
          found.thread,
          principal,
          await nativeThreadOwner(access, partition, found.thread),
        ),
        turns: found.turns,
        ...(found.nextBefore === undefined
          ? {}
          : { nextBefore: found.nextBefore }),
        streams: found.streams,
        jobsStanding: found.jobsStanding,
        ...(found.chatHostCapabilities === undefined
          ? {}
          : { chatHostCapabilities: found.chatHostCapabilities }),
      };
    },
  };
}

function nativeThreadSessionMethods(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
): Pick<NativeWeb, "threadTranscript" | "threadContext"> {
  return {
    threadTranscript: async (principal, partition, session, query) => {
      const found = await nativeThreadSessionRead(
        access,
        threads,
        principal,
        partition,
        session,
      );
      if (found === undefined) return { read: "NotFound" };
      return nativeSessionTranscriptPage(
        found.ports.rows,
        found.ports.store,
        partition,
        found.thread,
        checkedSessionTranscriptQuery(query),
      );
    },
    threadContext: async (principal, partition, session, query) => {
      const found = await nativeThreadSessionRead(
        access,
        threads,
        principal,
        partition,
        session,
      );
      if (found === undefined) return { read: "NotFound" };
      return {
        read: "Page",
        page: await sessionContextPage(
          found.ports.context,
          partition,
          found.thread.session,
          query,
        ),
      };
    },
  };
}

export function nativeThreadMethods(
  access: ProjectAccess,
  threads?: NativeThreadPorts,
  routes?: SessionRouteReads,
  projectArtifacts?: ProjectArtifactPort,
): Pick<
  NativeWeb,
  | "threads"
  | "thread"
  | "threadTranscript"
  | "threadContext"
  | "openThread"
  | "sendThreadMessage"
  | "replyThreadOffer"
  | "stopThreadTurn"
  | "closeThread"
  | "renameThread"
  | "hideThread"
> {
  return {
    ...nativeThreadReadMethods(access, threads),
    ...nativeThreadSessionMethods(access, threads),
    ...nativeThreadViewMethods(access, threads),
    openThread: nativeOpenThreadMethod(access, threads, routes),
    sendThreadMessage: nativeSendThreadMessageMethod(
      access,
      threads,
      routes,
      projectArtifacts,
    ),
    replyThreadOffer: nativeReplyThreadOfferMethod(access, threads, routes),
    stopThreadTurn: nativeStopThreadTurnMethod(access, threads),
    closeThread: nativeCloseThreadMethod(access, threads),
  };
}

export async function ticketsWithLatestExecutions(
  operationalReads:
    Pick<OperationalReadStore, "ticketLatestExecutions"> | undefined,
  partition: Partition,
  tickets: readonly TicketResource[],
  reader: Principal,
): Promise<readonly TicketResource[]> {
  if (tickets.length === 0) return tickets;
  if (operationalReads === undefined)
    throw new Error("native web: no operational read store was composed");
  const latest = new Map<TicketId, TicketLatestExecution>();
  for (const summary of await operationalReads.ticketLatestExecutions(
    partition,
    tickets.map((ticket) => ticket.ticket),
    reader,
  )) {
    if (latest.has(summary.ticket))
      throw new Error("native web: a ticket has two latest executions");
    latest.set(summary.ticket, ticketLatestExecution(summary));
  }
  return tickets.map((ticket) => {
    const execution = latest.get(ticket.ticket);
    return execution === undefined
      ? ticket
      : { ...ticket, latestExecution: execution };
  });
}

function nativeProjectionMethods(
  access: ProjectAccess,
  reads: NativeReadStore,
  operationalReads?: OperationalReadStore,
  handoffs?: HandoffContentPort,
): Pick<
  NativeWeb,
  | "operation"
  | "project"
  | "ticket"
  | "ticketNativeActions"
  | "nativeActions"
  | "ticketNativeActionHistory"
> {
  return {
    operation: authorizedProjectRead(access, (partition, operation) =>
      reads.operation(partition, operation),
    ),
    project: async (principal, partition, query) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { result: "NotFound" };
      const read = await reads.project(
        partition,
        checkedProjectReadQuery(query),
      );
      return read.result === "Found"
        ? {
            ...read,
            project: {
              ...read.project,
              tickets: await ticketsWithLatestExecutions(
                operationalReads,
                partition,
                read.project.tickets,
                principal,
              ),
            },
          }
        : read;
    },
    ...nativeTicketMethods(access, reads, handoffs),
  };
}

function nativeCancelMethod(
  access: ProjectAccess,
  reads: NativeReadStore,
  inbox: OperationInbox,
): NativeWeb["cancel"] {
  return async (principal, partition, operation) => {
    const authority = await access.authorize(principal, partition, "Mutate");
    if (authority === undefined) return { result: "NotFound" };
    const resource = await reads.operation(partition, operation);
    if (resource === undefined) return { result: "NotFound" };
    return {
      result: "Found",
      cancellation: await inbox.cancel({ partition, operation, authority }),
    };
  };
}

function nativeDeskMethods(
  access: ProjectAccess,
  reads: NativeReadStore,
  inbox: OperationInbox,
  backlog: ExecutionBacklogGuard,
  authoring: AuthoringStore,
  desk: {
    readonly operationalReads: OperationalReadStore | undefined;
    readonly handoffs: HandoffContentPort | undefined;
  },
): Pick<NativeWeb, "submit" | "cancel"> &
  ReturnType<typeof nativeProjectionMethods> {
  return {
    submit: nativeSubmitMethod(access, inbox, backlog, authoring, {
      reads,
      handoffs: desk.handoffs,
    }),
    ...nativeProjectionMethods(
      access,
      reads,
      desk.operationalReads,
      desk.handoffs,
    ),
    cancel: nativeCancelMethod(access, reads, inbox),
  };
}

export function nativeWeb(
  access: ProjectAccess,
  reads: NativeReadStore,
  inbox: OperationInbox,
  authoring: AuthoringStore,
  notifications: NotificationStore,
  backlog: ExecutionBacklogGuard,
  dispatchViews?: DispatchViewStore,
  inventory?: ProjectInventory,
  operationalReads?: OperationalReadStore,
  outputContents?: OutputContentPort,
  repositoryConfigurationImports?: NativeRepositoryConfigurationImportPorts,
  runEvidenceReads?: RunEvidenceReadStore,
  runEvidenceContents?: RunEvidenceContentPort,
  threads?: NativeThreadPorts,
  sessionRoutes?: SessionRouteReads,
  projectArtifacts?: ProjectArtifactPort,
  projectArtifactMinting?: ProjectArtifactMinting,
  epics?: EpicStore,
  handoffs?: HandoffContentPort,
): NativeWeb {
  return {
    ...nativeEpicMethods(access, epics),
    ...nativeRunEvidenceMethods(access, runEvidenceReads, runEvidenceContents),
    ...nativeThreadMethods(access, threads, sessionRoutes, projectArtifacts),
    hostedRuns: nativeHostedRunsMethod(access),
    abilities: (principal, partition, viaToken) =>
      projectAbilities(access, principal, partition, viaToken),
    importRepositoryConfigurations: nativeRepositoryConfigurationImportMethod(
      access,
      repositoryConfigurationImports,
    ),
    repositoryConfigurationHead: nativeRepositoryConfigurationHeadMethod(
      access,
      repositoryConfigurationImports,
    ),
    ...nativeConfigurationMethods(access, authoring),
    ...nativeDraftInitializationMethod(access, authoring),
    ...nativeAuthoringMethods(access, authoring, projectArtifacts),
    ...nativeOperationalMethods(access, operationalReads, outputContents),
    ...nativeProjectArtifactMethods(
      access,
      projectArtifacts,
      projectArtifactMinting,
    ),
    ...nativeDeskMethods(access, reads, inbox, backlog, authoring, {
      operationalReads,
      handoffs,
    }),
    notifications: authorizedProjectValue(access, (partition, cursor) =>
      notifications.read(partition, checkedNotificationCursor(cursor)),
    ),
    dispatchView: nativeDispatchViewMethod(access, dispatchViews),
    projectInventory: async (principal, after, limit) => {
      if (inventory === undefined)
        throw new Error("native web: no project inventory was composed");
      return inventory.projects(principal, after, checkedInventoryLimit(limit));
    },
  };
}

function nativeDispatchViewMethod(
  access: ProjectAccess,
  views?: DispatchViewStore,
): NativeWeb["dispatchView"] {
  return authorizedProjectValue(access, (partition, query) => {
    if (views === undefined)
      throw new Error("native web: no dispatch-view store was composed");
    return views.read(partition, checkedDispatchViewQuery(query));
  });
}
