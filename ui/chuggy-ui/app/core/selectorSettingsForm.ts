import type { z } from "zod";

import {
  sessionEfforts,
  sessionModelUnflagged,
  sessionModelUnspaced,
} from "../../../../src/contract/http.ts";
import type { SessionEffort } from "../../../../src/contract/http.ts";
import { selectorProjectOverridesSchema } from "../../../../src/contract/requests.ts";
import { selectorSettingsConflictResponseSchema } from "../../../../src/contract/responses.ts";
import type {
  SelectorProjectSettingsResponse,
  SelectorSettingsConflictResponse,
} from "../../../../src/contract/responses.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy, CopyOrData, CopyText } from "./copy.ts";
import { groupedDigits, instantFigure } from "./figures.ts";
import { failureWords } from "./failureWords.ts";

export type SelectorProjectOverrides = z.infer<
  typeof selectorProjectOverridesSchema
>;

export const selectorSettingsModelRowNames = [
  "threadModel",
  "threadEffort",
] as const;

export type SelectorSettingsModelRowName =
  (typeof selectorSettingsModelRowNames)[number];

export type SelectorSettingsModelDraft = Readonly<
  Record<SelectorSettingsModelRowName, string>
>;

export const selectorSettingsModelAliases = [
  "opus",
  "sonnet",
  "haiku",
] as const;

export function selectorSettingsModelRowIsEffort(
  name: SelectorSettingsModelRowName,
): boolean {
  switch (name) {
    case "threadModel":
      return false;
    case "threadEffort":
      return true;
  }
}

export interface SelectorSettingsDrawn {
  readonly northStar: string;
  readonly threadStandingRules: string;
  readonly models: SelectorSettingsModelDraft;
}

export interface SelectorSettingsDraft extends SelectorSettingsDrawn {
  readonly revision: number;
  readonly read: SelectorSettingsDrawn;
}

function selectorSettingsDrawn(
  overrides: SelectorProjectOverrides,
): SelectorSettingsDrawn {
  return {
    northStar: overrides.northStar ?? "",
    threadStandingRules: overrides.threadStandingRules ?? "",
    models: {
      threadModel: overrides.threadModel ?? "",
      threadEffort: overrides.threadEffort ?? "",
    },
  };
}

export function selectorSettingsDraft(
  settings: SelectorProjectSettingsResponse,
): SelectorSettingsDraft {
  const drawn = selectorSettingsDrawn(settings.overrides);
  return { ...drawn, revision: settings.revision, read: drawn };
}

export function selectorSettingsRebased(
  draft: SelectorSettingsDraft,
  settings: SelectorProjectSettingsResponse,
): SelectorSettingsDraft {
  const arriving = selectorSettingsDrawn(settings.overrides);
  const kept = (name: "northStar" | "threadStandingRules") =>
    draft[name] === draft.read[name] ? arriving[name] : draft[name];
  const model = (name: SelectorSettingsModelRowName) =>
    draft.models[name] === draft.read.models[name]
      ? arriving.models[name]
      : draft.models[name];
  return {
    northStar: kept("northStar"),
    threadStandingRules: kept("threadStandingRules"),
    models: {
      threadModel: model("threadModel"),
      threadEffort: model("threadEffort"),
    },
    revision: settings.revision,
    read: arriving,
  };
}

export interface SelectorSettingsWrite {
  readonly overrides: SelectorProjectOverrides | undefined;
  readonly faults: Readonly<Record<string, Copy>>;
}

export const selectorSettingsFaultWord: Copy = {
  id: "settings-threads-fault-invalid",
};

function selectorSettingsFaultText(issue: z.core.$ZodIssue): Copy {
  if (issue.code === "too_small" && issue.inclusive === true)
    return {
      id: "settings-threads-fault-at-least",
      args: { min: groupedDigits(Number(issue.minimum)) },
    };
  if (issue.code === "too_big" && issue.inclusive === true)
    return issue.origin === "string"
      ? {
          id: "settings-threads-fault-at-most-characters",
          args: { max: groupedDigits(Number(issue.maximum)) },
        }
      : {
          id: "settings-threads-fault-at-most",
          args: { max: groupedDigits(Number(issue.maximum)) },
        };
  if (issue.code === "invalid_format" && issue.format === "regex") {
    if (issue.pattern === sessionModelUnflagged.toString())
      return { id: "settings-threads-fault-model-flag" };
    if (issue.pattern === sessionModelUnspaced.toString())
      return { id: "settings-threads-fault-model-spaced" };
  }
  return selectorSettingsFaultWord;
}

function selectorSettingsModels(
  models: SelectorSettingsModelDraft,
): Partial<Record<SelectorSettingsModelRowName, string>> {
  const held: Partial<Record<SelectorSettingsModelRowName, string>> = {};
  for (const name of selectorSettingsModelRowNames)
    if (models[name] !== "") held[name] = models[name];
  return held;
}

export function selectorSettingsWrite(
  draft: SelectorSettingsDraft,
): SelectorSettingsWrite {
  const built = {
    ...(draft.northStar.trim() === "" ? {} : { northStar: draft.northStar }),
    ...(draft.threadStandingRules.trim() === ""
      ? {}
      : { threadStandingRules: draft.threadStandingRules }),
    ...selectorSettingsModels(draft.models),
  };
  const read = selectorProjectOverridesSchema.safeParse(built);
  if (read.success) return { overrides: read.data, faults: {} };
  const faults: Record<string, Copy> = {};
  for (const issue of read.error.issues)
    faults[issue.path.join(".")] = selectorSettingsFaultText(issue);
  return { overrides: undefined, faults };
}

export function selectorSettingsModelLabel(
  name: SelectorSettingsModelRowName,
): Copy {
  switch (name) {
    case "threadModel":
      return { id: "settings-threads-model-thread-model" };
    case "threadEffort":
      return { id: "settings-threads-model-thread-effort" };
  }
}

export function selectorSettingsEffortLabel(effort: SessionEffort): Copy {
  switch (effort) {
    case "low":
      return { id: "settings-threads-effort-low" };
    case "medium":
      return { id: "settings-threads-effort-medium" };
    case "high":
      return { id: "settings-threads-effort-high" };
    case "xhigh":
      return { id: "settings-threads-effort-xhigh" };
    case "max":
      return { id: "settings-threads-effort-max" };
  }
}

export function selectorSettingsModelValue(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsModelRowName,
): CopyOrData {
  const value = draft.read.models[name];
  if (value === "") return { id: "settings-threads-default" };
  const effort = sessionEfforts.find((candidate) => candidate === value);
  return effort === undefined ? value : selectorSettingsEffortLabel(effort);
}

export function selectorSettingsModelTyped(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsModelRowName,
  value: string,
): SelectorSettingsDraft {
  return { ...draft, models: { ...draft.models, [name]: value } };
}

export function selectorSettingsModelEdited(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsModelRowName,
): boolean {
  return draft.models[name] !== draft.read.models[name];
}

export const selectorSettingsTextNames = [
  "northStar",
  "threadStandingRules",
] as const;

export type SelectorSettingsTextName =
  (typeof selectorSettingsTextNames)[number];

export const selectorSettingsSectionNames = [
  ...selectorSettingsTextNames,
  "models",
] as const;

export type SelectorSettingsSectionName =
  (typeof selectorSettingsSectionNames)[number];

export interface SelectorSettingsSection {
  readonly title: Copy;
  readonly about: Copy;
}

export function selectorSettingsSection(
  name: SelectorSettingsSectionName,
): SelectorSettingsSection {
  switch (name) {
    case "northStar":
      return {
        title: { id: "settings-threads-section-north-star-title" },
        about: { id: "settings-threads-section-north-star-about" },
      };
    case "threadStandingRules":
      return {
        title: { id: "settings-threads-section-standing-rules-title" },
        about: { id: "settings-threads-section-standing-rules-about" },
      };
    case "models":
      return {
        title: { id: "settings-threads-section-models-title" },
        about: { id: "settings-threads-section-models-about" },
      };
  }
}

export function selectorSettingsTextTyped(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsTextName,
  text: string,
): SelectorSettingsDraft {
  switch (name) {
    case "northStar":
      return { ...draft, northStar: text };
    case "threadStandingRules":
      return { ...draft, threadStandingRules: text };
  }
}

export function selectorSettingsSectionInherited(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsSectionName,
): boolean {
  if (name === "models")
    return selectorSettingsModelRowNames.every(
      (model) => draft.models[model] === "",
    );
  return draft[name] === "";
}

export function selectorSettingsSectionCleared(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsSectionName,
): SelectorSettingsDraft {
  if (name === "models")
    return {
      ...draft,
      models: { ...draft.models, threadModel: "", threadEffort: "" },
    };
  return selectorSettingsTextTyped(draft, name, "");
}

export function selectorSettingsSectionRestored(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsSectionName,
): SelectorSettingsDraft {
  if (name === "models") return { ...draft, models: draft.read.models };
  return selectorSettingsTextTyped(draft, name, draft.read[name]);
}

export function selectorSettingsSectionChangedCount(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsSectionName,
): number {
  if (name === "models")
    return selectorSettingsModelRowNames.filter((model) =>
      selectorSettingsModelEdited(draft, model),
    ).length;
  return draft[name] === draft.read[name] ? 0 : 1;
}

export function selectorSettingsTextOverriddenAtRead(
  draft: SelectorSettingsDraft,
  name: SelectorSettingsTextName,
): boolean {
  return draft.read[name] !== "";
}

export function selectorSettingsConflictOf(
  failure: ApiFailure | undefined,
): SelectorSettingsConflictResponse | undefined {
  if (failure?.outcome !== "Conflict") return undefined;
  const read = selectorSettingsConflictResponseSchema.safeParse(failure.body);
  return read.success ? read.data : undefined;
}

function selectorSettingsMovedByText(
  movedBy: NonNullable<SelectorSettingsConflictResponse["movedBy"]>,
  nowMs: number,
  text: CopyText,
): string {
  const at = instantFigure(movedBy.recordedAt, nowMs);
  return text({
    id: "settings-threads-conflict-moved-by",
    args: {
      subject: movedBy.administrator.subject,
      time: at.kind === "Instant" ? at.text : "—",
    },
  });
}

export function selectorSettingsRefusal(
  failure: ApiFailure,
  nowMs: number,
  text: CopyText,
): string {
  const conflict = selectorSettingsConflictOf(failure);
  if (conflict === undefined) return text(failureWords(failure).word);
  if (conflict.movedBy === undefined)
    return text({
      id: "settings-threads-conflict-revision",
      args: { revision: String(conflict.settings.revision) },
    });
  return selectorSettingsMovedByText(conflict.movedBy, nowMs, text);
}
