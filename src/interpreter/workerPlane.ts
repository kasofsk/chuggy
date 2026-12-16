import {
  workerContractCredentialOutcome,
  workerContractCredentialPauses,
  workerContractFeatures,
  workerContractMemoryRoom,
  workerContractRelease,
  workerContractRunContext,
  workerContractRunCredential,
  workerContractRunUsage,
  workerContractRunnerAgentsAdvertised,
  workerContractSessionContext,
  workerContractUnnamed,
  workerContractVersionOf,
  workerContractVersionText,
  type ContractVersionRefusal,
  type WorkerContractVersion,
} from "../contract/workerContract.ts";
import type { SessionBearerSecret } from "./agentSession.ts";
import type {
  AttemptCapabilitySecret,
  FencedAttempt,
  WorkTaskInvocation,
} from "./executionScheduler.ts";
import type {
  AttemptSubmission,
  ReportIngested,
} from "./executionSchedulerReport.ts";
import type { ExecutionTaskKind } from "../contract/executionRequirement.ts";
import type { ResultManifestId } from "./resultManifest.ts";
import type { SessionTaskInvocation } from "./sessionScheduler.ts";
import type {
  SessionTaskIdentity,
  SessionTaskLaunch,
  WorkTaskIdentity,
} from "./workerTask.ts";

export interface WorkerContractRange {
  readonly min: WorkerContractVersion;
  readonly max: WorkerContractVersion;
}

export const workerContractAccepted: WorkerContractRange = {
  min: { major: 1, minor: 0 },
  max: workerContractServed(),
};

export const workerContractRunnerSessions: WorkerContractRange = {
  min: workerContractFeatures.RunnerSessions,
  max: workerContractAccepted.max,
};

export const workerContractLiveStops: WorkerContractRange = {
  min: workerContractFeatures.LiveStops,
  max: workerContractAccepted.max,
};

export const workerContractProjectReads: WorkerContractRange = {
  min: workerContractFeatures.ProjectReads,
  max: workerContractAccepted.max,
};

export const workerContractRunnerReleases: WorkerContractRange = {
  min: workerContractFeatures.RunnerReleases,
  max: workerContractAccepted.max,
};

export const workerContractTicketDispatch: WorkerContractRange = {
  min: workerContractFeatures.TicketDispatch,
  max: workerContractAccepted.max,
};

export const workerContractRunnerProjects: WorkerContractRange = {
  min: workerContractFeatures.RunnerProjects,
  max: workerContractAccepted.max,
};

export const workerContractRunnerJobsWaiting: WorkerContractRange = {
  min: workerContractMemoryRoom,
  max: workerContractAccepted.max,
};

export const workerContractRunnerCredentialOutcomes: WorkerContractRange = {
  min: workerContractCredentialOutcome,
  max: workerContractAccepted.max,
};

export const workerContractRunnerCredentialPauses: WorkerContractRange = {
  min: workerContractCredentialPauses,
  max: workerContractAccepted.max,
};

export const workerContractRunnerAgents: WorkerContractRange = {
  min: workerContractRunnerAgentsAdvertised,
  max: workerContractAccepted.max,
};

export const workerContractChatHost: WorkerContractRange = {
  min: workerContractFeatures.ChatHost,
  max: workerContractAccepted.max,
};

export const workerContractUnscopedChat: WorkerContractRange = {
  min: workerContractFeatures.UnscopedChat,
  max: workerContractAccepted.max,
};

export const workerContractChatThreadsClosed: WorkerContractRange = {
  min: workerContractFeatures.ChatThreadsClosed,
  max: workerContractAccepted.max,
};

export const workerContractChatSessionThreads: WorkerContractRange = {
  min: workerContractFeatures.ChatSessionThreads,
  max: workerContractAccepted.max,
};

export const workerContractRunUsages: WorkerContractRange = {
  min: workerContractRunUsage,
  max: workerContractAccepted.max,
};

export const workerContractRunCredentials: WorkerContractRange = {
  min: workerContractRunCredential,
  max: workerContractAccepted.max,
};

export const workerContractRunContexts: WorkerContractRange = {
  min: workerContractRunContext,
  max: workerContractAccepted.max,
};

export const workerContractSessionContexts: WorkerContractRange = {
  min: workerContractSessionContext,
  max: workerContractAccepted.max,
};

export const workerContractTargetRefs: WorkerContractRange = {
  min: workerContractFeatures.TargetRef,
  max: workerContractAccepted.max,
};

export const workerContractEvaluatedTrees: WorkerContractRange = {
  min: workerContractFeatures.EvaluatedTree,
  max: workerContractAccepted.max,
};

export const workerContractThreadOffer: WorkerContractRange = {
  min: workerContractFeatures.ThreadOffer,
  max: workerContractAccepted.max,
};

export const workerContractCredentialBundlesServed: WorkerContractRange = {
  min: workerContractFeatures.CredentialBundles,
  max: workerContractAccepted.max,
};

function workerContractServed(): WorkerContractVersion {
  const served = workerContractVersionOf(workerContractRelease);
  if (served === undefined)
    throw new Error(`${workerContractRelease} is not a contract release`);
  return served;
}

function workerContractOrdered(
  left: WorkerContractVersion,
  right: WorkerContractVersion,
): boolean {
  return (
    left.major < right.major ||
    (left.major === right.major && left.minor <= right.minor)
  );
}

export function contractVersionAccepted(
  range: WorkerContractRange,
  offered: string | undefined,
): boolean {
  const version =
    offered === undefined
      ? workerContractUnnamed
      : workerContractVersionOf(offered);
  return (
    version !== undefined &&
    workerContractOrdered(range.min, version) &&
    workerContractOrdered(version, range.max)
  );
}

export function contractVersionRefusal(
  range: WorkerContractRange,
): ContractVersionRefusal {
  return {
    action: "stop",
    reason: "UnsupportedContractVersion",
    accepted: {
      min: workerContractVersionText(range.min),
      max: workerContractVersionText(range.max),
    },
  };
}

export interface WorkerInputReference {
  readonly ordinal: number;
  readonly kind: string;
  readonly reference: string;
  readonly digest?: string;
}

export interface WorkerAttemptAuthority extends FencedAttempt {
  readonly live: boolean;
  readonly taskKind: ExecutionTaskKind;
  readonly manifest: ResultManifestId;
  readonly inputBundle: string;
  readonly inputBundleDigest: string;
  readonly inputs: readonly WorkerInputReference[];
}

export interface WorkerTaskRead {
  readonly live: boolean;
  readonly identity: WorkTaskIdentity;
  readonly invocation?: WorkTaskInvocation;
  readonly inputs: readonly WorkerInputReference[];
}

export interface SessionTaskRead {
  readonly live: boolean;
  readonly identity: SessionTaskIdentity;
  readonly invocation?: SessionTaskInvocation;
  readonly launch?: SessionTaskLaunch;
}

export type WorkerTaskWorkload = (
  | { readonly taskKind: "Work" }
  | { readonly taskKind: "Evaluation"; readonly evaluator: number }
) & {
  readonly workload?: string;
  readonly personal: boolean;
  readonly overridden: boolean;
};

export interface WorkerTaskPort {
  work(secret: AttemptCapabilitySecret): Promise<WorkerTaskRead | undefined>;
  workload(
    secret: AttemptCapabilitySecret,
  ): Promise<WorkerTaskWorkload | undefined>;
  session(secret: SessionBearerSecret): Promise<SessionTaskRead | undefined>;
}

export interface WorkerPlaneAuthority {
  authenticate(
    secret: AttemptCapabilitySecret,
  ): Promise<WorkerAttemptAuthority | undefined>;
}

export interface WorkerAttemptHeartbeatPort {
  heartbeat(
    secret: AttemptCapabilitySecret,
    generation: number,
    leaseSecs: number,
  ): Promise<boolean>;
}

export type WorkerArtifactStored =
  | { readonly stored: "Stored" }
  | {
      readonly stored: "Refused";
      readonly reason: "InvalidPath" | "QuotaExceeded";
    }
  | { readonly stored: "Conflict" }
  | { readonly stored: "Unavailable"; readonly retryAfterSeconds: number };

export interface WorkerArtifactUploadPort {
  store(input: {
    readonly authority: WorkerAttemptAuthority;
    readonly path: string;
    readonly content: Uint8Array;
  }): Promise<WorkerArtifactStored>;
}

export type WorkerArtifactReserved =
  | { readonly reserved: "Reserved" }
  | { readonly reserved: "Conflict" | "Fenced" | "QuotaExceeded" };

export interface WorkerArtifactReservationPort {
  reserve(input: {
    readonly secret: AttemptCapabilitySecret;
    readonly path: string;
    readonly digest: string;
    readonly bytes: number;
  }): Promise<WorkerArtifactReserved>;
}

export interface WorkerReportPort {
  report(
    secret: AttemptCapabilitySecret,
    submission: AttemptSubmission,
  ): Promise<ReportIngested>;
}
