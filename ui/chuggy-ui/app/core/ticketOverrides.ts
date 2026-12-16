import {
  configurationOverridesSchema,
  configurationWithOverrides,
} from "../../../../src/contract/configurationOverrides.ts";
import type { ConfigurationOverrides } from "../../../../src/contract/configurationOverrides.ts";

import type { Copy } from "./copy.ts";
import {
  configurationModeModel,
  configurationModeOf,
  configurationModeWithModel,
  configurationViewOf,
} from "./configurationView.ts";
import type {
  ConfigurationMode,
  ConfigurationView,
} from "./configurationView.ts";

type Overrides = Omit<ConfigurationOverrides, "workloads" | "plans">;

export type OverrideField = {
  [Key in Extract<keyof Overrides, string>]-?: NonNullable<
    Overrides[Key]
  > extends readonly unknown[]
    ? Key
    : `${Key}.${Extract<keyof NonNullable<Overrides[Key]>, string>}`;
}[Extract<keyof Overrides, string>];

export type OverrideKind = "Lines" | "Files" | "Mode";

const overrideFieldDrawn = {
  "worker.mode": {
    label: { id: "ticket-authoring-field-model" },
    override: { id: "ticket-authoring-override-model" },
    kind: "Mode",
  },
  "worker.setup": {
    label: { id: "ticket-authoring-field-setup" },
    override: { id: "ticket-authoring-override-setup" },
    kind: "Lines",
  },
  "worker.files": {
    label: { id: "ticket-authoring-field-files" },
    override: { id: "ticket-authoring-override-files" },
    kind: "Files",
  },
  practices: {
    label: { id: "ticket-authoring-field-practices" },
    override: { id: "ticket-authoring-override-practices" },
    kind: "Lines",
  },
  "brief.motivation": {
    label: { id: "ticket-authoring-field-motivation" },
    override: { id: "ticket-authoring-override-motivation" },
    kind: "Lines",
  },
  "brief.acceptanceCriteria": {
    label: { id: "ticket-authoring-field-acceptance-criteria" },
    override: { id: "ticket-authoring-override-criteria" },
    kind: "Lines",
  },
  "brief.constraints": {
    label: { id: "ticket-authoring-field-constraints" },
    override: { id: "ticket-authoring-override-constraints" },
    kind: "Lines",
  },
  "work.instructions": {
    label: { id: "ticket-authoring-field-work-instructions" },
    override: { id: "ticket-authoring-override-work-instructions" },
    kind: "Lines",
  },
} as const satisfies Record<
  OverrideField,
  {
    readonly label: Copy;
    readonly override: Copy;
    readonly kind: OverrideKind;
  }
>;

export const overrideFields: readonly OverrideField[] = Object.entries(
  configurationOverridesSchema.shape,
).flatMap(([key, optional]) => {
  const inner = optional.unwrap();
  const paths =
    "shape" in inner
      ? Object.keys(inner.shape).map((field) => `${key}.${field}`)
      : [key];
  return paths.filter(
    (path): path is OverrideField => path in overrideFieldDrawn,
  );
});

export function overrideFieldLabel(field: OverrideField): Copy {
  return overrideFieldDrawn[field].label;
}

export function overrideFieldOverride(field: OverrideField): Copy {
  return overrideFieldDrawn[field].override;
}

export function overrideFieldKind(field: OverrideField): OverrideKind {
  return overrideFieldDrawn[field].kind;
}

export type CreationOverrides = Readonly<
  Partial<Record<OverrideField, unknown>>
>;

function overridePathOf(field: OverrideField): {
  readonly block: string | undefined;
  readonly name: string;
} {
  const [block, name] = field.split(".");
  return name === undefined
    ? { block: undefined, name: field }
    : { block, name };
}

function overrideIsRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function overrideFieldOf(
  document: unknown,
  field: OverrideField,
): unknown {
  const { block, name } = overridePathOf(field);
  const holder =
    block === undefined
      ? document
      : overrideIsRecord(document)
        ? document[block]
        : undefined;
  return overrideIsRecord(holder) ? holder[name] : undefined;
}

export function overridesHeldOf(
  overrides: Overrides | undefined,
): CreationOverrides {
  return Object.fromEntries(
    overrideFields.flatMap((field) => {
      const value = overrideFieldOf(overrides, field);
      return value === undefined ? [] : [[field, value]];
    }),
  );
}

export function overrideHeld(
  held: CreationOverrides,
  field: OverrideField,
  value: unknown,
): CreationOverrides {
  const rest = Object.fromEntries(
    Object.entries(held).filter(([key]) => key !== field),
  );
  return value === undefined ? rest : { ...rest, [field]: value };
}

export function overrideLinesOf(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((line): line is string => typeof line === "string")
    : [];
}

export interface OverrideFile {
  readonly path: string;
  readonly content: string;
}

export function overrideFilesOf(value: unknown): readonly OverrideFile[] {
  if (!Array.isArray(value)) return [];
  return value.filter(overrideIsRecord).map((file) => ({
    path: typeof file["path"] === "string" ? file["path"] : "",
    content: typeof file["content"] === "string" ? file["content"] : "",
  }));
}

export function overridesNestedOf(
  held: CreationOverrides,
): Record<string, unknown> | undefined {
  const nested: Record<string, unknown> = {};
  for (const field of overrideFields) {
    const value = held[field];
    if (value === undefined) continue;
    const { block, name } = overridePathOf(field);
    if (block === undefined) {
      nested[name] = value;
      continue;
    }
    const holder = nested[block];
    nested[block] = {
      ...(overrideIsRecord(holder) ? holder : {}),
      [name]: value,
    };
  }
  return Object.keys(nested).length === 0 ? undefined : nested;
}

export function overridesSame(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => overridesSame(item, right[index]))
    );
  if (overrideIsRecord(left) && overrideIsRecord(right)) {
    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length &&
      keys.every((key) => key in right && overridesSame(left[key], right[key]))
    );
  }
  return left === right;
}

export function overrideDocumentOf(canonical: string): unknown {
  try {
    return JSON.parse(canonical) as unknown;
  } catch {
    return undefined;
  }
}

export function overrideModelDrawn(document: unknown): boolean {
  return configurationModeOf(document) !== undefined;
}

function overrideModeSame(
  left: ConfigurationMode | undefined,
  right: ConfigurationMode | undefined,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function overrideModeHeld(
  held: CreationOverrides,
): ConfigurationMode | undefined {
  const mode = held["worker.mode"];
  return overrideIsRecord(mode) ? mode : undefined;
}

export function overrideModelChosen(
  held: CreationOverrides,
  document: unknown,
  typed: string,
): CreationOverrides {
  const configured = configurationModeOf(document);
  if (configured === undefined) return held;
  const base = overrideModeHeld(held) ?? configured;
  const model = typed.trim();
  const chosen = configurationModeWithModel(
    base,
    model === "" ? configurationModeModel(configured) : model,
  );
  return overrideHeld(
    held,
    "worker.mode",
    overrideModeSame(chosen, configured) ? undefined : chosen,
  );
}

export function overrideModelConfigured(document: unknown): string | undefined {
  const configured = configurationModeOf(document);
  return configured === undefined
    ? undefined
    : configurationModeModel(configured);
}

export function overrideModelTyped(held: CreationOverrides): string {
  const mode = overrideModeHeld(held);
  return mode === undefined ? "" : (configurationModeModel(mode) ?? "");
}

export function overrideModelSays(
  held: CreationOverrides,
  document: unknown,
  typed: string,
): boolean {
  return (
    JSON.stringify(overrideModelChosen(held, document, typed)) ===
    JSON.stringify(held)
  );
}

export interface OverriddenView {
  readonly view: ConfigurationView;
  readonly overridden: readonly OverrideField[];
}

export function overriddenViewOf(
  canonical: string,
  overrides: Overrides | undefined,
): OverriddenView {
  const document = overrideDocumentOf(canonical);
  if (overrides === undefined || document === undefined)
    return { view: configurationViewOf(canonical), overridden: [] };
  const effective = configurationWithOverrides(document, overrides);
  return {
    view: configurationViewOf(JSON.stringify(effective)),
    overridden: overrideFields.filter(
      (field) => overrideFieldOf(overrides, field) !== undefined,
    ),
  };
}
