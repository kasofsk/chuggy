import { configurationReferencePathSchema } from "./configurationDocument.ts";
import { textCodePointsCount } from "./http.ts";
import { repositoryDeclarationFileCharsMax } from "./repositoryDeclaration.ts";
import { declaredConfigurationIsCatalog } from "./workloadConfiguration.ts";

export const repositoryConfigurationReferencesMax = 256;

export type RepositoryConfigurationReferenced =
  | {
      readonly path: string;
      readonly found: "File";
      readonly content: string;
    }
  | {
      readonly path: string;
      readonly found: "Symlink" | "Absent" | "TooLarge";
    };

export interface RepositoryConfigurationReferenceRefusal {
  readonly reference: string;
  readonly fault:
    | "ReferenceAbsent"
    | "SymlinkRefused"
    | "ContentTooLarge"
    | "DocumentUnreadable";
}

type RepositoryConfigurationReferencedFiles = ReadonlyMap<
  string,
  RepositoryConfigurationReferenced
>;

function repositoryConfigurationRecord(
  value: unknown,
): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function repositoryConfigurationReferencePath(
  value: unknown,
): string | undefined {
  return configurationReferencePathSchema.safeParse(value).success
    ? (value as string)
    : undefined;
}

function repositoryConfigurationReferencedDocument(
  file: RepositoryConfigurationReferenced,
  reference: string,
): { readonly document: unknown } | RepositoryConfigurationReferenceRefusal {
  const text = repositoryConfigurationReferencedText(file, reference);
  if ("fault" in text) return text;
  try {
    return { document: JSON.parse(text.text) };
  } catch {
    return { reference, fault: "DocumentUnreadable" };
  }
}

function repositoryConfigurationReferencedText(
  file: RepositoryConfigurationReferenced,
  reference: string,
): { readonly text: string } | RepositoryConfigurationReferenceRefusal {
  switch (file.found) {
    case "File":
      return textCodePointsCount(file.content) >
        repositoryDeclarationFileCharsMax
        ? { reference, fault: "ContentTooLarge" }
        : { text: file.content };
    case "Symlink":
      return { reference, fault: "SymlinkRefused" };
    case "TooLarge":
      return { reference, fault: "ContentTooLarge" };
    case "Absent":
      return { reference, fault: "ReferenceAbsent" };
  }
}

function repositoryConfigurationWorkloads(
  workloads: Readonly<Record<string, unknown>>,
  referenced: RepositoryConfigurationReferencedFiles,
): readonly { readonly name: string; readonly workload: unknown }[] {
  return Object.entries(workloads).map(([name, entry]) => {
    const path = repositoryConfigurationReferencePath(entry);
    const file = path === undefined ? undefined : referenced.get(path);
    if (path === undefined || file === undefined)
      return { name, workload: entry };
    const read = repositoryConfigurationReferencedDocument(file, path);
    return { name, workload: "document" in read ? read.document : entry };
  });
}

function repositoryConfigurationCatalogWorkloads(
  configuration: unknown,
): Readonly<Record<string, unknown>> | undefined {
  const catalog = repositoryConfigurationRecord(configuration);
  if (catalog === undefined || !declaredConfigurationIsCatalog(catalog))
    return undefined;
  return repositoryConfigurationRecord(catalog["workloads"]);
}

function repositoryConfigurationPromptPath(
  workload: unknown,
): string | undefined {
  const prompt = repositoryConfigurationRecord(
    repositoryConfigurationRecord(workload)?.["prompt"],
  );
  return repositoryConfigurationReferencePath(prompt?.["path"]);
}

export function repositoryConfigurationReferences(
  configuration: unknown,
  referenced: RepositoryConfigurationReferencedFiles,
): readonly string[] {
  const workloads = repositoryConfigurationCatalogWorkloads(configuration);
  if (workloads === undefined) return [];
  const paths = new Set<string>();
  for (const entry of Object.values(workloads)) {
    const path = repositoryConfigurationReferencePath(entry);
    if (path !== undefined) paths.add(path);
  }
  for (const { workload } of repositoryConfigurationWorkloads(
    workloads,
    referenced,
  )) {
    const path = repositoryConfigurationPromptPath(workload);
    if (path !== undefined) paths.add(path);
  }
  return [...paths];
}

function repositoryConfigurationPromptResolved(
  workload: unknown,
  referenced: RepositoryConfigurationReferencedFiles,
): { readonly workload: unknown } | RepositoryConfigurationReferenceRefusal {
  const path = repositoryConfigurationPromptPath(workload);
  if (path === undefined) return { workload };
  const file = referenced.get(path) ?? { path, found: "Absent" };
  const text = repositoryConfigurationReferencedText(file, path);
  if ("fault" in text) return text;
  const record = repositoryConfigurationRecord(workload) ?? {};
  const prompt = repositoryConfigurationRecord(record["prompt"]);
  return {
    workload: { ...record, prompt: { ...prompt, path, text: text.text } },
  };
}

export interface RepositoryConfigurationResolution {
  readonly configuration: unknown;
  readonly workloadPaths: Readonly<Record<string, string>>;
}

export function repositoryConfigurationResolved(
  configuration: unknown,
  referenced: RepositoryConfigurationReferencedFiles,
): RepositoryConfigurationResolution | RepositoryConfigurationReferenceRefusal {
  const workloads = repositoryConfigurationCatalogWorkloads(configuration);
  if (workloads === undefined) return { configuration, workloadPaths: {} };
  const resolved: Record<string, unknown> = {};
  const workloadPaths: Record<string, string> = {};
  for (const [name, entry] of Object.entries(workloads)) {
    const path = repositoryConfigurationReferencePath(entry);
    const read =
      path === undefined
        ? { document: entry }
        : repositoryConfigurationReferencedDocument(
            referenced.get(path) ?? { path, found: "Absent" },
            path,
          );
    if ("fault" in read) return read;
    const workload = repositoryConfigurationPromptResolved(
      read.document,
      referenced,
    );
    if ("fault" in workload) return workload;
    resolved[name] = workload.workload;
    if (path !== undefined) workloadPaths[name] = path;
  }
  return {
    configuration: {
      ...repositoryConfigurationRecord(configuration),
      workloads: resolved,
    },
    workloadPaths,
  };
}
