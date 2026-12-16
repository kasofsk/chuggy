import { textCodePointsCount } from "../contract/http.ts";
import type { BriefFinalizationOf } from "../contract/brief.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import {
  changeProposalAdoptionNext,
  changeProposalMergeNext,
  changeProposalAddressed,
  changeProposalMergeRequest,
  changeProposalPublicationNext,
  proposalBodyCharsMax,
  proposalTitleCharsMax,
  type ChangeProposalAdoptionGathered,
  type ChangeProposalCreated,
  type ChangeProposalCreationAnswer,
  type ChangeProposalEvidence,
  type ChangeProposalIdentity,
  type ChangeProposalMerged,
  type ChangeProposalMergedStanding,
  type ChangeProposalMergeAnswer,
  type ChangeProposalMergeConcluded,
  type ChangeProposalMergeGathered,
  type ChangeProposalMergeReconciled,
  type ChangeProposalMergeReconciliationAnswer,
  type ChangeProposalMergeRequest,
  type ChangeProposalMerging,
  type ChangeProposalMergingBounds,
  type ChangeProposalPublication,
  type ChangeProposalPublicationBounds,
  type ChangeProposalEnqueued,
  type ChangeProposalForgeReply,
  type ChangeProposalQueueing,
  type ChangeProposalQueueRead,
  type ChangeProposalQueueStanding,
  type ChangeProposalReconciled,
  type ChangeProposalReconciliationAnswer,
  type ChangeProposalRequest,
  type ChangeProposalRequestIdentity,
  type ChangeProposalUpdated,
  type ChangeProposalUpdating,
  type OpenedChangeProposalPublication,
  type ProposalMarker,
  type ProposalQueueInstant,
} from "./changeProposal.ts";
import { allClosingLifecycles } from "./finalizer.ts";
import type {
  CommitPermitId,
  FinalizationClaim,
  GitObjectId,
  GitRefName,
  ObservedTarget,
} from "./finalizer.ts";
import type { FinalizationHoldKind } from "./finalizer.ts";
import type { Lifecycle } from "./projectStore.ts";
import {
  briefIntentLines,
  type BriefIntent,
  type DraftBrief,
} from "./ticketBrief.ts";

const finalizationProposalMarkerSeparator = "\n\n";

export type FinalizationProposalGathered =
  | {
      readonly gathered: "Request";
      readonly request: ChangeProposalRequest;
      readonly publication: ChangeProposalPublication;
      readonly merging: ChangeProposalMerging;
      readonly merge: ChangeProposalMergeGathered;
      readonly adoption?: ChangeProposalAdoptionGathered;
    }
  | { readonly gathered: "Unbound" }
  | { readonly gathered: "BaseUnreadable" }
  | { readonly gathered: "BaseIsHead" };

export type FinalizationProposalDecision =
  | {
      readonly decide: "ProposeChange";
      readonly request: ChangeProposalRequest;
    }
  | {
      readonly decide: "ReconcileProposal";
      readonly request: ChangeProposalRequest;
    }
  | { readonly decide: "RefuseProposalAttempt" }
  | {
      readonly decide: "AdoptProposal";
      readonly request: ChangeProposalRequest;
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly decide: "MergeProposal";
      readonly request: ChangeProposalRequest;
      readonly merge: ChangeProposalMergeRequest;
    }
  | {
      readonly decide: "ReconcileMerge";
      readonly request: ChangeProposalRequest;
      readonly merge: ChangeProposalMergeRequest;
    }
  | {
      readonly decide: "UpdateProposal";
      readonly request: ChangeProposalRequest;
      readonly merge: ChangeProposalMergeRequest;
    }
  | {
      readonly decide: "ReadQueue";
      readonly request: ChangeProposalRequest;
      readonly merge: ChangeProposalMergeRequest;
    }
  | {
      readonly decide: "Enqueue";
      readonly request: ChangeProposalRequest;
      readonly merge: ChangeProposalMergeRequest;
      readonly requeuedAfterMs?: ProposalQueueInstant;
    }
  | { readonly decide: "AdoptProposalHead"; readonly head: GitObjectId }
  | { readonly decide: "RefuseMergeAttempt" }
  | { readonly decide: "WaitMergeAttempt"; readonly hold: FinalizationHoldKind }
  | { readonly decide: "RecordMergeConflict"; readonly base: GitRefName }
  | {
      readonly decide: "RecordQueueChecksFailed";
      readonly base: GitRefName;
      readonly head: GitObjectId;
      readonly groupCommit?: GitObjectId;
    }
  | { readonly decide: "Abort"; readonly dequeue?: ChangeProposalMergeRequest }
  | { readonly decide: "Conclude"; readonly merged?: GitObjectId }
  | {
      readonly decide: "Hold";
      readonly hold: FinalizationHoldKind;
      readonly rereadInSecs?: number;
    };

export interface FinalizationProposalStanding {
  readonly finalization: BriefFinalizationOf<GitRefName> | undefined;
  readonly lifecycle: Lifecycle;
}

export interface FinalizationProposalBounds {
  readonly publication: ChangeProposalPublicationBounds;
  readonly merging: ChangeProposalMergingBounds;
}

export interface FinalizationQueueChecksFailures {
  readonly sendbacks: number;
  readonly rechecked: boolean;
}

export type FinalizationQueueRework =
  | {
      readonly rework: "Record";
      readonly base: ObservedTarget;
      readonly recheckCommit?: GitObjectId;
    }
  | { readonly rework: "Hold"; readonly hold: FinalizationHoldKind };

export function finalizationQueueRework(
  failures: FinalizationQueueChecksFailures,
  reworksMax: number,
  base: ObservedTarget | undefined,
  head: GitObjectId,
): FinalizationQueueRework {
  if (!Number.isSafeInteger(failures.sendbacks) || failures.sendbacks < 0)
    throw new RangeError("queue rework: sendbacks are not a count");
  if (!Number.isSafeInteger(reworksMax) || reworksMax < 1)
    throw new RangeError("queue rework: the bound must be positive");
  if (failures.rechecked && failures.sendbacks >= reworksMax)
    return { rework: "Hold", hold: "ProposalMergesExhausted" };
  if (base === undefined)
    return { rework: "Hold", hold: "ProposalBaseUnreadable" };
  return failures.rechecked
    ? { rework: "Record", base }
    : { rework: "Record", base, recheckCommit: head };
}

export function finalizationProposalMergedStanding(
  finalization: BriefFinalizationOf<GitRefName> | undefined,
): ChangeProposalMergedStanding {
  return finalization?.kind === "GitMerge" &&
    finalization.mode === "PullRequestMerge"
    ? "Accepted"
    : "Contradictory";
}

function finalizationProposalHeld(
  reason: Extract<
    ReturnType<typeof changeProposalPublicationNext>,
    { next: "Held" }
  >["reason"],
): FinalizationHoldKind {
  switch (reason) {
    case "CreationsExhausted":
      return "ProposalCreationsExhausted";
    case "EvidenceUnstorable":
      return "ProposalEvidenceUnstorable";
    default:
      return assertNever(reason);
  }
}

function finalizationProposalMergeHeld(
  reason: Extract<
    ReturnType<typeof changeProposalMergeNext>,
    { next: "Held" }
  >["reason"],
): FinalizationHoldKind {
  switch (reason) {
    case "MergesExhausted":
    case "UpdatesExhausted":
      return "ProposalMergesExhausted";
    case "Blocked":
      return "ProposalMergeBlocked";
    case "HeadMoved":
      return "ProposalHeadMoved";
    case "Closed":
    case "ProposalAbsent":
      return "ProposalAbsent";
    case "EvidenceUnstorable":
      return "ProposalEvidenceUnstorable";
    case "Queued":
      return "ProposalQueued";
    case "QueueTimedOut":
      return "ProposalQueueTimedOut";
    case "Dequeued":
      return "ProposalDequeued";
    default:
      return assertNever(reason);
  }
}

function finalizationProposalMergeHold(
  next: Extract<ReturnType<typeof changeProposalMergeNext>, { next: "Held" }>,
): FinalizationProposalDecision {
  const hold = finalizationProposalMergeHeld(next.reason);
  return next.rereadInSecs === undefined
    ? { decide: "Hold", hold }
    : { decide: "Hold", hold, rereadInSecs: next.rereadInSecs };
}

function finalizationProposalMerged(
  request: ChangeProposalRequest,
  merge: ChangeProposalMergeConcluded,
): FinalizationProposalDecision {
  switch (merge.merged) {
    case "Merged":
      return { decide: "Conclude", merged: merge.mergeCommit };
    case "NotMergeable":
      return { decide: "RecordMergeConflict", base: request.base.ref };
    default:
      return assertNever(merge);
  }
}

function finalizationProposalMergeAddress(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  head: GitObjectId,
): ChangeProposalMergeRequest | undefined {
  const proposal = changeProposalAddressed(evidence.identity);
  return proposal === undefined
    ? undefined
    : changeProposalMergeRequest({
        binding: request.binding,
        partition: request.partition,
        repository: request.repository,
        proposal,
        marker: request.marker,
        headCommit: head,
      });
}

function finalizationProposalAddressed(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  head: GitObjectId,
  decide:
    | "MergeProposal"
    | "ReconcileMerge"
    | "UpdateProposal"
    | "ReadQueue"
    | "Enqueue",
): FinalizationProposalDecision {
  const merge = finalizationProposalMergeAddress(request, evidence, head);
  return merge === undefined
    ? { decide: "Hold", hold: "ProposalUnaddressed" }
    : { decide, request, merge };
}

function finalizationProposalQueuedMaybe(
  queueing: ChangeProposalQueueing,
): boolean {
  return (
    queueing.standing?.enabled === true &&
    (queueing.standing.queued || queueing.unread)
  );
}

function finalizationProposalAborted(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  merge: ChangeProposalMergeGathered,
): FinalizationProposalDecision {
  const dequeue = finalizationProposalQueuedMaybe(merge.queueing)
    ? finalizationProposalMergeAddress(request, evidence, merge.head)
    : undefined;
  return dequeue === undefined
    ? { decide: "Abort" }
    : { decide: "Abort", dequeue };
}

function finalizationProposalEnqueue(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  head: GitObjectId,
  requeuedAfterMs: ProposalQueueInstant | undefined,
): FinalizationProposalDecision {
  const decided = finalizationProposalAddressed(
    request,
    evidence,
    head,
    "Enqueue",
  );
  return decided.decide === "Enqueue" && requeuedAfterMs !== undefined
    ? { ...decided, requeuedAfterMs }
    : decided;
}

const finalizationProposalAddressedActs = {
  Merge: "MergeProposal",
  Update: "UpdateProposal",
  ReadByNumber: "ReconcileMerge",
  ReadQueue: "ReadQueue",
} as const;

function finalizationProposalMergeNext(
  finalization: FinalizationProposalStanding,
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  merging: ChangeProposalMerging,
  merge: ChangeProposalMergeGathered,
  bounds: ChangeProposalMergingBounds,
): FinalizationProposalDecision {
  if (evidence.status === "Merged" && evidence.mergeCommit !== undefined)
    return { decide: "Conclude", merged: evidence.mergeCommit };
  const next = changeProposalMergeNext(request, merging, merge, bounds);
  const closing = allClosingLifecycles.includes(finalization.lifecycle);
  switch (next.next) {
    case "Merge":
    case "Update":
      return closing
        ? { decide: "Abort" }
        : finalizationProposalAddressed(
            request,
            evidence,
            merge.head,
            finalizationProposalAddressedActs[next.next],
          );
    case "Enqueue":
      return closing
        ? finalizationProposalAborted(request, evidence, merge)
        : finalizationProposalEnqueue(
            request,
            evidence,
            merge.head,
            next.requeuedAfterMs,
          );
    case "Adopt":
      return { decide: "AdoptProposalHead", head: next.head };
    case "ReadByNumber":
    case "ReadQueue":
      return finalizationProposalAddressed(
        request,
        evidence,
        merge.head,
        finalizationProposalAddressedActs[next.next],
      );
    case "RefuseAttempt":
      return { decide: "RefuseMergeAttempt" };
    case "Wait":
      return {
        decide: "WaitMergeAttempt",
        hold: finalizationProposalMergeHeld(next.reason),
      };
    case "Concluded":
      return finalizationProposalMerged(request, next.merge);
    case "ChecksFailed":
      return {
        decide: "RecordQueueChecksFailed",
        base: request.base.ref,
        head: merge.head,
        ...(next.removal.groupCommit === undefined
          ? {}
          : { groupCommit: next.removal.groupCommit }),
      };
    case "Refused":
      return { decide: "Hold", hold: "ProposalRefused" };
    case "Held":
      return closing && next.reason === "Queued"
        ? finalizationProposalAborted(request, evidence, merge)
        : finalizationProposalMergeHold(next);
    default:
      return assertNever(next);
  }
}

function finalizationProposalAdoption(
  request: ChangeProposalRequest,
  adoption: ChangeProposalAdoptionGathered,
): FinalizationProposalDecision {
  const next = changeProposalAdoptionNext(request, adoption);
  switch (next.next) {
    case "Adopt":
      return { decide: "AdoptProposal", request, evidence: next.evidence };
    case "Create":
      return { decide: "ProposeChange", request };
    case "Held":
      return {
        decide: "Hold",
        hold:
          next.reason === "Denied" ? "ProposalDenied" : "ProposalUnavailable",
      };
    default:
      return assertNever(next);
  }
}

export function finalizationProposalNext(
  finalization: FinalizationProposalStanding,
  gathered: FinalizationProposalGathered,
  bounds: FinalizationProposalBounds,
): FinalizationProposalDecision {
  if (gathered.gathered === "Unbound")
    return { decide: "Hold", hold: "ProposalDenied" };
  if (gathered.gathered === "BaseUnreadable")
    return { decide: "Hold", hold: "ProposalBaseUnreadable" };
  if (gathered.gathered === "BaseIsHead")
    return { decide: "Hold", hold: "ProposalBaseIsHead" };
  const { request } = gathered;
  const merged = finalizationProposalMergedStanding(finalization.finalization);
  const merges = merged === "Accepted";
  const next = changeProposalPublicationNext(
    request,
    gathered.publication,
    bounds.publication,
    merged,
  );
  switch (next.next) {
    case "Create":
      return gathered.publication.publication === "Unopened" &&
        gathered.adoption !== undefined
        ? finalizationProposalAdoption(request, gathered.adoption)
        : { decide: "ProposeChange", request };
    case "Reconcile":
      return { decide: "ReconcileProposal", request };
    case "RefuseAttempt":
      return { decide: "RefuseProposalAttempt" };
    case "Accepted":
      return merges
        ? finalizationProposalMergeNext(
            finalization,
            request,
            next.evidence,
            gathered.merging,
            gathered.merge,
            bounds.merging,
          )
        : { decide: "Conclude" };
    case "Refused":
      return { decide: "Hold", hold: "ProposalRefused" };
    case "Held":
      return { decide: "Hold", hold: finalizationProposalHeld(next.reason) };
    default:
      return assertNever(next);
  }
}

export type FinalizationProposalRecording =
  | {
      readonly record: "Creation";
      readonly created: ChangeProposalCreationAnswer;
    }
  | {
      readonly record: "Reconciliation";
      readonly reconciled: ChangeProposalReconciliationAnswer;
    }
  | { readonly record: "Decline"; readonly hold: FinalizationHoldKind }
  | { readonly record: "Nothing"; readonly hold: FinalizationHoldKind }
  | { readonly record: "Unanswered" };

export function finalizationProposalCreationRecording(
  created: ChangeProposalCreated,
): FinalizationProposalRecording {
  switch (created.created) {
    case "Created":
    case "AlreadyExists":
    case "Contradictory":
      return { record: "Creation", created };
    case "Unavailable":
      return { record: "Decline", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Decline", hold: "ProposalDenied" };
    case "Ambiguous":
      return { record: "Unanswered" };
    default:
      return assertNever(created);
  }
}

export function finalizationProposalReadingRecording(
  reconciled: ChangeProposalReconciled,
): FinalizationProposalRecording {
  switch (reconciled.reconciled) {
    case "Accepted":
    case "Absent":
    case "Contradictory":
      return { record: "Reconciliation", reconciled };
    case "Unavailable":
      return { record: "Nothing", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Nothing", hold: "ProposalDenied" };
    default:
      return assertNever(reconciled);
  }
}

export type FinalizationProposalMergeRecording =
  | { readonly record: "Merge"; readonly merged: ChangeProposalMergeAnswer }
  | { readonly record: "Refusal" }
  | {
      readonly record: "Reading";
      readonly reconciled: ChangeProposalMergeReconciliationAnswer;
      readonly hold: FinalizationHoldKind | undefined;
    }
  | { readonly record: "Decline"; readonly hold: FinalizationHoldKind }
  | { readonly record: "Nothing"; readonly hold: FinalizationHoldKind }
  | { readonly record: "Unanswered" };

export function finalizationProposalMergeRecording(
  merged: ChangeProposalMerged,
): FinalizationProposalMergeRecording {
  switch (merged.merged) {
    case "Merged":
    case "HeadMoved":
      return { record: "Merge", merged };
    case "NotMergeable":
      return merged.reason === "Conflict"
        ? {
            record: "Merge",
            merged: { merged: "NotMergeable", reason: merged.reason },
          }
        : { record: "Refusal" };
    case "Unavailable":
      return { record: "Decline", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Decline", hold: "ProposalDenied" };
    case "Ambiguous":
      return { record: "Unanswered" };
    default:
      return assertNever(merged);
  }
}

export function finalizationProposalMergeReadingRecording(
  reconciled: ChangeProposalMergeReconciled,
): FinalizationProposalMergeRecording {
  switch (reconciled.reconciled) {
    case "Accepted":
    case "Unmerged":
    case "Absent":
      return { record: "Reading", reconciled, hold: undefined };
    case "Contradictory":
      return {
        record: "Reading",
        reconciled,
        hold:
          reconciled.contradiction === "Closed"
            ? finalizationProposalMergeHeld("Closed")
            : undefined,
      };
    case "Unavailable":
      return { record: "Nothing", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Nothing", hold: "ProposalDenied" };
    default:
      return assertNever(reconciled);
  }
}

export type FinalizationProposalUpdateRecording =
  | { readonly record: "Asked" | "Refused" }
  | { readonly record: "Declined"; readonly hold: FinalizationHoldKind };

export type ChangeProposalUpdateWrite = "Asked" | "Refused" | "Declined";

export type ChangeProposalAnsweredAct = "merge" | "updateBranch";

export const allChangeProposalAnsweredActs: readonly ChangeProposalAnsweredAct[] =
  ["merge", "updateBranch"];

export interface ChangeProposalAnswer {
  readonly outcome: string;
  readonly reply?: ChangeProposalForgeReply;
}

export function finalizationProposalUpdateRecording(
  updated: ChangeProposalUpdated,
): FinalizationProposalUpdateRecording {
  switch (updated.updated) {
    case "Accepted":
    case "Ambiguous":
      return { record: "Asked" };
    case "Refused":
      return { record: "Refused" };
    case "Unavailable":
      return { record: "Declined", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Declined", hold: "ProposalDenied" };
    default:
      return assertNever(updated);
  }
}

export type FinalizationProposalQueueRecording =
  | {
      readonly record: "Standing";
      readonly standing: ChangeProposalQueueStanding;
    }
  | { readonly record: "Nothing"; readonly hold: FinalizationHoldKind };

export function finalizationProposalQueueRecording(
  read: ChangeProposalQueueRead,
): FinalizationProposalQueueRecording {
  switch (read.read) {
    case "Standing":
      return { record: "Standing", standing: read.standing };
    case "Unavailable":
      return { record: "Nothing", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Nothing", hold: "ProposalDenied" };
    default:
      return assertNever(read);
  }
}

export type FinalizationProposalEnqueueRecording =
  | { readonly record: "Queued" | "Refused" }
  | { readonly record: "Declined"; readonly hold: FinalizationHoldKind };

export type ChangeProposalEnqueueWrite = "Queued" | "Refused" | "Declined";

export function finalizationProposalEnqueueRecording(
  enqueued: ChangeProposalEnqueued,
): FinalizationProposalEnqueueRecording {
  switch (enqueued.enqueued) {
    case "Queued":
      return { record: "Queued" };
    case "Refused":
    case "Ambiguous":
      return { record: "Refused" };
    case "Unavailable":
      return { record: "Declined", hold: "ProposalUnavailable" };
    case "Denied":
      return { record: "Declined", hold: "ProposalDenied" };
    default:
      return assertNever(enqueued);
  }
}

export function finalizationProposalDequeue(
  finalization: FinalizationProposalStanding,
  gathered: FinalizationProposalGathered,
  bounds: FinalizationProposalBounds,
): ChangeProposalMergeRequest | undefined {
  if (
    gathered.gathered !== "Request" ||
    !finalizationProposalQueuedMaybe(gathered.merge.queueing)
  )
    return undefined;
  const next = changeProposalPublicationNext(
    gathered.request,
    gathered.publication,
    bounds.publication,
    finalizationProposalMergedStanding(finalization.finalization),
  );
  return next.next === "Accepted"
    ? finalizationProposalMergeAddress(
        gathered.request,
        next.evidence,
        gathered.merge.head,
      )
    : undefined;
}

function finalizationProposalBounded(value: string, charsMax: number): string {
  return textCodePointsCount(value) <= charsMax
    ? value
    : [...value].slice(0, charsMax).join("");
}

export function finalizationProposalTitle(
  ticket: TicketId,
  brief: Pick<DraftBrief, "title" | "intent">,
): string {
  const [first] = briefIntentLines(brief.intent);
  return finalizationProposalBounded(
    `ticket ${String(ticket)}: ${brief.title ?? first ?? ""}`,
    proposalTitleCharsMax,
  );
}

export function finalizationProposalBody(
  intent: BriefIntent,
  marker: ProposalMarker,
): string {
  const room =
    proposalBodyCharsMax -
    marker.length -
    finalizationProposalMarkerSeparator.length;
  if (room < 1) {
    throw new RangeError("proposal body: the marker leaves no room for words");
  }
  const stated = finalizationProposalBounded(
    briefIntentLines(intent).join("\n"),
    room,
  );
  return `${stated}${finalizationProposalMarkerSeparator}${marker}`;
}

export interface ChangeProposalRecord {
  readonly claim: FinalizationClaim;
  readonly permit: CommitPermitId;
  readonly request: ChangeProposalRequest;
}

export type ChangeProposalWritten =
  { readonly wrote: "Row" } | { readonly wrote: "Nothing" };

export interface ChangeProposalResult {
  readonly claim: FinalizationClaim;
  readonly result:
    | {
        readonly records: "Creation";
        readonly created: ChangeProposalCreationAnswer;
      }
    | {
        readonly records: "Reconciliation";
        readonly reconciled: ChangeProposalReconciliationAnswer;
      };
}

export interface ChangeProposalAsked {
  readonly request: ChangeProposalRequestIdentity;
  readonly head: ChangeProposalRequest["head"];
  readonly base: ChangeProposalRequest["base"];
  readonly title: string;
  readonly body: string;
}

export interface ChangeProposalMergeResult {
  readonly claim: FinalizationClaim;
  readonly result:
    | { readonly records: "Merge"; readonly merged: ChangeProposalMergeAnswer }
    | {
        readonly records: "Reading";
        readonly reconciled: ChangeProposalMergeReconciliationAnswer;
      };
}

export interface StoredChangeProposal {
  readonly asked: ChangeProposalAsked;
  readonly publication: OpenedChangeProposalPublication;
  readonly merging: ChangeProposalMerging;
  readonly adopted?: GitObjectId;
  readonly updating: ChangeProposalUpdating;
  readonly queueing: ChangeProposalQueueing;
}

export interface FinalizerProposalStore {
  changeProposal(
    claim: FinalizationClaim,
  ): Promise<StoredChangeProposal | undefined>;

  ticketChangeProposal(
    claim: FinalizationClaim,
    place: Pick<ChangeProposalRequest, "head" | "base">,
  ): Promise<ChangeProposalIdentity | undefined>;

  ticketQueueChecksFailures(
    claim: FinalizationClaim,
  ): Promise<FinalizationQueueChecksFailures>;

  adoptChangeProposal(
    record: ChangeProposalRecord,
    evidence: ChangeProposalEvidence,
  ): Promise<ChangeProposalWritten>;

  markChangeProposalAttempt(
    record: ChangeProposalRecord,
  ): Promise<ChangeProposalWritten>;

  refuseChangeProposalAttempt(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  declineChangeProposalAttempt(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  recordChangeProposal(
    record: ChangeProposalResult,
  ): Promise<ChangeProposalWritten>;

  markChangeProposalMergeAttempt(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  refuseChangeProposalMergeAttempt(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  declineChangeProposalMergeAttempt(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  waitChangeProposalMergeAttempt(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  recordChangeProposalMerge(
    record: ChangeProposalMergeResult,
  ): Promise<ChangeProposalWritten>;

  markChangeProposalUpdate(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  recordChangeProposalUpdate(
    claim: FinalizationClaim,
    write: ChangeProposalUpdateWrite,
  ): Promise<ChangeProposalWritten>;

  recordChangeProposalAnswer(
    claim: FinalizationClaim,
    act: ChangeProposalAnsweredAct,
    answer: ChangeProposalAnswer,
  ): Promise<ChangeProposalWritten>;

  adoptChangeProposalHead(
    claim: FinalizationClaim,
    head: GitObjectId,
  ): Promise<ChangeProposalWritten>;

  markChangeProposalQueueUnread(
    claim: FinalizationClaim,
  ): Promise<ChangeProposalWritten>;

  recordChangeProposalQueue(
    claim: FinalizationClaim,
    standing: ChangeProposalQueueStanding,
  ): Promise<ChangeProposalWritten>;

  markChangeProposalEnqueue(
    claim: FinalizationClaim,
    requeuedAfterMs: ProposalQueueInstant | undefined,
  ): Promise<ChangeProposalWritten>;

  recordChangeProposalEnqueue(
    claim: FinalizationClaim,
    write: ChangeProposalEnqueueWrite,
  ): Promise<ChangeProposalWritten>;
}
