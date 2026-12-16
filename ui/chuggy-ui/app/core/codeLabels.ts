import {
  blockedReasons,
  operationBoundaryRefusalCodes,
  type AccountAgent,
  gitEvidences,
  type changeProposalCreations,
  type changeProposalMergeabilities,
  type changeProposalMergeReasons,
  type changeProposalMergeWaits,
  type changeProposalMerges,
  type changeProposalStatuses,
  type evaluationUnstackedReasons,
  type finalizationFailureKinds,
  type finalizationRecheckReasons,
  type BlockedReason,
  type BriefFinalizationKind,
  type BriefGitMergeMode,
  type BriefGitMergePolicy,
  type EscalationKind,
  type FinalizationUnavailableKind,
  type GitEvidenceLabel,
  type NativeActionKind,
  type OperationBoundaryRefusalCode,
  type OperationRefusalCode,
  type OperationState,
  type ResumePoint,
  type RunStepEvidence,
  type TicketLandingState,
  type TicketPhase,
} from "../../../../src/contract/rosters.ts";
import type { BriefFinalizationOf } from "../../../../src/contract/brief.ts";
import type {
  RunnerLoss,
  RunStepFailure,
  TicketEscalation,
} from "../../../../src/contract/responses.ts";
import type { ApiFailure } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { failureWords } from "./failureWords.ts";
import {
  mutationDeferralCodes,
  mutationRefusalCodes,
  type MutationDeferralCode,
  type MutationRefusalCode,
} from "./codeSentences.ts";
import { instantFigure } from "./figures.ts";
import { creatorLabel } from "./labels.ts";
import type {
  OperationAbandonCause,
  OperationStep,
} from "./operationFollow.ts";
import type { ClosedSet, StageNames } from "./ticketLedger.ts";
import { stageLabel } from "./ticketLedger.ts";
import type { TicketActionName } from "./ticketActions.ts";

export function accountAgentLabel(agent: AccountAgent): Copy {
  switch (agent) {
    case "Claude":
      return { id: "codes-agent-claude" };
    case "Codex":
      return { id: "codes-agent-codex" };
  }
}

export function escalationKindLabel(kind: EscalationKind): Copy {
  switch (kind) {
    case "WorkFailureEscalated":
      return { id: "codes-escalation-work-failure" };
    case "EvaluationFailureEscalated":
      return { id: "codes-escalation-evaluation-failure" };
    case "WorkExecutionUnavailableEscalated":
      return { id: "codes-escalation-work-unavailable" };
    case "EvaluationBlockedEscalated":
      return { id: "codes-escalation-evaluation-blocked" };
    case "FinalizationUnavailableEscalated":
      return { id: "codes-escalation-finalization-unavailable" };
  }
}

export function blockedReasonLabel(reason: BlockedReason): Copy {
  switch (reason) {
    case "ExecutionPolicyDenied":
      return { id: "codes-blocked-policy-denied" };
    case "TicketConfigIncompatible":
      return { id: "codes-blocked-configuration-incompatible" };
    case "ExecutionProfileUnavailable":
      return { id: "codes-blocked-profile-unavailable" };
    case "RuntimeVersionUnsupported":
      return { id: "codes-blocked-runtime-unsupported" };
    case "RequiredCapabilityUnavailable":
      return { id: "codes-blocked-capability-unavailable" };
    case "RequiredMemoryUnavailable":
      return { id: "codes-blocked-memory-unavailable" };
    case "EvaluatedTreeNotExpected":
      return { id: "codes-blocked-tree-unexpected" };
  }
}

export function gitEvidenceLabel(evidence: GitEvidenceLabel): Copy {
  switch (evidence) {
    case "RemoteUnreachable":
      return { id: "codes-git-remote-unreachable" };
    case "RemoteDenied":
      return { id: "codes-git-remote-denied" };
    case "RefUnreadable":
      return { id: "codes-git-ref-unreadable" };
    case "ObjectMissing":
      return { id: "codes-git-object-missing" };
    case "IntegrationFailed":
      return { id: "codes-git-integration-failed" };
    case "PromotionTimedOut":
      return { id: "codes-git-promotion-timed-out" };
    case "RemoteDeclined":
      return { id: "codes-git-remote-declined" };
    case "WorkflowsRefused":
      return { id: "codes-git-workflows-refused" };
  }
}

export function finalizationUnavailableKindLabel(
  kind: FinalizationUnavailableKind,
): Copy {
  switch (kind) {
    case "RepositoryUnbound":
      return { id: "codes-hold-repository-unbound" };
    case "TargetUnreadable":
      return { id: "codes-hold-target-unreadable" };
    case "ProposalBaseUnreadable":
      return { id: "codes-hold-base-unreadable" };
    case "ProposalBaseIsHead":
      return { id: "codes-hold-base-is-head" };
    case "ProposalDenied":
      return { id: "codes-hold-denied" };
    case "ReconciliationUnreadable":
      return { id: "codes-hold-reconciliation-unreadable" };
    case "ProposalEvidenceUnstorable":
      return { id: "codes-hold-evidence-unstorable" };
    case "ProposalAbsent":
      return { id: "codes-hold-absent" };
    case "ProposalUnaddressed":
      return { id: "codes-hold-unaddressed" };
    case "ProposalUnavailable":
      return { id: "codes-hold-unavailable" };
    case "PreparationRestartsExhausted":
      return { id: "codes-hold-preparation-restarts-exhausted" };
    case "ProposalCreationsExhausted":
      return { id: "codes-hold-creations-exhausted" };
    case "ProposalMergesExhausted":
      return { id: "codes-hold-merges-exhausted" };
    case "PromotionDeclined":
      return { id: "codes-hold-push-declined" };
    case "PromotionWorkflowsRefused":
      return { id: "codes-hold-workflows-refused" };
    case "ProposalQueueChecksFailed":
      return { id: "codes-hold-queue-checks-failed" };
    case "ProposalQueueTimedOut":
      return { id: "codes-hold-queue-timed-out" };
    case "ProposalDequeued":
      return { id: "codes-hold-dequeued" };
    case "RecheckReworksExhausted":
      return { id: "codes-hold-rechecks-exhausted" };
    case "TargetPathsRefused":
      return { id: "codes-hold-target-paths-refused" };
  }
}

export function ticketLandingStateLabel(state: TicketLandingState): Copy {
  switch (state) {
    case "Running":
      return { id: "codes-finalization-running" };
    case "Held":
      return { id: "codes-finalization-held" };
    case "AwaitingMerge":
      return { id: "codes-finalization-waiting" };
    case "Failed":
      return { id: "codes-finalization-failed" };
    case "Unavailable":
      return { id: "codes-finalization-escalated" };
    case "Landed":
      return { id: "codes-finalization-finalized" };
    case "Proposed":
      return { id: "codes-finalization-proposed" };
    case "Invalidated":
      return { id: "codes-finalization-invalidated" };
  }
}

export function finalizationFailureKindLabel(
  kind: (typeof finalizationFailureKinds)[number],
): Copy {
  switch (kind) {
    case "MergeConflict":
      return { id: "codes-finalization-failure-conflict" };
    case "PreparationFailed":
      return { id: "codes-finalization-failure-preparation" };
    case "QueueChecksFailed":
      return { id: "codes-finalization-failure-queue-checks" };
    case "RecheckRequired":
      return { id: "codes-finalization-failure-recheck" };
    case "Restack":
      return { id: "codes-finalization-failure-restack" };
  }
}

export function finalizationRecheckReasonLabel(
  reason: (typeof finalizationRecheckReasons)[number],
): Copy {
  switch (reason) {
    case "TargetMoved":
      return { id: "codes-recheck-target-moved" };
    case "StackTreeDiffers":
      return { id: "codes-recheck-stack-tree-differs" };
    case "MergedTreeDiffers":
      return { id: "codes-recheck-merged-tree-differs" };
  }
}

export function evaluationUnstackedReasonLabel(
  reason: (typeof evaluationUnstackedReasons)[number],
): Copy {
  switch (reason) {
    case "Unchosen":
      return { id: "codes-unstacked-unchosen" };
    case "Conflicted":
      return { id: "codes-unstacked-conflicted" };
    case "Unpublished":
      return { id: "codes-unstacked-unpublished" };
  }
}

export function changeProposalCreationLabel(
  creation: (typeof changeProposalCreations)[number],
): Copy {
  switch (creation) {
    case "Created":
      return { id: "codes-creation-created" };
    case "AlreadyExists":
      return { id: "codes-creation-exists" };
    case "Contradictory":
      return { id: "codes-creation-contradictory" };
    case "Unstorable":
      return { id: "codes-creation-unstorable" };
    case "Adopted":
      return { id: "codes-creation-adopted" };
  }
}

export function changeProposalMergeLabel(
  merge: (typeof changeProposalMerges)[number],
): Copy {
  switch (merge) {
    case "Merged":
      return { id: "codes-merge-merged" };
    case "HeadMoved":
      return { id: "codes-merge-head-moved" };
    case "NotMergeable":
      return { id: "codes-merge-not-mergeable" };
  }
}

export function changeProposalMergeReasonLabel(
  reason: (typeof changeProposalMergeReasons)[number],
): Copy {
  switch (reason) {
    case "Conflict":
      return { id: "codes-merge-reason-conflict" };
  }
}

export function changeProposalStatusLabel(
  status: (typeof changeProposalStatuses)[number],
): Copy {
  switch (status) {
    case "Open":
      return { id: "codes-status-open" };
    case "Closed":
      return { id: "codes-status-closed" };
    case "Merged":
      return { id: "codes-status-merged" };
    case "Superseded":
      return { id: "codes-status-superseded" };
  }
}

export function changeProposalMergeWaitLabel(
  wait: (typeof changeProposalMergeWaits)[number],
): Copy {
  switch (wait) {
    case "Blocked":
      return { id: "codes-merge-wait-blocked" };
    case "HeadMoved":
      return { id: "codes-merge-wait-head-moved" };
    case "Queued":
      return { id: "codes-merge-wait-queued" };
  }
}

export function changeProposalMergeabilityLabel(
  mergeability: (typeof changeProposalMergeabilities)[number],
): Copy {
  switch (mergeability) {
    case "Mergeable":
      return { id: "codes-mergeability-mergeable" };
    case "Conflicting":
      return { id: "codes-mergeability-conflicting" };
    case "Blocked":
      return { id: "codes-mergeability-blocked" };
    case "Behind":
      return { id: "codes-mergeability-behind" };
    case "Unknown":
      return { id: "codes-mergeability-unknown" };
  }
}

function isBlockedReason(value: string): value is BlockedReason {
  return (blockedReasons as readonly string[]).includes(value);
}

function isGitEvidence(value: string): value is GitEvidenceLabel {
  return (gitEvidences as readonly string[]).includes(value);
}

export function escalationEvidenceLabel(
  evidence: NonNullable<TicketEscalation["evidence"]>,
): Copy {
  if (isBlockedReason(evidence)) return blockedReasonLabel(evidence);
  if (isGitEvidence(evidence)) return gitEvidenceLabel(evidence);
  return finalizationUnavailableKindLabel(evidence);
}

export function runnerLossDetail(lost: RunnerLoss): Copy {
  return lost.runner.kind === "Pool"
    ? { id: "codes-runner-lost-pool", args: { pool: lost.runner.pool } }
    : {
        id: "codes-runner-lost-owner",
        args: { owner: creatorLabel(lost.runner.owner).text },
      };
}

export function runnerLossLine(lost: RunnerLoss): Copy {
  return {
    id: "codes-runner-losses",
    args: { losses: lost.losses, resumed: lost.resumed },
  };
}

export function usageResumeLine(
  usageResume: NonNullable<TicketEscalation["usageResume"]>,
  nowMs: number,
): Copy {
  if (usageResume.off === true) return { id: "codes-usage-off" };
  const until =
    usageResume.until === undefined
      ? undefined
      : instantFigure(usageResume.until, nowMs);
  return until?.kind === "Instant"
    ? { id: "codes-usage-resumes-at", args: { until: until.text } }
    : { id: "codes-usage-resumes" };
}

export function runStepLabel(step: RunStepEvidence): Copy {
  switch (step) {
    case "RunCloneFailed":
      return { id: "codes-step-clone-failed" };
    case "RunSetupFailed":
      return { id: "codes-step-setup-failed" };
    case "RunCommitFailed":
      return { id: "codes-step-commit-failed" };
    case "RunPushFailed":
      return { id: "codes-step-push-failed" };
    case "RunTimedOut":
      return { id: "codes-step-timed-out" };
    case "RunDiskLow":
      return { id: "codes-step-disk-low" };
    case "RunCredentialAbsent":
      return { id: "codes-step-credential-absent" };
  }
}

export function runStepLine(
  failed: RunStepFailure,
  setupOverridable: boolean,
): Copy | undefined {
  switch (failed.evidence) {
    case "RunSetupFailed":
      return setupOverridable ? { id: "codes-step-setup-line" } : undefined;
    case "RunDiskLow":
      return { id: "codes-step-disk-line" };
    case "RunCredentialAbsent":
      return failed.absent === undefined
        ? undefined
        : runStepLineAbsent(failed.absent);
    case "RunCloneFailed":
    case "RunCommitFailed":
    case "RunPushFailed":
    case "RunTimedOut":
      return undefined;
  }
}

function runStepLineAbsent(
  absent: NonNullable<RunStepFailure["absent"]>,
): Copy {
  const args = { credential: absent.credential };
  switch (absent.reason) {
    case "NotGranted":
      return { id: "codes-step-credential-not-granted-line", args };
    case "NotHeld":
      return { id: "codes-step-credential-not-held-line", args };
    case "NotEnabled":
      return { id: "codes-step-credential-not-enabled-line", args };
    case "IssuerRefused":
      return { id: "codes-step-credential-issuer-refused-line", args };
    case "WorkerTooOld":
      return { id: "codes-step-credential-worker-too-old-line", args };
  }
}

export function escalationDetail(escalation: TicketEscalation): Copy {
  if (escalation.lost !== undefined) return runnerLossDetail(escalation.lost);
  if (escalation.failed !== undefined)
    return runStepLabel(escalation.failed.evidence);
  return escalation.evidence === undefined
    ? escalationKindLabel(escalation.kind)
    : escalationEvidenceLabel(escalation.evidence);
}

export type EscalationStep = "Runners" | "Repositories";

export function escalationStep(
  escalation: TicketEscalation,
): EscalationStep | undefined {
  if (
    escalation.evidence === "RequiredCapabilityUnavailable" ||
    escalation.evidence === "RequiredMemoryUnavailable" ||
    escalation.lost?.runner.kind === "Pool"
  )
    return "Runners";
  return escalation.evidence === "PromotionWorkflowsRefused"
    ? "Repositories"
    : undefined;
}

export function escalationEvidenceLine(
  evidence: TicketEscalation["evidence"],
): Copy | undefined {
  if (evidence === "PromotionWorkflowsRefused")
    return { id: "codes-evidence-workflows-line" };
  if (evidence === "PromotionDeclined")
    return { id: "codes-evidence-declined-line" };
  if (evidence === "ReconciliationUnreadable")
    return { id: "codes-evidence-unreadable-line" };
  if (evidence === "TargetPathsRefused")
    return { id: "codes-evidence-target-paths-line" };
  return undefined;
}

export interface WallFacts {
  readonly lastSet: ClosedSet | undefined;
  readonly names: StageNames;
}

function walledStageLabel(facts: WallFacts): CopyOrData | undefined {
  const set = facts.lastSet;
  if (set === undefined || set.taskKind !== "Evaluation") return undefined;
  if (set.stage === undefined) return undefined;
  return stageLabel(set.stage, facts.names);
}

function walledStageFailed(facts: WallFacts): Copy | undefined {
  const stage = walledStageLabel(facts);
  return stage === undefined
    ? undefined
    : { id: "codes-stage-failed", args: { stage } };
}

export function escalationDetailLine(
  kind: EscalationKind,
  facts: WallFacts,
): Copy | undefined {
  switch (kind) {
    case "WorkFailureEscalated":
      return { id: "codes-detail-work-failure" };
    case "EvaluationFailureEscalated":
      return walledStageFailed(facts);
    case "WorkExecutionUnavailableEscalated":
      return { id: "codes-detail-work-unavailable" };
    case "EvaluationBlockedEscalated":
      return { id: "codes-detail-evaluation-blocked" };
    case "FinalizationUnavailableEscalated":
      return undefined;
  }
}

export function phaseLabel(phase: TicketPhase): Copy {
  switch (phase) {
    case "Pending":
      return { id: "standing-pending" };
    case "Work":
      return { id: "standing-work" };
    case "Evaluation":
      return { id: "standing-evaluation" };
    case "Finalization":
      return { id: "standing-finalization" };
    case "Done":
      return { id: "standing-done" };
    case "Escalated":
      return { id: "standing-escalated" };
    case "Revoked":
      return { id: "standing-revoked" };
  }
}

export function nativeActionKindLabel(kind: NativeActionKind): Copy {
  switch (kind) {
    case "TicketEscalation":
      return { id: "codes-native-escalation" };
    case "EvaluationApproval":
      return { id: "codes-native-evaluation-approval" };
  }
}

export function revokedDependencyLine(
  revokedDependencies: readonly number[],
): Copy | undefined {
  if (revokedDependencies.length === 0) return undefined;
  return {
    id: "codes-revoked-dependencies",
    args: {
      count: revokedDependencies.length,
      tickets: revokedDependencies.join(", "),
    },
  };
}

export function finalizationKindLabel(kind: BriefFinalizationKind): Copy {
  switch (kind) {
    case "GitMerge":
      return { id: "codes-finalization-kind-git-merge" };
    case "PullRequest":
      return { id: "codes-finalization-kind-pull-request" };
    case "None":
      return { id: "codes-finalization-kind-none" };
  }
}

export function finalizationKindEffect(kind: BriefFinalizationKind): Copy {
  switch (kind) {
    case "GitMerge":
      return { id: "codes-finalization-kind-git-merge-effect" };
    case "PullRequest":
      return { id: "codes-finalization-kind-pull-request-effect" };
    case "None":
      return { id: "codes-finalization-kind-none-effect" };
  }
}

export function gitMergeModeLabel(mode: BriefGitMergeMode): Copy {
  switch (mode) {
    case "Push":
      return { id: "codes-merge-mode-push" };
    case "PullRequestMerge":
      return { id: "codes-merge-mode-pull-request" };
  }
}

export function gitMergeModeEffect(mode: BriefGitMergeMode): Copy {
  switch (mode) {
    case "Push":
      return { id: "codes-merge-mode-push-effect" };
    case "PullRequestMerge":
      return { id: "codes-merge-mode-pull-request-effect" };
  }
}

export function gitMergePolicyLabel(policy: BriefGitMergePolicy): Copy {
  switch (policy) {
    case "Direct":
      return { id: "codes-merge-policy-direct" };
    case "Serialized":
      return { id: "codes-merge-policy-serialized" };
    case "Stacked":
      return { id: "codes-merge-policy-stacked" };
  }
}

export function gitMergePolicyEffect(policy: BriefGitMergePolicy): Copy {
  switch (policy) {
    case "Direct":
      return { id: "codes-merge-policy-direct-effect" };
    case "Serialized":
      return { id: "codes-merge-policy-serialized-effect" };
    case "Stacked":
      return { id: "codes-merge-policy-stacked-effect" };
  }
}

type FinalizationOfTarget = BriefFinalizationOf<string | undefined>;

export function finalizationMethodLabel(
  finalization: FinalizationOfTarget,
): Copy {
  return finalization.kind === "GitMerge"
    ? gitMergeModeLabel(finalization.mode)
    : finalizationKindLabel(finalization.kind);
}

export function finalizationLine(finalization: FinalizationOfTarget): Copy {
  const method = finalizationMethodLabel(finalization);
  if (finalization.kind === "None") return method;
  const pushed =
    finalization.kind === "GitMerge" && finalization.mode === "Push";
  if (pushed)
    return finalization.target === undefined
      ? method
      : {
          id: "codes-finalization-onto",
          args: { method, target: finalization.target },
        };
  return {
    id: "codes-finalization-into",
    args: {
      method,
      target: finalization.target ?? {
        id: "codes-finalization-default-branch",
      },
    },
  };
}

export interface ActionEffect {
  readonly effect: Copy;
  readonly more?: Copy;
  readonly offered: boolean;
  readonly refusedBecause?: string;
}

export type ResumeOffer =
  | { readonly kind: "Offered"; readonly point: ResumePoint }
  | { readonly kind: "NoPoint" };

export type WallExits = readonly TicketActionName[];

function resumeEffect(point: ResumePoint): Copy {
  switch (point) {
    case "ResumeWork":
      return { id: "codes-resume-work" };
    case "ResumeRework":
      return { id: "codes-resume-rework" };
    case "ResumeEvaluation":
      return { id: "codes-resume-evaluation" };
    case "ResumeFinalization":
      return { id: "codes-resume-finalization" };
  }
}

function offered(effect: Copy): ActionEffect {
  return { effect, offered: true };
}

export function wallExitLine(exits: WallExits): Copy | undefined {
  const [action, other, ...more] = exits.filter((exit) => exit !== "Resume");
  if (action === undefined || more.length > 0) return undefined;
  return other === undefined
    ? { id: "codes-wall-exit-one", args: { action: ticketActionLabel(action) } }
    : {
        id: "codes-wall-exit-two",
        args: {
          action: ticketActionLabel(action),
          other: ticketActionLabel(other),
        },
      };
}

function resumeRefused(effect: Copy, exits: WallExits): ActionEffect {
  const more = wallExitLine(exits);
  return {
    effect,
    ...(more === undefined ? {} : { more }),
    offered: false,
  };
}

export function resumeActionEffect(
  offer: ResumeOffer,
  exits: WallExits,
): ActionEffect {
  switch (offer.kind) {
    case "NoPoint":
      return resumeRefused({ id: "codes-resume-nothing" }, exits);
    case "Offered":
      return offered(resumeEffect(offer.point));
  }
}

export function ticketActionLabel(action: TicketActionName): Copy {
  switch (action) {
    case "Dispatch":
      return { id: "codes-action-dispatch" };
    case "Resume":
      return { id: "codes-action-resume" };
    case "Revoke":
      return { id: "codes-action-revoke" };
    case "ApproveEvaluation":
      return { id: "codes-action-approve" };
    case "Reject":
      return { id: "codes-action-reject" };
    case "Release":
      return { id: "codes-action-release" };
  }
}

export function ticketActionEffect(
  action: TicketActionName,
  resume: ResumeOffer,
  exits: WallExits = [],
): ActionEffect {
  switch (action) {
    case "Dispatch":
      return offered({ id: "codes-action-dispatch-effect" });
    case "Resume":
      return resumeActionEffect(resume, exits);
    case "Revoke":
      return offered({ id: "codes-action-revoke-effect" });
    case "ApproveEvaluation":
      return offered({ id: "codes-action-approve-evaluation-effect" });
    case "Reject":
      return offered({ id: "codes-action-reject-effect" });
    case "Release":
      return offered({ id: "codes-action-release-effect" });
  }
}

export function operationStateLabel(state: OperationState): Copy {
  switch (state) {
    case "Pending":
      return { id: "codes-state-pending" };
    case "Succeeded":
      return { id: "codes-state-succeeded" };
    case "Refused":
      return { id: "codes-state-refused" };
    case "Answered":
      return { id: "codes-state-answered" };
    case "Cancelled":
      return { id: "codes-state-cancelled" };
  }
}

function operationRefusalIsBoundary(
  code: OperationRefusalCode,
): code is OperationBoundaryRefusalCode {
  return operationBoundaryRefusalCodes.some((known) => known === code);
}

export function operationRefusalLabel(code: OperationRefusalCode): Copy {
  if (operationRefusalIsBoundary(code))
    return operationRefusalBoundaryLabel(code);
  switch (code) {
    case "TicketAlreadyExists":
      return { id: "codes-refusal-ticket-exists" };
    case "DependenciesNotFound":
      return { id: "codes-refusal-dependencies-not-found" };
    case "DependenciesRevoked":
      return { id: "codes-refusal-dependencies-revoked" };
    case "DependencyCycle":
      return { id: "codes-refusal-dependency-cycle" };
    case "SelfDependency":
      return { id: "codes-refusal-self-dependency" };
    case "TicketNotFound":
      return { id: "codes-refusal-ticket-not-found" };
    case "TicketNotPending":
      return { id: "codes-refusal-ticket-not-pending" };
    case "TicketIdentityMismatch":
      return { id: "codes-refusal-ticket-mismatch" };
    case "TicketRevisionStale":
      return { id: "codes-refusal-revision-stale" };
    case "DependenciesIncomplete":
      return { id: "codes-refusal-dependencies-incomplete" };
    case "TicketNotRevocable":
      return { id: "codes-refusal-not-revocable" };
    case "TicketNotResumable":
      return { id: "codes-refusal-not-resumable" };
    case "TaskNotCurrent":
      return { id: "codes-refusal-run-not-current" };
    case "EvaluationNotCurrent":
      return { id: "codes-refusal-evaluation-not-current" };
    case "FinalizationNotCurrent":
      return { id: "codes-refusal-finalization-not-current" };
  }
}

function operationRefusalBoundaryLabel(
  code: OperationBoundaryRefusalCode,
): Copy {
  switch (code) {
    case "AuthoringChanged":
      return { id: "codes-refusal-authoring-changed" };
    case "ConfigurationInvalid":
      return { id: "codes-refusal-configuration-invalid" };
    case "TicketChanged":
      return { id: "codes-refusal-ticket-changed" };
    case "SelectionChanged":
      return { id: "codes-refusal-selection-changed" };
    case "ExecutionSourceUnreadable":
      return { id: "codes-refusal-source-unreadable" };
    case "ExecutionSourceDenied":
      return { id: "codes-refusal-source-denied" };
    case "BriefNamesNoRepository":
      return { id: "codes-refusal-brief-no-repository" };
    case "BriefChecksUncommanded":
      return { id: "codes-refusal-brief-checks-uncommanded" };
    case "ConfigurationFromAnotherRepository":
      return { id: "codes-refusal-configuration-elsewhere" };
    case "SelectionUnknown":
      return { id: "codes-refusal-selection-unknown" };
    case "SelectionUnsupported":
      return { id: "codes-refusal-selection-unsupported" };
    case "ProgramExceedsPlan":
      return { id: "codes-refusal-program-exceeds-plan" };
    case "ProgramSkipsBriefChecks":
      return { id: "codes-refusal-program-skips-checks" };
    case "ProgramStageOutOfPosition":
      return { id: "codes-refusal-program-stage-misplaced" };
    case "OverridesUnsupported":
      return { id: "codes-refusal-overrides-unsupported" };
    case "OverridesUnknown":
      return { id: "codes-refusal-overrides-unknown" };
    case "TicketCapacityReached":
      return { id: "codes-refusal-capacity-reached" };
    case "FinalizationRequestClosed":
      return { id: "codes-refusal-finalization-request-closed" };
    case "OverridesMoveDefinition":
      return { id: "codes-refusal-overrides-move-definition" };
    case "ApprovalAsWork":
      return { id: "codes-refusal-approval-as-work" };
    case "OverridesChangeApprovalRunner":
      return { id: "codes-refusal-overrides-change-approval" };
    case "OverridesReachConnectorWorkload":
      return { id: "codes-refusal-overrides-reach-connector" };
    case "BriefChecksReachConnectorWorkload":
      return { id: "codes-refusal-brief-checks-reach-connector" };
    case "ApprovalNotRunnable":
      return { id: "codes-refusal-approval-not-runnable" };
    case "ApprovalNotAnswerable":
      return { id: "codes-refusal-approval-not-answerable" };
  }
}

export function mutationRefusalLabel(code: MutationRefusalCode): Copy {
  switch (code) {
    case "IdempotencyConflict":
      return { id: "codes-mutation-key-used" };
    case "InvalidMutation":
      return { id: "codes-mutation-invalid" };
    case "MutationNotAdmitted":
      return { id: "codes-mutation-not-admitted" };
    case "OperationNotPending":
      return { id: "codes-mutation-decided" };
    case "ProgramSkipsPlannedEvaluations":
      return { id: "codes-mutation-skips-evaluations" };
    case "ApproverNotAPerson":
      return { id: "codes-mutation-approver-not-a-person" };
    case "NotAnApprover":
      return { id: "codes-mutation-not-an-approver" };
    case "ShownDocumentUnavailable":
      return { id: "codes-mutation-shown-document-unavailable" };
    case "ChangesUnclassified":
      return { id: "codes-mutation-changes-unclassified" };
    case "FeedbackNotAsked":
      return { id: "codes-mutation-feedback-not-asked" };
    case "RejectionWithoutFeedback":
      return { id: "codes-mutation-rejection-without-feedback" };
  }
}

function mutationDeferralCodeOf(
  code: string,
): MutationDeferralCode | undefined {
  return mutationDeferralCodes.find((known) => known === code);
}

export function mutationDeferralLabel(code: string): Copy {
  switch (mutationDeferralCodeOf(code)) {
    case "DispatchBacklog":
      return { id: "codes-deferral-dispatch-backlog" };
    case "MailboxBackpressure":
      return { id: "codes-deferral-mailbox-full" };
    case "MailboxUnavailable":
      return { id: "codes-deferral-mailbox-unavailable" };
    case "ApprovalRuleUnavailable":
      return { id: "codes-deferral-approval-rule-unavailable" };
    case undefined:
      return { id: "codes-deferral-unknown", args: { code } };
  }
}

function mutationRefusalCodeOf(code: string): MutationRefusalCode | undefined {
  return mutationRefusalCodes.find((known) => known === code);
}

export function operationFailureLabel(failure: ApiFailure): Copy {
  switch (failure.outcome) {
    case "Unauthenticated":
      return { id: "codes-failure-signed-out" };
    case "Absent":
      return { id: "codes-failure-absent" };
    case "Retryable":
      return {
        id: "codes-failure-deferring",
        args: { deferral: mutationDeferralLabel(failure.code) },
      };
    case "Unreachable":
      return {
        id: "codes-failure-unreachable",
        args: { reason: failure.reason },
      };
    case "Unreadable":
      return {
        id: "codes-failure-unreadable",
        args: { reason: failure.reason },
      };
    case "Conflict":
    case "Rejected":
    case "Fault": {
      const declined = mutationRefusalCodeOf(failure.code);
      if (declined !== undefined) return mutationRefusalLabel(declined);
      return { id: "codes-failure-refused", args: { code: failure.code } };
    }
  }
}

export interface AbandonWords {
  readonly word: Copy;
  readonly detail?: CopyOrData;
}

export function operationAbandonWords(
  cause: OperationAbandonCause,
): AbandonWords {
  switch (cause.type) {
    case "Deferred":
      return { word: { id: "codes-abandon-deferred" } };
    case "Pending":
      return { word: { id: "codes-abandon-pending" } };
    case "Unaccepted":
      return { word: { id: "codes-abandon-unaccepted" } };
    case "Behind":
      return { word: { id: "codes-abandon-behind" } };
    case "OutOfOrder":
    case "Overstepped":
      return { word: { id: "codes-abandon-unknown" } };
    case "Failed": {
      const { word, detail } = failureWords(cause.failure);
      return {
        word: { id: "codes-abandon-failed", args: { word } },
        ...(detail === undefined ? {} : { detail }),
      };
    }
    case "Thrown":
      return { word: { id: "codes-abandon-thrown" }, detail: cause.reason };
  }
}

function operationSettledLabel(state: OperationState, action: Copy): Copy {
  switch (state) {
    case "Pending":
      return { id: "codes-step-settled-pending", args: { action } };
    case "Succeeded":
      return { id: "codes-step-settled-succeeded", args: { action } };
    case "Refused":
      return { id: "codes-step-settled-refused", args: { action } };
    case "Answered":
      return { id: "codes-step-settled-answered", args: { action } };
    case "Cancelled":
      return { id: "codes-step-settled-cancelled", args: { action } };
  }
}

export interface StepLabel {
  readonly text: Copy;
  readonly detail?: CopyOrData;
  readonly settled: boolean;
  readonly wrong: boolean;
}

export function operationStepLabel(
  step: OperationStep,
  action: TicketActionName,
): StepLabel {
  switch (step.step) {
    case "Submitting":
      return {
        text: { id: "codes-step-submitting" },
        settled: false,
        wrong: false,
      };
    case "Backlogged":
      return {
        text: {
          id: "codes-step-backlogged",
          args: {
            deferral: mutationDeferralLabel(step.code),
            seconds: step.retryAfterSeconds,
          },
        },
        settled: false,
        wrong: false,
      };
    case "Following":
      return {
        text: { id: "codes-step-following" },
        settled: false,
        wrong: false,
      };
    case "Confirming":
      return {
        text: { id: "codes-step-confirming" },
        settled: false,
        wrong: false,
      };
    case "Settled": {
      const settled = operationSettledLabel(
        step.state,
        ticketActionLabel(action),
      );
      return {
        text:
          step.refusal === undefined
            ? settled
            : {
                id: "codes-step-settled-refusal",
                args: {
                  settled,
                  refusal: operationRefusalLabel(step.refusal.type),
                },
              },
        settled: true,
        wrong: step.state !== "Succeeded",
      };
    }
    case "Abandoned": {
      const { word, detail } = operationAbandonWords(step.cause);
      return {
        text: word,
        ...(detail === undefined ? {} : { detail }),
        settled: true,
        wrong: true,
      };
    }
  }
}
