import type { ExecutionResponse } from "../../../../src/contract/responses.ts";
import { runSummaryOf } from "./runSummary.ts";

type ExecutionAttempt = ExecutionResponse["attempts"][number];

export const runReasonCharsMax = 120;

export const runReasonFullCharsMax = 2_000;

export interface RunReason {
  readonly line: string;
  readonly full: string;
}

function runReasonLeft(attempt: ExecutionAttempt): boolean {
  return (
    attempt.error !== undefined &&
    runSummaryOf(attempt, undefined).summary === "Ended"
  );
}

function runReasonNewest(
  execution: ExecutionResponse,
): ExecutionAttempt | undefined {
  return [...execution.attempts]
    .sort((left, right) => left.number - right.number)
    .at(-1);
}

export function runReasonAttempt(
  execution: ExecutionResponse,
): string | undefined {
  const newest = runReasonNewest(execution);
  return newest !== undefined && runReasonLeft(newest)
    ? newest.attempt
    : undefined;
}

export function runAttemptRefusal(
  attempt: ExecutionAttempt,
): RunReason | undefined {
  return attempt.refusal === undefined || runReasonLeft(attempt)
    ? undefined
    : runReasonOf(attempt.refusal);
}

export function runRefusalOf(
  execution: ExecutionResponse,
): RunReason | undefined {
  const newest = runReasonNewest(execution);
  return newest === undefined ? undefined : runAttemptRefusal(newest);
}

function runReasonCut(text: string, charsMax: number): string {
  const points = Array.from(text);
  return points.length > charsMax
    ? `${points.slice(0, charsMax - 1).join("")}…`
    : text;
}

export function runReasonOf(text: string): RunReason | undefined {
  const full = text.trim();
  const line = full.split(/\r?\n/u)[0]?.trim() ?? "";
  if (line === "") return undefined;
  return {
    line: runReasonCut(line, runReasonCharsMax),
    full: runReasonCut(full, runReasonFullCharsMax),
  };
}
