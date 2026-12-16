import { finalizationLine, gitMergePolicyLabel } from "./codeLabels.ts";
import {
  catalogApproversLine,
  catalogFinalizerLabel,
  catalogPlanLine,
  catalogWorkloadModel,
  catalogWorkloadRuns,
} from "./configurationCatalog.ts";
import type {
  CatalogApproval,
  CatalogFinalizer,
  CatalogPlanStage,
  CatalogWorkload,
  ConfigurationCatalog,
} from "./configurationCatalog.ts";
import type { Copy, CopyOrData, CopyText } from "./copy.ts";
import { copyOrDataText } from "./copy.ts";

export type CatalogEntryKind = "Workload" | "Plan" | "Finalizer" | "Prompt";

export type CatalogDefaultRole = "work" | "evaluation" | "finalization";

export type CatalogEntryDetail =
  | {
      readonly kind: "Workload";
      readonly workload: CatalogWorkload;
      readonly path: string | undefined;
    }
  | {
      readonly kind: "Plan";
      readonly stages: readonly CatalogPlanStage[];
      readonly line: CopyOrData;
    }
  | { readonly kind: "Finalizer"; readonly finalizer: CatalogFinalizer }
  | { readonly kind: "Prompt"; readonly path: string; readonly text: string };

export interface CatalogEntry {
  readonly key: string;
  readonly name: string;
  readonly detail: CatalogEntryDetail;
  readonly defaults: readonly CatalogDefaultRole[];
}

export interface CatalogReference {
  readonly key: string;
  readonly name: string;
  readonly field: CopyOrData;
}

export function catalogReferenceAt(reference: CatalogReference): string {
  return `${reference.key}\u0000${JSON.stringify(reference.field)}`;
}

export interface CatalogGroup {
  readonly kind: CatalogEntryKind;
  readonly title: Copy;
  readonly entries: readonly CatalogEntry[];
}

export interface CatalogEntries {
  readonly groups: readonly CatalogGroup[];
  readonly byKey: ReadonlyMap<string, CatalogEntry>;
  readonly uses: ReadonlyMap<string, readonly CatalogReference[]>;
  readonly usedBy: ReadonlyMap<string, readonly CatalogReference[]>;
}

const catalogGroupTitles: Readonly<Record<CatalogEntryKind, Copy>> = {
  Workload: { id: "configuration-catalog-group-workloads" },
  Plan: { id: "configuration-catalog-group-plans" },
  Finalizer: { id: "configuration-catalog-group-finalizers" },
  Prompt: { id: "configuration-catalog-group-prompts" },
};

const catalogKindLabels: Readonly<Record<CatalogEntryKind, Copy>> = {
  Workload: { id: "configuration-catalog-kind-workload" },
  Plan: { id: "configuration-catalog-kind-plan" },
  Finalizer: { id: "configuration-catalog-kind-finalizer" },
  Prompt: { id: "configuration-catalog-kind-prompt" },
};

export function catalogKindLabel(kind: CatalogEntryKind): Copy {
  return catalogKindLabels[kind];
}

const catalogKeyPrefixes: Readonly<Record<CatalogEntryKind, string>> = {
  Workload: "workloads",
  Plan: "plans",
  Finalizer: "finalizers",
  Prompt: "prompts",
};

export function catalogEntryKey(kind: CatalogEntryKind, name: string): string {
  return `${catalogKeyPrefixes[kind]}/${name}`;
}

function catalogPrompts(
  catalog: ConfigurationCatalog,
): readonly (readonly [path: string, text: string])[] {
  const held = new Map<string, string>();
  for (const workload of catalog.workloads)
    if (workload.promptPath !== undefined && !held.has(workload.promptPath))
      held.set(workload.promptPath, workload.prompt ?? "");
  return [...held];
}

function catalogEntryOf(
  detail: CatalogEntryDetail,
  name: string,
  defaults: readonly CatalogDefaultRole[],
): CatalogEntry {
  return {
    key: catalogEntryKey(detail.kind, name),
    name,
    detail,
    defaults,
  };
}

function catalogDefaultsOf(
  catalog: ConfigurationCatalog,
  role: CatalogDefaultRole,
  name: string,
): readonly CatalogDefaultRole[] {
  return catalog.defaults[role] === name ? [role] : [];
}

function catalogUsesOf(entry: CatalogEntry): readonly CatalogReference[] {
  const { detail } = entry;
  switch (detail.kind) {
    case "Workload":
      return detail.workload.promptPath === undefined
        ? []
        : [
            {
              key: catalogEntryKey("Prompt", detail.workload.promptPath),
              name: detail.workload.promptPath,
              field: "prompt.path",
            },
          ];
    case "Plan":
      return detail.stages.flatMap((stage, index) =>
        stage.evaluators.map((evaluator) => ({
          key: catalogEntryKey("Workload", evaluator),
          name: evaluator,
          field: {
            id: "configuration-catalog-stage-field",
            args: { number: index + 1, name: stage.name },
          },
        })),
      );
    case "Finalizer":
    case "Prompt":
      return [];
  }
}

function catalogReferencesDistinct(
  references: readonly CatalogReference[],
): readonly CatalogReference[] {
  const seen = new Set<string>();
  return references.filter((reference) => {
    const at = catalogReferenceAt(reference);
    if (seen.has(at)) return false;
    seen.add(at);
    return true;
  });
}

function catalogEntriesGroups(
  catalog: ConfigurationCatalog,
  workloadPaths: Readonly<Record<string, string>>,
): readonly CatalogGroup[] {
  return [
    {
      kind: "Workload",
      title: catalogGroupTitles.Workload,
      entries: catalog.workloads.map((workload) =>
        catalogEntryOf(
          {
            kind: "Workload",
            workload,
            path: Object.hasOwn(workloadPaths, workload.name)
              ? workloadPaths[workload.name]
              : undefined,
          },
          workload.name,
          catalogDefaultsOf(catalog, "work", workload.name),
        ),
      ),
    },
    {
      kind: "Plan",
      title: catalogGroupTitles.Plan,
      entries: [...catalog.plans].map(([name, stages]) =>
        catalogEntryOf(
          { kind: "Plan", stages, line: catalogPlanLine(catalog, stages) },
          name,
          catalogDefaultsOf(catalog, "evaluation", name),
        ),
      ),
    },
    {
      kind: "Finalizer",
      title: catalogGroupTitles.Finalizer,
      entries: catalog.finalizers.map((finalizer) =>
        catalogEntryOf(
          { kind: "Finalizer", finalizer },
          finalizer.name,
          catalogDefaultsOf(catalog, "finalization", finalizer.name),
        ),
      ),
    },
    {
      kind: "Prompt",
      title: catalogGroupTitles.Prompt,
      entries: catalogPrompts(catalog).map(([path, text]) =>
        catalogEntryOf({ kind: "Prompt", path, text }, path, []),
      ),
    },
  ];
}

export function catalogEntriesOf(
  catalog: ConfigurationCatalog,
  workloadPaths: Readonly<Record<string, string>> = {},
): CatalogEntries {
  const groups = catalogEntriesGroups(catalog, workloadPaths);
  const entries = groups.flatMap((group) => group.entries);
  const uses = new Map(
    entries.map((entry) => [
      entry.key,
      catalogReferencesDistinct(catalogUsesOf(entry)),
    ]),
  );
  const usedBy = new Map<string, CatalogReference[]>();
  for (const entry of entries)
    for (const use of uses.get(entry.key) ?? []) {
      const by = usedBy.get(use.key) ?? [];
      by.push({ key: entry.key, name: entry.name, field: use.field });
      usedBy.set(use.key, by);
    }
  return {
    groups: groups.filter((group) => group.entries.length > 0),
    byKey: new Map(entries.map((entry) => [entry.key, entry])),
    uses,
    usedBy: new Map(
      [...usedBy].map(([key, by]) => [key, catalogReferencesDistinct(by)]),
    ),
  };
}

const catalogDefaultLabels: Readonly<Record<CatalogDefaultRole, Copy>> = {
  work: { id: "configuration-catalog-default-work" },
  evaluation: { id: "configuration-catalog-default-evaluation" },
  finalization: { id: "configuration-catalog-default-finalization" },
};

export function catalogDefaultLabel(role: CatalogDefaultRole): Copy {
  return catalogDefaultLabels[role];
}

function catalogPromptOpening(text: string): string {
  const line = text
    .split("\n")
    .map((held) => held.replace(/^#+\s*/u, "").trim())
    .find((held) => held !== "");
  return line ?? "";
}

export function catalogEntrySummary(
  entry: CatalogEntry,
  text: CopyText,
): string {
  const { detail } = entry;
  switch (detail.kind) {
    case "Workload": {
      const { workload } = detail;
      const runs = copyOrDataText(text, catalogWorkloadRuns(workload));
      if (workload.runner === "Commands")
        return [
          text({ id: "configuration-catalog-commands" }),
          ...workload.commands,
        ].join(" · ");
      if (workload.approval !== undefined)
        return [
          runs,
          copyOrDataText(
            text,
            catalogApproversLine(workload.approval.approvers),
          ),
        ].join(" · ");
      if (workload.runner === "Unknown") return runs;
      return [
        runs,
        workload.promptPath ??
          text({ id: "configuration-catalog-prompt-inline" }),
      ].join(" · ");
    }
    case "Plan":
      return copyOrDataText(text, detail.line);
    case "Finalizer":
      return text(catalogFinalizerLabel(detail.finalizer));
    case "Prompt":
      return catalogPromptOpening(detail.text);
  }
}

function catalogWorkloadApprovalFields<Field>(
  approval: CatalogApproval,
  field: (label: Copy, value: CopyOrData) => Field,
): readonly Field[] {
  return [
    field(
      { id: "configuration-catalog-field-approvers" },
      catalogApproversLine(approval.approvers),
    ),
    ...(approval.instructions === undefined
      ? []
      : [
          field(
            { id: "configuration-catalog-field-instructions" },
            approval.instructions,
          ),
        ]),
  ];
}

function catalogWorkloadFields<Field>(
  detail: Extract<CatalogEntry["detail"], { kind: "Workload" }>,
  field: (label: Copy, value: CopyOrData) => Field,
): readonly Field[] {
  const { workload } = detail;
  const unread: Copy = { id: "configuration-catalog-unread" };
  const commanded = workload.runner === "Commands";
  const shown = [
    ...(detail.path === undefined
      ? []
      : [field({ id: "configuration-catalog-field-file" }, detail.path)]),
    field(
      { id: "configuration-catalog-field-runner" },
      workload.runner === "Agent" || commanded
        ? workload.runner
        : catalogWorkloadRuns(workload),
    ),
  ];
  if (workload.approval !== undefined)
    return [
      ...shown,
      ...catalogWorkloadApprovalFields(workload.approval, field),
    ];
  if (workload.runner === "Unknown") return shown;
  return [
    ...shown,
    field({ id: "configuration-catalog-field-evaluator" }, workload.purpose),
    field(
      { id: "configuration-catalog-field-reevaluate" },
      workload.reevaluate,
    ),
    ...(commanded
      ? [
          field(
            { id: "configuration-catalog-commands" },
            workload.commands.join("\n"),
          ),
        ]
      : [
          field(
            { id: "configuration-catalog-field-model" },
            catalogWorkloadModel(workload) ?? unread,
          ),
          field(
            { id: "configuration-catalog-field-prompt" },
            workload.promptPath ?? {
              id: "configuration-catalog-prompt-written-inline",
            },
          ),
        ]),
  ];
}

export function catalogEntryFields(
  entry: CatalogEntry,
  text: CopyText,
): readonly (readonly [label: string, value: string])[] {
  const { detail } = entry;
  const field = (label: Copy, value: CopyOrData) =>
    [text(label), copyOrDataText(text, value)] as const;
  switch (detail.kind) {
    case "Workload":
      return catalogWorkloadFields(detail, field);
    case "Plan":
      return detail.stages.map((stage, index) =>
        field(
          {
            id: "configuration-catalog-stage",
            args: { number: index + 1, name: stage.name },
          },
          stage.evaluators.join(", "),
        ),
      );
    case "Finalizer": {
      const { finalizer } = detail;
      const finalization = finalizer.finalization;
      return [
        ...(finalization === undefined
          ? []
          : [
              field(
                { id: "configuration-catalog-field-finalization" },
                finalizationLine(finalization),
              ),
            ]),
        ...(finalization?.kind === "GitMerge"
          ? [
              field(
                { id: "configuration-catalog-field-policy" },
                gitMergePolicyLabel(finalization.policy),
              ),
            ]
          : []),
      ];
    }
    case "Prompt":
      return [field({ id: "configuration-catalog-field-path" }, detail.path)];
  }
}
