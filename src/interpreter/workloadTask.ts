import {
  configurationWithOverrides,
  type ConfigurationOverrides,
} from "../contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../contract/configurationSelection.ts";
import type { ConfigurationPin } from "./projectDecision.ts";
import {
  selectedCatalogEntries,
  selectedEvaluatorWorkload,
  selectedFirstCommandsEvaluator,
  workloadConfigurationReadiness,
  type CatalogSelection,
  type PlacedWorkload,
  type Workload,
} from "../contract/workloadConfiguration.ts";

export interface WorkloadTask {
  readonly workload: Workload;
  readonly ticketChecks: boolean;
}

export interface PinnedWorkloadTask extends ConfigurationPin {
  readonly version: 2;
  readonly workload: PlacedWorkload;
  readonly ticketChecks: boolean;
}

export type PinnedWorkloadTaskRead =
  | {
      readonly read: "Configuration";
      readonly configuration: PinnedWorkloadTask;
    }
  | {
      readonly read: "Incompatible";
      readonly fault: "WorkloadUnselected" | "ApprovalNotRunnable";
    };

export type WorkloadTaskPosition =
  | { readonly taskKind: "Work" }
  | {
      readonly taskKind: "Evaluation";
      readonly stage: number;
      readonly evaluator: number;
    };

export interface NamedWorkloadTask extends WorkloadTask {
  readonly name: string;
  readonly stage?: string;
}

export function catalogWorkloadTask(
  value: unknown,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
  position: WorkloadTaskPosition,
): WorkloadTask | undefined {
  const task = catalogNamedWorkloadTask(value, overrides, selection, position);
  return task === undefined
    ? undefined
    : { workload: task.workload, ticketChecks: task.ticketChecks };
}

export function catalogSelected(
  value: unknown,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
): CatalogSelection | undefined {
  const ready = workloadConfigurationReadiness(
    configurationWithOverrides(value, {
      workloads: overrides?.workloads,
      plans: overrides?.plans,
    }),
  );
  if (ready.readiness !== "Ready") return undefined;
  const selected = selectedCatalogEntries(ready.configuration, selection);
  return selected.selected === "Selected" ? selected.value : undefined;
}

export function catalogNamedWorkloadTask(
  value: unknown,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
  position: WorkloadTaskPosition,
): NamedWorkloadTask | undefined {
  const selected = catalogSelected(value, overrides, selection);
  if (selected === undefined) return undefined;
  if (position.taskKind === "Work")
    return { ...selected.work, ticketChecks: false };
  const stage = position.stage + 1;
  const evaluator = selectedEvaluatorWorkload(
    selected,
    stage,
    position.evaluator,
  );
  const named = selected.plan.stages[position.stage]?.name;
  if (evaluator === undefined || named === undefined) return undefined;
  const commanded = selectedFirstCommandsEvaluator(selected);
  return {
    ...evaluator,
    stage: named,
    ticketChecks:
      commanded?.stage === stage && commanded.evaluator === position.evaluator,
  };
}

export function pinnedWorkloadTask(
  value: unknown,
  pin: ConfigurationPin,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
  position: WorkloadTaskPosition,
): PinnedWorkloadTaskRead {
  const task = catalogWorkloadTask(value, overrides, selection, position);
  if (task === undefined)
    return { read: "Incompatible", fault: "WorkloadUnselected" };
  const { workload, ticketChecks } = task;
  if (workload.runner === "Approval")
    return { read: "Incompatible", fault: "ApprovalNotRunnable" };
  return {
    read: "Configuration",
    configuration: { ...pin, version: 2, workload, ticketChecks },
  };
}

export function workloadTaskPositionOf(
  taskKind: "Work" | "Evaluation",
  stage: number | undefined,
  evaluator: number | undefined,
): WorkloadTaskPosition | undefined {
  if (taskKind === "Work") return { taskKind };
  return stage === undefined || evaluator === undefined
    ? undefined
    : { taskKind, stage, evaluator };
}
