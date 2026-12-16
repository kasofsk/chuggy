/**
 * The SpiceDB adapters against the server `check-spicedb` starts: what they
 * write is what they check and list, what SpiceDB refuses is a fault, and
 * readiness holds exactly where every question is answered as `schema.zed`
 * answers it.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { spicedbAccessPageRelationshipsMax } from "../../src/adapters/spicedb/accessTuples.ts";
import { spicedbIdInputBytesMax } from "../../src/adapters/spicedb/client.ts";
import type {
  AccessTuple,
  AccessTupleQuery,
  AccessTupleReader,
} from "../../src/interpreter/accessPlane.ts";
import {
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessObject,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import { oidcPrincipal } from "../../src/interpreter/principal.ts";
import {
  projectRelationGrant,
  projectTenantGrant,
  tenantAdministratorGrant,
  type ProjectGrant,
} from "../../src/interpreter/projectGrant.ts";
import { asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  spicedbWidestPartition,
  spicedbWidestPrincipal,
} from "../adapters/spicedbFixtures.ts";
import { ketoHarnessPartition, ketoHarnessSomeone } from "../keto/harness.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessAdaptersAt,
  spicedbHarnessEndpoint,
  spicedbHarnessReadonlyEndpointVar,
  spicedbHarnessSchema,
  spicedbHarnessToken,
  spicedbHarnessWith,
} from "./harness.ts";

/** An endpoint nothing listens on, which the kernel refuses at once. */
const spicedbUnreachable = "127.0.0.1:1";

/** Every tuple one listing holds, read to its end. */
async function spicedbListedAll(
  tuples: AccessTupleReader,
  query: AccessTupleQuery,
): Promise<{ readonly tuples: AccessTuple[]; readonly pages: number }> {
  const read: AccessTuple[] = [];
  let token: string | undefined;
  let pages = 0;
  do {
    pages += 1;
    assert.ok(pages <= 64, "the listing never ended");
    const page = await tuples.page(query, token);
    read.push(...page.tuples);
    token = page.next;
  } while (token !== undefined);
  return { tuples: read, pages };
}

const spicedbPrincipalTuple = (grant: ProjectGrant): AccessTuple => {
  assert.equal(grant.holder.subject, "Principal");
  return {
    object: grant.object,
    relation: grant.relation,
    subject: { subject: "Id", id: grant.holder.principal },
  };
};

/** A tenant whose object is exactly the most bytes an ID encodes. */
const spicedbTenantOfMostBytes = asTenantId(`${"€".repeat(254)}xx`);

test("the widest fitting IDs, and one of the most bytes, write, check and list back equal", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const tenantObject = projectAccessTenantObject(spicedbTenantOfMostBytes);
    assert.equal(Buffer.byteLength(tenantObject), spicedbIdInputBytesMax);
    const partition = spicedbWidestPartition();
    const principal = spicedbWidestPrincipal();
    const administrator = tenantAdministratorGrant(
      principal,
      spicedbTenantOfMostBytes,
    );
    const developer = projectRelationGrant(principal, partition, "developers");
    await spicedb.grants.writeAll([administrator, developer]);
    assert.deepEqual(
      await spicedb.access.authorize(principal, partition, "Mutate"),
      memberAuthority(principal),
    );
    assert.deepEqual(
      await spicedb.access.authorizeTenant(
        principal,
        spicedbTenantOfMostBytes,
        "AdministerTenant",
      ),
      memberAuthority(principal),
    );
    for (const [namespace, grant] of [
      ["Project", developer],
      ["Tenant", administrator],
    ] as const)
      assert.deepEqual(
        (
          await spicedbListedAll(spicedb.tuples, {
            query: "Object",
            namespace,
            object: grant.object,
          })
        ).tuples,
        [spicedbPrincipalTuple(grant)],
      );
  });
});

test("a permit the running schema does not declare is a fault, not a refusal", async () => {
  const schema = (await spicedbHarnessSchema()).replace(
    /^\s*permission merge_proposals = .*$/mu,
    "",
  );
  await spicedbHarnessWith(spicedbHarnessAdapters(schema), async (spicedb) => {
    await assert.rejects(
      spicedb.access.authorize(
        ketoHarnessSomeone("undeclared"),
        ketoHarnessPartition("undeclared"),
        "MergeProposals",
      ),
      ProjectAccessUnavailable,
    );
  });
});

test("an unreachable server is a fault on every call, and readiness does not hold", async () => {
  await spicedbHarnessWith(
    spicedbHarnessAdaptersAt(spicedbHarnessToken(), spicedbUnreachable),
    async (spicedb) => {
      const partition = ketoHarnessPartition("unreachable");
      const principal = ketoHarnessSomeone("unreachable");
      await assert.rejects(
        spicedb.access.authorize(principal, partition, "Read"),
        ProjectAccessUnavailable,
      );
      await assert.rejects(
        spicedb.grants.write(projectTenantGrant(partition)),
        ProjectAccessUnavailable,
      );
      await assert.rejects(
        spicedb.tuples.page(
          { query: "TenantProjects", tenant: partition.tenant },
          undefined,
        ),
        ProjectAccessUnavailable,
      );
      assert.equal(await spicedb.readiness.ready(), false);
    },
  );
});

test("a list with one relationship SpiceDB refuses writes none of it", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const partition = ketoHarnessPartition("refused");
    const principal = ketoHarnessSomeone("refused");
    const accepted = projectRelationGrant(principal, partition, "viewers");
    const refused: ProjectGrant = {
      ...projectTenantGrant(partition),
      relation: "viewers",
    };
    await assert.rejects(
      spicedb.grants.writeAll([accepted, refused]),
      ProjectAccessUnavailable,
    );
    assert.equal(
      await spicedb.access.authorize(principal, partition, "Read"),
      undefined,
    );
    assert.deepEqual(
      (
        await spicedbListedAll(spicedb.tuples, {
          query: "Object",
          namespace: "Project",
          object: accepted.object,
        })
      ).tuples,
      [],
    );
  });
});

test("a list naming one relationship twice writes it once", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const partition = ketoHarnessPartition("repeated");
    const grant = projectRelationGrant(
      ketoHarnessSomeone("repeated"),
      partition,
      "viewers",
    );
    await spicedb.grants.writeAll([grant, grant]);
    await spicedb.grants.write(grant);
    assert.deepEqual(
      (
        await spicedbListedAll(spicedb.tuples, {
          query: "Object",
          namespace: "Project",
          object: grant.object,
        })
      ).tuples,
      [spicedbPrincipalTuple(grant)],
    );
  });
});

test("a listing longer than a page is read whole across pages", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const partition = ketoHarnessPartition("pages");
    const grants = Array.from(
      { length: spicedbAccessPageRelationshipsMax + 1 },
      (_, at) =>
        projectRelationGrant(
          oidcPrincipal("https://issuer.test", `viewer-${String(at)}`),
          partition,
          "viewers",
        ),
    );
    await spicedb.grants.writeAll(grants);
    const listed = await spicedbListedAll(spicedb.tuples, {
      query: "Object",
      namespace: "Project",
      object: projectAccessObject(partition),
      relation: "viewers",
    });
    assert.equal(listed.pages, 2);
    assert.deepEqual(
      new Set(listed.tuples.map((tuple) => JSON.stringify(tuple))),
      new Set(
        grants.map((grant) => JSON.stringify(spicedbPrincipalTuple(grant))),
      ),
    );
    assert.equal(listed.tuples.length, grants.length);
  });
});

for (const [why, schema, ready] of [
  ["schema.zed itself", (text: string) => text, true],
  [
    "schema.zed with a comment changed",
    (text: string) =>
      text.replace(
        /^definition project \{$/mu,
        "// a project, as a newer release words it\ndefinition project {",
      ),
    true,
  ],
  [
    "schema.zed with a permission added",
    (text: string) =>
      text.replace(
        /^definition project \{$/mu,
        "definition project {\n\tpermission read_everything = viewers",
      ),
    true,
  ],
  [
    "schema.zed missing a permit",
    (text: string) => text.replace(/^\s*permission chat_metadata = .*$/mu, ""),
    false,
  ],
] as const)
  test(`readiness ${ready ? "holds" : "does not hold"} on ${why}`, async () => {
    const original = await spicedbHarnessSchema();
    const written = schema(original);
    assert.ok(why === "schema.zed itself" || written !== original);
    await spicedbHarnessWith(
      spicedbHarnessAdapters(written),
      async (spicedb) => {
        assert.equal(await spicedb.readiness.ready(), ready);
      },
    );
  });

test("the read-only endpoint answers reads and faults a write", async () => {
  const writing = await spicedbHarnessAdapters();
  const partition = ketoHarnessPartition("read-only");
  const principal = ketoHarnessSomeone("read-only");
  const grant = projectRelationGrant(principal, partition, "viewers");
  try {
    await writing.grants.write(grant);
  } finally {
    writing.client.close();
  }
  await spicedbHarnessWith(
    spicedbHarnessAdaptersAt(
      writing.token,
      spicedbHarnessEndpoint(spicedbHarnessReadonlyEndpointVar),
    ),
    async (readOnly) => {
      assert.deepEqual(
        await readOnly.access.authorize(principal, partition, "Read"),
        memberAuthority(principal),
      );
      assert.equal(await readOnly.claims.claimed(partition.tenant), false);
      assert.deepEqual(
        (
          await spicedbListedAll(readOnly.tuples, {
            query: "NamespaceSubject",
            namespace: "Project",
            principal,
          })
        ).tuples,
        [spicedbPrincipalTuple(grant)],
      );
      assert.equal(await readOnly.readiness.ready(), true);
      await assert.rejects(
        readOnly.grants.write(projectTenantGrant(partition)),
        ProjectAccessUnavailable,
      );
    },
  );
});
