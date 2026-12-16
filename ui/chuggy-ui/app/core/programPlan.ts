import { overridesPlanShort } from "../../../../src/contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../../../../src/contract/configurationSelection.ts";
import type { DraftInitializationResponse } from "../../../../src/contract/responses.ts";
import {
  configurationCatalogOf,
  configurationCatalogOverridden,
  configurationCatalogSelected,
  type CatalogOverrides,
} from "./configurationCatalog.ts";
import { configurationViewOf } from "./configurationView.ts";

export type PlannedProgram = DraftInitializationResponse["defaults"]["program"];

export interface PlannedTask {
  readonly stage: number;
  readonly evaluator?: number;
}

export function programPlanned(
  initialization: DraftInitializationResponse,
): readonly PlannedTask[] {
  const canonical = initialization.configuration.canonical;
  if (configurationCatalogOf(canonical) !== undefined)
    return initialization.defaults.program.flatMap((stage) =>
      stage.evaluators.map((evaluator) => ({
        stage: stage.key,
        evaluator: evaluator.key,
      })),
    );
  return programPlannedDocument(canonical);
}

function programPlannedDocument(canonical: string): readonly PlannedTask[] {
  return configurationViewOf(canonical).evaluations.map((_block, index) => ({
    stage: index + 1,
  }));
}

export function programPlannedUnder(
  canonical: string,
  selection: ConfigurationSelection | undefined,
  overrides?: CatalogOverrides,
): readonly PlannedTask[] {
  const catalog = configurationCatalogOverridden(canonical, overrides);
  if (catalog === undefined) return programPlannedDocument(canonical);
  const plan =
    catalog.plans.get(
      configurationCatalogSelected(catalog, selection).evaluation,
    ) ?? [];
  return plan.flatMap((stage, index) =>
    stage.evaluators.map((_name, position) => ({
      stage: index + 1,
      evaluator: position + 1,
    })),
  );
}

function programRuns(program: PlannedProgram, task: PlannedTask): boolean {
  const evaluators =
    program.find((stage) => stage.key === task.stage)?.evaluators ?? [];
  return task.evaluator === undefined
    ? evaluators.length > 0
    : evaluators.some((evaluator) => evaluator.key === task.evaluator);
}

export function programShort(
  planned: readonly PlannedTask[],
  program: PlannedProgram,
): boolean {
  return planned.some((task) => !programRuns(program, task));
}

export function programStageLeast(
  planned: readonly PlannedTask[],
  stage: number,
): number {
  return planned
    .filter((task) => task.stage === stage)
    .reduce((least, task) => Math.max(least, task.evaluator ?? 1), 1);
}

export function programShortOfCatalog(
  canonical: string,
  overrides: CatalogOverrides | undefined,
  selection: ConfigurationSelection | undefined,
  program: PlannedProgram,
): boolean {
  if (Object.keys(overrides?.plans ?? {}).length === 0) return false;
  const catalog = configurationCatalogOf(canonical);
  const overridden = configurationCatalogOverridden(canonical, overrides);
  if (catalog === undefined || overridden === undefined) return false;
  const named = selection?.evaluation;
  const planned =
    (named === undefined ? undefined : catalog.plans.get(named)) ??
    catalog.plans.get(catalog.defaults.evaluation) ??
    [];
  const selected =
    overridden.plans.get(
      configurationCatalogSelected(overridden, selection).evaluation,
    ) ?? [];
  return overridesPlanShort(
    planned.map((stage) => stage.evaluators),
    selected.map((stage) => stage.evaluators),
    program,
  );
}
