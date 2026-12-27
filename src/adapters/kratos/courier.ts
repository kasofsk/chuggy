import { z } from "zod";

import type { AccessCourier } from "../../interpreter/accessCodeLimit.ts";
import {
  AccessDirectoryUnavailable,
  type AccessDirectorySettings,
} from "../../interpreter/accessDirectory.ts";
import { kratosAdminUrl, kratosAsked, kratosRead } from "./adminRequest.ts";

const kratosMessagesPath = "admin/courier/messages";

const kratosMessageSchema = z.object({
  recipient: z.string(),
  created_at: z.iso.datetime({ offset: true }),
});

export function kratosAccessCourier(
  settings: AccessDirectorySettings,
  fetcher: typeof fetch = fetch,
): AccessCourier {
  return {
    messagesMadeAtMs: async (address, messagesMax) => {
      const messages = kratosRead(
        await kratosAsked(
          settings,
          fetcher,
          kratosAdminUrl(settings, kratosMessagesPath, [
            ["recipient", address],
            ["page_size", String(messagesMax)],
          ]),
        ),
        200,
        z.array(kratosMessageSchema).max(messagesMax),
        "a page of messages",
      );
      if (messages.some(({ recipient }) => recipient !== address))
        throw new AccessDirectoryUnavailable(
          "a page of messages answered another recipient's",
        );
      return messages.map((message) => Date.parse(message.created_at));
    },
  };
}
