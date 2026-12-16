/**
 * What an administrator provisions, asked of the authority the API authorizes
 * with. A grant resolved through anything else would prove only that this
 * suite and the adapter agree on an encoding.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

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
  ketoHarnessAccess,
  ketoHarnessAccessAt,
  ketoHarnessGrants,
  ketoHarnessIssuer,
  ketoHarnessPartition,
  ketoHarnessReadinessAt,
  ketoHarnessReadUrl,
  ketoHarnessRoleKinds,
} from "./harness.ts";

const access = ketoHarnessAccess();
const grants = ketoHarnessGrants();

/** Every kind the roster names that the principal holds on the partition. */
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

/** One person's relation on one project, written and then asked about. */
async function granted(
  partition: Partition,
  subject: string,
  relation: string,
): Promise<ReturnType<typeof oidcPrincipal>> {
  await grants.write(
    projectPrincipalGrant({
      issuer: ketoHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation,
    }),
  );
  return oidcPrincipal(ketoHarnessIssuer, subject);
}

test("each project relation carries exactly the kinds the model follows from it", async () => {
  const partition = ketoHarnessPartition("relations");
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
    ketoHarnessRoleKinds,
  );
});

test("a permitted subject answers the authority derived from the principal", async () => {
  const partition = ketoHarnessPartition("authority");
  const principal = await granted(partition, "audited", "developers");
  assert.deepEqual(
    await access.authorize(principal, partition, "Mutate"),
    memberAuthority(principal),
  );
});

test("an unheard-of principal and an unheard-of project are indistinguishable", async () => {
  const partition = ketoHarnessPartition("absent");
  assert.equal(
    await access.authorize(
      oidcPrincipal(ketoHarnessIssuer, "nobody"),
      partition,
      "Read",
    ),
    undefined,
  );
  const stranger = await granted(partition, "somebody", "developers");
  assert.equal(
    await access.authorize(stranger, ketoHarnessPartition("elsewhere"), "Read"),
    undefined,
  );
});

test("a revocation takes back the one relation it names and is idempotent", async () => {
  const partition = ketoHarnessPartition("revoke");
  const principal = await granted(partition, "leaving", "developers");
  await granted(partition, "leaving", "dispatchers");
  const grant = projectPrincipalGrant({
    issuer: ketoHarnessIssuer,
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
  const partition = ketoHarnessPartition("refused-list");
  const granted = projectPrincipalGrant({
    issuer: ketoHarnessIssuer,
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
    await held(oidcPrincipal(ketoHarnessIssuer, "listed"), partition),
    [],
  );
});

test("a viewer reads its own project alone, and removed from `viewers` reads nothing", async () => {
  const partition = ketoHarnessPartition("viewing");
  const viewer = await granted(partition, "watching", "viewers");
  assert.deepEqual(
    await held(viewer, ketoHarnessPartition("viewing-elsewhere")),
    [],
  );
  await grants.remove(
    projectPrincipalGrant({
      issuer: ketoHarnessIssuer,
      subject: "watching",
      tenant: partition.tenant,
      project: partition.project,
      relation: "viewers",
    }),
  );
  assert.deepEqual(await held(viewer, partition), []);
});

test("a tenant administrator reaches every project the tenant relation names", async () => {
  const partition = ketoHarnessPartition("tenant");
  const principal = oidcPrincipal(ketoHarnessIssuer, "tenant-admin");
  await grants.write(
    tenantPrincipalGrant({
      issuer: ketoHarnessIssuer,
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
  assert.deepEqual(await held(principal, partition), ketoHarnessRoleKinds);
});

/**
 * The tenant question the onboarding routes ask, proved against the same store
 * rather than against the adapter's idea of it: a tenant's administrator claims
 * an installation, and a project's administrator under that tenant does not
 * become one by reaching the project.
 */
test("administering a tenant is the tenant's own relation and not a project's", async () => {
  const partition = ketoHarnessPartition("tenant-administer");
  const administrator = oidcPrincipal(ketoHarnessIssuer, "tenant-onboarder");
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
      issuer: ketoHarnessIssuer,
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
  const partition = ketoHarnessPartition("tenant-hosted");
  const principal = oidcPrincipal(ketoHarnessIssuer, "tenant-hosted-admin");
  const hosted = () =>
    access.authorizeTenant(principal, partition.tenant, "ExecuteHosted");
  await grants.write(
    tenantPrincipalGrant({
      issuer: ketoHarnessIssuer,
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
      issuer: ketoHarnessIssuer,
      subject: "tenant-hosted-admin",
      tenant: partition.tenant,
      relation: "hosted_execution",
    }),
  );
  assert.deepEqual(await hosted(), memberAuthority(principal));
});

test("registering a personal runner is the tenant's own grant, which no role, `Execute` nor hosted runs carries", async () => {
  const partition = ketoHarnessPartition("tenant-personal");
  const tenantOf = (subject: string, relation: string) =>
    grants.write(
      tenantPrincipalGrant({
        issuer: ketoHarnessIssuer,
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
  const member = oidcPrincipal(ketoHarnessIssuer, "personal-member");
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
  const partition = ketoHarnessPartition("tenant-unscoped");
  const tenantOf = (subject: string, relation: string) =>
    tenantPrincipalGrant({
      issuer: ketoHarnessIssuer,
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
  const member = oidcPrincipal(ketoHarnessIssuer, "unscoped-member");
  const admin = oidcPrincipal(ketoHarnessIssuer, "unscoped-admin");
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
  const partition = ketoHarnessPartition("make-tokens");
  const tenantOf = async (subject: string, relation: string) => {
    await grants.write(
      tenantPrincipalGrant({
        issuer: ketoHarnessIssuer,
        subject,
        tenant: partition.tenant,
        relation,
      }),
    );
    return oidcPrincipal(ketoHarnessIssuer, subject);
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
  const partition = ketoHarnessPartition("chat-metadata");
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

/**
 * The object encoding is what keeps two partitions apart, and both halves are
 * arbitrary text that may carry any separator. A joined encoding would let one
 * tenant's project answer for another's.
 */
test("two partitions whose halves join to one string are two objects", async () => {
  const grantee = "ambiguous";
  const shared = randomUUID();
  const left = {
    tenant: asTenantId(`keto/split-${shared}`),
    project: asProjectId(`/web-${shared}`),
  };
  const right = {
    tenant: asTenantId(`keto/split-${shared}/`),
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
      issuer: ketoHarnessIssuer,
      subject: grantee,
      tenant: right.tenant,
      project: right.project,
      relation: "agents",
    }),
  );
  assert.deepEqual(await held(principal, left), ketoHarnessRoleKinds);
  assert.deepEqual(await held(principal, right), ["Read", "ChatMetadata"]);
});

/**
 * A permit the model does not declare answers 400 rather than `allowed:false`,
 * which is what makes a typo in the permit table a fault every caller sees
 * instead of a project nobody can reach.
 */
test("a relation the model does not declare is a fault, never a refusal", async () => {
  const partition = ketoHarnessPartition("unknown");
  const url = new URL("relation-tuples/check/openapi", ketoHarnessReadUrl());
  url.searchParams.set("namespace", projectAccessNamespace);
  url.searchParams.set("object", projectAccessObject(partition));
  url.searchParams.set("relation", "administer_everything");
  url.searchParams.set(
    "subject_id",
    oidcPrincipal(ketoHarnessIssuer, "asking"),
  );
  assert.equal((await fetch(url)).status, 400);
});

test("an authority that is not there leaves the question undecided", async () => {
  await assert.rejects(
    () =>
      ketoHarnessAccessAt("http://127.0.0.1:1/").authorize(
        oidcPrincipal(ketoHarnessIssuer, "asking"),
        ketoHarnessPartition("outage"),
        "Read",
      ),
    ProjectAccessUnavailable,
  );
});

/**
 * The permits are asked of the server rather than read off the model file,
 * which is what makes readiness a control over a deployed model rather than a
 * restatement of what this tree already believes.
 */
test("readiness holds only against a server carrying this model", async () => {
  assert.equal(
    await ketoHarnessReadinessAt(ketoHarnessReadUrl()).ready(),
    true,
  );
  assert.equal(
    await ketoHarnessReadinessAt("http://127.0.0.1:1/").ready(),
    false,
  );
});
