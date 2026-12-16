import {
  sessionRefreshFailuresMax,
  sessionRefreshSecondsBefore,
} from "./authorization.ts";
import type { IssuedTokens } from "./authorization.ts";

export interface SessionHeld {
  readonly accessToken: string;
  readonly refreshToken: string | undefined;
  readonly expiresAtMs: number;
  readonly refreshFailures: number;
}

export type SessionState =
  | { readonly state: "SignedOut" }
  | { readonly state: "Held"; readonly held: SessionHeld };

export const sessionSignedOut: SessionState = { state: "SignedOut" };

export function sessionFromTokens(
  nowMs: number,
  tokens: IssuedTokens,
  heldRefreshToken?: string,
): SessionState {
  return {
    state: "Held",
    held: {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? heldRefreshToken,
      expiresAtMs: nowMs + tokens.expiresInSeconds * 1_000,
      refreshFailures: 0,
    },
  };
}

export function sessionFromRefreshToken(refreshToken: string): SessionState {
  return {
    state: "Held",
    held: {
      accessToken: "",
      refreshToken,
      expiresAtMs: 0,
      refreshFailures: 0,
    },
  };
}

export function sessionWithRefreshToken(
  held: SessionHeld,
  refreshToken: string,
): SessionState {
  return { state: "Held", held: { ...held, refreshToken } };
}

export function sessionRefreshDueAtMs(held: SessionHeld): number {
  return held.expiresAtMs - sessionRefreshSecondsBefore * 1_000;
}

export function sessionNeedsRefresh(nowMs: number, held: SessionHeld): boolean {
  return nowMs >= sessionRefreshDueAtMs(held);
}

export function sessionCanRefresh(held: SessionHeld): boolean {
  return (
    held.refreshToken !== undefined &&
    held.refreshFailures < sessionRefreshFailuresMax
  );
}

export function sessionAfterRefreshFailure(held: SessionHeld): SessionState {
  const failed = { ...held, refreshFailures: held.refreshFailures + 1 };
  return sessionCanRefresh(failed)
    ? { state: "Held", held: failed }
    : sessionSignedOut;
}

export function sessionUsableAccessToken(
  nowMs: number,
  state: SessionState,
): string | undefined {
  if (state.state === "SignedOut") return undefined;
  if (state.held.accessToken === "") return undefined;
  return sessionNeedsRefresh(nowMs, state.held)
    ? undefined
    : state.held.accessToken;
}
