import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { postgresProjectCreation } from "../../src/adapters/postgres/projectCreation.ts";
import { postgresProjectDeletion } from "../../src/adapters/postgres/unrunDeletion.ts";
import { apiRole } from "../../src/adapters/postgres/schema.ts";
import { asOperationId } from "../../src/interpreter/operationInbox.ts";
import {
  allProjectAccessKinds,
  allTenantAccessKinds,
  memberAuthority,
  type ProjectAccessKind,
  type TenantAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import {
  projectCreation,
  projectCreationGrants,
  type TenantStanding,
} from "../../src/interpreter/projectCreation.ts";
import { projectDeletion } from "../../src/interpreter/unrunDeletion.ts";
import {
  projectAuthorityDefaults,
  projectPrincipalGrant,
  projectRelationGrant,
  projectTenantGrant,
  tenantAdministratorGrant,
  tenantAuthorityDefaults,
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
import { postgresHarnessRolePool } from "../postgres/harness.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessAsTenantCreator,
  spicedbHarnessAuthorityHeld,
  spicedbHarnessClaims,
  spicedbHarnessErasure,
  spicedbHarnessGrants,
  spicedbHarnessHeldNothing,
  spicedbHarnessIssuer,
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
const apiPool = postgresHarnessRolePool(apiRole);
after(() => apiPool.end());
const store = postgresProjectCreation(apiPool);
const erasure = spicedbHarnessErasure();
const service = projectCreation({
  access,
  claims: spicedbHarnessClaims(),
  store,
  authority: { grants, erasure },
});
const deletion = projectDeletion(
  { access, erasure },
  postgresProjectDeletion(apiPool),
);

function permittedCreate(
  creator: Principal,
  request: ReturnType<typeof namedCreation>,
) {
  return spicedbHarnessAsTenantCreator(creator, () =>
    service.create(creator, request),
  );
}

function namedCreation(label: string) {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 24);
  return {
    tenant: asTenantId(`${label}-${suffix}`),
    project: asProjectId("chuggy"),
    name: "Chuggy",
    operation: asOperationId(`operation-${randomUUID()}`),
  };
}

async function committedOnly(
  creator: Principal,
  request: ReturnType<typeof namedCreation>,
  standing: TenantStanding,
): Promise<void> {
  const answer = await store.create({
    partition: request,
    name: request.name,
    standing,
    reserved: false,
    operation: request.operation,
    authority: memberAuthority(creator),
  });
  assert.equal(answer.outcome, "Created");
}

async function administers(
  principal: Principal,
  partition: Partition,
): Promise<boolean> {
  return (
    (await access.authorizeTenant(
      principal,
      partition.tenant,
      "AdministerTenant",
    )) !== undefined
  );
}

async function held(
  principal: Principal,
  partition: Partition,
): Promise<readonly ProjectAccessKind[]> {
  const found: ProjectAccessKind[] = [];
  for (const kind of allProjectAccessKinds)
    if ((await access.authorize(principal, partition, kind)) !== undefined)
      found.push(kind);
  return found;
}

async function created(
  principal: Principal,
  partition: Partition,
  tenantCreated: boolean,
): Promise<void> {
  await grants.writeAll(
    projectCreationGrants(principal, partition, tenantCreated),
  );
}

test("a new tenant's creator holds every kind on its project and administers the tenant, and nobody else does", async () => {
  const partition = spicedbHarnessPartition("created");
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const stranger = oidcPrincipal(
    spicedbHarnessIssuer,
    `stranger-${randomUUID()}`,
  );
  await created(creator, partition, true);
  assert.deepEqual(await held(creator, partition), allProjectAccessKinds);
  assert.notEqual(
    await access.authorizeTenant(creator, partition.tenant, "AdministerTenant"),
    undefined,
  );
  assert.deepEqual(await held(stranger, partition), []);
  assert.equal(
    await access.authorizeTenant(
      stranger,
      partition.tenant,
      "AdministerTenant",
    ),
    undefined,
  );
});

test("a project added to a tenant that stands is reached through the tenant's administrators", async () => {
  const first = spicedbHarnessPartition("added");
  const second = { ...first, project: asProjectId(`second-${randomUUID()}`) };
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  await created(creator, first, true);
  await created(creator, second, false);
  assert.deepEqual(await held(creator, second), allProjectAccessKinds);
});

test("a replay of a creation whose grants were never written writes them", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const request = namedCreation("unwritten");
  await committedOnly(creator, request, "Unclaimed");
  assert.equal(await administers(creator, request), false);
  assert.equal(
    (await service.create(creator, request)).result,
    "TenantCreationNotPermitted",
  );
  assert.equal(
    (await permittedCreate(creator, request)).result,
    "AlreadyCreated",
  );
  assert.equal(await administers(creator, request), true);
  assert.deepEqual(await held(creator, request), allProjectAccessKinds);
});

test("a replay after the grants are recorded restores no grant an operator revoked", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const request = namedCreation("revoked");
  assert.equal((await permittedCreate(creator, request)).result, "Created");
  await grants.remove(tenantAdministratorGrant(creator, request.tenant));
  assert.equal(await administers(creator, request), false);
  assert.equal(
    (await service.create(creator, request)).result,
    "AlreadyCreated",
  );
  assert.equal(await administers(creator, request), false);
  assert.deepEqual(await held(creator, request), []);
});

test("a tenant an operator granted before its rows exist is not a stranger's to make", async () => {
  const alice = oidcPrincipal(spicedbHarnessIssuer, `alice-${randomUUID()}`);
  const mallory = oidcPrincipal(
    spicedbHarnessIssuer,
    `mallory-${randomUUID()}`,
  );
  const request = namedCreation("granted");
  await grants.write(tenantAdministratorGrant(alice, request.tenant));
  assert.equal((await service.create(mallory, request)).result, "TenantTaken");
  assert.equal(await administers(mallory, request), false);
  const real = { ...namedCreation("real"), tenant: request.tenant };
  assert.equal(await access.authorizeSite(alice, "CreateTenant"), undefined);
  assert.equal((await service.create(alice, real)).result, "Created");
  assert.deepEqual(await held(mallory, real), []);
  assert.deepEqual(await held(alice, real), allProjectAccessKinds);
});

test("a project a person was provisioned on holds its tenant against a stranger asking for it or any other project in it", async () => {
  for (const relation of ["developers", "admins"]) {
    const subject = `bob-${randomUUID()}`;
    const bob = oidcPrincipal(spicedbHarnessIssuer, subject);
    const mallory = oidcPrincipal(
      spicedbHarnessIssuer,
      `mallory-${randomUUID()}`,
    );
    const provisioned = namedCreation(relation);
    for (const grant of [
      projectPrincipalGrant({
        issuer: spicedbHarnessIssuer,
        subject,
        tenant: provisioned.tenant,
        project: provisioned.project,
        relation,
      }),
      projectTenantGrant(provisioned),
    ])
      await grants.write(grant);
    const before = await held(bob, provisioned);
    const other = {
      ...namedCreation(relation),
      tenant: provisioned.tenant,
      project: asProjectId("other"),
    };
    for (const request of [provisioned, other, provisioned])
      assert.equal(
        (await service.create(mallory, request)).result,
        "TenantTaken",
        relation,
      );
    assert.equal(await administers(mallory, provisioned), false, relation);
    assert.deepEqual(await held(mallory, provisioned), [], relation);
    assert.deepEqual(await held(bob, provisioned), before, relation);
  }
});

test("a creator whose grants never landed is answered its own tenant under a new identity, and granted it", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const request = namedCreation("reloaded");
  await committedOnly(creator, request, "Unclaimed");
  const again = {
    ...request,
    operation: asOperationId(`operation-${randomUUID()}`),
  };
  assert.equal(
    (await permittedCreate(creator, again)).result,
    "AlreadyCreated",
  );
  assert.equal(await administers(creator, request), true);
  assert.deepEqual(await held(creator, request), allProjectAccessKinds);
  const replayed = await store.create({
    partition: request,
    name: request.name,
    standing: "Administers",
    reserved: false,
    operation: request.operation,
    authority: memberAuthority(creator),
  });
  assert.equal(replayed.grantsWritten, true);
});

test("a creator whose project in a standing tenant never reached it is answered that project under a new identity, and granted it", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const first = namedCreation("standing");
  assert.equal((await permittedCreate(creator, first)).result, "Created");
  const second = {
    ...namedCreation("second"),
    tenant: first.tenant,
    project: asProjectId("second"),
  };
  await committedOnly(creator, second, "Administers");
  assert.deepEqual(await held(creator, second), []);
  const again = {
    ...second,
    operation: asOperationId(`operation-${randomUUID()}`),
  };
  assert.equal((await service.create(creator, again)).result, "AlreadyCreated");
  assert.deepEqual(await held(creator, second), allProjectAccessKinds);
});

test("anyone else asking for a creation whose grants never landed is refused it and granted nothing", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const mallory = oidcPrincipal(
    spicedbHarnessIssuer,
    `mallory-${randomUUID()}`,
  );
  const request = namedCreation("unlanded");
  await committedOnly(creator, request, "Unclaimed");
  const taken = {
    ...request,
    operation: asOperationId(`operation-${randomUUID()}`),
  };
  assert.equal(
    (await service.create(mallory, taken)).result,
    "TenantCreationNotPermitted",
  );
  assert.equal((await permittedCreate(mallory, taken)).result, "TenantTaken");
  assert.equal(await administers(mallory, request), false);
  assert.equal(await administers(creator, request), false);
});

async function tenantHeld(
  principal: Principal,
  partition: Partition,
): Promise<readonly TenantAccessKind[]> {
  const found: TenantAccessKind[] = [];
  for (const kind of allTenantAccessKinds)
    if (
      (await access.authorizeTenant(principal, partition.tenant, kind)) !==
      undefined
    )
      found.push(kind);
  return found;
}

test("a created tenant and project give their creator and the site's administrators their authority, and nobody else any", async () => {
  const creator = spicedbHarnessSomeone("authority-creator");
  const stranger = spicedbHarnessSomeone("authority-stranger");
  const request = namedCreation("authority");
  assert.equal((await permittedCreate(creator, request)).result, "Created");
  assert.deepEqual(await spicedbHarnessAuthorityHeld(creator, request), {
    site: [],
    tenant: [
      "GrantTenantAdmin",
      "GrantMember",
      "GrantPersonalRunners",
      "GrantUnscopedChat",
      "ManageTenantAuthorities",
    ],
    project: spicedbHarnessProjectAuthorities,
  });
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(stranger, request),
    spicedbHarnessHeldNothing,
  );
  await spicedbHarnessWithSiteAdministrator(async (siteAdministrator) => {
    const held = await spicedbHarnessAuthorityHeld(siteAdministrator, request);
    assert.deepEqual(held.tenant, [
      "GrantHostedExecution",
      "ManageTenantAuthorities",
      "ManageSiteHeldAuthorities",
    ]);
    assert.deepEqual(held.project, ["ManageProjectAuthorities"]);
  });
});

test("a project created in a tenant that stands gets the project's defaults, and nothing on the tenant answers differently", async () => {
  await spicedbHarnessWithSiteAdministrator(async (siteAdministrator) => {
    const creator = spicedbHarnessSomeone("standing-creator");
    const stranger = spicedbHarnessSomeone("standing-stranger");
    const first = namedCreation("first");
    assert.equal((await permittedCreate(creator, first)).result, "Created");
    const people = [creator, stranger, siteAdministrator];
    const before = await Promise.all(
      people.map((person) => tenantHeld(person, first)),
    );
    const second = {
      ...namedCreation("second"),
      tenant: first.tenant,
      project: asProjectId("second"),
    };
    assert.equal((await service.create(creator, second)).result, "Created");
    assert.deepEqual(
      await Promise.all(people.map((person) => tenantHeld(person, first))),
      before,
    );
    assert.deepEqual(
      (await spicedbHarnessAuthorityHeld(creator, second)).project,
      spicedbHarnessProjectAuthorities,
    );
    assert.deepEqual(
      (await spicedbHarnessAuthorityHeld(siteAdministrator, second)).project,
      ["ManageProjectAuthorities"],
    );
  });
});

test("a repeat after the grants are recorded restores no default removed in between", async () => {
  const creator = spicedbHarnessSomeone("defaults-removed");
  const request = namedCreation("unrestored");
  assert.equal((await permittedCreate(creator, request)).result, "Created");
  for (const grant of [
    ...tenantAuthorityDefaults(request.tenant),
    ...projectAuthorityDefaults(request),
  ].filter(
    (one) =>
      one.relation === "member_granters" || one.relation === "admin_granters",
  ))
    await grants.remove(grant);
  const removed = {
    site: [],
    tenant: [
      "GrantPersonalRunners",
      "GrantUnscopedChat",
      "ManageTenantAuthorities",
    ],
    project: [
      "GrantDeveloper",
      "GrantDispatcher",
      "GrantViewer",
      "ManageProjectAuthorities",
    ],
  };
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(creator, request),
    removed,
  );
  assert.equal(
    (await service.create(creator, request)).result,
    "AlreadyCreated",
  );
  assert.deepEqual(
    await spicedbHarnessAuthorityHeld(creator, request),
    removed,
  );
});

test("a principal the site does not permit to create a tenant is refused a free name, and nothing is written for it", async () => {
  const stranger = spicedbHarnessSomeone("unpermitted");
  const request = namedCreation("unpermitted");
  assert.equal(
    (await service.create(stranger, request)).result,
    "TenantCreationNotPermitted",
  );
  assert.equal(await spicedbHarnessClaims().claimed(request.tenant), false);
  assert.equal(await administers(stranger, request), false);
  assert.equal((await permittedCreate(stranger, request)).result, "Created");
  assert.equal(await administers(stranger, request), true);
});

test("a principal holding the site's tenant creators directly is permitted `CreateTenant` until it is taken back, as the site's administrators are, and nobody else is", async () => {
  await spicedbHarnessSiteDefaults();
  const holder = spicedbHarnessSomeone("tenant-creator");
  const stranger = spicedbHarnessSomeone("tenant-creator-stranger");
  const permitted = async (principal: Principal) =>
    (await access.authorizeSite(principal, "CreateTenant")) !== undefined;
  assert.equal(
    await spicedbHarnessAsTenantCreator(holder, () => permitted(holder)),
    true,
  );
  assert.equal(await permitted(holder), false);
  assert.equal(await permitted(stranger), false);
  await spicedbHarnessWithSiteAdministrator(async (siteAdministrator) => {
    assert.equal(await permitted(siteAdministrator), true);
  });
});

test("a project made under a deleted one's name holds no grant that landed on its predecessor after the deletion", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const invitee = oidcPrincipal(
    spicedbHarnessIssuer,
    `invitee-${randomUUID()}`,
  );
  const request = namedCreation("vacated");
  assert.equal((await permittedCreate(creator, request)).result, "Created");
  assert.deepEqual(await deletion.delete(creator, request), {
    result: "Deleted",
  });
  await grants.writeAll([projectRelationGrant(invitee, request, "developers")]);
  assert.notDeepEqual(await held(invitee, request), []);
  const again = {
    ...request,
    operation: asOperationId(`operation-${randomUUID()}`),
  };
  assert.equal((await service.create(creator, again)).result, "Created");
  assert.deepEqual(await held(invitee, request), []);
  assert.deepEqual(await held(creator, request), allProjectAccessKinds);
  assert.equal(await store.vacated(request), false);
});

test("a project granted on before it was ever made keeps that grant when it is made", async () => {
  const creator = oidcPrincipal(
    spicedbHarnessIssuer,
    `creator-${randomUUID()}`,
  );
  const invitee = oidcPrincipal(
    spicedbHarnessIssuer,
    `invitee-${randomUUID()}`,
  );
  const first = namedCreation("advance");
  assert.equal((await permittedCreate(creator, first)).result, "Created");
  const second = {
    ...namedCreation("advance"),
    tenant: first.tenant,
    project: asProjectId("provisioned"),
  };
  await grants.writeAll([projectRelationGrant(invitee, second, "developers")]);
  const before = await held(invitee, second);
  assert.notDeepEqual(before, []);
  assert.equal((await service.create(creator, second)).result, "Created");
  assert.deepEqual(await held(invitee, second), before);
});
