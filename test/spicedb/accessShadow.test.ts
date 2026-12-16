/**
 * Keto answering with SpiceDB beside it as a shadow, over the Keto
 * `check-spicedb` starts and a SpiceDB token of each case's own: a grant Keto
 * alone holds is allowed and observed as a disagreement Keto allowed, a shadow
 * nothing listens at changes no answer, and grants written through the
 * composition leave both agreeing on every question.
 *
 * EVERY WAIT IS ON THE SINK'S OWN COUNT, since a shadow's answer is compared
 * after the caller already has the authority's.
 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import {
  accessShadow,
  type AccessShadowPorts,
  type AccessShadowSide,
} from "../../src/interpreter/accessShadow.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import {
  allProjectAccessKinds,
  allSiteAccessKinds,
  allTenantAccessKinds,
  type ProjectAccess,
} from "../../src/interpreter/projectAccess.ts";
import {
  projectAuthorityDefaults,
  projectRelationGrant,
  projectTenantGrant,
  siteAuthorityDefaults,
  tenantMakerGrants,
} from "../../src/interpreter/projectGrant.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  ketoHarnessAccess,
  ketoHarnessClaims,
  ketoHarnessErasure,
  ketoHarnessGrants,
  ketoHarnessIssuer,
  ketoHarnessPartition,
  ketoHarnessReadinessAt,
  ketoHarnessReadUrl,
  ketoHarnessSomeone,
  ketoHarnessTuples,
  ketoHarnessWriteUrl,
} from "../keto/harness.ts";
import { planeRootRan } from "../roots/harness.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessAdaptersAt,
  spicedbHarnessEndpoint,
  spicedbHarnessToken,
  spicedbHarnessWith,
  type SpicedbHarnessAdapters,
} from "./harness.ts";
import { accessShadowRecording } from "../interpreter/accessShadowFixture.ts";

const directory = mkdtempSync(join(tmpdir(), "spicedb-shadow-"));
after(() => {
  rmSync(directory, { recursive: true, force: true });
});

function shadowKeto(): AccessShadowSide {
  return {
    server: "Keto",
    reading: {
      access: ketoHarnessAccess(),
      claims: ketoHarnessClaims(),
      readiness: ketoHarnessReadinessAt(ketoHarnessReadUrl()),
      tuples: ketoHarnessTuples(),
    },
    grants: ketoHarnessGrants(),
    erasure: ketoHarnessErasure(),
  };
}

function shadowSpicedb(adapters: SpicedbHarnessAdapters): AccessShadowSide {
  return {
    server: "Spicedb",
    reading: {
      access: adapters.access,
      claims: adapters.claims,
      readiness: adapters.readiness,
      tuples: adapters.tuples,
    },
    grants: adapters.grants,
    erasure: adapters.erasure,
  };
}

function shadowAccess(ports: AccessShadowPorts): ProjectAccess {
  assert.ok(ports.reading !== undefined);
  return ports.reading.access;
}

/** Every kind at every level, as `principal` is allowed it by `access`, asked one at a time. */
async function shadowGranted(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<readonly string[]> {
  const granted: string[] = [];
  for (const kind of allProjectAccessKinds)
    granted.push(
      `project ${kind} ${String((await access.authorize(principal, partition, kind)) !== undefined)}`,
    );
  for (const kind of allTenantAccessKinds)
    granted.push(
      `tenant ${kind} ${String((await access.authorizeTenant(principal, partition.tenant, kind)) !== undefined)}`,
    );
  for (const kind of allSiteAccessKinds)
    granted.push(
      `site ${kind} ${String((await access.authorizeSite(principal, kind)) !== undefined)}`,
    );
  return granted;
}

const shadowKindsCount =
  allProjectAccessKinds.length +
  allTenantAccessKinds.length +
  allSiteAccessKinds.length;

test("a grant Keto alone holds is allowed, and observed as one disagreement Keto allowed", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const sink = accessShadowRecording();
    const ports = accessShadow(shadowKeto(), shadowSpicedb(spicedb), sink);
    const partition = ketoHarnessPartition("shadow-alone");
    const member = ketoHarnessSomeone("shadow-alone");
    await ketoHarnessGrants().writeAll([
      projectTenantGrant(partition),
      projectRelationGrant(member, partition, "developers"),
    ]);
    assert.notEqual(
      await shadowAccess(ports).authorize(member, partition, "Read"),
      undefined,
    );
    await sink.until(1);
    assert.deepEqual(sink.observations, [
      {
        observed: "Disagreed",
        allowedBy: "Keto",
        question: "Project",
        access: "Read",
      },
    ]);
  });
});

test("with the shadow where nothing listens, every kind answers as Keto alone does, each check is faulted, and a grant still reaches Keto", async () => {
  const unreached = spicedbHarnessAdaptersAt(
    spicedbHarnessToken(),
    "127.0.0.1:1",
  );
  await spicedbHarnessWith(unreached, async (spicedb) => {
    const sink = accessShadowRecording();
    const ports = accessShadow(shadowKeto(), shadowSpicedb(spicedb), sink);
    const partition = ketoHarnessPartition("shadow-unreached");
    const member = ketoHarnessSomeone("shadow-unreached");
    const grant = projectRelationGrant(member, partition, "developers");
    await ketoHarnessGrants().write(projectTenantGrant(partition));
    assert.deepEqual(
      await shadowGranted(shadowAccess(ports), member, partition),
      await shadowGranted(ketoHarnessAccess(), member, partition),
    );
    await sink.until(shadowKindsCount);
    assert.deepEqual(
      sink.observations,
      Array.from({ length: shadowKindsCount }, () => ({
        observed: "Faulted",
        server: "Spicedb",
        call: "Check",
      })),
    );
    assert.ok(ports.grants !== undefined);
    await ports.grants.write(grant);
    assert.deepEqual(sink.observations.at(-1), {
      observed: "Faulted",
      server: "Spicedb",
      call: "Write",
    });
    assert.notEqual(
      await ketoHarnessAccess().authorize(member, partition, "Mutate"),
      undefined,
    );
  });
});

test("grants written through the composition leave both agreeing on every kind each principal asks", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const sink = accessShadowRecording();
    const ports = accessShadow(shadowKeto(), shadowSpicedb(spicedb), sink);
    assert.ok(ports.grants !== undefined && ports.reading !== undefined);
    await ports.grants.writeAll(siteAuthorityDefaults());
    const partition = ketoHarnessPartition("shadow-agreed");
    const maker = ketoHarnessSomeone("shadow-maker");
    const member = ketoHarnessSomeone("shadow-member");
    const stranger = ketoHarnessSomeone("shadow-stranger");
    await ports.grants.writeAll([
      ...tenantMakerGrants(maker, partition.tenant),
      ...projectAuthorityDefaults(partition),
      projectTenantGrant(partition),
      projectRelationGrant(member, partition, "developers"),
    ]);
    const principals = [maker, member, stranger];
    for (const principal of principals)
      await shadowGranted(ports.reading.access, principal, partition);
    await ports.reading.claims.claimed(partition.tenant);
    const asked = principals.length * shadowKindsCount + 1;
    await sink.until(asked);
    assert.equal(sink.observations.length, asked);
    const tally = new Map<string, number>();
    for (const observation of sink.observations) {
      const named =
        observation.observed === "Agreed"
          ? observation.question
          : JSON.stringify(observation);
      tally.set(named, (tally.get(named) ?? 0) + 1);
    }
    assert.deepEqual(Object.fromEntries(tally), {
      Project: principals.length * allProjectAccessKinds.length,
      Tenant: principals.length * allTenantAccessKinds.length,
      Site: principals.length * allSiteAccessKinds.length,
      Claim: 1,
    });
  });
});

test("the project access command with a SpiceDB shadow writes its grant to SpiceDB too, and logs the shadow", async () => {
  const opened = await spicedbHarnessAdapters();
  await spicedbHarnessWith(opened, async (spicedb) => {
    const partition = ketoHarnessPartition("shadow-command");
    const subject = `shadow-command-${partition.project.replaceAll("/", "-")}`;
    const keyFile = join(directory, "key");
    writeFileSync(keyFile, `${opened.token}\n`);
    const ran = await planeRootRan(
      "CHUG_PROVISION_",
      ["src/roots/provisionProjectAccess.ts"],
      {
        CHUG_API_OIDC_ISSUER: ketoHarnessIssuer,
        CHUG_PROVISION_ACTION: "grant",
        CHUG_PROVISION_SUBJECT: subject,
        CHUG_PROVISION_TENANT: partition.tenant,
        CHUG_PROVISION_PROJECT: partition.project,
        CHUG_PROVISION_RELATION: "developers",
        CHUG_PROVISION_KETO_WRITE_URL: ketoHarnessWriteUrl(),
        CHUG_PROVISION_ACCESS_SHADOW: "spicedb",
        CHUG_PROVISION_SPICEDB_ENDPOINT: spicedbHarnessEndpoint(),
        CHUG_PROVISION_SPICEDB_KEY_FILE: keyFile,
      },
    );
    assert.equal(ran.code, 0, ran.stderr);
    const principal = oidcPrincipal(ketoHarnessIssuer, subject);
    for (const access of [spicedb.access, ketoHarnessAccess()])
      assert.notEqual(
        await access.authorize(principal, partition, "Mutate"),
        undefined,
      );
    assert.match(ran.stderr, /^\{"accessShadow":"Closed","totals":\[\]\}$/mu);
  });
});
