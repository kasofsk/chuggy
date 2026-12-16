import { randomUUID } from "node:crypto";

import { asSessionId } from "../../interpreter/agentSession.ts";
import type { ThreadSessionMint } from "../../interpreter/threadRead.ts";

export const threadSessionPrefix = "thread-";

export function threadSessionMint(): ThreadSessionMint {
  return {
    session: () => asSessionId(`${threadSessionPrefix}${randomUUID()}`),
  };
}
