import { Document } from "yaml";

import type { CatalogEntry } from "../../core/catalogEntries.ts";

type CatalogEntrySourceRecord = Readonly<Record<string, unknown>>;

function catalogEntrySourceRecordOf(value: unknown): CatalogEntrySourceRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as CatalogEntrySourceRecord)
    : {};
}

function catalogEntrySourceHeld(
  document: CatalogEntrySourceRecord,
  field: string,
  name: string,
) {
  const entries = catalogEntrySourceRecordOf(document[field]);
  return Object.hasOwn(entries, name) ? entries[name] : undefined;
}

function catalogEntrySourceWorkload(value: unknown): unknown {
  const workload = catalogEntrySourceRecordOf(value);
  const prompt = catalogEntrySourceRecordOf(workload["prompt"]);
  if (typeof prompt["path"] !== "string") return value;
  return { ...workload, prompt: { path: prompt["path"] } };
}

function catalogEntrySourcePruned(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(catalogEntrySourcePruned);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, held]) => {
      const pruned = catalogEntrySourcePruned(held);
      const empty =
        typeof pruned === "object" &&
        pruned !== null &&
        Object.keys(pruned).length === 0;
      return empty ? [] : [[key, pruned]];
    }),
  );
}

function catalogEntrySourceYaml(value: unknown): string {
  return new Document(catalogEntrySourcePruned(value)).toString({
    lineWidth: 0,
    nullStr: "",
  });
}

export function catalogEntrySource(
  canonical: string,
  entry: CatalogEntry,
): string | undefined {
  const { detail } = entry;
  if (detail.kind === "Prompt") return detail.text;
  const document = catalogEntrySourceRecordOf(JSON.parse(canonical));
  switch (detail.kind) {
    case "Workload": {
      const held = catalogEntrySourceHeld(document, "workloads", entry.name);
      return held === undefined
        ? undefined
        : catalogEntrySourceYaml(catalogEntrySourceWorkload(held));
    }
    case "Plan": {
      const held = catalogEntrySourceHeld(document, "plans", entry.name);
      return held === undefined ? undefined : catalogEntrySourceYaml(held);
    }
    case "Finalizer": {
      const held = catalogEntrySourceHeld(document, "finalizers", entry.name);
      return held === undefined ? undefined : catalogEntrySourceYaml(held);
    }
  }
}
