import type {
  ForgeAuthorizationClientResponse,
  ForgeAuthorizationResponse,
} from "../../../../src/contract/responses.ts";
import { forgeApps } from "../../../../src/contract/rosters.ts";
import type { ForgeAppName } from "../../../../src/contract/rosters.ts";

import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import { base64urlFromBytes } from "./base64url.ts";
import { forgePressOf } from "./forgePress.ts";
import type { ForgePress } from "./forgePress.ts";
import type { ForgeReturnStatus, ForgeReturnWord } from "./forgeReturn.ts";
import {
  pkceChallengeFromVerifier,
  pkceChallengeMethod,
  pkceVerifierBytesCount,
  pkceVerifierFromBytes,
} from "./pkce.ts";
import type { PkceDigestPort } from "./pkce.ts";
import type { KeyValuePort } from "./sessionHolder.ts";

export const forgeAuthorizeTransactionKey = "chuggy.forgeAuthorization";

export const forgeCallbackRoutePath = "/forge/github/callback";

export interface ForgeAuthorizeTransaction extends ForgePress {
  readonly state: string;
  readonly verifier: string;
}

export interface ForgeAuthorizePorts {
  readonly drawBytes: (count: number) => Uint8Array;
  readonly digest: PkceDigestPort;
  readonly transient: KeyValuePort;
}

export function forgeCallbackRedirectUri(origin: string): string {
  return `${origin}${forgeCallbackRoutePath}`;
}

export async function forgeAuthorizeBegin(
  ports: ForgeAuthorizePorts,
  client: ForgeAuthorizationClientResponse,
  origin: string,
  press: ForgePress,
): Promise<string> {
  const verifier = pkceVerifierFromBytes(
    ports.drawBytes(pkceVerifierBytesCount),
  );
  const state = base64urlFromBytes(ports.drawBytes(pkceVerifierBytesCount));
  const challenge = await pkceChallengeFromVerifier(ports.digest, verifier);
  const transaction: ForgeAuthorizeTransaction = { ...press, state, verifier };
  ports.transient.write(
    forgeAuthorizeTransactionKey,
    JSON.stringify(transaction),
  );
  const url = new URL(client.authorizeUrl);
  url.searchParams.set("client_id", client.clientId);
  url.searchParams.set("redirect_uri", forgeCallbackRedirectUri(origin));
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", pkceChallengeMethod);
  return url.toString();
}

export function forgeAuthorizeTake(
  store: KeyValuePort,
): ForgeAuthorizeTransaction | undefined {
  const stored = store.read(forgeAuthorizeTransactionKey);
  store.remove(forgeAuthorizeTransactionKey);
  if (stored === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const fields = parsed as Record<string, unknown>;
    const { state, verifier } = fields;
    if (typeof state !== "string" || typeof verifier !== "string")
      return undefined;
    const press = forgePressOf(fields);
    return press === undefined ? undefined : { ...press, state, verifier };
  } catch {
    return undefined;
  }
}

export interface ForgeCallbackQuery {
  readonly code: string | undefined;
  readonly state: string | undefined;
  readonly error: string | undefined;
}

function forgeCallbackText(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function forgeCallbackQueryOf(
  search: Readonly<Record<string, unknown>>,
): ForgeCallbackQuery {
  return {
    code: forgeCallbackText(search["code"]),
    state: forgeCallbackText(search["state"]),
    error: forgeCallbackText(search["error"]),
  };
}

export type ForgeCallbackDecision =
  | {
      readonly decision: "Redeem";
      readonly transaction: ForgeAuthorizeTransaction;
      readonly code: string;
    }
  | {
      readonly decision: "Declined";
      readonly transaction: ForgeAuthorizeTransaction;
    }
  | { readonly decision: "Unexpected" };

export function forgeCallbackDecision(
  query: ForgeCallbackQuery,
  taken: ForgeAuthorizeTransaction | undefined,
): ForgeCallbackDecision {
  if (taken === undefined) return { decision: "Unexpected" };
  if (query.state === undefined || query.state !== taken.state)
    return { decision: "Unexpected" };
  if (query.error !== undefined)
    return { decision: "Declined", transaction: taken };
  if (query.code === undefined) return { decision: "Unexpected" };
  return { decision: "Redeem", transaction: taken, code: query.code };
}

export const forgeAuthorizationDeclined: ForgeReturnWord = {
  standing: "Unfinished",
  status: "Declined",
};

function forgeAuthorizationWordFailed(
  status: ForgeReturnStatus,
): ForgeReturnWord {
  return { standing: "Failed", status };
}

function forgeAuthorizationUninstalled(
  answered: ForgeAuthorizationResponse,
): boolean {
  return answered.accounts.every((account) => account.proof === "NotOwner");
}

function forgeAuthorizationWordAnswered(
  answered: ForgeAuthorizationResponse,
): ForgeReturnWord | undefined {
  const uninstalled = forgeAuthorizationUninstalled(answered);
  const standing = uninstalled ? "Uninstalled" : "Unfinished";
  if (answered.truncated) return { standing, status: "Partial" };
  if (uninstalled) return { standing, status: "NotInstalled" };
  if (answered.accounts.some((account) => account.proof === "Unavailable"))
    return { standing, status: "Unavailable" };
  return undefined;
}

export function forgeAuthorizationWord(
  result: ApiResult<ForgeAuthorizationResponse>,
): ForgeReturnWord | undefined {
  if (result.outcome === "Ok")
    return forgeAuthorizationWordAnswered(result.value);
  return forgeAuthorizationRefusal(result);
}

export function forgeAuthorizationRefusal(
  failure: ApiFailure,
): ForgeReturnWord {
  switch (failure.outcome) {
    case "Rejected":
      return forgeAuthorizationWordFailed("Refused");
    case "Absent":
      return forgeAuthorizationWordFailed("NotFound");
    case "Retryable":
      return forgeAuthorizationWordFailed("Unavailable");
    case "Conflict":
      return forgeAuthorizationWordFailed("Conflict");
    case "Unauthenticated":
      return forgeAuthorizationWordFailed("SignedOut");
    case "Fault":
      return forgeAuthorizationWordFailed(
        failure.code === "AuthorizationSpent" ? "Spent" : "Failed",
      );
    case "Unreachable":
      return forgeAuthorizationWordFailed("Unreachable");
    case "Unreadable":
      return forgeAuthorizationWordFailed("Unreadable");
  }
}

function forgeAuthorizationLacking(
  answered: ForgeAuthorizationResponse,
): ForgeAppName | undefined {
  if (forgeAuthorizationUninstalled(answered))
    return answered.truncated ? undefined : "portal";
  return forgeApps.find((app) =>
    answered.accounts.some((account) =>
      account.apps.some((held) => held.app === app && held.claim === "Missing"),
    ),
  );
}

export function forgeAuthorizationWorkerless(
  answered: ForgeAuthorizationResponse,
): string | undefined {
  const lacking = answered.accounts.filter((account) =>
    account.apps.some(
      (held) => held.app === "worker" && held.claim === "Missing",
    ),
  );
  return lacking.length === 1 ? lacking[0]?.account : undefined;
}

export function forgeAuthorizationInstall(
  result: ApiResult<ForgeAuthorizationResponse>,
  installs: readonly ForgeAppName[],
): ForgeAppName | undefined {
  if (result.outcome !== "Ok") return undefined;
  const app = forgeAuthorizationLacking(result.value);
  return app === undefined || installs.includes(app) ? undefined : app;
}
