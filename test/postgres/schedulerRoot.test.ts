import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";

import { schedulerRole } from "../../src/adapters/postgres/schema.ts";
import { asConfigurationRevisionId } from "../../src/interpreter/authoring.ts";
import { asRepositoryId } from "../../src/interpreter/finalizer.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
} from "../../src/interpreter/operationInbox.ts";
import type {
  Partition,
  RecoveryEpoch,
} from "../../src/interpreter/projectStore.ts";
import {
  postgresHarnessConfiguration,
  postgresHarnessOpen,
  postgresHarnessProject,
  postgresHarnessUrl,
  type PostgresHarness,
} from "./harness.ts";
import {
  schedulerRootSessionLaunch,
  schedulerRootSessions,
} from "./schedulerRootPorts.ts";

const execute = promisify(execFile);

const schedulerRootKeyDirectory = mkdtempSync(
  join(tmpdir(), "scheduler-root-key-"),
);
const schedulerRootKeyFile = join(schedulerRootKeyDirectory, "key");
writeFileSync(schedulerRootKeyFile, "scheduler-root-key\n");

let harness: PostgresHarness;
let epoch: RecoveryEpoch;
let configurationPartition: Partition;
let configurationRevision: string;
let configurationDigest: string;
before(async () => {
  harness = await postgresHarnessOpen();
  epoch = await harness.store.currentRecoveryEpoch();
  configurationPartition = await postgresHarnessProject(
    harness.store,
    "scheduler-root-configuration",
  );
  configurationRevision = asConfigurationRevisionId("scheduler-root-config");
  const created = await harness.authoring.createConfiguration({
    partition: configurationPartition,
    authority: {
      kind: asAuthorityKind("User"),
      subject: asAuthoritySubject("author"),
    },
    revision: asConfigurationRevisionId(configurationRevision),
    canonical: postgresHarnessConfiguration,
  });
  if (created.created !== "Created")
    throw new Error("scheduler root configuration was not created");
  configurationDigest = created.revision.digest;
});

function schedulerRootBindingProgram(partition: Partition): string {
  return `
    const roots = await import('./src/roots/controlPlane.ts');
    const pools = await import('./src/adapters/postgres/pool.ts');
    const ports = await import('./test/postgres/schedulerRootPorts.ts');
    const pool = pools.postgresPool(${JSON.stringify(schedulerRootUrl())});
    const sessions = roots.schedulerProcessRootSessions(pool, ports.schedulerRootSessions);
    let read;
    try {
      read = { binding: await sessions.bindings.binding(${JSON.stringify(partition)}) };
    } catch (failure) {
      read = { refused: failure.message };
    }
    await pool.end();
    process.stdout.write(JSON.stringify(read));
  `;
}

function schedulerRootPoolsProgram(
  partition: Partition,
  owner: string,
): string {
  return `
    const roots = await import('./src/roots/controlPlane.ts');
    const pools = await import('./src/adapters/postgres/pool.ts');
    const ports = await import('./test/postgres/schedulerRootPorts.ts');
    const pool = pools.postgresPool(${JSON.stringify(schedulerRootUrl())});
    const { accessAuthorityComposed } = await import('./src/roots/accessAuthority.ts');
    const service = roots.schedulerProcessRootService(pool, ports.schedulerRootService, accessAuthorityComposed(ports.schedulerRootAccess(${JSON.stringify(schedulerRootKeyFile)})).reading.access);
    const runners = await service.workerPools
      .personal(${JSON.stringify(partition)}, ${JSON.stringify(owner)})
      .finally(() => pool.end());
    const asked = await service.access
      .authorize(${JSON.stringify(owner)}, ${JSON.stringify(partition)}, 'Read')
      .then(() => 'answered', (failure) => failure.name + ': ' + failure.message);
    process.stdout.write(JSON.stringify({ runners, asked }));
  `;
}

function schedulerRootConfigurationProgram(): string {
  return `
    const roots = await import('./src/roots/controlPlane.ts');
    const pools = await import('./src/adapters/postgres/pool.ts');
    const ports = await import('./test/postgres/schedulerRootPorts.ts');
    const pool = pools.postgresPool(${JSON.stringify(schedulerRootUrl())});
    const { accessAuthorityComposed } = await import('./src/roots/accessAuthority.ts');
    const service = roots.schedulerProcessRootService(pool, ports.schedulerRootService, accessAuthorityComposed(ports.schedulerRootAccess(${JSON.stringify(schedulerRootKeyFile)})).reading.access);
    const read = await service.configurations.configuration(
      ${JSON.stringify(configurationPartition)},
      {
        configurationRevision: ${JSON.stringify(configurationRevision)},
        configurationDigest: ${JSON.stringify(configurationDigest)},
      },
    );
    await pool.end();
    process.stdout.write(JSON.stringify(read));
  `;
}
after(async () => {
  await harness.close();
  rmSync(schedulerRootKeyDirectory, { recursive: true, force: true });
});

function schedulerRootUrl(): string {
  const url = new URL(postgresHarnessUrl());
  url.searchParams.set("options", `-c role=${schedulerRole}`);
  return url.toString();
}

const schedulerRootWorker = {
  image: "registry.invalid/scheduler-root-worker:1",
  name: "scheduler-root-worker",
  version: "1",
};

function schedulerRootProgram(): string {
  return `
    const roots = await import('./src/roots/controlPlane.ts');
    const ports = await import('./test/postgres/schedulerRootPorts.ts');
    const called = { met: 0, unmet: 0 };
    const supplied = [
      { name: 'cluster-namespace-reachable', check: async () => { called.met += 1; return { met: 'Met' }; } },
      { name: 'cluster-quota-available', check: async () => { called.unmet += 1; return { met: 'Refused', why: 'the cluster quota is spent' }; } },
    ];
    const runtime = roots.schedulerProcessRoot({
      database: { url: ${JSON.stringify(schedulerRootUrl())} },
      runtime: { idleIntervalMilliseconds: 1000, shutdownDrainMilliseconds: 1000 },
      identity: {
        owner: 'scheduler-root',
        recoveryEpoch: ${JSON.stringify(epoch)},
        cluster: 'cluster',
      },
      service: ports.schedulerRootService,
      access: ports.schedulerRootAccess(${JSON.stringify(schedulerRootKeyFile)}),
      wakes: ports.schedulerRootWakes,
      sessions: ports.schedulerRootSessions,
      sessionRouting: { routes: { Thread: 'InCluster' }, projectRoutes: new Map() },
      sessionLaunch: ports.schedulerRootSessionLaunch,
      workerCatalog: ${JSON.stringify([schedulerRootWorker])},
      additional: supplied,
    });
    const started = await runtime.start();
    await runtime.stop();
    process.stdout.write(JSON.stringify({ started, called }));
  `;
}

test("a precondition the deployment supplies is reached past the database ones and refuses", async () => {
  const result = await execute(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--eval",
      schedulerRootProgram(),
    ],
    { cwd: process.cwd() },
  );
  assert.deepEqual(JSON.parse(result.stdout), {
    started: {
      started: "CouldNotRun",
      precondition: "cluster-quota-available",
      verdict: "Refused",
      why: "the cluster quota is spent",
    },
    called: { met: 1, unmet: 1 },
  });
  assert.deepEqual(
    await harness.query(
      "SELECT image,name,version FROM admitted_worker WHERE image=$1",
      [schedulerRootWorker.image],
    ),
    [schedulerRootWorker],
  );
  assert.deepEqual(
    await harness.query(
      `SELECT image,authority,mirrors,bounds,model,deadline_secs::int AS deadline,
              backoff_secs::int AS backoff
         FROM session_launch`,
    ),
    [
      {
        image: schedulerRootSessions.policy.image,
        authority: schedulerRootSessions.policy.grant,
        mirrors: schedulerRootSessions.policy.mirrors,
        bounds: schedulerRootSessionLaunch.bounds,
        model: schedulerRootSessionLaunch.model,
        deadline: schedulerRootSessionLaunch.deadlineSecs,
        backoff: schedulerRootSessions.config.placementBackoffSecs,
      },
    ],
    "what a pool's claim launches a session with is what this root launches one with",
  );
});

test("the production scheduler root reads configurations through PostgreSQL", async () => {
  const result = await execute(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--eval",
      schedulerRootConfigurationProgram(),
    ],
    { cwd: process.cwd() },
  );
  const read = JSON.parse(result.stdout) as { readonly read: string };
  assert.equal(read.read, "Configuration");
});

test("the scheduler root reads the binding its session pass places on", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "scheduler-root-binding",
  );
  const repository = asRepositoryId(
    `scheduler-root-repository-${randomUUID()}`,
  );
  await harness.query(
    `INSERT INTO project_repository(tenant,project,repository,recovery_epoch,landing_kind,landing_mode,landing_policy)
     VALUES($1,$2,$3,$4,'GitMerge','Push','Direct')`,
    [partition.tenant, partition.project, repository, epoch],
  );

  const result = await execute(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--eval",
      schedulerRootBindingProgram(partition),
    ],
    { cwd: process.cwd() },
  );
  const read = JSON.parse(result.stdout) as {
    readonly binding?: { readonly repository: string };
    readonly refused?: string;
  };

  assert.equal(
    read.refused,
    undefined,
    "the scheduler has not been granted this read",
  );
  assert.equal(read.binding?.repository, repository);
});

test("the scheduler root reads an owner's personal runners, and asks a SpiceDB adapter rather than a stand-in about the owner", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "scheduler-root-pools",
  );
  const owner = `https://issuer.invalid#scheduler-root-owner-${randomUUID()}`;
  const principal = `https://issuer.invalid#scheduler-root-runner-${randomUUID()}`;
  await harness.query(
    `INSERT INTO personal_runner(tenant,owner,capabilities,principal,client_id)
     VALUES($1,$2,$3,$4,$5)`,
    [
      partition.tenant,
      owner,
      ["Platform:Linux:Amd64"],
      principal,
      `chuggy-personal-${randomUUID()}`,
    ],
  );
  await harness.query(
    `INSERT INTO personal_runner_project(tenant,owner,project) VALUES($1,$2,$3)`,
    [partition.tenant, owner, partition.project],
  );

  const result = await execute(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--eval",
      schedulerRootPoolsProgram(partition, owner),
    ],
    { cwd: process.cwd() },
  );

  const read = JSON.parse(result.stdout) as {
    readonly runners: unknown;
    readonly asked: string;
  };
  assert.deepEqual(read.runners, [
    {
      owner,
      principal,
      capabilities: ["Platform:Linux:Amd64"],
      allowlist: [partition],
    },
  ]);
  assert.match(read.asked, /^ProjectAccessUnavailable: .*gRPC status/u);
});
