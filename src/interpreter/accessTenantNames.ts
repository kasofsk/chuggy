import type { ProjectAccess } from "./projectAccess.ts";
import { accessTenantHeld, accessTenantListed } from "./accessPlane.ts";
import type { Principal } from "./principal.ts";
import type { TenantId } from "./projectStore.ts";

export interface AccessTenantNameStore {
  named(tenants: readonly TenantId[]): Promise<ReadonlyMap<TenantId, string>>;
  renamed(tenant: TenantId, displayName: string): Promise<void>;
}

export async function accessTenantDisplayNames(
  store: AccessTenantNameStore | undefined,
  tenants: readonly TenantId[],
): Promise<(tenant: TenantId) => string> {
  const named =
    store === undefined || tenants.length === 0
      ? new Map<TenantId, string>()
      : await store.named(tenants);
  return (tenant) => named.get(tenant) ?? tenant;
}

export type AccessTenantRename =
  "Changed" | "Absent" | "Refused" | "NotConfigured";

export interface AccessTenantNamesPorts {
  readonly access: ProjectAccess;
  readonly names?: AccessTenantNameStore | undefined;
}

export interface AccessTenantNames {
  renamed(
    caller: Principal,
    tenant: TenantId,
    displayName: string,
  ): Promise<AccessTenantRename>;
}

async function accessTenantNamesRenamed(
  ports: AccessTenantNamesPorts,
  store: AccessTenantNameStore,
  request: {
    readonly caller: Principal;
    readonly tenant: TenantId;
    readonly displayName: string;
  },
): Promise<AccessTenantRename> {
  const { caller, tenant, displayName } = request;
  if (!(await accessTenantListed(ports.access, caller, tenant)))
    return "Absent";
  if (
    !(await accessTenantHeld(ports.access, caller, tenant, "AdministerTenant"))
  )
    return "Refused";
  await store.renamed(tenant, displayName);
  return "Changed";
}

export function accessTenantNames(
  ports: AccessTenantNamesPorts,
): AccessTenantNames {
  const store = ports.names;
  return {
    renamed: (caller, tenant, displayName) =>
      store === undefined
        ? Promise.resolve("NotConfigured")
        : accessTenantNamesRenamed(ports, store, {
            caller,
            tenant,
            displayName,
          }),
  };
}
