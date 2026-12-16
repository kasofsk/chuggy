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

import type {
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
  type ProjectAccess,
} from "../../src/interpreter/projectAccess.ts";
import type { Principal } from "../../src/interpreter/principal.ts";
import type { TenantClaims } from "../../src/interpreter/projectCreation.ts";
import type { ProjectGrantWriter } from "../../src/interpreter/projectGrant.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import type { AccessErasure } from "../../src/interpreter/unrunDeletion.ts";
import {
  ketoHarnessAccess,
  ketoHarnessClaims,
  ketoHarnessErasure,
  ketoHarnessGrants,
  ketoHarnessTuples,
} from "../keto/harness.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessCase,
  spicedbHarnessListingPagesMax,
  spicedbHarnessNamesCase,
  spicedbHarnessObjects,
  spicedbHarnessPrincipals,
  type SpicedbHarnessAdapters,
  type SpicedbHarnessCase,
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

/** One listing, read to its end, as the set of what names this case. */
async function parityListed(
  side: ParitySide,
  named: SpicedbHarnessCase,
  query: AccessTupleQuery,
): Promise<readonly string[]> {
  const listed = new Set<string>();
  let token: string | undefined;
  let pages = 0;
  do {
    pages += 1;
    assert.ok(
      pages <= spicedbHarnessListingPagesMax,
      `${JSON.stringify(query)} never ended`,
    );
    const page = await side.tuples.page(query, token);
    for (const tuple of page.tuples)
      if (spicedbHarnessNamesCase(named, tuple))
        listed.add(JSON.stringify(tuple));
    token = page.next === "" ? undefined : page.next;
  } while (token !== undefined);
  return [...listed].sort();
}

/** Every listing compared: each object whole and by relation, the tenant's projects, each namespace, and each principal's own. */
function parityQueries(named: SpicedbHarnessCase): readonly AccessTupleQuery[] {
  const objects = spicedbHarnessObjects(named.partition);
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
    for (const principal of spicedbHarnessPrincipals(named))
      queries.push({ query: "NamespaceSubject", namespace, principal });
  }
  return queries;
}

/** Asks both sides every question and reports each one they answer differently. */
async function parityCompared(
  keto: ParitySide,
  spicedb: ParitySide,
  named: SpicedbHarnessCase,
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
  for (const principal of spicedbHarnessPrincipals(named))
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
  const named = await spicedbHarnessCase("parity");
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
