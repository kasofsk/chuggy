import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { promisify } from "node:util";

import type pg from "pg";

import {
  asSessionAttemptId,
  asSessionBearerId,
  asSessionBearerSecret,
  asSessionId,
  asSessionTurnId,
  type SessionBearerSecret,
  type SessionCapability,
  type SessionId,
  type SessionKind,
  type SessionTurnId,
} from "../../src/interpreter/agentSession.ts";
import type { SessionPlaneService } from "../../src/adapters/http/workerPlaneServer.ts";
import type {
  AgentSessionOpening,
  AgentSessionStore,
} from "../../src/interpreter/agentSession.ts";
import { sessionBearerPrefix } from "../../src/contract/sessionPlane.ts";
import {
  asPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import type {
  Partition,
  RecoveryEpoch,
} from "../../src/interpreter/projectStore.ts";
import type {
  FencedSessionAttempt,
  SessionSchedulerStore,
  SessionTaskInvocation,
} from "../../src/interpreter/sessionScheduler.ts";
import { postgresAgentSessions } from "../../src/adapters/postgres/agentSession.ts";
import {
  postgresSessionPlane,
  type SessionPlaneStore,
} from "../../src/adapters/postgres/sessionPlane.ts";
import { postgresSessionScheduler } from "../../src/adapters/postgres/sessionScheduler.ts";
import { postgresChatHostRegistry } from "../../src/adapters/postgres/chatHost.ts";
import { postgresPersonalRunnerRegistry } from "../../src/adapters/postgres/personalRunner.ts";
import {
  schedulerRole,
  sessionPlacementSetFunction,
  workerPlaneRole,
} from "../../src/adapters/postgres/schema.ts";
import type { PlacementRoute } from "../../src/contract/rosters.ts";
import type { SessionLaunchFacts } from "../../src/interpreter/workerPoolSessions.ts";
import {
  memberAuthority,
  type ProjectAccess,
} from "../../src/interpreter/projectAccess.ts";
import { sessionAttemptMint } from "../../src/adapters/crypto/sessionAttemptMint.ts";
import { postgresProjectRepositoryBinding } from "../../src/adapters/postgres/repositoryConfiguration.ts";
import {
  postgresWorkerPoolAssignments,
  postgresWorkerPoolRunners,
} from "../../src/adapters/postgres/workerPool.ts";
import {
  postgresSessionLaunchPrecondition,
  postgresWorkerPoolSessions,
} from "../../src/adapters/postgres/workerPoolSessions.ts";
import type {
  WorkerPoolPollSettings,
  WorkerPoolPorts,
} from "../../src/interpreter/workerPool.ts";
import {
  projectAccessListingUnasked,
  projectAccessSiteRefused,
} from "../interpreter/projectAccessFixture.ts";
import {
  postgresHarnessOpen,
  postgresHarnessProject,
  postgresHarnessRolePool,
  postgresHarnessUrl,
  type PostgresHarness,
} from "./harness.ts";

export const sessionRigBoundless = 1_000_000;

export const sessionRigLaunch: SessionLaunchFacts = {
  image: "registry.invalid/session:1",
  authority: {
    tools: [],
    credentials: ["claude-code"],
    network: true,
    filesystem: "ReadWorkspace",
    mayCompleteTask: false,
  },
  mirrors: {},
  bounds: {
    mailboxPollMs: 1,
    idleMs: 2,
    resultDrainMs: 3,
    loadTimeoutMs: 4,
    turnsMax: 5,
    budgetUsd: 6,
  },
  model: "session-model",
  deadlineSecs: 900,
  placementBackoffSecs: 60,
};

export async function sessionRigLaunchMet(pool: pg.Pool): Promise<void> {
  assert.deepEqual(
    await postgresSessionLaunchPrecondition(pool, sessionRigLaunch).check(
      new AbortController().signal,
    ),
    { met: "Met" },
  );
}

export const sessionRigReadingEverything: ProjectAccess = {
  authorize: (caller) => Promise.resolve(memberAuthority(caller)),
  authorizeTenant: (caller) => Promise.resolve(memberAuthority(caller)),
  authorizeSite: projectAccessSiteRefused,
  readableProjects: projectAccessListingUnasked,
};

export function sessionRigPoolPorts(pool: pg.Pool): WorkerPoolPorts {
  return {
    assignments: postgresWorkerPoolAssignments(pool),
    runners: postgresWorkerPoolRunners(pool),
    access: sessionRigReadingEverything,
    sessions: {
      store: postgresWorkerPoolSessions(pool),
      bindings: postgresProjectRepositoryBinding(pool),
      bearers: sessionAttemptMint(),
    },
    mint: () => randomUUID(),
  };
}

export const sessionRigPollSettings: WorkerPoolPollSettings = {
  leaseSecs: 3600,
  cpuMillis: 500,
  memoryMib: 256,
  assignmentsPerPollMax: 1,
  heldMax: 1,
  sessionsPerPollMax: 4,
  sessionsHeldMax: 4,
  deadlineSecs: 600,
  callbackUrl: "http://127.0.0.1:1/",
  sessionApiUrl: "https://api.invalid/",
  pollIntervalMs: 1,
  pollsMax: 1,
  imageHosts: new Map(),
};

export const sessionRigLeaseSecs = 60;

export interface SessionRig {
  readonly harness: PostgresHarness;
  readonly sessions: AgentSessionStore;
  readonly scheduler: SessionSchedulerStore;
  readonly plane: SessionPlaneStore;
  readonly epoch: RecoveryEpoch;

  readonly close: () => Promise<void>;
}

export interface SessionRigAttempt {
  readonly attempt: FencedSessionAttempt;
  readonly secret: SessionBearerSecret;
  readonly digest: string;
}

export async function sessionRigOpen(): Promise<SessionRig> {
  const harness = await postgresHarnessOpen();
  const scheduling = postgresHarnessRolePool(schedulerRole);
  const plane = postgresHarnessRolePool(workerPlaneRole);
  return {
    harness,
    sessions: postgresAgentSessions(harness.pool),
    scheduler: postgresSessionScheduler(scheduling),
    plane: postgresSessionPlane(plane),
    epoch: await harness.store.currentRecoveryEpoch(),
    close: async () => {
      await plane.end();
      await scheduling.end();
      await harness.close();
    },
  };
}

export function sessionRigProject(
  rig: SessionRig,
  label: string,
): Promise<Partition> {
  return postgresHarnessProject(rig.harness.store, `session-${label}`);
}

export interface SessionRigOpening {
  readonly kind?: SessionKind;
  readonly principal?: string;
  readonly capabilities?: readonly SessionCapability[];
  readonly systemPrompt?: string;
  readonly model?: string;
  readonly effort?: string;
  readonly credentialSlot?: string;
}

export async function sessionRigSession(
  rig: SessionRig,
  partition: Partition,
  label: string,
  opening: SessionRigOpening = {},
): Promise<SessionId> {
  const session = asSessionId(`session-${label}-${randomUUID()}`);
  const opens: AgentSessionOpening = {
    partition,
    session,
    kind: opening.kind ?? "Thread",
    principal: asPrincipal(opening.principal ?? `principal-${label}`),
    capabilities: opening.capabilities ?? ["RepositoryRead"],
    credentialSlot: opening.credentialSlot ?? "claude-code",
    ...(opening.systemPrompt === undefined
      ? {}
      : { systemPrompt: opening.systemPrompt }),
  };
  const opened = await rig.sessions.open(opens);
  if (opened !== "Opened")
    throw new Error(`session rig: opening ${label} answered ${opened}`);
  if (opening.model !== undefined || opening.effort !== undefined)
    await rig.harness.query(
      `UPDATE agent_session SET model=$2,effort=$3 WHERE session=$1`,
      [session, opening.model ?? null, opening.effort ?? null],
    );
  return session;
}

export function sessionRigTurnId(label: string): SessionTurnId {
  return asSessionTurnId(`turn-${label}-${randomUUID()}`);
}

export async function sessionRigTurn(
  rig: SessionRig,
  partition: Partition,
  session: SessionId,
  label: string,
): Promise<SessionTurnId> {
  const turn = sessionRigTurnId(label);
  const enqueued = await rig.sessions.enqueue({
    partition,
    session,
    turn,
    inputKind: "UserMessage",
    input: `ask ${label}`,
  });
  if (enqueued.enqueued !== "Enqueued")
    throw new Error(
      `session rig: enqueuing ${label} answered ${enqueued.enqueued}`,
    );
  return turn;
}

export async function sessionRigRouted(
  rig: SessionRig,
  partition: Partition,
  thread: PlacementRoute,
): Promise<void> {
  await rig.harness.query(
    `SELECT ${sessionPlacementSetFunction}($1,$2,$3,'InCluster','Own','Member','an-owner')`,
    [partition.tenant, partition.project, thread],
  );
}

export async function sessionRigRunner(
  rig: SessionRig,
  partition: Partition,
  member: Principal,
): Promise<void> {
  const registered = await postgresChatHostRegistry(rig.harness.pool).register({
    tenant: partition.tenant,
    owner: member,
    clientId: `chuggy-host-${randomUUID()}`,
    principal: asPrincipal(`https://issuer.invalid#host-${randomUUID()}`),
  });
  if (registered.written !== "Registered")
    throw new Error(
      `session rig: the member's chat host answered ${registered.written}`,
    );
}

export async function sessionRigPersonalRunner(
  rig: SessionRig,
  partition: Partition,
  member: Principal,
): Promise<void> {
  const registry = postgresPersonalRunnerRegistry(rig.harness.pool);
  const key = { tenant: partition.tenant, owner: member };
  const registered = await registry.register({
    ...key,
    capabilities: [],
    clientId: `chuggy-personal-${randomUUID()}`,
    principal: asPrincipal(`https://issuer.invalid#personal-${randomUUID()}`),
  });
  if (registered !== "Registered")
    throw new Error(`session rig: the member's runner answered ${registered}`);
  const allowed = await registry.allow(key, partition.project);
  if (allowed !== "Allowed")
    throw new Error(`session rig: the member's runner allowed ${allowed}`);
  await rig.harness.query(
    `UPDATE personal_runner SET last_polled_at=now() WHERE tenant=$1 AND owner=$2`,
    [partition.tenant, member],
  );
}

export async function sessionRigQueuedFor(
  rig: SessionRig,
  turn: SessionTurnId,
  secs: number,
): Promise<void> {
  await rig.harness.query(
    `UPDATE session_turn SET enqueued_at=now()-make_interval(secs=>$2)
      WHERE turn=$1`,
    [turn, secs],
  );
}

export async function sessionRigTurnRoutes(
  rig: SessionRig,
  partition: Partition,
  session: SessionId,
): Promise<readonly string[]> {
  const rows = await rig.harness.query(
    `SELECT route FROM session_turn
      WHERE tenant=$1 AND project=$2 AND session=$3 ORDER BY ordinal`,
    [partition.tenant, partition.project, session],
  );
  return rows.map((row) => String(row["route"]));
}

export function sessionRigBearer(): {
  readonly secret: SessionBearerSecret;
  readonly digest: string;
} {
  const secret = asSessionBearerSecret(
    `${sessionBearerPrefix}${randomUUID()}${randomUUID()}`,
  );
  return {
    secret,
    digest: createHash("sha256").update(secret, "utf8").digest("hex"),
  };
}

export interface SessionRigCeilings {
  readonly attemptsPerAccountMax?: number;
  readonly clusterAttemptsMax?: number;
  readonly placementBackoffSecs?: number;
  readonly leaseSecs?: number;
}

export const sessionRigInvocation: SessionTaskInvocation = {
  capabilities: ["RepositoryRead"],
  authority: {
    tools: [],
    credentials: [],
    network: false,
    filesystem: "ReadWorkspace",
    mayCompleteTask: false,
  },
};

export async function sessionRigAttempt(
  rig: SessionRig,
  partition: Partition,
  session: SessionId,
  label: string,
  ceilings: SessionRigCeilings = {},
): Promise<SessionRigAttempt> {
  const bearer = sessionRigBearer();
  const opened = await rig.scheduler.openAttempt({
    partition,
    session,
    epoch: rig.epoch,
    attempt: asSessionAttemptId(`attempt-${label}-${randomUUID()}`),
    bearer: asSessionBearerId(`bearer-${label}-${randomUUID()}`),
    bearerSecretDigest: bearer.digest,
    leaseSecs: ceilings.leaseSecs ?? sessionRigLeaseSecs,
    placementBackoffSecs: ceilings.placementBackoffSecs ?? 0,
    attemptsPerAccountMax:
      ceilings.attemptsPerAccountMax ?? sessionRigBoundless,
    clusterAttemptsMax: ceilings.clusterAttemptsMax ?? sessionRigBoundless,
    invocation: sessionRigInvocation,
  });
  if (opened.opened !== "Opened")
    throw new Error(
      `session rig: opening an attempt answered ${opened.opened}`,
    );
  return {
    attempt: opened.attempt,
    secret: bearer.secret,
    digest: bearer.digest,
  };
}

export async function sessionRigTurnState(
  rig: SessionRig,
  partition: Partition,
  session: SessionId,
  turn: SessionTurnId,
): Promise<Record<string, unknown>> {
  const rows = await rig.harness.query(
    `SELECT state,attempt,claim_generation::text AS claim_generation,
            attempts_spent::text AS attempts_spent,result,failure,
            batch_first::text AS batch_first,batch_last::text AS batch_last
       FROM session_turn
      WHERE tenant=$1 AND project=$2 AND session=$3 AND turn=$4`,
    [partition.tenant, partition.project, session, turn],
  );
  const row = rows[0];
  if (row === undefined)
    throw new Error(`session rig: no turn ${turn} to read back`);
  return row;
}

export async function sessionRigAttemptState(
  rig: SessionRig,
  attempt: FencedSessionAttempt,
): Promise<Record<string, unknown>> {
  const rows = await rig.harness.query(
    `SELECT state,evidence,generation::text AS generation,placement,
            lease_owner,idle_since IS NULL AS idle_unset,
            ended_at IS NULL AS running,cleanup_completed_at IS NULL AS uncleaned
       FROM session_attempt WHERE attempt=$1`,
    [attempt.attempt],
  );
  const row = rows[0];
  if (row === undefined)
    throw new Error(`session rig: no attempt ${attempt.attempt} to read back`);
  return row;
}

const execute = promisify(execFile);

export async function sessionRigProvision(
  environment: Readonly<Record<string, string>>,
): Promise<{ readonly code: number; readonly output: string }> {
  try {
    const ran = await execute(
      process.execPath,
      ["--experimental-strip-types", "src/roots/provisionAgentSession.ts"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          CHUG_PROVISION_SESSION_DATABASE_URL: postgresHarnessUrl(),
          ...environment,
        },
      },
    );
    return { code: 0, output: ran.stdout };
  } catch (failure) {
    const ran = failure as { code?: number; stderr?: string };
    return { code: ran.code ?? 1, output: ran.stderr ?? "" };
  }
}

export async function projectAccessProvision(
  environment: Readonly<Record<string, string>>,
): Promise<{ readonly code: number; readonly output: string }> {
  try {
    const ran = await execute(
      process.execPath,
      ["--experimental-strip-types", "src/roots/provisionProjectAccess.ts"],
      { cwd: process.cwd(), env: { ...process.env, ...environment } },
    );
    return { code: 0, output: ran.stdout };
  } catch (failure) {
    const ran = failure as { code?: number; stderr?: string };
    return { code: ran.code ?? 1, output: ran.stderr ?? "" };
  }
}

export function sessionRigPlaneService(
  rig: SessionRig,
  store: SessionPlaneService["store"],
): SessionPlaneService {
  return {
    authority: rig.plane,
    heartbeats: rig.plane,
    heartbeatLeaseSecs: 300,
    references: rig.plane,
    standings: rig.plane,
    ticketWakes: rig.plane,
    turns: rig.plane,
    settlements: rig.plane,
    watches: rig.plane,
    live: { publish: () => Promise.resolve("Published") },
    holds: rig.plane,
    losses: rig.plane,
    records: rig.plane,
    queries: rig.plane,
    store,
    turnPollIntervalMs: 10,
    turnPollSecsMax: 1,
    pollsMax: 8,
  };
}
