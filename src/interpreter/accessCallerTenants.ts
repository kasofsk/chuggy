import {
  accessTenantRoles,
  type AccessCallerTenant,
  type AccessCallerTenants,
  type AccessTenantRole,
} from "../contract/accessPlane.ts";
import {
  accessBudget,
  accessTenantHeld,
  accessTenantRoleRelations,
  accessTuplesRead,
  type AccessPlaneBounds,
  type AccessTupleReader,
} from "./accessPlane.ts";
import type { Principal } from "./principal.ts";
import {
  accessTenantDisplayNames,
  type AccessTenantNameStore,
} from "./accessTenantNames.ts";
import {
  projectAccessObjectTenant,
  projectAccessTenantNamespace,
  type ProjectAccess,
} from "./projectAccess.ts";
import type { TenantId } from "./projectStore.ts";

export interface AccessCallerTenantsPorts {
  readonly access: ProjectAccess;
  readonly tuples: AccessTupleReader;
  readonly names?: AccessTenantNameStore | undefined;
}

export interface AccessCallerTenantsSettings {
  readonly bounds: AccessPlaneBounds;
}

export interface AccessCallerTenantsList {
  callerTenants(caller: Principal): Promise<AccessCallerTenants>;
}

const accessCallerTenantsRoleOf: ReadonlyMap<string, AccessTenantRole> =
  new Map(
    accessTenantRoles.map((role) => [accessTenantRoleRelations[role], role]),
  );

async function accessCallerTenantsRead(
  ports: AccessCallerTenantsPorts,
  settings: AccessCallerTenantsSettings,
  caller: Principal,
): Promise<AccessCallerTenants> {
  const budget = accessBudget(settings.bounds);
  const held = new Map<TenantId, Set<AccessTenantRole>>();
  for (const tuple of await accessTuplesRead(ports.tuples, budget, {
    query: "NamespaceSubject",
    namespace: projectAccessTenantNamespace,
    principal: caller,
  })) {
    const role = accessCallerTenantsRoleOf.get(tuple.relation);
    const tenant = projectAccessObjectTenant(tuple.object);
    if (role === undefined || tenant === undefined) continue;
    held.set(tenant, (held.get(tenant) ?? new Set()).add(role));
  }
  const listed = [...held.keys()].sort();
  if (listed.length > settings.bounds.tenantsMax) budget.truncated = true;
  const answered = listed.slice(0, settings.bounds.tenantsMax);
  const displayName = await accessTenantDisplayNames(ports.names, answered);
  const tenants: AccessCallerTenant[] = [];
  for (const tenant of answered) {
    const roles = held.get(tenant) ?? new Set();
    tenants.push({
      tenant,
      displayName: displayName(tenant),
      roles: accessTenantRoles.filter((role) => roles.has(role)),
      administer: await accessTenantHeld(
        ports.access,
        caller,
        tenant,
        "AdministerTenant",
      ),
    });
  }
  return { tenants, truncated: budget.truncated };
}

export function accessCallerTenants(
  ports: AccessCallerTenantsPorts,
  settings: AccessCallerTenantsSettings,
): AccessCallerTenantsList {
  return {
    callerTenants: (caller) => accessCallerTenantsRead(ports, settings, caller),
  };
}
