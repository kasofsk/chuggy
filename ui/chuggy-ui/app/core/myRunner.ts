import { personalRunnersMax } from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  AgentPause,
  ExecutionSummary,
  PersonalRunnerResponse,
  TaskIdentity,
} from "../../../../src/contract/responses.ts";
import { personalRunnerPriorities } from "../../../../src/contract/rosters.ts";
import type {
  PersonalRunnerPriority,
  PersonalRunnerWait,
} from "../../../../src/contract/rosters.ts";
import type { ApiResult } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { failureWords } from "./failureWords.ts";
import { memoryMibFigure, quantityFigureCopy } from "./figures.ts";
import { executionStarting } from "./ticketLedger.ts";

export const myRunnerWithheld: Copy = { id: "runners-personal-withheld" };

export function myRunnerPriorityLabel(priority: PersonalRunnerPriority): Copy {
  switch (priority) {
    case "High":
      return { id: "runners-personal-project-priority-high" };
    case "Normal":
      return { id: "runners-personal-project-priority-normal" };
    case "Low":
      return { id: "runners-personal-project-priority-low" };
  }
}

export function myRunnerHeldLabel(identity: TaskIdentity): Copy {
  switch (identity.type) {
    case "WorkTask":
      return {
        id: "runners-personal-running-work",
        args: { cycle: identity.value.cycle },
      };
    case "EvaluationTask":
      return {
        id: "runners-personal-running-evaluation",
        args: {
          stage: identity.value.stage,
          cycle: identity.value.workCycle,
        },
      };
  }
}

export function myRunnerWaitingLabel(
  served: PersonalRunnerResponse["projects"][number],
): CopyOrData {
  return served.waitingTruncated
    ? {
        id: "runners-personal-project-waiting-more",
        args: { count: served.waiting },
      }
    : String(served.waiting);
}

export function myRunnerPriorityChosen(
  value: string,
): PersonalRunnerPriority | undefined {
  return personalRunnerPriorities.find((each) => each === value);
}

export function myRunnerShort(id: string): string {
  return /([0-9a-f]{8})(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.exec(id)?.[1] ?? id;
}

export function myRunnersCountLine(count: number): Copy {
  return { id: "runners-personal-count", args: { count } };
}

export function myRunnerRoom(
  runner: PersonalRunnerResponse | undefined,
): boolean {
  return (runner?.runners.length ?? 0) < personalRunnersMax;
}

export function myRunnerRemovalLine(short: string, last: boolean): Copy {
  return last
    ? { id: "runners-personal-removal-last", args: { short } }
    : { id: "runners-personal-removal", args: { short } };
}

export function myRunnerAddable(
  readable: readonly PartitionIdentity[],
  tenant: string,
  runner: PersonalRunnerResponse,
): readonly string[] {
  const served = new Set(runner.projects.map((each) => each.project));
  return readable
    .filter((each) => each.tenant === tenant && !served.has(each.project))
    .map((each) => each.project)
    .sort();
}

export function myRunnerLineProjects(
  readable: readonly PartitionIdentity[],
  tenant: string,
  framed: string | undefined,
): readonly string[] {
  if (framed !== undefined) return [framed];
  return readable
    .filter((each) => each.tenant === tenant)
    .map((each) => each.project)
    .sort();
}

export type RunnerWait = PersonalRunnerWait;

export function runnerWait(
  execution: ExecutionSummary,
): RunnerWait | undefined {
  if (execution.mine !== true) return undefined;
  if (execution.status === "Queued" || !executionStarting(execution))
    return undefined;
  return execution.personalRunnerWait;
}

export function runnerWaitPause(
  execution: ExecutionSummary,
  wait: RunnerWait | undefined,
): AgentPause | undefined {
  return wait === "Live" ? execution.paused : undefined;
}

export function runnerWaitRoom(
  execution: ExecutionSummary,
): ExecutionSummary["personalRunnerRoom"] {
  const wait = runnerWait(execution);
  if (wait !== "Live" || runnerWaitPause(execution, wait) !== undefined)
    return undefined;
  return execution.personalRunnerRoom;
}

export function memberRunnerRemoved(result: ApiResult<undefined>): CopyOrData {
  if (result.outcome === "Ok") return { id: "runners-member-removed" };
  if (result.outcome === "Absent") return { id: "runners-member-none" };
  return failureWords(result).word;
}

export const runnerWaitLine: Copy = { id: "runners-wait-waiting" };

export function runnerWaitRoomLine(
  room: NonNullable<ExecutionSummary["personalRunnerRoom"]>,
): Copy {
  return {
    id: "runners-wait-room",
    args: {
      free: quantityFigureCopy(memoryMibFigure(room.freeMib)),
      needed: quantityFigureCopy(memoryMibFigure(room.neededMib)),
    },
  };
}

export function runnerWaitWord(wait: RunnerWait): Copy | undefined {
  switch (wait) {
    case "Live":
      return undefined;
    case "Offline":
      return { id: "runners-wait-offline" };
    case "Unable":
      return { id: "runners-wait-unable" };
  }
}
