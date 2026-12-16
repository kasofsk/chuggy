import { useMemo } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { conversationMentionItem } from "../../core/conversationMention.ts";
import type { ConversationMentionItem } from "../../core/conversationMention.ts";
import { ticketListAskDefault } from "../../core/projectTableFilters.ts";
import { ticketRowsQuery } from "../../core/ticketQueries.ts";
import { usePanelState } from "../api.ts";

export function useConversationMentions(
  partition: PartitionIdentity,
): readonly ConversationMentionItem[] {
  const state = usePanelState(ticketRowsQuery(partition, ticketListAskDefault));
  const text = useCopyText();
  return useMemo(
    () =>
      state.state === "Ready"
        ? state.value.tickets.map((ticket) =>
            conversationMentionItem(ticket, text),
          )
        : [],
    [state, text],
  );
}
