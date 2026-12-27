import assert from "node:assert/strict";
import { test } from "node:test";

import { postgresProjectInventory } from "../../src/adapters/postgres/projectInventory.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import { migratedDatabase } from "./migrationHarness.ts";

test("the inventory names a project that has no name by its identity, and a named one by its name", async () => {
  await migratedDatabase("project_inventory", async (subject) => {
    await subject.query(`INSERT INTO tenant(tenant) VALUES('tenant-5')`);
    await subject.query(
      `INSERT INTO project(tenant,project,lifecycle,name)
       VALUES('tenant-5','atlas','Active',NULL),('tenant-5','borealis','Active','Borealis')`,
    );
    assert.deepEqual(
      await postgresProjectInventory(subject).projects(
        [
          { tenant: asTenantId("tenant-5"), project: asProjectId("borealis") },
          { tenant: asTenantId("tenant-5"), project: asProjectId("atlas") },
        ],
        undefined,
        10,
      ),
      [
        { tenant: "tenant-5", project: "atlas", name: "atlas" },
        { tenant: "tenant-5", project: "borealis", name: "Borealis" },
      ],
    );
  });
});

const named = (tenant: string, project: string): Partition => ({
  tenant: asTenantId(tenant),
  project: asProjectId(project),
});

test("the inventory answers the readable projects it holds outside `Retention`, once each, in order, after any pair and up to the limit", async () => {
  await migratedDatabase("project_inventory_readable", async (subject) => {
    await subject.query(`INSERT INTO tenant(tenant) VALUES('a'),('b')`);
    await subject.query(
      `INSERT INTO project(tenant,project,lifecycle)
       VALUES('a','one','Active'),('a','two','Active'),('a','unread','Active'),
             ('b','kept','Retention'),('b','one','Active'),('b','two','Active')`,
    );
    const store = postgresProjectInventory(subject);
    const listed = async (after: Partition | undefined, limit: number) =>
      (
        await store.projects(
          [
            named("b", "one"),
            named("b", "kept"),
            named("a", "two"),
            named("a", "one"),
            named("a", "two"),
            named("a", "absent"),
          ],
          after,
          limit,
        )
      ).map((each) => `${each.tenant}/${each.project}`);
    assert.deepEqual(await listed(undefined, 10), ["a/one", "a/two", "b/one"]);
    assert.deepEqual(await listed(undefined, 2), ["a/one", "a/two"]);
    assert.deepEqual(await listed(named("a", "one"), 10), ["a/two", "b/one"]);
    assert.deepEqual(await listed(named("a", "unread"), 10), ["b/one"]);
    assert.deepEqual(await listed(named("aa", "none"), 10), ["b/one"]);
    assert.deepEqual(await store.projects([], undefined, 10), []);
  });
});
