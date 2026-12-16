import type {
  TicketTakeOutcomeKind,
  TicketTakeRefusalCode,
} from "../contract/rosters.ts";
import type { TicketId } from "../domain/ids.ts";
import type { Authority } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export type TicketTakeKind = "Take" | "Return";

export const ticketTakeStoreRefusals = [
  "Unreleased",
  "TicketDone",
  "TicketRevoked",
  "NotTaker",
] as const satisfies readonly TicketTakeRefusalCode[];
export type TicketTakeStoreRefusal = (typeof ticketTakeStoreRefusals)[number];

export type TicketTakeStored =
  | { readonly stored: "MissingTicket" }
  | { readonly stored: "Refused"; readonly reason: TicketTakeStoreRefusal }
  | {
      readonly stored: TicketTakeOutcomeKind;
      readonly owner?: string;
    };

export interface TicketTakeStore {
  write(
    partition: Partition,
    ticket: TicketId,
    kind: TicketTakeKind,
    authority: Authority,
  ): Promise<TicketTakeStored>;
}

export type TicketTakeWritten =
  | { readonly result: "NotFound" }
  | { readonly result: "Forbidden" }
  | { readonly result: "Refused"; readonly reason: TicketTakeRefusalCode }
  | {
      readonly result: "Written";
      readonly outcome: TicketTakeOutcomeKind;
      readonly owner?: string;
    };

export interface TicketTakes {
  write(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
    kind: TicketTakeKind,
  ): Promise<TicketTakeWritten>;
}

async function ticketTakesWrite(
  access: ProjectAccess,
  store: TicketTakeStore,
  request: {
    readonly principal: Principal;
    readonly partition: Partition;
    readonly ticket: TicketId;
    readonly kind: TicketTakeKind;
  },
): Promise<TicketTakeWritten> {
  const { principal, partition, ticket, kind } = request;
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  const authority = await access.authorize(principal, partition, "Mutate");
  if (authority === undefined) return { result: "Forbidden" };
  const stored = await store.write(partition, ticket, kind, authority);
  switch (stored.stored) {
    case "MissingTicket":
      return { result: "NotFound" };
    case "Refused":
      return { result: "Refused", reason: stored.reason };
    case "Taken":
    case "Returned":
    case "AlreadyOwner":
      return {
        result: "Written",
        outcome: stored.stored,
        ...(stored.owner === undefined ? {} : { owner: stored.owner }),
      };
  }
}

export function ticketTakes(
  access: ProjectAccess,
  store: TicketTakeStore,
): TicketTakes {
  return {
    write: (principal, partition, ticket, kind) =>
      ticketTakesWrite(access, store, {
        principal,
        partition,
        ticket,
        kind,
      }),
  };
}
