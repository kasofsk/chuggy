import type { z } from "zod";

import {
  configurationDocumentSchema,
  declaredConfigurationSchema,
  repositoryConfigurationNameSchema,
  repositoryConfigurationRoot,
} from "./configurationDocument.ts";
import { executionRequirementConfigurationIsValid } from "./executionRequirement.ts";
import { configurationCanonicalCharsMax, textWellFormed } from "./http.ts";
import {
  repositoryConfigurationReferences,
  repositoryConfigurationReferencesMax,
  repositoryConfigurationResolved,
  type RepositoryConfigurationReferenced,
} from "./repositoryConfigurationReference.ts";
import {
  isRepositoryDeclarationPath,
  repositoryDeclarationContent,
  repositoryDeclarationsMax,
  type RepositoryDeclarationFile,
} from "./repositoryDeclaration.ts";
import type { RepositoryConfigurationFault } from "./rosters.ts";
import {
  authoredTaskConfigurationReadiness,
  briefsAnyAgent,
  type AuthoredTaskConfiguration,
  type TaskConfigurationFault,
} from "./taskConfiguration.ts";
import {
  declaredConfigurationIsCatalog,
  workloadConfigurationReadiness,
  type WorkloadConfiguration,
  type WorkloadConfigurationFault,
} from "./workloadConfiguration.ts";

export type ReleaseConfiguration = Readonly<Record<string, unknown>> & {
  readonly version: 1;
  readonly image: string;
} & AuthoredTaskConfiguration;

export type DeclaredConfiguration =
  ReleaseConfiguration | WorkloadConfiguration;

export type DeclaredConfigurationFault =
  | "ReleaseShapeInvalid"
  | "WorkerUndeclared"
  | TaskConfigurationFault
  | WorkloadConfigurationFault;

export type DeclaredConfigurationReadiness<Configuration> =
  | { readonly readiness: "Ready"; readonly configuration: Configuration }
  | {
      readonly readiness: "Incomplete";
      readonly fault: DeclaredConfigurationFault;
    };

export function releaseDocumentConfigurationReadiness(
  value: unknown,
): DeclaredConfigurationReadiness<ReleaseConfiguration> {
  const authored = authoredTaskConfigurationReadiness(value);
  if (!executionRequirementConfigurationIsValid(value))
    return { readiness: "Incomplete", fault: "ReleaseShapeInvalid" };
  if (authored.readiness === "Incomplete") return authored;
  if (
    authored.configuration.worker === undefined &&
    briefsAnyAgent(authored.configuration)
  )
    return { readiness: "Incomplete", fault: "WorkerUndeclared" };
  return { readiness: "Ready", configuration: value as ReleaseConfiguration };
}

export function declaredConfigurationReadiness(
  value: unknown,
): DeclaredConfigurationReadiness<DeclaredConfiguration> {
  return declaredConfigurationIsCatalog(value)
    ? workloadConfigurationReadiness(value)
    : releaseDocumentConfigurationReadiness(value);
}

const prohibitedConfigurationKeys =
  /(?:password|secret|token|credential(?!s$))/iu;

function canonicalValue(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (typeof value !== "object")
    throw new TypeError("canonical configuration: unsupported JSON value");
  const record = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    if (prohibitedConfigurationKeys.test(key))
      throw new RangeError(
        `canonical configuration: prohibited secret-bearing field ${key}`,
      );
    result[key] = canonicalValue(record[key]);
  }
  return result;
}

export function canonicalJson(value: unknown): string {
  const encoded = JSON.stringify(canonicalValue(value));
  if (encoded === undefined)
    throw new TypeError("canonical configuration: value is not JSON");
  return encoded;
}

export interface RepositoryConfigurationRefusal {
  readonly path: string;
  readonly fault: RepositoryConfigurationFault;
  readonly configurationFault?: DeclaredConfigurationFault;
  readonly reference?: string;
  readonly chars?: number;
  readonly charsMax?: number;
}

export interface RepositoryConfigurationFileRefused {
  readonly refusal: RepositoryConfigurationRefusal;
  readonly fields: readonly string[];
}

export interface RepositoryConfigurationFileReady {
  readonly name: string;
  readonly path: string;
  readonly canonical: string;
  readonly configuration: DeclaredConfiguration;
  readonly workloadPaths: Readonly<Record<string, string>>;
}

export type RepositoryConfigurationFilesReadiness =
  | {
      readonly readiness: "Ready";
      readonly declarations: readonly RepositoryConfigurationFileReady[];
    }
  | {
      readonly readiness: "Refused";
      readonly faults: readonly RepositoryConfigurationFileRefused[];
    };

const repositoryConfigurationFields = Object.keys(
  configurationDocumentSchema.shape,
).sort();

function repositoryConfigurationRecord(
  value: unknown,
): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function repositoryConfigurationDeclared(
  file: RepositoryDeclarationFile,
): unknown {
  const content = repositoryDeclarationContent(file);
  if (content.content === "Refused") return undefined;
  return repositoryConfigurationRecord(content.document)?.["configuration"];
}

export function repositoryConfigurationImportReferences(
  files: readonly RepositoryDeclarationFile[],
  referenced: ReadonlyMap<string, RepositoryConfigurationReferenced>,
): readonly string[] {
  return [
    ...new Set(
      files.flatMap((file) =>
        repositoryConfigurationReferences(
          repositoryConfigurationDeclared(file),
          referenced,
        ),
      ),
    ),
  ];
}

export type RepositoryConfigurationReferencesRead<Stopped> =
  | {
      readonly read: "Referenced";
      readonly files: readonly RepositoryConfigurationReferenced[];
    }
  | Stopped;

export async function repositoryConfigurationReferencedRead<Stopped>(
  files: readonly RepositoryDeclarationFile[],
  read: (
    paths: readonly string[],
  ) => Promise<RepositoryConfigurationReferencesRead<Stopped>>,
): Promise<
  | {
      readonly read: "Referenced";
      readonly referenced: ReadonlyMap<
        string,
        RepositoryConfigurationReferenced
      >;
    }
  | { readonly read: "Stopped"; readonly stopped: Stopped }
> {
  const referenced = new Map<string, RepositoryConfigurationReferenced>();
  for (let round = 0; round <= repositoryConfigurationReferencesMax; round++) {
    const named = repositoryConfigurationImportReferences(files, referenced);
    const unread = named.filter((path) => !referenced.has(path));
    if (
      named.length > repositoryConfigurationReferencesMax ||
      unread.length === 0
    )
      break;
    const answer = await read(unread);
    if (!repositoryConfigurationReferencesAnswered(answer))
      return { read: "Stopped", stopped: answer };
    for (const file of answer.files)
      if (unread.includes(file.path)) referenced.set(file.path, file);
    for (const path of unread)
      if (!referenced.has(path))
        referenced.set(path, { path, found: "Absent" });
  }
  return { read: "Referenced", referenced };
}

function repositoryConfigurationReferencesAnswered<Stopped>(
  answer: RepositoryConfigurationReferencesRead<Stopped>,
): answer is {
  readonly read: "Referenced";
  readonly files: readonly RepositoryConfigurationReferenced[];
} {
  const record = repositoryConfigurationRecord(answer);
  return record?.["read"] === "Referenced" && Array.isArray(record["files"]);
}

function repositoryConfigurationAsksLandingApproval(
  configuration: unknown,
): boolean {
  const fields = repositoryConfigurationRecord(configuration);
  if (fields === undefined) return false;
  if (!declaredConfigurationIsCatalog(fields))
    return Object.hasOwn(fields, "finalizationApprovalRequired");
  const finalizers = repositoryConfigurationRecord(fields["finalizers"]);
  return Object.values(finalizers ?? {}).some((finalizer) => {
    const named = repositoryConfigurationRecord(finalizer);
    return named !== undefined && Object.hasOwn(named, "approvalRequired");
  });
}

function repositoryConfigurationEnvelopeFaults(
  record: Readonly<Record<string, unknown>>,
): readonly string[] {
  const held = Object.keys(record);
  const wrong = [
    ...repositoryConfigurationFields.filter((field) => !held.includes(field)),
    ...held.filter((field) => !repositoryConfigurationFields.includes(field)),
  ];
  if (
    held.includes("version") &&
    !configurationDocumentSchema.shape.version.safeParse(record["version"])
      .success
  )
    wrong.push("version");
  return wrong.sort();
}

const repositoryConfigurationIssueDepthMax = 16;

function repositoryConfigurationIssuesOtherType(
  issues: readonly z.core.$ZodIssue[],
): boolean {
  return issues.every(
    (issue) => issue.code === "invalid_type" && issue.path.length === 0,
  );
}

function repositoryConfigurationIssuePaths(
  issue: z.core.$ZodIssue,
  path: readonly PropertyKey[],
  depth: number,
): readonly (readonly PropertyKey[])[] {
  const at = [...path, ...issue.path];
  if (
    issue.code !== "invalid_union" ||
    depth >= repositoryConfigurationIssueDepthMax
  )
    return [at];
  const written = issue.errors.filter(
    (branch) => !repositoryConfigurationIssuesOtherType(branch),
  );
  const [branch] = written;
  if (written.length !== 1 || branch === undefined) return [at];
  return branch.flatMap((inner) =>
    repositoryConfigurationIssuePaths(inner, at, depth + 1),
  );
}

function repositoryConfigurationShapeFields(
  configuration: unknown,
): readonly string[] {
  const parsed = declaredConfigurationSchema.safeParse(configuration);
  if (parsed.success) return [];
  const paths = parsed.error.issues.flatMap((issue) =>
    repositoryConfigurationIssuePaths(issue, ["configuration"], 0),
  );
  return [...new Set(paths.map((path) => path.map(String).join(".")))];
}

function repositoryConfigurationFileRefusal(
  refusal: RepositoryConfigurationRefusal,
  fields: readonly string[] = [],
): RepositoryConfigurationFileRefused {
  return { refusal, fields };
}

function repositoryConfigurationFileResolved(
  path: string,
  name: string,
  configuration: unknown,
  referenced: ReadonlyMap<string, RepositoryConfigurationReferenced>,
): RepositoryConfigurationFileReady | RepositoryConfigurationFileRefused {
  const resolved = repositoryConfigurationResolved(configuration, referenced);
  if ("fault" in resolved)
    return repositoryConfigurationFileRefusal({
      path,
      fault: resolved.fault,
      reference: resolved.reference,
    });
  let canonical: string;
  try {
    canonical = canonicalJson(resolved.configuration);
  } catch {
    return repositoryConfigurationFileRefusal({
      path,
      fault: "ConfigurationInvalid",
    });
  }
  if (canonical.length > configurationCanonicalCharsMax)
    return repositoryConfigurationFileRefusal({
      path,
      fault: "ConfigurationTooLong",
      chars: canonical.length,
      charsMax: configurationCanonicalCharsMax,
    });
  if (!textWellFormed(canonical))
    return repositoryConfigurationFileRefusal({
      path,
      fault: "ConfigurationInvalid",
    });
  const readiness = declaredConfigurationReadiness(JSON.parse(canonical));
  if (readiness.readiness === "Incomplete")
    return repositoryConfigurationFileRefusal(
      {
        path,
        fault: "ConfigurationInvalid",
        configurationFault: readiness.fault,
      },
      repositoryConfigurationShapeFields(resolved.configuration),
    );
  return {
    name,
    path,
    canonical,
    configuration: readiness.configuration,
    workloadPaths: resolved.workloadPaths,
  };
}

function repositoryConfigurationFileReadiness(
  file: RepositoryDeclarationFile,
  referenced: ReadonlyMap<string, RepositoryConfigurationReferenced>,
): RepositoryConfigurationFileReady | RepositoryConfigurationFileRefused {
  const path = file.path;
  if (!isRepositoryDeclarationPath(repositoryConfigurationRoot, path))
    return repositoryConfigurationFileRefusal({ path, fault: "PathInvalid" });
  const content = repositoryDeclarationContent(file);
  if (content.content === "Refused")
    return repositoryConfigurationFileRefusal({ path, fault: content.fault });
  const record = repositoryConfigurationRecord(content.document);
  if (record === undefined)
    return repositoryConfigurationFileRefusal({
      path,
      fault: "EnvelopeInvalid",
    });
  const envelope = repositoryConfigurationEnvelopeFaults(record);
  if (envelope.length > 0)
    return repositoryConfigurationFileRefusal(
      { path, fault: "EnvelopeInvalid" },
      envelope,
    );
  const name = record["name"];
  if (!repositoryConfigurationNameSchema.safeParse(name).success)
    return repositoryConfigurationFileRefusal({ path, fault: "NameInvalid" }, [
      "name",
    ]);
  if (repositoryConfigurationAsksLandingApproval(record["configuration"]))
    return repositoryConfigurationFileRefusal({
      path,
      fault: "ApprovalOutsidePlan",
    });
  return repositoryConfigurationFileResolved(
    path,
    name as string,
    record["configuration"],
    referenced,
  );
}

export function repositoryConfigurationFilesReadiness(input: {
  readonly files: readonly RepositoryDeclarationFile[];
  readonly referenced?: ReadonlyMap<string, RepositoryConfigurationReferenced>;
}): RepositoryConfigurationFilesReadiness {
  const referenced = input.referenced ?? new Map();
  const whole = (fault: RepositoryConfigurationFault) =>
    ({
      readiness: "Refused",
      faults: [
        repositoryConfigurationFileRefusal({
          path: repositoryConfigurationRoot,
          fault,
        }),
      ],
    }) as const;
  if (input.files.length > repositoryDeclarationsMax)
    return whole("TooManyDeclarations");
  if (
    repositoryConfigurationImportReferences(input.files, referenced).length >
    repositoryConfigurationReferencesMax
  )
    return whole("TooManyReferences");
  const declarations: RepositoryConfigurationFileReady[] = [];
  const faults: RepositoryConfigurationFileRefused[] = [];
  const names = new Set<string>();
  const paths = new Set<string>();
  for (const file of input.files) {
    if (paths.has(file.path)) {
      faults.push(
        repositoryConfigurationFileRefusal({
          path: file.path,
          fault: "DuplicatePath",
        }),
      );
      continue;
    }
    paths.add(file.path);
    const judged = repositoryConfigurationFileReadiness(file, referenced);
    if ("refusal" in judged) {
      faults.push(judged);
      continue;
    }
    if (names.has(judged.name)) {
      faults.push(
        repositoryConfigurationFileRefusal(
          { path: file.path, fault: "DuplicateName" },
          ["name"],
        ),
      );
      continue;
    }
    names.add(judged.name);
    declarations.push(judged);
  }
  return faults.length === 0
    ? { readiness: "Ready", declarations }
    : { readiness: "Refused", faults };
}
