import { finalizationChoiceKey } from "./finalizationChoice.ts";
import {
  creationCatalogOf,
  creationConfigurationChosen,
  creationFormFrom,
  creationOfferDrawn,
  creationRepositoryChosen,
  creationSelectionChosen,
} from "./ticketCreation.ts";
import type {
  CreationField,
  CreationOffer,
  CreationStage,
  TicketCreationForm,
} from "./ticketCreation.ts";
import { overridesNestedOf } from "./ticketOverrides.ts";
import type { ProjectRepositoryResponse } from "../../../../src/contract/responses.ts";

export const creationFieldsEssential: readonly CreationField[] = [
  "configuration",
  "intent",
  "repository",
];

export function creationFieldsDrawn(
  catalog: boolean,
): readonly CreationField[] {
  const stages: readonly CreationField[] = catalog
    ? ["overrides", "authoring"]
    : ["authoring", "overrides"];
  return [
    ...creationFieldsEssential,
    "title",
    "links",
    "images",
    "checks",
    "branch",
    "finalization",
    "target",
    ...stages,
    "fence",
  ];
}

export function creationFieldDisclosed(field: CreationField): boolean {
  return !creationFieldsEssential.includes(field) && field !== "fence";
}

export function creationFieldFirstFaulted(
  faulted: readonly CreationField[],
  catalog: boolean,
): CreationField | undefined {
  return creationFieldsDrawn(catalog).find((field) => faulted.includes(field));
}

export interface CreationDisclosedDrawn {
  readonly epic: boolean;
}

function creationDisclosedDefault(
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
  form: TicketCreationForm,
): TicketCreationForm {
  const configured = creationConfigurationChosen(
    creationFormFrom(offers, repositories),
    offers,
    form.configuration,
    repositories,
  );
  const selected = creationSelectionChosen(
    configured,
    offers,
    form.selection,
    repositories,
  );
  return creationRepositoryChosen(
    selected,
    repositories,
    form.repository,
    offers,
  );
}

function creationDisclosedLines(lines: readonly string[]): boolean {
  return lines.some((line) => line.trim() !== "");
}

function creationDisclosedWidths(program: readonly CreationStage[]): string {
  return program.map((stage) => String(stage.evaluators.length)).join(",");
}

export function creationDisclosedHeld(
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
  form: TicketCreationForm,
  drawn: CreationDisclosedDrawn,
): boolean {
  const fresh = creationDisclosedDefault(offers, repositories, form);
  const offer = creationOfferDrawn(offers, form);
  const catalog = creationCatalogOf(offer);
  const landed = form.finalization.kind !== "None";
  const checks = offer?.initialization.commandedCheckStage !== undefined;
  const held: readonly boolean[] = [
    form.title.trim() !== "",
    creationDisclosedLines(form.links),
    form.images.length > 0,
    checks && creationDisclosedLines(form.checks),
    form.branchName.trim() !== "",
    finalizationChoiceKey(form.finalization) !==
      finalizationChoiceKey(fresh.finalization),
    landed && form.targetBranchName.trim() !== fresh.targetBranchName.trim(),
    drawn.epic && form.epic !== "",
    catalog !== undefined && Object.keys(form.selection).length > 0,
    catalog === undefined && overridesNestedOf(form.overrides) !== undefined,
    offer !== undefined && form.dependencies.length > 0,
    offer !== undefined &&
      creationDisclosedWidths(form.program) !==
        creationDisclosedWidths(fresh.program),
  ];
  return held.includes(true);
}
