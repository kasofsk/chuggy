import type { TicketNativeActionsResponse } from "../../../../src/contract/responses.ts";
import type { TicketResponse } from "../../../../src/contract/responses.ts";

import type { PanelState } from "./freshness.ts";
import {
  nativeActionAnswerApproval,
  nativeActionsAnswers,
} from "./nativeActionAnswers.ts";
import { projectAbilityRefused } from "./projectAbilities.ts";
import type { ProjectAbilities } from "./projectAbilities.ts";
import { actionsFor, ticketRevisable } from "./ticketActions.ts";
import type { TicketAction } from "./ticketActions.ts";
import type { WorkRunner, WorkRunnerOwner } from "./workRunner.ts";

export type TicketOffers =
  | {
      readonly offers: "Actions";
      readonly actions: readonly TicketAction[];
      readonly editable: boolean;
    }
  | { readonly offers: "Unread" };

export function ticketOffers(
  openState: PanelState<TicketNativeActionsResponse>,
  ticket: TicketResponse,
  dispatch: TicketAction | undefined,
): TicketOffers {
  switch (openState.state) {
    case "Pending":
    case "Absent":
    case "Failed":
      return { offers: "Unread" };
    case "Ready": {
      const open = openState.value.actions;
      const editable = ticketRevisable(ticket.phase);
      if (open.length > 0)
        return {
          offers: "Actions",
          actions: nativeActionsAnswers(open),
          editable,
        };
      return {
        offers: "Actions",
        editable,
        actions: [
          ...(dispatch === undefined ? [] : [dispatch]),
          ...actionsFor(ticket),
        ],
      };
    }
  }
}

export function ticketOffersAllowed(
  offers: TicketOffers,
  abilities: ProjectAbilities,
): TicketOffers {
  if (offers.offers === "Unread") return offers;
  const mutates = !projectAbilityRefused(abilities, "mutate");
  const dispatches = !projectAbilityRefused(abilities, "dispatch");
  return {
    offers: "Actions",
    editable: offers.editable && mutates,
    actions: offers.actions.filter((action) =>
      action.action === "Dispatch"
        ? dispatches
        : nativeActionAnswerApproval(action.action) || mutates,
    ),
  };
}

export interface TicketOffersStartable {
  readonly offers: TicketOffers;
  readonly noRunner: boolean;
}

export function ticketOffersStartable(
  offers: TicketOffers,
  runner: WorkRunner,
): TicketOffersStartable {
  if (
    runner !== "NoRunner" ||
    offers.offers === "Unread" ||
    !offers.actions.some((action) => action.action === "Dispatch")
  )
    return { offers, noRunner: false };
  return {
    offers: {
      ...offers,
      actions: offers.actions.filter((action) => action.action !== "Dispatch"),
    },
    noRunner: true,
  };
}

export function ticketTaker(
  ticket: Pick<TicketResponse, "creator" | "owner">,
): string | undefined {
  return ticket.owner === ticket.creator ? undefined : ticket.owner;
}

export function ticketRunnerOwner(
  owner: string | undefined,
  abilities: ProjectAbilities,
): WorkRunnerOwner {
  const reader = abilities?.principal;
  return reader !== undefined && owner === reader ? "Reader" : "Unknown";
}

export type TicketTakeOffer = "Take" | "Return" | "None";

export function ticketTakeOffer(
  ticket: Pick<TicketResponse, "phase" | "creator" | "owner">,
  abilities: ProjectAbilities,
): TicketTakeOffer {
  const reader = abilities?.principal;
  if (
    reader === undefined ||
    projectAbilityRefused(abilities, "mutate") ||
    ticket.phase === "Done" ||
    ticket.phase === "Revoked"
  )
    return "None";
  if (ticketTaker(ticket) === reader) return "Return";
  return ticket.owner === reader ? "None" : "Take";
}
