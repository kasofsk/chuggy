import {
  accessNotPermittedCode,
  accessOwnedTenantSchema,
  accessOwnerInvitationSchema,
  accessTenantTakenCode,
  type AccessOwnerInvitation,
  type AccessOwnerInvited,
  type AccessSiteAbilities,
  type AccessSiteTenant,
} from "../../../../src/contract/accessPlane.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import {
  projectCreationNameFault,
  tenantNameReservedFault,
} from "./projectCreation.ts";
import { accessFailureLabel } from "./tenantPeople.ts";

export type SiteWorkspaceForm = AccessOwnerInvitation;

export const siteWorkspacesWithheld: Copy = {
  id: "settings-workspaces-withheld",
};

export function siteWorkspaceOffered(
  abilities: AccessSiteAbilities | undefined,
): boolean {
  return abilities?.createTenant ?? false;
}

export function siteWorkspacesCountLine(count: number): Copy {
  return { id: "settings-workspaces-count", args: { count } };
}

export function siteWorkspaceUnnamedLine(
  listed: Pick<AccessSiteTenant, "administrators" | "unnamed">,
): Copy | undefined {
  if (listed.unnamed === 0) return undefined;
  return listed.administrators.length === 0
    ? { id: "settings-workspaces-unnamed", args: { count: listed.unnamed } }
    : {
        id: "settings-workspaces-unnamed-more",
        args: { count: listed.unnamed },
      };
}

export const siteWorkspaceCreateAccountsLabel: Copy = {
  id: "settings-workspaces-create-accounts",
};

export function siteWorkspaceInvitesLabel(createAccounts: boolean): Copy {
  return createAccounts
    ? { id: "settings-workspaces-new-people" }
    : { id: "settings-workspaces-existing-accounts" };
}

export function siteWorkspaceBlank(
  abilities: AccessSiteAbilities,
): SiteWorkspaceForm {
  return {
    tenant: "",
    github: "",
    email: "",
    createAccounts: abilities.manageAuthorities,
  };
}

export function siteWorkspaceHeld(
  form: SiteWorkspaceForm,
  abilities: AccessSiteAbilities,
): SiteWorkspaceForm {
  return {
    ...form,
    createAccounts: form.createAccounts && abilities.manageAuthorities,
  };
}

export const siteWorkspaceNameTaken: Copy = {
  id: "settings-workspaces-name-taken",
};

export function siteWorkspaceNameFault(name: string): Copy | undefined {
  const shape = projectCreationNameFault(name);
  if (name === "" || shape !== undefined) return shape;
  return accessOwnedTenantSchema.safeParse(name).success
    ? undefined
    : tenantNameReservedFault;
}

export function siteWorkspaceSendable(form: SiteWorkspaceForm): boolean {
  return accessOwnerInvitationSchema.safeParse(form).success;
}

export function siteWorkspaceRefusal(failure: ApiFailure): Copy {
  switch (failure.outcome) {
    case "Conflict":
    case "Rejected":
      if (failure.code === accessTenantTakenCode) return siteWorkspaceNameTaken;
      if (failure.code === accessNotPermittedCode)
        return { id: "settings-workspaces-not-permitted" };
      return accessFailureLabel(failure);
    case "Unauthenticated":
    case "Absent":
    case "Retryable":
    case "Fault":
    case "Unreachable":
    case "Unreadable":
      return accessFailureLabel(failure);
  }
}

export function siteWorkspaceCreatedLine(
  sent: SiteWorkspaceForm,
  created: AccessOwnerInvited,
): Copy {
  return {
    id: "settings-workspaces-created",
    args: { tenant: created.tenant, github: sent.github },
  };
}
