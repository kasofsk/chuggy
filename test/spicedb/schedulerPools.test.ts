import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { postgresPersonalRunnerRegistry } from "../../src/adapters/postgres/personalRunner.ts";
import { apiRole } from "../../src/adapters/postgres/schema.ts";
import { executionSchedulerLaunch } from "../../src/interpreter/executionSchedulerRun.ts";
import { oidcPrincipal } from "../../src/interpreter/principal.ts";
import type { ProjectAccess } from "../../src/interpreter/projectAccess.ts";
import {
  projectPrincipalGrant,
  tenantPrincipalGrant,
  type ProjectGrant,
} from "../../src/interpreter/projectGrant.ts";
import { postgresHarnessRolePool } from "../postgres/harness.ts";
import { schedulerRigOpen } from "../postgres/schedulerHarness.ts";
import {
  poolRoutedExecution,
  poolRoutedKey,
  poolRoutedService,
  poolRoutedStanding,
  poolRoutedUnsettled,
  type PoolRouted,
} from "../postgres/schedulerPoolsHarness.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessAccessAt,
  spicedbHarnessGrants,
  spicedbHarnessIssuer,
  spicedbHarnessSuite,
  spicedbHarnessUnreachable,
} from "./harness.ts";

spicedbHarnessSuite();

const rig = await schedulerRigOpen();
const apiPool = postgresHarnessRolePool(apiRole);

after(async () => {
  await apiPool.end();
  await rig.close();
});

const personalRegistry = postgresPersonalRunnerRegistry(apiPool);
const grants = spicedbHarnessGrants();

async function ownerMade(routed: PoolRouted): Promise<string> {
  const subject = `member-${randomUUID()}`;
  await rig.harness.query(
    `UPDATE execution SET owner=$4
      WHERE tenant=$1 AND project=$2 AND execution=$3`,
    [...poolRoutedKey(routed), oidcPrincipal(spicedbHarnessIssuer, subject)],
  );
  return subject;
}

function ownerGrants(
  routed: PoolRouted,
  subject: string,
): readonly [ProjectGrant, ProjectGrant] {
  const { partition } = routed.project;
  return [
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      relation: "personal_runners",
    }),
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation: "viewers",
    }),
  ];
}

async function runnerOwning(
  routed: PoolRouted,
): Promise<readonly [ProjectGrant, ProjectGrant]> {
  const { partition } = routed.project;
  const subject = await ownerMade(routed);
  const owner = oidcPrincipal(spicedbHarnessIssuer, subject);
  assert.equal(
    await personalRegistry.register({
      tenant: partition.tenant,
      owner,
      capabilities: ["Platform:Linux:Amd64"],
      clientId: `chuggy-personal-${randomUUID()}`,
      principal: oidcPrincipal(spicedbHarnessIssuer, `runner-${randomUUID()}`),
    }),
    "Registered",
  );
  assert.equal(
    await personalRegistry.allow(
      { tenant: partition.tenant, owner },
      partition.project,
    ),
    "Allowed",
  );
  return ownerGrants(routed, subject);
}

async function launched(routed: PoolRouted, access: ProjectAccess) {
  await executionSchedulerLaunch(
    poolRoutedService(rig, access),
    routed.project.epoch,
  );
  return poolRoutedStanding(rig, routed);
}

const blocked = {
  execution: {
    status: "Terminal",
    outcome: "Blocked",
    blocked_reason: "RequiredCapabilityUnavailable",
    retries_spent: 0,
    backed_off: true,
  },
  attempts: [
    { state: "Withdrawn", evidence: "PlacementIncompatible", pool: null },
  ],
};

const waiting = {
  execution: {
    status: "Launching",
    ...poolRoutedUnsettled,
    backed_off: false,
  },
  attempts: [{ state: "Placing", evidence: null, pool: null }],
};

test("work whose owner's tuples stand but who has no runner for it is blocked", async () => {
  const routed = await poolRoutedExecution(rig, "spicedb-pools-refused");
  for (const grant of ownerGrants(routed, await ownerMade(routed)))
    await grants.write(grant);
  assert.deepEqual(await launched(routed, spicedbHarnessAccess()), blocked);
});

test("an execution with no owner is blocked", async () => {
  const routed = await poolRoutedExecution(rig, "spicedb-pools-ownerless");
  assert.deepEqual(await launched(routed, spicedbHarnessAccess()), blocked);
});

test("an owner's runner whose tuples stand leaves work it could run waiting on its attempt while it does not poll", async () => {
  const routed = await poolRoutedExecution(rig, "spicedb-pools-permitted");
  for (const grant of await runnerOwning(routed)) await grants.write(grant);
  assert.deepEqual(await launched(routed, spicedbHarnessAccess()), waiting);
});

test("an owner's runner whose owner's tuple was taken away is revoked, so work only it would run is blocked", async () => {
  const routed = await poolRoutedExecution(rig, "spicedb-pools-revoked");
  const [permit, member] = await runnerOwning(routed);
  await grants.write(member);
  await grants.write(permit);
  await grants.remove(permit);
  assert.deepEqual(await launched(routed, spicedbHarnessAccess()), blocked);
});

test("an authority that cannot be reached decides nothing, so work an owner's runner might run still waits", async () => {
  const routed = await poolRoutedExecution(rig, "spicedb-pools-outage");
  await runnerOwning(routed);
  assert.deepEqual(
    await launched(routed, spicedbHarnessAccessAt(spicedbHarnessUnreachable)),
    waiting,
  );
});
