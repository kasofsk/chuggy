import { createHash } from "node:crypto";

import {
  acceptResultManifest,
  artifactBytesMax,
  artifactPathCharsMax,
  artifactPathSegmentCharsMax,
  artifactPathSegmentsMax,
  manifestBytesMax,
  manifestDiagnosticsMax,
  manifestHandoffsMax,
  asResultManifestId,
  type CanonicalManifest,
  type ManifestAccepted,
  type ManifestAttemptBinding,
  type ManifestRejection,
} from "../../src/interpreter/resultManifest.ts";
import { resultManifestTextCharsMax } from "../../src/contract/workerDocuments.ts";
import {
  asAttemptId,
  asExecutionId,
} from "../../src/interpreter/schedulerIdentity.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";

export const binding: ManifestAttemptBinding = {
  partition: {
    tenant: asTenantId("tenant-one"),
    project: asProjectId("project-one"),
  },
  execution: asExecutionId("execution-one"),
  attempt: asAttemptId("attempt-one"),
};

export const manifestId = asResultManifestId("manifest-one");

export function digestOf(canonical: CanonicalManifest): string {
  return createHash("sha256").update(canonical).digest("hex");
}

export function accept(text: string): ManifestAccepted {
  return acceptResultManifest(binding, manifestId, text, digestOf);
}

export function digestFor(label: string): string {
  return createHash("sha256").update(label).digest("hex");
}

export function row(path: string, bytes = 1): Record<string, unknown> {
  return { path, digest: digestFor(path), bytes };
}

export function report(
  verdict: string,
  handoffs: readonly Record<string, unknown>[],
  diagnostics: readonly Record<string, unknown>[] = [],
): string {
  return JSON.stringify({ version: 1, verdict, handoffs, diagnostics });
}

export function sourceReport(
  verdict: string,
  source: unknown,
  handoffs: readonly Record<string, unknown>[] = [],
): string {
  return JSON.stringify({
    version: 2,
    verdict,
    handoffs,
    diagnostics: [],
    source,
  });
}

export function currentReport(verdict: string, report: unknown): string {
  return JSON.stringify({
    version: 3,
    verdict,
    report,
    handoffs: [],
    diagnostics: [],
    source: null,
  });
}

export function workerReport(verdict: string, source?: unknown): string {
  return JSON.stringify({
    version: 3,
    verdict,
    report: "the review the evaluator wrote",
    handoffs: [],
    ...(source === undefined ? {} : { source }),
    diagnostics: [row(".chuggy/agent-result.json")],
  });
}

export const source = {
  repository: "repository-one",
  ref: "refs/heads/chuggy/tickets/ticket-one/attempts/attempt-one",
  commit: "a".repeat(40),
  base: "b".repeat(40),
};

export const pathCases: readonly (readonly [string, ManifestRejection])[] = [
  ["out/\ud800", "PathNotWellFormed"],
  ["", "PathEmpty"],
  ["o".repeat(artifactPathCharsMax + 1), "PathTooLong"],
  [`out/e${String.fromCharCode(0x301)}`, "PathNotNormalForm"],
  [`out/a${String.fromCharCode(1)}b`, "PathHasControlCharacter"],
  ["out\\a", "PathHasBackslash"],
  ["/out/a", "PathAbsolute"],
  ["out//a", "PathEmptySegment"],
  ["out/../a", "PathDotSegment"],
  [
    Array.from({ length: artifactPathSegmentsMax + 1 }, () => "a").join("/"),
    "PathTooDeep",
  ],
  [`out/${"a".repeat(artifactPathSegmentCharsMax + 1)}`, "PathSegmentTooLong"],
  ["out/ a", "PathHasEdgeWhitespace"],
];

export function pathReport(path: string): string {
  return report("Pass", [{ path, digest: digestFor(path), bytes: 1 }]);
}

export const manifestBodiesMistyped: readonly (readonly [
  string,
  ManifestRejection,
])[] = [
  [sourceReport("Pass", source.ref), "SourceMalformed"],
  [sourceReport("Pass", []), "SourceMalformed"],
  [
    JSON.stringify({
      version: 3,
      verdict: "Pass",
      report: "a review",
      handoffs: null,
      diagnostics: [],
    }),
    "MissingField",
  ],
];

function manifestBodiesRefusedInEnvelope(): readonly string[] {
  return [
    "x".repeat(resultManifestTextCharsMax + 1),
    "not json",
    JSON.stringify({
      version: 2,
      verdict: "Pass",
      handoffs: [],
      diagnostics: [],
      source: null,
      extra: 1,
    }),
    JSON.stringify({
      version: 3,
      verdict: "Pass",
      handoffs: [],
      diagnostics: [],
    }),
    JSON.stringify({
      version: 4,
      verdict: "Pass",
      handoffs: [],
      diagnostics: [],
    }),
    report("Skip", []),
  ];
}

export function manifestBodiesRefused(): readonly string[] {
  const handoffs = Array.from({ length: manifestHandoffsMax }, (_unused, at) =>
    row(`out/${String(at)}`),
  );
  const large = Array.from(
    { length: Math.floor(manifestBytesMax / artifactBytesMax) + 1 },
    (_unused, at) => row(`out/${String(at)}`, artifactBytesMax),
  );
  return [
    ...pathCases.map(([path]) => pathReport(path)),
    ...manifestBodiesRefusedInEnvelope(),
    report("Pass", [{ ...row("out/a"), extra: 1 }]),
    JSON.stringify({
      version: 1,
      verdict: "Pass",
      handoffs: ["out/a"],
      diagnostics: [],
    }),
    currentReport("Pass", ""),
    sourceReport("Pass", { ...source, commit: "not-an-object" }),
    sourceReport("Fail", source),
    sourceReport("Pass", source, [row("out/a")]),
    JSON.stringify({
      ...JSON.parse(workerReport("Pass")),
      evaluatedTree: "not-a-tree",
    }),
    report("Pass", [...handoffs, row("out/extra")]),
    report(
      "Pass",
      [],
      Array.from({ length: manifestDiagnosticsMax + 1 }, (_unused, at) =>
        row(`log/${String(at)}`),
      ),
    ),
    report("Fail", [row("out/a")]),
    report("Pass", [row("out/a", -1)]),
    report("Pass", [row("out/a", artifactBytesMax + 1)]),
    report("Pass", large),
    report("Pass", [
      { path: "out/a", digest: digestFor("out/a").toUpperCase(), bytes: 1 },
    ]),
    report("Pass", [row("out/a"), row("out/a")]),
  ];
}
