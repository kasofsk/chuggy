import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import {
  allProjectAccessKinds,
  projectAccessObject,
} from "../../src/interpreter/projectAccess.ts";
import { oidcPrincipal } from "../../src/interpreter/principal.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessClaims,
  spicedbHarnessCommand,
  spicedbHarnessIssuer,
  spicedbHarnessListed,
  spicedbHarnessPartition,
  spicedbHarnessRoleKinds,
  spicedbHarnessSuite,
} from "./harness.ts";

spicedbHarnessSuite();

const access = spicedbHarnessAccess();

const provision = (environment: Readonly<Record<string, string>>) =>
  spicedbHarnessCommand("src/roots/provisionProjectAccess.ts", environment);

test("a granted relation is one the API's own port then answers for", async () => {
  const partition = spicedbHarnessPartition("provision");
  const granted = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_SUBJECT: "provisioned",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_PROJECT: partition.project,
    CHUG_PROVISION_RELATION: "developers",
  });
  assert.equal(granted.code, 0, granted.output);
  const principal = oidcPrincipal(spicedbHarnessIssuer, "provisioned");
  assert.notEqual(
    await access.authorize(principal, partition, "Mutate"),
    undefined,
    granted.output,
  );
  const revoked = await provision({
    CHUG_PROVISION_ACTION: "revoke",
    CHUG_PROVISION_SUBJECT: "provisioned",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_PROJECT: partition.project,
    CHUG_PROVISION_RELATION: "developers",
  });
  assert.equal(revoked.code, 0, revoked.output);
  assert.equal(
    await access.authorize(principal, partition, "Mutate"),
    undefined,
  );
});

test("a tenant grant and the project's tenant relation compose to project access", async () => {
  const partition = spicedbHarnessPartition("provision-tenant");
  const onTenant = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_SUBJECT: "tenant-provisioned",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_RELATION: "admins",
  });
  assert.equal(onTenant.code, 0, onTenant.output);
  const inherited = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_PROJECT: partition.project,
    CHUG_PROVISION_RELATION: "tenant",
  });
  assert.equal(inherited.code, 0, inherited.output);
  const principal = oidcPrincipal(spicedbHarnessIssuer, "tenant-provisioned");
  for (const kind of allProjectAccessKinds)
    assert.equal(
      (await access.authorize(principal, partition, kind)) !== undefined,
      spicedbHarnessRoleKinds.includes(kind),
      kind,
    );
});

test("a person's project grant links the project to its tenant, which then holds the tenant, and a revocation leaves the link", async () => {
  const partition = spicedbHarnessPartition("provision-link");
  const person = {
    CHUG_PROVISION_SUBJECT: "linked",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_PROJECT: partition.project,
    CHUG_PROVISION_RELATION: "developers",
  };
  const claims = spicedbHarnessClaims();
  assert.equal(await claims.claimed(partition.tenant), false);
  const granted = await provision({
    ...person,
    CHUG_PROVISION_ACTION: "grant",
  });
  assert.equal(granted.code, 0, granted.output);
  assert.equal(await claims.claimed(partition.tenant), true, granted.output);
  const onTenant = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_SUBJECT: "linked-admin",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_RELATION: "admins",
  });
  assert.equal(onTenant.code, 0, onTenant.output);
  const tenantAdmin = oidcPrincipal(spicedbHarnessIssuer, "linked-admin");
  assert.notEqual(
    await access.authorize(tenantAdmin, partition, "ManageProjectSelector"),
    undefined,
  );
  const revoked = await provision({
    ...person,
    CHUG_PROVISION_ACTION: "revoke",
  });
  assert.equal(revoked.code, 0, revoked.output);
  assert.notEqual(
    await access.authorize(tenantAdmin, partition, "ManageProjectSelector"),
    undefined,
    revoked.output,
  );
});

test("a project nothing created is granted access anyway", async () => {
  const partition = spicedbHarnessPartition("provision-absent");
  const granted = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_SUBJECT: "early",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_PROJECT: partition.project,
    CHUG_PROVISION_RELATION: "admins",
  });
  assert.equal(granted.code, 0, granted.output);
  assert.notEqual(
    await access.authorize(
      oidcPrincipal(spicedbHarnessIssuer, "early"),
      partition,
      "ManageProjectSelector",
    ),
    undefined,
  );
});

test("a relation the model does not declare is refused before anything is written", async () => {
  const partition = spicedbHarnessPartition("provision-relation");
  const refused = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_SUBJECT: "typo",
    CHUG_PROVISION_TENANT: partition.tenant,
    CHUG_PROVISION_PROJECT: partition.project,
    CHUG_PROVISION_RELATION: "developer",
  });
  assert.equal(refused.code, 1);
  assert.match(refused.output, /is not a project relation/u);
  assert.equal(
    await spicedbHarnessListed({
      namespace: "Project",
      object: projectAccessObject(partition),
    }),
    0,
  );
  assert.equal(await spicedbHarnessClaims().claimed(partition.tenant), false);
});

async function administersSite(subject: string): Promise<boolean> {
  return (
    (await access.authorizeSite(
      oidcPrincipal(spicedbHarnessIssuer, subject),
      "AdministerSite",
    )) !== undefined
  );
}

test("a site grant makes a person the site's administrator, and its revocation takes that back", async () => {
  const site = {
    CHUG_PROVISION_LEVEL: "site",
    CHUG_PROVISION_SUBJECT: `site-admin-${randomUUID()}`,
    CHUG_PROVISION_RELATION: "admins",
  };
  try {
    const granted = await provision({
      ...site,
      CHUG_PROVISION_ACTION: "grant",
    });
    assert.equal(granted.code, 0, granted.output);
    assert.equal(await administersSite(site.CHUG_PROVISION_SUBJECT), true);
  } finally {
    const revoked = await provision({
      ...site,
      CHUG_PROVISION_ACTION: "revoke",
    });
    assert.equal(revoked.code, 0, revoked.output);
  }
  assert.equal(await administersSite(site.CHUG_PROVISION_SUBJECT), false);
});

test("a site grant beside another relation, a tenant or a project, or under another level, writes nothing and says why", async () => {
  const partition = spicedbHarnessPartition("provision-site");
  for (const [refusal, environment] of [
    [
      /writes only CHUG_PROVISION_RELATION=admins/u,
      { CHUG_PROVISION_RELATION: "account_creators" },
    ],
    [
      /CHUG_PROVISION_TENANT must be unset/u,
      { CHUG_PROVISION_TENANT: partition.tenant },
    ],
    [
      /CHUG_PROVISION_PROJECT must be unset/u,
      { CHUG_PROVISION_PROJECT: partition.project },
    ],
    [
      /CHUG_PROVISION_LEVEL must be site or unset/u,
      { CHUG_PROVISION_LEVEL: "tenant" },
    ],
  ] as const) {
    const subject = `site-refused-${randomUUID()}`;
    const refused = await provision({
      CHUG_PROVISION_ACTION: "grant",
      CHUG_PROVISION_LEVEL: "site",
      CHUG_PROVISION_SUBJECT: subject,
      CHUG_PROVISION_RELATION: "admins",
      ...environment,
    });
    assert.equal(refused.code, 1, refused.output);
    assert.match(refused.output, refusal);
    assert.equal(await administersSite(subject), false);
  }
  assert.equal(await spicedbHarnessClaims().claimed(partition.tenant), false);
});

test("a grant of the site's `admins` without the level names no site, so it writes nothing and nobody administers the site", async () => {
  const subject = `site-unnamed-${randomUUID()}`;
  const refused = await provision({
    CHUG_PROVISION_ACTION: "grant",
    CHUG_PROVISION_SUBJECT: subject,
    CHUG_PROVISION_RELATION: "admins",
  });
  assert.equal(refused.code, 1, refused.output);
  assert.match(refused.output, /CHUG_PROVISION_TENANT is required/u);
  assert.equal(await administersSite(subject), false);
});
