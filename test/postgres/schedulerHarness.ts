import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import type pg from "pg";
import type { ConfigurationOverrides } from "../../src/contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../../src/contract/configurationSelection.ts";

import type { Config } from "../../src/domain/config.ts";
import { revokeTicketCommand } from "../../src/actor/command.ts";
import type {
  CanonicalConfiguration,
  ReleaseAuthoring,
} from "../../src/interpreter/authoring.ts";
import { postgresExecutionScheduler } from "../../src/adapters/postgres/scheduler.ts";
import { composeSchedulerBriefingReads } from "../../src/compose.ts";
import { postgresPool } from "../../src/adapters/postgres/pool.ts";
import {
  accountIdentityFunction,
  apiRole,
  schedulerRole,
} from "../../src/adapters/postgres/schema.ts";
import { id } from "../domain/fixtures.ts";
import {
  asClusterId,
  asPlacementId,
  asSchedulerOwnerId,
  executionSchedulerDefaults,
  type ClusterId,
  type AttemptReport,
  type ExecutionRoutes,
  type ExecutionRouting,
  type ExecutionSchedulerStore,
  type FencedAttempt,
  type PhysicalAttempt,
  type RequestClaim,
  type SchedulerOwnerId,
  type WorkTaskInvocation,
} from "../../src/interpreter/executionScheduler.ts";
import {
  acceptResultManifest,
  asResultManifestId,
  type CanonicalManifest,
} from "../../src/interpreter/resultManifest.ts";
import {
  asOperationTicketCommand,
  type Submission,
} from "../../src/interpreter/operationInbox.ts";
import type {
  Partition,
  RecoveryEpoch,
} from "../../src/interpreter/projectStore.ts";
import {
  projectWriterDecide,
  type ProjectMemory,
} from "../../src/interpreter/projectWriter.ts";
import {
  postgresHarnessHistory,
  postgresHarnessJournal,
  postgresHarnessOpen,
  postgresHarnessPartition,
  postgresHarnessReleaseSubmission,
  postgresHarnessRepository,
  postgresHarnessRolePool,
  postgresHarnessSubmission,
  postgresHarnessUrl,
  postgresHarnessWriter,
  type PostgresHarness,
} from "./harness.ts";

export const schedulerBriefingReads = composeSchedulerBriefingReads;

export function schedulerRolePool(): pg.Pool {
  return postgresHarnessRolePool(schedulerRole);
}

export interface SchedulerRig {
  readonly harness: PostgresHarness;
  readonly pool: pg.Pool;
  readonly store: ExecutionSchedulerStore;
  readonly close: () => Promise<void>;
}

export async function schedulerRigOpen(): Promise<SchedulerRig> {
  const harness = await postgresHarnessOpen();
  const pool = schedulerRolePool();
  return {
    harness,
    pool,
    store: postgresExecutionScheduler(pool),
    close: async () => {
      await pool.end();
      await harness.close();
    },
  };
}

export function schedulerOwner(label: string): SchedulerOwnerId {
  return asSchedulerOwnerId(`scheduler-${label}-${randomUUID()}`);
}

export interface SchedulerCapacity {
  readonly cluster?: ClusterId;
  readonly slotsMax?: number;
  readonly reserved?: number;
  readonly maximum?: number;
  readonly tasks?: number;
}

export interface SchedulerProject {
  readonly partition: Partition;
  readonly cluster: ClusterId;
  readonly request: string;
  readonly ticket: number;
  readonly tasks: number;
  readonly epoch: RecoveryEpoch;
  readonly memory: ProjectMemory;
}

async function schedulerSpawnRequest(
  rig: SchedulerRig,
  partition: Partition,
): Promise<{ request: string; ticket: string }> {
  const found = (await rig.harness.query(
    `SELECT request, ticket::text AS ticket FROM execution_request
      WHERE tenant=$1 AND project=$2 AND kind='SpawnWork'`,
    [partition.tenant, partition.project],
  )) as readonly { request: string; ticket: string }[];
  const row = found[0];
  if (row === undefined) {
    throw new Error("scheduler harness: the dispatch left no spawn request");
  }
  return row;
}

async function schedulerWidenTasks(
  rig: SchedulerRig,
  partition: Partition,
  request: string,
  tasks: number,
): Promise<number> {
  const declared = (await rig.harness.query(
    `SELECT count(*)::text AS declared FROM execution_request_task
      WHERE tenant=$1 AND project=$2 AND request=$3`,
    [partition.tenant, partition.project, request],
  )) as readonly { declared: string }[];
  const already = Number(declared[0]?.declared ?? "0");
  for (let more = already; more < tasks; more++) {
    await rig.harness.query(
      `INSERT INTO execution_request_task
         (tenant,project,request,task,kind,cycle)
       VALUES ($1,$2,$3,$4,'Work',$4)`,
      [partition.tenant, partition.project, request, more + 1],
    );
  }
  return Math.max(already, tasks);
}

async function schedulerCapacityFor(
  rig: SchedulerRig,
  partition: Partition,
  capacity: SchedulerCapacity,
  label: string,
): Promise<ClusterId> {
  const cluster =
    capacity.cluster ?? asClusterId(`cluster-${label}-${randomUUID()}`);
  if (capacity.cluster === undefined) {
    await rig.harness.query(
      "INSERT INTO execution_cluster (cluster, slots_max, policy_revision) VALUES ($1,$2,1)",
      [cluster, capacity.slotsMax ?? 32],
    );
  }
  const repointed = await rig.harness.query(
    `UPDATE capacity_account SET cluster=$3, reserved=$4, maximum=$5
      WHERE account=${accountIdentityFunction}($1,$2) RETURNING account`,
    [
      partition.tenant,
      partition.project,
      cluster,
      capacity.reserved ?? 0,
      capacity.maximum ?? 16,
    ],
  );
  if (repointed.length !== 1) {
    throw new Error(
      `scheduler harness: provisioning ${partition.project} left it no capacity account to draw on`,
    );
  }
  return cluster;
}

export async function schedulerProject(
  rig: SchedulerRig,
  label: string,
  capacity: SchedulerCapacity = {},
  canonical?: CanonicalConfiguration,
  partition: Partition = postgresHarnessPartition(label),
  overrides?: ConfigurationOverrides,
  release: {
    readonly authoring?: ReleaseAuthoring;
    readonly config?: Config;
    readonly selection?: ConfigurationSelection;
  } = {},
): Promise<SchedulerProject> {
  await rig.harness.store.createProject(partition);
  const memory = await postgresHarnessHistory(
    rig.harness,
    partition,
    label,
    postgresHarnessJournal().length,
    release.authoring,
    canonical,
    overrides,
    release.config,
    release.selection,
  );
  const spawn = await schedulerSpawnRequest(rig, partition);
  return {
    partition,
    cluster: await schedulerCapacityFor(rig, partition, capacity, label),
    request: spawn.request,
    ticket: Number(spawn.ticket),
    tasks: await schedulerWidenTasks(
      rig,
      partition,
      spawn.request,
      capacity.tasks ?? 4,
    ),
    epoch: await rig.harness.store.currentRecoveryEpoch(),
    memory,
  };
}

async function schedulerDecided(
  rig: SchedulerRig,
  partition: Partition,
  memory: ProjectMemory,
  submission: Submission,
): Promise<ProjectMemory> {
  const accepted = await rig.harness.inbox.accept(submission);
  if (accepted.accepted !== "Accepted") {
    throw new Error(
      `scheduler harness: the acceptance was ${accepted.accepted}`,
    );
  }
  const input = await rig.harness.discovery.next(partition, 300);
  if (input === undefined) {
    throw new Error("scheduler harness: accepted input was not discoverable");
  }
  const decided = await projectWriterDecide(
    postgresHarnessWriter(rig.harness),
    memory,
    input,
  );
  if (decided.decided.decided !== "Committed") {
    throw new Error(
      `scheduler harness: the decision was ${decided.decided.decided}`,
    );
  }
  return decided.memory;
}

export interface SchedulerFurtherTicket {
  readonly request: string;
  readonly ticket: number;
  readonly tasks: number;
  readonly memory: ProjectMemory;
}

export async function schedulerFurtherTicket(
  rig: SchedulerRig,
  project: SchedulerProject,
  memory: ProjectMemory,
  label: string,
  tasks: number,
): Promise<SchedulerFurtherTicket> {
  const release = await postgresHarnessReleaseSubmission(
    rig.harness,
    project.partition,
    label,
  );
  if (release.command.command !== "ReleaseDraft") {
    throw new Error("scheduler harness: that submission releases no draft");
  }
  const ticket = release.command.ticket;
  const released = await schedulerDecided(
    rig,
    project.partition,
    memory,
    release,
  );
  const version = released.ticketVersions.get(ticket);
  if (version === undefined) {
    throw new Error(
      `scheduler harness: the release left ticket ${String(ticket)} no version`,
    );
  }
  const dispatched = await schedulerDecided(rig, project.partition, released, {
    ...postgresHarnessSubmission(project.partition, `${label}-dispatch`),
    command: {
      version: 1,
      command: "ManualDispatch",
      ticket,
      expectedTicketVersion: version,
    },
  });
  const found = (await rig.harness.query(
    `SELECT request FROM execution_request
      WHERE tenant=$1 AND project=$2 AND kind='SpawnWork' AND ticket=$3`,
    [project.partition.tenant, project.partition.project, ticket],
  )) as readonly { request: string }[];
  const row = found[0];
  if (row === undefined) {
    throw new Error(
      `scheduler harness: ticket ${String(ticket)} left no spawn request`,
    );
  }
  return {
    request: row.request,
    ticket,
    tasks: await schedulerWidenTasks(
      rig,
      project.partition,
      row.request,
      tasks,
    ),
    memory: dispatched,
  };
}

export async function schedulerRevoke(
  rig: SchedulerRig,
  project: SchedulerProject,
  label: string,
): Promise<string> {
  const base = postgresHarnessSubmission(project.partition, label);
  const accepted = await rig.harness.inbox.accept({
    ...base,
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: asOperationTicketCommand(
        revokeTicketCommand(id(project.ticket)),
      ),
    },
  });
  if (accepted.accepted !== "Accepted") {
    throw new Error(
      `scheduler harness: the revocation was ${accepted.accepted}`,
    );
  }
  const input = await rig.harness.discovery.next(project.partition, 300);
  if (input === undefined) {
    throw new Error("scheduler harness: the revocation was not discoverable");
  }
  const decided = await projectWriterDecide(
    postgresHarnessWriter(rig.harness),
    project.memory,
    input,
  );
  if (decided.decided.decided !== "Committed") {
    throw new Error(
      `scheduler harness: the revocation was ${decided.decided.decided}`,
    );
  }
  const found = (await rig.harness.query(
    `SELECT request FROM execution_request
      WHERE tenant=$1 AND project=$2 AND kind='CancelTicketWork'`,
    [project.partition.tenant, project.partition.project],
  )) as readonly { request: string }[];
  const row = found[0];
  if (row === undefined) {
    throw new Error(
      "scheduler harness: the revocation left no cancellation request",
    );
  }
  return row.request;
}

export async function schedulerExecutions(
  rig: SchedulerRig,
  partition: Partition,
): Promise<readonly { execution: string; task: string; status: string }[]> {
  return (await rig.harness.query(
    `SELECT execution, task::text AS task, status FROM execution
      WHERE tenant=$1 AND project=$2 ORDER BY task`,
    [partition.tenant, partition.project],
  )) as readonly { execution: string; task: string; status: string }[];
}

export async function schedulerRequestStates(
  rig: SchedulerRig,
  partition: Partition,
): Promise<Record<string, string>> {
  const rows = (await rig.harness.query(
    `SELECT request, state FROM execution_request WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project],
  )) as readonly { request: string; state: string }[];
  return Object.fromEntries(rows.map((row) => [row.request, row.state]));
}

export function schedulerDigest(canonical: CanonicalManifest): string {
  return createHash("sha256").update(canonical).digest("hex");
}

export function schedulerArtifact(
  path: string,
  bytes = 1,
): {
  path: string;
  digest: string;
  bytes: number;
} {
  return {
    path,
    digest: createHash("sha256").update(path).digest("hex"),
    bytes,
  };
}

export const schedulerHarnessCommit = "a".repeat(40);

export interface SchedulerDeclaredSource {
  readonly repository: string;
  readonly ref: string;
  readonly commit: string;
  readonly base: string;
}

export function schedulerDeclaredSource(
  attempt: FencedAttempt,
): SchedulerDeclaredSource {
  return {
    repository: postgresHarnessRepository(attempt.partition),
    ref: "refs/heads/harness",
    commit: schedulerHarnessCommit,
    base: schedulerHarnessCommit,
  };
}

function schedulerDeclaredWhenSourced(
  attempt: FencedAttempt,
  verdict: "Pass" | "Fail",
  handoffs: readonly unknown[],
): SchedulerDeclaredSource | undefined {
  return verdict === "Pass" && handoffs.length === 0
    ? schedulerDeclaredSource(attempt)
    : undefined;
}

export function schedulerReport(
  attempt: FencedAttempt & Partial<Pick<PhysicalAttempt, "capability">>,
  verdict: "Pass" | "Fail",
  handoffs: readonly { path: string; digest: string; bytes: number }[] = [],
  diagnostics: readonly { path: string; digest: string; bytes: number }[] = [],
  source: SchedulerDeclaredSource | undefined = schedulerDeclaredWhenSourced(
    attempt,
    verdict,
    handoffs,
  ),
): AttemptReport {
  const accepted = acceptResultManifest(
    {
      partition: attempt.partition,
      execution: attempt.execution,
      attempt: attempt.attempt,
    },
    "capability" in attempt
      ? attempt.capability.manifest
      : asResultManifestId(`manifest-${randomUUID()}`),
    source === undefined
      ? JSON.stringify({ version: 1, verdict, handoffs, diagnostics })
      : JSON.stringify({ version: 2, verdict, handoffs, diagnostics, source }),
    schedulerDigest,
  );
  if (accepted.accepted === "Rejected") {
    throw new Error(
      `scheduler harness: the fixture manifest was ${accepted.code}`,
    );
  }
  return { ...attempt, manifest: accepted.manifest };
}

export async function schedulerClaimFor(
  rig: SchedulerRig,
  partition: Partition,
  request: string,
  owner: SchedulerOwnerId,
): Promise<RequestClaim> {
  const found = (await rig.harness.query(
    `SELECT kind, ticket::text AS ticket, authorizing_seq::text AS seq,
            claim_generation::text AS generation
       FROM execution_request WHERE tenant=$1 AND project=$2 AND request=$3`,
    [partition.tenant, partition.project, request],
  )) as readonly {
    kind: string;
    ticket: string;
    seq: string;
    generation: string;
  }[];
  const row = found[0];
  if (row === undefined) {
    throw new Error(`scheduler harness: no request ${request} to claim`);
  }
  return {
    partition,
    request,
    kind: row.kind as RequestClaim["kind"],
    ticket: id(Number(row.ticket)),
    authorizingSeq: Number(row.seq),
    generation: Number(row.generation),
    owner,
  };
}

export async function schedulerPlacedAttempt(
  rig: SchedulerRig,
  project: SchedulerProject,
  label: string,
) {
  const opened = await schedulerOpenedAttempt(rig, project, label);
  const placement = asPlacementId(`placement-${label}-${randomUUID()}`);
  if (!(await rig.store.attemptPlaced(opened.attempt, placement)))
    throw new Error(`scheduler harness: ${label} could not place its attempt`);
  return opened;
}

export async function schedulerOpenedAttempt(
  rig: SchedulerRig,
  project: SchedulerProject,
  label: string,
) {
  const admitted = await rig.store.admit(project.cluster);
  if (admitted.admitted !== "Admitted")
    throw new Error(`scheduler harness: ${label} admitted no execution`);
  const opened = await rig.store.openAttempt({
    partition: project.partition,
    execution: admitted.execution,
    epoch: project.epoch,
    leaseSecs: schedulerPlacedLeaseSecs,
    retriesMax: schedulerPlacedRetriesMax,
    placementBackoffSecs: 1,
    runtime: schedulerRuntime,
  });
  if (opened.opened !== "Opened")
    throw new Error(`scheduler harness: ${label} opened no attempt`);
  return { execution: admitted.execution, attempt: opened.attempt };
}

export const schedulerRuntime = `registry.chuggy.internal/chuggy/worker-runtime@sha256:${"e".repeat(64)}`;

export const schedulerInvocation: WorkTaskInvocation = {
  profile: { profile: "standard", runtimeVersion: "1" },
  briefing: { templateVersion: 1, purpose: "Work", text: "Do the work." },
  authority: {
    tools: [],
    credentials: [],
    network: false,
    filesystem: "WriteWorkspace",
    mayCompleteTask: false,
  },
};

export const schedulerInCluster: ExecutionRoutes = {
  Work: "InCluster",
  Evaluation: "InCluster",
};

export async function schedulerSpawnRegistered(
  rig: SchedulerRig,
  partition: Partition,
  kind: "SpawnWork" | "SpawnEvaluation",
  label: string,
): Promise<void> {
  const [spawn] = (await rig.harness.query(
    `SELECT request FROM execution_request
      WHERE tenant=$1 AND project=$2 AND kind=$3 AND state='Open'
      ORDER BY effect_position DESC, authorizing_seq DESC LIMIT 1`,
    [partition.tenant, partition.project, kind],
  )) as readonly { request: string }[];
  if (spawn === undefined)
    throw new Error(`scheduler harness: no ${kind} is open to register`);
  const registered = await rig.store.registerSpawn(
    await schedulerClaimFor(
      rig,
      partition,
      spawn.request,
      schedulerOwner(label),
    ),
    executionSchedulerDefaults.nTasks,
    schedulerInCluster,
  );
  if (registered.registered !== "Registered")
    throw new Error(`scheduler harness: ${kind} was ${registered.registered}`);
}

export function schedulerRouting(
  routes: ExecutionRoutes = schedulerInCluster,
): ExecutionRouting {
  return { routes, projectRoutes: new Map() };
}

const schedulerPlacedLeaseSecs = 300;

const schedulerPlacedRetriesMax = 3;

const schedulerStallWaitMsMax = 5_000;

const schedulerStallAskMs = 25;

export interface SchedulerBlockade {
  readonly stalled: (backends: number) => Promise<void>;
  readonly stalledHolds: (relation: string, mode: string) => Promise<boolean>;
  readonly killStalled: () => Promise<number>;
  readonly commit: (sql: string, values: readonly unknown[]) => Promise<void>;
  readonly release: () => Promise<void>;
}

export async function schedulerBlockade(
  sql: string,
  values: readonly unknown[],
): Promise<SchedulerBlockade> {
  const blockade = postgresPool(postgresHarnessUrl());
  const blocker = await blockade.connect();
  let held = true;
  const release = async (): Promise<void> => {
    if (!held) return;
    held = false;
    await blocker.query("ROLLBACK").catch(() => undefined);
    blocker.release();
    await blockade.end();
  };
  try {
    await blocker.query("BEGIN");
    await blocker.query(sql, [...values]);
    return {
      stalled: (backends) => schedulerStalled(blockade, backends),
      stalledHolds: (relation, mode) =>
        schedulerStalledHolds(blockade, relation, mode),
      killStalled: async () =>
        (
          await blockade.query(
            `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'
                AND pid <> pg_backend_pid()`,
          )
        ).rowCount ?? 0,
      commit: async (sql, values) => {
        await blocker.query(sql, [...values]);
        await blocker.query("COMMIT");
        held = false;
        blocker.release();
        await blockade.end();
      },
      release,
    };
  } catch (failure) {
    await release();
    throw failure;
  }
}

async function schedulerStalledHolds(
  blockade: pg.Pool,
  relation: string,
  mode: string,
): Promise<boolean> {
  const held = await blockade.query<{ held: number }>(
    `SELECT count(*)::int AS held FROM pg_locks l
       JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE a.datname = current_database() AND a.wait_event_type = 'Lock'
        AND l.relation = $1::regclass AND l.mode = $2 AND l.granted`,
    [relation, mode],
  );
  return (held.rows[0]?.held ?? 0) > 0;
}

async function schedulerStalled(
  blockade: pg.Pool,
  backends: number,
): Promise<void> {
  for (
    let waitedMs = 0;
    waitedMs < schedulerStallWaitMsMax;
    waitedMs += schedulerStallAskMs
  ) {
    const found = await blockade.query<{ stalled: number }>(
      `SELECT count(*)::int AS stalled FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if ((found.rows[0]?.stalled ?? 0) >= backends) return;
    await delay(schedulerStallAskMs);
  }
  throw new Error(
    `scheduler harness: fewer than ${String(backends)} backends stalled, so a case is asserting against a race it never set up`,
  );
}

export function schedulerOutcome<Result>(
  running: Promise<Result>,
): Promise<Result | string> {
  return running.then(
    (result) => result,
    (failure: unknown) =>
      failure instanceof Error ? failure.message : String(failure),
  );
}

export interface EvaluationIdentityColumns {
  readonly cycle: number;
  readonly stage: number;
  readonly generation: number;
  readonly evaluator: number;
}

export async function schedulerEvaluationRequest(
  rig: SchedulerRig,
  project: SchedulerProject,
  label: string,
  identity: EvaluationIdentityColumns,
): Promise<string> {
  const request = `request-evaluation-${label}-${randomUUID()}`;
  await rig.harness.query(
    `INSERT INTO execution_request
       (tenant,project,request,authorizing_seq,effect_position,ticket,ticket_version,
        kind,capacity_account,configuration_revision,configuration_digest,
        input_bundle,input_bundle_digest)
     SELECT q.tenant,q.project,$4,q.authorizing_seq,q.effect_position+1,q.ticket,
            q.ticket_version,'SpawnEvaluation',q.capacity_account,
            q.configuration_revision,q.configuration_digest,
            q.input_bundle,q.input_bundle_digest
       FROM execution_request q
      WHERE q.tenant=$1 AND q.project=$2 AND q.request=$3`,
    [
      project.partition.tenant,
      project.partition.project,
      project.request,
      request,
    ],
  );
  await rig.harness.query(
    `INSERT INTO execution_request_task
       (tenant,project,request,task,kind,cycle,stage,generation,evaluator)
     VALUES ($1,$2,$3,$4,'Evaluation',$5,$6,$7,$8)`,
    [
      project.partition.tenant,
      project.partition.project,
      request,
      project.tasks + 1,
      identity.cycle,
      identity.stage,
      identity.generation,
      identity.evaluator,
    ],
  );
  return request;
}

export async function schedulerRivalRequest(
  rig: SchedulerRig,
  project: SchedulerProject,
  label: string,
): Promise<string> {
  const request = `request-rival-${label}-${randomUUID()}`;
  await rig.harness.query(
    `INSERT INTO execution_request
       (tenant,project,request,authorizing_seq,effect_position,ticket,ticket_version,
        kind,capacity_account,configuration_revision,configuration_digest,
        input_bundle,input_bundle_digest)
     SELECT q.tenant,q.project,$4,q.authorizing_seq,q.effect_position+1,q.ticket,
            q.ticket_version,'SpawnEvaluation',q.capacity_account,
            q.configuration_revision,q.configuration_digest,
            q.input_bundle,q.input_bundle_digest
       FROM execution_request q
      WHERE q.tenant=$1 AND q.project=$2 AND q.request=$3`,
    [
      project.partition.tenant,
      project.partition.project,
      project.request,
      request,
    ],
  );
  await rig.harness.query(
    `INSERT INTO execution_request_task
       (tenant,project,request,task,kind,cycle,stage,generation,evaluator)
     VALUES ($1,$2,$3,1,'Evaluation',1,1,1,1)`,
    [project.partition.tenant, project.partition.project, request],
  );
  return request;
}

export function schedulerIngressPool(): pg.Pool {
  return postgresHarnessRolePool(apiRole);
}
