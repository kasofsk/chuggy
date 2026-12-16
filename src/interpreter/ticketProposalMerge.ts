import { isActionReportLink } from "../contract/actionReport.ts";
import type { ProposalMergeRefusal } from "../contract/rosters.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import {
  asForgeCredentialReference,
  proposalMarkerOf,
  type ChangeProposalAddress,
  type ChangeProposalMergeRequest,
  type ChangeProposalPort,
  type ChangeProposalRead,
  type ChangeProposalRequestIdentity,
} from "./changeProposal.ts";
import type { GitObjectId, GitRefName, RepositoryId } from "./finalizer.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export const ticketProposalMergeCredential =
  asForgeCredentialReference("portal-app");

export interface TicketProposedLanding {
  readonly repository: RepositoryId;
  readonly request: ChangeProposalRequestIdentity;
  readonly head: { readonly ref: GitRefName; readonly commit: GitObjectId };
  readonly baseRef: GitRefName;
  readonly proposal: ChangeProposalAddress;
  readonly url?: string;
}

export interface TicketProposedLandingStore {
  proposed(
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketProposedLanding | undefined>;
}

export type TicketProposalMerged =
  | { readonly result: "NotFound" }
  | { readonly result: "Forbidden" }
  | { readonly result: "Unavailable" }
  | {
      readonly result: "Merged";
      readonly mergeCommit?: GitObjectId;
      readonly url?: string;
    }
  | {
      readonly result: "Refused";
      readonly refused: ProposalMergeRefusal;
      readonly url?: string;
    };

export interface TicketProposalMerges {
  merge(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketProposalMerged>;
}

export interface TicketProposalMergePorts {
  readonly access: ProjectAccess;
  readonly store: TicketProposedLandingStore;
  readonly proposals?: Pick<ChangeProposalPort, "readByNumber" | "merge">;
}

type TicketProposalMergeReading =
  | { readonly reading: "Merged"; readonly mergeCommit?: GitObjectId }
  | { readonly reading: "Refused"; readonly refused: ProposalMergeRefusal }
  | { readonly reading: "Open" };

function ticketProposalMergeRequest(
  partition: Partition,
  landing: TicketProposedLanding,
): ChangeProposalMergeRequest {
  return {
    binding: {
      forge: landing.proposal.forge,
      credential: ticketProposalMergeCredential,
    },
    partition,
    repository: landing.repository,
    proposal: landing.proposal,
    marker: proposalMarkerOf(landing.request),
    headCommit: landing.head.commit,
  };
}

function ticketProposalMergeFound(
  landing: TicketProposedLanding,
  read: Extract<ChangeProposalRead, { read: "Found" }>,
): TicketProposalMergeReading {
  const evidence = read.evidence;
  if (evidence.status === "Merged")
    return evidence.mergeCommit === undefined
      ? { reading: "Merged" }
      : { reading: "Merged", mergeCommit: evidence.mergeCommit };
  if (evidence.status === "Closed")
    return { reading: "Refused", refused: "Closed" };
  if (
    evidence.status === "Superseded" ||
    evidence.repository !== landing.repository ||
    evidence.head.ref !== landing.head.ref ||
    evidence.base.ref !== landing.baseRef
  )
    return { reading: "Refused", refused: "NotMergeable" };
  switch (evidence.mergeability) {
    case "Conflicting":
    case "Blocked":
    case "Behind":
      return { reading: "Refused", refused: evidence.mergeability };
    case "Mergeable":
    case "Unknown":
    case undefined:
      return { reading: "Open" };
    default:
      return assertNever(evidence.mergeability);
  }
}

function ticketProposalMergeReread(
  landing: TicketProposedLanding,
  read: ChangeProposalRead,
): Exclude<TicketProposalMergeReading, { reading: "Open" }> {
  if (read.read !== "Found")
    return { reading: "Refused", refused: "NotMergeable" };
  const found = ticketProposalMergeFound(landing, read);
  return found.reading === "Open"
    ? { reading: "Refused", refused: "NotMergeable" }
    : found;
}

function ticketProposalMergeAnswered(
  landing: TicketProposedLanding,
  reading: Exclude<TicketProposalMergeReading, { reading: "Open" }>,
): TicketProposalMerged {
  const url =
    landing.url !== undefined && isActionReportLink(landing.url)
      ? { url: landing.url }
      : {};
  return reading.reading === "Merged"
    ? {
        result: "Merged",
        ...(reading.mergeCommit === undefined
          ? {}
          : { mergeCommit: reading.mergeCommit }),
        ...url,
      }
    : { result: "Refused", refused: reading.refused, ...url };
}

async function ticketProposalMergeAsked(
  proposals: NonNullable<TicketProposalMergePorts["proposals"]>,
  landing: TicketProposedLanding,
  request: ChangeProposalMergeRequest,
): Promise<TicketProposalMerged> {
  const merged = await proposals.merge(request);
  switch (merged.merged) {
    case "Merged":
      return ticketProposalMergeAnswered(landing, {
        reading: "Merged",
        mergeCommit: merged.mergeCommit,
      });
    case "HeadMoved":
      return ticketProposalMergeAnswered(landing, {
        reading: "Refused",
        refused: "HeadMoved",
      });
    case "Denied":
      return ticketProposalMergeAnswered(landing, {
        reading: "Refused",
        refused: "AppDenied",
      });
    case "Unavailable":
      return { result: "Unavailable" };
    case "NotMergeable":
    case "Ambiguous":
      return ticketProposalMergeAnswered(
        landing,
        ticketProposalMergeReread(
          landing,
          await proposals.readByNumber(request),
        ),
      );
    default:
      return assertNever(merged);
  }
}

async function ticketProposalMergeRead(
  proposals: NonNullable<TicketProposalMergePorts["proposals"]>,
  partition: Partition,
  landing: TicketProposedLanding,
): Promise<TicketProposalMerged> {
  const request = ticketProposalMergeRequest(partition, landing);
  const read = await proposals.readByNumber(request);
  switch (read.read) {
    case "Unavailable":
      return { result: "Unavailable" };
    case "Denied":
      return ticketProposalMergeAnswered(landing, {
        reading: "Refused",
        refused: "AppDenied",
      });
    case "Absent":
      return ticketProposalMergeAnswered(landing, {
        reading: "Refused",
        refused: "NotMergeable",
      });
    case "Found": {
      const found = ticketProposalMergeFound(landing, read);
      return found.reading === "Open"
        ? ticketProposalMergeAsked(proposals, landing, request)
        : ticketProposalMergeAnswered(landing, found);
    }
    default:
      return assertNever(read);
  }
}

async function ticketProposalMergesMerge(
  ports: TicketProposalMergePorts,
  principal: Principal,
  partition: Partition,
  ticket: TicketId,
): Promise<TicketProposalMerged> {
  const { access } = ports;
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  if (
    (await access.authorize(principal, partition, "MergeProposals")) ===
    undefined
  )
    return { result: "Forbidden" };
  const landing = await ports.store.proposed(partition, ticket);
  if (landing === undefined) return { result: "NotFound" };
  if (ports.proposals === undefined) return { result: "Unavailable" };
  return ticketProposalMergeRead(ports.proposals, partition, landing);
}

export function ticketProposalMerges(
  ports: TicketProposalMergePorts,
): TicketProposalMerges {
  return {
    merge: (principal, partition, ticket) =>
      ticketProposalMergesMerge(ports, principal, partition, ticket),
  };
}
