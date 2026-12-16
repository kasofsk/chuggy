import { z } from "zod";

import {
  artifactDigestChars,
  resultReportCharsMax,
  textCodePointsCount,
  textWellFormed,
} from "./http.ts";
import { resultVerdicts } from "./rosters.ts";

export { resultReportCharsMax } from "./http.ts";

export const resultManifestSchemaVersion = 3;

export const resultManifestSchemaVersionsAccepted = [
  1,
  2,
  resultManifestSchemaVersion,
] as const;
export type ResultManifestSchemaVersion =
  (typeof resultManifestSchemaVersionsAccepted)[number];

export const resultManifestTextCharsMax = 131_072;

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

export const artifactFailures = [
  "Missing",
  "NotDurable",
  "DigestMismatch",
  "ByteCountMismatch",
  "ForeignProject",
  "Mutable",
] as const;

export const artifactPathCharsMax = 256;
export const artifactBytesMax = 1_073_741_824;
export const manifestHandoffsMax = 64;
export const manifestDiagnosticsMax = 192;
export const artifactPathSegmentCharsMax = 64;
export const artifactPathSegmentsMax = 16;

function artifactPathControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 0x20 || (code >= 0x7f && code <= 0x9f);
  });
}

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
