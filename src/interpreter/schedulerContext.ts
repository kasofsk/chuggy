import {
  recordScheduler,
  type BacklogScope,
  type SchedulerTelemetry,
} from "./executionScheduler.ts";
export { allBacklogScopes, type BacklogScope } from "./executionScheduler.ts";
import type { Partition } from "./projectStore.ts";
import type { ProjectCommand } from "./projectCommand.ts";

export type BacklogVerdict =
  | { readonly admits: "Admits" }
  | {
      readonly admits: "Backlogged";
      readonly scope: BacklogScope;
      readonly retryAfterSeconds: number;
    };

export interface ExecutionBacklogGuard {
  admitsDispatch(partition: Partition): Promise<BacklogVerdict>;
}

export function dispatchNeedsExecutionHeadroom(
  command: ProjectCommand,
): boolean {
  switch (command.command) {
    case "ManualDispatch":
    case "ProposeDispatch":
      return true;
    case "Decide":
    case "ReleaseDraft":
    case "UpdateTicket":
    case "ChangeTicketOverrides":
    case "ResolveNativeAction":
      return false;
  }
}

export const openExecutionBacklogGuard: ExecutionBacklogGuard = {
  admitsDispatch: () => Promise.resolve({ admits: "Admits" }),
};

async function observedVerdict(
  guard: ExecutionBacklogGuard,
  telemetry: SchedulerTelemetry,
  partition: Partition,
): Promise<BacklogVerdict> {
  const verdict = await guard.admitsDispatch(partition);
  const scope: BacklogScope | undefined =
    verdict.admits === "Backlogged" ? verdict.scope : undefined;
  recordScheduler(telemetry, (metrics) => {
    metrics.backlog(verdict.admits, scope);
  });
  return verdict;
}

export function observedExecutionBacklogGuard(
  guard: ExecutionBacklogGuard,
  telemetry: SchedulerTelemetry,
): ExecutionBacklogGuard {
  return {
    admitsDispatch: (partition) => observedVerdict(guard, telemetry, partition),
  };
}
