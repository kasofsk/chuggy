import {
  accessProjectRoles,
  accessTenantRoles,
  type AccessProjectPeople,
  type AccessProjectPerson,
  type AccessProjectRole,
  type AccessTenantPeople,
  type AccessTenantPerson,
  type AccessTenantRole,
} from "../contract/accessPlane.ts";
import {
  accessDirectorySubject,
  accessDirectorySubjectsMax,
  type AccessDirectory,
} from "./accessDirectory.ts";
import { oidcPrincipalSubject, type Principal } from "./principal.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessObjectPartition,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
  type ProjectAccessKind,
  type TenantAccessKind,
} from "./projectAccess.ts";
import {
  projectPrincipalGrant,
  projectTenantRelation,
  tenantAdministratorRelation,
  tenantPrincipalGrant,
  type ProjectGrantRelation,
  type ProjectGrantWriter,
  type TenantGrantRelation,
} from "./projectGrant.ts";
import type { Partition, ProjectId, TenantId } from "./projectStore.ts";

export const accessTenantRoleRelations: Readonly<
  Record<AccessTenantRole, TenantGrantRelation>
> = { Admin: "admins", Member: "members" };

export const accessProjectRoleRelations: Readonly<
  Record<AccessProjectRole, ProjectGrantRelation>
> = {
  Admin: "admins",
  Developer: "developers",
  Dispatcher: "dispatchers",
  Viewer: "viewers",
};

export const accessTenantRoleGrantKinds: Readonly<
  Record<AccessTenantRole, TenantAccessKind>
> = { Admin: "GrantTenantAdmin", Member: "GrantMember" };

export const accessProjectRoleGrantKinds: Readonly<
  Record<AccessProjectRole, ProjectAccessKind>
> = {
  Admin: "GrantProjectAdmin",
  Developer: "GrantDeveloper",
  Dispatcher: "GrantDispatcher",
  Viewer: "GrantViewer",
};

export const accessTenantListKinds: readonly TenantAccessKind[] = [
  "AdministerTenant",
  "GrantTenantAdmin",
  "GrantMember",
  "GrantHostedExecution",
  "GrantPersonalRunners",
  "GrantUnscopedChat",
  "ManageTenantAuthorities",
  "ManageSiteHeldAuthorities",
];

export const accessProjectListKinds: readonly ProjectAccessKind[] = [
  "Administer",
  "GrantProjectAdmin",
  "GrantDeveloper",
  "GrantDispatcher",
  "GrantViewer",
  "ManageProjectAuthorities",
];

const accessHostedRunsRelation: TenantGrantRelation = "hosted_execution";

const accessPersonalRunnersRelation: TenantGrantRelation = "personal_runners";

const accessUnscopedChatRevokedRelation: TenantGrantRelation =
  "unscoped_chat_revoked";

export type AccessTupleSubject =
  | { readonly subject: "Id"; readonly id: string }
  | {
      readonly subject: "Set";
      readonly namespace: string;
      readonly object: string;
      readonly relation: string;
    };

export const accessTupleLinkRelation = "";

export interface AccessTuple {
  readonly object: string;
  readonly relation: string;
  readonly subject: AccessTupleSubject;
}

export type AccessTupleQuery =
  | {
      readonly query: "Object";
      readonly namespace: string;
      readonly object: string;
      readonly relation?: string;
    }
  | { readonly query: "TenantProjects"; readonly tenant: TenantId }
  | { readonly query: "Namespace"; readonly namespace: string }
  | {
      readonly query: "NamespaceRelation";
      readonly namespace: string;
      readonly relation: string;
    }
  | {
      readonly query: "NamespaceSubject";
      readonly namespace: string;
      readonly principal: Principal;
    };

export interface AccessTuplePage {
  readonly tuples: readonly AccessTuple[];
  readonly next?: string | undefined;
}

export interface AccessTupleReader {
  page(
    query: AccessTupleQuery,
    token: string | undefined,
  ): Promise<AccessTuplePage>;
}

export interface AccessPlaneBounds {
  readonly pagesMax: number;
  readonly tuplesMax: number;
  readonly projectsMax: number;
  readonly tenantsMax: number;
}

export const accessPlaneBoundsDefault: AccessPlaneBounds = {
  pagesMax: 64,
  tuplesMax: 512,
  projectsMax: 32,
  tenantsMax: 32,
};

export interface AccessPlanePorts {
  readonly access: ProjectAccess;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
  readonly directory?: AccessDirectory | undefined;
}

export interface AccessPlaneSettings {
  readonly issuer: string;
  readonly bounds: AccessPlaneBounds;
}

export type AccessChange =
  "Absent" | "Changed" | "Refused" | "LastTenantAdministrator";

export interface AccessPlane {
  tenantPeople(
    caller: Principal,
    tenant: TenantId,
  ): Promise<AccessTenantPeople | undefined>;
  projectPeople(
    caller: Principal,
    partition: Partition,
  ): Promise<AccessProjectPeople | undefined>;
  tenantRoleGranted(
    caller: Principal,
    tenant: TenantId,
    subject: string,
    role: AccessTenantRole,
  ): Promise<AccessChange>;
  tenantRoleRemoved(
    caller: Principal,
    tenant: TenantId,
    subject: string,
    role: AccessTenantRole,
  ): Promise<AccessChange>;
  projectRoleGranted(
    caller: Principal,
    partition: Partition,
    subject: string,
    role: AccessProjectRole,
  ): Promise<AccessChange>;
  projectRoleRemoved(
    caller: Principal,
    partition: Partition,
    subject: string,
    role: AccessProjectRole,
  ): Promise<AccessChange>;
  tenantHostedRunsGiven(
    caller: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<AccessChange>;
  tenantHostedRunsTaken(
    caller: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<AccessChange>;
  tenantPersonalRunnersGiven(
    caller: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<AccessChange>;
  tenantPersonalRunnersTaken(
    caller: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<AccessChange>;
  tenantUnscopedChatGiven(
    caller: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<AccessChange>;
  tenantUnscopedChatTaken(
    caller: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<AccessChange>;
}

export interface AccessBudget {
  readonly bounds: AccessPlaneBounds;
  pages: number;
  tuples: number;
  truncated: boolean;
}

export function accessBudget(bounds: AccessPlaneBounds): AccessBudget {
  return { bounds, pages: 0, tuples: 0, truncated: false };
}

export async function accessTuplesRead(
  reader: AccessTupleReader,
  budget: AccessBudget,
  query: AccessTupleQuery,
): Promise<readonly AccessTuple[]> {
  const read: AccessTuple[] = [];
  let token: string | undefined;
  do {
    if (budget.pages >= budget.bounds.pagesMax) {
      budget.truncated = true;
      return read;
    }
    budget.pages += 1;
    const page = await reader.page(query, token);
    const room = budget.bounds.tuplesMax - budget.tuples;
    read.push(...page.tuples.slice(0, room));
    budget.tuples += Math.min(room, page.tuples.length);
    if (page.tuples.length > room) {
      budget.truncated = true;
      return read;
    }
    token = page.next === "" ? undefined : page.next;
  } while (token !== undefined);
  return read;
}

function accessRolesHeld<Role extends string>(
  roster: readonly Role[],
  record: Readonly<Record<Role, string>>,
  relations: ReadonlySet<string>,
): Role[] {
  return roster.filter((role) => relations.has(record[role]));
}

interface AccessHolding {
  readonly tenant: Set<string>;
  readonly projects: Map<ProjectId, Set<string>>;
}

function accessHoldings(
  holdings: Map<string, AccessHolding>,
  tuples: readonly AccessTuple[],
  kept: ReadonlySet<string>,
  project: ProjectId | undefined,
): void {
  for (const tuple of tuples) {
    if (tuple.subject.subject !== "Id" || !kept.has(tuple.relation)) continue;
    const holding = holdings.get(tuple.subject.id) ?? {
      tenant: new Set<string>(),
      projects: new Map<ProjectId, Set<string>>(),
    };
    holdings.set(tuple.subject.id, holding);
    if (project === undefined) holding.tenant.add(tuple.relation);
    else
      holding.projects.set(
        project,
        (holding.projects.get(project) ?? new Set<string>()).add(
          tuple.relation,
        ),
      );
  }
}

const accessTenantRelationsListed: ReadonlySet<string> = new Set([
  ...Object.values(accessTenantRoleRelations),
  accessHostedRunsRelation,
  accessPersonalRunnersRelation,
  accessUnscopedChatRevokedRelation,
]);

const accessProjectRelationsListed: ReadonlySet<string> = new Set(
  Object.values(accessProjectRoleRelations),
);

function accessNamed<Person>(
  holdings: ReadonlyMap<string, AccessHolding>,
  issuer: string,
  person: (
    subject: string,
    principal: string,
    holding: AccessHolding,
  ) => Person,
): { readonly people: Person[]; readonly otherIssuers: number } {
  const people: Person[] = [];
  let otherIssuers = 0;
  for (const principal of [...holdings.keys()].sort()) {
    const subject = oidcPrincipalSubject(issuer, principal);
    const holding = holdings.get(principal);
    if (holding === undefined) continue;
    if (subject === undefined) otherIssuers += 1;
    else people.push(person(subject, principal, holding));
  }
  return { people, otherIssuers };
}

export async function accessAccountsNamed<
  Person extends { readonly subject: string },
>(
  directory: AccessDirectory | undefined,
  people: readonly Person[],
): Promise<Person[]> {
  if (directory === undefined) return [...people];
  const asked = [
    ...new Set(
      people
        .map((person) => person.subject)
        .filter((subject) => accessDirectorySubject(subject)),
    ),
  ].slice(0, accessDirectorySubjectsMax);
  const known = new Map(
    (asked.length === 0 ? [] : await directory.accounts(asked)).map(
      (account) => [account.subject.toLowerCase(), account] as const,
    ),
  );
  const askedSet = new Set(asked);
  return people.map((person) => {
    if (accessDirectorySubject(person.subject) && !askedSet.has(person.subject))
      return person;
    const account = known.get(person.subject.toLowerCase());
    if (account === undefined) return { ...person, account: false };
    return {
      ...person,
      account: true,
      ...(account.email === undefined ? {} : { email: account.email }),
      ...(account.githubLogin === undefined
        ? {}
        : { githubLogin: account.githubLogin }),
    };
  });
}

export function accessTenantProjects(
  tenant: TenantId,
  links: readonly AccessTuple[],
  budget: AccessBudget,
): readonly Partition[] {
  const found = new Map<string, Partition>();
  for (const link of links) {
    const partition = projectAccessObjectPartition(link.object);
    if (partition?.tenant === tenant) found.set(partition.project, partition);
  }
  const projects = [...found.values()].sort((one, other) =>
    one.project < other.project ? -1 : 1,
  );
  if (projects.length > budget.bounds.projectsMax) budget.truncated = true;
  return projects.slice(0, budget.bounds.projectsMax);
}

function accessTenantPerson(
  caller: Principal,
  subject: string,
  principal: string,
  holding: AccessHolding,
): AccessTenantPerson {
  return {
    subject,
    mine: principal === caller,
    tenantRoles: accessRolesHeld(
      accessTenantRoles,
      accessTenantRoleRelations,
      holding.tenant,
    ),
    hostedRuns: holding.tenant.has(accessHostedRunsRelation),
    personalRunners: holding.tenant.has(accessPersonalRunnersRelation),
    unscopedChat: !holding.tenant.has(accessUnscopedChatRevokedRelation),
    projects: [...holding.projects.entries()]
      .map(([project, relations]) => ({
        project,
        roles: accessRolesHeld(
          accessProjectRoles,
          accessProjectRoleRelations,
          relations,
        ),
      }))
      .sort((one, other) => (one.project < other.project ? -1 : 1)),
  };
}

async function accessTenantPeopleRead(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
  caller: Principal,
  tenant: TenantId,
): Promise<AccessTenantPeople> {
  const budget = accessBudget(settings.bounds);
  const holdings = new Map<string, AccessHolding>();
  accessHoldings(
    holdings,
    await accessTuplesRead(ports.tuples, budget, {
      query: "Object",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
    }),
    accessTenantRelationsListed,
    undefined,
  );
  const projects = accessTenantProjects(
    tenant,
    await accessTuplesRead(ports.tuples, budget, {
      query: "TenantProjects",
      tenant,
    }),
    budget,
  );
  for (const partition of projects)
    accessHoldings(
      holdings,
      await accessTuplesRead(ports.tuples, budget, {
        query: "Object",
        namespace: projectAccessNamespace,
        object: projectAccessObject(partition),
      }),
      accessProjectRelationsListed,
      partition.project,
    );
  const named = accessNamed(
    holdings,
    settings.issuer,
    (subject, principal, holding) =>
      accessTenantPerson(caller, subject, principal, holding),
  );
  return {
    tenant,
    projects: projects.map((partition) => partition.project),
    people: await accessAccountsNamed(ports.directory, named.people),
    otherIssuers: named.otherIssuers,
    truncated: budget.truncated,
  };
}

export function accessProjectLinked(
  partition: Partition,
  tuples: readonly AccessTuple[],
): boolean {
  const tenantObject = projectAccessTenantObject(partition.tenant);
  return tuples.some(
    (tuple) =>
      tuple.relation === projectTenantRelation &&
      tuple.subject.subject === "Set" &&
      tuple.subject.namespace === projectAccessTenantNamespace &&
      tuple.subject.object === tenantObject &&
      tuple.subject.relation === accessTupleLinkRelation,
  );
}

async function accessProjectPeopleRead(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
  caller: Principal,
  partition: Partition,
): Promise<AccessProjectPeople> {
  const budget = accessBudget(settings.bounds);
  const projectTuples = await accessTuplesRead(ports.tuples, budget, {
    query: "Object",
    namespace: projectAccessNamespace,
    object: projectAccessObject(partition),
  });
  const holdings = new Map<string, AccessHolding>();
  if (accessProjectLinked(partition, projectTuples))
    accessHoldings(
      holdings,
      await accessTuplesRead(ports.tuples, budget, {
        query: "Object",
        namespace: projectAccessTenantNamespace,
        object: projectAccessTenantObject(partition.tenant),
        relation: tenantAdministratorRelation,
      }),
      new Set([tenantAdministratorRelation]),
      undefined,
    );
  accessHoldings(
    holdings,
    projectTuples,
    accessProjectRelationsListed,
    partition.project,
  );
  const named = accessNamed(
    holdings,
    settings.issuer,
    (subject, principal, holding): AccessProjectPerson => ({
      subject,
      mine: principal === caller,
      tenantAdmin: holding.tenant.has(tenantAdministratorRelation),
      roles: accessRolesHeld(
        accessProjectRoles,
        accessProjectRoleRelations,
        holding.projects.get(partition.project) ?? new Set(),
      ),
    }),
  );
  return {
    tenant: partition.tenant,
    project: partition.project,
    people: await accessAccountsNamed(ports.directory, named.people),
    otherIssuers: named.otherIssuers,
    truncated: budget.truncated,
  };
}

async function accessTenantAdministratorKept(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
  tenant: TenantId,
  principal: Principal,
): Promise<boolean> {
  const holders = (
    await accessTuplesRead(ports.tuples, accessBudget(settings.bounds), {
      query: "Object",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
      relation: tenantAdministratorRelation,
    })
  ).flatMap((tuple) =>
    tuple.subject.subject === "Id" ? [tuple.subject.id] : [],
  );
  return (
    !holders.includes(principal) ||
    holders.some((holder) => holder !== principal)
  );
}

export async function accessTenantHeld(
  access: ProjectAccess,
  caller: Principal,
  tenant: TenantId,
  kind: TenantAccessKind,
): Promise<boolean> {
  return (await access.authorizeTenant(caller, tenant, kind)) !== undefined;
}

export async function accessProjectHeld(
  access: ProjectAccess,
  caller: Principal,
  partition: Partition,
  kind: ProjectAccessKind,
): Promise<boolean> {
  return (await access.authorize(caller, partition, kind)) !== undefined;
}

export async function accessTenantListed(
  access: ProjectAccess,
  caller: Principal,
  tenant: TenantId,
): Promise<boolean> {
  for (const kind of accessTenantListKinds)
    if (await accessTenantHeld(access, caller, tenant, kind)) return true;
  return false;
}

async function accessProjectListed(
  access: ProjectAccess,
  caller: Principal,
  partition: Partition,
): Promise<boolean> {
  for (const kind of accessProjectListKinds)
    if (await accessProjectHeld(access, caller, partition, kind)) return true;
  return false;
}

async function accessTenantChangeRefused(
  access: ProjectAccess,
  caller: Principal,
  tenant: TenantId,
  kind: TenantAccessKind,
): Promise<AccessChange | undefined> {
  if (!(await accessTenantListed(access, caller, tenant))) return "Absent";
  return (await accessTenantHeld(access, caller, tenant, kind))
    ? undefined
    : "Refused";
}

function accessTenantChanges(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
): Pick<AccessPlane, "tenantRoleGranted" | "tenantRoleRemoved"> {
  const grantOf = (tenant: TenantId, subject: string, role: AccessTenantRole) =>
    tenantPrincipalGrant({
      issuer: settings.issuer,
      subject,
      tenant,
      relation: accessTenantRoleRelations[role],
    });
  return {
    tenantRoleGranted: async (caller, tenant, subject, role) => {
      const refused = await accessTenantChangeRefused(
        ports.access,
        caller,
        tenant,
        accessTenantRoleGrantKinds[role],
      );
      if (refused !== undefined) return refused;
      await ports.grants.write(grantOf(tenant, subject, role));
      return "Changed";
    },
    tenantRoleRemoved: async (caller, tenant, subject, role) => {
      const refused = await accessTenantChangeRefused(
        ports.access,
        caller,
        tenant,
        accessTenantRoleGrantKinds[role],
      );
      if (refused !== undefined) return refused;
      const grant = grantOf(tenant, subject, role);
      if (
        grant.holder.subject === "Principal" &&
        grant.relation === tenantAdministratorRelation &&
        !(await accessTenantAdministratorKept(
          ports,
          settings,
          tenant,
          grant.holder.principal,
        ))
      )
        return "LastTenantAdministrator";
      await ports.grants.remove(grant);
      return "Changed";
    },
  };
}

function accessTenantGrantChange(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
  relation: TenantGrantRelation,
  kind: TenantAccessKind,
) {
  return (verb: "write" | "remove") =>
    async (
      caller: Principal,
      tenant: TenantId,
      subject: string,
    ): Promise<AccessChange> => {
      const refused = await accessTenantChangeRefused(
        ports.access,
        caller,
        tenant,
        kind,
      );
      if (refused !== undefined) return refused;
      await ports.grants[verb](
        tenantPrincipalGrant({
          issuer: settings.issuer,
          subject,
          tenant,
          relation,
        }),
      );
      return "Changed";
    };
}

function accessHostedRunsChanges(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
): Pick<AccessPlane, "tenantHostedRunsGiven" | "tenantHostedRunsTaken"> {
  const changed = accessTenantGrantChange(
    ports,
    settings,
    accessHostedRunsRelation,
    "GrantHostedExecution",
  );
  return {
    tenantHostedRunsGiven: changed("write"),
    tenantHostedRunsTaken: changed("remove"),
  };
}

function accessPersonalRunnersChanges(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
): Pick<
  AccessPlane,
  "tenantPersonalRunnersGiven" | "tenantPersonalRunnersTaken"
> {
  const changed = accessTenantGrantChange(
    ports,
    settings,
    accessPersonalRunnersRelation,
    "GrantPersonalRunners",
  );
  return {
    tenantPersonalRunnersGiven: changed("write"),
    tenantPersonalRunnersTaken: changed("remove"),
  };
}

function accessUnscopedChatChanges(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
): Pick<AccessPlane, "tenantUnscopedChatGiven" | "tenantUnscopedChatTaken"> {
  const changed = accessTenantGrantChange(
    ports,
    settings,
    accessUnscopedChatRevokedRelation,
    "GrantUnscopedChat",
  );
  return {
    tenantUnscopedChatGiven: changed("remove"),
    tenantUnscopedChatTaken: changed("write"),
  };
}

function accessProjectChanges(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
): Pick<AccessPlane, "projectRoleGranted" | "projectRoleRemoved"> {
  const changed =
    (verb: "write" | "remove") =>
    async (
      caller: Principal,
      partition: Partition,
      subject: string,
      role: AccessProjectRole,
    ): Promise<AccessChange> => {
      if (!(await accessProjectListed(ports.access, caller, partition)))
        return "Absent";
      if (
        !(await accessProjectHeld(
          ports.access,
          caller,
          partition,
          accessProjectRoleGrantKinds[role],
        ))
      )
        return "Refused";
      await ports.grants[verb](
        projectPrincipalGrant({
          issuer: settings.issuer,
          subject,
          tenant: partition.tenant,
          project: partition.project,
          relation: accessProjectRoleRelations[role],
        }),
      );
      return "Changed";
    };
  return {
    projectRoleGranted: changed("write"),
    projectRoleRemoved: changed("remove"),
  };
}

export function accessPlane(
  ports: AccessPlanePorts,
  settings: AccessPlaneSettings,
): AccessPlane {
  if (settings.issuer.length === 0)
    throw new RangeError("access plane: the issuer is empty");
  return {
    tenantPeople: async (caller, tenant) =>
      (await accessTenantListed(ports.access, caller, tenant))
        ? accessTenantPeopleRead(ports, settings, caller, tenant)
        : undefined,
    projectPeople: async (caller, partition) =>
      (await accessProjectListed(ports.access, caller, partition))
        ? accessProjectPeopleRead(ports, settings, caller, partition)
        : undefined,
    ...accessTenantChanges(ports, settings),
    ...accessProjectChanges(ports, settings),
    ...accessHostedRunsChanges(ports, settings),
    ...accessPersonalRunnersChanges(ports, settings),
    ...accessUnscopedChatChanges(ports, settings),
  };
}
