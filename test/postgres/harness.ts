import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import type pg from "pg";
import type { ConfigurationOverrides } from "../../src/contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../../src/contract/configurationSelection.ts";
import { postgresAuthoring } from "../../src/adapters/postgres/authoring.ts";
import { postgresEvaluationStack } from "../../src/adapters/postgres/evaluationStack.ts";
import { postgresDomainConfigurationPrecondition } from "../../src/adapters/postgres/domainConfiguration.ts";

import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
  type CanonicalConfiguration,
  type AuthoringStore,
  type ReleaseAuthoring,
} from "../../src/interpreter/authoring.ts";
import {
  createTicketCommand,
  dispatchTicketCommand,
  reportTaskTerminalCommand,
  type TicketCommand,
} from "../../src/actor/command.ts";
import { encodeTicketCommand } from "../../src/generated/model-api.ts";
import { aDispatchSource, type Config } from "../../src/domain/config.ts";
import type { Entry } from "../../src/actor/journal.ts";
import { actorInit, journalStep } from "../../src/actor/state.ts";

import {
  plainAuthoring,
  plainDefinitionOf,
  plainPolicy,
  refinementInstance,
} from "../actor/harness.ts";
import {
  asDraftBrief,
  type DraftBrief,
} from "../../src/interpreter/ticketBrief.ts";

export const postgresHarnessBrief = asDraftBrief({
  title: "The one thing the harness ticket is for",
  intent: "Make the harness ticket do the one thing it is for.",
  links: ["https://example.test/harness"],
  branch: "refs/heads/harness",
});
import { id, reportedAt } from "../domain/fixtures.ts";
import { liveObligations } from "../../src/domain/ticket.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import { taskIdentityEquals, workTaskIdentity } from "../../src/domain/task.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import type {
  TaskIdentity,
  TaskTerminalReport,
  TicketGraph,
} from "../../src/domain/generated/modelTypes.ts";
import type { IdempotencyKeying } from "../../src/adapters/postgres/keying.ts";
import { postgresOperationInbox } from "../../src/adapters/postgres/operationInbox.ts";
import { postgresPool } from "../../src/adapters/postgres/pool.ts";
import { postgresExecutionSourceHistory } from "../../src/adapters/postgres/executionSourceHistory.ts";
import { postgresTicketBrief } from "../../src/adapters/postgres/ticketBrief.ts";
import { postgresTicketLandings } from "../../src/adapters/postgres/ticketLandings.ts";
import { postgresDependencyResults } from "../../src/adapters/postgres/dependencyDeliveries.ts";
import { postgresProjectRepositoryBinding } from "../../src/adapters/postgres/repositoryConfiguration.ts";
import { dependencyPinning } from "../../src/interpreter/dependencyDelivery.ts";
import { executionSourceObservation } from "../../src/interpreter/executionSourceObservation.ts";
import {
  unsourcedTicketReference,
  type ExecutionSourceObservationPort,
} from "../../src/interpreter/executionSource.ts";
import { postgresProjectDecision } from "../../src/adapters/postgres/projectDecision.ts";
import { postgresProjectDiscovery } from "../../src/adapters/postgres/projectDiscovery.ts";
import { postgresProjectStore } from "../../src/adapters/postgres/projectStore.ts";
import {
  apiRole,
  ticketServiceRole,
} from "../../src/adapters/postgres/schema/shared.ts";
import {
  asGitObjectId,
  asRepositoryId,
  type RepositoryId,
} from "../../src/interpreter/finalizer.ts";
import {
  memoryProjectAccess,
  type MemoryProjectAccess,
} from "./projectAccessMemory.ts";
import { executionSchedulerAuthorityKind } from "../../src/interpreter/executionScheduler.ts";
import { isCompletionTicketCommand } from "../../src/interpreter/projectCommand.ts";
import type { RepositoryConfigurationStore } from "../../src/interpreter/repositoryConfiguration.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
  asIdempotencyKey,
  asOperationId,
  asOperationTicketCommand,
  type OperationInbox,
  type OperationId,
  type Submission,
} from "../../src/interpreter/operationInbox.ts";
import type {
  DecisionInput,
  ProjectDiscovery,
} from "../../src/interpreter/projectDiscovery.ts";
import type { ProjectDecision } from "../../src/interpreter/projectDecision.ts";
import {
  projectWriterDecide,
  projectWriterLoad,
  projectWriterSpawnSourceRef,
  type ProjectMemory,
  type ProjectTicketWriter,
} from "../../src/interpreter/projectWriter.ts";
import type { ReworkCap } from "../../src/interpreter/reworkCap.ts";
import {
  asOwnerId,
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type Lease,
  type OwnerId,
  type Partition,
  type ProjectStore,
  type RecoveryEpoch,
} from "../../src/interpreter/projectStore.ts";

export async function postgresHarnessBinding(
  harness: PostgresHarness,
  partition: Partition,
): Promise<RepositoryId> {
  const bound = await harness.query(
    `SELECT repository FROM project_repository
      WHERE tenant=$1 AND project=$2 ORDER BY bound_at,repository LIMIT 1`,
    [partition.tenant, partition.project],
  );
  const held = bound[0]?.["repository"];
  if (typeof held === "string") return asRepositoryId(held);
  const repository = postgresHarnessRepository(partition);
  await harness.query(
    `INSERT INTO project_repository (tenant,project,repository,recovery_epoch,landing_kind,landing_mode,landing_policy)
       SELECT $1,$2,$3,epoch,'GitMerge','Push','Direct' FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1`,
    [partition.tenant, partition.project, repository],
  );
  return repository;
}

export function postgresHarnessRepository(partition: Partition): RepositoryId {
  return asRepositoryId(`repository-${partition.tenant}-${partition.project}`);
}

export function postgresHarnessBriefIn(repository: RepositoryId): DraftBrief {
  return { ...postgresHarnessBrief, repository };
}

export const postgresHarnessConfiguration = asCanonicalConfiguration(
  '{"brief":{"acceptanceCriteria":["The ticket is complete."],"constraints":[],"motivation":["The ticket should be completed."]},"image":"worker:v1","practices":[],"review":{"instructions":[]},"version":1,"work":{"instructions":[]},"worker":{"files":[],"mode":{"agent":"Claude","arguments":[],"type":"SingleAgent"},"setup":[]}}',
);

export const postgresHarnessUrlVar = "CHUG_PG_URL";

export function postgresHarnessUrl(): string {
  const url = process.env[postgresHarnessUrlVar];
  if (url === undefined || url === "") {
    throw new Error(
      `${postgresHarnessUrlVar} is unset; this suite is run by .chug/tasks/check-postgres.sh, which starts a server and sets it`,
    );
  }
  return url;
}

export function postgresHarnessRoleUrl(role: string): URL {
  const url = new URL(postgresHarnessUrl());
  url.searchParams.set("options", `-c role=${role}`);
  return url;
}

export function postgresHarnessRolePool(role: string): pg.Pool {
  return postgresPool(postgresHarnessRoleUrl(role).toString());
}

export interface PostgresTransaction {
  readonly query: (
    sql: string,
    values?: readonly unknown[],
  ) => Promise<readonly Record<string, unknown>[]>;
  readonly commit: () => Promise<void>;
  readonly rollback: () => Promise<void>;
}

export interface PostgresHarness {
  readonly pool: pg.Pool;
  readonly writerPool: pg.Pool;
  readonly store: ProjectStore;
  readonly inbox: OperationInbox;
  readonly discovery: ProjectDiscovery;
  readonly decisions: ProjectDecision;
  readonly authoring: AuthoringStore & RepositoryConfigurationStore;
  readonly access: MemoryProjectAccess;
  readonly query: (
    sql: string,
    values?: readonly unknown[],
  ) => Promise<readonly Record<string, unknown>[]>;
  readonly attemptAs: (
    role: string,
    sql: string,
  ) => Promise<string | undefined>;
  readonly begin: () => Promise<PostgresTransaction>;
  readonly close: () => Promise<void>;
}

export async function postgresHarnessOpen(): Promise<PostgresHarness> {
  const pool = postgresPool(postgresHarnessUrl());
  const writerPool = postgresHarnessRolePool(ticketServiceRole);
  const apiPool = postgresHarnessRolePool(apiRole);
  const provisioning = postgresProjectStore(pool);
  const store: ProjectStore = {
    ...postgresProjectStore(writerPool),
    establishRecoveryEpoch: (epoch) =>
      provisioning.establishRecoveryEpoch(epoch),
    createProject: (partition) => provisioning.createProject(partition),
    fence: (partition, lifecycle) => provisioning.fence(partition, lifecycle),
  };
  await postgresHarnessEpoch(store);
  if (
    (
      await postgresDomainConfigurationPrecondition(
        pool,
        refinementInstance,
      ).check(new AbortController().signal)
    ).met !== "Met"
  )
    throw new Error("postgres harness: domain configuration was refused");
  return {
    pool,
    writerPool,
    store,
    inbox: postgresOperationInbox(apiPool, postgresHarnessKeying()),
    discovery: postgresProjectDiscovery(writerPool),
    decisions: postgresProjectDecision(writerPool),
    authoring: postgresAuthoring(pool),
    access: memoryProjectAccess(),
    query: async (sql, values) =>
      (await pool.query(sql, values === undefined ? undefined : [...values]))
        .rows as readonly Record<string, unknown>[],
    attemptAs: (role, sql) => postgresHarnessAttemptAs(pool, role, sql),
    begin: () => postgresHarnessBegin(pool),
    close: async () => {
      await apiPool.end();
      await writerPool.end();
      await pool.end();
    },
  };
}

export function postgresHarnessDenial(object: string): RegExp {
  return new RegExp(`permission denied for \\w+ ${object}\\b`);
}

async function postgresHarnessAttemptAs(
  pool: pg.Pool,
  role: string,
  sql: string,
): Promise<string | undefined> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL ROLE ${role}`);
    const became = await client.query<{ whoami: string }>(
      "SELECT current_user AS whoami",
    );
    if (became.rows[0]?.whoami !== role) {
      throw new Error(
        `postgres harness: asking to be ${role} left the session as ${String(became.rows[0]?.whoami)}`,
      );
    }
    try {
      await client.query(sql);
      return undefined;
    } catch (refusal) {
      return refusal instanceof Error ? refusal.message : String(refusal);
    }
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
  }
}

export async function postgresHarnessEpoch(
  store: ProjectStore,
): Promise<RecoveryEpoch> {
  try {
    return await store.currentRecoveryEpoch();
  } catch {
    return store.establishRecoveryEpoch(postgresHarnessNewEpoch());
  }
}

export function postgresHarnessNewEpoch(): RecoveryEpoch {
  return asRecoveryEpoch(`epoch-${randomUUID()}`);
}

export function postgresHarnessPartition(label: string): Partition {
  return {
    tenant: asTenantId(`tenant-${label}-${randomUUID()}`),
    project: asProjectId(`project-${label}-${randomUUID()}`),
  };
}

export async function postgresHarnessExpire(
  harness: PostgresHarness,
  partition: Partition,
): Promise<void> {
  await harness.query(
    "UPDATE project SET lease_expires_at = now() - interval '1 second' WHERE tenant = $1 AND project = $2",
    [partition.tenant, partition.project],
  );
}

export function postgresHarnessTokenDigest(label: string): string {
  return label.padEnd(64, "0");
}

export function postgresHarnessOwner(label: string): OwnerId {
  return asOwnerId(`owner-${label}-${randomUUID()}`);
}

export async function postgresHarnessProject(
  store: ProjectStore,
  label: string,
  partition: Partition = postgresHarnessPartition(label),
): Promise<Partition> {
  await store.createProject(partition);
  return partition;
}

const postgresHarnessLeaseSecs = 60;

export async function postgresHarnessHeld(
  store: ProjectStore,
  partition: Partition,
  label: string,
): Promise<Lease> {
  const acquired = await store.acquire(
    partition,
    postgresHarnessOwner(label),
    postgresHarnessLeaseSecs,
  );
  if (acquired.acquired !== "Granted") {
    throw new Error(
      `postgres harness: the lease on ${partition.tenant}/${partition.project} for ${label} was ${acquired.acquired}`,
    );
  }
  return acquired.lease;
}

const postgresHarnessStallWaitMsMax = 5_000;

const postgresHarnessStallAskMs = 25;

export interface PostgresRowLock {
  readonly stalled: (backends: number) => Promise<void>;
  readonly release: () => Promise<void>;
}

export async function postgresHarnessRowLock(
  partition: Partition,
): Promise<PostgresRowLock> {
  const blockade = postgresPool(postgresHarnessUrl());
  const blocker = await blockade.connect();
  const release = async (): Promise<void> => {
    await blocker.query("ROLLBACK").catch(() => undefined);
    blocker.release();
    await blockade.end();
  };
  try {
    await blocker.query("BEGIN");
    await blocker.query(
      "SELECT tenant FROM project WHERE tenant = $1 AND project = $2 FOR UPDATE",
      [partition.tenant, partition.project],
    );
    return {
      stalled: (backends) => postgresHarnessStalled(blockade, backends),
      release,
    };
  } catch (failure) {
    await release();
    throw failure;
  }
}

export async function postgresHarnessStalled(
  blockade: pg.Pool,
  backends: number,
): Promise<void> {
  for (
    let waitedMs = 0;
    waitedMs < postgresHarnessStallWaitMsMax;
    waitedMs += postgresHarnessStallAskMs
  ) {
    const found = await blockade.query<{ stalled: number }>(
      `SELECT count(*)::int AS stalled FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if ((found.rows[0]?.stalled ?? 0) >= backends) return;
    await delay(postgresHarnessStallAskMs);
  }
  throw new Error(
    `postgres harness: fewer than ${String(backends)} backends stalled behind a lock, so a case is asserting against a race it never set up`,
  );
}

export function postgresHarnessHeldAtCommit(
  pool: pg.Pool,
  reached: () => void,
  gate: Promise<void>,
): pg.Pool {
  const connect = async (): Promise<pg.PoolClient> => {
    const client = await pool.connect();
    return new Proxy(client, {
      get(target, property) {
        if (property === "query")
          return async (text: unknown, ...rest: unknown[]) => {
            if (text === "COMMIT") {
              reached();
              await gate;
            }
            return (target.query as (...args: unknown[]) => unknown)(
              text,
              ...rest,
            );
          };
        const value: unknown = Reflect.get(target, property, target);
        if (typeof value !== "function") return value;
        const bound: unknown = (value as (...args: unknown[]) => unknown).bind(
          target,
        );
        return bound;
      },
    });
  };
  return { connect } as unknown as pg.Pool;
}

export async function postgresHarnessAdvisoryWaiting(
  harness: PostgresHarness,
): Promise<boolean> {
  const [row] = (await harness.query(
    `SELECT count(*)::int AS waiting FROM pg_locks
      WHERE locktype='advisory' AND NOT granted
        AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`,
  )) as readonly { waiting: number }[];
  return (row?.waiting ?? 0) > 0;
}

async function postgresHarnessBegin(
  pool: pg.Pool,
): Promise<PostgresTransaction> {
  const client = await pool.connect();
  await client.query("BEGIN");
  const finish = async (how: string): Promise<void> => {
    try {
      await client.query(how);
    } finally {
      client.release();
    }
  };
  return {
    query: async (sql, values) =>
      (await client.query(sql, values === undefined ? undefined : [...values]))
        .rows as readonly Record<string, unknown>[],
    commit: () => finish("COMMIT"),
    rollback: () => finish("ROLLBACK"),
  };
}

export const postgresHarnessKeyVersionFirst = "keying-one";

export const postgresHarnessKeyVersionLater = "keying-two";

export function postgresHarnessKeying(
  current = postgresHarnessKeyVersionFirst,
): IdempotencyKeying {
  return {
    current,
    versions: [
      postgresHarnessKeyVersionFirst,
      postgresHarnessKeyVersionLater,
    ].map((version) => ({ version, secret: `secret-for-${version}` })),
  };
}

export function postgresHarnessSubmission(
  partition: Partition,
  label: string,
  unique: string = randomUUID(),
): Submission {
  return {
    partition,
    operation: asOperationId(`operation-${label}-${unique}`),
    authority: {
      kind: asAuthorityKind("UserMutation"),
      subject: asAuthoritySubject(`subject-${label}`),
    },
    key: asIdempotencyKey(`key-${label}-${unique}`),
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: asOperationTicketCommand({
        type: "ResumeTicket",
        value: id(1),
      }),
    },
  };
}

export async function postgresHarnessResume(
  harness: PostgresHarness,
  partition: Partition,
  ticket: number,
  label: string,
): Promise<string> {
  const [desk] = (await harness.query(
    `SELECT action, authorizing_seq::int AS seq FROM native_action
      WHERE tenant=$1 AND project=$2 AND ticket=$3 AND state='Open'`,
    [partition.tenant, partition.project, ticket],
  )) as readonly { action: string; seq: number }[];
  if (desk === undefined)
    throw new Error(
      `postgres harness: ticket ${String(ticket)} has no open escalation`,
    );
  const accepted = await harness.inbox.accept({
    ...postgresHarnessSubmission(partition, label),
    command: {
      version: 1,
      command: "ResolveNativeAction",
      action: desk.action,
      authorizingSeq: desk.seq,
      resolution: "Resume",
    },
  });
  return accepted.accepted;
}

export async function postgresHarnessCompletion(
  harness: PostgresHarness,
  partition: Partition,
  operation: string,
  completion: TicketCommand,
): Promise<void> {
  if (!isCompletionTicketCommand(completion))
    throw new Error("postgres harness: that command is not a completion");
  const command = JSON.stringify({
    version: 1,
    command: "Decide",
    ticketCommand: encodeTicketCommand(completion),
  });
  const { tenant, project } = partition;
  const transaction = await harness.begin();
  try {
    const [claimed] = await transaction.query(
      `UPDATE project SET ingress_next = ingress_next + 1
        WHERE tenant = $1 AND project = $2
        RETURNING ingress_next - 1 AS ordinal, lifecycle_generation`,
      [tenant, project],
    );
    if (claimed === undefined)
      throw new Error("postgres harness: no project to complete in");
    await transaction.query(
      `INSERT INTO operation
         (tenant, project, operation, authority_kind, authority_subject, admission,
          key_version, key_digest, payload_digest, command, command_tag)
       VALUES ($1, $2, $3, $4, 'scheduler', 'CorrectnessReducing', 'scheduler-v1',
               encode(sha256(convert_to($3, 'UTF8')), 'hex'),
               encode(sha256(convert_to($5, 'UTF8')), 'hex'), $5, $6)`,
      [
        tenant,
        project,
        operation,
        executionSchedulerAuthorityKind,
        command,
        completion.type,
      ],
    );
    await transaction.query(
      `INSERT INTO decision_input
         (tenant, project, ordinal, input_kind, input_id, base_priority, lifecycle_generation)
       VALUES ($1, $2, $3, 'Operation', $4, 'Completion', $5)`,
      [
        tenant,
        project,
        claimed["ordinal"],
        operation,
        claimed["lifecycle_generation"],
      ],
    );
    await transaction.query(
      `INSERT INTO project_readiness (tenant, project, ready, generation)
       VALUES ($1, $2, true, 1)
       ON CONFLICT (tenant, project) DO UPDATE
         SET ready = true, generation = project_readiness.generation + 1`,
      [tenant, project],
    );
  } catch (failure) {
    await transaction.rollback();
    throw failure;
  }
  await transaction.commit();
}

export function postgresHarnessJournal(): readonly Entry[] {
  const released = journalStep(
    refinementInstance,
    actorInit(),
    createTicketCommand(plainDefinitionOf(1)),
    plainPolicy,
  );
  return journalStep(
    refinementInstance,
    released,
    dispatchTicketCommand(id(1), aDispatchSource),
    plainPolicy,
  ).journal;
}

export function postgresHarnessEntry(index: number): Entry {
  const entry = postgresHarnessJournal()[index];
  if (entry === undefined) {
    throw new Error(
      `postgres harness: the fixture journal has no entry ${String(index)}`,
    );
  }
  return entry;
}

export function postgresHarnessDecisionSubmission(
  partition: Partition,
  label: string,
  index: number,
  unique?: string,
): Submission {
  if (postgresHarnessEntry(index).event.type !== "TicketDispatched")
    throw new Error(
      "postgres harness: releases use postgresHarnessReleaseSubmission",
    );
  return {
    ...postgresHarnessSubmission(partition, label, unique),
    command: {
      version: 1,
      command: "ManualDispatch",
      ticket: id(1),
      expectedTicketVersion: index,
    },
  };
}

export async function postgresHarnessReleaseSubmission(
  harness: PostgresHarness,
  partition: Partition,
  label: string,
  authoring: ReleaseAuthoring = plainAuthoring,
  canonical: CanonicalConfiguration = postgresHarnessConfiguration,
  overrides?: ConfigurationOverrides,
  selection?: ConfigurationSelection,
): Promise<Submission> {
  const revision = asConfigurationRevisionId(`config-${label}-${randomUUID()}`);
  const base = postgresHarnessSubmission(partition, label);
  const authority = base.authority;
  await harness.authoring.createConfiguration({
    partition,
    authority,
    revision,
    canonical,
  });
  const initialized = await harness.authoring.initializeDraft(
    partition,
    revision,
    100,
  );
  if (initialized === undefined || initialized === "PolicyUnavailable")
    throw new Error("postgres harness: release draft was not initialized");
  const created = await harness.authoring.createDraft({
    partition,
    authority,
    configurationRevision: revision,
    configurationDigest: initialized.configuration.digest,
    expectedProjectSequence: initialized.projectSequence,
    authoring,
    brief: postgresHarnessBriefIn(
      await postgresHarnessBinding(harness, partition),
    ),
    ...(overrides === undefined ? {} : { overrides }),
    ...(selection === undefined ? {} : { selection }),
  });
  if (created.created !== "Created")
    throw new Error("postgres harness: release draft was not created");
  return {
    ...base,
    command: {
      version: 1,
      command: "ReleaseDraft",
      ticket: created.draft.ticket,
      authoringVersion: created.draft.authoringVersion,
      configurationRevision: revision,
    },
  };
}

export async function postgresHarnessAccept(
  inbox: OperationInbox,
  submission: Submission,
): Promise<DecisionInput> {
  const accepted = await inbox.accept(submission);
  if (accepted.accepted !== "Accepted") {
    throw new Error(
      `postgres harness: the acceptance was ${accepted.accepted}`,
    );
  }
  return {
    partition: submission.partition,
    ordinal: accepted.operation.ordinal,
    deferredPasses: 0,
    priority: "Ordinary",
    source: {
      kind: "Operation",
      operation: submission.operation,
      command: submission.command,
      ticketCommand:
        submission.command.command === "Decide"
          ? submission.command.ticketCommand
          : createTicketCommand(plainDefinitionOf(1)),
    },
  };
}

export function postgresHarnessInputOperation(
  input: DecisionInput,
): OperationId {
  return input.source.operation;
}

export function postgresHarnessAccepted(
  harness: PostgresHarness,
  partition: Partition,
  label: string,
  index: number,
  authoring: ReleaseAuthoring = plainAuthoring,
  canonical: CanonicalConfiguration = postgresHarnessConfiguration,
  overrides?: ConfigurationOverrides,
  selection?: ConfigurationSelection,
): Promise<DecisionInput> {
  return (async () => {
    const submission =
      index === 0
        ? await postgresHarnessReleaseSubmission(
            harness,
            partition,
            label,
            authoring,
            canonical,
            overrides,
            selection,
          )
        : postgresHarnessDecisionSubmission(partition, label, index);
    const accepted = await harness.inbox.accept(submission);
    if (accepted.accepted !== "Accepted")
      throw new Error(
        `postgres harness: the acceptance was ${accepted.accepted}`,
      );
    const input = await harness.discovery.next(partition, 300);
    if (input === undefined)
      throw new Error("postgres harness: accepted input was not discoverable");
    return input;
  })();
}

export async function postgresHarnessCommitted(
  harness: PostgresHarness,
  memory: ProjectMemory,
): Promise<readonly Entry[]> {
  const loaded = await harness.store.load(memory.lease);
  if (loaded.parsed !== "Ok")
    throw new Error("postgres harness: the committed journal did not load");
  return loaded.value.map((row) => row.entry);
}

export function postgresHarnessReport(
  graph: TicketGraph,
  task: TaskIdentity,
  verdict: "Pass" | "Fail" = "Pass",
): TaskTerminalReport {
  const report = reportedAt(task, verdict);
  if (report.type === "TerminalFailureReport") return report;
  const ticket = ticketAt(graph, asTicketId(task.value.ticket));
  const owed = liveObligations(ticket).find((each) =>
    taskIdentityEquals(each.task, task),
  );
  if (owed === undefined)
    throw new Error("postgres harness: the ticket owes that task nothing");
  return {
    ...report,
    value: {
      ...report.value,
      ...(report.type === "WorkResultReport"
        ? { acceptedSourceRef: projectWriterSpawnSourceRef(ticket.state) }
        : {}),
      result: { ...report.value.result, obligation: owed },
    },
  } as TaskTerminalReport;
}

export const postgresHarnessObservedCommit = asGitObjectId("a".repeat(40));

export const harnessReworkCap: ReworkCap = { cyclesMax: 2 };

export function postgresHarnessWriter(
  harness: PostgresHarness,
  config: Config = refinementInstance,
): ProjectTicketWriter {
  return {
    config,
    rework: harnessReworkCap,
    store: harness.store,
    decisions: harness.decisions,
    executionSources: {
      observe: (request) =>
        Promise.resolve({
          observed: "Source",
          source:
            request.repository === undefined
              ? { reference: unsourcedTicketReference }
              : {
                  reference: aDispatchSource,
                  repository: request.repository,
                  commit: postgresHarnessObservedCommit,
                },
        }),
      spawnSource: (request) =>
        executionSourceObservation(
          {
            binding: () => {
              throw new Error("postgres harness: a spawn reads no binding");
            },
          },
          {
            observeTarget: () => {
              throw new Error("postgres harness: a spawn reads no remote");
            },
          },
          postgresExecutionSourceHistory(harness.writerPool),
          {
            ancestry: () => {
              throw new Error("postgres harness: a spawn asks no ancestry");
            },
          },
        ).spawnSource(request),
    },
    ticketBriefs: postgresTicketBrief(harness.writerPool),
    projectArtifacts: {
      readArtifact: () => {
        throw new Error("postgres harness: a fixture brief names no image");
      },
    },
    dependencyPinning: dependencyPinning({
      results: postgresDependencyResults(harness.writerPool),
      landings: postgresTicketLandings(harness.writerPool),
      bindings: postgresProjectRepositoryBinding(harness.writerPool),
      ancestry: { ancestry: () => Promise.resolve("Unknown") },
    }),
    stacks: postgresEvaluationStack(harness.writerPool),
  };
}

export async function postgresHarnessHistory(
  harness: PostgresHarness,
  partition: Partition,
  label: string,
  count: number,
  authoring: ReleaseAuthoring = plainAuthoring,
  canonical: CanonicalConfiguration = postgresHarnessConfiguration,
  overrides?: ConfigurationOverrides,
  config: Config = refinementInstance,
  selection?: ConfigurationSelection,
): Promise<ProjectMemory> {
  const writer = postgresHarnessWriter(harness, config);
  let memory = await projectWriterLoad(
    writer,
    await postgresHarnessHeld(harness.store, partition, label),
  );
  for (let index = 0; index < count; index++) {
    const item = await postgresHarnessAccepted(
      harness,
      partition,
      `${label}-${String(index)}`,
      index,
      authoring,
      canonical,
      overrides,
      selection,
    );
    const step = await projectWriterDecide(writer, memory, item);
    if (step.decided.decided !== "Committed") {
      throw new Error(
        `postgres harness: decision ${String(index)} was ${step.decided.decided}`,
      );
    }
    memory = step.memory;
  }
  return memory;
}

const postgresHarnessDecisionsMax = 16;

export interface PostgresHarnessDrained {
  readonly memory: ProjectMemory;
  readonly decided: readonly string[];
}

export async function postgresHarnessDrain(
  harness: PostgresHarness,
  partition: Partition,
  memory: ProjectMemory,
  config: Config = refinementInstance,
  executionSources?: ExecutionSourceObservationPort,
): Promise<PostgresHarnessDrained> {
  const writer = {
    ...postgresHarnessWriter(harness, config),
    ...(executionSources === undefined ? {} : { executionSources }),
  };
  let carried = memory;
  const decided: string[] = [];
  for (let drained = 0; drained < postgresHarnessDecisionsMax; drained++) {
    const input = await harness.discovery.next(partition, 300);
    if (input === undefined) return { memory: carried, decided };
    const step = await projectWriterDecide(writer, carried, input);
    decided.push(step.decided.decided);
    carried = step.memory;
  }
  throw new Error(
    "postgres harness: the project queue did not drain within its bound",
  );
}

export async function postgresHarnessEvaluationSpawned(
  harness: PostgresHarness,
  label: string,
  executionSources: ExecutionSourceObservationPort,
): Promise<Partition> {
  const partition = await postgresHarnessProject(harness.store, label);
  const memory = await postgresHarnessHistory(
    harness,
    partition,
    label,
    postgresHarnessJournal().length,
  );
  await postgresHarnessCompletion(
    harness,
    partition,
    `operation-${label}-${randomUUID()}`,
    reportTaskTerminalCommand(
      postgresHarnessReport(memory.graph, workTaskIdentity(1, 1), "Pass"),
    ),
  );
  const { decided } = await postgresHarnessDrain(
    harness,
    partition,
    memory,
    refinementInstance,
    executionSources,
  );
  if (decided.some((each) => each !== "Committed"))
    throw new Error(
      `postgres harness: an input after the work cycle was ${decided.join(", ")}`,
    );
  return partition;
}

export const postgresHarnessSelectorContext = {
  version: 2,
  observedAt: "2026-08-20T12:00:00.000Z",
  observedAtEpochMs: 1_777_000_000_000,
  reviewFeedback: [],
  activeWork: { queued: 0, admitted: 0, launching: 0, running: 0 },
  capacity: {
    account: "project",
    accountMaximum: 1,
    accountActive: 0,
    accountReservationDeficit: 0,
    clusterSlotsMax: 1,
    clusterActive: 0,
  },
  backlog: {
    project: { queued: 0, ceiling: 10 },
    installation: { queued: 0, ceiling: 100 },
  },
} as const;
