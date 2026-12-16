import type { AccountAgent } from "../contract/rosters.ts";
import type {
  BlockedReason,
  ExecutionRoute,
  ExecutionStatus,
  LogicalExecution,
} from "./executionScheduler.ts";
import type {
  ExecutionRequirement,
  Platform,
} from "../contract/executionRequirement.ts";
import type { Principal } from "./principal.ts";
import type { Partition } from "./projectStore.ts";

export const allWorkerPoolPlacementPhases = [
  "Waiting",
  "Assigned",
  "ResultPending",
  "PlacementCancelled",
] as const;
export type WorkerPoolPlacementPhase =
  (typeof allWorkerPoolPlacementPhases)[number];

export const allWorkerPoolPlacementOutcomes = [
  "NotApplicable",
  "Placeable",
  "Unavailable",
  "DefinitiveIncompatibility",
] as const;
export type WorkerPoolPlacementOutcome =
  (typeof allWorkerPoolPlacementOutcomes)[number];

export interface WorkerPoolPolicy {
  readonly draining: boolean;
  readonly trust: number;
  readonly secretsAllowed: boolean;
  readonly sourceAllowed: boolean;
  readonly owner: Principal | undefined;
  readonly allowlist: readonly Partition[];
}

export interface WorkerPoolDemand {
  readonly trustMin: number;
  readonly secretsRequired: boolean;
  readonly sourceRequired: boolean;
  readonly ownerOf: Principal | undefined;
}

export const workerPoolPolicyRegistered: WorkerPoolPolicy = {
  draining: false,
  trust: 1,
  secretsAllowed: true,
  sourceAllowed: true,
  owner: undefined,
  allowlist: [],
};

export const workerPoolDemandRouted: WorkerPoolDemand = {
  trustMin: 1,
  secretsRequired: true,
  sourceRequired: true,
  ownerOf: undefined,
};

export function workerPoolDemandOf(
  execution: Pick<LogicalExecution, "owner">,
): WorkerPoolDemand {
  return { ...workerPoolDemandRouted, ownerOf: execution.owner };
}

export interface WorkerPoolRunner extends WorkerPoolPolicy {
  readonly partition: Partition;
  readonly pool: string;
  readonly principal: Principal;
  readonly enabled: boolean;
  readonly revoked: boolean;
  readonly capabilities: readonly string[];
  readonly memoryCeilingMib: number | undefined;
  readonly agentsAdvertised: boolean;
}

export interface WorkerPoolSession {
  readonly partition: Partition;
  readonly pool: string;
  readonly principal: Principal;
  readonly leaseOpen: boolean;
  readonly held: number;
  readonly heldMax: number;
}

export interface WorkerPoolPlacement {
  readonly partition: Partition;
  readonly status: ExecutionStatus;
  readonly phase: WorkerPoolPlacementPhase;
  readonly requirement: ExecutionRequirement;
  readonly route: ExecutionRoute;
  readonly demand: WorkerPoolDemand;
  readonly memoryMib: number;
  readonly agent: AccountAgent | undefined;
}

export interface WorkerPoolEnrolment {
  readonly pool: WorkerPoolRunner;
  readonly session: WorkerPoolSession | undefined;
}

export function workerPoolPlatformToken(platform: Platform): string {
  return `Platform:${platform.operatingSystem}:${platform.architecture}`;
}

function workerPoolSamePartition(left: Partition, right: Partition): boolean {
  return left.tenant === right.tenant && left.project === right.project;
}

export function workerPoolInventoryMatches(
  requirement: ExecutionRequirement,
  pool: WorkerPoolRunner,
): boolean {
  switch (requirement.mode) {
    case "Container":
      return pool.capabilities.includes(workerPoolPlatformToken(requirement));
    case "Capability":
      return (
        pool.capabilities.includes(workerPoolPlatformToken(requirement)) &&
        requirement.capabilities.every((capability) =>
          pool.capabilities.includes(capability),
        )
      );
  }
}

export function workerPoolAgentToken(agent: AccountAgent): string {
  return `Agent:${agent}`;
}

export function workerPoolAgentOffered(
  placement: WorkerPoolPlacement,
  pool: WorkerPoolRunner,
): boolean {
  return (
    placement.agent === undefined ||
    !pool.agentsAdvertised ||
    pool.capabilities.includes(workerPoolAgentToken(placement.agent))
  );
}

export function workerPoolSizeFits(
  placement: WorkerPoolPlacement,
  pool: WorkerPoolRunner,
): boolean {
  return (
    pool.memoryCeilingMib === undefined ||
    placement.memoryMib <= pool.memoryCeilingMib
  );
}

export function workerPoolPolicyConfigures(
  pool: WorkerPoolRunner,
  placement: WorkerPoolPlacement,
): boolean {
  const demand = placement.demand;
  return (
    placement.route === "Pool" &&
    pool.enabled &&
    !pool.revoked &&
    demand.ownerOf !== undefined &&
    pool.owner === demand.ownerOf &&
    pool.allowlist.some((allowed) =>
      workerPoolSamePartition(allowed, placement.partition),
    ) &&
    pool.trust >= demand.trustMin &&
    (!demand.secretsRequired || pool.secretsAllowed) &&
    (!demand.sourceRequired || pool.sourceAllowed)
  );
}

export function workerPoolPolicyAllows(
  pool: WorkerPoolRunner,
  placement: WorkerPoolPlacement,
): boolean {
  return !pool.draining && workerPoolPolicyConfigures(pool, placement);
}

export function workerPoolSessionIsCurrent(
  pool: WorkerPoolRunner,
  session: WorkerPoolSession,
): boolean {
  return (
    workerPoolSamePartition(session.partition, pool.partition) &&
    session.pool === pool.pool &&
    session.principal === pool.principal &&
    session.leaseOpen
  );
}

export function workerPoolSessionHasSlot(session: WorkerPoolSession): boolean {
  if (!Number.isSafeInteger(session.held) || session.held < 0)
    throw new RangeError("worker pool held must be a non-negative integer");
  if (!Number.isSafeInteger(session.heldMax) || session.heldMax <= 0)
    throw new RangeError("worker pool heldMax must be a positive integer");
  return session.held < session.heldMax;
}

export function workerPoolCanAssign(
  placement: WorkerPoolPlacement,
  enrolment: WorkerPoolEnrolment,
  assignment: string,
  assignmentsBound: ReadonlySet<string>,
): boolean {
  const { pool, session } = enrolment;
  if (session === undefined) return false;
  return (
    placement.status === "Launching" &&
    placement.phase === "Waiting" &&
    !assignmentsBound.has(assignment) &&
    workerPoolPolicyAllows(pool, placement) &&
    workerPoolSessionIsCurrent(pool, session) &&
    workerPoolSessionHasSlot(session) &&
    workerPoolInventoryMatches(placement.requirement, pool) &&
    workerPoolSizeFits(placement, pool) &&
    workerPoolAgentOffered(placement, pool)
  );
}

export function workerPoolPlacementOutcome(
  placement: WorkerPoolPlacement,
  enrolments: readonly WorkerPoolEnrolment[],
): WorkerPoolPlacementOutcome {
  if (placement.route !== "Pool") return "NotApplicable";
  const configured = enrolments.filter(
    ({ pool }) =>
      workerPoolPolicyConfigures(pool, placement) &&
      workerPoolInventoryMatches(placement.requirement, pool) &&
      workerPoolSizeFits(placement, pool),
  );
  if (
    configured.some(
      ({ pool, session }) =>
        session !== undefined &&
        workerPoolPolicyAllows(pool, placement) &&
        workerPoolSessionIsCurrent(pool, session) &&
        workerPoolSessionHasSlot(session) &&
        workerPoolAgentOffered(placement, pool),
    )
  )
    return "Placeable";
  return configured.length > 0 ? "Unavailable" : "DefinitiveIncompatibility";
}

export type WorkerPoolAnswered = Pick<
  WorkerPoolRunner,
  | "partition"
  | "pool"
  | "principal"
  | "capabilities"
  | "memoryCeilingMib"
  | "owner"
  | "allowlist"
  | "revoked"
>;

function workerPoolOutcomeRegisteredRunner(
  registered: WorkerPoolAnswered,
): WorkerPoolRunner {
  return {
    ...workerPoolPolicyRegistered,
    owner: registered.owner,
    allowlist: registered.allowlist,
    partition: registered.partition,
    pool: registered.pool,
    principal: registered.principal,
    enabled: true,
    revoked: registered.revoked,
    capabilities: registered.capabilities,
    memoryCeilingMib: registered.memoryCeilingMib,
    agentsAdvertised: false,
  };
}

export function workerPoolOutcomeRegistered(
  execution: LogicalExecution,
  registered: readonly WorkerPoolAnswered[],
  memoryMibDefault: number,
): WorkerPoolPlacementOutcome {
  return workerPoolPlacementOutcome(
    {
      partition: execution.partition,
      status: execution.status,
      phase: "Waiting",
      requirement: execution.requirement,
      route: execution.route,
      demand: workerPoolDemandOf(execution),
      memoryMib: execution.resources?.memoryMib ?? memoryMibDefault,
      agent: undefined,
    },
    registered.map((pool) => ({
      pool: workerPoolOutcomeRegisteredRunner(pool),
      session: undefined,
    })),
  );
}

export function workerPoolIncompatibility(
  execution: LogicalExecution,
  registered: readonly WorkerPoolAnswered[],
  memoryMibDefault: number,
): Extract<
  BlockedReason,
  "RequiredCapabilityUnavailable" | "RequiredMemoryUnavailable"
> {
  const unbounded = registered.map((pool) => ({
    ...pool,
    memoryCeilingMib: undefined,
  }));
  return workerPoolOutcomeRegistered(execution, unbounded, memoryMibDefault) ===
    "DefinitiveIncompatibility"
    ? "RequiredCapabilityUnavailable"
    : "RequiredMemoryUnavailable";
}
