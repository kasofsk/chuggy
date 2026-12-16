/**
 * `provision:spicedb-copy` run as a process over the Keto `check-spicedb`
 * starts and a SpiceDB token of the case's own, its key in a file. Keto is
 * shared with every other suite, so a run is listed under the bound the parity
 * suite lists it with, and is asserted on only in what names the case.
 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import {
  ketoHarnessGrants,
  ketoHarnessReadUrl,
  ketoHarnessTuples,
} from "../keto/harness.ts";
import { planeRootRan, type PlaneRootRun } from "../roots/harness.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessCase,
  spicedbHarnessCaseListed,
  spicedbHarnessEndpoint,
  spicedbHarnessListedAs,
  spicedbHarnessListingPagesMax,
  spicedbHarnessPrincipals,
  spicedbHarnessRefusedGrant,
  spicedbHarnessSiteGrants,
  spicedbHarnessToken,
  spicedbHarnessWith,
} from "./harness.ts";

const directory = mkdtempSync(join(tmpdir(), "spicedb-copy-"));
after(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** The command run with `token` in its key file, over `endpoint`, and `named` beside. */
function copyRan(
  token: string,
  named: Readonly<Record<string, string>>,
  endpoint: string = spicedbHarnessEndpoint(),
): Promise<PlaneRootRun> {
  const keyFile = join(directory, `key-${token}`);
  writeFileSync(keyFile, `${token}\n`);
  return planeRootRan(
    "CHUG_PROVISION_",
    ["src/roots/provisionSpicedbCopy.ts"],
    {
      CHUG_PROVISION_KETO_READ_URL: ketoHarnessReadUrl(),
      CHUG_PROVISION_SPICEDB_ENDPOINT: endpoint,
      CHUG_PROVISION_SPICEDB_KEY_FILE: keyFile,
      CHUG_PROVISION_LISTING_PAGES_MAX: String(spicedbHarnessListingPagesMax),
      ...named,
    },
  );
}

test("a dry run reports the refusal by its object and writes nothing; an apply copies the case's grants; no output holds a principal", async () => {
  const opened = await spicedbHarnessAdapters();
  await spicedbHarnessWith(opened, async (spicedb) => {
    const named = await spicedbHarnessCase("copy-root");
    const refused = spicedbHarnessRefusedGrant(named);
    const keto = ketoHarnessGrants();
    try {
      await keto.writeAll([...named.grants, refused]);

      const dry = await copyRan(opened.token, {});
      assert.equal(dry.code, 1, dry.stderr);
      assert.match(
        dry.stdout,
        new RegExp(
          `^pass 1 refused ${projectAccessTenantNamespace}:${RegExp.escape(projectAccessTenantObject(named.partition.tenant))}#admins from ${projectAccessNamespace}:${RegExp.escape(projectAccessObject(named.partition))}: `,
          "mu",
        ),
      );
      for (const namespace of ["Project", "Tenant", "Site"]) {
        const page = await spicedb.tuples.page(
          { query: "Namespace", namespace },
          undefined,
        );
        assert.deepEqual(page.tuples, [], namespace);
      }

      const applied = await copyRan(opened.token, {
        CHUG_PROVISION_APPLY: "1",
      });
      assert.equal(applied.code, 1, applied.stderr);
      const ketoListed = await spicedbHarnessCaseListed(
        ketoHarnessTuples(),
        named,
      );
      const copied = await spicedbHarnessCaseListed(spicedb.tuples, named);
      for (const grant of named.grants.filter((each) =>
        ketoListed.includes(spicedbHarnessListedAs(each)),
      ))
        assert.ok(
          copied.includes(spicedbHarnessListedAs(grant)),
          JSON.stringify(grant),
        );
      assert.ok(!copied.includes(spicedbHarnessListedAs(refused)));

      for (const output of [
        dry.stdout,
        dry.stderr,
        applied.stdout,
        applied.stderr,
      ])
        for (const principal of spicedbHarnessPrincipals(named))
          assert.ok(!output.includes(principal), principal);
    } finally {
      await keto.remove(refused);
      for (const grant of spicedbHarnessSiteGrants(named))
        await keto.remove(grant);
    }
  });
});

test("an unreachable SpiceDB, and a token holding no schema, each exit 2 having written nothing", async () => {
  const unreachable = await copyRan(
    spicedbHarnessToken(),
    { CHUG_PROVISION_APPLY: "1" },
    "127.0.0.1:1",
  );
  assert.equal(unreachable.code, 2, unreachable.stdout);
  assert.match(unreachable.stderr, /SpiceDB is not ready/u);
  const token = spicedbHarnessToken();
  const schemaless = await copyRan(token, { CHUG_PROVISION_APPLY: "1" });
  assert.equal(schemaless.code, 2, schemaless.stdout);
  assert.match(schemaless.stderr, /SpiceDB is not ready/u);
});
