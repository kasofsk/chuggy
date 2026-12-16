import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import {
  asPlacementId,
  asSchedulerOwnerId,
  type AttemptPlacement,
} from "../../src/interpreter/executionScheduler.ts";
import {
  executionSchedulerPass,
  type ExecutionSchedulerService,
} from "../../src/interpreter/executionSchedulerRun.ts";
import { memoryProjectAccess } from "./projectAccessMemory.ts";
import {
  schedulerProject,
  schedulerRigOpen,
  schedulerRouting,
  type SchedulerProject,
} from "./schedulerHarness.ts";
import { poolRoutedService } from "./schedulerPoolsHarness.ts";
import {
  serviceLeaseHarnessCopy,
  serviceLeaseHarnessHeld,
  serviceLeaseHarnessLapsed,
  type ServiceLeaseHarnessCopy,
} from "./serviceLeaseHarness.ts";

const rig = await schedulerRigOpen();
after(() => rig.close());

interface Cluster {
  readonly project: SchedulerProject;
  readonly placed: string[];
  readonly hold?: () => Promise<void>;
}

function serviceOver(cluster: Cluster): ExecutionSchedulerService {
  const service = poolRoutedService(rig, memoryProjectAccess());
  return {
    ...service,
    placement: {
      ...service.placement,
      place: async (placement: AttemptPlacement) => {
        if (placement.partition.project === cluster.project.partition.project) {
          cluster.placed.push(placement.attempt);
          await cluster.hold?.();
        }
        return {
          placed: "Placed",
          placement: asPlacementId(`placement-${randomUUID()}`),
        };
      },
    },
    policy: { ...service.policy, routing: schedulerRouting() },
  };
}

function copyOf(
  project: SchedulerProject,
  cluster: Cluster,
  label: string,
): ServiceLeaseHarnessCopy {
  return serviceLeaseHarnessCopy(rig.pool, "Scheduler", label, async () => {
    await executionSchedulerPass(
      serviceOver(cluster),
      asSchedulerOwnerId(`scheduler-${label}`),
      project.epoch,
      project.cluster,
    );
  });
}

async function attemptsOf(
  project: SchedulerProject,
): Promise<readonly { attempt: string; state: string }[]> {
  return (await rig.harness.query(
    `SELECT attempt, state FROM execution_attempt
      WHERE tenant=$1 AND project=$2 ORDER BY opened_at, attempt`,
    [project.partition.tenant, project.partition.project],
  )) as readonly { attempt: string; state: string }[];
}

async function liveOf(project: SchedulerProject): Promise<readonly string[]> {
  return (await attemptsOf(project))
    .filter((row) => row.state === "Placing" || row.state === "Running")
    .map((row) => row.attempt);
}

async function outwaited(project: SchedulerProject): Promise<void> {
  const key = [project.partition.tenant, project.partition.project];
  await rig.harness.query(
    `UPDATE execution_attempt SET lease_expires_at=now()-interval '1 second'
      WHERE tenant=$1 AND project=$2 AND state IN ('Placing','Running')`,
    key,
  );
  await rig.harness.query(
    `UPDATE execution SET placement_backoff_from=now()-interval '1 hour'
      WHERE tenant=$1 AND project=$2 AND status NOT IN ('Terminal','Cancelled')`,
    key,
  );
}

test("of two copies only the lease holder schedules, and the work is placed once", async () => {
  const project = await schedulerProject(rig, "lease-two-copies", {
    tasks: 1,
  });
  const cluster: Cluster = { project, placed: [] };
  const first = copyOf(project, cluster, "lease-two-first");
  const second = copyOf(project, cluster, "lease-two-second");
  await first.pass();
  await second.pass();
  await first.pass();
  assert.equal(second.worked(), 0);
  const live = await liveOf(project);
  assert.equal(live.length, 1);
  assert.deepEqual(cluster.placed, live);
  assert.deepEqual([...first.losses, ...second.losses], []);
  await serviceLeaseHarnessLapsed(rig.harness.pool, "Scheduler");
});

test("a holder killed mid-placement is not doubled by the standby, before the lease lapses or after", async () => {
  const project = await schedulerProject(rig, "lease-killed", { tasks: 1 });
  const held = serviceLeaseHarnessHeld();
  const cluster: Cluster = { project, placed: [], hold: held.hold };
  const holder = copyOf(project, cluster, "lease-killed-holder");
  const standby = copyOf(project, cluster, "lease-killed-standby");
  void holder.pass();
  await held.reached;
  const [placing] = await liveOf(project);
  assert.deepEqual(cluster.placed, [placing]);

  await outwaited(project);
  await standby.pass();
  assert.equal(standby.worked(), 0, "the standby ran while the lease was held");
  assert.deepEqual(await liveOf(project), [placing]);
  assert.deepEqual(cluster.placed, [placing]);

  await serviceLeaseHarnessLapsed(rig.harness.pool, "Scheduler");
  await standby.pass();
  assert.deepEqual(await liveOf(project), []);
  await outwaited(project);
  await standby.pass();
  const [replacing] = await liveOf(project);
  assert.ok(replacing !== undefined && replacing !== placing);
  await standby.pass();
  assert.deepEqual(cluster.placed, [placing, replacing]);
  assert.deepEqual(await liveOf(project), [replacing]);
  assert.deepEqual(
    (await attemptsOf(project)).map((row) => row.state),
    ["Lost", "Running"],
  );
  assert.deepEqual([...standby.losses, ...holder.losses], []);
  await serviceLeaseHarnessLapsed(rig.harness.pool, "Scheduler");
});
