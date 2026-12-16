import type { TicketId } from "../domain/ids.ts";
import {
  asGitRefName,
  gitStackRefPrefix,
  type GitObjectId,
  type GitRefName,
} from "./finalizer.ts";
import type { Partition, RecoveryEpoch } from "./projectStore.ts";
import type { StackEntry, StackMember, StackStanding } from "./stackChoice.ts";

export function stackRefOf(ticket: number, cycle: number): GitRefName {
  return asGitRefName(`${gitStackRefPrefix}${String(ticket)}/${String(cycle)}`);
}

export interface EvaluationStack {
  readonly ticket: TicketId;
  readonly cycle: number;
  readonly repository: string;
  readonly target: string;
  readonly tip: GitObjectId;
  readonly beneath: readonly StackMember[];
  readonly stackCommit: GitObjectId;
  readonly stackTree: GitObjectId;
}

export const unstackedReasons = [
  "Unchosen",
  "Conflicted",
  "Unpublished",
] as const;
export type UnstackedReason = (typeof unstackedReasons)[number];

export type StackPrepared =
  | { readonly prepared: "Stack"; readonly stack: EvaluationStack }
  | {
      readonly prepared: "Unstacked";
      readonly ticket: TicketId;
      readonly cycle: number;
      readonly reason: UnstackedReason;
    };

export type StackDecision =
  | { readonly decided: "Stack"; readonly record: EvaluationStack }
  | { readonly decided: "Unstacked"; readonly reason: UnstackedReason };

export interface UnpreparedStack {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly cycle: number;
  readonly repository: string;
  readonly commit: GitObjectId;
}

export interface RemovableStack {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly cycle: number;
  readonly repository: string;
  readonly commit: GitObjectId;
}

export interface UnrecordedStack {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly cycle: number;
  readonly repository: string;
  readonly candidate: GitObjectId;
}

export interface EvaluatingStack {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly cycle: number;
  readonly repository: string;
  readonly target: string | undefined;
  readonly standing: StackStanding;
}

export interface RestackableStack {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly cycle: number;
  readonly repository: string;
  readonly target: GitRefName | undefined;
  readonly restackedOver: readonly StackMember[] | undefined;
}

export type StackInvalidationOffered =
  "Submitted" | "AlreadySubmitted" | "Refused";

export interface EvaluationStackStore {
  prepare(
    partition: Partition,
    prepared: StackPrepared,
  ): Promise<"Written" | "Present" | "Evaluated">;
  unprepared(
    limit: number,
    rotation?: number,
  ): Promise<readonly UnpreparedStack[]>;
  decision(
    partition: Partition,
    ticket: TicketId,
    cycle: number,
  ): Promise<StackDecision | undefined>;
  read(
    partition: Partition,
    ticket: TicketId,
    cycle: number,
  ): Promise<EvaluationStack | undefined>;
  current(
    partition: Partition,
    ticket: TicketId,
  ): Promise<EvaluationStack | undefined>;
  evaluated(
    partition: Partition,
    ticket: TicketId,
    cycle: number,
  ): Promise<boolean>;
  removable(
    limit: number,
    rotation?: number,
  ): Promise<readonly RemovableStack[]>;
  unrecorded(
    limit: number,
    rotation?: number,
  ): Promise<readonly UnrecordedStack[]>;
  remove(
    partition: Partition,
    ticket: TicketId,
    cycle: number,
  ): Promise<"Removed" | "Gone">;
  queue(
    partition: Partition,
    repository: string,
    target: string | undefined,
  ): Promise<readonly StackEntry[]>;
  stackFailures(partition: Partition, ticket: TicketId): Promise<number>;
  evaluating(
    limit: number,
    rotation?: number,
  ): Promise<readonly EvaluatingStack[]>;
  invalidate(
    partition: Partition,
    ticket: TicketId,
    cycle: number,
    epoch: RecoveryEpoch,
  ): Promise<StackInvalidationOffered>;
  restackable(
    limit: number,
    rotation?: number,
  ): Promise<readonly RestackableStack[]>;
  dead(
    partition: Partition,
    ticket: TicketId,
  ): Promise<ReadonlyMap<number, number>>;
}
