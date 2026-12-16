import { createContext, useContext, useLayoutEffect } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  ConfigurationResponse,
  DraftResponse,
  DispatchViewResponse,
  ExecutionsResponse,
  LandingQueuesResponse,
  TicketNativeActionsResponse,
  TicketResponse,
} from "../../../../../src/contract/responses.ts";
import type { PanelState } from "../../core/freshness.ts";
import type { TicketDeliveryState } from "../../core/ticketDelivery.ts";
import type {
  TicketLandingsState,
  TicketLandingStacks,
} from "../../core/ticketLandings.ts";
import type { TicketPageFacts } from "../../core/ticketPageFacts.ts";
import type { TicketSlot as Slot } from "../../core/ticketSituation.ts";

export interface TicketReads {
  readonly ticketState: PanelState<TicketResponse>;
  readonly configurationState: PanelState<ConfigurationResponse>;
  readonly draftState: PanelState<DraftResponse>;
  readonly openState: PanelState<TicketNativeActionsResponse>;
  readonly dispatchState: PanelState<DispatchViewResponse>;
  readonly pageState: PanelState<ExecutionsResponse>;
  readonly deliveryState: TicketDeliveryState;
  readonly landingsState: TicketLandingsState;
  readonly landingStacks: TicketLandingStacks;
  readonly queues: LandingQueuesResponse | undefined;
}

export interface TicketPageHeld {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly reads: TicketReads;
  readonly facts: TicketPageFacts;
  readonly nowMs: number;
  readonly slot: Slot;
  readonly overrides: ReactNode;
  readonly approvals: ReactNode;
  readonly draft: DraftResponse | undefined;
}

const TicketPageContext = createContext<TicketPageHeld | undefined>(undefined);

export const TicketPageHeldProvider = TicketPageContext.Provider;

export function useTicketPageHeld(): TicketPageHeld {
  const held = useContext(TicketPageContext);
  if (held === undefined)
    throw new Error("a ticket tab is drawn only under the ticket page");
  return held;
}

const TicketRunsWithinContext = createContext<(within: boolean) => void>(
  () => undefined,
);

export const TicketRunsWithinProvider = TicketRunsWithinContext.Provider;

export function useTicketRunsWithin(): void {
  const mark = useContext(TicketRunsWithinContext);
  useLayoutEffect(() => {
    mark(true);
    return () => {
      mark(false);
    };
  }, [mark]);
}
