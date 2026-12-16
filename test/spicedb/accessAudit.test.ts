/**
 * The audit against the schema the SpiceDB `check-spicedb` starts holds,
 * written under a token of the suite's own: it takes every grant the parity
 * suite writes, and refuses each relationship `zed` refuses under
 * `src/adapters/spicedb/refused/`, an undeclared relation, a permission named
 * as a relation, and an ID one byte past what encodes, each with its reason.
 */

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

import { spicedbAccessAudit } from "../../src/adapters/spicedb/accessAudit.ts";
import {
  spicedbIdInputBytesMax,
  spicedbNamespace,
} from "../../src/adapters/spicedb/client.ts";
import type { AccessCopyAuditor } from "../../src/interpreter/accessCopy.ts";
import type { AccessTuple } from "../../src/interpreter/accessPlane.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import { spicedbTextOfBytes } from "../adapters/spicedbFixtures.ts";
import {
  spicedbHarnessAdapters,
  spicedbHarnessCase,
  spicedbHarnessListedAs,
  spicedbHarnessWith,
} from "./harness.ts";

const refusedDirectory = new URL(
  "../../src/adapters/spicedb/refused/",
  import.meta.url,
);

/** A listed tuple and its namespace, as `spicedbHarnessListedAs` writes a grant. */
function auditListed(grant: Parameters<typeof spicedbHarnessListedAs>[0]): {
  readonly namespace: string;
  readonly tuple: AccessTuple;
} {
  const [namespace, tuple] = JSON.parse(spicedbHarnessListedAs(grant)) as [
    string,
    AccessTuple,
  ];
  return { namespace, tuple };
}

/** The one relationship a refused fixture holds, as Keto would list it. */
function auditFixture(text: string): {
  readonly namespace: string;
  readonly tuple: AccessTuple;
} {
  const matched =
    /^relationships: (\w+):(\w+)#(\w+)@(\w+):(\w+)(?:#(\w+))?$/mu.exec(text);
  assert.ok(matched !== null, text);
  const [, type = "", object = "", relation = "", subjectType = ""] = matched;
  const subjectObject = matched[5] ?? "";
  return {
    namespace: spicedbNamespace(type),
    tuple: {
      object,
      relation,
      subject: {
        subject: "Set",
        namespace: spicedbNamespace(subjectType),
        object: subjectObject,
        relation: matched[6] ?? "",
      },
    },
  };
}

async function auditRead(
  run: (audit: AccessCopyAuditor) => Promise<void>,
): Promise<void> {
  await spicedbHarnessWith(spicedbHarnessAdapters(), async (spicedb) => {
    await run(await spicedbAccessAudit(spicedb.client).read());
  });
}

test("the audit takes every grant the parity suite writes", async () => {
  await auditRead(async (audit) => {
    const named = await spicedbHarnessCase("audit");
    for (const grant of named.grants) {
      const { namespace, tuple } = auditListed(grant);
      assert.equal(audit(namespace, tuple), undefined, JSON.stringify(grant));
    }
  });
});

test("the audit refuses each relationship zed refuses as a subject type", async () => {
  const fixtures = (await readdir(refusedDirectory)).filter((name) =>
    name.endsWith(".yaml"),
  );
  assert.equal(fixtures.length, 3);
  await auditRead(async (audit) => {
    for (const fixture of fixtures) {
      const { namespace, tuple } = auditFixture(
        await readFile(new URL(fixture, refusedDirectory), "utf8"),
      );
      assert.equal(audit(namespace, tuple), "SubjectType", fixture);
    }
  });
});

test("the audit refuses an undeclared relation, a permission's name and an ID past what encodes, each with its reason", async () => {
  const named = await spicedbHarnessCase("audit-refused");
  const tenant = projectAccessTenantObject(named.partition.tenant);
  const principal = { subject: "Id", id: named.member } as const;
  await auditRead((audit) => {
    assert.equal(
      audit(projectAccessTenantNamespace, {
        object: tenant,
        relation: "owners",
        subject: principal,
      }),
      "UndeclaredRelation",
    );
    assert.equal(
      audit(projectAccessNamespace, {
        object: projectAccessObject(named.partition),
        relation: "administer",
        subject: principal,
      }),
      "UndeclaredRelation",
    );
    assert.equal(
      audit(projectAccessTenantNamespace, {
        object: spicedbTextOfBytes(spicedbIdInputBytesMax + 1),
        relation: "admins",
        subject: principal,
      }),
      "Id",
    );
    return Promise.resolve();
  });
});
