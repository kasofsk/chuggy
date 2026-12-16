import assert from "node:assert/strict";

import { postgresWorkerPoolRoster } from "../../src/adapters/postgres/workerPool.ts";
import type {
  ExecutionId,
  ExecutionRoutes,
} from "../../src/interpreter/executionScheduler.ts";
import type { ExecutionSchedulerService } from "../../src/interpreter/executionSchedulerRun.ts";
import type { ProjectAccess } from "../../src/interpreter/projectAccess.ts";
import {
  schedulerBriefingReads,
  schedulerClaimFor,
  schedulerOwner,
  schedulerProject,
  schedulerRouting,
  type SchedulerProject,
  type SchedulerRig,
} from "./schedulerHarness.ts";
import { schedulerRootService } from "./schedulerRootPorts.ts";

export const poolRoutes: ExecutionRoutes = { Work: "Pool", Evaluation: "Pool" };

export function poolRoutedService(
  rig: SchedulerRig,
  access: ProjectAccess,
): ExecutionSchedulerService {
  return {
    ...schedulerRootService,
    store: rig.store,
    placement: {
      ...schedulerRootService.placement,
      place: (placement) =>
        Promise.reject(
          new Error(
            `scheduler pools suite: ${placement.execution} was placed in the cluster`,
          ),
        ),
    },
    workerPools: postgresWorkerPoolRoster(rig.pool),
    access,
    policy: {
      routing: schedulerRouting(poolRoutes),
      profileFor: () =>
        Promise.resolve({
          resolved: "Profile",
          profile: { profile: "standard", runtimeVersion: "1" },
          grant: {
            tools: [],
            credentials: [],
            network: false,
            filesystem: "WriteWorkspace",
            mayCompleteTask: false,
          },
        }),
    },
    runtimeFacts: {
      facts: () =>
        Promise.resolve({
          read: "Facts",
          facts: { changedFiles: [], handoff: [] },
        }),
    },
    ...schedulerBriefingReads(rig.pool),
  };
}

export interface PoolRouted {
  readonly project: SchedulerProject;
  readonly execution: ExecutionId;
}

export function poolRoutedKey(routed: PoolRouted): readonly string[] {
  const { tenant, project } = routed.project.partition;
  return [tenant, project, routed.execution];
}

export async function poolRoutedExecution(
  rig: SchedulerRig,
  label: string,
): Promise<PoolRouted> {
  const project = await schedulerProject(rig, label, { tasks: 1 });
  const owner = schedulerOwner(label);
  await rig.store.registerSpawn(
    await schedulerClaimFor(rig, project.partition, project.request, owner),
    1,
    poolRoutes,
  );
  const admitted = await rig.store.admit(project.cluster);
  if (admitted.admitted !== "Admitted")
    throw new Error(`scheduler pools suite: ${label} admitted no execution`);
  return { project, execution: admitted.execution };
}

export async function poolRoutedStanding(
  rig: SchedulerRig,
  routed: PoolRouted,
): Promise<{
  readonly execution: Record<string, unknown>;
  readonly attempts: readonly Record<string, unknown>[];
}> {
  const key = poolRoutedKey(routed);
  const [execution] = await rig.harness.query(
    `SELECT status, outcome, blocked_reason, retries_spent::int AS retries_spent,
            placement_backoff_from IS NOT NULL AS backed_off
       FROM execution WHERE tenant=$1 AND project=$2 AND execution=$3`,
    key,
  );
  assert.ok(execution !== undefined);
  const attempts = await rig.harness.query(
    `SELECT state, evidence, pool FROM execution_attempt
      WHERE tenant=$1 AND project=$2 AND execution=$3
      ORDER BY opened_at, attempt`,
    key,
  );
  return { execution, attempts };
}

export const poolRoutedUnsettled = {
  outcome: null,
  blocked_reason: null,
  retries_spent: 0,
};
