import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { ticketListAskDefault } from "../../core/projectTableFilters.ts";
import { ticketRowsQuery } from "../../core/ticketQueries.ts";
import { usePanelState } from "../api.ts";
import { TicketReferenceProvider } from "../ui/ticketReferenceHeld.tsx";
import type { TicketReferenceFacts } from "../ui/ticketReferenceHeld.tsx";

export function TicketReferenceWiring(props: {
  readonly partition: PartitionIdentity;
  readonly children: ReactNode;
}): ReactNode {
  const partition = props.partition;
  const navigate = useNavigate();
  const state = usePanelState(ticketRowsQuery(partition, ticketListAskDefault));
  const known = useMemo(() => {
    const byNumber = new Map<number, TicketReferenceFacts>();
    if (state.state === "Ready")
      for (const row of state.value.tickets)
        byNumber.set(row.ticket, { title: row.title, phase: row.phase });
    return byNumber;
  }, [state]);
  const held = useMemo(
    () => ({
      factsOf: (ticket: number) => known.get(ticket),
      hrefOf: (ticket: number) =>
        `/${partition.tenant}/${partition.project}/tickets/${String(ticket)}`,
      open: (ticket: number) => {
        void navigate({
          to: "/$tenant/$project/tickets/$ticket",
          params: {
            tenant: partition.tenant,
            project: partition.project,
            ticket: String(ticket),
          },
        });
      },
    }),
    [known, navigate, partition.tenant, partition.project],
  );
  return (
    <TicketReferenceProvider held={held}>
      {props.children}
    </TicketReferenceProvider>
  );
}
