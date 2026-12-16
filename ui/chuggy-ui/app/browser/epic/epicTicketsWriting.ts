import { useQueryClient } from "@tanstack/react-query";

import type { EpicWriteRequest } from "../../../../../src/contract/epics.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { epicsInvalidated } from "../../core/epics.ts";
import { epicTicketsWrite } from "../../core/epicTickets.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";

export function useEpicTicketsWriting(partition: PartitionIdentity) {
  const client = useQueryClient();
  const writing = useConsoleWrite(epicTicketsWrite(partition), {
    drawn: true,
  });
  const send = (request: EpicWriteRequest, onSent?: () => void): void => {
    writing.mutate(request, {
      onSuccess: () => onSent?.(),
      onError: (refused) => {
        const failure = refused.failure;
        if (failure?.outcome === "Conflict" && failure.code === "StaleRevision")
          void epicsInvalidated(client, partition);
      },
    });
  };
  return { writing, send };
}

export type EpicTicketsWriting = ReturnType<typeof useEpicTicketsWriting>;
