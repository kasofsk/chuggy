import type { threadMessageSchema } from "../../../../src/contract/requests.ts";
import type { z } from "zod";

import type { ApiPorts } from "./apiRequest.ts";
import { apiSendThreadMessageAt } from "./threadHome.ts";
import type { ThreadHome } from "./threadHome.ts";
import { threadSendFrom } from "./threads.ts";
import type { ThreadSend } from "./threads.ts";

export async function threadMessageSent(
  ports: ApiPorts,
  home: ThreadHome,
  session: string,
  message: z.infer<typeof threadMessageSchema>,
): Promise<ThreadSend> {
  return threadSendFrom(
    await apiSendThreadMessageAt(ports, home, session, message),
  );
}
