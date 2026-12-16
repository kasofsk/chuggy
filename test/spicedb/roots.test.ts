/**
 * The roots that select SpiceDB, run as processes against the SpiceDB
 * `check-spicedb` starts: both provisioning commands write what a harness
 * client then reads back, and the access plane composed over it answers ready.
 *
 * EACH ROOT IS HANDED ONLY ITS OWN VARIABLES: its selector, the writing
 * endpoint, and a key file holding the token its datastore was written under.
 * A root is a process because nothing may import one.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { oidcPrincipal } from "../../src/interpreter/principal.ts";
import { projectAccessTenantObject } from "../../src/interpreter/projectAccess.ts";
import {
  projectTenantGrant,
  tenantAdministratorGrant,
  tenantAuthorityDefaults,
} from "../../src/interpreter/projectGrant.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessEndpoint,
  spicedbHarnessToken,
  spicedbHarnessWith,
} from "./harness.ts";
import { planeRootRan, type PlaneRootRun } from "../roots/harness.ts";

const directory = mkdtempSync(join(tmpdir(), "spicedb-roots-"));
after(() => {
  rmSync(directory, { recursive: true, force: true });
});

const issuer = "https://accounts.spicedb.test";

/** A key file holding `token` as a deployment's secret mount would, newline and all. */
function rootsKeyFile(token: string): string {
  const path = join(directory, token);
  writeFileSync(path, `${token}\n`);
  return path;
}

function rootsPartition(label: string): Partition {
  const suffix = randomUUID();
  return {
    tenant: asTenantId(`spicedb/${label}-${suffix}`),
    project: asProjectId(`web/${label}-${suffix}`),
  };
}

/** `argv` run to its end with no variable starting `prefix` but its SpiceDB selection under `token` and `named`. */
function rootsRan(
  prefix: string,
  argv: readonly string[],
  token: string,
  named: Readonly<Record<string, string>>,
): Promise<PlaneRootRun> {
  return planeRootRan(prefix, argv, {
    [`${prefix}ACCESS_AUTHORITY`]: "spicedb",
    [`${prefix}SPICEDB_ENDPOINT`]: spicedbHarnessEndpoint(),
    [`${prefix}SPICEDB_KEY_FILE`]: rootsKeyFile(token),
    ...named,
  });
}

test("the project access command under spicedb grants a relation the adapter then answers for, and revokes it", async () => {
  const opened = await spicedbHarnessAdapters();
  await spicedbHarnessWith(opened, async (adapters) => {
    const partition = rootsPartition("provision");
    const named = {
      CHUG_API_OIDC_ISSUER: issuer,
      CHUG_PROVISION_SUBJECT: "provisioned",
      CHUG_PROVISION_TENANT: partition.tenant,
      CHUG_PROVISION_PROJECT: partition.project,
      CHUG_PROVISION_RELATION: "developers",
    };
    const principal = oidcPrincipal(issuer, "provisioned");
    const granted = await rootsRan(
      "CHUG_PROVISION_",
      ["src/roots/provisionProjectAccess.ts"],
      opened.token,
      { ...named, CHUG_PROVISION_ACTION: "grant" },
    );
    assert.equal(granted.code, 0, granted.stderr);
    assert.notEqual(
      await adapters.access.authorize(principal, partition, "Mutate"),
      undefined,
    );
    const revoked = await rootsRan(
      "CHUG_PROVISION_",
      ["src/roots/provisionProjectAccess.ts"],
      opened.token,
      { ...named, CHUG_PROVISION_ACTION: "revoke" },
    );
    assert.equal(revoked.code, 0, revoked.stderr);
    assert.equal(
      await adapters.access.authorize(principal, partition, "Mutate"),
      undefined,
    );
  });
});

test("the access defaults command under spicedb writes a tenant's defaults, which the adapter then lists", async () => {
  const opened = await spicedbHarnessAdapters();
  await spicedbHarnessWith(opened, async (adapters) => {
    const partition = rootsPartition("defaults");
    await adapters.grants.writeAll([
      tenantAdministratorGrant(
        oidcPrincipal(issuer, "administrator"),
        partition.tenant,
      ),
      projectTenantGrant(partition),
    ]);
    const ran = await rootsRan(
      "CHUG_PROVISION_",
      ["src/roots/provisionAccessDefaults.ts"],
      opened.token,
      { CHUG_PROVISION_TENANT: partition.tenant, CHUG_PROVISION_APPLY: "1" },
    );
    assert.equal(ran.code, 0, ran.stderr);
    assert.match(ran.stdout, /wrote the defaults above/u);
    const listed = await adapters.tuples.page(
      {
        query: "Object",
        namespace: "Tenant",
        object: projectAccessTenantObject(partition.tenant),
      },
      undefined,
    );
    const relations = new Set(listed.tuples.map((tuple) => tuple.relation));
    for (const grant of tenantAuthorityDefaults(partition.tenant))
      assert.ok(relations.has(grant.relation), grant.relation);
  });
});

/** The access plane composed from its environment, asked whether it is ready. */
const readyProgram = `
  const { accessPlaneEnvironment, accessPlaneComposed } = await import('./src/roots/accessPlane.ts');
  const app = accessPlaneComposed(accessPlaneEnvironment(), {
    authenticateBearer: () => Promise.resolve({ authenticated: 'InvalidToken' }),
  });
  const ready = await app.inject({ url: '/health/ready' });
  process.stdout.write(JSON.stringify([ready.statusCode, ready.json()]));
  await app.close();
`;

const accessPlaneNamed = {
  CHUG_ACCESS_PLANE_OIDC_ISSUER: issuer,
  CHUG_ACCESS_PLANE_OIDC_AUDIENCE: "chuggy",
  CHUG_ACCESS_PLANE_OIDC_ALGORITHMS: "RS256",
};

test("the access plane under spicedb answers ready over a datastore holding the schema, and unready over one holding none", async () => {
  const opened = await spicedbHarnessAdapters();
  await spicedbHarnessWith(opened, async () => {
    const ready = await rootsRan(
      "CHUG_ACCESS_PLANE_",
      ["--input-type=module", "--eval", readyProgram],
      opened.token,
      accessPlaneNamed,
    );
    assert.equal(ready.code, 0, ready.stderr);
    assert.deepEqual(JSON.parse(ready.stdout), [200, { status: "ready" }]);
  });
  const unready = await rootsRan(
    "CHUG_ACCESS_PLANE_",
    ["--input-type=module", "--eval", readyProgram],
    spicedbHarnessToken(),
    accessPlaneNamed,
  );
  assert.equal(unready.code, 0, unready.stderr);
  assert.deepEqual(JSON.parse(unready.stdout), [503, { status: "unready" }]);
});
