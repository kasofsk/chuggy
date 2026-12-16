import {
  briefFinalizationOpensProposal,
  type BriefFinalizationOf,
} from "../contract/brief.ts";
import type { FinalizationUnavailableKind } from "../contract/rosters.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import { asBoundedText } from "./boundedText.ts";
import type { FinalizationOutcome } from "./projectCommand.ts";
import type { Lifecycle, Partition, RecoveryEpoch } from "./projectStore.ts";
import type { QueueFailedChecks } from "./queueFailedChecks.ts";
import type { CredentialMintEvidence } from "./repositoryReadEvidence.ts";

declare const finalizationAttemptIdBrand: unique symbol;
declare const commitPermitIdBrand: unique symbol;
declare const inputBundleIdBrand: unique symbol;
declare const repositoryIdBrand: unique symbol;
declare const finalizerOwnerIdBrand: unique symbol;
declare const gitRefNameBrand: unique symbol;
declare const gitObjectIdBrand: unique symbol;
declare const repositoryCredentialBrand: unique symbol;

export type FinalizationAttemptId = string & {
  readonly [finalizationAttemptIdBrand]: true;
};

export type CommitPermitId = string & {
  readonly [commitPermitIdBrand]: true;
};

export type InputBundleId = string & { readonly [inputBundleIdBrand]: true };

export type RepositoryId = string & { readonly [repositoryIdBrand]: true };

export type FinalizerOwnerId = string & {
  readonly [finalizerOwnerIdBrand]: true;
};

export type GitRefName = string & { readonly [gitRefNameBrand]: true };

export type GitObjectId = string & { readonly [gitObjectIdBrand]: true };

export type RepositoryCredential = string & {
  readonly [repositoryCredentialBrand]: true;
};

export const finalizerIdentityCharsMax = 256;

export const repositoryCredentialCharsMax = 4_096;

export const gitRefNameCharsMax = 256;

export const allGitObjectIdChars: readonly number[] = [40, 64];

export const conflictPathsMax = 256;

export function gitObjectIdPattern(): string {
  return `^(${allGitObjectIdChars.map((chars) => `[0-9a-f]{${String(chars)}}`).join("|")})$`;
}

export function asFinalizationAttemptId(value: string): FinalizationAttemptId {
  return asBoundedText(
    value,
    "finalization attempt",
    finalizerIdentityCharsMax,
  ) as FinalizationAttemptId;
}

export function asCommitPermitId(value: string): CommitPermitId {
  return asBoundedText(
    value,
    "commit permit",
    finalizerIdentityCharsMax,
  ) as CommitPermitId;
}

export function asInputBundleId(value: string): InputBundleId {
  return asBoundedText(
    value,
    "input bundle",
    finalizerIdentityCharsMax,
  ) as InputBundleId;
}

export function asRepositoryId(value: string): RepositoryId {
  return asBoundedText(
    value,
    "repository",
    finalizerIdentityCharsMax,
  ) as RepositoryId;
}

export function asFinalizerOwnerId(value: string): FinalizerOwnerId {
  return asBoundedText(
    value,
    "finalizer owner",
    finalizerIdentityCharsMax,
  ) as FinalizerOwnerId;
}

export function asGitRefName(value: string): GitRefName {
  return asBoundedText(value, "ref name", gitRefNameCharsMax) as GitRefName;
}

export const gitRefNamePrefix = "refs/heads/";

function gitRefNameHasInvalidCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f || "~^:?*[\\]".includes(character))
      return true;
  }
  return false;
}

export const gitStackRefPrefix = "refs/heads/chuggy/stack/";

export function parsedGitRefName(value: unknown): GitRefName | undefined {
  if (
    typeof value !== "string" ||
    !value.startsWith(gitRefNamePrefix) ||
    value.startsWith(gitStackRefPrefix) ||
    `${value}/` === gitStackRefPrefix ||
    value.endsWith("/") ||
    value.endsWith(".") ||
    value.includes("..") ||
    value.includes("@{") ||
    gitRefNameHasInvalidCharacter(value) ||
    value
      .split("/")
      .some(
        (part) =>
          part.length === 0 || part.startsWith(".") || part.endsWith(".lock"),
      )
  )
    return undefined;
  try {
    return asGitRefName(value);
  } catch {
    return undefined;
  }
}

export function asGitObjectId(value: string): GitObjectId {
  if (!new RegExp(gitObjectIdPattern(), "u").test(value)) {
    throw new RangeError(
      `object id: ${String(value.length)} characters is not a width git addresses an object at`,
    );
  }
  return value as GitObjectId;
}

const repositoryCredentialControl = /\p{Cc}/u;

export function asRepositoryCredential(value: string): RepositoryCredential {
  const bounded = asBoundedText(
    value,
    "repository credential",
    repositoryCredentialCharsMax,
  );
  if (repositoryCredentialControl.test(bounded))
    throw new RangeError("repository credential: holds a control character");
  return bounded as RepositoryCredential;
}

export type FinalizationRequestState =
  "Open" | "Registered" | "Fulfilled" | "Invalidated";

export const allFinalizationRequestStates: readonly FinalizationRequestState[] =
  ["Open", "Registered", "Fulfilled", "Invalidated"];

export type FinalizationRequestKind = "RunFinalizer";

export const allFinalizationRequestKinds: readonly FinalizationRequestKind[] = [
  "RunFinalizer",
];

export type IntegrationStrategy = "Merge";

export const allIntegrationStrategies: readonly IntegrationStrategy[] = [
  "Merge",
];

export type FinalizationAttemptOutcome = "Prepared" | "Failed" | "Landed";

export const allFinalizationAttemptOutcomes: readonly FinalizationAttemptOutcome[] =
  ["Prepared", "Failed", "Landed"];

export type FinalizationFailureKind =
  | "MergeConflict"
  | "PreparationFailed"
  | "QueueChecksFailed"
  | "RecheckRequired"
  | "Restack";

export const allFinalizationFailureKinds: readonly FinalizationFailureKind[] = [
  "MergeConflict",
  "PreparationFailed",
  "QueueChecksFailed",
  "RecheckRequired",
  "Restack",
];

export type FinalizationRecheckReason =
  "TargetMoved" | "StackTreeDiffers" | "MergedTreeDiffers";

export const allFinalizationRecheckReasons: readonly FinalizationRecheckReason[] =
  ["TargetMoved", "StackTreeDiffers", "MergedTreeDiffers"];

export type CommitPermitState = "Granted" | "Concluded";

export const allCommitPermitStates: readonly CommitPermitState[] = [
  "Granted",
  "Concluded",
];

export type ReconciliationVerdict = "Promoted" | "NotPromoted" | "Unreadable";

export const allReconciliationVerdicts: readonly ReconciliationVerdict[] = [
  "Promoted",
  "NotPromoted",
  "Unreadable",
];

export type InputBundleReferenceKind =
  | "ResultManifest"
  | "ConfigurationRevision"
  | "Repository"
  | "FinalizationAttempt"
  | "ConflictManifest"
  | "TargetCommit"
  | "TargetCommitRef"
  | "ProjectArtifact"
  | "ChangeBase"
  | "DependencyResult"
  | "DependencyAncestor"
  | "DependencyNotAncestor"
  | "Recheck"
  | "ExpectedTree"
  | "ChangeIdentity";

export const allInputBundleReferenceKinds: readonly InputBundleReferenceKind[] =
  [
    "ResultManifest",
    "ConfigurationRevision",
    "Repository",
    "FinalizationAttempt",
    "ConflictManifest",
    "TargetCommit",
    "TargetCommitRef",
    "ProjectArtifact",
    "ChangeBase",
    "DependencyResult",
    "DependencyAncestor",
    "DependencyNotAncestor",
    "Recheck",
    "ExpectedTree",
    "ChangeIdentity",
  ];

export const inputBundleReferencesMax = 1_024;

export interface InputBundleReference {
  readonly kind: InputBundleReferenceKind;
  readonly reference: string;
  readonly digest?: string;
}

export interface InputBundle {
  readonly bundle: InputBundleId;
  readonly digest: string;
  readonly references: readonly InputBundleReference[];
}

export type GitEvidence =
  | "RemoteUnreachable"
  | "RemoteDenied"
  | "RefUnreadable"
  | "ObjectMissing"
  | "IntegrationFailed"
  | "PromotionTimedOut"
  | "RemoteDeclined"
  | "WorkflowsRefused";

export const allGitEvidence: readonly GitEvidence[] = [
  "RemoteUnreachable",
  "RemoteDenied",
  "RefUnreadable",
  "ObjectMissing",
  "IntegrationFailed",
  "PromotionTimedOut",
  "RemoteDeclined",
  "WorkflowsRefused",
];

export type PromotionDecline = Extract<
  GitEvidence,
  "RemoteDeclined" | "WorkflowsRefused"
>;

export const allPromotionDeclines: readonly PromotionDecline[] = [
  "RemoteDeclined",
  "WorkflowsRefused",
];

export function promotionDeclineOf(
  evidence: GitEvidence,
): PromotionDecline | undefined {
  return allPromotionDeclines.find((declined) => declined === evidence);
}

export const finalizerAuthorityKind = "Finalizer";

export const finalizerKeyVersion = "finalizer-v1";

export interface RepositoryBinding {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly targetRef?: GitRefName;
  readonly credentialReference?: string;
}

export function repositoryBindingNarrowed(
  binding: RepositoryBinding,
  ref: GitRefName | undefined,
): RepositoryBinding {
  return ref === undefined ? binding : { ...binding, targetRef: ref };
}

export function repositoryBindingWidened(
  binding: RepositoryBinding,
): RepositoryBinding {
  const { targetRef, ...widened } = binding;
  return targetRef === undefined ? binding : widened;
}

export async function repositoryTargetObserved(
  git: Pick<GitPromotionPort, "observeTarget">,
  binding: RepositoryBinding,
  branch: GitRefName | undefined,
): Promise<TargetObserved> {
  const observed = await git.observeTarget(
    repositoryBindingNarrowed(binding, branch),
  );
  if (branch === undefined || observed.observed === "Target") return observed;
  if (observed.evidence !== "RefUnreadable") return observed;
  const base = await git.observeTarget(binding);
  return base.observed === "Target"
    ? {
        observed: "Target",
        target: {
          ref: branch,
          commit: base.target.commit,
          baseRef: base.target.ref,
        },
      }
    : base;
}

export interface ObservedTarget {
  readonly ref: GitRefName;
  readonly commit: GitObjectId;
  readonly baseRef?: GitRefName;
}

export interface FinalizationClaim {
  readonly partition: Partition;
  readonly request: string;
  readonly ticket: TicketId;
  readonly authorizingSeq: number;
  readonly requestGeneration: number;
  readonly claimGeneration: number;
  readonly state: FinalizationRequestState;
  readonly kind: FinalizationRequestKind;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly owner: FinalizerOwnerId;
}

export interface FinalizationAttempt {
  readonly attempt: FinalizationAttemptId;
  readonly request: string;
  readonly ticket: TicketId;
  readonly repository: RepositoryId;
  readonly target: ObservedTarget;
  readonly strategy: IntegrationStrategy;
  readonly configurationRevision: string;
  readonly configurationDigest: string;
  readonly outcome: FinalizationAttemptOutcome;
  readonly candidate?: GitObjectId;
  readonly failureKind?: FinalizationFailureKind;
  readonly attemptDigest: string;
}

export interface CommitPermit {
  readonly permit: CommitPermitId;
  readonly attempt: FinalizationAttemptId;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly lifecycleGeneration: number;
  readonly state: CommitPermitState;
}

export interface FinalizationReconciliation {
  readonly permit: CommitPermitId;
  readonly candidate: GitObjectId;
  readonly target: GitRefName;
  readonly verdict: ReconciliationVerdict;
  readonly observed?: GitObjectId;
  readonly declined?: PromotionDecline;
}

export const allClosingLifecycles: readonly Lifecycle[] = [
  "Deleting",
  "Retention",
];

export interface FinalizationView {
  readonly claim: FinalizationClaim;
  readonly lifecycle: Lifecycle;
  readonly repository?: RepositoryBinding;
  readonly targetBranch?: GitRefName;
  readonly finalization?: BriefFinalizationOf<GitRefName>;
  readonly observedTarget?: ObservedTarget;
  readonly observedWorkBranch?: ObservedTarget;
  readonly proposalBase?: TargetObserved;
  readonly pipelinesWritable?: boolean;
  readonly attempt?: FinalizationAttempt;
  readonly permit?: CommitPermit;
  readonly reconciliation?: FinalizationReconciliation;
  readonly heldPermit?: CommitPermitId;
  readonly attemptsMade: number;
}

export type FinalizationHoldKind =
  | "RepositoryUnbound"
  | "TargetUnreadable"
  | "PreparationRestartsExhausted"
  | "ReconciliationUnreadable"
  | "ContradictoryEvidence"
  | "ProposalRefused"
  | "ProposalUnavailable"
  | "ProposalDenied"
  | "ProposalBaseUnreadable"
  | "ProposalBaseIsHead"
  | "ProposalEvidenceUnstorable"
  | "ProposalCreationsExhausted"
  | "ProposalAbsent"
  | "ProposalHeadMoved"
  | "ProposalMergeBlocked"
  | "ProposalMergesExhausted"
  | "ProposalUnaddressed"
  | "PromotionDeclined"
  | "PromotionWorkflowsRefused"
  | "ProposalQueued"
  | "ProposalQueueChecksFailed"
  | "ProposalQueueTimedOut"
  | "ProposalDequeued"
  | "RecheckReworksExhausted"
  | "TargetPathsRefused";

export const allFinalizationHoldKinds: readonly FinalizationHoldKind[] = [
  "RepositoryUnbound",
  "TargetUnreadable",
  "PreparationRestartsExhausted",
  "ReconciliationUnreadable",
  "ContradictoryEvidence",
  "ProposalRefused",
  "ProposalUnavailable",
  "ProposalDenied",
  "ProposalBaseUnreadable",
  "ProposalBaseIsHead",
  "ProposalEvidenceUnstorable",
  "ProposalCreationsExhausted",
  "ProposalAbsent",
  "ProposalHeadMoved",
  "ProposalMergeBlocked",
  "ProposalMergesExhausted",
  "ProposalUnaddressed",
  "PromotionDeclined",
  "PromotionWorkflowsRefused",
  "ProposalQueued",
  "ProposalQueueChecksFailed",
  "ProposalQueueTimedOut",
  "ProposalDequeued",
  "RecheckReworksExhausted",
  "TargetPathsRefused",
];

export type FinalizationConclusion =
  | { readonly outcome: Extract<FinalizationOutcome, "FinalizationSucceeded"> }
  | {
      readonly outcome: Extract<FinalizationOutcome, "FinalizationNeedsWork">;
      readonly kind: FinalizationFailureKind;
    }
  | {
      readonly outcome: Extract<
        FinalizationOutcome,
        "FinalizationResultUnavailable"
      >;
      readonly kind: FinalizationUnavailableKind;
    };

export type FinalizationDecision =
  | {
      readonly decide: "Prepare";
      readonly target: ObservedTarget;
      readonly restartsSpent: number;
    }
  | { readonly decide: "Abort"; readonly target: ObservedTarget }
  | { readonly decide: "Promote"; readonly attempt: FinalizationAttemptId }
  | { readonly decide: "Reconcile"; readonly permit: CommitPermitId }
  | { readonly decide: "Propose" }
  | { readonly decide: "Conclude"; readonly conclusion: FinalizationConclusion }
  | { readonly decide: "Hold"; readonly hold: FinalizationHoldKind }
  | { readonly decide: "Settled" };

function finalizationNextAssertView(view: FinalizationView): void {
  const { attempt, permit, attemptsMade } = view;
  if (!Number.isSafeInteger(attemptsMade) || attemptsMade < 0) {
    throw new RangeError("finalization view: attemptsMade is not a count");
  }
  if (attempt !== undefined && attemptsMade < 1) {
    throw new RangeError(
      "finalization view: an attempt is present and no attempt was counted",
    );
  }
  if (attempt !== undefined && attempt.request !== view.claim.request) {
    throw new RangeError(
      "finalization view: the attempt answers another request",
    );
  }
  if (
    attempt !== undefined &&
    (attempt.outcome === "Failed") === (attempt.candidate !== undefined)
  ) {
    throw new RangeError(
      "finalization view: a prepared or landed attempt pins no candidate, or a failed one pins one",
    );
  }
  if (
    attempt !== undefined &&
    (attempt.outcome === "Failed") !== (attempt.failureKind !== undefined)
  ) {
    throw new RangeError(
      "finalization view: a failed attempt names no kind, or a prepared one names one",
    );
  }
  if (
    permit !== undefined &&
    attempt !== undefined &&
    permit.attempt !== attempt.attempt
  ) {
    throw new RangeError("finalization view: the permit names another attempt");
  }
  if (permit !== undefined && attempt?.outcome === "Landed") {
    throw new RangeError(
      "finalization view: a permit was granted for an attempt that landed nothing",
    );
  }
  finalizationNextAssertReading(view);
}

function finalizationNextAssertReading(view: FinalizationView): void {
  const { attempt, permit, reconciliation } = view;
  if (permit === undefined && reconciliation !== undefined) {
    throw new RangeError(
      "finalization view: a reconciliation is present with no permit to conclude",
    );
  }
  if (
    permit !== undefined &&
    reconciliation !== undefined &&
    reconciliation.permit !== permit.permit
  ) {
    throw new RangeError(
      "finalization view: the reconciliation concludes another permit",
    );
  }
  if (
    reconciliation?.declined !== undefined &&
    reconciliation.verdict === "Promoted"
  ) {
    throw new RangeError(
      "finalization view: a declined push is read as promoted",
    );
  }
  if (
    reconciliation?.verdict === "NotPromoted" &&
    reconciliation.observed === undefined &&
    reconciliation.declined === undefined &&
    attempt?.target.baseRef === undefined
  ) {
    throw new RangeError(
      "finalization view: a ref read as absent concludes with no decline beside it over a target that was held",
    );
  }
  if (view.heldPermit !== undefined && view.heldPermit === permit?.permit) {
    throw new RangeError(
      "finalization view: the permit an earlier request holds is this request's own",
    );
  }
}

function finalizationNextRestart(
  config: FinalizerConfig,
  view: FinalizationView,
): FinalizationDecision {
  const target = view.observedTarget;
  if (target === undefined) return { decide: "Hold", hold: "TargetUnreadable" };
  if (allClosingLifecycles.includes(view.lifecycle)) {
    return { decide: "Abort", target };
  }
  const restartsSpent = view.attemptsMade > 0 ? view.attemptsMade - 1 : 0;
  if (restartsSpent >= config.preparationRestartsMax) {
    return { decide: "Hold", hold: "PreparationRestartsExhausted" };
  }
  return { decide: "Prepare", target, restartsSpent };
}

function finalizationNextNotPromoted(
  config: FinalizerConfig,
  view: FinalizationView,
  reconciliation: FinalizationReconciliation,
): FinalizationDecision {
  const declined = reconciliation.declined;
  if (
    declined === undefined ||
    allClosingLifecycles.includes(view.lifecycle) ||
    (reconciliation.observed !== undefined &&
      reconciliation.observed !== view.attempt?.target.commit)
  ) {
    return finalizationNextRestart(config, view);
  }
  switch (declined) {
    case "WorkflowsRefused":
      return { decide: "Hold", hold: "PromotionWorkflowsRefused" };
    case "RemoteDeclined": {
      const next = finalizationNextRestart(config, view);
      return next.decide === "Hold" &&
        next.hold === "PreparationRestartsExhausted"
        ? { decide: "Hold", hold: "PromotionDeclined" }
        : next;
    }
    default:
      return assertNever(declined);
  }
}

function finalizationNextPromoted(
  view: FinalizationView,
): FinalizationDecision {
  if (briefFinalizationOpensProposal(view.finalization)) {
    return { decide: "Propose" };
  }
  return {
    decide: "Conclude",
    conclusion: { outcome: "FinalizationSucceeded" },
  };
}

function finalizationNextUnderPermit(
  config: FinalizerConfig,
  view: FinalizationView,
  permit: CommitPermit,
): FinalizationDecision {
  const reconciliation = view.reconciliation;
  if (permit.state === "Concluded") {
    if (
      reconciliation === undefined ||
      reconciliation.verdict === "Unreadable"
    ) {
      return { decide: "Hold", hold: "ContradictoryEvidence" };
    }
    if (reconciliation.verdict === "Promoted") {
      return finalizationNextPromoted(view);
    }
    return finalizationNextNotPromoted(config, view, reconciliation);
  }
  if (reconciliation === undefined) {
    return { decide: "Reconcile", permit: permit.permit };
  }
  if (reconciliation.verdict === "Unreadable") {
    return { decide: "Hold", hold: "ReconciliationUnreadable" };
  }
  return { decide: "Hold", hold: "ContradictoryEvidence" };
}

function finalizationNextBeforePermit(
  config: FinalizerConfig,
  view: FinalizationView,
): FinalizationDecision {
  const attempt = view.attempt;
  if (attempt?.outcome === "Landed") {
    return {
      decide: "Conclude",
      conclusion: { outcome: "FinalizationSucceeded" },
    };
  }
  if (attempt?.outcome === "Failed" && attempt.failureKind !== undefined) {
    return {
      decide: "Conclude",
      conclusion: {
        outcome: "FinalizationNeedsWork",
        kind: attempt.failureKind,
      },
    };
  }
  const aborting = view.observedTarget ?? attempt?.target;
  if (allClosingLifecycles.includes(view.lifecycle)) {
    return aborting === undefined
      ? { decide: "Hold", hold: "TargetUnreadable" }
      : { decide: "Abort", target: aborting };
  }
  if (view.heldPermit !== undefined) {
    return { decide: "Hold", hold: "ReconciliationUnreadable" };
  }
  const base = view.proposalBase;
  if (base !== undefined) {
    if (base.observed !== "Target")
      return { decide: "Hold", hold: "ProposalBaseUnreadable" };
    if (base.target.ref === view.targetBranch)
      return { decide: "Hold", hold: "ProposalBaseIsHead" };
  }
  const target = view.observedTarget;
  if (target === undefined) return { decide: "Hold", hold: "TargetUnreadable" };
  if (attempt === undefined) {
    return { decide: "Prepare", target, restartsSpent: 0 };
  }
  if (
    attempt.target.commit !== target.commit ||
    attempt.target.ref !== target.ref
  ) {
    return finalizationNextRestart(config, view);
  }
  return { decide: "Promote", attempt: attempt.attempt };
}

export function finalizationNext(
  config: FinalizerConfig,
  view: FinalizationView,
): FinalizationDecision {
  finalizationNextAssertView(view);
  if (view.claim.state === "Fulfilled" || view.claim.state === "Invalidated") {
    return { decide: "Settled" };
  }
  if (view.finalization?.kind === "None") {
    return {
      decide: "Conclude",
      conclusion: { outcome: "FinalizationSucceeded" },
    };
  }
  if (view.repository === undefined) {
    return { decide: "Hold", hold: "RepositoryUnbound" };
  }
  const permit = view.permit;
  if (permit !== undefined) {
    return finalizationNextUnderPermit(config, view, permit);
  }
  return finalizationNextBeforePermit(config, view);
}

export type TargetObserved =
  | { readonly observed: "Target"; readonly target: ObservedTarget }
  | { readonly observed: "Unreadable"; readonly evidence: GitEvidence };

export const candidateFilesMax = 1_024;

export const candidateBytesMax = 64 * 1024 * 1024;

export const candidateExecutionsMax = 256;

export interface CandidateFile {
  readonly path: string;
  readonly content: Uint8Array;
}

export interface CandidatePreparation {
  readonly repository: RepositoryBinding;
  readonly ticket: TicketId;
  readonly bundle: InputBundleId;
  readonly base: ObservedTarget;
  readonly files: readonly CandidateFile[];
}

export interface CandidateSourcePreparation {
  readonly repository: RepositoryBinding;
  readonly ref: GitRefName;
  readonly commit: GitObjectId;
  readonly base: GitObjectId;
}

export type CandidatePrepared =
  | { readonly prepared: "Candidate"; readonly candidate: GitObjectId }
  | { readonly prepared: "Failed"; readonly evidence: GitEvidence };

export type CandidateSourcePrepared =
  CandidatePrepared | { readonly prepared: "Undescended" };

export interface CandidateMerging {
  readonly title: string;
  readonly work: GitRefName;
}

export interface CandidateIntegration {
  readonly repository: RepositoryBinding;
  readonly target: ObservedTarget;
  readonly candidate: GitObjectId;
  readonly strategy: IntegrationStrategy;
  readonly merging?: CandidateMerging;
}

export interface ConflictSummary {
  readonly paths: readonly string[];
  readonly truncated: boolean;
}

export type CandidateIntegrated =
  | {
      readonly integrated: "Candidate";
      readonly candidate: GitObjectId;
      readonly tree: GitObjectId;
    }
  | {
      readonly integrated: "Conflicted";
      readonly conflict: ConflictSummary;
      readonly base?: GitObjectId;
    }
  | { readonly integrated: "Failed"; readonly evidence: GitEvidence };

export interface StackFolding {
  readonly repository: RepositoryBinding;
  readonly tip: ObservedTarget;
  readonly beneath: readonly GitObjectId[];
  readonly candidate: GitObjectId;
}

export interface StackMinting extends StackFolding {
  readonly ref: GitRefName;
}

export type StackFolded =
  | {
      readonly folded: "Stack";
      readonly commit: GitObjectId;
      readonly tree: GitObjectId;
    }
  | { readonly folded: "Conflicted" }
  | { readonly folded: "Failed"; readonly evidence: GitEvidence };

export type StackMinted =
  | {
      readonly minted: "Stack";
      readonly commit: GitObjectId;
      readonly tree: GitObjectId;
    }
  | { readonly minted: "Conflicted" }
  | { readonly minted: "Failed"; readonly evidence: GitEvidence };

export type StackRemoved =
  | { readonly removed: "Removed" }
  | { readonly removed: "Failed"; readonly evidence: GitEvidence };

export interface CandidatePromotion {
  readonly repository: RepositoryBinding;
  readonly permit: CommitPermitId;
  readonly target: ObservedTarget;
  readonly candidate: GitObjectId;
}

export type CandidatePromoted =
  | { readonly promoted: "Advanced" }
  | { readonly promoted: "Rejected"; readonly observed: GitObjectId }
  | { readonly promoted: "Ambiguous"; readonly evidence: GitEvidence };

export interface AncestryProof {
  readonly repository: RepositoryBinding;
  readonly ref: GitRefName;
  readonly candidate: GitObjectId;
}

export type AncestryProved =
  | { readonly proved: "Ancestor"; readonly observed: GitObjectId }
  | { readonly proved: "NotAncestor"; readonly observed: GitObjectId }
  | { readonly proved: "Absent" }
  | { readonly proved: "Unreadable"; readonly evidence: GitEvidence };

export interface CandidateHeldQuestion {
  readonly repository: RepositoryBinding;
  readonly target: ObservedTarget;
  readonly candidate: GitObjectId;
}

export interface PathsDifferingQuestion extends CandidateHeldQuestion {
  readonly paths: readonly string[];
}

export type PathsDiffering =
  | { readonly read: "Paths"; readonly differing: ConflictSummary }
  | { readonly read: "Unread" };

export type CandidateHeld = "Held" | "Unheld" | "Unread";

export type TargetContained = "Contained" | "Uncontained" | "Unread";

export interface HeadAdoptionQuestion {
  readonly repository: RepositoryBinding;
  readonly pinned: GitObjectId;
  readonly head: GitObjectId;
  readonly headRef: GitRefName;
  readonly baseRef: GitRefName;
}

export type HeadAdoption = "Adoptable" | "Unadoptable" | "Unread";

export interface GitPromotionPort {
  observeTarget(repository: RepositoryBinding): Promise<TargetObserved>;

  prepareCandidate(
    preparation: CandidatePreparation,
  ): Promise<CandidatePrepared>;

  prepareSource(
    preparation: CandidateSourcePreparation,
  ): Promise<CandidateSourcePrepared>;

  proveCandidateHeld(question: CandidateHeldQuestion): Promise<CandidateHeld>;

  proveTargetContained(
    question: CandidateHeldQuestion,
  ): Promise<TargetContained>;

  readPathsDiffering(question: PathsDifferingQuestion): Promise<PathsDiffering>;

  integrateCandidate(
    integration: CandidateIntegration,
  ): Promise<CandidateIntegrated>;

  mintStack(minting: StackMinting): Promise<StackMinted>;

  foldStack(folding: StackFolding): Promise<StackFolded>;

  removeStack(removal: {
    readonly repository: RepositoryBinding;
    readonly ref: GitRefName;
    readonly commit: GitObjectId;
  }): Promise<StackRemoved>;

  removeUnrecordedStack(removal: {
    readonly repository: RepositoryBinding;
    readonly ref: GitRefName;
    readonly candidate: GitObjectId;
  }): Promise<StackRemoved>;

  promoteCandidate(promotion: CandidatePromotion): Promise<CandidatePromoted>;

  proveCandidateAncestry(proof: AncestryProof): Promise<AncestryProved>;

  proveHeadAdoptable(question: HeadAdoptionQuestion): Promise<HeadAdoption>;

  readCommitTree(question: {
    readonly repository: RepositoryBinding;
    readonly commit: GitObjectId;
  }): Promise<GitObjectId | undefined>;
}

export type CredentialResolved =
  | {
      readonly resolved: "Credential";
      readonly credential: RepositoryCredential;
    }
  | {
      readonly resolved: "Denied";
      readonly evidence?: CredentialMintEvidence;
    }
  | {
      readonly resolved: "Unavailable";
      readonly evidence?: CredentialMintEvidence;
    };

export interface RepositoryCredentialPort {
  credential(repository: RepositoryBinding): Promise<CredentialResolved>;
}

export interface FinalizerConfig {
  readonly requestClaimLeaseSecs: number;
  readonly requestsPerPassMax: number;
  readonly claimStepsPerPassMax: number;
  readonly holdPassesMax: number;
  readonly preparationRestartsMax: number;
  readonly preparationsPerPassMax: number;
  readonly promotionsPerPassMax: number;
  readonly reconciliationsPerPassMax: number;
  readonly heldPermitsPerPassMax: number;
  readonly proposalsPerPassMax: number;
  readonly proposalCreationsMax: number;
  readonly proposalReconciliationsMax: number;
  readonly proposalMergesMax: number;
  readonly proposalMergeReadingsMax: number;
  readonly proposalUpdatesMax: number;
  readonly proposalQueueReworksMax: number;
}

export const finalizerDefaults: FinalizerConfig = {
  requestClaimLeaseSecs: 30,
  requestsPerPassMax: 32,
  claimStepsPerPassMax: 8,
  holdPassesMax: 10,
  preparationRestartsMax: 3,
  preparationsPerPassMax: 8,
  promotionsPerPassMax: 8,
  reconciliationsPerPassMax: 32,
  heldPermitsPerPassMax: 32,
  proposalsPerPassMax: 8,
  proposalCreationsMax: 3,
  proposalReconciliationsMax: 3,
  proposalMergesMax: 3,
  proposalMergeReadingsMax: 3,
  proposalUpdatesMax: 3,
  proposalQueueReworksMax: 2,
};

const finalizerBounds = Object.keys(
  finalizerDefaults,
) as readonly (keyof FinalizerConfig)[];

export function checkedFinalizerConfig(
  config: FinalizerConfig,
): FinalizerConfig {
  for (const name of finalizerBounds) {
    const value: number = config[name];
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new RangeError(
        `finalizer configuration: ${name} must be a positive safe integer`,
      );
    }
  }
  return config;
}

export const finalizationHoldsUnwaited: readonly FinalizationUnavailableKind[] =
  ["TargetPathsRefused"];

export function finalizationHoldPassesMax(
  config: FinalizerConfig,
  kind: FinalizationUnavailableKind,
): number {
  return finalizationHoldsUnwaited.includes(kind) ? 1 : config.holdPassesMax;
}

export interface PermitRequest {
  readonly claim: FinalizationClaim;
  readonly attempt: FinalizationAttemptId;
}

export type PermitRefusal =
  | "Fenced"
  | "ProjectClosed"
  | "PermitLive"
  | "PermitSpent"
  | "AttemptUnprepared";

export const allPermitRefusals: readonly PermitRefusal[] = [
  "Fenced",
  "ProjectClosed",
  "PermitLive",
  "PermitSpent",
  "AttemptUnprepared",
];

export type PermitGranted =
  | { readonly granted: "Permit"; readonly permit: CommitPermit }
  | { readonly granted: "Refused"; readonly refusal: PermitRefusal };

export interface ReconciliationRecord {
  readonly partition: Partition;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly reconciliation: FinalizationReconciliation;
}

export type Reconciled =
  | { readonly recorded: "Concluded" }
  | { readonly recorded: "Held" }
  | { readonly recorded: "Refused" };

export interface HeldPermit {
  readonly partition: Partition;
  readonly permit: CommitPermitId;
  readonly repository: RepositoryBinding;
  readonly target: GitRefName;
  readonly baseRef?: GitRefName;
  readonly candidate: GitObjectId;
  readonly declined?: PromotionDecline;
}

export interface FinalizationHoldRecord {
  readonly claim: FinalizationClaim;
  readonly kind?: FinalizationUnavailableKind;
  readonly refused?: ConflictSummary;
  readonly failedChecks?: QueueFailedChecks;
}

export type FinalizationHeld =
  | { readonly held: "Recorded"; readonly passes: number }
  | { readonly held: "UnknownRequest" }
  | { readonly held: "BindingMismatch" };

export interface FinalizationOffer {
  readonly claim: FinalizationClaim;
  readonly attempt?: FinalizationAttemptId;
  readonly conclusion: FinalizationConclusion;
}

export type FinalizationSubmitted =
  | { readonly submitted: "Submitted"; readonly operation: string }
  | { readonly submitted: "AlreadySubmitted"; readonly operation: string }
  | { readonly submitted: "UnknownRequest" }
  | { readonly submitted: "BindingMismatch" }
  | { readonly submitted: "NotAdmitted" };

export interface FinalizerStore {
  claimRequests(
    owner: FinalizerOwnerId,
    epoch: RecoveryEpoch,
    requestsMax: number,
    leaseSecs: number,
  ): Promise<readonly FinalizationClaim[]>;

  claimUnattempted(
    owner: FinalizerOwnerId,
    epoch: RecoveryEpoch,
    partition: Partition,
    ticket: TicketId,
    leaseSecs: number,
  ): Promise<FinalizationClaim | undefined>;

  extendClaim(claim: FinalizationClaim, leaseSecs: number): Promise<boolean>;

  durableView(claim: FinalizationClaim): Promise<FinalizationView | undefined>;

  grantPermit(request: PermitRequest): Promise<PermitGranted>;

  recordReconciliation(record: ReconciliationRecord): Promise<Reconciled>;

  heldPermits(
    epoch: RecoveryEpoch,
    permitsMax: number,
  ): Promise<readonly HeldPermit[]>;

  recordHold(record: FinalizationHoldRecord): Promise<FinalizationHeld>;

  submitResult(offer: FinalizationOffer): Promise<FinalizationSubmitted>;

  settleClaim(claim: FinalizationClaim): Promise<boolean>;

  releaseClaim(claim: FinalizationClaim): Promise<boolean>;

  reclaimLapsed(epoch: RecoveryEpoch, requestsMax: number): Promise<number>;

  reclaimStaleEpoch(epoch: RecoveryEpoch, requestsMax: number): Promise<number>;
}
