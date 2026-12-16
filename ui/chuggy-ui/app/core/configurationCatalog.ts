import { z } from "zod";

import {
  briefFinalizationForward,
  briefFinalizationResponseSchema,
  type BriefFinalizationOf,
} from "../../../../src/contract/brief.ts";
import {
  configurationFollowings,
  finalizationConfigurationVersion,
  type ConfigurationFollowing,
  workloadConfigurationVersion,
} from "../../../../src/contract/configurationDocument.ts";
import {
  configurationWithOverrides,
  type ConfigurationOverrides,
} from "../../../../src/contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../../../../src/contract/configurationSelection.ts";
import {
  approvalRoles,
  briefFinalizationModes,
  workloadRunners,
  type ApprovalRole,
  type WorkloadRunner,
} from "../../../../src/contract/rosters.ts";
import type { DraftInitializationResponse } from "../../../../src/contract/responses.ts";
import { finalizationMethodLabel } from "./codeLabels.ts";
import type { Copy, CopyOrData, CopyText } from "./copy.ts";
import { configurationModelLabelOf } from "./configurationView.ts";
import { creatorLabel } from "./labels.ts";

const optionalString = () => z.string().optional().catch(undefined);

const catalogWorkloadSchema = z.looseObject({
  runner: optionalString(),
  purpose: optionalString(),
  prompt: z
    .looseObject({ path: optionalString(), text: optionalString() })
    .optional()
    .catch(undefined),
  worker: z.looseObject({ mode: z.unknown() }).optional().catch(undefined),
  commands: z.array(z.string()).optional().catch(undefined),
  reevaluate: optionalString(),
  access: optionalString(),
  approvers: z
    .union([z.enum(approvalRoles), z.array(z.string())])
    .optional()
    .catch(undefined),
  instructions: optionalString(),
});

const catalogModeSchema = z.looseObject({
  agent: optionalString(),
  effort: optionalString(),
  arguments: z.array(z.string()).optional().catch(undefined),
});

const catalogStageSchema = z.looseObject({
  name: z.string(),
  evaluators: z.array(z.string()),
});

const catalogSchema = z.looseObject({
  version: z.union([
    z.literal(workloadConfigurationVersion),
    z.literal(finalizationConfigurationVersion),
  ]),
  workloads: z.record(z.string(), z.unknown()),
  plans: z.record(z.string(), z.array(catalogStageSchema)),
  finalizers: z
    .record(
      z.string(),
      z.looseObject({
        landing: z
          .looseObject({
            mode: z.enum(briefFinalizationModes),
            target: z.string().optional().catch(undefined),
          })
          .optional()
          .catch(undefined),
        finalization: briefFinalizationResponseSchema
          .optional()
          .catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
  defaults: z.looseObject({
    work: z.string(),
    evaluation: z.string(),
    finalization: z.string().optional().catch(undefined),
    configuration: z.enum(configurationFollowings).optional().catch(undefined),
  }),
});

export type CatalogRunner = WorkloadRunner | "Unknown" | undefined;

export interface CatalogApproval {
  readonly approvers: ApprovalRole | readonly string[];
  readonly instructions: string | undefined;
}

export interface CatalogWorkload {
  readonly name: string;
  readonly runner: CatalogRunner;
  readonly purpose: string;
  readonly model: string | undefined;
  readonly prompt: string | undefined;
  readonly promptPath: string | undefined;
  readonly commands: readonly string[];
  readonly reevaluate: string;
  readonly agent: string | undefined;
  readonly effort: string | undefined;
  readonly agentArguments: readonly string[];
  readonly access: string | undefined;
  readonly approval: CatalogApproval | undefined;
  readonly definition: unknown;
}

export function catalogWorkloadModel(
  workload: CatalogWorkload,
): CopyOrData | undefined {
  if (workload.runner !== "Agent") return undefined;
  return workload.model ?? { id: "configuration-catalog-model-default" };
}

export function catalogApproversLine(
  approvers: CatalogApproval["approvers"],
): CopyOrData {
  if (approvers === "Developer")
    return { id: "configuration-catalog-approvers-developer" };
  if (approvers === "Admin")
    return { id: "configuration-catalog-approvers-admin" };
  return approvers.map((principal) => creatorLabel(principal).text).join(", ");
}

export function catalogWorkloadRuns(workload: CatalogWorkload): CopyOrData {
  switch (workload.runner) {
    case "Agent":
      return catalogWorkloadModel(workload) ?? workload.runner;
    case "Commands":
      return workload.runner;
    case "Approval":
      return { id: "configuration-catalog-approval" };
    case "Unknown":
      return { id: "configuration-catalog-runner-unknown" };
    case undefined:
      return { id: "configuration-catalog-unread" };
  }
}

export function catalogWorkloadWorks(workload: CatalogWorkload): boolean {
  return workload.runner !== "Approval";
}

export function catalogPlanLine(
  catalog: ConfigurationCatalog,
  stages: readonly CatalogPlanStage[],
): CopyOrData {
  const line = stages.map((stage) => stage.name).join(" → ");
  const approved = stages.some((stage) =>
    stage.evaluators.some(
      (name) =>
        configurationCatalogWorkload(catalog, name)?.runner === "Approval",
    ),
  );
  return approved
    ? { id: "configuration-catalog-plan-approved", args: { stages: line } }
    : line;
}

export interface CatalogPlanStage {
  readonly name: string;
  readonly evaluators: readonly string[];
}

export interface CatalogFinalizer {
  readonly name: string;
  readonly finalization?: BriefFinalizationOf<string | undefined>;
}

export interface ConfigurationCatalog {
  readonly workloads: readonly CatalogWorkload[];
  readonly plans: ReadonlyMap<string, readonly CatalogPlanStage[]>;
  readonly finalizers: readonly CatalogFinalizer[];
  readonly defaults: {
    readonly work: string;
    readonly evaluation: string;
    readonly finalization?: string;
    readonly configuration?: ConfigurationFollowing;
  };
}

function configurationCatalogRunner(
  written: string | undefined,
): CatalogRunner {
  if (written === undefined) return undefined;
  return workloadRunners.find((runner) => runner === written) ?? "Unknown";
}

function configurationCatalogEntry(
  name: string,
  value: unknown,
): CatalogWorkload {
  const workload = catalogWorkloadSchema.safeParse(value).data;
  const runner = configurationCatalogRunner(workload?.runner);
  const agent = runner === "Agent";
  const mode = catalogModeSchema.safeParse(workload?.worker?.mode).data;
  return {
    name,
    runner,
    purpose: workload?.purpose ?? "Review",
    model: agent
      ? configurationModelLabelOf(workload?.worker?.mode).label
      : undefined,
    prompt: workload?.prompt?.text,
    promptPath: workload?.prompt?.path,
    commands: workload?.commands ?? [],
    reevaluate: workload?.reevaluate ?? "Always",
    agent: mode?.agent,
    effort: mode?.effort,
    agentArguments: mode?.arguments ?? [],
    access: workload?.access,
    approval:
      runner === "Approval"
        ? {
            approvers: workload?.approvers ?? "Developer",
            instructions: workload?.instructions,
          }
        : undefined,
    definition: value,
  };
}

function catalogFinalizerFinalization(
  version: number,
  finalizer: NonNullable<z.output<typeof catalogSchema>["finalizers"]>[string],
): BriefFinalizationOf<string | undefined> | undefined {
  if (version === finalizationConfigurationVersion)
    return finalizer.finalization;
  const forward = briefFinalizationForward(finalizer.landing, undefined);
  return forward.forward === "Mapped" ? forward.finalization : undefined;
}

export function configurationCatalogOf(
  canonical: string,
): ConfigurationCatalog | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(canonical);
  } catch {
    return undefined;
  }
  const catalog = catalogSchema.safeParse(parsed).data;
  if (catalog === undefined) return undefined;
  return {
    workloads: Object.entries(catalog.workloads).map(([name, value]) =>
      configurationCatalogEntry(name, value),
    ),
    plans: new Map(Object.entries(catalog.plans)),
    finalizers: Object.entries(catalog.finalizers ?? {}).map(
      ([name, finalizer]) => {
        const finalization = catalogFinalizerFinalization(
          catalog.version,
          finalizer,
        );
        return {
          name,
          ...(finalization === undefined ? {} : { finalization }),
        };
      },
    ),
    defaults: {
      work: catalog.defaults.work,
      evaluation: catalog.defaults.evaluation,
      ...(catalog.defaults.finalization === undefined
        ? {}
        : { finalization: catalog.defaults.finalization }),
      ...(catalog.defaults.configuration === undefined
        ? {}
        : { configuration: catalog.defaults.configuration }),
    },
  };
}

export interface CatalogSelected {
  readonly work: string;
  readonly evaluation: string;
  readonly finalization: string | undefined;
  readonly configuration: ConfigurationFollowing | undefined;
}

export function configurationCatalogSelected(
  catalog: ConfigurationCatalog,
  selection: ConfigurationSelection | undefined,
): CatalogSelected {
  return {
    work: selection?.work ?? catalog.defaults.work,
    evaluation: selection?.evaluation ?? catalog.defaults.evaluation,
    finalization: selection?.finalization ?? catalog.defaults.finalization,
    configuration: selection?.configuration,
  };
}

export function configurationCatalogWorkload(
  catalog: ConfigurationCatalog,
  name: string,
): CatalogWorkload | undefined {
  return catalog.workloads.find((workload) => workload.name === name);
}

export function configurationCatalogSelection(
  catalog: ConfigurationCatalog,
  selected: CatalogSelected,
): ConfigurationSelection {
  const { defaults } = catalog;
  return {
    ...(selected.work === defaults.work ? {} : { work: selected.work }),
    ...(selected.evaluation === defaults.evaluation
      ? {}
      : { evaluation: selected.evaluation }),
    ...(selected.finalization === undefined ||
    selected.finalization === defaults.finalization
      ? {}
      : { finalization: selected.finalization }),
    ...(selected.configuration === undefined
      ? {}
      : { configuration: selected.configuration }),
  };
}

export type CatalogOverrides = Pick<
  ConfigurationOverrides,
  "workloads" | "plans"
>;

export function configurationCatalogOverridden(
  canonical: string,
  overrides: CatalogOverrides | undefined,
): ConfigurationCatalog | undefined {
  if (overrides?.workloads === undefined && overrides?.plans === undefined)
    return configurationCatalogOf(canonical);
  let parsed: unknown;
  try {
    parsed = JSON.parse(canonical);
  } catch {
    return undefined;
  }
  return configurationCatalogOf(
    JSON.stringify(
      configurationWithOverrides(parsed, {
        workloads: overrides.workloads,
        plans: overrides.plans,
      }),
    ),
  );
}

export function configurationCatalogInitialization(
  initialization: DraftInitializationResponse,
  selection: ConfigurationSelection | undefined,
  overrides?: CatalogOverrides,
): DraftInitializationResponse {
  const catalog = configurationCatalogOverridden(
    initialization.configuration.canonical,
    overrides,
  );
  if (catalog === undefined) return initialization;
  const plan = catalog.plans.get(
    configurationCatalogSelected(catalog, selection).evaluation,
  );
  if (plan === undefined) return initialization;
  const commanded = plan.findIndex((stage) =>
    stage.evaluators.some(
      (name) =>
        configurationCatalogWorkload(catalog, name)?.runner === "Commands",
    ),
  );
  const rest: DraftInitializationResponse = { ...initialization };
  delete rest.commandedCheckStage;
  delete rest.commandedCheckStageNote;
  return {
    ...rest,
    defaults: {
      ...initialization.defaults,
      program: plan.map((stage, index) => ({
        key: index + 1,
        evaluators: stage.evaluators.map((_name, position) => ({
          key: position + 1,
        })),
      })),
    },
    choices: { ...initialization.choices, programStagesMax: plan.length },
    ...(commanded === -1 ? {} : { commandedCheckStage: commanded + 1 }),
  };
}

export interface CatalogChoice {
  readonly value: string;
  readonly text: string;
}

export function catalogFinalizerLabel(finalizer: CatalogFinalizer): Copy {
  return finalizer.finalization === undefined
    ? { id: "configuration-catalog-repository-finalization" }
    : finalizationMethodLabel(finalizer.finalization);
}

export interface CatalogChoices {
  readonly work: readonly CatalogChoice[];
  readonly evaluation: readonly CatalogChoice[];
  readonly finalization: readonly CatalogChoice[];
}

function configurationCatalogChoice(
  text: CopyText,
  name: string,
  detail: CopyOrData,
  defaulted: string | undefined,
): CatalogChoice {
  return {
    value: name,
    text: text(
      name === defaulted
        ? { id: "configuration-catalog-choice-default", args: { name, detail } }
        : { id: "configuration-catalog-choice", args: { name, detail } },
    ),
  };
}

export function configurationCatalogChoices(
  catalog: ConfigurationCatalog,
  text: CopyText,
): CatalogChoices {
  const { defaults } = catalog;
  return {
    work: catalog.workloads
      .filter(catalogWorkloadWorks)
      .map((workload) =>
        configurationCatalogChoice(
          text,
          workload.name,
          catalogWorkloadRuns(workload),
          defaults.work,
        ),
      ),
    evaluation: [...catalog.plans].map(([name, stages]) =>
      configurationCatalogChoice(
        text,
        name,
        catalogPlanLine(catalog, stages),
        defaults.evaluation,
      ),
    ),
    finalization: catalog.finalizers.map((finalizer) =>
      configurationCatalogChoice(
        text,
        finalizer.name,
        catalogFinalizerLabel(finalizer),
        defaults.finalization,
      ),
    ),
  };
}
