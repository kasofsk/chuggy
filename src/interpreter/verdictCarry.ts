import { materialDigest } from "./ticketDefinition.ts";
import type { TicketId } from "../domain/ids.ts";
import type { ExecutionOutcome } from "./executionScheduler.ts";
import type { ExecutionId } from "./schedulerIdentity.ts";
import type { WorkloadTask } from "./workloadTask.ts";

export type VerdictCarryReevaluation = "Always" | "OnChange";

export type VerdictCarryStack = "Unstacked" | "Landed" | "NotLanded";

export const allVerdictCarryStacks: readonly VerdictCarryStack[] = [
  "Unstacked",
  "Landed",
  "NotLanded",
];

export interface VerdictCarryTask {
  readonly execution: ExecutionId;
  readonly ticket: TicketId;
  readonly stage: number;
  readonly evaluator: number;
  readonly workCycle: number;
  readonly generation: number;
  readonly workloadDigest: string | undefined;
  readonly changeIdentity: string | undefined;
  readonly stack: VerdictCarryStack;
}

export interface VerdictCarryCurrent extends VerdictCarryTask {
  readonly reevaluate: VerdictCarryReevaluation;
  readonly runsCommands: boolean;
  readonly queueChecksFailedCycle: number | undefined;
}

export interface VerdictCarryEarlier extends VerdictCarryTask {
  readonly outcome: ExecutionOutcome | undefined;
  readonly handoffs: number;
}

function verdictCarryRequireTask(task: VerdictCarryTask, what: string): void {
  for (const [name, value] of [
    ["stage", task.stage],
    ["evaluator", task.evaluator],
    ["work cycle", task.workCycle],
    ["generation", task.generation],
  ] as const)
    if (!Number.isSafeInteger(value) || value < 1)
      throw new RangeError(`verdict carry: the ${what}'s ${name} is not a key`);
}

function verdictCarryCandidateBeforeQueueFailure(
  current: VerdictCarryCurrent,
  earlier: VerdictCarryEarlier,
): boolean {
  return (
    current.runsCommands &&
    current.queueChecksFailedCycle !== undefined &&
    earlier.workCycle < current.queueChecksFailedCycle
  );
}

function verdictCarryCandidate(
  current: VerdictCarryCurrent,
  earlier: VerdictCarryEarlier,
): boolean {
  return (
    !verdictCarryCandidateBeforeQueueFailure(current, earlier) &&
    earlier.execution !== current.execution &&
    earlier.ticket === current.ticket &&
    earlier.stage === current.stage &&
    earlier.evaluator === current.evaluator &&
    earlier.workCycle < current.workCycle &&
    earlier.outcome === "Passed" &&
    earlier.handoffs === 0 &&
    earlier.workloadDigest !== undefined &&
    earlier.workloadDigest === current.workloadDigest &&
    earlier.changeIdentity !== undefined &&
    earlier.changeIdentity === current.changeIdentity &&
    earlier.stack !== "NotLanded"
  );
}

function verdictCarryLater(
  left: VerdictCarryTask,
  right: VerdictCarryTask,
): boolean {
  return (
    left.workCycle > right.workCycle ||
    (left.workCycle === right.workCycle && left.generation > right.generation)
  );
}

export function verdictCarrySource(
  current: VerdictCarryCurrent,
  earlier: readonly VerdictCarryEarlier[],
): ExecutionId | undefined {
  verdictCarryRequireTask(current, "current task");
  const failed = current.queueChecksFailedCycle;
  if (
    failed !== undefined &&
    (!Number.isSafeInteger(failed) || failed < 1 || failed > current.workCycle)
  )
    throw new RangeError(
      "verdict carry: the queue checks failure's work cycle is not one up to the current task's",
    );
  if (current.reevaluate !== "OnChange") return undefined;
  let latest: VerdictCarryEarlier | undefined;
  for (const task of earlier) {
    verdictCarryRequireTask(task, "earlier task");
    if (!Number.isSafeInteger(task.handoffs) || task.handoffs < 0)
      throw new RangeError("verdict carry: a handoff count is not a count");
    if (!verdictCarryCandidate(current, task)) continue;
    if (latest === undefined || verdictCarryLater(task, latest)) latest = task;
  }
  if (latest !== undefined && latest.workCycle >= current.workCycle)
    throw new Error("verdict carry: a carried verdict is not from earlier");
  if (
    latest !== undefined &&
    verdictCarryCandidateBeforeQueueFailure(current, latest)
  )
    throw new Error(
      "verdict carry: a carried command verdict predates a queue checks failure",
    );
  return latest?.execution;
}

export function verdictCarryReevaluation(
  task: WorkloadTask | undefined,
): VerdictCarryReevaluation {
  if (task === undefined || task.workload.runner === "Approval")
    return "Always";
  return task.workload.reevaluate ?? "Always";
}

export function verdictCarryRunsCommands(
  task: WorkloadTask | undefined,
): boolean {
  return task?.workload.runner === "Commands";
}

export function verdictCarryWorkloadDigest(
  task: WorkloadTask | undefined,
): string | undefined {
  if (task === undefined || task.workload.runner === "Approval")
    return undefined;
  return materialDigest({
    workload: { ...task.workload, reevaluate: undefined },
    ticketChecks: task.ticketChecks,
  });
}
