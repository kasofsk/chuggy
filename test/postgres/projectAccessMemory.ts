import {
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessObject,
  projectAccessTenantObject,
  type ProjectAccess,
  type ProjectAccessKind,
  type SiteAccessKind,
  type TenantAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import type { Principal } from "../../src/interpreter/principal.ts";
import type {
  Partition,
  TenantId,
} from "../../src/interpreter/projectStore.ts";

export interface MemoryProjectGrant {
  readonly partition: Partition;
  readonly principal: Principal;
}

export interface MemoryTenantGrant {
  readonly tenant: TenantId;
  readonly principal: Principal;
}

export interface MemoryProjectAccess extends ProjectAccess {
  grant(
    input: MemoryProjectGrant & {
      readonly access: ReadonlySet<ProjectAccessKind>;
    },
  ): void;

  grantTenant(
    input: MemoryTenantGrant & {
      readonly access: ReadonlySet<TenantAccessKind>;
    },
  ): void;

  grantSite(input: {
    readonly principal: Principal;
    readonly access: ReadonlySet<SiteAccessKind>;
  }): void;

  revoke(input: MemoryProjectGrant): boolean;

  breaks(why?: string): void;

  mends(): void;
}

export function memoryProjectAccess(): MemoryProjectAccess {
  const held = new Map<
    string,
    MemoryProjectGrant & { readonly access: ReadonlySet<ProjectAccessKind> }
  >();
  const heldTenant = new Map<string, ReadonlySet<TenantAccessKind>>();
  const heldSite = new Map<Principal, ReadonlySet<SiteAccessKind>>();
  let broken: string | undefined;
  const at = (grant: MemoryProjectGrant): string =>
    `${projectAccessObject(grant.partition)} ${grant.principal}`;
  const atTenant = (grant: MemoryTenantGrant): string =>
    `${projectAccessTenantObject(grant.tenant)} ${grant.principal}`;
  return {
    authorize: (principal, partition, access) => {
      if (broken !== undefined)
        return Promise.reject(new ProjectAccessUnavailable(broken));
      const granted = held.get(at({ partition, principal }));
      return Promise.resolve(
        granted?.access.has(access) === true
          ? memberAuthority(principal)
          : undefined,
      );
    },
    authorizeTenant: (principal, tenant, access) => {
      if (broken !== undefined)
        return Promise.reject(new ProjectAccessUnavailable(broken));
      const granted = heldTenant.get(atTenant({ tenant, principal }));
      return Promise.resolve(
        granted?.has(access) === true ? memberAuthority(principal) : undefined,
      );
    },
    authorizeSite: (principal, access) => {
      if (broken !== undefined)
        return Promise.reject(new ProjectAccessUnavailable(broken));
      return Promise.resolve(
        heldSite.get(principal)?.has(access) === true
          ? memberAuthority(principal)
          : undefined,
      );
    },
    readableProjects: (principal) =>
      broken !== undefined
        ? Promise.reject(new ProjectAccessUnavailable(broken))
        : Promise.resolve(
            [...held.values()]
              .filter(
                (each) =>
                  each.principal === principal && each.access.has("Read"),
              )
              .map((each) => each.partition),
          ),
    grant: (input) => {
      held.set(at(input), { ...input, access: new Set(input.access) });
    },
    grantTenant: (input) => {
      heldTenant.set(atTenant(input), new Set(input.access));
    },
    grantSite: (input) => {
      heldSite.set(input.principal, new Set(input.access));
    },
    revoke: (input) => held.delete(at(input)),
    breaks: (why = "the authority did not answer") => {
      broken = why;
    },
    mends: () => {
      broken = undefined;
    },
  };
}
