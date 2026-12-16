import {
  accessCallerAccountSchema,
  accessCallerTenantsSchema,
  accessInvitedSchema,
  accessInviteLinkMintedSchema,
  accessInviteLinkRedeemedSchema,
  accessInviteLinkSummarySchema,
  accessInviteLinksSchema,
  accessOwnerInvitedSchema,
  accessPlanePath,
  accessPlaneRoutes,
  accessProjectAuthoritiesSchema,
  accessProjectPeopleSchema,
  accessSiteAbilitiesSchema,
  accessSiteAuthoritiesSchema,
  accessSiteTenantsSchema,
  accessTenantAbilitiesSchema,
  accessTenantAuthoritiesSchema,
  accessTenantPeopleSchema,
  accessWorkspaceLinksSchema,
  type AccessCallerAccount,
  type AccessCallerTenants,
  type AccessInvitation,
  type AccessInvitationGrants,
  type AccessInvited,
  type AccessInviteLinkMinted,
  type AccessInviteLinkRedeemed,
  type AccessInviteLinkSummary,
  type AccessInviteLinks,
  type AccessGroup,
  type AccessOwnerInvitation,
  type AccessOwnerInvited,
  type AccessPlaneRouteName,
  type AccessProjectAuthorities,
  type AccessProjectAuthority,
  type AccessProjectPeople,
  type AccessProjectRole,
  type AccessSiteAbilities,
  type AccessSiteAuthorities,
  type AccessSiteAuthority,
  type AccessSiteTenants,
  type AccessTenantAbilities,
  type AccessTenantAuthorities,
  type AccessTenantAuthority,
  type AccessTenantPeople,
  type AccessTenantRole,
  type AccessWorkspaceLinkCreation,
  type AccessWorkspaceLinks,
} from "../../../../src/contract/accessPlane.ts";

import { apiRead } from "./apiRequest.ts";
import type { ApiPorts, ApiResult } from "./apiRequest.ts";
import { apiGet } from "./apiRoutes.ts";

function accessSent(
  ports: ApiPorts,
  route: AccessPlaneRouteName,
  segments: Readonly<Record<string, string>>,
  body?: unknown,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes[route].method,
      path: accessPlanePath(route, segments),
      ...(body === undefined ? {} : { body }),
    },
    () => undefined,
  );
}

export function apiTenantPeople(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<AccessTenantPeople>> {
  return apiGet(ports, accessPlanePath("tenantPeople", { tenant }), (value) =>
    accessTenantPeopleSchema.parse(value),
  );
}

export function apiTenantAbilities(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<AccessTenantAbilities>> {
  return apiGet(
    ports,
    accessPlanePath("tenantAbilities", { tenant }),
    (value) => accessTenantAbilitiesSchema.parse(value),
  );
}

export function apiTenantAuthorities(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<AccessTenantAuthorities>> {
  return apiGet(
    ports,
    accessPlanePath("tenantAuthorities", { tenant }),
    (value) => accessTenantAuthoritiesSchema.parse(value),
  );
}

export function apiProjectPeople(
  ports: ApiPorts,
  tenant: string,
  project: string,
): Promise<ApiResult<AccessProjectPeople>> {
  return apiGet(
    ports,
    accessPlanePath("projectPeople", { tenant, project }),
    (value) => accessProjectPeopleSchema.parse(value),
  );
}

export function apiProjectAuthorities(
  ports: ApiPorts,
  tenant: string,
  project: string,
): Promise<ApiResult<AccessProjectAuthorities>> {
  return apiGet(
    ports,
    accessPlanePath("projectAuthorities", { tenant, project }),
    (value) => accessProjectAuthoritiesSchema.parse(value),
  );
}

export function apiSiteAbilities(
  ports: ApiPorts,
): Promise<ApiResult<AccessSiteAbilities>> {
  return apiGet(ports, accessPlanePath("siteAbilities", {}), (value) =>
    accessSiteAbilitiesSchema.parse(value),
  );
}

export function apiSiteAuthorities(
  ports: ApiPorts,
): Promise<ApiResult<AccessSiteAuthorities>> {
  return apiGet(ports, accessPlanePath("siteAuthorities", {}), (value) =>
    accessSiteAuthoritiesSchema.parse(value),
  );
}

export function apiSiteTenants(
  ports: ApiPorts,
): Promise<ApiResult<AccessSiteTenants>> {
  return apiGet(ports, accessPlanePath("siteTenants", {}), (value) =>
    accessSiteTenantsSchema.parse(value),
  );
}

export function apiCallerTenants(
  ports: ApiPorts,
): Promise<ApiResult<AccessCallerTenants>> {
  return apiGet(ports, accessPlanePath("callerTenants", {}), (value) =>
    accessCallerTenantsSchema.parse(value),
  );
}

export function apiRenameTenant(
  ports: ApiPorts,
  tenant: string,
  displayName: string,
): Promise<ApiResult<undefined>> {
  return accessSent(
    ports,
    "tenantDisplayNameChange",
    { tenant },
    { displayName },
  );
}

export function apiCallerAccount(
  ports: ApiPorts,
): Promise<ApiResult<AccessCallerAccount>> {
  return apiGet(ports, accessPlanePath("callerAccount", {}), (value) =>
    accessCallerAccountSchema.parse(value),
  );
}

export function apiGrantTenantRole(
  ports: ApiPorts,
  tenant: string,
  subject: string,
  role: AccessTenantRole,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantRoleGrant", { tenant, subject }, { role });
}

export function apiRemoveTenantRole(
  ports: ApiPorts,
  tenant: string,
  subject: string,
  role: AccessTenantRole,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantRoleRemoval", { tenant, subject, role });
}

export function apiGrantProjectRole(
  ports: ApiPorts,
  tenant: string,
  project: string,
  subject: string,
  role: AccessProjectRole,
): Promise<ApiResult<undefined>> {
  return accessSent(
    ports,
    "projectRoleGrant",
    { tenant, project, subject },
    { role },
  );
}

export function apiRemoveProjectRole(
  ports: ApiPorts,
  tenant: string,
  project: string,
  subject: string,
  role: AccessProjectRole,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "projectRoleRemoval", {
    tenant,
    project,
    subject,
    role,
  });
}

export function apiGrantHostedRuns(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantHostedRunsGrant", { tenant, subject });
}

export function apiRemoveHostedRuns(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantHostedRunsRemoval", { tenant, subject });
}

export function apiGrantPersonalRunners(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantPersonalRunnersGrant", { tenant, subject });
}

export function apiRemovePersonalRunners(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantPersonalRunnersRemoval", { tenant, subject });
}

export function apiGrantUnscopedChat(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantUnscopedChatGrant", { tenant, subject });
}

export function apiRemoveUnscopedChat(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantUnscopedChatRemoval", { tenant, subject });
}

export function apiRemoveTenantAuthorityGroup(
  ports: ApiPorts,
  tenant: string,
  authority: AccessTenantAuthority,
  group: AccessGroup,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, authority, group };
  return accessSent(ports, "tenantAuthorityGroupRemoval", segments);
}

export function apiRemoveTenantAuthorityPerson(
  ports: ApiPorts,
  tenant: string,
  authority: AccessTenantAuthority,
  subject: string,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, authority, subject };
  return accessSent(ports, "tenantAuthorityPersonRemoval", segments);
}

export function apiRemoveSiteAuthorityGroup(
  ports: ApiPorts,
  authority: AccessSiteAuthority,
  group: AccessGroup,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "siteAuthorityGroupRemoval", { authority, group });
}

export function apiRemoveSiteAuthorityPerson(
  ports: ApiPorts,
  authority: AccessSiteAuthority,
  subject: string,
): Promise<ApiResult<undefined>> {
  const segments = { authority, subject };
  return accessSent(ports, "siteAuthorityPersonRemoval", segments);
}

export function apiRemoveSiteAuthorityTenant(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "siteAuthorityTenantRemoval", { tenant });
}

export function apiAddTenantAuthorityGroup(
  ports: ApiPorts,
  tenant: string,
  authority: AccessTenantAuthority,
  group: AccessGroup,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, authority, group };
  return accessSent(ports, "tenantAuthorityGroupAddition", segments);
}

export function apiAddTenantAuthorityPerson(
  ports: ApiPorts,
  tenant: string,
  authority: AccessTenantAuthority,
  subject: string,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, authority, subject };
  return accessSent(ports, "tenantAuthorityPersonAddition", segments);
}

export function apiAddSiteAuthorityGroup(
  ports: ApiPorts,
  authority: AccessSiteAuthority,
  group: AccessGroup,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "siteAuthorityGroupAddition", { authority, group });
}

export function apiAddSiteAuthorityPerson(
  ports: ApiPorts,
  authority: AccessSiteAuthority,
  subject: string,
): Promise<ApiResult<undefined>> {
  const segments = { authority, subject };
  return accessSent(ports, "siteAuthorityPersonAddition", segments);
}

export function apiAddSiteAuthorityTenant(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "siteAuthorityTenantAddition", { tenant });
}

export function apiAddProjectAuthorityGroup(
  ports: ApiPorts,
  tenant: string,
  project: string,
  authority: AccessProjectAuthority,
  group: AccessGroup,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, project, authority, group };
  return accessSent(ports, "projectAuthorityGroupAddition", segments);
}

export function apiRemoveProjectAuthorityGroup(
  ports: ApiPorts,
  tenant: string,
  project: string,
  authority: AccessProjectAuthority,
  group: AccessGroup,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, project, authority, group };
  return accessSent(ports, "projectAuthorityGroupRemoval", segments);
}

export function apiAddProjectAuthorityPerson(
  ports: ApiPorts,
  tenant: string,
  project: string,
  authority: AccessProjectAuthority,
  subject: string,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, project, authority, subject };
  return accessSent(ports, "projectAuthorityPersonAddition", segments);
}

export function apiRemoveProjectAuthorityPerson(
  ports: ApiPorts,
  tenant: string,
  project: string,
  authority: AccessProjectAuthority,
  subject: string,
): Promise<ApiResult<undefined>> {
  const segments = { tenant, project, authority, subject };
  return accessSent(ports, "projectAuthorityPersonRemoval", segments);
}

export function apiInviteTenantPerson(
  ports: ApiPorts,
  tenant: string,
  invitation: AccessInvitation,
): Promise<ApiResult<AccessInvited>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes.tenantInvitation.method,
      path: accessPlanePath("tenantInvitation", { tenant }),
      body: invitation,
    },
    (value) => accessInvitedSchema.parse(value),
  );
}

export function apiMintTenantInviteLink(
  ports: ApiPorts,
  tenant: string,
  grants: AccessInvitationGrants,
): Promise<ApiResult<AccessInviteLinkMinted>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes.tenantInviteLinkCreation.method,
      path: accessPlanePath("tenantInviteLinkCreation", { tenant }),
      body: grants,
    },
    (value) => accessInviteLinkMintedSchema.parse(value),
  );
}

export function apiTenantInviteLinks(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<AccessInviteLinks>> {
  return apiGet(
    ports,
    accessPlanePath("tenantInviteLinks", { tenant }),
    (value) => accessInviteLinksSchema.parse(value),
  );
}

export function apiRevokeTenantInviteLink(
  ports: ApiPorts,
  tenant: string,
  link: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "tenantInviteLinkRevocation", { tenant, link });
}

export function apiRedeemInviteLink(
  ports: ApiPorts,
  token: string,
): Promise<ApiResult<AccessInviteLinkRedeemed>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes.inviteLinkRedemption.method,
      path: accessPlanePath("inviteLinkRedemption", {}),
      body: { token },
    },
    (value) => accessInviteLinkRedeemedSchema.parse(value),
  );
}

export function apiInviteLinkSummary(
  ports: ApiPorts,
  token: string,
): Promise<ApiResult<AccessInviteLinkSummary>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes.inviteLinkSummary.method,
      path: accessPlanePath("inviteLinkSummary", {}),
      body: { token },
    },
    (value) => accessInviteLinkSummarySchema.parse(value),
  );
}

export function apiMintSiteWorkspaceLink(
  ports: ApiPorts,
  creation: AccessWorkspaceLinkCreation,
): Promise<ApiResult<AccessInviteLinkMinted>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes.siteWorkspaceLinkCreation.method,
      path: accessPlanePath("siteWorkspaceLinkCreation", {}),
      body: creation,
    },
    (value) => accessInviteLinkMintedSchema.parse(value),
  );
}

export function apiSiteWorkspaceLinks(
  ports: ApiPorts,
): Promise<ApiResult<AccessWorkspaceLinks>> {
  return apiGet(ports, accessPlanePath("siteWorkspaceLinks", {}), (value) =>
    accessWorkspaceLinksSchema.parse(value),
  );
}

export function apiRevokeSiteWorkspaceLink(
  ports: ApiPorts,
  link: string,
): Promise<ApiResult<undefined>> {
  return accessSent(ports, "siteWorkspaceLinkRevocation", { link });
}

export function apiInviteSiteOwner(
  ports: ApiPorts,
  invitation: AccessOwnerInvitation,
): Promise<ApiResult<AccessOwnerInvited>> {
  return apiRead(
    ports,
    {
      method: accessPlaneRoutes.siteOwnerInvitation.method,
      path: accessPlanePath("siteOwnerInvitation", {}),
      body: invitation,
    },
    (value) => accessOwnerInvitedSchema.parse(value),
  );
}
