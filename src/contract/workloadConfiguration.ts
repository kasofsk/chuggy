import type { z } from "zod";

import {
  briefFinalizationForward,
  type BriefFinalizationBody,
} from "./brief.ts";
import {
  type agentWorkloadSchema,
  type approvalApproversSchema,
  type approvalWorkloadSchema,
  type commandsWorkloadSchema,
  type ConfigurationFollowing,
  configurationOutputSchema,
  type EvaluationPlanStageNameFault,
  evaluationPlanStageNameFaults,
  type evaluationPlanStageSchema,
  finalizationConfigurationSchema,
  finalizationConfigurationVersion,
  type finalizerSchema,
  workloadConfigurationSchema,
  workloadConfigurationVersion,
} from "./configurationDocument.ts";
import {
  type ConfigurationOverrides,
  configurationWithOverrides,
} from "./configurationOverrides.ts";
import type { ConfigurationSelection } from "./configurationSelection.ts";

type WorkloadReadonly<Value> = Value extends object
  ? { readonly [Key in keyof Value]: WorkloadReadonly<Value[Key]> }
  : Value;

export function declaredConfigurationVersion(value: unknown): unknown {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as { readonly version?: unknown }).version
    : undefined;
}

export const catalogConfigurationVersions = [
  workloadConfigurationVersion,
  finalizationConfigurationVersion,
] as const;

export function declaredConfigurationIsCatalog(value: unknown): boolean {
  const version = declaredConfigurationVersion(value);
  return catalogConfigurationVersions.some((known) => known === version);
}

export type AgentWorkload = WorkloadReadonly<
  Omit<z.output<typeof agentWorkloadSchema>, "prompt"> & {
    readonly prompt: { readonly path?: string; readonly text: string };
  }
>;

export type CommandsWorkload = WorkloadReadonly<
  z.output<typeof commandsWorkloadSchema>
>;

export type ApprovalWorkload = WorkloadReadonly<
  z.output<typeof approvalWorkloadSchema>
>;

export type ApprovalApprovers = WorkloadReadonly<
  z.output<typeof approvalApproversSchema>
>;

export type PlacedWorkload = AgentWorkload | CommandsWorkload;

export type Workload = PlacedWorkload | ApprovalWorkload;

export function approvalWorkloadApprovers(
  workload: ApprovalWorkload,
): ApprovalApprovers {
  return workload.approvers ?? "Developer";
}

export interface Finalizer {
  readonly finalization?: WorkloadReadonly<BriefFinalizationBody> | undefined;
}

export type WorkloadConfiguration = Readonly<Record<string, unknown>> & {
  readonly version: (typeof catalogConfigurationVersions)[number];
  readonly image: string;
  readonly workloads: Readonly<Record<string, Workload>>;
  readonly plans: Readonly<
    Record<
      string,
      readonly WorkloadReadonly<z.output<typeof evaluationPlanStageSchema>>[]
    >
  >;
  readonly finalizers?: Readonly<Record<string, Finalizer>>;
  readonly defaults: {
    readonly work: string;
    readonly evaluation: string;
    readonly finalization?: string;
    readonly configuration?: ConfigurationFollowing;
  };
  readonly outputs?: unknown;
};

export type WorkloadConfigurationFault =
  | "ReleaseShapeInvalid"
  | EvaluationPlanStageNameFault
  | "WorkloadUnresolved"
  | "CatalogNameUnknown"
  | "ApprovalShowsUnhanded"
  | "ApprovalDestructiveUnsummarized"
  | "ApprovalAsWork"
  | "WorkloadPlacementInvalid";

export type WorkloadConfigurationReadiness =
  | {
      readonly readiness: "Ready";
      readonly configuration: WorkloadConfiguration;
    }
  | {
      readonly readiness: "Incomplete";
      readonly fault: WorkloadConfigurationFault;
    };

type ParsedCatalog =
  | z.output<typeof workloadConfigurationSchema>
  | z.output<typeof finalizationConfigurationSchema>;

function workloadConfigurationFinalizerForward(
  finalizer: z.output<typeof finalizerSchema>,
): Finalizer {
  const forward = briefFinalizationForward(finalizer.landing, undefined);
  if (forward.forward === "Refused")
    throw new Error(`catalog finalizer: ${forward.reason}`);
  return {
    ...(forward.finalization === undefined
      ? {}
      : { finalization: forward.finalization }),
  };
}

function workloadConfigurationFinalizers(
  parsed: ParsedCatalog,
): Readonly<Record<string, Finalizer>> | undefined {
  if (parsed.finalizers === undefined) return undefined;
  if (parsed.version === finalizationConfigurationVersion)
    return Object.fromEntries(
      Object.entries(parsed.finalizers).map(([name, finalizer]) => [
        name,
        finalizer.finalization === undefined
          ? {}
          : { finalization: finalizer.finalization },
      ]),
    );
  return Object.fromEntries(
    Object.entries(parsed.finalizers).map(([name, finalizer]) => [
      name,
      workloadConfigurationFinalizerForward(finalizer),
    ]),
  );
}

function workloadConfigurationResolved(
  entry: ParsedCatalog["workloads"][string],
): Workload | undefined {
  if (typeof entry === "string") return undefined;
  switch (entry.runner) {
    case "Agent":
      return entry.prompt.text === undefined ? undefined : (entry as Workload);
    case "Commands":
    case "Approval":
      return entry;
  }
}

function workloadConfigurationNamesKnown(
  configuration: ParsedCatalog,
): boolean {
  const { workloads, plans, finalizers = {}, defaults } = configuration;
  return (
    Object.hasOwn(workloads, defaults.work) &&
    Object.hasOwn(plans, defaults.evaluation) &&
    (defaults.finalization === undefined ||
      Object.hasOwn(finalizers, defaults.finalization)) &&
    Object.values(plans).every((stages) =>
      stages.every((stage) =>
        stage.evaluators.every((name) => Object.hasOwn(workloads, name)),
      ),
    )
  );
}

function workloadConfigurationOutputDeclared(
  outputs: unknown,
  path: string,
): boolean {
  return (
    Array.isArray(outputs) &&
    outputs.some((candidate) => {
      const declared = configurationOutputSchema.safeParse(candidate);
      return declared.success && declared.data.path === path;
    })
  );
}

function workloadConfigurationShowsHanded(
  configuration: ParsedCatalog,
): boolean {
  const { workloads, plans, outputs } = configuration;
  return Object.values(plans).every((stages) =>
    stages.every((stage, index) =>
      stage.evaluators.every((name) => {
        const approval = workloads[name];
        if (typeof approval === "string" || approval?.runner !== "Approval")
          return true;
        const shows = approval.shows;
        if (shows === undefined) return true;
        const shown = workloads[shows.evaluator];
        return (
          stages
            .slice(0, index)
            .some((earlier) => earlier.evaluators.includes(shows.evaluator)) &&
          typeof shown !== "string" &&
          shown?.runner === "Commands" &&
          shown.reevaluate !== "OnChange" &&
          (shown.handoffs ?? []).includes(shows.document) &&
          (shows.changes === undefined ||
            (shown.handoffs ?? []).includes(shows.changes)) &&
          workloadConfigurationOutputDeclared(outputs, shows.document)
        );
      }),
    ),
  );
}

function workloadConfigurationDestructiveSummarized(
  configuration: ParsedCatalog,
): boolean {
  return Object.values(configuration.workloads).every(
    (workload) =>
      typeof workload === "string" ||
      workload.runner !== "Approval" ||
      workload.destructive === undefined ||
      workload.shows?.changes !== undefined,
  );
}

function workloadConfigurationShapeFault(
  issues: readonly z.core.$ZodIssue[],
): WorkloadConfigurationFault {
  const message = issues[0]?.message;
  return (
    evaluationPlanStageNameFaults.find((fault) => fault === message) ??
    "ReleaseShapeInvalid"
  );
}

function workloadPlacementSingular(workload: Workload): boolean {
  if (workload.runner === "Approval") return true;
  return (
    workload.image === undefined || workload.executionRequirement === undefined
  );
}

export function workloadConfigurationReadiness(
  value: unknown,
): WorkloadConfigurationReadiness {
  const parsed =
    declaredConfigurationVersion(value) === finalizationConfigurationVersion
      ? finalizationConfigurationSchema.safeParse(value)
      : workloadConfigurationSchema.safeParse(value);
  if (!parsed.success)
    return {
      readiness: "Incomplete",
      fault: workloadConfigurationShapeFault(parsed.error.issues),
    };
  const entries = Object.values(parsed.data.workloads).map(
    workloadConfigurationResolved,
  );
  const resolved = entries.filter((entry) => entry !== undefined);
  if (resolved.length !== entries.length)
    return { readiness: "Incomplete", fault: "WorkloadUnresolved" };
  if (!workloadConfigurationNamesKnown(parsed.data))
    return { readiness: "Incomplete", fault: "CatalogNameUnknown" };
  if (!workloadConfigurationShowsHanded(parsed.data))
    return { readiness: "Incomplete", fault: "ApprovalShowsUnhanded" };
  if (!workloadConfigurationDestructiveSummarized(parsed.data))
    return {
      readiness: "Incomplete",
      fault: "ApprovalDestructiveUnsummarized",
    };
  const work = parsed.data.workloads[parsed.data.defaults.work];
  if (typeof work !== "string" && work?.runner === "Approval")
    return { readiness: "Incomplete", fault: "ApprovalAsWork" };
  if (!resolved.every(workloadPlacementSingular))
    return { readiness: "Incomplete", fault: "WorkloadPlacementInvalid" };
  const finalizers = workloadConfigurationFinalizers(parsed.data);
  return {
    readiness: "Ready",
    configuration: {
      ...(value as WorkloadConfiguration),
      ...(finalizers === undefined ? {} : { finalizers }),
    },
  };
}

export interface SelectedWorkload {
  readonly name: string;
  readonly workload: Workload;
}

export interface SelectedStage {
  readonly name: string;
  readonly evaluators: readonly SelectedWorkload[];
}

export interface CatalogSelection {
  readonly work: SelectedWorkload;
  readonly plan: {
    readonly name: string;
    readonly stages: readonly SelectedStage[];
  };
  readonly finalizer?: { readonly name: string; readonly finalizer: Finalizer };
}

export type CatalogSelectionRead =
  | { readonly selected: "Selected"; readonly value: CatalogSelection }
  | {
      readonly selected: "Unknown";
      readonly field: Exclude<keyof ConfigurationSelection, "configuration">;
    }
  | { readonly selected: "ApprovalAsWork" };

function selectedCatalogWorkload(
  configuration: WorkloadConfiguration,
  name: string,
): SelectedWorkload {
  const workload = configuration.workloads[name];
  if (workload === undefined)
    throw new RangeError(`catalog: no workload is named ${name}`);
  return { name, workload };
}

export function selectedCatalogEntries(
  configuration: WorkloadConfiguration,
  selection: ConfigurationSelection | undefined,
): CatalogSelectionRead {
  const workName = selection?.work ?? configuration.defaults.work;
  if (!Object.hasOwn(configuration.workloads, workName))
    return { selected: "Unknown", field: "work" };
  if (configuration.workloads[workName]?.runner === "Approval")
    return { selected: "ApprovalAsWork" };
  const planName = selection?.evaluation ?? configuration.defaults.evaluation;
  const stages = Object.hasOwn(configuration.plans, planName)
    ? configuration.plans[planName]
    : undefined;
  if (stages === undefined) return { selected: "Unknown", field: "evaluation" };
  const finalizerName =
    selection?.finalization ?? configuration.defaults.finalization;
  const finalizer =
    finalizerName === undefined ||
    !Object.hasOwn(configuration.finalizers ?? {}, finalizerName)
      ? undefined
      : configuration.finalizers?.[finalizerName];
  if (finalizerName !== undefined && finalizer === undefined)
    return { selected: "Unknown", field: "finalization" };
  return {
    selected: "Selected",
    value: {
      work: selectedCatalogWorkload(configuration, workName),
      plan: {
        name: planName,
        stages: stages.map((stage) => ({
          name: stage.name,
          evaluators: stage.evaluators.map((name) =>
            selectedCatalogWorkload(configuration, name),
          ),
        })),
      },
      ...(finalizerName === undefined || finalizer === undefined
        ? {}
        : { finalizer: { name: finalizerName, finalizer } }),
    },
  };
}

export function selectedEvaluatorWorkload(
  selection: CatalogSelection,
  stage: number,
  evaluator: number,
): SelectedWorkload | undefined {
  return selection.plan.stages[stage - 1]?.evaluators[evaluator - 1];
}

export function selectedFirstCommandsEvaluator(
  selection: CatalogSelection,
): { readonly stage: number; readonly evaluator: number } | undefined {
  for (const [stageIndex, stage] of selection.plan.stages.entries()) {
    const evaluatorIndex = stage.evaluators.findIndex(
      (entry) => entry.workload.runner === "Commands",
    );
    if (evaluatorIndex !== -1)
      return { stage: stageIndex + 1, evaluator: evaluatorIndex + 1 };
  }
  return undefined;
}

export function selectedEvaluatorPositionsBefore(
  selection: CatalogSelection,
  name: string,
  stage: number,
): readonly { readonly stage: number; readonly evaluator: number }[] {
  return selection.plan.stages
    .slice(0, Math.max(0, stage - 1))
    .flatMap((each, stageIndex) =>
      each.evaluators.flatMap((entry, evaluatorIndex) =>
        entry.name === name
          ? [{ stage: stageIndex + 1, evaluator: evaluatorIndex + 1 }]
          : [],
      ),
    );
}

export function catalogPlansCommanded(
  configuration: WorkloadConfiguration,
): readonly string[] {
  return Object.keys(configuration.plans).filter((name) => {
    const selected = selectedCatalogEntries(configuration, {
      evaluation: name,
    });
    if (selected.selected !== "Selected")
      throw new RangeError(`catalog: plan ${name} does not resolve`);
    return selectedFirstCommandsEvaluator(selected.value) !== undefined;
  });
}

export function catalogSelectedFinalizer(
  value: unknown,
  selection: ConfigurationSelection | undefined,
  overrides?: ConfigurationOverrides,
): { readonly finalizer?: Finalizer } | undefined {
  const ready = workloadConfigurationReadiness(
    configurationWithOverrides(value, {
      workloads: overrides?.workloads,
      plans: overrides?.plans,
    }),
  );
  if (ready.readiness !== "Ready") return undefined;
  const selected = selectedCatalogEntries(ready.configuration, selection);
  if (selected.selected !== "Selected") return undefined;
  const finalizer = selected.value.finalizer?.finalizer;
  return finalizer === undefined ? {} : { finalizer };
}
