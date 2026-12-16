import type { QueryClient } from "@tanstack/query-core";

import {
  apiCallerAccount,
  apiCallerTenants,
  apiSiteAbilities,
  apiSiteAuthorities,
  apiSiteTenants,
  apiSiteWorkspaceLinks,
  apiTenantAbilities,
  apiTenantAuthorities,
  apiTenantInviteLinks,
  apiTenantPeople,
} from "./accessRoutes.ts";
import {
  apiAgentAccounts,
  apiChatAbilities,
  apiChatHost,
  apiChatThread,
  apiChatThreads,
  apiForgeApps,
  apiForgeInstallationPermissions,
  apiForgeInstallations,
  apiPersonalRunner,
  apiPersonalRunnerPermit,
  apiProjectInventoryAll,
  apiTenantDeletion,
} from "./apiRoutes.ts";
import {
  consoleCallerQuery,
  consoleInventoryQuery,
  consoleTenantQuery,
} from "./consoleQuery.ts";
import type { ConsoleRead } from "./consoleQuery.ts";
import type { ForgeReachable } from "./projectRepositories.ts";
import type { RepositoryAppReach } from "./repositoryConnect.ts";
import { memberChatThreadPolledMs } from "./memberChat.ts";
import { sessionPlacementPolledMs } from "./sessionRunners.ts";

export function projectsInventoryQuery() {
  return consoleInventoryQuery((ports) => apiProjectInventoryAll(ports));
}

export function callerTenantsQuery() {
  return consoleCallerQuery("access-workspaces", (ports) =>
    apiCallerTenants(ports),
  );
}

export function callerAccountQuery() {
  return consoleCallerQuery("access-account", (ports) =>
    apiCallerAccount(ports),
  );
}

export function callerSiteAbilitiesQuery() {
  return consoleCallerQuery("access-site-abilities", (ports) =>
    apiSiteAbilities(ports),
  );
}

export function agentAccountsQuery() {
  return consoleCallerQuery(
    "agent-accounts",
    (ports) => apiAgentAccounts(ports),
    sessionPlacementPolledMs,
  );
}

export function tenantDeletionQuery(tenant: string) {
  return consoleTenantQuery(tenant, "deletion", (ports) =>
    apiTenantDeletion(ports, tenant),
  );
}

export function personalRunnerQuery(tenant: string) {
  return consoleTenantQuery(
    tenant,
    "personal-runner",
    (ports) => apiPersonalRunner(ports, tenant),
    sessionPlacementPolledMs,
  );
}

export function personalRunnerPermitQuery(tenant: string) {
  return consoleTenantQuery(tenant, "personal-runner-permit", (ports) =>
    apiPersonalRunnerPermit(ports, tenant),
  );
}

export function chatHostQuery(tenant: string) {
  return consoleTenantQuery(
    tenant,
    "chat-host",
    (ports) => apiChatHost(ports, tenant),
    sessionPlacementPolledMs,
  );
}

export function chatAbilitiesQuery(tenant: string) {
  return consoleTenantQuery(tenant, "chat-abilities", (ports) =>
    apiChatAbilities(ports, tenant),
  );
}

export function memberChatThreadsQuery(tenant: string) {
  return consoleTenantQuery(
    tenant,
    "chat-threads",
    (ports) => apiChatThreads(ports, tenant),
    sessionPlacementPolledMs,
  );
}

export function memberChatThreadQuery(
  tenant: string,
  session: string,
  writing = false,
) {
  return consoleTenantQuery(
    tenant,
    `chat-thread-${session}`,
    (ports) => apiChatThread(ports, tenant, session),
    writing ? memberChatThreadPolledMs : sessionPlacementPolledMs,
  );
}

export async function memberChatReread(
  client: QueryClient,
  tenant: string,
  session: string,
): Promise<void> {
  await Promise.all([
    client.invalidateQueries({
      queryKey: memberChatThreadsQuery(tenant).queryKey,
    }),
    client.invalidateQueries({
      queryKey: memberChatThreadQuery(tenant, session).queryKey,
    }),
  ]);
}

export function siteWorkspacesQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-site-tenants", (ports) =>
    apiSiteTenants(ports),
  );
}

export function siteWorkspaceLinksQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-site-workspace-links", (ports) =>
    apiSiteWorkspaceLinks(ports),
  );
}

export function tenantPeopleQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-people", (ports) =>
    apiTenantPeople(ports, tenant),
  );
}

export function tenantAbilitiesQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-abilities", (ports) =>
    apiTenantAbilities(ports, tenant),
  );
}

export function tenantInviteLinksQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-invite-links", (ports) =>
    apiTenantInviteLinks(ports, tenant),
  );
}

export function tenantPermissionsQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-authorities", (ports) =>
    apiTenantAuthorities(ports, tenant),
  );
}

export function sitePermissionsQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-site-authorities", (ports) =>
    apiSiteAuthorities(ports),
  );
}

export function siteAbilitiesQuery(tenant: string) {
  return consoleTenantQuery(tenant, "access-site-abilities", (ports) =>
    apiSiteAbilities(ports),
  );
}

export function forgeInstallationsQuery(tenant: string) {
  return consoleTenantQuery(tenant, "forge-installations", (ports) =>
    apiForgeInstallations(ports, tenant),
  );
}

export function forgeInstallationPermissionsQuery(
  tenant: string,
  installationId: string,
) {
  return consoleTenantQuery(
    tenant,
    `forge-installation-permissions/${installationId}`,
    (ports) => apiForgeInstallationPermissions(ports, tenant, installationId),
  );
}

export function forgeAppsQuery(tenant: string) {
  return consoleTenantQuery(tenant, "forge-apps", (ports) =>
    apiForgeApps(ports),
  );
}

export function forgeReachableQuery(
  tenant: string,
  read: ConsoleRead<ForgeReachable>,
  polledMs: number | undefined,
) {
  return consoleTenantQuery(tenant, "forge-reachable", read, polledMs);
}

export function forgeRepositoryReachQuery(
  tenant: string,
  repository: string,
  read: ConsoleRead<readonly RepositoryAppReach[]>,
  polledMs: number | undefined,
) {
  return consoleTenantQuery(
    tenant,
    `forge-repository-reach/${repository}`,
    read,
    polledMs,
  );
}
