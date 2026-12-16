import {
  accessProjectAuthorities,
  accessProjectGroups,
  accessSiteAuthorities,
  accessSiteGroups,
  accessTenantAuthorities,
  accessTenantGroups,
  type AccessAuthorityPerson,
  type AccessGroup,
  type AccessProjectAuthorities,
  type AccessProjectAuthority,
  type AccessSiteAuthorities,
  type AccessSiteAuthority,
  type AccessTenantAuthorities,
  type AccessTenantAuthority,
} from "../contract/accessPlane.ts";
import type { AccessDirectory } from "./accessDirectory.ts";
import {
  accessAccountsNamed,
  accessBudget,
  accessProjectHeld,
  accessTenantHeld,
  accessTuplesRead,
  type AccessBudget,
  type AccessPlaneBounds,
  type AccessTuple,
  type AccessTupleReader,
  type AccessTupleSubject,
} from "./accessPlane.ts";
import { oidcPrincipalSubject, type Principal } from "./principal.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessObjectTenant,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
} from "./projectAccess.ts";
import type {
  ProjectAuthorityRelation,
  ProjectGrantHolderRelation,
  ProjectGrantSubject,
  SiteAuthorityRelation,
  TenantAuthorityRelation,
} from "./projectGrant.ts";
import type { Partition, TenantId } from "./projectStore.ts";

export interface AccessAuthoritiesPorts {
  readonly access: ProjectAccess;
  readonly tuples: AccessTupleReader;
  readonly directory?: AccessDirectory | undefined;
}

export interface AccessAuthoritiesSettings {
  readonly issuer: string;
  readonly bounds: AccessPlaneBounds;
}

export interface AccessAuthorities {
  siteAuthorities(
    caller: Principal,
  ): Promise<AccessSiteAuthorities | undefined>;
  tenantAuthorities(
    caller: Principal,
    tenant: TenantId,
  ): Promise<AccessTenantAuthorities | undefined>;
  projectAuthorities(
    caller: Principal,
    partition: Partition,
  ): Promise<AccessProjectAuthorities | undefined>;
}

export const accessSiteAuthorityRelations: Readonly<
  Record<AccessSiteAuthority, SiteAuthorityRelation>
> = {
  AccountCreators: "account_creators",
  TenantCreators: "tenant_creators",
  AuthorityManagers: "authority_managers",
};

export const accessTenantAuthorityRelations: Readonly<
  Record<AccessTenantAuthority, TenantAuthorityRelation>
> = {
  AdminGranters: "admin_granters",
  MemberGranters: "member_granters",
  HostedRunsGranters: "hosted_execution_granters",
  PersonalRunnersGranters: "personal_runners_granters",
  UnscopedChatGranters: "unscoped_chat_granters",
  AuthorityManagers: "authority_managers",
};

export const accessProjectAuthorityRelations: Readonly<
  Record<AccessProjectAuthority, ProjectAuthorityRelation>
> = {
  AdminGranters: "admin_granters",
  DeveloperGranters: "developer_granters",
  DispatcherGranters: "dispatcher_granters",
  ViewerGranters: "viewer_granters",
  AuthorityManagers: "authority_managers",
};

export const accessGroupHolders: Readonly<
  Record<
    AccessGroup,
    {
      readonly namespace: string;
      readonly relation: ProjectGrantHolderRelation;
    }
  >
> = {
  SiteAdmins: { namespace: projectAccessSiteNamespace, relation: "admins" },
  TenantAdmins: { namespace: projectAccessTenantNamespace, relation: "admins" },
  TenantMembers: {
    namespace: projectAccessTenantNamespace,
    relation: "members",
  },
  ProjectAdmins: { namespace: projectAccessNamespace, relation: "admins" },
  ProjectDevelopers: {
    namespace: projectAccessNamespace,
    relation: "developers",
  },
};

export type AccessAuthorityPlace = Readonly<Record<string, string>>;

type AccessSetSubject = Extract<
  AccessTupleSubject,
  { readonly subject: "Set" }
>;

export function accessGroupHolder(
  place: AccessAuthorityPlace,
  group: AccessGroup,
): Extract<ProjectGrantSubject, { readonly subject: "Holders" }> {
  const { namespace, relation } = accessGroupHolders[group];
  const object = place[namespace];
  if (object === undefined)
    throw new RangeError(`access authorities: ${group} is not named here`);
  return { subject: "Holders", namespace, object, relation };
}

export function accessGroupSubject(
  place: AccessAuthorityPlace,
  group: AccessGroup,
): AccessSetSubject {
  return { ...accessGroupHolder(place, group), subject: "Set" };
}

interface AccessAuthorityLevel<
  Authority extends string,
  Group extends AccessGroup,
> {
  readonly namespace: string;
  readonly object: string;
  readonly authorities: readonly Authority[];
  readonly relations: Readonly<Record<Authority, string>>;
  readonly groups: readonly Group[];
  readonly place: AccessAuthorityPlace;
}

interface AccessAuthorityRead<
  Authority extends string,
  Group extends AccessGroup,
> {
  readonly authority: Authority;
  readonly people: AccessAuthorityPerson[];
  readonly groups: Group[];
  readonly others: readonly AccessSetSubject[];
  readonly otherIssuers: number;
}

function accessSetKey(set: AccessSetSubject): string {
  return JSON.stringify([set.namespace, set.object, set.relation]);
}

export function accessAuthorityHolders(tuples: readonly AccessTuple[]): {
  readonly principals: readonly string[];
  readonly sets: ReadonlyMap<string, AccessSetSubject>;
} {
  const principals = new Set<string>();
  const sets = new Map<string, AccessSetSubject>();
  for (const { subject } of tuples)
    if (subject.subject === "Id") principals.add(subject.id);
    else sets.set(accessSetKey(subject), subject);
  return { principals: [...principals].sort(), sets };
}

function accessAuthorityNamed<
  Authority extends string,
  Group extends AccessGroup,
>(
  level: AccessAuthorityLevel<Authority, Group>,
  authority: Authority,
  tuples: readonly AccessTuple[],
  named: (principal: string) => AccessAuthorityPerson | undefined,
): AccessAuthorityRead<Authority, Group> {
  const { principals, sets } = accessAuthorityHolders(tuples);
  const groupKeys = new Map(
    level.groups.map(
      (group) =>
        [accessSetKey(accessGroupSubject(level.place, group)), group] as const,
    ),
  );
  const people = principals.flatMap((principal) => named(principal) ?? []);
  return {
    authority,
    people,
    groups: level.groups.filter((group) =>
      sets.has(accessSetKey(accessGroupSubject(level.place, group))),
    ),
    others: [...sets.entries()].flatMap(([key, set]) =>
      groupKeys.has(key) ? [] : [set],
    ),
    otherIssuers: principals.length - people.length,
  };
}

export function accessAuthorityPerson(
  issuer: string,
  caller: Principal,
  principal: string,
): AccessAuthorityPerson | undefined {
  const subject = oidcPrincipalSubject(issuer, principal);
  return subject === undefined
    ? undefined
    : { subject, mine: principal === caller };
}

export async function accessAuthorityPeopleAccounts(
  directory: AccessDirectory | undefined,
  lists: readonly (readonly AccessAuthorityPerson[])[],
): Promise<AccessAuthorityPerson[][]> {
  const unique = new Map(
    lists.flatMap((people) => people.map((person) => [person.subject, person])),
  );
  const accounted = new Map(
    (await accessAccountsNamed(directory, [...unique.values()])).map(
      (person) => [person.subject, person] as const,
    ),
  );
  return lists.map((people) =>
    people.map((person) => accounted.get(person.subject) ?? person),
  );
}

async function accessAuthoritiesRead<
  Authority extends string,
  Group extends AccessGroup,
>(
  ports: AccessAuthoritiesPorts,
  settings: AccessAuthoritiesSettings,
  caller: Principal,
  level: AccessAuthorityLevel<Authority, Group>,
): Promise<{
  readonly read: AccessAuthorityRead<Authority, Group>[];
  readonly truncated: boolean;
}> {
  const budget: AccessBudget = accessBudget(settings.bounds);
  const named = (principal: string) =>
    accessAuthorityPerson(settings.issuer, caller, principal);
  const read: AccessAuthorityRead<Authority, Group>[] = [];
  for (const authority of level.authorities)
    read.push(
      accessAuthorityNamed(
        level,
        authority,
        await accessTuplesRead(ports.tuples, budget, {
          query: "Object",
          namespace: level.namespace,
          object: level.object,
          relation: level.relations[authority],
        }),
        named,
      ),
    );
  const accounted = await accessAuthorityPeopleAccounts(
    ports.directory,
    read.map((held) => held.people),
  );
  return {
    read: read.map((held, index) => ({
      ...held,
      people: accounted[index] ?? held.people,
    })),
    truncated: budget.truncated,
  };
}

function accessAuthorityAnswered<
  Authority extends string,
  Group extends AccessGroup,
>(held: AccessAuthorityRead<Authority, Group>) {
  return {
    authority: held.authority,
    people: held.people,
    groups: held.groups,
    unnamed: held.others.length + held.otherIssuers,
  };
}

export function accessSiteHeldTenant(
  set: AccessSetSubject,
): TenantId | undefined {
  const administrators = accessGroupHolders.TenantAdmins;
  return set.namespace === administrators.namespace &&
    set.relation === administrators.relation
    ? projectAccessObjectTenant(set.object)
    : undefined;
}

export const accessSitePlace: AccessAuthorityPlace = {
  [projectAccessSiteNamespace]: projectAccessSiteObject,
};

async function accessSiteAuthoritiesRead(
  ports: AccessAuthoritiesPorts,
  settings: AccessAuthoritiesSettings,
  caller: Principal,
): Promise<AccessSiteAuthorities> {
  const { read, truncated } = await accessAuthoritiesRead(
    ports,
    settings,
    caller,
    {
      namespace: projectAccessSiteNamespace,
      object: projectAccessSiteObject,
      authorities: accessSiteAuthorities,
      relations: accessSiteAuthorityRelations,
      groups: accessSiteGroups,
      place: accessSitePlace,
    },
  );
  return {
    authorities: read.map((held) => {
      const tenants = held.others.flatMap(
        (set) => accessSiteHeldTenant(set) ?? [],
      );
      return {
        ...accessAuthorityAnswered(held),
        tenants: [...tenants].sort(),
        unnamed: held.others.length - tenants.length + held.otherIssuers,
      };
    }),
    truncated,
  };
}

export function accessTenantPlace(tenant: TenantId): AccessAuthorityPlace {
  return {
    ...accessSitePlace,
    [projectAccessTenantNamespace]: projectAccessTenantObject(tenant),
  };
}

export function accessProjectPlace(partition: Partition): AccessAuthorityPlace {
  return {
    ...accessTenantPlace(partition.tenant),
    [projectAccessNamespace]: projectAccessObject(partition),
  };
}

async function accessTenantAuthoritiesRead(
  ports: AccessAuthoritiesPorts,
  settings: AccessAuthoritiesSettings,
  caller: Principal,
  tenant: TenantId,
): Promise<AccessTenantAuthorities> {
  const { read, truncated } = await accessAuthoritiesRead(
    ports,
    settings,
    caller,
    {
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
      authorities: accessTenantAuthorities,
      relations: accessTenantAuthorityRelations,
      groups: accessTenantGroups,
      place: accessTenantPlace(tenant),
    },
  );
  return {
    tenant,
    authorities: read.map(accessAuthorityAnswered),
    truncated,
  };
}

async function accessProjectAuthoritiesRead(
  ports: AccessAuthoritiesPorts,
  settings: AccessAuthoritiesSettings,
  caller: Principal,
  partition: Partition,
): Promise<AccessProjectAuthorities> {
  const object = projectAccessObject(partition);
  const { read, truncated } = await accessAuthoritiesRead(
    ports,
    settings,
    caller,
    {
      namespace: projectAccessNamespace,
      object,
      authorities: accessProjectAuthorities,
      relations: accessProjectAuthorityRelations,
      groups: accessProjectGroups,
      place: accessProjectPlace(partition),
    },
  );
  return {
    tenant: partition.tenant,
    project: partition.project,
    authorities: read.map(accessAuthorityAnswered),
    truncated,
  };
}

export async function accessSiteAuthoritiesListed(
  access: ProjectAccess,
  caller: Principal,
): Promise<boolean> {
  return (
    (await access.authorizeSite(caller, "ManageSiteAuthorities")) !== undefined
  );
}

export async function accessTenantAuthoritiesListed(
  access: ProjectAccess,
  caller: Principal,
  tenant: TenantId,
): Promise<boolean> {
  return (
    (await accessTenantHeld(
      access,
      caller,
      tenant,
      "ManageTenantAuthorities",
    )) ||
    (await accessTenantHeld(
      access,
      caller,
      tenant,
      "ManageSiteHeldAuthorities",
    ))
  );
}

export function accessProjectAuthoritiesListed(
  access: ProjectAccess,
  caller: Principal,
  partition: Partition,
): Promise<boolean> {
  return accessProjectHeld(
    access,
    caller,
    partition,
    "ManageProjectAuthorities",
  );
}

export function accessAuthorities(
  ports: AccessAuthoritiesPorts,
  settings: AccessAuthoritiesSettings,
): AccessAuthorities {
  if (settings.issuer.length === 0)
    throw new RangeError("access authorities: the issuer is empty");
  return {
    siteAuthorities: async (caller) =>
      (await accessSiteAuthoritiesListed(ports.access, caller))
        ? accessSiteAuthoritiesRead(ports, settings, caller)
        : undefined,
    tenantAuthorities: async (caller, tenant) =>
      (await accessTenantAuthoritiesListed(ports.access, caller, tenant))
        ? accessTenantAuthoritiesRead(ports, settings, caller, tenant)
        : undefined,
    projectAuthorities: async (caller, partition) =>
      (await accessProjectAuthoritiesListed(ports.access, caller, partition))
        ? accessProjectAuthoritiesRead(ports, settings, caller, partition)
        : undefined,
  };
}
