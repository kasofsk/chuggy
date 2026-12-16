import type { QueryClient } from "@tanstack/react-query";

import type {
  AccessSiteAbilities,
  AccessSiteAuthorities,
  AccessTenantAuthorities,
} from "../../../../../src/contract/accessPlane.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  siteAbilitiesQuery,
  sitePermissionsQuery,
  tenantPermissionsQuery,
} from "../../core/tenantQueries.ts";
import { usePanelState } from "../api.ts";
import { tenantPeopleReread } from "./tenantPeopleResource.ts";

export function useTenantAuthorities(
  tenant: string,
): PanelState<AccessTenantAuthorities> {
  return usePanelState(tenantPermissionsQuery(tenant));
}

export function useSiteAuthorities(
  tenant: string,
): PanelState<AccessSiteAuthorities> {
  return usePanelState(sitePermissionsQuery(tenant));
}

export function useSiteAbilities(
  tenant: string,
): PanelState<AccessSiteAbilities> {
  return usePanelState(siteAbilitiesQuery(tenant));
}

export async function tenantPermissionsReread(
  client: QueryClient,
  tenant: string,
): Promise<void> {
  await Promise.all([
    tenantPeopleReread(client, tenant),
    ...[
      tenantPermissionsQuery(tenant),
      sitePermissionsQuery(tenant),
      siteAbilitiesQuery(tenant),
    ].map((query) => client.invalidateQueries({ queryKey: query.queryKey })),
  ]);
}
