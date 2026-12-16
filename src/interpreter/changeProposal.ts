import { assertNever } from "../domain/assertNever.ts";
import {
  proposalForgeFailureCharsMax,
  proposalForgeMessageCharsMax,
  proposalMergeStateCharsMax,
  proposalQueueWordCharsMax,
  textCodePointsCount,
} from "../contract/http.ts";
import { asBoundedText } from "./boundedText.ts";
import type {
  GitObjectId,
  GitRefName,
  HeadAdoption,
  RepositoryId,
} from "./finalizer.ts";
import {
  finalizerIdentityCharsMax,
  repositoryCredentialCharsMax,
} from "./finalizer.ts";
import type { Partition } from "./projectStore.ts";
import type { QueueFailedChecks } from "./queueFailedChecks.ts";
declare const forgeBindingIdBrand: unique symbol;
declare const proposalRemoteIdentityBrand: unique symbol;
declare const proposalMarkerBrand: unique symbol;
declare const forgeCredentialBrand: unique symbol;
declare const proposalDisplayUrlBrand: unique symbol;
declare const changeProposalRequestIdentityBrand: unique symbol;
declare const forgeCredentialReferenceBrand: unique symbol;
declare const proposalNumberBrand: unique symbol;
declare const proposalMergeStateBrand: unique symbol;
declare const proposalQueueWordBrand: unique symbol;
declare const proposalQueueInstantBrand: unique symbol;
declare const proposalForgeTextBrand: unique symbol;

export type ForgeBindingId = string & {
  readonly [forgeBindingIdBrand]: true;
};
export type ProposalRemoteIdentity = string & {
  readonly [proposalRemoteIdentityBrand]: true;
};
export type ProposalMarker = string & {
  readonly [proposalMarkerBrand]: true;
};
export type ForgeCredential = string & {
  readonly [forgeCredentialBrand]: true;
};
export type ProposalDisplayUrl = string & {
  readonly [proposalDisplayUrlBrand]: true;
};
export type ChangeProposalRequestIdentity = string & {
  readonly [changeProposalRequestIdentityBrand]: true;
};
export type ForgeCredentialReference = string & {
  readonly [forgeCredentialReferenceBrand]: true;
};
export type ProposalNumber = number & {
  readonly [proposalNumberBrand]: true;
};
export type ProposalMergeState = string & {
  readonly [proposalMergeStateBrand]: true;
};

export type ProposalQueueWord = string & {
  readonly [proposalQueueWordBrand]: true;
};
export type ProposalQueueInstant = number & {
  readonly [proposalQueueInstantBrand]: true;
};

export type ProposalForgeText = string & {
  readonly [proposalForgeTextBrand]: true;
};

export type ChangeProposalForgeReply =
  | {
      readonly reached: "Answered";
      readonly status: number;
      readonly message?: ProposalForgeText;
      readonly messageCut?: true;
    }
  | { readonly reached: "Unreached"; readonly failure: ProposalForgeText };

export type ChangeProposalReplied<Answer> = Answer & {
  readonly reply?: ChangeProposalForgeReply;
};

export const proposalTitleCharsMax = 256;
export const proposalBodyCharsMax = 16_384;
export const proposalMarkerCharsMax = 128;
export const proposalDisplayUrlCharsMax = 2_048;

export const proposalMergeRereadSecs = 120;

export const proposalEvidenceCharsMax = 131_072;
export const changeProposalRequestIdentityChars = 64;

export function asForgeBindingId(value: string): ForgeBindingId {
  return asBoundedText(
    value,
    "forge binding",
    finalizerIdentityCharsMax,
  ) as ForgeBindingId;
}

export function asProposalRemoteIdentity(
  value: string,
): ProposalRemoteIdentity {
  return asBoundedText(
    value,
    "proposal remote identity",
    finalizerIdentityCharsMax,
  ) as ProposalRemoteIdentity;
}

export function asForgeCredential(value: string): ForgeCredential {
  return asBoundedText(
    value,
    "forge credential",
    repositoryCredentialCharsMax,
  ) as ForgeCredential;
}

export function asProposalDisplayUrl(value: string): ProposalDisplayUrl {
  return asBoundedText(
    value,
    "proposal display URL",
    proposalDisplayUrlCharsMax,
  ) as ProposalDisplayUrl;
}

export function asProposalMergeState(value: string): ProposalMergeState {
  return asBoundedText(
    value,
    "proposal merge state",
    proposalMergeStateCharsMax,
  ) as ProposalMergeState;
}

export function asProposalQueueWord(value: string): ProposalQueueWord {
  return asBoundedText(
    value,
    "proposal queue word",
    proposalQueueWordCharsMax,
  ) as ProposalQueueWord;
}

export function proposalForgeTextOf(
  value: string,
  charsMax: number,
): { readonly text: ProposalForgeText; readonly cut: boolean } | undefined {
  const held = value.toWellFormed().replaceAll("\u0000", "\uFFFD");
  if (held.length === 0) return undefined;
  const cut = textCodePointsCount(held) > charsMax;
  const text = cut ? [...held].slice(0, charsMax).join("") : held;
  return { text: text as ProposalForgeText, cut };
}

export function changeProposalAnsweredReply(
  status: number,
  message: string | undefined,
): ChangeProposalForgeReply {
  const held =
    message === undefined
      ? undefined
      : proposalForgeTextOf(message, proposalForgeMessageCharsMax);
  return {
    reached: "Answered",
    status,
    ...(held === undefined ? {} : { message: held.text }),
    ...(held?.cut === true ? { messageCut: true as const } : {}),
  };
}

export function changeProposalUnreachedReply(
  failure: string,
): ChangeProposalForgeReply {
  return {
    reached: "Unreached",
    failure:
      proposalForgeTextOf(failure, proposalForgeFailureCharsMax)?.text ??
      ("Unknown" as ProposalForgeText),
  };
}

export function asProposalQueueInstant(value: number): ProposalQueueInstant {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(
      "proposal queue instant: not a moment since the epoch",
    );
  return value as ProposalQueueInstant;
}

export function asChangeProposalRequestIdentity(
  value: string,
): ChangeProposalRequestIdentity {
  if (
    value.length !== changeProposalRequestIdentityChars ||
    !/^[0-9a-f]+$/u.test(value)
  )
    throw new RangeError("change proposal request is not a canonical digest");
  return value as ChangeProposalRequestIdentity;
}

export function asForgeCredentialReference(
  value: string,
): ForgeCredentialReference {
  return asBoundedText(
    value,
    "forge credential reference",
    finalizerIdentityCharsMax,
  ) as ForgeCredentialReference;
}

export function asProposalNumber(value: number): ProposalNumber {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError("proposal number is not a positive count");
  return value as ProposalNumber;
}

export function asProposalMarker(value: string): ProposalMarker {
  return asBoundedText(
    value,
    "proposal marker",
    proposalMarkerCharsMax,
  ) as ProposalMarker;
}

export function proposalMarkerOf(
  request: ChangeProposalRequestIdentity,
): ProposalMarker {
  return asProposalMarker(`chuggy-handoff:${request}`);
}

export interface ForgeBinding {
  readonly forge: ForgeBindingId;
  readonly credential: ForgeCredentialReference;
}

export interface ForgeRepositoryBinding {
  readonly binding: ForgeBinding;
  readonly repositoryHost: string;
}

export function forgeBindingOf(
  bindings: readonly ForgeRepositoryBinding[],
  repository: RepositoryId,
): ForgeBinding | undefined {
  let host: string;
  try {
    host = new URL(repository).host;
  } catch {
    return undefined;
  }
  return bindings.find((bound) => bound.repositoryHost === host)?.binding;
}

export interface ChangeProposalIdentity {
  readonly forge: ForgeBindingId;
  readonly remote: ProposalRemoteIdentity;
  readonly number?: ProposalNumber;
}

export interface ChangeProposalAddress extends ChangeProposalIdentity {
  readonly number: ProposalNumber;
}

export function changeProposalAddressed(
  identity: ChangeProposalIdentity,
): ChangeProposalAddress | undefined {
  const number = identity.number;
  return number === undefined ? undefined : { ...identity, number };
}

export interface ChangeProposalRequest {
  readonly binding: ForgeBinding;
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly request: ChangeProposalRequestIdentity;
  readonly marker: ProposalMarker;
  readonly head: {
    readonly ref: GitRefName;
    readonly commit: GitObjectId;
  };
  readonly base: {
    readonly ref: GitRefName;
    readonly commit: GitObjectId;
  };
  readonly title: string;
  readonly body: string;
}

export type ChangeProposalStatus = "Open" | "Closed" | "Merged" | "Superseded";

export type ChangeProposalMergeability =
  "Mergeable" | "Conflicting" | "Blocked" | "Behind" | "Unknown";

export const allChangeProposalMergeabilities: readonly ChangeProposalMergeability[] =
  ["Mergeable", "Conflicting", "Blocked", "Behind", "Unknown"];

export interface ChangeProposalEvidence {
  readonly identity: ChangeProposalIdentity;
  readonly repository: RepositoryId;
  readonly marker: ProposalMarker;
  readonly head: ChangeProposalRequest["head"];
  readonly base: ChangeProposalRequest["base"];
  readonly title: string;
  readonly body: string;
  readonly status: ChangeProposalStatus;
  readonly mergeability?: ChangeProposalMergeability;
  readonly mergeState?: ProposalMergeState;
  readonly mergeCommit?: GitObjectId;
  readonly url?: ProposalDisplayUrl;
}

export type ChangeProposalContradiction =
  | "Closed"
  | "Merged"
  | "Superseded"
  | "ForgeMismatch"
  | "RepositoryMismatch"
  | "HeadMismatch"
  | "BaseMismatch"
  | "MetadataMismatch"
  | "MarkerMismatch";

export const allChangeProposalContradictions: readonly ChangeProposalContradiction[] =
  [
    "Closed",
    "Merged",
    "Superseded",
    "ForgeMismatch",
    "RepositoryMismatch",
    "HeadMismatch",
    "BaseMismatch",
    "MetadataMismatch",
    "MarkerMismatch",
  ];

export const allChangeProposalStatuses: readonly ChangeProposalStatus[] = [
  "Open",
  "Closed",
  "Merged",
  "Superseded",
];

export type ChangeProposalCreated =
  | {
      readonly created: "Created";
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly created: "AlreadyExists";
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly created: "Contradictory";
      readonly contradiction: ChangeProposalContradiction;
      readonly evidence: ChangeProposalEvidence;
    }
  | { readonly created: "Ambiguous" }
  | { readonly created: "Unavailable" }
  | { readonly created: "Denied" };

export const allChangeProposalCreations: readonly ChangeProposalCreated["created"][] =
  [
    "Created",
    "AlreadyExists",
    "Contradictory",
    "Ambiguous",
    "Unavailable",
    "Denied",
  ];

export type ChangeProposalCreationAnswer = Extract<
  ChangeProposalCreated,
  { readonly evidence: ChangeProposalEvidence }
>;

export type ChangeProposalCreationStored =
  | ChangeProposalCreationAnswer
  | { readonly created: "Unstorable" }
  | {
      readonly created: "Adopted";
      readonly evidence: ChangeProposalEvidence;
    };

export const allChangeProposalCreationAnswers: readonly ChangeProposalCreationAnswer["created"][] =
  ["Created", "AlreadyExists", "Contradictory"];

export const allChangeProposalCreationsStored: readonly ChangeProposalCreationStored["created"][] =
  [...allChangeProposalCreationAnswers, "Unstorable", "Adopted"];

export type ChangeProposalRead =
  | { readonly read: "Found"; readonly evidence: ChangeProposalEvidence }
  | { readonly read: "Absent" }
  | { readonly read: "Unavailable" }
  | { readonly read: "Denied" };

export type ChangeProposalReconciled =
  | {
      readonly reconciled: "Accepted";
      readonly evidence: ChangeProposalEvidence;
    }
  | { readonly reconciled: "Absent" }
  | {
      readonly reconciled: "Contradictory";
      readonly contradiction: ChangeProposalContradiction;
      readonly evidence: ChangeProposalEvidence;
    }
  | { readonly reconciled: "Unavailable" }
  | { readonly reconciled: "Denied" };

export const allChangeProposalReconciliations: readonly ChangeProposalReconciled["reconciled"][] =
  ["Accepted", "Absent", "Contradictory", "Unavailable", "Denied"];

export type ChangeProposalReconciliationAnswer = Exclude<
  ChangeProposalReconciled,
  { readonly reconciled: "Unavailable" | "Denied" }
>;

export type ChangeProposalReconciliationStored =
  ChangeProposalReconciliationAnswer | { readonly reconciled: "Unstorable" };

export const allChangeProposalReconciliationAnswers: readonly ChangeProposalReconciliationAnswer["reconciled"][] =
  ["Accepted", "Absent", "Contradictory"];

export const allChangeProposalReconciliationsStored: readonly ChangeProposalReconciliationStored["reconciled"][] =
  [...allChangeProposalReconciliationAnswers, "Unstorable"];

export type ChangeProposalPublicationNext =
  | { readonly next: "Create" }
  | { readonly next: "Reconcile" }
  | { readonly next: "RefuseAttempt" }
  | {
      readonly next: "Accepted";
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly next: "Refused";
      readonly contradiction: ChangeProposalContradiction;
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly next: "Held";
      readonly reason: "CreationsExhausted" | "EvidenceUnstorable";
    };

export interface ChangeProposalPort {
  create(
    request: ChangeProposalRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalCreated>>;
  readByMarker(
    request: ChangeProposalRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalRead>>;
  readByNumber(
    request: ChangeProposalMergeRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalRead>>;
  merge(
    request: ChangeProposalMergeRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalMerged>>;
  updateBranch(
    request: ChangeProposalMergeRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalUpdated>>;
  readQueue(
    request: ChangeProposalMergeRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalQueueRead>>;
  enqueue(
    request: ChangeProposalMergeRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalEnqueued>>;
  dequeue(
    request: ChangeProposalMergeRequest,
  ): Promise<ChangeProposalReplied<ChangeProposalDequeued>>;
}

export interface ChangeProposalAdapterSelector {
  select(forge: ForgeBindingId): ChangeProposalPort | undefined;
}

export interface ChangeProposalForges {
  readonly selector: ChangeProposalAdapterSelector;
  bindingOf(repository: RepositoryId): ForgeBinding | undefined;
}

export interface ChangeProposalCredentialRequest {
  readonly binding: ForgeBinding;
  readonly partition: Partition;
  readonly repository: RepositoryId;
}

export interface ForgeCredentialPort {
  credential(
    request: ChangeProposalCredentialRequest,
  ): Promise<
    | { readonly resolved: "Credential"; readonly credential: ForgeCredential }
    | { readonly resolved: "Denied" }
    | { readonly resolved: "Unavailable" }
  >;
}

export interface ChangeProposalRequestInput {
  readonly binding: ForgeBinding;
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly request: ChangeProposalRequestIdentity;
  readonly headRef: GitRefName;
  readonly headCommit: GitObjectId;
  readonly baseRef: GitRefName;
  readonly baseCommit: GitObjectId;
  readonly title: string;
  readonly body: string;
}

export type ChangeProposalPublication =
  | { readonly publication: "Unopened" }
  | { readonly publication: "Idle"; readonly creations: number }
  | {
      readonly publication: "Unanswered";
      readonly creations: number;
      readonly reconciliations: number;
      readonly reading: ChangeProposalReconciliationStored | undefined;
    }
  | {
      readonly publication: "Answered";
      readonly creation: ChangeProposalCreationStored;
    };

export type OpenedChangeProposalPublication = Exclude<
  ChangeProposalPublication,
  { readonly publication: "Unopened" }
>;

export interface ChangeProposalPublicationBounds {
  readonly creationsMax: number;
  readonly reconciliationsMax: number;
}

export function changeProposalRequest(
  input: ChangeProposalRequestInput,
): ChangeProposalRequest {
  const title = asBoundedText(
    input.title,
    "proposal title",
    proposalTitleCharsMax,
  );
  if (
    textCodePointsCount(input.body) > proposalBodyCharsMax ||
    !input.body.isWellFormed()
  )
    throw new RangeError("proposal body is not bounded text");
  return {
    binding: input.binding,
    partition: input.partition,
    repository: input.repository,
    request: input.request,
    marker: proposalMarkerOf(input.request),
    head: { ref: input.headRef, commit: input.headCommit },
    base: { ref: input.baseRef, commit: input.baseCommit },
    title,
    body: input.body,
  };
}

export type ChangeProposalMergedStanding = "Contradictory" | "Accepted";

function proposalPlaceContradiction(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
): ChangeProposalContradiction | undefined {
  if (evidence.repository !== request.repository) return "RepositoryMismatch";
  if (evidence.head.ref !== request.head.ref) return "HeadMismatch";
  if (evidence.base.ref !== request.base.ref) return "BaseMismatch";
  return undefined;
}

function proposalStatusContradiction(
  evidence: ChangeProposalEvidence,
  merged: ChangeProposalMergedStanding,
): ChangeProposalContradiction | undefined {
  if (evidence.status === "Closed") return "Closed";
  if (evidence.status === "Merged")
    return merged === "Accepted" ? undefined : "Merged";
  if (evidence.status === "Superseded") return "Superseded";
  return undefined;
}

function proposalContradiction(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  merged: ChangeProposalMergedStanding,
): ChangeProposalContradiction | undefined {
  if (evidence.identity.forge !== request.binding.forge) return "ForgeMismatch";
  if (evidence.marker !== request.marker) return "MarkerMismatch";
  const place = proposalPlaceContradiction(request, evidence);
  if (place !== undefined) return place;
  if (evidence.title !== request.title || evidence.body !== request.body)
    return "MetadataMismatch";
  return proposalStatusContradiction(evidence, merged);
}

function proposalMergeContradiction(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
): ChangeProposalContradiction | undefined {
  if (evidence.identity.forge !== request.binding.forge) return "ForgeMismatch";
  return (
    proposalPlaceContradiction(request, evidence) ??
    proposalStatusContradiction(evidence, "Contradictory")
  );
}

export function reconcileChangeProposal(
  request: ChangeProposalRequest,
  read: ChangeProposalRead,
  merged: ChangeProposalMergedStanding,
): ChangeProposalReconciled {
  switch (read.read) {
    case "Absent":
      return { reconciled: "Absent" };
    case "Unavailable":
      return { reconciled: "Unavailable" };
    case "Denied":
      return { reconciled: "Denied" };
    case "Found": {
      const contradiction = proposalContradiction(
        request,
        read.evidence,
        merged,
      );
      return contradiction === undefined
        ? { reconciled: "Accepted", evidence: read.evidence }
        : {
            reconciled: "Contradictory",
            contradiction,
            evidence: read.evidence,
          };
    }
  }
}

function proposalAdoptedContradiction(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  merged: ChangeProposalMergedStanding,
): ChangeProposalContradiction | undefined {
  if (evidence.identity.forge !== request.binding.forge) return "ForgeMismatch";
  return (
    proposalPlaceContradiction(request, evidence) ??
    proposalStatusContradiction(evidence, merged)
  );
}

export interface ChangeProposalAdoptionGathered {
  readonly proposal: ChangeProposalAddress;
  readonly read: ChangeProposalRead;
}

export type ChangeProposalAdoptionNext =
  | { readonly next: "Adopt"; readonly evidence: ChangeProposalEvidence }
  | { readonly next: "Create" }
  | { readonly next: "Held"; readonly reason: "Unavailable" | "Denied" };

export function changeProposalAdoptionNext(
  request: ChangeProposalRequest,
  gathered: ChangeProposalAdoptionGathered,
): ChangeProposalAdoptionNext {
  const read = gathered.read;
  switch (read.read) {
    case "Absent":
      return { next: "Create" };
    case "Unavailable":
    case "Denied":
      return { next: "Held", reason: read.read };
    case "Found": {
      const evidence = read.evidence;
      return evidence.identity.number === gathered.proposal.number &&
        proposalAdoptedContradiction(request, evidence, "Contradictory") ===
          undefined
        ? { next: "Adopt", evidence }
        : { next: "Create" };
    }
    default:
      return assertNever(read);
  }
}

function proposalEvidenceNext(
  request: ChangeProposalRequest,
  evidence: ChangeProposalEvidence,
  merged: ChangeProposalMergedStanding,
): ChangeProposalPublicationNext {
  const contradiction = proposalContradiction(request, evidence, merged);
  return contradiction === undefined
    ? { next: "Accepted", evidence }
    : { next: "Refused", contradiction, evidence };
}

function proposalBoundsAsserted(bounds: ChangeProposalPublicationBounds): void {
  if (!Number.isSafeInteger(bounds.creationsMax) || bounds.creationsMax < 1)
    throw new RangeError("proposal creation bound must be positive");
  if (
    !Number.isSafeInteger(bounds.reconciliationsMax) ||
    bounds.reconciliationsMax < 1
  )
    throw new RangeError("proposal reconciliation bound must be positive");
}

function proposalUnansweredNext(
  request: ChangeProposalRequest,
  publication: Extract<
    ChangeProposalPublication,
    { readonly publication: "Unanswered" }
  >,
  bounds: ChangeProposalPublicationBounds,
  merged: ChangeProposalMergedStanding,
): ChangeProposalPublicationNext {
  if (publication.creations < 1)
    throw new RangeError("proposal publication: nothing is in flight");
  const reading = publication.reading;
  if (reading?.reconciled === "Unstorable")
    return { next: "Held", reason: "EvidenceUnstorable" };
  if (
    reading?.reconciled === "Accepted" ||
    reading?.reconciled === "Contradictory"
  )
    return proposalEvidenceNext(request, reading.evidence, merged);
  return publication.reconciliations <
    publication.creations * bounds.reconciliationsMax
    ? { next: "Reconcile" }
    : { next: "RefuseAttempt" };
}

function changeProposalAnsweredNext(
  request: ChangeProposalRequest,
  creation: ChangeProposalCreationStored,
  merged: ChangeProposalMergedStanding,
): ChangeProposalPublicationNext {
  switch (creation.created) {
    case "Unstorable":
      return { next: "Held", reason: "EvidenceUnstorable" };
    case "Adopted": {
      const contradiction = proposalAdoptedContradiction(
        request,
        creation.evidence,
        merged,
      );
      return contradiction === undefined
        ? { next: "Accepted", evidence: creation.evidence }
        : { next: "Refused", contradiction, evidence: creation.evidence };
    }
    case "Created":
    case "AlreadyExists":
    case "Contradictory":
      return proposalEvidenceNext(request, creation.evidence, merged);
    default:
      return assertNever(creation);
  }
}

export function changeProposalPublicationNext(
  request: ChangeProposalRequest,
  publication: ChangeProposalPublication,
  bounds: ChangeProposalPublicationBounds,
  merged: ChangeProposalMergedStanding,
): ChangeProposalPublicationNext {
  proposalBoundsAsserted(bounds);
  switch (publication.publication) {
    case "Unopened":
      return { next: "Create" };
    case "Idle":
      return publication.creations < bounds.creationsMax
        ? { next: "Create" }
        : { next: "Held", reason: "CreationsExhausted" };
    case "Unanswered":
      return proposalUnansweredNext(request, publication, bounds, merged);
    case "Answered":
      return changeProposalAnsweredNext(request, publication.creation, merged);
    default:
      return assertNever(publication);
  }
}

export interface ChangeProposalMergeRequest extends ChangeProposalCredentialRequest {
  readonly proposal: ChangeProposalAddress;
  readonly marker: ProposalMarker;
  readonly headCommit: GitObjectId;
}

export type ChangeProposalUnmergeableSettled = "Conflict";
export type ChangeProposalUnmergeableReason =
  ChangeProposalUnmergeableSettled | "Blocked" | "Unknown";

export const allChangeProposalUnmergeableSettled: readonly ChangeProposalUnmergeableSettled[] =
  ["Conflict"];

export const allChangeProposalUnmergeableReasons: readonly ChangeProposalUnmergeableReason[] =
  [...allChangeProposalUnmergeableSettled, "Blocked", "Unknown"];

export type ChangeProposalMerged =
  | { readonly merged: "Merged"; readonly mergeCommit: GitObjectId }
  | {
      readonly merged: "NotMergeable";
      readonly reason: ChangeProposalUnmergeableReason;
    }
  | { readonly merged: "HeadMoved" }
  | { readonly merged: "Denied" }
  | { readonly merged: "Unavailable" }
  | { readonly merged: "Ambiguous" };

export const allChangeProposalMerges: readonly ChangeProposalMerged["merged"][] =
  ["Merged", "NotMergeable", "HeadMoved", "Denied", "Unavailable", "Ambiguous"];

export type ChangeProposalMergeAnswer =
  | Extract<ChangeProposalMerged, { readonly merged: "Merged" | "HeadMoved" }>
  | {
      readonly merged: "NotMergeable";
      readonly reason: ChangeProposalUnmergeableSettled;
    };

export const allChangeProposalMergeAnswers: readonly ChangeProposalMergeAnswer["merged"][] =
  ["Merged", "HeadMoved", "NotMergeable"];

export type ChangeProposalMergeConcluded = Exclude<
  ChangeProposalMergeAnswer,
  { readonly merged: "HeadMoved" }
>;

export type ChangeProposalMergeReconciled =
  | {
      readonly reconciled: "Accepted";
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly reconciled: "Unmerged";
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly reconciled: "Contradictory";
      readonly contradiction: ChangeProposalContradiction;
      readonly evidence: ChangeProposalEvidence;
    }
  | { readonly reconciled: "Absent" }
  | { readonly reconciled: "Unavailable" }
  | { readonly reconciled: "Denied" };

export const allChangeProposalMergeReconciliations: readonly ChangeProposalMergeReconciled["reconciled"][] =
  ["Accepted", "Unmerged", "Contradictory", "Absent", "Unavailable", "Denied"];

export type ChangeProposalMergeReconciliationAnswer = Exclude<
  ChangeProposalMergeReconciled,
  { readonly reconciled: "Unavailable" | "Denied" }
>;

export type ChangeProposalMergeReconciliationStored =
  | ChangeProposalMergeReconciliationAnswer
  | { readonly reconciled: "Unstorable" };

export const allChangeProposalMergeReconciliationAnswers: readonly ChangeProposalMergeReconciliationAnswer["reconciled"][] =
  ["Accepted", "Unmerged", "Contradictory", "Absent"];

export const allChangeProposalMergeReconciliationsStored: readonly ChangeProposalMergeReconciliationStored["reconciled"][] =
  [...allChangeProposalMergeReconciliationAnswers, "Unstorable"];

export type ChangeProposalUpdated =
  | { readonly updated: "Accepted" }
  | { readonly updated: "Refused" }
  | { readonly updated: "Denied" }
  | { readonly updated: "Unavailable" }
  | { readonly updated: "Ambiguous" };

export const allChangeProposalUpdates: readonly ChangeProposalUpdated["updated"][] =
  ["Accepted", "Refused", "Denied", "Unavailable", "Ambiguous"];

export type ChangeProposalQueueRemovalKind =
  "Merged" | "ChecksFailed" | "ChecksTimedOut" | "Conflict" | "Dequeued";

export const allChangeProposalQueueRemovalKinds: readonly ChangeProposalQueueRemovalKind[] =
  ["Merged", "ChecksFailed", "ChecksTimedOut", "Conflict", "Dequeued"];

export interface ChangeProposalQueueRemoval {
  readonly atMs: ProposalQueueInstant;
  readonly kind: ChangeProposalQueueRemovalKind;
  readonly reason: ProposalQueueWord;
  readonly actor?: ProposalQueueWord;
  readonly groupCommit?: GitObjectId;
}

export interface QueueFailedChecksRequest {
  readonly repository: RepositoryId;
  readonly partition: Partition;
  readonly commit: GitObjectId;
}

export interface QueueFailedChecksPort {
  read(
    request: QueueFailedChecksRequest,
  ): Promise<QueueFailedChecks | undefined>;
}

export interface ChangeProposalQueueStanding {
  readonly enabled: boolean;
  readonly open: boolean;
  readonly queued: boolean;
  readonly head: GitObjectId;
  readonly entry?: ProposalQueueWord;
  readonly enqueuedAtMs?: ProposalQueueInstant;
  readonly removal?: ChangeProposalQueueRemoval;
}

export type ChangeProposalQueueRead =
  | {
      readonly read: "Standing";
      readonly standing: ChangeProposalQueueStanding;
    }
  | { readonly read: "Unavailable" }
  | { readonly read: "Denied" };

export type ChangeProposalEnqueued =
  | { readonly enqueued: "Queued" }
  | { readonly enqueued: "Refused" }
  | { readonly enqueued: "Denied" }
  | { readonly enqueued: "Unavailable" }
  | { readonly enqueued: "Ambiguous" };

export const allChangeProposalEnqueues: readonly ChangeProposalEnqueued["enqueued"][] =
  ["Queued", "Refused", "Denied", "Unavailable", "Ambiguous"];

export type ChangeProposalDequeued =
  | { readonly dequeued: "Dequeued" }
  | { readonly dequeued: "Refused" }
  | { readonly dequeued: "Denied" }
  | { readonly dequeued: "Unavailable" }
  | { readonly dequeued: "Ambiguous" };

export const allChangeProposalDequeues: readonly ChangeProposalDequeued["dequeued"][] =
  ["Dequeued", "Refused", "Denied", "Unavailable", "Ambiguous"];

export type ChangeProposalMergeWait = "Blocked" | "HeadMoved" | "Queued";

export const allChangeProposalMergeWaits: readonly ChangeProposalMergeWait[] = [
  "Blocked",
  "HeadMoved",
  "Queued",
];

export type ChangeProposalMerging =
  | { readonly merging: "Unasked" }
  | { readonly merging: "Idle"; readonly merges: number }
  | {
      readonly merging: "Unanswered";
      readonly merges: number;
      readonly readings: number;
      readonly reading: ChangeProposalMergeReconciliationStored | undefined;
    }
  | {
      readonly merging: "Waiting";
      readonly merges: number;
      readonly reading: ChangeProposalMergeReconciliationStored;
      readonly heardAgeSecs: number;
    }
  | {
      readonly merging: "Answered";
      readonly merge: ChangeProposalMergeConcluded;
    }
  | {
      readonly merging: "Moved";
      readonly reading: ChangeProposalMergeReconciliationStored | undefined;
      readonly heardAgeSecs: number;
    };

export interface ChangeProposalMergingBounds {
  readonly mergesMax: number;
  readonly readingsMax: number;
  readonly updatesMax: number;
}

export interface ChangeProposalUpdating {
  readonly updates: number;
  readonly unread: boolean;
  readonly turn: boolean;
}

export const changeProposalUpdatingNone: ChangeProposalUpdating = {
  updates: 0,
  unread: false,
  turn: true,
};

export interface ChangeProposalQueueing {
  readonly unread: boolean;
  readonly refused: boolean;
  readonly entered: boolean;
  readonly standing?: ChangeProposalQueueStanding;
  readonly heardAgeSecs?: number;
  readonly requeuedAfterMs?: ProposalQueueInstant;
}

export const changeProposalQueueingNone: ChangeProposalQueueing = {
  unread: false,
  refused: false,
  entered: false,
};

export interface ChangeProposalMergeGathered {
  readonly head: GitObjectId;
  readonly updating: ChangeProposalUpdating;
  readonly queueing: ChangeProposalQueueing;
  readonly adoption?: {
    readonly head: GitObjectId;
    readonly adoption: HeadAdoption;
  };
}

export type ChangeProposalMergingNext =
  | { readonly next: "Merge" }
  | { readonly next: "Update" }
  | { readonly next: "Adopt"; readonly head: GitObjectId }
  | { readonly next: "ReadByNumber" }
  | { readonly next: "ReadQueue" }
  | {
      readonly next: "Enqueue";
      readonly requeuedAfterMs?: ProposalQueueInstant;
    }
  | { readonly next: "RefuseAttempt" }
  | { readonly next: "Wait"; readonly reason: "Blocked" | "Closed" }
  | { readonly next: "Concluded"; readonly merge: ChangeProposalMergeConcluded }
  | {
      readonly next: "ChecksFailed";
      readonly removal: ChangeProposalQueueRemoval;
    }
  | {
      readonly next: "Refused";
      readonly contradiction: ChangeProposalContradiction;
      readonly evidence: ChangeProposalEvidence;
    }
  | {
      readonly next: "Held";
      readonly reason:
        | "MergesExhausted"
        | "UpdatesExhausted"
        | "Blocked"
        | "HeadMoved"
        | "Closed"
        | "ProposalAbsent"
        | "EvidenceUnstorable"
        | "Queued"
        | "QueueTimedOut"
        | "Dequeued";
      readonly rereadInSecs?: number;
    };

export interface ChangeProposalMergeInput extends Omit<
  ChangeProposalMergeRequest,
  "proposal"
> {
  readonly proposal: ChangeProposalIdentity;
}

export function changeProposalMergeRequest(
  input: ChangeProposalMergeInput,
): ChangeProposalMergeRequest {
  if (input.proposal.forge !== input.binding.forge)
    throw new TypeError("a merge names a proposal on another forge");
  const proposal = changeProposalAddressed(input.proposal);
  if (proposal === undefined)
    throw new TypeError("a merge names a proposal no number addresses");
  return {
    binding: input.binding,
    partition: input.partition,
    repository: input.repository,
    proposal: {
      forge: proposal.forge,
      remote: proposal.remote,
      number: asProposalNumber(proposal.number),
    },
    marker: asProposalMarker(input.marker),
    headCommit: input.headCommit,
  };
}

export function reconcileChangeProposalMerge(
  request: ChangeProposalRequest,
  read: ChangeProposalRead,
): ChangeProposalMergeReconciled {
  switch (read.read) {
    case "Absent":
      return { reconciled: "Absent" };
    case "Unavailable":
      return { reconciled: "Unavailable" };
    case "Denied":
      return { reconciled: "Denied" };
    case "Found": {
      const evidence = read.evidence;
      const contradiction = proposalMergeContradiction(request, evidence);
      if (contradiction === undefined)
        return { reconciled: "Unmerged", evidence };
      if (contradiction !== "Merged")
        return { reconciled: "Contradictory", contradiction, evidence };
      return evidence.mergeCommit === undefined
        ? { reconciled: "Unavailable" }
        : { reconciled: "Accepted", evidence };
    }
  }
}

function proposalMergingBoundsAsserted(
  bounds: ChangeProposalMergingBounds,
): void {
  if (!Number.isSafeInteger(bounds.mergesMax) || bounds.mergesMax < 1)
    throw new RangeError("proposal merge bound must be positive");
  if (!Number.isSafeInteger(bounds.readingsMax) || bounds.readingsMax < 1)
    throw new RangeError("proposal merge reading bound must be positive");
  if (!Number.isSafeInteger(bounds.updatesMax) || bounds.updatesMax < 1)
    throw new RangeError("proposal update bound must be positive");
}

function proposalMergeGatheredAsserted(
  gathered: ChangeProposalMergeGathered,
): void {
  const { updates, unread } = gathered.updating;
  if (!Number.isSafeInteger(updates) || updates < 0)
    throw new RangeError("proposal merging: updates are not a count");
  if (unread && updates < 1)
    throw new RangeError(
      "proposal merging: an update is unread but none was asked",
    );
  if (gathered.adoption?.head === gathered.head)
    throw new RangeError(
      "proposal merging: the pinned head is offered for adoption",
    );
}

type ProposalMergeRead =
  | { readonly read: "Settled"; readonly next: ChangeProposalMergingNext }
  | {
      readonly read: "Open";
      readonly mergeability: ChangeProposalMergeability | undefined;
      readonly head: GitObjectId;
    }
  | { readonly read: "Closed" }
  | { readonly read: "Unsettled" };

function proposalMergeRead(
  request: ChangeProposalRequest,
  reading: ChangeProposalMergeReconciliationStored | undefined,
): ProposalMergeRead {
  if (reading === undefined) return { read: "Unsettled" };
  if (reading.reconciled === "Unstorable")
    return {
      read: "Settled",
      next: { next: "Held", reason: "EvidenceUnstorable" },
    };
  if (reading.reconciled === "Absent")
    return {
      read: "Settled",
      next: { next: "Held", reason: "ProposalAbsent" },
    };
  const evidence = reading.evidence;
  const contradiction = proposalMergeContradiction(request, evidence);
  switch (contradiction) {
    case undefined:
      return {
        read: "Open",
        mergeability: evidence.mergeability,
        head: evidence.head.commit,
      };
    case "Merged":
      return evidence.mergeCommit === undefined
        ? { read: "Unsettled" }
        : {
            read: "Settled",
            next: {
              next: "Concluded",
              merge: { merged: "Merged", mergeCommit: evidence.mergeCommit },
            },
          };
    case "Closed":
      return { read: "Closed" };
    case "Superseded":
    case "ForgeMismatch":
    case "RepositoryMismatch":
    case "HeadMismatch":
    case "BaseMismatch":
    case "MetadataMismatch":
    case "MarkerMismatch":
      return {
        read: "Settled",
        next: { next: "Refused", contradiction, evidence },
      };
    default:
      return assertNever(contradiction);
  }
}

const proposalMergeConflicted: ChangeProposalMergingNext = {
  next: "Concluded",
  merge: { merged: "NotMergeable", reason: "Conflict" },
};

function proposalMergeUnansweredNext(
  request: ChangeProposalRequest,
  merging: Extract<ChangeProposalMerging, { readonly merging: "Unanswered" }>,
  gathered: ChangeProposalMergeGathered,
  bounds: ChangeProposalMergingBounds,
): ChangeProposalMergingNext {
  if (merging.merges < 1)
    throw new RangeError("proposal merging: nothing is in flight");
  const read = proposalMergeRead(request, merging.reading);
  if (read.read === "Settled") return read.next;
  if (read.read === "Closed") return { next: "Wait", reason: "Closed" };
  if (read.read === "Open" && read.mergeability === "Conflicting")
    return proposalMergeConflicted;
  if (
    read.read === "Open" &&
    (read.mergeability === "Blocked" ||
      read.mergeability === "Behind" ||
      read.head !== gathered.head)
  )
    return { next: "Wait", reason: "Blocked" };
  return merging.readings < merging.merges * bounds.readingsMax
    ? { next: "ReadByNumber" }
    : { next: "RefuseAttempt" };
}

function proposalMergeRereadDue(heardAgeSecs: number): boolean {
  if (!Number.isSafeInteger(heardAgeSecs))
    throw new RangeError(
      "proposal merging: a wait's age is not a count of seconds",
    );
  return heardAgeSecs >= proposalMergeRereadSecs;
}

function proposalMergeRereadOr(
  heardAgeSecs: number,
  reason: "Blocked" | "HeadMoved" | "Closed",
): ChangeProposalMergingNext {
  return proposalMergeRereadDue(heardAgeSecs)
    ? { next: "ReadByNumber" }
    : proposalMergeRereadHeld(heardAgeSecs, reason);
}

function proposalMergeRereadHeld(
  heardAgeSecs: number,
  reason: "Blocked" | "HeadMoved" | "Closed" | "Queued",
): ChangeProposalMergingNext {
  const rereadInSecs = proposalMergeRereadSecs - heardAgeSecs;
  if (rereadInSecs <= 0)
    throw new RangeError("proposal merging: a wait already due was held");
  return { next: "Held", reason, rereadInSecs };
}

function proposalMergeMovedHeadNext(
  head: GitObjectId,
  gathered: ChangeProposalMergeGathered,
  heardAgeSecs: number,
): ChangeProposalMergingNext {
  const adoption = gathered.adoption;
  if (adoption !== undefined && adoption.head !== head)
    throw new RangeError(
      "proposal merging: adoption was proved of a head no reading found",
    );
  return adoption?.adoption === "Adoptable"
    ? { next: "Adopt", head }
    : proposalMergeRereadOr(heardAgeSecs, "HeadMoved");
}

function proposalMergeBehindNext(
  updating: ChangeProposalUpdating,
  bounds: ChangeProposalMergingBounds,
  heardAgeSecs: number,
): ChangeProposalMergingNext {
  if (updating.unread) return proposalMergeRereadOr(heardAgeSecs, "Blocked");
  if (updating.updates >= bounds.updatesMax)
    return { next: "Held", reason: "UpdatesExhausted" };
  if (!updating.turn || proposalMergeRereadDue(heardAgeSecs))
    return proposalMergeRereadOr(heardAgeSecs, "Blocked");
  return { next: "Update" };
}

function proposalMergeWaitingNext(
  request: ChangeProposalRequest,
  merging: Extract<ChangeProposalMerging, { readonly merging: "Waiting" }>,
  gathered: ChangeProposalMergeGathered,
  bounds: ChangeProposalMergingBounds,
): ChangeProposalMergingNext {
  if (merging.merges < 1)
    throw new RangeError("proposal merging: nothing was refused to wait on");
  const read = proposalMergeRead(request, merging.reading);
  if (read.read === "Settled") return read.next;
  if (read.read === "Open" && read.mergeability === "Conflicting")
    return proposalMergeConflicted;
  if (read.read === "Open" && read.head !== gathered.head)
    return proposalMergeMovedHeadNext(
      read.head,
      gathered,
      merging.heardAgeSecs,
    );
  if (read.read === "Open" && read.mergeability === "Mergeable")
    return merging.merges < bounds.mergesMax
      ? { next: "Merge" }
      : { next: "Held", reason: "MergesExhausted" };
  if (read.read === "Open" && read.mergeability === "Behind")
    return proposalMergeBehindNext(
      gathered.updating,
      bounds,
      merging.heardAgeSecs,
    );
  return proposalMergeRereadOr(
    merging.heardAgeSecs,
    read.read === "Closed" ? "Closed" : "Blocked",
  );
}

function proposalMergeMovedNext(
  request: ChangeProposalRequest,
  merging: Extract<ChangeProposalMerging, { readonly merging: "Moved" }>,
  gathered: ChangeProposalMergeGathered,
): ChangeProposalMergingNext {
  const read = proposalMergeRead(request, merging.reading);
  if (read.read === "Settled") return read.next;
  if (read.read === "Open" && read.head !== gathered.head)
    return proposalMergeMovedHeadNext(
      read.head,
      gathered,
      merging.heardAgeSecs,
    );
  return proposalMergeRereadOr(
    merging.heardAgeSecs,
    read.read === "Closed" ? "Closed" : "HeadMoved",
  );
}

function proposalMergeQueueRereadOr(
  heardAgeSecs: number,
  reason: "Blocked" | "HeadMoved" | "Queued",
): ChangeProposalMergingNext {
  return proposalMergeRereadDue(heardAgeSecs)
    ? { next: "ReadQueue" }
    : proposalMergeRereadHeld(heardAgeSecs, reason);
}

function proposalMergeQueueRemoval(
  queueing: ChangeProposalQueueing,
  standing: ChangeProposalQueueStanding,
): ChangeProposalQueueRemoval | undefined {
  const removal = standing.removal;
  if (!queueing.entered || removal === undefined) return undefined;
  const enqueued = standing.enqueuedAtMs;
  return enqueued === undefined || removal.atMs > enqueued
    ? removal
    : undefined;
}

function proposalMergeQueueRemovedNext(
  queueing: ChangeProposalQueueing,
  removal: ChangeProposalQueueRemoval,
): ChangeProposalMergingNext | undefined {
  switch (removal.kind) {
    case "Merged":
      return { next: "ReadByNumber" };
    case "Conflict":
      return proposalMergeConflicted;
    case "ChecksFailed":
      return queueing.requeuedAfterMs === removal.atMs
        ? undefined
        : { next: "ChecksFailed", removal };
    case "ChecksTimedOut":
      if (queueing.requeuedAfterMs === undefined)
        return { next: "Enqueue", requeuedAfterMs: removal.atMs };
      if (queueing.requeuedAfterMs === removal.atMs) return undefined;
      return { next: "Held", reason: "QueueTimedOut" };
    case "Dequeued":
      return { next: "Held", reason: "Dequeued" };
    default:
      return assertNever(removal.kind);
  }
}

function proposalMergeQueueStandingNext(
  gathered: ChangeProposalMergeGathered,
  standing: ChangeProposalQueueStanding,
  heardAgeSecs: number,
): ChangeProposalMergingNext {
  const queueing = gathered.queueing;
  if (!standing.open) return { next: "ReadByNumber" };
  if (standing.queued)
    return proposalMergeQueueRereadOr(heardAgeSecs, "Queued");
  if (standing.head !== gathered.head)
    return proposalMergeQueueRereadOr(heardAgeSecs, "HeadMoved");
  const removal = proposalMergeQueueRemoval(queueing, standing);
  const removed =
    removal === undefined
      ? undefined
      : proposalMergeQueueRemovedNext(queueing, removal);
  if (removed !== undefined) return removed;
  return queueing.refused
    ? proposalMergeRereadOr(heardAgeSecs, "Blocked")
    : { next: "Enqueue" };
}

function proposalMergeQueueOpenNext(
  gathered: ChangeProposalMergeGathered,
  standing: ChangeProposalQueueStanding,
  read: Extract<ProposalMergeRead, { readonly read: "Open" }>,
  heardAgeSecs: number,
): ChangeProposalMergingNext {
  if (read.head !== gathered.head)
    return proposalMergeQueueRereadOr(heardAgeSecs, "Blocked");
  if (read.mergeability === "Conflicting") return proposalMergeConflicted;
  if (
    !gathered.queueing.refused ||
    !standing.open ||
    standing.queued ||
    standing.head !== gathered.head
  )
    return proposalMergeQueueRereadOr(heardAgeSecs, "Blocked");
  return read.mergeability === "Blocked"
    ? proposalMergeRereadOr(heardAgeSecs, "Blocked")
    : { next: "Enqueue" };
}

function proposalMergeQueueNext(
  request: ChangeProposalRequest,
  merging: ChangeProposalMerging,
  gathered: ChangeProposalMergeGathered,
): ChangeProposalMergingNext | undefined {
  const queueing = gathered.queueing;
  if (
    merging.merging !== "Idle" &&
    merging.merging !== "Unanswered" &&
    merging.merging !== "Waiting"
  )
    return undefined;
  if (queueing.unread) return { next: "ReadQueue" };
  const standing = queueing.standing;
  if (standing?.enabled !== true || merging.merging === "Unanswered")
    return undefined;
  const heardAgeSecs = queueing.heardAgeSecs;
  if (heardAgeSecs === undefined)
    throw new RangeError("proposal merging: a standing read was never heard");
  if (merging.merging === "Idle")
    return proposalMergeQueueStandingNext(gathered, standing, heardAgeSecs);
  const read = proposalMergeRead(request, merging.reading);
  switch (read.read) {
    case "Settled":
      return read.next;
    case "Open":
      return proposalMergeQueueOpenNext(gathered, standing, read, heardAgeSecs);
    case "Closed":
      return proposalMergeRereadOr(heardAgeSecs, "Closed");
    case "Unsettled":
      return proposalMergeRereadOr(heardAgeSecs, "Blocked");
    default:
      return assertNever(read);
  }
}

export function changeProposalMergeNext(
  request: ChangeProposalRequest,
  merging: ChangeProposalMerging,
  gathered: ChangeProposalMergeGathered,
  bounds: ChangeProposalMergingBounds,
): ChangeProposalMergingNext {
  proposalMergingBoundsAsserted(bounds);
  proposalMergeGatheredAsserted(gathered);
  const queued = proposalMergeQueueNext(request, merging, gathered);
  if (queued !== undefined) return queued;
  switch (merging.merging) {
    case "Unasked":
      return { next: "Merge" };
    case "Idle":
      return merging.merges < bounds.mergesMax
        ? { next: "Merge" }
        : { next: "Held", reason: "MergesExhausted" };
    case "Unanswered":
      return proposalMergeUnansweredNext(request, merging, gathered, bounds);
    case "Waiting":
      return proposalMergeWaitingNext(request, merging, gathered, bounds);
    case "Answered":
      return { next: "Concluded", merge: merging.merge };
    case "Moved":
      return proposalMergeMovedNext(request, merging, gathered);
    default:
      return assertNever(merging);
  }
}
