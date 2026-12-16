import {
  recordScheduler,
  type AttemptEvidence,
  type ExecutionOutcome,
  type ExecutionSchedulerStore,
  type FencedAttempt,
  type SchedulerTelemetry,
} from "./executionScheduler.ts";
import type { OperationId } from "./operationInbox.ts";
import {
  acceptResultManifest,
  type ArtifactFailure,
  type ArtifactSite,
  type ArtifactVerificationPort,
  type ManifestDigestFunction,
  type ManifestRejection,
  type ResultManifest,
  type ResultManifestId,
} from "./resultManifest.ts";

export interface ExecutionReportService {
  readonly store: Pick<ExecutionSchedulerStore, "attemptEnded" | "terminalize">;
  readonly artifacts: ArtifactVerificationPort;
  readonly digestOf: ManifestDigestFunction;
  readonly metrics: SchedulerTelemetry;
}

export interface AttemptSubmission extends FencedAttempt {
  readonly manifest: ResultManifestId;
  readonly text: string;
  readonly treeHeld?: boolean;
}

export type ReportIngested =
  | {
      readonly ingested: "Terminalized";
      readonly outcome: ExecutionOutcome;
      readonly operation: OperationId;
    }
  | {
      readonly ingested: "Absorbed";
      readonly outcome: ExecutionOutcome;
      readonly operation: OperationId;
    }
  | { readonly ingested: "Fenced" }
  | { readonly ingested: "Stale" }
  | { readonly ingested: "NotAdmitted" }
  | { readonly ingested: "Conflicting"; readonly incident: string }
  | {
      readonly ingested: "Malformed";
      readonly code: ManifestRejection;
      readonly at?: ArtifactSite;
    }
  | {
      readonly ingested: "Unconfirmed";
      readonly failure: ArtifactFailure;
      readonly at: ArtifactSite;
    }
  | { readonly ingested: "Unavailable"; readonly retryAfterSeconds: number };

function submissionAttempt(submission: AttemptSubmission): FencedAttempt {
  return {
    partition: submission.partition,
    execution: submission.execution,
    attempt: submission.attempt,
    generation: submission.generation,
  };
}

async function reportLost(
  service: ExecutionReportService,
  submission: AttemptSubmission,
  evidence: AttemptEvidence,
): Promise<boolean> {
  const ended = await service.store.attemptEnded(
    submissionAttempt(submission),
    "Lost",
    evidence,
  );
  recordScheduler(service.metrics, (metrics) => {
    metrics.attemptEnded("Lost", evidence);
  });
  return ended;
}

async function confirmedManifest(
  service: ExecutionReportService,
  submission: AttemptSubmission,
): Promise<ResultManifest | ReportIngested> {
  const accepted = acceptResultManifest(
    {
      partition: submission.partition,
      execution: submission.execution,
      attempt: submission.attempt,
    },
    submission.manifest,
    submission.text,
    service.digestOf,
  );
  recordScheduler(service.metrics, (metrics) => {
    metrics.manifest(accepted.accepted);
  });
  if (accepted.accepted === "Rejected") {
    if (!(await reportLost(service, submission, "ManifestInvalid")))
      return { ingested: "Fenced" };
    return accepted.at === undefined
      ? { ingested: "Malformed", code: accepted.code }
      : { ingested: "Malformed", code: accepted.code, at: accepted.at };
  }
  const confirmed = await service.artifacts.verifyManifest(accepted.manifest);
  switch (confirmed.verified) {
    case "Unavailable":
      return {
        ingested: "Unavailable",
        retryAfterSeconds: confirmed.retryAfterSeconds,
      };
    case "Rejected":
      if (!(await reportLost(service, submission, "ManifestInvalid")))
        return { ingested: "Fenced" };
      return {
        ingested: "Unconfirmed",
        failure: confirmed.failure,
        at: confirmed.at,
      };
    case "Verified":
      return accepted.manifest;
  }
}

export async function executionSchedulerIngest(
  service: ExecutionReportService,
  submission: AttemptSubmission,
): Promise<ReportIngested> {
  const confirmed = await confirmedManifest(service, submission);
  if ("ingested" in confirmed) return confirmed;
  const settled = await service.store.terminalize({
    ...submissionAttempt(submission),
    manifest: confirmed,
    ...(submission.treeHeld === undefined
      ? {}
      : { treeHeld: submission.treeHeld }),
  });
  recordScheduler(service.metrics, (metrics) => {
    metrics.terminalization(settled.terminalized);
  });
  switch (settled.terminalized) {
    case "Terminalized":
      return {
        ingested: "Terminalized",
        outcome: settled.outcome,
        operation: settled.operation,
      };
    case "AlreadyTerminal":
      return {
        ingested: "Absorbed",
        outcome: settled.outcome,
        operation: settled.operation,
      };
    case "Fenced":
      return { ingested: "Fenced" };
    case "Cancelled":
      return { ingested: "Stale" };
    case "NotAdmitted":
      return { ingested: "NotAdmitted" };
    case "Conflicting":
      recordScheduler(service.metrics, (metrics) => {
        metrics.incident("ConflictingResult");
      });
      return { ingested: "Conflicting", incident: settled.incident };
  }
}
