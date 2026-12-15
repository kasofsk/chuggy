import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { createLocalJWKSet, jwtVerify } from "jose";

import { jobIdentitySigner } from "../../src/adapters/crypto/jobIdentitySigner.ts";

import { planeBodyBytesDefault } from "../../src/adapters/http/planeRoutes.ts";
import {
  createWorkerPlaneApp,
  workerPlaneHealthRoutes,
  workerPlaneServed,
  type WorkerRunEvidencePorts,
} from "../../src/adapters/http/workerPlaneServer.ts";
import { sessionPlaneRoutes } from "../../src/contract/sessionPlane.ts";
import {
  contractVersionRefusalSchema,
  contractVersionRefusalStatus,
  workerContractHeader,
  workerContractRelease,
  workerContractVersionText,
} from "../../src/contract/workerContract.ts";
import {
  runCompactionTriggers,
  runContextCategoryKinds,
  runEndedEvidences,
  runUsageInstantSecsMax,
  runUsageWindows,
  workerCredentialAbsentSchema,
  workerHeldCredentialsAnswerSchema,
  workerHeldCredentialsMax,
  type WorkerHeldCredentialBundle,
  workerPlaneRoutes,
  type WorkerPlaneRouteName,
} from "../../src/contract/workerPlane.ts";
import { connectorCredentialOf } from "../../src/contract/workerEnvironment.ts";
import { resultManifestTextCharsMax } from "../../src/contract/workerDocuments.ts";
import {
  nativeHttpPageItemsMax,
  nativeHttpPathSegmentCharsMax,
  repositoryIdentityCharsMax,
  runConfigurationBytesMax,
  runContextItemsMax,
  runContextNameCharsMax,
  runContextPageReadingsMax,
  runContextPathCharsMax,
  runContextReadingsMax,
  runTranscriptBatchBytesMax,
  runTranscriptBatchesMax,
  runModelCharsMax,
  runOutcomeLabelCharsMax,
  runToolUseIdCharsMax,
  runTurnSeriesMax,
  workerPlaneUploadBytesMax,
} from "../../src/contract/http.ts";
import { asTaskId, asTicketId } from "../../src/domain/ids.ts";
import {
  asAttemptCapabilitySecret,
  asAttemptId,
  asExecutionId,
  type WorkTaskInvocation,
} from "../../src/interpreter/executionScheduler.ts";
import {
  asForgeInstallationId,
  asForgeInstallationToken,
  type ForgeTokenMinted,
} from "../../src/interpreter/forgeInstallation.ts";
import { asRepositoryId } from "../../src/interpreter/finalizer.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import { asOperationId } from "../../src/interpreter/operationInbox.ts";
import type { WorkerPlaneCredentialMinted } from "../../src/interpreter/workerPlaneCredentials.ts";
import type { ProjectRepositoryBound } from "../../src/interpreter/repositoryBinding.ts";
import {
  workflowRunsCredential,
  workflowRunsCredentialIssuer,
} from "../../src/interpreter/workflowRunsCredential.ts";
import {
  heldCredentialIssuer,
  type HeldCredential,
} from "../../src/interpreter/workerPlaneHeldCredentials.ts";
import { connectorCredentialIssuers } from "../../src/interpreter/connectorCredential.ts";
import type { JobIdentityIssuing } from "../../src/interpreter/jobIdentityIssuerSettings.ts";
import type { ProjectConnectorRead } from "../../src/interpreter/projectConnectors.ts";
import {
  credentialResolver,
  type CredentialRequester,
  type CredentialsAsk,
} from "../../src/interpreter/credentialIssuers.ts";
import { reporterSecretBytes } from "../../src/adapters/reporters/secretFile.ts";
import type { ReportIngested } from "../../src/interpreter/executionSchedulerReport.ts";
import { asResultManifestId } from "../../src/interpreter/resultManifest.ts";
import {
  contractVersionAccepted,
  workerContractAccepted,
  workerContractTargetRefs,
  type SessionTaskRead,
  type WorkerTaskRead,
  type WorkerTaskWorkload,
} from "../../src/interpreter/workerPlane.ts";
import {
  sessionTask,
  workTask,
  type SessionTaskIdentity,
  type WorkTaskIdentity,
} from "../../src/interpreter/workerTask.ts";
import {
  asSessionAttemptId,
  asSessionId,
} from "../../src/interpreter/agentSession.ts";
import type { SessionTaskInvocation } from "../../src/interpreter/sessionScheduler.ts";
import { fixtureForgeShapedToken } from "./forgeFixtures.ts";
import {
  inertRunEvidence,
  inertSessionPlane,
  attemptTasks,
  inertTasks,
  inertWorkerPlane,
  runContextReadingBody,
  runTotalsBody,
} from "./workerPlaneFixtures.ts";
import type { RunContextStored } from "../../src/interpreter/runEvidence.ts";
import {
  planeHeaviestTaken,
  planeJsonHeaviest,
  planeTextHeaviest,
  type PlaneHeaviest,
} from "./planeBodies.ts";

const authority = {
  live: true,
  partition: { tenant: asTenantId("tenant"), project: asProjectId("project") },
  execution: asExecutionId("execution"),
  attempt: asAttemptId("attempt"),
  generation: 1,
  taskKind: "Work",
  manifest: asResultManifestId("manifest"),
  inputBundle: "bundle",
  inputBundleDigest: "digest",
  inputs: [
    { ordinal: 1, kind: "Repository", reference: "source", digest: "pin" },
  ],
} as const;

const heartbeatService = {
  heartbeats: { heartbeat: () => Promise.resolve(true) },
  heartbeatLeaseSecs: 300,
} as const;

/** The task port a case about something else never reaches. */
const taskService = { tasks: inertTasks } as const;

/** The evidence ports a case about something else never reaches. */
const runEvidenceService = { runEvidence: inertRunEvidence } as const;

/** The project-artifact port a case about something else never reaches. */
const projectArtifactsService = {
  projectArtifacts: {
    readArtifact: () => Promise.resolve({ read: "NotFound" as const }),
  },
} as const;

/** A live attempt's task read, its recorded grant naming `credentials` and its project `partition`. */
function heldTask(
  credentials: readonly string[] = [],
  partition: WorkTaskIdentity["partition"] = authority.partition,
): WorkerTaskRead {
  return {
    live: true,
    inputs: authority.inputs,
    identity: {
      partition,
      execution: authority.execution,
      attempt: authority.attempt,
      generation: authority.generation,
      ticket: asTicketId(1),
      task: asTaskId(1),
      taskKind: "Work",
      sourceRequest: "1:0:ExecuteTask",
      inputBundle: authority.inputBundle,
      inputBundleDigest: authority.inputBundleDigest,
      configurationRevision: "revision",
      configurationDigest: "configuration-digest",
      requirementIdentity: "requirement",
      requirementDigest: "requirement-digest",
    },
    invocation: {
      profile: { profile: "standard", runtimeVersion: "1" },
      briefing: { templateVersion: 1, purpose: "Work", text: "Do the work." },
      authority: {
        tools: [],
        credentials,
        network: false,
        filesystem: "WriteWorkspace",
        mayCompleteTask: false,
      },
    },
  };
}

test("the worker plane has no tenant-shaped or project-shaped route", () => {
  for (const { path } of [
    ...Object.values(workerPlaneRoutes),
    ...Object.values(sessionPlaneRoutes),
    ...Object.values(workerPlaneHealthRoutes),
  ]) {
    assert.doesNotMatch(path, /tenant|project/u);
    assert.doesNotMatch(path, /:[^/]+/u);
  }
});

test("one live bearer scopes input, upload and report to its attempt", async () => {
  const uploaded: unknown[] = [];
  const reported: unknown[] = [];
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: {
      authenticate: (secret) =>
        Promise.resolve(
          secret === asAttemptCapabilitySecret("held") ? authority : undefined,
        ),
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: {
      store: (input) => {
        uploaded.push(input);
        return Promise.resolve({ stored: "Stored" });
      },
    },
    reports: {
      report: (_secret, submission) => {
        reported.push(submission);
        return Promise.resolve({ ingested: "Fenced" });
      },
    },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  const headers = { authorization: "Bearer held" };
  const input = await app.inject({ method: "GET", url: "/v1/input", headers });
  assert.equal(input.statusCode, 200);
  assert.deepEqual(
    (JSON.parse(input.body) as { references: unknown }).references,
    authority.inputs,
  );
  const upload = await app.inject({
    method: "PUT",
    url: "/v1/artifacts/out.txt",
    headers: { ...headers, "content-type": "application/octet-stream" },
    payload: Buffer.from("result"),
  });
  assert.equal(upload.statusCode, 204);
  assert.equal(uploaded.length, 1);
  const report = await app.inject({
    method: "POST",
    url: "/v1/report",
    headers: { ...headers, "content-type": "text/plain" },
    payload: "{}",
  });
  assert.equal(report.statusCode, 409);
  assert.equal(reported.length, 1);
  assert.equal(
    (reported[0] as { manifest: string }).manifest,
    authority.manifest,
  );
  await app.close();
});

test("a report is held to a pinned tree only from a release whose manifest can name one", async () => {
  const held: unknown[] = [];
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: { authenticate: () => Promise.resolve(authority) },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: {
      report: (_secret, submission) => {
        held.push(submission.treeHeld);
        return Promise.resolve({ ingested: "Fenced" });
      },
    },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  for (const release of [undefined, "1.34.0", workerContractRelease]) {
    const report = await app.inject({
      method: "POST",
      url: "/v1/report",
      headers: {
        authorization: "Bearer held",
        "content-type": "text/plain",
        ...(release === undefined ? {} : { [workerContractHeader]: release }),
      },
      payload: "{}",
    });
    assert.equal(report.statusCode, 409);
  }
  assert.deepEqual(held, [false, false, true]);
  await app.close();
});

test("an unknown or oversized bearer reaches no attempt act", async () => {
  let acts = 0;
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: { authenticate: () => Promise.resolve(undefined) },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: {
      store: () => {
        acts += 1;
        return Promise.resolve({ stored: "Stored" });
      },
    },
    reports: {
      report: () => {
        acts += 1;
        return Promise.resolve({ ingested: "Fenced" });
      },
    },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  for (const token of ["missing", "x".repeat(257)]) {
    const response = await app.inject({
      method: "GET",
      url: "/v1/input",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(response.statusCode, 401);
  }
  assert.equal(acts, 0);
  await app.close();
});

/** The attempt authority and the task port's attempt reads, each recording every secret it is offered. */
function attemptPortsRecording(offered: string[]) {
  const recorded = (secret: string) => {
    offered.push(secret);
    return Promise.resolve(undefined);
  };
  return {
    authority: {
      authenticate: (secret: string) => {
        offered.push(secret);
        return Promise.resolve(authority);
      },
    },
    tasks: { work: recorded, workload: recorded },
  };
}

test("a bearer written in the session language is never offered to the attempt authority", async () => {
  const offered: string[] = [];
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...runEvidenceService,
    authority: attemptPortsRecording(offered).authority,
    tasks: {
      ...attemptPortsRecording(offered).tasks,
      session: (secret) => {
        offered.push(secret);
        return Promise.resolve(undefined);
      },
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  const session = { authorization: `Bearer chgs_${"a".repeat(32)}` };
  for (const [method, url, body, kind] of [
    ["GET", "/v1/input", undefined, {}],
    ["GET", "/v1/task", undefined, {}],
    ["POST", "/v1/heartbeat", undefined, {}],
    ["PUT", "/v1/artifacts/out.txt", Buffer.from("x"), octets],
    ["POST", "/v1/report", "{}", { "content-type": "text/plain" }],
    ["PUT", "/v1/run/configuration", Buffer.from("{}\n"), octets],
    ["PUT", "/v1/run/transcript/1", Buffer.from("{}\n"), octets],
    ["POST", "/v1/run/totals", {}, {}],
  ] as const) {
    const response = await app.inject({
      method,
      url,
      headers: { ...session, ...kind },
      ...(body === undefined ? {} : { payload: body }),
    });
    assert.equal(response.statusCode, 401, url);
  }
  assert.deepEqual(offered, []);
  await app.close();
});

/** The work attempt an attempt bearer's task read answers for. */
const workTaskIdentity: WorkTaskIdentity = {
  partition: authority.partition,
  execution: authority.execution,
  attempt: authority.attempt,
  generation: authority.generation,
  ticket: asTicketId(1),
  task: asTaskId(1),
  taskKind: "Work",
  sourceRequest: "1:0:ExecuteTask",
  inputBundle: authority.inputBundle,
  inputBundleDigest: authority.inputBundleDigest,
  configurationRevision: "revision",
  configurationDigest: "configuration-digest",
  requirementIdentity: "requirement",
  requirementDigest: "requirement-digest",
};

const workTaskInvoked: WorkTaskInvocation = {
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

/** What `GET /v1/task` answers each bearer `found` names, the request naming `release` where it is given. */
function workTaskAnswered(
  found: Readonly<Record<string, WorkerTaskRead>>,
): (
  bearer: string,
  release?: string,
) => Promise<{ readonly status: number; readonly body: unknown }> {
  return async (bearer, release) => {
    const app = createWorkerPlaneApp({
      ...projectArtifactsService,
      ...heartbeatService,
      ...runEvidenceService,
      authority: { authenticate: () => Promise.resolve(authority) },
      tasks: {
        ...inertTasks,
        work: (secret) => Promise.resolve(found[secret]),
      },
      reservations: {
        reserve: () => Promise.resolve({ reserved: "Reserved" }),
      },
      artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
      reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
      ready: () => Promise.resolve(true),
      uploadBytesMax: 64,
    });
    const response = await app.inject({
      method: "GET",
      url: "/v1/task",
      headers: {
        authorization: `Bearer ${bearer}`,
        ...(release === undefined ? {} : { [workerContractHeader]: release }),
      },
    });
    await app.close();
    return {
      status: response.statusCode,
      body: JSON.parse(response.body) as unknown,
    };
  };
}

test("a task is answered only to a live attempt, and only once the scheduler recorded it", async () => {
  const identity = workTaskIdentity;
  const invocation = workTaskInvoked;
  const inputs = authority.inputs;
  const answered = workTaskAnswered({
    ended: { live: false, identity, invocation, inputs },
    unrecorded: { live: true, identity, inputs },
    held: { live: true, identity, invocation, inputs },
  });
  assert.deepEqual(await answered("ended"), {
    status: 401,
    body: { action: "stop" },
  });
  assert.deepEqual(await answered("unrecorded"), {
    status: 409,
    body: { action: "stop", reason: "TaskNotRecorded" },
  });
  assert.deepEqual(await answered("held"), {
    status: 200,
    body: { kind: "Work", ...workTask(identity, invocation) },
  });
});

test("a task names the ref its finalization lands on only to a release that reads one, and every release reads one that names none", async () => {
  const identity = workTaskIdentity;
  const invocation = { ...workTaskInvoked, targetRef: "refs/heads/release" };
  const inputs = authority.inputs;
  const answered = workTaskAnswered({
    named: { live: true, identity, invocation, inputs },
    unnamed: { live: true, identity, invocation: workTaskInvoked, inputs },
  });
  const naming = { kind: "Work", ...workTask(identity, invocation) };
  const unnaming = { kind: "Work", ...workTask(identity, workTaskInvoked) };
  assert.equal(Object.hasOwn(unnaming, "targetRef"), false);
  for (const release of [
    undefined,
    "1.0.0",
    "1.33.0",
    "1.34.0",
    workerContractRelease,
  ]) {
    const reads = contractVersionAccepted(workerContractTargetRefs, release);
    assert.deepEqual(
      await answered("named", release),
      { status: 200, body: reads ? naming : unnaming },
      release ?? "unnamed",
    );
    assert.deepEqual(
      await answered("unnamed", release),
      { status: 200, body: unnaming },
      release ?? "unnamed",
    );
  }
  assert.ok(contractVersionAccepted(workerContractTargetRefs, "1.34.0"));
  assert.ok(!contractVersionAccepted(workerContractTargetRefs, "1.33.0"));
});

/** The session attempt a session bearer's task read answers for. */
const sessionTaskIdentity: SessionTaskIdentity = {
  partition: authority.partition,
  session: asSessionId("session"),
  attempt: asSessionAttemptId("session-attempt"),
  generation: 2,
  kind: "Thread",
  credentialSlot: "claude-code",
};

const sessionTaskInvoked: SessionTaskInvocation = {
  capabilities: ["RepositoryRead"],
  agentReference: "runtime-session",
  authority: {
    tools: [],
    credentials: [],
    network: false,
    filesystem: "ReadWorkspace",
    mayCompleteTask: false,
  },
  repository: { reference: "github.com/owner/name" },
};

test("a session bearer fetches its task through the session authority, and neither attempt port is offered it", async () => {
  const offered: string[] = [];
  const bearer = (name: string) => `chgs_${name.padEnd(32, "x")}`;
  const identity = sessionTaskIdentity;
  const invocation = sessionTaskInvoked;
  const found: Readonly<Record<string, SessionTaskRead>> = {
    [bearer("ended")]: { live: false, identity, invocation },
    [bearer("unrecorded")]: { live: true, identity },
    [bearer("held")]: { live: true, identity, invocation },
  };
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...runEvidenceService,
    authority: attemptPortsRecording(offered).authority,
    tasks: {
      ...attemptPortsRecording(offered).tasks,
      session: (secret) => Promise.resolve(found[secret]),
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    sessions: inertSessionPlane({
      authenticate: (secret) =>
        Promise.resolve(
          found[secret] === undefined
            ? undefined
            : { ...identity, capabilities: ["RepositoryRead"], live: true },
        ),
    }),
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  for (const [token, status, body] of [
    ["stranger", 401, { action: "stop" }],
    ["ended", 401, { action: "stop" }],
    ["unrecorded", 409, { action: "stop", reason: "TaskNotRecorded" }],
    ["held", 200, sessionTask(identity, invocation)],
  ] as const) {
    const response = await app.inject({
      method: "GET",
      url: "/v1/task",
      headers: { authorization: `Bearer ${bearer(token)}` },
    });
    assert.deepEqual(
      {
        status: response.statusCode,
        body: JSON.parse(response.body) as unknown,
      },
      { status, body },
      token,
    );
  }
  assert.deepEqual(offered, []);
  await app.close();
});

test("a live bearer renews only its fenced attempt generation", async () => {
  const calls: unknown[] = [];
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: { authenticate: () => Promise.resolve(authority) },
    heartbeats: {
      heartbeat: (secret, generation, leaseSecs) => {
        calls.push({ secret, generation, leaseSecs });
        return Promise.resolve(true);
      },
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  const response = await app.inject({
    method: "POST",
    url: "/v1/heartbeat",
    headers: { authorization: "Bearer held" },
  });
  assert.equal(response.statusCode, 204);
  assert.deepEqual(calls, [
    {
      secret: asAttemptCapabilitySecret("held"),
      generation: authority.generation,
      leaseSecs: 300,
    },
  ]);
  await app.close();
});

test("an invalid worker-controlled artifact path is a predictable client refusal", async () => {
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: { authenticate: () => Promise.resolve(authority) },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: {
      store: () =>
        Promise.resolve({ stored: "Refused", reason: "InvalidPath" }),
    },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  const response = await app.inject({
    method: "PUT",
    url: "/v1/artifacts/%2E%2E%2Fescape",
    headers: {
      authorization: "Bearer held",
      "content-type": "application/octet-stream",
    },
    payload: Buffer.from("result"),
  });
  assert.equal(response.statusCode, 400);
  assert.deepEqual(JSON.parse(response.body), {
    action: "stop",
    reason: "InvalidPath",
  });
  await app.close();
});

test("an exhausted attempt artifact quota is a terminal payload refusal", async () => {
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: { authenticate: () => Promise.resolve(authority) },
    reservations: {
      reserve: () => Promise.resolve({ reserved: "QuotaExceeded" }),
    },
    artifacts: {
      store: () => Promise.resolve({ stored: "Stored" }),
    },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  const response = await app.inject({
    method: "PUT",
    url: "/v1/artifacts/result.txt",
    headers: {
      authorization: "Bearer held",
      "content-type": "application/octet-stream",
    },
    payload: Buffer.from("result"),
  });
  assert.equal(response.statusCode, 413);
  assert.deepEqual(JSON.parse(response.body), {
    action: "stop",
    reason: "QuotaExceeded",
  });
  await app.close();
});

/** Injects one report against a plane whose ingest always answers this, and reads the reply. */
async function refusedReport(
  ingested: ReportIngested,
): Promise<{ readonly statusCode: number; readonly body: unknown }> {
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: { authenticate: () => Promise.resolve(authority) },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: { report: () => Promise.resolve(ingested) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  const response = await app.inject({
    method: "POST",
    url: "/v1/report",
    headers: { authorization: "Bearer held", "content-type": "text/plain" },
    payload: "{}",
  });
  await app.close();
  return { statusCode: response.statusCode, body: JSON.parse(response.body) };
}

test("a refused report carries why it was refused, from the closed rosters", async () => {
  const malformed = await refusedReport({
    ingested: "Malformed",
    code: "MissingField",
  });
  assert.equal(malformed.statusCode, 409);
  assert.deepEqual(malformed.body, { action: "stop", reason: "MissingField" });
  const at = { role: "Handoff", index: 2 } as const;
  const sited = await refusedReport({
    ingested: "Malformed",
    code: "PathAbsolute",
    at,
  });
  assert.deepEqual(sited.body, {
    action: "stop",
    reason: "PathAbsolute",
    at,
  });
  const unconfirmed = await refusedReport({
    ingested: "Unconfirmed",
    failure: "DigestMismatch",
    at,
  });
  assert.equal(unconfirmed.statusCode, 409);
  assert.deepEqual(unconfirmed.body, {
    action: "stop",
    reason: "DigestMismatch",
    at,
  });
});

test("a refusal that is not about the report itself names nothing further", async () => {
  for (const ingested of ["Fenced", "Stale", "NotAdmitted"] as const) {
    const response = await refusedReport({ ingested });
    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, { action: "stop" });
  }
  const conflicting = await refusedReport({
    ingested: "Conflicting",
    incident: "two results for one attempt",
  });
  assert.deepEqual(conflicting.body, { action: "stop" });
});

test("identical terminal report redelivery reaches its absorbed operation", async () => {
  let reports = 0;
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: {
      authenticate: () =>
        Promise.resolve({ ...authority, live: reports === 0 }),
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: {
      report: () => {
        reports += 1;
        return Promise.resolve(
          reports === 1
            ? {
                ingested: "Terminalized",
                outcome: "Passed",
                operation: asOperationId("operation-one"),
              }
            : {
                ingested: "Absorbed",
                outcome: "Passed",
                operation: asOperationId("operation-one"),
              },
        );
      },
    },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
  });
  for (let delivery = 0; delivery < 2; delivery += 1) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/report",
      headers: { authorization: "Bearer held", "content-type": "text/plain" },
      payload: "{}",
    });
    assert.equal(response.statusCode, 202);
  }
  assert.equal(reports, 2);
  await app.close();
});

/** One plane whose evidence ports are the ones a case is about, everything else inert. */
function runEvidencePlane(
  evidence: Partial<WorkerRunEvidencePorts>,
  stored: unknown[] = [],
  trace: string[] = [],
) {
  return createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    runEvidence: { ...runEvidenceService.runEvidence, ...evidence },
    authority: {
      authenticate: (secret) =>
        Promise.resolve(
          secret === asAttemptCapabilitySecret("held") ? authority : undefined,
        ),
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: {
      store: (input) => {
        trace.push("bytes");
        stored.push({ path: input.path, bytes: input.content.byteLength });
        return Promise.resolve({ stored: "Stored" });
      },
    },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: workerPlaneUploadBytesMax,
  });
}

const octets = { "content-type": "application/octet-stream" };
const held = { authorization: "Bearer held" };

test("no run evidence route answers a bearer that is not a live attempt", async () => {
  let reached = 0;
  const counted = () => {
    reached += 1;
    return Promise.resolve("Stored" as const);
  };
  const app = runEvidencePlane({
    configurations: { record: counted },
    transcripts: { record: counted },
    turns: {
      record: () => {
        reached += 1;
        return Promise.resolve({ recorded: "Recorded", turnsRecorded: 0 });
      },
    },
    totals: { record: counted },
    context: { record: counted },
    endings: {
      end: () => {
        reached += 1;
        return Promise.resolve(true);
      },
    },
  });
  const stranger = { authorization: "Bearer stranger" };
  for (const [method, url, body, kind] of [
    ["PUT", "/v1/run/configuration", Buffer.from("{}"), octets],
    ["PUT", "/v1/run/transcript/1", Buffer.from("{}"), octets],
    ["POST", "/v1/run/turns", { turns: [] }, {}],
    ["POST", "/v1/run/totals", {}, {}],
    ["POST", "/v1/run/context", { readings: [] }, {}],
    ["POST", "/v1/run/ended", { evidence: "RunFailed" }, {}],
  ] as const) {
    const response = await app.inject({
      method,
      url,
      headers: { ...stranger, ...kind },
      payload: body,
    });
    assert.equal(response.statusCode, 401, url);
  }
  assert.equal(reached, 0);
  await app.close();
});

test("a reported attempt writes no evidence, its bearer still resolving", async () => {
  let reached = 0;
  const counted = () => {
    reached += 1;
    return Promise.resolve("Stored" as const);
  };
  const app = createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    runEvidence: {
      ...runEvidenceService.runEvidence,
      configurations: { record: counted },
      transcripts: { record: counted },
      totals: { record: counted },
    },
    authority: {
      authenticate: () => Promise.resolve({ ...authority, live: false }),
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: workerPlaneUploadBytesMax,
  });
  for (const [method, url, body, kind] of [
    ["PUT", "/v1/run/configuration", Buffer.from("{}"), octets],
    ["PUT", "/v1/run/transcript/1", Buffer.from("{}"), octets],
    ["POST", "/v1/run/totals", {}, {}],
  ] as const) {
    const response = await app.inject({
      method,
      url,
      headers: { ...held, ...kind },
      payload: body,
    });
    assert.equal(response.statusCode, 401, url);
  }
  assert.equal(reached, 0);
  await app.close();
});

test("a recorded snapshot and batch are stored at the path the server derived", async () => {
  const stored: unknown[] = [];
  const offered: unknown[] = [];
  const app = runEvidencePlane(
    {
      configurations: {
        record: (input) => {
          offered.push({ bytes: input.bytes, digest: input.digest });
          return Promise.resolve("Stored");
        },
      },
      transcripts: {
        record: (input) => {
          offered.push({ batch: input.batch, events: input.events });
          return Promise.resolve("Stored");
        },
      },
    },
    stored,
  );
  const snapshot = await app.inject({
    method: "PUT",
    url: "/v1/run/configuration",
    headers: { ...held, ...octets },
    payload: Buffer.from("{}\n"),
  });
  assert.equal(snapshot.statusCode, 204);
  const batch = await app.inject({
    method: "PUT",
    url: "/v1/run/transcript/3",
    headers: { ...held, ...octets },
    payload: Buffer.from('{"one":1}\n{"two":2}\n'),
  });
  assert.equal(batch.statusCode, 204);
  assert.deepEqual(stored, [
    { path: ".chuggy/run/configuration.json", bytes: 3 },
    { path: ".chuggy/run/transcript/3.jsonl", bytes: 20 },
  ]);
  assert.deepEqual(offered, [
    {
      bytes: 3,
      digest: createHash("sha256").update("{}\n").digest("hex"),
    },
    { batch: 3, events: 2 },
  ]);
  await app.close();
});

test("a durable refusal is answered with what refused it", async () => {
  for (const [verdict, status] of [
    ["Conflict", 409],
    ["OutOfOrder", 409],
    ["Fenced", 409],
    ["QuotaExceeded", 413],
  ] as const) {
    const app = runEvidencePlane({
      transcripts: { record: () => Promise.resolve(verdict) },
    });
    const response = await app.inject({
      method: "PUT",
      url: "/v1/run/transcript/1",
      headers: { ...held, ...octets },
      payload: Buffer.from("{}\n"),
    });
    assert.equal(response.statusCode, status, verdict);
    assert.equal(response.json<{ reason: string }>().reason, verdict);
    await app.close();
  }
});

test("the bytes are stored before the row that points at them", async () => {
  for (const [url, port] of [
    ["/v1/run/configuration", "configurations"],
    ["/v1/run/transcript/1", "transcripts"],
  ] as const) {
    const trace: string[] = [];
    const app = runEvidencePlane(
      {
        [port]: {
          record: () => {
            trace.push("row");
            return Promise.resolve("Stored" as const);
          },
        },
      },
      [],
      trace,
    );
    const response = await app.inject({
      method: "PUT",
      url,
      headers: { ...held, ...octets },
      payload: Buffer.from("{}\n"),
    });
    assert.equal(response.statusCode, 204, url);
    assert.deepEqual(trace, ["bytes", "row"], url);
    await app.close();
  }
});

test("a store that could not keep the bytes records no row", async () => {
  for (const url of [
    "/v1/run/configuration",
    "/v1/run/transcript/1",
  ] as const) {
    const trace: string[] = [];
    const counted = () => {
      trace.push("row");
      return Promise.resolve("Stored" as const);
    };
    const app = createWorkerPlaneApp({
      ...projectArtifactsService,
      ...heartbeatService,
      ...taskService,
      ...runEvidenceService,
      runEvidence: {
        ...runEvidenceService.runEvidence,
        configurations: { record: counted },
        transcripts: { record: counted },
      },
      authority: { authenticate: () => Promise.resolve(authority) },
      reservations: {
        reserve: () => Promise.resolve({ reserved: "Reserved" }),
      },
      artifacts: {
        store: () => {
          trace.push("bytes");
          return Promise.resolve({
            stored: "Unavailable",
            retryAfterSeconds: 30,
          });
        },
      },
      reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
      ready: () => Promise.resolve(true),
      uploadBytesMax: workerPlaneUploadBytesMax,
    });
    const response = await app.inject({
      method: "PUT",
      url,
      headers: { ...held, ...octets },
      payload: Buffer.from("{}\n"),
    });
    assert.equal(response.statusCode, 503, url);
    assert.equal(response.headers["retry-after"], "30", url);
    assert.deepEqual(trace, ["bytes"], url);
    await app.close();
  }
});

test("a batch outside the run's bound never reaches the durable boundary", async () => {
  let reached = 0;
  const app = runEvidencePlane({
    transcripts: {
      record: () => {
        reached += 1;
        return Promise.resolve("Stored");
      },
    },
  });
  for (const named of ["0", "x", "-1", String(runTranscriptBatchesMax + 1)]) {
    const response = await app.inject({
      method: "PUT",
      url: `/v1/run/transcript/${named}`,
      headers: { ...held, ...octets },
      payload: Buffer.from("{}\n"),
    });
    assert.equal(response.statusCode, 400, named);
  }
  assert.equal(reached, 0);
  await app.close();
});

test("a body past the bound its own route holds is refused before it is stored", async () => {
  const stored: unknown[] = [];
  let reached = 0;
  const app = runEvidencePlane(
    {
      configurations: {
        record: () => {
          reached += 1;
          return Promise.resolve("Stored");
        },
      },
      transcripts: {
        record: () => {
          reached += 1;
          return Promise.resolve("Stored");
        },
      },
    },
    stored,
  );
  for (const [url, bytes] of [
    ["/v1/run/configuration", runConfigurationBytesMax + 1],
    ["/v1/run/transcript/1", runTranscriptBatchBytesMax + 1],
  ] as const) {
    const response = await app.inject({
      method: "PUT",
      url,
      headers: { ...held, ...octets },
      payload: Buffer.alloc(bytes),
    });
    assert.equal(response.statusCode, 413, url);
  }
  assert.equal(reached, 0);
  assert.deepEqual(stored, []);
  await app.close();
});

const json = { "content-type": "application/json" };

/** The four token figures of a turn or a model, each the largest a count may be. */
const workerRunTokensHeaviest = {
  tokensInput: Number.MAX_SAFE_INTEGER,
  tokensOutput: Number.MAX_SAFE_INTEGER,
  tokensCacheCreation: Number.MAX_SAFE_INTEGER,
  tokensCacheRead: Number.MAX_SAFE_INTEGER,
};

/** The window whose name is longest, which is the heaviest a limit names. */
const workerRunWindowLongest = runUsageWindows.reduce((longest, window) =>
  window.length > longest.length ? window : longest,
);

/** A reading whose figures each print as long as any may. */
const workerRunReadingHeaviest = {
  utilization: 0.0000012345678901234567,
  resetsAt: runUsageInstantSecsMax,
  observedAt: runUsageInstantSecsMax,
};

/** A credential's name as long as `workerRunCredentialSchema` takes one. */
const workerRunCredentialHeaviest = "c".repeat(64);

/** A page of turns or of model usages, as full as a page may be. */
function workerRunPageHeaviest(item: object): readonly object[] {
  return Array.from({ length: nativeHttpPageItemsMax }, () => item);
}

/** The member of `roster` whose name is longest, which is the heaviest a body names of it. */
function workerRunLongest(roster: readonly string[]): string {
  return roster.reduce((longest, member) =>
    member.length > longest.length ? member : longest,
  );
}

/** A list of a context reading, as full as one may be. */
function workerRunContextListHeaviest(item: object): readonly object[] {
  return Array.from({ length: runContextItemsMax }, () => item);
}

/** A name a context reading gives anything, as heavy as one may be. */
const workerRunContextNameHeaviest = planeTextHeaviest(runContextNameCharsMax);

/** One named figure of a context window, as heavy as one may be. */
const workerRunContextNamedHeaviest = {
  name: workerRunContextNameHeaviest,
  tokens: Number.MAX_SAFE_INTEGER,
};

/** A compaction's reading whose every list is full and every text and figure as long as any may be. */
const workerRunContextReadingHeaviest = {
  ordinal: runContextReadingsMax,
  afterTurn: runTurnSeriesMax,
  cause: "Compaction",
  compaction: {
    trigger: workerRunLongest(runCompactionTriggers),
    tokensBefore: Number.MAX_SAFE_INTEGER,
    tokensAfter: Number.MAX_SAFE_INTEGER,
  },
  window: {
    model: planeTextHeaviest(runModelCharsMax),
    totalTokens: Number.MAX_SAFE_INTEGER,
    maxTokens: Number.MAX_SAFE_INTEGER,
    autoCompactThreshold: Number.MAX_SAFE_INTEGER,
    categories: workerRunContextListHeaviest({
      ...workerRunContextNamedHeaviest,
      kind: workerRunLongest(runContextCategoryKinds),
    }),
    memoryFiles: workerRunContextListHeaviest({
      path: planeTextHeaviest(runContextPathCharsMax),
      tokens: Number.MAX_SAFE_INTEGER,
    }),
    mcpTools: workerRunContextListHeaviest({
      server: workerRunContextNameHeaviest,
      ...workerRunContextNamedHeaviest,
    }),
    systemTools: workerRunContextListHeaviest(workerRunContextNamedHeaviest),
    systemPromptSections: workerRunContextListHeaviest(
      workerRunContextNamedHeaviest,
    ),
    skills: {
      total: Number.MAX_SAFE_INTEGER,
      included: Number.MAX_SAFE_INTEGER,
      tokens: Number.MAX_SAFE_INTEGER,
      items: workerRunContextListHeaviest(workerRunContextNamedHeaviest),
    },
    agents: workerRunContextListHeaviest({
      type: workerRunContextNameHeaviest,
      tokens: Number.MAX_SAFE_INTEGER,
    }),
    messages: {
      toolCalls: Number.MAX_SAFE_INTEGER,
      toolResults: Number.MAX_SAFE_INTEGER,
      attachments: Number.MAX_SAFE_INTEGER,
      assistant: Number.MAX_SAFE_INTEGER,
      user: Number.MAX_SAFE_INTEGER,
      byTool: workerRunContextListHeaviest({
        name: workerRunContextNameHeaviest,
        callTokens: Number.MAX_SAFE_INTEGER,
        resultTokens: Number.MAX_SAFE_INTEGER,
      }),
    },
  },
};

/** The heaviest body each job route is sent, or nothing where the route reads none. */
const workerPlaneHeaviest: Readonly<
  Record<WorkerPlaneRouteName, PlaneHeaviest | undefined>
> = {
  input: undefined,
  inputArtifact: undefined,
  task: undefined,
  heartbeat: { headers: json, payload: "{}", status: 204 },
  artifact: {
    rest: "out.txt",
    headers: octets,
    payload: Buffer.alloc(workerPlaneUploadBytesMax),
    status: 204,
  },
  report: {
    headers: { "content-type": "text/plain; charset=utf-8" },
    payload: planeTextHeaviest(resultManifestTextCharsMax),
    status: 409,
  },
  runConfiguration: {
    headers: octets,
    payload: Buffer.alloc(runConfigurationBytesMax),
    status: 204,
  },
  runTranscript: {
    rest: "1",
    headers: octets,
    payload: Buffer.alloc(runTranscriptBatchBytesMax, "\n"),
    status: 204,
  },
  runTurns: {
    headers: json,
    payload: planeJsonHeaviest({
      turns: workerRunPageHeaviest({
        ordinal: runTurnSeriesMax,
        model: planeTextHeaviest(runModelCharsMax),
        ...workerRunTokensHeaviest,
        parentToolUseId: planeTextHeaviest(runToolUseIdCharsMax),
      }),
    }),
    status: 200,
  },
  runTotals: {
    headers: json,
    payload: planeJsonHeaviest({
      ...workerRunTokensHeaviest,
      turns: Number.MAX_SAFE_INTEGER,
      durationMs: Number.MAX_SAFE_INTEGER,
      durationApiMs: Number.MAX_SAFE_INTEGER,
      costUsdMicros: Number.MAX_SAFE_INTEGER,
      costBasis: "List",
      models: workerRunPageHeaviest({
        model: planeTextHeaviest(runModelCharsMax),
        ...workerRunTokensHeaviest,
        costUsdMicros: Number.MAX_SAFE_INTEGER,
      }),
      permissionDenials: Number.MAX_SAFE_INTEGER,
      resultSubtype: planeTextHeaviest(runOutcomeLabelCharsMax),
      stopReason: planeTextHeaviest(runOutcomeLabelCharsMax),
      usage: Object.fromEntries(
        runUsageWindows.map((window) => [window, workerRunReadingHeaviest]),
      ),
      credential: workerRunCredentialHeaviest,
    }),
    status: 204,
  },
  runContext: {
    headers: json,
    payload: planeJsonHeaviest({
      readings: Array.from(
        { length: runContextPageReadingsMax },
        (_unused, index) => ({
          ...workerRunContextReadingHeaviest,
          ordinal: runContextReadingsMax - index,
        }),
      ),
    }),
    status: 204,
  },
  runEnded: {
    headers: json,
    payload: planeJsonHeaviest({
      evidence: runEndedEvidences.reduce((longest, evidence) =>
        evidence.length > longest.length ? evidence : longest,
      ),
      limit: {
        window: workerRunWindowLongest,
        resetsAt: runUsageInstantSecsMax,
        credential: workerRunCredentialHeaviest,
      },
    }),
    status: 204,
  },
  credential: {
    headers: { ...json, [workerContractHeader]: workerContractRelease },
    payload: planeJsonHeaviest({
      repository: planeTextHeaviest(repositoryIdentityCharsMax),
    }),
    status: 404,
  },
  heldCredentials: {
    headers: json,
    payload: planeJsonHeaviest({
      credentials: Array.from({ length: workerHeldCredentialsMax }, () =>
        planeTextHeaviest(nativeHttpPathSegmentCharsMax),
      ),
    }),
    status: 200,
  },
};

test("every job route takes the heaviest body its caller may send, and refuses a byte past its bound", async () => {
  const app = createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    authority: { authenticate: () => Promise.resolve(authority) },
    tasks: attemptTasks(heldTask()),
  });
  await planeHeaviestTaken(
    app,
    workerPlaneRoutes,
    workerPlaneServed(workerPlaneUploadBytesMax),
    workerPlaneHeaviest,
    held,
  );
  await app.close();
});

test("a request no route names is read no further than the plane's own bound", async () => {
  const app = createWorkerPlaneApp(inertWorkerPlane(workerPlaneUploadBytesMax));
  for (const [bytes, status] of [
    [planeBodyBytesDefault, 404],
    [planeBodyBytesDefault + 1, 413],
  ] as const) {
    const answered = await app.inject({
      method: "POST",
      url: "/v1/nothing",
      headers: json,
      payload: JSON.stringify("x".repeat(bytes - '""'.length)),
    });
    assert.equal(answered.statusCode, status, String(bytes));
  }
  await app.close();
});

test("a turn page answers with the high-water the boundary stored", async () => {
  const offered: unknown[] = [];
  const app = runEvidencePlane({
    turns: {
      record: (input) => {
        offered.push(input.turns);
        return Promise.resolve({ recorded: "Recorded", turnsRecorded: 9 });
      },
    },
  });
  const turn = {
    ordinal: 1,
    model: "claude-fixture",
    tokensInput: 1,
    tokensOutput: 2,
    tokensCacheCreation: 3,
    tokensCacheRead: 4,
  };
  const recorded = await app.inject({
    method: "POST",
    url: "/v1/run/turns",
    headers: held,
    payload: { turns: [turn] },
  });
  assert.equal(recorded.statusCode, 200);
  assert.deepEqual(recorded.json(), { turnsRecorded: 9 });
  assert.deepEqual(offered, [[turn]]);
  for (const payload of [
    { turns: [] },
    { turns: [{ ...turn, ordinal: runTurnSeriesMax + 1 }] },
    { turns: [{ ...turn, model: "" }] },
    { turns: [{ ...turn, extra: 1 }] },
    { turns: [{ ...turn, tokensInput: -1 }] },
  ]) {
    const refused = await app.inject({
      method: "POST",
      url: "/v1/run/turns",
      headers: held,
      payload,
    });
    assert.equal(refused.statusCode, 400, JSON.stringify(payload));
  }
  assert.equal(offered.length, 1);
  await app.close();
});

test("a turn naming its subagent call reaches the boundary with it, and an old turn naming none reaches it as it did", async () => {
  const offered: unknown[] = [];
  const app = runEvidencePlane({
    turns: {
      record: (input) => {
        offered.push(input.turns);
        return Promise.resolve({ recorded: "Recorded", turnsRecorded: 2 });
      },
    },
  });
  const main = {
    ordinal: 1,
    model: "claude-fixture",
    tokensInput: 1,
    tokensOutput: 2,
    tokensCacheCreation: 3,
    tokensCacheRead: 4,
  };
  const subagent = { ...main, ordinal: 2, parentToolUseId: "toolu_fixture" };
  const recorded = await app.inject({
    method: "POST",
    url: "/v1/run/turns",
    headers: held,
    payload: { turns: [main, subagent] },
  });
  assert.equal(recorded.statusCode, 200);
  assert.deepEqual(offered, [[main, subagent]]);
  for (const parentToolUseId of [
    "",
    "x".repeat(runToolUseIdCharsMax + 1),
    "a\u0000b",
    null,
  ]) {
    const refused = await app.inject({
      method: "POST",
      url: "/v1/run/turns",
      headers: held,
      payload: { turns: [{ ...subagent, parentToolUseId }] },
    });
    assert.equal(refused.statusCode, 400, JSON.stringify(parentToolUseId));
  }
  assert.equal(offered.length, 1);
  await app.close();
});

test("a page of context readings reaches the boundary whole, and its verdict is answered", async () => {
  const offered: unknown[] = [];
  let verdict: RunContextStored = "Stored";
  const app = runEvidencePlane({
    context: {
      record: (input) => {
        offered.push(input.readings);
        return Promise.resolve(verdict);
      },
    },
  });
  const start = { ordinal: 1, afterTurn: 0, cause: "Start" };
  const page = { readings: [start, runContextReadingBody] };
  const post = () =>
    app.inject({
      method: "POST",
      url: "/v1/run/context",
      headers: held,
      payload: page,
    });
  assert.equal((await post()).statusCode, 204);
  assert.deepEqual(offered, [page.readings]);
  verdict = "AlreadyStored";
  assert.equal((await post()).statusCode, 204);
  for (const refusal of ["OutOfOrder", "Conflict", "Fenced"] as const) {
    verdict = refusal;
    const refused = await post();
    assert.equal(refused.statusCode, 409);
    assert.deepEqual(refused.json(), { action: "stop", reason: refusal });
  }
  await app.close();
});

/** Pages that each break one bound of a context reading, or of the page it is offered in. */
function workerRunContextPastBounds(): readonly object[] {
  const reading = runContextReadingBody;
  const window = reading.window;
  const listed = (item: object) =>
    Array.from({ length: runContextItemsMax + 1 }, () => item);
  const windowed = (over: object) => ({
    readings: [{ ...reading, window: { ...window, ...over } }],
  });
  return [
    { readings: [] },
    {
      readings: Array.from(
        { length: runContextPageReadingsMax + 1 },
        (_unused, index) => ({ ...reading, ordinal: index + 1 }),
      ),
    },
    { readings: [{ ...reading, ordinal: 0 }] },
    { readings: [{ ...reading, ordinal: runContextReadingsMax + 1 }] },
    { readings: [{ ...reading, afterTurn: runTurnSeriesMax + 1 }] },
    { readings: [{ ...reading, cause: "Resume" }] },
    { readings: [{ ...reading, cause: "Start" }] },
    { readings: [{ ...reading, compaction: { trigger: "Auto" } }] },
    { readings: [{ ...reading, extra: 1 }] },
    windowed({ gridRows: [] }),
    windowed({ categories: listed(window.categories[0]) }),
    windowed({ mcpTools: listed(window.mcpTools[0]) }),
    windowed({
      systemTools: [
        { name: "x".repeat(runContextNameCharsMax + 1), tokens: 1 },
      ],
    }),
    windowed({
      memoryFiles: [
        { path: "x".repeat(runContextPathCharsMax + 1), tokens: 1 },
      ],
    }),
    windowed({
      skills: { ...window.skills, items: listed(window.skills.items[0]) },
    }),
    windowed({ categories: [{ ...window.categories[0], kind: "Other" }] }),
  ];
}

test("a context reading past any bound is refused whole and reaches no boundary", async () => {
  const offered: unknown[] = [];
  const app = runEvidencePlane({
    context: {
      record: (input) => {
        offered.push(input.readings);
        return Promise.resolve("Stored");
      },
    },
  });
  for (const payload of workerRunContextPastBounds()) {
    const refused = await app.inject({
      method: "POST",
      url: "/v1/run/context",
      headers: held,
      payload,
    });
    assert.equal(
      refused.statusCode,
      400,
      JSON.stringify(payload).slice(0, 200),
    );
  }
  assert.deepEqual(offered, []);
  await app.close();
});

/** A plane whose totals and ending boundaries record what they were offered. */
function runFigurePlane(offered: unknown[]) {
  return runEvidencePlane({
    totals: {
      record: (input) => {
        offered.push(input.totals);
        return Promise.resolve("Stored");
      },
    },
    endings: {
      end: (input) => {
        offered.push(input.evidence);
        return Promise.resolve(true);
      },
    },
  });
}

test("a run's totals and its ending are taken as the contract names them", async () => {
  const offered: unknown[] = [];
  const app = runFigurePlane(offered);
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/v1/run/totals",
        headers: held,
        payload: runTotalsBody,
      })
    ).statusCode,
    204,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/v1/run/ended",
        headers: held,
        payload: { evidence: "RunRateLimited" },
      })
    ).statusCode,
    204,
  );
  assert.deepEqual(offered, [runTotalsBody, "RunRateLimited"]);
  await app.close();
});

test("a run's usage reaches the boundary beside its totals and never inside them, and its limit beside its ending under any label", async () => {
  const offered: unknown[] = [];
  const app = runEvidencePlane({
    totals: {
      record: (input) => {
        offered.push([input.totals, input.usage]);
        return Promise.resolve("AlreadyStored");
      },
    },
    endings: {
      end: (input) => {
        offered.push([input.evidence, input.limit]);
        return Promise.resolve(true);
      },
    },
  });
  const usage = {
    five_hour: { utilization: 1.2, resetsAt: 1_800_000_000, observedAt: 1 },
    seven_day: { utilization: 0, resetsAt: 1, observedAt: 1 },
  };
  const limit = { window: "seven_day", resetsAt: 1_800_000_000 } as const;
  for (const [url, payload] of [
    ["/v1/run/totals", { ...runTotalsBody, usage }],
    ["/v1/run/ended", { evidence: "RunRateLimited", limit }],
    ["/v1/run/ended", { evidence: "RunFailed", limit: {} }],
  ] as const)
    assert.equal(
      (await app.inject({ method: "POST", url, headers: held, payload }))
        .statusCode,
      204,
      JSON.stringify(payload),
    );
  assert.deepEqual(offered, [
    [runTotalsBody, usage],
    ["RunRateLimited", limit],
    ["RunFailed", {}],
  ]);
  await app.close();
});

test("a run's credential reaches the boundary inside its totals with or without usage, its limit's beside its ending, and a name outside the pattern reaches nothing", async () => {
  const offered: unknown[] = [];
  const app = runEvidencePlane({
    totals: {
      record: (input) => {
        offered.push([input.totals, input.usage]);
        return Promise.resolve("Stored");
      },
    },
    endings: {
      end: (input) => {
        offered.push([input.evidence, input.limit]);
        return Promise.resolve(true);
      },
    },
  });
  const usage = {
    five_hour: { utilization: 0.5, resetsAt: 1_800_000_000, observedAt: 1 },
  };
  const limit = { window: "five_hour", credential: "work_2" } as const;
  for (const [url, payload] of [
    ["/v1/run/totals", { ...runTotalsBody, usage, credential: "work-1" }],
    ["/v1/run/totals", { ...runTotalsBody, credential: "work-1" }],
    ["/v1/run/ended", { evidence: "RunRateLimited", limit }],
  ] as const)
    assert.equal(
      (await app.inject({ method: "POST", url, headers: held, payload }))
        .statusCode,
      204,
      JSON.stringify(payload),
    );
  for (const [url, payload] of [
    ["/v1/run/totals", { ...runTotalsBody, credential: "" }],
    ["/v1/run/totals", { ...runTotalsBody, credential: "work 1" }],
    ["/v1/run/totals", { ...runTotalsBody, credential: "w".repeat(65) }],
    [
      "/v1/run/totals",
      {
        ...runTotalsBody,
        usage: { ...usage, credential: "work-1" },
      },
    ],
    [
      "/v1/run/ended",
      { evidence: "RunRateLimited", credential: "work-1", limit: {} },
    ],
    [
      "/v1/run/ended",
      { evidence: "RunRateLimited", limit: { credential: "work/1" } },
    ],
  ] as const)
    assert.equal(
      (await app.inject({ method: "POST", url, headers: held, payload }))
        .statusCode,
      400,
      JSON.stringify(payload),
    );
  assert.deepEqual(offered, [
    [{ ...runTotalsBody, credential: "work-1" }, usage],
    [{ ...runTotalsBody, credential: "work-1" }, undefined],
    ["RunRateLimited", limit],
  ]);
  await app.close();
});

/** The credential a run ended `RunCredentialAbsent` names as not delivered, and why. */
const runEndedAbsent = { credential: "chuggy.github", reason: "NotEnabled" };

test("a run's ending is taken under every label a run may end itself under", async () => {
  const offered: unknown[] = [];
  const app = runFigurePlane(offered);
  for (const evidence of runEndedEvidences)
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/v1/run/ended",
          headers: held,
          payload:
            evidence === "RunCredentialAbsent"
              ? { evidence, absent: runEndedAbsent }
              : { evidence },
        })
      ).statusCode,
      204,
      evidence,
    );
  assert.deepEqual(offered, [...runEndedEvidences]);
  await app.close();
});

test("a run ended for a credential not delivered hands its boundary the credential and why", async () => {
  const offered: unknown[] = [];
  const app = runEvidencePlane({
    endings: {
      end: (input) => {
        offered.push([input.evidence, input.absent]);
        return Promise.resolve(true);
      },
    },
  });
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/v1/run/ended",
        headers: held,
        payload: { evidence: "RunCredentialAbsent", absent: runEndedAbsent },
      })
    ).statusCode,
    204,
  );
  assert.deepEqual(offered, [["RunCredentialAbsent", runEndedAbsent]]);
  await app.close();
});

test("a totals or ending body the contract does not name reaches no boundary", async () => {
  const offered: unknown[] = [];
  const app = runFigurePlane(offered);
  const model = {
    model: "claude-fixture",
    tokensInput: 1,
    tokensOutput: 1,
    tokensCacheCreation: 1,
    tokensCacheRead: 1,
    costUsdMicros: 1,
  };
  for (const [url, payload] of [
    ["/v1/run/totals", { ...runTotalsBody, costBasis: "Invoice" }],
    [
      "/v1/run/totals",
      { ...runTotalsBody, recordedAt: "2026-08-27T00:00:00Z" },
    ],
    [
      "/v1/run/totals",
      { ...runTotalsBody, models: [{ ...model, recordedAt: "2026-08-27" }] },
    ],
    ["/v1/run/ended", { evidence: "LeaseExpired" }],
    ["/v1/run/ended", { evidence: "RunFailed", extra: 1 }],
    [
      "/v1/run/totals",
      {
        ...runTotalsBody,
        usage: {
          seven_day_opus: { utilization: 0, resetsAt: 1, observedAt: 1 },
        },
      },
    ],
    ["/v1/run/ended", { evidence: "RunRateLimited", limit: { resetsAt: 0.5 } }],
    ["/v1/run/ended", { evidence: "RunCredentialAbsent" }],
    ["/v1/run/ended", { evidence: "RunFailed", absent: runEndedAbsent }],
    [
      "/v1/run/ended",
      {
        evidence: "RunCredentialAbsent",
        absent: { ...runEndedAbsent, reason: "Expired" },
      },
    ],
  ] as const) {
    const refused = await app.inject({
      method: "POST",
      url,
      headers: held,
      payload,
    });
    assert.equal(refused.statusCode, 400, JSON.stringify(payload));
  }
  assert.deepEqual(offered, []);
  await app.close();
});

test("an ending the boundary refuses is a conflict and not a silent success", async () => {
  const app = runEvidencePlane({
    endings: { end: () => Promise.resolve(false) },
  });
  const refused = await app.inject({
    method: "POST",
    url: "/v1/run/ended",
    headers: held,
    payload: { evidence: "RunFailed" },
  });
  assert.equal(refused.statusCode, 409);
  await app.close();
});

/**
 * The credential route, whose refusals a pod reads as three different things: a
 * not-found sends it back to what its launcher mounted, an outage tells it to
 * ask again, and a dead bearer stops it.
 */
const credential = {
  username: "x-access-token",
  password: asForgeInstallationToken(fixtureForgeShapedToken),
  expiresAtMs: 1_700_000_000_000,
};

function credentialPlane(
  minted: WorkerPlaneCredentialMinted | undefined,
  asked: unknown[] = [],
  live = true,
) {
  return createWorkerPlaneApp({
    ...projectArtifactsService,
    ...heartbeatService,
    ...taskService,
    ...runEvidenceService,
    authority: {
      authenticate: (secret) =>
        Promise.resolve(
          secret === asAttemptCapabilitySecret("held")
            ? { ...authority, live }
            : undefined,
        ),
    },
    reservations: { reserve: () => Promise.resolve({ reserved: "Reserved" }) },
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    ready: () => Promise.resolve(true),
    uploadBytesMax: 64,
    ...(minted === undefined
      ? {}
      : {
          credentials: {
            attempt: (offered: unknown, repository: unknown) => {
              asked.push({ authority: offered, repository });
              return Promise.resolve(minted);
            },
            session: () => Promise.resolve({ minted: "NotFound" } as const),
          },
        }),
  });
}

test("an attempt is answered the credential minted for its own authority", async () => {
  const asked: unknown[] = [];
  const app = credentialPlane(
    { minted: "Credential", value: credential },
    asked,
  );

  const answered = await app.inject({
    method: "POST",
    url: "/v1/credential",
    headers: held,
  });

  assert.equal(answered.statusCode, 200);
  assert.deepEqual(answered.json(), credential);
  assert.deepEqual(
    asked,
    [{ authority, repository: undefined }],
    "the minting was handed something else",
  );
  await app.close();
});

/** A release in which an attempt may name a repository, and one before any could. */
const credentialNaming = { [workerContractHeader]: workerContractRelease };
const credentialUnnaming = { [workerContractHeader]: "1.7.0" };
const credentialSibling = "https://github.com/kasofsk/chuggy-common.git";

test("an attempt naming a repository is handed it, and one naming none is handed its own", async () => {
  const asked: unknown[] = [];
  const app = credentialPlane(
    { minted: "Credential", value: credential },
    asked,
  );

  for (const call of [
    { headers: json, payload: { repository: credentialSibling } },
    { headers: json, payload: {} },
    {},
  ]) {
    const answered = await app.inject({
      method: "POST",
      url: "/v1/credential",
      ...call,
      headers: { ...held, ...credentialNaming, ...call.headers },
    });
    assert.equal(answered.statusCode, 200, JSON.stringify(call));
    assert.deepEqual(answered.json(), credential);
  }
  assert.deepEqual(asked, [
    { authority, repository: credentialSibling },
    { authority, repository: undefined },
    { authority, repository: undefined },
  ]);
  await app.close();
});

test("a pod of a release before an attempt could name a repository is minted as it was, whatever body it sends", async () => {
  const asked: unknown[] = [];
  const app = credentialPlane(
    { minted: "Credential", value: credential },
    asked,
  );

  for (const release of [credentialUnnaming, {}])
    for (const payload of [
      { repository: credentialSibling },
      { unknown: true },
    ]) {
      const answered = await app.inject({
        method: "POST",
        url: "/v1/credential",
        headers: { ...held, ...release, ...json },
        payload,
      });
      assert.equal(answered.statusCode, 200, JSON.stringify(payload));
      assert.deepEqual(answered.json(), credential);
    }
  assert.deepEqual(
    asked,
    Array.from({ length: 4 }, () => ({ authority, repository: undefined })),
    "an earlier pod's body named a repository",
  );
  await app.close();
});

test("a body that is no credential request is refused before anything is minted", async () => {
  const asked: unknown[] = [];
  const app = credentialPlane(
    { minted: "Credential", value: credential },
    asked,
  );

  for (const payload of [
    { unknown: true },
    { repository: "" },
    { repository: 7 },
    { repository: "x".repeat(repositoryIdentityCharsMax + 1) },
  ]) {
    const refused = await app.inject({
      method: "POST",
      url: "/v1/credential",
      headers: { ...held, ...credentialNaming, ...json },
      payload,
    });
    assert.equal(refused.statusCode, 400, JSON.stringify(payload));
    assert.deepEqual(refused.json(), { action: "stop" });
  }
  assert.deepEqual(asked, [], "a malformed request reached the minting");
  await app.close();
});

test("a credential is minted for no bearer the attempt authority does not know", async () => {
  const asked: unknown[] = [];
  const app = credentialPlane(
    { minted: "Credential", value: credential },
    asked,
  );

  for (const headers of [
    {},
    { authorization: "Bearer unknown" },
    { authorization: `Bearer chgs_${"a".repeat(32)}` },
  ]) {
    const refused = await app.inject({
      method: "POST",
      url: "/v1/credential",
      headers,
    });
    assert.equal(refused.statusCode, 401);
    assert.deepEqual(refused.json(), { action: "stop" });
  }
  assert.deepEqual(asked, [], "an unauthenticated pod reached the minting");
  await app.close();
});

test("an attempt that is no longer live is minted nothing further", async () => {
  const asked: unknown[] = [];
  const app = credentialPlane(
    { minted: "Credential", value: credential },
    asked,
    false,
  );

  const refused = await app.inject({
    method: "POST",
    url: "/v1/credential",
    headers: held,
  });

  assert.equal(refused.statusCode, 401);
  assert.deepEqual(refused.json(), { action: "stop" });
  assert.deepEqual(asked, [], "a reported attempt was minted a credential");
  await app.close();
});

test("a plane holding no app key says so, and the pod keeps its mounted credential", async () => {
  const app = credentialPlane(undefined);

  const refused = await app.inject({
    method: "POST",
    url: "/v1/credential",
    headers: held,
  });

  assert.equal(refused.statusCode, 404);
  assert.deepEqual(refused.json(), { reason: "ForgeNotConfigured" });
  await app.close();
});

test("a refusal met past the address says which it was, and the contract reads each back", async () => {
  const repository = asRepositoryId(credentialSibling);
  const installationId = asForgeInstallationId("156786211");
  for (const [unreached, answer] of [
    [
      { reach: "Unselected", repository, app: "worker", installationId },
      {
        reach: "Unselected",
        repository: credentialSibling,
        app: "worker",
        installation: "156786211",
      },
    ],
    [
      { reach: "Refused", repository, app: "worker", installationId },
      {
        reach: "Refused",
        repository: credentialSibling,
        app: "worker",
        installation: "156786211",
      },
    ],
    [
      { reach: "Unclaimed", repository, app: "worker" },
      { reach: "Unclaimed", repository: credentialSibling, app: "worker" },
    ],
  ] as const) {
    const app = credentialPlane({ minted: "NotFound", unreached });
    const refused = await app.inject({
      method: "POST",
      url: "/v1/credential",
      headers: held,
    });
    assert.equal(refused.statusCode, 404);
    assert.deepEqual(refused.json(), {
      reason: "NotMinted",
      unreached: answer,
    });
    assert.deepEqual(
      workerCredentialAbsentSchema.parse(refused.json()),
      refused.json(),
      "the contract reads back what the plane answered",
    );
    await app.close();
  }
});

test("a refusal carries no action and an outage carries the wait, so a pod can tell them apart", async () => {
  const notMinted = credentialPlane({ minted: "NotFound" });
  const refused = await notMinted.inject({
    method: "POST",
    url: "/v1/credential",
    headers: held,
  });
  assert.equal(refused.statusCode, 404);
  assert.deepEqual(refused.json(), { reason: "NotMinted" });
  await notMinted.close();

  const unavailable = credentialPlane({ minted: "Unavailable" });
  const waiting = await unavailable.inject({
    method: "POST",
    url: "/v1/credential",
    headers: held,
  });
  assert.equal(waiting.statusCode, 503);
  assert.deepEqual(waiting.json(), { action: "retry" });
  assert.equal(waiting.headers["retry-after"], "1");
  await unavailable.close();
});

test("a release the plane does not serve is refused before any bearer is read, and one it serves is not, the first and none among them", async () => {
  let authenticated = 0;
  const app = createWorkerPlaneApp({
    ...inertWorkerPlane(64),
    authority: {
      authenticate: () => {
        authenticated += 1;
        return Promise.resolve(undefined);
      },
    },
  });
  const heartbeat = (release?: string) =>
    app.inject({
      method: workerPlaneRoutes.heartbeat.method,
      url: workerPlaneRoutes.heartbeat.path,
      headers: {
        ...held,
        ...(release === undefined ? {} : { [workerContractHeader]: release }),
      },
    });
  const served = workerContractAccepted.max;
  const accepted = [undefined, "1.0.0", "1.0.9", workerContractRelease];
  for (const release of accepted)
    assert.equal((await heartbeat(release)).statusCode, 401, String(release));
  for (const release of [
    `${String(served.major)}.${String(served.minor + 1)}.0`,
    "2.0.0",
    "1.0",
    "",
  ]) {
    const refused = await heartbeat(release);
    assert.equal(refused.statusCode, contractVersionRefusalStatus, release);
    assert.deepEqual(contractVersionRefusalSchema.parse(refused.json()), {
      action: "stop",
      reason: "UnsupportedContractVersion",
      accepted: { min: "1.0", max: workerContractVersionText(served) },
    });
  }
  assert.equal(
    authenticated,
    accepted.length,
    "a refused release reached the authority",
  );
  await app.close();
});

test("every answer names the plane's release, the probes' and the framework's own among them", async () => {
  const app = createWorkerPlaneApp({
    ...inertWorkerPlane(64),
    authority: {
      authenticate: (secret) =>
        secret === "held"
          ? Promise.resolve(authority)
          : Promise.reject(new Error("down")),
    },
    ready: () => Promise.resolve(false),
  });
  for (const [method, url, headers, status] of [
    ["GET", workerPlaneHealthRoutes.live.path, {}, 200],
    [
      "GET",
      workerPlaneHealthRoutes.live.path,
      { [workerContractHeader]: "2.0.0" },
      200,
    ],
    ["GET", workerPlaneHealthRoutes.ready.path, {}, 503],
    ["GET", "/v1/nothing", {}, 404],
    [
      "POST",
      workerPlaneRoutes.heartbeat.path,
      { authorization: "Bearer down" },
      500,
    ],
    [
      "POST",
      workerPlaneRoutes.report.path,
      { ...held, "content-type": "application/xml" },
      415,
    ],
  ] as const) {
    const answered = await app.inject({ method, url, headers, payload: "" });
    assert.equal(answered.statusCode, status, url);
    assert.equal(
      answered.headers[workerContractHeader],
      workerContractRelease,
      `${method} ${url} answered ${String(status)} naming no release`,
    );
  }
  await app.close();
});

/** A held credential's secret, which must reach the pod it is served to and nowhere else. */
const heldSecret = "held-secret-value";

const heldRoot = mkdtempSync(join(tmpdir(), "chuggy-held-credentials-"));
test.after(() => {
  rmSync(heldRoot, { recursive: true, force: true });
});

/** A roster holding `track-record` for the attempt's own project in `file`, read as the plane's root reads it. */
function heldPlane(
  found: WorkerTaskRead | undefined,
  file?: string,
): ReturnType<typeof createWorkerPlaneApp> {
  const roster: readonly HeldCredential[] =
    file === undefined
      ? []
      : [
          {
            credential: "track-record",
            partition: authority.partition,
            variable: "TRACK_RECORD_TOKEN_FILE",
            file,
          },
        ];
  return createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    tasks: attemptTasks(found),
    ...(file === undefined
      ? {}
      : {
          heldCredentials: credentialResolver([
            heldCredentialIssuer(roster, async (path) =>
              (await reporterSecretBytes(path))?.toString("utf8"),
            ),
          ]),
        }),
  });
}

async function heldAsked(
  app: ReturnType<typeof createWorkerPlaneApp>,
  payload: unknown,
  headers: Readonly<Record<string, string>> = held,
) {
  const answered = await app.inject({
    method: "POST",
    url: workerPlaneRoutes.heldCredentials.path,
    headers: { ...headers, ...json },
    payload: JSON.stringify(payload),
  });
  return { status: answered.statusCode, body: answered.body };
}

test("an attempt granted a held credential is served its file's text, trimmed, and read again as it changes", async () => {
  const file = join(heldRoot, "served");
  writeFileSync(file, `  ${heldSecret}\n`);
  const app = heldPlane(heldTask(["track-record"]), file);
  const ask = { credentials: ["track-record", "track-record", "other"] };

  const first = await heldAsked(app, ask);
  writeFileSync(file, "rotated\n");
  const second = await heldAsked(app, ask);

  assert.deepEqual(
    [first.status, JSON.parse(first.body)],
    [
      200,
      {
        credentials: [
          {
            credential: "track-record",
            variable: "TRACK_RECORD_TOKEN_FILE",
            secret: heldSecret,
          },
        ],
      },
    ],
  );
  assert.equal(second.status, 200);
  assert.equal(
    (JSON.parse(second.body) as { credentials: { secret: string }[] })
      .credentials[0]?.secret,
    "rotated",
  );
  await app.close();
});

test("a plane holding no roster serves an empty list to a granted attempt", async () => {
  const app = heldPlane(heldTask(["track-record"]));
  assert.deepEqual(await heldAsked(app, { credentials: ["track-record"] }), {
    status: 200,
    body: JSON.stringify({ credentials: [] }),
  });
  await app.close();
});

test("the resolver is handed the attempt's identity, the one repository its input bundle pinned, the names its configuration listed and its grant carries, and the names it asked", async () => {
  const asks: CredentialsAsk[] = [];
  const granted = heldTask(["track-record"]);
  const { invocation } = granted;
  assert.ok(invocation !== undefined);
  for (const found of [
    granted,
    {
      ...granted,
      invocation: {
        ...invocation,
        credentialsListed: ["track-record", "unlisted-grant"],
      },
    },
  ]) {
    const app = createWorkerPlaneApp({
      ...inertWorkerPlane(workerPlaneUploadBytesMax),
      tasks: attemptTasks(found),
      heldCredentials: {
        resolve: (ask) => {
          asks.push(ask);
          return Promise.resolve({
            resolved: "Credentials",
            credentials: [],
            absent: [],
          });
        },
      },
    });
    await heldAsked(app, { credentials: ["track-record", "other"] });
    await app.close();
  }
  const requester = {
    partition: authority.partition,
    ticket: granted.identity.ticket,
    task: granted.identity.task,
    repository: asRepositoryId("source"),
    taskKind: "Work",
    personal: true,
    overridden: false,
  };
  const asked = ["track-record", "other"];
  assert.deepEqual(asks, [
    { requester, listed: ["track-record"], granted: ["track-record"], asked },
    {
      requester,
      listed: ["track-record", "unlisted-grant"],
      granted: ["track-record"],
      asked,
    },
  ]);
});

test("a release that reads bundles is served every bundle and every absence, and any other only the one-secret credentials and no absence", async () => {
  const oneSecret: WorkerHeldCredentialBundle = {
    credential: "track-record",
    files: [
      { file: "secret", content: { kind: "Secret", secret: heldSecret } },
    ],
    variables: [
      { kind: "Path", variable: "TRACK_RECORD_TOKEN_FILE", file: "secret" },
    ],
    expiresAtMs: 1,
  };
  const wide: WorkerHeldCredentialBundle = {
    credential: "gh",
    files: oneSecret.files,
    variables: [
      { kind: "Path", variable: "GH_TOKEN_FILE", file: "secret" },
      { kind: "Value", variable: "GH_HOST", value: "github.com" },
    ],
  };
  const absent = [{ credential: "unheld", reason: "NotHeld" }] as const;
  const app = createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    tasks: attemptTasks(heldTask()),
    heldCredentials: {
      resolve: () =>
        Promise.resolve({
          resolved: "Credentials",
          credentials: [wide, oneSecret],
          absent,
        }),
    },
  });
  const ask = { credentials: ["gh", "track-record", "unheld"] };
  assert.deepEqual(
    await heldAsked(app, ask, {
      ...held,
      [workerContractHeader]: workerContractRelease,
    }),
    {
      status: 200,
      body: JSON.stringify({ credentials: [wide, oneSecret], absent }),
    },
  );
  for (const release of [undefined, "1.73.0"])
    assert.deepEqual(
      await heldAsked(
        app,
        ask,
        release === undefined
          ? held
          : { ...held, [workerContractHeader]: release },
      ),
      {
        status: 200,
        body: JSON.stringify({
          credentials: [
            {
              credential: "track-record",
              variable: "TRACK_RECORD_TOKEN_FILE",
              secret: heldSecret,
              expiresAtMs: 1,
            },
          ],
        }),
      },
      String(release),
    );
  await app.close();
});

test("a release that reads bundles is served a held file as a bundle, and told which listed names are not granted or not held", async () => {
  const file = join(heldRoot, "bundled");
  writeFileSync(file, heldSecret);
  const granted = heldTask(["track-record", "unheld"]);
  assert.ok(granted.invocation !== undefined);
  const app = heldPlane(
    {
      ...granted,
      invocation: {
        ...granted.invocation,
        credentialsListed: ["track-record", "unheld", "ungranted"],
      },
    },
    file,
  );
  assert.deepEqual(
    await heldAsked(
      app,
      { credentials: ["ungranted", "track-record", "unlisted", "unheld"] },
      { ...held, [workerContractHeader]: workerContractRelease },
    ),
    {
      status: 200,
      body: JSON.stringify({
        credentials: [
          {
            credential: "track-record",
            files: [
              {
                file: "secret",
                content: { kind: "Secret", secret: heldSecret },
              },
            ],
            variables: [
              {
                kind: "Path",
                variable: "TRACK_RECORD_TOKEN_FILE",
                file: "secret",
              },
            ],
          },
        ],
        absent: [
          { credential: "ungranted", reason: "NotGranted" },
          { credential: "unheld", reason: "NotHeld" },
        ],
      }),
    },
  );
  await app.close();
});

test("a credential held for another project, or not granted, is not served", async () => {
  const file = join(heldRoot, "unserved");
  writeFileSync(file, heldSecret);
  for (const found of [
    heldTask(["track-record"], {
      tenant: authority.partition.tenant,
      project: asProjectId("another"),
    }),
    heldTask(["track-record"], {
      tenant: asTenantId("another"),
      project: authority.partition.project,
    }),
    heldTask([]),
    heldTask(["other"]),
  ]) {
    const app = heldPlane(found, file);
    const answered = await heldAsked(app, { credentials: ["track-record"] });
    assert.deepEqual(
      answered,
      { status: 200, body: JSON.stringify({ credentials: [] }) },
      JSON.stringify(found.identity.partition),
    );
    await app.close();
  }
});

test("a granted attempt that asks for nothing is served nothing", async () => {
  const file = join(heldRoot, "unasked");
  writeFileSync(file, heldSecret);
  const app = heldPlane(heldTask(["track-record"]), file);
  assert.deepEqual(await heldAsked(app, { credentials: [] }), {
    status: 200,
    body: JSON.stringify({ credentials: [] }),
  });
  await app.close();
});

test("a body that is no ask is refused before any file is read", async () => {
  const app = heldPlane(heldTask(["track-record"]), join(heldRoot, "absent"));
  for (const payload of [
    {},
    { credentials: "track-record" },
    { credentials: [""] },
    { credentials: ["track-record"], unknown: true },
    {
      credentials: Array.from(
        { length: workerHeldCredentialsMax + 1 },
        () => "track-record",
      ),
    },
  ]) {
    const answered = await heldAsked(app, payload);
    assert.deepEqual(
      answered,
      { status: 400, body: JSON.stringify({ action: "stop" }) },
      JSON.stringify(payload),
    );
  }
  await app.close();
});

test("a bearer that is no live attempt is refused, and one whose grant is not recorded is told so", async () => {
  const file = join(heldRoot, "refused");
  writeFileSync(file, heldSecret);
  for (const [found, headers] of [
    [undefined, held],
    [{ ...heldTask(["track-record"]), live: false }, held],
    [heldTask(["track-record"]), {}],
    [
      heldTask(["track-record"]),
      { authorization: `Bearer chgs_${"a".repeat(32)}` },
    ],
  ] as const) {
    const app = heldPlane(found, file);
    assert.deepEqual(
      await heldAsked(app, { credentials: ["track-record"] }, headers),
      { status: 401, body: JSON.stringify({ action: "stop" }) },
    );
    await app.close();
  }
  const app = heldPlane(
    { live: true, identity: heldTask().identity, inputs: authority.inputs },
    file,
  );
  assert.deepEqual(await heldAsked(app, { credentials: ["track-record"] }), {
    status: 409,
    body: JSON.stringify({ action: "stop", reason: "TaskNotRecorded" }),
  });
  await app.close();
});

/** A plane whose task port reads `workload` beside a live attempt granted `track-record`, every requester its one issuer is handed recorded. */
function heldRequesterPlane(
  workload: WorkerTaskWorkload | undefined,
  requesters: CredentialRequester[],
): ReturnType<typeof createWorkerPlaneApp> {
  return createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    tasks: {
      ...attemptTasks(heldTask(["track-record"])),
      workload: () => Promise.resolve(workload),
    },
    heldCredentials: credentialResolver([
      {
        issue: (requester) => {
          requesters.push(requester);
          return Promise.resolve({ issued: "Absent", reason: "NotHeld" });
        },
      },
    ]),
  });
}

test("the issuer's requester carries the task's kind, an evaluation's evaluator key, the workload's name where the read names one, whether a member's runner claimed it and whether its ticket holds overrides", async () => {
  const identity = heldTask().identity;
  const who = {
    partition: authority.partition,
    ticket: identity.ticket,
    task: identity.task,
    repository: asRepositoryId("source"),
  };
  for (const workload of [
    {
      taskKind: "Work",
      workload: "implement",
      personal: true,
      overridden: false,
    },
    {
      taskKind: "Evaluation",
      evaluator: 2,
      workload: "review",
      personal: false,
      overridden: true,
    },
    { taskKind: "Work", personal: false, overridden: false },
    { taskKind: "Work", personal: true, overridden: true },
  ] as const) {
    const requesters: CredentialRequester[] = [];
    const app = heldRequesterPlane(workload, requesters);
    assert.deepEqual(
      await heldAsked(
        app,
        { credentials: ["track-record"] },
        { ...held, [workerContractHeader]: workerContractRelease },
      ),
      {
        status: 200,
        body: JSON.stringify({
          credentials: [],
          absent: [{ credential: "track-record", reason: "NotHeld" }],
        }),
      },
    );
    assert.deepEqual(requesters, [{ ...who, ...workload }]);
    await app.close();
  }
});

test("an ask naming a workload, a task kind or an evaluator key is refused, and no issuer is asked", async () => {
  const requesters: CredentialRequester[] = [];
  const app = heldRequesterPlane(
    { taskKind: "Work", personal: true, overridden: false },
    requesters,
  );
  for (const extra of [
    { workload: "review" },
    { taskKind: "Evaluation" },
    { evaluator: 2 },
  ]) {
    assert.deepEqual(
      await heldAsked(app, { credentials: ["track-record"], ...extra }),
      { status: 400, body: JSON.stringify({ action: "stop" }) },
      JSON.stringify(extra),
    );
  }
  assert.deepEqual(requesters, []);
  await app.close();
});

test("an attempt whose workload read finds nothing is refused as an unknown bearer is, and no issuer is asked", async () => {
  const requesters: CredentialRequester[] = [];
  const app = heldRequesterPlane(undefined, requesters);
  assert.deepEqual(await heldAsked(app, { credentials: ["track-record"] }), {
    status: 401,
    body: JSON.stringify({ action: "stop" }),
  });
  assert.deepEqual(requesters, []);
  await app.close();
});

test("a workload read that raises is answered as a task read that raises", async () => {
  const raised = () => Promise.reject(new Error("unreachable"));
  const statuses: number[] = [];
  for (const tasks of [
    { ...attemptTasks(heldTask(["track-record"])), work: raised },
    { ...attemptTasks(heldTask(["track-record"])), workload: raised },
  ]) {
    const app = createWorkerPlaneApp({
      ...inertWorkerPlane(workerPlaneUploadBytesMax),
      tasks,
    });
    statuses.push(
      (await heldAsked(app, { credentials: ["track-record"] })).status,
    );
    await app.close();
  }
  assert.deepEqual(statuses, [500, 500]);
});

test("a held file that cannot be read is an outage to wait out, naming no secret", async () => {
  const file = join(heldRoot, "vanishing");
  writeFileSync(file, heldSecret);
  const app = heldPlane(heldTask(["track-record"]), file);
  for (const unreadable of [
    () => {
      rmSync(file);
    },
    () => {
      writeFileSync(file, " \n");
    },
    () => {
      rmSync(file);
      mkdirSync(file);
    },
  ]) {
    unreadable();
    const answered = await app.inject({
      method: "POST",
      url: workerPlaneRoutes.heldCredentials.path,
      headers: { ...held, ...json },
      payload: { credentials: ["track-record"] },
    });
    assert.equal(answered.statusCode, 503);
    assert.equal(answered.headers["retry-after"], "1");
    assert.deepEqual(answered.json(), { action: "retry" });
    assert.doesNotMatch(answered.body, new RegExp(heldSecret, "u"));
  }
  await app.close();
});

/** The workflow runs credential's binding of the attempt's own repository, live with its runs on unless a case says otherwise. */
function workflowRunsBound(
  standing: Partial<ProjectRepositoryBound> = {},
): ProjectRepositoryBound {
  return {
    repository: asRepositoryId("source"),
    boundAt: "2026-11-01T00:00:00Z",
    landing: { kind: "PullRequest" },
    pipelinesWritable: false,
    pipelinesRunnable: true,
    ...standing,
  };
}

/** A plane serving the workflow runs credential to an attempt granted it whose task read finds `inputs`, its forge answering `minted`, every mint recorded. */
function workflowRunsPlane(options: {
  readonly inputs?: WorkerTaskRead["inputs"];
  readonly bound?: ProjectRepositoryBound | undefined;
  readonly minted?: ForgeTokenMinted;
  readonly mints?: unknown[];
}): ReturnType<typeof createWorkerPlaneApp> {
  const found: WorkerTaskRead = {
    ...heldTask([workflowRunsCredential]),
    inputs: options.inputs ?? authority.inputs,
  };
  return createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    tasks: attemptTasks(found),
    heldCredentials: credentialResolver([
      workflowRunsCredentialIssuer({
        bindings: {
          landing: () =>
            Promise.resolve(
              "bound" in options ? options.bound : workflowRunsBound(),
            ),
        },
        tokens: {
          token: (repository, partition, permissions, mint) => {
            options.mints?.push([repository, partition, permissions, mint]);
            return Promise.resolve(
              options.minted ?? {
                minted: "Token",
                token: asForgeInstallationToken("ghs_runs"),
                expiresAtMs: 5_000,
              },
            );
          },
        },
      }),
    ]),
  });
}

/** What a release that reads bundles is answered when it asks for the workflow runs credential. */
async function workflowRunsAsked(app: ReturnType<typeof createWorkerPlaneApp>) {
  const answered = await heldAsked(
    app,
    { credentials: [workflowRunsCredential] },
    { ...held, [workerContractHeader]: workerContractRelease },
  );
  await app.close();
  return answered;
}

test("an attempt granted the workflow runs credential is served a fresh token for the repository its own input bundle pinned", async () => {
  const mints: unknown[] = [];
  assert.deepEqual(await workflowRunsAsked(workflowRunsPlane({ mints })), {
    status: 200,
    body: JSON.stringify({
      credentials: [
        {
          credential: workflowRunsCredential,
          files: [
            { file: "token", content: { kind: "Secret", secret: "ghs_runs" } },
          ],
          variables: [
            { kind: "Path", variable: "GH_TOKEN_FILE", file: "token" },
          ],
          expiresAtMs: 5_000,
        },
      ],
      absent: [],
    }),
  });
  assert.deepEqual(mints, [
    [
      asRepositoryId("source"),
      authority.partition,
      "runPipelines",
      { unheld: true },
    ],
  ]);
});

test("the workflow runs credential is absent, and nothing minted, where the attempt pins no one repository or its binding does not enable it", async () => {
  const twoRepositories = [
    ...authority.inputs,
    { ordinal: 2, kind: "Repository", reference: "other", digest: "pin" },
  ] as const;
  for (const [why, options, reason] of [
    ["no repository pinned", { inputs: [] }, "IssuerRefused"],
    ["two repositories pinned", { inputs: twoRepositories }, "IssuerRefused"],
    ["no binding", { bound: undefined }, "NotEnabled"],
    [
      "retired binding",
      { bound: workflowRunsBound({ retiredAt: "2026-11-02T00:00:00Z" }) },
      "NotEnabled",
    ],
    [
      "workflow runs off",
      { bound: workflowRunsBound({ pipelinesRunnable: false }) },
      "NotEnabled",
    ],
  ] as const) {
    const mints: unknown[] = [];
    assert.deepEqual(
      await workflowRunsAsked(workflowRunsPlane({ ...options, mints })),
      {
        status: 200,
        body: JSON.stringify({
          credentials: [],
          absent: [{ credential: workflowRunsCredential, reason }],
        }),
      },
      why,
    );
    assert.deepEqual(mints, [], why);
  }
});

test("a workflow runs mint the forge refuses is absent, and one it could not answer is an outage", async () => {
  assert.deepEqual(
    await workflowRunsAsked(
      workflowRunsPlane({ minted: { minted: "Denied" } }),
    ),
    {
      status: 200,
      body: JSON.stringify({
        credentials: [],
        absent: [
          { credential: workflowRunsCredential, reason: "IssuerRefused" },
        ],
      }),
    },
  );
  assert.deepEqual(
    await workflowRunsAsked(
      workflowRunsPlane({ minted: { minted: "Unavailable" } }),
    ),
    { status: 503, body: JSON.stringify({ action: "retry" }) },
  );
});

test("a listed connector credential is weighed against the attempt's own project's connectors, never its grant", async () => {
  const holding = connectorCredentialOf("deploy");
  const lacking = connectorCredentialOf("absent");
  const looked: unknown[] = [];
  const granted = heldTask([]);
  assert.ok(granted.invocation !== undefined);
  const found: WorkerTaskRead = {
    ...granted,
    invocation: {
      ...granted.invocation,
      credentialsListed: [holding, lacking],
    },
  };
  const app = createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    tasks: attemptTasks(found),
    heldCredentials: credentialResolver([], {
      connector: (partition, name) => {
        looked.push([partition, name]);
        return Promise.resolve(
          name === "deploy"
            ? {
                connector: {
                  name,
                  kind: "Anthropic",
                  settings: { organizationId: "org", federationRuleId: "rule" },
                },
                revision: 1,
              }
            : undefined,
        );
      },
    }),
  });
  assert.deepEqual(
    await heldAsked(
      app,
      { credentials: [holding, lacking] },
      { ...held, [workerContractHeader]: workerContractRelease },
    ),
    {
      status: 200,
      body: JSON.stringify({
        credentials: [],
        absent: [
          { credential: holding, reason: "NotHeld" },
          { credential: lacking, reason: "NotEnabled" },
        ],
      }),
    },
  );
  assert.deepEqual(looked, [
    [authority.partition, "deploy"],
    [authority.partition, "absent"],
  ]);
  await app.close();
});

const connectorSigner = await (async () => {
  const built = await jobIdentitySigner([
    generateKeyPairSync("rsa", { modulusLength: 2048 })
      .privateKey.export({ format: "pem", type: "pkcs8" })
      .toString(),
  ]);
  assert.equal(built.result, "Built");
  return built.signer;
})();

/** A plane whose attempt lists `deploy` and `absent`, its project holding `deploy` alone, with the connector issuers `identity` composes. */
function connectorPlane(
  identity: JobIdentityIssuing | undefined,
): ReturnType<typeof createWorkerPlaneApp> {
  const granted = heldTask([]);
  assert.ok(granted.invocation !== undefined);
  const found: WorkerTaskRead = {
    ...granted,
    invocation: {
      ...granted.invocation,
      credentialsListed: [
        connectorCredentialOf("deploy"),
        connectorCredentialOf("absent"),
      ],
    },
  };
  const connectors: ProjectConnectorRead = {
    connector: (partition, name) =>
      Promise.resolve(
        name === "deploy" && partition === authority.partition
          ? {
              connector: {
                name,
                kind: "Anthropic",
                settings: { organizationId: "org", federationRuleId: "rule" },
              },
              revision: 1,
            }
          : undefined,
      ),
  };
  return createWorkerPlaneApp({
    ...inertWorkerPlane(workerPlaneUploadBytesMax),
    tasks: {
      ...attemptTasks(found),
      workload: () =>
        Promise.resolve({
          taskKind: "Work",
          workload: "implement",
          personal: true,
          overridden: false,
        }),
    },
    heldCredentials: credentialResolver(
      connectorCredentialIssuers(identity, {
        connectors,
        nowMs: () => 1_800_000_000_000,
      }),
      connectors,
    ),
  });
}

const connectorAsk = {
  credentials: [
    connectorCredentialOf("deploy"),
    connectorCredentialOf("absent"),
  ],
};

test("a plane holding an identity issuer serves a held connector a fresh token's bundle, and an unheld one is not enabled", async () => {
  const app = connectorPlane({
    issuerBaseUrl: "https://identity.example",
    signer: connectorSigner,
  });
  const answered = await heldAsked(app, connectorAsk, {
    ...held,
    [workerContractHeader]: workerContractRelease,
  });
  await app.close();
  assert.equal(answered.status, 200);
  const body = workerHeldCredentialsAnswerSchema.parse(
    JSON.parse(answered.body),
  );
  assert.deepEqual(body.absent, [
    { credential: connectorCredentialOf("absent"), reason: "NotEnabled" },
  ]);
  const [bundle] = body.credentials;
  assert.ok(bundle !== undefined && "files" in bundle);
  assert.equal(body.credentials.length, 1);
  assert.equal(bundle.credential, connectorCredentialOf("deploy"));
  const token = bundle.files.find((file) => file.file === "token")?.content;
  assert.ok(token?.kind === "Secret");
  const { payload } = await jwtVerify(
    token.secret,
    createLocalJWKSet({ keys: [...connectorSigner.keySet().keys] }),
    { currentDate: new Date(1_800_000_000_000) },
  );
  assert.equal(payload.iss, "https://identity.example/tenant");
  assert.equal(payload.sub, "project:project:workload:implement:task:work");
  assert.equal(bundle.expiresAtMs, (payload.exp ?? 0) * 1000);
});

test("a plane holding no identity issuer answers a held connector not held, and a release that reads no bundles is answered alike either way", async () => {
  const unissued = connectorPlane(undefined);
  assert.deepEqual(
    await heldAsked(unissued, connectorAsk, {
      ...held,
      [workerContractHeader]: workerContractRelease,
    }),
    {
      status: 200,
      body: JSON.stringify({
        credentials: [],
        absent: [
          { credential: connectorCredentialOf("deploy"), reason: "NotHeld" },
          { credential: connectorCredentialOf("absent"), reason: "NotEnabled" },
        ],
      }),
    },
  );
  const old: unknown[] = [];
  for (const app of [
    unissued,
    connectorPlane({
      issuerBaseUrl: "https://identity.example",
      signer: connectorSigner,
    }),
  ]) {
    old.push(await heldAsked(app, connectorAsk));
    await app.close();
  }
  assert.deepEqual(old, [
    { status: 200, body: JSON.stringify({ credentials: [] }) },
    { status: 200, body: JSON.stringify({ credentials: [] }) },
  ]);
});
