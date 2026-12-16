import { assertNever } from "../domain/assertNever.ts";
import type {
  ForgeAccount,
  ForgeAccountId,
  ForgeInstallationId,
} from "./forgeInstallation.ts";

export interface ForgeAuthorizationGrant {
  readonly code: string;
  readonly redirectUri: string;
  readonly codeVerifier: string;
}

export interface ForgeUser {
  readonly id: ForgeAccountId;
  readonly login: ForgeAccount;
}

export type ForgeMembershipRead =
  | {
      readonly read: "Membership";
      readonly organizationId: ForgeAccountId;
      readonly active: boolean;
      readonly owner: boolean;
    }
  | { readonly read: "Refused" }
  | { readonly read: "Unavailable" };

interface ForgeUserInstallationOf {
  readonly installationId: ForgeInstallationId;
  readonly account: ForgeAccount;
  readonly accountId: ForgeAccountId;
}

export type ForgeUserInstallation =
  | (ForgeUserInstallationOf & { readonly accountKind: "User" })
  | (ForgeUserInstallationOf & {
      readonly accountKind: "Organization";
      readonly membership: ForgeMembershipRead;
    });

export type ForgeUserAuthorized =
  | {
      readonly authorized: "User";
      readonly user: ForgeUser;
      readonly installations: readonly ForgeUserInstallation[];
      readonly truncated: boolean;
    }
  | { readonly authorized: "Refused" }
  | { readonly authorized: "Unavailable" }
  | { readonly authorized: "Spent" };

export interface ForgeUserAuthorization {
  authorized(grant: ForgeAuthorizationGrant): Promise<ForgeUserAuthorized>;
}

export const allForgeAccountProofs = [
  "Proven",
  "NotOwner",
  "Unavailable",
] as const;

export type ForgeAccountProof = (typeof allForgeAccountProofs)[number];

export const allForgeAppClaims = [
  "Claimed",
  "AlreadyClaimed",
  "Missing",
  "Unavailable",
] as const;

export type ForgeAppClaim = (typeof allForgeAppClaims)[number];

export function forgeAccountProof(
  user: ForgeUser,
  installation: ForgeUserInstallation,
): ForgeAccountProof {
  if (installation.accountKind === "User")
    return installation.accountId === user.id ? "Proven" : "NotOwner";
  const membership = installation.membership;
  switch (membership.read) {
    case "Membership":
      return membership.organizationId === installation.accountId &&
        membership.active &&
        membership.owner
        ? "Proven"
        : "NotOwner";
    case "Refused":
      return "NotOwner";
    case "Unavailable":
      return "Unavailable";
    default:
      return assertNever(membership);
  }
}
