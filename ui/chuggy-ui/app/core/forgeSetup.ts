import type { Copy } from "./copy.ts";
import type { ForgeInstallTransaction } from "./forgeInstallation.ts";
import type { ForgePress } from "./forgePress.ts";
import type { ForgeReturnWord } from "./forgeReturn.ts";

export const forgeSetupActions = ["install", "update", "request"] as const;

export type ForgeSetupAction = (typeof forgeSetupActions)[number];

export interface ForgeSetupQuery {
  readonly action: ForgeSetupAction | undefined;
  readonly state: string | undefined;
}

function forgeSetupActionOf(value: unknown): ForgeSetupAction | undefined {
  return forgeSetupActions.find((known) => known === value);
}

function forgeSetupText(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function forgeSetupQueryOf(
  search: Readonly<Record<string, unknown>>,
): ForgeSetupQuery {
  return {
    action: forgeSetupActionOf(search["setup_action"]),
    state: forgeSetupText(search["state"]),
  };
}

export type ForgeSetupDecision =
  | {
      readonly decision: "Authorize";
      readonly transaction: ForgeInstallTransaction;
    }
  | {
      readonly decision: "Requested";
      readonly transaction: ForgeInstallTransaction;
    }
  | { readonly decision: "Updated"; readonly press: ForgePress | undefined }
  | { readonly decision: "Unexpected" };

export const forgeSetupUnexpected: Copy = {
  id: "repositories-setup-unexpected",
};

export const forgeSetupUpdated: Copy = { id: "repositories-setup-updated" };

export const forgeSetupRequested: ForgeReturnWord = {
  standing: "Unfinished",
  status: "Requested",
};

function forgeSetupPress(taken: ForgeInstallTransaction): ForgePress {
  return {
    tenant: taken.tenant,
    returnPath: taken.returnPath,
    installs: taken.installs,
  };
}

export function forgeSetupDecision(
  query: ForgeSetupQuery,
  taken: ForgeInstallTransaction | undefined,
): ForgeSetupDecision {
  const matched = taken !== undefined && query.state === taken.state;
  if (!matched)
    return query.action === "update"
      ? {
          decision: "Updated",
          press: taken === undefined ? undefined : forgeSetupPress(taken),
        }
      : { decision: "Unexpected" };
  if (query.action === "request")
    return { decision: "Requested", transaction: taken };
  return { decision: "Authorize", transaction: taken };
}

export const forgeSetupRoutePath = "/forge/github/setup";
