/**
 * The closed sets the public wire names, each as a runtime list and the union
 * it induces.
 *
 * A roster here is a restatement of one the model or the interpreter owns, and
 * `test/contract/rosters.test.ts` holds each against its source — against a
 * runtime list where one exists, and otherwise against a record the compiler
 * rejects when the union gains or loses a member. `notificationKinds`,
 * `briefFinalizationKinds` and `ticketLandingStates` are the exceptions: the
 * wire owns each outright and the interpreter takes its union from here. What
 * stands behind the first is the relation to `projectChangeKinds` that the
 * same suite pins; behind the second, `test/contract/brief.test.ts` holding
 * this list against the finalization variants the wire publishes; behind the
 * third, the same suite holding that a landing parses at every member.
 */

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

/**
 * Which wall a parked ticket is escalated at, in the order the model declares
 * them. The wire omits the whole object for a ticket that is not escalated.
 */
export const escalationKinds = [
  "WorkFailureEscalated",
  "WorkExecutionUnavailableEscalated",
  "EvaluationFailureEscalated",
  "EvaluationBlockedEscalated",
  "FinalizationUnavailableEscalated",
] as const;
export type EscalationKind = (typeof escalationKinds)[number];

/**
 * Which wall the fabric hit, restating the interpreter's `allBlockedReasons`.
 * It is evidence and not an escalation kind — a wall parks a ticket at
 * `WorkExecutionUnavailableEscalated` or `EvaluationBlockedEscalated`, and a
 * ticket carries a wall only beside one of those two.
 */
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

/**
 * Which finalization holds the machine reports `FinalizationResultUnavailable`
 * for — the ones a resume could clear, re-running the same operation against
 * the same pinned input, reaching the repository, the target, the proposal or
 * its base a second time and counting the finalizer's own budgets afresh, a
 * push the repository declined among them once its rules or settings allow
 * it, and a target no job may merge in once a person has landed the branch;
 * the wire owns the list outright as `notificationKinds` is owned here, so
 * the finalizer recording a hold, the door admitting a result and the desk
 * reading one all name the same kinds, and `test/contract/rosters.test.ts`
 * holds it against the interpreter's `allFinalizationHoldKinds` as
 * `test/postgres/finalizationHold.test.ts` holds it against the column that
 * mirrors it. The five left out stay holds, each for its own reason:
 * `ProposalRefused` is a human's answer or a pin the rows contradict, and
 * neither is reachability; `ContradictoryEvidence` is durable rows
 * disagreeing, which is a defect for telemetry and not a desk item;
 * `ProposalMergeBlocked` and `ProposalHeadMoved` are merges waiting on the
 * forge, read again until somebody merges or closes the proposal, and a wait
 * cannot be told apart from one no reviewer has reached yet, so neither may
 * park a ticket that is merely waiting on a human there; and `ProposalQueued`
 * is a merge waiting its turn in its base's merge queue, which a long queue
 * makes long without making it stuck.
 */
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

/**
 * What a git act reported instead of free text, restating the interpreter's
 * `allGitEvidence`. It is the third evidence roster, and the one with nowhere
 * else to be read from: a source no reader could reach leaves no execution row
 * behind, so the label the observation carried is the only account of the wall
 * and the escalation carries it itself.
 */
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

/**
 * Where an operator resume re-enters a parked ticket, in the order the model
 * declares them. The model's `NoResume` is not among them: it is that union's
 * absent value, and the only escalation it answers for is the absent one, which
 * the wire omits the whole object for — so every escalation the wire does name
 * carries a point out of this list.
 */
export const resumePoints = [
  "ResumeWork",
  "ResumeRework",
  "ResumeEvaluation",
  "ResumeFinalization",
] as const;
export type ResumePoint = (typeof resumePoints)[number];

/**
 * Where an execution stands. `Queued` through `Running` are a runner's;
 * `Awaiting` is an approval evaluator's execution waiting on a person, which no
 * runner is asked to take and no slot is held for.
 */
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

/** What a catalog workload is carried out by: an agent the worker briefs, its own command lines, or a person who approves or rejects. */
export const workloadRunners = ["Agent", "Commands", "Approval"] as const;
export type WorkloadRunner = (typeof workloadRunners)[number];

/** Who may answer an approval by role: anyone holding the project's develop permit, or its administer permit. */
export const approvalRoles = ["Developer", "Admin"] as const;
export type ApprovalRole = (typeof approvalRoles)[number];

/**
 * Why an approval whose workload shows a document has none to show: its
 * evaluator never ran in an earlier stage of the work cycle, its latest run
 * there did not pass with a result an attempt reported, or that run handed back
 * no declared output at the document's path.
 */
export const evaluationApprovalShownAbsences = [
  "EvaluatorNotRun",
  "EvaluatorNotPassed",
  "DocumentNotHandedBack",
] as const;
export type EvaluationApprovalShownAbsence =
  (typeof evaluationApprovalShownAbsences)[number];

/** What a change summary says a change does to one subject; `Delete` and `Replace` are what make it destructive. */
export const changeSummaryEffects = [
  "Create",
  "Update",
  "Delete",
  "Replace",
] as const;
export type ChangeSummaryEffect = (typeof changeSummaryEffects)[number];

/**
 * Which rule a change summary that is not read failed: its size, its encoding
 * and syntax, a key it has no place for, its version, its shape, how many
 * changes it holds, a subject, an effect, or a pair it holds twice.
 */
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

/**
 * Why an approval's change summary is unreadable: a rule the document failed,
 * or `ContentUnverified`, where the stored bytes are not the ones its run
 * recorded.
 */
export const evaluationApprovalChangesUnreadables = [
  ...changeSummaryRules,
  "ContentUnverified",
] as const;
export type EvaluationApprovalChangesUnreadable =
  (typeof evaluationApprovalChangesUnreadables)[number];

/**
 * Why an evaluation approval is answered under its workload's own approvers:
 * the workload has no destructive rule, or the change summary reads neither a
 * `Delete` nor a `Replace`.
 */
export const evaluationApprovalWorkloadRuleReasons = [
  "NoDestructiveRule",
  "SummaryNotDestructive",
] as const;
export type EvaluationApprovalWorkloadRuleReason =
  (typeof evaluationApprovalWorkloadRuleReasons)[number];

/**
 * Why an evaluation approval is answered under its destructive rule's
 * approvers: the change summary reads a `Delete` or a `Replace`, or chuggy
 * could not classify the change, its summary absent or unreadable.
 */
export const evaluationApprovalDestructiveRuleReasons = [
  "SummaryDestructive",
  "SummaryAbsent",
  "SummaryUnreadable",
] as const;
export type EvaluationApprovalDestructiveRuleReason =
  (typeof evaluationApprovalDestructiveRuleReasons)[number];

/**
 * Why a ticket an action's approvals read weighed approves nothing: whether its
 * commit is brought in or reached could not be found out, the rule one of its
 * approvals is answered under is unknown, a summary under the destructive rule
 * is absent or unreadable, or an approval under that rule was not answered
 * `Approve`.
 */
export const actionApprovalExclusions = [
  "AncestryUnknown",
  "SummaryUnavailable",
  "SummaryUnreadable",
  "ApprovalUntied",
] as const;
export type ActionApprovalExclusion = (typeof actionApprovalExclusions)[number];

/** What carries out a task: an agent the worker briefs, or the stage's own command lines. */
export const briefingCarriers = ["Agent", "Commands"] as const;
export type BriefingCarrier = (typeof briefingCarriers)[number];

/** The platform halves a requirement names. */
export const operatingSystems = ["Linux", "MacOS"] as const;
export type OperatingSystem = (typeof operatingSystems)[number];

export const architectures = ["Amd64", "Arm64"] as const;
export type Architecture = (typeof architectures)[number];

/** Which default a materialized requirement came from, narrowest first. */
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

/**
 * Why an attempt ended without a result, restating the interpreter's own list,
 * whose image faults are the worker contract's own.
 */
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

/**
 * The labels a run ends under when one of its own steps failed, it was
 * killed at its deadline or because its runner's disk ran low, or a credential
 * its job lists was not delivered: a failure another attempt would repeat, so
 * the work waits for a person rather than being resumed.
 */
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

/** The labels a run may end itself under, which are the ones the run itself sees. */
export const runEndedEvidences = [
  "RunFailed",
  "RunRateLimited",
  "RunCreditsExhausted",
  "RunTurnsExhausted",
  "RunUploadRefused",
  ...runStepEvidences,
] as const;
export type RunEndedEvidence = (typeof runEndedEvidences)[number];

/**
 * Why a credential asked for was not served: the attempt's grant does not
 * allow its name, nothing here holds or issues it, it is not enabled for the
 * attempt's project or repository, the outside system that issues it refused,
 * or the worker's release is too old to read the shape it is served in.
 */
export const workerHeldCredentialAbsences = [
  "NotGranted",
  "NotHeld",
  "NotEnabled",
  "IssuerRefused",
  "WorkerTooOld",
] as const;

/** The windows a provider limits an agent account's usage in, as the agent runtime names them. */
export const runUsageWindows = ["five_hour", "seven_day"] as const;
export type RunUsageWindow = (typeof runUsageWindows)[number];

/** Why a run read its context window: as it started, as it compacted the window, or as it ended. */
export const runContextCauses = ["Start", "Compaction", "End"] as const;
export type RunContextCause = (typeof runContextCauses)[number];

/** Why a session read its context window during one of its turns: as the turn compacted the window, or as the turn ended. */
export const sessionContextCauses = [
  "Compaction",
  "End",
] as const satisfies readonly RunContextCause[];
export type SessionContextCause = (typeof sessionContextCauses)[number];

/** What set a compaction off: the runtime nearing its window's threshold, or someone asking for one. */
export const runCompactionTriggers = ["Auto", "Manual"] as const;
export type RunCompactionTrigger = (typeof runCompactionTriggers)[number];

/** What one category of a context window is: content in the window, the room left, the compaction reserve, or tool schemas held out of it. */
export const runContextCategoryKinds = [
  "Used",
  "Free",
  "Buffer",
  "Deferred",
] as const;
export type RunContextCategoryKind = (typeof runContextCategoryKinds)[number];

/** The agents a person lends their own account for, each paused on that account alone. */
export const accountAgents = ["Claude", "Codex"] as const;
export type AccountAgent = (typeof accountAgents)[number];

/** What holds an account's agent paused: a window's reading at or over its threshold, the limit a provider stopped it at, or its owner turning a credential off. */
export const agentPauseReasons = [...runUsageWindows, "limit", "off"] as const;
export type AgentPauseReason = (typeof agentPauseReasons)[number];

/** What a cost figure is: the agent runtime's published list price, never a bill. */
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

/**
 * How an output's content characters encode the bytes behind them: verified
 * UTF-8 text, or base64 where the bytes are not text at all. Restates the
 * interpreter's own `OutputContentEncoding`, carried on every output content
 * response so a reader is told rather than left to infer it from the
 * renderer.
 */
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

/**
 * The refusals the machine decides, in the model's spelling. Each arrives with
 * the refusal itself beside its code, which is what names the dependency, task
 * or attempt it was refused over.
 */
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

/** The refusals the boundary decides about rows or a remote, which carry no more than their code. */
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

/**
 * The faults about the pairing of a brief and a configuration rather than
 * either document, either alone being fine: a configuration commanding no check
 * stage contradicts a brief that appends check lines to it, a brief naming no
 * repository has nothing to pair with, a configuration imported from a
 * repository contradicts a brief working in a different one, a program
 * stage keyed other than by its place has no place in a released plan, a
 * program leaving out the task a brief's check lines join would never run them, an
 * approval selected as the work has no change to make, an override may not
 * make a workload an approval or one no longer, and neither an override nor a
 * brief's check lines may change what a workload listing a connector's
 * credential runs. A revision of the draft mends
 * each, so each is refused under its own code rather than as the
 * configuration's.
 */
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

/** What a release refused over its configuration answers with: a pairing fault under its own code, any other as `ConfigurationInvalid`. */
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

/**
 * Which resource a polled notification says has moved. Owned here rather than
 * restated: the durable log's rows are this list, and the interpreter imports
 * it.
 */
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

/** What the scheduler is willing to claim about the counts it reports. */
export const schedulerFreshnesses = ["Unknown"] as const;

/** What a minted forge credential may do to the repository it is scoped to. */
export const forgeCredentialPermissions = ["read", "write", "propose"] as const;
export type ForgeCredentialPermission =
  (typeof forgeCredentialPermissions)[number];

/** Every forge a tenant may claim an installation on. */
export const forgeIds = ["github"] as const;
export type ForgeIdentity = (typeof forgeIds)[number];

/** Every app a tenant installs, the api holding a key for each it claims. */
export const forgeApps = ["portal", "worker"] as const;
export type ForgeAppName = (typeof forgeApps)[number];

/** Every kind of account a forge installs an app on. */
export const forgeAccountKinds = ["User", "Organization"] as const;
export type ForgeAccountKindName = (typeof forgeAccountKinds)[number];

/** Whether a person's authorization proved an account is theirs. */
export const forgeAccountProofs = [
  "Proven",
  "NotOwner",
  "Unavailable",
] as const;
export type ForgeAccountProofName = (typeof forgeAccountProofs)[number];

/** What claiming one app on a proven account came to, `Missing` being an account that has not installed it. */
export const forgeAppClaims = [
  "Claimed",
  "AlreadyClaimed",
  "Missing",
  "Unavailable",
] as const;
export type ForgeAppClaimName = (typeof forgeAppClaims)[number];

/** Whether an installation holds every permission its app asks for, `Behind` until an owner of the account accepts what the app added. */
export const forgeInstallationPermissions = ["Current", "Behind"] as const;
export type ForgeInstallationPermissionsName =
  (typeof forgeInstallationPermissions)[number];

/** Whether an installation was given every repository on its account or chosen ones. */
export const forgeRepositorySelections = ["All", "Selected"] as const;
export type ForgeRepositorySelectionName =
  (typeof forgeRepositorySelections)[number];

/** Why a bound repository came away from the configuration step with no configurations of its own. */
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

/** How the last configuration import attempted of a binding came out, in the import outcome's own words. */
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

/** What an absent snapshot lacked: the commit, or the configuration directory at it. */
export const repositoryConfigurationImportAbsences = [
  "Commit",
  "ConfigurationDirectory",
] as const;
export type RepositoryConfigurationImportAbsenceName =
  (typeof repositoryConfigurationImportAbsences)[number];

export type SchedulerFreshness = (typeof schedulerFreshnesses)[number];

export const draftStates = ["Draft", "Released", "Deleted"] as const;
export type DraftState = (typeof draftStates)[number];

/** Who named the landing a write stored a draft's brief with, in the order the write asks. */
export const draftLandingSources = [
  "Brief",
  "Finalizer",
  "Repository",
  "Default",
] as const;
export type DraftLandingSource = (typeof draftLandingSources)[number];

/**
 * How a finalization lands one ticket's work: by merging it into the reference
 * its brief names, by opening a pull request a person merges, or by landing
 * nothing at all — `None` being a landing like any other rather than a
 * finalizer that does not run, one that reports at once and touches no remote.
 * `src/interpreter/ticketBrief.ts` takes `BriefFinalizationKind` from here.
 */
export const briefFinalizationKinds = [
  "GitMerge",
  "PullRequest",
  "None",
] as const;
export type BriefFinalizationKind = (typeof briefFinalizationKinds)[number];

/** How a `GitMerge` advances its reference: directly, or through a change proposal it merges itself. */
export const briefGitMergeModes = ["Push", "PullRequestMerge"] as const;
export type BriefGitMergeMode = (typeof briefGitMergeModes)[number];

/**
 * How the finalizer orders one `GitMerge` against the others on its reference:
 * `Direct` enforces no order and merges without requiring the evaluation to
 * have run on what it merges into, and `Serialized` lands one ticket at a time
 * per repository and target reference, each re-checked against the merge
 * result, and `Stacked` evaluates each over the tickets queued ahead of it
 * and lands it only when what it lands on is what was evaluated.
 */
export const briefGitMergePolicies = [
  "Direct",
  "Serialized",
  "Stacked",
] as const;
export type BriefGitMergePolicy = (typeof briefGitMergePolicies)[number];

/**
 * The mode a finalization named before it named a kind, which a brief written
 * so is still read in and the wire still names a repository's landing default
 * by beside its kind. Either is mapped forward by `briefFinalizationForward`.
 */
export const briefFinalizationModes = [
  "Push",
  "PullRequest",
  "PullRequestMerge",
  "None",
] as const;
export type BriefFinalizationMode = (typeof briefFinalizationModes)[number];

/** Where one landing of a ticket stands; `src/interpreter/ticketLandings.ts` states what each is read from. */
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

/** What one finalization attempt came to, restating the interpreter's `allFinalizationAttemptOutcomes`. */
export const finalizationAttemptOutcomes = [
  "Prepared",
  "Failed",
  "Landed",
] as const;

/** Why one finalization attempt failed, restating the interpreter's `allFinalizationFailureKinds`. */
export const finalizationFailureKinds = [
  "MergeConflict",
  "PreparationFailed",
  "QueueChecksFailed",
  "RecheckRequired",
  "Restack",
] as const;

/** Why one finalization attempt was sent back to re-check, restating the interpreter's `allFinalizationRecheckReasons`. */
export const finalizationRecheckReasons = [
  "TargetMoved",
  "StackTreeDiffers",
  "MergedTreeDiffers",
] as const;

/** Why the finalizer decided a work cycle is evaluated unstacked, restating the interpreter's `unstackedReasons`. */
export const evaluationUnstackedReasons = [
  "Unchosen",
  "Conflicted",
  "Unpublished",
] as const;

/** What a stored change proposal says its create came to, restating `allChangeProposalCreationsStored`. */
export const changeProposalCreations = [
  "Created",
  "AlreadyExists",
  "Contradictory",
  "Unstorable",
  "Adopted",
] as const;

/** What a stored change proposal says its merge came to, restating `allChangeProposalMergeAnswers`. */
export const changeProposalMerges = [
  "Merged",
  "HeadMoved",
  "NotMergeable",
] as const;

/** What the forge answered one merge asked of a proposal, restating `allChangeProposalMerges`. */
export const changeProposalMergeOutcomes = [
  "Merged",
  "NotMergeable",
  "HeadMoved",
  "Denied",
  "Unavailable",
  "Ambiguous",
] as const;

/** Why a stored change proposal was not mergeable, restating `allChangeProposalUnmergeableSettled`. */
export const changeProposalMergeReasons = ["Conflict"] as const;

/** What a forge last said of a proposal itself, restating `allChangeProposalStatuses`. */
export const changeProposalStatuses = [
  "Open",
  "Closed",
  "Merged",
  "Superseded",
] as const;

/** What a merge waiting on the forge waits on, restating `allChangeProposalMergeWaits`. */
export const changeProposalMergeWaits = [
  "Blocked",
  "HeadMoved",
  "Queued",
] as const;

/** What a forge last said of merging a proposal, restating `allChangeProposalMergeabilities`. */
export const changeProposalMergeabilities = [
  "Mergeable",
  "Conflicting",
  "Blocked",
  "Behind",
  "Unknown",
] as const;

/** Whether a mode lands by opening a change proposal rather than advancing a reference directly. */
export function briefFinalizationProposes(mode: string | undefined): boolean {
  return mode === "PullRequest" || mode === "PullRequestMerge";
}

/**
 * The mode one finalization lands by, in the roster a finalization named
 * before it named a kind, for a reader that still takes a mode.
 */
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

/** The kinds of question a native action puts to a person. */
export const nativeActionKinds = [
  "TicketEscalation",
  "EvaluationApproval",
] as const;
export type NativeActionKind = (typeof nativeActionKinds)[number];

/**
 * The answers each kind may ask for. One open action offers a subset of its
 * kind's — an escalation with no modeled resumption offers only the revoke —
 * so a read answers with what that action admits rather than with this.
 */
export const nativeActionKindResolutions = {
  TicketEscalation: ["Resume", "Revoke"],
  EvaluationApproval: ["Approve", "Reject"],
} as const;

/** Where a native action stands: still asked, answered, or settled without an answer. */
export const nativeActionStates = ["Open", "Resolved", "Withdrawn"] as const;
export type NativeActionState = (typeof nativeActionStates)[number];

/** Every resolution the wire names, each once, in the order the kinds first name them. */
export const nativeActionResolutions = [
  "Resume",
  "Revoke",
  "Approve",
  "Reject",
] as const;
export type NativeActionResolution = (typeof nativeActionResolutions)[number];

/** What a session is for, which is what decides whose turns it takes and what it may write. */
export const sessionKinds = ["Thread"] as const;
export type SessionKind = (typeof sessionKinds)[number];

/** What a session may do, which the worker image maps to its agent runtime's own tools. */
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

/**
 * Capabilities no session holds any more that a chat host's poll may still
 * name. A reader accepts each and drops it, so a host whose operator
 * configured one is served the rest rather than refused.
 */
export const sessionCapabilitiesRetired = ["LeadDecision"] as const;
export type SessionCapabilityRetired =
  (typeof sessionCapabilitiesRetired)[number];

/**
 * What a person's own agent may do beyond any session, reaching chuggy through
 * `chuggy-linux mcp` as that person. It is kept out of `sessionCapabilities`
 * so that no session's facts can name it.
 */
export const personalAgentCapabilities = [
  "ProjectSettings",
  "AgentAccounts",
  "ProposalMerge",
  "ProjectConnectors",
] as const;
export type PersonalAgentCapability =
  (typeof personalAgentCapabilities)[number];

/** Either kind of capability a chuggy tool may be admitted under. */
export type ToolCapability = SessionCapability | PersonalAgentCapability;

/**
 * The kinds of Claude credential a site's mount may say its file is, spelled
 * as the image's credential setting spells them: the two that need nothing
 * named beside the file.
 */
export const claudeCredentialMountKinds = ["Subscription", "ApiKey"] as const;
export type ClaudeCredentialMountKind =
  (typeof claudeCredentialMountKinds)[number];

/** Whose a session is: a project's, or its member's own, opened with no project selected. */
export const sessionScopes = ["Project", "Member"] as const;
export type SessionScope = (typeof sessionScopes)[number];

/** A project's operational availability, as a member's own chat lists it. */
export const projectLifecycles = [
  "Active",
  "Suspended",
  "IntegrityBlocked",
  "Deleting",
  "Retention",
] as const;
export type ProjectLifecycle = (typeof projectLifecycles)[number];

/** Whether a session still takes turns, which is the whole of its lifecycle. */
export const sessionStates = ["Open", "Closed"] as const;
export type SessionState = (typeof sessionStates)[number];

/**
 * Where one member thread stands, which is a session state or the membership it
 * acts under being gone. It is wider than `sessionStates` because a thread with
 * no owner is a thread a reader must still be told about.
 */
export const threadStandings = ["Open", "Closed", "Orphaned"] as const;
export type ThreadStanding = (typeof threadStandings)[number];

/**
 * Why the message door refused a member's message, kept apart from
 * `operationRefusalCodes` because the door answers through `nativeHttpError`
 * and never through the operation resource's `Refused` arm, so a member put
 * there would widen every operation's wire enum and its total switches for a
 * code that never arrives. It is a roster rather than literals at each end
 * because a console words each of them for the member, so a door that renamed
 * a code while a console compared the old spelling would tell the member
 * nothing of why their message was refused.
 */
export const threadMessageRefusalCodes = [
  "NotYourThread",
  "ThreadClosed",
  "ThreadBacklogged",
  "ThreadTurnTooLarge",
  "ThreadImageUnknown",
] as const;
export type ThreadMessageRefusalCode =
  (typeof threadMessageRefusalCodes)[number];

/**
 * What the open door refuses a member at their limit with. It is named once
 * because a console tells the member so in words of its own, rather than
 * reporting a failure.
 */
export const threadLimitReachedCode = "ThreadLimitReached";

/**
 * Where a project's executions or sessions run, and what decided it: the
 * deployment's override for the project, the project's own placement, or the
 * deployment's default.
 */
export const placementRoutes = ["InCluster", "Pool"] as const;
export type PlacementRoute = (typeof placementRoutes)[number];
export const placementRouteSources = [
  "Override",
  "Project",
  "Default",
] as const;
export type PlacementRouteSource = (typeof placementRouteSources)[number];

/**
 * What a placement's `leadOffering` may name. The placement route answers and
 * accepts it only for older clients, and the core's placement tool reads it.
 */
export const leadOfferings = ["Own", "Subsidized"] as const;
export type LeadOffering = (typeof leadOfferings)[number];

/** Whether runners are registered on a project and whether one has polled lately. */
export const sessionRunnerStandings = [
  "Unregistered",
  "Offline",
  "Live",
] as const;
export type SessionRunnerStanding = (typeof sessionRunnerStandings)[number];

/**
 * What an owner's execution waits on of their own runners able to run it: one
 * offered its agent and `Live`, one offered it and `Offline`, or runners none
 * of which is offered it, `Unable`.
 */
export const personalRunnerWaits = ["Live", "Offline", "Unable"] as const;
export type PersonalRunnerWait = (typeof personalRunnerWaits)[number];

/**
 * Where a project stands among the others its member's personal runners
 * serve, first to last: of what one could start now, a higher project's goes
 * first, and work already started goes before any of them.
 */
export const personalRunnerPriorities = ["High", "Normal", "Low"] as const;
export type PersonalRunnerPriority = (typeof personalRunnerPriorities)[number];

/**
 * What a door answers a caller holding no hosted-runs grant on the project's
 * tenant with. A console shows its own words in place of the control refused,
 * so the code is shared rather than spelled at each end.
 */
export const hostedRunsNotGrantedCode = "HostedRunsNotGranted";

/**
 * What a release or an update answers a caller whose draft runs less than its
 * configuration plans — a stage or an evaluator of the plan left out — where
 * the caller does not hold the project permit to skip planned evaluations. A
 * console says which permit the release lacked, so the code is shared.
 */
export const programSkipsPlannedEvaluationsCode =
  "ProgramSkipsPlannedEvaluations";

/**
 * What a request under the issuer's bearer is refused with, 403, where the
 * deployment requires agreement to its policies and the person has not agreed
 * to every current one. A console sends them to agree, so the code is shared.
 */
export const agreementRequiredCode = "AgreementRequired";

/**
 * What a resolution of a native action is answered with when nothing is accepted.
 * An agent or a session never answers an evaluation approval, a reader its approvers do not name may not, one whose document is absent or too large to show is not approved, nor is one whose change summary is absent or unreadable under a destructive rule, only that kind takes feedback, and its `Reject` needs some.
 */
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

/** What a take or a return of a ticket did: made the caller its owner, gave it back to its creator, or found the caller its owner already. */
export const ticketTakeOutcomes = [
  "Taken",
  "Returned",
  "AlreadyOwner",
] as const;
export type TicketTakeOutcomeKind = (typeof ticketTakeOutcomes)[number];

/**
 * Why a take or a return of a ticket wrote nothing. An agent takes nothing, a
 * draft never released is its author's, a Done or Revoked ticket runs nothing
 * more, and only its taker returns a ticket.
 */
export const ticketTakeRefusalCodes = [
  "TakerNotAPerson",
  "Unreleased",
  "TicketDone",
  "TicketRevoked",
  "NotTaker",
] as const;
export type TicketTakeRefusalCode = (typeof ticketTakeRefusalCodes)[number];

/**
 * What a caller not holding the project's `merge_proposals` permit is refused
 * a merge of a ticket's pull request under. A console says which permit it
 * lacked, so the code is shared.
 */
export const proposalMergeForbiddenCode = "ProposalMergeForbidden";

/** The code a merge of a ticket's pull request the forge did not make is answered under, beside the reason it names. */
export const proposalMergeRefusedCode = "ProposalMergeRefused";

/**
 * Why chuggy did not merge a ticket's pull request when a person asked: it is
 * closed unmerged; it conflicts with its base; the forge's own rules block it,
 * a branch protection, a required review or check, or a draft; its base has
 * moved past it; its head was pushed after it was evaluated; the forge would
 * not merge it and said nothing of why; or the forge refused this deployment's
 * app.
 */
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

/**
 * What the project-artifact routes answer while the store cannot, and what the
 * message door answers when it cannot ask the store whether an image it was
 * named is the project's. Shared so a console can say an image was the reason.
 */
export const artifactUnavailableCode = "ArtifactUnavailable";

/** What the project-artifact upload refuses a body it read with. */
export const projectArtifactUploadRefusalCodes = [
  "ArtifactTooLarge",
  "UnsupportedMediaType",
] as const;
export type ProjectArtifactUploadRefusalCode =
  (typeof projectArtifactUploadRefusalCodes)[number];

/** What naming an artifact a project's icon or banner refuses: one the project does not hold, one of a type neither role admits, or one past its role's bound. */
export const projectImageRefusalCodes = [
  "ImageNotFound",
  "ImageTypeNotAdmitted",
  "ImageTooLarge",
] as const;
export type ProjectImageRefusalCode = (typeof projectImageRefusalCodes)[number];

/**
 * What a door answers a caller with no runner that would take their turn, where
 * the turn would be offered to runners; shared for the same reason.
 */
export const noRunnerCode = "NoRunner";

/** Who or what put a turn in a session's mailbox. */
export const sessionTurnInputKinds = [
  "UserMessage",
  "Wake",
  "OfferReply",
] as const;
export type SessionTurnInputKind = (typeof sessionTurnInputKinds)[number];

/** Where one turn stands. */
export const sessionTurnStates = [
  "Queued",
  "Claimed",
  "Answered",
  "Failed",
  "Abandoned",
] as const;
export type SessionTurnState = (typeof sessionTurnStates)[number];

/**
 * How a session's container ended, which is all a runner reports of that end:
 * what the attempt is recorded under is the plane's to derive, as it is for a
 * pod the scheduler sees end.
 */
export const sessionContainerEnds = ["Succeeded", "Failed"] as const;
export type SessionContainerEnd = (typeof sessionContainerEnds)[number];

/** Why one turn a pod held ended without an answer, which is the whole of what a pod may name. */
export const agentReportedTurnFailures = [
  "AgentFailed",
  "AgentRateLimited",
  "AgentTurnsExhausted",
  "AgentBudgetExhausted",
  "StoreRefused",
] as const;
export type AgentReportedTurnFailure =
  (typeof agentReportedTurnFailures)[number];

/**
 * Why one turn ended without an answer. A member's stop is `TurnStopped` of a
 * turn a runner held and `TurnStoppedQueued` of one that still waited, which no
 * runner was answering and no runner is told of.
 */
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

/**
 * What the stop door answers: the turn was waiting or being answered and this
 * call ended it, or it had ended already, however it ended. Both are the
 * member's wish met, so both are the door's success and neither is a refusal.
 */
export const threadTurnStops = ["Stopped", "AlreadyEnded"] as const;
export type ThreadTurnStop = (typeof threadTurnStops)[number];
