/**
 * The one workload a version 2 task runs, read out of the pinned catalog with
 * its ticket's workload overrides applied, by the selection its ticket was
 * released with.
 *
 * A TASK OF A CATALOG IS BRIEFED FROM ITS OWN WORKLOAD AND NOTHING ELSE. The
 * work runs the selected work workload, and an evaluator the workload at its
 * own position in its stage of the selected plan, so no part of one workload
 * reaches another task's briefing.
 *
 * THE TICKET'S OWN CHECK LINES JOIN ONE TASK. They are appended to the first
 * evaluator the selected plan runs as commands, as they join the first
 * commanded stage of a version 1 configuration, so a ticket widens what its
 * change is held to and never changes what any workload is.
 *
 * ONLY A PLACED WORKLOAD IS PINNED FOR A SCHEDULER. An approval evaluator is
 * answered by a person and runs on no runner, so a scheduler reading one is
 * told `ApprovalNotRunnable`.
 */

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

/** One task of a catalog: the workload it runs, and whether the ticket's own check lines join it. */
export interface WorkloadTask {
  readonly workload: Workload;
  readonly ticketChecks: boolean;
}

/** One task of a catalog a runner carries out, as the revision it was read from was pinned. */
export interface PinnedWorkloadTask extends ConfigurationPin {
  readonly version: 2;
  readonly workload: PlacedWorkload;
  readonly ticketChecks: boolean;
}

/** One task of a catalog read for a scheduler, or why there is none to place. */
export type PinnedWorkloadTaskRead =
  | {
      readonly read: "Configuration";
      readonly configuration: PinnedWorkloadTask;
    }
  | {
      readonly read: "Incompatible";
      readonly fault: "WorkloadUnselected" | "ApprovalNotRunnable";
    };

/** Which task of a ticket is read: the work, or one evaluator of a stage by its index and its key. */
export type WorkloadTaskPosition =
  | { readonly taskKind: "Work" }
  | {
      readonly taskKind: "Evaluation";
      readonly stage: number;
      readonly evaluator: number;
    };

/** One task of a catalog with the names the catalog holds it under: its workload's, and an evaluator's stage's. */
export interface NamedWorkloadTask extends WorkloadTask {
  readonly name: string;
  readonly stage?: string;
}

/**
 * The workload one task of a catalog runs, or none where the catalog, the
 * selection or the task's position does not name one. The stage is the
 * zero-based index a scheduler carries and the evaluator the key a program
 * draws, which counts from one.
 */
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

/** What a ticket runs on of a catalog with its workload and plan overrides applied, or none where the catalog or the selection does not resolve. */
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

/** The workload one task of a catalog runs, as `catalogWorkloadTask` reads it, with the names it was resolved by. */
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

/** The placed workload one task of a catalog runs, under the pin it was read at. */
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

/** Where a stored task row puts a task of a catalog, or nowhere where an evaluation row is half named. */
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
