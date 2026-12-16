import { runDigest, runSettledLost } from "./runPageFixture.tsx";

export const runResultGateLine =
  "check-comments ERROR ui/chuggy-ui/test/ticketLedger.test.ts:67: a block comment that is not a doc comment";

export const runResultCheckReport = `.chug/tasks/ci.sh exited 1 · ${runResultGateLine}`;

export const runResultReviewReport = `Changes requested: ${"the ledger draws no result on its row; ".repeat(6)}and the preview interprets nothing.`;

export function runResultArtifact(
  ordinal: number,
  path: string,
  output?: { readonly name: string; readonly renderer: string },
): Record<string, unknown> {
  return {
    ordinal,
    role: "Diagnostic",
    path,
    digest: runDigest,
    bytes: 2048,
    ...(output === undefined
      ? {}
      : {
          output: {
            name: output.name,
            path,
            mediaType:
              output.renderer === "Json" ? "application/json" : "text/markdown",
            renderer: output.renderer,
          },
        }),
  };
}

export const runResultCheckOutput = runResultArtifact(
  1,
  ".chuggy/check-output.json",
  { name: "check-output", renderer: "Json" },
);

export const runResultWorkSummary = runResultArtifact(
  1,
  ".chuggy/outputs/summary.md",
  { name: "work-summary", renderer: "Markdown" },
);

export function runResultFailed(
  report: string | undefined,
  artifacts: readonly Record<string, unknown>[] = [],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({ ...runSettledLost("a1"), artifacts, report }).filter(
      ([, value]) => value !== undefined,
    ),
  );
}

export const runResultChecks = [
  {
    command: "npm ci",
    exitStatus: 0,
    truncated: false,
    output: "added 812 packages\n",
  },
  {
    command: ".chug/tasks/ci.sh",
    exitStatus: 1,
    truncated: false,
    output: `check-paths: clean\n${runResultGateLine}\n`,
  },
];

export function runResultContent(
  content: string,
  renderer = "Json",
): Record<string, unknown> {
  return {
    read: "Content",
    mediaType: renderer === "Json" ? "application/json" : "text/markdown",
    renderer,
    encoding: "Utf8",
    content,
  };
}
