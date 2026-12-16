import {
  accessProjectAuthorityAdmits,
  accessProjectGroups,
  accessSiteAuthorityAdmits,
  accessSiteGroups,
  accessTenantAuthorityAdmits,
  accessTenantGroups,
  type AccessGroup,
  type AccessProjectAuthority,
  type AccessSiteAuthority,
  type AccessTenantAuthority,
} from "../contract/accessPlane.ts";
import {
  accessGroupHolder,
  accessProjectAuthoritiesListed,
  accessProjectAuthorityRelations,
  accessProjectPlace,
  accessSiteAuthoritiesListed,
  accessSiteAuthorityRelations,
  accessSitePlace,
  accessTenantAuthoritiesListed,
  accessTenantAuthorityRelations,
  accessTenantPlace,
  type AccessAuthorityPlace,
} from "./accessAuthorities.ts";
import {
  accessBudget,
  accessProjectHeld,
  accessTenantHeld,
  accessTupleLinkRelation,
  accessTuplesRead,
  type AccessPlaneBounds,
  type AccessTupleReader,
} from "./accessPlane.ts";
import { oidcPrincipal, type Principal } from "./principal.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
  type TenantAccessKind,
} from "./projectAccess.ts";
import {
  tenantSiteRelation,
  type ProjectGrantSubject,
  type ProjectGrantWriter,
} from "./projectGrant.ts";
import type { Partition, TenantId } from "./projectStore.ts";

export interface AccessAuthorityHoldersPorts {
  readonly access: ProjectAccess;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
}

export interface AccessAuthorityHoldersSettings {
  readonly issuer: string;
  readonly bounds: AccessPlaneBounds;
}

export type AccessHolder =
  | { readonly holder: "Person"; readonly subject: string }
  | { readonly holder: "Group"; readonly group: AccessGroup }
  | { readonly holder: "Tenant"; readonly tenant: TenantId };

export type AccessHeld =
  | {
      readonly level: "Site";
      readonly authority: AccessSiteAuthority;
      readonly holder: AccessHolder;
    }
  | {
      readonly level: "Tenant";
      readonly tenant: TenantId;
      readonly authority: AccessTenantAuthority;
      readonly holder: AccessHolder;
    }
  | {
      readonly level: "Project";
      readonly partition: Partition;
      readonly authority: AccessProjectAuthority;
      readonly holder: AccessHolder;
    };

export type AccessHolderChange =
  "Absent" | "Changed" | "Refused" | "NotAdmitted";

export interface AccessAuthorityHolders {
  holderAdded(caller: Principal, held: AccessHeld): Promise<AccessHolderChange>;
  holderRemoved(
    caller: Principal,
    held: AccessHeld,
  ): Promise<AccessHolderChange>;
}

interface AccessAdmitted {
  readonly groups: readonly AccessGroup[];
  readonly tenants: boolean;
}

export const accessTenantAuthorityKinds: Readonly<
  Record<AccessTenantAuthority, TenantAccessKind>
> = {
  AdminGranters: "ManageTenantAuthorities",
  MemberGranters: "ManageTenantAuthorities",
  HostedRunsGranters: "ManageSiteHeldAuthorities",
  PersonalRunnersGranters: "ManageTenantAuthorities",
  UnscopedChatGranters: "ManageTenantAuthorities",
  AuthorityManagers: "ManageTenantAuthorities",
};

interface AccessHolderAuthority {
  readonly namespace: string;
  readonly object: string;
  readonly relation: string;
  readonly place: AccessAuthorityPlace;
  readonly named: readonly AccessGroup[];
  readonly tenantsNamed: boolean;
  readonly admitted: AccessAdmitted;
  readonly listed: () => Promise<boolean>;
  readonly permitted: () => Promise<boolean>;
}

function accessHolderAuthority(
  access: ProjectAccess,
  caller: Principal,
  held: AccessHeld,
): AccessHolderAuthority {
  switch (held.level) {
    case "Site":
      return {
        namespace: projectAccessSiteNamespace,
        object: projectAccessSiteObject,
        relation: accessSiteAuthorityRelations[held.authority],
        place: accessSitePlace,
        named: accessSiteGroups,
        tenantsNamed: true,
        admitted: accessSiteAuthorityAdmits[held.authority],
        listed: () => accessSiteAuthoritiesListed(access, caller),
        permitted: async () =>
          (await access.authorizeSite(caller, "ManageSiteAuthorities")) !==
          undefined,
      };
    case "Tenant":
      return {
        namespace: projectAccessTenantNamespace,
        object: projectAccessTenantObject(held.tenant),
        relation: accessTenantAuthorityRelations[held.authority],
        place: accessTenantPlace(held.tenant),
        named: accessTenantGroups,
        tenantsNamed: false,
        admitted: {
          groups: accessTenantAuthorityAdmits[held.authority],
          tenants: false,
        },
        listed: () =>
          accessTenantAuthoritiesListed(access, caller, held.tenant),
        permitted: () =>
          accessTenantHeld(
            access,
            caller,
            held.tenant,
            accessTenantAuthorityKinds[held.authority],
          ),
      };
    case "Project":
      return {
        namespace: projectAccessNamespace,
        object: projectAccessObject(held.partition),
        relation: accessProjectAuthorityRelations[held.authority],
        place: accessProjectPlace(held.partition),
        named: accessProjectGroups,
        tenantsNamed: false,
        admitted: {
          groups: accessProjectAuthorityAdmits[held.authority],
          tenants: false,
        },
        listed: () =>
          accessProjectAuthoritiesListed(access, caller, held.partition),
        permitted: () =>
          accessProjectHeld(
            access,
            caller,
            held.partition,
            "ManageProjectAuthorities",
          ),
      };
  }
}

function accessHolderSubject(
  settings: AccessAuthorityHoldersSettings,
  authority: AccessHolderAuthority,
  holder: AccessHolder,
  verb: "write" | "remove",
): ProjectGrantSubject | undefined {
  switch (holder.holder) {
    case "Person":
      return {
        subject: "Principal",
        principal: oidcPrincipal(settings.issuer, holder.subject),
      };
    case "Group":
      return (
        verb === "write"
          ? authority.admitted.groups.includes(holder.group)
          : authority.named.includes(holder.group)
      )
        ? accessGroupHolder(authority.place, holder.group)
        : undefined;
    case "Tenant":
      return (
        verb === "write" ? authority.admitted.tenants : authority.tenantsNamed
      )
        ? accessGroupHolder(accessTenantPlace(holder.tenant), "TenantAdmins")
        : undefined;
  }
}

async function accessTenantSited(
  ports: AccessAuthorityHoldersPorts,
  settings: AccessAuthorityHoldersSettings,
  tenant: TenantId,
): Promise<boolean> {
  const links = await accessTuplesRead(
    ports.tuples,
    accessBudget(settings.bounds),
    {
      query: "Object",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
      relation: tenantSiteRelation,
    },
  );
  return links.some(
    ({ subject }) =>
      subject.subject === "Set" &&
      subject.namespace === projectAccessSiteNamespace &&
      subject.object === projectAccessSiteObject &&
      subject.relation === accessTupleLinkRelation,
  );
}

function accessHolderChanged(
  ports: AccessAuthorityHoldersPorts,
  settings: AccessAuthorityHoldersSettings,
  verb: "write" | "remove",
) {
  return async (
    caller: Principal,
    held: AccessHeld,
  ): Promise<AccessHolderChange> => {
    const authority = accessHolderAuthority(ports.access, caller, held);
    if (!(await authority.listed())) return "Absent";
    if (!(await authority.permitted())) return "Refused";
    const holder = accessHolderSubject(settings, authority, held.holder, verb);
    if (holder === undefined) return "NotAdmitted";
    if (
      verb === "write" &&
      held.holder.holder === "Tenant" &&
      !(await accessTenantSited(ports, settings, held.holder.tenant))
    )
      return "Absent";
    await ports.grants[verb]({
      namespace: authority.namespace,
      object: authority.object,
      relation: authority.relation,
      holder,
    });
    return "Changed";
  };
}

export function accessAuthorityHolders(
  ports: AccessAuthorityHoldersPorts,
  settings: AccessAuthorityHoldersSettings,
): AccessAuthorityHolders {
  if (settings.issuer.length === 0)
    throw new RangeError("access authority holders: the issuer is empty");
  return {
    holderAdded: accessHolderChanged(ports, settings, "write"),
    holderRemoved: accessHolderChanged(ports, settings, "remove"),
  };
}
