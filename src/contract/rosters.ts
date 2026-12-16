import { workerImageFaults } from "./workerEnvironment.ts";

export const phaseRoster = [
  "Pending",
  "Work",
  "Evaluation",
  "Finalization",
  "Done",
  "Escalated",
  "Revoked",
] as const;
export type TicketPhase = (typeof phaseRoster)[number];

export const escalationKinds = [
  "WorkFailureEscalated",
  "WorkExecutionUnavailableEscalated",
  "EvaluationFailureEscalated",
  "EvaluationBlockedEscalated",
  "FinalizationUnavailableEscalated",
] as const;
export type EscalationKind = (typeof escalationKinds)[number];

export const blockedReasons = [
  "ExecutionPolicyDenied",
  "TicketConfigIncompatible",
  "ExecutionProfileUnavailable",
  "RuntimeVersionUnsupported",
  "RequiredCapabilityUnavailable",
  "RequiredMemoryUnavailable",
  "EvaluatedTreeNotExpected",
] as const;
export type BlockedReason = (typeof blockedReasons)[number];

export const finalizationUnavailableKinds = [
  "RepositoryUnbound",
  "TargetUnreadable",
  "ProposalBaseUnreadable",
  "ProposalBaseIsHead",
  "ProposalDenied",
  "ReconciliationUnreadable",
  "ProposalEvidenceUnstorable",
  "ProposalAbsent",
  "ProposalUnaddressed",
  "ProposalUnavailable",
  "PreparationRestartsExhausted",
  "ProposalCreationsExhausted",
  "ProposalMergesExhausted",
  "PromotionDeclined",
  "PromotionWorkflowsRefused",
  "ProposalQueueChecksFailed",
  "ProposalQueueTimedOut",
  "ProposalDequeued",
  "RecheckReworksExhausted",
  "TargetPathsRefused",
] as const;
export type FinalizationUnavailableKind =
  (typeof finalizationUnavailableKinds)[number];

export const gitEvidences = [
  "RemoteUnreachable",
  "RemoteDenied",
  "RefUnreadable",
  "ObjectMissing",
  "IntegrationFailed",
  "PromotionTimedOut",
  "RemoteDeclined",
  "WorkflowsRefused",
] as const;
export type GitEvidenceLabel = (typeof gitEvidences)[number];

export const resumePoints = [
  "ResumeWork",
  "ResumeRework",
  "ResumeEvaluation",
  "ResumeFinalization",
] as const;
export type ResumePoint = (typeof resumePoints)[number];

export const executionStatuses = [
  "Queued",
  "Admitted",
  "Launching",
  "Running",
  "Terminal",
  "Cancelled",
  "Awaiting",
] as const;
export type ExecutionStatus = (typeof executionStatuses)[number];

export const executionOutcomes = [
  "Passed",
  "Failed",
  "Blocked",
  "ProcessFailed",
] as const;
export type ExecutionOutcome = (typeof executionOutcomes)[number];

export const executionTaskKinds = ["Work", "Evaluation"] as const;
export type ExecutionTaskKind = (typeof executionTaskKinds)[number];

export const workloadRunners = ["Agent", "Commands", "Approval"] as const;
export type WorkloadRunner = (typeof workloadRunners)[number];

export const approvalRoles = ["Developer", "Admin"] as const;
export type ApprovalRole = (typeof approvalRoles)[number];

export const evaluationApprovalShownAbsences = [
  "EvaluatorNotRun",
  "EvaluatorNotPassed",
  "DocumentNotHandedBack",
] as const;
export type EvaluationApprovalShownAbsence =
  (typeof evaluationApprovalShownAbsences)[number];

export const changeSummaryEffects = [
  "Create",
  "Update",
  "Delete",
  "Replace",
] as const;
export type ChangeSummaryEffect = (typeof changeSummaryEffects)[number];

export const changeSummaryRules = [
  "BytesOverBound",
  "NotJson",
  "KeyUnknown",
  "VersionUnknown",
  "ShapeInvalid",
  "ChangesOverBound",
  "SubjectInvalid",
  "EffectUnknown",
  "ChangeRepeated",
] as const;
export type ChangeSummaryRule = (typeof changeSummaryRules)[number];

export const evaluationApprovalChangesUnreadables = [
  ...changeSummaryRules,
  "ContentUnverified",
] as const;
export type EvaluationApprovalChangesUnreadable =
  (typeof evaluationApprovalChangesUnreadables)[number];

export const evaluationApprovalWorkloadRuleReasons = [
  "NoDestructiveRule",
  "SummaryNotDestructive",
] as const;
export type EvaluationApprovalWorkloadRuleReason =
  (typeof evaluationApprovalWorkloadRuleReasons)[number];

export const evaluationApprovalDestructiveRuleReasons = [
  "SummaryDestructive",
  "SummaryAbsent",
  "SummaryUnreadable",
] as const;
export type EvaluationApprovalDestructiveRuleReason =
  (typeof evaluationApprovalDestructiveRuleReasons)[number];

export const actionApprovalExclusions = [
  "AncestryUnknown",
  "SummaryUnavailable",
  "SummaryUnreadable",
  "ApprovalUntied",
] as const;
export type ActionApprovalExclusion = (typeof actionApprovalExclusions)[number];

export const briefingCarriers = ["Agent", "Commands"] as const;
export type BriefingCarrier = (typeof briefingCarriers)[number];

export const operatingSystems = ["Linux", "MacOS"] as const;
export type OperatingSystem = (typeof operatingSystems)[number];

export const architectures = ["Amd64", "Arm64"] as const;
export type Architecture = (typeof architectures)[number];

export const requirementSources = [
  "TaskKindDefault",
  "TicketDefault",
  "PlatformDefault",
] as const;
export type RequirementSource = (typeof requirementSources)[number];

export const attemptStates = [
  "Placing",
  "Running",
  "Reported",
  "Lost",
  "Withdrawn",
  "Superseded",
  "Carried",
] as const;
export type AttemptState = (typeof attemptStates)[number];

export const attemptEvidences = [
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
] as const;
export type AttemptEvidence = (typeof attemptEvidences)[number];

export const runStepEvidences = [
  "RunCloneFailed",
  "RunSetupFailed",
  "RunCommitFailed",
  "RunPushFailed",
  "RunTimedOut",
  "RunDiskLow",
  "RunCredentialAbsent",
] as const;
export type RunStepEvidence = (typeof runStepEvidences)[number];

export const runEndedEvidences = [
  "RunFailed",
  "RunRateLimited",
  "RunCreditsExhausted",
  "RunTurnsExhausted",
  "RunUploadRefused",
  ...runStepEvidences,
] as const;
export type RunEndedEvidence = (typeof runEndedEvidences)[number];

export const workerHeldCredentialAbsences = [
  "NotGranted",
  "NotHeld",
  "NotEnabled",
  "IssuerRefused",
  "WorkerTooOld",
] as const;

export const runUsageWindows = ["five_hour", "seven_day"] as const;
export type RunUsageWindow = (typeof runUsageWindows)[number];

export const runContextCauses = ["Start", "Compaction", "End"] as const;
export type RunContextCause = (typeof runContextCauses)[number];

export const sessionContextCauses = [
  "Compaction",
  "End",
] as const satisfies readonly RunContextCause[];
export type SessionContextCause = (typeof sessionContextCauses)[number];

export const runCompactionTriggers = ["Auto", "Manual"] as const;
export type RunCompactionTrigger = (typeof runCompactionTriggers)[number];

export const runContextCategoryKinds = [
  "Used",
  "Free",
  "Buffer",
  "Deferred",
] as const;
export type RunContextCategoryKind = (typeof runContextCategoryKinds)[number];

export const accountAgents = ["Claude", "Codex"] as const;
export type AccountAgent = (typeof accountAgents)[number];

export const agentPauseReasons = [...runUsageWindows, "limit", "off"] as const;
export type AgentPauseReason = (typeof agentPauseReasons)[number];

export const runCostBases = ["List"] as const;
export type RunCostBasis = (typeof runCostBases)[number];

export const artifactRoles = ["Handoff", "Diagnostic"] as const;
export type ArtifactRole = (typeof artifactRoles)[number];

export const outputRenderers = [
  "UnifiedDiff",
  "Markdown",
  "Json",
  "Text",
  "Image",
] as const;
export type OutputRenderer = (typeof outputRenderers)[number];

export const outputContentEncodings = ["Utf8", "Base64"] as const;
export type OutputContentEncoding = (typeof outputContentEncodings)[number];

export const resultVerdicts = ["Pass", "Fail"] as const;
export type ResultVerdict = (typeof resultVerdicts)[number];

export const operationStates = [
  "Pending",
  "Succeeded",
  "Refused",
  "Answered",
  "Cancelled",
] as const;
export type OperationState = (typeof operationStates)[number];

export const operationTicketRefusalCodes = [
  "TicketAlreadyExists",
  "DependenciesNotFound",
  "DependenciesRevoked",
  "DependencyCycle",
  "SelfDependency",
  "TicketNotFound",
  "TicketNotPending",
  "TicketIdentityMismatch",
  "TicketRevisionStale",
  "DependenciesIncomplete",
  "TicketNotRevocable",
  "TicketNotResumable",
  "TaskNotCurrent",
  "FinalizationNotCurrent",
  "EvaluationNotCurrent",
] as const;
export type OperationTicketRefusalCode =
  (typeof operationTicketRefusalCodes)[number];

export const operationBoundaryRefusalCodes = [
  "AuthoringChanged",
  "ConfigurationInvalid",
  "TicketChanged",
  "SelectionChanged",
  "ExecutionSourceUnreadable",
  "ExecutionSourceDenied",
  "BriefNamesNoRepository",
  "BriefChecksUncommanded",
  "ConfigurationFromAnotherRepository",
  "SelectionUnknown",
  "SelectionUnsupported",
  "ProgramExceedsPlan",
  "ProgramSkipsBriefChecks",
  "ProgramStageOutOfPosition",
  "OverridesUnsupported",
  "OverridesUnknown",
  "TicketCapacityReached",
  "FinalizationRequestClosed",
  "OverridesMoveDefinition",
  "ApprovalAsWork",
  "OverridesChangeApprovalRunner",
  "OverridesReachConnectorWorkload",
  "BriefChecksReachConnectorWorkload",
  "ApprovalNotRunnable",
  "ApprovalNotAnswerable",
] as const;
export type OperationBoundaryRefusalCode =
  (typeof operationBoundaryRefusalCodes)[number];

export const releasePairingFaults = [
  "BriefChecksUncommanded",
  "BriefNamesNoRepository",
  "ConfigurationFromAnotherRepository",
  "SelectionUnknown",
  "SelectionUnsupported",
  "ProgramExceedsPlan",
  "ProgramSkipsBriefChecks",
  "ProgramStageOutOfPosition",
  "OverridesUnsupported",
  "OverridesUnknown",
  "ApprovalAsWork",
  "OverridesChangeApprovalRunner",
  "OverridesReachConnectorWorkload",
  "BriefChecksReachConnectorWorkload",
] as const satisfies readonly OperationBoundaryRefusalCode[];
export type ReleasePairingFault = (typeof releasePairingFaults)[number];

export const draftReleaseRefusalCodes = [
  "ConfigurationInvalid",
  ...releasePairingFaults,
] as const satisfies readonly OperationBoundaryRefusalCode[];
export type DraftReleaseRefusalCode = (typeof draftReleaseRefusalCodes)[number];

export const operationRefusalCodes = [
  ...operationTicketRefusalCodes,
  ...operationBoundaryRefusalCodes,
] as const;
export type OperationRefusalCode = (typeof operationRefusalCodes)[number];

export const notificationKinds = [
  "Operation",
  "Ticket",
  "Draft",
  "Configuration",
  "Project",
] as const;
export type NotificationKind = (typeof notificationKinds)[number];

export const notificationResults = ["Events", "Reset"] as const;
export type NotificationResult = (typeof notificationResults)[number];

export const dispatchViewResults = ["Page", "Reset"] as const;
export type DispatchViewResult = (typeof dispatchViewResults)[number];

export const schedulerFreshnesses = ["Unknown"] as const;

export const forgeCredentialPermissions = ["read", "write", "propose"] as const;
export type ForgeCredentialPermission =
  (typeof forgeCredentialPermissions)[number];

export const forgeIds = ["github"] as const;
export type ForgeIdentity = (typeof forgeIds)[number];

export const forgeApps = ["portal", "worker"] as const;
export type ForgeAppName = (typeof forgeApps)[number];

export const forgeAccountKinds = ["User", "Organization"] as const;
export type ForgeAccountKindName = (typeof forgeAccountKinds)[number];

export const forgeAccountProofs = [
  "Proven",
  "NotOwner",
  "Unavailable",
] as const;
export type ForgeAccountProofName = (typeof forgeAccountProofs)[number];

export const forgeAppClaims = [
  "Claimed",
  "AlreadyClaimed",
  "Missing",
  "Unavailable",
] as const;
export type ForgeAppClaimName = (typeof forgeAppClaims)[number];

export const forgeInstallationPermissions = ["Current", "Behind"] as const;
export type ForgeInstallationPermissionsName =
  (typeof forgeInstallationPermissions)[number];

export const forgeRepositorySelections = ["All", "Selected"] as const;
export type ForgeRepositorySelectionName =
  (typeof forgeRepositorySelections)[number];

export const projectRepositoryConfigurationDeferrals = [
  "NotConfigured",
  "NoBootstrapImage",
  "DefaultBranchAbsent",
  "DefaultBranchUnavailable",
  "RepositoryAbsent",
  "SnapshotAbsent",
  "SnapshotUnavailable",
  "SnapshotRefused",
  "DeclarationsRefused",
  "IdentityConflict",
  "BootstrapDiffers",
  "StaleBinding",
  "NotFound",
  "ParentNotFound",
  "StepFailed",
] as const;
export type ProjectRepositoryConfigurationDeferralName =
  (typeof projectRepositoryConfigurationDeferrals)[number];

export const repositoryConfigurationImportResults = [
  "Imported",
  "SnapshotAbsent",
  "Unavailable",
  "SnapshotRefused",
  "DeclarationsRefused",
  "IdentityConflict",
  "StaleBinding",
] as const;
export type RepositoryConfigurationImportResultName =
  (typeof repositoryConfigurationImportResults)[number];

export const repositoryConfigurationImportAbsences = [
  "Commit",
  "ConfigurationDirectory",
] as const;
export type RepositoryConfigurationImportAbsenceName =
  (typeof repositoryConfigurationImportAbsences)[number];

export type SchedulerFreshness = (typeof schedulerFreshnesses)[number];

export const draftStates = ["Draft", "Released", "Deleted"] as const;
export type DraftState = (typeof draftStates)[number];

export const draftLandingSources = [
  "Brief",
  "Finalizer",
  "Repository",
  "Default",
] as const;
export type DraftLandingSource = (typeof draftLandingSources)[number];

export const briefFinalizationKinds = [
  "GitMerge",
  "PullRequest",
  "None",
] as const;
export type BriefFinalizationKind = (typeof briefFinalizationKinds)[number];

export const briefGitMergeModes = ["Push", "PullRequestMerge"] as const;
export type BriefGitMergeMode = (typeof briefGitMergeModes)[number];

export const briefGitMergePolicies = [
  "Direct",
  "Serialized",
  "Stacked",
] as const;
export type BriefGitMergePolicy = (typeof briefGitMergePolicies)[number];

export const briefFinalizationModes = [
  "Push",
  "PullRequest",
  "PullRequestMerge",
  "None",
] as const;
export type BriefFinalizationMode = (typeof briefFinalizationModes)[number];

export const ticketLandingStates = [
  "Running",
  "Held",
  "AwaitingMerge",
  "Failed",
  "Unavailable",
  "Landed",
  "Proposed",
  "Invalidated",
] as const;
export type TicketLandingState = (typeof ticketLandingStates)[number];

export const finalizationAttemptOutcomes = [
  "Prepared",
  "Failed",
  "Landed",
] as const;

export const finalizationFailureKinds = [
  "MergeConflict",
  "PreparationFailed",
  "QueueChecksFailed",
  "RecheckRequired",
  "Restack",
] as const;

export const finalizationRecheckReasons = [
  "TargetMoved",
  "StackTreeDiffers",
  "MergedTreeDiffers",
] as const;

export const evaluationUnstackedReasons = [
  "Unchosen",
  "Conflicted",
  "Unpublished",
] as const;

export const changeProposalCreations = [
  "Created",
  "AlreadyExists",
  "Contradictory",
  "Unstorable",
  "Adopted",
] as const;

export const changeProposalMerges = [
  "Merged",
  "HeadMoved",
  "NotMergeable",
] as const;

export const changeProposalMergeOutcomes = [
  "Merged",
  "NotMergeable",
  "HeadMoved",
  "Denied",
  "Unavailable",
  "Ambiguous",
] as const;

export const changeProposalMergeReasons = ["Conflict"] as const;

export const changeProposalStatuses = [
  "Open",
  "Closed",
  "Merged",
  "Superseded",
] as const;

export const changeProposalMergeWaits = [
  "Blocked",
  "HeadMoved",
  "Queued",
] as const;

export const changeProposalMergeabilities = [
  "Mergeable",
  "Conflicting",
  "Blocked",
  "Behind",
  "Unknown",
] as const;

export function briefFinalizationProposes(mode: string | undefined): boolean {
  return mode === "PullRequest" || mode === "PullRequestMerge";
}

export function briefFinalizationModeOf(
  finalization:
    | { readonly kind: "GitMerge"; readonly mode: BriefGitMergeMode }
    | { readonly kind: "PullRequest" }
    | { readonly kind: "None" },
): BriefFinalizationMode {
  switch (finalization.kind) {
    case "GitMerge":
      return finalization.mode;
    case "PullRequest":
    case "None":
      return finalization.kind;
  }
}

export const configurationReadinesses = ["Ready", "Incomplete"] as const;
export type ConfigurationReadiness = (typeof configurationReadinesses)[number];

export const configurationProvenanceSources = [
  "Authored",
  "Repository",
] as const;
export type ConfigurationProvenanceSource =
  (typeof configurationProvenanceSources)[number];

export const repositoryConfigurationFaults = [
  "TooManyDeclarations",
  "PathInvalid",
  "SymlinkRefused",
  "ContentTooLarge",
  "DocumentUnreadable",
  "EnvelopeInvalid",
  "NameInvalid",
  "ConfigurationInvalid",
  "ConfigurationTooLong",
  "DuplicateName",
  "DuplicatePath",
  "ReferenceAbsent",
  "TooManyReferences",
  "ApprovalOutsidePlan",
] as const;
export type RepositoryConfigurationFault =
  (typeof repositoryConfigurationFaults)[number];

export const nativeActionKinds = [
  "TicketEscalation",
  "EvaluationApproval",
] as const;
export type NativeActionKind = (typeof nativeActionKinds)[number];

export const nativeActionKindResolutions = {
  TicketEscalation: ["Resume", "Revoke"],
  EvaluationApproval: ["Approve", "Reject"],
} as const;

export const nativeActionStates = ["Open", "Resolved", "Withdrawn"] as const;
export type NativeActionState = (typeof nativeActionStates)[number];

export const nativeActionResolutions = [
  "Resume",
  "Revoke",
  "Approve",
  "Reject",
] as const;
export type NativeActionResolution = (typeof nativeActionResolutions)[number];

export const sessionKinds = ["Thread"] as const;
export type SessionKind = (typeof sessionKinds)[number];

export const sessionCapabilities = [
  "RepositoryRead",
  "RepositoryWrite",
  "RunCommands",
  "ProjectRead",
  "DraftAuthor",
  "DraftOriginate",
  "TicketDispatch",
  "MemberRead",
  "ThreadOffer",
] as const;
export type SessionCapability = (typeof sessionCapabilities)[number];

export const sessionCapabilitiesRetired = ["LeadDecision"] as const;
export type SessionCapabilityRetired =
  (typeof sessionCapabilitiesRetired)[number];

export const personalAgentCapabilities = [
  "ProjectSettings",
  "AgentAccounts",
  "ProposalMerge",
  "ProjectConnectors",
] as const;
export type PersonalAgentCapability =
  (typeof personalAgentCapabilities)[number];

export type ToolCapability = SessionCapability | PersonalAgentCapability;

export const claudeCredentialMountKinds = ["Subscription", "ApiKey"] as const;
export type ClaudeCredentialMountKind =
  (typeof claudeCredentialMountKinds)[number];

export const sessionScopes = ["Project", "Member"] as const;
export type SessionScope = (typeof sessionScopes)[number];

export const projectLifecycles = [
  "Active",
  "Suspended",
  "IntegrityBlocked",
  "Deleting",
  "Retention",
] as const;
export type ProjectLifecycle = (typeof projectLifecycles)[number];

export const sessionStates = ["Open", "Closed"] as const;
export type SessionState = (typeof sessionStates)[number];

export const threadStandings = ["Open", "Closed", "Orphaned"] as const;
export type ThreadStanding = (typeof threadStandings)[number];

export const threadMessageRefusalCodes = [
  "NotYourThread",
  "ThreadClosed",
  "ThreadBacklogged",
  "ThreadTurnTooLarge",
  "ThreadImageUnknown",
] as const;
export type ThreadMessageRefusalCode =
  (typeof threadMessageRefusalCodes)[number];

export const threadLimitReachedCode = "ThreadLimitReached";

export const placementRoutes = ["InCluster", "Pool"] as const;
export type PlacementRoute = (typeof placementRoutes)[number];
export const placementRouteSources = [
  "Override",
  "Project",
  "Default",
] as const;
export type PlacementRouteSource = (typeof placementRouteSources)[number];

export const leadOfferings = ["Own", "Subsidized"] as const;
export type LeadOffering = (typeof leadOfferings)[number];

export const sessionRunnerStandings = [
  "Unregistered",
  "Offline",
  "Live",
] as const;
export type SessionRunnerStanding = (typeof sessionRunnerStandings)[number];

export const personalRunnerWaits = ["Live", "Offline", "Unable"] as const;
export type PersonalRunnerWait = (typeof personalRunnerWaits)[number];

export const personalRunnerPriorities = ["High", "Normal", "Low"] as const;
export type PersonalRunnerPriority = (typeof personalRunnerPriorities)[number];

export const hostedRunsNotGrantedCode = "HostedRunsNotGranted";

export const programSkipsPlannedEvaluationsCode =
  "ProgramSkipsPlannedEvaluations";

export const agreementRequiredCode = "AgreementRequired";

export const nativeActionAnswerRefusalCodes = [
  "ApproverNotAPerson",
  "NotAnApprover",
  "ShownDocumentUnavailable",
  "ChangesUnclassified",
  "FeedbackNotAsked",
  "RejectionWithoutFeedback",
] as const;
export type NativeActionAnswerRefusalCode =
  (typeof nativeActionAnswerRefusalCodes)[number];

export const ticketTakeOutcomes = [
  "Taken",
  "Returned",
  "AlreadyOwner",
] as const;
export type TicketTakeOutcomeKind = (typeof ticketTakeOutcomes)[number];

export const ticketTakeRefusalCodes = [
  "TakerNotAPerson",
  "Unreleased",
  "TicketDone",
  "TicketRevoked",
  "NotTaker",
] as const;
export type TicketTakeRefusalCode = (typeof ticketTakeRefusalCodes)[number];

export const proposalMergeForbiddenCode = "ProposalMergeForbidden";

export const proposalMergeRefusedCode = "ProposalMergeRefused";

export const proposalMergeRefusals = [
  "Closed",
  "Conflicting",
  "Blocked",
  "Behind",
  "HeadMoved",
  "NotMergeable",
  "AppDenied",
] as const;
export type ProposalMergeRefusal = (typeof proposalMergeRefusals)[number];

export const artifactUnavailableCode = "ArtifactUnavailable";

export const projectArtifactUploadRefusalCodes = [
  "ArtifactTooLarge",
  "UnsupportedMediaType",
] as const;
export type ProjectArtifactUploadRefusalCode =
  (typeof projectArtifactUploadRefusalCodes)[number];

export const projectImageRefusalCodes = [
  "ImageNotFound",
  "ImageTypeNotAdmitted",
  "ImageTooLarge",
] as const;
export type ProjectImageRefusalCode = (typeof projectImageRefusalCodes)[number];

export const noRunnerCode = "NoRunner";

export const sessionTurnInputKinds = [
  "UserMessage",
  "Wake",
  "OfferReply",
] as const;
export type SessionTurnInputKind = (typeof sessionTurnInputKinds)[number];

export const sessionTurnStates = [
  "Queued",
  "Claimed",
  "Answered",
  "Failed",
  "Abandoned",
] as const;
export type SessionTurnState = (typeof sessionTurnStates)[number];

export const sessionContainerEnds = ["Succeeded", "Failed"] as const;
export type SessionContainerEnd = (typeof sessionContainerEnds)[number];

export const agentReportedTurnFailures = [
  "AgentFailed",
  "AgentRateLimited",
  "AgentTurnsExhausted",
  "AgentBudgetExhausted",
  "StoreRefused",
] as const;
export type AgentReportedTurnFailure =
  (typeof agentReportedTurnFailures)[number];

export const sessionTurnFailures = [
  "AgentFailed",
  "AgentRateLimited",
  "AgentTurnsExhausted",
  "AgentBudgetExhausted",
  "StoreRefused",
  "AttemptLost",
  "SessionClosed",
  "TurnWithdrawn",
  "TurnStopped",
  "TurnStoppedQueued",
] as const;
export type SessionTurnFailure = (typeof sessionTurnFailures)[number];

export const threadTurnStops = ["Stopped", "AlreadyEnded"] as const;
export type ThreadTurnStop = (typeof threadTurnStops)[number];
