import {
  configurationWithOverrides,
  type WorkloadOverride,
} from "../../../../src/contract/configurationOverrides.ts";
import {
  workloadOverrideSchema,
  workloadSchema,
} from "../../../../src/contract/configurationDocument.ts";

import type { CopyOrData } from "./copy.ts";
import { overridesSame } from "./ticketOverrides.ts";
import {
  configurationCatalogOf,
  type CatalogOverrides,
} from "./configurationCatalog.ts";

type WorkloadRecord = Readonly<Record<string, unknown>>;

function workloadIsRecord(value: unknown): value is WorkloadRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function workloadEmpty(value: unknown): boolean {
  return Array.isArray(value)
    ? value.length === 0
    : workloadIsRecord(value) && Object.keys(value).length === 0;
}

export function workloadShownOf(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(workloadShownOf);
  if (!workloadIsRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, field]) => !workloadEmpty(field))
      .map(([key, field]) => [key, workloadShownOf(field)]),
  );
}

function workloadRestored(written: unknown, held: unknown): unknown {
  if (!workloadIsRecord(written) || !workloadIsRecord(held)) return written;
  return {
    ...Object.fromEntries(
      Object.entries(held).filter(
        ([key, value]) => workloadEmpty(value) && !Object.hasOwn(written, key),
      ),
    ),
    ...Object.fromEntries(
      Object.entries(written).map(([key, value]) => [
        key,
        workloadRestored(value, held[key]),
      ]),
    ),
  };
}

interface WorkloadCatalogDocument {
  readonly image: unknown;
  readonly workloads: WorkloadRecord;
}

function workloadCatalogDocumentOf(
  canonical: string,
): WorkloadCatalogDocument | undefined {
  if (configurationCatalogOf(canonical) === undefined) return undefined;
  const parsed = JSON.parse(canonical) as WorkloadRecord;
  const workloads = parsed["workloads"];
  return workloadIsRecord(workloads)
    ? { image: parsed["image"], workloads }
    : undefined;
}

export function workloadWrittenOf(workload: unknown): unknown {
  const shown = workloadShownOf(workload);
  if (!workloadIsRecord(shown)) return shown;
  const prompt = shown["prompt"];
  return workloadIsRecord(prompt) && typeof prompt["path"] === "string"
    ? { ...shown, prompt: { path: prompt["path"] } }
    : shown;
}

export function workloadsOverriddenOf(
  canonical: string,
  overrides: Readonly<Record<string, WorkloadOverride>>,
): Readonly<Record<string, unknown>> {
  const document = workloadCatalogDocumentOf(canonical);
  if (document === undefined) return {};
  const effective = configurationWithOverrides(
    { workloads: document.workloads },
    { workloads: overrides },
  ) as { readonly workloads: WorkloadRecord };
  return Object.fromEntries(
    Object.keys(overrides).flatMap((name) =>
      Object.hasOwn(effective.workloads, name)
        ? [[name, workloadWrittenOf(effective.workloads[name])]]
        : [],
    ),
  );
}

export function workloadsEffectiveCanonicalOf(
  canonical: string,
  overrides: CatalogOverrides | undefined,
): string {
  const document = workloadCatalogDocumentOf(canonical);
  if (
    document === undefined ||
    (overrides?.workloads === undefined && overrides?.plans === undefined)
  )
    return canonical;
  return JSON.stringify(
    configurationWithOverrides(JSON.parse(canonical), {
      workloads: overrides.workloads,
      plans: overrides.plans,
    }),
  );
}

export type WorkloadOverrideRead =
  | { readonly read: "Override"; readonly override: WorkloadOverride }
  | {
      readonly read: "Refused";
      readonly message: CopyOrData;
      readonly path: readonly PropertyKey[];
    };

const workloadPlacementFields: readonly string[] = [
  "image",
  "executionRequirement",
];

function workloadPromptOverride(written: unknown, held: unknown): unknown {
  if (!workloadIsRecord(written)) return written;
  const before = workloadIsRecord(held) ? held : {};
  if (written["text"] !== undefined)
    return written["text"] === before["text"]
      ? undefined
      : { text: written["text"] };
  if (written["path"] === before["path"]) return undefined;
  return written["path"] === undefined ? written : { path: written["path"] };
}

function workloadPlacementOverride(
  written: WorkloadRecord,
  held: WorkloadRecord,
  catalogImage: unknown,
): WorkloadRecord {
  const changed = workloadPlacementFields.some(
    (field) => !overridesSame(written[field], held[field]),
  );
  if (!changed) return {};
  const named = Object.fromEntries(
    workloadPlacementFields.flatMap((field) =>
      written[field] === undefined ? [] : [[field, written[field]]],
    ),
  );
  return Object.keys(named).length === 0 ? { image: catalogImage } : named;
}

function workloadSwitchesRunner(written: unknown, held: WorkloadRecord) {
  return (
    workloadIsRecord(written) &&
    written["runner"] !== undefined &&
    written["runner"] !== held["runner"]
  );
}

function workloadAddedRead(written: unknown): WorkloadOverrideRead {
  const override = workloadOverrideSchema.safeParse(written);
  const whole = workloadSchema.safeParse(written);
  if (override.success && whole.success)
    return { read: "Override", override: override.data };
  const issue = (override.error ?? whole.error)?.issues[0];
  return {
    read: "Refused",
    message: issue?.message ?? { id: "ticket-authoring-workload-refused" },
    path: issue?.path ?? [],
  };
}

export function workloadOverrideRead(
  canonical: string,
  name: string,
  written: unknown,
): WorkloadOverrideRead {
  const document = workloadCatalogDocumentOf(canonical);
  if (document === undefined)
    return {
      read: "Refused",
      message: { id: "ticket-authoring-workload-unknown", args: { name } },
      path: [],
    };
  if (!workloadIsRecord(written))
    return {
      read: "Refused",
      message: { id: "ticket-authoring-workload-unmapped" },
      path: [],
    };
  const catalogHeld = document.workloads[name];
  if (!workloadIsRecord(catalogHeld)) return workloadAddedRead(written);
  const held = workloadSwitchesRunner(written, catalogHeld) ? {} : catalogHeld;
  const restored = workloadRestored(written, held) as WorkloadRecord;
  if (workloadPlacementFields.every((field) => restored[field] !== undefined))
    return {
      read: "Refused",
      message: { id: "ticket-authoring-workload-unplaced" },
      path: ["executionRequirement"],
    };
  const removed = Object.keys(held).find(
    (field) =>
      !Object.hasOwn(restored, field) &&
      !workloadPlacementFields.includes(field),
  );
  if (removed !== undefined)
    return {
      read: "Refused",
      message: {
        id: "ticket-authoring-workload-removed",
        args: { field: removed },
      },
      path: [],
    };
  const changed = Object.fromEntries(
    Object.entries(restored).flatMap(([field, value]) => {
      if (workloadPlacementFields.includes(field)) return [];
      const replaced =
        field === "prompt" ? workloadPromptOverride(value, held[field]) : value;
      return replaced === undefined || overridesSame(replaced, held[field])
        ? []
        : [[field, replaced]];
    }),
  );
  const parsed = workloadOverrideSchema.safeParse({
    ...changed,
    ...workloadPlacementOverride(restored, held, document.image),
  });
  if (parsed.success) return { read: "Override", override: parsed.data };
  const issue = parsed.error.issues[0];
  return {
    read: "Refused",
    message: issue?.message ?? { id: "ticket-authoring-workload-refused" },
    path: issue?.path ?? [],
  };
}
