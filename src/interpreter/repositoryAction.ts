import { actionDocumentSchema } from "../contract/actionDocument.ts";
import { assertNever } from "../domain/assertNever.ts";
import type {
  GitObjectId,
  RepositoryBinding,
  RepositoryId,
} from "./finalizer.ts";
import {
  isRepositoryDeclarationPath,
  repositoryDeclarationContent,
  repositoryDeclarationsMax,
  type RepositoryDeclarationFile,
} from "../contract/repositoryDeclaration.ts";
import {
  repositoryDeclarationUnavailableOutcome,
  type RepositoryDeclarationSnapshotRead,
  type RepositoryDeclarationSnapshotRequest,
  type RepositoryDeclarationUnavailable,
} from "./repositoryDeclarationSnapshot.ts";
import { taskConfigurationLineFault } from "../contract/taskConfiguration.ts";

declare const repositoryActionIdBrand: unique symbol;
declare const repositoryActionNameBrand: unique symbol;
declare const repositoryActionPathBrand: unique symbol;

export type RepositoryActionId = string & {
  readonly [repositoryActionIdBrand]: true;
};

export type RepositoryActionName = string & {
  readonly [repositoryActionNameBrand]: true;
};

export type RepositoryActionPath = string & {
  readonly [repositoryActionPathBrand]: true;
};

export const repositoryActionRoot = ".chug/actions/";

export interface RepositoryActionDeclaration {
  readonly repository: RepositoryId;
  readonly commit: GitObjectId;
  readonly path: RepositoryActionPath;
  readonly action: RepositoryActionId;
  readonly name: RepositoryActionName;
}

export type RepositoryActionFault =
  | "TooManyDeclarations"
  | "PathInvalid"
  | "SymlinkRefused"
  | "ContentTooLarge"
  | "DocumentUnreadable"
  | "DocumentInvalid"
  | "DuplicateAction"
  | "DuplicatePath";

export interface RepositoryActionRefusal {
  readonly path: string;
  readonly fault: RepositoryActionFault;
}

export type RepositoryActionImportReadiness =
  | {
      readonly readiness: "Ready";
      readonly declarations: readonly RepositoryActionDeclaration[];
    }
  | {
      readonly readiness: "Refused";
      readonly faults: readonly RepositoryActionRefusal[];
    };

function asRepositoryActionPath(
  value: string,
): RepositoryActionPath | undefined {
  return isRepositoryDeclarationPath(repositoryActionRoot, value)
    ? (value as RepositoryActionPath)
    : undefined;
}

function asRepositoryActionName(
  value: string,
): RepositoryActionName | undefined {
  return value.trim().length > 0 &&
    taskConfigurationLineFault(value) === undefined
    ? (value as RepositoryActionName)
    : undefined;
}

function repositoryActionDeclaration(
  file: RepositoryDeclarationFile,
  repository: RepositoryId,
  commit: GitObjectId,
): RepositoryActionDeclaration | RepositoryActionRefusal {
  const path = asRepositoryActionPath(file.path);
  if (path === undefined) return { path: file.path, fault: "PathInvalid" };
  const content = repositoryDeclarationContent(file);
  if (content.content === "Refused")
    return { path: file.path, fault: content.fault };
  const parsed = actionDocumentSchema.safeParse(content.document);
  if (!parsed.success) return { path: file.path, fault: "DocumentInvalid" };
  const name = asRepositoryActionName(parsed.data.name);
  if (name === undefined) return { path: file.path, fault: "DocumentInvalid" };
  return {
    repository,
    commit,
    path,
    action: parsed.data.action as RepositoryActionId,
    name,
  };
}

export function repositoryActionImportReadiness(input: {
  readonly repository: RepositoryId;
  readonly commit: GitObjectId;
  readonly files: readonly RepositoryDeclarationFile[];
}): RepositoryActionImportReadiness {
  if (input.files.length > repositoryDeclarationsMax)
    return {
      readiness: "Refused",
      faults: [{ path: repositoryActionRoot, fault: "TooManyDeclarations" }],
    };
  const declarations: RepositoryActionDeclaration[] = [];
  const faults: RepositoryActionRefusal[] = [];
  const actions = new Set<string>();
  const paths = new Set<string>();
  for (const file of input.files) {
    if (paths.has(file.path)) {
      faults.push({ path: file.path, fault: "DuplicatePath" });
      continue;
    }
    paths.add(file.path);
    const parsed = repositoryActionDeclaration(
      file,
      input.repository,
      input.commit,
    );
    if ("fault" in parsed) {
      faults.push(parsed);
      continue;
    }
    if (actions.has(parsed.action)) {
      faults.push({ path: file.path, fault: "DuplicateAction" });
      continue;
    }
    actions.add(parsed.action);
    declarations.push(parsed);
  }
  return faults.length === 0
    ? { readiness: "Ready", declarations }
    : { readiness: "Refused", faults };
}

export interface RepositoryActionSnapshotPort {
  actionSnapshot(
    request: RepositoryDeclarationSnapshotRequest,
  ): Promise<RepositoryDeclarationSnapshotRead>;
}

export type RepositoryActionsImported =
  | { readonly imported: "Imported" }
  | { readonly imported: "IdentityConflict" }
  | { readonly imported: "StaleBinding" };

export interface RepositoryActionStore {
  importRepositoryActions(input: {
    readonly binding: RepositoryBinding;
    readonly commit: GitObjectId;
    readonly declarations: readonly RepositoryActionDeclaration[];
  }): Promise<RepositoryActionsImported>;
}

export interface RepositoryActionImportPorts {
  readonly actionSnapshots: RepositoryActionSnapshotPort;
  readonly actionStore: RepositoryActionStore;
}

export type RepositoryActionImportOutcome =
  | { readonly result: "CommitAbsent" }
  | ({ readonly result: "Unavailable" } & RepositoryDeclarationUnavailable)
  | { readonly result: "SnapshotRefused" }
  | {
      readonly result: "DeclarationsRefused";
      readonly faults: readonly RepositoryActionRefusal[];
    }
  | { readonly result: "IdentityConflict" }
  | { readonly result: "StaleBinding" }
  | { readonly result: "Imported"; readonly declarations: number };

export async function importRepositoryActions(input: {
  readonly binding: RepositoryBinding;
  readonly commit: GitObjectId;
  readonly ports: RepositoryActionImportPorts;
}): Promise<RepositoryActionImportOutcome> {
  const snapshot = await input.ports.actionSnapshots.actionSnapshot({
    repository: input.binding,
    commit: input.commit,
  });
  switch (snapshot.read) {
    case "Absent":
      return { result: "CommitAbsent" };
    case "Unavailable":
      return repositoryDeclarationUnavailableOutcome(snapshot);
    case "Refused":
      return { result: "SnapshotRefused" };
    case "Snapshot":
      return importRepositoryActionsStored(input, snapshot.files);
    default:
      return assertNever(snapshot);
  }
}

async function importRepositoryActionsStored(
  input: Parameters<typeof importRepositoryActions>[0],
  files: readonly RepositoryDeclarationFile[],
): Promise<RepositoryActionImportOutcome> {
  const readiness = repositoryActionImportReadiness({
    repository: input.binding.repository,
    commit: input.commit,
    files,
  });
  if (readiness.readiness === "Refused")
    return { result: "DeclarationsRefused", faults: readiness.faults };
  const { imported } = await input.ports.actionStore.importRepositoryActions({
    binding: input.binding,
    commit: input.commit,
    declarations: readiness.declarations,
  });
  return imported === "Imported"
    ? { result: "Imported", declarations: readiness.declarations.length }
    : { result: imported };
}
