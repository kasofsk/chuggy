import type { TicketActionReachResponse } from "../../../../src/contract/actionReach.ts";
import type { PanelState } from "./freshness.ts";
import { commitLabel } from "./labels.ts";
import type { Label } from "./labels.ts";
import type { ActionReach } from "./tones.ts";

type TicketDeliveryAction = TicketActionReachResponse["actions"][number];

export const ticketDeliveryPolledMs = 30_000;

export function ticketDeliveryResource(ticket: number): string {
  return `${String(ticket)}/action-reach`;
}

export interface TicketDeliveryLink {
  readonly href: string;
  readonly host: string;
}

export interface TicketDeliveryLine {
  readonly action: string;
  readonly name: string;
  readonly reach: ActionReach;
  readonly commit: Label | undefined;
  readonly detail: string | undefined;
  readonly link: TicketDeliveryLink | undefined;
}

export type TicketDeliveryState = PanelState<readonly TicketDeliveryLine[]>;

function ticketDeliveryLink(
  link: string | undefined,
): TicketDeliveryLink | undefined {
  return link === undefined
    ? undefined
    : { href: link, host: new URL(link).host };
}

function ticketDeliveryLine(action: TicketDeliveryAction): TicketDeliveryLine {
  const observation = action.observation;
  return {
    action: action.action,
    name: action.name,
    reach: action.reach,
    commit: observation === null ? undefined : commitLabel(observation.commit),
    detail: action.reach === "Failed" ? action.observation.detail : undefined,
    link: ticketDeliveryLink(observation?.link),
  };
}

export function ticketDeliveryLines(
  reach: TicketActionReachResponse,
): readonly TicketDeliveryLine[] {
  return reach.actions.map(ticketDeliveryLine);
}

export function ticketDeliveryRead(
  state: PanelState<TicketActionReachResponse>,
): TicketDeliveryState {
  return state.state === "Ready"
    ? { ...state, value: ticketDeliveryLines(state.value) }
    : state;
}

export function ticketDeliveryDrawn(state: TicketDeliveryState): boolean {
  switch (state.state) {
    case "Pending":
      return false;
    case "Absent":
    case "Failed":
      return true;
    case "Ready":
      return state.value.length > 0;
  }
}
