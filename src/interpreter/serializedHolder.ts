import type { BriefFinalizationOf } from "../contract/brief.ts";
import type { TicketPhase } from "../contract/rosters.ts";
import type { TicketId } from "../domain/ids.ts";
import type { Partition } from "./projectStore.ts";

export const serializedPathPhases: readonly TicketPhase[] = [
  "Work",
  "Evaluation",
  "Finalization",
];

export interface SerializedCandidate {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly phase: TicketPhase;
  readonly finalization: BriefFinalizationOf<string> | undefined;
  readonly repository: string | undefined;
  readonly target: string | undefined;
  readonly rank: number | undefined;
}

export interface SerializedQueue {
  readonly partition: Partition;
  readonly repository: string;
  readonly target: string | undefined;
  readonly holder: TicketId;
  readonly waiting: readonly TicketId[];
}

function serializedHolds(candidate: SerializedCandidate): boolean {
  const { finalization } = candidate;
  return (
    finalization?.kind === "GitMerge" &&
    finalization.policy !== "Direct" &&
    candidate.repository !== undefined &&
    serializedPathPhases.includes(candidate.phase) &&
    candidate.rank !== undefined
  );
}

function serializedKey(candidate: SerializedCandidate): string {
  return JSON.stringify([
    candidate.partition.tenant,
    candidate.partition.project,
    candidate.repository,
    candidate.target ?? null,
  ]);
}

function serializedBefore(
  left: SerializedCandidate,
  right: SerializedCandidate,
): number {
  return (
    (left.rank ?? 0) - (right.rank ?? 0) ||
    Number(left.ticket) - Number(right.ticket)
  );
}

export function serializedQueues(
  candidates: readonly SerializedCandidate[],
): readonly SerializedQueue[] {
  const grouped = new Map<string, SerializedCandidate[]>();
  for (const candidate of candidates) {
    if (!serializedHolds(candidate)) continue;
    const key = serializedKey(candidate);
    grouped.set(key, [...(grouped.get(key) ?? []), candidate]);
  }
  const queues: SerializedQueue[] = [];
  for (const members of grouped.values()) {
    const ranked = [...members].sort(serializedBefore);
    const holder = ranked[0];
    if (holder === undefined) continue;
    queues.push({
      partition: holder.partition,
      repository: holder.repository ?? "",
      target: holder.target,
      holder: holder.ticket,
      waiting: ranked.slice(1).map((member) => member.ticket),
    });
  }
  return queues;
}

export function serializedWaiting(
  queues: readonly SerializedQueue[],
): readonly { readonly partition: Partition; readonly ticket: TicketId }[] {
  return queues.flatMap((queue) =>
    queue.waiting.map((ticket) => ({ partition: queue.partition, ticket })),
  );
}
