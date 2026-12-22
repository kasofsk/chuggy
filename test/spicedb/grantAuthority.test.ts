import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type SiteAccessKind,
  type TenantAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import {
  allProjectGrantRelations,
  allTenantGrantRelations,
  projectAuthorityDefaults,
  projectRelationGrant,
  projectTenantGrant,
  tenantAdministratorGrant,
  tenantAuthorityDefaults,
  tenantSiteRelation,
  type ProjectGrant,
  type ProjectGrantSubject,
} from "../../src/interpreter/projectGrant.ts";
import type { Principal } from "../../src/interpreter/principal.ts";
import {
  asProjectId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessAuthorityHeld,
  spicedbHarnessGrants,
  spicedbHarnessHeldNothing,
  spicedbHarnessPartition,
  spicedbHarnessProjectAuthorities,
  spicedbHarnessSiteDefaults,
  spicedbHarnessSomeone,
  spicedbHarnessSuite,
  spicedbHarnessWithSiteAdministrator,
} from "./harness.ts";

spicedbHarnessSuite();

const access = spicedbHarnessAccess();
const grants = spicedbHarnessGrants();

const tenantGrant = (
  partition: Partition,
  relation: string,
  holder: ProjectGrantSubject,
): ProjectGrant => ({
  namespace: projectAccessTenantNamespace,
  object: projectAccessTenantObject(partition.tenant),
  relation,
  holder,
});

const tenantHolders = (
  partition: Partition,
  relation: "admins" | "members",
): ProjectGrantSubject => ({
  subject: "Holders",
  namespace: projectAccessTenantNamespace,
  object: projectAccessTenantObject(partition.tenant),
  relation,
});

async function written(named: readonly ProjectGrant[]): Promise<void> {
  for (const grant of named) await grants.write(grant);
}

async function defaulted(partition: Partition): Promise<void> {
  await spicedbHarnessSiteDefaults();
  await written([
    projectTenantGrant(partition),
    ...tenantAuthorityDefaults(partition.tenant),
    ...projectAuthorityDefaults(partition),
  ]);
}

async function neighbours(
  partition: Partition,
): Promise<Readonly<Record<string, Principal>>> {
  const sibling = {
    tenant: partition.tenant,
    project: asProjectId(`sibling-${randomUUID()}`),
  };
  await written([
    projectTenantGrant(sibling),
    ...projectAuthorityDefaults(sibling),
  ]);
  const elsewhere = spicedbHarnessPartition("authority-elsewhere");
  await defaulted(elsewhere);
  const otherTenantAdministrator = spicedbHarnessSomeone("other-tenant-admin");
  const siblingAdministrator = spicedbHarnessSomeone("sibling-admin");
  await written([
    tenantAdministratorGrant(otherTenantAdministrator, elsewhere.tenant),
    projectRelationGrant(siblingAdministrator, sibling, "admins"),
  ]);
  return { otherTenantAdministrator, siblingAdministrator };
}

const siteAdministratorKinds: readonly SiteAccessKind[] = [
  "AdministerSite",
  "CreateAccount",
  "CreateTenant",
  "ManageSiteAuthorities",
];

const tenantAdministratorKinds: readonly TenantAccessKind[] = [
  "GrantTenantAdmin",
  "GrantMember",
  "GrantPersonalRunners",
  "GrantUnscopedChat",
  "ManageTenantAuthorities",
];

test("the defaults give each role exactly the authority they say, and nobody else any", async () => {
  const partition = spicedbHarnessPartition("authority-defaults");
  await defaulted(partition);
  const tenantAdministrator = spicedbHarnessSomeone("tenant-admin");
  const projectAdministrator = spicedbHarnessSomeone("project-admin");
  const member = spicedbHarnessSomeone("member");
  const developer = spicedbHarnessSomeone("developer");
  const stranger = spicedbHarnessSomeone("stranger");
  const memberGranter = spicedbHarnessSomeone("member-granter");
  await written([
    tenantAdministratorGrant(tenantAdministrator, partition.tenant),
    projectRelationGrant(projectAdministrator, partition, "admins"),
    tenantGrant(partition, "members", {
      subject: "Principal",
      principal: member,
    }),
    projectRelationGrant(developer, partition, "developers"),
    tenantGrant(partition, "member_granters", {
      subject: "Principal",
      principal: memberGranter,
    }),
  ]);

  await spicedbHarnessWithSiteAdministrator(async (siteAdministrator) => {
    assert.deepEqual(
      await spicedbHarnessAuthorityHeld(siteAdministrator, partition),
      {
        site: siteAdministratorKinds,
        tenant: [
          "GrantHostedExecution",
          "ManageTenantAuthorities",
          "ManageSiteHeldAuthorities",
        ],
        project: ["ManageProjectAuthorities"],
      },
    );
  });
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(tenantAdministrator, partition),
    {
      site: [],
      tenant: tenantAdministratorKinds,
      project: spicedbHarnessProjectAuthorities,
    },
  );
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(projectAdministrator, partition),
    {
      ...spicedbHarnessHeldNothing,
      project: spicedbHarnessProjectAuthorities,
    },
  );
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(memberGranter, partition),
    {
      ...spicedbHarnessHeldNothing,
      tenant: ["GrantMember"],
    },
  );
  for (const [who, principal] of Object.entries({
    member,
    developer,
    stranger,
    ...(await neighbours(partition)),
  }))
    assert.deepEqual(
      await spicedbHarnessAuthorityHeld(principal, partition),
      spicedbHarnessHeldNothing,
      who,
    );
});

test("a tenant with no site tuple is not managed from the site, and the site's administrators still grant hosted runs there", async () => {
  await spicedbHarnessSiteDefaults();
  const partition = spicedbHarnessPartition("authority-unsited");
  await written([
    projectTenantGrant(partition),
    ...tenantAuthorityDefaults(partition.tenant).filter(
      (grant) => grant.relation !== tenantSiteRelation,
    ),
    ...projectAuthorityDefaults(partition),
  ]);
  const tenantAdministrator = spicedbHarnessSomeone("unsited-admin");
  await grants.write(
    tenantAdministratorGrant(tenantAdministrator, partition.tenant),
  );
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(tenantAdministrator, partition),
    {
      site: [],
      tenant: tenantAdministratorKinds,
      project: spicedbHarnessProjectAuthorities,
    },
  );
  await spicedbHarnessWithSiteAdministrator(async (siteAdministrator) => {
    const held = await spicedbHarnessAuthorityHeld(
      siteAdministrator,
      partition,
    );
    assert.deepEqual(held.tenant, ["GrantHostedExecution"]);
    assert.deepEqual(held.project, []);
  });
});

test("with no tuple of the new relations nobody holds any authority, a person holding every role included", async () => {
  const partition = spicedbHarnessPartition("authority-none");
  await grants.write(projectTenantGrant(partition));
  const everything = spicedbHarnessSomeone("every-role");
  await written([
    ...allTenantGrantRelations.map((relation) =>
      tenantGrant(partition, relation, {
        subject: "Principal",
        principal: everything,
      }),
    ),
    ...allProjectGrantRelations.map((relation) =>
      projectRelationGrant(everything, partition, relation),
    ),
  ]);
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(everything, partition),
    spicedbHarnessHeldNothing,
  );
  await spicedbHarnessWithSiteAdministrator(async (siteAdministrator) => {
    const held = await spicedbHarnessAuthorityHeld(
      siteAdministrator,
      partition,
    );
    assert.deepEqual(held.tenant, []);
    assert.deepEqual(held.project, []);
  });
});

test("one role's holders are added and removed alone, leaving a person and another role's holders", async () => {
  const partition = spicedbHarnessPartition("authority-holders");
  const administrator = spicedbHarnessSomeone("holders-admin");
  const member = spicedbHarnessSomeone("holders-member");
  const direct = spicedbHarnessSomeone("holders-direct");
  await written([
    tenantAdministratorGrant(administrator, partition.tenant),
    tenantGrant(partition, "members", {
      subject: "Principal",
      principal: member,
    }),
  ]);
  const grantsMember = async (principal: Principal): Promise<boolean> =>
    (await access.authorizeTenant(
      principal,
      partition.tenant,
      "GrantMember",
    )) !== undefined;
  const members = tenantGrant(
    partition,
    "member_granters",
    tenantHolders(partition, "members"),
  );

  await grants.write(members);
  assert.equal(await grantsMember(member), true);
  assert.equal(await grantsMember(administrator), false);
  await grants.remove(members);
  assert.equal(await grantsMember(member), false);

  await written([
    members,
    tenantGrant(
      partition,
      "member_granters",
      tenantHolders(partition, "admins"),
    ),
    tenantGrant(partition, "member_granters", {
      subject: "Principal",
      principal: direct,
    }),
  ]);
  assert.equal(await grantsMember(member), true);
  await grants.remove(members);
  assert.equal(await grantsMember(member), false);
  assert.equal(await grantsMember(administrator), true);
  assert.equal(await grantsMember(direct), true);
});

test("on a project given its defaults a developer and a viewer may not grant `Viewer`, and a developer may while the project's developers hold `viewer_granters`", async () => {
  const partition = spicedbHarnessPartition("authority-viewers");
  await defaulted(partition);
  const developer = spicedbHarnessSomeone("viewers-developer");
  const viewer = spicedbHarnessSomeone("viewers-viewer");
  await written([
    projectRelationGrant(developer, partition, "developers"),
    projectRelationGrant(viewer, partition, "viewers"),
  ]);
  const grantsViewer = async (principal: Principal): Promise<boolean> =>
    (await access.authorize(principal, partition, "GrantViewer")) !== undefined;
  const developers: ProjectGrant = {
    namespace: projectAccessNamespace,
    object: projectAccessObject(partition),
    relation: "viewer_granters",
    holder: {
      subject: "Holders",
      namespace: projectAccessNamespace,
      object: projectAccessObject(partition),
      relation: "developers",
    },
  };
  assert.deepEqual(
    [await grantsViewer(developer), await grantsViewer(viewer)],
    [false, false],
  );
  await grants.write(developers);
  assert.deepEqual(
    [await grantsViewer(developer), await grantsViewer(viewer)],
    [true, false],
  );
  await grants.remove(developers);
  assert.equal(await grantsViewer(developer), false);
});
