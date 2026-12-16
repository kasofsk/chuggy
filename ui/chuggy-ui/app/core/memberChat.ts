import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  ChatAbilitiesResponse,
  ChatHostResponse,
  ChatThreadEntryResponse,
  ThreadEntryResponse,
} from "../../../../src/contract/responses.ts";
import type { SessionRunnerStanding } from "../../../../src/contract/rosters.ts";

import type { Copy } from "./copy.ts";
import type { PanelState } from "./freshness.ts";
import type { ThreadDoor } from "./threads.ts";

export const memberChatRoutes = {
  chat: "/tenants/$tenant/chat",
  thread: "/tenants/$tenant/chat/$session",
} as const;

export const memberChatWithheld: Copy = { id: "chat-withheld" };

export const memberChatThreadPolledMs = 2_000;

export function memberChatOpens(
  abilities: ChatAbilitiesResponse | undefined,
): boolean {
  return abilities?.openUnscopedChat ?? false;
}

function memberChatRunner(
  host: PanelState<ChatHostResponse>,
): SessionRunnerStanding | undefined {
  switch (host.state) {
    case "Ready":
      return host.value.live ? "Live" : "Offline";
    case "Absent":
      return "Unregistered";
    case "Pending":
    case "Failed":
      return undefined;
  }
}

export function memberChatDoor(
  host: PanelState<ChatHostResponse>,
  reads: number,
): ThreadDoor {
  return {
    route: "Pool",
    granted: undefined,
    runner: memberChatRunner(host),
    reads,
  };
}

export interface MemberChatProjectThread {
  readonly partition: PartitionIdentity;
  readonly thread: ThreadEntryResponse;
}

export interface MemberChatThreadsParted {
  readonly own: readonly ThreadEntryResponse[];
  readonly projects: readonly MemberChatProjectThread[];
}

export function memberChatThreadsParted(
  tenant: string,
  threads: readonly ChatThreadEntryResponse[],
): MemberChatThreadsParted {
  const own: ThreadEntryResponse[] = [];
  const projects: MemberChatProjectThread[] = [];
  for (const { scope, project, ...thread } of threads) {
    if (scope === "Member") own.push(thread);
    else if (project !== undefined)
      projects.push({ partition: { tenant, project }, thread });
  }
  return { own, projects };
}
