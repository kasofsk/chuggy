import type {
  AgentSession,
  SessionAttemptId,
  SessionBearerId,
  SessionBearerSecret,
  SessionCapability,
  SessionId,
  SessionKind,
  SessionTurnFailure,
} from "./agentSession.ts";
import type { SessionContainerEnd } from "../contract/rosters.ts";
import type { SessionTaskDocument } from "../contract/workerTask.ts";
import type {
  AttemptPlacementOutcome,
  ExecutionProfile,
} from "./executionScheduler.ts";
import type { RepositoryBinding, RepositoryId } from "./finalizer.ts";
import type { Partition, RecoveryEpoch } from "./projectStore.ts";
import type { PlacementId } from "./schedulerIdentity.ts";
import type { PolicyAuthorityGrant } from "./taskAuthority.ts";

export interface FencedSessionAttempt {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly attempt: SessionAttemptId;
  readonly generation: number;
}

export interface SessionBearer {
  readonly id: SessionBearerId;
  readonly secret: SessionBearerSecret;
}

export interface SessionPlacement extends FencedSessionAttempt {
  readonly kind: SessionKind;
  readonly capabilities: readonly SessionCapability[];
  readonly credentialSlot: string;
  readonly agentReference?: string;
  readonly profile: ExecutionProfile;
  readonly image: string;
  readonly authority: PolicyAuthorityGrant;
  readonly bearer: SessionBearer;
  readonly repository?: RepositoryId;
}

export type SessionPlacementOutcome = AttemptPlacementOutcome;

export type SessionPodObserved =
  | { readonly observed: "Ended"; readonly phase: SessionContainerEnd }
  | { readonly observed: "Unended" };

export interface SessionPlacementPort {
  place(placement: SessionPlacement): Promise<SessionPlacementOutcome>;

  cancel(
    attempt: FencedSessionAttempt,
  ): Promise<
    { readonly cancelled: "Accepted" } | { readonly cancelled: "Unavailable" }
  >;

  observe(attempt: FencedSessionAttempt): Promise<SessionPodObserved>;
}

export type RepositoryMirrors = Readonly<Record<string, RepositoryId>>;

export interface SessionPolicy {
  readonly profile: ExecutionProfile;
  readonly image: string;
  readonly grant: PolicyAuthorityGrant;
  readonly mirrors: RepositoryMirrors;
}

export function sessionRepositoryRead(
  mirrors: RepositoryMirrors,
  bound: RepositoryId,
): RepositoryId {
  return Object.hasOwn(mirrors, bound) ? (mirrors[bound] ?? bound) : bound;
}

export function sessionRepositoryPlaced(
  binding: RepositoryBinding | undefined,
  capabilities: readonly SessionCapability[],
  mirrors: RepositoryMirrors,
): RepositoryId | undefined {
  return binding === undefined || !capabilities.includes("RepositoryRead")
    ? undefined
    : sessionRepositoryRead(mirrors, binding.repository);
}

export const allSessionAttemptEvidences = [
  "PolicyDenied",
  "PolicyUnavailable",
  "PlacementDenied",
  "PlacementUnavailable",
  "Evicted",
  "Vanished",
  "LeaseExpired",
  "Fenced",
  "SessionIdle",
  "SessionClosed",
  "TurnFailed",
  "StoreRefused",
  "AgentRateLimited",
] as const;
export type SessionAttemptEvidence =
  (typeof allSessionAttemptEvidences)[number];

export interface SessionPodEnding {
  readonly turnFailure: SessionTurnFailure | undefined;
  readonly sessionClosed: boolean;
}

export function sessionPodEvidence(
  phase: SessionContainerEnd,
  ending: SessionPodEnding,
): SessionAttemptEvidence {
  if (ending.sessionClosed) return "SessionClosed";
  if (ending.turnFailure === "StoreRefused") return "StoreRefused";
  if (ending.turnFailure !== undefined || phase === "Failed")
    return "TurnFailed";
  return "SessionIdle";
}

export type SessionTaskInvocation = Pick<
  SessionTaskDocument,
  "capabilities" | "agentReference" | "authority" | "repository"
>;

export interface SessionAttemptOpening {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly epoch: RecoveryEpoch;
  readonly attempt: SessionAttemptId;
  readonly bearer: SessionBearerId;
  readonly bearerSecretDigest: string;
  readonly leaseSecs: number;
  readonly placementBackoffSecs: number;
  readonly attemptsPerAccountMax: number;
  readonly clusterAttemptsMax: number;
  readonly invocation: SessionTaskInvocation;
}

export type SessionAttemptOpened =
  | { readonly opened: "Opened"; readonly attempt: FencedSessionAttempt }
  | { readonly opened: "NotLaunchable" }
  | { readonly opened: "BackingOff" }
  | { readonly opened: "AccountAtMaximum" }
  | { readonly opened: "ClusterFull" };

export interface SessionSchedulerStore {
  awaitingPlacement(
    epoch: RecoveryEpoch,
    sessionsMax: number,
  ): Promise<readonly AgentSession[]>;

  openAttempt(opening: SessionAttemptOpening): Promise<SessionAttemptOpened>;

  attemptPlaced(
    attempt: FencedSessionAttempt,
    placement: PlacementId,
  ): Promise<boolean>;

  attemptEnded(
    attempt: FencedSessionAttempt,
    evidence: SessionAttemptEvidence,
  ): Promise<boolean>;

  attemptsAwaitingObservation(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<readonly FencedSessionAttempt[]>;

  attemptTurnFailure(attempt: FencedSessionAttempt): Promise<SessionPodEnding>;

  reapLapsedAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<number>;

  reapIdleAttempts(
    epoch: RecoveryEpoch,
    idleSecsMax: number,
    attemptsMax: number,
  ): Promise<number>;

  withdrawUnservedPoolTurns(
    epoch: RecoveryEpoch,
    dwellSecs: number,
    turnsMax: number,
  ): Promise<number>;

  fenceOldEpochAttempts(
    epoch: RecoveryEpoch,
    attemptsMax: number,
  ): Promise<number>;

  attemptsAwaitingCleanup(
    attemptsMax: number,
  ): Promise<readonly FencedSessionAttempt[]>;

  attemptCleanupCompleted(attempt: FencedSessionAttempt): Promise<boolean>;
}

export interface SessionSchedulerConfig {
  readonly attemptLeaseSecs: number;
  readonly attemptsPerPassMax: number;
  readonly placementsPerPassMax: number;
  readonly placementBackoffSecs: number;
  readonly idleSecsMax: number;
  readonly attemptsPerAccountMax: number;
  readonly clusterAttemptsMax: number;
}

export const sessionSchedulerDefaults: SessionSchedulerConfig = {
  attemptLeaseSecs: 300,
  attemptsPerPassMax: 64,
  placementsPerPassMax: 16,
  placementBackoffSecs: 15,
  idleSecsMax: 300,
  attemptsPerAccountMax: 2,
  clusterAttemptsMax: 16,
};

const sessionSchedulerBounds = Object.keys(
  sessionSchedulerDefaults,
) as readonly (keyof SessionSchedulerConfig)[];

export function checkedSessionSchedulerConfig(
  config: SessionSchedulerConfig,
): SessionSchedulerConfig {
  for (const name of sessionSchedulerBounds) {
    const value: number = config[name];
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new RangeError(
        `session scheduler configuration: ${name} must be a positive safe integer`,
      );
    }
  }
  if (config.attemptsPerAccountMax > config.clusterAttemptsMax) {
    throw new RangeError(
      "session scheduler configuration: attemptsPerAccountMax is above clusterAttemptsMax, so the per-account ceiling never binds",
    );
  }
  return config;
}
