import type {
  ProjectRepositoryListedResponse,
  RepositoryConfigurationImportAttemptResponse,
  RepositoryConfigurationRefusalResponse,
} from "../../../../src/contract/responses.ts";
import type { RepositoryConfigurationFault } from "../../../../src/contract/rosters.ts";

import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { commitLabel, type Label } from "./labels.ts";
import { repositoryRefusalStatus } from "./projectRepositories.ts";

export type RepositoryImportWord =
  | "Imported"
  | "Undeclared"
  | "Missing"
  | "Empty"
  | "Unavailable"
  | "Unreadable"
  | "Invalid"
  | "Conflict"
  | "Stale";

export const repositoryImportNever = "Never";

const repositoryImportFaultlessWords = [
  "Undeclared",
  "Empty",
  repositoryImportNever,
] as const;

export function repositoryImportFaultless(
  word: string,
): word is (typeof repositoryImportFaultlessWords)[number] {
  return (repositoryImportFaultlessWords as readonly string[]).includes(word);
}

export function repositoryImportWordLabel(
  word: RepositoryImportWord | typeof repositoryImportNever,
): Copy {
  switch (word) {
    case "Imported":
      return { id: "repositories-import-imported" };
    case "Undeclared":
      return { id: "repositories-import-undeclared" };
    case "Missing":
      return { id: "repositories-import-missing" };
    case "Empty":
      return { id: "repositories-import-empty" };
    case "Unavailable":
      return { id: "repositories-unavailable" };
    case "Unreadable":
      return { id: "repositories-unreadable" };
    case "Invalid":
      return { id: "repositories-import-invalid" };
    case "Conflict":
      return { id: "repositories-conflict" };
    case "Stale":
      return { id: "repositories-import-stale" };
    case "Never":
      return { id: "repositories-import-never" };
  }
}

export const repositoryImportLabel: Copy = { id: "repositories-import-label" };

export const repositoryImportPress = {
  idle: { id: "repositories-import-now" },
  busy: { id: "repositories-importing" },
} as const satisfies Readonly<Record<string, Copy>>;

export function repositoryImportWord(
  attempt: RepositoryConfigurationImportAttemptResponse,
): RepositoryImportWord {
  const outcome = attempt.outcome;
  switch (outcome.result) {
    case "Imported":
      return "Imported";
    case "SnapshotAbsent":
      if (outcome.absent === "ConfigurationDirectory") return "Undeclared";
      return attempt.commit === undefined ? "Empty" : "Missing";
    case "Unavailable":
      return "Unavailable";
    case "SnapshotRefused":
      return "Unreadable";
    case "DeclarationsRefused":
      return "Invalid";
    case "IdentityConflict":
      return "Conflict";
    case "StaleBinding":
      return "Stale";
  }
}

export type RepositoryImportLine =
  | { readonly word: typeof repositoryImportNever }
  | {
      readonly word: RepositoryImportWord;
      readonly attemptedAt: string;
      readonly commit?: Label;
    };

export function repositoryImportLine(
  lastImport: RepositoryConfigurationImportAttemptResponse | undefined,
): RepositoryImportLine {
  if (lastImport === undefined) return { word: repositoryImportNever };
  return {
    word: repositoryImportWord(lastImport),
    attemptedAt: lastImport.attemptedAt,
    ...(lastImport.commit === undefined
      ? {}
      : { commit: commitLabel(lastImport.commit) }),
  };
}

const repositoryImportRefusals: Readonly<
  Record<string, RepositoryImportWord | undefined>
> = {
  RepositoryConfigurationsAbsent: "Undeclared",
  RepositorySnapshotRefused: "Unreadable",
  RepositoryConfigurationsRefused: "Invalid",
  ConfigurationIdentityConflict: "Conflict",
  RepositoryBindingChanged: "Stale",
};

function repositoryImportRefusal(
  result: ApiFailure,
): RepositoryImportWord | Copy {
  if (result.outcome === "Rejected")
    return (
      repositoryImportRefusals[result.code] ?? { id: "repositories-refused" }
    );
  if (result.outcome === "Conflict")
    return repositoryImportRefusals[result.code] ?? "Conflict";
  if (result.outcome === "Retryable") return "Unavailable";
  return repositoryRefusalStatus(result);
}

function repositoryImportRefusalLabel(
  refusal: RepositoryImportWord | Copy,
): Copy {
  return typeof refusal === "string"
    ? repositoryImportWordLabel(refusal)
    : refusal;
}

export interface RepositoryImportPressed {
  readonly answered: ApiResult<{ readonly imported: true }>;
  readonly over: string | undefined;
}

export function repositoryImportNote(
  pressed: RepositoryImportPressed | undefined,
  line: RepositoryImportLine,
): Copy | undefined {
  if (pressed === undefined || pressed.answered.outcome === "Ok")
    return undefined;
  const kept = "attemptedAt" in line && line.attemptedAt !== pressed.over;
  if (kept && repositoryImportFaultless(line.word)) return undefined;
  const refusal = repositoryImportRefusal(pressed.answered);
  return typeof refusal === "string" && repositoryImportFaultless(refusal)
    ? undefined
    : repositoryImportRefusalLabel(refusal);
}

export function repositoryImportRefusedWord(failure: ApiFailure): Copy {
  return repositoryImportRefusalLabel(repositoryImportRefusal(failure));
}

export function repositoryImportRefused(failure: ApiFailure): Copy {
  return {
    id: "repositories-import-refused-now",
    args: { word: repositoryImportRefusedWord(failure) },
  };
}

const repositoryImportFaultWords: Readonly<
  Record<RepositoryConfigurationFault, Copy>
> = {
  TooManyDeclarations: { id: "repositories-fault-too-many-declarations" },
  PathInvalid: { id: "repositories-fault-path-invalid" },
  SymlinkRefused: { id: "repositories-fault-symlink-refused" },
  ContentTooLarge: { id: "repositories-fault-content-too-large" },
  DocumentUnreadable: { id: "repositories-fault-document-unreadable" },
  EnvelopeInvalid: { id: "repositories-fault-envelope-invalid" },
  NameInvalid: { id: "repositories-fault-name-invalid" },
  ConfigurationInvalid: { id: "repositories-fault-configuration-invalid" },
  ConfigurationTooLong: { id: "repositories-fault-configuration-too-long" },
  DuplicateName: { id: "repositories-fault-duplicate-name" },
  DuplicatePath: { id: "repositories-fault-duplicate-path" },
  ReferenceAbsent: { id: "repositories-fault-reference-absent" },
  TooManyReferences: { id: "repositories-fault-too-many-references" },
  ApprovalOutsidePlan: { id: "repositories-fault-approval-outside-plan" },
};

export function repositoryImportFault(
  refusal: RepositoryConfigurationRefusalResponse,
): Copy {
  if (
    refusal.fault === "ConfigurationTooLong" &&
    refusal.chars !== undefined &&
    refusal.charsMax !== undefined
  )
    return {
      id: "repositories-fault-chars",
      args: { chars: refusal.chars, charsMax: refusal.charsMax },
    };
  if (refusal.fault === "ReferenceAbsent" && refusal.reference !== undefined)
    return {
      id: "repositories-fault-reference-named",
      args: { reference: refusal.reference },
    };
  return repositoryImportFaultWords[refusal.fault];
}

export function repositoryImportRefusedFile(
  lastImport: RepositoryConfigurationImportAttemptResponse | undefined,
): Copy | undefined {
  const outcome = lastImport?.outcome;
  if (outcome?.result !== "DeclarationsRefused") return undefined;
  const [first] = outcome.refusals ?? [];
  if (first === undefined) return undefined;
  const more = (outcome.refusalCount ?? 1) - 1;
  const file = {
    path: first.path,
    fault: repositoryImportFault(first),
  };
  return more > 0
    ? { id: "repositories-import-refused-files", args: { ...file, more } }
    : { id: "repositories-import-refused-file", args: file };
}

export const repositoryImportRefusedLabel: Copy = {
  id: "repositories-import-refused-label",
};

export function repositoryImportRefusedMore(count: number): Copy {
  return { id: "repositories-more", args: { count } };
}

export function repositoryImportsRefused(
  bindings: readonly ProjectRepositoryListedResponse[],
): readonly string[] {
  return bindings
    .filter(
      (binding) =>
        binding.retiredAt === undefined &&
        binding.lastImport?.outcome.result === "DeclarationsRefused",
    )
    .map((binding) => binding.repository);
}
