import { setTimeout as delay } from "node:timers/promises";

import {
  workerPoolThreadsClosedMax,
  type AssignmentOutcome,
  type WorkerPoolAssignment,
  type WorkerPoolCredentialOutcome,
  type WorkerPoolCredentialPause,
  type WorkerPoolReconciliation,
  type WorkerPoolSessionAssignment,
  type WorkerRunner,
  type WorkerRunnerCredentials,
} from "../contract/workerPool.ts";
import type { WorkerImageFault } from "../contract/workerEnvironment.ts";
import type { ThreadTicketWakeSetting } from "../contract/threadWake.ts";
import type { SessionCapability } from "./agentSession.ts";
import type { ExecutionRequirement } from "../contract/executionRequirement.ts";
import type { TaskResources } from "./taskResources.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition, ProjectId, TenantId } from "./projectStore.ts";
import {
  workerPoolImageHosted,
  type WorkerPoolImageHosts,
} from "./workerPoolImagePull.ts";
import { workerPoolPlatformToken } from "./workerPoolAssignment.ts";
import type { WorkerContractPeer } from "../contract/workerContract.ts";
import {
  workerContractAccepted,
  type WorkerContractRange,
} from "./workerPlane.ts";
import type {
  ChatHostIdentity,
  PersonalRunnerIdentity,
  PoolPlaneIdentity,
  WorkerPoolExecutionPoller,
  WorkerPoolMint,
} from "./workerPoolIdentity.ts";
export type {
  ChatHostIdentity,
  PersonalRunnerIdentity,
  PoolPlaneIdentity,
  WorkerPoolExecutionPoller,
  WorkerPoolMint,
} from "./workerPoolIdentity.ts";
import {
  workerPoolPeerImplements,
  workerPoolSessionClaimant,
  workerPoolSessionClaims,
  type WorkerPoolSessionClaimant,
  type WorkerPoolSessionPorts,
} from "./workerPoolSessions.ts";

export const workerPoolContractAccepted: WorkerContractRange = {
  min: { major: 1, minor: 7 },
  max: workerContractAccepted.max,
};

export interface WorkerPoolAsked {
  readonly held: readonly string[];
  readonly wanted: number;
  readonly wantedSessions: number;
  readonly runner?: WorkerRunner;
  readonly capabilities?: readonly string[];
  readonly credentials?: WorkerRunnerCredentials;
  readonly memoryCeilingMib?: number;
  readonly memoryRoomMib?: number;
  readonly pollWaitSecs?: number;
  readonly idleSecs?: number;
  readonly sessionCapabilities?: readonly SessionCapability[];
  readonly ticketWakes?: ThreadTicketWakeSetting;
  readonly contract?: WorkerContractPeer;
}

export type WorkerPoolAskedQuery = Pick<
  WorkerPoolAsked,
  | "held"
  | "wanted"
  | "wantedSessions"
  | "idleSecs"
  | "sessionCapabilities"
  | "ticketWakes"
>;

export const workerPoolMemoryMibDefault = 2_048;

export interface WorkerPoolRoster {
  personal(
    partition: Partition,
    owner: Principal,
  ): Promise<readonly PersonalRunnerRegistered[]>;
}

export interface PersonalRunnerRegistered {
  readonly owner: Principal;
  readonly principal: Principal;
  readonly capabilities: readonly string[];
  readonly memoryCeilingMib: number | undefined;
  readonly allowlist: readonly Partition[];
}

export interface PersonalRunnerPlaneRegistry {
  identify(principal: Principal): Promise<PersonalRunnerIdentity | undefined>;
}

export interface ChatHostPlaneRegistry {
  identify(principal: Principal): Promise<ChatHostIdentity | undefined>;
}

export interface PoolPlaneRegistries {
  readonly personal: PersonalRunnerPlaneRegistry;
  readonly chatHosts: ChatHostPlaneRegistry;
}

async function workerPoolMemberPermitted(
  access: ProjectAccess,
  member: { readonly tenant: TenantId; readonly owner: Principal },
): Promise<boolean> {
  return (
    (await access.authorizeTenant(
      member.owner,
      member.tenant,
      "RegisterPersonalRunner",
    )) !== undefined
  );
}

export async function workerPoolAdmitted(
  registries: PoolPlaneRegistries,
  access: ProjectAccess,
  principal: Principal,
): Promise<PoolPlaneIdentity | undefined> {
  const runner = await registries.personal.identify(principal);
  if (runner !== undefined)
    return (await workerPoolMemberPermitted(access, runner))
      ? { ...runner, kind: "Personal" }
      : undefined;
  const host = await registries.chatHosts.identify(principal);
  if (host === undefined) return undefined;
  return (await workerPoolMemberPermitted(access, host))
    ? { ...host, kind: "ChatHost" }
    : undefined;
}

export class WorkerPoolClientUnavailable extends Error {
  constructor(why: string) {
    super(`worker pool client: ${why}`);
    this.name = "WorkerPoolClientUnavailable";
  }
}

export interface WorkerPoolClientSecret {
  readonly clientId: string;
  readonly clientSecret: string;
}

export interface WorkerPoolClients {
  create(clientId: string): Promise<WorkerPoolClientSecret>;
  remove(clientId: string): Promise<void>;
}

export interface WorkerPoolClaimed {
  readonly requirement: ExecutionRequirement;
  readonly resources?: TaskResources;
  readonly runtime?: string;
}

export interface WorkerPoolPersonalClaimTerms extends WorkerPoolClaimTerms {
  readonly runnerBenchesCredential?: boolean;
}

export interface WorkerPoolPersonalClaimed extends WorkerPoolClaimed {
  readonly project: ProjectId;
}

export interface WorkerPoolClaimTerms {
  readonly leaseSecs: number;
  readonly heldMax: number;
  readonly memoryMibDefault: number;
  readonly memoryRoomMib?: number;
  readonly jobsLeft: number;
}

export interface WorkerPoolExecutionHolds<Identity> {
  renew(
    identity: Identity,
    assignment: string,
    leaseSecs: number,
  ): Promise<boolean>;
  refuse(
    identity: Identity,
    assignment: string,
    evidence: string,
    fault?: WorkerImageFault,
  ): Promise<boolean>;
  release(identity: Identity, assignment: string): Promise<boolean>;
  held(identity: Identity, assignment: string): Promise<boolean>;
  heldImages(identity: Identity, heldMax: number): Promise<readonly string[]>;
}

export interface WorkerPoolAssignments extends WorkerPoolExecutionHolds<PoolPlaneIdentity> {
  claimPersonal(
    identity: PersonalRunnerIdentity,
    terms: WorkerPoolPersonalClaimTerms,
    assignment: string,
    bearer: string,
    projects: readonly ProjectId[],
  ): Promise<WorkerPoolPersonalClaimed | undefined>;
  credentialPauses(
    identity: PoolPlaneIdentity,
    credentials: WorkerRunnerCredentials,
  ): Promise<readonly WorkerPoolCredentialPause[]>;
  credentialOutcomes(
    identity: PersonalRunnerIdentity,
    assignments: readonly string[],
  ): Promise<readonly WorkerPoolCredentialOutcome[]>;
  waitingPersonal(
    identity: PersonalRunnerIdentity,
    terms: WorkerPoolClaimTerms,
    projects: readonly ProjectId[],
  ): Promise<boolean>;
  allowlisted(identity: PersonalRunnerIdentity): Promise<readonly ProjectId[]>;
  polled(
    identity: WorkerPoolExecutionPoller,
    executions: boolean,
    memoryRoomMib: number | undefined,
  ): Promise<void>;
}

export interface WorkerPoolPollSettings {
  readonly leaseSecs: number;
  readonly assignmentsPerPollMax: number;
  readonly heldMax: number;
  readonly sessionsPerPollMax: number;
  readonly sessionsHeldMax: number;
  readonly deadlineSecs: number;
  readonly cpuMillis: number;
  readonly memoryMib: number;
  readonly callbackUrl: string;
  readonly sessionApiUrl?: string;
  readonly pollIntervalMs: number;
  readonly pollsMax: number;
  readonly imageHosts: WorkerPoolImageHosts;
  readonly chatImage?: string;
}

export interface WorkerPoolRunners {
  named(
    identity: PoolPlaneIdentity,
    runner: WorkerRunner | undefined,
    capabilities: readonly string[] | undefined,
    memoryCeilingMib?: number,
    agentsAdvertised?: boolean,
    credentials?: WorkerRunnerCredentials,
    sessionCapabilities?: readonly SessionCapability[],
    ticketWakes?: ThreadTicketWakeSetting,
  ): Promise<void>;
}

export interface WorkerPoolPorts {
  readonly assignments: WorkerPoolAssignments;
  readonly sessions: WorkerPoolSessionPorts;
  readonly runners: WorkerPoolRunners;
  readonly access: ProjectAccess;
  readonly mint: WorkerPoolMint;
}

function workerPoolCheckedSettings(settings: WorkerPoolPollSettings): void {
  for (const [name, bound] of [
    ["leaseSecs", settings.leaseSecs],
    ["assignmentsPerPollMax", settings.assignmentsPerPollMax],
    ["heldMax", settings.heldMax],
    ["sessionsPerPollMax", settings.sessionsPerPollMax],
    ["sessionsHeldMax", settings.sessionsHeldMax],
    ["deadlineSecs", settings.deadlineSecs],
    ["cpuMillis", settings.cpuMillis],
    ["memoryMib", settings.memoryMib],
    ["pollIntervalMs", settings.pollIntervalMs],
    ["pollsMax", settings.pollsMax],
  ] as const)
    if (!Number.isSafeInteger(bound) || bound <= 0)
      throw new RangeError(
        `worker pool ${name} must be a positive safe integer`,
      );
}

export function workerPoolHeldNamedMax(
  settings: WorkerPoolPollSettings,
): number {
  return settings.heldMax + settings.sessionsHeldMax;
}

export interface WorkerPoolHolding {
  readonly jobs: readonly string[];
  readonly sessions: readonly string[];
}

async function workerPoolHeldReconciled<Identity>(
  renewing: {
    renew(
      identity: Identity,
      assignment: string,
      leaseSecs: number,
    ): Promise<boolean>;
  },
  identity: Identity,
  held: readonly string[],
  leaseSecs: number,
): Promise<string[]> {
  const renewed = await Promise.all(
    held.map(async (assignment) => ({
      assignment,
      live: await renewing.renew(identity, assignment, leaseSecs),
    })),
  );
  return renewed.filter((row) => !row.live).map((row) => row.assignment);
}

function workerPoolClaimedPlacement(
  requirement: ExecutionRequirement,
  imageHosts: WorkerPoolImageHosts,
): Pick<WorkerPoolAssignment, "capabilities" | "image"> {
  switch (requirement.mode) {
    case "Container":
      return {
        capabilities: [workerPoolPlatformToken(requirement)],
        image: workerPoolImageHosted(requirement.image, imageHosts),
      };
    case "Capability":
      return {
        capabilities: [
          workerPoolPlatformToken(requirement),
          ...requirement.capabilities,
        ],
      };
  }
}

export async function workerPoolOwnerStands(
  access: ProjectAccess,
  owner: Principal,
  partition: Partition,
): Promise<boolean> {
  return (
    (await access.authorizeTenant(
      owner,
      partition.tenant,
      "RegisterPersonalRunner",
    )) !== undefined &&
    (await access.authorize(owner, partition, "Read")) !== undefined
  );
}

interface WorkerPoolClaimer {
  claim(
    assignment: string,
    bearer: string,
    memoryRoomMib: number | undefined,
    jobsLeft: number,
  ): Promise<WorkerPoolPersonalClaimed | undefined>;
  waiting(memoryRoomMib: number | undefined): Promise<boolean>;
}

async function workerPoolClaimMade(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  settings: WorkerPoolPollSettings,
  contract: WorkerContractPeer | undefined,
): Promise<WorkerPoolClaimer> {
  const { access, assignments } = ports;
  const held = (
    memoryRoomMib: number | undefined,
    jobsLeft: number,
  ): WorkerPoolClaimTerms => ({
    leaseSecs: settings.leaseSecs,
    heldMax: settings.heldMax,
    memoryMibDefault: settings.memoryMib,
    ...(memoryRoomMib === undefined ? {} : { memoryRoomMib }),
    jobsLeft,
  });
  switch (identity.kind) {
    case "Personal": {
      const projects: ProjectId[] = [];
      for (const project of await assignments.allowlisted(identity))
        if (
          (await access.authorize(
            identity.owner,
            { tenant: identity.tenant, project },
            "Read",
          )) !== undefined
        )
          projects.push(project);
      if (projects.length === 0)
        return {
          claim: () => Promise.resolve(undefined),
          waiting: () => Promise.resolve(false),
        };
      const runnerBenchesCredential = workerPoolPeerImplements(
        "CredentialOutcome",
        contract,
      );
      return {
        claim: (assignment, bearer, room, jobsLeft) =>
          assignments.claimPersonal(
            identity,
            { ...held(room, jobsLeft), runnerBenchesCredential },
            assignment,
            bearer,
            projects,
          ),
        waiting: (room) =>
          assignments.waitingPersonal(identity, held(room, 1), projects),
      };
    }
    case "ChatHost":
      return {
        claim: () => Promise.resolve(undefined),
        waiting: () => Promise.resolve(false),
      };
  }
}

function workerPoolClaimedProject(
  row: WorkerPoolPersonalClaimed,
  contract: WorkerContractPeer | undefined,
): Pick<WorkerPoolAssignment, "project"> {
  return workerPoolPeerImplements("RunnerProjects", contract)
    ? { project: row.project }
    : {};
}

function workerPoolClaimedRuntime(
  row: WorkerPoolClaimed,
  imageHosts: WorkerPoolImageHosts,
): Pick<WorkerPoolAssignment, "runtime"> {
  return row.runtime !== undefined
    ? { runtime: workerPoolImageHosted(row.runtime, imageHosts) }
    : {};
}

function workerPoolRoomLeft(
  memoryRoomMib: number | undefined,
  memoryMib: number,
): number | undefined {
  if (memoryRoomMib === undefined) return undefined;
  if (memoryMib > memoryRoomMib)
    throw new Error("a worker pool claim took a job larger than its room");
  return memoryRoomMib - memoryMib;
}

async function workerPoolClaims(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  settings: WorkerPoolPollSettings,
  asked: {
    readonly wanted: number;
    readonly memoryRoomMib?: number;
    readonly contract?: WorkerContractPeer;
  },
): Promise<Pick<WorkerPoolReconciliation, "assignments" | "jobsWaiting">> {
  const { wanted } = asked;
  const answersWaiting =
    asked.memoryRoomMib !== undefined &&
    workerPoolPeerImplements("MemoryRoom", asked.contract);
  const assignments: WorkerPoolAssignment[] = [];
  if (wanted <= 0 && !answersWaiting) return { assignments };
  if (wanted <= 0 && asked.memoryRoomMib === 0)
    return { assignments, jobsWaiting: false };
  const claimer = await workerPoolClaimMade(
    ports,
    identity,
    settings,
    asked.contract,
  );
  let room = asked.memoryRoomMib;
  let exhausted = false;
  for (let taken = 0; taken < wanted; taken += 1) {
    const assignment = ports.mint();
    const bearer = ports.mint();
    const row = await claimer.claim(assignment, bearer, room, wanted - taken);
    if (row === undefined) {
      exhausted = true;
      break;
    }
    const memoryMib = row.resources?.memoryMib ?? settings.memoryMib;
    room = workerPoolRoomLeft(room, memoryMib);
    assignments.push({
      assignment,
      ...workerPoolClaimedPlacement(row.requirement, settings.imageHosts),
      ...workerPoolClaimedRuntime(row, settings.imageHosts),
      ...workerPoolClaimedProject(row, asked.contract),
      cpuMillis: row.resources?.cpuMillis ?? settings.cpuMillis,
      memoryMib,
      deadlineSecs: settings.deadlineSecs,
      callbackUrl: settings.callbackUrl,
      bearer,
    });
  }
  if (!answersWaiting) return { assignments };
  return {
    assignments,
    jobsWaiting: !exhausted && (await claimer.waiting(room)),
  };
}

function workerPoolSessionsClaimed(
  ports: WorkerPoolPorts,
  identity: WorkerPoolSessionClaimant | undefined,
  settings: WorkerPoolPollSettings,
  asked: {
    readonly wanted: number;
    readonly idleSecs?: number;
    readonly sessionCapabilities?: readonly SessionCapability[];
    readonly contract?: WorkerContractPeer;
  },
): Promise<WorkerPoolSessionAssignment[]> {
  const apiUrl = settings.sessionApiUrl;
  if (identity === undefined || apiUrl === undefined)
    return Promise.resolve([]);
  return workerPoolSessionClaims(
    ports.sessions,
    ports.access,
    identity,
    {
      leaseSecs: settings.leaseSecs,
      heldMax: settings.sessionsHeldMax,
      cpuMillis: settings.cpuMillis,
      memoryMib: settings.memoryMib,
      callbackUrl: settings.callbackUrl,
      apiUrl,
      imageHosts: settings.imageHosts,
    },
    ports.mint,
    asked,
  );
}

async function workerPoolCredentialOutcomesNamed(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  stopped: readonly string[],
  contract: WorkerContractPeer | undefined,
): Promise<Pick<WorkerPoolReconciliation, "credentialOutcomes">> {
  if (
    identity.kind !== "Personal" ||
    stopped.length === 0 ||
    !workerPoolPeerImplements("CredentialOutcome", contract)
  )
    return {};
  const outcomes = await ports.assignments.credentialOutcomes(
    identity,
    stopped,
  );
  const named = new Set(stopped);
  if (outcomes.some((outcome) => !named.delete(outcome.assignment)))
    throw new Error(
      "a credential outcome named a job its answer does not stop, or one twice",
    );
  return outcomes.length === 0 ? {} : { credentialOutcomes: [...outcomes] };
}

async function workerPoolCredentialPausesNamed(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  asked: Pick<WorkerPoolAsked, "credentials" | "contract">,
): Promise<Pick<WorkerPoolReconciliation, "credentialPauses">> {
  const credentials = asked.credentials ?? {};
  if (
    Object.keys(credentials).length === 0 ||
    !workerPoolPeerImplements("CredentialPauses", asked.contract)
  )
    return {};
  const pauses = await ports.assignments.credentialPauses(
    identity,
    credentials,
  );
  const seen = new Set<string>();
  for (const pause of pauses) {
    const key = `${pause.agent}:${pause.credential}`;
    if (
      seen.has(key) ||
      !(credentials[pause.agent] ?? []).includes(pause.credential)
    )
      throw new Error(
        "a credential pause named a credential its poll did not, or one twice",
      );
    seen.add(key);
  }
  return pauses.length === 0 ? {} : { credentialPauses: [...pauses] };
}

async function workerPoolThreadsClosedNamed(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  contract: WorkerContractPeer | undefined,
): Promise<Pick<WorkerPoolReconciliation, "threadsClosed">> {
  if (
    identity.kind !== "ChatHost" ||
    !workerPoolPeerImplements("ChatThreadsClosed", contract)
  )
    return {};
  const closed = await ports.sessions.store.threadsClosed(
    identity,
    workerPoolThreadsClosedMax,
  );
  if (closed.length > workerPoolThreadsClosedMax)
    throw new Error("a chat host was read more closed threads than it asked");
  return closed.length === 0 ? {} : { threadsClosed: [...closed] };
}

export async function workerPoolReconcile(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  holding: WorkerPoolHolding,
  asked: Pick<
    WorkerPoolAsked,
    | "wanted"
    | "wantedSessions"
    | "memoryRoomMib"
    | "idleSecs"
    | "sessionCapabilities"
    | "contract"
  >,
  settings: WorkerPoolPollSettings,
): Promise<WorkerPoolReconciliation> {
  const claimant = workerPoolSessionClaimant(identity);
  const jobsStopped = await workerPoolHeldReconciled(
    ports.assignments,
    identity,
    holding.jobs,
    settings.leaseSecs,
  );
  const stop = [
    ...jobsStopped,
    ...(claimant === undefined
      ? []
      : await workerPoolHeldReconciled(
          ports.sessions.store,
          claimant,
          holding.sessions,
          settings.leaseSecs,
        )),
  ];
  const claimed = await workerPoolClaims(ports, identity, settings, {
    wanted: Math.min(
      asked.wanted,
      settings.assignmentsPerPollMax,
      settings.heldMax - holding.jobs.length,
    ),
    ...(asked.memoryRoomMib === undefined
      ? {}
      : { memoryRoomMib: asked.memoryRoomMib }),
    ...(asked.contract === undefined ? {} : { contract: asked.contract }),
  });
  return {
    assignments: claimed.assignments,
    ...(claimed.jobsWaiting === undefined
      ? {}
      : { jobsWaiting: claimed.jobsWaiting }),
    sessions: await workerPoolSessionsClaimed(ports, claimant, settings, {
      wanted: Math.min(
        asked.wantedSessions,
        settings.sessionsPerPollMax,
        settings.sessionsHeldMax - holding.sessions.length,
      ),
      ...(asked.idleSecs === undefined ? {} : { idleSecs: asked.idleSecs }),
      ...(asked.sessionCapabilities === undefined
        ? {}
        : { sessionCapabilities: asked.sessionCapabilities }),
      ...(asked.contract === undefined ? {} : { contract: asked.contract }),
    }),
    stop,
    ...(await workerPoolCredentialOutcomesNamed(
      ports,
      identity,
      jobsStopped,
      asked.contract,
    )),
  };
}

export type WorkerPoolPolled =
  | {
      readonly polled: "Answered";
      readonly answer: WorkerPoolReconciliation;
    }
  | { readonly polled: "HeldOverBound" };

async function workerPoolHoldingRead(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  asked: WorkerPoolAsked,
): Promise<WorkerPoolHolding> {
  const claimant = workerPoolSessionClaimant(identity);
  if (claimant === undefined) return { jobs: asked.held, sessions: [] };
  const sessions = await ports.sessions.store.among(claimant, asked.held);
  return {
    jobs: asked.held.filter((assignment) => !sessions.has(assignment)),
    sessions: asked.held.filter((assignment) => sessions.has(assignment)),
  };
}

async function workerPoolPollRecorded(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  asked: WorkerPoolAsked,
  holding: WorkerPoolHolding,
  settings: WorkerPoolPollSettings,
): Promise<void> {
  await ports.runners.named(
    identity,
    asked.runner,
    asked.capabilities,
    asked.memoryCeilingMib,
    identity.kind === "Personal" &&
      workerPoolPeerImplements("RunnerAgentsAdvertised", asked.contract),
    asked.credentials ?? {},
    identity.kind === "ChatHost" ? asked.sessionCapabilities : undefined,
    identity.kind === "ChatHost" ? asked.ticketWakes : undefined,
  );
  const claimant = workerPoolSessionClaimant(identity);
  if (
    claimant !== undefined &&
    settings.sessionApiUrl !== undefined &&
    (asked.wantedSessions > 0 || holding.sessions.length > 0)
  )
    await ports.sessions.store.polled(claimant);
  const executions =
    asked.wanted > 0 ||
    holding.jobs.length > 0 ||
    (asked.memoryRoomMib ?? 0) > 0;
  if (identity.kind !== "ChatHost")
    await ports.assignments.polled(identity, executions, asked.memoryRoomMib);
}

async function workerPoolUnlistedEnded(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  holding: WorkerPoolHolding,
  settings: WorkerPoolPollSettings,
): Promise<void> {
  if (identity.kind !== "ChatHost") return;
  await ports.sessions.store.unlistedEnded(
    identity,
    holding.sessions,
    settings.sessionsHeldMax,
  );
}

function workerPoolPollPasses(
  settings: WorkerPoolPollSettings,
  pollWaitSecs: number | undefined,
): number {
  return pollWaitSecs === undefined
    ? settings.pollsMax
    : Math.min(
        settings.pollsMax,
        1 + Math.floor((pollWaitSecs * 1_000) / settings.pollIntervalMs),
      );
}

export async function workerPoolPoll(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  asked: WorkerPoolAsked,
  settings: WorkerPoolPollSettings,
): Promise<WorkerPoolPolled> {
  workerPoolCheckedSettings(settings);
  for (const [name, count] of [
    ["wanted", asked.wanted],
    ["wantedSessions", asked.wantedSessions],
    ["memoryCeilingMib", asked.memoryCeilingMib ?? 0],
    ["memoryRoomMib", asked.memoryRoomMib ?? 0],
    ["pollWaitSecs", asked.pollWaitSecs ?? 0],
  ] as const)
    if (!Number.isSafeInteger(count) || count < 0)
      throw new RangeError(
        `worker pool ${name} must be a non-negative integer`,
      );
  if (
    asked.idleSecs !== undefined &&
    (!Number.isSafeInteger(asked.idleSecs) || asked.idleSecs < 1)
  )
    throw new RangeError("worker pool idleSecs must be a positive integer");
  const holding = await workerPoolHoldingRead(ports, identity, asked);
  if (
    holding.jobs.length > settings.heldMax ||
    holding.sessions.length > settings.sessionsHeldMax
  )
    return { polled: "HeldOverBound" };
  await workerPoolUnlistedEnded(ports, identity, holding, settings);
  await workerPoolPollRecorded(ports, identity, asked, holding, settings);
  let answer = await workerPoolReconcile(
    ports,
    identity,
    holding,
    asked,
    settings,
  );
  const passes = workerPoolPollPasses(settings, asked.pollWaitSecs);
  for (
    let polled = 1;
    polled < passes &&
    answer.assignments.length === 0 &&
    answer.sessions.length === 0 &&
    answer.stop.length === 0 &&
    answer.jobsWaiting !== true;
    polled += 1
  ) {
    await delay(settings.pollIntervalMs);
    answer = await workerPoolReconcile(
      ports,
      identity,
      holding,
      asked,
      settings,
    );
  }
  return {
    polled: "Answered",
    answer: {
      ...(await workerPoolChatImageNamed(ports, identity, settings, answer)),
      ...(await workerPoolCredentialPausesNamed(ports, identity, asked)),
      ...(await workerPoolThreadsClosedNamed(ports, identity, asked.contract)),
    },
  };
}

function workerPoolSettledOn<Identity>(
  settling: {
    held(identity: Identity, assignment: string): Promise<boolean>;
    refuse(
      identity: Identity,
      assignment: string,
      evidence: string,
      fault?: WorkerImageFault,
    ): Promise<boolean>;
    release(identity: Identity, assignment: string): Promise<boolean>;
  },
  identity: Identity,
  assignment: string,
  offered: AssignmentOutcome,
): Promise<boolean> {
  switch (offered.outcome) {
    case "Accepted":
      return settling.held(identity, assignment);
    case "Refused":
      return settling.refuse(
        identity,
        assignment,
        offered.evidence,
        offered.fault,
      );
    case "Unavailable":
      return settling.release(identity, assignment);
  }
}

function workerPoolSessionSettlement(
  offered: AssignmentOutcome,
): AssignmentOutcome {
  return offered.outcome === "Refused"
    ? { outcome: "Refused", evidence: offered.evidence }
    : offered;
}

export async function workerPoolSettled(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  assignment: string,
  offered: AssignmentOutcome,
): Promise<boolean> {
  const claimant = workerPoolSessionClaimant(identity);
  if (
    claimant !== undefined &&
    (await ports.sessions.store.among(claimant, [assignment])).has(assignment)
  )
    return workerPoolSettledOn(
      ports.sessions.store,
      claimant,
      assignment,
      workerPoolSessionSettlement(offered),
    );
  return workerPoolSettledOn(ports.assignments, identity, assignment, offered);
}

async function workerPoolChatImage(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  settings: WorkerPoolPollSettings,
): Promise<string | undefined> {
  if (identity.kind !== "ChatHost" || settings.sessionApiUrl === undefined)
    return undefined;
  const launch = await ports.sessions.store.launch();
  return launch === undefined
    ? undefined
    : (settings.chatImage ?? launch.image);
}

export async function workerPoolHeldImages(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  settings: WorkerPoolPollSettings,
): Promise<readonly string[]> {
  const chatImage = await workerPoolChatImage(ports, identity, settings);
  const claimant = workerPoolSessionClaimant(identity);
  return [
    ...(await ports.assignments.heldImages(identity, settings.heldMax)),
    ...(claimant === undefined
      ? []
      : await ports.sessions.store.heldImages(
          claimant,
          settings.sessionsHeldMax,
        )),
    ...(chatImage === undefined ? [] : [chatImage]),
  ];
}

async function workerPoolChatImageNamed(
  ports: WorkerPoolPorts,
  identity: PoolPlaneIdentity,
  settings: WorkerPoolPollSettings,
  answer: WorkerPoolReconciliation,
): Promise<WorkerPoolReconciliation> {
  const chatImage = await workerPoolChatImage(ports, identity, settings);
  return chatImage === undefined
    ? answer
    : {
        ...answer,
        chatImage: workerPoolImageHosted(chatImage, settings.imageHosts),
      };
}
