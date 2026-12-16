import {
  accessInvitationGrantsSchema,
  accessInviteLinkEndedCode,
  type AccessInviteLink,
  type AccessTenantAbilities,
} from "../../../../src/contract/accessPlane.ts";

import type { ApiResult } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import {
  accessFailureLabel,
  projectRoleOffered,
  tenantHeldEveryProject,
  tenantHeldProjectLines,
  tenantHeldWords,
  tenantInvitationGrantsBody,
  tenantRoleOffered,
} from "./tenantPeople.ts";
import type {
  TenantHeld,
  TenantHeldProjectLine,
  TenantInvitationGrantsForm,
} from "./tenantPeople.ts";

export const inviteRoutePath = "/invite";

export function inviteLinkAddress(origin: string, token: string): string {
  return `${origin}${inviteRoutePath}#${token}`;
}

export const inviteModes = ["Person", "Link"] as const;

export type InviteMode = (typeof inviteModes)[number];

export const inviteModesLabel: Copy = { id: "settings-invitation-mode" };

export function inviteModeLabel(mode: InviteMode): Copy {
  switch (mode) {
    case "Person":
      return { id: "settings-invitation-mode-person" };
    case "Link":
      return { id: "settings-invitation-mode-link" };
  }
}

export interface InviteSendWords {
  readonly idle: Copy;
  readonly busy: Copy;
}

export const inviteLinkSendWords: InviteSendWords = {
  idle: { id: "settings-invite-link-create" },
  busy: { id: "settings-creating" },
};

export const tenantInviteLinkShownOnce: Copy = {
  id: "settings-invite-link-shown-once",
};

export function tenantInviteLinkSendable(
  form: TenantInvitationGrantsForm,
): boolean {
  return accessInvitationGrantsSchema.safeParse(
    tenantInvitationGrantsBody(form),
  ).success;
}

export function inviteLinkStateLabel(state: AccessInviteLink["state"]): Copy {
  switch (state) {
    case "Open":
      return { id: "settings-invite-link-open" };
    case "Used":
      return { id: "settings-invite-link-used" };
    case "Revoked":
      return { id: "settings-invite-link-revoked" };
    case "Expired":
      return { id: "settings-invite-link-expired" };
  }
}

export interface InviteLinkAccess {
  readonly held: readonly Copy[];
  readonly every: boolean;
  readonly lines: readonly TenantHeldProjectLine[];
}

export function inviteLinkAccess(link: AccessInviteLink): InviteLinkAccess {
  const held: TenantHeld = {
    tenantRoles: [link.role],
    hostedRuns: false,
    personalRunners: false,
    projects: link.projects,
  };
  return {
    held: tenantHeldWords(held),
    every: tenantHeldEveryProject(held),
    lines: tenantHeldProjectLines(
      held,
      link.projects.map((named) => named.project),
    ),
  };
}

export function inviteLinkRevocable(
  abilities: AccessTenantAbilities | undefined,
  link: AccessInviteLink,
): boolean {
  return (
    link.state === "Open" &&
    tenantRoleOffered(abilities, link.role) &&
    link.projects.every((named) =>
      named.roles.every((role) =>
        projectRoleOffered(abilities, named.project, role),
      ),
    )
  );
}

export const inviteLinksWords = {
  heading: { id: "settings-invite-links" },
  access: { id: "settings-invite-links-access" },
  status: { id: "settings-invite-links-status" },
  usedBy: { id: "settings-invite-links-used-by" },
  madeBy: { id: "settings-invite-links-made-by" },
  expires: { id: "settings-invite-links-expires" },
  revoke: { id: "settings-invite-links-revoke" },
} as const satisfies Readonly<Record<string, Copy>>;

export const inviteLinkRevocationQuestion = {
  question: { id: "settings-invite-links-revoke-question" },
  line: { id: "settings-invite-links-revoke-line" },
} as const satisfies Readonly<Record<string, Copy>>;

export function inviteLinkRevocationNote(
  result: ApiResult<undefined>,
): Copy | undefined {
  if (result.outcome === "Ok") return undefined;
  if (
    result.outcome === "Conflict" &&
    result.code === accessInviteLinkEndedCode
  )
    return undefined;
  return accessFailureLabel(result);
}
