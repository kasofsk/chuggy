import {
  artifactDigestChars,
  resultReportCharsMax,
  resultReportSchemaVersionMin,
  textCodePointsCount,
} from "../contract/http.ts";
import type { ResultVerdict } from "../contract/rosters.ts";
import {
  resultManifestSchemaVersionsAccepted,
  resultManifestTextCharsMax,
  type ResultManifestSchemaVersion,
} from "../contract/workerDocuments.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type GitObjectId,
  type GitRefName,
  type RepositoryId,
} from "./finalizer.ts";
import type { Partition } from "./projectStore.ts";
import type { AttemptId, ExecutionId } from "./schedulerIdentity.ts";
import { asSchedulerText } from "./schedulerIdentity.ts";

declare const resultManifestIdBrand: unique symbol;
declare const artifactPathBrand: unique symbol;
declare const artifactDigestBrand: unique symbol;
declare const canonicalManifestBrand: unique symbol;

export type ResultManifestId = string & {
  readonly [resultManifestIdBrand]: true;
};

export type ArtifactPath = string & { readonly [artifactPathBrand]: true };

export type ArtifactDigest = string & { readonly [artifactDigestBrand]: true };

export type CanonicalManifest = string & {
  readonly [canonicalManifestBrand]: true;
};

export const artifactPathCharsMax = 256;

export const artifactPathSegmentCharsMax = 64;

export const artifactPathSegmentsMax = 16;

export { artifactDigestChars };

export const manifestHandoffsMax = 64;

export const manifestDiagnosticsMax = 192;

export const manifestArtifactsMax =
  manifestHandoffsMax + manifestDiagnosticsMax;

export const artifactBytesMax = 1_073_741_824;

export const manifestBytesMax = 5_368_709_120;

export const digestFoldHexChars = 13;

export function digestFold(digest: string): number {
  return Number.parseInt(digest.slice(0, digestFoldHexChars), 16) + 1;
}

export function digestFoldPrefix(fold: number): string {
  if (
    !Number.isSafeInteger(fold) ||
    fold < 1 ||
    fold > 16 ** digestFoldHexChars
  )
    throw new RangeError("result manifest: no digest folds to this reference");
  return (fold - 1).toString(16).padStart(digestFoldHexChars, "0");
}

const resultTextFirstPrintable = 0x20;

const resultTextFirstUpperControl = 0x7f;

const resultTextLastUpperControl = 0x9f;

export type ArtifactRole = "Handoff" | "Diagnostic";

export const allArtifactRoles: readonly ArtifactRole[] = [
  "Handoff",
  "Diagnostic",
];

export interface ArtifactRow {
  readonly path: ArtifactPath;
  readonly digest: ArtifactDigest;
  readonly bytes: number;
}

export interface ManifestAttemptBinding {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
}

export interface SourceHandoff {
  readonly repository: RepositoryId;
  readonly ref: GitRefName;
  readonly commit: GitObjectId;
  readonly base: GitObjectId;
}

const manifestSeal = Symbol("chuggy:result-manifest");

export interface ResultManifest {
  readonly seal: typeof manifestSeal;
  readonly schemaVersion: ResultManifestSchemaVersion;
  readonly manifest: ResultManifestId;
  readonly binding: ManifestAttemptBinding;
  readonly verdict: ResultVerdict;
  readonly report?: string;
  readonly handoffs: readonly ArtifactRow[];
  readonly source?: SourceHandoff;
  readonly evaluatedTree?: GitObjectId;
  readonly diagnostics: readonly ArtifactRow[];
  readonly digest: ArtifactDigest;
}

export type ArtifactPathRejection =
  | "PathNotWellFormed"
  | "PathEmpty"
  | "PathTooLong"
  | "PathNotNormalForm"
  | "PathHasControlCharacter"
  | "PathHasBackslash"
  | "PathAbsolute"
  | "PathEmptySegment"
  | "PathDotSegment"
  | "PathTooDeep"
  | "PathSegmentTooLong"
  | "PathHasEdgeWhitespace";

export const allArtifactPathRejections: readonly ArtifactPathRejection[] = [
  "PathNotWellFormed",
  "PathEmpty",
  "PathTooLong",
  "PathNotNormalForm",
  "PathHasControlCharacter",
  "PathHasBackslash",
  "PathAbsolute",
  "PathEmptySegment",
  "PathDotSegment",
  "PathTooDeep",
  "PathSegmentTooLong",
  "PathHasEdgeWhitespace",
];

export type ManifestRejection =
  | ArtifactPathRejection
  | "TextTooLong"
  | "TextUnreadable"
  | "UnexpectedField"
  | "MissingField"
  | "UnsupportedSchemaVersion"
  | "UnknownVerdict"
  | "ReportMalformed"
  | "TooManyHandoffs"
  | "TooManyDiagnostics"
  | "HandoffsOnFailedVerdict"
  | "SourceMalformed"
  | "SourceOnFailedVerdict"
  | "SourceAndHandoffs"
  | "EvaluatedTreeMalformed"
  | "ArtifactBytesNotCounted"
  | "ArtifactTooLarge"
  | "ManifestTooLarge"
  | "ArtifactDigestMalformed"
  | "DuplicatePath";

export const allManifestRejections: readonly ManifestRejection[] = [
  ...allArtifactPathRejections,
  "TextTooLong",
  "TextUnreadable",
  "UnexpectedField",
  "MissingField",
  "UnsupportedSchemaVersion",
  "UnknownVerdict",
  "ReportMalformed",
  "TooManyHandoffs",
  "TooManyDiagnostics",
  "HandoffsOnFailedVerdict",
  "SourceMalformed",
  "SourceOnFailedVerdict",
  "SourceAndHandoffs",
  "EvaluatedTreeMalformed",
  "ArtifactBytesNotCounted",
  "ArtifactTooLarge",
  "ManifestTooLarge",
  "ArtifactDigestMalformed",
  "DuplicatePath",
];

export interface ArtifactSite {
  readonly role: ArtifactRole;
  readonly index: number;
}

export type ManifestAccepted =
  | { readonly accepted: "Accepted"; readonly manifest: ResultManifest }
  | {
      readonly accepted: "Rejected";
      readonly code: ManifestRejection;
      readonly at?: ArtifactSite;
    };

export type ManifestDigestFunction = (canonical: CanonicalManifest) => string;

export function asResultManifestId(value: string): ResultManifestId {
  return asSchedulerText(value, "result manifest id") as ResultManifestId;
}

function artifactDigestMalformed(value: string): boolean {
  return !new RegExp(`^[0-9a-f]{${String(artifactDigestChars)}}$`, "u").test(
    value,
  );
}

export function asArtifactDigest(value: string): ArtifactDigest {
  if (artifactDigestMalformed(value)) {
    throw new RangeError(
      `artifact digest: a digest is ${String(artifactDigestChars)} lower-case hexadecimal characters`,
    );
  }
  return value as ArtifactDigest;
}

export function resultTextControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? resultTextFirstPrintable;
    return (
      code < resultTextFirstPrintable ||
      (code >= resultTextFirstUpperControl &&
        code <= resultTextLastUpperControl)
    );
  });
}

function artifactPathEdgeWhitespace(segments: readonly string[]): boolean {
  return segments.some((segment) => /^\s|\s$/u.test(segment));
}

export function artifactPathRejection(
  value: string,
): ArtifactPathRejection | undefined {
  if (!value.isWellFormed()) return "PathNotWellFormed";
  if (value.length === 0) return "PathEmpty";
  if (textCodePointsCount(value) > artifactPathCharsMax) return "PathTooLong";
  if (value.normalize("NFC") !== value) return "PathNotNormalForm";
  if (resultTextControlCharacter(value)) return "PathHasControlCharacter";
  if (value.includes("\\")) return "PathHasBackslash";
  if (value.startsWith("/")) return "PathAbsolute";
  const segments = value.split("/");
  if (segments.some((segment) => segment.length === 0))
    return "PathEmptySegment";
  if (segments.some((segment) => segment === "." || segment === ".."))
    return "PathDotSegment";
  if (segments.length > artifactPathSegmentsMax) return "PathTooDeep";
  if (
    segments.some(
      (segment) => textCodePointsCount(segment) > artifactPathSegmentCharsMax,
    )
  )
    return "PathSegmentTooLong";
  if (artifactPathEdgeWhitespace(segments)) return "PathHasEdgeWhitespace";
  return undefined;
}

export function asArtifactPath(value: string): ArtifactPath {
  const rejection = artifactPathRejection(value);
  if (rejection !== undefined) {
    throw new RangeError(`artifact path: ${rejection}`);
  }
  return value as ArtifactPath;
}

const resultManifestFormatV1 = "chuggy:result-manifest:v1";
const resultManifestFormatV2 = "chuggy:result-manifest:v2";
const resultManifestFormatV3 = "chuggy:result-manifest:v3";

function resultManifestInput(parts: readonly string[]): string {
  return parts.map((part) => `${String(part.length)}:${part}`).join("");
}

function resultManifestRowParts(rows: readonly ArtifactRow[]): string[] {
  return [
    String(rows.length),
    ...rows.flatMap((row) => [row.path, row.digest, String(row.bytes)]),
  ];
}

function manifestCarriesReport(version: unknown): boolean {
  return typeof version === "number" && version >= resultReportSchemaVersionMin;
}

export function canonicalResultManifest(
  manifest: ResultManifest,
): CanonicalManifest {
  const source = manifest.source;
  return resultManifestInput([
    manifest.schemaVersion === 1
      ? resultManifestFormatV1
      : manifest.schemaVersion === 2
        ? resultManifestFormatV2
        : resultManifestFormatV3,
    manifest.binding.partition.tenant,
    manifest.binding.partition.project,
    manifest.binding.execution,
    manifest.binding.attempt,
    manifest.manifest,
    String(manifest.schemaVersion),
    manifest.verdict,
    ...(manifestCarriesReport(manifest.schemaVersion)
      ? [manifest.report ?? ""]
      : []),
    ...resultManifestRowParts(manifest.handoffs),
    ...resultManifestRowParts(manifest.diagnostics),
    ...(manifest.schemaVersion === 1
      ? []
      : source === undefined
        ? ["0"]
        : ["1", source.repository, source.ref, source.commit, source.base]),
    ...(manifest.evaluatedTree === undefined
      ? []
      : ["evaluatedTree", manifest.evaluatedTree]),
  ]) as CanonicalManifest;
}

export function manifestsAgree(
  stored: ResultManifest,
  offered: ResultManifest,
): boolean {
  return (
    stored.binding.partition.tenant === offered.binding.partition.tenant &&
    stored.binding.partition.project === offered.binding.partition.project &&
    stored.binding.execution === offered.binding.execution &&
    stored.binding.attempt === offered.binding.attempt &&
    stored.manifest === offered.manifest &&
    stored.digest === offered.digest
  );
}

function manifestSortedRows(rows: readonly ArtifactRow[]): ArtifactRow[] {
  return [...rows].sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
}

function manifestRejected(
  code: ManifestRejection,
  at?: ArtifactSite,
): ManifestAccepted {
  return at === undefined
    ? { accepted: "Rejected", code }
    : { accepted: "Rejected", code, at };
}

function manifestRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function manifestKeysAre(
  record: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  const found = Object.keys(record);
  return (
    found.length === keys.length && found.every((key) => keys.includes(key))
  );
}

function manifestArtifactRow(
  value: unknown,
  role: ArtifactRole,
  index: number,
): ArtifactRow | ManifestAccepted {
  const at: ArtifactSite = { role, index };
  const record = manifestRecord(value);
  if (record === undefined) return manifestRejected("MissingField", at);
  if (!manifestKeysAre(record, ["path", "digest", "bytes"]))
    return manifestRejected("UnexpectedField", at);
  const path = record["path"];
  const digest = record["digest"];
  const bytes = record["bytes"];
  if (typeof path !== "string" || typeof digest !== "string")
    return manifestRejected("MissingField", at);
  const rejection = artifactPathRejection(path);
  if (rejection !== undefined) return manifestRejected(rejection, at);
  if (artifactDigestMalformed(digest))
    return manifestRejected("ArtifactDigestMalformed", at);
  if (typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 0)
    return manifestRejected("ArtifactBytesNotCounted", at);
  if (bytes > artifactBytesMax) return manifestRejected("ArtifactTooLarge", at);
  return {
    path: path as ArtifactPath,
    digest: digest as ArtifactDigest,
    bytes,
  };
}

function manifestArtifactRows(
  value: unknown,
  role: ArtifactRole,
  rowsMax: number,
  tooMany: ManifestRejection,
): readonly ArtifactRow[] | ManifestAccepted {
  if (!Array.isArray(value)) return manifestRejected("MissingField");
  if (value.length > rowsMax) return manifestRejected(tooMany);
  const rows: ArtifactRow[] = [];
  for (const [index, row] of value.entries()) {
    const read = manifestArtifactRow(row, role, index);
    if ("accepted" in read) return read;
    rows.push(read);
  }
  return rows;
}

function manifestDuplicatePath(rows: readonly ArtifactRow[]): boolean {
  return (
    new Set(rows.map((row) => row.path.toLowerCase())).size !== rows.length
  );
}

function manifestEnvelopeKeysRejection(
  record: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[],
): ManifestRejection | undefined {
  const found = Object.keys(record);
  if (found.some((key) => !required.includes(key) && !optional.includes(key)))
    return "UnexpectedField";
  return required.every((key) => found.includes(key))
    ? undefined
    : "MissingField";
}

function manifestEnvelope(
  text: string,
): { readonly value: Record<string, unknown> } | ManifestAccepted {
  if (textCodePointsCount(text) > resultManifestTextCharsMax)
    return manifestRejected("TextTooLong");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return manifestRejected("TextUnreadable");
  }
  const record = manifestRecord(parsed);
  if (record === undefined) return manifestRejected("TextUnreadable");
  const version = record["version"];
  if (!resultManifestSchemaVersionsAccepted.some((known) => known === version))
    return manifestRejected("UnsupportedSchemaVersion");
  const required = manifestCarriesReport(version)
    ? ["version", "verdict", "report", "handoffs", "diagnostics"]
    : ["version", "verdict", "handoffs", "diagnostics"];
  const optional =
    version === 1
      ? []
      : version === 2
        ? ["source"]
        : ["source", "evaluatedTree"];
  const refusal = manifestEnvelopeKeysRejection(record, required, optional);
  if (refusal !== undefined) return manifestRejected(refusal);
  if (record["verdict"] !== "Pass" && record["verdict"] !== "Fail")
    return manifestRejected("UnknownVerdict");
  return { value: record };
}

function manifestReport(
  record: Record<string, unknown>,
): string | undefined | ManifestAccepted {
  if (!manifestCarriesReport(record["version"])) return undefined;
  const report = record["report"];
  if (
    typeof report !== "string" ||
    report.length === 0 ||
    textCodePointsCount(report) > resultReportCharsMax ||
    !report.isWellFormed() ||
    resultTextControlCharacter(report)
  ) {
    return manifestRejected("ReportMalformed");
  }
  return report;
}

function manifestSource(
  record: Record<string, unknown>,
): SourceHandoff | undefined | ManifestAccepted {
  const declared = record["source"];
  if (record["version"] === 1 || declared === null || declared === undefined)
    return undefined;
  const source = manifestRecord(declared);
  if (
    source === undefined ||
    !manifestKeysAre(source, ["repository", "ref", "commit", "base"])
  )
    return manifestRejected("SourceMalformed");
  const repository = source["repository"];
  const ref = source["ref"];
  const commit = source["commit"];
  const base = source["base"];
  if (
    typeof repository !== "string" ||
    typeof ref !== "string" ||
    typeof commit !== "string" ||
    typeof base !== "string"
  )
    return manifestRejected("SourceMalformed");
  try {
    return {
      repository: asRepositoryId(repository),
      ref: asGitRefName(ref),
      commit: asGitObjectId(commit),
      base: asGitObjectId(base),
    };
  } catch {
    return manifestRejected("SourceMalformed");
  }
}

function manifestEvaluatedTree(
  record: Record<string, unknown>,
): GitObjectId | undefined | ManifestAccepted {
  if (!("evaluatedTree" in record)) return undefined;
  const declared = record["evaluatedTree"];
  if (typeof declared !== "string")
    return manifestRejected("EvaluatedTreeMalformed");
  try {
    return asGitObjectId(declared);
  } catch {
    return manifestRejected("EvaluatedTreeMalformed");
  }
}

function manifestLists(record: Record<string, unknown>):
  | {
      readonly handoffs: readonly ArtifactRow[];
      readonly diagnostics: readonly ArtifactRow[];
    }
  | ManifestAccepted {
  const handoffs = manifestArtifactRows(
    record["handoffs"],
    "Handoff",
    manifestHandoffsMax,
    "TooManyHandoffs",
  );
  if ("accepted" in handoffs) return handoffs;
  const diagnostics = manifestArtifactRows(
    record["diagnostics"],
    "Diagnostic",
    manifestDiagnosticsMax,
    "TooManyDiagnostics",
  );
  if ("accepted" in diagnostics) return diagnostics;
  if (record["verdict"] === "Fail" && handoffs.length > 0)
    return manifestRejected("HandoffsOnFailedVerdict");
  const every = [...handoffs, ...diagnostics];
  if (manifestDuplicatePath(every)) return manifestRejected("DuplicatePath");
  if (every.reduce((total, row) => total + row.bytes, 0) > manifestBytesMax)
    return manifestRejected("ManifestTooLarge");
  return {
    handoffs: manifestSortedRows(handoffs),
    diagnostics: manifestSortedRows(diagnostics),
  };
}

export function acceptResultManifest(
  binding: ManifestAttemptBinding,
  manifest: ResultManifestId,
  text: string,
  digestOf: ManifestDigestFunction,
): ManifestAccepted {
  const envelope = manifestEnvelope(text);
  if ("accepted" in envelope) return envelope;
  const lists = manifestLists(envelope.value);
  if ("accepted" in lists) return lists;
  const source = manifestSource(envelope.value);
  if (source !== undefined && "accepted" in source) return source;
  const evaluatedTree = manifestEvaluatedTree(envelope.value);
  if (evaluatedTree !== undefined && typeof evaluatedTree !== "string")
    return evaluatedTree;
  const report = manifestReport(envelope.value);
  if (report !== undefined && typeof report !== "string") return report;
  if (source !== undefined && envelope.value["verdict"] === "Fail")
    return manifestRejected("SourceOnFailedVerdict");
  if (source !== undefined && lists.handoffs.length > 0)
    return manifestRejected("SourceAndHandoffs");
  const unsealed: ResultManifest = {
    seal: manifestSeal,
    schemaVersion: envelope.value["version"] as ResultManifestSchemaVersion,
    manifest,
    binding,
    verdict: envelope.value["verdict"] as ResultVerdict,
    ...(typeof report === "string" ? { report } : {}),
    handoffs: lists.handoffs,
    ...(source === undefined ? {} : { source }),
    ...(evaluatedTree === undefined ? {} : { evaluatedTree }),
    diagnostics: lists.diagnostics,
    digest: "" as ArtifactDigest,
  };
  const digest = digestOf(canonicalResultManifest(unsealed));
  return {
    accepted: "Accepted",
    manifest: { ...unsealed, digest: asArtifactDigest(digest) },
  };
}

export type ArtifactFailure =
  | "Missing"
  | "NotDurable"
  | "DigestMismatch"
  | "ByteCountMismatch"
  | "ForeignProject"
  | "Mutable";

export const allArtifactFailures: readonly ArtifactFailure[] = [
  "Missing",
  "NotDurable",
  "DigestMismatch",
  "ByteCountMismatch",
  "ForeignProject",
  "Mutable",
];

export type ArtifactsVerified =
  | { readonly verified: "Verified" }
  | {
      readonly verified: "Rejected";
      readonly failure: ArtifactFailure;
      readonly at: ArtifactSite;
    }
  | { readonly verified: "Unavailable"; readonly retryAfterSeconds: number };

export interface ArtifactVerificationPort {
  verifyManifest(manifest: ResultManifest): Promise<ArtifactsVerified>;
}
