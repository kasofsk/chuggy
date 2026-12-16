import type { AgentSession, SessionAttemptId } from "./agentSession.ts";
import type { RecoveryEpoch } from "./projectStore.ts";
import type { ProjectRepositoryBindingRead } from "./repositoryConfiguration.ts";
import {
  checkedSessionSchedulerConfig,
  sessionPodEvidence,
  sessionRepositoryPlaced,
  type FencedSessionAttempt,
  type SessionBearer,
  type SessionPlacementPort,
  type SessionPolicy,
  type SessionSchedulerConfig,
  type SessionSchedulerStore,
} from "./sessionScheduler.ts";
import { sessionPoolTurnDwellSecs } from "./sessionPlacement.ts";
import { sessionTaskInvocation } from "./workerTask.ts";

export interface SessionAttemptMinted {
  readonly attempt: SessionAttemptId;
  readonly bearer: SessionBearer;
  readonly bearerSecretDigest: string;
}

export interface SessionAttemptMint {
  mint(): SessionAttemptMinted;
}

export interface SessionSchedulerService {
  readonly store: SessionSchedulerStore;
  readonly placement: SessionPlacementPort;
  readonly bearers: SessionAttemptMint;
  readonly policy: SessionPolicy;
  readonly bindings: ProjectRepositoryBindingRead;
  readonly config: SessionSchedulerConfig;
}

export interface SessionPassReport {
  readonly fenced: number;
  readonly cleaned: number;
  readonly observed: number;
  readonly reaped: number;
  readonly idled: number;
  readonly withdrawn: number;
  readonly placed: number;
}

export async function sessionSchedulerFence(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  return service.store.fenceOldEpochAttempts(epoch, config.attemptsPerPassMax);
}

export async function sessionSchedulerCleanup(
  service: SessionSchedulerService,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  const attempts = await service.store.attemptsAwaitingCleanup(
    config.attemptsPerPassMax,
  );
  let cleaned = 0;
  for (const attempt of attempts) {
    const cancelled = await service.placement.cancel(attempt);
    if (cancelled.cancelled === "Unavailable")
      throw new Error("session scheduler: attempt cleanup is unavailable");
    if (await service.store.attemptCleanupCompleted(attempt)) cleaned += 1;
  }
  return cleaned;
}

export async function sessionSchedulerObserve(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  const attempts = await service.store.attemptsAwaitingObservation(
    epoch,
    config.attemptsPerPassMax,
  );
  let observed = 0;
  for (const attempt of attempts) {
    const pod = await service.placement.observe(attempt);
    if (pod.observed !== "Ended") continue;
    const ended = await service.store.attemptEnded(
      attempt,
      sessionPodEvidence(
        pod.phase,
        await service.store.attemptTurnFailure(attempt),
      ),
    );
    if (ended) observed += 1;
  }
  return observed;
}

export async function sessionSchedulerReap(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  return service.store.reapLapsedAttempts(epoch, config.attemptsPerPassMax);
}

export async function sessionSchedulerIdle(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  return service.store.reapIdleAttempts(
    epoch,
    config.idleSecsMax,
    config.attemptsPerPassMax,
  );
}

export async function sessionSchedulerWithdraw(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  return service.store.withdrawUnservedPoolTurns(
    epoch,
    sessionPoolTurnDwellSecs,
    config.attemptsPerPassMax,
  );
}

async function sessionAttemptPlaced(
  service: SessionSchedulerService,
  attempt: FencedSessionAttempt,
  placement: Awaited<ReturnType<SessionPlacementPort["place"]>>,
): Promise<boolean> {
  switch (placement.placed) {
    case "Placed": {
      const recorded = await service.store.attemptPlaced(
        attempt,
        placement.placement,
      );
      if (!recorded) await service.placement.cancel(attempt);
      return recorded;
    }
    case "Denied":
      await service.store.attemptEnded(attempt, "PlacementDenied");
      return false;
    case "Unavailable":
      await service.store.attemptEnded(attempt, "PlacementUnavailable");
      return false;
  }
}

async function sessionPlaceOne(
  service: SessionSchedulerService,
  session: AgentSession,
  epoch: RecoveryEpoch,
): Promise<boolean> {
  const config = checkedSessionSchedulerConfig(service.config);
  const repository = sessionRepositoryPlaced(
    await service.bindings.binding(session.partition),
    session.capabilities,
    service.policy.mirrors,
  );
  const minted = service.bearers.mint();
  const placing = {
    kind: session.kind,
    capabilities: session.capabilities,
    credentialSlot: session.credentialSlot,
    ...(session.agentReference === undefined
      ? {}
      : { agentReference: session.agentReference }),
    profile: service.policy.profile,
    image: service.policy.image,
    authority: service.policy.grant,
    bearer: minted.bearer,
    ...(repository === undefined ? {} : { repository }),
  };
  const opened = await service.store.openAttempt({
    partition: session.partition,
    session: session.session,
    epoch,
    attempt: minted.attempt,
    bearer: minted.bearer.id,
    bearerSecretDigest: minted.bearerSecretDigest,
    leaseSecs: config.attemptLeaseSecs,
    placementBackoffSecs: config.placementBackoffSecs,
    attemptsPerAccountMax: config.attemptsPerAccountMax,
    clusterAttemptsMax: config.clusterAttemptsMax,
    invocation: sessionTaskInvocation(placing),
  });
  if (opened.opened !== "Opened") return false;
  return sessionAttemptPlaced(
    service,
    opened.attempt,
    await service.placement.place({ ...opened.attempt, ...placing }),
  );
}

export async function sessionSchedulerPlace(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<number> {
  const config = checkedSessionSchedulerConfig(service.config);
  const waiting = await service.store.awaitingPlacement(
    epoch,
    config.placementsPerPassMax,
  );
  let placed = 0;
  for (const session of waiting) {
    if (await sessionPlaceOne(service, session, epoch)) placed += 1;
  }
  return placed;
}

export async function sessionSchedulerPass(
  service: SessionSchedulerService,
  epoch: RecoveryEpoch,
): Promise<SessionPassReport> {
  const fenced = await sessionSchedulerFence(service, epoch);
  const cleaned = await sessionSchedulerCleanup(service);
  const observed = await sessionSchedulerObserve(service, epoch);
  const reaped = await sessionSchedulerReap(service, epoch);
  const idled = await sessionSchedulerIdle(service, epoch);
  const withdrawn = await sessionSchedulerWithdraw(service, epoch);
  const placed = await sessionSchedulerPlace(service, epoch);
  return { fenced, cleaned, observed, reaped, idled, withdrawn, placed };
}
