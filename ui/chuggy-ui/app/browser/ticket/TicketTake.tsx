import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { TicketTakeResponse } from "../../../../../src/contract/responses.ts";
import { apiReturnTicket, apiTakeTicket } from "../../core/apiRoutes.ts";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import { failureWords } from "../../core/failureWords.ts";
import { projectPartitionKey } from "../../core/projectQueryKeys.ts";
import type { TicketTakeOffer } from "../../core/ticketOffers.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { ConsoleWriteRefusedWords, useConsoleWrite } from "../consoleWrite.tsx";
import type { MoreMenuItem } from "../ui/MoreMenu.tsx";
import { Notice } from "../ui/Notice.tsx";

type TicketTakeKind = Exclude<TicketTakeOffer, "None">;

function ticketTakeWrite(
  partition: PartitionIdentity,
  ticket: number,
): ConsoleWrite<TicketTakeKind, TicketTakeResponse> {
  return {
    mutationKey: consoleWriteKey(
      "ticket-take",
      partition.tenant,
      partition.project,
      ticket,
    ),
    write: (ports, kind) =>
      kind === "Take"
        ? apiTakeTicket(ports, partition, ticket)
        : apiReturnTicket(ports, partition, ticket),
    refusal: (failure) => failureWords(failure).word,
    landed: (client) =>
      client.invalidateQueries({
        queryKey: [...projectPartitionKey(partition), "Ticket"],
      }),
  };
}

export function useTicketTake(
  partition: PartitionIdentity,
  ticket: number,
  offer: TicketTakeOffer,
): { readonly item: MoreMenuItem | undefined; readonly refused: ReactNode } {
  const text = useCopyText();
  const taking = useConsoleWrite(ticketTakeWrite(partition, ticket), {
    drawn: true,
  });
  return {
    item:
      offer === "None"
        ? undefined
        : {
            kind: "action",
            label: text({
              id: offer === "Take" ? "ticket-take" : "ticket-return",
            }),
            disabled: taking.isPending,
            onSelect: () => {
              taking.mutate(offer);
            },
          },
    refused:
      taking.error === null ? null : (
        <Notice tone="danger" inline role="status">
          <ConsoleWriteRefusedWords refused={taking.error} />
        </Notice>
      ),
  };
}
