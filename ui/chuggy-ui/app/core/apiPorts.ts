import { ApiStopped } from "./apiRequest.ts";
import type { ApiFetchPort, ApiPorts } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import type { SessionHolder } from "./sessionHolder.ts";

export const apiBearerUnrenewedReason: Copy = { id: "api-reason-unrenewed" };

export function apiBearerOver(
  holder: Pick<SessionHolder, "bearer" | "snapshot">,
): () => Promise<string | undefined> {
  return async () => {
    const signedIn = holder.snapshot().phase === "SignedIn";
    const bearer = await holder.bearer();
    if (bearer === undefined && signedIn)
      throw new ApiStopped(apiBearerUnrenewedReason);
    return bearer;
  };
}

export function apiPortsOver(
  holder: Pick<
    SessionHolder,
    "bearer" | "refresh" | "signOut" | "refuse" | "snapshot"
  >,
  fetch: ApiFetchPort,
  sleepMs: ApiPorts["sleepMs"],
): ApiPorts {
  const abandon = async (): Promise<void> => {
    await holder.signOut("Console");
    holder.refuse({ id: "session-refused" });
  };
  return {
    fetch,
    bearer: apiBearerOver(holder),
    sleepMs,
    renew: async () => {
      if (await holder.refresh()) return true;
      if (holder.snapshot().phase === "SignedIn") await abandon();
      return false;
    },
    refused: abandon,
  };
}
