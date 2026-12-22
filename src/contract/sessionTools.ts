import { actionReportLinkCharsMax } from "./actionReport.ts";
import {
  configurationCanonicalCharsMax,
  dispatchCandidateCharsMax,
  jsonStringChars,
  jsonTextBytes,
  landingQueueHolderSinceDigits,
  landingQueueTicketsAnsweredMax,
  nativeHttpBodyBytesMax,
  nativeHttpPageItemsMax,
  nativeHttpPathSegmentCharsMax,
  nativeHttpRoutes,
  projectArtifactUploadBytesMax,
  proposalForgeFailureCharsMax,
  proposalForgeMessageCharsMax,
  proposalMergeStateCharsMax,
  proposalQueueWordCharsMax,
  runTranscriptBatchBytesMax,
  runTranscriptPageBatchesMax,
  textUtf8Bytes,
  ticketLandingConflictBytesMax,
  ticketLandingRefCharsMax,
  ticketLandingsAnsweredMax,
  ticketLandingStackDepthMax,
  ticketLandingStacksAnsweredMax,
  workerPlaneUploadBytesMax,
} from "./http.ts";
import { briefBranchCharsMax, briefRepositoryCharsMax } from "./brief.ts";
import {
  connectorChangesPageMax,
  connectorIdentifierCharsMax,
  connectorRoleArnCharsMax,
  connectorSettingsSchemas,
  connectorsProjectMax,
} from "./connectors.ts";
import { epicContentBytesMax, epicTicketsMax } from "./epics.ts";
import { epicStatusRoster } from "./responses.ts";
import { phaseRoster, type ToolCapability } from "./rosters.ts";

export {
  nativeHttpBasePath,
  nativeHttpMediaType,
  nativeHttpPageItemsMax,
  sessionStorePageBatchesMax,
  threadTurnsAnsweredMax,
} from "./http.ts";
export { briefLineCharsMax } from "./brief.ts";

export {
  authoringSchema,
  evaluatorDefinitionSchema,
  programStageSchema,
} from "./authoring.ts";
export {
  briefBranchCharsMax,
  briefBranchSchema,
  briefCheckSchema,
  briefChecksMax,
  briefImagesMax,
  briefIntentCharsMax,
  briefLinkSchema,
  briefLinksMax,
  briefRepositoryCharsMax,
  briefRepositorySchema,
  briefSchema,
  briefTitleCharsMax,
} from "./brief.ts";
export { configurationSelectionSchema } from "./configurationSelection.ts";

export { consolePageSchema, type ConsolePage } from "./consolePage.ts";

export {
  threadOfferReleaseSchema,
  threadOfferRevokeSchema,
  type ThreadOfferRelease,
  type ThreadOfferRevoke,
} from "./threadOffers.ts";

export { imageMediaTypes, projectArtifactEncoding } from "./http.ts";

export {
  runTranscriptBatchBytesMax,
  runTranscriptPageBatchesMax,
} from "./http.ts";

export {
  ticketLandingsAnsweredMax,
  ticketLandingStacksAnsweredMax,
} from "./http.ts";

export { landingQueueTicketsAnsweredMax } from "./http.ts";

export {
  epicContentBytesMax,
  epicPageLimitMax,
  epicSummaryCharsMax,
  epicTicketsMax,
  epicTitleCharsMax,
} from "./epics.ts";

export { selectorProjectOverridesSchema } from "./requests.ts";
export { selectorSettingsTextCharsMax } from "./http.ts";
export { leadOfferings, placementRoutes } from "./rosters.ts";

export { agentAccountSettingsSchema } from "./requests.ts";
export { accountAgents } from "./rosters.ts";

export { connectorNameSchema } from "./connectors.ts";
export {
  connectorRevisionSchema,
  connectorWriteRequestSchema,
} from "./connectorAdministration.ts";

export const chuggyToolServerName = "chuggy";
export const chuggyToolPrefix = "mcp__chuggy__";

export const chuggyToolResponseBytesMax = nativeHttpBodyBytesMax;

export const chuggyToolImageResponseBytesMax =
  Math.ceil(projectArtifactUploadBytesMax / 3) * 4 + nativeHttpBodyBytesMax;

export const chuggyToolRunErrorResponseBytesMax =
  jsonStringChars(workerPlaneUploadBytesMax) + nativeHttpBodyBytesMax;

export const chuggyToolRunTranscriptResponseBytesMax =
  runTranscriptPageBatchesMax * jsonStringChars(runTranscriptBatchBytesMax) +
  nativeHttpBodyBytesMax;

const chuggyToolTicketLandingFieldsBytesMax = 1_280;

export const chuggyToolTicketLandingBytesMax =
  4 * jsonStringChars(ticketLandingRefCharsMax) +
  2 * (actionReportLinkCharsMax + 1) +
  jsonStringChars(proposalMergeStateCharsMax) +
  2 * jsonStringChars(proposalQueueWordCharsMax) +
  jsonStringChars(proposalForgeMessageCharsMax) +
  jsonStringChars(proposalForgeFailureCharsMax) +
  ticketLandingConflictBytesMax +
  Math.floor(ticketLandingConflictBytesMax / jsonTextBytes("x")) +
  chuggyToolTicketLandingFieldsBytesMax;

const chuggyToolTicketLandingStackFieldsBytesMax = textUtf8Bytes(
  `${JSON.stringify({
    cycle: Number.MAX_SAFE_INTEGER,
    restacked: true,
    prepared: "Stacked",
    beneath: Array.from({ length: ticketLandingStackDepthMax }, () => ({
      ticket: Number.MAX_SAFE_INTEGER,
      commit: "f".repeat(64),
    })),
    reference: "",
    tip: "f".repeat(64),
  })},`,
);

export const chuggyToolTicketLandingStacksBytesMax =
  ticketLandingStacksAnsweredMax *
    (jsonStringChars(ticketLandingRefCharsMax) +
      chuggyToolTicketLandingStackFieldsBytesMax) +
  textUtf8Bytes(
    `,${JSON.stringify({ stacks: { cycles: [], truncated: false } })}`,
  );

export const chuggyToolTicketLandingsResponseBytesMax =
  ticketLandingsAnsweredMax * chuggyToolTicketLandingBytesMax +
  chuggyToolTicketLandingStacksBytesMax +
  nativeHttpBodyBytesMax;

const chuggyToolLandingQueueFieldsBytesMax = textUtf8Bytes(
  `${JSON.stringify({
    repository: "",
    target: "",
    holder: Number.MAX_SAFE_INTEGER,
    holderSince: `0000-00-00T00:00:00.${"0".repeat(landingQueueHolderSinceDigits)}Z`,
    holderPhase: phaseRoster.reduce((longest, phase) =>
      phase.length > longest.length ? phase : longest,
    ),
    waiting: [],
  })},`,
);

const chuggyToolLandingQueueWaiterBytesMax = textUtf8Bytes(
  `${String(Number.MAX_SAFE_INTEGER)},`,
);

export const chuggyToolLandingQueuesResponseBytesMax =
  landingQueueTicketsAnsweredMax *
    (jsonStringChars(briefRepositoryCharsMax) +
      jsonStringChars(briefBranchCharsMax) +
      chuggyToolLandingQueueFieldsBytesMax +
      chuggyToolLandingQueueWaiterBytesMax) +
  nativeHttpBodyBytesMax;

const chuggyToolCharBytesMax = 4;

export const chuggyToolDispatchViewResponseBytesMax =
  dispatchCandidateCharsMax +
  jsonStringChars(0) +
  configurationCanonicalCharsMax * chuggyToolCharBytesMax +
  nativeHttpBodyBytesMax;

const chuggyToolEpicViewFieldsBytesMax = textUtf8Bytes(
  JSON.stringify({
    number: Number.MAX_SAFE_INTEGER,
    revision: Number.MAX_SAFE_INTEGER,
    progress: {
      byPhase: Object.fromEntries(
        phaseRoster.map((phase) => [phase, epicTicketsMax]),
      ),
      drafts: epicTicketsMax,
      done: epicTicketsMax,
      total: epicTicketsMax,
    },
    status: epicStatusRoster.reduce((longest, status) =>
      status.length > longest.length ? status : longest,
    ),
    waitingOnOutside: Array.from(
      { length: nativeHttpPageItemsMax },
      () => Number.MAX_SAFE_INTEGER,
    ),
  }),
);

export const chuggyToolEpicViewResponseBytesMax =
  epicContentBytesMax +
  chuggyToolEpicViewFieldsBytesMax +
  nativeHttpBodyBytesMax;

const chuggyToolConnectorSettingsCharsMax =
  connectorRoleArnCharsMax +
  connectorIdentifierCharsMax *
    Math.max(
      ...Object.values(connectorSettingsSchemas).map(
        (schema) => Object.keys(schema.shape).length,
      ),
    );

const chuggyToolConnectorFieldsBytesMax = 512;

const chuggyToolConnectorBytesMax =
  2 * jsonStringChars(nativeHttpPathSegmentCharsMax) +
  2 * chuggyToolConnectorSettingsCharsMax +
  chuggyToolConnectorFieldsBytesMax;

export const chuggyToolConnectorsResponseBytesMax =
  connectorsProjectMax * chuggyToolConnectorBytesMax + nativeHttpBodyBytesMax;

export const chuggyToolConnectorHistoryResponseBytesMax =
  connectorChangesPageMax * chuggyToolConnectorBytesMax +
  nativeHttpBodyBytesMax;

export const chuggyDocsIndex =
  "https://raw.githubusercontent.com/kasofsk/chuggy-docs/main/llms.txt";

export const chuggyToolDocsResponseBytesMax = 65_536;

export const chuggyToolTimeoutMs = 30_000;

export const chuggyToolPagesMax = 1;

const chuggyToolMemberReads = [
  "read_my_abilities",
  "list_projects",
  "list_my_threads",
  "read_my_thread",
  "list_my_runners",
  "read_chat_host",
] as const;

const chuggyToolRoster = {
  RepositoryRead: [],
  RepositoryWrite: [],
  RunCommands: [],
  ProjectRead: [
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
  ],
  DraftAuthor: [
    "initialize_draft",
    "file_dependent",
    "revise_draft",
    "delete_draft",
    "release_draft",
  ],
  DraftOriginate: [
    "create_draft",
    "revoke_ticket",
    "take_ticket",
    "return_ticket",
    "update_ticket",
    "create_epic",
    "revise_epic",
    "add_epic_tickets",
    "remove_epic_tickets",
  ],
  TicketDispatch: ["dispatch_ticket", "resume_ticket"],
  MemberRead: [...chuggyToolMemberReads, "read_docs"],
  ThreadOffer: ["navigate", "offer_release", "offer_revoke"],
  ProjectSettings: [
    "read_lead_settings",
    "update_lead_settings",
    "read_placement",
    "update_placement",
  ],
  AgentAccounts: [
    "read_usage",
    "update_usage_settings",
    "retry_paused_agent",
    "retire_credential",
  ],
  ProposalMerge: ["merge_pull_request"],
  ProjectConnectors: [
    "list_connectors",
    "read_connector_history",
    "write_connector",
    "remove_connector",
  ],
} as const satisfies Readonly<Record<ToolCapability, readonly string[]>>;

export const allChuggyTools = [
  ...chuggyToolRoster.ProjectRead,
  ...chuggyToolRoster.DraftAuthor,
  ...chuggyToolRoster.DraftOriginate,
  ...chuggyToolRoster.TicketDispatch,
  ...chuggyToolMemberReads,
  ...chuggyToolRoster.ThreadOffer,
  ...chuggyToolRoster.ProjectSettings,
  ...chuggyToolRoster.AgentAccounts,
  ...chuggyToolRoster.ProposalMerge,
  ...chuggyToolRoster.ProjectConnectors,
] as const;
export type ChuggyTool = (typeof allChuggyTools)[number];

export const chuggyToolCapabilities: Readonly<
  Record<ToolCapability, readonly ChuggyTool[]>
> = chuggyToolRoster;

export function chuggyToolNames(
  capabilities: readonly ToolCapability[],
): readonly string[] {
  const admitted = new Set<ChuggyTool>(
    capabilities.flatMap((capability) => [
      ...chuggyToolCapabilities[capability],
    ]),
  );
  return allChuggyTools
    .filter((tool) => admitted.has(tool))
    .map((tool) => `${chuggyToolPrefix}${tool}`);
}

export const builtInToolCapabilities: Readonly<
  Record<ToolCapability, readonly string[]>
> = {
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
};

export const allDependentRelations = ["FollowUp", "Prerequisite"] as const;
export type DependentRelation = (typeof allDependentRelations)[number];
export const dependentRelationsAdmitted = ["FollowUp"] as const;

export const chuggyToolRoutes = {
  projects: nativeHttpRoutes.projects,
  project: nativeHttpRoutes.project,
  ticket: nativeHttpRoutes.ticket,
  draft: nativeHttpRoutes.draft,
  drafts: nativeHttpRoutes.drafts,
  dispatchView: nativeHttpRoutes.dispatchView,
  configurations: nativeHttpRoutes.configurations,
  configuration: nativeHttpRoutes.configuration,
  ticketLandings: nativeHttpRoutes.ticketLandings,
  ticketTake: nativeHttpRoutes.ticketTake,
  ticketReturn: nativeHttpRoutes.ticketReturn,
  ticketProposalMerge: nativeHttpRoutes.ticketProposalMerge,
  landingQueues: nativeHttpRoutes.landingQueues,
  executions: nativeHttpRoutes.executions,
  execution: nativeHttpRoutes.execution,
  runTranscript: nativeHttpRoutes.runTranscript,
  runError: nativeHttpRoutes.runError,
  operation: nativeHttpRoutes.operation,
  threads: nativeHttpRoutes.threads,
  thread: nativeHttpRoutes.thread,
  threadTranscript: nativeHttpRoutes.threadTranscript,
  projectRepositories: nativeHttpRoutes.projectRepositories,
  projectArtifact: nativeHttpRoutes.projectArtifact,
  draftInitialization: nativeHttpRoutes.draftInitialization,
  operations: nativeHttpRoutes.operations,
  abilities: nativeHttpRoutes.abilities,
  epics: nativeHttpRoutes.epics,
  epic: nativeHttpRoutes.epic,
  epicHistory: nativeHttpRoutes.epicHistory,
  epicGraph: nativeHttpRoutes.epicGraph,
  selectorSettings: nativeHttpRoutes.selectorSettings,
  sessionPlacement: nativeHttpRoutes.sessionPlacement,
  chatAbilities: nativeHttpRoutes.chatAbilities,
  chatProjects: nativeHttpRoutes.chatProjects,
  chatThreads: nativeHttpRoutes.chatThreads,
  chatThread: nativeHttpRoutes.chatThread,
  personalRunner: nativeHttpRoutes.personalRunner,
  chatHost: nativeHttpRoutes.chatHost,
  agentAccounts: nativeHttpRoutes.agentAccounts,
  agentAccountSettings: nativeHttpRoutes.agentAccountSettings,
  agentAccountPresses: nativeHttpRoutes.agentAccountPresses,
  agentAccountCredential: nativeHttpRoutes.agentAccountCredential,
  connectors: nativeHttpRoutes.connectors,
  connectorHistory: nativeHttpRoutes.connectorHistory,
  connector: nativeHttpRoutes.connector,
} as const;
