import type { QueryClient } from "@tanstack/react-query";

import type {
  AccessSiteTenants,
  AccessWorkspaceLinks,
} from "../../../../../src/contract/accessPlane.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  siteWorkspaceLinksQuery,
  siteWorkspacesQuery,
} from "../../core/tenantQueries.ts";
import { usePanelState } from "../api.ts";

export function useSiteWorkspaces(
  tenant: string,
): PanelState<AccessSiteTenants> {
  return usePanelState(siteWorkspacesQuery(tenant));
}

export async function siteWorkspacesReread(
  client: QueryClient,
  tenant: string,
): Promise<void> {
  await client.invalidateQueries({
    queryKey: siteWorkspacesQuery(tenant).queryKey,
  });
}

export function useSiteWorkspaceLinks(
  tenant: string,
): PanelState<AccessWorkspaceLinks> {
  return usePanelState(siteWorkspaceLinksQuery(tenant));
}

export async function siteWorkspaceLinksReread(
  client: QueryClient,
  tenant: string,
): Promise<void> {
  await client.invalidateQueries({
    queryKey: siteWorkspaceLinksQuery(tenant).queryKey,
  });
}
