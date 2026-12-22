import assert from "node:assert/strict";
import test from "node:test";

import {
  agentAccountCredentialsMax,
  configurationCanonicalCharsMax,
  dispatchViewSchemaVersion,
  nativeHttpBodyBytesMax,
  nativeHttpPageItemsMax,
  nativeHttpPathSegmentCharsMax,
  nativeHttpRoutes,
  selectorSettingsTextCharsMax,
  sessionStoreBatchBytesMax,
  sessionTurnToolsMax,
  workerRunCredentialSchema,
} from "../../src/contract/http.ts";
import * as authoring from "../../src/contract/authoring.ts";
import * as brief from "../../src/contract/brief.ts";
import * as configurationSelection from "../../src/contract/configurationSelection.ts";
import * as epics from "../../src/contract/epics.ts";
import {
  agentAccountsResponseSchema,
  epicViewResponseSchema,
  type AgentAccountsResponse,
} from "../../src/contract/responses.ts";
import {
  accountAgents,
  agentPauseReasons,
  leadOfferings,
  personalAgentCapabilities,
  phaseRoster,
  placementRoutes,
  runUsageWindows,
  sessionCapabilities,
} from "../../src/contract/rosters.ts";
import {
  agentAccountSettingsSchema,
  selectorProjectOverridesSchema,
} from "../../src/contract/requests.ts";
import { sessionFactsAnswerSchema } from "../../src/contract/sessionPlane.ts";
import {
  connectorChangesPageMax,
  connectorIdentifierCharsMax,
  connectorKinds,
  connectorNameCharsMax,
  connectorRoleArnCharsMax,
  connectorNameSchema,
  connectorSettingsSchemas,
  connectorsProjectMax,
  type ConnectorKind,
} from "../../src/contract/connectors.ts";
import {
  connectorHistoryResponseSchema,
  connectorRevisionSchema,
  connectorsResponseSchema,
  connectorWriteRequestSchema,
} from "../../src/contract/connectorAdministration.ts";
import * as epicDomain from "../../src/domain/epics.ts";
import {
  allChuggyTools,
  allDependentRelations,
  builtInToolCapabilities,
  chuggyToolCapabilities,
  chuggyDocsIndex,
  chuggyToolConnectorHistoryResponseBytesMax,
  chuggyToolConnectorsResponseBytesMax,
  chuggyToolDispatchViewResponseBytesMax,
  chuggyToolDocsResponseBytesMax,
  chuggyToolEpicViewResponseBytesMax,
  chuggyToolNames,
  chuggyToolPagesMax,
  chuggyToolPrefix,
  chuggyToolResponseBytesMax,
  chuggyToolServerName,
  chuggyToolRoutes,
  chuggyToolTicketLandingBytesMax,
  chuggyToolTimeoutMs,
  dependentRelationsAdmitted,
} from "../../src/contract/sessionTools.ts";

const projectReadTools = [
  "list_tickets",
  "read_ticket",
  "read_draft",
  "list_drafts",
  "list_configurations",
  "read_configuration",
  "read_ticket_landings",
  "read_landing_queues",
  "list_executions",
  "read_execution",
  "read_run_transcript",
  "read_run_error",
  "read_operation",
  "list_threads",
  "read_thread",
  "read_thread_transcript",
  "list_repositories",
  "fetch_image",
  "read_docs",
  "read_abilities",
  "list_epics",
  "read_epic",
  "read_epic_history",
  "read_epic_graph",
] as const;

test("the roster names every tool the plan gives it, in roster order", () => {
  assert.deepEqual(allChuggyTools, [
    ...projectReadTools,
    "initialize_draft",
    "file_dependent",
    "revise_draft",
    "delete_draft",
    "release_draft",
    "create_draft",
    "revoke_ticket",
    "take_ticket",
    "return_ticket",
    "update_ticket",
    "create_epic",
    "revise_epic",
    "add_epic_tickets",
    "remove_epic_tickets",
    "dispatch_ticket",
    "resume_ticket",
    "read_my_abilities",
    "list_projects",
    "list_my_threads",
    "read_my_thread",
    "list_my_runners",
    "read_chat_host",
    "navigate",
    "offer_release",
    "offer_revoke",
    "read_lead_settings",
    "update_lead_settings",
    "read_placement",
    "update_placement",
    "read_usage",
    "update_usage_settings",
    "retry_paused_agent",
    "retire_credential",
    "merge_pull_request",
    "list_connectors",
    "read_connector_history",
    "write_connector",
    "remove_connector",
  ]);
});

test("merge_pull_request is named under ProposalMerge alone, a capability no session may hold", () => {
  assert.deepEqual(
    Object.entries(chuggyToolCapabilities)
      .filter(([, tools]) => tools.includes("merge_pull_request"))
      .map(([capability]) => capability),
    ["ProposalMerge"],
  );
  assert.deepEqual(chuggyToolCapabilities.ProposalMerge, [
    "merge_pull_request",
  ]);
  assert.ok(
    !(sessionCapabilities as readonly string[]).includes("ProposalMerge"),
  );
});

test("no tool re-authors a released ticket, whatever roster holds it", () => {
  for (const refused of [
    "revoke",
    "merge_tickets",
    "split_ticket",
    "supersede_ticket",
    "set_dependencies",
  ])
    assert.ok(
      !(allChuggyTools as readonly string[]).includes(refused),
      `the roster holds ${refused}`,
    );
});

test("every capability is mapped and every tool is gated by exactly one, but the docs both reading scopes hold", () => {
  assert.deepEqual(
    Object.keys(chuggyToolCapabilities).sort(),
    [...sessionCapabilities, ...personalAgentCapabilities].sort(),
  );
  const gates = new Map<string, number>();
  for (const capability of [
    ...sessionCapabilities,
    ...personalAgentCapabilities,
  ])
    for (const tool of chuggyToolCapabilities[capability])
      gates.set(tool, (gates.get(tool) ?? 0) + 1);
  for (const tool of allChuggyTools)
    assert.equal(
      gates.get(tool),
      tool === "read_docs" ? 2 : 1,
      `${tool} is gated as often as it should be`,
    );
  assert.equal(gates.size, allChuggyTools.length);
  assert.ok(chuggyToolCapabilities.ProjectRead.includes("read_docs"));
  assert.ok(chuggyToolCapabilities.MemberRead.includes("read_docs"));
});

test("each capability admits the tools the roster gives it and no other", () => {
  assert.deepEqual(chuggyToolCapabilities.ProjectRead, projectReadTools);
  assert.deepEqual(chuggyToolCapabilities.DraftAuthor, [
    "initialize_draft",
    "file_dependent",
    "revise_draft",
    "delete_draft",
    "release_draft",
  ]);
  assert.deepEqual(chuggyToolCapabilities.DraftOriginate, [
    "create_draft",
    "revoke_ticket",
    "take_ticket",
    "return_ticket",
    "update_ticket",
    "create_epic",
    "revise_epic",
    "add_epic_tickets",
    "remove_epic_tickets",
  ]);
  assert.deepEqual(chuggyToolCapabilities.TicketDispatch, [
    "dispatch_ticket",
    "resume_ticket",
  ]);
  assert.deepEqual(chuggyToolCapabilities.ThreadOffer, [
    "navigate",
    "offer_release",
    "offer_revoke",
  ]);
  assert.deepEqual(chuggyToolCapabilities.ProjectSettings, [
    "read_lead_settings",
    "update_lead_settings",
    "read_placement",
    "update_placement",
  ]);
});

test("no session can hold the capability that admits the settings tools", () => {
  assert.ok(
    !(sessionCapabilities as readonly string[]).includes("ProjectSettings"),
  );
  assert.ok(
    !sessionFactsAnswerSchema.shape.capabilities.safeParse(["ProjectSettings"])
      .success,
  );
  const sessionTools = new Set(chuggyToolNames(sessionCapabilities));
  for (const tool of chuggyToolNames(["ProjectSettings"]))
    assert.ok(!sessionTools.has(tool), tool);
});

test("no session can hold the capability that admits the account tools", () => {
  assert.deepEqual(chuggyToolCapabilities.AgentAccounts, [
    "read_usage",
    "update_usage_settings",
    "retry_paused_agent",
    "retire_credential",
  ]);
  assert.ok(
    !(sessionCapabilities as readonly string[]).includes("AgentAccounts"),
  );
  assert.ok(
    !sessionFactsAnswerSchema.shape.capabilities.safeParse(["AgentAccounts"])
      .success,
  );
  const sessionTools = new Set(chuggyToolNames(sessionCapabilities));
  for (const tool of chuggyToolNames(["AgentAccounts"]))
    assert.ok(!sessionTools.has(tool), tool);
});

test("no session can hold the capability that admits the connector tools, and no other capability admits them", () => {
  assert.deepEqual(chuggyToolCapabilities.ProjectConnectors, [
    "list_connectors",
    "read_connector_history",
    "write_connector",
    "remove_connector",
  ]);
  assert.ok(
    !(sessionCapabilities as readonly string[]).includes("ProjectConnectors"),
  );
  assert.ok(
    !sessionFactsAnswerSchema.shape.capabilities.safeParse([
      "ProjectConnectors",
    ]).success,
  );
  for (const tool of chuggyToolCapabilities.ProjectConnectors)
    assert.deepEqual(
      Object.entries(chuggyToolCapabilities)
        .filter(([, tools]) => tools.includes(tool))
        .map(([capability]) => capability),
      ["ProjectConnectors"],
      tool,
    );
});

test("each capability admits the runtime's own tools the roster gives it and no other", () => {
  assert.deepEqual(builtInToolCapabilities, {
    RepositoryRead: ["Glob", "Grep", "Read"],
    RepositoryWrite: ["Edit", "NotebookEdit", "Write"],
    RunCommands: ["Bash"],
    ProjectRead: [],
    DraftAuthor: [],
    DraftOriginate: [],
    TicketDispatch: [],
    MemberRead: [],
    ThreadOffer: [],
    ProjectSettings: [],
    AgentAccounts: [],
    ProposalMerge: [],
    ProjectConnectors: [],
  });
});

test("a capability that maps built-ins alone admits no chuggy tool", () => {
  for (const capability of [
    "RepositoryRead",
    "RepositoryWrite",
    "RunCommands",
  ] as const)
    assert.deepEqual(chuggyToolCapabilities[capability], []);
});

test("every capability admits a tool, the runtime's own or the chuggy server's", () => {
  for (const capability of [
    ...sessionCapabilities,
    ...personalAgentCapabilities,
  ])
    assert.ok(
      builtInToolCapabilities[capability].length +
        chuggyToolCapabilities[capability].length >
        0,
      `${capability} admits nothing`,
    );
});

test("a turn's measurement may name every tool a session can be given", () => {
  const builtIns = new Set(Object.values(builtInToolCapabilities).flat());
  assert.ok(allChuggyTools.length + builtIns.size <= sessionTurnToolsMax);
});

test("the qualified names are the roster's own, prefixed, and never repeated", () => {
  assert.deepEqual(chuggyToolNames([]), []);
  assert.deepEqual(
    chuggyToolNames(["ProjectSettings"]),
    [
      "read_lead_settings",
      "update_lead_settings",
      "read_placement",
      "update_placement",
    ].map((tool) => `${chuggyToolPrefix}${tool}`),
  );
  assert.deepEqual(
    chuggyToolNames(["AgentAccounts"]),
    [
      "read_usage",
      "update_usage_settings",
      "retry_paused_agent",
      "retire_credential",
    ].map((tool) => `${chuggyToolPrefix}${tool}`),
  );
  assert.deepEqual(
    chuggyToolNames(["ProjectConnectors"]),
    [
      "list_connectors",
      "read_connector_history",
      "write_connector",
      "remove_connector",
    ].map((tool) => `${chuggyToolPrefix}${tool}`),
  );
  const every = chuggyToolNames([
    ...sessionCapabilities,
    ...personalAgentCapabilities,
  ]);
  assert.equal(new Set(every).size, every.length);
  assert.deepEqual(
    every,
    allChuggyTools.map((tool) => `${chuggyToolPrefix}${tool}`),
  );
  assert.deepEqual(
    chuggyToolNames(["ProjectRead", "ProjectRead"]),
    chuggyToolNames(["ProjectRead"]),
  );
  assert.deepEqual(chuggyToolNames(["ThreadOffer", "ProjectRead"]), [
    ...chuggyToolNames(["ProjectRead"]),
    ...chuggyToolNames(["ThreadOffer"]),
  ]);
  assert.equal(chuggyToolPrefix, `mcp__${chuggyToolServerName}__`);
});

test("every bound a tool call is held to is named, an unnamed one being unbounded", () => {
  assert.equal(chuggyToolResponseBytesMax, nativeHttpBodyBytesMax);
  assert.equal(chuggyToolTimeoutMs, 30_000);
  assert.equal(chuggyToolPagesMax, 1);
  assert.equal(chuggyToolDocsResponseBytesMax, 65_536);
});

test("read_docs reads the public docs' own index, which a bootstrap worker is pointed at too", () => {
  assert.equal(
    chuggyDocsIndex,
    "https://raw.githubusercontent.com/kasofsk/chuggy-docs/main/llms.txt",
  );
});

test("a dependent may be a follow-up and may not be a prerequisite", () => {
  assert.deepEqual(allDependentRelations, ["FollowUp", "Prerequisite"]);
  assert.deepEqual(dependentRelationsAdmitted, ["FollowUp"]);
});

test("a dispatch view page of the heaviest candidate is under the bound dispatch_ticket reads it with", () => {
  const page = JSON.stringify({
    result: "Page",
    token: {
      tenant: "t".repeat(64),
      project: "p".repeat(64),
      recoveryEpoch: "e".repeat(64),
      schemaVersion: dispatchViewSchemaVersion,
      watermark: Number.MAX_SAFE_INTEGER,
      digest: "d".repeat(64),
    },
    candidates: [
      {
        ticket: Number.MAX_SAFE_INTEGER,
        ticketVersion: Number.MAX_SAFE_INTEGER,
        dependencies: [],
        program: [],
        configurationRevision: "r".repeat(64),
        configurationDigest: "c".repeat(64),
        configurationCanonical: "€".repeat(configurationCanonicalCharsMax),
      },
    ],
    nextAfter: Number.MAX_SAFE_INTEGER,
    notificationCursor: Number.MAX_SAFE_INTEGER,
  });
  const bytes = Buffer.byteLength(page);
  assert.ok(bytes > nativeHttpBodyBytesMax);
  assert.ok(bytes <= chuggyToolDispatchViewResponseBytesMax);
});

const podAnswerEnvelopeBytesMax = 4_096;

const podAnswerCopiesInEntry = 2;

const podAnswerBytesMax = Math.floor(
  (sessionStoreBatchBytesMax - podAnswerEnvelopeBytesMax - 1) /
    podAnswerCopiesInEntry,
);

test("the heaviest landing read_ticket_landings answers fits one pod tool answer whole beside no stacks, escaped as the pod escapes it", () => {
  const landing = { state: "Held", cycle: 1, held: "", pad: "" };
  const fixed = Buffer.byteLength(JSON.stringify(landing));
  const held = Math.floor((chuggyToolTicketLandingBytesMax - fixed) / 2);
  const heaviest = {
    ...landing,
    held: "\\".repeat(held),
    pad: "a".repeat(chuggyToolTicketLandingBytesMax - fixed - 2 * held),
  };
  assert.equal(
    Buffer.byteLength(JSON.stringify(heaviest)),
    chuggyToolTicketLandingBytesMax,
  );
  const answer = JSON.stringify({ landings: [heaviest], truncated: true });
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= podAnswerBytesMax);
});

function heaviestEpicContent(): epicDomain.EpicContent {
  const escaped = "\u0001";
  const content = {
    title: escaped.repeat(epics.epicTitleCharsMax),
    summary: escaped.repeat(epics.epicSummaryCharsMax),
    description: "",
    visibility: "Archived" as const,
    tickets: Array.from(
      { length: epics.epicTicketsMax },
      (_, index) => Number.MAX_SAFE_INTEGER - epics.epicTicketsMax + index + 1,
    ),
  };
  const spare =
    epics.epicContentBytesMax -
    Buffer.byteLength(JSON.stringify(content), "utf8");
  const escapedBytes = JSON.stringify(escaped).length - 2;
  return {
    ...content,
    description:
      escaped.repeat(Math.floor(spare / escapedBytes)) +
      "x".repeat(spare % escapedBytes),
  };
}

test("an epic view of the heaviest epic the domain saves is under the bound the epic tools read it with", () => {
  const content = heaviestEpicContent();
  assert.deepEqual(
    epicDomain.decideEpic(new Map(), { kind: "Create", content }, () => true),
    { kind: "Saved", epic: 1, revision: 1 },
  );
  assert.equal(
    Buffer.byteLength(JSON.stringify(content), "utf8"),
    epics.epicContentBytesMax,
  );
  const longestStatus = [...epicDomain.epicStatuses].sort(
    (left, right) => right.length - left.length,
  )[0];
  const view = epicViewResponseSchema.parse({
    number: Number.MAX_SAFE_INTEGER,
    revision: Number.MAX_SAFE_INTEGER,
    ...content,
    progress: {
      byPhase: Object.fromEntries(
        phaseRoster.map((phase) => [phase, epics.epicTicketsMax]),
      ),
      drafts: epics.epicTicketsMax,
      done: epics.epicTicketsMax,
      total: epics.epicTicketsMax,
    },
    status: longestStatus,
    waitingOnOutside: Array.from(
      { length: nativeHttpPageItemsMax },
      () => Number.MAX_SAFE_INTEGER,
    ),
  });
  const bytes = Buffer.byteLength(JSON.stringify(view), "utf8");
  assert.ok(bytes > nativeHttpBodyBytesMax);
  assert.ok(bytes <= chuggyToolEpicViewResponseBytesMax);
});

test("the tools reach the route table's own project inventory", () => {
  assert.equal(chuggyToolRoutes.projects, nativeHttpRoutes.projects);
});

test("the settings tools reach the route table's own selector-settings and placement routes", () => {
  assert.equal(
    chuggyToolRoutes.selectorSettings,
    nativeHttpRoutes.selectorSettings,
  );
  assert.equal(
    chuggyToolRoutes.sessionPlacement,
    nativeHttpRoutes.sessionPlacement,
  );
});

function longestOf<Member extends string>(roster: readonly Member[]): Member {
  return roster.reduce((longest, member) =>
    member.length > longest.length ? member : longest,
  );
}

test("the account tools reach the route table's own agent-account routes", () => {
  assert.equal(chuggyToolRoutes.agentAccounts, nativeHttpRoutes.agentAccounts);
  assert.equal(
    chuggyToolRoutes.agentAccountSettings,
    nativeHttpRoutes.agentAccountSettings,
  );
  assert.equal(
    chuggyToolRoutes.agentAccountPresses,
    nativeHttpRoutes.agentAccountPresses,
  );
  assert.equal(
    chuggyToolRoutes.agentAccountCredential,
    nativeHttpRoutes.agentAccountCredential,
  );
});

test("the connector tools reach the route table's own connector routes", () => {
  assert.equal(chuggyToolRoutes.connectors, nativeHttpRoutes.connectors);
  assert.equal(
    chuggyToolRoutes.connectorHistory,
    nativeHttpRoutes.connectorHistory,
  );
  assert.equal(chuggyToolRoutes.connector, nativeHttpRoutes.connector);
});

test("the connector tools' argument shapes are the routes' own name, body and revision", () => {
  const settings = {
    organizationId: "org",
    federationRuleId: "rule",
  };
  assert.ok(connectorNameSchema.safeParse("ci-deploy").success);
  assert.ok(!connectorNameSchema.safeParse("CI").success);
  assert.ok(
    connectorWriteRequestSchema.safeParse({ kind: "Anthropic", settings })
      .success,
  );
  assert.ok(
    connectorWriteRequestSchema.safeParse({
      kind: "Anthropic",
      settings,
      expectedRevision: 3,
    }).success,
  );
  assert.ok(
    !connectorWriteRequestSchema.safeParse({ kind: "Aws", settings }).success,
  );
  assert.ok(
    !connectorWriteRequestSchema.safeParse({
      name: "ci-deploy",
      kind: "Anthropic",
      settings,
    }).success,
  );
  assert.ok(connectorRevisionSchema.safeParse(1).success);
  assert.ok(!connectorRevisionSchema.safeParse(0).success);
});

const connectorInstantLongest = new Date(8.64e15).toISOString();

const connectorIdentityHeaviest = "\u0001".repeat(
  nativeHttpPathSegmentCharsMax,
);

function connectorIdentifierHeaviest(chars: number, prefix = ""): string {
  return prefix + '"'.repeat(chars - prefix.length);
}

const heaviestConnectorSettings = {
  Aws: {
    roleArn: connectorIdentifierHeaviest(connectorRoleArnCharsMax, "arn:"),
    sessionTags: false,
  },
  Gcp: {
    projectNumber: "9".repeat(connectorIdentifierCharsMax),
    pool: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
    provider: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
    serviceAccount: `${"a".repeat(connectorIdentifierCharsMax - "@x.io".length)}@x.io`,
  },
  Azure: {
    tenantId: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
    clientId: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
  },
  Anthropic: {
    organizationId: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
    federationRuleId: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
    serviceAccountId: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
    workspaceId: connectorIdentifierHeaviest(connectorIdentifierCharsMax),
  },
} as const satisfies Record<ConnectorKind, unknown>;

function connectorResponseBytes(body: unknown): number {
  return Buffer.byteLength(JSON.stringify(body), "utf8");
}

test("the heaviest connectors and history page of every kind are under the bounds the connector tools read them with", () => {
  const listed: number[] = [];
  for (const kind of connectorKinds) {
    const settings = connectorSettingsSchemas[kind].parse(
      heaviestConnectorSettings[kind],
    );
    const name = "a".repeat(connectorNameCharsMax);
    const connectors = connectorsResponseSchema.parse({
      connectors: Array.from({ length: connectorsProjectMax }, () => ({
        name,
        revision: Number.MAX_SAFE_INTEGER,
        kind,
        settings,
      })),
    });
    const history = connectorHistoryResponseSchema.parse({
      changes: Array.from({ length: connectorChangesPageMax }, () => ({
        change: Number.MAX_SAFE_INTEGER,
        changedAt: connectorInstantLongest,
        author: {
          kind: connectorIdentityHeaviest,
          subject: connectorIdentityHeaviest,
        },
        name,
        action: "Created",
        kind,
        settings,
      })),
      next: Number.MAX_SAFE_INTEGER,
    });
    const listedBytes = connectorResponseBytes(connectors);
    listed.push(listedBytes);
    assert.ok(
      listedBytes <= chuggyToolConnectorsResponseBytesMax,
      `${kind} ${String(listedBytes)}`,
    );
    const historyBytes = connectorResponseBytes(history);
    assert.ok(
      historyBytes <= chuggyToolConnectorHistoryResponseBytesMax,
      `${kind} ${String(historyBytes)}`,
    );
  }
  assert.ok(Math.max(...listed) > chuggyToolResponseBytesMax);
});

const agentAccountInstantBytesCeiling = 64;

const agentAccountUtilizationBytesCeiling = 32;

const agentAccountCredentialNameCharsMax = 64;

function heaviestAgentAccountReadings(instant: string) {
  return runUsageWindows.map((window) => ({
    window,
    utilization: 0,
    resetsAt: instant,
    observedAt: instant,
  }));
}

function heaviestAgentAccounts(): AgentAccountsResponse {
  const instant = "9".repeat(agentAccountInstantBytesCeiling);
  const names = Array.from({ length: agentAccountCredentialsMax }, (_, index) =>
    workerRunCredentialSchema.parse(
      String(index).padStart(agentAccountCredentialNameCharsMax, "-"),
    ),
  );
  const pause = {
    until: instant,
    reasons: [...agentPauseReasons],
    pressed: false,
  };
  return {
    accounts: accountAgents.map((agent) => ({
      agent,
      settings: agentAccountSettingsSchema.parse({
        fiveHourPercent: 100,
        sevenDayPercent: 100,
        pausesThreads: false,
      }),
      readings: heaviestAgentAccountReadings(instant),
      limit: {
        window: longestOf(runUsageWindows),
        resetsAt: instant,
        observedAt: instant,
      },
      pause: { ...pause, credentials: names },
      credentials: names.map((name) => ({
        name,
        readings: heaviestAgentAccountReadings(instant),
        pause,
      })),
    })),
  } satisfies AgentAccountsResponse;
}

test("the heaviest agent accounts the wire admits are under the bound the account tools read them with", () => {
  assert.ok(
    !workerRunCredentialSchema.safeParse(
      "-".repeat(agentAccountCredentialNameCharsMax + 1),
    ).success,
  );
  const accounts = agentAccountsResponseSchema.parse(heaviestAgentAccounts());
  const utilizations = accounts.accounts.reduce(
    (count, account) =>
      count +
      account.readings.length +
      (account.credentials ?? []).reduce(
        (readings, credential) => readings + credential.readings.length,
        0,
      ),
    0,
  );
  const text = JSON.stringify(accounts);
  const bytes =
    Buffer.byteLength(text, "utf8") +
    utilizations * (agentAccountUtilizationBytesCeiling - "0".length);
  assert.ok(bytes <= chuggyToolResponseBytesMax, String(bytes));
});

test("the request shapes a drafting tool publishes, and their bounds, are the package entry's own", async () => {
  const entry =
    (await import("@chuggy/worker-contract/sessionTools")) as Record<
      string,
      unknown
    >;
  const published = {
    authoringSchema: authoring.authoringSchema,
    evaluatorDefinitionSchema: authoring.evaluatorDefinitionSchema,
    programStageSchema: authoring.programStageSchema,
    briefSchema: brief.briefSchema,
    briefLinkSchema: brief.briefLinkSchema,
    briefBranchSchema: brief.briefBranchSchema,
    briefRepositorySchema: brief.briefRepositorySchema,
    briefCheckSchema: brief.briefCheckSchema,
    briefTitleCharsMax: brief.briefTitleCharsMax,
    briefIntentCharsMax: brief.briefIntentCharsMax,
    briefLinksMax: brief.briefLinksMax,
    briefImagesMax: brief.briefImagesMax,
    briefChecksMax: brief.briefChecksMax,
    briefBranchCharsMax: brief.briefBranchCharsMax,
    briefRepositoryCharsMax: brief.briefRepositoryCharsMax,
    briefLineCharsMax: brief.briefLineCharsMax,
    configurationSelectionSchema:
      configurationSelection.configurationSelectionSchema,
    epicTitleCharsMax: epics.epicTitleCharsMax,
    epicSummaryCharsMax: epics.epicSummaryCharsMax,
    epicContentBytesMax: epics.epicContentBytesMax,
    epicPageLimitMax: epics.epicPageLimitMax,
    epicTicketsMax: epics.epicTicketsMax,
    selectorProjectOverridesSchema,
    selectorSettingsTextCharsMax,
    placementRoutes,
    leadOfferings,
    agentAccountSettingsSchema,
    accountAgents,
    connectorNameSchema,
    connectorWriteRequestSchema,
    connectorRevisionSchema,
  };
  for (const [name, value] of Object.entries(published))
    assert.equal(entry[name], value, name);
});
