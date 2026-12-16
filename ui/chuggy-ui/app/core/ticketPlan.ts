import type { BriefFinalizationOf } from "../../../../src/contract/brief.ts";
import type { TicketResponse } from "../../../../src/contract/responses.ts";
import { finalizationMethodLabel } from "./codeLabels.ts";
import {
  configurationCatalogOverridden,
  configurationCatalogSelected,
  configurationCatalogWorkload,
} from "./configurationCatalog.ts";
import type {
  CatalogPlanStage,
  CatalogWorkload,
  ConfigurationCatalog,
} from "./configurationCatalog.ts";
import { stageLabel } from "./ticketLedger.ts";
import type { StageNames, TicketProgram } from "./ticketLedger.ts";
import { copyOrDataText } from "./copy.ts";
import type { Copy, CopyText } from "./copy.ts";

export interface TicketPlanEvaluator {
  readonly key: number;
  readonly name: string;
  readonly runs: string | undefined;
}

export interface TicketPlanStage {
  readonly stage: number;
  readonly name: string;
  readonly evaluators: readonly TicketPlanEvaluator[];
}

export interface TicketPlan {
  readonly work: string | undefined;
  readonly stages: readonly TicketPlanStage[];
  readonly names: StageNames;
  readonly lands: boolean;
  readonly landing: Copy | undefined;
}

function ticketPlanRuns(
  workload: CatalogWorkload,
  text: CopyText,
): string | undefined {
  if (workload.runner === "Commands")
    return text({ id: "ticket-plan-commands" });
  if (workload.runner === "Approval")
    return text({ id: "ticket-plan-approval" });
  if (workload.runner !== "Agent") return undefined;
  const said = [workload.agent, workload.model].filter(
    (part) => part !== undefined,
  );
  return said.length === 0 ? undefined : said.join(" · ");
}

export function ticketPlanEvaluatorNumber(key: number): Copy {
  return { id: "ticket-plan-evaluator", args: { key: String(key) } };
}

function ticketPlanEvaluator(
  catalog: ConfigurationCatalog | undefined,
  named: CatalogPlanStage | undefined,
  key: number,
  text: CopyText,
): TicketPlanEvaluator {
  const name = named?.evaluators[key - 1];
  const workload =
    catalog === undefined || name === undefined
      ? undefined
      : configurationCatalogWorkload(catalog, name);
  const runs =
    workload === undefined ? undefined : ticketPlanRuns(workload, text);
  return {
    key,
    name: name ?? text(ticketPlanEvaluatorNumber(key)),
    runs:
      name === undefined || runs === undefined
        ? undefined
        : `${name} · ${runs}`,
  };
}

function ticketPlanProgram(
  program: TicketProgram | undefined,
  named: readonly CatalogPlanStage[] | undefined,
): TicketProgram {
  return (
    program ??
    (named ?? []).map((stage, index) => ({
      key: index + 1,
      evaluators: stage.evaluators.map((_name, position) => ({
        key: position + 1,
      })),
    }))
  );
}

export type TicketPlanned = Pick<
  TicketResponse,
  "selection" | "brief" | "program" | "overrides"
>;

export function ticketPlanOf(
  canonical: string | undefined,
  ticket: TicketPlanned | undefined,
  text: CopyText,
): TicketPlan {
  const catalog =
    canonical === undefined
      ? undefined
      : configurationCatalogOverridden(canonical, ticket?.overrides);
  const selected =
    catalog === undefined
      ? undefined
      : configurationCatalogSelected(catalog, ticket?.selection);
  const named =
    selected === undefined
      ? undefined
      : catalog?.plans.get(selected.evaluation);
  const work =
    catalog === undefined || selected === undefined
      ? undefined
      : configurationCatalogWorkload(catalog, selected.work);
  const finalization: BriefFinalizationOf<string | undefined> | undefined =
    ticket?.brief?.finalization ??
    catalog?.finalizers.find((held) => held.name === selected?.finalization)
      ?.finalization;
  const names = named?.map((stage) => stage.name);
  return {
    work: work === undefined ? undefined : ticketPlanRuns(work, text),
    stages: ticketPlanProgram(ticket?.program, named).map((stage, index) => ({
      stage: index + 1,
      name: copyOrDataText(text, stageLabel(index + 1, names)),
      evaluators: stage.evaluators.map((evaluator) =>
        ticketPlanEvaluator(catalog, named?.[index], evaluator.key, text),
      ),
    })),
    names,
    lands: finalization?.kind !== "None",
    landing:
      finalization === undefined
        ? undefined
        : finalizationMethodLabel(finalization),
  };
}
