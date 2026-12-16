import assert from "node:assert/strict";
import { test } from "node:test";

import { migrations } from "../../src/adapters/postgres/schema.ts";

test("every migration declares its own version", () => {
  const seen = new Map<number, string>();
  for (const migration of migrations) {
    const already = seen.get(migration.version);
    assert.equal(
      already,
      undefined,
      `version ${String(migration.version)} is declared by both ${String(already)} and ${migration.name}`,
    );
    seen.set(migration.version, migration.name);
  }
});

test("versions ascend in the order the list declares them", () => {
  const versions = migrations.map((migration) => migration.version);
  const ascending = [...versions].sort((left, right) => left - right);
  assert.deepEqual(
    versions,
    ascending,
    "the list is applied in declaration order, so it must be declared in version order",
  );
});
