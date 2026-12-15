import assert from "node:assert/strict";
import { test } from "node:test";

import {
  nativeHttpPageItemsMax,
  workerErrorPath,
} from "../../src/contract/http.ts";

import {
  asPrincipal,
  asProjectAccessKind,
  asPublicInstant,
  checkedProjectReadQuery,
  nativeActionPageLimitMax,
  ticketSearchNumber,
  nativeWeb,
  oidcPrincipal,
  type NativeRepositoryConfigurationImportPorts,
  type NativeWeb,
  type NativeReadStore,
  type NativeSubmission,
  type NativeSubmittedCommand,
  type ProjectAccess,
  type TicketResource,
} from "../../src/interpreter/nativeWeb.ts";
import {
  ticketLatestExecution,
  type ExecutionSummary,
  type OperationalReadStore,
} from "../../src/interpreter/operationsView.ts";
import { ticketLatestExecutionSchema } from "../../src/contract/responses.ts";
import { executionSummary } from "../contract/representations.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
  asOperationId,
  type OperationInbox,
  type Submission,
} from "../../src/interpreter/operationInbox.ts";
import type { ConfigurationOverrides } from "../../src/contract/configurationOverrides.ts";
import { asSessionId } from "../../src/interpreter/agentSession.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
} from "../../src/interpreter/finalizer.ts";
import { asRepositoryFinalization } from "../../src/interpreter/repositoryBinding.ts";
import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
  canonicalConfigurationOf,
  type AuthoringStore,
  type CanonicalConfiguration,
  type DraftResource,
  type DraftRevisionPlan,
} from "../../src/interpreter/authoring.ts";
import type { ProjectAccessKind } from "../../src/interpreter/projectAccess.ts";
import { refinementInstance } from "../actor/harness.ts";
import { id } from "../domain/fixtures.ts";
import type { NotificationStore } from "../../src/interpreter/notifications.ts";
import {
  allBacklogScopes,
  openExecutionBacklogGuard,
  type ExecutionBacklogGuard,
} from "../../src/interpreter/schedulerContext.ts";
import {
  asIdempotencyKey,
  asOperationTicketCommand,
} from "../../src/interpreter/operationInbox.ts";
import {
  resumeTicketCommand,
  revokeTicketCommand,
} from "../../src/actor/command.ts";
import {
  asAttemptId,
  asExecutionId,
} from "../../src/interpreter/schedulerIdentity.ts";
import {
  asArtifactDigest,
  asArtifactPath,
} from "../../src/interpreter/resultManifest.ts";
import {
  runTranscriptBatchPath,
  type RunEvidenceContentPort,
  type RunEvidenceReadStore,
} from "../../src/interpreter/runEvidence.ts";
import {
  asProjectArtifactId,
  type ProjectArtifactPort,
  type ProjectArtifactWrite,
} from "../../src/interpreter/finalizerPreparation.ts";
import {
  projectArtifactIdentityText,
  type ProjectArtifactMinting,
} from "../../src/interpreter/projectArtifact.ts";
import {
  asBriefFinalizationByMode,
  asDraftBrief,
  type DraftBrief,
} from "../../src/interpreter/ticketBrief.ts";
import type { BriefFinalizationMode } from "../../src/contract/rosters.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import { projectAccessSiteRefused } from "./projectAccessFixture.ts";
import { repositoryConfigurationWorkFile } from "./repositoryConfigurationFixture.ts";

const partition = {
  tenant: asTenantId("tenant"),
  project: asProjectId("project"),
};
const operation = asOperationId("operation");
const principal = asPrincipal("principal");
const authority = {
  kind: asAuthorityKind("User"),
  subject: asAuthoritySubject("internal-subject"),
};

test("ticket ordering cursors cannot cross ordering contracts", () => {
  assert.throws(() =>
    checkedProjectReadQuery({
      limit: 10,
      order: "RecentActivity",
      after: id(1),
    }),
  );
  assert.throws(() =>
    checkedProjectReadQuery({
      limit: 10,
      recentActivityAfter: { sequence: 2, ticket: id(1) },
    }),
  );
});

test("a project read's search is trimmed and bounded, and a number cursor names the order it is read in", () => {
  assert.doesNotThrow(() =>
    checkedProjectReadQuery({ limit: 10, search: "#121", active: true }),
  );
  for (const search of ["", " gate", "x".repeat(201)])
    assert.throws(
      () => checkedProjectReadQuery({ limit: 10, search }),
      RangeError,
    );
  assert.doesNotThrow(() =>
    checkedProjectReadQuery({
      limit: 10,
      order: "Newest",
      numberAfter: { order: "Newest", ticket: id(4) },
    }),
  );
  assert.throws(
    () =>
      checkedProjectReadQuery({
        limit: 10,
        order: "Oldest",
        numberAfter: { order: "Newest", ticket: id(4) },
      }),
    RangeError,
  );
  assert.throws(
    () => checkedProjectReadQuery({ limit: 10, order: "Oldest", after: id(4) }),
    RangeError,
  );
});

test("a search names a ticket by its whole number, with or without a leading #", () => {
  assert.equal(ticketSearchNumber("121"), 121);
  assert.equal(ticketSearchNumber("#121"), 121);
  assert.equal(ticketSearchNumber("#12a"), undefined);
  assert.equal(ticketSearchNumber("1.5"), undefined);
  assert.equal(ticketSearchNumber("0"), undefined);
  assert.equal(ticketSearchNumber("9".repeat(20)), undefined);
});

function ticketRead(calls: string[]): NativeReadStore["ticket"] {
  return (_partition, ticket) => {
    calls.push(`read:ticket:${String(ticket)}`);
    return Promise.resolve({
      ticket,
      phase: "Pending",
      sequence: 1,
      releasedAt: asPublicInstant("2026-01-01T00:00:00Z"),
      changedAt: asPublicInstant("2026-01-01T00:00:01Z"),
      revision: 1,
      revokedDependencies: [],
      openDependencies: [],
    });
  };
}

function nativeActionsRead(
  calls: string[],
): NativeReadStore["ticketNativeActions"] {
  return (_partition, ticket) => {
    calls.push(`read:nativeActions:${String(ticket)}`);
    return Promise.resolve([
      {
        action: "action",
        kind: "TicketEscalation" as const,
        authorizingSequence: 7,
        admits: ["Resume" as const, "Revoke" as const],
      },
    ]);
  };
}

function authoringStore(
  calls: string[],
  initialization: ReturnType<
    AuthoringStore["initializeDraft"]
  > = Promise.resolve(undefined),
): AuthoringStore {
  return {
    initializeDraft: (_partition, _revision, maximum) => {
      calls.push(`initialize:${String(maximum)}`);
      return initialization;
    },
    configurations: () => {
      calls.push("read:configurations");
      return Promise.resolve({ partition, configurations: [] });
    },
    configuration: () => {
      calls.push("read:configuration");
      return Promise.resolve(undefined);
    },
    draft: () => {
      calls.push("read:draft");
      return Promise.resolve(undefined);
    },
    drafts: (_partition, query) => {
      calls.push(`read:drafts:${String(query.limit)}`);
      return Promise.resolve({ partition, drafts: [], more: false });
    },
    draftRevision: () => {
      calls.push("read:draftRevision");
      return Promise.resolve(undefined);
    },
    createConfiguration: () => Promise.resolve({ created: "ParentNotFound" }),
    createDraft: () => {
      calls.push("createDraft");
      return Promise.resolve({ created: "ConfigurationNotFound" });
    },
    reviseDraft: () => {
      calls.push("reviseDraft");
      return Promise.resolve({ revised: "NotFound" });
    },
    deleteDraft: () => Promise.resolve({ deleted: "NotFound" }),
  };
}

function readStore(calls: string[]): NativeReadStore {
  return {
    operation: () => {
      calls.push("read:operation");
      return Promise.resolve({
        operation,
        acceptedAt: asPublicInstant("2026-01-01T00:00:00Z"),
        state: "Pending" as const,
      });
    },
    project: () => {
      calls.push("read:project");
      return Promise.resolve({
        result: "Found" as const,
        project: { partition, sequence: 0, tickets: [] },
      });
    },
    ticket: ticketRead(calls),
    ticketNativeActions: nativeActionsRead(calls),
    nativeActions: (_partition, query) => {
      calls.push(`read:nativeActions:page:${String(query.limit)}`);
      return Promise.resolve({ actions: [] });
    },
    ticketNativeActionHistory: (_partition, ticket, query) => {
      calls.push(
        `read:nativeActionHistory:${String(ticket)}:${String(query.limit)}`,
      );
      return Promise.resolve({ actions: [] });
    },
    nativeActionAsked: () => {
      calls.push("read:nativeActionAsked");
      return Promise.resolve({ kind: "TicketEscalation" as const });
    },
  };
}

function boundary(
  allowed: boolean,
  backlog: ExecutionBacklogGuard = openExecutionBacklogGuard,
  repositoryConfigurationImports?: NativeRepositoryConfigurationImportPorts,
  initialization?: ReturnType<AuthoringStore["initializeDraft"]>,
  runEvidenceReads?: RunEvidenceReadStore,
  runEvidenceContents?: RunEvidenceContentPort,
  projectArtifacts?: ProjectArtifactPort,
  projectArtifactMinting?: ProjectArtifactMinting,
  authoring?: (calls: string[]) => AuthoringStore,
): {
  readonly web: ReturnType<typeof nativeWeb>;
  readonly calls: string[];
} {
  const calls: string[] = [];
  const access: ProjectAccess = {
    authorize: (_principal, _partition, kind) => {
      calls.push(`authorize:${kind}`);
      return Promise.resolve(allowed ? authority : undefined);
    },
    authorizeTenant: () => Promise.resolve(undefined),
    authorizeSite: projectAccessSiteRefused,
  };
  const reads = readStore(calls);
  const inbox: OperationInbox = {
    accept: () => {
      calls.push("accept");
      return Promise.resolve({ accepted: "InvalidCommand" });
    },
    cancel: (request) => {
      calls.push(`cancel:${request.authority.subject}`);
      return Promise.resolve({ cancelled: "Unknown" });
    },
    operation: () => Promise.resolve(undefined),
  };
  const notifications: NotificationStore = {
    read: () => {
      calls.push("read:notifications");
      return Promise.resolve({ result: "Events", cursor: 0, events: [] });
    },
  };
  return {
    web: nativeWeb(
      access,
      reads,
      inbox,
      authoring?.(calls) ?? authoringStore(calls, initialization),
      notifications,
      backlog,
      undefined,
      undefined,
      undefined,
      undefined,
      repositoryConfigurationImports,
      runEvidenceReads,
      runEvidenceContents,
      undefined,
      undefined,
      projectArtifacts,
      projectArtifactMinting,
    ),
    calls,
  };
}

/** What one stored batch's bytes turned out to be, as a case names them. */
type TranscriptDraw = "Content" | "NotFound" | "Corrupt" | "Unavailable";

/** A boundary whose transcript page holds one object per named draw. */
function transcriptBoundary(draws: readonly TranscriptDraw[]) {
  const recordedAt = asPublicInstant("2026-08-27T00:00:00Z");
  const objects = draws.map((_draw, index) => ({
    partition,
    execution: asExecutionId("execution"),
    attempt: asAttemptId("attempt"),
    path: runTranscriptBatchPath(index + 1),
    digest: asArtifactDigest("a".repeat(64)),
    bytes: index + 1,
    batch: index + 1,
    recordedAt,
  }));
  const reads: RunEvidenceReadStore = {
    turns: () => Promise.resolve(undefined),
    context: () => Promise.resolve(undefined),
    transcript: () =>
      Promise.resolve({ objects, observedAt: recordedAt, complete: true }),
    configuration: () => Promise.resolve(undefined),
    error: () => Promise.resolve(undefined),
  };
  const contents: RunEvidenceContentPort = {
    readEvidence: (object) => {
      const at = objects.findIndex((held) => held.path === object.path);
      const draw = draws[at];
      if (draw === "Content")
        return Promise.resolve({
          read: "Content",
          content: `batch-${String(at + 1)}`,
        });
      if (draw === "Unavailable")
        return Promise.resolve({ read: "Unavailable", retryAfterSeconds: 5 });
      return Promise.resolve({
        read: draw === "Corrupt" ? "Corrupt" : "NotFound",
      });
    },
  };
  return boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    reads,
    contents,
  ).web;
}

const readyConfiguration = asCanonicalConfiguration(
  '{"brief":{"acceptanceCriteria":["works"],"constraints":[],"motivation":["needed"]},"image":"worker:v1","practices":[],"review":{"instructions":[]},"version":1,"work":{"instructions":[]},"worker":{"files":[],"mode":{"agent":"Claude","arguments":[],"type":"SingleAgent"},"setup":[]}}',
);

test("draft initialization authorizes before reading and returns bounded policy", async () => {
  const revision = asConfigurationRevisionId("revision");
  const initialization = Promise.resolve({
    configuration: {
      partition,
      revision,
      canonical: readyConfiguration,
      digest: "a".repeat(64),
    },
    projectSequence: 4,
    dependencyCandidates: [id(1)],
    dependencyCandidatesTruncated: true,
    domain: refinementInstance,
  });
  const denied = boundary(
    false,
    openExecutionBacklogGuard,
    undefined,
    initialization,
  );
  assert.equal(
    (await denied.web.initializeDraft(principal, partition, revision)).result,
    "NotFound",
  );
  assert.deepEqual(denied.calls, ["authorize:Mutate"]);
  const allowed = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    initialization,
  );
  const result = await allowed.web.initializeDraft(
    principal,
    partition,
    revision,
  );
  assert.equal(result.result, "Authorized");
  assert.equal(
    result.result === "Authorized" && result.value.initialized === "Initialized"
      ? result.value.value.dependencyCandidatesTruncated
      : false,
    true,
  );
  assert.deepEqual(allowed.calls, ["authorize:Mutate", "initialize:100"]);
});

test("draft initialization bounds missing, unavailable, and incomplete configurations", async () => {
  const revision = asConfigurationRevisionId("revision");
  for (const [initialization, expected] of [
    [Promise.resolve(undefined), "ConfigurationNotFound"],
    [Promise.resolve("PolicyUnavailable" as const), "PolicyUnavailable"],
    [
      Promise.resolve({
        configuration: {
          partition,
          revision,
          canonical: asCanonicalConfiguration("{}"),
          digest: "a".repeat(64),
        },
        projectSequence: 0,
        dependencyCandidates: [],
        dependencyCandidatesTruncated: false,
        domain: refinementInstance,
      }),
      "ConfigurationIncomplete",
    ],
  ] as const) {
    const { web } = boundary(
      true,
      openExecutionBacklogGuard,
      undefined,
      initialization,
    );
    const result = await web.initializeDraft(principal, partition, revision);
    assert.equal(
      result.result === "Authorized" ? result.value.initialized : "NotFound",
      expected,
    );
  }
});

test("draft initialization refuses a selection naming an approval as the work, saying so", async () => {
  const revision = asConfigurationRevisionId("revision");
  const canonical = canonicalConfigurationOf({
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
      approval: { runner: "Approval" },
    },
    plans: { gated: [{ name: "sign-off", evaluators: ["approval"] }] },
    defaults: { work: "build", evaluation: "gated" },
  });
  const initialization = () =>
    Promise.resolve({
      configuration: { partition, revision, canonical, digest: "a".repeat(64) },
      projectSequence: 0,
      dependencyCandidates: [],
      dependencyCandidatesTruncated: false,
      domain: refinementInstance,
    });
  for (const [selection, expected] of [
    [undefined, "Initialized"],
    [{ work: "approval", evaluation: "gated" }, "ApprovalAsWork"],
  ] as const) {
    const { web } = boundary(
      true,
      openExecutionBacklogGuard,
      undefined,
      initialization(),
    );
    const result = await web.initializeDraft(
      principal,
      partition,
      revision,
      selection,
    );
    assert.equal(
      result.result === "Authorized" ? result.value.initialized : "NotFound",
      expected,
    );
  }
});

/** The point read of every binding, live unless it is given the instant it retired at. */
function repositoryImportLanding(
  calls: string[],
  retiredAt?: string,
): NativeRepositoryConfigurationImportPorts["landing"] {
  return {
    landing: (_partition, repository) => {
      calls.push(`landing:${String(repository)}`);
      return Promise.resolve({
        repository,
        boundAt: "2026-10-01T00:00:00Z",
        landing: asRepositoryFinalization({
          kind: "GitMerge",
          mode: "Push",
          policy: "Direct",
        }),
        pipelinesWritable: false,
        pipelinesRunnable: false,
        ...(retiredAt === undefined ? {} : { retiredAt }),
      });
    },
  };
}

/** The commit the fixture's default branch points at. */
const repositoryImportHead = asGitObjectId("d".repeat(40));

/**
 * The import's reads of the repository's head, at `repositoryImportHead`, and
 * its writes of each attempt kept, written to `calls` as its outcome's word and
 * its commit or `-`.
 */
function repositoryImportHeadPorts(
  calls: string[],
): Pick<NativeRepositoryConfigurationImportPorts, "heads" | "attempts"> {
  return {
    heads: {
      defaultBranch: (binding) => {
        calls.push(`head:${binding.repository}`);
        return Promise.resolve({
          read: "Branch",
          branch: asGitRefName("refs/heads/main"),
          commit: repositoryImportHead,
        });
      },
    },
    attempts: {
      record: ({ commit, outcome }) => {
        calls.push(`kept:${outcome.result}@${commit ?? "-"}`);
        return Promise.resolve();
      },
    },
  };
}

/** The import's ports over one binding, live unless it is given the instant it retired at. */
function repositoryImportPorts(
  calls: string[],
  retiredAt?: string,
): NativeRepositoryConfigurationImportPorts {
  return {
    landing: repositoryImportLanding(calls, retiredAt),
    ...repositoryImportHeadPorts(calls),
    bindings: {
      binding: (foundPartition, forRepository) => {
        calls.push(`binding:${String(forRepository)}`);
        return Promise.resolve({
          partition: foundPartition,
          repository: asRepositoryId(String(forRepository)),
          recoveryEpoch: asRecoveryEpoch("epoch"),
        });
      },
    },
    snapshots: {
      referenced: () => Promise.resolve({ read: "Referenced", files: [] }),

      snapshot: ({ commit }) => {
        calls.push(`snapshot:${commit}`);
        return Promise.resolve({
          read: "Snapshot",
          files: [repositoryConfigurationWorkFile],
        });
      },
    },
    store: {
      importRepositoryConfigurations: ({ declarations }) => {
        calls.push(`import:${String(declarations.length)}`);
        return Promise.resolve({ imported: "Imported" });
      },
    },
  };
}

/** A guard that refuses every dispatch, so a case can tell a gated path from an ungated one. */
const backloggedGuard: ExecutionBacklogGuard = {
  admitsDispatch: () =>
    Promise.resolve({
      admits: "Backlogged",
      scope: "Project",
      retryAfterSeconds: 5,
    }),
};

/** One submission carrying the named command, which is all these cases vary. */
function submissionOf(command: NativeSubmittedCommand): NativeSubmission {
  return { partition, operation, key: asIdempotencyKey("key"), command };
}

test("inaccessible and absent operation reads share the not-found shape", async () => {
  const { web, calls } = boundary(false);
  assert.equal(await web.operation(principal, partition, operation), undefined);
  assert.deepEqual(calls, ["authorize:Read"]);
});

test("ticket detail reauthorizes and conceals inaccessible tickets", async () => {
  const denied = boundary(false);
  assert.equal(await denied.web.ticket(principal, partition, id(1)), undefined);
  assert.deepEqual(denied.calls, ["authorize:Read"]);

  const allowed = boundary(true);
  assert.equal(
    (await allowed.web.ticket(principal, partition, id(1)))?.ticket,
    id(1),
  );
  assert.deepEqual(allowed.calls, ["authorize:Read", "read:ticket:1"]);
});

test("a ticket's open actions reauthorize and conceal an inaccessible ticket", async () => {
  const denied = boundary(false);
  assert.equal(
    await denied.web.ticketNativeActions(principal, partition, id(1)),
    undefined,
  );
  assert.deepEqual(denied.calls, ["authorize:Read"]);

  const allowed = boundary(true);
  assert.deepEqual(
    await allowed.web.ticketNativeActions(principal, partition, id(1)),
    [
      {
        action: "action",
        kind: "TicketEscalation",
        authorizingSequence: 7,
        admits: ["Resume", "Revoke"],
        answerable: true,
      },
    ],
  );
  assert.deepEqual(allowed.calls, [
    "authorize:Read",
    "read:nativeActions:1",
    "authorize:Mutate",
  ]);
});

test("a project's open actions authorize and enforce their page bound", async () => {
  const denied = boundary(false);
  assert.deepEqual(
    await denied.web.nativeActions(principal, partition, { limit: 10 }),
    { result: "NotFound" },
  );
  assert.deepEqual(denied.calls, ["authorize:Read"]);

  const allowed = boundary(true);
  assert.deepEqual(
    await allowed.web.nativeActions(principal, partition, { limit: 10 }),
    { result: "Authorized", value: { actions: [] } },
  );
  assert.deepEqual(allowed.calls, [
    "authorize:Read",
    "read:nativeActions:page:10",
  ]);
  await assert.rejects(
    () =>
      allowed.web.nativeActions(principal, partition, {
        limit: nativeActionPageLimitMax + 1,
      }),
    RangeError,
  );
});

test("a ticket's action history conceals a ticket its caller may not read, and enforces its page bound", async () => {
  const denied = boundary(false);
  assert.equal(
    await denied.web.ticketNativeActionHistory(principal, partition, id(1), {
      limit: 10,
    }),
    undefined,
  );
  assert.deepEqual(denied.calls, ["authorize:Read"]);

  const allowed = boundary(true);
  assert.deepEqual(
    await allowed.web.ticketNativeActionHistory(principal, partition, id(1), {
      limit: 10,
    }),
    { actions: [] },
  );
  assert.deepEqual(allowed.calls, [
    "authorize:Read",
    "read:nativeActionHistory:1:10",
  ]);
  await assert.rejects(
    () =>
      allowed.web.ticketNativeActionHistory(principal, partition, id(1), {
        limit: nativeActionPageLimitMax + 1,
      }),
    RangeError,
  );
});

test("configuration pages authorize and enforce their bound before reading", async () => {
  const denied = boundary(false);
  assert.deepEqual(
    await denied.web.configurations(principal, partition, { limit: 10 }),
    { result: "NotFound" },
  );
  assert.deepEqual(denied.calls, ["authorize:Read"]);

  const allowed = boundary(true);
  assert.deepEqual(
    await allowed.web.configurations(principal, partition, { limit: 10 }),
    { result: "Authorized", value: { partition, configurations: [] } },
  );
  assert.deepEqual(allowed.calls, ["authorize:Read", "read:configurations"]);
  await assert.rejects(
    allowed.web.configurations(principal, partition, { limit: 101 }),
    /configuration page limit/u,
  );
});

test("draft pages authorize and enforce their bound before reading", async () => {
  const denied = boundary(false);
  assert.deepEqual(
    await denied.web.drafts(principal, partition, { limit: 10 }),
    {
      result: "NotFound",
    },
  );
  assert.deepEqual(denied.calls, ["authorize:Read"]);

  const allowed = boundary(true);
  assert.deepEqual(
    await allowed.web.drafts(principal, partition, { limit: 10 }),
    {
      result: "Authorized",
      value: { partition, drafts: [], more: false },
    },
  );
  assert.deepEqual(allowed.calls, ["authorize:Read", "read:drafts:10"]);
  await assert.rejects(
    allowed.web.drafts(principal, partition, {
      limit: nativeHttpPageItemsMax + 1,
    }),
    /draft page limit/u,
  );
  await assert.rejects(
    allowed.web.drafts(principal, partition, { limit: 0 }),
    /draft page limit/u,
  );
});

test("a repository import authorizes, then imports at the default branch's head and keeps it", async () => {
  const calls: string[] = [];
  const subject = boundary(
    true,
    openExecutionBacklogGuard,
    repositoryImportPorts(calls),
  );
  const repository = asRepositoryId("repository-headed");
  assert.deepEqual(
    await subject.web.importRepositoryConfigurations(principal, partition, {
      repository,
    }),
    { result: "Imported", declarations: 1 },
  );
  assert.deepEqual(subject.calls, ["authorize:Mutate"]);
  assert.deepEqual(calls, [
    `landing:${repository}`,
    `binding:${repository}`,
    `head:${repository}`,
    `snapshot:${repositoryImportHead}`,
    "import:1",
    `kept:Imported@${repositoryImportHead}`,
  ]);
});

/**
 * A head naming no commit is nothing to snapshot, so the import reads no more
 * and keeps the attempt with no commit: an empty repository as its commit
 * absent, an unreadable one as unavailable, the credential named where only
 * the credential answered.
 */
test("a repository import at a head naming no commit keeps the attempt with no commit", async () => {
  for (const [read, answered] of [
    [{ read: "Absent" }, { result: "SnapshotAbsent", absent: "Commit" }],
    [
      { read: "Unavailable" },
      { result: "Unavailable", unavailable: "Repository" },
    ],
    [
      { read: "Unavailable", evidence: { credential: "Denied" } },
      {
        result: "Unavailable",
        unavailable: "Credential",
        evidence: { credential: "Denied" },
      },
    ],
    [
      {
        read: "Unavailable",
        evidence: { credential: "Denied", git: "ls-remote", exited: 128 },
      },
      {
        result: "Unavailable",
        unavailable: "Repository",
        evidence: { credential: "Denied", git: "ls-remote", exited: 128 },
      },
    ],
  ] as const) {
    const calls: string[] = [];
    const subject = boundary(true, openExecutionBacklogGuard, {
      ...repositoryImportPorts(calls),
      heads: {
        defaultBranch: () => {
          calls.push("head");
          return Promise.resolve(read);
        },
      },
    });
    const repository = asRepositoryId("repository-headless");
    assert.deepEqual(
      await subject.web.importRepositoryConfigurations(principal, partition, {
        repository,
      }),
      answered,
    );
    assert.deepEqual(calls, [
      `landing:${repository}`,
      `binding:${repository}`,
      "head",
      `kept:${answered.result}@-`,
    ]);
  }
});

test("a repository import naming a repository this project retired is answered as one it never bound", async () => {
  const calls: string[] = [];
  const subject = boundary(
    true,
    openExecutionBacklogGuard,
    repositoryImportPorts(calls, "2026-10-14T00:00:00Z"),
  );
  const repository = asRepositoryId("repository-retired");
  assert.deepEqual(
    await subject.web.importRepositoryConfigurations(principal, partition, {
      repository,
    }),
    { result: "RepositoryAbsent" },
  );
  assert.deepEqual(
    calls,
    [`landing:${repository}`],
    "nothing is read from the repository",
  );
});

test("repository imports conceal denial before reading any outer port", async () => {
  const calls: string[] = [];
  const subject = boundary(
    false,
    openExecutionBacklogGuard,
    repositoryImportPorts(calls),
  );
  assert.deepEqual(
    await subject.web.importRepositoryConfigurations(principal, partition, {
      repository: asRepositoryId("repository"),
    }),
    { result: "NotFound" },
  );
  assert.deepEqual(subject.calls, ["authorize:Mutate"]);
  assert.deepEqual(calls, []);
});

test("repository imports are unavailable when their infrastructure is not composed", async () => {
  const allowed = boundary(true);
  assert.deepEqual(
    await allowed.web.importRepositoryConfigurations(principal, partition, {
      repository: asRepositoryId("repository"),
    }),
    { result: "Unavailable", unavailable: "Repository" },
  );
  assert.deepEqual(allowed.calls, ["authorize:Mutate"]);

  const denied = boundary(false);
  assert.deepEqual(
    await denied.web.importRepositoryConfigurations(principal, partition, {
      repository: asRepositoryId("repository"),
    }),
    { result: "NotFound" },
  );
  assert.deepEqual(denied.calls, ["authorize:Mutate"]);
});

test("a repository's head is read for a member who may read the project, at its default branch, and stored nowhere", async () => {
  const calls: string[] = [];
  const subject = boundary(
    true,
    openExecutionBacklogGuard,
    repositoryImportPorts(calls),
  );
  const repository = asRepositoryId("repository-read");
  const head = await subject.web.repositoryConfigurationHead(
    principal,
    partition,
    repository,
  );
  assert.equal(head.result, "Read");
  if (head.result !== "Read") throw new Error("unreachable");
  assert.equal(head.commit, repositoryImportHead);
  assert.equal(head.read.result, "Ready");
  assert.deepEqual(subject.calls, ["authorize:Read"]);
  assert.deepEqual(calls, [
    `landing:${repository}`,
    `binding:${repository}`,
    `head:${repository}`,
    `snapshot:${repositoryImportHead}`,
  ]);
});

test("a repository head read conceals denial, and reads nothing of a retired binding", async () => {
  const calls: string[] = [];
  const denied = boundary(
    false,
    openExecutionBacklogGuard,
    repositoryImportPorts(calls),
  );
  assert.deepEqual(
    await denied.web.repositoryConfigurationHead(
      principal,
      partition,
      asRepositoryId("repository"),
    ),
    { result: "NotFound" },
  );
  const retired = boundary(
    true,
    openExecutionBacklogGuard,
    repositoryImportPorts(calls, "2026-10-14T00:00:00Z"),
  );
  const repository = asRepositoryId("repository-retired");
  assert.deepEqual(
    await retired.web.repositoryConfigurationHead(
      principal,
      partition,
      repository,
    ),
    { result: "RepositoryAbsent" },
  );
  assert.deepEqual(calls, [`landing:${repository}`]);
});

test("repository imports refuse invalid declarations without writing", async () => {
  const calls: string[] = [];
  const ports = repositoryImportPorts(calls);
  const subject = boundary(true, openExecutionBacklogGuard, {
    ...ports,
    snapshots: {
      referenced: () => Promise.resolve({ read: "Referenced", files: [] }),

      snapshot: () => {
        calls.push("snapshot:invalid");
        return Promise.resolve({
          read: "Snapshot",
          files: [
            {
              path: [".chug", "configurations", "invalid.json"].join("/"),
              kind: "File",
              content: "{}",
            },
          ],
        });
      },
    },
  });
  const repository = asRepositoryId("repository-refusing");
  const result = await subject.web.importRepositoryConfigurations(
    principal,
    partition,
    { repository },
  );
  assert.equal(result.result, "DeclarationsRefused");
  assert.deepEqual(calls, [
    `landing:${repository}`,
    `binding:${repository}`,
    `head:${repository}`,
    "snapshot:invalid",
    `kept:DeclarationsRefused@${repositoryImportHead}`,
  ]);
});

test("operational resources authorize before scheduler or artifact reads", async () => {
  const execution = asExecutionId("execution");
  for (const read of [
    (web: NativeWeb) => web.operationalStatus(principal, partition),
    (web: NativeWeb) => web.executions(principal, partition, { limit: 10 }),
    (web: NativeWeb) => web.execution(principal, partition, execution),
    (web: NativeWeb) => web.outputContent(principal, partition, execution, 1),
    (web: NativeWeb) =>
      web.projectArtifact(
        principal,
        partition,
        asProjectArtifactId("image/png:token"),
      ),
  ]) {
    const denied = boundary(false);
    await read(denied.web);
    assert.deepEqual(denied.calls, ["authorize:Read"]);
  }
});

/** A store that records every write and answers one fixed digest. */
function fakeProjectArtifacts(
  writes: ProjectArtifactWrite[],
): ProjectArtifactPort {
  return {
    writeArtifact: (write) => {
      writes.push(write);
      return Promise.resolve({
        written: "Artifact",
        digest: asArtifactDigest("a".repeat(64)),
      });
    },
    readArtifact: () =>
      Promise.resolve({
        read: "Content",
        content: new TextEncoder().encode("a png, more or less"),
      }),
  };
}

/** A minting port drawing one fixed token, so a case can name what it expects back. */
function fixedMinting(): ProjectArtifactMinting {
  return {
    mint: (mediaType) =>
      asProjectArtifactId(projectArtifactIdentityText(mediaType, "token")),
  };
}

test("giving a project an image authorizes Mutate before anything is minted or written", async () => {
  const writes: ProjectArtifactWrite[] = [];
  const denied = boundary(
    false,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    fakeProjectArtifacts(writes),
    fixedMinting(),
  );
  const refused = await denied.web.uploadProjectArtifact(
    principal,
    partition,
    "image/png",
    new TextEncoder().encode("a png, more or less"),
  );
  assert.deepEqual(refused, { result: "NotFound" });
  assert.deepEqual(denied.calls, ["authorize:Mutate"]);
  assert.deepEqual(writes, []);
});

test("an admitted image mints an identity carrying its media type and writes the bytes behind it", async () => {
  const writes: ProjectArtifactWrite[] = [];
  const allowed = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    fakeProjectArtifacts(writes),
    fixedMinting(),
  );
  const content = new TextEncoder().encode("a png, more or less");
  const uploaded = await allowed.web.uploadProjectArtifact(
    principal,
    partition,
    "image/png",
    content,
  );
  assert.deepEqual(uploaded, {
    result: "Authorized",
    value: {
      uploaded: "Artifact",
      artifact: asProjectArtifactId("image/png:token"),
      digest: "a".repeat(64),
    },
  });
  assert.deepEqual(writes, [
    { partition, artifact: asProjectArtifactId("image/png:token"), content },
  ]);
});

test("svg and a non-image media type are both refused, asking Mutate and writing nothing", async () => {
  const writes: ProjectArtifactWrite[] = [];
  const allowed = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    fakeProjectArtifacts(writes),
    fixedMinting(),
  );
  for (const mediaType of ["image/svg+xml", "text/plain"]) {
    const uploaded = await allowed.web.uploadProjectArtifact(
      principal,
      partition,
      mediaType,
      new TextEncoder().encode("<svg/>"),
    );
    assert.deepEqual(uploaded, {
      result: "Authorized",
      value: { uploaded: "NotAnImage" },
    });
  }
  assert.deepEqual(writes, []);
});

test("reading a project-owned artifact back answers its bytes, its media type and the identity's own encoding", async () => {
  const allowed = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    fakeProjectArtifacts([]),
    fixedMinting(),
  );
  assert.deepEqual(
    await allowed.web.projectArtifact(
      principal,
      partition,
      asProjectArtifactId("image/png:token"),
    ),
    {
      fetched: "Content",
      content: new TextEncoder().encode("a png, more or less"),
      mediaType: "image/png",
    },
  );
});

test("a principal holding Read alone may read a project artifact and may not upload one", async () => {
  const writes: ProjectArtifactWrite[] = [];
  const calls: string[] = [];
  const access: ProjectAccess = {
    authorize: (_principal, _partition, kind) => {
      calls.push(`authorize:${kind}`);
      return Promise.resolve(kind === "Read" ? authority : undefined);
    },
    authorizeTenant: () => Promise.resolve(undefined),
    authorizeSite: projectAccessSiteRefused,
  };
  const web = nativeWeb(
    access,
    readStore([]),
    {
      accept: () => Promise.reject(new Error("not served")),
      cancel: () => Promise.reject(new Error("not served")),
      operation: () => Promise.resolve(undefined),
    },
    authoringStore([]),
    { read: () => Promise.reject(new Error("not served")) },
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    fakeProjectArtifacts(writes),
    fixedMinting(),
  );
  const content = new TextEncoder().encode("a png, more or less");
  assert.deepEqual(
    await web.uploadProjectArtifact(principal, partition, "image/png", content),
    { result: "NotFound" },
  );
  assert.deepEqual(writes, []);
  assert.deepEqual(
    await web.projectArtifact(
      principal,
      partition,
      asProjectArtifactId("image/png:token"),
    ),
    { fetched: "Content", content, mediaType: "image/png" },
  );
  assert.deepEqual(calls, ["authorize:Mutate", "authorize:Read"]);
});

/** A brief naming the images a case lists, otherwise the least a draft needs. */
function briefNamingImages(images: readonly string[]): DraftBrief {
  return asDraftBrief({ intent: "Carry the images.", links: [], images });
}

const noAuthoring = { deps: new Set<number>(), prog: [] };

/** A `createDraft` call naming `brief`, the rest of the input fixed. */
function createDraftNaming(web: NativeWeb, brief: DraftBrief) {
  return web.createDraft(principal, {
    partition,
    configurationRevision: asConfigurationRevisionId("revision"),
    configurationDigest: "a".repeat(64),
    expectedProjectSequence: 0,
    authoring: noAuthoring,
    brief,
  });
}

test("a draft naming overrides asks for OverrideTicketConfig", async () => {
  const { web, calls } = boundary(false);
  const brief = briefNamingImages([]);
  await createDraftNaming(web, brief);
  await web.createDraft(principal, {
    partition,
    configurationRevision: asConfigurationRevisionId("revision"),
    configurationDigest: "a".repeat(64),
    expectedProjectSequence: 0,
    authoring: noAuthoring,
    brief,
    overrides: { workloads: { build: { practices: [] } } },
  });
  assert.deepEqual(calls, [
    "authorize:Mutate",
    "authorize:OverrideTicketConfig",
  ]);
});

function authorizations(calls: readonly string[]): string[] {
  return calls.filter((call) => call.startsWith("authorize:"));
}

const storedOverrides = { workloads: { build: { practices: [] } } };

/** A revision of ticket 1, fenced on version 1, naming the overrides a case gives. */
function reviseNamingOverrides(
  web: NativeWeb,
  overrides: ConfigurationOverrides | undefined,
) {
  return web.reviseDraft(principal, {
    partition,
    ticket: asTicketId(1),
    expectedVersion: 1,
    configurationRevision: asConfigurationRevisionId("revision"),
    authoring: noAuthoring,
    brief: briefNamingImages([]),
    ...(overrides === undefined ? {} : { overrides }),
  });
}

test("a revision asks for OverrideTicketConfig only where its overrides differ from the draft it is fenced on", async () => {
  const holding = (calls: string[]): AuthoringStore => ({
    ...authoringStore(calls),
    draft: () =>
      Promise.resolve({
        partition,
        ticket: asTicketId(1),
        authoringVersion: 1,
        state: "Draft",
        configurationRevision: asConfigurationRevisionId("revision"),
        authoring: noAuthoring,
        overrides: storedOverrides,
      }),
  });
  const kept = boundary(
    true,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    holding,
  );
  await reviseNamingOverrides(kept.web, storedOverrides);
  assert.deepEqual(authorizations(kept.calls), ["authorize:Mutate"]);
  const changed = boundary(
    true,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    holding,
  );
  await reviseNamingOverrides(changed.web, {
    workloads: { build: { practices: ["RegressionCoverage"] } },
  });
  assert.deepEqual(authorizations(changed.calls), [
    "authorize:OverrideTicketConfig",
  ]);
});

test("submitting a change of a ticket's overrides asks for OverrideTicketConfig where it names any", async () => {
  const changing = (
    overrides: ConfigurationOverrides,
  ): NativeSubmittedCommand => ({
    version: 1,
    command: "ChangeTicketOverrides",
    ticket: id(1),
    action: "action",
    authorizingSeq: 1,
    overrides,
  });
  const named = boundary(true);
  await named.web.submit(principal, submissionOf(changing(storedOverrides)));
  assert.equal(named.calls[0], "authorize:OverrideTicketConfig");
  const cleared = boundary(true);
  await cleared.web.submit(principal, submissionOf(changing({})));
  assert.equal(cleared.calls[0], "authorize:Mutate");
});

/** A catalog whose one plan runs commands then a review in its first stage, and a review in its second. */
const plannedCatalog = canonicalConfigurationOf({
  version: 2,
  image: "worker:catalog",
  workloads: {
    tests: { runner: "Commands", commands: ["npm test"] },
    build: {
      runner: "Agent",
      prompt: { text: "Build it." },
      worker: {
        mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
        setup: [],
        files: [],
      },
    },
  },
  plans: {
    thorough: [
      { name: "checks", evaluators: ["tests", "build"] },
      { name: "second", evaluators: ["build"] },
    ],
  },
  defaults: { work: "build", evaluation: "thorough" },
});

/** A program whose Nth stage draws the evaluator keys at N. */
function programOf(stages: readonly (readonly number[])[]) {
  return stages.map((evaluators, index) => ({
    key: index + 1,
    evaluators: evaluators.map((key) => ({ key })),
  }));
}

const releaseOf = (
  command: "ReleaseDraft" | "UpdateTicket" = "ReleaseDraft",
): NativeSubmittedCommand =>
  command === "ReleaseDraft"
    ? {
        version: 1,
        command,
        ticket: id(1),
        authoringVersion: 2,
        configurationRevision: "revision",
      }
    : {
        version: 1,
        command,
        ticket: id(1),
        expectedRevision: 1,
        authoringVersion: 2,
        configurationRevision: "revision",
      };

/** A boundary holding `held` alone, whose store retains `revision` at every key a release names. */
function releasing(
  held: readonly ProjectAccessKind[],
  revision: DraftRevisionPlan | undefined,
) {
  const calls: string[] = [];
  const access: ProjectAccess = {
    authorize: (_principal, _partition, kind) => {
      calls.push(`authorize:${kind}`);
      return Promise.resolve(held.includes(kind) ? authority : undefined);
    },
    authorizeTenant: () => Promise.resolve(undefined),
    authorizeSite: projectAccessSiteRefused,
  };
  const inbox: OperationInbox = {
    accept: () => {
      calls.push("accept");
      return Promise.resolve({ accepted: "IdempotencyConflict" });
    },
    cancel: () => Promise.resolve({ cancelled: "Unknown" }),
    operation: () => Promise.resolve(undefined),
  };
  const authoring: AuthoringStore = {
    ...authoringStore(calls),
    draftRevision: (_partition, named) => {
      calls.push(
        `read:draftRevision:${String(named.ticket)}/${String(named.authoringVersion)}/${named.configurationRevision}`,
      );
      return Promise.resolve(revision);
    },
  };
  const web = nativeWeb(
    access,
    readStore(calls),
    inbox,
    authoring,
    { read: () => Promise.reject(new Error("not read")) },
    openExecutionBacklogGuard,
  );
  return { web, calls };
}

const revisionRead = "read:draftRevision:1/2/revision";

test("a release or an update whose program leaves out a stage or an evaluator of its plan asks SkipPlannedEvaluations, and without it nothing is accepted", async () => {
  for (const command of ["ReleaseDraft", "UpdateTicket"] as const)
    for (const stages of [[[1, 2]], [[1], [1]]]) {
      const revision = {
        canonical: plannedCatalog,
        program: programOf(stages),
      };
      const refused = releasing(["Mutate"], revision);
      assert.deepEqual(
        await refused.web.submit(principal, submissionOf(releaseOf(command))),
        { result: "ProgramSkipsPlannedEvaluations" },
        `${command} ${JSON.stringify(stages)}`,
      );
      assert.deepEqual(refused.calls, [
        "authorize:Mutate",
        revisionRead,
        "authorize:SkipPlannedEvaluations",
      ]);
      const permitted = releasing(
        ["Mutate", "SkipPlannedEvaluations"],
        revision,
      );
      await permitted.web.submit(principal, submissionOf(releaseOf(command)));
      assert.deepEqual(permitted.calls, [
        "authorize:Mutate",
        revisionRead,
        "authorize:SkipPlannedEvaluations",
        "accept",
      ]);
    }
});

test("a release whose overrides select a plan running less than the catalog's for its selection asks SkipPlannedEvaluations, and one running as much does not", async () => {
  const approval = { runner: "Approval" } as const;
  const short = releasing(["Mutate"], {
    canonical: plannedCatalog,
    overrides: {
      workloads: { approval },
      plans: { gate: [{ name: "approval", evaluators: ["approval"] }] },
    },
    selection: { evaluation: "gate" },
    program: programOf([[1]]),
  });
  assert.deepEqual(
    await short.web.submit(principal, submissionOf(releaseOf())),
    { result: "ProgramSkipsPlannedEvaluations" },
  );
  const whole = releasing(["Mutate"], {
    canonical: plannedCatalog,
    overrides: {
      workloads: { approval },
      plans: {
        thorough: [
          { name: "all", evaluators: ["build", "tests", "build", "approval"] },
        ],
      },
    },
    program: programOf([[1, 2, 3, 4]]),
  });
  assert.deepEqual(
    await whole.web.submit(principal, submissionOf(releaseOf())),
    { result: "Authorized", acceptance: { accepted: "IdempotencyConflict" } },
  );
  assert.deepEqual(whole.calls, ["authorize:Mutate", revisionRead, "accept"]);
});

test("a release running its whole plan asks what a release asks and nothing more", async () => {
  for (const command of ["ReleaseDraft", "UpdateTicket"] as const) {
    const { web, calls } = releasing(["Mutate"], {
      canonical: plannedCatalog,
      selection: { evaluation: "thorough" },
      program: programOf([[2, 1], [1]]),
    });
    assert.deepEqual(
      await web.submit(principal, submissionOf(releaseOf(command))),
      { result: "Authorized", acceptance: { accepted: "IdempotencyConflict" } },
    );
    assert.deepEqual(calls, ["authorize:Mutate", revisionRead, "accept"]);
  }
});

test("a document's release asks SkipPlannedEvaluations for a stage of its evaluations left out, and never for one listing none", async () => {
  const parsed = JSON.parse(
    asCanonicalConfiguration(
      '{"brief":{"acceptanceCriteria":["It works."],"constraints":[],"motivation":["It matters."]},"image":"worker:v1","practices":[],"review":{"instructions":[]},"version":1,"work":{"instructions":[]},"worker":{"files":[],"mode":{"agent":"Claude","arguments":[],"type":"SingleAgent"},"setup":[]}}',
    ),
  ) as Record<string, unknown>;
  const evaluated = canonicalConfigurationOf({
    ...parsed,
    evaluations: [
      { instructions: ["Review."], practices: [] },
      { instructions: ["Test."], practices: [] },
    ],
  });
  const short = releasing(["Mutate"], {
    canonical: evaluated,
    program: programOf([[1, 2]]),
  });
  assert.deepEqual(
    await short.web.submit(principal, submissionOf(releaseOf())),
    { result: "ProgramSkipsPlannedEvaluations" },
  );
  for (const revision of [
    { canonical: evaluated, program: programOf([[1], [3]]) },
    { canonical: canonicalConfigurationOf(parsed), program: programOf([[1]]) },
  ]) {
    const { web, calls } = releasing(["Mutate"], revision);
    await web.submit(principal, submissionOf(releaseOf()));
    assert.deepEqual(calls, ["authorize:Mutate", revisionRead, "accept"]);
  }
});

test("a release naming a revision the project does not retain is refused as acceptance refuses it, without reaching the inbox or asking the permit", async () => {
  const { web, calls } = releasing(
    ["Mutate", "SkipPlannedEvaluations"],
    undefined,
  );
  assert.deepEqual(await web.submit(principal, submissionOf(releaseOf())), {
    result: "Authorized",
    acceptance: { accepted: "InvalidCommand" },
  });
  assert.deepEqual(calls, ["authorize:Mutate", revisionRead]);
});

test("a release refused Mutate reads no revision", async () => {
  const { web, calls } = releasing([], {
    canonical: plannedCatalog,
    program: programOf([[1]]),
  });
  assert.deepEqual(await web.submit(principal, submissionOf(releaseOf())), {
    result: "NotFound",
  });
  assert.deepEqual(calls, ["authorize:Mutate"]);
});

/** A project artifact port that rejects if either method is called. */
function unreachableProjectArtifacts(): ProjectArtifactPort {
  return {
    writeArtifact: () => Promise.reject(new Error("not served")),
    readArtifact: () => Promise.reject(new Error("not served")),
  };
}

test("creating or revising a draft refuses an image the project's own store does not hold", async () => {
  const notFound: ProjectArtifactPort = {
    ...unreachableProjectArtifacts(),
    readArtifact: () => Promise.resolve({ read: "NotFound" }),
  };
  const { web, calls } = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    notFound,
  );
  const brief = briefNamingImages(["image/png:unbound"]);
  assert.deepEqual(await createDraftNaming(web, brief), {
    result: "Authorized",
    value: { created: "ArtifactNotBound" },
  });
  assert.deepEqual(
    await web.reviseDraft(principal, {
      partition,
      ticket: asTicketId(1),
      expectedVersion: 1,
      configurationRevision: asConfigurationRevisionId("revision"),
      authoring: noAuthoring,
      brief,
    }),
    { result: "Authorized", value: { revised: "ArtifactNotBound" } },
  );
  assert.deepEqual(calls, ["authorize:Mutate", "authorize:Mutate"]);
});

test("creating or revising a draft reports a store outage rather than the image not existing", async () => {
  const unavailable: ProjectArtifactPort = {
    ...unreachableProjectArtifacts(),
    readArtifact: () =>
      Promise.resolve({ read: "Unavailable", retryAfterSeconds: 5 }),
  };
  const { web, calls } = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    unavailable,
  );
  const brief = briefNamingImages(["image/png:unasked"]);
  assert.deepEqual(await createDraftNaming(web, brief), {
    result: "Authorized",
    value: { created: "Unavailable", retryAfterSeconds: 5 },
  });
  assert.deepEqual(
    await web.reviseDraft(principal, {
      partition,
      ticket: asTicketId(1),
      expectedVersion: 1,
      configurationRevision: asConfigurationRevisionId("revision"),
      authoring: noAuthoring,
      brief,
    }),
    {
      result: "Authorized",
      value: { revised: "Unavailable", retryAfterSeconds: 5 },
    },
  );
  assert.deepEqual(calls, ["authorize:Mutate", "authorize:Mutate"]);
});

test("a draft naming an image its store holds, or naming none at all, reaches the authoring door", async () => {
  const found: ProjectArtifactPort = {
    ...unreachableProjectArtifacts(),
    readArtifact: () =>
      Promise.resolve({ read: "Content", content: new Uint8Array() }),
  };
  for (const [port, images] of [
    [found, ["image/png:bound"]],
    [unreachableProjectArtifacts(), []],
  ] as const) {
    const { web, calls } = boundary(
      true,
      openExecutionBacklogGuard,
      undefined,
      undefined,
      undefined,
      undefined,
      port,
    );
    assert.deepEqual(
      await createDraftNaming(web, briefNamingImages(images)),
      { result: "Authorized", value: { created: "ConfigurationNotFound" } },
      `images: ${JSON.stringify(images)}`,
    );
    assert.deepEqual(calls, [
      "authorize:Mutate",
      "read:configuration",
      "createDraft",
    ]);
  }
});

/** The agent workload the catalogs below work and review with. */
const catalogBuildWorkload = {
  runner: "Agent",
  prompt: { text: "Build it." },
  worker: {
    mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
    setup: [],
    files: [],
  },
};

/**
 * A boundary whose drafts are written against a catalog of `version` whose
 * default finalizer is `finalizer`, and the briefs its store was handed.
 */
function finalizerCatalogDrafts(version: number, finalizer: object) {
  const catalog = {
    version,
    image: "worker:v2",
    workloads: { build: catalogBuildWorkload },
    plans: { standard: [{ name: "review", evaluators: ["build"] }] },
    finalizers: { landed: finalizer },
    defaults: { work: "build", evaluation: "standard", finalization: "landed" },
  };
  const stored: DraftBrief[] = [];
  const authoring = (calls: string[]): AuthoringStore => ({
    ...authoringStore(calls),
    configuration: () =>
      Promise.resolve({
        partition,
        revision: asConfigurationRevisionId("revision"),
        canonical: canonicalConfigurationOf(catalog),
        digest: "a".repeat(64),
      }),
    createDraft: (input) => {
      stored.push(input.brief);
      return Promise.resolve({ created: "ConfigurationNotFound" });
    },
  });
  const { web } = boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    unreachableProjectArtifacts(),
    undefined,
    authoring,
  );
  return { web, stored };
}

test("a draft naming no landing takes the one its catalog's selected finalizer names, and one naming its own keeps it", async () => {
  const { web, stored } = finalizerCatalogDrafts(2, {
    landing: { mode: "PullRequest", target: "refs/heads/main" },
  });
  await createDraftNaming(web, briefNamingImages([]));
  await createDraftNaming(
    web,
    asDraftBrief({
      intent: "Land it my way.",
      links: [],
      finalization: { mode: "Push" },
    }),
  );
  assert.deepEqual(
    stored.map((brief) => brief.finalization),
    [
      { kind: "PullRequest", target: "refs/heads/main" },
      { kind: "GitMerge", mode: "Push", policy: "Direct" },
    ],
  );
});

test("a draft naming no landing takes the whole finalization a version 3 catalog's selected finalizer names", async () => {
  const finalization = {
    kind: "GitMerge",
    mode: "PullRequestMerge",
    target: "refs/heads/main",
    policy: "Serialized",
  } as const;
  const { web, stored } = finalizerCatalogDrafts(3, { finalization });
  await createDraftNaming(web, briefNamingImages([]));
  assert.deepEqual(
    stored.map((brief) => brief.finalization),
    [finalization],
  );
});

/**
 * A catalog whose default plan runs its commands in a second stage it names,
 * and whose default finalizer names a landing.
 */
const catalogConfiguration = canonicalConfigurationOf({
  version: 2,
  image: "worker:v2",
  workloads: {
    build: catalogBuildWorkload,
    tests: { runner: "Commands", commands: ["npm test"] },
  },
  plans: {
    standard: [
      { name: "review", evaluators: ["build"] },
      { name: "verify", evaluators: ["build", "tests"] },
    ],
  },
  finalizers: {
    merged: {
      landing: { mode: "PullRequestMerge", target: "refs/heads/main" },
    },
  },
  defaults: { work: "build", evaluation: "standard", finalization: "merged" },
});

/**
 * A store holding a draft's brief with the landing the server's own door
 * resolves for it: the brief's, else `repositoryMode` where the brief names a
 * repository, else a push.
 */
function landingStore(
  canonical: CanonicalConfiguration,
  repositoryMode: BriefFinalizationMode,
) {
  const stored = (brief: DraftBrief): DraftResource => {
    const finalization =
      brief.finalization ??
      asBriefFinalizationByMode(
        { mode: brief.repository === undefined ? "Push" : repositoryMode },
        undefined,
      );
    assert.ok(finalization !== undefined);
    return {
      partition,
      ticket: asTicketId(1),
      authoringVersion: 1,
      state: "Draft",
      configurationRevision: asConfigurationRevisionId("revision"),
      authoring: noAuthoring,
      brief: { ...brief, finalization },
    };
  };
  return (calls: string[]): AuthoringStore => ({
    ...authoringStore(calls),
    configuration: () =>
      Promise.resolve({
        partition,
        revision: asConfigurationRevisionId("revision"),
        canonical,
        digest: "a".repeat(64),
      }),
    createDraft: (input) =>
      Promise.resolve({ created: "Created", draft: stored(input.brief) }),
    reviseDraft: (input) =>
      Promise.resolve({ revised: "Revised", draft: stored(input.brief) }),
  });
}

/** A boundary over `landingStore`, which is all a landing case varies. */
function landingBoundary(canonical: CanonicalConfiguration): NativeWeb {
  return boundary(
    true,
    openExecutionBacklogGuard,
    undefined,
    undefined,
    undefined,
    undefined,
    unreachableProjectArtifacts(),
    undefined,
    landingStore(canonical, "PullRequest"),
  ).web;
}

const landingBranch = "refs/heads/work";
const landingRepository = "origin/landing";

/** Each brief a landing case writes, the configuration it is written against, and the landing it answers. */
const landingCases = [
  {
    canonical: readyConfiguration,
    brief: { repository: landingRepository, finalization: { mode: "None" } },
    landing: { kind: "None", source: "Brief" },
  },
  {
    canonical: catalogConfiguration,
    brief: { repository: landingRepository, branch: landingBranch },
    landing: {
      kind: "GitMerge",
      mode: "PullRequestMerge",
      target: "refs/heads/main",
      policy: "Direct",
      source: "Finalizer",
    },
  },
  {
    canonical: readyConfiguration,
    brief: { repository: landingRepository, branch: landingBranch },
    landing: { kind: "PullRequest", source: "Repository" },
  },
  {
    canonical: readyConfiguration,
    brief: {},
    landing: {
      kind: "GitMerge",
      mode: "Push",
      policy: "Direct",
      source: "Default",
    },
  },
] as const;

test("a created draft answers the landing its brief was stored with and who named it, the brief, its finalizer, its repository or none of them", async () => {
  for (const each of landingCases) {
    const created = await createDraftNaming(
      landingBoundary(each.canonical),
      asDraftBrief({ intent: "Land it.", links: [], ...each.brief }),
    );
    assert.deepEqual(
      created.result === "Authorized" && created.value.created === "Created"
        ? created.value.landing
        : created,
      each.landing,
      JSON.stringify(each.brief),
    );
  }
});

test("a draft selecting a plan only its overrides define lands with its catalog's default finalizer", async () => {
  const created = await landingBoundary(catalogConfiguration).createDraft(
    principal,
    {
      partition,
      configurationRevision: asConfigurationRevisionId("revision"),
      configurationDigest: "a".repeat(64),
      expectedProjectSequence: 0,
      authoring: noAuthoring,
      brief: asDraftBrief({
        intent: "Land it.",
        links: [],
        repository: landingRepository,
        branch: landingBranch,
      }),
      overrides: {
        plans: { gate: [{ name: "review", evaluators: ["build"] }] },
      },
      selection: { evaluation: "gate" },
    },
  );
  assert.deepEqual(
    created.result === "Authorized" && created.value.created === "Created"
      ? created.value.landing
      : created,
    landingCases[1].landing,
  );
});

test("a revised draft answers its landing the same way, the brief's own or the repository's", async () => {
  const web = landingBoundary(readyConfiguration);
  const revise = async (finalization?: { readonly mode: string }) => {
    const revised = await web.reviseDraft(principal, {
      partition,
      ticket: asTicketId(1),
      expectedVersion: 1,
      configurationRevision: asConfigurationRevisionId("revision"),
      authoring: noAuthoring,
      brief: asDraftBrief({
        intent: "Land it.",
        links: [],
        repository: landingRepository,
        branch: landingBranch,
        ...(finalization === undefined ? {} : { finalization }),
      }),
    });
    return revised.result === "Authorized" &&
      revised.value.revised === "Revised"
      ? revised.value.landing
      : revised;
  };
  assert.deepEqual(await revise({ mode: "Push" }), {
    kind: "GitMerge",
    mode: "Push",
    policy: "Direct",
    source: "Brief",
  });
  assert.deepEqual(await revise(), {
    kind: "PullRequest",
    source: "Repository",
  });
});

/** A ready version 1 document whose second evaluation stage runs check commands. */
const checkedConfiguration = canonicalConfigurationOf({
  ...(JSON.parse(readyConfiguration) as Record<string, unknown>),
  evaluations: [
    { instructions: ["Review it."], practices: [] },
    { purpose: "Check", checks: ["npm test"] },
  ],
});

/** A catalog with the same entries whose plans are `plans`, the default being `review`. */
function catalogPlanned(plans: Readonly<Record<string, unknown>>) {
  return canonicalConfigurationOf({
    ...(JSON.parse(catalogConfiguration) as Record<string, unknown>),
    plans,
    defaults: { work: "build", evaluation: "review", finalization: "merged" },
  });
}

const reviewPlan = [{ name: "review", evaluators: ["build"] }];

/** A catalog whose default plan runs no commands and whose plan `gated` runs them in its second stage. */
const gatedCatalog = catalogPlanned({
  review: reviewPlan,
  gated: [...reviewPlan, { name: "tests", evaluators: ["tests"] }],
});

/** The gated catalog with its commanded stage named `name`. */
function gatedNamed(name: string) {
  return catalogPlanned({
    review: reviewPlan,
    gated: [...reviewPlan, { name, evaluators: ["tests"] }],
  });
}

/** A catalog with the same entries and a Commands workload `deploy` listing a connector's credential, whose plans are `plans`, the default being `review`. */
function connectorPlanned(plans: Readonly<Record<string, unknown>>) {
  const catalog = JSON.parse(catalogPlanned(plans)) as {
    readonly workloads: Readonly<Record<string, unknown>>;
  };
  return canonicalConfigurationOf({
    ...catalog,
    workloads: {
      ...catalog.workloads,
      deploy: {
        runner: "Commands",
        commands: ["./deploy.sh"],
        authority: { credentials: ["chuggy.connector.deploy"] },
      },
    },
  });
}

const shippingPlan = [...reviewPlan, { name: "ship", evaluators: ["deploy"] }];

/** Each configuration and selection an initialization reads, the stage key it answers and the note beside it. */
const checkStageNoteCases = [
  {
    canonical: checkedConfiguration,
    stage: 2,
    note: "A brief's checks run in evaluation stage 2, counted from one, after the commands this configuration runs there.",
  },
  {
    canonical: catalogConfiguration,
    stage: 2,
    note: 'Under plan "standard", a brief\'s checks run in evaluation stage 2, counted from one, named "verify", after the commands the plan runs there.',
  },
  {
    canonical: gatedCatalog,
    selection: { evaluation: "gated" },
    stage: 2,
    note: 'Under plan "gated", a brief\'s checks run in evaluation stage 2, counted from one, named "tests", after the commands the plan runs there.',
  },
  {
    canonical: gatedNamed("Code Review"),
    selection: { evaluation: "gated" },
    stage: 2,
    note: 'Under plan "gated", a brief\'s checks run in evaluation stage 2, counted from one, named "Code Review", after the commands the plan runs there.',
  },
  {
    canonical: gatedNamed('The "fast" checks'),
    selection: { evaluation: "gated" },
    stage: 2,
    note: 'Under plan "gated", a brief\'s checks run in evaluation stage 2, counted from one, named "The \\"fast\\" checks", after the commands the plan runs there.',
  },
  {
    canonical: gatedCatalog,
    stage: undefined,
    note: 'Plan "review" commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded unless the ticket selects a plan that does: "gated".',
  },
  {
    canonical: connectorPlanned({ review: reviewPlan, shipping: shippingPlan }),
    selection: { evaluation: "shipping" },
    stage: 2,
    note: 'Under plan "shipping", a brief\'s checks would run in evaluation stage 2, counted from one, named "ship", whose workload lists a connector\'s credential, so a brief carrying checks is refused at release as BriefChecksReachConnectorWorkload.',
  },
  {
    canonical: connectorPlanned({
      review: reviewPlan,
      shipping: shippingPlan,
      gated: [...reviewPlan, { name: "tests", evaluators: ["tests"] }],
    }),
    stage: undefined,
    note: 'Plan "review" commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded unless the ticket selects a plan that does: "gated".',
  },
  {
    canonical: connectorPlanned({ review: reviewPlan, shipping: shippingPlan }),
    stage: undefined,
    note: 'Plan "review" commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded.',
  },
  {
    canonical: catalogPlanned({ review: reviewPlan }),
    stage: undefined,
    note: "This configuration commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded.",
  },
  {
    canonical: readyConfiguration,
    stage: undefined,
    note: "This configuration commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded.",
  },
] as const;

test("draft initialization says in words which stage a brief's checks run in, under which plan of a catalog, and that one commanding none refuses them unless another plan takes them", async () => {
  for (const each of checkStageNoteCases) {
    const revision = asConfigurationRevisionId("revision");
    const { web } = boundary(
      true,
      openExecutionBacklogGuard,
      undefined,
      Promise.resolve({
        configuration: {
          partition,
          revision,
          canonical: each.canonical,
          digest: "a".repeat(64),
        },
        projectSequence: 0,
        dependencyCandidates: [],
        dependencyCandidatesTruncated: false,
        domain: refinementInstance,
      }),
    );
    const result = await web.initializeDraft(
      principal,
      partition,
      revision,
      "selection" in each ? each.selection : undefined,
    );
    const initialized =
      result.result === "Authorized" &&
      result.value.initialized === "Initialized"
        ? result.value.value
        : undefined;
    assert.deepEqual(
      {
        stage: initialized?.commandedCheckStage,
        note: initialized?.commandedCheckStageNote,
      },
      { stage: each.stage, note: each.note },
    );
    if (initialized?.commandedCheckStage !== undefined)
      assert.ok(
        initialized.commandedCheckStageNote.includes(
          `evaluation stage ${String(initialized.commandedCheckStage)}, counted from one`,
        ),
        "the stage answered is the one its note names",
      );
  }
});

test("every run evidence read authorizes before it reaches a store", async () => {
  const execution = asExecutionId("execution");
  const attempt = asAttemptId("attempt");
  for (const read of [
    (web: NativeWeb) =>
      web.runTurns(principal, partition, execution, attempt, { limit: 10 }),
    (web: NativeWeb) =>
      web.runContext(principal, partition, execution, attempt, { limit: 1 }),
    (web: NativeWeb) =>
      web.runTranscript(principal, partition, execution, attempt, 0),
    (web: NativeWeb) =>
      web.runConfiguration(principal, partition, execution, attempt),
    (web: NativeWeb) => web.runError(principal, partition, execution, attempt),
  ]) {
    const denied = boundary(false);
    await read(denied.web);
    assert.deepEqual(denied.calls, ["authorize:Read"]);
  }
});

test("an attempt's error text is the bytes its worker uploaded, and none where it left none", async () => {
  const execution = asExecutionId("execution");
  const attempt = asAttemptId("attempt");
  const object = {
    partition,
    execution,
    attempt,
    path: asArtifactPath(workerErrorPath),
    digest: asArtifactDigest("a".repeat(64)),
    bytes: 7,
  };
  const drawn: string[] = [];
  const read = (left: boolean) =>
    boundary(
      true,
      openExecutionBacklogGuard,
      undefined,
      undefined,
      {
        turns: () => Promise.resolve(undefined),
        context: () => Promise.resolve(undefined),
        transcript: () => Promise.resolve(undefined),
        configuration: () => Promise.resolve(undefined),
        error: (_partition, named, numbered) =>
          Promise.resolve(
            left && named === execution && numbered === attempt
              ? object
              : undefined,
          ),
      },
      {
        readEvidence: (held) => {
          drawn.push(held.path);
          return Promise.resolve({ read: "Content", content: "killed\n" });
        },
      },
    ).web.runError(principal, partition, execution, attempt);
  assert.deepEqual(await read(true), { read: "Content", content: "killed\n" });
  assert.deepEqual(await read(false), { read: "NotFound" });
  assert.deepEqual(drawn, [workerErrorPath]);
});

test("an authorized run evidence read without a store composed is a fault", async () => {
  const allowed = boundary(true);
  await assert.rejects(
    () =>
      allowed.web.runTurns(
        principal,
        partition,
        asExecutionId("execution"),
        asAttemptId("attempt"),
        { limit: 10 },
      ),
    /no run evidence read store/u,
  );
});

test("cancellation reauthorizes before reading or writing", async () => {
  const denied = boundary(false);
  assert.deepEqual(await denied.web.cancel(principal, partition, operation), {
    result: "NotFound",
  });
  assert.deepEqual(denied.calls, ["authorize:Mutate"]);

  const allowed = boundary(true);
  assert.equal(
    (await allowed.web.cancel(principal, partition, operation)).result,
    "Found",
  );
  assert.deepEqual(allowed.calls, [
    "authorize:Mutate",
    "read:operation",
    "cancel:internal-subject",
  ]);
});

test("every notification page reauthorizes before reading", async () => {
  const denied = boundary(false);
  assert.deepEqual(
    await denied.web.notifications(principal, partition, {
      after: 0,
      limit: 10,
    }),
    { result: "NotFound" },
  );
  assert.deepEqual(denied.calls, ["authorize:Read"]);
  const allowed = boundary(true);
  await allowed.web.notifications(principal, partition, {
    after: 0,
    limit: 10,
  });
  assert.deepEqual(allowed.calls, ["authorize:Read", "read:notifications"]);
});

test("authoring reads conceal inaccessible resources", async () => {
  const denied = boundary(false);
  assert.equal(await denied.web.draft(principal, partition, id(1)), undefined);
  assert.deepEqual(denied.calls, ["authorize:Read"]);
});

/** A decision the stub inbox refuses, which is what the case below is about. */
const refusedDecision: NativeSubmittedCommand = {
  version: 1,
  command: "Decide",
  ticketCommand: asOperationTicketCommand(resumeTicketCommand(id(1))),
};

/** Dispatch as it actually arrives, which is what the guard is consulted for. */
const manualDispatch: NativeSubmittedCommand = {
  version: 1,
  command: "ManualDispatch",
  ticket: id(1),
  expectedTicketVersion: 1,
};

test("a command that is not a dispatch is answered the same way backlogged or not", async () => {
  const backlogged = boundary(true, backloggedGuard);
  const admitting = boundary(true);
  const refused = {
    result: "Authorized",
    acceptance: { accepted: "InvalidCommand" },
  };
  assert.deepEqual(
    await backlogged.web.submit(principal, submissionOf(refusedDecision)),
    refused,
  );
  assert.deepEqual(
    await admitting.web.submit(principal, submissionOf(refusedDecision)),
    refused,
  );
  assert.deepEqual(backlogged.calls, ["authorize:Mutate", "accept"]);
  assert.deepEqual(admitting.calls, backlogged.calls);
});

test("the guard stops the ingress spelling dispatch actually arrives as", async () => {
  const { web, calls } = boundary(true, backloggedGuard);
  assert.deepEqual(await web.submit(principal, submissionOf(manualDispatch)), {
    result: "Backlogged",
    scope: "Project",
    retryAfterSeconds: 5,
  });
  assert.deepEqual(calls, ["authorize:DispatchTicket"]);
});

test("the execution backlog guard leaves correctness-reducing submission admissible", async () => {
  const { web, calls } = boundary(true, backloggedGuard);
  assert.equal(
    (
      await web.submit(
        principal,
        submissionOf({
          version: 1,
          command: "Decide",
          ticketCommand: asOperationTicketCommand(revokeTicketCommand(id(1))),
        }),
      )
    ).result,
    "Authorized",
  );
  assert.deepEqual(calls, ["authorize:Mutate", "accept"]);
});

test("every ceiling the guard can name reaches the submitter unchanged", async () => {
  for (const scope of allBacklogScopes) {
    const { web, calls } = boundary(true, {
      admitsDispatch: () =>
        Promise.resolve({ admits: "Backlogged", scope, retryAfterSeconds: 5 }),
    });
    assert.deepEqual(
      await web.submit(principal, submissionOf(manualDispatch)),
      { result: "Backlogged", scope, retryAfterSeconds: 5 },
    );
    assert.deepEqual(calls, ["authorize:DispatchTicket"]);
  }
});

test("an unbacklogged project reaches acceptance for dispatch", async () => {
  const { web, calls } = boundary(true);
  assert.equal(
    (await web.submit(principal, submissionOf(manualDispatch))).result,
    "Authorized",
  );
  assert.deepEqual(calls, ["authorize:DispatchTicket", "accept"]);
});

test("principal identity is collision-free across issuer and subject", () => {
  assert.notEqual(
    oidcPrincipal("https://one.example", "/subject"),
    oidcPrincipal("https://one.example/", "subject"),
  );
  assert.equal(
    oidcPrincipal("https://one.example", "subject"),
    oidcPrincipal("https://one.example", "subject"),
  );
});

test("a principal needs both halves of the identity it names", () => {
  assert.throws(() => oidcPrincipal("", "subject"), RangeError);
  assert.throws(() => oidcPrincipal("https://one.example", ""), RangeError);
});

/**
 * The branding site refuses, rather than every caller: a principal read back out
 * of a stored row reaches it directly, and the columns it comes from are
 * `text NOT NULL` with no non-empty constraint. An empty identity that branded
 * cleanly would be authorized against an empty-identity access row.
 */
test("branding an identity refuses one that names nobody", () => {
  assert.throws(() => asPrincipal(""), RangeError);
  assert.equal(asPrincipal("subject"), "subject");
});

test("only the access kinds the authorization function knows narrow", () => {
  assert.equal(asProjectAccessKind("DispatchTicket"), "DispatchTicket");
  assert.throws(() => asProjectAccessKind("Dispatch"), RangeError);
  assert.throws(() => asProjectAccessKind(""), RangeError);
});

test("a transcript page marks a batch it cannot draw and answers the rest", async () => {
  const page = await transcriptBoundary([
    "Content",
    "NotFound",
    "Corrupt",
    "Content",
  ]).runTranscript(
    principal,
    partition,
    asExecutionId("execution"),
    asAttemptId("attempt"),
    0,
  );
  assert.equal(page.read, "Page");
  if (page.read !== "Page") return;
  assert.deepEqual(
    page.page.batches.map((batch) => [batch.batch, batch.read]),
    [
      [1, "Content"],
      [2, "Missing"],
      [3, "Corrupt"],
      [4, "Content"],
    ],
  );
  const last = page.page.batches[3];
  assert.equal(last?.read === "Content" ? last.content : undefined, "batch-4");
});

test("an outage refuses the whole transcript page rather than marking it", async () => {
  const page = await transcriptBoundary([
    "Content",
    "Unavailable",
    "Content",
  ]).runTranscript(
    principal,
    partition,
    asExecutionId("execution"),
    asAttemptId("attempt"),
    0,
  );
  assert.deepEqual(page, { read: "Unavailable", retryAfterSeconds: 5 });
});

/** The inbox as this file's other cases never use it: keeping what it was offered. */
function submittingBoundary(): {
  readonly web: NativeWeb;
  readonly accepted: Submission[];
} {
  const accepted: Submission[] = [];
  const inbox: OperationInbox = {
    accept: (submission) => {
      accepted.push(submission);
      return Promise.resolve({ accepted: "InvalidCommand" });
    },
    cancel: () => Promise.resolve({ cancelled: "Unknown" }),
    operation: () => Promise.resolve(undefined),
  };
  return {
    web: nativeWeb(
      {
        authorize: () => Promise.resolve(authority),
        authorizeTenant: () => Promise.resolve(undefined),
        authorizeSite: projectAccessSiteRefused,
      },
      readStore([]),
      inbox,
      authoringStore([]),
      {
        read: () =>
          Promise.resolve({ result: "Events", cursor: 0, events: [] }),
      },
      openExecutionBacklogGuard,
    ),
    accepted,
  };
}

test("the session a submission came through reaches the inbox, and the authority is untouched", async () => {
  const session = asSessionId("session-one");
  const { web, accepted } = submittingBoundary();
  await web.submit(principal, {
    ...submissionOf(manualDispatch),
    viaSession: session,
  });
  await web.submit(principal, submissionOf(manualDispatch));
  assert.deepEqual(
    accepted.map((submission) => submission.viaSession),
    [session, undefined],
  );
  assert.deepEqual(
    accepted.map((submission) => submission.authority),
    [authority, authority],
  );
});

/** The tickets list's page with what the operational store answers beside it, and every page of tickets the store was asked for. */
function projectLatestWeb(
  tickets: readonly TicketResource[],
  latest: readonly ExecutionSummary[],
): { readonly web: NativeWeb; readonly asked: (readonly number[])[] } {
  const asked: (readonly number[])[] = [];
  const unserved = () => Promise.reject(new Error("not served"));
  const operational: OperationalReadStore = {
    status: unserved,
    executions: unserved,
    latestExecutions: unserved,
    execution: unserved,
    executionSummary: unserved,
    ticketLatestExecutions: (_partition, named) => {
      asked.push([...named]);
      return Promise.resolve(latest);
    },
  };
  const reads: NativeReadStore = {
    ...readStore([]),
    project: () =>
      Promise.resolve({
        result: "Found",
        project: { partition, sequence: 4, tickets },
      }),
  };
  const web = nativeWeb(
    {
      authorize: () => Promise.resolve(authority),
      authorizeTenant: () => Promise.resolve(undefined),
      authorizeSite: projectAccessSiteRefused,
    },
    reads,
    {
      accept: unserved,
      cancel: unserved,
      operation: () => Promise.resolve(undefined),
    },
    authoringStore([]),
    { read: unserved },
    openExecutionBacklogGuard,
    undefined,
    undefined,
    operational,
  );
  return { web, asked };
}

function projectLatestTicket(ticket: number): TicketResource {
  return {
    ticket: id(ticket),
    revision: 1,
    phase: "Work",
    sequence: ticket,
    changedAt: asPublicInstant("2026-01-01T00:00:00Z"),
    revokedDependencies: [],
    openDependencies: [],
  };
}

test("a tickets page carries each row's latest execution, asked of the store once for the whole page", async () => {
  const tickets = Array.from(
    { length: nativeHttpPageItemsMax },
    (_unused, at) => projectLatestTicket(at + 1),
  );
  const ran: ExecutionSummary = {
    ...executionSummary,
    ticket: id(2),
    runStartedAt: asPublicInstant("2026-01-01T00:01:00Z"),
    worker: { name: "worker", version: "1" },
  };
  const { web, asked } = projectLatestWeb(tickets, [ran]);
  const read = await web.project(principal, partition, {
    limit: nativeHttpPageItemsMax,
  });
  assert.equal(read.result, "Found");
  if (read.result !== "Found") return;
  assert.deepEqual(asked, [tickets.map((ticket) => ticket.ticket)]);
  assert.deepEqual(read.project.tickets[1], {
    ...projectLatestTicket(2),
    latestExecution: ticketLatestExecution(ran),
  });
  assert.deepEqual(
    Object.keys(ticketLatestExecution(ran)).sort(),
    Object.keys(ticketLatestExecutionSchema.shape).sort(),
  );
  assert.deepEqual(read.project.tickets[0], projectLatestTicket(1));
  assert.equal(
    read.project.tickets.filter(
      (ticket) => ticket.latestExecution !== undefined,
    ).length,
    1,
  );
});

test("an empty tickets page asks the operational store nothing", async () => {
  const { web, asked } = projectLatestWeb([], []);
  assert.equal(
    (await web.project(principal, partition, { limit: 10 })).result,
    "Found",
  );
  assert.deepEqual(asked, []);
});
