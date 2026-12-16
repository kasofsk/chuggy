import type { ForgeAuthorizationClientResponse } from "../../../../src/contract/responses.ts";
import { forgeAuthorizeBegin } from "../core/forgeAuthorization.ts";
import type { ForgePress } from "../core/forgePress.ts";
import { currentOrigin, digest, drawBytes, transientStore } from "./ports.ts";

export async function forgeAuthorizeRedirect(
  client: ForgeAuthorizationClientResponse,
  press: ForgePress,
  leave: (url: string) => void,
): Promise<void> {
  leave(
    await forgeAuthorizeBegin(
      { drawBytes, digest, transient: transientStore },
      client,
      currentOrigin(),
      press,
    ),
  );
}
