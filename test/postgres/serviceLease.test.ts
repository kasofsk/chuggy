/**
 * The service lease against a real PostgreSQL and under the roles that take
 * it: one holder at a time, a lapsed or released lease taken by the next
 * asker, two askers at once answered with one holder, and each role held to
 * its own service's row.
 *
 * A LAPSE IS WRITTEN, NOT WAITED FOR. A case puts the expiry in the past as
 * the owner, which is the fact a lapse is to the server.
 */

import assert from "node:assert/strict";
import { after, test } from "node:test";

import {
  finalizerRole,
  schedulerRole,
} from "../../src/adapters/postgres/schema.ts";
import { postgresPool } from "../../src/adapters/postgres/pool.ts";
import { postgresServiceLease } from "../../src/adapters/postgres/serviceLease.ts";
import {
  asServiceLeaseHolder,
  type ServiceLeaseService,
} from "../../src/interpreter/serviceLease.ts";
import {
  postgresHarnessDenial,
  postgresHarnessRolePool,
  postgresHarnessStalled,
  postgresHarnessUrl,
} from "./harness.ts";

const owner = postgresPool(postgresHarnessUrl());
const schedulerPool = postgresHarnessRolePool(schedulerRole);
const finalizerPool = postgresHarnessRolePool(finalizerRole);

after(async () => {
  await Promise.all([owner.end(), schedulerPool.end(), finalizerPool.end()]);
});

/** A lease longer than any case runs, so only a case's own write ends one. */
const leaseSecs = 600;

const scheduler = postgresServiceLease(schedulerPool, "Scheduler");
const finalizer = postgresServiceLease(finalizerPool, "Finalizer");
const first = asServiceLeaseHolder("holder-first");
const second = asServiceLeaseHolder("holder-second");

/** Puts `service`'s lease in the past, as its holder's lapse would. */
async function lapsed(service: ServiceLeaseService): Promise<void> {
  await owner.query(
    "UPDATE service_lease SET expires_at = now() - interval '1 second' WHERE service = $1",
    [service],
  );
}

/** Who holds `service`'s lease now, if anyone. */
async function holderOf(
  service: ServiceLeaseService,
): Promise<string | undefined> {
  const found = await owner.query<{ holder: string }>(
    "SELECT holder FROM service_lease WHERE service = $1 AND expires_at > now()",
    [service],
  );
  return found.rows[0]?.holder;
}

test("a held lease is extended for its holder and refused to every other until it lapses", async () => {
  assert.equal(await scheduler.hold(first, leaseSecs), true);
  assert.equal(await scheduler.hold(second, leaseSecs), false);
  assert.equal(await scheduler.hold(first, leaseSecs), true);
  assert.equal(await holderOf("Scheduler"), first);
  await lapsed("Scheduler");
  assert.equal(await scheduler.hold(second, leaseSecs), true);
  assert.equal(await scheduler.hold(first, leaseSecs), false);
  assert.equal(await holderOf("Scheduler"), second);
  await lapsed("Scheduler");
});

test("a released lease is taken by the next asker, and a release by one who no longer holds it ends nothing", async () => {
  assert.equal(await finalizer.hold(first, leaseSecs), true);
  await finalizer.release(first);
  assert.equal(await holderOf("Finalizer"), undefined);
  assert.equal(await finalizer.hold(second, leaseSecs), true);
  await finalizer.release(first);
  assert.equal(await holderOf("Finalizer"), second);
  await lapsed("Finalizer");
});

test("two copies asking at once for a lapsed lease are answered with one holder", async () => {
  assert.equal(await scheduler.hold(first, leaseSecs), true);
  await lapsed("Scheduler");
  const blocker = await owner.connect();
  try {
    await blocker.query("BEGIN");
    await blocker.query(
      "SELECT 1 FROM service_lease WHERE service = 'Scheduler' FOR UPDATE",
    );
    const asking = [
      scheduler.hold(first, leaseSecs),
      scheduler.hold(second, leaseSecs),
    ];
    await postgresHarnessStalled(owner, 2);
    await blocker.query("COMMIT");
    const answered = await Promise.all(asking);
    assert.equal(answered.filter((held) => held).length, 1);
    assert.equal(
      await holderOf("Scheduler"),
      answered[0] === true ? first : second,
    );
  } finally {
    await blocker.query("ROLLBACK").catch(() => undefined);
    blocker.release();
  }
  await lapsed("Scheduler");
});

test("each role takes, reads and ends only its own service's lease", async () => {
  assert.equal(await finalizer.hold(first, leaseSecs), true);
  await assert.rejects(
    postgresServiceLease(schedulerPool, "Finalizer").hold(second, leaseSecs),
    /row-level security/u,
  );
  await postgresServiceLease(schedulerPool, "Finalizer").release(first);
  assert.equal(await holderOf("Finalizer"), first);
  const seen = await schedulerPool.query<{ service: string }>(
    "SELECT service FROM service_lease",
  );
  assert.ok(seen.rows.every((row) => row.service === "Scheduler"));
  await assert.rejects(
    schedulerPool.query("DELETE FROM service_lease"),
    postgresHarnessDenial("service_lease"),
  );
  await lapsed("Finalizer");
});
