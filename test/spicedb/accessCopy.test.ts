/**
 * `accessCopied` over the Keto `check-spicedb` starts, its listings filtered
 * to each case's own objects, and the SpiceDB adapters under a token of each
 * case's own: a case's tuples are copied, a refusal is reported and never
 * written, an extra is removed, and a dry run writes nothing. A revoke made
 * through the shadow composition once the first pass's Keto listing ends
 * leaves the tuple in neither store.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { spicedbAccessAudit } from "../../src/adapters/spicedb/accessAudit.ts";
import {
  accessCopied,
  accessCopyExitCode,
  type AccessCopyPorts,
} from "../../src/interpreter/accessCopy.ts";
import type { AccessTupleReader } from "../../src/interpreter/accessPlane.ts";
import { accessShadow } from "../../src/interpreter/accessShadow.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import { projectRelationGrant } from "../../src/interpreter/projectGrant.ts";
import { ketoHarnessGrants, ketoHarnessTuples } from "../keto/harness.ts";
import { accessShadowRecording } from "../interpreter/accessShadowFixture.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessCase,
  spicedbHarnessCaseListed,
  spicedbHarnessCaseReader,
  spicedbHarnessListedAs,
  spicedbHarnessListingPagesMax,
  spicedbHarnessPrincipals,
  spicedbHarnessRefusedGrant,
  spicedbHarnessSiteGrants,
  spicedbHarnessWith,
  type SpicedbHarnessAdapters,
  type SpicedbHarnessCase,
} from "./harness.ts";

function copyPorts(
  keto: AccessTupleReader,
  spicedb: SpicedbHarnessAdapters,
): AccessCopyPorts {
  return {
    keto,
    spicedb: spicedb.tuples,
    spicedbReadiness: spicedb.readiness,
    audit: spicedbAccessAudit(spicedb.client),
    grants: spicedb.grants,
  };
}

/** Removes from the shared Keto what a case wrote on the shared site. */
async function copySiteCleared(named: SpicedbHarnessCase): Promise<void> {
  const keto = ketoHarnessGrants();
  for (const grant of spicedbHarnessSiteGrants(named)) await keto.remove(grant);
}

test("a copy writes the case's Keto tuples to SpiceDB, reports a refusal without writing it, removes an extra, and a dry run writes nothing", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const named = await spicedbHarnessCase("copy");
    const refused = spicedbHarnessRefusedGrant(named);
    const extra = projectRelationGrant(
      named.stranger,
      named.partition,
      "viewers",
    );
    const keto = ketoHarnessGrants();
    const lines: string[] = [];
    const ports = copyPorts(
      spicedbHarnessCaseReader(ketoHarnessTuples(), named),
      spicedb,
    );
    try {
      await keto.writeAll([...named.grants, refused]);
      await spicedb.grants.write(extra);

      const dry = await accessCopied(
        ports,
        { apply: false, listingPagesMax: spicedbHarnessListingPagesMax },
        (line) => lines.push(line),
      );
      assert.deepEqual(dry, { passes: 1, refused: 1, differing: true });
      assert.deepEqual(await spicedbHarnessCaseListed(spicedb.tuples, named), [
        spicedbHarnessListedAs(extra),
      ]);

      const applied = await accessCopied(
        ports,
        { apply: true, listingPagesMax: spicedbHarnessListingPagesMax },
        (line) => lines.push(line),
      );
      assert.deepEqual(applied, { passes: 2, refused: 1, differing: false });
      assert.equal(accessCopyExitCode(applied), 1);
      const ketoListed = await spicedbHarnessCaseListed(
        ketoHarnessTuples(),
        named,
      );
      assert.ok(ketoListed.includes(spicedbHarnessListedAs(refused)));
      assert.deepEqual(
        await spicedbHarnessCaseListed(spicedb.tuples, named),
        ketoListed.filter((each) => each !== spicedbHarnessListedAs(refused)),
      );
      for (const pass of [1, 2])
        assert.ok(
          lines.includes(
            `pass ${String(pass)} refused ${projectAccessTenantNamespace}:${projectAccessTenantObject(named.partition.tenant)}#admins from ${projectAccessNamespace}:${projectAccessObject(named.partition)}: the relation takes no subject of its type`,
          ),
          lines.join("\n"),
        );
      for (const line of lines)
        for (const principal of spicedbHarnessPrincipals(named))
          assert.ok(!line.includes(principal), line);
    } finally {
      await keto.remove(refused);
      await copySiteCleared(named);
    }
  });
});

test("a revoke made through the shadow composition once a pass's Keto listing ends leaves the tuple in neither store", async () => {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    const named = await spicedbHarnessCase("copy-revoke");
    const holder = named.holders.get(`${projectAccessNamespace}#developers`);
    assert.ok(holder !== undefined);
    const revoked = projectRelationGrant(holder, named.partition, "developers");
    assert.ok(
      named.grants.some(
        (grant) =>
          spicedbHarnessListedAs(grant) === spicedbHarnessListedAs(revoked),
      ),
    );
    const shadowed = accessShadow(
      {
        server: "Keto",
        reading: undefined,
        grants: ketoHarnessGrants(),
        erasure: undefined,
      },
      {
        server: "Spicedb",
        reading: undefined,
        grants: spicedb.grants,
        erasure: undefined,
      },
      accessShadowRecording(),
    );
    assert.ok(shadowed.grants !== undefined);
    const shadowGrants = shadowed.grants;
    const ketoReader = spicedbHarnessCaseReader(ketoHarnessTuples(), named);
    let revokedOnce = false;
    const keto: AccessTupleReader = {
      page: async (query, token) => {
        const page = await ketoReader.page(query, token);
        const ended =
          query.query === "Namespace" &&
          query.namespace === projectAccessSiteNamespace &&
          (page.next === undefined || page.next === "");
        if (ended && !revokedOnce) {
          revokedOnce = true;
          await shadowGrants.remove(revoked);
        }
        return page;
      },
    };
    try {
      await ketoHarnessGrants().writeAll(named.grants);
      const result = await accessCopied(
        copyPorts(keto, spicedb),
        { apply: true, listingPagesMax: spicedbHarnessListingPagesMax },
        () => undefined,
      );
      assert.ok(revokedOnce);
      assert.deepEqual(result, { passes: 3, refused: 0, differing: false });
      for (const reader of [ketoHarnessTuples(), spicedb.tuples])
        assert.ok(
          !(await spicedbHarnessCaseListed(reader, named)).includes(
            spicedbHarnessListedAs(revoked),
          ),
        );
    } finally {
      await copySiteCleared(named);
    }
  });
});
