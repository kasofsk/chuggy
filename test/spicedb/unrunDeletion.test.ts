import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { accessOwnerInvitationGrants } from "../../src/interpreter/accessOwnerInvitation.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import { projectCreationGrants } from "../../src/interpreter/projectCreation.ts";
import {
  asProjectId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import type { AccessTupleQuery } from "../../src/interpreter/accessPlane.ts";
import {
  spicedbHarnessClaims,
  spicedbHarnessErasure,
  spicedbHarnessGrants,
  spicedbHarnessIssuer,
  spicedbHarnessListed,
  spicedbHarnessPartition,
  spicedbHarnessSomeone,
  spicedbHarnessSuite,
  spicedbHarnessTuples,
} from "./harness.ts";

spicedbHarnessSuite();

const erasure = spicedbHarnessErasure();
const grants = spicedbHarnessGrants();
const tuples = spicedbHarnessTuples();

async function listed(query: AccessTupleQuery): Promise<number> {
  return (await tuples.page(query, undefined)).tuples.length;
}

function projectTuples(partition: Partition): AccessTupleQuery {
  return {
    query: "Object",
    namespace: projectAccessNamespace,
    object: projectAccessObject(partition),
  };
}

async function workspaceWithProject(label: string): Promise<Partition> {
  const partition = spicedbHarnessPartition(label);
  const subject = `owner-${randomUUID()}`;
  await grants.writeAll([
    ...accessOwnerInvitationGrants(
      spicedbHarnessIssuer,
      partition.tenant,
      subject,
      true,
    ),
    ...projectCreationGrants(
      spicedbHarnessSomeone("creator"),
      partition,
      false,
    ),
  ]);
  return partition;
}

test("a project's erasure removes every tuple on it and nothing of its tenant or of another project", async () => {
  const partition = await workspaceWithProject("project-erased");
  const sibling = { ...partition, project: asProjectId("sibling") };
  await grants.writeAll(
    projectCreationGrants(spicedbHarnessSomeone("creator"), sibling, false),
  );
  assert.ok((await listed(projectTuples(partition))) > 0);
  await erasure.projectErased(partition);
  assert.equal(await listed(projectTuples(partition)), 0);
  assert.ok((await listed(projectTuples(sibling))) > 0);
  assert.equal(await spicedbHarnessClaims().claimed(partition.tenant), true);
});

function siteHeldBy(tenant: string): Promise<number> {
  return spicedbHarnessListed({
    namespace: projectAccessSiteNamespace,
    object: projectAccessSiteObject,
    holders: {
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
      relation: "admins",
    },
  });
}

test("a tenant's erasure removes its tuples, its projects' and its administrators' on the site, so its name is unclaimed, and leaves another tenant's", async () => {
  const partition = await workspaceWithProject("tenant-erased");
  const other = await workspaceWithProject("tenant-kept");
  assert.equal(await siteHeldBy(partition.tenant), 1);
  assert.equal(await spicedbHarnessClaims().claimed(partition.tenant), true);

  await erasure.tenantErased(partition.tenant);

  assert.equal(await spicedbHarnessClaims().claimed(partition.tenant), false);
  assert.equal(
    await listed({
      query: "Object",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(partition.tenant),
    }),
    0,
  );
  assert.equal(await listed(projectTuples(partition)), 0);
  assert.equal(await siteHeldBy(partition.tenant), 0);
  assert.equal(await siteHeldBy(other.tenant), 1);
  assert.equal(await spicedbHarnessClaims().claimed(other.tenant), true);
  assert.ok((await listed(projectTuples(other))) > 0);
  await erasure.tenantErased(partition.tenant);
  assert.equal(await spicedbHarnessClaims().claimed(partition.tenant), false);
});
