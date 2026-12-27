import {
  accessAbilities,
  type AccessAbilities,
} from "../../src/interpreter/accessAbilities.ts";
import type { AccessDirectory } from "../../src/interpreter/accessDirectory.ts";
import {
  accessPlane,
  accessPlaneBoundsDefault,
  type AccessPlane,
  type AccessPlaneBounds,
  type AccessTuple,
  type AccessTupleQuery,
  type AccessTupleReader,
  accessTupleLinkRelation,
} from "../../src/interpreter/accessPlane.ts";
import {
  accessAuthorities,
  type AccessAuthorities,
} from "../../src/interpreter/accessAuthorities.ts";
import {
  accessCallerTenants,
  type AccessCallerTenantsList,
} from "../../src/interpreter/accessCallerTenants.ts";
import {
  accessAuthorityHolders,
  type AccessAuthorityHolders,
} from "../../src/interpreter/accessAuthorityHolders.ts";
import {
  accessSiteTenants,
  type AccessSiteTenantsList,
} from "../../src/interpreter/accessSiteTenants.ts";
import {
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
  type ProjectAccessKind,
  type SiteAccessKind,
  type TenantAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import type { AccessTenantNameStore } from "../../src/interpreter/accessTenantNames.ts";
import {
  projectTenantGrant,
  type ProjectGrant,
  type ProjectGrantWriter,
} from "../../src/interpreter/projectGrant.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
  type TenantId,
} from "../../src/interpreter/projectStore.ts";
import { projectAccessListingUnasked } from "./projectAccessFixture.ts";

export const accessFixtureIssuer = "https://issuer.invalid";

interface AccessStored extends AccessTuple {
  readonly namespace: string;
}

export interface AccessMemoryState {
  readonly tuples: AccessStored[];
  readonly changes: (readonly ["write" | "remove", ProjectGrant])[];
  readonly batches: (readonly ProjectGrant[])[];
  unavailable: boolean;
  pages: number;
  readonly held: Set<string>;
  readonly asked: (readonly [kind: string, object: string])[];
}

export type AccessMemoryKind =
  | { readonly on: "Site"; readonly kind: SiteAccessKind }
  | {
      readonly on: "Tenant";
      readonly tenant: TenantId;
      readonly kind: TenantAccessKind;
    }
  | {
      readonly on: "Project";
      readonly partition: Partition;
      readonly kind: ProjectAccessKind;
    };

function accessKindObject(kind: AccessMemoryKind): string {
  if (kind.on === "Site") return projectAccessSiteObject;
  return kind.on === "Tenant"
    ? projectAccessTenantObject(kind.tenant)
    : projectAccessObject(kind.partition);
}

function accessHeldKey(principal: Principal, kind: AccessMemoryKind): string {
  return JSON.stringify([
    principal,
    kind.on,
    accessKindObject(kind),
    kind.kind,
  ]);
}

export interface AccessMemory extends AccessMemoryState {
  readonly access: ProjectAccess;
  readonly reader: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
}

export function accessStored(grant: ProjectGrant): AccessStored {
  return {
    namespace: grant.namespace,
    object: grant.object,
    relation: grant.relation,
    subject:
      grant.holder.subject === "Principal"
        ? { subject: "Id", id: grant.holder.principal }
        : {
            subject: "Set",
            namespace: grant.holder.namespace,
            object: grant.holder.object,
            relation:
              grant.holder.subject === "Holders"
                ? grant.holder.relation
                : accessTupleLinkRelation,
          },
  };
}

function accessSame(one: AccessStored, other: AccessStored): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

function accessMatches(stored: AccessStored, query: AccessTupleQuery): boolean {
  if (query.query === "TenantProjects")
    return (
      stored.namespace === projectAccessNamespace &&
      stored.relation === "tenant" &&
      stored.subject.subject === "Set" &&
      stored.subject.namespace === projectAccessTenantNamespace &&
      stored.subject.object === projectAccessTenantObject(query.tenant) &&
      stored.subject.relation === accessTupleLinkRelation
    );
  if (query.query === "Namespace") return stored.namespace === query.namespace;
  if (query.query === "NamespaceRelation")
    return (
      stored.namespace === query.namespace && stored.relation === query.relation
    );
  if (query.query === "NamespaceSubject")
    return (
      stored.namespace === query.namespace &&
      stored.subject.subject === "Id" &&
      stored.subject.id === query.principal
    );
  return (
    stored.namespace === query.namespace &&
    stored.object === query.object &&
    (query.relation === undefined || stored.relation === query.relation)
  );
}

function accessReachable(memory: AccessMemoryState): void {
  if (memory.unavailable)
    throw new ProjectAccessUnavailable("the authority is not there");
}

function accessHolds(
  memory: AccessMemoryState,
  namespace: string,
  object: string,
  relation: string,
  principal: Principal,
): boolean {
  return memory.tuples.some(
    (tuple) =>
      tuple.namespace === namespace &&
      tuple.object === object &&
      tuple.relation === relation &&
      tuple.subject.subject === "Id" &&
      tuple.subject.id === principal,
  );
}

function accessTenantAdmin(
  memory: AccessMemoryState,
  principal: Principal,
  tenant: string,
): boolean {
  return accessHolds(
    memory,
    projectAccessTenantNamespace,
    projectAccessTenantObject(tenant),
    "admins",
    principal,
  );
}

function accessProjectAdmin(
  memory: AccessMemoryState,
  principal: Principal,
  partition: Partition,
): boolean {
  const link = accessStored(projectTenantGrant(partition));
  return (
    accessHolds(
      memory,
      projectAccessNamespace,
      projectAccessObject(partition),
      "admins",
      principal,
    ) ||
    (memory.tuples.some((tuple) => accessSame(tuple, link)) &&
      accessTenantAdmin(memory, principal, partition.tenant))
  );
}

function accessAnswered(
  memory: AccessMemoryState,
  principal: Principal,
  kind: AccessMemoryKind,
  administers: () => boolean,
) {
  accessReachable(memory);
  memory.asked.push([kind.kind, accessKindObject(kind)]);
  const held =
    kind.kind === "Administer" || kind.kind === "AdministerTenant"
      ? administers()
      : memory.held.has(accessHeldKey(principal, kind));
  return Promise.resolve(held ? memberAuthority(principal) : undefined);
}

function accessMemoryAccess(memory: AccessMemoryState): ProjectAccess {
  return {
    authorize: (principal, partition, kind) =>
      accessAnswered(
        memory,
        principal,
        { on: "Project", partition, kind },
        () => accessProjectAdmin(memory, principal, partition),
      ),
    authorizeTenant: (principal, tenant, kind) =>
      accessAnswered(memory, principal, { on: "Tenant", tenant, kind }, () =>
        accessTenantAdmin(memory, principal, tenant),
      ),
    authorizeSite: (principal, kind) =>
      accessAnswered(memory, principal, { on: "Site", kind }, () => false),
    readableProjects: projectAccessListingUnasked,
  };
}

export function accessGiven(
  memory: AccessMemoryState,
  principal: Principal,
  kinds: readonly AccessMemoryKind[],
): void {
  for (const kind of kinds) memory.held.add(accessHeldKey(principal, kind));
}

const accessProjectAuthorityKinds: readonly ProjectAccessKind[] = [
  "GrantProjectAdmin",
  "GrantDeveloper",
  "GrantDispatcher",
  "GrantViewer",
  "ManageProjectAuthorities",
];

export function accessGivenProjectAdministrator(
  memory: AccessMemoryState,
  principal: Principal,
  partition: Partition,
): void {
  accessGiven(
    memory,
    principal,
    accessProjectAuthorityKinds.map((kind) => ({
      on: "Project",
      partition,
      kind,
    })),
  );
}

export function accessGivenTenantAdministrator(
  memory: AccessMemoryState,
  principal: Principal,
  tenant: TenantId,
  projects: readonly Partition[],
): void {
  accessGiven(
    memory,
    principal,
    (
      [
        "GrantTenantAdmin",
        "GrantMember",
        "GrantPersonalRunners",
        "GrantUnscopedChat",
        "ManageTenantAuthorities",
      ] as const
    ).map((kind) => ({ on: "Tenant", tenant, kind })),
  );
  for (const partition of projects)
    accessGivenProjectAdministrator(memory, principal, partition);
}

function accessMemoryReader(
  memory: AccessMemoryState,
  pageTuples: number,
): AccessTupleReader {
  return {
    page: (query, token) => {
      accessReachable(memory);
      memory.pages += 1;
      const matched = memory.tuples.filter((tuple) =>
        accessMatches(tuple, query),
      );
      const offset = Number(token ?? "0");
      const end = offset + pageTuples;
      return Promise.resolve({
        tuples: matched.slice(offset, end),
        next: end < matched.length ? String(end) : "",
      });
    },
  };
}

function accessMemoryStore(
  memory: AccessMemoryState,
  grant: ProjectGrant,
): void {
  const stored = accessStored(grant);
  if (!memory.tuples.some((tuple) => accessSame(tuple, stored)))
    memory.tuples.push(stored);
}

function accessMemoryGrants(memory: AccessMemoryState): ProjectGrantWriter {
  return {
    write: (grant) => {
      accessReachable(memory);
      memory.changes.push(["write", grant]);
      accessMemoryStore(memory, grant);
      return Promise.resolve();
    },
    writeAll: (grants) => {
      accessReachable(memory);
      memory.batches.push(grants);
      for (const grant of grants) accessMemoryStore(memory, grant);
      return Promise.resolve();
    },
    remove: (grant) => {
      accessReachable(memory);
      memory.changes.push(["remove", grant]);
      const stored = accessStored(grant);
      const at = memory.tuples.findIndex((tuple) => accessSame(tuple, stored));
      if (at !== -1) memory.tuples.splice(at, 1);
      return Promise.resolve();
    },
  };
}

export function accessMemory(pageTuples = 2): AccessMemory {
  const state: AccessMemoryState = {
    tuples: [],
    changes: [],
    batches: [],
    unavailable: false,
    pages: 0,
    held: new Set(),
    asked: [],
  };
  return Object.assign(state, {
    access: accessMemoryAccess(state),
    reader: accessMemoryReader(state, pageTuples),
    grants: accessMemoryGrants(state),
  });
}

export function accessMemoryPlane(
  memory: AccessMemory,
  bounds: AccessPlaneBounds = accessPlaneBoundsDefault,
  directory?: AccessDirectory,
): AccessPlane {
  return accessPlane(
    {
      access: memory.access,
      tuples: memory.reader,
      grants: memory.grants,
      directory,
    },
    { issuer: accessFixtureIssuer, bounds },
  );
}

export function accessMemoryAbilities(
  memory: AccessMemory,
  bounds: AccessPlaneBounds = accessPlaneBoundsDefault,
): AccessAbilities {
  return accessAbilities(
    { access: memory.access, tuples: memory.reader },
    { bounds },
  );
}

export function accessMemoryCallerTenants(
  memory: AccessMemory,
  bounds: AccessPlaneBounds = accessPlaneBoundsDefault,
  access: ProjectAccess = memory.access,
  names?: AccessTenantNameStore,
): AccessCallerTenantsList {
  return accessCallerTenants(
    { access, tuples: memory.reader, names },
    { bounds },
  );
}

export interface TenantNameMemory extends AccessTenantNameStore {
  readonly rows: Map<TenantId, string>;
  readonly asked: (readonly TenantId[])[];
}

export function tenantNameMemory(
  rows: Readonly<Record<string, string>> = {},
): TenantNameMemory {
  const held = new Map<TenantId, string>(
    Object.entries(rows).map(([tenant, name]) => [asTenantId(tenant), name]),
  );
  const asked: (readonly TenantId[])[] = [];
  return {
    rows: held,
    asked,
    named: (tenants) => {
      asked.push(tenants);
      return Promise.resolve(
        new Map(
          tenants.flatMap((tenant) => {
            const name = held.get(tenant);
            return name === undefined ? [] : [[tenant, name] as const];
          }),
        ),
      );
    },
    renamed: (tenant, displayName) => {
      held.set(tenant, displayName);
      return Promise.resolve();
    },
  };
}

export function accessFixturePrincipal(subject: string): Principal {
  return oidcPrincipal(accessFixtureIssuer, subject);
}

export function accessFixturePartition(
  tenant: string,
  project: string,
): Partition {
  return { tenant: asTenantId(tenant), project: asProjectId(project) };
}

export function accessMemoryAuthorities(
  memory: AccessMemory,
  bounds: AccessPlaneBounds = accessPlaneBoundsDefault,
  directory?: AccessDirectory,
): AccessAuthorities {
  return accessAuthorities(
    { access: memory.access, tuples: memory.reader, directory },
    { issuer: accessFixtureIssuer, bounds },
  );
}

export function accessMemorySiteTenants(
  memory: AccessMemory,
  bounds: AccessPlaneBounds = accessPlaneBoundsDefault,
  directory?: AccessDirectory,
  names?: AccessTenantNameStore,
): AccessSiteTenantsList {
  return accessSiteTenants(
    { access: memory.access, tuples: memory.reader, directory, names },
    { issuer: accessFixtureIssuer, bounds },
  );
}

export function accessMemoryHolders(
  memory: AccessMemory,
  bounds: AccessPlaneBounds = accessPlaneBoundsDefault,
): AccessAuthorityHolders {
  return accessAuthorityHolders(
    { access: memory.access, tuples: memory.reader, grants: memory.grants },
    { issuer: accessFixtureIssuer, bounds },
  );
}

export function accessTenantAdministratorsNotLink(
  partition: Partition,
): ProjectGrant {
  return {
    ...projectTenantGrant(partition),
    holder: {
      subject: "Holders",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(partition.tenant),
      relation: "admins",
    },
  };
}
