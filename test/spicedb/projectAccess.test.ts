import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import {
  spicedbFullyConsistent,
  spicedbObject,
  spicedbPrincipal,
} from "../../src/adapters/spicedb/client.ts";
import { spicedbReadablePageProjectsMax } from "../../src/adapters/spicedb/projectAccess.ts";
import {
  allProjectAccessKinds,
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessNamespace,
  projectAccessObject,
  type ProjectAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import {
  projectPrincipalGrant,
  projectRelationGrant,
  projectTenantGrant,
  tenantPrincipalGrant,
} from "../../src/interpreter/projectGrant.ts";
import { oidcPrincipal } from "../../src/interpreter/principal.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessAccessAt,
  spicedbHarnessEndpoint,
  spicedbHarnessGrants,
  spicedbHarnessIssuer,
  spicedbHarnessPartition,
  spicedbHarnessReadinessAt,
  spicedbHarnessRoleKinds,
  spicedbHarnessSomeone,
  spicedbHarnessSuite,
  spicedbHarnessUnreachable,
  spicedbHarnessVendorAsked,
} from "./harness.ts";

spicedbHarnessSuite();

const access = spicedbHarnessAccess();
const grants = spicedbHarnessGrants();

async function held(
  principal: ReturnType<typeof oidcPrincipal>,
  partition: Partition,
): Promise<readonly ProjectAccessKind[]> {
  const found: ProjectAccessKind[] = [];
  for (const kind of allProjectAccessKinds)
    if ((await access.authorize(principal, partition, kind)) !== undefined)
      found.push(kind);
  return found;
}

async function granted(
  partition: Partition,
  subject: string,
  relation: string,
): Promise<ReturnType<typeof oidcPrincipal>> {
  await grants.write(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation,
    }),
  );
  return oidcPrincipal(spicedbHarnessIssuer, subject);
}

test("each project relation carries exactly the kinds the model follows from it", async () => {
  const partition = spicedbHarnessPartition("relations");
  assert.deepEqual(
    await held(await granted(partition, "reader", "agents"), partition),
    ["Read", "ChatMetadata"],
  );
  assert.deepEqual(
    await held(await granted(partition, "developer", "developers"), partition),
    ["Read", "Mutate", "ChatMetadata", "Execute"],
  );
  assert.deepEqual(
    await held(
      await granted(partition, "dispatcher", "dispatchers"),
      partition,
    ),
    ["DispatchTicket"],
  );
  assert.deepEqual(
    await held(await granted(partition, "viewer", "viewers"), partition),
    ["Read", "ChatMetadata"],
  );
  assert.deepEqual(
    await held(await granted(partition, "administrator", "admins"), partition),
    spicedbHarnessRoleKinds,
  );
});

test("a permitted subject answers the authority derived from the principal", async () => {
  const partition = spicedbHarnessPartition("authority");
  const principal = await granted(partition, "audited", "developers");
  assert.deepEqual(
    await access.authorize(principal, partition, "Mutate"),
    memberAuthority(principal),
  );
});

test("an unheard-of principal and an unheard-of project are indistinguishable", async () => {
  const partition = spicedbHarnessPartition("absent");
  assert.equal(
    await access.authorize(
      oidcPrincipal(spicedbHarnessIssuer, "nobody"),
      partition,
      "Read",
    ),
    undefined,
  );
  const stranger = await granted(partition, "somebody", "developers");
  assert.equal(
    await access.authorize(
      stranger,
      spicedbHarnessPartition("elsewhere"),
      "Read",
    ),
    undefined,
  );
});

test("a revocation takes back the one relation it names and is idempotent", async () => {
  const partition = spicedbHarnessPartition("revoke");
  const principal = await granted(partition, "leaving", "developers");
  await granted(partition, "leaving", "dispatchers");
  const grant = projectPrincipalGrant({
    issuer: spicedbHarnessIssuer,
    subject: "leaving",
    tenant: partition.tenant,
    project: partition.project,
    relation: "developers",
  });
  await grants.remove(grant);
  assert.deepEqual(await held(principal, partition), ["DispatchTicket"]);
  await grants.remove(grant);
  assert.deepEqual(await held(principal, partition), ["DispatchTicket"]);
});

test("a list of grants the authority refuses one entry of is written none of", async () => {
  const partition = spicedbHarnessPartition("refused-list");
  const granted = projectPrincipalGrant({
    issuer: spicedbHarnessIssuer,
    subject: "listed",
    tenant: partition.tenant,
    project: partition.project,
    relation: "developers",
  });
  await assert.rejects(
    grants.writeAll([granted, { ...granted, namespace: "Undeclared" }]),
    ProjectAccessUnavailable,
  );
  assert.deepEqual(
    await held(oidcPrincipal(spicedbHarnessIssuer, "listed"), partition),
    [],
  );
});

test("a viewer reads its own project alone, and removed from `viewers` reads nothing", async () => {
  const partition = spicedbHarnessPartition("viewing");
  const viewer = await granted(partition, "watching", "viewers");
  assert.deepEqual(
    await held(viewer, spicedbHarnessPartition("viewing-elsewhere")),
    [],
  );
  await grants.remove(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "watching",
      tenant: partition.tenant,
      project: partition.project,
      relation: "viewers",
    }),
  );
  assert.deepEqual(await held(viewer, partition), []);
});

test("the readable projects are exactly those each role reads, and none for a person with no relationship", async () => {
  const partition = spicedbHarnessPartition("listed");
  const sibling = {
    tenant: partition.tenant,
    project: asProjectId(`sibling-${randomUUID()}`),
  };
  const elsewhere = spicedbHarnessPartition("listed-elsewhere");
  for (const each of [partition, sibling, elsewhere])
    await grants.write(projectTenantGrant(each));
  await granted(elsewhere, `other-${randomUUID()}`, "admins");
  for (const relation of ["viewers", "developers", "agents", "admins"])
    assert.deepEqual(
      await access.readableProjects(
        await granted(partition, `${relation}-${randomUUID()}`, relation),
      ),
      [partition],
      relation,
    );
  assert.deepEqual(
    await access.readableProjects(
      await granted(partition, `dispatching-${randomUUID()}`, "dispatchers"),
    ),
    [],
    "a dispatcher, who does not read",
  );
  const subject = `tenant-admin-${randomUUID()}`;
  await grants.write(
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      relation: "admins",
    }),
  );
  assert.deepEqual(
    new Set(
      (
        await access.readableProjects(
          oidcPrincipal(spicedbHarnessIssuer, subject),
        )
      ).map(projectAccessObject),
    ),
    new Set([partition, sibling].map(projectAccessObject)),
  );
  assert.deepEqual(
    await access.readableProjects(spicedbHarnessSomeone("nobody")),
    [],
  );
});

test("a grant taken away is gone from the next lookup", async () => {
  const partition = spicedbHarnessPartition("listed-revoked");
  const kept = spicedbHarnessPartition("listed-kept");
  const subject = `leaving-${randomUUID()}`;
  const principal = await granted(partition, subject, "viewers");
  await granted(kept, subject, "viewers");
  assert.equal((await access.readableProjects(principal)).length, 2);
  await grants.remove(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation: "viewers",
    }),
  );
  assert.deepEqual(await access.readableProjects(principal), [kept]);
});

test("a readable set past one page of the lookup is answered whole, each project once however many ways it is read", async () => {
  const { tenant } = spicedbHarnessPartition("listed-pages");
  const principal = spicedbHarnessSomeone("listed-pages");
  const readable = Array.from(
    { length: spicedbReadablePageProjectsMax + 1 },
    (_, at) => ({ tenant, project: asProjectId(`p-${String(at)}`) }),
  );
  for (const relation of ["viewers", "developers"] as const) {
    const written = readable.map((each) =>
      projectRelationGrant(principal, each, relation),
    );
    await grants.writeAll(written.slice(1));
    await grants.writeAll(written.slice(0, 1));
  }
  const listed = await access.readableProjects(principal);
  assert.equal(listed.length, readable.length);
  assert.deepEqual(
    new Set(listed.map(projectAccessObject)),
    new Set(readable.map(projectAccessObject)),
  );
});

test("a tenant administrator reaches every project the tenant relation names", async () => {
  const partition = spicedbHarnessPartition("tenant");
  const principal = oidcPrincipal(spicedbHarnessIssuer, "tenant-admin");
  await grants.write(
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "tenant-admin",
      tenant: partition.tenant,
      relation: "admins",
    }),
  );
  assert.deepEqual(
    await held(principal, partition),
    [],
    "a tenant grant reached a project no tuple put under that tenant",
  );
  await grants.write(projectTenantGrant(partition));
  assert.deepEqual(await held(principal, partition), spicedbHarnessRoleKinds);
});

test("administering a tenant is the tenant's own relation and not a project's", async () => {
  const partition = spicedbHarnessPartition("tenant-administer");
  const administrator = oidcPrincipal(spicedbHarnessIssuer, "tenant-onboarder");
  assert.equal(
    await access.authorizeTenant(
      administrator,
      partition.tenant,
      "AdministerTenant",
    ),
    undefined,
    "a tenant answered before anything was granted on it",
  );
  const projectOnly = await granted(partition, "project-admin", "admins");
  assert.equal(
    await access.authorizeTenant(
      projectOnly,
      partition.tenant,
      "AdministerTenant",
    ),
    undefined,
    "administering one project answered for the tenant it is under",
  );
  await grants.write(
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "tenant-onboarder",
      tenant: partition.tenant,
      relation: "admins",
    }),
  );
  assert.deepEqual(
    await access.authorizeTenant(
      administrator,
      partition.tenant,
      "AdministerTenant",
    ),
    memberAuthority(administrator),
  );
});

test("hosted runs are the tenant's own grant, which administering the tenant does not carry", async () => {
  const partition = spicedbHarnessPartition("tenant-hosted");
  const principal = oidcPrincipal(spicedbHarnessIssuer, "tenant-hosted-admin");
  const hosted = () =>
    access.authorizeTenant(principal, partition.tenant, "ExecuteHosted");
  await grants.write(
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "tenant-hosted-admin",
      tenant: partition.tenant,
      relation: "admins",
    }),
  );
  assert.equal(
    await hosted(),
    undefined,
    "administering a tenant answered for its hosted runs",
  );
  await grants.write(
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "tenant-hosted-admin",
      tenant: partition.tenant,
      relation: "hosted_execution",
    }),
  );
  assert.deepEqual(await hosted(), memberAuthority(principal));
});

test("registering a personal runner is the tenant's own grant, which no role, `Execute` nor hosted runs carries", async () => {
  const partition = spicedbHarnessPartition("tenant-personal");
  const tenantOf = (subject: string, relation: string) =>
    grants.write(
      tenantPrincipalGrant({
        issuer: spicedbHarnessIssuer,
        subject,
        tenant: partition.tenant,
        relation,
      }),
    );
  const registers = (principal: ReturnType<typeof oidcPrincipal>) =>
    access.authorizeTenant(
      principal,
      partition.tenant,
      "RegisterPersonalRunner",
    );
  await grants.write(projectTenantGrant(partition));
  await tenantOf("personal-member", "members");
  const member = oidcPrincipal(spicedbHarnessIssuer, "personal-member");
  const everything = await granted(partition, "personal-every", "developers");
  for (const relation of ["admins", "members", "hosted_execution"])
    await tenantOf("personal-every", relation);
  assert.notEqual(
    await access.authorize(everything, partition, "Execute"),
    undefined,
  );
  for (const [who, principal] of [
    ["a member", member],
    ["every other role and hosted runs", everything],
  ] as const)
    assert.equal(
      await registers(principal),
      undefined,
      `${who} answered for registering a personal runner`,
    );
  await tenantOf("personal-member", "personal_runners");
  assert.deepEqual(await registers(member), memberAuthority(member));
  assert.equal(
    await access.authorizeTenant(member, partition.tenant, "ExecuteHosted"),
    undefined,
    "personal runners answered for hosted runs",
  );
  assert.equal(
    await access.authorizeTenant(
      member,
      partition.tenant,
      "GrantPersonalRunners",
    ),
    undefined,
    "holding personal runners answered for granting them",
  );
});

test("unscoped chat is every tenant role holder's with no tuple written, until the tenant revokes it, and a project role alone carries none", async () => {
  const partition = spicedbHarnessPartition("tenant-unscoped");
  const tenantOf = (subject: string, relation: string) =>
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      relation,
    });
  const opens = async (principal: ReturnType<typeof oidcPrincipal>) =>
    (await access.authorizeTenant(
      principal,
      partition.tenant,
      "OpenUnscopedChat",
    )) !== undefined;
  await grants.write(projectTenantGrant(partition));
  await grants.write(tenantOf("unscoped-member", "members"));
  await grants.write(tenantOf("unscoped-admin", "admins"));
  const member = oidcPrincipal(spicedbHarnessIssuer, "unscoped-member");
  const admin = oidcPrincipal(spicedbHarnessIssuer, "unscoped-admin");
  const developer = await granted(partition, "unscoped-dev", "developers");
  assert.equal(await opens(member), true, "a member");
  assert.equal(await opens(admin), true, "an administrator");
  assert.equal(await opens(developer), false, "a project role alone");
  const revoked = tenantOf("unscoped-member", "unscoped_chat_revoked");
  await grants.write(revoked);
  assert.equal(await opens(member), false, "a revoked member");
  assert.equal(await opens(admin), true, "another member's revocation");
  await grants.write(tenantOf("unscoped-dev", "unscoped_chat_revoked"));
  await grants.write(tenantOf("unscoped-dev", "members"));
  assert.equal(await opens(developer), false, "revoked before joining");
  await grants.remove(revoked);
  assert.equal(await opens(member), true, "a revocation removed");
  assert.equal(
    await access.authorizeTenant(member, partition.tenant, "GrantUnscopedChat"),
    undefined,
    "holding unscoped chat answered for granting it",
  );
});

test("making access tokens is an administrator's, or a reader's whom the tenant lets register a personal runner", async () => {
  const partition = spicedbHarnessPartition("make-tokens");
  const tenantOf = async (subject: string, relation: string) => {
    await grants.write(
      tenantPrincipalGrant({
        issuer: spicedbHarnessIssuer,
        subject,
        tenant: partition.tenant,
        relation,
      }),
    );
    return oidcPrincipal(spicedbHarnessIssuer, subject);
  };
  await grants.write(projectTenantGrant(partition));
  const developer = await granted(partition, "tokens-developer", "developers");
  await tenantOf("tokens-developer", "personal_runners");
  const viewer = await granted(partition, "tokens-viewer", "viewers");
  await tenantOf("tokens-viewer", "personal_runners");
  const unpermitted = await granted(
    partition,
    "tokens-unpermitted",
    "developers",
  );
  const outsider = await tenantOf("tokens-outsider", "personal_runners");
  const projectAdmin = await granted(partition, "tokens-admin", "admins");
  const tenantAdmin = await tenantOf("tokens-tenant-admin", "admins");
  for (const [who, principal, expected] of [
    ["a developer the tenant lets register a personal runner", developer, true],
    ["a viewer the tenant lets register a personal runner", viewer, true],
    ["a developer the tenant does not", unpermitted, false],
    ["a personal runner holder with no role in the project", outsider, false],
    ["a project administrator", projectAdmin, true],
    ["a tenant administrator", tenantAdmin, true],
  ] as const)
    assert.equal(
      (await access.authorize(principal, partition, "MakeAccessTokens")) !==
        undefined,
      expected,
      who,
    );
});

test("a project's chat metadata is its readers', and nobody's beside them", async () => {
  const partition = spicedbHarnessPartition("chat-metadata");
  const viewer = await granted(partition, "metadata-viewer", "viewers");
  const dispatcher = await granted(
    partition,
    "metadata-dispatcher",
    "dispatchers",
  );
  for (const [who, principal, expected] of [
    ["a viewer", viewer, true],
    ["a dispatcher, who does not read", dispatcher, false],
  ] as const)
    assert.equal(
      (await access.authorize(principal, partition, "ChatMetadata")) !==
        undefined,
      expected,
      who,
    );
});

test("two partitions whose halves join to one string are two objects", async () => {
  const grantee = "ambiguous";
  const shared = randomUUID();
  const left = {
    tenant: asTenantId(`spicedb/split-${shared}`),
    project: asProjectId(`/web-${shared}`),
  };
  const right = {
    tenant: asTenantId(`spicedb/split-${shared}/`),
    project: asProjectId(`web-${shared}`),
  };
  assert.equal(
    `${left.tenant}${left.project}`,
    `${right.tenant}${right.project}`,
    "the fixture does not produce the ambiguity it is about",
  );
  assert.notEqual(projectAccessObject(left), projectAccessObject(right));
  const principal = await granted(left, grantee, "admins");
  await grants.write(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: grantee,
      tenant: right.tenant,
      project: right.project,
      relation: "agents",
    }),
  );
  assert.deepEqual(await held(principal, left), spicedbHarnessRoleKinds);
  assert.deepEqual(await held(principal, right), ["Read", "ChatMetadata"]);
});

const spicedbFailedPrecondition = 9;

test("a relation the model does not declare is a fault, never a refusal", async () => {
  const partition = spicedbHarnessPartition("unknown");
  await assert.rejects(
    spicedbHarnessVendorAsked((vendor) =>
      vendor.checkPermission(
        v1.CheckPermissionRequest.create({
          resource: spicedbObject(
            projectAccessNamespace,
            projectAccessObject(partition),
          ),
          permission: "administer_everything",
          subject: spicedbPrincipal(
            oidcPrincipal(spicedbHarnessIssuer, "asking"),
          ),
          consistency: spicedbFullyConsistent,
        }),
      ),
    ),
    { code: spicedbFailedPrecondition },
  );
});

test("an authority that is not there leaves the question undecided", async () => {
  await assert.rejects(
    () =>
      spicedbHarnessAccessAt(spicedbHarnessUnreachable).authorize(
        oidcPrincipal(spicedbHarnessIssuer, "asking"),
        spicedbHarnessPartition("outage"),
        "Read",
      ),
    ProjectAccessUnavailable,
  );
});

test("readiness holds only against a server carrying this model", async () => {
  assert.equal(
    await spicedbHarnessReadinessAt(spicedbHarnessEndpoint()).ready(),
    true,
  );
  assert.equal(
    await spicedbHarnessReadinessAt(spicedbHarnessUnreachable).ready(),
    false,
  );
});
