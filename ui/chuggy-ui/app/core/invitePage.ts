import {
  accessInviteLinkTokenCharsMax,
  type AccessInviteLinkRedeemed,
  type AccessInviteLinkSummary,
} from "../../../../src/contract/accessPlane.ts";
import type {
  AgreementPolicies,
  AgreementPolicyEntry,
} from "../../../../src/contract/agreementPlane.ts";

import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { accessFailureLabel } from "./tenantPeople.ts";

export const inviteCookieName = "chuggy_invite";

export const inviteCookieMaxAgeSeconds = 30 * 60;

export const inviteElsewherePath = "/";

export function inviteTokenRead(held: string): string | undefined {
  return held === "" || held.length > accessInviteLinkTokenCharsMax
    ? undefined
    : held;
}

function inviteCookieLine(
  value: string,
  maxAgeSeconds: number,
  domain: string | undefined,
): string {
  return [
    `${inviteCookieName}=${value}`,
    "Path=/",
    `Max-Age=${String(maxAgeSeconds)}`,
    "Secure",
    "SameSite=Lax",
    ...(domain === undefined ? [] : [`Domain=${domain}`]),
  ].join("; ");
}

export function inviteCookieWritten(
  token: string,
  domain: string | undefined,
): string {
  return inviteCookieLine(
    encodeURIComponent(token),
    inviteCookieMaxAgeSeconds,
    domain,
  );
}

export function inviteCookieCleared(domain: string | undefined): string {
  return inviteCookieLine("", 0, domain);
}

export function inviteCookieToken(cookies: string): string | undefined {
  const named = `${inviteCookieName}=`;
  const held = cookies
    .split(";")
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(named));
  if (held === undefined) return undefined;
  try {
    return inviteTokenRead(decodeURIComponent(held.slice(named.length)));
  } catch {
    return undefined;
  }
}

export function inviteFlowCarried(search: string): boolean {
  return new URLSearchParams(search).has("flow");
}

export interface InviteArrival {
  readonly flow: boolean;
  readonly signedIn: boolean;
  readonly tokenKept: string | undefined;
  readonly cookies: string;
}

export type InvitePage = { readonly cookieCleared: boolean } & (
  | { readonly page: "Needed" | "Elsewhere" | "SignedOut" }
  | { readonly page: "Invited" | "Redeeming"; readonly token: string }
);

export function invitePageDecided(arrival: InviteArrival): InvitePage {
  if (arrival.flow) return { page: "Needed", cookieCleared: true };
  const token = arrival.tokenKept ?? inviteCookieToken(arrival.cookies);
  if (token === undefined)
    return {
      page: arrival.signedIn ? "Elsewhere" : "SignedOut",
      cookieCleared: false,
    };
  return {
    page: arrival.signedIn ? "Redeeming" : "Invited",
    token,
    cookieCleared: false,
  };
}

export const invitePageWords = {
  brand: { id: "settings-invite-brand" },
  needed: { id: "settings-invite-needed" },
  reading: { id: "settings-invite-reading" },
  ended: { id: "settings-invite-ended" },
  signInGithub: { id: "settings-invite-sign-in-github" },
  redeeming: { id: "settings-invite-joining" },
  notValid: { id: "settings-invite-not-valid" },
  signIn: { id: "settings-invite-sign-in" },
  open: { id: "settings-invite-open" },
  retry: { id: "settings-invite-retry" },
  agreements: { id: "agreements-invite" },
} as const satisfies Readonly<Record<string, Copy>>;

export function inviteAgreementPolicies(
  result: ApiResult<AgreementPolicies> | undefined,
): readonly AgreementPolicyEntry[] | undefined {
  if (result?.outcome !== "Ok") return undefined;
  return result.value.policies.length === 0 ? undefined : result.value.policies;
}

const inviteEndedTitle: Copy = { id: "settings-invite-not-valid-title" };

export interface InviteSummaryCard {
  readonly card: "Reading" | "Open" | "Ended" | "Failed";
  readonly title: Copy;
  readonly line: Copy;
}

function inviteSummaryOpen(
  summary: Exclude<AccessInviteLinkSummary, { readonly state: "Ended" }>,
): InviteSummaryCard {
  const inviter = summary.mintedBy;
  if (summary.kind === "Workspace")
    return {
      card: "Open",
      title: { id: "settings-invite-own-title" },
      line:
        inviter === undefined
          ? { id: "settings-invite-own" }
          : { id: "settings-invite-own-from", args: { inviter } },
    };
  const { displayName: workspace, role } = summary;
  return {
    card: "Open",
    title: { id: "settings-invite-join-title", args: { workspace } },
    line:
      inviter === undefined
        ? { id: "settings-invite-join", args: { role, workspace } }
        : { id: "settings-invite-join-from", args: { inviter, role } },
  };
}

export function inviteSummaryCard(
  result: ApiResult<AccessInviteLinkSummary> | undefined,
): InviteSummaryCard {
  if (result === undefined)
    return {
      card: "Reading",
      title: invitePageWords.brand,
      line: invitePageWords.reading,
    };
  switch (result.outcome) {
    case "Ok":
      return result.value.state === "Ended"
        ? {
            card: "Ended",
            title: inviteEndedTitle,
            line: invitePageWords.ended,
          }
        : inviteSummaryOpen(result.value);
    case "Absent":
    case "Rejected":
      return {
        card: "Ended",
        title: inviteEndedTitle,
        line: invitePageWords.ended,
      };
    case "Conflict":
    case "Unauthenticated":
    case "Retryable":
    case "Fault":
    case "Unreachable":
    case "Unreadable":
      return {
        card: "Failed",
        title: invitePageWords.brand,
        line: accessFailureLabel(result),
      };
  }
}

export type InviteRedemption =
  | {
      readonly outcome: "Redeemed";
      readonly path: string;
      readonly cookieCleared: true;
    }
  | { readonly outcome: "NotValid"; readonly cookieCleared: true }
  | {
      readonly outcome: "Failed";
      readonly line: Copy;
      readonly cookieCleared: false;
    };

function inviteFailed(failure: ApiFailure): InviteRedemption {
  return {
    outcome: "Failed",
    line: accessFailureLabel(failure),
    cookieCleared: false,
  };
}

export function inviteRedemption(
  result: ApiResult<AccessInviteLinkRedeemed>,
): InviteRedemption {
  switch (result.outcome) {
    case "Ok": {
      const project = result.value.projects[0]?.project;
      return {
        outcome: "Redeemed",
        path:
          project === undefined
            ? inviteElsewherePath
            : `/${encodeURIComponent(result.value.tenant)}/${encodeURIComponent(project)}`,
        cookieCleared: true,
      };
    }
    case "Absent":
    case "Rejected":
      return { outcome: "NotValid", cookieCleared: true };
    case "Conflict":
    case "Unauthenticated":
    case "Retryable":
    case "Fault":
    case "Unreachable":
    case "Unreadable":
      return inviteFailed(result);
  }
}
