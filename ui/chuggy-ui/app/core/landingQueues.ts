import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { LandingQueuesResponse } from "../../../../src/contract/responses.ts";
import type { Copy } from "./copy.ts";
import { projectListReread } from "./projectQueryKeys.ts";
import type { ProjectList } from "./projectQueryKeys.ts";
import type { Tone } from "./tones.ts";

export const landingQueuesPolledMs = 30_000;

export function landingQueuesList(
  partition: PartitionIdentity,
): ProjectList<LandingQueuesResponse> {
  return projectListReread<LandingQueuesResponse>(
    partition,
    "Ticket",
    "landing-queues",
  );
}

export interface LandingQueuePlace {
  readonly holding: boolean;
  readonly position: number;
  readonly total: number;
  readonly truncated: boolean;
  readonly holder: number;
  readonly repository: string;
  readonly target?: string;
}

export function landingQueuePlaceOf(
  queues: LandingQueuesResponse | undefined,
  ticket: number,
): LandingQueuePlace | undefined {
  for (const queue of queues?.queues ?? []) {
    const order = [queue.holder, ...queue.waiting];
    const index = order.indexOf(ticket);
    if (index < 0) continue;
    return {
      holding: index === 0,
      position: index + 1,
      total: order.length,
      truncated: queues?.truncated ?? false,
      holder: queue.holder,
      repository: queue.repository,
      ...(queue.target === undefined ? {} : { target: queue.target }),
    };
  }
  return undefined;
}

export function landingQueuePlaceTone(place: LandingQueuePlace): Tone {
  return place.holding ? "finalization" : "queued";
}

export function landingQueuePlaceFigure(place: LandingQueuePlace): Copy {
  return {
    id: place.truncated ? "ticket-queue-place-cut" : "ticket-queue-place",
    args: { position: String(place.position), total: String(place.total) },
  };
}

export function landingQueuePlaceReference(place: LandingQueuePlace): Copy {
  return place.target === undefined
    ? {
        id: "ticket-queue-reference-default",
        args: { repository: place.repository },
      }
    : {
        id: "ticket-queue-reference-target",
        args: { target: place.target, repository: place.repository },
      };
}

export function landingQueuePlaceWords(place: LandingQueuePlace): Copy {
  const args = {
    position: String(place.position),
    total: String(place.total),
    holder: String(place.holder),
    reference: landingQueuePlaceReference(place),
  };
  if (place.truncated)
    return place.holding
      ? { id: "ticket-queue-holding-cut", args }
      : { id: "ticket-queue-waiting-cut", args };
  return place.holding
    ? { id: "ticket-queue-holding", args }
    : { id: "ticket-queue-waiting", args };
}
