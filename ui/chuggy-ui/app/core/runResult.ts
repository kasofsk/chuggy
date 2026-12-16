import {
  checkOutputPath,
  checkOutputSchema,
} from "../../../../src/contract/checkOutput.ts";
import type { CheckOutputEntry } from "../../../../src/contract/checkOutput.ts";
import type {
  ExecutionResponse,
  OutputContentResponse,
} from "../../../../src/contract/responses.ts";
import type { PanelState } from "./freshness.ts";
import { runReasonAttempt, runReasonOf } from "./runReason.ts";
import type { RunReason } from "./runReason.ts";

export const runResultSummaryName = "work-summary";

export function runResultLinePlain(line: string): string {
  return line
    .replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+)/u, "")
    .replace(/(\*\*|__|`)/gu, "");
}

export function runResultLineOf(
  execution: ExecutionResponse,
): RunReason | undefined {
  if (runReasonAttempt(execution) !== undefined) return undefined;
  const report = execution.result?.report;
  const reason = report === undefined ? undefined : runReasonOf(report);
  return reason === undefined
    ? undefined
    : { ...reason, line: runResultLinePlain(reason.line) };
}

export type RunResultOpened =
  | {
      readonly opened: "Report";
      readonly report: string;
      readonly summary: number | undefined;
    }
  | {
      readonly opened: "Commands";
      readonly commands: number;
      readonly report: string | undefined;
    };

type ResultArtifact = NonNullable<
  ExecutionResponse["result"]
>["artifacts"][number];

function runResultOutput(
  artifacts: readonly ResultArtifact[],
  matched: (output: NonNullable<ResultArtifact["output"]>) => boolean,
): number | undefined {
  return artifacts.find(
    (artifact) => artifact.output !== undefined && matched(artifact.output),
  )?.ordinal;
}

export function runResultOpenedOf(
  execution: ExecutionResponse,
): RunResultOpened | undefined {
  const result = execution.result;
  if (result === undefined) return undefined;
  const report = result.report;
  const commanded = execution.carrier === "Commands";
  const commands = commanded
    ? runResultOutput(
        result.artifacts,
        (output) => output.path === checkOutputPath,
      )
    : undefined;
  if (commands !== undefined) return { opened: "Commands", commands, report };
  if (report === undefined) return undefined;
  const summary = commanded
    ? undefined
    : runResultOutput(
        result.artifacts,
        (output) => output.name === runResultSummaryName,
      );
  return { opened: "Report", report, summary };
}

export function runResultOpenedSettled(
  opened: RunResultOpened,
  read: PanelState<OutputContentResponse> | undefined,
): RunResultOpened | undefined {
  if (opened.opened === "Report" || read === undefined) return opened;
  if (read.state === "Pending") return opened;
  if (runResultCommandsRead(read) !== undefined) return opened;
  return opened.report === undefined
    ? undefined
    : { opened: "Report", report: opened.report, summary: undefined };
}

export function runResultCommandsRead(
  read: PanelState<OutputContentResponse>,
): readonly RunCommand[] | undefined {
  return read.state === "Ready" && read.value.encoding === "Utf8"
    ? runResultCommandsOf(read.value.content)
    : undefined;
}

export type RunCommandEnd = "Passed" | "Failed" | "Killed";

export interface RunCommand {
  readonly command: string;
  readonly end: RunCommandEnd;
  readonly output: string;
  readonly truncated: boolean;
  readonly open: boolean;
}

function runCommandEnd(entry: CheckOutputEntry): RunCommandEnd {
  if (entry.exitStatus === null) return "Killed";
  return entry.exitStatus === 0 ? "Passed" : "Failed";
}

export function runResultCommandsOf(
  content: string,
): readonly RunCommand[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return undefined;
  }
  const read = checkOutputSchema.safeParse(parsed);
  if (!read.success || read.data.checks.length === 0) return undefined;
  return read.data.checks.map((entry) => {
    const end = runCommandEnd(entry);
    return {
      command: entry.command,
      end,
      output: entry.output,
      truncated: entry.truncated,
      open: end !== "Passed",
    };
  });
}
