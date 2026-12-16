import type { TicketId } from "../domain/ids.ts";
import type { GitObjectId } from "./finalizer.ts";
import type { Partition } from "./projectStore.ts";
import {
  stackFor,
  stackStands,
  type StackEntry,
  type StackMember,
} from "./stackChoice.ts";

export interface RestackCandidate {
  readonly ticket: TicketId;
  readonly stackFailures: number;
  readonly restackedOver: readonly StackMember[] | undefined;
}

function restackSameLine(
  left: readonly StackMember[],
  right: readonly StackMember[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (member, at) =>
        member.ticket === right[at]?.ticket &&
        member.commit === right[at].commit,
    )
  );
}

export function restackLine(
  candidate: RestackCandidate,
  queue: readonly StackEntry[],
): readonly StackMember[] | undefined {
  const entry = queue.find((each) => each.ticket === candidate.ticket);
  if (
    entry?.policy !== "Stacked" ||
    entry.phase !== "Pending" ||
    (entry.stack !== undefined && stackStands(entry.stack, queue))
  )
    return undefined;
  const line = stackFor(
    {
      ticket: candidate.ticket,
      policy: "Stacked",
      stackFailures: candidate.stackFailures,
      rank: entry.rank,
    },
    queue,
  );
  if (line === undefined) return undefined;
  if (
    candidate.restackedOver !== undefined &&
    restackSameLine(line, candidate.restackedOver)
  )
    return undefined;
  return line;
}

export interface RestackFold {
  readonly tip: GitObjectId;
  readonly line: readonly StackMember[];
  readonly accepted: GitObjectId;
}

export interface RestackRefusals {
  readonly folds: Map<string, RestackFold>;
}

export const restackRefusalsMax = 1024;

export function restackRefusals(): RestackRefusals {
  return { folds: new Map() };
}

function restackRefusalKey(partition: Partition, ticket: TicketId): string {
  return JSON.stringify([partition.tenant, partition.project, ticket]);
}

export function restackRefused(
  refusals: RestackRefusals,
  partition: Partition,
  ticket: TicketId,
  fold: RestackFold,
): boolean {
  const refused = refusals.folds.get(restackRefusalKey(partition, ticket));
  return (
    refused !== undefined &&
    refused.tip === fold.tip &&
    refused.accepted === fold.accepted &&
    restackSameLine(refused.line, fold.line)
  );
}

export function restackRefuse(
  refusals: RestackRefusals,
  partition: Partition,
  ticket: TicketId,
  fold: RestackFold,
): void {
  const key = restackRefusalKey(partition, ticket);
  refusals.folds.delete(key);
  refusals.folds.set(key, fold);
  for (const oldest of refusals.folds.keys()) {
    if (refusals.folds.size <= restackRefusalsMax) break;
    refusals.folds.delete(oldest);
  }
  if (refusals.folds.size > restackRefusalsMax)
    throw new Error("restackRefuse: the memo outgrew its bound");
}

export function restackForget(
  refusals: RestackRefusals,
  partition: Partition,
  ticket: TicketId,
): void {
  refusals.folds.delete(restackRefusalKey(partition, ticket));
}
