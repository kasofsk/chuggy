import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { sessionAttemptMint } from "../../src/adapters/crypto/sessionAttemptMint.ts";
import { postgresProjectRepositoryBinding } from "../../src/adapters/postgres/repositoryConfiguration.ts";
import { poolPlaneRole } from "../../src/adapters/postgres/schema.ts";
import { personalRunnerClaimHoldSecsMax } from "../../src/adapters/postgres/schema/migrations/228-personal-runner-claim-hold.ts";
import {
  postgresWorkerPoolAssignments,
  postgresWorkerPoolRunners,
} from "../../src/adapters/postgres/workerPool.ts";
import { postgresWorkerPoolSessions } from "../../src/adapters/postgres/workerPoolSessions.ts";
import { workerContractRelease } from "../../src/contract/workerContract.ts";
import {
  executionSchedulerDefaults,
  type ExecutionRoutes,
  type FencedAttempt,
} from "../../src/interpreter/executionScheduler.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import { memberAuthority } from "../../src/interpreter/projectAccess.ts";
import { asProjectId } from "../../src/interpreter/projectStore.ts";
import type { ProjectMemory } from "../../src/interpreter/projectWriter.ts";
import {
  workerPoolReconcile,
  type PersonalRunnerIdentity,
  type WorkerPoolPollSettings,
  type WorkerPoolPorts,
} from "../../src/interpreter/workerPool.ts";
import {
  projectAccessListingUnasked,
  projectAccessSiteRefused,
} from "../interpreter/projectAccessFixture.ts";
import { workerContractPeerNaming } from "../interpreter/workerContractPeerFixture.ts";
import { postgresHarnessDrain, postgresHarnessRolePool } from "./harness.ts";
import {
  schedulerClaimFor,
  schedulerFurtherTicket,
  schedulerInCluster,
  schedulerInvocation,
  schedulerOwner,
  schedulerProject,
  schedulerReport,
  schedulerRigOpen,
  schedulerRuntime,
  type SchedulerProject,
} from "./schedulerHarness.ts";
import { poolRoutes } from "./schedulerPoolsHarness.ts";

const rig = await schedulerRigOpen();
const planePool = postgresHarnessRolePool(poolPlaneRole);

after(async () => {
  await planePool.end();
  await rig.close();
});

const leaseSecs = 300;

const settings: WorkerPoolPollSettings = {
  leaseSecs,
  cpuMillis: 500,
  memoryMib: 256,
  assignmentsPerPollMax: 4,
  heldMax: 8,
  sessionsPerPollMax: 1,
  sessionsHeldMax: 1,
  deadlineSecs: 600,
  callbackUrl: "https://plane.invalid/v1/ticket-execution",
  pollIntervalMs: 1,
  pollsMax: 1,
  imageHosts: new Map(),
};

const ports: WorkerPoolPorts = {
  assignments: postgresWorkerPoolAssignments(planePool),
  runners: postgresWorkerPoolRunners(planePool),
  access: {
    authorize: (principal) => Promise.resolve(memberAuthority(principal)),
    authorizeTenant: () => Promise.resolve(undefined),
    authorizeSite: projectAccessSiteRefused,
    readableProjects: projectAccessListingUnasked,
  },
  sessions: {
    store: postgresWorkerPoolSessions(planePool),
    bindings: postgresProjectRepositoryBinding(planePool),
    bearers: sessionAttemptMint(),
  },
  mint: () => randomUUID(),
};

type HoldRunner = PersonalRunnerIdentity & { readonly kind: "Personal" };

interface HoldTicket {
  readonly project: SchedulerProject;
  readonly ticket: number;
  readonly request: string;
}

interface HoldRig {
  readonly project: SchedulerProject;
  readonly tickets: readonly HoldTicket[];
  readonly owner: string;
  readonly runner: HoldRunner;
  readonly attempts: Map<string, FencedAttempt>;
  memory: ProjectMemory;
}

type HoldTaken = {
  readonly tenant: string;
  readonly project: string;
  readonly ticket: number;
  readonly kind: string;
  readonly execution: string;
};

async function holdRegistered(
  held: Pick<HoldRig, "owner">,
  project: SchedulerProject,
  request: string,
  routes: ExecutionRoutes,
): Promise<void> {
  const registered = await rig.store.registerSpawn(
    await schedulerClaimFor(
      rig,
      project.partition,
      request,
      schedulerOwner("claim-hold"),
    ),
    executionSchedulerDefaults.nTasks,
    routes,
  );
  assert.equal(registered.registered, "Registered");
  await rig.harness.query(
    `UPDATE execution SET owner=$4
      WHERE tenant=$1 AND project=$2 AND source_request=$3`,
    [project.partition.tenant, project.partition.project, request, held.owner],
  );
}

async function holdOpened(
  held: HoldRig,
  project: SchedulerProject = held.project,
  invoked = true,
): Promise<{ execution: string; attempt: FencedAttempt }> {
  const admitted = await rig.store.admit(project.cluster);
  if (admitted.admitted !== "Admitted")
    throw new Error(`claim hold suite: admission was ${admitted.admitted}`);
  const opened = await rig.store.openAttempt({
    partition: project.partition,
    execution: admitted.execution,
    epoch: project.epoch,
    leaseSecs,
    retriesMax: 3,
    placementBackoffSecs: 1,
    runtime: schedulerRuntime,
  });
  if (opened.opened !== "Opened")
    throw new Error(`claim hold suite: opening was ${opened.opened}`);
  held.attempts.set(admitted.execution, opened.attempt);
  if (invoked) await holdInvoked(held, admitted.execution);
  return { execution: admitted.execution, attempt: opened.attempt };
}

async function holdInvoked(held: HoldRig, execution: string): Promise<void> {
  const attempt = held.attempts.get(execution);
  assert.ok(attempt !== undefined);
  assert.ok(await rig.store.attemptInvoked(attempt, schedulerInvocation));
}

async function holdRunnerPlanted(
  held: Pick<HoldRig, "owner" | "tickets">,
  label: string,
): Promise<HoldRunner> {
  const [first] = held.tickets;
  assert.ok(first !== undefined);
  const runner: HoldRunner = {
    kind: "Personal",
    tenant: first.project.partition.tenant,
    owner: asPrincipal(held.owner),
    principal: asPrincipal(`https://issuer.invalid#${label}-${randomUUID()}`),
  };
  await rig.harness.query(
    `INSERT INTO personal_runner(tenant,owner,capabilities,principal,client_id,executions_polled_at)
      SELECT $1,$2,ARRAY['Platform:'||(x.requirement_value->>'operatingSystem')||':'
                         ||(x.requirement_value->>'architecture')],$4,$5,now()
        FROM execution x WHERE x.tenant=$1 AND x.project=$3 LIMIT 1`,
    [
      runner.tenant,
      runner.owner,
      first.project.partition.project,
      runner.principal,
      `chuggy-personal-${randomUUID()}`,
    ],
  );
  for (const project of new Set(
    held.tickets.map((ticket) => ticket.project.partition.project),
  ))
    await rig.harness.query(
      `INSERT INTO personal_runner_project(tenant,owner,project) VALUES($1,$2,$3)
        ON CONFLICT DO NOTHING`,
      [runner.tenant, runner.owner, project],
    );
  return runner;
}

const holdCapacity = { slotsMax: 16, reserved: 0, maximum: 16, tasks: 1 };

async function holdDispatched(label: string, count: number): Promise<HoldRig> {
  const project = await schedulerProject(rig, label, holdCapacity);
  const tickets: HoldTicket[] = [
    { project, ticket: project.ticket, request: project.request },
  ];
  let memory = project.memory;
  if (count > 1) {
    const further = await schedulerFurtherTicket(
      rig,
      project,
      memory,
      `${label}-second`,
      1,
    );
    memory = further.memory;
    tickets.push({ project, ticket: further.ticket, request: further.request });
  }
  if (count > 2) {
    const beside = await schedulerProject(
      rig,
      `${label}-beside`,
      holdCapacity,
      undefined,
      {
        tenant: project.partition.tenant,
        project: asProjectId(`project-${label}-beside-${randomUUID()}`),
      },
    );
    tickets.push({
      project: beside,
      ticket: beside.ticket,
      request: beside.request,
    });
  }
  assert.equal(tickets.length, count);
  const owner = `https://issuer.invalid#${label}-owner-${randomUUID()}`;
  for (const ticket of tickets)
    await holdRegistered({ owner }, ticket.project, ticket.request, poolRoutes);
  const held: HoldRig = {
    project,
    tickets,
    owner,
    runner: await holdRunnerPlanted({ owner, tickets }, label),
    attempts: new Map(),
    memory,
  };
  for (const ticket of tickets) await holdOpened(held, ticket.project);
  return held;
}

async function holdPolled(
  held: HoldRig,
  runner: HoldRunner,
  wanted: number,
): Promise<{
  taken: { ticket: number; kind: string; execution: string }[];
  jobsWaiting: boolean | undefined;
}> {
  const answered = await workerPoolReconcile(
    ports,
    runner,
    { jobs: [], sessions: [] },
    {
      wanted,
      wantedSessions: 0,
      memoryRoomMib: 1_048_576,
      contract: workerContractPeerNaming(workerContractRelease),
    },
    settings,
  );
  const named = answered.assignments.map(({ assignment }) => assignment);
  const rows = (await rig.harness.query(
    `SELECT x.tenant, x.project, x.ticket::int AS ticket, q.kind, x.execution
       FROM execution_attempt a
       JOIN execution x
         ON x.tenant=a.tenant AND x.project=a.project AND x.execution=a.execution
       JOIN execution_request q
         ON q.tenant=x.tenant AND q.project=x.project AND q.request=x.source_request
      WHERE a.assignment=ANY($1::text[])
      ORDER BY array_position($1::text[], a.assignment)`,
    [named],
  )) as readonly HoldTaken[];
  assert.equal(rows.length, named.length);
  return {
    taken: rows.map((row) => ({
      ticket: held.tickets.findIndex(
        (each) =>
          each.project.partition.tenant === row.tenant &&
          each.project.partition.project === row.project &&
          each.ticket === row.ticket,
      ),
      kind: row.kind,
      execution: row.execution,
    })),
    jobsWaiting: answered.jobsWaiting,
  };
}

async function holdTakes(
  held: HoldRig,
  wanted: number,
  runner: HoldRunner = held.runner,
): Promise<{ ticket: number; kind: string }[]> {
  const { taken } = await holdPolled(held, runner, wanted);
  return taken.map(({ ticket, kind }) => ({ ticket, kind }));
}

async function holdPassed(held: HoldRig, execution: string): Promise<void> {
  const attempt = held.attempts.get(execution);
  assert.ok(attempt !== undefined);
  const settled = await rig.store.terminalize(schedulerReport(attempt, "Pass"));
  assert.equal(settled.terminalized, "Terminalized");
}

async function holdAnswered(held: HoldRig): Promise<void> {
  held.memory = (
    await postgresHarnessDrain(rig.harness, held.project.partition, held.memory)
  ).memory;
}

function holdTicket(held: HoldRig, index: number): HoldTicket {
  const ticket = held.tickets[index];
  assert.ok(ticket !== undefined);
  return ticket;
}

async function holdEvaluationRequest(
  held: HoldRig,
  index: number,
): Promise<string> {
  const { project, ticket } = holdTicket(held, index);
  const open = (await rig.harness.query(
    `SELECT request FROM execution_request
      WHERE tenant=$1 AND project=$2 AND ticket=$3
        AND kind='SpawnEvaluation' AND state='Open'`,
    [project.partition.tenant, project.partition.project, ticket],
  )) as readonly { request: string }[];
  assert.equal(open.length, 1);
  const [only] = open;
  assert.ok(only !== undefined);
  return only.request;
}

async function holdWorkDone(held: HoldRig, index: number): Promise<void> {
  const { project, request } = holdTicket(held, index);
  const [work] = (await rig.harness.query(
    `SELECT execution FROM execution
      WHERE tenant=$1 AND project=$2 AND source_request=$3`,
    [project.partition.tenant, project.partition.project, request],
  )) as readonly { execution: string }[];
  assert.ok(work !== undefined);
  await holdPassed(held, work.execution);
}

async function holdEvaluationRegistered(
  held: HoldRig,
  index: number,
  routes: ExecutionRoutes = poolRoutes,
): Promise<void> {
  await holdAnswered(held);
  await holdRegistered(
    held,
    held.project,
    await holdEvaluationRequest(held, index),
    routes,
  );
}

async function holdFirstWorkClaimed(held: HoldRig): Promise<void> {
  assert.deepEqual(await holdTakes(held, 1), [
    { ticket: 0, kind: "SpawnWork" },
  ]);
  await holdWorkDone(held, 0);
}

async function holdPlanted(
  statement: string,
  values: readonly unknown[],
): Promise<void> {
  const transaction = await rig.harness.begin();
  try {
    await transaction.query("SET LOCAL session_replication_role=replica");
    await transaction.query(statement, values);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

const holdSecondWork = [{ ticket: 1, kind: "SpawnWork" }];

test("a runner whose freed room waits takes nothing until its started ticket's next stage is invoked, and then takes that stage rather than another ticket's work", async () => {
  const held = await holdDispatched("claim-hold-invoked", 2);
  await holdFirstWorkClaimed(held);
  assert.deepEqual(await holdPolled(held, held.runner, 1), {
    taken: [],
    jobsWaiting: false,
  });
  await holdAnswered(held);
  assert.deepEqual(await holdTakes(held, 1), []);
  await holdRegistered(
    held,
    held.project,
    await holdEvaluationRequest(held, 0),
    poolRoutes,
  );
  assert.deepEqual(await holdTakes(held, 1), []);
  const evaluation = await holdOpened(held, held.project, false);
  assert.deepEqual(await holdPolled(held, held.runner, 1), {
    taken: [],
    jobsWaiting: false,
  });
  await holdInvoked(held, evaluation.execution);
  const { taken } = await holdPolled(held, held.runner, 1);
  assert.deepEqual(taken, [
    { ticket: 0, kind: "SpawnEvaluation", execution: evaluation.execution },
  ]);
});

test("a poll wanting two with one completion holding takes at most one unstarted ticket's attempt", async () => {
  const held = await holdDispatched("claim-hold-two", 3);
  await holdFirstWorkClaimed(held);
  assert.deepEqual(await holdTakes(held, 2), holdSecondWork);
});

test("a hold ends once the next stage is registered on another architecture, and the runner takes the second ticket's work", async () => {
  const held = await holdDispatched("claim-hold-architecture", 2);
  await holdFirstWorkClaimed(held);
  await holdEvaluationRegistered(held, 0);
  assert.deepEqual(await holdTakes(held, 1), []);
  await holdPlanted(
    `UPDATE execution x
        SET requirement_value=jsonb_set(x.requirement_value,'{architecture}',
              to_jsonb(CASE x.requirement_value->>'architecture'
                       WHEN 'Amd64' THEN 'Arm64' ELSE 'Amd64' END))
       FROM execution_request q
      WHERE q.tenant=x.tenant AND q.project=x.project AND q.request=x.source_request
        AND x.tenant=$1 AND x.project=$2 AND q.kind='SpawnEvaluation'`,
    [held.project.partition.tenant, held.project.partition.project],
  );
  assert.deepEqual(await holdTakes(held, 1), holdSecondWork);
});

test("a hold ends once the next stage is registered in the cluster rather than on a pool, and the runner takes the second ticket's work", async () => {
  const held = await holdDispatched("claim-hold-in-cluster", 2);
  await holdFirstWorkClaimed(held);
  await holdEvaluationRegistered(held, 0, schedulerInCluster);
  assert.deepEqual(await holdTakes(held, 1), holdSecondWork);
});

test("a hold ends once its completion is answered with no next stage, and the runner takes the second ticket's work", async () => {
  const held = await holdDispatched("claim-hold-answered", 2);
  await holdFirstWorkClaimed(held);
  await holdEvaluationRegistered(held, 0);
  const evaluation = await holdOpened(held);
  assert.deepEqual(await holdTakes(held, 1), [
    { ticket: 0, kind: "SpawnEvaluation" },
  ]);
  await holdPassed(held, evaluation.execution);
  assert.deepEqual(await holdTakes(held, 1), []);
  await holdAnswered(held);
  const spawned = (await rig.harness.query(
    `SELECT count(*)::int AS open FROM execution_request
      WHERE tenant=$1 AND project=$2 AND ticket=$3 AND state='Open'`,
    [
      held.project.partition.tenant,
      held.project.partition.project,
      holdTicket(held, 0).ticket,
    ],
  )) as readonly { open: number }[];
  assert.deepEqual(spawned, [{ open: 0 }]);
  assert.deepEqual(await holdTakes(held, 1), holdSecondWork);
});

test(`a hold ends ${String(personalRunnerClaimHoldSecsMax)} seconds after its attempt ended though its completion is still unanswered`, async () => {
  const held = await holdDispatched("claim-hold-cap", 2);
  await holdFirstWorkClaimed(held);
  assert.deepEqual(await holdTakes(held, 1), []);
  await holdPlanted(
    `UPDATE execution_attempt
        SET ended_at=now()-make_interval(secs=>$3::double precision)
      WHERE tenant=$1 AND pool=$2 AND state='Reported'`,
    [held.runner.tenant, held.runner.owner, personalRunnerClaimHoldSecsMax + 1],
  );
  const pending = (await rig.harness.query(
    `SELECT count(*)::int AS pending FROM decision_input
      WHERE tenant=$1 AND project=$2 AND state='Pending'
        AND base_priority='Completion'`,
    [held.project.partition.tenant, held.project.partition.project],
  )) as readonly { pending: number }[];
  assert.deepEqual(pending, [{ pending: 1 }]);
  assert.deepEqual(await holdTakes(held, 1), holdSecondWork);
});

test("a started ticket's attempt is claimed while another completion holds", async () => {
  const held = await holdDispatched("claim-hold-started", 3);
  assert.deepEqual(await holdTakes(held, 2), [
    { ticket: 0, kind: "SpawnWork" },
    { ticket: 1, kind: "SpawnWork" },
  ]);
  await holdWorkDone(held, 1);
  await holdEvaluationRegistered(held, 1);
  await holdOpened(held);
  await holdWorkDone(held, 0);
  assert.deepEqual(await holdTakes(held, 1), [
    { ticket: 1, kind: "SpawnEvaluation" },
  ]);
  assert.deepEqual(await holdTakes(held, 1), []);
});

test("a hold on one of the owner's runners leaves another of their runners with room to take new work", async () => {
  const held = await holdDispatched("claim-hold-other-runner", 2);
  await holdFirstWorkClaimed(held);
  assert.deepEqual(await holdTakes(held, 1), []);
  const other = await holdRunnerPlanted(held, "claim-hold-other-runner-second");
  assert.deepEqual(await holdTakes(held, 1, other), holdSecondWork);
});
