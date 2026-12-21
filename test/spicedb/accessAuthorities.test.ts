import assert from "node:assert/strict";
import { test } from "node:test";

import { accessAuthorities } from "../../src/interpreter/accessAuthorities.ts";
import { accessPlaneBoundsDefault } from "../../src/interpreter/accessPlane.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import {
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import {
  projectAuthorityDefaults,
  projectPrincipalGrant,
  projectTenantGrant,
  tenantAuthorityDefaults,
  tenantPrincipalGrant,
  type ProjectGrant,
} from "../../src/interpreter/projectGrant.ts";
import type { TenantId } from "../../src/interpreter/projectStore.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessGrants,
  spicedbHarnessIssuer,
  spicedbHarnessPartition,
  spicedbHarnessSiteDefaults,
  spicedbHarnessSuite,
  spicedbHarnessTuples,
  spicedbHarnessWithSiteAdministrator,
} from "./harness.ts";

spicedbHarnessSuite();

const access = spicedbHarnessAccess();
const grants = spicedbHarnessGrants();
const tuples = spicedbHarnessTuples();
const authorities = accessAuthorities(
  { access, tuples },
  { issuer: spicedbHarnessIssuer, bounds: accessPlaneBoundsDefault },
);
const alice = oidcPrincipal(spicedbHarnessIssuer, "alice");
const priya = oidcPrincipal(spicedbHarnessIssuer, "priya");

function personOn(
  tenant: TenantId,
  subject: string,
  relation: string,
): ProjectGrant {
  return {
    ...tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant,
      relation: "admins",
    }),
    relation,
  };
}

function tenantHolders(
  namespace: string,
  object: string,
  relation: string,
  tenant: TenantId,
  holders: "admins" | "members",
): ProjectGrant {
  return {
    namespace,
    object,
    relation,
    holder: {
      subject: "Holders",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
      relation: holders,
    },
  };
}

async function tenantOf(label: string) {
  const web = spicedbHarnessPartition(label);
  await spicedbHarnessSiteDefaults();
  for (const grant of [
    projectTenantGrant(web),
    ...tenantAuthorityDefaults(web.tenant),
    ...projectAuthorityDefaults(web),
    personOn(web.tenant, "alice", "admins"),
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "priya",
      ...web,
      relation: "admins",
    }),
  ])
    await grants.write(grant);
  return { web, tenant: web.tenant };
}

function heldOf(
  answered:
    | {
        readonly authorities: readonly {
          readonly authority: string;
          readonly groups: readonly string[];
          readonly people: readonly { readonly subject: string }[];
          readonly unnamed: number;
        }[];
      }
    | undefined,
) {
  return Object.fromEntries(
    (answered?.authorities ?? []).map((held) => [
      held.authority,
      {
        groups: held.groups,
        people: held.people.map((person) => person.subject),
        unnamed: held.unnamed,
      },
    ]),
  );
}

test("the defaults read back as groups: the tenant's own administrators and the site's, and the project's and its tenant's", async () => {
  const { web, tenant } = await tenantOf("authorities-defaults");
  const only = (groups: readonly string[]) => ({
    groups,
    people: [],
    unnamed: 0,
  });
  assert.deepEqual(heldOf(await authorities.tenantAuthorities(alice, tenant)), {
    AdminGranters: only(["TenantAdmins"]),
    MemberGranters: only(["TenantAdmins"]),
    HostedRunsGranters: only(["SiteAdmins"]),
    PersonalRunnersGranters: only(["TenantAdmins"]),
    UnscopedChatGranters: only(["TenantAdmins"]),
    AuthorityManagers: only(["TenantAdmins"]),
  });
  const both = only(["TenantAdmins", "ProjectAdmins"]);
  assert.deepEqual(heldOf(await authorities.projectAuthorities(priya, web)), {
    AdminGranters: both,
    DeveloperGranters: both,
    DispatcherGranters: both,
    ViewerGranters: both,
    AuthorityManagers: both,
  });
  await spicedbHarnessWithSiteAdministrator(async (administrator) => {
    const site = await authorities.siteAuthorities(administrator);
    assert.ok(
      site?.authorities
        .find((held) => held.authority === "AccountCreators")
        ?.groups.includes("SiteAdmins"),
    );
  });
});

test("a person written twice is listed once, a tenant's administrators on the site are named by the tenant, and what no roster names is counted", async () => {
  const { tenant } = await tenantOf("authorities-named");
  const { tenant: other } = spicedbHarnessPartition("authorities-other");
  const tenantObject = projectAccessTenantObject(tenant);
  for (const grant of [
    personOn(tenant, "gil", "member_granters"),
    personOn(tenant, "gil", "member_granters"),
    tenantHolders(
      projectAccessTenantNamespace,
      tenantObject,
      "admin_granters",
      other,
      "admins",
    ),
  ])
    await grants.write(grant);
  const held = heldOf(await authorities.tenantAuthorities(alice, tenant));
  assert.deepEqual(held["MemberGranters"], {
    groups: ["TenantAdmins"],
    people: ["gil"],
    unnamed: 0,
  });
  assert.deepEqual(held["AdminGranters"], {
    groups: ["TenantAdmins"],
    people: [],
    unnamed: 1,
  });
  const creators = tenantHolders(
    projectAccessSiteNamespace,
    projectAccessSiteObject,
    "account_creators",
    tenant,
    "admins",
  );
  await grants.write(creators);
  try {
    await spicedbHarnessWithSiteAdministrator(async (administrator) => {
      const site = await authorities.siteAuthorities(administrator);
      assert.ok(
        site?.authorities
          .find((one) => one.authority === "AccountCreators")
          ?.tenants.includes(tenant),
      );
    });
  } finally {
    await grants.remove(creators);
  }
});

async function answeredTo(
  caller: Principal,
  web: ReturnType<typeof spicedbHarnessPartition>,
): Promise<readonly boolean[]> {
  return [
    (await authorities.siteAuthorities(caller)) !== undefined,
    (await authorities.tenantAuthorities(caller, web.tenant)) !== undefined,
    (await authorities.projectAuthorities(caller, web)) !== undefined,
  ];
}

test("the site's administrator is answered every list, a project's administrator the project's alone, and whoever manages nothing none", async () => {
  const { web, tenant } = await tenantOf("authorities-answered");
  for (const grant of [
    personOn(tenant, "gil", "member_granters"),
    personOn(tenant, "mo", "members"),
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: "dev",
      ...web,
      relation: "developers",
    }),
  ])
    await grants.write(grant);
  await spicedbHarnessWithSiteAdministrator(async (administrator) => {
    assert.deepEqual(await answeredTo(administrator, web), [true, true, true]);
  });
  assert.deepEqual(await answeredTo(alice, web), [false, true, true]);
  assert.deepEqual(await answeredTo(priya, web), [false, false, true]);
  for (const subject of ["gil", "mo", "dev", "stranger"])
    assert.deepEqual(
      await answeredTo(oidcPrincipal(spicedbHarnessIssuer, subject), web),
      [false, false, false],
      subject,
    );
});
