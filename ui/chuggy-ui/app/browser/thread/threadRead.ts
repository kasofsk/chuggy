import { useState } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  ChatAbilitiesResponse,
  ChatThreadsResponse,
  ThreadResponse,
} from "../../../../../src/contract/responses.ts";
import type { PanelState } from "../../core/freshness.ts";
import { threadQuery } from "../../core/sessionQueries.ts";
import {
  chatAbilitiesQuery,
  memberChatThreadQuery,
  memberChatThreadsQuery,
} from "../../core/tenantQueries.ts";
import { threadWriting } from "../../core/threads.ts";
import { usePanelState } from "../api.ts";

export function useThread(
  partition: PartitionIdentity,
  session: string,
): PanelState<ThreadResponse> {
  return usePanelState(threadQuery(partition, session));
}

export function useMemberThread(
  tenant: string,
  session: string,
): PanelState<ThreadResponse> {
  const [writing, setWriting] = useState(false);
  const state = usePanelState(memberChatThreadQuery(tenant, session, writing));
  const now = state.state === "Ready" && threadWriting(state.value);
  if (now !== writing) setWriting(now);
  return state;
}

export function useChatAbilities(
  tenant: string,
): PanelState<ChatAbilitiesResponse> {
  return usePanelState(chatAbilitiesQuery(tenant));
}

export function useMemberChatThreads(
  tenant: string,
): PanelState<ChatThreadsResponse> {
  return usePanelState(memberChatThreadsQuery(tenant));
}
