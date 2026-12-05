/**
 * The inventory a member's projects are listed from, read on a database of its
 * own so that no other suite's project is on the page.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { postgresProjectInventory } from "../../src/adapters/postgres/projectInventory.ts";
import { migratedDatabase } from "./migrationHarness.ts";

test("the inventory names a project that has no name by its identity, and a named one by its name", async () => {
  await migratedDatabase("project_inventory", async (subject) => {
    await subject.query(`INSERT INTO tenant(tenant) VALUES('tenant-5')`);
    await subject.query(
      `INSERT INTO project(tenant,project,lifecycle,name)
       VALUES('tenant-5','atlas','Active',NULL),('tenant-5','borealis','Active','Borealis')`,
    );
    assert.deepEqual(
      await postgresProjectInventory(subject).projects(undefined, 10),
      [
        { tenant: "tenant-5", project: "atlas", name: "atlas" },
        { tenant: "tenant-5", project: "borealis", name: "Borealis" },
      ],
    );
  });
});
