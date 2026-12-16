import { isActionReportLink } from "../contract/actionReport.ts";
import {
  ticketLandingConflictBytesMax,
  ticketLandingsAnsweredMax,
  ticketLandingStacksAnsweredMax,
  jsonTextBytes,
} from "../contract/http.ts";
import type {
  FinalizationUnavailableKind,
  TicketLandingState,
} from "../contract/rosters.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import { authorizedProjectRead } from "./authorizedProject.ts";
import type {
  ChangeProposalCreationStored,
  ChangeProposalMergeAnswer,
  ChangeProposalMerged,
  ChangeProposalMergeability,
  ChangeProposalMergeWait,
  ChangeProposalStatus,
  ChangeProposalUnmergeableSettled,
  ProposalMergeState,
  ProposalQueueWord,
} from "./changeProposal.ts";
import type {
  ConflictSummary,
  FinalizationAttemptOutcome,
  FinalizationFailureKind,
  FinalizationRecheckReason,
  FinalizationRequestState,
  GitObjectId,
} from "./finalizer.ts";
import {
  conflictManifestRead,
  type ProjectArtifactId,
  type ProjectArtifactPort,
} from "./finalizerPreparation.ts";
import type { UnstackedReason } from "./evaluationStack.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";
import type { PublicInstant } from "./publicResource.ts";
import type { QueueFailedChecks } from "./queueFailedChecks.ts";
import type { StackMember } from "./stackChoice.ts";

export type TicketLandingConclusion = "Succeeded" | "NeedsWork" | "Unavailable";

export interface TicketLandingQueueRemoval {
  readonly reason: ProposalQueueWord;
  readonly actor?: ProposalQueueWord;
}

export interface TicketLandingHold {
  readonly kind: FinalizationUnavailableKind;
  readonly passes: number;
  readonly since: PublicInstant;
  readonly removal?: TicketLandingQueueRemoval;
  readonly refused?: ConflictSummary;
  readonly failedChecks?: QueueFailedChecks;
}

export const ticketLandingQueueRemovalHolds: readonly FinalizationUnavailableKind[] =
  [
    "ProposalQueueChecksFailed",
    "ProposalQueueTimedOut",
    "ProposalDequeued",
    "ProposalMergesExhausted",
  ];

export interface TicketLandingRecheck {
  readonly reason: FinalizationRecheckReason;
  readonly baseRef?: string;
}

export interface TicketLandingAttempt {
  readonly outcome: FinalizationAttemptOutcome;
  readonly failureKind?: FinalizationFailureKind;
  readonly recheck?: TicketLandingRecheck;
  readonly failedChecks?: QueueFailedChecks;
  readonly targetRef: string;
  readonly targetCommit: GitObjectId;
  readonly candidateCommit?: GitObjectId;
  readonly preparedAt: PublicInstant;
}

export interface TicketLandingProposal {
  readonly url?: string;
  readonly headRef: string;
  readonly headCommit: GitObjectId;
  readonly baseRef: string;
  readonly creation?: ChangeProposalCreationStored["created"];
  readonly status?: ChangeProposalStatus;
  readonly merge?: ChangeProposalMergeAnswer["merged"];
  readonly mergeReason?: ChangeProposalUnmergeableSettled;
  readonly mergeability?: ChangeProposalMergeability;
  readonly mergeState?: ProposalMergeState;
  readonly mergeCommit?: GitObjectId;
  readonly mergedHead?: GitObjectId;
  readonly mergesAsked?: number;
  readonly mergeAnswer?: TicketLandingMergeAnswer;
}

export interface TicketLandingMergeAnswer {
  readonly askedAt: PublicInstant;
  readonly answeredAt?: PublicInstant;
  readonly outcome?: ChangeProposalMerged["merged"];
  readonly status?: number;
  readonly failure?: string;
  readonly message?: string;
  readonly messageCut?: true;
}

export interface TicketLandingWait {
  readonly reason: ChangeProposalMergeWait;
  readonly checkedAt: PublicInstant;
}

export interface TicketLandingRecord {
  readonly cycle: number;
  readonly generation: number;
  readonly request: FinalizationRequestState;
  readonly concluded?: TicketLandingConclusion;
  readonly hold?: TicketLandingHold;
  readonly attempts: number;
  readonly attempt?: TicketLandingAttempt;
  readonly conflictManifest?: ProjectArtifactId;
  readonly proposal?: TicketLandingProposal;
  readonly wait?: TicketLandingWait;
  readonly landedCommit?: GitObjectId;
}

export interface TicketLandingsStore {
  landings(
    partition: Partition,
    ticket: TicketId,
    count: number,
  ): Promise<readonly TicketLandingRecord[] | undefined>;
}

export type TicketLandingStack = { readonly restacked?: true } & (
  | {
      readonly cycle: number;
      readonly prepared: "Stacked";
      readonly beneath: readonly StackMember[];
      readonly reference: string;
      readonly tip: GitObjectId;
    }
  | {
      readonly cycle: number;
      readonly prepared: "Unstacked";
      readonly reason: UnstackedReason;
    }
);

export interface TicketLandingStacksStore {
  stacks(
    partition: Partition,
    ticket: TicketId,
    count: number,
  ): Promise<readonly TicketLandingStack[]>;
}

export type TicketLandingStanding =
  | { readonly state: "Held"; readonly hold: TicketLandingHold }
  | { readonly state: "Unavailable"; readonly hold?: TicketLandingHold }
  | { readonly state: "AwaitingMerge"; readonly wait: TicketLandingWait }
  | { readonly state: "Landed"; readonly landedCommit: GitObjectId }
  | {
      readonly state: Exclude<
        TicketLandingState,
        "Held" | "Unavailable" | "AwaitingMerge" | "Landed"
      >;
    };

export type TicketLanding = TicketLandingStanding & {
  readonly cycle: number;
  readonly generation: number;
  readonly attempts: number;
  readonly attempt?: TicketLandingAttempt;
  readonly conflict?: ConflictSummary;
  readonly proposal?: TicketLandingProposal;
};

export interface TicketLandings {
  readonly landings: readonly TicketLanding[];
  readonly truncated: boolean;
  readonly stacks?: {
    readonly cycles: readonly TicketLandingStack[];
    readonly truncated: boolean;
  };
}

export interface TicketLandingReads {
  read(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketLandings | undefined>;
}

export interface TicketLandingPorts {
  readonly access: ProjectAccess;
  readonly store: TicketLandingsStore;
  readonly stacks: TicketLandingStacksStore;
  readonly artifacts: Pick<ProjectArtifactPort, "readArtifact">;
}

function ticketLandingSucceeded(
  record: TicketLandingRecord,
): TicketLandingStanding {
  if (record.landedCommit !== undefined)
    return { state: "Landed", landedCommit: record.landedCommit };
  if (record.proposal !== undefined) return { state: "Proposed" };
  throw new Error(
    "ticket landings: a success landed nowhere and opened no pull request",
  );
}

function ticketLandingConcluded(
  record: TicketLandingRecord,
): TicketLandingStanding {
  switch (record.concluded) {
    case "NeedsWork":
      return { state: "Failed" };
    case "Unavailable":
      return record.hold === undefined
        ? { state: "Unavailable" }
        : { state: "Unavailable", hold: record.hold };
    case "Succeeded":
      return ticketLandingSucceeded(record);
    case undefined:
      throw new Error(
        "ticket landings: a fulfilled request has no event concluding it",
      );
    default:
      return assertNever(record.concluded);
  }
}

function ticketLandingLive(record: TicketLandingRecord): TicketLandingStanding {
  if (record.hold !== undefined) return { state: "Held", hold: record.hold };
  if (record.wait !== undefined)
    return { state: "AwaitingMerge", wait: record.wait };
  return { state: "Running" };
}

export function ticketLandingState(
  record: TicketLandingRecord,
): TicketLandingStanding {
  switch (record.request) {
    case "Invalidated":
      return { state: "Invalidated" };
    case "Fulfilled":
      return ticketLandingConcluded(record);
    case "Open":
    case "Registered":
      return ticketLandingLive(record);
    default:
      return assertNever(record.request);
  }
}

export function ticketLandingConflictBounded(
  conflict: ConflictSummary,
  beside: number,
): ConflictSummary {
  const paths: string[] = [];
  let bytes = beside;
  for (const path of conflict.paths) {
    bytes += jsonTextBytes(path);
    if (bytes > ticketLandingConflictBytesMax)
      return { paths, truncated: true };
    paths.push(path);
  }
  return { paths, truncated: conflict.truncated };
}

function ticketLandingFailedChecksBytes(record: TicketLandingRecord): number {
  const named = [
    ...(record.attempt?.failedChecks?.names ?? []),
    ...(record.hold?.failedChecks?.names ?? []),
  ];
  const bytes = named.reduce((sum, name) => sum + jsonTextBytes(name), 0);
  if (bytes > ticketLandingConflictBytesMax)
    throw new Error(
      "ticket landings: a landing's failed checks outweigh its paths' bound",
    );
  return bytes;
}

async function ticketLandingConflict(
  ports: TicketLandingPorts,
  partition: Partition,
  artifact: ProjectArtifactId,
  beside: number,
): Promise<ConflictSummary | undefined> {
  const read = await ports.artifacts.readArtifact({ partition, artifact });
  switch (read.read) {
    case "NotFound":
    case "Unavailable":
      return undefined;
    case "Content": {
      const conflict = conflictManifestRead(read.content);
      if (conflict === undefined)
        throw new Error(
          "ticket landings: a conflict manifest is not one its writer wrote",
        );
      return ticketLandingConflictBounded(conflict, beside);
    }
    default:
      return assertNever(read);
  }
}

export function ticketLandingProposal(
  proposal: TicketLandingProposal,
): TicketLandingProposal {
  const { url, ...rest } = proposal;
  return url !== undefined && isActionReportLink(url) ? { url, ...rest } : rest;
}

function ticketLandingRefusedBounded(
  standing: TicketLandingStanding,
  beside: number,
): TicketLandingStanding {
  if (standing.state !== "Held" && standing.state !== "Unavailable")
    return standing;
  const refused = standing.hold?.refused;
  if (standing.hold === undefined || refused === undefined) return standing;
  return {
    ...standing,
    hold: {
      ...standing.hold,
      refused: ticketLandingConflictBounded(refused, beside),
    },
  };
}

async function ticketLanding(
  ports: TicketLandingPorts,
  partition: Partition,
  record: TicketLandingRecord,
): Promise<TicketLanding> {
  const { attempt, conflictManifest } = record;
  const beside = ticketLandingFailedChecksBytes(record);
  const conflict =
    conflictManifest === undefined
      ? undefined
      : await ticketLandingConflict(ports, partition, conflictManifest, beside);
  return {
    ...ticketLandingRefusedBounded(ticketLandingState(record), beside),
    cycle: record.cycle,
    generation: record.generation,
    attempts: record.attempts,
    ...(attempt === undefined ? {} : { attempt }),
    ...(conflict === undefined ? {} : { conflict }),
    ...(record.proposal === undefined
      ? {}
      : { proposal: ticketLandingProposal(record.proposal) }),
  };
}

async function ticketLandingsReadStacks(
  ports: TicketLandingPorts,
  partition: Partition,
  ticket: TicketId,
): Promise<TicketLandings["stacks"]> {
  const count = ticketLandingStacksAnsweredMax + 1;
  const cycles = await ports.stacks.stacks(partition, ticket, count);
  if (cycles.length > count)
    throw new Error(
      "ticket landings: the stack store answered more than it was asked",
    );
  if (cycles.length === 0) return undefined;
  const truncated = cycles.length > ticketLandingStacksAnsweredMax;
  return { cycles: truncated ? cycles.slice(1) : cycles, truncated };
}

async function ticketLandingsRead(
  ports: TicketLandingPorts,
  partition: Partition,
  ticket: TicketId,
): Promise<TicketLandings | undefined> {
  const count = ticketLandingsAnsweredMax + 1;
  const records = await ports.store.landings(partition, ticket, count);
  if (records === undefined) return undefined;
  if (records.length > count)
    throw new Error(
      "ticket landings: the store answered more than it was asked",
    );
  const truncated = records.length > ticketLandingsAnsweredMax;
  const answered = truncated ? records.slice(1) : records;
  const landings: TicketLanding[] = [];
  for (const record of answered)
    landings.push(await ticketLanding(ports, partition, record));
  const stacks = await ticketLandingsReadStacks(ports, partition, ticket);
  return {
    landings,
    truncated,
    ...(stacks === undefined ? {} : { stacks }),
  };
}

export function ticketLandingReads(
  ports: TicketLandingPorts,
): TicketLandingReads {
  return {
    read: authorizedProjectRead(ports.access, (partition, ticket: TicketId) =>
      ticketLandingsRead(ports, partition, ticket),
    ),
  };
}
