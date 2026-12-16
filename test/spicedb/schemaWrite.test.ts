/**
 * The schema write against the SpiceDB `check-spicedb` starts, each case under
 * a token of its own, so the datastore it writes is the case's alone.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import type { SpicedbClient } from "../../src/adapters/spicedb/client.ts";
import {
  spicedbSchemaExit,
  spicedbSchemaWritten,
} from "../../src/adapters/spicedb/schemaWrite.ts";
import {
  spicedbHarnessAdaptersAt,
  spicedbHarnessEndpoint,
  spicedbHarnessExtraSchema,
  spicedbHarnessReadonlyEndpointVar,
  spicedbHarnessSchemaWritten,
  spicedbHarnessToken,
  spicedbHarnessWith,
} from "./harness.ts";

/** The revision a token's schema was last read at. */
async function readAt(client: SpicedbClient): Promise<string | undefined> {
  return (await client.readSchema(v1.ReadSchemaRequest.create({}))).readAt
    ?.token;
}

test("a token with no schema is written and ready; a second run is unchanged and moves no revision", async () => {
  await spicedbHarnessWith(
    spicedbHarnessAdaptersAt(spicedbHarnessToken(), spicedbHarnessEndpoint()),
    async ({ client, readiness }) => {
      const first = spicedbSchemaExit(
        await spicedbSchemaWritten(client, { force: false }),
      );
      assert.equal(first.code, 0, first.lines.join("\n"));
      assert.equal(first.lines.at(-1), "written: the schema is ready");
      assert.ok(
        first.lines.every(
          (line, index) =>
            index === first.lines.length - 1 ||
            line.startsWith("attempted definitionAdded "),
        ),
        first.lines.join("\n"),
      );
      assert.equal(await readiness.ready(), true);

      const before = await readAt(client);
      assert.ok(before !== undefined);
      const second = spicedbSchemaExit(
        await spicedbSchemaWritten(client, { force: false }),
      );
      assert.deepEqual(second, {
        code: 0,
        lines: ["unchanged: the schema already matches"],
      });
      assert.equal(await readAt(client), before);
    },
  );
});

test("a running schema with a relation schema.zed lacks is refused and keeps its revision, and a forced run writes", async () => {
  const token = spicedbHarnessToken();
  await spicedbHarnessSchemaWritten(token, await spicedbHarnessExtraSchema());
  await spicedbHarnessWith(
    spicedbHarnessAdaptersAt(token, spicedbHarnessEndpoint()),
    async ({ client, readiness }) => {
      const before = await readAt(client);
      const refused = spicedbSchemaExit(
        await spicedbSchemaWritten(client, { force: false }),
      );
      assert.equal(refused.code, 1);
      assert.deepEqual(refused.lines.slice(0, -1), [
        "refused relationRemoved project#extra",
      ]);
      assert.equal(await readAt(client), before);

      const forced = spicedbSchemaExit(
        await spicedbSchemaWritten(client, { force: true }),
      );
      assert.equal(forced.code, 0, forced.lines.join("\n"));
      assert.notEqual(await readAt(client), before);
      assert.equal(await readiness.ready(), true);
    },
  );
});

test("a run with a difference against the read-only endpoint exits 1 and writes nothing", async () => {
  const token = spicedbHarnessToken();
  await spicedbHarnessSchemaWritten(token, await spicedbHarnessExtraSchema());
  const writing = spicedbHarnessAdaptersAt(token, spicedbHarnessEndpoint());
  await spicedbHarnessWith(writing, async ({ client: written }) => {
    const before = await readAt(written);
    await spicedbHarnessWith(
      spicedbHarnessAdaptersAt(
        token,
        spicedbHarnessEndpoint(spicedbHarnessReadonlyEndpointVar),
      ),
      async ({ client }) => {
        const exit = spicedbSchemaExit(
          await spicedbSchemaWritten(client, { force: true }),
        );
        assert.equal(exit.code, 1, exit.lines.join("\n"));
        assert.match(
          exit.lines.at(-1) ?? "",
          /WriteSchema failed with gRPC status 14$/u,
        );
      },
    );
    assert.equal(await readAt(written), before);
  });
});
