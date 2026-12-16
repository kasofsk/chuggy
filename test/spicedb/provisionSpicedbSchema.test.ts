/**
 * `provision:spicedb-schema` run as a process over the SpiceDB
 * `check-spicedb` starts, each case under a token of its own held in a key
 * file.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import { planeRootRan, type PlaneRootRun } from "../roots/harness.ts";
import {
  spicedbHarnessEndpoint,
  spicedbHarnessExtraSchema,
  spicedbHarnessSchemaWritten,
  spicedbHarnessToken,
  spicedbHarnessVendorClient,
} from "./harness.ts";

const directory = mkdtempSync(join(tmpdir(), "spicedb-schema-"));
after(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** The command run with `token` in its key file, over `endpoint`, and `named` beside. */
async function schemaRan(
  token: string,
  named: Readonly<Record<string, string>> = {},
  endpoint: string = spicedbHarnessEndpoint(),
): Promise<PlaneRootRun> {
  const keyFile = join(directory, `key-${token}`);
  writeFileSync(keyFile, `${token}\n`);
  const ran = await planeRootRan(
    "CHUG_PROVISION_",
    ["src/roots/provisionSpicedbSchema.ts"],
    {
      CHUG_PROVISION_SPICEDB_ENDPOINT: endpoint,
      CHUG_PROVISION_SPICEDB_KEY_FILE: keyFile,
      ...named,
    },
  );
  for (const output of [ran.stdout, ran.stderr])
    assert.ok(!output.includes(token), "an output holds the key");
  return ran;
}

test("a fresh token is written and exits 0, then a second run exits 0 unchanged", async () => {
  const token = spicedbHarnessToken();
  const first = await schemaRan(token);
  assert.equal(first.code, 0, first.stderr);
  assert.match(first.stdout, /^provision spicedb schema: written: /mu);
  const second = await schemaRan(token);
  assert.equal(second.code, 0, second.stderr);
  assert.equal(
    second.stdout,
    "provision spicedb schema: unchanged: the schema already matches\n",
  );
});

test("a removal is refused with exit 1, and forced over a relation holding a relationship exits 1 quoting neither end of it", async () => {
  const token = spicedbHarnessToken();
  await spicedbHarnessSchemaWritten(token, await spicedbHarnessExtraSchema());
  const refused = await schemaRan(token);
  assert.equal(refused.code, 1, refused.stdout);
  assert.match(
    refused.stderr,
    /^provision spicedb schema: refused relationRemoved project#extra$/mu,
  );

  const object = `held-object-${randomUUID()}`;
  const subject = `held-subject-${randomUUID()}`;
  const vendor = spicedbHarnessVendorClient(token);
  try {
    await vendor.promises.writeRelationships(
      v1.WriteRelationshipsRequest.create({
        updates: [
          v1.RelationshipUpdate.create({
            operation: v1.RelationshipUpdate_Operation.TOUCH,
            relationship: v1.Relationship.create({
              resource: { objectType: "project", objectId: object },
              relation: "extra",
              subject: { object: { objectType: "user", objectId: subject } },
            }),
          }),
        ],
      }),
    );
  } finally {
    vendor.close();
  }
  const forced = await schemaRan(token, { CHUG_PROVISION_SCHEMA_FORCE: "1" });
  assert.equal(forced.code, 1, forced.stdout);
  assert.match(
    forced.stderr,
    /WriteSchema failed with gRPC status \d+, resource_type project, relation extra$/mu,
  );
  for (const output of [forced.stdout, forced.stderr])
    for (const quoted of [object, subject])
      assert.ok(!output.includes(quoted), quoted);
});

test("a flag other than 1 is refused, and an endpoint nothing listens on exits 2", async () => {
  const flagged = await schemaRan(spicedbHarnessToken(), {
    CHUG_PROVISION_SCHEMA_FORCE: "yes",
  });
  assert.equal(flagged.code, 2, flagged.stdout);
  assert.match(
    flagged.stderr,
    /CHUG_PROVISION_SCHEMA_FORCE must be 1 or unset/u,
  );
  const unreachable = await schemaRan(spicedbHarnessToken(), {}, "127.0.0.1:1");
  assert.equal(unreachable.code, 2, unreachable.stdout);
  assert.match(
    unreachable.stderr,
    /^provision spicedb schema: could not run: DiffSchema failed with gRPC status 14$/mu,
  );
});
