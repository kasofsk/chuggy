import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import type pg from "pg";

import type { ConfigurationOverrides } from "../../src/contract/configurationOverrides.ts";
import { nativeHttpMediaType } from "../../src/contract/http.ts";
import {
  draftInitializationResponseSchema,
  draftResponseSchema,
  draftWrittenResponseSchema,
  operationResponseSchema,
  ticketResponseSchema,
  type DraftResponse,
} from "../../src/contract/responses.ts";

import { createNativeHttpApp } from "../../src/adapters/http/server.ts";
import { postgresPinnedConfigurations } from "../../src/adapters/postgres/pinnedConfigurations.ts";
import { postgresPool } from "../../src/adapters/postgres/pool.ts";
import type {
  ProjectAccess,
  ProjectAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import { postgresExecutionBacklogGuard } from "../../src/adapters/postgres/schedulerContext.ts";
import { apiRole } from "../../src/adapters/postgres/schema.ts";
import { postgresTicketBrief } from "../../src/adapters/postgres/ticketBrief.ts";
import { composeNativeWeb } from "../../src/compose.ts";
import {
  asConfigurationRevisionId,
  canonicalConfigurationOf,
  type CanonicalConfiguration,
} from "../../src/interpreter/authoring.ts";
import { asPrincipal } from "../../src/interpreter/nativeWeb.ts";
import { postgresInstallationAuthority } from "../../src/adapters/postgres/installationAuthority.ts";
import type { ConfigurationPin } from "../../src/interpreter/projectDecision.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  projectWriterDecide,
  projectWriterLoad,
} from "../../src/interpreter/projectWriter.ts";
import {
  blessedPracticeCatalog,
  composeTaskInvocation,
} from "../../src/interpreter/taskBriefing.ts";
import { plainAuthoring } from "../actor/harness.ts";
import {
  postgresHarnessBinding,
  postgresHarnessConfiguration,
  postgresHarnessHeld,
  postgresHarnessKeying,
  postgresHarnessOpen,
  postgresHarnessProject,
  postgresHarnessSubmission,
  postgresHarnessUrl,
  postgresHarnessWriter,
  type PostgresHarness,
} from "./harness.ts";
import { schedulerRolePool } from "./schedulerHarness.ts";

function apiUrl(): string {
  const url = new URL(postgresHarnessUrl());
  url.searchParams.set("options", `-c role=${apiRole}`);
  return url.toString();
}

/**
 * The real composition behind a real server: the API's own pool, the boundary
 * `composeNativeWeb` builds over it, and the app the routes are registered on.
 * A suite here is about what that composition reaches, so nothing about it is
 * a double.
 */
function composedIngress(access: ProjectAccess) {
  const pool = postgresPool(apiUrl());
  const app = createNativeHttpApp(
    composeNativeWeb(
      pool,
      postgresHarnessKeying(),
      access,
      postgresExecutionBacklogGuard(pool),
    ),
    {
      authenticateBearer: () =>
        Promise.resolve({
          authenticated: "Bearer" as const,
          bearer: { principal },
        }),
    },
    { ready: () => Promise.resolve(true) },
    postgresInstallationAuthority(pool),
  );
  return { pool, app };
}

const principal = asPrincipal("oidc-principal");

function submissionBody(operation: string, mutation: string): string {
  return JSON.stringify({
    operation,
    mutation: { mutation, ticket: 1 },
  });
}

async function acceptAndRetry(
  address: string,
  harness: PostgresHarness,
  partition: Partition,
): Promise<string> {
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  const headers = {
    authorization: "Bearer token",
    "content-type": "application/vnd.chuggy.v1+json",
    "idempotency-key": "same-key",
  };
  const accepted = await fetch(`${root}/operations`, {
    method: "POST",
    headers,
    body: submissionBody("original-operation", "ResumeTicket"),
  });
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), {
    operation: "original-operation",
    state: "Pending",
  });
  assert.deepEqual(
    await harness.query(
      `SELECT i.state,p.head::text AS head
         FROM operation o JOIN project p USING (tenant,project)
         JOIN decision_input i ON i.tenant=o.tenant AND i.project=o.project
          AND i.input_kind='Operation' AND i.input_id=o.operation
        WHERE o.tenant=$1 AND o.project=$2 AND o.operation=$3`,
      [partition.tenant, partition.project, "original-operation"],
    ),
    [{ state: "Pending", head: "0" }],
  );
  const retry = await fetch(`${root}/operations`, {
    method: "POST",
    headers,
    body: submissionBody("retry-operation", "ResumeTicket"),
  });
  assert.deepEqual(await retry.json(), {
    operation: "original-operation",
    state: "Pending",
  });
  const conflict = await fetch(`${root}/operations`, {
    method: "POST",
    headers,
    body: submissionBody("conflict-operation", "RevokeTicket"),
  });
  assert.equal(conflict.status, 409);
  assert.doesNotMatch(await conflict.text(), /original-operation/u);
  return root;
}

test("real HTTP ingress accepts once and observes the separate writer", async () => {
  const harness = await postgresHarnessOpen();
  const partition = await postgresHarnessProject(
    harness.store,
    "http-boundary",
  );
  harness.access.grant({
    partition,
    principal,
    access: new Set(["Read", "Mutate", "DispatchTicket"]),
  });
  const { pool, app } = composedIngress(harness.access);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  try {
    assert.deepEqual(
      (await pool.query<{ role: string }>("SELECT current_user AS role")).rows,
      [{ role: apiRole }],
    );
    const root = await acceptAndRetry(address, harness, partition);
    const lease = await postgresHarnessHeld(harness.store, partition, "http");
    const input = await harness.discovery.next(partition, 300);
    assert.ok(input !== undefined);
    await projectWriterDecide(
      postgresHarnessWriter(harness),
      await projectWriterLoad(postgresHarnessWriter(harness), lease),
      input,
    );
    const observed = await fetch(`${root}/operations/original-operation`, {
      headers: { authorization: "Bearer token" },
    });
    assert.equal(observed.status, 200);
    assert.equal(
      ((await observed.json()) as { state: string }).state,
      "Refused",
    );
  } finally {
    await app.close();
    await pool.end();
    await harness.close();
  }
});

/** The headers a member's request carries, the media type the API reads a body as among them. */
const ingressHeaders = {
  authorization: "Bearer token",
  "content-type": nativeHttpMediaType,
};

/** The authoring a draft is filed with through the real door, as the wire carries it. */
const ingressAuthoring = {
  dependencies: [...plainAuthoring.deps],
  program: plainAuthoring.prog,
};

/** The fence a draft is filed against, read fresh from the real door. */
async function ingressFence(root: string, revision: string) {
  const initialized = await fetch(`${root}/draft-initializations/${revision}`, {
    headers: ingressHeaders,
  });
  assert.equal(initialized.status, 200);
  return draftInitializationResponseSchema.parse(await initialized.json())
    .fence;
}

/** Files one draft through the real door with `intent` and reads it back over the wire. */
async function ingressDraft(
  root: string,
  revision: string,
  repository: string,
  intent: string,
  overrides?: ConfigurationOverrides,
): Promise<DraftResponse> {
  const fence = await ingressFence(root, revision);
  const filed = await fetch(`${root}/drafts`, {
    method: "POST",
    headers: ingressHeaders,
    body: JSON.stringify({
      configurationRevision: revision,
      configurationDigest: fence.configurationDigest,
      expectedProjectSequence: fence.projectSequence,
      authoring: ingressAuthoring,
      brief: { intent, links: [], repository },
      ...(overrides === undefined ? {} : { overrides }),
    }),
  });
  const answered = await filed.text();
  assert.equal(filed.status, 201, answered);
  const draft = draftResponseSchema.parse(JSON.parse(answered));
  const read = await fetch(`${root}/drafts/${String(draft.ticket)}`, {
    headers: ingressHeaders,
  });
  assert.equal(read.status, 200);
  const held = draftResponseSchema.parse(await read.json());
  assert.equal(
    held.brief?.intent,
    intent,
    "the draft's row holds the intent as it was written",
  );
  assert.deepEqual(held.overrides, overrides);
  return draft;
}

/** Releases one draft through the real door, which is what freezes the brief a launch reads. */
async function ingressRelease(root: string, draft: DraftResponse) {
  const released = await fetch(`${root}/operations`, {
    method: "POST",
    headers: { ...ingressHeaders, "idempotency-key": `key-${randomUUID()}` },
    body: JSON.stringify({
      operation: `release-${randomUUID()}`,
      mutation: {
        mutation: "ReleaseDraft",
        ticket: draft.ticket,
        authoringVersion: draft.authoringVersion,
        configurationRevision: draft.configurationRevision,
      },
    }),
  });
  assert.equal(released.status, 202, await released.text());
}

/** The lines the launch of `ticket` is briefed with as the ticket's own words, composed as the scheduler composes them: from the brief and the pinned configuration its own credential reads. */
async function ingressBriefedIntent(
  scheduler: pg.Pool,
  partition: Partition,
  ticket: number,
  pin: ConfigurationPin,
): Promise<readonly string[] | undefined> {
  const brief = await postgresTicketBrief(scheduler).brief(partition, ticket);
  const pinned = await postgresPinnedConfigurations(scheduler).configuration(
    partition,
    { ...pin, ticket, taskKind: "Work" },
  );
  if (brief === undefined || pinned.read !== "Configuration")
    assert.fail("the released ticket has no brief or no pinned configuration");
  const composed = composeTaskInvocation(blessedPracticeCatalog, {
    purpose: "Work",
    pin,
    configuration: pinned.configuration,
    runtime: { changedFiles: [], handoff: [] },
    readOnlyRepositories: [],
    dependencyDeliveries: [],
    priorWorkReports: { reports: [] },
    priorEvaluationReports: { reports: [] },
    brief,
    grant: {
      tools: [],
      credentials: [],
      network: false,
      filesystem: "WriteWorkspace",
      mayCompleteTask: false,
    },
  });
  if (composed.composed !== "Composed")
    assert.fail(`the launch is blocked: ${composed.fault}`);
  return composed.invocation.briefing.sections.find(
    (section) => section.section === "TicketIntent",
  )?.lines;
}

/**
 * An intent as its author wrote it, one paragraph on one line and one of many
 * short lines, each past what a line and a count of lines used to admit.
 */
const ingressIntents = [
  [`${"word ".repeat(399)}words`],
  Array.from({ length: 40 }, (_, at) => `Line ${String(at)} of the statement.`),
];

/**
 * The whole way an intent goes, over the REAL composition: in at the door, into
 * the draft's row, out over the wire, through a release, and into the briefing
 * a launch composes from what the release froze. A suite over a double settles
 * each step and not that the same text survives all of them.
 */
test("real HTTP ingress admits an intent of one long line, and one of many lines, and a launch is briefed with each as written", async () => {
  const harness = await postgresHarnessOpen();
  const partition = await postgresHarnessProject(harness.store, "http-intent");
  harness.access.grant({
    partition,
    principal,
    access: new Set(["Read", "Mutate"]),
  });
  const repository = await postgresHarnessBinding(harness, partition);
  const revision = asConfigurationRevisionId(`config-${randomUUID()}`);
  const configured = await harness.authoring.createConfiguration({
    partition,
    authority: postgresHarnessSubmission(partition, "http-intent").authority,
    revision,
    canonical: postgresHarnessConfiguration,
  });
  assert.equal(configured.created, "Created");
  const { pool, app } = composedIngress(harness.access);
  const scheduler = schedulerRolePool();
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  try {
    const writer = postgresHarnessWriter(harness);
    let memory = await projectWriterLoad(
      writer,
      await postgresHarnessHeld(harness.store, partition, "http-intent"),
    );
    for (const lines of ingressIntents) {
      const draft = await ingressDraft(
        root,
        revision,
        repository,
        lines.join("\n"),
      );
      await ingressRelease(root, draft);
      const input = await harness.discovery.next(partition, 300);
      assert.ok(input !== undefined);
      const decision = await projectWriterDecide(writer, memory, input);
      memory = decision.memory;
      assert.equal(decision.decided.decided, "Committed");
      assert.deepEqual(
        await ingressBriefedIntent(scheduler, partition, draft.ticket, {
          configurationRevision: revision,
          configurationDigest:
            configured.created === "Created" ? configured.revision.digest : "",
        }),
        lines,
      );
    }
  } finally {
    await app.close();
    await scheduler.end();
    await pool.end();
    await harness.close();
  }
});

/**
 * The overrides a draft is filed with, over the REAL composition: in at the
 * door, back out with the draft, through a release, and out again with the
 * ticket's own read, which is what a ticket's page fetches.
 */
test("real HTTP ingress files a draft's overrides and a released ticket's read answers them", async () => {
  const harness = await postgresHarnessOpen();
  const partition = await postgresHarnessProject(
    harness.store,
    "http-overrides",
  );
  harness.access.grant({
    partition,
    principal,
    access: new Set(["Read", "Mutate", "OverrideTicketConfig"]),
  });
  const repository = await postgresHarnessBinding(harness, partition);
  const revision = asConfigurationRevisionId(`config-${randomUUID()}`);
  const configured = await harness.authoring.createConfiguration({
    partition,
    authority: postgresHarnessSubmission(partition, "http-overrides").authority,
    revision,
    canonical: postgresHarnessConfiguration,
  });
  assert.equal(configured.created, "Created");
  const { pool, app } = composedIngress(harness.access);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  const overrides = { work: { instructions: ["Do it this way."] } };
  try {
    const writer = postgresHarnessWriter(harness);
    const memory = await projectWriterLoad(
      writer,
      await postgresHarnessHeld(harness.store, partition, "http-overrides"),
    );
    const draft = await ingressDraft(
      root,
      revision,
      repository,
      "Do it.",
      overrides,
    );
    await ingressRelease(root, draft);
    const input = await harness.discovery.next(partition, 300);
    assert.ok(input !== undefined);
    assert.equal(
      (await projectWriterDecide(writer, memory, input)).decided.decided,
      "Committed",
    );
    const read = await fetch(`${root}/tickets/${String(draft.ticket)}`, {
      headers: ingressHeaders,
    });
    assert.equal(read.status, 200);
    assert.deepEqual(
      ticketResponseSchema.parse(await read.json()).overrides,
      overrides,
    );
  } finally {
    await app.close();
    await pool.end();
    await harness.close();
  }
});

/** How a draft is deleted: by a DELETE with no body, framed as a session's tool frames one or as a plain client does. */
const ingressDeletionHeaders: readonly Readonly<Record<string, string>>[] = [
  {
    authorization: "Bearer token",
    accept: nativeHttpMediaType,
    "content-type": nativeHttpMediaType,
  },
  { authorization: "Bearer token" },
];

/**
 * Files a draft and deletes it with a bodyless DELETE framed by `headers`, first
 * behind the `authoringVersion` its read reports and then at it.
 */
async function ingressDraftDeleted(
  root: string,
  revision: string,
  repository: string,
  headers: Readonly<Record<string, string>>,
): Promise<void> {
  const { ticket } = await ingressDraft(root, revision, repository, "Do it.");
  const draft = `${root}/drafts/${String(ticket)}`;
  const read = await fetch(draft, { headers: ingressHeaders });
  const { authoringVersion } = draftResponseSchema.parse(await read.json());
  const deletion = (expectedVersion: number) =>
    fetch(`${draft}?expectedVersion=${String(expectedVersion)}`, {
      method: "DELETE",
      headers,
      redirect: "manual",
    });
  const stale = await deletion(authoringVersion - 1);
  assert.deepEqual(
    { status: stale.status, body: await stale.json() },
    {
      status: 409,
      body: {
        error: { code: "DraftChanged", message: "The draft has changed." },
        currentVersion: authoringVersion,
      },
    },
  );
  const deleted = await deletion(authoringVersion);
  const answered = await deleted.text();
  assert.equal(deleted.status, 200, answered);
  assert.equal(
    draftResponseSchema.parse(JSON.parse(answered)).state,
    "Deleted",
  );
}

/**
 * A draft's deletion over the REAL composition, fenced on the `authoringVersion`
 * its read reports, and sent by `fetch` as a session's tool sends it. A fence
 * behind that version is a conflict naming the current one, and leaves the
 * draft in place.
 */
test("real HTTP ingress deletes a draft at the version its read reports, under the API's media type with no body or with no media type", async () => {
  const harness = await postgresHarnessOpen();
  const partition = await postgresHarnessProject(
    harness.store,
    "http-draft-deletion",
  );
  harness.access.grant({
    partition,
    principal,
    access: new Set(["Read", "Mutate"]),
  });
  const repository = await postgresHarnessBinding(harness, partition);
  const revision = asConfigurationRevisionId(`config-${randomUUID()}`);
  const configured = await harness.authoring.createConfiguration({
    partition,
    authority: postgresHarnessSubmission(partition, "http-draft-deletion")
      .authority,
    revision,
    canonical: postgresHarnessConfiguration,
  });
  assert.equal(configured.created, "Created");
  const { pool, app } = composedIngress(harness.access);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  try {
    for (const headers of ingressDeletionHeaders)
      await ingressDraftDeleted(root, revision, repository, headers);
  } finally {
    await app.close();
    await pool.end();
    await harness.close();
  }
});

/** Files one draft through the real door with `brief`, against a fence read fresh. */
async function ingressLandingCreated(
  root: string,
  revision: string,
  brief: object,
) {
  const fence = await ingressFence(root, revision);
  return ingressLandingWritten(`${root}/drafts`, "POST", {
    configurationRevision: revision,
    configurationDigest: fence.configurationDigest,
    expectedProjectSequence: fence.projectSequence,
    authoring: ingressAuthoring,
    brief,
  });
}

/** One draft write's status, the draft it answers and the landing beside it. */
async function ingressLandingWritten(
  path: string,
  method: "POST" | "PUT",
  body: object,
) {
  const written = await fetch(path, {
    method,
    headers: ingressHeaders,
    body: JSON.stringify(body),
  });
  const answered = await written.text();
  assert.equal(written.status, method === "POST" ? 201 : 200, answered);
  return draftWrittenResponseSchema.parse(JSON.parse(answered));
}

/** A project whose one repository is bound to land by pull request, and a configuration to file drafts against. */
async function ingressLandingProject(harness: PostgresHarness) {
  const partition = await postgresHarnessProject(harness.store, "http-landing");
  harness.access.grant({
    partition,
    principal,
    access: new Set(["Read", "Mutate"]),
  });
  const repository = await postgresHarnessBinding(harness, partition);
  await harness.query(
    `UPDATE project_repository SET landing_kind='PullRequest',landing_mode=NULL,landing_policy=NULL
      WHERE tenant=$1 AND project=$2 AND repository=$3`,
    [partition.tenant, partition.project, repository],
  );
  const revision = asConfigurationRevisionId(`config-${randomUUID()}`);
  const configured = await harness.authoring.createConfiguration({
    partition,
    authority: postgresHarnessSubmission(partition, "http-landing").authority,
    revision,
    canonical: postgresHarnessConfiguration,
  });
  assert.equal(configured.created, "Created");
  return { partition, repository, revision };
}

/**
 * Where a draft's landing came from, over the REAL composition: a landing no
 * brief names is the repository's, which the server's own function resolves
 * from the binding, so a suite over a double would only agree with itself.
 */
test("real HTTP ingress answers each draft write's landing and who named it, the repository's resolved from its binding", async () => {
  const harness = await postgresHarnessOpen();
  const { partition, repository, revision } =
    await ingressLandingProject(harness);
  const { pool, app } = composedIngress(harness.access);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  const brief = {
    intent: "Land it.",
    links: [],
    repository,
    branch: "refs/heads/work",
  };
  try {
    const created = await ingressLandingCreated(root, revision, brief);
    assert.deepEqual(created.landing, {
      kind: "PullRequest",
      source: "Repository",
    });
    const revise = async (expectedVersion: number, written: object) =>
      (
        await ingressLandingWritten(
          `${root}/drafts/${String(created.ticket)}`,
          "PUT",
          {
            expectedVersion,
            configurationRevision: revision,
            authoring: ingressAuthoring,
            brief: written,
          },
        )
      ).landing;
    assert.deepEqual(
      await revise(1, { ...brief, finalization: { mode: "Push" } }),
      { kind: "GitMerge", mode: "Push", policy: "Direct", source: "Brief" },
    );
    assert.deepEqual(
      await revise(2, brief),
      { kind: "PullRequest", source: "Repository" },
      "a revision naming no landing takes the repository's again",
    );
    assert.deepEqual(
      (
        await ingressLandingCreated(root, revision, {
          intent: "Land it.",
          links: [],
        })
      ).landing,
      { kind: "GitMerge", mode: "Push", policy: "Direct", source: "Default" },
    );
  } finally {
    await app.close();
    await pool.end();
    await harness.close();
  }
});

/** A document whose one evaluation stage runs commands, which a brief's checks join. */
const ingressCheckedConfiguration = canonicalConfigurationOf({
  ...(JSON.parse(postgresHarnessConfiguration) as Record<string, unknown>),
  evaluations: [{ purpose: "Check", checks: [".chug/tasks/ci.sh"] }],
});

/** Files one draft through the real door running `stages` stages, or `program` where one is named, its brief carrying `checks`. */
async function ingressProgrammed(
  root: string,
  revision: string,
  repository: string,
  stages: number,
  checks: readonly string[],
  program: readonly {
    readonly key: number;
    readonly evaluators: readonly { readonly key: number }[];
  }[] = Array.from({ length: stages }, (_, at) => ({
    key: at + 1,
    evaluators: [{ key: 1 }],
  })),
): Promise<DraftResponse> {
  const fence = await ingressFence(root, revision);
  const filed = await fetch(`${root}/drafts`, {
    method: "POST",
    headers: ingressHeaders,
    body: JSON.stringify({
      configurationRevision: revision,
      configurationDigest: fence.configurationDigest,
      expectedProjectSequence: fence.projectSequence,
      authoring: { dependencies: [], program },
      brief: { intent: "Check it.", links: [], repository, checks },
    }),
  });
  const answered = await filed.text();
  assert.equal(filed.status, 201, answered);
  return draftResponseSchema.parse(JSON.parse(answered));
}

/** Submits one draft's release through the real door, answering its status and body. */
async function ingressReleasing(
  root: string,
  draft: DraftResponse,
  operation: string,
): Promise<{ readonly status: number; readonly body: unknown }> {
  const released = await fetch(`${root}/operations`, {
    method: "POST",
    headers: { ...ingressHeaders, "idempotency-key": `key-${randomUUID()}` },
    body: JSON.stringify({
      operation,
      mutation: {
        mutation: "ReleaseDraft",
        ticket: draft.ticket,
        authoringVersion: draft.authoringVersion,
        configurationRevision: draft.configurationRevision,
      },
    }),
  });
  return { status: released.status, body: await released.json() };
}

/**
 * A program running less than its plan over the REAL composition: refused at
 * the door, naming the permit, to a member who does not hold it, and let
 * through for one who does; and refused at the decision whoever releases it
 * where it leaves out the stage the brief's checks join.
 */
test("real HTTP ingress refuses a short program without SkipPlannedEvaluations, and a program skipping the brief's checks to anyone", async () => {
  const harness = await postgresHarnessOpen();
  const partition = await postgresHarnessProject(harness.store, "http-short");
  const member = ["Read", "Mutate"] as const;
  harness.access.grant({ partition, principal, access: new Set(member) });
  const repository = await postgresHarnessBinding(harness, partition);
  const revision = asConfigurationRevisionId(`config-${randomUUID()}`);
  const configured = await harness.authoring.createConfiguration({
    partition,
    authority: postgresHarnessSubmission(partition, "http-short").authority,
    revision,
    canonical: ingressCheckedConfiguration,
  });
  assert.equal(configured.created, "Created");
  const { pool, app } = composedIngress(harness.access);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  try {
    const writer = postgresHarnessWriter(harness);
    let memory = await projectWriterLoad(
      writer,
      await postgresHarnessHeld(harness.store, partition, "http-short"),
    );
    const decided = async (operation: string) => {
      const input = await harness.discovery.next(partition, 300);
      assert.ok(input !== undefined);
      memory = (await projectWriterDecide(writer, memory, input)).memory;
      const read = await fetch(`${root}/operations/${operation}`, {
        headers: ingressHeaders,
      });
      return operationResponseSchema.parse(await read.json());
    };
    const skipping = await ingressProgrammed(root, revision, repository, 0, [
      "npm test",
    ]);
    const refused = await ingressReleasing(root, skipping, "short-member");
    assert.equal(refused.status, 403);
    const error = (refused.body as { error: { code: string; message: string } })
      .error;
    assert.equal(error.code, "ProgramSkipsPlannedEvaluations");
    assert.match(error.message, /skip_planned_evaluations/u);

    const whole = await ingressProgrammed(root, revision, repository, 1, [
      "npm test",
    ]);
    assert.equal(
      (await ingressReleasing(root, whole, "whole-member")).status,
      202,
    );
    assert.equal((await decided("whole-member")).state, "Succeeded");

    harness.access.grant({
      partition,
      principal,
      access: new Set([...member, "SkipPlannedEvaluations"] as const),
    });
    assert.equal(
      (await ingressReleasing(root, skipping, "short-holder")).status,
      202,
    );
    const skipped = await decided("short-holder");
    assert.equal(
      skipped.state === "Refused" ? skipped.code : skipped.state,
      "ProgramSkipsBriefChecks",
    );
  } finally {
    await app.close();
    await pool.end();
    await harness.close();
  }
});

/** A catalog whose one plan's one stage runs a Commands workload listing a connector's credential. */
const ingressConnectorCatalog = canonicalConfigurationOf({
  version: 2,
  image: "worker:v2",
  workloads: {
    build: {
      runner: "Agent",
      prompt: { text: "Build it." },
      worker: {
        mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
        setup: [],
        files: [],
      },
    },
    deploy: {
      runner: "Commands",
      commands: ["./deploy.sh"],
      authority: { credentials: ["chuggy.connector.deploy"] },
    },
  },
  plans: { shipping: [{ name: "ship", evaluators: ["deploy"] }] },
  defaults: { work: "build", evaluation: "shipping" },
});

/**
 * A project configured with `canonical` behind a listening ingress, a member
 * holding `access`, and each release it is handed settled through the real
 * decision.
 */
async function ingressSettling(
  label: string,
  access: ReadonlySet<ProjectAccessKind>,
  canonical: CanonicalConfiguration,
) {
  const harness = await postgresHarnessOpen();
  const partition = await postgresHarnessProject(harness.store, label);
  harness.access.grant({ partition, principal, access });
  const repository = await postgresHarnessBinding(harness, partition);
  const revision = asConfigurationRevisionId(`config-${randomUUID()}`);
  const configured = await harness.authoring.createConfiguration({
    partition,
    authority: postgresHarnessSubmission(partition, label).authority,
    revision,
    canonical,
  });
  assert.equal(configured.created, "Created");
  const { pool, app } = composedIngress(harness.access);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const root = `${address}/api/v1/tenants/${partition.tenant}/projects/${partition.project}`;
  const writer = postgresHarnessWriter(harness);
  const memory = await projectWriterLoad(
    writer,
    await postgresHarnessHeld(harness.store, partition, label),
  );
  return {
    root,
    repository,
    revision,
    /** The code `draft`'s release settled under, or its state where it was not refused. */
    settled: async (draft: DraftResponse, operation: string) => {
      assert.equal(
        (await ingressReleasing(root, draft, operation)).status,
        202,
      );
      const input = await harness.discovery.next(partition, 300);
      assert.ok(input !== undefined);
      await projectWriterDecide(writer, memory, input);
      const read = await fetch(`${root}/operations/${operation}`, {
        headers: ingressHeaders,
      });
      const answered = operationResponseSchema.parse(await read.json());
      return answered.state === "Refused" ? answered.code : answered.state;
    },
    close: async () => {
      await app.close();
      await pool.end();
      await harness.close();
    },
  };
}

test("real HTTP ingress settles a release reaching a connector workload with overrides under OverridesReachConnectorWorkload, and with a brief's checks under BriefChecksReachConnectorWorkload", async () => {
  const rig = await ingressSettling(
    "http-connector",
    new Set(["Read", "Mutate", "OverrideTicketConfig"] as const),
    ingressConnectorCatalog,
  );
  try {
    const overridden = await ingressDraft(
      rig.root,
      rig.revision,
      rig.repository,
      "Do it.",
      { workloads: { build: { prompt: { text: "Build it well." } } } },
    );
    assert.equal(
      await rig.settled(overridden, "connector-overridden"),
      "OverridesReachConnectorWorkload",
    );
    const checked = await ingressProgrammed(
      rig.root,
      rig.revision,
      rig.repository,
      1,
      ["npm test"],
    );
    assert.equal(
      await rig.settled(checked, "connector-checked"),
      "BriefChecksReachConnectorWorkload",
    );
  } finally {
    await rig.close();
  }
});

test("real HTTP ingress settles a release whose program keeps a later stage and leaves out an earlier one under ProgramStageOutOfPosition", async () => {
  const rig = await ingressSettling(
    "http-place",
    new Set(["Read", "Mutate", "SkipPlannedEvaluations"] as const),
    canonicalConfigurationOf({
      ...(JSON.parse(postgresHarnessConfiguration) as Record<string, unknown>),
      evaluations: [
        { purpose: "Review", instructions: ["Review it."], practices: [] },
        { purpose: "Check", checks: [".chug/tasks/ci.sh"] },
      ],
    }),
  );
  try {
    const later = await ingressProgrammed(
      rig.root,
      rig.revision,
      rig.repository,
      1,
      [],
      [{ key: 2, evaluators: [{ key: 1 }] }],
    );
    assert.equal(
      await rig.settled(later, "later-only"),
      "ProgramStageOutOfPosition",
    );
  } finally {
    await rig.close();
  }
});
