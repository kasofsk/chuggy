import type { SelectorSettingsHistoryResponse } from "../../../../src/contract/responses.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import {
  selectorSettingsEffortLabel,
  selectorSettingsModelLabel,
  selectorSettingsTextNames,
} from "./selectorSettingsForm.ts";
import type { SelectorProjectOverrides } from "./selectorSettingsForm.ts";

export type SelectorSettingsRevisionRead =
  SelectorSettingsHistoryResponse["revisions"][number];

export const selectorSettingsHistoryDefaultWord: Copy = {
  id: "settings-threads-default",
};

export interface SelectorSettingsFieldChange {
  readonly label: Copy;
  readonly before: CopyOrData;
  readonly after: CopyOrData;
}

export interface SelectorSettingsRevisionDiff {
  readonly revision: SelectorSettingsRevisionRead;
  readonly changes: readonly SelectorSettingsFieldChange[] | undefined;
}

interface SelectorSettingsHistoryField {
  readonly label: Copy;
  readonly text: CopyOrData;
}

function selectorSettingsHistorySame(
  before: CopyOrData,
  after: CopyOrData,
): boolean {
  if (typeof before === "string" || typeof after === "string")
    return before === after;
  return before.id === after.id;
}

function selectorSettingsHistoryTexts(
  overrides: SelectorProjectOverrides,
): readonly SelectorSettingsHistoryField[] {
  const held: SelectorSettingsHistoryField[] = [];
  for (const name of selectorSettingsTextNames)
    held.push({
      label: selectorSettingsHistoryTextLabel(name),
      text: overrides[name] ?? selectorSettingsHistoryDefaultWord,
    });
  return held;
}

function selectorSettingsHistoryTextLabel(
  name: (typeof selectorSettingsTextNames)[number],
): Copy {
  switch (name) {
    case "northStar":
      return { id: "settings-threads-section-north-star-title" };
    case "threadStandingRules":
      return { id: "settings-threads-section-standing-rules-title" };
  }
}

function selectorSettingsHistoryFields(
  overrides: SelectorProjectOverrides,
): readonly SelectorSettingsHistoryField[] {
  return [
    ...selectorSettingsHistoryTexts(overrides),
    ...selectorSettingsHistoryModels(overrides),
  ];
}

function selectorSettingsHistoryModels(
  overrides: SelectorProjectOverrides,
): readonly SelectorSettingsHistoryField[] {
  const absent = selectorSettingsHistoryDefaultWord;
  const model = (name: "threadModel"): SelectorSettingsHistoryField => ({
    label: selectorSettingsModelLabel(name),
    text: overrides[name] ?? absent,
  });
  const effort = (name: "threadEffort"): SelectorSettingsHistoryField => {
    const held = overrides[name];
    return {
      label: selectorSettingsModelLabel(name),
      text: held === undefined ? absent : selectorSettingsEffortLabel(held),
    };
  };
  return [model("threadModel"), effort("threadEffort")];
}

export function selectorSettingsHistoryDiffered(
  before: string,
  after: string,
): { readonly before: string; readonly after: string } {
  const beforeLines = before.split("\n");
  const afterLines = after.split("\n");
  const lineCount = Math.max(beforeLines.length, afterLines.length);
  for (let line = 0; line < lineCount; line += 1) {
    const beforeLine = beforeLines[line] ?? "";
    const afterLine = afterLines[line] ?? "";
    if (beforeLine !== afterLine)
      return { before: beforeLine, after: afterLine };
  }
  return { before, after };
}

function selectorSettingsHistoryChanges(
  overrides: SelectorProjectOverrides,
  previous: SelectorProjectOverrides,
): readonly SelectorSettingsFieldChange[] {
  const was = selectorSettingsHistoryFields(previous);
  const changes: SelectorSettingsFieldChange[] = [];
  selectorSettingsHistoryFields(overrides).forEach((field, at) => {
    const before = was[at]?.text ?? selectorSettingsHistoryDefaultWord;
    if (selectorSettingsHistorySame(before, field.text)) return;
    const lines =
      typeof before === "string" && typeof field.text === "string"
        ? selectorSettingsHistoryDiffered(before, field.text)
        : { before, after: field.text };
    changes.push({
      label: field.label,
      before: lines.before,
      after: lines.after,
    });
  });
  return changes;
}

export function selectorSettingsHistoryDiffs(
  revisions: readonly SelectorSettingsRevisionRead[],
): readonly SelectorSettingsRevisionDiff[] {
  return revisions.map((revision, at) => {
    const previous = revisions[at + 1];
    return {
      revision,
      changes:
        previous === undefined
          ? undefined
          : selectorSettingsHistoryChanges(
              revision.overrides,
              previous.overrides,
            ),
    };
  });
}
