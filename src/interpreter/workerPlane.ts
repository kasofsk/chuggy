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

/** A range of worker contract versions, both ends served. */
export interface WorkerContractRange {
  readonly min: WorkerContractVersion;
  readonly max: WorkerContractVersion;
}

/** The versions the job and session planes serve, from the first: a harness naming no release speaks it. */
export const workerContractAccepted: WorkerContractRange = {
  min: { major: 1, minor: 0 },
  max: workerContractServed(),
};

/** The versions in which a runner launches sessions, which is where a pool-held task names what it is launched with. */
export const workerContractRunnerSessions: WorkerContractRange = {
  min: workerContractFeatures.RunnerSessions,
  max: workerContractAccepted.max,
};

/** The versions in which a live post of a turn its member stopped is answered with that turn, which a runner of an earlier one has no reading of. */
export const workerContractLiveStops: WorkerContractRange = {
  min: workerContractFeatures.LiveStops,
  max: workerContractAccepted.max,
};

/** The versions in which an attempt may name the repository it asks a credential for, which a pod of an earlier one never does. */
export const workerContractProjectReads: WorkerContractRange = {
  min: workerContractFeatures.ProjectReads,
  max: workerContractAccepted.max,
};

/** The versions in which a poll's answer may name the release pinned for its runner, a field a pool of an earlier one refuses its whole answer over. */
export const workerContractRunnerReleases: WorkerContractRange = {
  min: workerContractFeatures.RunnerReleases,
  max: workerContractAccepted.max,
};

/** The versions in which a session's facts may name `TicketDispatch`, a capability a pod of an earlier one refuses its whole answer over. */
export const workerContractTicketDispatch: WorkerContractRange = {
  min: workerContractFeatures.TicketDispatch,
  max: workerContractAccepted.max,
};

/** The versions in which a personal runner's job assignment may name its project, a field a pool of an earlier one refuses its whole answer over. */
export const workerContractRunnerProjects: WorkerContractRange = {
  min: workerContractFeatures.RunnerProjects,
  max: workerContractAccepted.max,
};

/** The versions in which a poll's answer may say whether a job its runner fits is waiting, a field a pool of an earlier one refuses its whole answer over. */
export const workerContractRunnerJobsWaiting: WorkerContractRange = {
  min: workerContractMemoryRoom,
  max: workerContractAccepted.max,
};

/** The versions in which a personal runner's poll may be answered with how a credential stopped each job the answer stops, a field a pool of an earlier one refuses its whole answer over. */
export const workerContractRunnerCredentialOutcomes: WorkerContractRange = {
  min: workerContractCredentialOutcome,
  max: workerContractAccepted.max,
};

/** The versions in which a personal runner's or a chat host's poll may name the credentials it would run each agent's work on, and be answered with those of them that are paused, a field an earlier one refuses its whole answer over. */
export const workerContractRunnerCredentialPauses: WorkerContractRange = {
  min: workerContractCredentialPauses,
  max: workerContractAccepted.max,
};

/** The versions in which a personal runner's poll advertises exactly the agents it takes now, so its claim takes a job only of an agent it names or of none. */
export const workerContractRunnerAgents: WorkerContractRange = {
  min: workerContractRunnerAgentsAdvertised,
  max: workerContractAccepted.max,
};

/** The versions a member's chat host polls in, which is where a poll may name its sessions' idle bound and an answer names the image its sessions run in; a host of an earlier one is refused every pool plane route. */
export const workerContractChatHost: WorkerContractRange = {
  min: workerContractFeatures.ChatHost,
  max: workerContractAccepted.max,
};

/** The versions in which a chat host runs its member's own sessions, which name `MemberRead`, a capability a host of an earlier one refuses its whole answer over. */
export const workerContractUnscopedChat: WorkerContractRange = {
  min: workerContractFeatures.UnscopedChat,
  max: workerContractAccepted.max,
};

/** The versions in which a chat host's poll may be answered the threads it last ran that have since closed, a field a host of an earlier one refuses its whole answer over. */
export const workerContractChatThreadsClosed: WorkerContractRange = {
  min: workerContractFeatures.ChatThreadsClosed,
  max: workerContractAccepted.max,
};

/** The versions in which a chat host may be handed a session naming the thread it is an attempt of, a field a host of an earlier one refuses its whole answer over. */
export const workerContractChatSessionThreads: WorkerContractRange = {
  min: workerContractFeatures.ChatSessionThreads,
  max: workerContractAccepted.max,
};

/** The versions in which a run's totals may carry its account's usage and its end the limit that stopped it, fields a plane of an earlier one refuses the whole body over. */
export const workerContractRunUsages: WorkerContractRange = {
  min: workerContractRunUsage,
  max: workerContractAccepted.max,
};

/** The versions in which a run's usage and its limit may name the credential they were read of, a field a plane of an earlier one refuses the whole body over. */
export const workerContractRunCredentials: WorkerContractRange = {
  min: workerContractRunCredential,
  max: workerContractAccepted.max,
};

/** The versions in which a run may offer its context readings and a turn the subagent call it was made under, a route and a field a plane of an earlier one does not take. */
export const workerContractRunContexts: WorkerContractRange = {
  min: workerContractRunContext,
  max: workerContractAccepted.max,
};

/** The versions in which a turn's answer may carry the readings of its session's context window, a field a plane of an earlier one refuses the whole answer over. */
export const workerContractSessionContexts: WorkerContractRange = {
  min: workerContractSessionContext,
  max: workerContractAccepted.max,
};

/** The versions in which a work task may name the ref its finalization lands on, a field a pod of an earlier one refuses its whole answer over. */
export const workerContractTargetRefs: WorkerContractRange = {
  min: workerContractFeatures.TargetRef,
  max: workerContractAccepted.max,
};

/** The versions in which a result manifest may name the tree an evaluation checked out, a field a plane of an earlier one refuses the whole manifest over. */
export const workerContractEvaluatedTrees: WorkerContractRange = {
  min: workerContractFeatures.EvaluatedTree,
  max: workerContractAccepted.max,
};

/** The versions in which a session's facts may name `ThreadOffer` and its mailbox hand over an `OfferReply`, members a pod of an earlier one refuses its whole answer over. */
export const workerContractThreadOffer: WorkerContractRange = {
  min: workerContractFeatures.ThreadOffer,
  max: workerContractAccepted.max,
};

/** The versions in which held credentials may be answered as bundles, a member a pod of an earlier one refuses its whole answer over. */
export const workerContractCredentialBundlesServed: WorkerContractRange = {
  min: workerContractFeatures.CredentialBundles,
  max: workerContractAccepted.max,
};

/** The version this plane was built with, read off its release. */
function workerContractServed(): WorkerContractVersion {
  const served = workerContractVersionOf(workerContractRelease);
  if (served === undefined)
    throw new Error(`${workerContractRelease} is not a contract release`);
  return served;
}

/** Whether `left` is no later a version than `right`. */
function workerContractOrdered(
  left: WorkerContractVersion,
  right: WorkerContractVersion,
): boolean {
  return (
    left.major < right.major ||
    (left.major === right.major && left.minor <= right.minor)
  );
}

/** Whether a request naming `offered`, or naming no release, speaks a version in `range`. */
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

/** What a request speaking a version outside `range` is answered with. */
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

/** The bounded metadata of one immutable reference pinned by an attempt's input bundle. */
export interface WorkerInputReference {
  readonly ordinal: number;
  readonly kind: string;
  readonly reference: string;
  readonly digest?: string;
}

/** Authority recovered only from a live attempt's bearer. */
export interface WorkerAttemptAuthority extends FencedAttempt {
  readonly live: boolean;
  /** What the scheduler recorded this attempt as doing, which no pod may claim for itself. */
  readonly taskKind: ExecutionTaskKind;
  readonly manifest: ResultManifestId;
  readonly inputBundle: string;
  readonly inputBundleDigest: string;
  readonly inputs: readonly WorkerInputReference[];
}

/** What an attempt's bearer finds of its task, the invocation absent until the scheduler records one. */
export interface WorkerTaskRead {
  readonly live: boolean;
  readonly identity: WorkTaskIdentity;
  readonly invocation?: WorkTaskInvocation;
  /** The references its input bundle pins, as its authority read finds them. */
  readonly inputs: readonly WorkerInputReference[];
}

/** What a session attempt's bearer finds of its task, the invocation absent where the attempt opened before one was recorded and the launch present only where a pool holds it. */
export interface SessionTaskRead {
  readonly live: boolean;
  readonly identity: SessionTaskIdentity;
  readonly invocation?: SessionTaskInvocation;
  readonly launch?: SessionTaskLaunch;
}

/**
 * Which task of its ticket an attempt runs, the name of the workload it runs,
 * present only where that is one workload of a catalog, whether a member's
 * personal runner claimed it, and whether its ticket holds overrides.
 */
export type WorkerTaskWorkload = (
  | { readonly taskKind: "Work" }
  | { readonly taskKind: "Evaluation"; readonly evaluator: number }
) & {
  readonly workload?: string;
  readonly personal: boolean;
  readonly overridden: boolean;
};

/** The task either kind of bearer fetches, each read through its own bearer's digest. */
export interface WorkerTaskPort {
  work(secret: AttemptCapabilitySecret): Promise<WorkerTaskRead | undefined>;
  /** Found for the attempts `work` finds, from the revision the attempt pins. */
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
