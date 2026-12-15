import assert from "node:assert/strict";
import { test } from "node:test";

import { nativeHttpContractDocument } from "../../src/contract/document.ts";
import {
  nativeHttpBasePath,
  nativeHttpMediaType,
  nativeHttpRoutes,
} from "../../src/contract/http.ts";
import {
  encodeConfigurationCursor,
  parseConfigurationCursor,
  encodeDraftCursor,
  parseDraftCursor,
  encodeExecutionCursor,
  encodeInventoryCursor,
  encodeNativeActionCursor,
  encodeTicketActivityCursor,
  encodeTicketNumberCursor,
  parseExecutionCursor,
  parseInventoryCursor,
  parseNativeActionCursor,
  parseTicketActivityCursor,
  parseTicketNumberCursor,
  parseRepositoryConfigurationImport,
  parseDraftCreation,
  parseDraftRevision,
  parsePartition,
  parseSelectorProjectSettings,
  parseSubmission,
} from "../../src/adapters/http/contract.ts";
import { failureResponse } from "../../src/adapters/http/outcomes.ts";
import { asTaskId } from "../../src/domain/ids.ts";
import { asConfigurationRevisionId } from "../../src/interpreter/authoring.ts";
import { checkedExecutionListQuery } from "../../src/interpreter/operationsView.ts";
import { asPublicInstant } from "../../src/interpreter/publicResource.ts";
import { id } from "../domain/fixtures.ts";

/** Every route, in the order the route table names them. */
const routesInOrder = [
  "/api/v1/contract",
  "/api/v1/configuration-schema",
  "/api/v1/installation",
  "/api/v1/runner-releases",
  "/api/v1/forge/github",
  "/api/v1/tenants/:tenant/forge-authorizations",
  "/api/v1/tenants/:tenant/forge-installations",
  "/api/v1/tenants/:tenant/forge-installations/:installationId/repositories",
  "/api/v1/tenants/:tenant/forge-installations/:installationId/permissions",
  "/api/v1/projects",
  "/api/v1/tenants/:tenant/projects/:project",
  "/api/v1/tenants/:tenant/projects/:project/deletion",
  "/api/v1/tenants/:tenant/deletion",
  "/api/v1/tenants/:tenant/projects/:project/tickets",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/native-actions",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/native-action-history",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/action-reach",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/landings",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/take",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/return",
  "/api/v1/tenants/:tenant/projects/:project/tickets/:ticket/proposal-merge",
  "/api/v1/tenants/:tenant/projects/:project/landing-queues",
  "/api/v1/tenants/:tenant/projects/:project/native-actions",
  "/api/v1/tenants/:tenant/projects/:project/inbox",
  "/api/v1/tenants/:tenant/projects/:project/operational-status",
  "/api/v1/tenants/:tenant/projects/:project/selector-settings",
  "/api/v1/tenants/:tenant/projects/:project/selector-settings/history",
  "/api/v1/tenants/:tenant/projects/:project/executions",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution/artifacts/:ordinal",
  "/api/v1/tenants/:tenant/projects/:project/artifacts",
  "/api/v1/tenants/:tenant/projects/:project/artifacts/:artifact",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/turns",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/context",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/transcript",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/configuration",
  "/api/v1/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/error",
  "/api/v1/tenants/:tenant/projects/:project/operations",
  "/api/v1/tenants/:tenant/projects/:project/operations/:operation",
  "/api/v1/tenants/:tenant/projects/:project/notifications",
  "/api/v1/tenants/:tenant/projects/:project/events",
  "/api/v1/tenants/:tenant/projects/:project/configurations",
  "/api/v1/tenants/:tenant/projects/:project/configurations/imports",
  "/api/v1/tenants/:tenant/projects/:project/configurations/imports/head",
  "/api/v1/tenants/:tenant/projects/:project/configurations/:revision",
  "/api/v1/tenants/:tenant/projects/:project/forge-credentials",
  "/api/v1/tenants/:tenant/projects/:project/repositories",
  "/api/v1/tenants/:tenant/projects/:project/repositories/landing",
  "/api/v1/tenants/:tenant/projects/:project/repositories/retirement",
  "/api/v1/tenants/:tenant/projects/:project/repositories/configurations",
  "/api/v1/tenants/:tenant/projects/:project/connectors",
  "/api/v1/tenants/:tenant/projects/:project/connectors/history",
  "/api/v1/tenants/:tenant/projects/:project/connectors/:name",
  "/api/v1/tenants/:tenant/projects/:project/execution-placement",
  "/api/v1/tenants/:tenant/projects/:project/session-placement",
  "/api/v1/tenants/:tenant/projects/:project/appearance/theme",
  "/api/v1/tenants/:tenant/projects/:project/appearance/override",
  "/api/v1/tenants/:tenant/projects/:project/appearance",
  "/api/v1/tenants/:tenant/projects/:project/appearance/images",
  "/api/v1/tenants/:tenant/projects/:project/appearance/images/:role",
  "/api/v1/tenants/:tenant/projects/:project/hosted-runs",
  "/api/v1/tenants/:tenant/projects/:project/abilities",
  "/api/v1/tenants/:tenant/projects/:project/access-tokens",
  "/api/v1/tenants/:tenant/projects/:project/access-tokens/:token",
  "/api/v1/tenants/:tenant/personal-runner-registration-tokens",
  "/api/v1/personal-runner-registrations",
  "/api/v1/tenants/:tenant/personal-runner-permit",
  "/api/v1/tenants/:tenant/personal-runner",
  "/api/v1/tenants/:tenant/personal-runner/projects/:project",
  "/api/v1/tenants/:tenant/personal-runner/runners/:runner",
  "/api/v1/tenants/:tenant/personal-runners/:subject",
  "/api/v1/agent-accounts",
  "/api/v1/agent-accounts/:agent/settings",
  "/api/v1/agent-accounts/:agent/presses",
  "/api/v1/agent-accounts/:agent/credentials/:credential",
  "/api/v1/agent-accounts/:agent/credentials/:credential/off",
  "/api/v1/appearance/themes",
  "/api/v1/appearance/themes/:theme",
  "/api/v1/appearance/choice",
  "/api/v1/tenants/:tenant/chat-host-registration-tokens",
  "/api/v1/tenants/:tenant/chat-host",
  "/api/v1/tenants/:tenant/chat/abilities",
  "/api/v1/tenants/:tenant/chat/projects",
  "/api/v1/tenants/:tenant/chat/threads",
  "/api/v1/tenants/:tenant/chat/threads/:session",
  "/api/v1/tenants/:tenant/chat/threads/:session/transcript",
  "/api/v1/tenants/:tenant/chat/threads/:session/context",
  "/api/v1/tenants/:tenant/chat/threads/:session/messages",
  "/api/v1/tenants/:tenant/chat/threads/:session/close",
  "/api/v1/tenants/:tenant/chat/threads/:session/rename",
  "/api/v1/tenants/:tenant/chat/threads/:session/hide",
  "/api/v1/tenants/:tenant/chat/threads/:session/live",
  "/api/v1/tenants/:tenant/chat/threads/:session/turns/:turn/stop",
  "/api/v1/tenants/:tenant/projects/:project/actions/:action/approvals/:commit",
  "/api/v1/tenants/:tenant/projects/:project/actions/:action/reports",
  "/api/v1/tenants/:tenant/projects/:project/drafts",
  "/api/v1/tenants/:tenant/projects/:project/draft-initializations/:revision",
  "/api/v1/tenants/:tenant/projects/:project/drafts/:ticket",
  "/api/v1/tenants/:tenant/projects/:project/dispatch-view",
  "/api/v1/tenants/:tenant/projects/:project/epics",
  "/api/v1/tenants/:tenant/projects/:project/epics/:epic",
  "/api/v1/tenants/:tenant/projects/:project/epics/:epic/history",
  "/api/v1/tenants/:tenant/projects/:project/epics/:epic/graph",
  "/api/v1/tenants/:tenant/projects/:project/threads",
  "/api/v1/tenants/:tenant/projects/:project/thread-limits/:subject",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/transcript",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/context",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/messages",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/close",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/rename",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/hide",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/live",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/turns/:turn/stop",
  "/api/v1/tenants/:tenant/projects/:project/threads/:session/offer-replies",
];

test("the versioned route and media contracts move together", () => {
  assert.equal(nativeHttpBasePath, "/api/v1");
  assert.equal(nativeHttpMediaType, "application/vnd.chuggy.v1+json");
  assert.deepEqual(Object.values(nativeHttpRoutes), routesInOrder);
});

test("the frontend contract is generated from the checked request schemas", () => {
  const document = nativeHttpContractDocument() as {
    schemas: { publicMutation: { oneOf: unknown[] } };
    notifications: string;
    events: string;
    caching: string;
  };
  assert.ok(document.schemas.publicMutation.oneOf.length > 0);
  assert.equal(document.notifications, "bounded-polling");
  assert.equal(document.events, "sse");
  assert.equal(document.caching, "no-store");
});

const authoring = {
  dependencies: [1, 2],
  program: [{ key: 1, evaluators: [{ key: 1 }] }],
} as const;

const brief = {
  intent: "Serve the brief on the ticket resource.",
  links: ["https://example.test/issues/340"],
  branch: "refs/heads/rt/ticket-brief",
  finalization: { mode: "PullRequest", target: "refs/heads/main" },
} as const;

test("an import names the repository it reads and no commit in it", () => {
  assert.deepEqual(
    parseRepositoryConfigurationImport({ repository: "repository" }),
    { repository: "repository" },
  );
  assert.throws(() => parseRepositoryConfigurationImport({}), /repository/u);
  assert.throws(
    () =>
      parseRepositoryConfigurationImport({
        repository: "repository",
        commit: "a".repeat(40),
      }),
    /[Uu]nrecognized key/u,
  );
});

test("authoring DTOs translate into existing application types", () => {
  assert.deepEqual(
    parseDraftCreation({
      configurationRevision: "revision",
      configurationDigest: "a".repeat(64),
      expectedProjectSequence: 7,
      authoring,
      brief,
    }),
    {
      configurationRevision: "revision",
      configurationDigest: "a".repeat(64),
      expectedProjectSequence: 7,
      authoring: {
        deps: new Set([1, 2]),
        prog: authoring.program,
      },
      brief: {
        intent: "Serve the brief on the ticket resource.",
        links: ["https://example.test/issues/340"],
        images: [],
        checks: [],
        branch: "refs/heads/rt/ticket-brief",
        finalization: { kind: "PullRequest", target: "refs/heads/main" },
      },
    },
  );
  assert.equal(
    parseDraftRevision({
      expectedVersion: 3,
      configurationRevision: "revision",
      authoring,
      brief,
    }).expectedVersion,
    3,
  );
});

test("a brief crosses the door by its kind, and one written by its mode is mapped forward with its landing", () => {
  const created = (written: Readonly<Record<string, unknown>>) =>
    parseDraftCreation({
      configurationRevision: "revision",
      configurationDigest: "a".repeat(64),
      expectedProjectSequence: 7,
      authoring,
      brief: { ...brief, ...written },
    }).brief.finalization;
  const serialized = {
    kind: "GitMerge",
    mode: "PullRequestMerge",
    target: "refs/heads/main",
    policy: "Serialized",
  } as const;
  assert.deepEqual(created({ finalization: serialized }), serialized);
  assert.deepEqual(
    created({
      finalization: { mode: "PullRequestMerge", target: "refs/heads/main" },
      landing: "Serialized",
    }),
    serialized,
  );
  assert.deepEqual(created({ finalization: { mode: "Push" } }), {
    kind: "GitMerge",
    mode: "Push",
    policy: "Direct",
  });
  assert.throws(
    () => created({ landing: "Serialized" }),
    /nothing orders it/u,
    "a pull request ordered Serialized has no kind to cross as",
  );
  assert.throws(
    () => created({ finalization: serialized, landing: "Serialized" }),
    /names its own policy/u,
  );
});

test("authoring DTOs reject duplicates, unknown fields, and noncanonical config", () => {
  assert.throws(() =>
    parseDraftCreation({
      configurationRevision: "revision",
      authoring: { ...authoring, dependencies: [1, 1] },
    }),
  );
  assert.throws(() =>
    parseDraftCreation({
      configurationRevision: "revision",
      authoring: { ...authoring, hidden: true },
    }),
  );
});

test("partition identities remain opaque strings, but for the reserved one a member's own is", () => {
  assert.deepEqual(parsePartition("tenant/one", "project two"), {
    tenant: "tenant/one",
    project: "project two",
  });
  assert.deepEqual(parsePartition("tenant", "project@one"), {
    tenant: "tenant",
    project: "project@one",
  });
  assert.throws(
    () => parsePartition("tenant", "@member-one"),
    /an identity beginning @ is reserved/u,
  );
});

test("inventory cursors are opaque, canonical, and round trip", () => {
  const partition = parsePartition("tenant/one", "project two");
  const cursor = encodeInventoryCursor(partition);
  assert.deepEqual(parseInventoryCursor(cursor), partition);
  assert.throws(() => parseInventoryCursor(`${cursor}=`));
  assert.throws(() => parseInventoryCursor("not-json"));
});

test("configuration cursors preserve the stable newest-first key", () => {
  const after = {
    createdAt: asPublicInstant("2026-08-24T12:00:00Z"),
    revision: asConfigurationRevisionId("revision-2"),
  };
  const partition = parsePartition("tenant", "project");
  const cursor = encodeConfigurationCursor(partition, after);
  assert.deepEqual(parseConfigurationCursor(cursor, partition), after);
  assert.throws(() =>
    parseConfigurationCursor(cursor, parsePartition("tenant", "other")),
  );
  assert.throws(() => parseConfigurationCursor(`${cursor}=`, partition));
  assert.throws(() => parseConfigurationCursor("not-json", partition));
  const invalidTimestamp = Buffer.from(
    JSON.stringify({
      version: 1,
      tenant: "tenant",
      project: "project",
      createdAt: "not-a-timestamp",
      revision: "revision-a",
    }),
  ).toString("base64url");
  assert.throws(() => parseConfigurationCursor(invalidTimestamp, partition));
});

test("a drafts cursor is the last ticket a page answered, and its project's own", () => {
  const partition = parsePartition("tenant", "project");
  const cursor = encodeDraftCursor(partition, id(7));
  assert.equal(parseDraftCursor(cursor, partition), id(7));
  assert.throws(() =>
    parseDraftCursor(cursor, parsePartition("tenant", "other")),
  );
  assert.throws(() => parseDraftCursor(`${cursor}=`, partition));
  assert.throws(() => parseDraftCursor("not-json", partition));
  for (const ticket of [0, -1, 1.5])
    assert.throws(
      () =>
        parseDraftCursor(
          Buffer.from(
            JSON.stringify({
              version: 1,
              tenant: "tenant",
              project: "project",
              ticket,
            }),
          ).toString("base64url"),
          partition,
        ),
      `a ticket of ${String(ticket)} positions nothing`,
    );
});

test("execution cursors carry the history position, not an identity", () => {
  const partition = parsePartition("tenant", "project");
  const position = { ticket: id(21), task: asTaskId(8) };
  const cursor = encodeExecutionCursor(partition, position);
  assert.deepEqual(parseExecutionCursor(cursor, partition), position);
  assert.throws(() =>
    parseExecutionCursor(cursor, parsePartition("tenant", "other")),
  );
  assert.throws(() => parseExecutionCursor(`${cursor}=`, partition));
  assert.throws(() => parseExecutionCursor("not-json", partition));
  const identity = Buffer.from(
    JSON.stringify({
      version: 1,
      tenant: "tenant",
      project: "project",
      execution: "execution-b0a1-8",
    }),
  ).toString("base64url");
  assert.throws(() => parseExecutionCursor(identity, partition));
});

/** Both directions, because each answers with something a reader would believe:
 * an earlier cursor restarts the selected ticket, a later one empties it. */
test("a query is refused a cursor resuming a ticket it does not select", () => {
  const at = { ticket: id(21), task: asTaskId(8) };
  assert.deepEqual(
    checkedExecutionListQuery({ after: at, ticket: id(21), limit: 10 }).after,
    at,
  );
  assert.deepEqual(
    checkedExecutionListQuery({ after: at, limit: 10 }).after,
    at,
  );
  assert.throws(
    () => checkedExecutionListQuery({ after: at, ticket: id(22), limit: 10 }),
    RangeError,
  );
  assert.throws(
    () => checkedExecutionListQuery({ after: at, ticket: id(20), limit: 10 }),
    RangeError,
  );
});

test("ticket activity cursors bind the composite position to one project", () => {
  const partition = parsePartition("tenant", "project");
  const position = { sequence: 7, ticket: id(3) };
  const cursor = encodeTicketActivityCursor(partition, position);
  assert.deepEqual(parseTicketActivityCursor(cursor, partition), position);
  assert.throws(() =>
    parseTicketActivityCursor(cursor, parsePartition("tenant", "other")),
  );
  assert.throws(() => parseTicketActivityCursor(`${cursor}=`, partition));
});

test("native action cursors bind the fence and its tie-breaker to one project", () => {
  const partition = parsePartition("tenant", "project");
  const position = { authorizingSequence: 7, action: "escalation" };
  const cursor = encodeNativeActionCursor(partition, position);
  assert.deepEqual(parseNativeActionCursor(cursor, partition), position);
  assert.throws(() =>
    parseNativeActionCursor(cursor, parsePartition("tenant", "other")),
  );
  assert.throws(() => parseNativeActionCursor(`${cursor}=`, partition));
  assert.throws(() => parseNativeActionCursor("not-json", partition));
});

test("a purpose-specific mutation becomes its one application command", () => {
  assert.deepEqual(
    parseSubmission("operation", "Key", {
      mutation: "RevokeTicket",
      ticket: 7,
    }),
    {
      operation: "operation",
      key: "Key",
      command: {
        version: 1,
        command: "Decide",
        ticketCommand: { type: "RevokeTicket", value: 7 },
      },
    },
  );
});

test("a revocation carries the revision its author read where it names one", () => {
  assert.deepEqual(
    parseSubmission("operation", "Key", {
      mutation: "RevokeTicket",
      ticket: 7,
      expectedRevision: 2,
    }).command,
    {
      version: 1,
      command: "Decide",
      ticketCommand: { type: "RevokeTicket", value: 7 },
      expectedRevision: 2,
    },
  );
  assert.throws(() =>
    parseSubmission("operation", "Key", {
      mutation: "RevokeTicket",
      ticket: 7,
      expectedRevision: 0,
    }),
  );
});

test("an update names the draft revision it pins and the ticket revision its author read", () => {
  const update = {
    mutation: "UpdateTicket",
    ticket: 7,
    expectedRevision: 2,
    authoringVersion: 3,
    configurationRevision: "revision",
  };
  assert.deepEqual(parseSubmission("operation", "Key", update).command, {
    version: 1,
    command: "UpdateTicket",
    ticket: 7,
    expectedRevision: 2,
    authoringVersion: 3,
    configurationRevision: "revision",
  });
  assert.throws(() =>
    parseSubmission("operation", "Key", { ...update, expectedRevision: 0 }),
  );
  assert.throws(() =>
    parseSubmission("operation", "Key", {
      mutation: "UpdateTicket",
      ticket: 7,
      authoringVersion: 3,
      configurationRevision: "revision",
    }),
  );
});

test("the public mutation union rejects internal commands and unknown fields", () => {
  assert.throws(() =>
    parseSubmission("operation", "key", {
      mutation: "TaskDone",
      ticket: 1,
      task: 1,
    }),
  );
  assert.throws(() =>
    parseSubmission("operation", "key", {
      mutation: "ManualDispatch",
      ticket: 1,
      expectedTicketVersion: 2,
      priority: "Safety",
    }),
  );
});

test("submission identities retain their owning normalization and bounds", () => {
  assert.equal(
    parseSubmission("operation", "e\u0301", {
      mutation: "ResumeTicket",
      ticket: 3,
    }).key,
    "é",
  );
  assert.throws(() =>
    parseSubmission("", "key", { mutation: "ResumeTicket", ticket: 3 }),
  );
});

test("a brief the interpreter would refuse never reaches a draft", () => {
  const creation = {
    configurationRevision: "revision",
    configurationDigest: "a".repeat(64),
    expectedProjectSequence: 7,
    authoring,
  };
  for (const refused of [
    { intent: "", links: [] },
    { intent: "Fix it.\u0007", links: [] },
    { intent: "Fix it.", links: ["http://example.test/one"] },
    { intent: "Fix it.", links: [], branch: "rt/ticket-brief" },
    { intent: "Fix it.", links: [], branch: "refs/heads/one..two" },
    { intent: "Fix it.", links: [], branch: "refs/heads/one.lock" },
    { intent: "Fix it.", links: [], checks: [""] },
    { intent: "Fix it.", links: [], checks: ["npm test\u0007"] },
    {
      intent: "Fix it.",
      links: [],
      finalization: { mode: "Push", target: "refs/heads/one..two" },
    },
  ])
    assert.throws(
      () => parseDraftCreation({ ...creation, brief: refused }),
      `a brief is refused: ${JSON.stringify(refused)}`,
    );
  assert.deepEqual(
    parseDraftCreation({
      ...creation,
      brief: { intent: "Fix it.", links: [] },
    }).brief,
    { intent: "Fix it.", links: [], images: [], checks: [] },
  );
  assert.deepEqual(
    parseDraftCreation({
      ...creation,
      brief: { intent: "Fix it.", links: [], checks: ["npm test"] },
    }).brief.checks,
    ["npm test"],
    "the lines a brief appends reach the interpreter branded and in order",
  );
});

test("a refused check line is answered by its position and the rule it breaks", () => {
  const refused = (() => {
    try {
      parseDraftCreation({
        configurationRevision: "revision",
        configurationDigest: "a".repeat(64),
        expectedProjectSequence: 7,
        authoring,
        brief: { ...brief, checks: ["npm test", "npm\ttest"] },
      });
    } catch (failure) {
      return failureResponse(failure);
    }
    assert.fail("a check holding a tab reached a draft");
  })();
  assert.equal(refused.status, 400);
  assert.match(
    (refused.body as { error: { message: string } }).error.message,
    /^brief\.checks\.1: .*a tab/u,
  );
});

test("the images a brief carries cross the door on creation and on revision", () => {
  const carrying = { ...brief, images: ["artifact-1", "artifact-2"] };
  assert.deepEqual(
    parseDraftCreation({
      configurationRevision: "revision",
      configurationDigest: "a".repeat(64),
      expectedProjectSequence: 7,
      authoring,
      brief: carrying,
    }).brief.images,
    ["artifact-1", "artifact-2"],
  );
  assert.deepEqual(
    parseDraftRevision({
      expectedVersion: 3,
      configurationRevision: "revision",
      authoring,
      brief: carrying,
    }).brief.images,
    ["artifact-1", "artifact-2"],
  );
});

test("the repository a brief names crosses the door on creation and on revision", () => {
  const named = { ...brief, repository: "kasofsk/chuggy" };
  const creation = {
    configurationRevision: "revision",
    configurationDigest: "a".repeat(64),
    expectedProjectSequence: 7,
    authoring,
    brief: named,
  };
  assert.equal(parseDraftCreation(creation).brief.repository, "kasofsk/chuggy");
  assert.equal(
    parseDraftRevision({
      expectedVersion: 3,
      configurationRevision: "revision",
      authoring,
      brief: named,
    }).brief.repository,
    "kasofsk/chuggy",
  );
  assert.equal(
    parseDraftCreation({ ...creation, brief }).brief.repository,
    undefined,
    "a brief naming none reaches the interpreter naming none",
  );
});

const cursorCompatibilityCases = [
  {
    encode: () => encodeDraftCursor(parsePartition("t", "p"), id(7)),
    parse: parseDraftCursor,
    payload: { ticket: 7 },
  },
  {
    encode: () =>
      encodeExecutionCursor(parsePartition("t", "p"), {
        ticket: id(7),
        task: asTaskId(2),
      }),
    parse: parseExecutionCursor,
    payload: { ticket: 7, task: 2 },
  },
  {
    encode: () =>
      encodeTicketActivityCursor(parsePartition("t", "p"), {
        ticket: id(7),
        sequence: 3,
      }),
    parse: parseTicketActivityCursor,
    payload: { sequence: 3, ticket: 7 },
  },
  {
    encode: () =>
      encodeTicketNumberCursor(parsePartition("t", "p"), {
        order: "Oldest",
        ticket: id(7),
      }),
    parse: parseTicketNumberCursor,
    payload: { order: "Oldest", ticket: 7 },
  },
  {
    encode: () =>
      encodeNativeActionCursor(parsePartition("t", "p"), {
        action: "a",
        authorizingSequence: 3,
      }),
    parse: parseNativeActionCursor,
    payload: { authorizingSequence: 3, action: "a" },
  },
  {
    encode: () =>
      encodeConfigurationCursor(parsePartition("t", "p"), {
        revision: asConfigurationRevisionId("r"),
        createdAt: asPublicInstant("2026-08-24T12:00:00Z"),
      }),
    parse: parseConfigurationCursor,
    payload: { createdAt: "2026-08-24T12:00:00Z", revision: "r" },
  },
];

test("project cursor codecs preserve wire order and reject foreign or altered envelopes", () => {
  const partition = parsePartition("t", "p");
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  for (const entry of cursorCompatibilityCases) {
    const envelope = {
      version: 1,
      tenant: "t",
      project: "p",
      ...entry.payload,
    };
    assert.equal(entry.encode(), encode(envelope));
    for (const altered of [
      { ...envelope, tenant: "other" },
      { ...envelope, project: "other" },
      { ...envelope, version: 2 },
      { ...envelope, extra: true },
      { ...entry.payload, version: 1, tenant: "t", project: "p" },
    ])
      assert.throws(() => entry.parse(encode(altered), partition));
  }
});

test("an overrides change names the escalation it was typed against and the whole of what the ticket is to hold", () => {
  const change = {
    mutation: "ChangeTicketOverrides",
    ticket: 7,
    action: "action",
    authorizingSequence: 4,
    overrides: { worker: { setup: ["npm ci"] }, practices: [] },
  };
  assert.deepEqual(parseSubmission("operation", "Key", change).command, {
    version: 1,
    command: "ChangeTicketOverrides",
    ticket: 7,
    action: "action",
    authorizingSeq: 4,
    overrides: { worker: { setup: ["npm ci"] }, practices: [] },
  });
  for (const broken of [
    { ...change, overrides: undefined },
    { ...change, overrides: { image: "worker:v2" } },
    { ...change, action: 5 },
    { ...change, resolution: "Resume" },
  ])
    assert.throws(() => parseSubmission("operation", "Key", broken));
});

test("a draft creation names the epic it joins as a positive number, or none", () => {
  const base = {
    configurationRevision: "revision",
    configurationDigest: "a".repeat(64),
    expectedProjectSequence: 7,
    authoring,
    brief,
  };

  assert.equal(parseDraftCreation({ ...base, epic: 3 }).epic, 3);
  assert.equal("epic" in parseDraftCreation(base), false);
  for (const epic of [0, -1, 1.5, "3"])
    assert.throws(() => parseDraftCreation({ ...base, epic }), String(epic));
});

test("a settings write crosses the door as its four thread fields, an absent one absent", () => {
  assert.deepEqual(
    parseSelectorProjectSettings({
      expectedRevision: 3,
      overrides: {
        northStar: "Ship the console.",
        threadStandingRules: "- You draft, and nothing else.",
        threadModel: "opus",
        threadEffort: "high",
      },
    }),
    {
      expectedRevision: 3,
      overrides: {
        northStar: "Ship the console.",
        threadStandingRules: "- You draft, and nothing else.",
        threadModel: "opus",
        threadEffort: "high",
      },
    },
  );
  const cleared = parseSelectorProjectSettings({
    expectedRevision: 3,
    overrides: { threadModel: "opus" },
  });
  assert.deepEqual(Object.keys(cleared.overrides), ["threadModel"]);
  assert.throws(() =>
    parseSelectorProjectSettings({
      expectedRevision: 3,
      overrides: { dispatchMode: "Automatic" },
    }),
  );
});
