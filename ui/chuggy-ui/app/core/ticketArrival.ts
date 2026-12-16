import type { TicketResponse } from "../../../../src/contract/responses.ts";

type TicketField = keyof TicketResponse;

const ticketFieldOwnReadOnly = {
  ticket: false,
  title: false,
  repository: false,
  creator: false,
  owner: false,
  revision: false,
  phase: false,
  sequence: false,
  changedAt: false,
  releasedAt: false,
  escalation: false,
  revokedDependencies: false,
  openDependencies: false,
  epics: false,
  brief: true,
  configurationRevision: true,
  configurationVersion: true,
  overrides: true,
  selection: true,
  program: true,
  dependencies: true,
  following: "Answered",
  runTotals: true,
} as const satisfies Record<TicketField, boolean | "Answered">;

const ticketFields = Object.keys(ticketFieldOwnReadOnly) as TicketField[];

const ticketOwnReadFields: Record<
  TicketArriving["carried"],
  readonly TicketField[]
> = {
  OwnRead: ticketFields.filter(
    (field) => ticketFieldOwnReadOnly[field] === true,
  ),
  ProjectRow: ticketFields.filter(
    (field) => ticketFieldOwnReadOnly[field] !== false,
  ),
};

export interface TicketArriving {
  readonly carried: "OwnRead" | "ProjectRow";
  readonly ticket: TicketResponse;
}

export type TicketArrival =
  | { readonly arrival: "Write"; readonly representation: TicketResponse }
  | { readonly arrival: "Keep" }
  | { readonly arrival: "Reread" };

function ticketArrivalFieldKept<Field extends TicketField>(
  kept: Partial<TicketResponse>,
  held: TicketResponse,
  field: Field,
): void {
  const value = held[field];
  if (value !== undefined) kept[field] = value;
}

function ticketArrivalOwnRead(
  held: TicketResponse,
  carried: TicketArriving["carried"],
): Partial<TicketResponse> {
  const kept: Partial<TicketResponse> = {};
  for (const field of ticketOwnReadFields[carried])
    ticketArrivalFieldKept(kept, held, field);
  return kept;
}

export function ticketArrival(
  held: TicketResponse | undefined,
  arriving: TicketArriving,
): TicketArrival {
  const ticket = arriving.ticket;
  if (held !== undefined && held.sequence > ticket.sequence)
    return { arrival: "Keep" };
  if (held !== undefined && held.revision === ticket.revision)
    return {
      arrival: "Write",
      representation: {
        ...ticketArrivalOwnRead(held, arriving.carried),
        ...ticket,
      },
    };
  return arriving.carried === "OwnRead"
    ? { arrival: "Write", representation: ticket }
    : { arrival: "Reread" };
}
