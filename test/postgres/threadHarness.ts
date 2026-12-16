import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type pg from "pg";

import { createNativeHttpApp } from "../../src/adapters/http/server.ts";
import { postgresInstallationAuthority } from "../../src/adapters/postgres/installationAuthority.ts";
import { postgresSessionContext } from "../../src/adapters/postgres/sessionContext.ts";
import { postgresExecutionBacklogGuard } from "../../src/adapters/postgres/schedulerContext.ts";
import { postgresSessionStoreRows } from "../../src/adapters/postgres/sessionStoreReads.ts";
import { composeNativeWeb, composeThreadLimits } from "../../src/compose.ts";
import { threadSessionMint } from "../../src/adapters/crypto/threadSessionMint.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import { postgresThreadSeeding } from "../../src/adapters/postgres/thread.ts";
import { postgresThreadLimits } from "../../src/adapters/postgres/threadLimit.ts";
import {
  postgresThreadWakes,
  postgresThreads,
} from "../../src/adapters/postgres/thread.ts";
import { sessionStoreStreamsAnswered } from "../../src/contract/http.ts";
import type { Authority } from "../../src/interpreter/operationInbox.ts";
import {
  memberAuthority,
  type ProjectAccess,
} from "../../src/interpreter/projectAccess.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import {
  asProjectId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import {
  asThreadOpenKey,
  type ThreadOpenKey,
  type ThreadSeedingRead,
  type ThreadSessionMint,
  type ThreadStore,
} from "../../src/interpreter/threadRead.ts";
import type { ThreadLimitStore } from "../../src/interpreter/threadLimit.ts";
import type { ThreadLiveHub } from "../../src/interpreter/threadLive.ts";
import type { ThreadWakeStore } from "../../src/interpreter/threadWake.ts";
import type { SessionId } from "../../src/interpreter/agentSession.ts";
import {
  sessionRigAttempt,
  sessionRigOpen,
  type SessionRig,
} from "./sessionHarness.ts";
import {
  postgresHarnessKeying,
  postgresHarnessProject,
  postgresHarnessRolePool,
} from "./harness.ts";
import { apiRole, schedulerRole } from "../../src/adapters/postgres/schema.ts";
import type { SessionStoreDouble } from "./storeDouble.ts";

export interface ThreadRig {
  readonly sessions: SessionRig;
  readonly apiPool: pg.Pool;
  readonly close: () => Promise<void>;
  readonly threads: ThreadStore;
  readonly minting: ThreadSessionMint;
  readonly seeding: ThreadSeedingRead;
  readonly wakes: ThreadWakeStore;
  readonly limits: ThreadLimitStore;
}

export async function threadRigOpen(): Promise<ThreadRig> {
  const sessions = await sessionRigOpen();
  const apiPool = postgresHarnessRolePool(apiRole);
  const schedulerPool = postgresHarnessRolePool(schedulerRole);
  return {
    sessions,
    apiPool,
    close: async () => {
      await schedulerPool.end();
      await apiPool.end();
      await sessions.close();
    },
    threads: postgresThreads(apiPool, {
      streamsMax: sessionStoreStreamsAnswered,
    }),
    minting: threadSessionMint(),
    seeding: postgresThreadSeeding(apiPool),
    wakes: postgresThreadWakes(schedulerPool),
    limits: postgresThreadLimits(apiPool),
  };
}

export function threadRigProject(
  rig: ThreadRig,
  label: string,
): Promise<Partition> {
  return postgresHarnessProject(rig.sessions.harness.store, `thread-${label}`);
}

export interface ThreadRigMember {
  readonly principal: Principal;
  readonly authority: Authority;
}

export const threadRigIssuer = "https://threads.test/";

export const threadRigAccess = new Set(["Read", "Mutate"] as const);

export function threadRigMember(
  rig: ThreadRig,
  partition: Partition,
  label: string,
  access: ReadonlySet<"Read" | "Mutate" | "DispatchTicket"> = threadRigAccess,
): ThreadRigMember {
  const principal = oidcPrincipal(
    threadRigIssuer,
    `member-${label}-${randomUUID()}`,
  );
  const member: ThreadRigMember = {
    principal,
    authority: memberAuthority(principal),
  };
  rig.sessions.harness.access.grant({
    partition,
    principal: member.principal,
    access,
  });
  rig.sessions.harness.access.grantTenant({
    tenant: partition.tenant,
    principal: member.principal,
    access: new Set(["ExecuteHosted"]),
  });
  return member;
}

export async function threadRigSiblingProject(
  rig: ThreadRig,
  partition: Partition,
  label: string,
): Promise<Partition> {
  const sibling = {
    tenant: partition.tenant,
    project: asProjectId(`project-sibling-${label}-${randomUUID()}`),
  };
  await rig.sessions.harness.store.createProject(sibling);
  return sibling;
}

export function threadRigMemberAlso(
  rig: ThreadRig,
  partition: Partition,
  member: ThreadRigMember,
  access: ReadonlySet<"Read" | "Mutate" | "DispatchTicket"> = threadRigAccess,
): void {
  rig.sessions.harness.access.grant({
    partition,
    principal: member.principal,
    access,
  });
}

export function threadRigRevoke(
  rig: ThreadRig,
  partition: Partition,
  member: ThreadRigMember,
): void {
  if (
    !rig.sessions.harness.access.revoke({
      partition,
      principal: member.principal,
    })
  )
    throw new Error("thread rig: there was no access to withdraw");
}

export const threadRigPrompt = "you are a member's thread";
export const threadRigSlot = "claude-code";

export function threadRigKey(): ThreadOpenKey {
  return asThreadOpenKey(randomUUID());
}

export async function threadRigThread(
  rig: ThreadRig,
  partition: Partition,
  member: ThreadRigMember,
  expected: "Opened" | "AlreadyOpen" = "Opened",
  key: ThreadOpenKey = threadRigKey(),
) {
  const opened = await rig.threads.open({
    partition,
    principal: member.principal,
    session: rig.minting.session(),
    key,
    systemPrompt: threadRigPrompt,
    credentialSlot: threadRigSlot,
  });
  if (opened.opened !== expected)
    throw new Error(`thread rig: opening answered ${opened.opened}`);
  return opened.thread;
}

export async function threadRigTicketWakes(
  rig: ThreadRig,
  session: SessionId,
  choice: "On" | "Off" | null,
): Promise<void> {
  await rig.sessions.harness.query(
    "UPDATE agent_session SET ticket_wakes=$2 WHERE session=$1",
    [session, choice],
  );
}

export async function threadRigLimit(
  rig: ThreadRig,
  partition: Partition,
  member: ThreadRigMember,
  threadsMax: number,
): Promise<void> {
  const written = await rig.limits.write(
    partition,
    member.principal,
    threadsMax,
    memberAuthority(oidcPrincipal(threadRigIssuer, "administrator")),
  );
  if (written === "NotFound")
    throw new Error("thread rig: the limit's project is not there");
}

export async function threadRigFacts(
  rig: ThreadRig,
  partition: Partition,
  session: SessionId,
  label: string,
) {
  const pod = await sessionRigAttempt(rig.sessions, partition, session, label);
  const facts = await rig.sessions.plane.authenticate(pod.secret);
  assert.ok(facts !== undefined, "the pod's bearer was not recognised");
  return facts;
}

export function threadRigTurnId(label: string): string {
  return `thread-turn-${label}-${randomUUID()}`;
}

export async function threadRigTicketPhase(
  rig: ThreadRig,
  partition: Partition,
  ticket: TicketId,
  phase: string,
): Promise<void> {
  await rig.sessions.harness.query(
    `INSERT INTO ticket_projection (tenant,project,ticket,phase,seq)
     VALUES ($1,$2,$3,$4,1)
     ON CONFLICT (tenant,project,ticket)
       DO UPDATE SET phase=EXCLUDED.phase,seq=ticket_projection.seq+1`,
    [partition.tenant, partition.project, ticket, phase],
  );
  await rig.sessions.harness.query(
    `SELECT append_project_change($1,$2,'Ticket',$3)`,
    [partition.tenant, partition.project, String(ticket)],
  );
}

export function threadRigApp(input: {
  readonly rig: ThreadRig;
  readonly principal: Principal;
  readonly access: ProjectAccess;
  readonly store: SessionStoreDouble;
  readonly threadLive?: ThreadLiveHub;
}) {
  const pool = input.rig.apiPool;
  const web = composeNativeWeb(
    pool,
    postgresHarnessKeying(),
    input.access,
    postgresExecutionBacklogGuard(pool),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      threads: postgresThreads(pool, {
        streamsMax: sessionStoreStreamsAnswered,
      }),
      sessions: threadSessionMint(),
      seeding: postgresThreadSeeding(pool),
      rows: postgresSessionStoreRows(pool),
      store: input.store,
      context: postgresSessionContext(pool),
      credentialSlot: threadRigSlot,
    },
  );
  return createNativeHttpApp(
    web,
    {
      authenticateBearer: () =>
        Promise.resolve({
          authenticated: "Bearer" as const,
          bearer: { principal: input.principal },
        }),
    },
    { ready: () => Promise.resolve(true) },
    postgresInstallationAuthority(pool),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    input.threadLive,
    undefined,
    undefined,
    undefined,
    undefined,
    composeThreadLimits(pool, input.access, threadRigIssuer),
  );
}
