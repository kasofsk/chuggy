import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before } from "node:test";
import { promisify } from "node:util";

import { v1 } from "@authzed/authzed-node";

import { spicedbAccessErasure } from "../../src/adapters/spicedb/accessErasure.ts";
import { spicedbAccessTuples } from "../../src/adapters/spicedb/accessTuples.ts";
import {
  spicedbClient,
  spicedbFullyConsistent,
  spicedbObject,
  spicedbObjectType,
  type SpicedbClient,
} from "../../src/adapters/spicedb/client.ts";
import {
  spicedbProjectAccess,
  spicedbReadiness,
  spicedbSchemaPath,
  spicedbTenantClaims,
} from "../../src/adapters/spicedb/projectAccess.ts";
import { spicedbProjectGrants } from "../../src/adapters/spicedb/projectGrants.ts";
import { accessGroupHolders } from "../../src/interpreter/accessAuthorities.ts";
import type {
  AccessTuple,
  AccessTupleReader,
} from "../../src/interpreter/accessPlane.ts";
import {
  allProjectAccessKinds,
  allSiteAccessKinds,
  allTenantAccessKinds,
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
  type ProjectAccessKind,
  type SiteAccessKind,
  type TenantAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import type { TenantClaims } from "../../src/interpreter/projectCreation.ts";
import {
  allProjectGrantRelations,
  allSiteGrantRelations,
  allTenantGrantRelations,
  projectAuthorityDefaults,
  projectTenantGrant,
  siteAuthorityDefaults,
  tenantMakerGrants,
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
} from "../../src/interpreter/projectStore.ts";
import type { AccessErasure } from "../../src/interpreter/unrunDeletion.ts";

export const spicedbHarnessEndpointVar = "CHUG_SPICEDB_ENDPOINT";
export const spicedbHarnessReadonlyEndpointVar =
  "CHUG_SPICEDB_READONLY_ENDPOINT";

export const spicedbHarnessTimeoutMs = 2_000;

export const spicedbHarnessUnreachable = "127.0.0.1:1";

export const spicedbHarnessIssuer = "https://accounts.spicedb.test";

export function spicedbHarnessEndpoint(
  variable: string = spicedbHarnessEndpointVar,
): string {
  const endpoint = process.env[variable];
  if (endpoint === undefined || endpoint === "")
    throw new Error(
      `${variable} is unset; this suite is run by .chug/tasks/check-spicedb.sh, which starts SpiceDB and sets it`,
    );
  return endpoint;
}

export function spicedbHarnessToken(): string {
  return `serve-testing-${randomUUID()}`;
}

export function spicedbHarnessVendorClient(
  token: string,
  variable: string = spicedbHarnessEndpointVar,
): v1.ZedClientInterface {
  return v1.NewClient(
    token,
    spicedbHarnessEndpoint(variable),
    v1.ClientSecurity.INSECURE_PLAINTEXT_CREDENTIALS,
  );
}

export function spicedbHarnessSchema(): Promise<string> {
  return readFile(spicedbSchemaPath, "utf8");
}

export async function spicedbHarnessExtraSchema(): Promise<string> {
  const schema = await spicedbHarnessSchema();
  const extended = schema.replace(
    "definition project {",
    "definition project {\n\trelation extra: user\n",
  );
  assert.notEqual(extended, schema, "schema.zed declares no project");
  return extended;
}

export async function spicedbHarnessSchemaWritten(
  token: string,
  schema: string,
): Promise<void> {
  const vendor = spicedbHarnessVendorClient(token);
  try {
    await vendor.promises.writeSchema(v1.WriteSchemaRequest.create({ schema }));
  } finally {
    vendor.close();
  }
}

export interface SpicedbHarnessAdapters {
  readonly client: SpicedbClient;
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
  readonly erasure: AccessErasure;
  readonly readiness: { ready(): Promise<boolean> };
}

export function spicedbHarnessAdaptersAt(
  token: string,
  endpoint: string,
): SpicedbHarnessAdapters {
  const client = spicedbClient({
    endpoint,
    key: token,
    requestTimeoutMs: spicedbHarnessTimeoutMs,
  });
  return {
    client,
    access: spicedbProjectAccess(client),
    claims: spicedbTenantClaims(client),
    tuples: spicedbAccessTuples(client),
    grants: spicedbProjectGrants(client),
    erasure: spicedbAccessErasure(client),
    readiness: spicedbReadiness(client),
  };
}

export async function spicedbHarnessAdapters(
  schema?: string,
  variable: string = spicedbHarnessEndpointVar,
): Promise<SpicedbHarnessAdapters & { readonly token: string }> {
  const token = spicedbHarnessToken();
  await spicedbHarnessSchemaWritten(
    token,
    schema ?? (await spicedbHarnessSchema()),
  );
  return {
    token,
    ...spicedbHarnessAdaptersAt(token, spicedbHarnessEndpoint(variable)),
  };
}

export async function spicedbHarnessWith(
  adapters: SpicedbHarnessAdapters | Promise<SpicedbHarnessAdapters>,
  run: (adapters: SpicedbHarnessAdapters) => Promise<void>,
): Promise<void> {
  const opened = await adapters;
  try {
    await run(opened);
  } finally {
    opened.client.close();
  }
}

export function spicedbHarnessObjects(
  partition: Partition,
): Readonly<Record<string, string>> {
  return {
    [projectAccessNamespace]: projectAccessObject(partition),
    [projectAccessTenantNamespace]: projectAccessTenantObject(partition.tenant),
    [projectAccessSiteNamespace]: projectAccessSiteObject,
  };
}

const spicedbHarnessNamespaces: Readonly<Record<string, string>> = {
  project: projectAccessNamespace,
  tenant: projectAccessTenantNamespace,
  site: projectAccessSiteNamespace,
};

async function spicedbHarnessGroupGrants(
  partition: Partition,
): Promise<readonly ProjectGrant[]> {
  const objects = spicedbHarnessObjects(partition);
  const grants: ProjectGrant[] = [];
  let definition: string | undefined;
  for (const line of (await spicedbHarnessSchema()).split("\n")) {
    definition = /^definition (\w+) \{/u.exec(line)?.[1] ?? definition;
    const declared = /^\s*relation (\w+): (.*)$/u.exec(line);
    const namespace =
      definition === undefined
        ? undefined
        : spicedbHarnessNamespaces[definition];
    if (declared === null || namespace === undefined) continue;
    const [, relation = "", types = ""] = declared;
    const subjects = types.split("|").map((type) => type.trim());
    for (const holders of Object.values(accessGroupHolders)) {
      const type = Object.entries(spicedbHarnessNamespaces).find(
        ([, known]) => known === holders.namespace,
      )?.[0];
      const object = objects[holders.namespace];
      if (!subjects.includes(`${type ?? ""}#${holders.relation}`)) continue;
      assert.ok(object !== undefined);
      grants.push({
        namespace,
        object: objects[namespace] ?? "",
        relation,
        holder: {
          subject: "Holders",
          namespace: holders.namespace,
          object,
          relation: holders.relation,
        },
      });
    }
  }
  assert.ok(grants.length > 0, "schema.zed declares no group anywhere");
  return grants;
}

export interface SpicedbHarnessCase {
  readonly partition: Partition;
  readonly sibling: Partition;
  readonly maker: Principal;
  readonly member: Principal;
  readonly holders: ReadonlyMap<string, Principal>;
  readonly stranger: Principal;
  readonly grants: readonly ProjectGrant[];
}

const spicedbHarnessHolderGrant = (
  namespace: string,
  object: string,
  relation: string,
  principal: Principal,
): ProjectGrant => ({
  namespace,
  object,
  relation,
  holder: { subject: "Principal", principal },
});

export async function spicedbHarnessCase(
  label: string,
): Promise<SpicedbHarnessCase> {
  const partition = spicedbHarnessPartition(label);
  const sibling = {
    ...partition,
    project: spicedbHarnessPartition(`${label}-sibling`).project,
  };
  const objects = spicedbHarnessObjects(partition);
  const maker = spicedbHarnessSomeone(`${label}-maker`);
  const member = spicedbHarnessSomeone(`${label}-member`);
  const holders = new Map<string, Principal>();
  const grants: ProjectGrant[] = [
    ...siteAuthorityDefaults(),
    ...tenantMakerGrants(maker, partition.tenant),
    ...projectAuthorityDefaults(partition),
    projectTenantGrant(partition),
    ...projectAuthorityDefaults(sibling),
    projectTenantGrant(sibling),
  ];
  for (const [namespace, relations] of [
    [projectAccessNamespace, allProjectGrantRelations],
    [projectAccessTenantNamespace, allTenantGrantRelations],
    [projectAccessSiteNamespace, allSiteGrantRelations],
  ] as const)
    for (const relation of relations) {
      const holder =
        namespace === projectAccessTenantNamespace && relation === "members"
          ? member
          : spicedbHarnessSomeone(`${label}-${namespace}-${relation}`);
      holders.set(`${namespace}#${relation}`, holder);
      grants.push(
        spicedbHarnessHolderGrant(
          namespace,
          objects[namespace] ?? "",
          relation,
          holder,
        ),
      );
    }
  for (const revoked of [maker, member])
    grants.push(
      spicedbHarnessHolderGrant(
        projectAccessTenantNamespace,
        objects[projectAccessTenantNamespace] ?? "",
        "unscoped_chat_revoked",
        revoked,
      ),
    );
  grants.push(...(await spicedbHarnessGroupGrants(partition)));
  return {
    partition,
    sibling,
    maker,
    member,
    holders,
    stranger: spicedbHarnessSomeone(`${label}-stranger`),
    grants,
  };
}

export const spicedbHarnessPrincipals = (
  named: SpicedbHarnessCase,
): readonly Principal[] => [
  named.maker,
  named.member,
  ...named.holders.values(),
  named.stranger,
];

export function spicedbHarnessNamesCase(
  named: SpicedbHarnessCase,
  tuple: AccessTuple,
): boolean {
  const objects = spicedbHarnessObjects(named.partition);
  const own = new Set<string>([
    objects[projectAccessNamespace] ?? "",
    objects[projectAccessTenantNamespace] ?? "",
    projectAccessObject(named.sibling),
  ]);
  const principals = new Set<string>(spicedbHarnessPrincipals(named));
  return (
    own.has(tuple.object) ||
    (tuple.subject.subject === "Id"
      ? principals.has(tuple.subject.id)
      : own.has(tuple.subject.object))
  );
}

export const spicedbHarnessListingPagesMax = 4_096;

export function spicedbHarnessRefusedGrant(
  named: SpicedbHarnessCase,
): ProjectGrant {
  return {
    namespace: projectAccessTenantNamespace,
    object: projectAccessTenantObject(named.partition.tenant),
    relation: "admins",
    holder: {
      subject: "Object",
      namespace: projectAccessNamespace,
      object: projectAccessObject(named.partition),
    },
  };
}

export function spicedbHarnessCaseReader(
  reader: AccessTupleReader,
  named: SpicedbHarnessCase,
): AccessTupleReader {
  return {
    page: async (query, token) => {
      const page = await reader.page(query, token);
      return {
        ...page,
        tuples: page.tuples.filter((tuple) =>
          spicedbHarnessNamesCase(named, tuple),
        ),
      };
    },
  };
}

export async function spicedbHarnessCaseListed(
  reader: AccessTupleReader,
  named: SpicedbHarnessCase,
): Promise<readonly string[]> {
  const listed = new Set<string>();
  const filtered = spicedbHarnessCaseReader(reader, named);
  for (const namespace of [
    projectAccessNamespace,
    projectAccessTenantNamespace,
    projectAccessSiteNamespace,
  ]) {
    let token: string | undefined;
    let pages = 0;
    do {
      pages += 1;
      assert.ok(
        pages <= spicedbHarnessListingPagesMax,
        `${namespace} never ended`,
      );
      const page = await filtered.page(
        { query: "Namespace", namespace },
        token,
      );
      for (const tuple of page.tuples)
        listed.add(JSON.stringify([namespace, tuple]));
      token = page.next === "" ? undefined : page.next;
    } while (token !== undefined);
  }
  return [...listed].sort();
}

export function spicedbHarnessListedAs(grant: ProjectGrant): string {
  const { holder } = grant;
  const tuple: AccessTuple = {
    object: grant.object,
    relation: grant.relation,
    subject:
      holder.subject === "Principal"
        ? { subject: "Id", id: holder.principal }
        : {
            subject: "Set",
            namespace: holder.namespace,
            object: holder.object,
            relation: holder.subject === "Holders" ? holder.relation : "",
          },
  };
  return JSON.stringify([grant.namespace, tuple]);
}

export function spicedbHarnessSiteGrants(
  named: SpicedbHarnessCase,
): readonly ProjectGrant[] {
  return named.grants.filter(
    (grant) =>
      grant.namespace === projectAccessSiteNamespace &&
      grant.holder.subject === "Principal",
  );
}

export function spicedbHarnessPartition(label: string): Partition {
  const suffix = randomUUID();
  return {
    tenant: asTenantId(`spicedb/${label}-${suffix}`),
    project: asProjectId(`web/${label}-${suffix}`),
  };
}

export function spicedbHarnessSomeone(label: string): Principal {
  return oidcPrincipal(spicedbHarnessIssuer, `${label}-${randomUUID()}`);
}

const spicedbHarnessSuiteToken = spicedbHarnessToken();

const spicedbHarnessSuiteOpened = new Map<string, SpicedbHarnessAdapters>();

export function spicedbHarnessSuite(): void {
  before(async () => {
    await spicedbHarnessSchemaWritten(
      spicedbHarnessSuiteToken,
      await spicedbHarnessSchema(),
    );
  });
  after(() => {
    for (const opened of spicedbHarnessSuiteOpened.values())
      opened.client.close();
    spicedbHarnessSuiteOpened.clear();
  });
}

function spicedbHarnessSuiteAt(endpoint: string): SpicedbHarnessAdapters {
  const known = spicedbHarnessSuiteOpened.get(endpoint);
  if (known !== undefined) return known;
  const opened = spicedbHarnessAdaptersAt(spicedbHarnessSuiteToken, endpoint);
  spicedbHarnessSuiteOpened.set(endpoint, opened);
  return opened;
}

export function spicedbHarnessAccessAt(endpoint: string): ProjectAccess {
  return spicedbHarnessSuiteAt(endpoint).access;
}

export function spicedbHarnessAccess(): ProjectAccess {
  return spicedbHarnessAccessAt(spicedbHarnessEndpoint());
}

export function spicedbHarnessClaims(): TenantClaims {
  return spicedbHarnessSuiteAt(spicedbHarnessEndpoint()).claims;
}

export function spicedbHarnessTuples(): AccessTupleReader {
  return spicedbHarnessSuiteAt(spicedbHarnessEndpoint()).tuples;
}

export function spicedbHarnessReadinessAt(endpoint: string): {
  ready(): Promise<boolean>;
} {
  return spicedbHarnessSuiteAt(endpoint).readiness;
}

export function spicedbHarnessGrants(): ProjectGrantWriter {
  return spicedbHarnessSuiteAt(spicedbHarnessEndpoint()).grants;
}

export function spicedbHarnessErasure(): AccessErasure {
  return spicedbHarnessSuiteAt(spicedbHarnessEndpoint()).erasure;
}

export async function spicedbHarnessVendorAsked<Answer>(
  ask: (vendor: v1.ZedPromiseClientInterface) => Promise<Answer>,
): Promise<Answer> {
  const vendor = spicedbHarnessVendorClient(spicedbHarnessSuiteToken);
  try {
    return await ask(vendor.promises);
  } finally {
    vendor.close();
  }
}

export interface SpicedbHarnessListing {
  readonly namespace: string;
  readonly object: string;
  readonly relation?: string;
  readonly holders?: {
    readonly namespace: string;
    readonly object: string;
    readonly relation: string;
  };
}

export const spicedbHarnessListedMax = 1_000;

export async function spicedbHarnessListed(
  listing: SpicedbHarnessListing,
): Promise<number> {
  const resource = spicedbObject(listing.namespace, listing.object);
  const holders =
    listing.holders === undefined
      ? undefined
      : spicedbObject(listing.holders.namespace, listing.holders.object);
  const answered = await spicedbHarnessVendorAsked((vendor) =>
    vendor.readRelationships(
      v1.ReadRelationshipsRequest.create({
        relationshipFilter: v1.RelationshipFilter.create({
          resourceType: resource.objectType,
          optionalResourceId: resource.objectId,
          optionalRelation: listing.relation ?? "",
          ...(holders === undefined || listing.holders === undefined
            ? {}
            : {
                optionalSubjectFilter: {
                  subjectType: holders.objectType,
                  optionalSubjectId: holders.objectId,
                  optionalRelation: { relation: listing.holders.relation },
                },
              }),
        }),
        consistency: spicedbFullyConsistent,
        optionalLimit: spicedbHarnessListedMax,
      }),
    ),
  );
  assert.ok(
    answered.length < spicedbHarnessListedMax,
    `the listing of ${spicedbObjectType(listing.namespace)} reached its bound`,
  );
  return answered.length;
}

export const spicedbHarnessRoleKinds: readonly ProjectAccessKind[] = [
  "Read",
  "Mutate",
  "DispatchTicket",
  "ManageProjectSelector",
  "OverrideTicketConfig",
  "SkipPlannedEvaluations",
  "MergeProposals",
  "MakeAccessTokens",
  "ChatMetadata",
  "Execute",
  "Administer",
];

export async function spicedbHarnessSiteDefaults(): Promise<void> {
  await spicedbHarnessGrants().writeAll(siteAuthorityDefaults());
}

const spicedbHarnessTenantRoleKinds: readonly TenantAccessKind[] = [
  "AdministerTenant",
  "ExecuteHosted",
  "RegisterPersonalRunner",
  "OpenUnscopedChat",
];

export interface SpicedbHarnessAuthority {
  readonly site: readonly SiteAccessKind[];
  readonly tenant: readonly TenantAccessKind[];
  readonly project: readonly ProjectAccessKind[];
}

export const spicedbHarnessHeldNothing: SpicedbHarnessAuthority = {
  site: [],
  tenant: [],
  project: [],
};

export const spicedbHarnessProjectAuthorities: readonly ProjectAccessKind[] = [
  "GrantProjectAdmin",
  "GrantDeveloper",
  "GrantDispatcher",
  "GrantViewer",
  "ManageProjectAuthorities",
];

export async function spicedbHarnessAuthorityHeld(
  principal: Principal,
  partition: Partition,
): Promise<SpicedbHarnessAuthority> {
  const access = spicedbHarnessAccess();
  const site: SiteAccessKind[] = [];
  for (const kind of allSiteAccessKinds)
    if ((await access.authorizeSite(principal, kind)) !== undefined)
      site.push(kind);
  const tenant: TenantAccessKind[] = [];
  for (const kind of allTenantAccessKinds)
    if (
      !spicedbHarnessTenantRoleKinds.includes(kind) &&
      (await access.authorizeTenant(principal, partition.tenant, kind)) !==
        undefined
    )
      tenant.push(kind);
  const project: ProjectAccessKind[] = [];
  for (const kind of allProjectAccessKinds)
    if (
      !spicedbHarnessRoleKinds.includes(kind) &&
      (await access.authorize(principal, partition, kind)) !== undefined
    )
      project.push(kind);
  return { site, tenant, project };
}

export function spicedbHarnessSiteAdministratorGrant(
  principal: Principal,
): ProjectGrant {
  return {
    namespace: projectAccessSiteNamespace,
    object: projectAccessSiteObject,
    relation: "admins",
    holder: { subject: "Principal", principal },
  };
}

export async function spicedbHarnessWithSiteAdministrator(
  run: (administrator: Principal) => Promise<void>,
): Promise<void> {
  const grants = spicedbHarnessGrants();
  const administrator = spicedbHarnessSomeone("site-admin");
  await grants.write(spicedbHarnessSiteAdministratorGrant(administrator));
  try {
    await run(administrator);
  } finally {
    await grants.remove(spicedbHarnessSiteAdministratorGrant(administrator));
  }
}

export function spicedbHarnessTenantCreatorGrant(
  principal: Principal,
): ProjectGrant {
  return {
    namespace: projectAccessSiteNamespace,
    object: projectAccessSiteObject,
    relation: "tenant_creators",
    holder: { subject: "Principal", principal },
  };
}

export async function spicedbHarnessAsTenantCreator<Answer>(
  principal: Principal,
  run: () => Promise<Answer>,
): Promise<Answer> {
  const grants = spicedbHarnessGrants();
  await grants.write(spicedbHarnessTenantCreatorGrant(principal));
  try {
    return await run();
  } finally {
    await grants.remove(spicedbHarnessTenantCreatorGrant(principal));
  }
}

export async function spicedbHarnessKeyFile<Answer>(
  token: string,
  run: (keyFile: string) => Promise<Answer>,
): Promise<Answer> {
  const directory = await mkdtemp(join(tmpdir(), "spicedb-key-"));
  try {
    const keyFile = join(directory, "key");
    await writeFile(keyFile, `${token}\n`);
    return await run(keyFile);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const spicedbHarnessExecute = promisify(execFile);

export interface SpicedbHarnessCommandRun {
  readonly code: number;
  readonly output: string;
}

export function spicedbHarnessCommand(
  root: string,
  environment: Readonly<Record<string, string>>,
): Promise<SpicedbHarnessCommandRun> {
  return spicedbHarnessKeyFile(spicedbHarnessSuiteToken, async (keyFile) => {
    try {
      const ran = await spicedbHarnessExecute(
        process.execPath,
        ["--experimental-strip-types", root],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            CHUG_PROVISION_ACCESS_AUTHORITY: "spicedb",
            CHUG_PROVISION_SPICEDB_ENDPOINT: spicedbHarnessEndpoint(),
            CHUG_PROVISION_SPICEDB_KEY_FILE: keyFile,
            CHUG_API_OIDC_ISSUER: spicedbHarnessIssuer,
            ...environment,
          },
        },
      );
      return { code: 0, output: ran.stdout };
    } catch (failure) {
      const ran = failure as { code?: number; stderr?: string };
      return { code: ran.code ?? 1, output: ran.stderr ?? "" };
    }
  });
}
