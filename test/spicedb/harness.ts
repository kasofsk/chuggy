/**
 * What every suite in this directory needs of the SpiceDB `check-spicedb`
 * starts: its endpoints, a token of the suite's own with a schema written
 * under it, each adapter over a client to it, and a case's grants with the
 * bound the gate's shared Keto is listed under.
 *
 * `serve-testing` KEEPS A DATASTORE PER TOKEN, so a suite that writes its
 * schema under a fresh token sees nothing another suite wrote, and a schema
 * that differs from `schema.zed` is written under a token of its own.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { v1 } from "@authzed/authzed-node";

import { spicedbAccessErasure } from "../../src/adapters/spicedb/accessErasure.ts";
import { spicedbAccessTuples } from "../../src/adapters/spicedb/accessTuples.ts";
import {
  spicedbClient,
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
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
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
import type { Principal } from "../../src/interpreter/principal.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import type { AccessErasure } from "../../src/interpreter/unrunDeletion.ts";
import { ketoHarnessPartition, ketoHarnessSomeone } from "../keto/harness.ts";

export const spicedbHarnessEndpointVar = "CHUG_SPICEDB_ENDPOINT";
export const spicedbHarnessReadonlyEndpointVar =
  "CHUG_SPICEDB_READONLY_ENDPOINT";

/** The bound every call a suite makes runs under. */
export const spicedbHarnessTimeoutMs = 2_000;

/** One of the two endpoints, or a failure saying which gate supplies it. */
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

/** A token no other suite or case writes under. */
export function spicedbHarnessToken(): string {
  return `serve-testing-${randomUUID()}`;
}

/** The vendor's own client, for what no adapter asks: writing a schema. */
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

/** The adapter's own schema text, read where the adapter reads it. */
export function spicedbHarnessSchema(): Promise<string> {
  return readFile(spicedbSchemaPath, "utf8");
}

/** `schema.zed` with one relation more on `project`, `extra`, which a principal may hold. */
export async function spicedbHarnessExtraSchema(): Promise<string> {
  const schema = await spicedbHarnessSchema();
  const extended = schema.replace(
    "definition project {",
    "definition project {\n\trelation extra: user\n",
  );
  assert.notEqual(extended, schema, "schema.zed declares no project");
  return extended;
}

/** Writes `schema` under `token`. */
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

/** Every adapter, over one client. */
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

/** Every adapter over the writing endpoint, under a fresh token holding `schema.zed` or the schema a case names. */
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

/** Runs a case over adapters it is handed, closing their client however it ends. */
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

/** Each namespace's object in one case. */
export function spicedbHarnessObjects(
  partition: Partition,
): Readonly<Record<string, string>> {
  return {
    [projectAccessNamespace]: projectAccessObject(partition),
    [projectAccessTenantNamespace]: projectAccessTenantObject(partition.tenant),
    [projectAccessSiteNamespace]: projectAccessSiteObject,
  };
}

/** The namespace a schema definition is of. */
const spicedbHarnessNamespaces: Readonly<Record<string, string>> = {
  project: projectAccessNamespace,
  tenant: projectAccessTenantNamespace,
  site: projectAccessSiteNamespace,
};

/**
 * A grant of each group's holders to every relation `schema.zed` declares it
 * on, read from the schema itself so that a group declared somewhere new is
 * written there too.
 */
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

/** The people one case names, each by the role it is written into. */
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

/** A case of its own: a tenant and two of its projects, a principal in every role, and a grant of every kind the schema declares. */
export async function spicedbHarnessCase(
  label: string,
): Promise<SpicedbHarnessCase> {
  const partition = ketoHarnessPartition(label);
  const sibling = {
    ...partition,
    project: ketoHarnessPartition(`${label}-sibling`).project,
  };
  const objects = spicedbHarnessObjects(partition);
  const maker = ketoHarnessSomeone(`${label}-maker`);
  const member = ketoHarnessSomeone(`${label}-member`);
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
          : ketoHarnessSomeone(`${label}-${namespace}-${relation}`);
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
    stranger: ketoHarnessSomeone(`${label}-stranger`),
    grants,
  };
}

/** Every principal one case names. */
export const spicedbHarnessPrincipals = (
  named: SpicedbHarnessCase,
): readonly Principal[] => [
  named.maker,
  named.member,
  ...named.holders.values(),
  named.stranger,
];

/** Whether a tuple names this case's own objects or principals. */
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

/** The most pages one listing reads before the case says it never ends. */
export const spicedbHarnessListingPagesMax = 4_096;

/** A tuple Keto takes and SpiceDB's schema refuses: the case's project named as a holder of its tenant's `admins`. */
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

/** One reader's listings, each page holding only what names the case. */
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

/** Every tuple naming the case in each namespace a copy lists, read to its end. */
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

/** How a grant is listed, in the form `spicedbHarnessCaseListed` answers. */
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

/** The case's grants on the shared site, which a case removes from Keto itself. */
export function spicedbHarnessSiteGrants(
  named: SpicedbHarnessCase,
): readonly ProjectGrant[] {
  return named.grants.filter(
    (grant) =>
      grant.namespace === projectAccessSiteNamespace &&
      grant.holder.subject === "Principal",
  );
}
