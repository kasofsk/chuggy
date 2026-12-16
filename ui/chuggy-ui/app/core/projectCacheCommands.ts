import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  ProjectChangeEvent,
  ProjectChangeKind,
  ProjectStreamEvent,
} from "../../../../src/contract/events.ts";
import type { TicketResponse } from "../../../../src/contract/responses.ts";

import { projectPartitionKey, projectResourceKey } from "./projectQueryKeys.ts";
import type { ProjectQueryKey } from "./projectQueryKeys.ts";
import { ticketArrival } from "./ticketArrival.ts";

export type ProjectRepresentation = unknown;

export type ProjectResourceArrival =
  | { readonly arrival: "Write"; readonly representation: unknown }
  | { readonly arrival: "Keep" }
  | { readonly arrival: "Reread" };

export type ProjectCacheCommand =
  | {
      readonly command: "WriteResource";
      readonly key: ProjectQueryKey;
      readonly representation: unknown;
    }
  | {
      readonly command: "ReviseResource";
      readonly key: ProjectQueryKey;
      readonly revise: (held: unknown) => ProjectResourceArrival;
    }
  | { readonly command: "RereadResource"; readonly key: ProjectQueryKey }
  | {
      readonly command: "FoldLists";
      readonly kind: ProjectChangeKind;
      readonly resource: string;
      readonly representation: ProjectRepresentation;
    }
  | { readonly command: "InvalidatePartition"; readonly key: ProjectQueryKey };

function projectCacheInvalidation(
  partition: PartitionIdentity,
): readonly ProjectCacheCommand[] {
  return [
    { command: "InvalidatePartition", key: projectPartitionKey(partition) },
  ];
}

function projectCacheResource(
  key: ProjectQueryKey,
  event: ProjectChangeEvent,
): ProjectCacheCommand {
  if (event.event === "Ticket" && event.data.representation !== null) {
    const ticket = event.data.representation;
    return {
      command: "ReviseResource",
      key,
      revise: (held) =>
        ticketArrival(held as TicketResponse | undefined, {
          carried: "OwnRead",
          ticket,
        }),
    };
  }
  const representation: unknown = event.data.representation;
  return representation === null || event.event === "Execution"
    ? { command: "RereadResource", key }
    : { command: "WriteResource", key, representation };
}

export function projectCacheCommands(
  partition: PartitionIdentity,
  event: ProjectStreamEvent,
): readonly ProjectCacheCommand[] {
  if (event.event === "reset") return projectCacheInvalidation(partition);
  if (event.event === "ready" || event.event === "source") return [];
  if (event.event === "Project") return projectCacheInvalidation(partition);
  const kind: ProjectChangeKind = event.event;
  const resource = event.data.resource;
  const representation: unknown = event.data.representation;
  const key = projectResourceKey(partition, kind, resource);
  const fold = {
    command: "FoldLists",
    kind,
    resource,
    representation,
  } as const;
  return [projectCacheResource(key, event), fold];
}
