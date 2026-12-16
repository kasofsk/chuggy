import { landingQueueTicketsAnsweredMax } from "../contract/http.ts";
import type { TicketPhase } from "../contract/rosters.ts";
import { authorizedProjectRead } from "./authorizedProject.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";
import {
  serializedQueues,
  type SerializedCandidate,
  type SerializedQueue,
} from "./serializedHolder.ts";

export interface LandingQueueCandidate extends SerializedCandidate {
  readonly holderSince: string | undefined;
}

export interface LandingQueueCandidates {
  readonly candidates: readonly LandingQueueCandidate[];
  readonly truncated: boolean;
}

export interface LandingQueuesStore {
  rankedCandidates(
    partition: Partition,
    ticketsMax: number,
  ): Promise<LandingQueueCandidates>;
}

export interface LandingQueue extends SerializedQueue {
  readonly holderSince: string;
  readonly holderPhase: TicketPhase;
}

export interface LandingQueues {
  readonly queues: readonly LandingQueue[];
  readonly truncated: boolean;
}

export interface LandingQueueReads {
  read(
    principal: Principal,
    partition: Partition,
  ): Promise<LandingQueues | undefined>;
}

function landingQueuesTextBefore(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function landingQueuesBefore(
  left: SerializedQueue,
  right: SerializedQueue,
): number {
  return (
    landingQueuesTextBefore(left.repository, right.repository) ||
    landingQueuesTextBefore(left.target ?? "", right.target ?? "")
  );
}

function landingQueuesHeld(
  queue: SerializedQueue,
  candidates: readonly LandingQueueCandidate[],
): LandingQueue {
  const holder = candidates.find(
    (candidate) => candidate.ticket === queue.holder,
  );
  if (holder?.holderSince === undefined)
    throw new Error("landing queues: a holder has no instant it holds from");
  return {
    ...queue,
    holderSince: holder.holderSince,
    holderPhase: holder.phase,
  };
}

export function landingQueuesOf(
  partition: Partition,
  read: LandingQueueCandidates,
): LandingQueues {
  if (read.candidates.length > landingQueueTicketsAnsweredMax)
    throw new RangeError("landing queues: the store answered past its bound");
  for (const candidate of read.candidates) {
    if (
      candidate.partition.tenant !== partition.tenant ||
      candidate.partition.project !== partition.project
    )
      throw new Error("landing queues: a candidate is another project's");
  }
  return {
    queues: [...serializedQueues(read.candidates)]
      .sort(landingQueuesBefore)
      .map((queue) => landingQueuesHeld(queue, read.candidates)),
    truncated: read.truncated,
  };
}

export function landingQueueReads(ports: {
  readonly access: ProjectAccess;
  readonly store: LandingQueuesStore;
}): LandingQueueReads {
  return {
    read: authorizedProjectRead(ports.access, async (partition) =>
      landingQueuesOf(
        partition,
        await ports.store.rankedCandidates(
          partition,
          landingQueueTicketsAnsweredMax,
        ),
      ),
    ),
  };
}
