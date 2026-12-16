import type { SessionBounds } from "../contract/workerTask.ts";
import {
  workerContractImplements,
  type WorkerContractFeature,
  type WorkerContractPeer,
} from "../contract/workerContract.ts";
import {
  workerPoolPollIdleSecsMax,
  type WorkerPoolSessionAssignment,
  type WorkerPoolThreadClosed,
} from "../contract/workerPool.ts";
import type {
  SessionAttemptId,
  SessionBearerId,
  SessionCapability,
  SessionId,
  SessionKind,
} from "./agentSession.ts";
import type { RepositoryBinding, RepositoryId } from "./finalizer.ts";
import { memberScopePartition } from "./agentSession.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { ProjectId } from "./projectStore.ts";
import type { ProjectRepositoryBindingRead } from "./repositoryConfiguration.ts";
import {
  sessionRepositoryPlaced,
  type RepositoryMirrors,
  type SessionTaskInvocation,
} from "./sessionScheduler.ts";
import type { SessionAttemptMint } from "./sessionSchedulerRun.ts";
import type { PolicyAuthorityGrant } from "./taskAuthority.ts";
import {
  workerPoolImageHosted,
  type WorkerPoolImageHosts,
} from "./workerPoolImagePull.ts";
import type {
  ChatHostIdentity,
  PoolPlaneIdentity,
  WorkerPoolMint,
} from "./workerPoolIdentity.ts";
import {
  sessionTaskInvocation,
  type SessionSiteBounds,
  type SessionTaskLaunch,
} from "./workerTask.ts";

export function workerPoolPeerImplements(
  feature: WorkerContractFeature,
  contract: WorkerContractPeer | undefined,
): boolean {
  return workerContractImplements(
    feature,
    contract ?? { release: undefined, features: undefined },
  );
}

export interface SessionLaunchFacts {
  readonly image: string;
  readonly authority: PolicyAuthorityGrant;
  readonly mirrors: RepositoryMirrors;
  readonly bounds: SessionSiteBounds;
  readonly model: string;
  readonly deadlineSecs: number;
  readonly placementBackoffSecs: number;
}

export interface WorkerPoolSessionCandidate {
  readonly project: ProjectId;
  readonly session: SessionId;
  readonly kind: SessionKind;
  readonly capabilities: readonly SessionCapability[];
  readonly agentReference?: string;
}

export interface WorkerPoolSessionOpening {
  readonly candidate: WorkerPoolSessionCandidate;
  readonly attempt: SessionAttemptId;
  readonly assignment: string;
  readonly bearer: SessionBearerId;
  readonly bearerSecretDigest: string;
  readonly leaseSecs: number;
  readonly placementBackoffSecs: number;
  readonly heldMax: number;
  readonly invocation: SessionTaskInvocation;
  readonly image: string;
  readonly launch: SessionTaskLaunch;
  readonly idleSecs?: number;
  readonly hostCapabilities?: readonly SessionCapability[];
}

export type WorkerPoolSessionOpened = "Opened" | "NotClaimable" | "PoolFull";

export type WorkerPoolSessionClaimant = Extract<
  PoolPlaneIdentity,
  { readonly kind: "ChatHost" }
>;

export function workerPoolSessionClaimant(
  identity: PoolPlaneIdentity,
): WorkerPoolSessionClaimant | undefined {
  return identity.kind === "Personal" ? undefined : identity;
}

export interface WorkerPoolSessionRows<Identity> {
  among(
    identity: Identity,
    assignments: readonly string[],
  ): Promise<ReadonlySet<string>>;
  awaiting(
    identity: Identity,
    placementBackoffSecs: number,
    max: number,
    memberScope: boolean,
  ): Promise<readonly WorkerPoolSessionCandidate[]>;
  open(
    identity: Identity,
    opening: WorkerPoolSessionOpening,
  ): Promise<WorkerPoolSessionOpened>;
  renew(
    identity: Identity,
    assignment: string,
    leaseSecs: number,
  ): Promise<boolean>;
  held(identity: Identity, assignment: string): Promise<boolean>;
  refuse(
    identity: Identity,
    assignment: string,
    evidence: string,
  ): Promise<boolean>;
  release(identity: Identity, assignment: string): Promise<boolean>;
  heldImages(identity: Identity, max: number): Promise<readonly string[]>;
  polled(identity: Identity): Promise<void>;
}

export interface WorkerPoolSessions extends WorkerPoolSessionRows<WorkerPoolSessionClaimant> {
  launch(): Promise<SessionLaunchFacts | undefined>;
  threadsClosed(
    identity: ChatHostIdentity,
    max: number,
  ): Promise<readonly WorkerPoolThreadClosed[]>;
  unlistedEnded(
    identity: ChatHostIdentity,
    listed: readonly string[],
    max: number,
  ): Promise<number>;
}

export interface WorkerPoolSessionPorts {
  readonly store: WorkerPoolSessions;
  readonly bindings: ProjectRepositoryBindingRead;
  readonly bearers: SessionAttemptMint;
}

export interface WorkerPoolSessionTerms {
  readonly leaseSecs: number;
  readonly heldMax: number;
  readonly cpuMillis: number;
  readonly memoryMib: number;
  readonly callbackUrl: string;
  readonly apiUrl: string;
  readonly imageHosts: WorkerPoolImageHosts;
}

function workerPoolSessionInvocation(
  candidate: WorkerPoolSessionCandidate,
  capabilities: readonly SessionCapability[],
  launch: SessionLaunchFacts,
  repository: RepositoryId | undefined,
): SessionTaskInvocation {
  return sessionTaskInvocation({
    capabilities,
    ...(candidate.agentReference === undefined
      ? {}
      : { agentReference: candidate.agentReference }),
    authority: launch.authority,
    ...(repository === undefined ? {} : { repository }),
  });
}

async function workerPoolSessionProjectRead(
  access: ProjectAccess,
  identity: WorkerPoolSessionClaimant,
  project: ProjectId,
): Promise<boolean> {
  if (workerPoolSessionMemberScoped(identity, project))
    return (
      (await access.authorizeTenant(
        identity.owner,
        identity.tenant,
        "OpenUnscopedChat",
      )) !== undefined
    );
  return (
    (await access.authorize(
      identity.owner,
      { tenant: identity.tenant, project },
      "Read",
    )) !== undefined
  );
}

async function workerPoolSessionProjectsServed(
  ports: WorkerPoolSessionPorts,
  access: ProjectAccess,
  identity: WorkerPoolSessionClaimant,
  waiting: readonly WorkerPoolSessionCandidate[],
): Promise<ReadonlyMap<ProjectId, RepositoryBinding | undefined>> {
  const tenant = identity.tenant;
  const served = new Map<ProjectId, RepositoryBinding | undefined>();
  for (const project of new Set(waiting.map((waited) => waited.project)))
    if (await workerPoolSessionProjectRead(access, identity, project))
      served.set(
        project,
        workerPoolSessionMemberScoped(identity, project)
          ? undefined
          : await ports.bindings.binding({ tenant, project }),
      );
  return served;
}

function workerPoolSessionMemberScoped(
  identity: PoolPlaneIdentity,
  project: ProjectId,
): boolean {
  return (
    identity.kind === "ChatHost" &&
    project === memberScopePartition(identity.tenant, identity.owner).project
  );
}

export function workerPoolSessionIdleSecs(
  identity: PoolPlaneIdentity,
  idleSecs: number | undefined,
): number | undefined {
  if (identity.kind !== "ChatHost" || idleSecs === undefined) return undefined;
  if (
    !Number.isSafeInteger(idleSecs) ||
    idleSecs < 1 ||
    idleSecs > workerPoolPollIdleSecsMax
  )
    throw new RangeError(
      "a session's idle bound must be a positive integer no longer than a poll admits",
    );
  return idleSecs;
}

export function workerPoolSessionHostCapabilities(
  identity: PoolPlaneIdentity,
  kind: SessionKind,
  hostCapabilities: readonly SessionCapability[] | undefined,
): readonly SessionCapability[] | undefined {
  return identity.kind === "ChatHost" && kind === "Thread"
    ? hostCapabilities
    : undefined;
}

export function workerPoolSessionCapabilitiesHeld(
  roster: readonly SessionCapability[],
  hostCapabilities: readonly SessionCapability[] | undefined,
): readonly SessionCapability[] {
  if (hostCapabilities === undefined) return roster;
  const named = new Set(hostCapabilities);
  return roster.filter((capability) => named.has(capability));
}

const millisecondsPerSecond = 1_000;

export function workerPoolSessionBounds(
  identity: PoolPlaneIdentity,
  launch: SessionLaunchFacts,
  idleSecs: number | undefined,
): SessionBounds {
  if (identity.kind !== "ChatHost") return launch.bounds;
  if (idleSecs !== undefined)
    return { ...launch.bounds, idleMs: idleSecs * millisecondsPerSecond };
  const { mailboxPollMs, resultDrainMs, loadTimeoutMs, turnsMax, budgetUsd } =
    launch.bounds;
  return { mailboxPollMs, resultDrainMs, loadTimeoutMs, turnsMax, budgetUsd };
}

function workerPoolSessionClaimsMemberScope(
  identity: PoolPlaneIdentity,
  contract: WorkerContractPeer | undefined,
): boolean {
  return (
    identity.kind === "ChatHost" &&
    workerPoolPeerImplements("UnscopedChat", contract)
  );
}

function workerPoolSessionOpeningOf(
  identity: WorkerPoolSessionClaimant,
  candidate: WorkerPoolSessionCandidate,
  claim: {
    readonly terms: WorkerPoolSessionTerms;
    readonly launch: SessionLaunchFacts;
    readonly binding: RepositoryBinding | undefined;
    readonly minted: ReturnType<SessionAttemptMint["mint"]>;
    readonly assignment: string;
    readonly idleSecs?: number;
    readonly sessionCapabilities?: readonly SessionCapability[];
  },
): WorkerPoolSessionOpening {
  const { terms, launch, minted, idleSecs } = claim;
  const hostCapabilities = workerPoolSessionHostCapabilities(
    identity,
    candidate.kind,
    claim.sessionCapabilities,
  );
  const held = workerPoolSessionCapabilitiesHeld(
    candidate.capabilities,
    hostCapabilities,
  );
  return {
    candidate,
    attempt: minted.attempt,
    assignment: claim.assignment,
    bearer: minted.bearer.id,
    bearerSecretDigest: minted.bearerSecretDigest,
    leaseSecs: terms.leaseSecs,
    placementBackoffSecs: launch.placementBackoffSecs,
    heldMax: terms.heldMax,
    invocation: workerPoolSessionInvocation(
      candidate,
      held,
      launch,
      sessionRepositoryPlaced(claim.binding, held, launch.mirrors),
    ),
    image: launch.image,
    launch: {
      api: { url: terms.apiUrl },
      bounds: workerPoolSessionBounds(identity, launch, idleSecs),
      model: launch.model,
    },
    ...(idleSecs === undefined ? {} : { idleSecs }),
    ...(hostCapabilities === undefined ? {} : { hostCapabilities }),
  };
}

export async function workerPoolSessionClaims(
  ports: WorkerPoolSessionPorts,
  access: ProjectAccess,
  identity: WorkerPoolSessionClaimant,
  terms: WorkerPoolSessionTerms,
  mint: WorkerPoolMint,
  asked: {
    readonly wanted: number;
    readonly idleSecs?: number;
    readonly sessionCapabilities?: readonly SessionCapability[];
    readonly contract?: WorkerContractPeer;
  },
): Promise<WorkerPoolSessionAssignment[]> {
  const { wanted } = asked;
  if (wanted <= 0) return [];
  const launch = await ports.store.launch();
  if (launch === undefined) return [];
  const idleSecs = workerPoolSessionIdleSecs(identity, asked.idleSecs);
  const waiting = await ports.store.awaiting(
    identity,
    launch.placementBackoffSecs,
    wanted,
    workerPoolSessionClaimsMemberScope(identity, asked.contract),
  );
  if (waiting.length === 0) return [];
  const served = await workerPoolSessionProjectsServed(
    ports,
    access,
    identity,
    waiting,
  );
  const claimed: WorkerPoolSessionAssignment[] = [];
  for (const candidate of waiting) {
    if (claimed.length >= wanted) break;
    if (!served.has(candidate.project)) continue;
    const minted = ports.bearers.mint();
    const assignment = mint();
    const opened = await ports.store.open(
      identity,
      workerPoolSessionOpeningOf(identity, candidate, {
        terms,
        launch,
        binding: served.get(candidate.project),
        minted,
        assignment,
        ...(idleSecs === undefined ? {} : { idleSecs }),
        ...(asked.sessionCapabilities === undefined
          ? {}
          : { sessionCapabilities: asked.sessionCapabilities }),
      }),
    );
    if (opened === "PoolFull") break;
    if (opened === "NotClaimable") continue;
    claimed.push({
      ...workerPoolSessionHanded(
        terms,
        launch,
        assignment,
        minted.bearer.secret,
      ),
      ...workerPoolSessionThreadNamed(identity, asked.contract, candidate),
    });
  }
  return claimed;
}

function workerPoolSessionThreadNamed(
  identity: WorkerPoolSessionClaimant,
  contract: WorkerContractPeer | undefined,
  candidate: WorkerPoolSessionCandidate,
): Pick<WorkerPoolSessionAssignment, "thread"> {
  if (
    identity.kind !== "ChatHost" ||
    !workerPoolPeerImplements("ChatSessionThreads", contract)
  )
    return {};
  return { thread: { project: candidate.project, session: candidate.session } };
}

function workerPoolSessionHanded(
  terms: WorkerPoolSessionTerms,
  launch: SessionLaunchFacts,
  assignment: string,
  bearer: WorkerPoolSessionAssignment["bearer"],
): WorkerPoolSessionAssignment {
  return {
    assignment,
    capabilities: [],
    image: workerPoolImageHosted(launch.image, terms.imageHosts),
    cpuMillis: terms.cpuMillis,
    memoryMib: terms.memoryMib,
    deadlineSecs: launch.deadlineSecs,
    callbackUrl: terms.callbackUrl,
    bearer,
  };
}
