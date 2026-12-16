import type { ApiFailure } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";

export interface FailureWords {
  readonly word: Copy;
  readonly detail?: CopyOrData;
}

export function failureWords(result: ApiFailure): FailureWords {
  switch (result.outcome) {
    case "Unauthenticated":
      return { word: { id: "failure-signed-out" } };
    case "Absent":
      return { word: { id: "failure-not-found" } };
    case "Conflict":
    case "Rejected":
      return { word: { id: "failure-refused" }, detail: result.code };
    case "Retryable":
      return { word: { id: "failure-busy" }, detail: result.code };
    case "Fault":
      return { word: { id: "failure-server-error" }, detail: result.code };
    case "Unreachable":
      return { word: { id: "failure-no-connection" }, detail: result.reason };
    case "Unreadable":
      return { word: { id: "failure-unreadable" }, detail: result.reason };
  }
}

export function failureOfThrown(thrown: unknown): ApiFailure {
  return {
    outcome: "Unreadable",
    reason:
      thrown instanceof Error ? thrown.message : { id: "failure-read-failed" },
  };
}

export function readFailedLead(
  subject: CopyOrData | undefined,
  failure: ApiFailure,
): readonly CopyOrData[] {
  return [
    ...(subject === undefined ? [] : [subject]),
    ...(failure.outcome === "Absent"
      ? []
      : [{ id: "failure-not-read" } as const]),
  ];
}

export function readFailedLine(
  subject: CopyOrData | undefined,
  failure: ApiFailure,
): Copy {
  return readFailedLead(subject, failure).reduceRight<Copy>(
    (rest, lead) => ({ id: "failure-joined", args: { lead, rest } }),
    failureWords(failure).word,
  );
}
