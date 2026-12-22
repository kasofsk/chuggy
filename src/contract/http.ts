import { z } from "zod";

import type { TicketPhase } from "./rosters.ts";

export function textCodePointsCount(text: string): number {
  return [...text].length;
}

const unpairedSurrogate = /\p{Cs}/u;

export function textWellFormed(text: string): boolean {
  return !unpairedSurrogate.test(text);
}

export type BoundedTextRefusal =
  | { readonly refused: "Empty" }
  | { readonly refused: "Unpaired" }
  | { readonly refused: "Nul" }
  | { readonly refused: "TooLong"; readonly chars: number };

export function boundedTextRefusal(
  value: string,
  charsMax: number,
): BoundedTextRefusal | undefined {
  if (value.length === 0) return { refused: "Empty" };
  if (!textWellFormed(value)) return { refused: "Unpaired" };
  if (value.includes("\u0000")) return { refused: "Nul" };
  const chars = textCodePointsCount(value);
  return chars > charsMax ? { refused: "TooLong", chars } : undefined;
}

export function isBoundedText(value: string, charsMax: number): boolean {
  return boundedTextRefusal(value, charsMax) === undefined;
}

export function jsonTextBytes(text: string): number {
  return textUtf8Bytes(JSON.stringify(text));
}

export function textUtf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const point = char.codePointAt(0) ?? 0;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }
  return bytes;
}

const jsonEscapedCharChars = 6;

export function jsonStringChars(chars: number): number {
  return chars * jsonEscapedCharChars + 2;
}

export const nativeHttpVersion = 1;
export const nativeHttpBasePath = "/api/v1";
export const nativeHttpMediaType = "application/vnd.chuggy.v1+json";
export const nativeHttpBodyBytesMax = 65_536;
export const nativeHttpHeaderBytesMax = 16_384;
export const nativeHttpCursorCharsMax = 2_048;
export const nativeHttpPathSegmentCharsMax = 256;

export const nativeHttpPageItemsMax = 100;
export const nativeHttpPageItemsDefault = 50;

export const ticketSearchCharsMax = 200;

export const inboxPhases: readonly TicketPhase[] = ["Escalated"];

export const ticketActiveFinishedHours = 24;

export const dispatchViewSchemaVersion = 1;

export const runCountMax = Number.MAX_SAFE_INTEGER;

export const runTurnSeriesMax = 1_000;

export const runToolUseIdCharsMax = 128;

export const runContextReadingsMax = 64;

export const runContextPageReadingsMax = 4;

export const runContextItemsMax = 256;

export const runContextNameCharsMax = 128;

export const runContextPathCharsMax = 512;

export const runTranscriptBatchBytesMax = nativeHttpBodyBytesMax;

export const runTranscriptBatchesMax = 4_096;

export const runTranscriptPageBatchesMax = 8;

export const outputPreviewBytesMax = 1_048_576;

export const runConfigurationBytesMax = 1_048_576;

export const sessionStoreBatchBytesMax = nativeHttpBodyBytesMax;

export const sessionStoreBatchesMax = 65_536;

export const sessionStoreBytesMax = 1_073_741_824;

export const sessionStoreStreamCharsMax = 256;

export const sessionStorePageBatchesMax = 8;

export const sessionTranscriptEntriesMax = 512;

export const sessionTranscriptHeldBatchesMax = 64;

export const sessionStoreStreamsAnswered = nativeHttpPageItemsMax + 1;

export const sessionTurnSeriesMax = 100_000;

export const sessionTurnBacklogMax = 256;

export const sessionTurnAttemptsMax = 3;

export const sessionTurnResultCharsMax = 65_536;

export const sessionTurnModelCharsMax = 256;

export const sessionTurnToolsMax = 80;

export const sessionTurnToolNameCharsMax = 128;

export const sessionTurnContextReadingsMax = 8;

export const sessionContextPageTurnsMax = 4;

export const sessionLiveMessageCharsMax = 128;

export const sessionLiveBlocksMax = 64;

export const sessionLiveBlockCharsMax = 65_536;

export const sessionLiveTextBytesMax = 2_048;

export const sessionLiveEventsMax = 16;

export const workerPlaneUploadBytesMax = 4_194_304;

export const imageMediaTypes = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
] as const;

export type ImageMediaType = (typeof imageMediaTypes)[number];

export const projectArtifactEncoding = "base64";

export const projectArtifactUploadBytesMax = 4_194_304;

export const projectImageMediaTypes = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const satisfies readonly ImageMediaType[];

export const projectIconBytesMax = 262_144;

export const projectBannerBytesMax = 2_097_152;

export const projectImageRoles = ["icon", "banner"] as const;
export type ProjectImageRole = (typeof projectImageRoles)[number];

export const projectImageBytesMax: Readonly<Record<ProjectImageRole, number>> =
  { icon: projectIconBytesMax, banner: projectBannerBytesMax };

export const workerErrorPath = ".chuggy/worker-error.txt";

export const runOutcomeLabelCharsMax = 64;

export const proposalMergeStateCharsMax = 64;

export const proposalQueueWordCharsMax = 64;

export const proposalForgeMessageCharsMax = 88;

export const proposalForgeFailureCharsMax = 12;

export const runModelCharsMax = 128;

export const selectorSettingsTextCharsMax = 65_536;

export const sessionEfforts = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export type SessionEffort = (typeof sessionEfforts)[number];

export const sessionModelUnflagged = /^[^-]/u;

export const sessionModelUnspaced = /^[^\s\p{Cc}\p{Cs}]*$/u;

export const sessionModelSchema = z
  .string()
  .min(1)
  .max(runModelCharsMax)
  .regex(sessionModelUnflagged)
  .regex(sessionModelUnspaced);

export const resultReportCharsMax = 8_192;

export const principalCharsMax = 256;

export const approvalFeedbackCharsMax =
  resultReportCharsMax -
  Math.max("Approved by ".length, "Rejected by ".length) -
  principalCharsMax -
  ": ".length;

const reportControlCharacter = /\p{Cc}/u;

export function isApprovalFeedback(value: string): boolean {
  return (
    isBoundedText(value, approvalFeedbackCharsMax) &&
    /\S/u.test(value) &&
    !reportControlCharacter.test(value)
  );
}

export const resultReportSchemaVersionMin = 3;

export const threadMessageCharsMax = 16_384;

export const threadMessageImagesMax = 4;

export const threadSeedingFixedCharsMax = 4_096;

export const threadSeedingCharsMax =
  selectorSettingsTextCharsMax * 2 + threadSeedingFixedCharsMax;

export const threadBacklogMax = 8;

export const threadsAnsweredMax = 64;

export const threadsOpenDefault = 10;

export const threadsOpenMax = threadsAnsweredMax;

export const threadOpenKeyCharsMax = 64;

export const threadOpenKeyPattern = /^[A-Za-z0-9_-]+$/u;

export const forgeInstallationsAnsweredMax = 64;

export const forgeAuthorizationAccountsAnsweredMax = 64;

export const forgeAuthorizationTextCharsMax = 2_048;

export const forgeAuthorizationVerifierCharsMin = 43;
export const forgeAuthorizationVerifierCharsMax = 128;

export const projectRepositoriesAnsweredMax = 200;

export const repositoryConfigurationImportRefusalsKeptMax = 5;

export const personalRunnerProjectsMax = 64;

export const personalRunnersMax = 16;

export const personalRunnerHeldAnsweredMax = 8;

export const personalRunnerWaitingCountedMax = 99;

export const ticketLandingsAnsweredMax = 8;

export const ticketLandingConflictBytesMax = 1_536;

export const queueFailedChecksMax = 5;

export const queueFailedCheckCharsMax = 36;

export const ticketLandingStacksAnsweredMax = 8;

export const ticketLandingStackDepthMax = 3;

export const ticketLandingRefCharsMax = 256;

export const landingQueueTicketsAnsweredMax = nativeHttpPageItemsMax;

export const landingQueueHolderSinceDigits = 6;

export const repositoryConfigurationIgnoredAnsweredMax = 10;

export const forgeRepositoriesAnsweredMax = 1_000;

export const threadTurnsAnsweredMax = 32;

export const threadTitleCharsMax = 80;

export const threadWakeFixedCharsMax = 2_048;

export const threadWakeCharsMax =
  jsonStringChars(selectorSettingsTextCharsMax) + threadWakeFixedCharsMax;

export const threadTurnRecordedCharsMax = Math.max(
  threadMessageCharsMax + threadSeedingCharsMax,
  threadWakeCharsMax,
);

export const sessionTurnInputCharsMax = threadTurnRecordedCharsMax;

export const agentSessionPromptCharsMax = 136_192;

export const threadWakesPerPassMax = 64;

export const nativeHttpRoutes = {
  contract: `${nativeHttpBasePath}/contract`,
  configurationSchema: `${nativeHttpBasePath}/configuration-schema`,
  installation: `${nativeHttpBasePath}/installation`,
  runnerReleases: `${nativeHttpBasePath}/runner-releases`,
  forgeApps: `${nativeHttpBasePath}/forge/github`,
  forgeAuthorizations: `${nativeHttpBasePath}/tenants/:tenant/forge-authorizations`,
  forgeInstallations: `${nativeHttpBasePath}/tenants/:tenant/forge-installations`,
  forgeInstallationRepositories: `${nativeHttpBasePath}/tenants/:tenant/forge-installations/:installationId/repositories`,
  forgeInstallationPermissions: `${nativeHttpBasePath}/tenants/:tenant/forge-installations/:installationId/permissions`,
  projects: `${nativeHttpBasePath}/projects`,
  project: `${nativeHttpBasePath}/tenants/:tenant/projects/:project`,
  projectDeletion: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/deletion`,
  tenantDeletion: `${nativeHttpBasePath}/tenants/:tenant/deletion`,
  tickets: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets`,
  ticket: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket`,
  ticketNativeActions: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/native-actions`,
  ticketNativeActionHistory: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/native-action-history`,
  ticketActionReach: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/action-reach`,
  ticketLandings: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/landings`,
  ticketTake: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/take`,
  ticketReturn: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/return`,
  ticketProposalMerge: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/tickets/:ticket/proposal-merge`,
  landingQueues: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/landing-queues`,
  nativeActions: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/native-actions`,
  inbox: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/inbox`,
  operationalStatus: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/operational-status`,
  selectorSettings: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/selector-settings`,
  selectorSettingsHistory: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/selector-settings/history`,
  executions: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions`,
  execution: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution`,
  outputContent: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution/artifacts/:ordinal`,
  projectArtifacts: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/artifacts`,
  projectArtifact: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/artifacts/:artifact`,
  runTurns: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/turns`,
  runContext: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/context`,
  runTranscript: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/transcript`,
  runConfiguration: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/configuration`,
  runError: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/executions/:execution/attempts/:attempt/error`,
  operations: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/operations`,
  operation: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/operations/:operation`,
  notifications: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/notifications`,
  events: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/events`,
  configurations: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/configurations`,
  configurationImports: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/configurations/imports`,
  configurationHead: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/configurations/imports/head`,
  configuration: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/configurations/:revision`,
  forgeCredentials: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/forge-credentials`,
  projectRepositories: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/repositories`,
  projectRepositoryLanding: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/repositories/landing`,
  projectRepositoryRetirement: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/repositories/retirement`,
  projectRepositoryConfigurations: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/repositories/configurations`,
  connectors: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/connectors`,
  connectorHistory: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/connectors/history`,
  connector: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/connectors/:name`,
  executionPlacement: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/execution-placement`,
  sessionPlacement: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/session-placement`,
  projectTheme: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/appearance/theme`,
  projectThemeOverride: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/appearance/override`,
  projectAppearance: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/appearance`,
  projectImages: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/appearance/images`,
  projectImage: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/appearance/images/:role`,
  hostedRuns: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/hosted-runs`,
  abilities: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/abilities`,
  accessTokens: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/access-tokens`,
  accessToken: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/access-tokens/:token`,
  personalRunnerRegistrationTokens: `${nativeHttpBasePath}/tenants/:tenant/personal-runner-registration-tokens`,
  personalRunnerRegistrations: `${nativeHttpBasePath}/personal-runner-registrations`,
  personalRunnerPermit: `${nativeHttpBasePath}/tenants/:tenant/personal-runner-permit`,
  personalRunner: `${nativeHttpBasePath}/tenants/:tenant/personal-runner`,
  personalRunnerProject: `${nativeHttpBasePath}/tenants/:tenant/personal-runner/projects/:project`,
  personalRunnerRunner: `${nativeHttpBasePath}/tenants/:tenant/personal-runner/runners/:runner`,
  personalRunnerMember: `${nativeHttpBasePath}/tenants/:tenant/personal-runners/:subject`,
  agentAccounts: `${nativeHttpBasePath}/agent-accounts`,
  agentAccountSettings: `${nativeHttpBasePath}/agent-accounts/:agent/settings`,
  agentAccountPresses: `${nativeHttpBasePath}/agent-accounts/:agent/presses`,
  agentAccountCredential: `${nativeHttpBasePath}/agent-accounts/:agent/credentials/:credential`,
  agentAccountCredentialOff: `${nativeHttpBasePath}/agent-accounts/:agent/credentials/:credential/off`,
  ownThemes: `${nativeHttpBasePath}/appearance/themes`,
  ownTheme: `${nativeHttpBasePath}/appearance/themes/:theme`,
  themeChoice: `${nativeHttpBasePath}/appearance/choice`,
  chatHostRegistrationTokens: `${nativeHttpBasePath}/tenants/:tenant/chat-host-registration-tokens`,
  chatHost: `${nativeHttpBasePath}/tenants/:tenant/chat-host`,
  chatAbilities: `${nativeHttpBasePath}/tenants/:tenant/chat/abilities`,
  chatProjects: `${nativeHttpBasePath}/tenants/:tenant/chat/projects`,
  chatThreads: `${nativeHttpBasePath}/tenants/:tenant/chat/threads`,
  chatThread: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session`,
  chatThreadTranscript: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/transcript`,
  chatThreadContext: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/context`,
  chatThreadMessages: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/messages`,
  chatThreadClose: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/close`,
  chatThreadRename: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/rename`,
  chatThreadHide: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/hide`,
  chatThreadLive: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/live`,
  chatThreadTurnStop: `${nativeHttpBasePath}/tenants/:tenant/chat/threads/:session/turns/:turn/stop`,
  actionApprovals: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/actions/:action/approvals/:commit`,
  actionReports: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/actions/:action/reports`,
  drafts: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/drafts`,
  draftInitialization: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/draft-initializations/:revision`,
  draft: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/drafts/:ticket`,
  dispatchView: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/dispatch-view`,
  epics: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/epics`,
  epic: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/epics/:epic`,
  epicHistory: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/epics/:epic/history`,
  epicGraph: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/epics/:epic/graph`,
  threads: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads`,
  threadLimit: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/thread-limits/:subject`,
  thread: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session`,
  threadTranscript: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/transcript`,
  threadContext: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/context`,
  threadMessages: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/messages`,
  threadClose: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/close`,
  threadRename: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/rename`,
  threadHide: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/hide`,
  threadLive: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/live`,
  threadTurnStop: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/turns/:turn/stop`,
  threadOfferReplies: `${nativeHttpBasePath}/tenants/:tenant/projects/:project/threads/:session/offer-replies`,
} as const;

export type NativeHttpRoute = keyof typeof nativeHttpRoutes;

export const identitySchema = z
  .string()
  .min(1)
  .max(nativeHttpPathSegmentCharsMax);

export const sessionIdentityCharsMax = 256;

export const sessionKindCharsMax = 16;

export const sessionCapabilitiesMax = 16;

export const repositoryIdentityCharsMax = 256;

function jsonObjectChars(
  members: readonly (readonly [string, number])[],
): number {
  return (
    2 +
    members.reduce((total, [key, value]) => total + key.length + 4 + value, 0) +
    Math.max(members.length - 1, 0) * 2
  );
}

export const projectChangeResourceCharsMax = Math.max(
  jsonObjectChars([
    ["session", jsonStringChars(sessionIdentityCharsMax)],
    ["kind", jsonStringChars(sessionKindCharsMax)],
    ["turn", jsonStringChars(sessionIdentityCharsMax)],
  ]),
  jsonObjectChars([
    ["session", jsonStringChars(sessionIdentityCharsMax)],
    ["kind", jsonStringChars(sessionKindCharsMax)],
    ["stream", jsonStringChars(sessionStoreStreamCharsMax)],
    ["batch", String(sessionStoreBatchesMax).length],
  ]),
);

export const notificationPageLimitMax = 100;

export const dispatchViewPageLimitMax = 100;

export const nativeHttpDraftDependenciesMax = 100;

export const nativeHttpDraftStagesMax = 100;

export const nativeHttpDraftEvaluatorsMax = 100;

export const configurationCanonicalCharsMax = 131_072;

export const configurationPromptTextCharsMax = 65_536;

export const artifactDigestChars = 64;

export const repositoryConfigurationNameCharsMax = 128;

function stringifiedObjectChars(
  members: readonly (readonly [string, number])[],
): number {
  return (
    2 +
    members.reduce((total, [key, value]) => total + key.length + 3 + value, 0) +
    Math.max(members.length - 1, 0)
  );
}

function stringifiedArrayChars(members: number, memberChars: number): number {
  return 2 + members * memberChars + Math.max(members - 1, 0);
}

const candidateCounterDigitsMax = 20;

const dispatchCandidateStageCharsMax = stringifiedObjectChars([
  ["key", candidateCounterDigitsMax],
  [
    "evaluators",
    stringifiedArrayChars(
      nativeHttpDraftEvaluatorsMax,
      stringifiedObjectChars([["key", candidateCounterDigitsMax]]),
    ),
  ],
]);

export const dispatchCandidateCharsMax = stringifiedObjectChars([
  ["ticket", candidateCounterDigitsMax],
  ["ticketVersion", candidateCounterDigitsMax],
  [
    "dependencies",
    stringifiedArrayChars(
      nativeHttpDraftDependenciesMax,
      candidateCounterDigitsMax,
    ),
  ],
  [
    "program",
    stringifiedArrayChars(
      nativeHttpDraftStagesMax,
      dispatchCandidateStageCharsMax,
    ),
  ],
  [
    "configurationVersion",
    stringifiedObjectChars([
      ["name", jsonStringChars(repositoryConfigurationNameCharsMax)],
      ["number", candidateCounterDigitsMax],
    ]),
  ],
  ["configurationRevision", jsonStringChars(nativeHttpPathSegmentCharsMax)],
  ["configurationDigest", jsonStringChars(artifactDigestChars)],
]);

export const changeResourceSchema = z
  .string()
  .min(1)
  .max(projectChangeResourceCharsMax);

export const countSchema = z.number().int().safe().nonnegative();

export const runUsageInstantSecsMax = 8_640_000_000_000;

export const runUsageInstantSchema = z
  .number()
  .int()
  .positive()
  .max(runUsageInstantSecsMax);
export const workerRunCredentialSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/u);

export const agentAccountCredentialsMax = 32;

export const workerRunCredentialDefaults = {
  Claude: "claude",
  Codex: "codex",
} as const;

export const ticketNumberSchema = z.number().int().safe().positive();
export const digestSchema = z.string().regex(/^[0-9a-f]{64}$/u);
export const instantSchema = z.string().min(1);
export const cursorSchema = z.string().min(1).max(nativeHttpCursorCharsMax);

export const partitionSchema = z.strictObject({
  tenant: identitySchema,
  project: identitySchema,
});

export type PartitionIdentity = z.infer<typeof partitionSchema>;

export interface HttpErrorEnvelope {
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
}

export const errorEnvelopeSchema = z.strictObject({
  error: z.strictObject({ code: identitySchema, message: z.string() }),
});

export function nativeHttpError(
  code: string,
  message: string,
): HttpErrorEnvelope {
  return { error: { code, message } };
}

export function partitionPath(partition: PartitionIdentity): string {
  const tenant = encodeURIComponent(partition.tenant);
  const project = encodeURIComponent(partition.project);
  if (
    textCodePointsCount(tenant) > nativeHttpPathSegmentCharsMax ||
    textCodePointsCount(project) > nativeHttpPathSegmentCharsMax
  )
    throw new RangeError("a partition segment is longer than the wire accepts");
  return `${nativeHttpBasePath}/tenants/${tenant}/projects/${project}`;
}
