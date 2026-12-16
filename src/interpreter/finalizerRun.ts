import { briefFinalizationOpensProposal } from "../contract/brief.ts";
import {
  finalizationUnavailableKinds,
  type FinalizationUnavailableKind,
} from "../contract/rosters.ts";
import { assertNever } from "../domain/assertNever.ts";
import {
  asChangeProposalRequestIdentity,
  changeProposalAddressed,
  changeProposalMergeRequest,
  changeProposalRequest,
  proposalMarkerOf,
  reconcileChangeProposal,
  reconcileChangeProposalMerge,
  changeProposalQueueingNone,
  changeProposalUpdatingNone,
  type ChangeProposalAdoptionGathered,
  type ChangeProposalForgeReply,
  type ChangeProposalForges,
  type ChangeProposalMergeGathered,
  type ChangeProposalMergeRequest,
  type ChangeProposalMerging,
  type ChangeProposalRequest,
  type ForgeBinding,
  type QueueFailedChecksPort,
} from "./changeProposal.ts";
import {
  finalizationProposalBody,
  finalizationProposalCreationRecording,
  finalizationProposalDequeue,
  finalizationProposalEnqueueRecording,
  finalizationProposalMergedStanding,
  finalizationProposalMergeReadingRecording,
  finalizationProposalMergeRecording,
  finalizationProposalNext,
  finalizationProposalQueueRecording,
  finalizationProposalReadingRecording,
  finalizationProposalTitle,
  finalizationProposalUpdateRecording,
  finalizationQueueRework,
  type FinalizationProposalBounds,
  type FinalizationProposalDecision,
  type FinalizationProposalGathered,
  type FinalizationProposalMergeRecording,
  type FinalizationProposalRecording,
  type ChangeProposalAnsweredAct,
  type ChangeProposalWritten,
  type FinalizerProposalStore,
  type StoredChangeProposal,
} from "./finalizationProposal.ts";
import {
  checkedFinalizerConfig,
  finalizationHoldPassesMax,
  finalizationNext,
  promotionDeclineOf,
  type AncestryProved,
  type CandidateFile,
  type CandidateIntegrated,
  type CandidateIntegration,
  type CommitPermitId,
  type ConflictSummary,
  type FinalizationAttempt,
  type FinalizationClaim,
  type FinalizationConclusion,
  type FinalizationDecision,
  type FinalizationOffer,
  type FinalizationRecheckReason,
  type FinalizationReconciliation,
  type FinalizationView,
  type FinalizerConfig,
  type FinalizerOwnerId,
  type FinalizerStore,
  type GitEvidence,
  type GitObjectId,
  type GitPromotionPort,
  type GitRefName,
  type HeldPermit,
  type IntegrationStrategy,
  type InputBundle,
  type InputBundleId,
  type InputBundleReference,
  type ObservedTarget,
  type PromotionDecline,
  asRepositoryId,
  type RepositoryBinding,
  type TargetObserved,
  inputBundleReferencesMax,
  repositoryTargetObserved,
} from "./finalizer.ts";
import {
  canonicalChangeProposalRequest,
  canonicalFinalizationAttempt,
  canonicalInputBundle,
  conflictManifestText,
  handoffAccepted,
  handoffSuperseded,
  type AttemptRecord,
  type FinalizationDigestFunction,
  type FinalizerIdentityFactory,
  type FinalizerPreparationStore,
  type HandoffContentPort,
  type PinnedConfiguration,
  type PreparationIdentity,
  type ProjectArtifactPort,
  type TicketHandoff,
} from "./finalizerPreparation.ts";
import {
  recordFinalizer,
  type FinalizerForgeAct,
  type FinalizerHoldReason,
  type FinalizerTelemetry,
} from "./finalizerTelemetry.ts";
import type { ResultManifestId } from "./resultManifest.ts";
import {
  stackRefOf,
  type EvaluatingStack,
  type EvaluationStack,
  type EvaluationStackStore,
  type RestackableStack,
  type UnpreparedStack,
} from "./evaluationStack.ts";
import { stackPrepared, stackTipObserved } from "./evaluationStacking.ts";
import { stackInvalidations } from "./stackInvalidation.ts";
import {
  restackForget,
  restackLine,
  restackRefuse,
  restackRefused,
  type RestackRefusals,
} from "./stackRestack.ts";
import type { StackMember } from "./stackChoice.ts";
import type { Partition, RecoveryEpoch } from "./projectStore.ts";
import type { QueueFailedChecks } from "./queueFailedChecks.ts";
import {
  finalizerLandingOf,
  finalizerProposalBaseBinding,
  type FinalizerBranches,
  type FinalizerLanding,
} from "./finalizerLanding.ts";
import {
  briefFinalizationTarget,
  type DraftBrief,
  type TicketBriefPort,
} from "./ticketBrief.ts";

export interface FinalizerService {
  readonly store: FinalizerStore &
    FinalizerPreparationStore &
    FinalizerProposalStore;
  readonly git: GitPromotionPort;
  readonly forges: ChangeProposalForges;
  readonly ticketBriefs: TicketBriefPort;
  readonly stacks?: Pick<
    EvaluationStackStore,
    | "removable"
    | "unrecorded"
    | "remove"
    | "current"
    | "read"
    | "unprepared"
    | "prepare"
    | "queue"
    | "stackFailures"
    | "evaluating"
    | "invalidate"
    | "restackable"
  >;
  readonly restackRefusals: RestackRefusals;
  readonly handoffs: HandoffContentPort;
  readonly artifacts: ProjectArtifactPort;
  readonly pipelinePaths: readonly string[];
  readonly failedChecks?: QueueFailedChecksPort;
  readonly identities: FinalizerIdentityFactory;
  readonly digestOf: FinalizationDigestFunction;
  readonly config: FinalizerConfig;
  readonly metrics: FinalizerTelemetry;
}

export interface FinalizerPassReport {
  readonly reopened: number;
  readonly rereadings: number;
  readonly preparations: number;
  readonly promotions: number;
  readonly reconciliations: number;
  readonly proposals: number;
  readonly conclusions: number;
  readonly holds: number;
}

interface FinalizerTally {
  rereadings: number;
  preparations: number;
  promotions: number;
  reconciliations: number;
  proposals: number;
  conclusions: number;
  holds: number;
  heldReason: FinalizerHoldReason | undefined;
  heldRefused: ConflictSummary | undefined;
  heldChecks: QueueFailedChecks | undefined;
  heldRereadInSecs: number | undefined;
}

type FinalizerCeiling = Exclude<
  keyof FinalizerTally,
  "heldReason" | "heldRefused" | "heldChecks" | "heldRereadInSecs"
>;

const finalizerStrategy: IntegrationStrategy = "Merge";

type FinalizerReading = Pick<
  FinalizationReconciliation,
  "verdict" | "observed" | "declined"
>;

interface FinalizerReadingSubject {
  readonly partition: Partition;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly permit: CommitPermitId;
  readonly candidate: GitObjectId;
  readonly target: GitRefName;
}

interface FinalizerCandidate {
  readonly repository: RepositoryBinding;
  readonly target: ObservedTarget;
  readonly candidate: GitObjectId;
  readonly attempt: FinalizationAttempt;
}

function finalizerHold(
  service: FinalizerService,
  tally: FinalizerTally,
  reason: FinalizerHoldReason,
): void {
  tally.holds += 1;
  tally.heldReason = reason;
  tally.heldRefused = undefined;
  tally.heldChecks = undefined;
  tally.heldRereadInSecs = undefined;
  recordFinalizer(service.metrics, (metrics) => {
    metrics.holding(reason);
  });
}

function finalizerForgeAnswered(
  service: FinalizerService,
  claim: FinalizationClaim,
  act: FinalizerForgeAct,
  outcome: string,
  reply: ChangeProposalForgeReply | undefined,
): void {
  recordFinalizer(service.metrics, (metrics) => {
    metrics.forgeAnswered({
      ticket: claim.ticket,
      request: claim.request,
      act,
      outcome,
      ...(reply === undefined ? {} : { reply }),
    });
  });
}

async function finalizerForgeAnswerKept(
  service: FinalizerService,
  claim: FinalizationClaim,
  act: ChangeProposalAnsweredAct,
  outcome: string,
  reply: ChangeProposalForgeReply | undefined,
): Promise<void> {
  await service.store.recordChangeProposalAnswer(claim, act, {
    outcome,
    ...(reply === undefined ? {} : { reply }),
  });
  finalizerForgeAnswered(service, claim, act, outcome, reply);
}

function finalizerCeilingReached(
  service: FinalizerService,
  tally: FinalizerTally,
  spent: FinalizerCeiling,
  ceiling: number,
): boolean {
  if (tally[spent] < ceiling) return false;
  finalizerHold(service, tally, "PassCeilingReached");
  return true;
}

export async function finalizerFence(
  service: FinalizerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedFinalizerConfig(service.config);
  const stale = await service.store.reclaimStaleEpoch(
    epoch,
    config.requestsPerPassMax,
  );
  const lapsed = await service.store.reclaimLapsed(
    epoch,
    config.requestsPerPassMax,
  );
  recordFinalizer(service.metrics, (metrics) => {
    metrics.reopening("Epoch", stale);
    metrics.reopening("Lapsed", lapsed);
  });
  return stale + lapsed;
}

function finalizerReadingOf(
  proved: AncestryProved,
  baseRef: GitRefName | undefined,
  declined?: PromotionDecline,
): FinalizerReading {
  const kept = declined === undefined ? {} : { declined };
  switch (proved.proved) {
    case "Ancestor":
      return { verdict: "Promoted", observed: proved.observed };
    case "NotAncestor":
      return { verdict: "NotPromoted", observed: proved.observed, ...kept };
    case "Absent":
      return declined === undefined && baseRef === undefined
        ? { verdict: "Unreadable" }
        : { verdict: "NotPromoted", ...kept };
    case "Unreadable":
      return { verdict: "Unreadable", ...kept };
    default:
      return assertNever(proved);
  }
}

async function finalizerRecordReading(
  service: FinalizerService,
  subject: FinalizerReadingSubject,
  reading: FinalizerReading,
  tally: FinalizerTally,
): Promise<void> {
  const recorded = await service.store.recordReconciliation({
    partition: subject.partition,
    recoveryEpoch: subject.recoveryEpoch,
    reconciliation: {
      permit: subject.permit,
      candidate: subject.candidate,
      target: subject.target,
      ...reading,
    },
  });
  recordFinalizer(service.metrics, (metrics) => {
    metrics.reconciliation(reading.verdict);
    if (recorded.recorded === "Concluded") metrics.permit("Concluded");
  });
  if (recorded.recorded !== "Concluded")
    finalizerHold(service, tally, "ReconciliationUnrecorded");
}

async function finalizerReadHolds(
  service: FinalizerService,
  epoch: RecoveryEpoch,
  tally: FinalizerTally,
): Promise<void> {
  const config = checkedFinalizerConfig(service.config);
  const held: readonly HeldPermit[] = await service.store.heldPermits(
    epoch,
    config.heldPermitsPerPassMax,
  );
  for (const permit of held) {
    tally.rereadings += 1;
    const proved = await service.git.proveCandidateAncestry({
      repository: permit.repository,
      ref: permit.target,
      candidate: permit.candidate,
    });
    await finalizerRecordReading(
      service,
      {
        partition: permit.partition,
        recoveryEpoch: epoch,
        permit: permit.permit,
        candidate: permit.candidate,
        target: permit.target,
      },
      finalizerReadingOf(proved, permit.baseRef, permit.declined),
      tally,
    );
  }
}

async function finalizerGatherWorkBranch(
  service: FinalizerService,
  binding: RepositoryBinding,
  branches: FinalizerBranches,
  target: ObservedTarget,
): Promise<ObservedTarget | undefined> {
  if (branches.work === branches.target) return target;
  const observed = await repositoryTargetObserved(
    service.git,
    binding,
    branches.work,
  );
  return observed.observed === "Target" ? observed.target : undefined;
}

async function finalizerGatherProposalBase(
  service: FinalizerService,
  binding: RepositoryBinding,
  branches: FinalizerBranches,
): Promise<TargetObserved | undefined> {
  if (
    !briefFinalizationOpensProposal(branches.brief?.finalization) ||
    briefFinalizationTarget(branches.brief?.finalization) !== undefined
  )
    return undefined;
  return service.git.observeTarget(
    finalizerProposalBaseBinding(binding, undefined),
  );
}

function finalizerGatherFallbackBinding(
  binding: RepositoryBinding,
  branches: FinalizerBranches,
): RepositoryBinding {
  const finalization = branches.brief?.finalization;
  return briefFinalizationOpensProposal(finalization)
    ? finalizerProposalBaseBinding(
        binding,
        briefFinalizationTarget(finalization),
      )
    : binding;
}

type FinalizerGathered =
  | { readonly gathered: "View"; readonly view: FinalizationView }
  | { readonly gathered: "Held"; readonly hold: FinalizerHoldReason };

async function finalizerGather(
  service: FinalizerService,
  claim: FinalizationClaim,
): Promise<FinalizerGathered | undefined> {
  const durable = await service.store.durableView(claim);
  if (durable === undefined) return undefined;
  const brief = await service.ticketBriefs.brief(claim.partition, claim.ticket);
  const landing = finalizerLandingOf(brief, durable.repository);
  switch (landing.landing) {
    case "None":
      return {
        gathered: "View",
        view: { ...durable, finalization: { kind: "None" } },
      };
    case "Unbound":
      return { gathered: "View", view: durable };
    case "Unbranched":
      return { gathered: "Held", hold: "ProposalUnbranched" };
    case "Lands":
      return finalizerGatherLanding(service, durable, landing);
  }
}

async function finalizerGatherLanding(
  service: FinalizerService,
  durable: FinalizationView,
  {
    branches,
    binding,
    repository,
  }: Extract<FinalizerLanding, { landing: "Lands" }>,
): Promise<FinalizerGathered> {
  const base = await finalizerGatherProposalBase(service, binding, branches);
  const observed = await repositoryTargetObserved(
    service.git,
    finalizerGatherFallbackBinding(binding, branches),
    branches.target,
  );
  const view: FinalizationView = {
    ...durable,
    repository,
    ...(branches.target === undefined ? {} : { targetBranch: branches.target }),
    ...(branches.brief?.finalization === undefined
      ? {}
      : { finalization: branches.brief.finalization }),
    ...(base === undefined ? {} : { proposalBase: base }),
  };
  if (observed.observed !== "Target") return { gathered: "View", view };
  const work = await finalizerGatherWorkBranch(
    service,
    binding,
    branches,
    observed.target,
  );
  return {
    gathered: "View",
    view: {
      ...view,
      observedTarget: observed.target,
      ...(work === undefined ? {} : { observedWorkBranch: work }),
    },
  };
}

function finalizerCandidateOf(view: FinalizationView): FinalizerCandidate {
  const { attempt, repository } = view;
  if (
    attempt === undefined ||
    attempt.candidate === undefined ||
    repository === undefined
  ) {
    throw new Error(
      "finalizer pass: an act was authorized against no prepared candidate",
    );
  }
  return {
    repository,
    target: attempt.target,
    candidate: attempt.candidate,
    attempt,
  };
}

function finalizerSubjectOf(
  view: FinalizationView,
  permit: CommitPermitId,
): FinalizerReadingSubject {
  const pinned = finalizerCandidateOf(view);
  return {
    partition: view.claim.partition,
    recoveryEpoch: view.claim.recoveryEpoch,
    permit,
    candidate: pinned.candidate,
    target: pinned.target.ref,
  };
}

async function finalizerProve(
  service: FinalizerService,
  view: FinalizationView,
  permit: CommitPermitId,
  tally: FinalizerTally,
  declined?: PromotionDecline,
): Promise<void> {
  const pinned = finalizerCandidateOf(view);
  const proved = await service.git.proveCandidateAncestry({
    repository: pinned.repository,
    ref: pinned.target.ref,
    candidate: pinned.candidate,
  });
  await finalizerRecordReading(
    service,
    finalizerSubjectOf(view, permit),
    finalizerReadingOf(proved, pinned.target.baseRef, declined),
    tally,
  );
}

async function finalizerPromote(
  service: FinalizerService,
  view: FinalizationView,
  tally: FinalizerTally,
): Promise<void> {
  const pinned = finalizerCandidateOf(view);
  const granted = await service.store.grantPermit({
    claim: view.claim,
    attempt: pinned.attempt.attempt,
  });
  if (granted.granted === "Refused") {
    finalizerHold(service, tally, "PermitRefused");
    return;
  }
  const permit = granted.permit.permit;
  recordFinalizer(service.metrics, (metrics) => {
    metrics.permit("Granted");
  });
  const promoted = await service.git.promoteCandidate({
    repository: pinned.repository,
    permit,
    target: pinned.target,
    candidate: pinned.candidate,
  });
  const subject = finalizerSubjectOf(view, permit);
  recordFinalizer(service.metrics, (metrics) => {
    metrics.promotion(promoted.promoted);
  });
  switch (promoted.promoted) {
    case "Advanced":
      await finalizerRecordReading(
        service,
        subject,
        { verdict: "Promoted", observed: pinned.candidate },
        tally,
      );
      return;
    case "Rejected":
      await finalizerRecordReading(
        service,
        subject,
        { verdict: "NotPromoted", observed: promoted.observed },
        tally,
      );
      return;
    case "Ambiguous":
      await finalizerProve(
        service,
        view,
        permit,
        tally,
        promotionDeclineOf(promoted.evidence),
      );
      return;
    default:
      return assertNever(promoted);
  }
}

interface FinalizerPreparation {
  readonly view: FinalizationView;
  readonly repository: RepositoryBinding;
  readonly identity: PreparationIdentity;
  readonly bundle: InputBundle;
  readonly target: ObservedTarget;
  readonly configuration: PinnedConfiguration;
  readonly jobPushed: boolean;
}

function finalizerBundleOf(
  service: FinalizerService,
  claim: FinalizationClaim,
  bundle: InputBundleId,
  repository: RepositoryBinding,
  pinned: {
    readonly configuration: PinnedConfiguration;
    readonly manifests: readonly ResultManifestId[];
  },
): InputBundle {
  const references: readonly InputBundleReference[] = [
    { kind: "Repository", reference: repository.repository },
    {
      kind: "ConfigurationRevision",
      reference: pinned.configuration.revision,
      digest: pinned.configuration.digest,
    },
    ...pinned.manifests.map((manifest) => ({
      kind: "ResultManifest" as const,
      reference: manifest,
    })),
  ];
  if (references.length > inputBundleReferencesMax) {
    throw new RangeError(
      `finalizer pass: ${String(references.length)} references is past the most one bundle pins`,
    );
  }
  return {
    bundle,
    digest: service.digestOf(
      canonicalInputBundle(claim.partition, bundle, references),
    ),
    references,
  };
}

function finalizerAttemptBase(
  subject: FinalizerPreparation,
  target: ObservedTarget,
): Omit<AttemptRecord, "attemptDigest" | "outcome"> {
  return {
    claim: subject.view.claim,
    repository: subject.repository.repository,
    attempt: subject.identity.attempt,
    bundle: subject.bundle,
    target,
    strategy: finalizerStrategy,
    configuration: subject.configuration,
  };
}

function finalizerAttemptOf(
  service: FinalizerService,
  record: Omit<AttemptRecord, "attemptDigest">,
): AttemptRecord {
  return {
    ...record,
    attemptDigest: service.digestOf(canonicalFinalizationAttempt(record)),
  };
}

async function finalizerRecordAttempt(
  service: FinalizerService,
  record: AttemptRecord,
  tally: FinalizerTally,
): Promise<void> {
  const recorded = await service.store.recordAttempt(record);
  if (recorded.recorded !== "Attempt") {
    finalizerHold(service, tally, "AttemptFenced");
    return;
  }
  recordFinalizer(service.metrics, (metrics) => {
    metrics.attempt(record.outcome, record.failureKind);
  });
}

async function finalizerPreparationFailed(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  tally: FinalizerTally,
): Promise<void> {
  await finalizerRecordAttempt(
    service,
    finalizerAttemptOf(service, {
      ...finalizerAttemptBase(subject, target),
      outcome: "Failed",
      failureKind: "PreparationFailed",
    }),
    tally,
  );
}

function finalizerPathsRefused(
  service: FinalizerService,
  view: FinalizationView,
): readonly string[] {
  return view.pipelinesWritable === false ? service.pipelinePaths : [];
}

async function finalizerConflictRefused(
  service: FinalizerService,
  view: FinalizationView,
  repository: RepositoryBinding,
  target: ObservedTarget,
  candidate: GitObjectId,
  tally: FinalizerTally,
): Promise<boolean> {
  const paths = finalizerPathsRefused(service, view);
  if (paths.length === 0) return false;
  const read = await service.git.readPathsDiffering({
    repository,
    target,
    candidate,
    paths,
  });
  if (read.read === "Unread") {
    finalizerHold(service, tally, "IntegrationUnanswered");
    return true;
  }
  if (read.differing.paths.length === 0) return false;
  finalizerHold(service, tally, "TargetPathsRefused");
  tally.heldRefused = read.differing;
  return true;
}

async function finalizerConflicted(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  candidate: GitObjectId,
  integrated: Extract<CandidateIntegrated, { integrated: "Conflicted" }>,
  tally: FinalizerTally,
): Promise<void> {
  if (
    subject.jobPushed &&
    (await finalizerConflictRefused(
      service,
      subject.view,
      subject.repository,
      target,
      candidate,
      tally,
    ))
  )
    return;
  const written = await service.artifacts.writeArtifact({
    partition: subject.view.claim.partition,
    artifact: subject.identity.conflict,
    content: new TextEncoder().encode(
      conflictManifestText({
        request: subject.view.claim.request,
        attempt: subject.identity.attempt,
        strategy: finalizerStrategy,
        candidate,
        target,
        ...(integrated.base === undefined ? {} : { base: integrated.base }),
        conflict: integrated.conflict,
      }),
    ),
  });
  if (written.written !== "Artifact") {
    finalizerHold(service, tally, "ManifestUnavailable");
    return;
  }
  await finalizerRecordAttempt(
    service,
    finalizerAttemptOf(service, {
      ...finalizerAttemptBase(subject, target),
      outcome: "Failed",
      failureKind: "MergeConflict",
      conflictManifest: subject.identity.conflict,
      conflictDigest: written.digest,
    }),
    tally,
  );
}

async function finalizerIntegrated(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  candidate: GitObjectId,
  integrated:
    | CandidateIntegrated
    | { readonly integrated: "Candidate"; readonly candidate: GitObjectId },
  tally: FinalizerTally,
): Promise<void> {
  recordFinalizer(service.metrics, (metrics) => {
    metrics.integration(integrated.integrated);
  });
  switch (integrated.integrated) {
    case "Failed":
      finalizerHold(service, tally, "IntegrationUnanswered");
      return;
    case "Candidate":
      await finalizerRecordAttempt(
        service,
        finalizerAttemptOf(service, {
          ...finalizerAttemptBase(subject, target),
          outcome: "Prepared",
          candidate: integrated.candidate,
        }),
        tally,
      );
      return;
    case "Conflicted":
      await finalizerConflicted(
        service,
        subject,
        target,
        candidate,
        integrated,
        tally,
      );
      return;
    default:
      return assertNever(integrated);
  }
}

async function finalizerBuild(
  service: FinalizerService,
  subject: FinalizerPreparation,
  files: readonly CandidateFile[],
  tally: FinalizerTally,
): Promise<void> {
  const base = subject.view.observedWorkBranch;
  if (base === undefined) {
    finalizerHold(service, tally, "TargetUnobserved");
    return;
  }
  const prepared = await service.git.prepareCandidate({
    repository: subject.repository,
    ticket: subject.view.claim.ticket,
    bundle: subject.bundle.bundle,
    base,
    files,
  });
  if (prepared.prepared !== "Candidate") {
    finalizerHold(service, tally, "CandidateUnbuilt");
    return;
  }
  await finalizerIntegratePrepared(service, subject, prepared.candidate, tally);
}

function finalizerIntegrationTarget(
  subject: FinalizerPreparation,
  observed: TargetObserved,
): ObservedTarget | undefined {
  if (observed.observed === "Target") return observed.target;
  return subject.view.targetBranch !== undefined &&
    observed.evidence === "RefUnreadable"
    ? subject.target
    : undefined;
}

async function finalizerLandingTarget(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
): Promise<ObservedTarget | "Unheld" | undefined> {
  const { view } = subject;
  if (!briefFinalizationOpensProposal(view.finalization))
    return target.baseRef === undefined ? target : "Unheld";
  const brief = await service.ticketBriefs.brief(
    view.claim.partition,
    view.claim.ticket,
  );
  return finalizerProposalBaseObserved(
    service,
    view,
    subject.repository,
    briefFinalizationTarget(brief?.finalization),
  );
}

async function finalizerLanded(
  service: FinalizerService,
  subject: FinalizerPreparation,
  landing: ObservedTarget,
  candidate: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  await finalizerRecordAttempt(
    service,
    finalizerAttemptOf(service, {
      ...finalizerAttemptBase(subject, landing),
      outcome: "Landed",
      candidate,
    }),
    tally,
  );
}

async function finalizerUnlanded(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  candidate: GitObjectId,
  tally: FinalizerTally,
): Promise<ObservedTarget | "Unheld" | undefined> {
  const landing = await finalizerLandingTarget(service, subject, target);
  if (landing === "Unheld") return landing;
  if (landing === undefined) {
    finalizerHold(service, tally, "TargetUnobserved");
    return undefined;
  }
  const held = await service.git.proveCandidateHeld({
    repository: subject.repository,
    target: landing,
    candidate,
  });
  switch (held) {
    case "Unheld":
      return landing;
    case "Held":
      await finalizerLanded(service, subject, landing, candidate, tally);
      return undefined;
    case "Unread":
      finalizerHold(service, tally, "IntegrationUnanswered");
      return undefined;
    default:
      return assertNever(held);
  }
}

interface FinalizerLandableTarget {
  readonly target: ObservedTarget;
  readonly landing: ObservedTarget | "Unheld";
}

async function finalizerLandable(
  service: FinalizerService,
  subject: FinalizerPreparation,
  candidate: GitObjectId,
  tally: FinalizerTally,
): Promise<FinalizerLandableTarget | undefined> {
  const target = finalizerIntegrationTarget(
    subject,
    await service.git.observeTarget(subject.repository),
  );
  if (target === undefined) {
    finalizerHold(service, tally, "TargetUnobserved");
    return undefined;
  }
  const landing = await finalizerUnlanded(
    service,
    subject,
    target,
    candidate,
    tally,
  );
  return landing === undefined ? undefined : { target, landing };
}

function finalizerMergedWork(
  subject: FinalizerPreparation,
  brief: DraftBrief,
  target: ObservedTarget,
): GitRefName | "Unobserved" | undefined {
  const { view } = subject;
  if (briefFinalizationOpensProposal(view.finalization)) return undefined;
  const work = view.observedWorkBranch?.ref ?? brief.branch;
  if (work === undefined)
    return briefFinalizationTarget(brief.finalization) === undefined
      ? undefined
      : "Unobserved";
  return work === target.ref ? undefined : work;
}

async function finalizerIntegration(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  candidate: GitObjectId,
  tally: FinalizerTally,
): Promise<CandidateIntegration | undefined> {
  const integration: CandidateIntegration = {
    repository: subject.repository,
    target,
    candidate,
    strategy: finalizerStrategy,
  };
  const { claim } = subject.view;
  const brief = await service.ticketBriefs.brief(claim.partition, claim.ticket);
  if (brief === undefined) return integration;
  const work = finalizerMergedWork(subject, brief, target);
  if (work === undefined) return integration;
  if (work === "Unobserved") {
    finalizerHold(service, tally, "TargetUnobserved");
    return undefined;
  }
  return {
    ...integration,
    merging: { title: finalizationProposalTitle(claim.ticket, brief), work },
  };
}

async function finalizerIntegratePrepared(
  service: FinalizerService,
  subject: FinalizerPreparation,
  candidate: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  const landable = await finalizerLandable(service, subject, candidate, tally);
  if (landable === undefined) return;
  const { target } = landable;
  const integration = await finalizerIntegration(
    service,
    subject,
    target,
    candidate,
    tally,
  );
  if (integration === undefined) return;
  const integrated = await service.git.integrateCandidate(integration);
  await finalizerIntegrated(
    service,
    subject,
    target,
    candidate,
    integrated,
    tally,
  );
}

interface FinalizerRecheck {
  readonly reason: FinalizationRecheckReason;
  readonly baseRef?: GitRefName;
}

function finalizerRecheckOf(
  reason: FinalizationRecheckReason,
  subject: FinalizerPreparation,
  landing: ObservedTarget | "Unheld",
): FinalizerRecheck {
  return landing === "Unheld" ||
    !briefFinalizationOpensProposal(subject.view.finalization)
    ? { reason }
    : { reason, baseRef: landing.ref };
}

async function finalizerRecheckRequired(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  accepted: GitObjectId,
  recheck: FinalizerRecheck,
  tally: FinalizerTally,
): Promise<void> {
  await finalizerRecordAttempt(
    service,
    finalizerAttemptOf(service, {
      ...finalizerAttemptBase(subject, target),
      outcome: "Failed",
      failureKind: "RecheckRequired",
      recheckCommit: accepted,
      recheckReason: recheck.reason,
      ...(recheck.baseRef === undefined
        ? {}
        : { recheckBaseRef: recheck.baseRef }),
    }),
    tally,
  );
}

async function finalizerContainedIntegrated(
  service: FinalizerService,
  subject: FinalizerPreparation,
  target: ObservedTarget,
  accepted: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  const integration = await finalizerIntegration(
    service,
    subject,
    target,
    accepted,
    tally,
  );
  if (integration === undefined) return;
  const integrated =
    integration.merging === undefined
      ? { integrated: "Candidate" as const, candidate: accepted }
      : await service.git.integrateCandidate(integration);
  await finalizerIntegrated(
    service,
    subject,
    target,
    accepted,
    integrated,
    tally,
  );
}

async function finalizerContainedMoved(
  service: FinalizerService,
  subject: FinalizerPreparation,
  landable: FinalizerLandableTarget,
  accepted: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  const { target, landing } = landable;
  const integration = await finalizerIntegration(
    service,
    subject,
    target,
    accepted,
    tally,
  );
  if (integration === undefined) return;
  const integrated = await service.git.integrateCandidate(integration);
  recordFinalizer(service.metrics, (metrics) => {
    metrics.integration(integrated.integrated);
  });
  switch (integrated.integrated) {
    case "Candidate":
      await finalizerRecheckRequired(
        service,
        subject,
        target,
        accepted,
        finalizerRecheckOf("TargetMoved", subject, landing),
        tally,
      );
      return;
    case "Conflicted":
      await finalizerConflicted(
        service,
        subject,
        target,
        accepted,
        integrated,
        tally,
      );
      return;
    case "Failed":
      finalizerHold(service, tally, "IntegrationUnanswered");
      return;
    default:
      return assertNever(integrated);
  }
}

async function finalizerContainedPrepared(
  service: FinalizerService,
  subject: FinalizerPreparation,
  accepted: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  const landable = await finalizerLandable(service, subject, accepted, tally);
  if (landable === undefined) return;
  const { target } = landable;
  const contained = await service.git.proveTargetContained({
    repository: subject.repository,
    target,
    candidate: accepted,
  });
  switch (contained) {
    case "Contained":
      await finalizerContainedIntegrated(
        service,
        subject,
        target,
        accepted,
        tally,
      );
      return;
    case "Uncontained":
      await finalizerContainedMoved(
        service,
        subject,
        landable,
        accepted,
        tally,
      );
      return;
    case "Unread":
      finalizerHold(service, tally, "IntegrationUnanswered");
      return;
    default:
      return assertNever(contained);
  }
}

async function finalizerStackedPrepared(
  service: FinalizerService,
  subject: FinalizerPreparation,
  accepted: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  const { claim } = subject.view;
  const stack = await service.stacks?.current(claim.partition, claim.ticket);
  if (stack === undefined) {
    await finalizerContainedPrepared(service, subject, accepted, tally);
    return;
  }
  const landable = await finalizerLandable(service, subject, accepted, tally);
  if (landable === undefined) return;
  const { target, landing } = landable;
  const integration = await finalizerIntegration(
    service,
    subject,
    target,
    accepted,
    tally,
  );
  if (integration === undefined) return;
  const integrated = await service.git.integrateCandidate(integration);
  if (
    integrated.integrated === "Candidate" &&
    integrated.tree !== stack.stackTree
  ) {
    await finalizerRecheckRequired(
      service,
      subject,
      target,
      accepted,
      finalizerRecheckOf("StackTreeDiffers", subject, landing),
      tally,
    );
    return;
  }
  await finalizerIntegrated(
    service,
    subject,
    target,
    accepted,
    integrated,
    tally,
  );
}

function finalizerPreparedBy(
  finalization: FinalizationView["finalization"],
): typeof finalizerIntegratePrepared {
  if (finalization?.kind !== "GitMerge") return finalizerIntegratePrepared;
  switch (finalization.policy) {
    case "Direct":
      return finalizerIntegratePrepared;
    case "Serialized":
      return finalizerContainedPrepared;
    case "Stacked":
      return finalizerStackedPrepared;
    default:
      return assertNever(finalization.policy);
  }
}

async function finalizerBuildSource(
  service: FinalizerService,
  subject: FinalizerPreparation,
  source: TicketHandoff & { readonly kind: "Source" },
  tally: FinalizerTally,
): Promise<void> {
  if (source.source.repository !== subject.repository.repository) {
    await finalizerPreparationFailed(service, subject, subject.target, tally);
    return;
  }
  const prepared = await service.git.prepareSource({
    repository: subject.repository,
    ref: source.source.ref,
    commit: source.source.commit,
    base: source.source.base,
  });
  switch (prepared.prepared) {
    case "Candidate": {
      const { finalization } = subject.view;
      await finalizerPreparedBy(finalization)(
        service,
        { ...subject, jobPushed: true },
        prepared.candidate,
        tally,
      );
      return;
    }
    case "Undescended":
      await finalizerPreparationFailed(service, subject, subject.target, tally);
      return;
    case "Failed":
      finalizerHold(
        service,
        tally,
        finalizerBuildSourceHold(prepared.evidence),
      );
      return;
    default:
      return assertNever(prepared);
  }
}

function finalizerBuildSourceHold(evidence: GitEvidence): FinalizerHoldReason {
  switch (evidence) {
    case "RemoteUnreachable":
    case "RemoteDenied":
      return "TargetUnreadable";
    case "RefUnreadable":
    case "ObjectMissing":
    case "IntegrationFailed":
    case "PromotionTimedOut":
    case "RemoteDeclined":
    case "WorkflowsRefused":
      return "CandidateUnbuilt";
    default:
      return assertNever(evidence);
  }
}

async function finalizerGathered(
  service: FinalizerService,
  view: FinalizationView,
  target: ObservedTarget,
  tally: FinalizerTally,
): Promise<
  { subject: FinalizerPreparation; handoff?: TicketHandoff } | undefined
> {
  const repository = view.repository;
  if (repository === undefined) {
    throw new Error(
      "finalizer pass: an attempt was authorized against no bound repository",
    );
  }
  const gathering = handoffSuperseded(
    await service.store.handoffGathering(view.claim),
  );
  const accepted = handoffAccepted(gathering);
  if (accepted.accepted === "NoPassedWork") {
    finalizerHold(service, tally, "NoPassedWork");
    return undefined;
  }
  const handoff: TicketHandoff | undefined =
    accepted.accepted === "Handoff" ? accepted.handoff : undefined;
  const configuration =
    accepted.accepted === "Handoff"
      ? accepted.handoff.configuration
      : accepted.configuration;
  const identity = service.identities.next(view.claim.partition);
  return {
    subject: {
      view,
      repository,
      identity,
      bundle: finalizerBundleOf(
        service,
        view.claim,
        identity.bundle,
        repository,
        {
          configuration,
          manifests: [...new Set(gathering.work.map((each) => each.manifest))],
        },
      ),
      target,
      configuration,
      jobPushed: false,
    },
    ...(handoff === undefined ? {} : { handoff }),
  };
}

async function finalizerAbort(
  service: FinalizerService,
  view: FinalizationView,
  target: ObservedTarget,
  tally: FinalizerTally,
): Promise<void> {
  const gathered = await finalizerGathered(service, view, target, tally);
  if (gathered === undefined) return;
  await finalizerPreparationFailed(service, gathered.subject, target, tally);
}

async function finalizerPrepare(
  service: FinalizerService,
  view: FinalizationView,
  target: ObservedTarget,
  tally: FinalizerTally,
): Promise<void> {
  const gathered = await finalizerGathered(service, view, target, tally);
  if (gathered === undefined) return;
  const { subject, handoff } = gathered;
  if (handoff === undefined) {
    await finalizerPreparationFailed(service, subject, target, tally);
    return;
  }
  if (handoff.kind === "Source") {
    await finalizerBuildSource(service, subject, handoff, tally);
    return;
  }
  const read = await service.handoffs.readHandoff({
    partition: view.claim.partition,
    artifacts: handoff.artifacts,
  });
  if (read.read === "Unavailable") {
    finalizerHold(service, tally, "HandoffUnavailable");
    return;
  }
  if (read.read === "Rejected") {
    await finalizerPreparationFailed(service, subject, target, tally);
    return;
  }
  await finalizerBuild(service, subject, read.files, tally);
}

async function finalizerStoredProposal(
  service: FinalizerService,
  binding: ForgeBinding,
  partition: Partition,
  repository: RepositoryBinding,
  stored: StoredChangeProposal,
): Promise<FinalizationProposalGathered> {
  const { asked } = stored;
  const head = stored.adopted ?? asked.head.commit;
  const read = finalizerProposalReadHead(stored.merging);
  const adoption =
    read === undefined || read === head
      ? undefined
      : {
          head: read,
          adoption: await service.git.proveHeadAdoptable({
            repository,
            pinned: head,
            head: read,
            headRef: asked.head.ref,
            baseRef: asked.base.ref,
          }),
        };
  const merge: ChangeProposalMergeGathered = {
    head,
    updating: stored.updating,
    queueing: stored.queueing,
    ...(adoption === undefined ? {} : { adoption }),
  };
  return {
    gathered: "Request",
    request: finalizerStoredRequest(binding, partition, repository, stored),
    publication: stored.publication,
    merging: stored.merging,
    merge,
  };
}

function finalizerStoredRequest(
  binding: ForgeBinding,
  partition: Partition,
  repository: RepositoryBinding,
  stored: StoredChangeProposal,
): ChangeProposalRequest {
  const { asked } = stored;
  return changeProposalRequest({
    binding,
    partition,
    repository: repository.repository,
    request: asked.request,
    headRef: asked.head.ref,
    headCommit: asked.head.commit,
    baseRef: asked.base.ref,
    baseCommit: asked.base.commit,
    title: asked.title,
    body: asked.body,
  });
}

function finalizerProposalReadHead(
  merging: ChangeProposalMerging,
): GitObjectId | undefined {
  if (merging.merging !== "Waiting" && merging.merging !== "Moved")
    return undefined;
  const reading = merging.reading;
  return reading?.reconciled === "Unmerged"
    ? reading.evidence.head.commit
    : undefined;
}

async function finalizerProposalBase(
  service: FinalizerService,
  binding: RepositoryBinding,
  target: GitRefName | undefined,
): Promise<ObservedTarget | undefined> {
  const observed = await service.git.observeTarget(
    finalizerProposalBaseBinding(binding, target),
  );
  return observed.observed === "Target" ? observed.target : undefined;
}

async function finalizerProposalBaseObserved(
  service: FinalizerService,
  view: FinalizationView,
  binding: RepositoryBinding,
  named: GitRefName | undefined,
): Promise<ObservedTarget | undefined> {
  const carried = named === undefined ? view.proposalBase : undefined;
  return (
    (carried?.observed === "Target" ? carried.target : undefined) ??
    (await finalizerProposalBase(service, binding, named))
  );
}

async function finalizerOpeningProposal(
  service: FinalizerService,
  view: FinalizationView,
  pinned: FinalizerCandidate,
  binding: ForgeBinding,
): Promise<FinalizationProposalGathered> {
  const brief = await service.ticketBriefs.brief(
    view.claim.partition,
    view.claim.ticket,
  );
  const finalization = brief?.finalization;
  if (
    brief === undefined ||
    finalization === undefined ||
    !briefFinalizationOpensProposal(finalization)
  ) {
    throw new Error(
      "finalizer proposal: a proposal was authorized by no brief that opens one",
    );
  }
  const observed = await finalizerProposalBaseObserved(
    service,
    view,
    pinned.repository,
    briefFinalizationTarget(finalization),
  );
  if (observed === undefined) return { gathered: "BaseUnreadable" };
  if (observed.ref === pinned.target.ref) return { gathered: "BaseIsHead" };
  const identity = asChangeProposalRequestIdentity(
    service.digestOf(canonicalChangeProposalRequest(view.claim)),
  );
  const request = changeProposalRequest({
    binding,
    partition: view.claim.partition,
    repository: pinned.repository.repository,
    request: identity,
    headRef: pinned.target.ref,
    headCommit: pinned.candidate,
    baseRef: observed.ref,
    baseCommit: observed.commit,
    title: finalizationProposalTitle(view.claim.ticket, brief),
    body: finalizationProposalBody(brief.intent, proposalMarkerOf(identity)),
  });
  const adoption = await finalizerGatherAdoption(service, view, request);
  return {
    gathered: "Request",
    request,
    publication: { publication: "Unopened" },
    merging: { merging: "Unasked" },
    merge: {
      head: pinned.candidate,
      updating: changeProposalUpdatingNone,
      queueing: changeProposalQueueingNone,
    },
    ...(adoption === undefined ? {} : { adoption }),
  };
}

async function finalizerGatherAdoption(
  service: FinalizerService,
  view: FinalizationView,
  request: ChangeProposalRequest,
): Promise<ChangeProposalAdoptionGathered | undefined> {
  const recorded = await service.store.ticketChangeProposal(
    view.claim,
    request,
  );
  const proposal =
    recorded === undefined ? undefined : changeProposalAddressed(recorded);
  if (proposal === undefined || proposal.forge !== request.binding.forge)
    return undefined;
  const port = service.forges.selector.select(request.binding.forge);
  if (port === undefined) return { proposal, read: { read: "Denied" } };
  const read = await port.readByNumber(
    changeProposalMergeRequest({
      binding: request.binding,
      partition: request.partition,
      repository: request.repository,
      proposal,
      marker: request.marker,
      headCommit: request.head.commit,
    }),
  );
  finalizerForgeAnswered(
    service,
    view.claim,
    "readByNumber",
    read.read,
    read.reply,
  );
  return { proposal, read };
}

async function finalizerGatherProposal(
  service: FinalizerService,
  view: FinalizationView,
): Promise<FinalizationProposalGathered> {
  const pinned = finalizerCandidateOf(view);
  const binding = service.forges.bindingOf(pinned.repository.repository);
  if (binding === undefined) return { gathered: "Unbound" };
  const stored = await service.store.changeProposal(view.claim);
  return stored === undefined
    ? finalizerOpeningProposal(service, view, pinned, binding)
    : finalizerStoredProposal(
        service,
        binding,
        view.claim.partition,
        pinned.repository,
        stored,
      );
}

async function finalizerReleaseProposalAttempt(
  service: FinalizerService,
  view: FinalizationView,
  released: "Refused" | "Declined",
  tally: FinalizerTally,
  hold: FinalizerHoldReason | undefined,
): Promise<void> {
  const wrote =
    released === "Refused"
      ? await service.store.refuseChangeProposalAttempt(view.claim)
      : await service.store.declineChangeProposalAttempt(view.claim);
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
  else if (hold !== undefined) finalizerHold(service, tally, hold);
}

async function finalizerRecordProposal(
  service: FinalizerService,
  view: FinalizationView,
  recording: FinalizationProposalRecording,
  tally: FinalizerTally,
): Promise<void> {
  if (recording.record === "Unanswered") return;
  if (recording.record === "Nothing") {
    finalizerHold(service, tally, recording.hold);
    return;
  }
  if (recording.record === "Decline") {
    await finalizerReleaseProposalAttempt(
      service,
      view,
      "Declined",
      tally,
      recording.hold,
    );
    return;
  }
  const wrote = await service.store.recordChangeProposal({
    claim: view.claim,
    result:
      recording.record === "Creation"
        ? { records: "Creation", created: recording.created }
        : { records: "Reconciliation", reconciled: recording.reconciled },
  });
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
}

async function finalizerProposeChange(
  service: FinalizerService,
  view: FinalizationView,
  request: ChangeProposalRequest,
  tally: FinalizerTally,
): Promise<void> {
  const permit = view.permit;
  if (permit === undefined) {
    throw new Error(
      "finalizer proposal: a proposal named no permit that landed its head",
    );
  }
  const port = service.forges.selector.select(request.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  const marked = await service.store.markChangeProposalAttempt({
    claim: view.claim,
    permit: permit.permit,
    request,
  });
  if (marked.wrote !== "Row") {
    finalizerHold(service, tally, "ProposalUnattempted");
    return;
  }
  tally.proposals += 1;
  const created = await port.create(request);
  finalizerForgeAnswered(
    service,
    view.claim,
    "create",
    created.created,
    created.reply,
  );
  await finalizerRecordProposal(
    service,
    view,
    finalizationProposalCreationRecording(created),
    tally,
  );
}

async function finalizerAdoptProposal(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<FinalizationProposalDecision, { decide: "AdoptProposal" }>,
  tally: FinalizerTally,
): Promise<void> {
  const permit = view.permit;
  if (permit === undefined) {
    throw new Error(
      "finalizer proposal: an adoption named no permit that landed its head",
    );
  }
  tally.proposals += 1;
  const wrote = await service.store.adoptChangeProposal(
    { claim: view.claim, permit: permit.permit, request: decision.request },
    decision.evidence,
  );
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
}

async function finalizerReconcileProposal(
  service: FinalizerService,
  view: FinalizationView,
  request: ChangeProposalRequest,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(request.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  tally.proposals += 1;
  const read = await port.readByMarker(request);
  finalizerForgeAnswered(
    service,
    view.claim,
    "readByMarker",
    read.read,
    read.reply,
  );
  await finalizerRecordProposal(
    service,
    view,
    finalizationProposalReadingRecording(
      reconcileChangeProposal(
        request,
        read,
        finalizationProposalMergedStanding(view.finalization),
      ),
    ),
    tally,
  );
}

async function finalizerReleaseProposalMergeAttempt(
  service: FinalizerService,
  view: FinalizationView,
  released: "Refused" | "Declined" | "Waiting",
  tally: FinalizerTally,
  hold: FinalizerHoldReason | undefined,
): Promise<void> {
  const wrote = await finalizerReleasedProposalMerge(
    service.store,
    view.claim,
    released,
  );
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
  else if (hold !== undefined) finalizerHold(service, tally, hold);
}

function finalizerReleasedProposalMerge(
  store: FinalizerProposalStore,
  claim: FinalizationClaim,
  released: "Refused" | "Declined" | "Waiting",
): Promise<ChangeProposalWritten> {
  switch (released) {
    case "Refused":
      return store.refuseChangeProposalMergeAttempt(claim);
    case "Declined":
      return store.declineChangeProposalMergeAttempt(claim);
    case "Waiting":
      return store.waitChangeProposalMergeAttempt(claim);
    default:
      return assertNever(released);
  }
}

async function finalizerRecordProposalMerge(
  service: FinalizerService,
  view: FinalizationView,
  recording: FinalizationProposalMergeRecording,
  tally: FinalizerTally,
): Promise<void> {
  if (recording.record === "Unanswered") return;
  if (recording.record === "Nothing") {
    finalizerHold(service, tally, recording.hold);
    return;
  }
  if (recording.record === "Refusal") {
    const wrote = await service.store.markChangeProposalQueueUnread(view.claim);
    if (wrote.wrote !== "Row")
      finalizerHold(service, tally, "ProposalUnrecorded");
    return;
  }
  if (recording.record === "Decline") {
    await finalizerReleaseProposalMergeAttempt(
      service,
      view,
      "Declined",
      tally,
      recording.hold,
    );
    return;
  }
  const wrote = await service.store.recordChangeProposalMerge({
    claim: view.claim,
    result:
      recording.record === "Merge"
        ? { records: "Merge", merged: recording.merged }
        : { records: "Reading", reconciled: recording.reconciled },
  });
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
  else if (recording.record === "Reading" && recording.hold !== undefined)
    finalizerHold(service, tally, recording.hold);
}

async function finalizerMergeProposal(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<FinalizationProposalDecision, { decide: "MergeProposal" }>,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(decision.request.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  const marked = await service.store.markChangeProposalMergeAttempt(view.claim);
  if (marked.wrote !== "Row") {
    finalizerHold(service, tally, "ProposalUnattempted");
    return;
  }
  tally.proposals += 1;
  const merged = await port.merge(decision.merge);
  await finalizerForgeAnswerKept(
    service,
    view.claim,
    "merge",
    merged.merged,
    merged.reply,
  );
  await finalizerRecordProposalMerge(
    service,
    view,
    finalizationProposalMergeRecording(merged),
    tally,
  );
}

async function finalizerReconcileProposalMerge(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<FinalizationProposalDecision, { decide: "ReconcileMerge" }>,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(decision.request.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  tally.proposals += 1;
  const read = await port.readByNumber(decision.merge);
  finalizerForgeAnswered(
    service,
    view.claim,
    "readByNumber",
    read.read,
    read.reply,
  );
  await finalizerRecordProposalMerge(
    service,
    view,
    finalizationProposalMergeReadingRecording(
      reconcileChangeProposalMerge(decision.request, read),
    ),
    tally,
  );
}

async function finalizerUpdateProposal(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<FinalizationProposalDecision, { decide: "UpdateProposal" }>,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(decision.request.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  const marked = await service.store.markChangeProposalUpdate(view.claim);
  if (marked.wrote !== "Row") {
    finalizerHold(service, tally, "ProposalUnattempted");
    return;
  }
  tally.proposals += 1;
  const updated = await port.updateBranch(decision.merge);
  await finalizerForgeAnswerKept(
    service,
    view.claim,
    "updateBranch",
    updated.updated,
    updated.reply,
  );
  const recording = finalizationProposalUpdateRecording(updated);
  const wrote = await service.store.recordChangeProposalUpdate(
    view.claim,
    recording.record,
  );
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
  else if (recording.record === "Declined")
    finalizerHold(service, tally, recording.hold);
}

async function finalizerReadQueue(
  service: FinalizerService,
  view: FinalizationView,
  merge: ChangeProposalMergeRequest,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(merge.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  tally.proposals += 1;
  const read = await port.readQueue(merge);
  finalizerForgeAnswered(
    service,
    view.claim,
    "readQueue",
    read.read,
    read.reply,
  );
  const recording = finalizationProposalQueueRecording(read);
  if (recording.record === "Nothing") {
    finalizerHold(service, tally, recording.hold);
    return;
  }
  const wrote = await service.store.recordChangeProposalQueue(
    view.claim,
    recording.standing,
  );
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
}

async function finalizerEnqueue(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<FinalizationProposalDecision, { decide: "Enqueue" }>,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(decision.merge.binding.forge);
  if (port === undefined) {
    finalizerHold(service, tally, "ProposalDenied");
    return;
  }
  const marked = await service.store.markChangeProposalEnqueue(
    view.claim,
    decision.requeuedAfterMs,
  );
  if (marked.wrote !== "Row") {
    finalizerHold(service, tally, "ProposalUnattempted");
    return;
  }
  tally.proposals += 1;
  const enqueued = await port.enqueue(decision.merge);
  finalizerForgeAnswered(
    service,
    view.claim,
    "enqueue",
    enqueued.enqueued,
    enqueued.reply,
  );
  const recording = finalizationProposalEnqueueRecording(enqueued);
  const wrote = await service.store.recordChangeProposalEnqueue(
    view.claim,
    recording.record,
  );
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
  else if (recording.record === "Declined")
    finalizerHold(service, tally, recording.hold);
}

async function finalizerDequeue(
  service: FinalizerService,
  claim: FinalizationClaim,
  merge: ChangeProposalMergeRequest,
  tally: FinalizerTally,
): Promise<void> {
  const port = service.forges.selector.select(merge.binding.forge);
  if (port === undefined) return;
  tally.proposals += 1;
  const dequeued = await port.dequeue(merge);
  finalizerForgeAnswered(
    service,
    claim,
    "dequeue",
    dequeued.dequeued,
    dequeued.reply,
  );
  tally.proposals += 1;
  const read = await port.readQueue(merge);
  finalizerForgeAnswered(service, claim, "readQueue", read.read, read.reply);
  if (read.read === "Standing")
    await service.store.recordChangeProposalQueue(claim, read.standing);
}

async function finalizerAdoptProposalHead(
  service: FinalizerService,
  view: FinalizationView,
  head: GitObjectId,
  tally: FinalizerTally,
): Promise<void> {
  const wrote = await service.store.adoptChangeProposalHead(view.claim, head);
  if (wrote.wrote !== "Row")
    finalizerHold(service, tally, "ProposalUnrecorded");
}

function finalizerPreparationPriced(
  service: FinalizerService,
  tally: FinalizerTally,
): boolean {
  const config = checkedFinalizerConfig(service.config);
  if (
    finalizerCeilingReached(
      service,
      tally,
      "preparations",
      config.preparationsPerPassMax,
    )
  )
    return false;
  tally.preparations += 1;
  recordFinalizer(service.metrics, (metrics) => {
    metrics.preparation(0);
  });
  return true;
}

async function finalizerProposalFailed(
  service: FinalizerService,
  view: FinalizationView,
  base: Pick<ObservedTarget, "ref" | "commit">,
  failure: Pick<
    AttemptRecord,
    "failureKind" | "groupCommit" | "failedChecks" | "recheckCommit"
  >,
  tally: FinalizerTally,
): Promise<void> {
  if (!finalizerPreparationPriced(service, tally)) return;
  const { target } = finalizerCandidateOf(view);
  const gathered = await finalizerGathered(service, view, target, tally);
  if (gathered === undefined) return;
  await finalizerRecordAttempt(
    service,
    finalizerAttemptOf(service, {
      ...finalizerAttemptBase(gathered.subject, target),
      outcome: "Failed",
      ...failure,
      proposalBase: { ref: base.ref, commit: base.commit },
    }),
    tally,
  );
}

async function finalizerJobPushed(
  service: FinalizerService,
  view: FinalizationView,
): Promise<boolean> {
  const accepted = handoffAccepted(
    handoffSuperseded(await service.store.handoffGathering(view.claim)),
  );
  return accepted.accepted === "Handoff" && accepted.handoff.kind === "Source";
}

async function finalizerMergeConflicted(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<
    FinalizationProposalDecision,
    { decide: "RecordMergeConflict" }
  >,
  tally: FinalizerTally,
): Promise<void> {
  const { repository, candidate } = finalizerCandidateOf(view);
  const base = await finalizerProposalBase(service, repository, decision.base);
  if (base === undefined) {
    finalizerHold(service, tally, "ProposalBaseUnreadable");
    return;
  }
  if (
    (await finalizerJobPushed(service, view)) &&
    (await finalizerConflictRefused(
      service,
      view,
      repository,
      base,
      candidate,
      tally,
    ))
  )
    return;
  await finalizerProposalFailed(
    service,
    view,
    base,
    { failureKind: "MergeConflict" },
    tally,
  );
}

async function finalizerQueueFailedChecks(
  service: FinalizerService,
  view: FinalizationView,
  groupCommit: GitObjectId | undefined,
): Promise<QueueFailedChecks | undefined> {
  if (groupCommit === undefined || service.failedChecks === undefined)
    return undefined;
  const { repository } = finalizerCandidateOf(view);
  return service.failedChecks
    .read({
      repository: repository.repository,
      partition: view.claim.partition,
      commit: groupCommit,
    })
    .catch(() => undefined);
}

async function finalizerQueueChecksFailed(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<
    FinalizationProposalDecision,
    { decide: "RecordQueueChecksFailed" }
  >,
  tally: FinalizerTally,
): Promise<void> {
  const config = checkedFinalizerConfig(service.config);
  const { repository } = finalizerCandidateOf(view);
  const failures = await service.store.ticketQueueChecksFailures(view.claim);
  const base = await finalizerProposalBase(service, repository, decision.base);
  const rework = finalizationQueueRework(
    failures,
    config.proposalQueueReworksMax,
    base,
    decision.head,
  );
  if (rework.rework === "Hold" && rework.hold !== "ProposalMergesExhausted") {
    finalizerHold(service, tally, rework.hold);
    return;
  }
  const failedChecks = await finalizerQueueFailedChecks(
    service,
    view,
    decision.groupCommit,
  );
  if (rework.rework === "Hold") {
    finalizerHold(service, tally, rework.hold);
    tally.heldChecks = failedChecks;
    return;
  }
  await finalizerProposalFailed(
    service,
    view,
    rework.base,
    {
      failureKind: "QueueChecksFailed",
      ...(decision.groupCommit === undefined
        ? {}
        : { groupCommit: decision.groupCommit }),
      ...(failedChecks === undefined ? {} : { failedChecks }),
      ...(rework.recheckCommit === undefined
        ? {}
        : { recheckCommit: rework.recheckCommit }),
    },
    tally,
  );
}

function finalizerProposalFailureRecorded(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<
    FinalizationProposalDecision,
    { decide: "RecordMergeConflict" | "RecordQueueChecksFailed" }
  >,
  tally: FinalizerTally,
): Promise<void> {
  return decision.decide === "RecordMergeConflict"
    ? finalizerMergeConflicted(service, view, decision, tally)
    : finalizerQueueChecksFailed(service, view, decision, tally);
}

function finalizerProposalMergeReleased(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<
    FinalizationProposalDecision,
    { decide: "RefuseMergeAttempt" | "WaitMergeAttempt" }
  >,
  tally: FinalizerTally,
): Promise<void> {
  return decision.decide === "WaitMergeAttempt"
    ? finalizerReleaseProposalMergeAttempt(
        service,
        view,
        "Waiting",
        tally,
        decision.hold,
      )
    : finalizerReleaseProposalMergeAttempt(
        service,
        view,
        "Refused",
        tally,
        undefined,
      );
}

async function finalizerProposalEvaluatedTree(
  service: FinalizerService,
  view: FinalizationView,
  repository: RepositoryBinding,
  policy: "Serialized" | "Stacked",
): Promise<GitObjectId | "Unread" | "NoTree"> {
  const { claim } = view;
  if (policy === "Stacked") {
    const stack = await service.stacks?.current(claim.partition, claim.ticket);
    if (stack !== undefined) return stack.stackTree;
  }
  const accepted = handoffAccepted(
    handoffSuperseded(await service.store.handoffGathering(claim)),
  );
  if (accepted.accepted !== "Handoff" || accepted.handoff.kind !== "Source")
    return "NoTree";
  const tree = await service.git.readCommitTree({
    repository,
    commit: accepted.handoff.source.commit,
  });
  return tree ?? "Unread";
}

async function finalizerProposalMergeEvaluated(
  service: FinalizerService,
  view: FinalizationView,
  merged: GitObjectId,
): Promise<"Evaluated" | "Differs" | "Unread"> {
  const { finalization, repository } = view;
  if (finalization?.kind !== "GitMerge" || finalization.policy === "Direct")
    return "Evaluated";
  if (repository === undefined)
    throw new Error(
      "finalizer pass: a merge was concluded against no bound repository",
    );
  const evaluated = await finalizerProposalEvaluatedTree(
    service,
    view,
    repository,
    finalization.policy,
  );
  if (evaluated === "NoTree") return "Evaluated";
  if (evaluated === "Unread") return "Unread";
  const tree = await service.git.readCommitTree({ repository, commit: merged });
  if (tree === undefined) return "Unread";
  return tree === evaluated ? "Evaluated" : "Differs";
}

async function finalizerProposalMergeRechecked(
  service: FinalizerService,
  view: FinalizationView,
  tally: FinalizerTally,
): Promise<void> {
  const { target } = finalizerCandidateOf(view);
  const gathered = await finalizerGathered(service, view, target, tally);
  if (gathered === undefined) return;
  if (gathered.handoff?.kind !== "Source")
    throw new Error(
      "finalizer pass: a merge held to its evaluated tree was concluded for work with no source commit",
    );
  await finalizerRecheckRequired(
    service,
    gathered.subject,
    target,
    gathered.handoff.source.commit,
    { reason: "MergedTreeDiffers" },
    tally,
  );
}

async function finalizerProposalConcluded(
  service: FinalizerService,
  view: FinalizationView,
  merged: GitObjectId | undefined,
  tally: FinalizerTally,
): Promise<void> {
  const evaluated =
    merged === undefined
      ? "Evaluated"
      : await finalizerProposalMergeEvaluated(service, view, merged);
  switch (evaluated) {
    case "Evaluated":
      await finalizerConclude(
        service,
        view,
        { outcome: "FinalizationSucceeded" },
        tally,
      );
      return;
    case "Differs":
      await finalizerProposalMergeRechecked(service, view, tally);
      return;
    case "Unread":
      finalizerHold(service, tally, "IntegrationUnanswered");
      return;
    default:
      return assertNever(evaluated);
  }
}

async function finalizerProposalDecided(
  service: FinalizerService,
  view: FinalizationView,
  decision: FinalizationProposalDecision,
  tally: FinalizerTally,
): Promise<void> {
  switch (decision.decide) {
    case "Hold":
      finalizerHold(service, tally, decision.hold);
      tally.heldRereadInSecs = decision.rereadInSecs;
      return;
    case "Conclude":
      await finalizerProposalConcluded(service, view, decision.merged, tally);
      return;
    case "RefuseProposalAttempt":
      await finalizerReleaseProposalAttempt(
        service,
        view,
        "Refused",
        tally,
        undefined,
      );
      return;
    case "ProposeChange":
      await finalizerProposeChange(service, view, decision.request, tally);
      return;
    case "AdoptProposal":
      await finalizerAdoptProposal(service, view, decision, tally);
      return;
    case "ReconcileProposal":
      await finalizerReconcileProposal(service, view, decision.request, tally);
      return;
    case "MergeProposal":
      await finalizerMergeProposal(service, view, decision, tally);
      return;
    case "ReconcileMerge":
      await finalizerReconcileProposalMerge(service, view, decision, tally);
      return;
    case "UpdateProposal":
      await finalizerUpdateProposal(service, view, decision, tally);
      return;
    case "ReadQueue":
      await finalizerReadQueue(service, view, decision.merge, tally);
      return;
    case "Enqueue":
      await finalizerEnqueue(service, view, decision, tally);
      return;
    case "AdoptProposalHead":
      await finalizerAdoptProposalHead(service, view, decision.head, tally);
      return;
    case "RefuseMergeAttempt":
    case "WaitMergeAttempt":
      await finalizerProposalMergeReleased(service, view, decision, tally);
      return;
    case "RecordMergeConflict":
    case "RecordQueueChecksFailed":
      await finalizerProposalFailureRecorded(service, view, decision, tally);
      return;
    case "Abort":
      await finalizerProposalAborted(service, view, decision, tally);
      return;
    default:
      return assertNever(decision);
  }
}

async function finalizerProposalAborted(
  service: FinalizerService,
  view: FinalizationView,
  decision: Extract<FinalizationProposalDecision, { decide: "Abort" }>,
  tally: FinalizerTally,
): Promise<void> {
  if (!finalizerPreparationPriced(service, tally)) return;
  if (decision.dequeue !== undefined)
    await finalizerDequeue(service, view.claim, decision.dequeue, tally);
  await finalizerAbort(service, view, finalizerCandidateOf(view).target, tally);
}

async function finalizerProposal(
  service: FinalizerService,
  view: FinalizationView,
  tally: FinalizerTally,
): Promise<void> {
  const decision = finalizationProposalNext(
    { finalization: view.finalization, lifecycle: view.lifecycle },
    await finalizerGatherProposal(service, view),
    finalizerProposalBounds(service),
  );
  await finalizerProposalDecided(service, view, decision, tally);
}

function finalizerProposalBounds(
  service: FinalizerService,
): FinalizationProposalBounds {
  const config = checkedFinalizerConfig(service.config);
  return {
    publication: {
      creationsMax: config.proposalCreationsMax,
      reconciliationsMax: config.proposalReconciliationsMax,
    },
    merging: {
      mergesMax: config.proposalMergesMax,
      readingsMax: config.proposalMergeReadingsMax,
      updatesMax: config.proposalUpdatesMax,
    },
  };
}

async function finalizerDequeueEscalated(
  service: FinalizerService,
  view: FinalizationView,
  tally: FinalizerTally,
): Promise<void> {
  const { attempt, repository } = view;
  if (
    view.finalization?.kind !== "GitMerge" ||
    view.finalization.mode !== "PullRequestMerge" ||
    attempt?.candidate === undefined ||
    repository === undefined
  )
    return;
  const binding = service.forges.bindingOf(repository.repository);
  const stored = await service.store.changeProposal(view.claim);
  if (binding === undefined || stored === undefined) return;
  const dequeue = finalizationProposalDequeue(
    { finalization: view.finalization, lifecycle: view.lifecycle },
    {
      gathered: "Request",
      request: finalizerStoredRequest(
        binding,
        view.claim.partition,
        repository,
        stored,
      ),
      publication: stored.publication,
      merging: stored.merging,
      merge: {
        head: stored.adopted ?? stored.asked.head.commit,
        updating: stored.updating,
        queueing: stored.queueing,
      },
    },
    finalizerProposalBounds(service),
  );
  if (dequeue !== undefined)
    await finalizerDequeue(service, view.claim, dequeue, tally);
}

async function finalizerSubmit(
  service: FinalizerService,
  offer: FinalizationOffer,
  tally: FinalizerTally,
): Promise<void> {
  const submitted = await service.store.submitResult(offer);
  recordFinalizer(service.metrics, (metrics) => {
    metrics.conclusion(offer.conclusion.outcome, submitted.submitted);
  });
  if (
    submitted.submitted === "Submitted" ||
    submitted.submitted === "AlreadySubmitted"
  ) {
    tally.conclusions += 1;
  }
}

async function finalizerConclude(
  service: FinalizerService,
  view: FinalizationView,
  conclusion: FinalizationConclusion,
  tally: FinalizerTally,
): Promise<void> {
  const attempt = view.attempt;
  if (attempt === undefined && view.finalization?.kind !== "None") {
    throw new Error(
      "finalizer pass: a conclusion named no attempt to carry it",
    );
  }
  await finalizerSubmit(
    service,
    {
      claim: view.claim,
      ...(attempt === undefined ? {} : { attempt: attempt.attempt }),
      conclusion,
    },
    tally,
  );
}

function finalizerUnavailableKind(
  reason: FinalizerHoldReason | undefined,
): FinalizationUnavailableKind | undefined {
  return finalizationUnavailableKinds.find((kind) => kind === reason);
}

async function finalizerRecordHold(
  service: FinalizerService,
  claim: FinalizationClaim,
  view: FinalizationView | undefined,
  tally: FinalizerTally,
): Promise<void> {
  const reason = tally.heldReason;
  const kind = finalizerUnavailableKind(reason);
  if (reason !== undefined && kind === undefined) return;
  const refused = kind === "TargetPathsRefused" ? tally.heldRefused : undefined;
  if ((kind === "TargetPathsRefused") !== (refused !== undefined))
    throw new Error(
      "finalizer pass: a refused-paths hold and the files it is over travel together",
    );
  const checks =
    kind === "ProposalMergesExhausted" ? tally.heldChecks : undefined;
  const held = await service.store.recordHold({
    claim,
    ...(kind === undefined ? {} : { kind }),
    ...(refused === undefined ? {} : { refused }),
    ...(checks === undefined ? {} : { failedChecks: checks }),
  });
  const config = checkedFinalizerConfig(service.config);
  if (kind === undefined || held.held !== "Recorded") return;
  const escalated = held.passes >= finalizationHoldPassesMax(config, kind);
  recordFinalizer(service.metrics, (metrics) => {
    metrics.holdRecorded({
      ticket: claim.ticket,
      request: claim.request,
      kind,
      passes: held.passes,
      escalated,
    });
  });
  if (!escalated) return;
  if (view !== undefined) await finalizerDequeueEscalated(service, view, tally);
  await finalizerSubmit(
    service,
    { claim, conclusion: { outcome: "FinalizationResultUnavailable", kind } },
    tally,
  );
}

const finalizerHoldsReleased: readonly FinalizerHoldReason[] = [
  "PassCeilingReached",
];

const finalizerHoldsOnForge: readonly FinalizerHoldReason[] = [
  "ProposalMergeBlocked",
  "ProposalHeadMoved",
  "ProposalQueued",
];

type FinalizerStepped =
  | { readonly stepped: "Gone" }
  | { readonly stepped: "Moved"; readonly view: FinalizationView }
  | {
      readonly stepped: "Stopped";
      readonly view: FinalizationView | undefined;
      readonly reopened: boolean;
    };

async function finalizerAdvanceStep(
  service: FinalizerService,
  claim: FinalizationClaim,
  tally: FinalizerTally,
  first: boolean,
): Promise<FinalizerStepped> {
  tally.heldReason = undefined;
  tally.heldRefused = undefined;
  tally.heldChecks = undefined;
  tally.heldRereadInSecs = undefined;
  const gathered = await finalizerGather(service, claim);
  if (gathered === undefined) return { stepped: "Gone" };
  if (gathered.gathered === "Held") {
    finalizerHold(service, tally, gathered.hold);
    return {
      stepped: "Stopped",
      view: undefined,
      reopened: finalizerHoldsReleased.includes(gathered.hold),
    };
  }
  const view = gathered.view;
  const decision = finalizationNext(
    checkedFinalizerConfig(service.config),
    view,
  );
  if (!first && decision.decide === "Prepare")
    return { stepped: "Stopped", view, reopened: true };
  const moves = finalizerMovesOf(tally);
  const concluded = tally.conclusions;
  await finalizerAdvanceDecided(service, view, decision, tally);
  const held = tally.heldReason;
  if (tally.conclusions !== concluded || held !== undefined)
    return {
      stepped: "Stopped",
      view,
      reopened:
        tally.conclusions === concluded &&
        held !== undefined &&
        finalizerHoldsReleased.includes(held),
    };
  return finalizerMovesOf(tally) > moves
    ? { stepped: "Moved", view }
    : { stepped: "Stopped", view, reopened: false };
}

function finalizerMovesOf(tally: FinalizerTally): number {
  return (
    tally.preparations +
    tally.promotions +
    tally.reconciliations +
    tally.proposals
  );
}

async function finalizerAdvance(
  service: FinalizerService,
  claim: FinalizationClaim,
  tally: FinalizerTally,
): Promise<void> {
  const config = checkedFinalizerConfig(service.config);
  const spent = tally.conclusions;
  let stepped = await finalizerAdvanceStep(service, claim, tally, true);
  for (
    let step = 1;
    step < config.claimStepsPerPassMax && stepped.stepped === "Moved";
    step += 1
  ) {
    if (!(await service.store.extendClaim(claim, config.requestClaimLeaseSecs)))
      return;
    stepped = await finalizerAdvanceStep(service, claim, tally, false);
  }
  if (stepped.stepped === "Gone") return;
  if (tally.conclusions === spent)
    await finalizerRecordHold(service, claim, stepped.view, tally);
  const held = tally.conclusions === spent ? tally.heldReason : undefined;
  if (
    tally.conclusions === spent &&
    (stepped.stepped === "Moved" || stepped.reopened)
  )
    await service.store.releaseClaim(claim);
  else await finalizerAdvanceDue(service, claim, held, tally);
  recordFinalizer(service.metrics, (metrics) => {
    metrics.advanced(claim.request, held);
  });
}

async function finalizerAdvanceDue(
  service: FinalizerService,
  claim: FinalizationClaim,
  held: FinalizerHoldReason | undefined,
  tally: FinalizerTally,
): Promise<void> {
  const rereadInSecs = tally.heldRereadInSecs;
  if (
    held === undefined ||
    !finalizerHoldsOnForge.includes(held) ||
    rereadInSecs === undefined
  )
    return;
  const config = checkedFinalizerConfig(service.config);
  if (rereadInSecs < config.requestClaimLeaseSecs)
    await service.store.extendClaim(claim, rereadInSecs);
}

async function finalizerAdvanceDecided(
  service: FinalizerService,
  view: FinalizationView,
  decision: FinalizationDecision,
  tally: FinalizerTally,
): Promise<void> {
  const config = checkedFinalizerConfig(service.config);
  const claim = view.claim;
  const ceilingReached = (spent: FinalizerCeiling, ceiling: number): boolean =>
    finalizerCeilingReached(service, tally, spent, ceiling);
  switch (decision.decide) {
    case "Settled":
      await service.store.settleClaim(claim);
      return;
    case "Hold":
      finalizerHold(service, tally, decision.hold);
      return;
    case "Prepare":
      if (ceilingReached("preparations", config.preparationsPerPassMax)) return;
      tally.preparations += 1;
      recordFinalizer(service.metrics, (metrics) => {
        metrics.preparation(decision.restartsSpent);
      });
      await finalizerPrepare(service, view, decision.target, tally);
      return;
    case "Abort":
      if (!finalizerPreparationPriced(service, tally)) return;
      await finalizerAbort(service, view, decision.target, tally);
      return;
    case "Promote":
      if (ceilingReached("promotions", config.promotionsPerPassMax)) return;
      tally.promotions += 1;
      await finalizerPromote(service, view, tally);
      return;
    case "Reconcile":
      if (ceilingReached("reconciliations", config.reconciliationsPerPassMax))
        return;
      tally.reconciliations += 1;
      await finalizerProve(service, view, decision.permit, tally);
      return;
    case "Propose":
      if (ceilingReached("proposals", config.proposalsPerPassMax)) return;
      await finalizerProposal(service, view, tally);
      return;
    case "Conclude":
      await finalizerConclude(service, view, decision.conclusion, tally);
      return;
    default:
      return assertNever(decision);
  }
}

const stackRemovalsPerPassMax = 8;

const stackPreparationsPerPassMax = 8;

const stackEvaluatingPerPassMax = 16;

const stackRestacksPerPassMax = 8;

async function finalizerInvalidateStacks(
  service: FinalizerService,
  epoch: RecoveryEpoch,
): Promise<void> {
  const stacks = service.stacks;
  if (stacks === undefined) return;
  const groups = new Map<string, EvaluatingStack[]>();
  const evaluating = await stacks
    .evaluating(stackEvaluatingPerPassMax)
    .catch((): readonly EvaluatingStack[] => []);
  for (const each of evaluating) {
    const key = JSON.stringify([
      each.partition.tenant,
      each.partition.project,
      each.repository,
      each.target ?? null,
    ]);
    groups.set(key, [...(groups.get(key) ?? []), each]);
  }
  for (const group of groups.values()) {
    const [first] = group;
    if (first === undefined) continue;
    const queue = await stacks
      .queue(first.partition, first.repository, first.target)
      .catch((): undefined => undefined);
    if (queue === undefined) continue;
    for (const dead of stackInvalidations(group, queue))
      await stacks.invalidate(dead.partition, dead.ticket, dead.cycle, epoch);
  }
}

async function finalizerRestackFolds(
  service: FinalizerService,
  epoch: RecoveryEpoch,
  due: RestackableStack,
  line: readonly StackMember[],
  accepted: GitObjectId,
): Promise<boolean> {
  const repository = {
    partition: due.partition,
    repository: asRepositoryId(due.repository),
    recoveryEpoch: epoch,
  };
  const tip = await stackTipObserved(service.git, repository, due.target);
  if (tip === undefined) return false;
  const fold = { tip: tip.commit, line, accepted };
  const refusals = service.restackRefusals;
  if (restackRefused(refusals, due.partition, due.ticket, fold)) return false;
  const folded = await service.git
    .foldStack({
      repository,
      tip,
      beneath: line.map((member) => member.commit),
      candidate: accepted,
    })
    .catch((): undefined => undefined);
  if (folded?.folded === "Conflicted")
    restackRefuse(refusals, due.partition, due.ticket, fold);
  if (folded?.folded !== "Stack") return false;
  restackForget(refusals, due.partition, due.ticket);
  return true;
}

async function finalizerRestackStacks(
  service: FinalizerService,
  owner: FinalizerOwnerId,
  epoch: RecoveryEpoch,
  tally: FinalizerTally,
): Promise<void> {
  const stacks = service.stacks;
  if (stacks === undefined) return;
  const config = checkedFinalizerConfig(service.config);
  const restackable = await stacks
    .restackable(stackRestacksPerPassMax)
    .catch((): readonly [] => []);
  for (const due of restackable) {
    const read = await Promise.all([
      stacks.queue(due.partition, due.repository, due.target),
      stacks.stackFailures(due.partition, due.ticket),
    ]).catch((): undefined => undefined);
    if (read === undefined) continue;
    const [queue, stackFailures] = read;
    const line = restackLine(
      { ticket: due.ticket, stackFailures, restackedOver: due.restackedOver },
      queue,
    );
    const accepted = queue.find((entry) => entry.ticket === due.ticket);
    if (line === undefined || accepted === undefined) continue;
    if (
      !(await finalizerRestackFolds(service, epoch, due, line, accepted.commit))
    )
      continue;
    const claim = await service.store.claimUnattempted(
      owner,
      epoch,
      due.partition,
      due.ticket,
      config.requestClaimLeaseSecs,
    );
    if (claim === undefined) continue;
    await finalizerRestack(service, claim, accepted.commit, line, tally);
  }
}

async function finalizerRestack(
  service: FinalizerService,
  claim: FinalizationClaim,
  accepted: GitObjectId,
  line: readonly StackMember[],
  tally: FinalizerTally,
): Promise<void> {
  const gathered = await finalizerGather(service, claim);
  if (gathered === undefined) return;
  if (gathered.gathered === "Held") {
    finalizerHold(service, tally, gathered.hold);
    return;
  }
  const target = gathered.view.observedTarget;
  if (target === undefined) {
    finalizerHold(service, tally, "TargetUnobserved");
    return;
  }
  const prepared = await finalizerGathered(
    service,
    gathered.view,
    target,
    tally,
  );
  if (prepared === undefined) return;
  await finalizerRecordAttempt(
    service,
    finalizerAttemptOf(service, {
      ...finalizerAttemptBase(prepared.subject, target),
      outcome: "Failed",
      failureKind: "Restack",
      recheckCommit: accepted,
      restackBeneath: line,
    }),
    tally,
  );
}

async function finalizerPrepareStacks(
  service: FinalizerService,
  epoch: RecoveryEpoch,
): Promise<void> {
  const stacks = service.stacks;
  if (stacks === undefined) return;
  for (const due of await stacks.unprepared(stackPreparationsPerPassMax)) {
    const prepared = await stackPrepared(
      { store: stacks, briefs: service.ticketBriefs, git: service.git },
      epoch,
      due,
    );
    if (prepared === undefined) continue;
    const left = await stacks.prepare(due.partition, prepared);
    if (left !== "Written" && prepared.prepared === "Stack")
      await finalizerStackUnheld(service, epoch, due, prepared.stack);
  }
}

async function finalizerStackUnheld(
  service: FinalizerService,
  epoch: RecoveryEpoch,
  due: UnpreparedStack,
  stack: EvaluationStack,
): Promise<void> {
  const held = await service.stacks?.read(due.partition, due.ticket, due.cycle);
  if (held?.stackCommit === stack.stackCommit) return;
  await service.git
    .removeStack({
      repository: {
        partition: due.partition,
        repository: asRepositoryId(due.repository),
        recoveryEpoch: epoch,
      },
      ref: stackRefOf(due.ticket, due.cycle),
      commit: stack.stackCommit,
    })
    .catch((): undefined => undefined);
}

async function finalizerSweepStacks(
  service: FinalizerService,
  epoch: RecoveryEpoch,
): Promise<void> {
  const stacks = service.stacks;
  if (stacks === undefined) return;
  for (const due of await stacks.removable(stackRemovalsPerPassMax)) {
    const removed = await service.git.removeStack({
      repository: {
        partition: due.partition,
        repository: asRepositoryId(due.repository),
        recoveryEpoch: epoch,
      },
      ref: stackRefOf(due.ticket, due.cycle),
      commit: due.commit,
    });
    if (removed.removed === "Removed")
      await stacks.remove(due.partition, due.ticket, due.cycle);
  }
  for (const due of await stacks.unrecorded(stackRemovalsPerPassMax)) {
    const removed = await service.git.removeUnrecordedStack({
      repository: {
        partition: due.partition,
        repository: asRepositoryId(due.repository),
        recoveryEpoch: epoch,
      },
      ref: stackRefOf(due.ticket, due.cycle),
      candidate: due.candidate,
    });
    if (removed.removed === "Removed")
      await stacks.remove(due.partition, due.ticket, due.cycle);
  }
}

export async function finalizerPass(
  service: FinalizerService,
  owner: FinalizerOwnerId,
  epoch: RecoveryEpoch,
): Promise<FinalizerPassReport> {
  const config = checkedFinalizerConfig(service.config);
  const reopened = await finalizerFence(service, epoch);
  const tally: FinalizerTally = {
    rereadings: 0,
    preparations: 0,
    promotions: 0,
    reconciliations: 0,
    proposals: 0,
    conclusions: 0,
    holds: 0,
    heldReason: undefined,
    heldRefused: undefined,
    heldChecks: undefined,
    heldRereadInSecs: undefined,
  };
  await finalizerReadHolds(service, epoch, tally);
  const claims = await service.store.claimRequests(
    owner,
    epoch,
    config.requestsPerPassMax,
    config.requestClaimLeaseSecs,
  );
  recordFinalizer(service.metrics, (metrics) => {
    metrics.claiming(claims.length, config.requestsPerPassMax);
  });
  for (const claim of claims) await finalizerAdvance(service, claim, tally);
  await finalizerInvalidateStacks(service, epoch);
  await finalizerRestackStacks(service, owner, epoch, tally);
  await finalizerPrepareStacks(service, epoch);
  await finalizerSweepStacks(service, epoch);
  return {
    reopened,
    rereadings: tally.rereadings,
    preparations: tally.preparations,
    promotions: tally.promotions,
    reconciliations: tally.reconciliations,
    proposals: tally.proposals,
    conclusions: tally.conclusions,
    holds: tally.holds,
  };
}
