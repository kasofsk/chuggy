import type {
  AccessCallerTenant,
  AccessCallerTenants,
} from "../../../../src/contract/accessPlane.ts";

import type { PanelState } from "./freshness.ts";

export type WorkspaceNamed = (tenant: string) => string;

export function workspaceNamesListed(
  tenants: readonly AccessCallerTenant[],
): WorkspaceNamed {
  const named = new Map(
    tenants.map((listed) => [listed.tenant, listed.displayName]),
  );
  return (tenant) => named.get(tenant) ?? tenant;
}

export function workspaceNames(
  held: PanelState<AccessCallerTenants>,
): WorkspaceNamed {
  return workspaceNamesListed(held.state === "Ready" ? held.value.tenants : []);
}
