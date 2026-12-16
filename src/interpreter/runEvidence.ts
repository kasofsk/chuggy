import { assertNever } from "../domain/assertNever.ts";
import type { AttemptLoss, AttemptState } from "./executionScheduler.ts";
import type { AttemptCapabilitySecret } from "./executionScheduler.ts";
import type { Partition } from "./projectStore.ts";
import type { PublicInstant } from "./publicResource.ts";
import {
  asArtifactPath,
  type ArtifactDigest,
  type ArtifactPath,
} from "./resultManifest.ts";
import type { AttemptId, ExecutionId } from "./schedulerIdentity.ts";
import {
  runContextPageReadingsMax,
  runContextReadingsMax,
  runTranscriptBatchesMax,
  runTurnSeriesMax,
} from "../contract/http.ts";
import { runTurnsPageLimitMax } from "../contract/runTurns.ts";
import type { WorkerHeldCredentialAbsent } from "../contract/workerPlane.ts";
import type { RunContextOffered } from "../contract/responses.ts";
import type { RunCostBasis, RunUsageWindow } from "../contract/rosters.ts";

export function runConfigurationPath(): ArtifactPath {
  return asArtifactPath(".chuggy/run/configuration.json");
}

export function runTranscriptBatchPath(batch: number): ArtifactPath {
  if (
    !Number.isSafeInteger(batch) ||
    batch < 1 ||
    batch > runTranscriptBatchesMax
  )
    throw new RangeError("a transcript batch is outside the run's bound");
  return asArtifactPath(`.chuggy/run/transcript/${String(batch)}.jsonl`);
}

export function runIsComplete(state: AttemptState): boolean {
  return state !== "Placing" && state !== "Running";
}

export interface RunTokens {
  readonly tokensInput: number;
  readonly tokensOutput: number;
  readonly tokensCacheCreation: number;
  readonly tokensCacheRead: number;
}

export interface RunModelUsage extends RunTokens {
  readonly model: string;
  readonly costUsdMicros: number;
}

export interface RunTotals extends RunTokens {
  readonly turns: number;
  readonly durationMs: number;
  readonly durationApiMs: number;
  readonly costUsdMicros: number;
  readonly costBasis: RunCostBasis;
  readonly models: readonly RunModelUsage[];
  readonly permissionDenials: number;
  readonly resultSubtype?: string;
  readonly stopReason?: string;
  readonly credential?: string;
}

export interface RunUsageReading {
  readonly utilization: number;
  readonly resetsAt: number;
  readonly observedAt: number;
}

export type RunUsage = Readonly<
  Partial<Record<RunUsageWindow, RunUsageReading>>
>;

export interface RunLimit {
  readonly window?: RunUsageWindow;
  readonly resetsAt?: number;
  readonly credential?: string;
}

export interface RunTurnRecord extends RunTokens {
  readonly ordinal: number;
  readonly model: string;
  readonly parentToolUseId?: string;
}

export interface RunTurnResource extends RunTurnRecord {
  readonly recordedAt: PublicInstant;
}

export type RunContextRecord = RunContextOffered;

export type RunContextResource = RunContextRecord & {
  readonly recordedAt: PublicInstant;
};

export interface RunConfigurationRef {
  readonly digest: ArtifactDigest;
  readonly bytes: number;
  readonly recordedAt: PublicInstant;
}

export interface RunTranscriptRef {
  readonly batches: number;
  readonly bytes: number;
  readonly highWaterBatch: number;
  readonly observedAt: PublicInstant;
}

export interface ExecutionRunResource {
  readonly startedAt: PublicInstant;
  readonly configuration?: RunConfigurationRef;
  readonly transcript?: RunTranscriptRef;
  readonly turnsRecorded: number;
  readonly readingsRecorded?: number;
  readonly totals?: RunTotals;
}

export const allRunEvidenceStored = [
  "Stored",
  "AlreadyStored",
  "OutOfOrder",
  "Conflict",
  "QuotaExceeded",
  "Fenced",
] as const;
export type RunEvidenceStored = (typeof allRunEvidenceStored)[number];

export type RunTurnsRecorded =
  | { readonly recorded: "Recorded"; readonly turnsRecorded: number }
  | { readonly recorded: "Conflict" | "Fenced" };

export interface RunEvidenceWrite {
  readonly secret: AttemptCapabilitySecret;
  readonly generation: number;
}

export interface WorkerRunConfigurationPort {
  record(
    input: RunEvidenceWrite & {
      readonly digest: ArtifactDigest;
      readonly bytes: number;
    },
  ): Promise<RunEvidenceStored>;
}

export interface WorkerRunTranscriptPort {
  record(
    input: RunEvidenceWrite & {
      readonly batch: number;
      readonly digest: ArtifactDigest;
      readonly bytes: number;
      readonly events: number;
    },
  ): Promise<RunEvidenceStored>;
}

export interface WorkerRunTurnsPort {
  record(
    input: RunEvidenceWrite & { readonly turns: readonly RunTurnRecord[] },
  ): Promise<RunTurnsRecorded>;
}

export type RunContextStored = Exclude<RunEvidenceStored, "QuotaExceeded">;

export interface WorkerRunContextPort {
  record(
    input: RunEvidenceWrite & {
      readonly readings: readonly RunContextRecord[];
    },
  ): Promise<RunContextStored>;
}

export interface WorkerRunTotalPort {
  record(
    input: RunEvidenceWrite & {
      readonly totals: RunTotals;
      readonly usage?: RunUsage;
    },
  ): Promise<RunEvidenceStored>;
}

export interface RunCredentialAbsence {
  readonly credential: string;
  readonly reason: WorkerHeldCredentialAbsent["reason"];
}

export interface WorkerRunEndedPort {
  end(
    input: RunEvidenceWrite & {
      readonly evidence: RunEndedEvidence;
      readonly limit?: RunLimit;
      readonly absent?: RunCredentialAbsence;
    },
  ): Promise<boolean>;
}

export const runStepEvidences = [
  "RunCloneFailed",
  "RunSetupFailed",
  "RunCommitFailed",
  "RunPushFailed",
  "RunTimedOut",
  "RunDiskLow",
  "RunCredentialAbsent",
] as const;
export type RunStepEvidence = (typeof runStepEvidences)[number];

export const runEndedEvidences = [
  "RunFailed",
  "RunRateLimited",
  "RunCreditsExhausted",
  "RunTurnsExhausted",
  "RunUploadRefused",
  ...runStepEvidences,
] as const;
export type RunEndedEvidence = (typeof runEndedEvidences)[number];

export function runEndedLoss(evidence: RunEndedEvidence): AttemptLoss {
  switch (evidence) {
    case "RunRateLimited":
      return "Withdrawn";
    case "RunFailed":
    case "RunCreditsExhausted":
    case "RunTurnsExhausted":
    case "RunUploadRefused":
    case "RunCloneFailed":
    case "RunSetupFailed":
    case "RunCommitFailed":
    case "RunPushFailed":
    case "RunTimedOut":
    case "RunDiskLow":
    case "RunCredentialAbsent":
      return "Lost";
    default:
      return assertNever(evidence);
  }
}

export interface RunTurnsQuery {
  readonly after?: number;
  readonly limit: number;
}

export interface RunTurnsPage {
  readonly turns: readonly RunTurnResource[];
  readonly nextAfter?: number;
}

export interface RunContextQuery {
  readonly after?: number;
  readonly limit: number;
}

export interface RunContextPage {
  readonly readings: readonly RunContextResource[];
  readonly nextAfter?: number;
}

interface RunTranscriptBatchAt {
  readonly batch: number;
  readonly recordedAt: PublicInstant;
  readonly bytes: number;
}

export type RunTranscriptBatch =
  | (RunTranscriptBatchAt & {
      readonly read: "Content";
      readonly content: string;
    })
  | (RunTranscriptBatchAt & { readonly read: "Missing" | "Corrupt" });

export interface RunTranscriptPage {
  readonly batches: readonly RunTranscriptBatch[];
  readonly observedAt: PublicInstant;
  readonly complete: boolean;
  readonly nextAfter?: number;
}

export type RunTranscriptRead =
  | { readonly read: "Page"; readonly page: RunTranscriptPage }
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Corrupt" };

export type RunConfigurationRead =
  | {
      readonly read: "Content";
      readonly digest: ArtifactDigest;
      readonly bytes: number;
      readonly content: string;
    }
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Corrupt" };

export interface RunEvidenceObject {
  readonly partition: Partition;
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly path: ArtifactPath;
  readonly digest: ArtifactDigest;
  readonly bytes: number;
}

export type RunEvidenceContentRead =
  | { readonly read: "Content"; readonly content: string }
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Corrupt" };

export interface RunEvidenceContentPort {
  readEvidence(object: RunEvidenceObject): Promise<RunEvidenceContentRead>;
}

export interface RunEvidenceReadStore {
  turns(
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
    query: RunTurnsQuery,
  ): Promise<RunTurnsPage | undefined>;
  context(
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
    query: RunContextQuery,
  ): Promise<RunContextPage | undefined>;
  transcript(
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
    after: number,
  ): Promise<RunTranscriptStored | undefined>;
  configuration(
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
  ): Promise<RunConfigurationStored | undefined>;
  error(
    partition: Partition,
    execution: ExecutionId,
    attempt: AttemptId,
  ): Promise<RunEvidenceObject | undefined>;
}

export interface RunTranscriptStored {
  readonly objects: readonly (RunEvidenceObject & {
    readonly batch: number;
    readonly recordedAt: PublicInstant;
  })[];
  readonly observedAt: PublicInstant;
  readonly complete: boolean;
  readonly nextAfter?: number;
}

export interface RunConfigurationStored {
  readonly object: RunEvidenceObject;
}

export function checkedRunTurnsQuery(query: RunTurnsQuery): RunTurnsQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > runTurnsPageLimitMax
  )
    throw new RangeError("a turn page limit is outside the wire's bound");
  if (
    query.after !== undefined &&
    (!Number.isSafeInteger(query.after) ||
      query.after < 0 ||
      query.after > runTurnSeriesMax)
  )
    throw new RangeError("a turn cursor is outside the series bound");
  return query;
}

export function checkedRunContextQuery(
  query: RunContextQuery,
): RunContextQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > runContextPageReadingsMax
  )
    throw new RangeError("a context page limit is outside the wire's bound");
  if (
    query.after !== undefined &&
    (!Number.isSafeInteger(query.after) ||
      query.after < 0 ||
      query.after > runContextReadingsMax)
  )
    throw new RangeError("a context cursor is outside the run's bound");
  return query;
}

export function checkedRunTranscriptAfter(after: number): number {
  if (
    !Number.isSafeInteger(after) ||
    after < 0 ||
    after > runTranscriptBatchesMax
  )
    throw new RangeError("a transcript cursor is outside the run's bound");
  return after;
}
