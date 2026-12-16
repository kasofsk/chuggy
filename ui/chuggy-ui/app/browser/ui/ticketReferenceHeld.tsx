import { createContext, useContext } from "react";
import type { ReactNode } from "react";

import type { TicketPhase } from "../../../../../src/contract/rosters.ts";

export interface TicketReferenceFacts {
  readonly title: string | undefined;
  readonly phase: TicketPhase;
}

export interface TicketReferenceHeld {
  readonly factsOf: (ticket: number) => TicketReferenceFacts | undefined;
  readonly hrefOf: (ticket: number) => string;
  readonly open: (ticket: number) => void;
}

const ticketReferenceContext = createContext<TicketReferenceHeld | undefined>(
  undefined,
);

export function TicketReferenceProvider(props: {
  readonly held: TicketReferenceHeld;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <ticketReferenceContext.Provider value={props.held}>
      {props.children}
    </ticketReferenceContext.Provider>
  );
}

export function useTicketReferenceHeld(): TicketReferenceHeld | undefined {
  return useContext(ticketReferenceContext);
}
