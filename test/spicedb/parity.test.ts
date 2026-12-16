/**
 * The SpiceDB adapters answer as the Keto adapters do: both are handed the
 * same writes, every principal asks both every kind, and every listing and
 * claim is compared, before and after a revocation, one project's erasure,
 * and the erasure of the tenant still holding the other.
 *
 * KETO KEEPS ITS TUPLES across cases and, in a reused container, across runs,
 * so a listing is compared only in what names this case's own objects and
 * principals. SpiceDB's are under a token of this suite's own.
 *
 * A DISAGREEMENT IS A FAILURE, named by the question both were asked.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { accessGroupHolders } from "../../src/interpreter/accessAuthorities.ts";
import type {
  AccessTuple,
  AccessTupleQuery,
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
} from "../../src/interpreter/projectAccess.ts";
import type { Principal } from "../../src/interpreter/principal.ts";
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
import type { Partition } from "../../src/interpreter/projectStore.ts";
import type { AccessErasure } from "../../src/interpreter/unrunDeletion.ts";
import {
  ketoHarnessAccess,
  ketoHarnessClaims,
  ketoHarnessErasure,
  ketoHarnessGrants,
  ketoHarnessPartition,
  ketoHarnessSomeone,
  ketoHarnessTuples,
} from "../keto/harness.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessSchema,
  type SpicedbHarnessAdapters,
} from "./harness.ts";

/** One authority's ports, as both adapters implement them. */
interface ParitySide {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
  readonly erasure: AccessErasure;
}

function paritySideKeto(): ParitySide {
  return {
    access: ketoHarnessAccess(),
    claims: ketoHarnessClaims(),
    tuples: ketoHarnessTuples(),
    grants: ketoHarnessGrants(),
    erasure: ketoHarnessErasure(),
  };
}

/** Each namespace's object in one case. */
function parityObjects(partition: Partition): Readonly<Record<string, string>> {
  return {
    [projectAccessNamespace]: projectAccessObject(partition),
    [projectAccessTenantNamespace]: projectAccessTenantObject(partition.tenant),
    [projectAccessSiteNamespace]: projectAccessSiteObject,
  };
}

/** The namespace a schema definition is of. */
const parityNamespaces: Readonly<Record<string, string>> = {
  project: projectAccessNamespace,
  tenant: projectAccessTenantNamespace,
  site: projectAccessSiteNamespace,
};

/**
 * A grant of each group's holders to every relation `schema.zed` declares it
 * on, read from the schema itself so that a group declared somewhere new is
 * written there too.
 */
async function parityGroupGrants(
  partition: Partition,
): Promise<readonly ProjectGrant[]> {
  const objects = parityObjects(partition);
  const grants: ProjectGrant[] = [];
  let definition: string | undefined;
  for (const line of (await spicedbHarnessSchema()).split("\n")) {
    definition = /^definition (\w+) \{/u.exec(line)?.[1] ?? definition;
    const declared = /^\s*relation (\w+): (.*)$/u.exec(line);
    const namespace =
      definition === undefined ? undefined : parityNamespaces[definition];
    if (declared === null || namespace === undefined) continue;
    const [, relation = "", types = ""] = declared;
    const subjects = types.split("|").map((type) => type.trim());
    for (const holders of Object.values(accessGroupHolders)) {
      const type = Object.entries(parityNamespaces).find(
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
interface ParityCase {
  readonly partition: Partition;
  readonly sibling: Partition;
  readonly maker: Principal;
  readonly member: Principal;
  readonly holders: ReadonlyMap<string, Principal>;
  readonly stranger: Principal;
  readonly grants: readonly ProjectGrant[];
}

const parityHolderGrant = (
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

async function parityCase(): Promise<ParityCase> {
  const partition = ketoHarnessPartition("parity");
  const sibling = {
    ...partition,
    project: ketoHarnessPartition("sibling").project,
  };
  const objects = parityObjects(partition);
  const maker = ketoHarnessSomeone("parity-maker");
  const member = ketoHarnessSomeone("parity-member");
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
          : ketoHarnessSomeone(`parity-${namespace}-${relation}`);
      holders.set(`${namespace}#${relation}`, holder);
      grants.push(
        parityHolderGrant(
          namespace,
          objects[namespace] ?? "",
          relation,
          holder,
        ),
      );
    }
  for (const revoked of [maker, member])
    grants.push(
      parityHolderGrant(
        projectAccessTenantNamespace,
        objects[projectAccessTenantNamespace] ?? "",
        "unscoped_chat_revoked",
        revoked,
      ),
    );
  grants.push(...(await parityGroupGrants(partition)));
  return {
    partition,
    sibling,
    maker,
    member,
    holders,
    stranger: ketoHarnessSomeone("parity-stranger"),
    grants,
  };
}

const parityPrincipals = (named: ParityCase): readonly Principal[] => [
  named.maker,
  named.member,
  ...named.holders.values(),
  named.stranger,
];

/** Every kind one principal is granted, at every level. */
async function parityGranted(
  side: ParitySide,
  principal: Principal,
  partition: Partition,
): Promise<readonly string[]> {
  const granted: string[] = [];
  for (const kind of allProjectAccessKinds)
    if ((await side.access.authorize(principal, partition, kind)) !== undefined)
      granted.push(`project ${kind}`);
  for (const kind of allTenantAccessKinds)
    if (
      (await side.access.authorizeTenant(principal, partition.tenant, kind)) !==
      undefined
    )
      granted.push(`tenant ${kind}`);
  for (const kind of allSiteAccessKinds)
    if ((await side.access.authorizeSite(principal, kind)) !== undefined)
      granted.push(`site ${kind}`);
  return granted;
}

/** Whether a tuple names this case's own objects or principals. */
function parityNamesCase(named: ParityCase, tuple: AccessTuple): boolean {
  const objects = parityObjects(named.partition);
  const own = new Set<string>([
    objects[projectAccessNamespace] ?? "",
    objects[projectAccessTenantNamespace] ?? "",
    projectAccessObject(named.sibling),
  ]);
  const principals = new Set<string>(parityPrincipals(named));
  return (
    own.has(tuple.object) ||
    (tuple.subject.subject === "Id"
      ? principals.has(tuple.subject.id)
      : own.has(tuple.subject.object))
  );
}

/** The most pages one listing reads before the case says it never ends. */
const parityPagesMax = 4_096;

/** One listing, read to its end, as the set of what names this case. */
async function parityListed(
  side: ParitySide,
  named: ParityCase,
  query: AccessTupleQuery,
): Promise<readonly string[]> {
  const listed = new Set<string>();
  let token: string | undefined;
  let pages = 0;
  do {
    pages += 1;
    assert.ok(pages <= parityPagesMax, `${JSON.stringify(query)} never ended`);
    const page = await side.tuples.page(query, token);
    for (const tuple of page.tuples)
      if (parityNamesCase(named, tuple)) listed.add(JSON.stringify(tuple));
    token = page.next === "" ? undefined : page.next;
  } while (token !== undefined);
  return [...listed].sort();
}

/** Every listing compared: each object whole and by relation, the tenant's projects, each namespace, and each principal's own. */
function parityQueries(named: ParityCase): readonly AccessTupleQuery[] {
  const objects = parityObjects(named.partition);
  const relations = new Map<string, Set<string>>();
  for (const grant of named.grants)
    relations.set(
      grant.namespace,
      (relations.get(grant.namespace) ?? new Set()).add(grant.relation),
    );
  const queries: AccessTupleQuery[] = [
    { query: "TenantProjects", tenant: named.partition.tenant },
    {
      query: "Object",
      namespace: projectAccessNamespace,
      object: projectAccessObject(named.sibling),
    },
  ];
  for (const [namespace, object] of Object.entries(objects)) {
    queries.push({ query: "Object", namespace, object });
    queries.push({ query: "Namespace", namespace });
    for (const relation of relations.get(namespace) ?? []) {
      queries.push({ query: "Object", namespace, object, relation });
      queries.push({ query: "NamespaceRelation", namespace, relation });
    }
    for (const principal of parityPrincipals(named))
      queries.push({ query: "NamespaceSubject", namespace, principal });
  }
  return queries;
}

/** Asks both sides every question and reports each one they answer differently. */
async function parityCompared(
  keto: ParitySide,
  spicedb: ParitySide,
  named: ParityCase,
  stage: string,
): Promise<void> {
  const disagreements: string[] = [];
  const compare = (
    question: string,
    ketoAnswer: unknown,
    spicedbAnswer: unknown,
  ): void => {
    if (JSON.stringify(ketoAnswer) !== JSON.stringify(spicedbAnswer))
      disagreements.push(
        `${stage}: ${question}: Keto ${JSON.stringify(ketoAnswer)}, SpiceDB ${JSON.stringify(spicedbAnswer)}`,
      );
  };
  for (const principal of parityPrincipals(named))
    for (const partition of [named.partition, named.sibling])
      compare(
        `what ${principal} is granted in ${partition.project}`,
        await parityGranted(keto, principal, partition),
        await parityGranted(spicedb, principal, partition),
      );
  for (const query of parityQueries(named))
    compare(
      `the listing ${JSON.stringify(query)}`,
      await parityListed(keto, named, query),
      await parityListed(spicedb, named, query),
    );
  compare(
    "whether the tenant is claimed",
    await keto.claims.claimed(named.partition.tenant),
    await spicedb.claims.claimed(named.partition.tenant),
  );
  assert.deepEqual(disagreements, []);
}

test("SpiceDB answers every check, listing and claim as Keto does, through a revocation and both erasures", async () => {
  const keto = paritySideKeto();
  const spicedb: SpicedbHarnessAdapters = await spicedbHarnessAdapters();
  const named = await parityCase();
  const siteAdministrator = named.grants.find(
    (grant) =>
      grant.namespace === projectAccessSiteNamespace &&
      grant.relation === "admins" &&
      grant.holder.subject === "Principal",
  );
  assert.ok(siteAdministrator !== undefined);
  try {
    for (const side of [keto, spicedb])
      await side.grants.writeAll(named.grants);
    await parityCompared(keto, spicedb, named, "once written");

    const revoked = named.grants.filter(
      (grant) =>
        grant.holder.subject === "Principal" &&
        grant.holder.principal === named.member &&
        grant.relation === "unscoped_chat_revoked",
    );
    assert.equal(revoked.length, 1);
    for (const side of [keto, spicedb])
      for (const grant of revoked) await side.grants.remove(grant);
    await parityCompared(keto, spicedb, named, "after a revocation");

    for (const side of [keto, spicedb])
      await side.erasure.projectErased(named.partition);
    await parityCompared(keto, spicedb, named, "after the project's erasure");

    for (const side of [keto, spicedb])
      await side.erasure.tenantErased(named.partition.tenant);
    await parityCompared(keto, spicedb, named, "after the tenant's erasure");
  } finally {
    await keto.grants.remove(siteAdministrator);
    spicedb.client.close();
  }
});
