/**
 * The documents a worker and the plane hand each other: the version each is
 * written at, the ways the plane refuses a manifest and its artifacts, and the
 * shape of the one a worker writes. The rosters and the shape restate the
 * interpreter, which stays the authority: `test/contract/rosters.test.ts` pins
 * the rosters, and `test/contract/workerDocuments.test.ts` holds the parser,
 * at the version a worker writes, to accepting nothing its shape refuses.
 */

import { z } from "zod";

import {
  artifactDigestChars,
  resultReportCharsMax,
  textCodePointsCount,
  textWellFormed,
} from "./http.ts";
import { resultVerdicts } from "./rosters.ts";

/** The bound a worker writes these documents against. */
export { resultReportCharsMax } from "./http.ts";

/** The result manifest schema version workers author now. */
export const resultManifestSchemaVersion = 3;

/** Every result manifest schema version the plane reads, retained manifests carrying the older ones. */
export const resultManifestSchemaVersionsAccepted = [
  1,
  2,
  resultManifestSchemaVersion,
] as const;
export type ResultManifestSchemaVersion =
  (typeof resultManifestSchemaVersionsAccepted)[number];

/** The longest manifest text the plane parses, checked before parsing rather than after. */
export const resultManifestTextCharsMax = 131_072;

/** Every way the plane refuses one result manifest, restating the interpreter's roster. */
export const resultManifestRejections = [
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
] as const;

/** Every way one declared artifact fails to be confirmed, restating the interpreter's roster. */
export const artifactFailures = [
  "Missing",
  "NotDurable",
  "DigestMismatch",
  "ByteCountMismatch",
  "ForeignProject",
  "Mutable",
] as const;

/**
 * Copies of the manifest reader's bounds, which limit what storage holds rather
 * than what the wire carries; `test/contract/workerDocuments.test.ts` pins each
 * to the reader's.
 */
export const artifactPathCharsMax = 256;
export const artifactBytesMax = 1_073_741_824;
export const manifestHandoffsMax = 64;
export const manifestDiagnosticsMax = 192;
export const artifactPathSegmentCharsMax = 64;
export const artifactPathSegmentsMax = 16;

/** Whether a code point is one the reader refuses in retained text: C0, delete or C1. */
function artifactPathControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 0x20 || (code >= 0x7f && code <= 0x9f);
  });
}

/**
 * Whether the plane takes `value` as an artifact's path, restating the
 * reader's `artifactPathRejection`, to which
 * `test/contract/workerDocuments.test.ts` holds it.
 */
export function artifactPathAdmitted(value: string): boolean {
  if (!textWellFormed(value) || value.length === 0) return false;
  if (textCodePointsCount(value) > artifactPathCharsMax) return false;
  if (value.normalize("NFC") !== value) return false;
  if (artifactPathControlCharacter(value) || value.includes("\\")) return false;
  if (value.startsWith("/")) return false;
  const segments = value.split("/");
  return (
    segments.length <= artifactPathSegmentsMax &&
    segments.every(
      (segment) =>
        segment.length > 0 &&
        segment !== "." &&
        segment !== ".." &&
        textCodePointsCount(segment) <= artifactPathSegmentCharsMax &&
        !/^\s|\s$/u.test(segment),
    )
  );
}

const resultManifestArtifactSchema = z.strictObject({
  path: z.string().min(1).max(artifactPathCharsMax),
  digest: z
    .string()
    .regex(new RegExp(`^[0-9a-f]{${String(artifactDigestChars)}}$`, "u")),
  bytes: z.number().int().min(0).max(artifactBytesMax),
});

const resultManifestSourceSchema = z.strictObject({
  repository: z.string(),
  ref: z.string(),
  commit: z.string(),
  base: z.string(),
});

/**
 * The result manifest a worker reports, at the version it writes; `source` is
 * left out or null where there is none, and `evaluatedTree`, the git tree the
 * evaluator's checkout held, is left out where it did not evaluate one.
 */
export const resultManifestDocumentSchema = z.strictObject({
  version: z.literal(resultManifestSchemaVersion),
  verdict: z.enum(resultVerdicts),
  report: z.string().min(1).max(resultReportCharsMax),
  handoffs: z.array(resultManifestArtifactSchema).max(manifestHandoffsMax),
  source: resultManifestSourceSchema.nullable().optional(),
  evaluatedTree: z
    .string()
    .regex(/^([0-9a-f]{40}|[0-9a-f]{64})$/u)
    .optional(),
  diagnostics: z
    .array(resultManifestArtifactSchema)
    .max(manifestDiagnosticsMax),
});
