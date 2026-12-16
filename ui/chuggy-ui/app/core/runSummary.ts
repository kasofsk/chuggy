import { resultReportSchemaVersionMin } from "../../../../src/contract/http.ts";
import type { ExecutionResponse } from "../../../../src/contract/responses.ts";
import type { AttemptState } from "../../../../src/contract/rosters.ts";

type ExecutionResult = NonNullable<ExecutionResponse["result"]>;

export const runResultPath = ".chuggy/agent-result.json";

export function runArtifactsListed<T extends { readonly path: string }>(
  artifacts: readonly T[],
): readonly T[] {
  return artifacts.filter((artifact) => artifact.path !== runResultPath);
}

export interface RunAttemptSummary {
  readonly attempt: string;
  readonly state: AttemptState;
}

export type RunSummary =
  | { readonly summary: "Report"; readonly report: string }
  | { readonly summary: "SchemaTooOld" }
  | { readonly summary: "Ended" }
  | { readonly summary: "Live" }
  | { readonly summary: "Absent" };

function runSummaryWithoutResult(attempt: RunAttemptSummary): RunSummary {
  switch (attempt.state) {
    case "Placing":
    case "Running":
      return { summary: "Live" };
    case "Lost":
    case "Withdrawn":
    case "Superseded":
      return { summary: "Ended" };
    case "Reported":
    case "Carried":
      return { summary: "Absent" };
  }
}

export function runSummaryOf(
  attempt: RunAttemptSummary,
  result: ExecutionResult | undefined,
): RunSummary {
  if (result === undefined || result.attempt !== attempt.attempt)
    return runSummaryWithoutResult(attempt);
  if (result.schemaVersion < resultReportSchemaVersionMin)
    return { summary: "SchemaTooOld" };
  const report = result.report;
  return report === undefined
    ? { summary: "Absent" }
    : { summary: "Report", report };
}
