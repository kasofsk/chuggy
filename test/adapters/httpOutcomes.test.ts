import assert from "node:assert/strict";
import { test } from "node:test";

import { asPublicInstant } from "../../src/interpreter/nativeWeb.ts";
import {
  asAuthorityKind,
  asOperationId,
  type Accepted,
} from "../../src/interpreter/operationInbox.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
} from "../../src/interpreter/authoring.ts";
import {
  cancellationResponse,
  configurationResponse,
  configurationsResponse,
  dispatchViewResponse,
  draftCreationResponse,
  draftInitializationResponse,
  draftDeletionResponse,
  draftResponse,
  draftsResponse,
  draftRevisionResponse,
  inventoryResponse,
  notificationsResponse,
  operationResponse,
  projectArtifactReadResponse,
  projectResponse,
  repositoryConfigurationHeadResponse,
  repositoryConfigurationImportResponse,
  runErrorResponse,
  runTranscriptResponse,
  submissionResponse,
  ticketLandingsResponse,
  landingQueuesResponse,
} from "../../src/adapters/http/outcomes.ts";
import { actionReportLinkCharsMax } from "../../src/contract/actionReport.ts";
import {
  landingQueueTicketsAnsweredMax,
  nativeHttpError,
  projectArtifactUploadBytesMax,
  proposalForgeFailureCharsMax,
  proposalForgeMessageCharsMax,
  proposalMergeStateCharsMax,
  proposalQueueWordCharsMax,
  queueFailedCheckCharsMax,
  queueFailedChecksMax,
  runTranscriptBatchBytesMax,
  runTranscriptBatchesMax,
  runTranscriptPageBatchesMax,
  ticketLandingConflictBytesMax,
  ticketLandingRefCharsMax,
  ticketLandingsAnsweredMax,
  ticketLandingStackDepthMax,
  ticketLandingStacksAnsweredMax,
  workerPlaneUploadBytesMax,
} from "../../src/contract/http.ts";
import { finalizationUnavailableKinds } from "../../src/contract/rosters.ts";
import {
  draftsResponseSchema,
  projectArtifactResponseSchema,
  repositoryConfigurationHeadResponseSchema,
} from "../../src/contract/responses.ts";
import {
  chuggyToolImageResponseBytesMax,
  chuggyToolLandingQueuesResponseBytesMax,
  chuggyToolResponseBytesMax,
  chuggyToolRunErrorResponseBytesMax,
  chuggyToolRunTranscriptResponseBytesMax,
  chuggyToolTicketLandingBytesMax,
  chuggyToolTicketLandingStacksBytesMax,
  chuggyToolTicketLandingsResponseBytesMax,
  imageMediaTypes,
  projectArtifactEncoding,
} from "../../src/contract/sessionTools.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import {
  allChangeProposalCreationsStored,
  allChangeProposalMergeabilities,
  allChangeProposalMergeAnswers,
  allChangeProposalMerges,
  allChangeProposalMergeWaits,
  allChangeProposalStatuses,
  allChangeProposalUnmergeableSettled,
  asProposalMergeState,
  asProposalQueueWord,
} from "../../src/interpreter/changeProposal.ts";
import { configurationRevisionDigest } from "../../src/interpreter/configurationDigest.ts";
import {
  allFinalizationAttemptOutcomes,
  allFinalizationFailureKinds,
  allFinalizationRecheckReasons,
  asFinalizationAttemptId,
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  gitRefNameCharsMax,
} from "../../src/interpreter/finalizer.ts";
import {
  asProjectArtifactId,
  conflictManifestText,
} from "../../src/interpreter/finalizerPreparation.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import { memberAuthority } from "../../src/interpreter/projectAccess.ts";
import {
  ticketLandingReads,
  type TicketLandingRecord,
  type TicketLandingStack,
} from "../../src/interpreter/ticketLandings.ts";
import { projectAccessSiteRefused } from "../interpreter/projectAccessFixture.ts";
import { landingQueuesOf } from "../../src/interpreter/landingQueues.ts";
import {
  briefBranchCharsMax,
  briefRepositoryCharsMax,
} from "../../src/contract/brief.ts";
import { repositoryConfigurationImportReadiness } from "../../src/interpreter/repositoryConfiguration.ts";
import { repositoryDeclarationRoot } from "../../src/contract/repositoryDeclaration.ts";
import { populated } from "../interpreter/roster.ts";
import { id } from "../domain/fixtures.ts";
import { plainAuthoring } from "../actor/harness.ts";
import { asDraftBrief } from "../../src/interpreter/ticketBrief.ts";
import {
  parseDraftRevision,
  parseTicketNumberCursor,
} from "../../src/adapters/http/contract.ts";
import { repositoryConfigurationWorkFile } from "../interpreter/repositoryConfigurationFixture.ts";

const partition = {
  tenant: asTenantId("tenant/one"),
  project: asProjectId("project two"),
};
const operation = asOperationId("operation/three");
const standing = {
  partition,
  operation,
  ordinal: 1,
  state: "Pending" as const,
  authorityKind: asAuthorityKind("User"),
  admission: "Ordinary" as const,
  lifecycleGeneration: 1,
};

test("a repository head that could be read is answered with what it declares, refused or not", () => {
  const ready = repositoryConfigurationImportReadiness({
    repository: asRepositoryId("repository"),
    commit: asGitObjectId("e".repeat(40)),
    files: [repositoryConfigurationWorkFile],
  });
  if (ready.readiness !== "Ready") throw new Error("fixture was refused");
  const at = {
    result: "Read",
    branch: asGitRefName("main"),
    commit: asGitObjectId("e".repeat(40)),
  } as const;
  const answered = repositoryConfigurationHeadResponse({
    ...at,
    read: { result: "Ready", declarations: ready.declarations },
  });
  assert.equal(answered.status, 200);
  const head = repositoryConfigurationHeadResponseSchema.parse(
    answered.body,
  ).head;
  assert.equal(head.state, "Ready");
  if (head.state !== "Ready") throw new Error("unreachable");
  const [declared] = ready.declarations;
  assert.deepEqual(
    head.configurations[0]?.digest,
    configurationRevisionDigest(declared?.canonical ?? ""),
  );
  assert.equal("workloadPaths" in (head.configurations[0] ?? {}), false);
  const refused = repositoryConfigurationHeadResponse({
    ...at,
    read: {
      result: "DeclarationsRefused",
      faults: [{ path: "declaration", fault: "EnvelopeInvalid" }],
    },
  });
  assert.equal(refused.status, 200);
  assert.equal(
    repositoryConfigurationHeadResponseSchema.parse(refused.body).head.state,
    "ConfigurationsRefused",
  );
  assert.equal(
    repositoryConfigurationHeadResponse({
      result: "Unavailable",
      unavailable: "Repository",
    }).status,
    503,
  );
  assert.equal(
    repositoryConfigurationHeadResponse({ result: "RepositoryAbsent" }).status,
    404,
  );
});

test("a head with no branch, no commit, no configurations or no read is answered by which it was", () => {
  const at = {
    result: "Read",
    branch: asGitRefName("main"),
    commit: asGitObjectId("e".repeat(40)),
  } as const;
  const headOf = (
    outcome: Parameters<typeof repositoryConfigurationHeadResponse>[0],
  ) => {
    const answered = repositoryConfigurationHeadResponse(outcome);
    assert.equal(answered.status, 200);
    return repositoryConfigurationHeadResponseSchema.parse(answered.body).head;
  };
  assert.deepEqual(headOf({ result: "BranchAbsent" }), {
    state: "BranchAbsent",
  });
  assert.deepEqual(
    headOf({ ...at, read: { result: "SnapshotAbsent", absent: "Commit" } }),
    { state: "CommitAbsent", branch: "main", commit: "e".repeat(40) },
  );
  assert.deepEqual(
    headOf({
      ...at,
      read: {
        result: "SnapshotAbsent",
        absent: "ConfigurationDirectory",
        ignored: {
          paths: [".chug/configurations/README.md"],
          truncated: false,
        },
      },
    }),
    {
      state: "ConfigurationsAbsent",
      branch: "main",
      commit: "e".repeat(40),
      ignored: { paths: [".chug/configurations/README.md"], truncated: false },
    },
  );
  assert.deepEqual(
    headOf({
      ...at,
      read: { result: "SnapshotRefused", refused: "Credential" },
    }),
    {
      state: "SnapshotRefused",
      branch: "main",
      commit: "e".repeat(40),
      refused: "Credential",
    },
  );
});

test("repository import outcomes distinguish retry, refusal, and conflict", () => {
  assert.equal(
    repositoryConfigurationImportResponse({
      result: "Unavailable",
      unavailable: "Repository",
    }).status,
    503,
  );
  assert.equal(
    repositoryConfigurationImportResponse({
      result: "DeclarationsRefused",
      faults: [{ path: "declaration", fault: "EnvelopeInvalid" }],
    }).status,
    422,
  );
  assert.equal(
    repositoryConfigurationImportResponse({ result: "IdentityConflict" })
      .status,
    409,
  );
  assert.equal(
    repositoryConfigurationImportResponse({ result: "StaleBinding" }).status,
    409,
  );
  assert.equal(
    repositoryConfigurationImportResponse({
      result: "Imported",
      declarations: 1,
    }).status,
    200,
  );
});

test("a commit declaring no configurations is a refusal of its own, naming what `.chug/` holds instead", () => {
  const ignored = {
    paths: [`${repositoryDeclarationRoot}project.yaml`],
    truncated: false,
  };
  const absent = repositoryConfigurationImportResponse({
    result: "SnapshotAbsent",
    absent: "ConfigurationDirectory",
    ignored,
  });
  assert.equal(absent.status, 422);
  assert.deepEqual(absent.body, {
    error: {
      code: "RepositoryConfigurationsAbsent",
      message: "The commit declares no configurations.",
    },
    ignored,
  });
  assert.deepEqual(
    repositoryConfigurationImportResponse({
      result: "SnapshotAbsent",
      absent: "ConfigurationDirectory",
    }).body,
    {
      error: {
        code: "RepositoryConfigurationsAbsent",
        message: "The commit declares no configurations.",
      },
    },
  );
  const commitAbsent = repositoryConfigurationImportResponse({
    result: "SnapshotAbsent",
    absent: "Commit",
  });
  assert.equal(commitAbsent.status, 404);
  assert.deepEqual(commitAbsent.body, {
    error: { code: "NotFound", message: "Resource not found." },
  });
  assert.deepEqual(
    repositoryConfigurationImportResponse({
      result: "Imported",
      declarations: 1,
    }).body,
    { imported: true },
  );
});

test("durable acceptance returns the operation location without a decision", () => {
  const found = submissionResponse(partition, {
    result: "Authorized",
    acceptance: { accepted: "Accepted", operation: standing },
  });
  assert.deepEqual(found, {
    status: 202,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/vnd.chuggy.v1+json",
      location:
        "/api/v1/tenants/tenant%2Fone/projects/project%20two/operations/operation%2Fthree",
    },
    body: { operation: "operation/three", state: "Pending" },
  });
});

test("every acceptance outcome has a closed safe status mapping", () => {
  const cases: readonly (readonly [Accepted, number])[] = [
    [{ accepted: "Accepted", operation: standing }, 202],
    [{ accepted: "Original", operation: standing }, 202],
    [{ accepted: "IdempotencyConflict" }, 409],
    [{ accepted: "InvalidCommand" }, 422],
    [{ accepted: "Backpressure", retryAfterSeconds: 3 }, 429],
    [{ accepted: "Unavailable", retryAfterSeconds: 4 }, 503],
    [{ accepted: "NotAdmitted", lifecycle: "Suspended" }, 409],
  ];
  for (const [accepted, status] of populated(cases, "acceptance outcomes")) {
    const found = submissionResponse(partition, {
      result: "Authorized",
      acceptance: accepted,
    });
    assert.equal(found.status, status);
    assert.doesNotMatch(
      JSON.stringify(found.body),
      /Suspended|authority|command/u,
    );
  }
});

test("an idempotent retry returns the originally accepted operation", () => {
  const found = submissionResponse(partition, {
    result: "Authorized",
    acceptance: { accepted: "Original", operation: standing },
  });
  assert.deepEqual(found.body, {
    operation: "operation/three",
    state: "Pending",
  });
  assert.match(found.headers["location"] ?? "", /operation%2Fthree$/u);
});

test("an idempotent retry may expose a terminal public state only", () => {
  const found = submissionResponse(partition, {
    result: "Authorized",
    acceptance: {
      accepted: "Original",
      operation: { ...standing, state: "Succeeded" },
    },
  });
  assert.deepEqual(found.body, {
    operation: "operation/three",
    state: "Succeeded",
  });
  assert.doesNotMatch(
    JSON.stringify(found.body),
    /ordinal|authority|lifecycle/u,
  );
});

test("retryable refusal carries bounded retry guidance", () => {
  const found = submissionResponse(partition, {
    result: "Backlogged",
    scope: "Project",
    retryAfterSeconds: 7,
  });
  assert.equal(found.status, 429);
  assert.equal(found.headers["retry-after"], "7");
  assert.doesNotMatch(JSON.stringify(found.body), /Project/u);
});

test("operation absence and presence use the public resource only", () => {
  assert.equal(operationResponse(undefined).status, 404);
  const resource = {
    operation,
    acceptedAt: asPublicInstant("2026-01-01T00:00:00Z"),
    state: "Pending" as const,
  };
  assert.deepEqual(operationResponse(resource).body, resource);
});

test("minimum sequence remains an authoritative projection response", () => {
  assert.equal(
    projectResponse({ result: "Behind", observedSequence: 12 }).status,
    409,
  );
  assert.deepEqual(
    projectResponse({ result: "Behind", observedSequence: 12 }).body,
    {
      error: {
        code: "ProjectionBehind",
        message: "The projection has not reached the required sequence.",
      },
      observedSequence: 12,
    },
  );
});

test("recent ticket pages expose only an opaque continuation cursor", () => {
  const found = projectResponse({
    result: "Found",
    project: {
      partition,
      sequence: 7,
      tickets: [
        {
          ticket: id(2),
          phase: "Work",
          sequence: 7,
          releasedAt: asPublicInstant("2026-01-01T00:00:00Z"),
          changedAt: asPublicInstant("2026-01-01T00:00:07Z"),
          revision: 1,
          revokedDependencies: [],
          openDependencies: [],
        },
      ],
      nextRecentActivityAfter: { sequence: 7, ticket: id(2) },
    },
  });
  assert.equal(
    typeof (found.body as { nextCursor: unknown }).nextCursor,
    "string",
  );
  assert.equal(
    JSON.stringify(found.body).includes("nextRecentActivityAfter"),
    false,
  );
});

test("a page by ticket number answers an opaque cursor naming its order, and a search its count", () => {
  const found = projectResponse({
    result: "Found",
    project: {
      partition,
      sequence: 7,
      tickets: [],
      nextNumberAfter: { order: "Oldest", ticket: id(2) },
      matched: 3,
    },
  });
  const body = found.body as { nextCursor: string; matched: number };
  assert.deepEqual(parseTicketNumberCursor(body.nextCursor, partition), {
    order: "Oldest",
    ticket: 2,
  });
  assert.equal(body.matched, 3);
  assert.equal(JSON.stringify(body).includes("nextNumberAfter"), false);
});

test("a page naming no search carries no count", () => {
  const found = projectResponse({
    result: "Found",
    project: { partition, sequence: 7, tickets: [] },
  });
  assert.deepEqual(found.body, { partition, sequence: 7, tickets: [] });
});

test("cancellation maps every closed inbox result", () => {
  const cases = [
    { result: { cancelled: "Cancelled", operation: standing }, status: 200 },
    {
      result: { cancelled: "AlreadyCancelled", operation: standing },
      status: 200,
    },
    { result: { cancelled: "NotPending", state: "Succeeded" }, status: 409 },
    { result: { cancelled: "Unknown" }, status: 404 },
  ] as const;
  for (const each of populated(cases, "cancellation outcomes")) {
    assert.equal(
      cancellationResponse({ result: "Found", cancellation: each.result })
        .status,
      each.status,
    );
  }
  assert.equal(cancellationResponse({ result: "NotFound" }).status, 404);
});

test("notification authorization and reset remain visible without SSE", () => {
  assert.equal(notificationsResponse({ result: "NotFound" }).status, 404);
  assert.deepEqual(
    notificationsResponse({
      result: "Authorized",
      value: { result: "Reset", cursor: 17 },
    }).body,
    { result: "Reset", cursor: 17 },
  );
});

test("inventory exposes only an opaque continuation cursor", () => {
  const named = { ...partition, name: "Acme Atlas" };
  const found = inventoryResponse({
    projects: [named],
    nextAfter: partition,
  });
  assert.deepEqual((found.body as { projects: unknown }).projects, [named]);
  assert.equal(
    typeof (found.body as { nextCursor: unknown }).nextCursor,
    "string",
  );
  assert.equal(JSON.stringify(found.body).includes("nextAfter"), false);
});

const configuration = {
  partition,
  revision: asConfigurationRevisionId("revision"),
  canonical: asCanonicalConfiguration('{"image":"worker:v1","version":1}'),
  digest: "digest",
};
const draft = {
  partition,
  ticket: id(1),
  authoringVersion: 2,
  state: "Draft" as const,
  configurationRevision: configuration.revision,
  authoring: plainAuthoring,
};
const landing = {
  kind: "GitMerge",
  mode: "Push",
  policy: "Direct",
  source: "Default",
} as const;

test("an absent configuration is answered as not found", () => {
  assert.equal(configurationResponse(undefined).status, 404);
});

test("configuration pages expose only an opaque continuation cursor", () => {
  const nextAfter = {
    createdAt: asPublicInstant("2026-08-24T12:00:00Z"),
    revision: configuration.revision,
  };
  const found = configurationsResponse({
    result: "Authorized",
    value: { partition, configurations: [], nextAfter },
  });
  assert.equal(found.status, 200);
  assert.equal(
    typeof (found.body as { nextCursor: unknown }).nextCursor,
    "string",
  );
  assert.equal(JSON.stringify(found.body).includes("nextAfter"), false);
  assert.equal(configurationsResponse({ result: "NotFound" }).status, 404);
});

test("draft resources encode sets as stable JSON arrays", () => {
  assert.deepEqual(
    (draftResponse(draft).body as { authoring: { dependencies: unknown } })
      .authoring.dependencies,
    [],
  );
  assert.equal(
    draftCreationResponse({
      result: "Authorized",
      value: { created: "Created", draft, landing },
    }).status,
    201,
  );
});

test("a draft answers the brief it was written with, title and all", () => {
  const brief = asDraftBrief({
    title: "Serve the title on the draft",
    intent: "Serve the brief on the draft resource.",
    links: ["https://example.test/issues/340"],
    images: ["artifact-1"],
    repository: "origin/chuggy",
  });
  assert.deepEqual(
    (draftResponse({ ...draft, brief }).body as { brief: unknown }).brief,
    {
      title: "Serve the title on the draft",
      intent: "Serve the brief on the draft resource.",
      links: ["https://example.test/issues/340"],
      images: ["artifact-1"],
      checks: [],
      repository: "origin/chuggy",
    },
  );
  assert.equal(
    Object.hasOwn(draftResponse(draft).body as object, "brief"),
    false,
    "a draft authored without a brief answers none",
  );
});

test("revising a draft with exactly the brief it was read back with keeps its repository and images", () => {
  const brief = asDraftBrief({
    intent: "Serve the brief on the draft resource.",
    links: [],
    images: ["artifact-1"],
    repository: "origin/chuggy",
  });
  const readBack = (
    draftResponse({ ...draft, brief }).body as {
      brief: { intent: string; links: readonly string[]; repository: string };
    }
  ).brief;
  const revision = parseDraftRevision({
    expectedVersion: 2,
    configurationRevision: draft.configurationRevision,
    authoring: {
      dependencies: [],
      program: [{ key: 1, evaluators: [{ key: 1 }] }],
    },
    brief: readBack,
  });
  assert.equal(revision.brief.repository, "origin/chuggy");
  assert.deepEqual(revision.brief.images, ["artifact-1"]);
});

test("a drafts page names its cursor exactly where it says there is more", () => {
  const answered = draftsResponse({
    result: "Authorized",
    value: { partition, drafts: [draft], nextCursor: draft.ticket, more: true },
  });
  assert.equal(answered.status, 200);
  assert.deepEqual(
    draftsResponseSchema.parse(answered.body).drafts.map((one) => one.ticket),
    [draft.ticket],
  );
  const cursor = (answered.body as { nextCursor: unknown }).nextCursor;
  assert.equal(typeof cursor, "string");
  assert.equal(String(cursor).includes(String(draft.ticket)), false);

  const ended = draftsResponse({
    result: "Authorized",
    value: { partition, drafts: [], more: false },
  });
  assert.equal(
    Object.hasOwn(ended.body as object, "nextCursor"),
    false,
    "a page that ends the collection names no cursor",
  );
  assert.equal(draftsResponse({ result: "NotFound" }).status, 404);
});

test("draft initialization outcomes remain discriminated at HTTP", () => {
  for (const [initialized, status] of [
    ["ConfigurationNotFound", 404],
    ["ConfigurationIncomplete", 409],
    ["SelectionUnknown", 409],
    ["ApprovalAsWork", 409],
    ["PolicyUnavailable", 503],
  ] as const)
    assert.equal(
      draftInitializationResponse({
        result: "Authorized",
        value: { initialized },
      }).status,
      status,
    );
  assert.deepEqual(
    draftInitializationResponse({
      result: "Authorized",
      value: { initialized: "ApprovalAsWork" },
    }).body,
    nativeHttpError(
      "ApprovalAsWork",
      "The selection names an approval as the work.",
    ),
  );
  const response = draftInitializationResponse({
    result: "Authorized",
    value: {
      initialized: "Initialized",
      value: {
        configuration: {
          partition,
          revision: asConfigurationRevisionId("revision"),
          canonical: asCanonicalConfiguration("{}"),
          digest: "a".repeat(64),
        },
        projectSequence: 2,
        defaults: plainAuthoring,
        choices: {
          programStagesMax: 1,
          evaluatorsMax: 1,
        },
        dependencyCandidates: [id(1)],
        dependencyCandidatesTruncated: false,
        commandedCheckStageNote: "No stage takes checks.",
      },
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((response.body as { fence: unknown }).fence, {
    projectSequence: 2,
    configurationDigest: "a".repeat(64),
  });
});

test("draft creation maps every closed result, a branchless landing among them", () => {
  const creations = [
    { value: { created: "ConfigurationNotFound" }, status: 404 },
    { value: { created: "RepositoryNotBound" }, status: 404 },
    { value: { created: "ArtifactNotBound" }, status: 404 },
    {
      value: { created: "Unavailable", retryAfterSeconds: 5 },
      status: 503,
    },
    { value: { created: "Stale", currentProjectSequence: 9 }, status: 409 },
    { value: { created: "NotActive", lifecycle: "Suspended" }, status: 409 },
    { value: { created: "LandingUnbranched" }, status: 422 },
    {
      value: { created: "EpicUnavailable", reason: "MissingEpic" },
      status: 409,
    },
    {
      value: { created: "EpicUnavailable", reason: "ArchivedEpic" },
      status: 409,
    },
    {
      value: { created: "EpicUnavailable", reason: "LargeContent" },
      status: 409,
    },
  ] as const;
  for (const each of populated(creations, "draft creation outcomes")) {
    assert.equal(
      draftCreationResponse({ result: "Authorized", value: each.value }).status,
      each.status,
    );
  }
  const refused = draftCreationResponse({
    result: "Authorized",
    value: { created: "LandingUnbranched" },
  });
  assert.equal(
    (refused.body as { error: { code: string } }).error.code,
    "LandingUnbranched",
    "the reason a caller acts on is the code and not the status",
  );
  assert.deepEqual(
    draftCreationResponse({
      result: "Authorized",
      value: { created: "Stale", currentProjectSequence: 9 },
    }).body,
    {
      error: {
        code: "DraftInitializationStale",
        message: "The draft initialization is stale.",
      },
      currentProjectSequence: 9,
    },
    "a stale head is answered with the one to write against",
  );
  assert.deepEqual(
    draftCreationResponse({
      result: "Authorized",
      value: { created: "NotActive", lifecycle: "Suspended" },
    }).body,
    {
      error: {
        code: "ProjectNotActive",
        message: "The project is not active, so it takes no new draft.",
      },
      lifecycle: "Suspended",
    },
    "a project no head admits a draft to is not answered as a stale one",
  );
});

test("draft revision and deletion map every closed result", () => {
  const revisions = [
    { value: { revised: "Revised", draft, landing }, status: 200 },
    { value: { revised: "NotFound" }, status: 404 },
    { value: { revised: "Stale", currentVersion: 3 }, status: 409 },
    { value: { revised: "NotDraft", state: "Released" }, status: 409 },
    { value: { revised: "ConfigurationNotFound" }, status: 404 },
    { value: { revised: "RepositoryNotBound" }, status: 404 },
    { value: { revised: "ArtifactNotBound" }, status: 404 },
    {
      value: { revised: "Unavailable", retryAfterSeconds: 5 },
      status: 503,
    },
    { value: { revised: "LandingUnbranched" }, status: 422 },
  ] as const;
  for (const each of populated(revisions, "draft revision outcomes")) {
    assert.equal(
      draftRevisionResponse({ result: "Authorized", value: each.value }).status,
      each.status,
    );
  }
  const deletions = [
    { value: { deleted: "Deleted", draft }, status: 200 },
    { value: { deleted: "NotFound" }, status: 404 },
    { value: { deleted: "Stale", currentVersion: 3 }, status: 409 },
    { value: { deleted: "NotDraft", state: "Released" }, status: 409 },
  ] as const;
  for (const each of populated(deletions, "draft deletion outcomes")) {
    assert.equal(
      draftDeletionResponse({ result: "Authorized", value: each.value }).status,
      each.status,
    );
  }
});

test("a reopened draft is read beside the version its ticket was last released at", () => {
  const body = draftResponse({ ...draft, releasedAuthoringVersion: 2 })
    .body as { releasedAuthoringVersion?: unknown };
  assert.equal(body.releasedAuthoringVersion, 2);
  assert.equal(
    Object.hasOwn(
      draftResponse(draft).body as object,
      "releasedAuthoringVersion",
    ),
    false,
    "a draft never released names no released version",
  );
});

test("dispatch view authorization preserves reset and page outcomes", () => {
  assert.equal(dispatchViewResponse({ result: "NotFound" }).status, 404);
  assert.deepEqual(
    dispatchViewResponse({
      result: "Authorized",
      value: { result: "Reset" },
    }).body,
    { result: "Reset" },
  );
});

test("a draft the project's bindings do not answer for is not found", () => {
  assert.equal(
    draftCreationResponse({
      result: "Authorized",
      value: { created: "RepositoryNotBound" },
    }).status,
    404,
  );
});

test("an artifact's bytes are answered with the media type its identity carries, and a browser told not to sniff another", () => {
  for (const mediaType of imageMediaTypes) {
    const read = projectArtifactReadResponse({
      fetched: "Content",
      content: new Uint8Array(4),
      mediaType,
    });
    assert.equal(read.headers["x-content-type-options"], "nosniff", mediaType);
    assert.equal(
      projectArtifactResponseSchema.parse(read.body).mediaType,
      mediaType,
    );
  }
});

test("inventory lists a project's icon beside its name where it names one, and none where it does not", () => {
  const icon = asProjectArtifactId("image/png:mark");
  const found = inventoryResponse({
    projects: [
      { ...partition, name: "Acme Atlas", icon },
      { ...partition, project: asProjectId("plain"), name: "Plain" },
    ],
  });
  assert.deepEqual((found.body as { projects: unknown }).projects, [
    { ...partition, name: "Acme Atlas", icon },
    { ...partition, project: "plain", name: "Plain" },
  ]);
});

test("the largest image an upload admits is answered within what fetch_image reads and past what an ordinary tool reads, in the encoding it decodes by", () => {
  for (const mediaType of imageMediaTypes) {
    const { body } = projectArtifactReadResponse({
      fetched: "Content",
      content: new Uint8Array(projectArtifactUploadBytesMax),
      mediaType,
    });
    const weighed = Buffer.byteLength(JSON.stringify(body));
    assert.ok(weighed <= chuggyToolImageResponseBytesMax, mediaType);
    assert.ok(weighed > chuggyToolResponseBytesMax, mediaType);
    assert.deepEqual(
      projectArtifactResponseSchema.parse(body).encoding,
      projectArtifactEncoding,
      mediaType,
    );
  }
});

/**
 * The heaviest text a character can make as JSON escapes it, and one that JSON
 * leaves as it is: a control character, one byte that escapes to six, and a
 * character of four bytes.
 */
const runTextExtremes = [
  ["control characters", "\u0001", 1],
  ["four-byte characters", "\u{1F600}", 4],
] as const;

test("the largest error text a worker uploads is answered within what read_run_error reads and past what an ordinary tool reads", () => {
  for (const [what, character, bytes] of runTextExtremes) {
    const { body } = runErrorResponse({
      read: "Content",
      content: character.repeat(workerPlaneUploadBytesMax / bytes),
    });
    const weighed = Buffer.byteLength(JSON.stringify(body));
    assert.ok(weighed <= chuggyToolRunErrorResponseBytesMax, what);
    assert.ok(weighed > chuggyToolResponseBytesMax, what);
  }
});

test("a page of the largest transcript batches is answered within what read_run_transcript reads", () => {
  for (const [what, character, bytes] of runTextExtremes) {
    const recordedAt = asPublicInstant("2026-10-22T12:00:00.000Z");
    const { body } = runTranscriptResponse({
      read: "Page",
      page: {
        batches: Array.from({ length: runTranscriptPageBatchesMax }, () => ({
          batch: runTranscriptBatchesMax,
          recordedAt,
          bytes: runTranscriptBatchBytesMax,
          read: "Content" as const,
          content: character.repeat(runTranscriptBatchBytesMax / bytes),
        })),
        observedAt: recordedAt,
        complete: false,
        nextAfter: runTranscriptBatchesMax,
      },
    });
    const weighed = Buffer.byteLength(JSON.stringify(body));
    assert.ok(weighed <= chuggyToolRunTranscriptResponseBytesMax, what);
    assert.ok(weighed > chuggyToolResponseBytesMax, what);
  }
});

/** The longest member of a roster, which is the heaviest code a field naming it carries. */
function landingCodeHeaviest<T extends string>(roster: readonly T[]): T {
  const [first, ...rest] = roster;
  assert.ok(first !== undefined, "an empty roster names no code");
  return rest.reduce(
    (held, code) => (code.length > held.length ? code : held),
    first,
  );
}

const landingCommitHeaviest = asGitObjectId("f".repeat(64));
const landingInstant = asPublicInstant("2026-10-25T12:00:00.000000Z");
const landingCountHeaviest = Number.MAX_SAFE_INTEGER;

/** A reference name of control characters at its bound, each of which JSON escapes to six bytes. */
const landingRefHeaviest = "\u0001".repeat(ticketLandingRefCharsMax);

/** A merge queue's word at its bound, of control characters. */
const landingQueueWordHeaviest = asProposalQueueWord(
  "\u0001".repeat(proposalQueueWordCharsMax),
);

/** A link a report could carry at its bound, of the visible character JSON escapes. */
const landingLinkHeaviest = `https://h/${"\\".repeat(actionReportLinkCharsMax - "https://h/".length)}`;

/** The newest merge's answer with every field present and every text escaping each character. */
const landingMergeAnswerHeaviest = {
  askedAt: landingInstant,
  answeredAt: landingInstant,
  outcome: landingCodeHeaviest(allChangeProposalMerges),
  status: landingCountHeaviest,
  failure: "\u0001".repeat(proposalForgeFailureCharsMax),
  message: "\u0001".repeat(proposalForgeMessageCharsMax),
  messageCut: true as const,
};

/**
 * As many failed checks as one removal keeps, each at its bound in the
 * character a briefing line may carry that weighs most in a JSON string for
 * each code point, the last telling them apart.
 */
const landingFailedChecksHeaviest = {
  names: Array.from(
    { length: queueFailedChecksMax },
    (_none, at) =>
      "\u{1F600}".repeat(queueFailedCheckCharsMax - 1) +
      String.fromCodePoint(0x1f601 + at),
  ),
  truncated: true,
};

/** One request's rows as the heaviest of them hold it, in each state that carries a field of its own. */
function landingRecordsHeaviest(): readonly TicketLandingRecord[] {
  const base = {
    cycle: landingCountHeaviest,
    generation: landingCountHeaviest,
    attempts: landingCountHeaviest,
    attempt: {
      outcome: landingCodeHeaviest(allFinalizationAttemptOutcomes),
      failureKind: landingCodeHeaviest(allFinalizationFailureKinds),
      recheck: {
        reason: landingCodeHeaviest(allFinalizationRecheckReasons),
        baseRef: landingRefHeaviest,
      },
      failedChecks: landingFailedChecksHeaviest,
      targetRef: landingRefHeaviest,
      targetCommit: landingCommitHeaviest,
      candidateCommit: landingCommitHeaviest,
      preparedAt: landingInstant,
    },
    conflictManifest: asProjectArtifactId("manifest"),
    approvalOpen: false,
    proposal: {
      url: landingLinkHeaviest,
      headRef: landingRefHeaviest,
      headCommit: landingCommitHeaviest,
      baseRef: landingRefHeaviest,
      creation: landingCodeHeaviest(allChangeProposalCreationsStored),
      status: landingCodeHeaviest(allChangeProposalStatuses),
      merge: landingCodeHeaviest(allChangeProposalMergeAnswers),
      mergeReason: landingCodeHeaviest(allChangeProposalUnmergeableSettled),
      mergeability: landingCodeHeaviest(allChangeProposalMergeabilities),
      mergeState: asProposalMergeState(
        "\u0001".repeat(proposalMergeStateCharsMax),
      ),
      mergeCommit: landingCommitHeaviest,
      mergedHead: landingCommitHeaviest,
      mergesAsked: landingCountHeaviest,
      mergeAnswer: landingMergeAnswerHeaviest,
    },
  };
  return [
    {
      ...base,
      request: "Registered",
      hold: {
        kind: landingCodeHeaviest(finalizationUnavailableKinds),
        passes: landingCountHeaviest,
        since: landingInstant,
        removal: {
          reason: landingQueueWordHeaviest,
          actor: landingQueueWordHeaviest,
        },
        failedChecks: landingFailedChecksHeaviest,
      },
    },
    {
      ...base,
      request: "Registered",
      wait: {
        reason: landingCodeHeaviest(allChangeProposalMergeWaits),
        checkedAt: landingInstant,
      },
    },
    {
      ...base,
      request: "Fulfilled",
      concluded: "Succeeded",
      landedCommit: landingCommitHeaviest,
    },
  ];
}

/** The deepest stack there may be, its cycle and its tickets at the largest numbers a ticket's may be and its reference at its bound. */
function landingStackHeaviest(): TicketLandingStack {
  return {
    cycle: landingCountHeaviest,
    prepared: "Stacked",
    beneath: Array.from({ length: ticketLandingStackDepthMax }, () => ({
      ticket: asTicketId(landingCountHeaviest),
      commit: landingCommitHeaviest,
    })),
    reference: landingRefHeaviest,
    tip: landingCommitHeaviest,
  };
}

/**
 * A ticket's read over a store answering `record` as often as it is asked, and
 * a manifest naming more paths of `character` than one landing's conflict
 * holds.
 */
async function landingsReadHeaviest(
  record: TicketLandingRecord,
  character: string,
) {
  const manifest = new TextEncoder().encode(
    conflictManifestText({
      request: "request",
      attempt: asFinalizationAttemptId("attempt"),
      strategy: "Merge",
      candidate: landingCommitHeaviest,
      target: {
        ref: asGitRefName("refs/heads/main"),
        commit: landingCommitHeaviest,
      },
      conflict: {
        paths: Array.from(
          { length: ticketLandingConflictBytesMax },
          () => character,
        ),
        truncated: false,
      },
    }),
  );
  const reads = ticketLandingReads({
    access: {
      authorize: (who) => Promise.resolve(memberAuthority(who)),
      authorizeTenant: () => Promise.resolve(undefined),
      authorizeSite: projectAccessSiteRefused,
    },
    store: {
      landings: (_partition, _ticket, count) =>
        Promise.resolve(Array.from({ length: count }, () => record)),
    },
    stacks: {
      stacks: (_partition, _ticket, count) =>
        Promise.resolve(Array.from({ length: count }, landingStackHeaviest)),
    },
    artifacts: {
      readArtifact: () =>
        Promise.resolve({ read: "Content" as const, content: manifest }),
    },
  });
  const read = await reads.read(
    asPrincipal("reader"),
    partition,
    asTicketId(7),
  );
  assert.ok(read !== undefined);
  return read;
}

/** The characters a conflict's paths are weighed in: the most paths, the most escaped, and the widest. */
const landingPathCharacters = ["a", "\u0001", "\u{1F600}"] as const;

test("a landing's reference names are bounded as a stored row's are", () => {
  assert.equal(ticketLandingRefCharsMax, gitRefNameCharsMax);
});

test("the heaviest landings a ticket's read answers are answered within what read_ticket_landings reads and past what an ordinary tool reads", async () => {
  for (const record of landingRecordsHeaviest())
    for (const character of landingPathCharacters) {
      const read = await landingsReadHeaviest(record, character);
      const [landing] = read.landings;
      assert.equal(read.landings.length, ticketLandingsAnsweredMax);
      assert.equal(read.stacks?.cycles.length, ticketLandingStacksAnsweredMax);
      assert.ok(
        Buffer.byteLength(`,"stacks":${JSON.stringify(read.stacks)}`) <=
          chuggyToolTicketLandingStacksBytesMax,
        "the stacks outweigh their bound",
      );
      assert.equal(
        landing?.proposal?.url,
        landingLinkHeaviest,
        "the link was not answered",
      );
      assert.equal(
        landing?.conflict?.truncated,
        true,
        "the paths were not cut at their bound",
      );
      const what = `${landing?.state ?? "none"} with paths of ${JSON.stringify(character)}`;
      for (const answered of read.landings)
        assert.ok(
          Buffer.byteLength(JSON.stringify(answered)) <=
            chuggyToolTicketLandingBytesMax,
          what,
        );
      const weighed = Buffer.byteLength(
        JSON.stringify(ticketLandingsResponse(read).body),
      );
      assert.ok(weighed <= chuggyToolTicketLandingsResponseBytesMax, what);
      assert.ok(weighed > chuggyToolResponseBytesMax, what);
    }
});

/**
 * As many queues as one read answers tickets, each its own holder at the
 * largest number a ticket's may be, in its longest phase and holding from the
 * last instant its schema writes, on a repository and a target of control
 * characters at their bounds, the target's last three telling them apart.
 */
function landingQueuesHeaviest() {
  return landingQueuesOf(partition, {
    candidates: Array.from(
      { length: landingQueueTicketsAnsweredMax },
      (_none, at) => ({
        partition,
        ticket: asTicketId(Number.MAX_SAFE_INTEGER - at),
        phase: "Finalization" as const,
        finalization: {
          kind: "GitMerge" as const,
          mode: "Push" as const,
          policy: "Serialized" as const,
        },
        repository: "\u0001".repeat(briefRepositoryCharsMax),
        target: `${"\u0001".repeat(briefBranchCharsMax - 3)}${String(at).padStart(3, "0")}`,
        rank: at,
        holderSince: "9999-12-31T23:59:59.999999Z",
      }),
    ),
    truncated: true,
  });
}

test("the heaviest landing queues a project's read answers are answered within what read_landing_queues reads and past what an ordinary tool reads", () => {
  const read = landingQueuesHeaviest();
  assert.equal(read.queues.length, landingQueueTicketsAnsweredMax);
  const weighed = Buffer.byteLength(
    JSON.stringify(landingQueuesResponse(read).body),
  );
  assert.ok(weighed <= chuggyToolLandingQueuesResponseBytesMax);
  assert.ok(weighed > chuggyToolResponseBytesMax);
});

test("an answer refused for what its approval shows is a conflict naming its code, beside a refused approver's forbidden", () => {
  const shown = submissionResponse(partition, {
    result: "AnswerRefused",
    code: "ShownDocumentUnavailable",
  });
  assert.equal(shown.status, 409);
  assert.equal(
    (shown.body as { readonly error: { readonly code: string } }).error.code,
    "ShownDocumentUnavailable",
  );
  assert.equal(
    submissionResponse(partition, {
      result: "AnswerRefused",
      code: "NotAnApprover",
    }).status,
    403,
  );
});
