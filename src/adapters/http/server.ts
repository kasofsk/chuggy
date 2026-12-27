import {
  record,
  fieldsOnly,
  textField,
  integerField,
} from "../../contract/fields.ts";
import type { z } from "zod";
import { nativeHttpEndpoints } from "../../contract/endpoints.ts";

import fastify, {
  errorCodes,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type RouteOptions,
} from "fastify";

import type { TicketId } from "../../domain/ids.ts";
import {
  asSessionId,
  asSessionStoreStream,
  asSessionTurnId,
  memberScopePartition,
  type SessionBearerIdentity,
  type SessionId,
} from "../../interpreter/agentSession.ts";
import type { MemberChat } from "../../interpreter/memberChat.ts";
import type { InstallationAuthorityRead } from "../../interpreter/installationAuthority.ts";
import { phaseTags, type Phase } from "../../domain/phase.ts";
import {
  allExecutionStandings,
  type ExecutionStanding,
} from "../../interpreter/executionScheduler.ts";
import type { ForgeInstallationId } from "../../interpreter/forgeInstallation.ts";
import {
  asPrincipal,
  type Principal,
  type ProjectReadQuery,
  type TicketNumberOrder,
} from "../../interpreter/nativeWeb.ts";
import {
  executionSelectionRefused,
  type ExecutionListQuery,
  type LatestExecutionListQuery,
} from "../../interpreter/operationsView.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
  type ProjectId,
  type TenantId,
} from "../../interpreter/projectStore.ts";
import type { NativeWeb } from "../../interpreter/nativeWeb.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import {
  asAttemptId,
  asExecutionId,
  type AttemptId,
  type ExecutionId,
} from "../../interpreter/schedulerIdentity.ts";
import {
  asConfigurationRevisionId,
  draftPageLimitDefault,
} from "../../interpreter/authoring.ts";
import type {
  ProjectStream,
  ProjectStreamHub,
} from "../../interpreter/projectStream.ts";
import type { SelectorProjectSettingsAdministration } from "../../interpreter/selectorProjectSettings.ts";
import type { ProjectInbox } from "../../interpreter/projectInbox.ts";
import type { ForgeCredentialMinting } from "../../interpreter/forgeCredentials.ts";
import type { RepositoryOnboarding } from "../../interpreter/repositoryOnboarding.ts";
import type {
  ThreadLiveConnection,
  ThreadLiveHub,
} from "../../interpreter/threadLive.ts";
import { projectStreamSocket, threadLiveSocket } from "./eventStream.ts";
import {
  configurationDocumentJsonSchema,
  configurationDocumentSchemaMediaType,
} from "../../contract/configurationDocument.ts";
import { nativeHttpContractDocument } from "../../contract/document.ts";
import type { AccountAgent } from "../../contract/rosters.ts";
import { epicWriteBodyBytesMax } from "../../contract/epics.ts";
import {
  imageMediaTypes,
  isBoundedText,
  nativeHttpBodyBytesMax,
  nativeHttpError,
  nativeHttpHeaderBytesMax,
  nativeHttpMediaType,
  nativeHttpPathSegmentCharsMax,
  nativeHttpRoutes,
  projectArtifactUploadBytesMax,
  projectImageRoles,
  ticketSearchCharsMax,
  workerRunCredentialSchema,
} from "../../contract/http.ts";
import {
  workerRunnerReleasesPinnedRoute,
  type WorkerRunnerReleasesPinned,
} from "../../contract/workerPool.ts";
import type { WorkerRunnerReleases } from "../../interpreter/workerRunnerRelease.ts";
import {
  asProjectArtifactId,
  type ProjectArtifactId,
} from "../../interpreter/finalizerPreparation.ts";
import {
  parseConfigurationCursor,
  parseDraftCursor,
  parseExecutionCursor,
  parseLatestExecutionCursor,
  parseInventoryCursor,
  parseNativeActionCursor,
  parseNativeActionHistoryCursor,
  parseTicketActivityCursor,
  parseTicketNumberCursor,
  parseForgeAuthorization,
  parseForgeCredentialRequest,
  parseForgeInstallationId,
  parseProjectCreation,
  parseProjectRepositoryBind,
  parseProjectRepositoryLanding,
  parseExecutionPlacement,
  parsePersonalRunnerProject,
  parseThreadLimit,
  parseAccountAgent,
  parseAgentAccountSettings,
  parseSessionPlacement,
  parseProjectRepositoryRetirement,
  parseProjectRepositoryConfigure,
  parseRepositoryConfigurationHead,
  parseRepositoryConfigurationImport,
  parseConfigurationSelection,
  parseDraftCreation,
  parseDraftRevision,
  parsePartition,
  parseSelectorProjectSettings,
  parseSubmission,
  parseThreadHide,
  parseThreadMessage,
  parseThreadOfferReply,
  parseChatThreadMessage,
  parseThreadOpen,
  parseThreadRename,
  parseEpicHistory,
  parseEpicList,
  parseEpicWrite,
  parsePersonalRunnerRedemption,
  parseRegistrationTokenRequest,
} from "./contract.ts";
import {
  cancellationResponse,
  repositoryConfigurationHeadResponse,
  repositoryConfigurationImportResponse,
  configurationResponse,
  configurationsResponse,
  dispatchViewResponse,
  draftCreationResponse,
  draftInitializationResponse,
  draftDeletionResponse,
  draftResponse,
  draftRevisionResponse,
  draftsResponse,
  failureResponse,
  forgeAppsResponse,
  forgeAuthorizationResponse,
  forgeCredentialResponse,
  forgeInstallationsResponse,
  forgeInstallationPermissionsResponse,
  forgeRepositoriesResponse,
  projectRepositoriesResponse,
  projectCreationResponse,
  projectRepositoryBindResponse,
  projectRepositoryConfigureResponse,
  projectRepositoryLandingResponse,
  connectorsResponse,
  connectorHistoryResponse,
  connectorWrittenResponse,
  connectorRemovedResponse,
  projectRepositoryRetirementResponse,
  inventoryResponse,
  nativeActionsResponse,
  notificationsResponse,
  operationResponse,
  projectResponse,
  projectEntryResponse,
  ticketNativeActionsResponse,
  ticketNativeActionHistoryResponse,
  ticketResponse,
  executionResponse,
  executionsResponse,
  latestExecutionsResponse,
  operationalStatusResponse,
  inboxResponse,
  hostedRunsResponse,
  projectAbilitiesResponse,
  sessionTranscriptResponse,
  selectorProjectSettingsResponse,
  selectorProjectSettingsWriteResponse,
  selectorSettingsHistoryResponse,
  outputContentResponse,
  projectArtifactReadResponse,
  projectArtifactTooLargeResponse,
  projectArtifactUploadResponse,
  runConfigurationResponse,
  runErrorResponse,
  runTranscriptResponse,
  runContextResponse,
  sessionContextResponse,
  runTurnsResponse,
  submissionResponse,
  closeThreadResponse,
  hideThreadResponse,
  renameThreadResponse,
  epicReadResponse,
  epicWriteResponse,
  openThreadResponse,
  chatAbilitiesResponse,
  chatProjectsResponse,
  chatThreadsResponse,
  chatThreadMessageResponse,
  openChatThreadResponse,
  threadMessageResponse,
  threadResponse,
  threadTurnStopResponse,
  threadsResponse,
  type NativeHttpResponse,
  authorityRetryAfterSeconds,
  personalRunnerAllowedResponse,
  agentAccountPressedResponse,
  agentAccountRetiredResponse,
  agentAccountTurnedOffResponse,
  agentAccountTurnedOnResponse,
  agentAccountsResponse,
  agentAccountWrittenResponse,
  ownedThemeCreatedResponse,
  ownedThemeDeletedResponse,
  ownedThemeResponse,
  ownedThemesResponse,
  ownedThemeWrittenResponse,
  themeChoiceResponse,
  themeChosenResponse,
  projectAppearanceBody,
  projectThemeBody,
  projectThemeOverrideBody,
  projectThemeOverrideChosenResponse,
  projectThemeWrittenResponse,
  projectImageNamedResponse,
  projectImagesBody,
  personalRunnerDeregisteredResponse,
  unrunDeletedResponse,
  unrunDeletionStandingResponse,
  ticketTakeResponse,
  ticketProposalMergeResponse,
  accessTokenDeletedResponse,
  accessTokenMintedResponse,
  accessTokensResponse,
  personalRunnerDisallowedResponse,
  personalRunnerPermitResponse,
  personalRunnerRedemptionResponse,
  personalRunnerResponse,
  personalRunnerTokenResponse,
  chatHostDeregisteredResponse,
  chatHostResponse,
  executionPlacementBody,
  threadLimitBody,
  placementReadResponse,
  placementWriteResponse,
  sessionPlacementBody,
  sessionPlacementWriteResponse,
  notFound,
  sessionBearerRefusedResponse,
  agreementRequiredResponse,
  accessTokenReadOnlyResponse,
  accessTokenRefusedResponse,
  actionApprovalsResponse,
  actionReportResponse,
  ticketActionReachResponse,
  ticketLandingsResponse,
  landingQueuesResponse,
} from "./outcomes.ts";
import type { ActionApprovals } from "../../interpreter/actionApprovals.ts";
import type { ActionReports } from "../../interpreter/actionReport.ts";
import type { TicketActionReaches } from "../../interpreter/ticketActionReach.ts";
import type { TicketLandingReads } from "../../interpreter/ticketLandings.ts";
import type { LandingQueueReads } from "../../interpreter/landingQueues.ts";
import type { PersonalRunnerService } from "../../interpreter/personalRunnerRegistration.ts";
import type { AgentAccountService } from "../../interpreter/agentAccount.ts";
import type { AppearanceService } from "../../interpreter/appearance.ts";
import type { ProjectAppearanceService } from "../../interpreter/projectAppearance.ts";
import type {
  ProjectAppearanceServices,
  ProjectImageService,
} from "../../interpreter/projectImages.ts";
import {
  themeNumberSchema,
  type ThemeDocument,
} from "../../contract/appearance.ts";
import type { ExecutionPlacementAdministration } from "../../interpreter/executionPlacement.ts";
import type { PlacementAdministration } from "../../interpreter/placementRoute.ts";
import type { TicketTakes } from "../../interpreter/ticketTake.ts";
import type { TicketProposalMerges } from "../../interpreter/ticketProposalMerge.ts";
import type {
  AccessTokenBearerIdentity,
  AccessTokenService,
} from "../../interpreter/accessToken.ts";
import { accessTokenExpiresHeader } from "../../contract/accessToken.ts";
import {
  connectorNameSchema,
  connectorSchema,
} from "../../contract/connectors.ts";
import type { ProjectConnectorAdministration } from "../../interpreter/projectConnectors.ts";
import type { ThreadLimitAdministration } from "../../interpreter/threadLimit.ts";
import type { SessionPlacementAdministration } from "../../interpreter/sessionPlacement.ts";
import type { ProjectCreation } from "../../interpreter/projectCreation.ts";
import type {
  ProjectDeletion,
  TenantDeletion,
} from "../../interpreter/unrunDeletion.ts";
import {
  sessionBearerAdmission,
  type SessionBearerConfinement,
} from "./sessionBearerScope.ts";
import { accessTokenAdmission } from "./accessTokenScope.ts";
import {
  agreementStandingAgreed,
  type AgreementStandings,
} from "../../interpreter/agreementStanding.ts";

export type AuthenticatedViaToken = Pick<
  AccessTokenBearerIdentity,
  "token" | "name" | "access" | "partition" | "expiresAt"
>;

export interface AuthenticatedBearer {
  readonly principal: Principal;
  readonly expiresAtMs?: number | undefined;
  readonly viaSession?: Pick<
    SessionBearerIdentity,
    "partition" | "session" | "scope" | "capabilities"
  >;
  readonly viaToken?: AuthenticatedViaToken;
  readonly viaFormerAudience?: true;
}

export type BearerAuthentication =
  | { readonly authenticated: "Bearer"; readonly bearer: AuthenticatedBearer }
  | { readonly authenticated: "InvalidToken" }
  | { readonly authenticated: "AuthorityUnavailable" };

export interface PrincipalAuthentication {
  authenticateBearer(token: string): Promise<BearerAuthentication>;
}

export interface NativeHttpReadiness {
  ready(): Promise<boolean>;
}

export interface NativeHttpLimits {
  readonly concurrentRequestsMax: number;
  readonly requestTimeoutMs: number;
  readonly projectArtifactUploadBytesMax: number;
}

export const nativeHttpLimitsDefault: NativeHttpLimits = {
  concurrentRequestsMax: 64,
  requestTimeoutMs: 15_000,
  projectArtifactUploadBytesMax,
};

type InitialNativeWeb = Pick<
  NativeWeb,
  | "cancel"
  | "configuration"
  | "configurations"
  | "importRepositoryConfigurations"
  | "repositoryConfigurationHead"
  | "createDraft"
  | "initializeDraft"
  | "deleteDraft"
  | "dispatchView"
  | "draft"
  | "drafts"
  | "notifications"
  | "operation"
  | "project"
  | "projectInventory"
  | "reviseDraft"
  | "submit"
  | "ticket"
  | "ticketNativeActions"
  | "ticketNativeActionHistory"
  | "nativeActions"
  | "execution"
  | "executions"
  | "latestExecutions"
  | "operationalStatus"
  | "hostedRuns"
  | "abilities"
  | "outputContent"
  | "mayUploadProjectArtifact"
  | "uploadProjectArtifact"
  | "projectArtifact"
  | "runTurns"
  | "runContext"
  | "runTranscript"
  | "runConfiguration"
  | "runError"
  | "epics"
  | "epic"
  | "epicHistory"
  | "epicGraph"
  | "writeEpic"
  | "threads"
  | "thread"
  | "threadTranscript"
  | "threadContext"
  | "openThread"
  | "sendThreadMessage"
  | "replyThreadOffer"
  | "stopThreadTurn"
  | "closeThread"
  | "renameThread"
  | "hideThread"
>;

export function nativeHttpSend(
  reply: FastifyReply,
  result: NativeHttpResponse,
): void {
  for (const [name, value] of Object.entries(result.headers)) {
    void reply.header(name, value);
  }
  void reply.code(result.status).send(result.body);
}

function serverBusy(reply: FastifyReply): FastifyReply {
  return reply
    .code(503)
    .header("retry-after", "1")
    .type(nativeHttpMediaType)
    .send(nativeHttpError("ServerBusy", "The server is at capacity."));
}

function bearer(authorization: string | undefined): string | undefined {
  if (authorization === undefined) return undefined;
  const matched = /^Bearer ([^ ]+)$/iu.exec(authorization);
  return matched?.[1];
}

function requireVersionedJson(
  request: FastifyRequest,
  reply: FastifyReply,
  done: (failure?: Error) => void,
): void {
  if (
    request.headers["content-type"]?.split(";", 1)[0] === nativeHttpMediaType
  ) {
    done();
    return;
  }
  void reply
    .code(415)
    .type(nativeHttpMediaType)
    .send(
      nativeHttpError(
        "UnsupportedMediaType",
        "The request media type is unsupported.",
      ),
    );
}

function principalOf(request: FastifyRequest): Principal {
  const principal = request.principal;
  if (principal === undefined)
    throw new Error("authenticated route has no principal");
  return principal;
}

declare module "fastify" {
  interface FastifyContextConfig {
    public?: boolean;
    streaming?: boolean;
    uncapped?: boolean;
    slotBeforeBody?: boolean;
  }

  interface FastifyRequest {
    principal?: Principal;
    bearerExpiresAtMs?: number;
    viaSession?: SessionId;
    viaToken?: AuthenticatedViaToken;
  }
}

async function unauthenticated(
  reply: FastifyReply,
  invalidToken: boolean,
): Promise<void> {
  void reply.header(
    "www-authenticate",
    invalidToken ? 'Bearer error="invalid_token"' : "Bearer",
  );
  await reply
    .code(401)
    .type(nativeHttpMediaType)
    .send(nativeHttpError("Unauthenticated", "Authentication is required."));
}

async function authorityUnavailable(reply: FastifyReply): Promise<void> {
  await reply
    .code(503)
    .header("retry-after", String(authorityRetryAfterSeconds))
    .type(nativeHttpMediaType)
    .send(
      nativeHttpError(
        "AuthorityUnavailable",
        "The token could not be verified.",
      ),
    );
}

export async function nativeHttpBearerAuthenticated(
  authentication: PrincipalAuthentication,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthenticatedBearer | undefined> {
  const token = bearer(request.headers.authorization);
  if (token === undefined) {
    await unauthenticated(reply, false);
    return undefined;
  }
  const decided = await authentication
    .authenticateBearer(token)
    .catch(() => ({ authenticated: "AuthorityUnavailable" }) as const);
  if (decided.authenticated === "AuthorityUnavailable") {
    await authorityUnavailable(reply);
    return undefined;
  }
  if (decided.authenticated === "InvalidToken") {
    await unauthenticated(reply, true);
    return undefined;
  }
  return decided.bearer;
}

function registerAuthentication(
  app: FastifyInstance,
  authentication: PrincipalAuthentication,
  chat?: MemberChat,
  agreements?: AgreementStandings,
): void {
  app.decorateRequest("principal");
  app.decorateRequest("bearerExpiresAtMs");
  app.decorateRequest("viaSession");
  app.decorateRequest("viaToken");
  app.addHook("onRequest", async (request, reply) => {
    if (request.routeOptions.config.public === true) return;
    const authenticated = await nativeHttpBearerAuthenticated(
      authentication,
      request,
      reply,
    );
    if (authenticated === undefined) return reply;
    const session = authenticated.viaSession;
    if (
      session !== undefined &&
      !(await registerAuthenticationSession(request, reply, chat, {
        ...session,
        principal: authenticated.principal,
      }))
    )
      return reply;
    const token = authenticated.viaToken;
    if (
      token !== undefined &&
      !registerAuthenticationToken(request, reply, token)
    )
      return reply;
    if (
      session === undefined &&
      token === undefined &&
      agreements !== undefined &&
      !(await registerAuthenticationAgreement(
        reply,
        agreements,
        authenticated.principal,
      ))
    )
      return reply;
    request.principal = authenticated.principal;
    if (authenticated.expiresAtMs !== undefined)
      request.bearerExpiresAtMs = authenticated.expiresAtMs;
    if (session !== undefined) request.viaSession = session.session;
    if (token !== undefined) request.viaToken = token;
  });
}

async function registerAuthenticationAgreement(
  reply: FastifyReply,
  agreements: AgreementStandings,
  principal: Principal,
): Promise<boolean> {
  if (agreementStandingAgreed(await agreements.standing(principal)))
    return true;
  nativeHttpSend(reply, agreementRequiredResponse());
  return false;
}

function registerAuthenticationToken(
  request: FastifyRequest,
  reply: FastifyReply,
  token: AuthenticatedViaToken,
): boolean {
  void reply.header(accessTokenExpiresHeader, token.expiresAt);
  const admission = accessTokenAdmission(
    token,
    request.method,
    request.routeOptions.url,
    request.params,
  );
  switch (admission) {
    case "Admitted":
      return true;
    case "OtherPartition":
      nativeHttpSend(reply, notFound());
      return false;
    case "ReadOnly":
      nativeHttpSend(reply, accessTokenReadOnlyResponse());
      return false;
    case "Refused":
      nativeHttpSend(reply, accessTokenRefusedResponse());
      return false;
  }
}

async function registerAuthenticationSession(
  request: FastifyRequest,
  reply: FastifyReply,
  chat: MemberChat | undefined,
  session: SessionBearerConfinement,
): Promise<boolean> {
  const admission = sessionBearerAdmission(
    session,
    request.method,
    request.routeOptions.url,
    request.params,
  );
  switch (admission) {
    case "Admitted":
      if (
        session.scope === "Project" ||
        (chat !== undefined &&
          (await chat.opens(session.principal, session.partition.tenant)))
      )
        return true;
      nativeHttpSend(reply, notFound());
      return false;
    case "OtherPartition":
    case "Unheld":
      nativeHttpSend(reply, notFound());
      return false;
    case "Refused":
      nativeHttpSend(reply, sessionBearerRefusedResponse());
      return false;
  }
}

function registerCapacity(app: FastifyInstance, requestsMax: number): void {
  let active = 0;
  const capacityAdmission = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply | undefined> => {
    if (request.socket.destroyed) return reply.hijack();
    if (active >= requestsMax) {
      await serverBusy(reply);
      return reply;
    }
    active += 1;
    reply.raw.once("close", () => {
      active -= 1;
    });
    return undefined;
  };
  app.addHook("onRequest", async (request, reply) => {
    if (request.routeOptions.config.slotBeforeBody !== true) return undefined;
    return capacityAdmission(request, reply);
  });
  app.addHook("preValidation", async (request, reply) => {
    const config = request.routeOptions.config;
    if (
      config.streaming === true ||
      config.uncapped === true ||
      config.slotBeforeBody === true
    )
      return undefined;
    return capacityAdmission(request, reply);
  });
}

function registerHealth(
  app: FastifyInstance,
  readiness: NativeHttpReadiness,
): void {
  const config = { public: true, uncapped: true };
  app.get("/health/live", { config }, (_request, reply) => {
    void reply.code(200).send({ status: "live" });
  });
  app.get("/health/ready", { config }, async (_request, reply) => {
    const ready = await readiness.ready().catch(() => false);
    void reply
      .code(ready ? 200 : 503)
      .send({ status: ready ? "ready" : "unready" });
  });
}

function registerContract(app: FastifyInstance): void {
  app.get(
    "/api/v1/contract",
    { config: { public: true } },
    (_request, reply) => {
      void reply
        .header("cache-control", "no-cache")
        .type(nativeHttpMediaType)
        .send(nativeHttpContractDocument());
    },
  );
  app.get(
    "/api/v1/configuration-schema",
    { config: { public: true } },
    (_request, reply) => {
      void reply
        .header("cache-control", "no-cache")
        .type(configurationDocumentSchemaMediaType)
        .send(configurationDocumentJsonSchema());
    },
  );
}

function registerRunnerReleases(
  app: FastifyInstance,
  releases: WorkerRunnerReleases,
): void {
  const answer: WorkerRunnerReleasesPinned = {
    releases: [...releases.values()],
  };
  app.get(
    workerRunnerReleasesPinnedRoute,
    { config: { public: true } },
    (_request, reply) => {
      void reply.type(nativeHttpMediaType).send(answer);
    },
  );
}

function registerPublic(
  app: FastifyInstance,
  readiness: NativeHttpReadiness,
  authority: InstallationAuthorityRead,
  runnerReleases: WorkerRunnerReleases | undefined,
): void {
  registerHealth(app, readiness);
  registerContract(app);
  registerInstallation(app, authority);
  if (runnerReleases !== undefined) registerRunnerReleases(app, runnerReleases);
}

function registerInstallation(
  app: FastifyInstance,
  authority: InstallationAuthorityRead,
): void {
  app.get(
    "/api/v1/installation",
    { config: { public: true } },
    async (_request, reply) => {
      void reply
        .type(nativeHttpMediaType)
        .send({ installation: await authority.installationAuthority() });
    },
  );
}

function registerInventory(app: FastifyInstance, web: InitialNativeWeb): void {
  app.get("/api/v1/projects", async (request, reply) => {
    const query = fieldsOnly(request.query, ["cursor", "limit"]);
    const cursor = query["cursor"];
    const after =
      cursor === undefined
        ? undefined
        : parseInventoryCursor(textField(query, "cursor"));
    const page = await web.projectInventory(
      principalOf(request),
      after,
      integerField(query, "limit", 50),
    );
    nativeHttpSend(reply, inventoryResponse(page));
  });
}

function registerProjectCreation(
  app: FastifyInstance,
  creation: ProjectCreation,
): void {
  app.post(
    "/api/v1/projects",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const key = request.headers["idempotency-key"];
      if (typeof key !== "string")
        throw new TypeError("idempotency key is absent");
      nativeHttpSend(
        reply,
        projectCreationResponse(
          await creation.create(
            principalOf(request),
            parseProjectCreation(request.body, key),
          ),
        ),
      );
    },
  );
}

function partitionOf(
  request: FastifyRequest,
): ReturnType<typeof parsePartition> {
  const params = record(request.params);
  return parsePartition(
    textField(params, "tenant"),
    textField(params, "project"),
  );
}

function projectReadQueryOf(
  value: unknown,
  partition: Partition,
): ProjectReadQuery {
  const query = fieldsOnly(value, [
    "active",
    "after",
    "creator",
    "cursor",
    "epic",
    "limit",
    "minimumSequence",
    "order",
    "owner",
    "phase",
    "q",
  ]);
  const after = query["after"];
  const order = query["order"];
  if (
    order !== undefined &&
    order !== "RecentActivity" &&
    order !== "Newest" &&
    order !== "Oldest"
  )
    throw new TypeError("order is invalid");
  if (query["cursor"] !== undefined && order === undefined)
    throw new TypeError("cursor requires an order");
  if (after !== undefined && order !== undefined)
    throw new TypeError("after orders identity alone");
  return {
    ...(after === undefined ? {} : { after: asTicketIdField(query, "after") }),
    limit: integerField(query, "limit", 50),
    ...(order === undefined ? {} : { order }),
    ...(query["cursor"] === undefined || order === undefined
      ? {}
      : projectReadCursor(textField(query, "cursor"), order, partition)),
    ...(query["minimumSequence"] === undefined
      ? {}
      : { minimumSequence: integerField(query, "minimumSequence") }),
    ...phaseFilter(query["phase"]),
    ...(query["q"] === undefined ? {} : { search: searchField(query, "q") }),
    ...(query["epic"] === undefined
      ? {}
      : { epic: integerField(query, "epic") }),
    ...(query["creator"] === undefined
      ? {}
      : { creator: asPrincipal(textField(query, "creator")) }),
    ...(query["owner"] === undefined
      ? {}
      : { owner: asPrincipal(textField(query, "owner")) }),
    ...(query["active"] !== undefined && activeField(query["active"])
      ? { active: true }
      : {}),
  };
}

function projectReadCursor(
  cursor: string,
  order: "RecentActivity" | TicketNumberOrder,
  partition: Partition,
): Pick<ProjectReadQuery, "recentActivityAfter" | "numberAfter"> {
  if (order === "RecentActivity")
    return {
      recentActivityAfter: parseTicketActivityCursor(cursor, partition),
    };
  const numberAfter = parseTicketNumberCursor(cursor, partition);
  if (numberAfter.order !== order)
    throw new RangeError("cursor belongs to another order");
  return { numberAfter };
}

function searchField(
  fields: Readonly<Record<string, unknown>>,
  name: string,
): string {
  const search = textField(fields, name).trim();
  if (!isBoundedText(search, ticketSearchCharsMax))
    throw new RangeError(
      `${name} must be from 1 to ${String(ticketSearchCharsMax)} characters`,
    );
  return search;
}

function activeField(value: unknown): boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  throw new TypeError("active is not true or false");
}

function registerProject(app: FastifyInstance, web: InitialNativeWeb): void {
  const root = "/api/v1/tenants/:tenant/projects/:project";
  const projectRead = async (request: FastifyRequest, reply: FastifyReply) => {
    const partition = partitionOf(request);
    const result = await web.project(
      principalOf(request),
      partition,
      projectReadQueryOf(request.query, partition),
    );
    nativeHttpSend(reply, projectResponse(result));
  };
  app.get(root, projectRead);
  app.get(`${root}/tickets`, projectRead);
  app.get(`${root}/tickets/:ticket`, async (request, reply) => {
    const params = record(request.params);
    const resource = await web.ticket(
      principalOf(request),
      partitionOf(request),
      asTicketIdField(params, "ticket"),
    );
    nativeHttpSend(reply, ticketResponse(resource));
  });
  registerNativeActions(app, web, root);
  registerOperationalRoutes(app, web, root);
  registerRunEvidenceRoutes(app, web);
}

function registerHostedRuns(app: FastifyInstance, web: InitialNativeWeb): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.hostedRuns,
    (_request, principal, partition) => web.hostedRuns(principal, partition),
    hostedRunsResponse,
  );
}

function registerProjectAbilities(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.abilities,
    (request, principal, partition) =>
      web.abilities(principal, partition, request.viaToken?.access),
    projectAbilitiesResponse,
  );
}

function registerInbox(app: FastifyInstance, inbox: ProjectInbox): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.inbox,
    (request, principal, partition) => {
      const query = nativeHttpEndpoints.inbox.query.parse(request.query);
      return inbox.read(
        principal,
        partition,
        {
          ...(query.cursor === undefined
            ? {}
            : { after: parseTicketActivityCursor(query.cursor, partition) }),
          limit: query.limit,
        },
        request.viaSession,
        request.viaToken,
      );
    },
    inboxResponse,
  );
}

function registerRunEvidenceSeries(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.runTurns,
    (request, principal, partition) => {
      const params = record(request.params);
      const query = nativeHttpEndpoints.runTurns.query.parse(request.query);
      return web.runTurns(
        principal,
        partition,
        asExecutionId(textField(params, "execution")),
        asAttemptId(textField(params, "attempt")),
        {
          ...(query.after === undefined ? {} : { after: query.after }),
          limit: query.limit,
        },
      );
    },
    runTurnsResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.runContext,
    (request, principal, partition) => {
      const query = nativeHttpEndpoints.runContext.query.parse(request.query);
      return web.runContext(
        principal,
        partition,
        ...registerRunEvidenceAttempt(request),
        {
          ...(query.after === undefined ? {} : { after: query.after }),
          limit: query.limit,
        },
      );
    },
    runContextResponse,
  );
}

function registerRunEvidenceRoutes(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerRunEvidenceSeries(app, web);
  registerEndpoint(
    app,
    nativeHttpEndpoints.runTranscript,
    (request, principal, partition) => {
      const params = record(request.params);
      const query = nativeHttpEndpoints.runTranscript.query.parse(
        request.query,
      );
      return web.runTranscript(
        principal,
        partition,
        asExecutionId(textField(params, "execution")),
        asAttemptId(textField(params, "attempt")),
        query.after,
      );
    },
    runTranscriptResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.runConfiguration,
    (request, principal, partition) =>
      web.runConfiguration(
        principal,
        partition,
        ...registerRunEvidenceAttempt(request),
      ),
    runConfigurationResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.runError,
    (request, principal, partition) =>
      web.runError(
        principal,
        partition,
        ...registerRunEvidenceAttempt(request),
      ),
    runErrorResponse,
  );
}

function registerRunEvidenceAttempt(
  request: FastifyRequest,
): [ExecutionId, AttemptId] {
  const params = record(request.params);
  return [
    asExecutionId(textField(params, "execution")),
    asAttemptId(textField(params, "attempt")),
  ];
}

function registerNativeActions(
  app: FastifyInstance,
  web: InitialNativeWeb,
  root: string,
): void {
  app.get(`${root}/tickets/:ticket/native-actions`, async (request, reply) => {
    const params = record(request.params);
    const actions = await web.ticketNativeActions(
      principalOf(request),
      partitionOf(request),
      asTicketIdField(params, "ticket"),
      request.viaSession,
      request.viaToken,
    );
    nativeHttpSend(reply, ticketNativeActionsResponse(actions));
  });
  registerNativeActionHistory(app, web);
  app.get(`${root}/native-actions`, async (request, reply) => {
    const query = fieldsOnly(request.query, ["cursor", "limit"]);
    const partition = partitionOf(request);
    const result = await web.nativeActions(
      principalOf(request),
      partition,
      {
        ...(query["cursor"] === undefined
          ? {}
          : {
              after: parseNativeActionCursor(
                textField(query, "cursor"),
                partition,
              ),
            }),
        limit: integerField(query, "limit", 50),
      },
      request.viaSession,
      request.viaToken,
    );
    nativeHttpSend(reply, nativeActionsResponse(partition, result));
  });
}

function registerNativeActionHistory(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.ticketNativeActionHistory,
    async (request, principal, partition) => {
      const ticket = asTicketIdField(record(request.params), "ticket");
      const query = nativeHttpEndpoints.ticketNativeActionHistory.query.parse(
        request.query,
      );
      const after =
        query.cursor === undefined
          ? undefined
          : parseNativeActionHistoryCursor(query.cursor, partition);
      if (after !== undefined && after.ticket !== ticket)
        throw new RangeError(
          "native action history cursor belongs to another ticket",
        );
      return {
        ticket,
        page: await web.ticketNativeActionHistory(
          principal,
          partition,
          ticket,
          {
            ...(after === undefined
              ? {}
              : {
                  after: {
                    authorizingSequence: after.authorizingSequence,
                    action: after.action,
                  },
                }),
            limit: query.limit,
          },
        ),
      };
    },
    ({ ticket, page }, partition) =>
      ticketNativeActionHistoryResponse(partition, ticket, page),
  );
}

function registerOperationalRoutes(
  app: FastifyInstance,
  web: InitialNativeWeb,
  root: string,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.operationalStatus,
    (_request, principal, partition) =>
      web.operationalStatus(principal, partition),
    operationalStatusResponse,
  );
  app.get(`${root}/executions`, async (request, reply) => {
    const partition = partitionOf(request);
    const latest = record(request.query)["latest"];
    nativeHttpSend(
      reply,
      latest !== undefined && booleanQueryField("latest", latest)
        ? latestExecutionsResponse(
            partition,
            await web.latestExecutions(
              principalOf(request),
              partition,
              latestExecutionListQuery(request.query, partition),
            ),
          )
        : executionsResponse(
            partition,
            await web.executions(
              principalOf(request),
              partition,
              executionListQuery(request.query, partition),
            ),
          ),
    );
  });
  registerEndpoint(
    app,
    nativeHttpEndpoints.execution,
    (request, principal, partition) =>
      web.execution(
        principal,
        partition,
        asExecutionId(textField(record(request.params), "execution")),
      ),
    executionResponse,
  );
  app.get(
    `${root}/executions/:execution/artifacts/:ordinal`,
    async (request, reply) => {
      const params = record(request.params);
      nativeHttpSend(
        reply,
        outputContentResponse(
          await web.outputContent(
            principalOf(request),
            partitionOf(request),
            asExecutionId(textField(params, "execution")),
            integerField(params, "ordinal"),
          ),
        ),
      );
    },
  );
}

function registerProjectArtifactUpload(
  scope: FastifyInstance,
  web: InitialNativeWeb,
): void {
  scope.post(
    nativeHttpRoutes.projectArtifacts,
    {
      config: { slotBeforeBody: true },
      onRequest: async (request, reply) => {
        const allowed = await web.mayUploadProjectArtifact(
          principalOf(request),
          partitionOf(request),
        );
        if (allowed) return undefined;
        nativeHttpSend(
          reply,
          projectArtifactUploadResponse({ result: "NotFound" }),
        );
        return reply;
      },
    },
    async (request, reply) => {
      const mediaType = request.headers["content-type"]?.split(";", 1)[0];
      nativeHttpSend(
        reply,
        projectArtifactUploadResponse(
          await web.uploadProjectArtifact(
            principalOf(request),
            partitionOf(request),
            mediaType ?? "",
            Buffer.isBuffer(request.body) ? request.body : new Uint8Array(),
          ),
        ),
      );
    },
  );
}

function registerProjectArtifacts(
  app: FastifyInstance,
  web: InitialNativeWeb,
  uploadBytesMax: number,
): void {
  app.get(nativeHttpRoutes.projectArtifact, async (request, reply) => {
    const params = record(request.params);
    nativeHttpSend(
      reply,
      projectArtifactReadResponse(
        await web.projectArtifact(
          principalOf(request),
          partitionOf(request),
          asProjectArtifactId(textField(params, "artifact")),
        ),
      ),
    );
  });
  void app.register((scope, _options, registered) => {
    for (const mediaType of imageMediaTypes) {
      scope.addContentTypeParser(
        mediaType,
        { parseAs: "buffer", bodyLimit: uploadBytesMax },
        (_request, body, done) => {
          done(null, body);
        },
      );
    }
    scope.setErrorHandler((failure, _request, reply) => {
      if ((failure as { statusCode?: unknown }).statusCode === 413) {
        nativeHttpSend(reply, projectArtifactTooLargeResponse(uploadBytesMax));
        return;
      }
      nativeHttpSend(reply, failureResponse(failure));
    });
    registerProjectArtifactUpload(scope, web);
    registered();
  });
}

function registerSelectorSettings(
  app: FastifyInstance,
  settings: SelectorProjectSettingsAdministration,
): void {
  const root = "/api/v1/tenants/:tenant/projects/:project/selector-settings";
  app.get(root, async (request, reply) => {
    nativeHttpSend(
      reply,
      selectorProjectSettingsResponse(
        await settings.read(principalOf(request), partitionOf(request)),
      ),
    );
  });
  app.put(
    root,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const written = parseSelectorProjectSettings(request.body);
      nativeHttpSend(
        reply,
        selectorProjectSettingsWriteResponse(
          await settings.write(
            principalOf(request),
            partitionOf(request),
            written.expectedRevision,
            written.overrides,
          ),
        ),
      );
    },
  );
  app.get(`${root}/history`, async (request, reply) => {
    const query = fieldsOnly(request.query, ["before", "limit"]);
    nativeHttpSend(
      reply,
      selectorSettingsHistoryResponse(
        await settings.history(
          principalOf(request),
          partitionOf(request),
          query["before"] === undefined
            ? undefined
            : integerField(query, "before"),
          integerField(query, "limit", 50),
        ),
      ),
    );
  });
}

function registerForgeCredentials(
  app: FastifyInstance,
  minting: ForgeCredentialMinting,
): void {
  app.post(
    "/api/v1/tenants/:tenant/projects/:project/forge-credentials",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        forgeCredentialResponse(
          await minting.mint(
            principalOf(request),
            partitionOf(request),
            parseForgeCredentialRequest(request.body),
          ),
        ),
      );
    },
  );
}

function personalRunnerProjectOf(request: FastifyRequest): ProjectId {
  return asProjectId(textField(record(request.params), "project"));
}

function registerPersonalRunnerRemovals(
  app: FastifyInstance,
  runners: PersonalRunnerService,
): void {
  app.delete(nativeHttpRoutes.personalRunner, async (request, reply) => {
    nativeHttpSend(
      reply,
      personalRunnerDeregisteredResponse(
        await runners.deregister(principalOf(request), tenantOf(request)),
      ),
    );
  });
  app.delete(nativeHttpRoutes.personalRunnerRunner, async (request, reply) => {
    nativeHttpSend(
      reply,
      personalRunnerDeregisteredResponse(
        await runners.deregisterRunner(
          principalOf(request),
          tenantOf(request),
          textField(record(request.params), "runner"),
        ),
      ),
    );
  });
  app.delete(nativeHttpRoutes.personalRunnerMember, async (request, reply) => {
    nativeHttpSend(
      reply,
      personalRunnerDeregisteredResponse(
        await runners.deregisterMember(
          principalOf(request),
          tenantOf(request),
          textField(record(request.params), "subject"),
        ),
      ),
    );
  });
}

function registerPersonalRunners(
  app: FastifyInstance,
  runners: PersonalRunnerService,
): void {
  app.post(
    nativeHttpRoutes.personalRunnerRegistrationTokens,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        personalRunnerTokenResponse(
          await runners.mint(
            principalOf(request),
            tenantOf(request),
            parseRegistrationTokenRequest(request.body),
          ),
        ),
      );
    },
  );
  app.post(
    nativeHttpRoutes.personalRunnerRegistrations,
    { config: { public: true }, preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        personalRunnerRedemptionResponse(
          await runners.redeem(parsePersonalRunnerRedemption(request.body)),
        ),
      );
    },
  );
  app.get(nativeHttpRoutes.personalRunnerPermit, async (request, reply) => {
    nativeHttpSend(
      reply,
      personalRunnerPermitResponse(
        await runners.permitted(principalOf(request), tenantOf(request)),
      ),
    );
  });
  app.get(nativeHttpRoutes.personalRunner, async (request, reply) => {
    nativeHttpSend(
      reply,
      personalRunnerResponse(
        await runners.runners(principalOf(request), tenantOf(request)),
      ),
    );
  });
  registerPersonalRunnerProjects(app, runners);
  registerPersonalRunnerRemovals(app, runners);
  registerChatHost(app, runners);
}

function registerChatHost(
  app: FastifyInstance,
  runners: PersonalRunnerService,
): void {
  app.post(
    nativeHttpRoutes.chatHostRegistrationTokens,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        personalRunnerTokenResponse(
          await runners.mintChatHost(
            principalOf(request),
            tenantOf(request),
            parseRegistrationTokenRequest(request.body),
          ),
        ),
      );
    },
  );
  app.get(nativeHttpRoutes.chatHost, async (request, reply) => {
    nativeHttpSend(
      reply,
      chatHostResponse(
        await runners.chatHost(principalOf(request), tenantOf(request)),
      ),
    );
  });
  app.delete(nativeHttpRoutes.chatHost, async (request, reply) => {
    nativeHttpSend(
      reply,
      chatHostDeregisteredResponse(
        await runners.deregisterChatHost(
          principalOf(request),
          tenantOf(request),
        ),
      ),
    );
  });
}

function accountAgentOf(request: FastifyRequest): AccountAgent | undefined {
  return parseAccountAgent(textField(record(request.params), "agent"));
}

function agentAccountCredentialOf(request: FastifyRequest): string | undefined {
  const named = workerRunCredentialSchema.safeParse(
    record(request.params)["credential"],
  );
  return named.success ? named.data : undefined;
}

function registerAgentAccounts(
  app: FastifyInstance,
  accounts: AgentAccountService,
): void {
  registerAgentAccountWrites(app, accounts);
  registerBodylessRoutes(app, (scope) => {
    registerAgentAccountBodyless(scope, accounts);
  });
}

function registerAgentAccountWrites(
  app: FastifyInstance,
  accounts: AgentAccountService,
): void {
  app.get(nativeHttpRoutes.agentAccounts, async (request, reply) => {
    nativeHttpSend(
      reply,
      agentAccountsResponse(await accounts.accounts(principalOf(request))),
    );
  });
  app.put(
    nativeHttpRoutes.agentAccountSettings,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const agent = accountAgentOf(request);
      const settings = parseAgentAccountSettings(request.body);
      if (agent === undefined) {
        nativeHttpSend(reply, notFound());
        return;
      }
      await accounts.write(principalOf(request), agent, settings);
      nativeHttpSend(reply, agentAccountWrittenResponse());
    },
  );
  app.delete(
    nativeHttpRoutes.agentAccountCredential,
    async (request, reply) => {
      const agent = accountAgentOf(request);
      const credential = agentAccountCredentialOf(request);
      nativeHttpSend(
        reply,
        agent === undefined || credential === undefined
          ? notFound()
          : agentAccountRetiredResponse(
              await accounts.retire(principalOf(request), agent, credential),
            ),
      );
    },
  );
}

function registerAgentAccountBodyless(
  scope: FastifyInstance,
  accounts: AgentAccountService,
): void {
  scope.post(nativeHttpRoutes.agentAccountPresses, async (request, reply) => {
    const agent = accountAgentOf(request);
    nativeHttpSend(
      reply,
      agent === undefined
        ? notFound()
        : agentAccountPressedResponse(
            await accounts.press(principalOf(request), agent),
          ),
    );
  });
  scope.put(
    nativeHttpRoutes.agentAccountCredentialOff,
    async (request, reply) => {
      const agent = accountAgentOf(request);
      const credential = agentAccountCredentialOf(request);
      nativeHttpSend(
        reply,
        agent === undefined || credential === undefined
          ? notFound()
          : agentAccountTurnedOffResponse(
              await accounts.turnOff(principalOf(request), agent, credential),
            ),
      );
    },
  );
  scope.delete(
    nativeHttpRoutes.agentAccountCredentialOff,
    async (request, reply) => {
      const agent = accountAgentOf(request);
      const credential = agentAccountCredentialOf(request);
      nativeHttpSend(
        reply,
        agent === undefined || credential === undefined
          ? notFound()
          : agentAccountTurnedOnResponse(
              await accounts.turnOn(principalOf(request), agent, credential),
            ),
      );
    },
  );
}

function ownThemeOf(request: FastifyRequest): number {
  return themeNumberSchema.parse(integerField(record(request.params), "theme"));
}

function registerAppearance(
  app: FastifyInstance,
  appearance: AppearanceService,
): void {
  const versioned = { preValidation: requireVersionedJson };
  app.get(nativeHttpRoutes.ownThemes, async (request, reply) => {
    nativeHttpSend(
      reply,
      ownedThemesResponse(await appearance.themes(principalOf(request))),
    );
  });
  app.post(nativeHttpRoutes.ownThemes, versioned, async (request, reply) => {
    const document = nativeHttpEndpoints.createOwnTheme.body.parse(
      request.body,
    );
    nativeHttpSend(
      reply,
      ownedThemeCreatedResponse(
        await appearance.create(principalOf(request), document),
      ),
    );
  });
  app.get(nativeHttpRoutes.ownTheme, async (request, reply) => {
    nativeHttpSend(
      reply,
      ownedThemeResponse(
        await appearance.theme(principalOf(request), ownThemeOf(request)),
      ),
    );
  });
  app.put(nativeHttpRoutes.ownTheme, versioned, async (request, reply) => {
    const theme = ownThemeOf(request);
    const document = nativeHttpEndpoints.writeOwnTheme.body.parse(request.body);
    nativeHttpSend(
      reply,
      ownedThemeWrittenResponse(
        await appearance.write(principalOf(request), theme, document),
      ),
    );
  });
  app.delete(nativeHttpRoutes.ownTheme, async (request, reply) => {
    nativeHttpSend(
      reply,
      ownedThemeDeletedResponse(
        await appearance.delete(principalOf(request), ownThemeOf(request)),
      ),
    );
  });
  registerThemeChoice(app, appearance);
}

function registerThemeChoice(
  app: FastifyInstance,
  appearance: AppearanceService,
): void {
  app.get(nativeHttpRoutes.themeChoice, async (request, reply) => {
    nativeHttpSend(
      reply,
      themeChoiceResponse(await appearance.choice(principalOf(request))),
    );
  });
  app.put(
    nativeHttpRoutes.themeChoice,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const choice = nativeHttpEndpoints.writeThemeChoice.body.parse(
        request.body,
      );
      nativeHttpSend(
        reply,
        themeChosenResponse(
          await appearance.choose(principalOf(request), choice),
        ),
      );
    },
  );
  app.delete(nativeHttpRoutes.themeChoice, async (request, reply) => {
    nativeHttpSend(
      reply,
      themeChosenResponse(
        await appearance.choose(principalOf(request), undefined),
      ),
    );
  });
}

function registerProjectAppearance(
  app: FastifyInstance,
  appearance: ProjectAppearanceService,
): void {
  registerPlacement(
    app,
    nativeHttpRoutes.projectTheme,
    {
      read: (principal, partition) => appearance.theme(principal, partition),
      write: (principal, partition, document: ThemeDocument | undefined) =>
        appearance.writeTheme(principal, partition, document),
    },
    (body) => nativeHttpEndpoints.writeProjectTheme.body.parse(body).document,
    projectThemeBody,
    projectThemeWrittenResponse,
  );
  app.get(nativeHttpRoutes.projectAppearance, async (request, reply) => {
    nativeHttpSend(
      reply,
      placementReadResponse(
        await appearance.resolved(principalOf(request), partitionOf(request)),
        projectAppearanceBody,
      ),
    );
  });
  registerProjectThemeOverride(app, appearance);
}

function registerProjectThemeOverride(
  app: FastifyInstance,
  appearance: ProjectAppearanceService,
): void {
  const path = nativeHttpRoutes.projectThemeOverride;
  app.get(path, async (request, reply) => {
    nativeHttpSend(
      reply,
      placementReadResponse(
        await appearance.override(principalOf(request), partitionOf(request)),
        projectThemeOverrideBody,
      ),
    );
  });
  app.put(
    path,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const choice = nativeHttpEndpoints.writeProjectThemeOverride.body.parse(
        request.body,
      );
      nativeHttpSend(
        reply,
        projectThemeOverrideChosenResponse(
          await appearance.chooseOverride(
            principalOf(request),
            partitionOf(request),
            choice,
          ),
        ),
      );
    },
  );
  app.delete(path, async (request, reply) => {
    nativeHttpSend(
      reply,
      projectThemeOverrideChosenResponse(
        await appearance.chooseOverride(
          principalOf(request),
          partitionOf(request),
          undefined,
        ),
      ),
    );
  });
}

function registerProjectImages(
  app: FastifyInstance,
  images: ProjectImageService,
): void {
  app.get(nativeHttpRoutes.projectImages, async (request, reply) => {
    nativeHttpSend(
      reply,
      placementReadResponse(
        await images.images(principalOf(request), partitionOf(request)),
        projectImagesBody,
      ),
    );
  });
  const named = async (
    request: FastifyRequest,
    reply: FastifyReply,
    artifact: ProjectArtifactId | undefined,
  ) => {
    const role = projectImageRoles.find(
      (known) => known === textField(record(request.params), "role"),
    );
    nativeHttpSend(
      reply,
      role === undefined
        ? notFound()
        : projectImageNamedResponse(
            await images.name(
              principalOf(request),
              partitionOf(request),
              role,
              artifact,
            ),
          ),
    );
  };
  app.put(
    nativeHttpRoutes.projectImage,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const { artifact } = nativeHttpEndpoints.nameProjectImage.body.parse(
        request.body,
      );
      await named(request, reply, asProjectArtifactId(artifact));
    },
  );
  app.delete(nativeHttpRoutes.projectImage, async (request, reply) => {
    await named(request, reply, undefined);
  });
}

function registerOwnSettings(
  app: FastifyInstance,
  agentAccounts: AgentAccountService | undefined,
  appearance: AppearanceService | undefined,
  projectAppearance: ProjectAppearanceServices | undefined,
): void {
  if (agentAccounts !== undefined) registerAgentAccounts(app, agentAccounts);
  if (appearance !== undefined) registerAppearance(app, appearance);
  const { themes, images } = projectAppearance ?? {};
  if (themes !== undefined) registerProjectAppearance(app, themes);
  if (images !== undefined) registerProjectImages(app, images);
}

function registerBodylessRoutes(
  app: FastifyInstance,
  routes: (scope: FastifyInstance) => void,
): void {
  void app.register((scope, _options, registered) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "*",
      { parseAs: "buffer" },
      (_request, _body, parsed) => {
        parsed(null, undefined);
      },
    );
    routes(scope);
    registered();
  });
}

function registerOptionalBodyRoutes(
  app: FastifyInstance,
  routes: (scope: FastifyInstance) => void,
): void {
  void app.register((scope, _options, registered) => {
    const json = scope.getDefaultJsonParser("error", "error");
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "*",
      { parseAs: "string" },
      (request, body, parsed) => {
        const text = body.toString();
        if (text.length === 0) parsed(null, undefined);
        else if (
          request.headers["content-type"]?.split(";", 1)[0] ===
          nativeHttpMediaType
        )
          void json(request, text, parsed);
        else
          parsed(
            new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE(
              request.headers["content-type"],
            ),
          );
      },
    );
    routes(scope);
    registered();
  });
}

function registerPersonalRunnerProjects(
  app: FastifyInstance,
  runners: PersonalRunnerService,
): void {
  registerOptionalBodyRoutes(app, (scope) => {
    registerPersonalRunnerProjectRoutes(scope, runners);
  });
}

function registerPersonalRunnerProjectRoutes(
  app: FastifyInstance,
  runners: PersonalRunnerService,
): void {
  app.put(nativeHttpRoutes.personalRunnerProject, async (request, reply) => {
    const priority = parsePersonalRunnerProject(request.body);
    nativeHttpSend(
      reply,
      personalRunnerAllowedResponse(
        await runners.allow(
          principalOf(request),
          tenantOf(request),
          personalRunnerProjectOf(request),
          priority,
        ),
      ),
    );
  });
  app.delete(nativeHttpRoutes.personalRunnerProject, async (request, reply) => {
    nativeHttpSend(
      reply,
      personalRunnerDisallowedResponse(
        await runners.disallow(
          principalOf(request),
          tenantOf(request),
          personalRunnerProjectOf(request),
        ),
      ),
    );
  });
}

function registerActionReports(
  app: FastifyInstance,
  reports: ActionReports,
): void {
  void app.register((scope, _options, registered) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      [nativeHttpMediaType, "application/json"],
      { parseAs: "buffer" },
      (_request, body, parsed) => {
        parsed(null, body);
      },
    );
    scope.post(
      nativeHttpRoutes.actionReports,
      { config: { public: true } },
      async (request, reply) => {
        const address = record(request.params);
        nativeHttpSend(
          reply,
          actionReportResponse(
            await reports.report({
              tenant: textField(address, "tenant"),
              project: textField(address, "project"),
              action: textField(address, "action"),
              headers: request.headers,
              body: Buffer.isBuffer(request.body)
                ? request.body
                : new Uint8Array(),
            }),
          ),
        );
      },
    );
    registered();
  });
}

function registerActionApprovals(
  app: FastifyInstance,
  approvals: ActionApprovals,
): void {
  app.get(
    nativeHttpRoutes.actionApprovals,
    { config: { public: true } },
    async (request, reply) => {
      const address = record(request.params);
      nativeHttpSend(
        reply,
        actionApprovalsResponse(
          await approvals.read({
            tenant: textField(address, "tenant"),
            project: textField(address, "project"),
            action: textField(address, "action"),
            commit: textField(address, "commit"),
            headers: request.headers,
          }),
        ),
      );
    },
  );
}

function registerPlacement<Routes, View, Written>(
  app: FastifyInstance,
  path: string,
  placement: PlacementAdministration<Routes, View, Written>,
  parse: (body: unknown) => Routes,
  body: (view: View) => unknown,
  written: (result: Written) => NativeHttpResponse,
): void {
  app.get(path, async (request, reply) => {
    nativeHttpSend(
      reply,
      placementReadResponse(
        await placement.read(principalOf(request), partitionOf(request)),
        body,
      ),
    );
  });
  app.put(
    path,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const chosen = parse(request.body);
      nativeHttpSend(
        reply,
        written(
          await placement.write(
            principalOf(request),
            partitionOf(request),
            chosen,
          ),
        ),
      );
    },
  );
}

function registerThreadLimits(
  app: FastifyInstance,
  limits: ThreadLimitAdministration,
): void {
  const subjectOf = (request: FastifyRequest) =>
    textField(record(request.params), "subject");
  app.get(nativeHttpRoutes.threadLimit, async (request, reply) => {
    nativeHttpSend(
      reply,
      placementReadResponse(
        await limits.read(
          principalOf(request),
          partitionOf(request),
          subjectOf(request),
        ),
        threadLimitBody,
      ),
    );
  });
  app.put(
    nativeHttpRoutes.threadLimit,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const threadsMax = parseThreadLimit(request.body);
      nativeHttpSend(
        reply,
        placementWriteResponse(
          await limits.write(
            principalOf(request),
            partitionOf(request),
            subjectOf(request),
            threadsMax,
          ),
          threadLimitBody,
        ),
      );
    },
  );
}

function tenantOf(request: FastifyRequest): TenantId {
  return asTenantId(textField(record(request.params), "tenant"));
}

export interface UnrunDeletions {
  readonly projects: ProjectDeletion;
  readonly tenants: TenantDeletion;
}

function registerUnrunDeletions(
  app: FastifyInstance,
  deletions: UnrunDeletions,
): void {
  app.get(nativeHttpRoutes.projectDeletion, async (request, reply) => {
    nativeHttpSend(
      reply,
      unrunDeletionStandingResponse(
        await deletions.projects.standing(
          principalOf(request),
          partitionOf(request),
        ),
      ),
    );
  });
  app.delete(nativeHttpRoutes.projectDeletion, async (request, reply) => {
    nativeHttpSend(
      reply,
      unrunDeletedResponse(
        await deletions.projects.delete(
          principalOf(request),
          partitionOf(request),
        ),
      ),
    );
  });
  app.get(nativeHttpRoutes.tenantDeletion, async (request, reply) => {
    nativeHttpSend(
      reply,
      unrunDeletionStandingResponse(
        await deletions.tenants.standing(
          principalOf(request),
          tenantOf(request),
        ),
      ),
    );
  });
  app.delete(nativeHttpRoutes.tenantDeletion, async (request, reply) => {
    nativeHttpSend(
      reply,
      unrunDeletedResponse(
        await deletions.tenants.delete(principalOf(request), tenantOf(request)),
      ),
    );
  });
}

function installationIdOf(request: FastifyRequest): ForgeInstallationId {
  return parseForgeInstallationId(
    textField(record(request.params), "installationId"),
  );
}

function registerForgeInstallations(
  app: FastifyInstance,
  onboarding: RepositoryOnboarding,
): void {
  app.get("/api/v1/forge/github", async (_request, reply) => {
    nativeHttpSend(reply, forgeAppsResponse(await onboarding.forgeApps()));
  });
  app.post(
    "/api/v1/tenants/:tenant/forge-authorizations",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        forgeAuthorizationResponse(
          await onboarding.authorizeForge(
            principalOf(request),
            tenantOf(request),
            parseForgeAuthorization(request.body),
          ),
        ),
      );
    },
  );
  app.get(
    "/api/v1/tenants/:tenant/forge-installations",
    async (request, reply) => {
      nativeHttpSend(
        reply,
        forgeInstallationsResponse(
          await onboarding.installations(
            principalOf(request),
            tenantOf(request),
          ),
        ),
      );
    },
  );
  app.get(
    "/api/v1/tenants/:tenant/forge-installations/:installationId/repositories",
    async (request, reply) => {
      nativeHttpSend(
        reply,
        forgeRepositoriesResponse(
          await onboarding.installationRepositories(
            principalOf(request),
            tenantOf(request),
            installationIdOf(request),
          ),
        ),
      );
    },
  );
  app.get(
    "/api/v1/tenants/:tenant/forge-installations/:installationId/permissions",
    async (request, reply) => {
      nativeHttpSend(
        reply,
        forgeInstallationPermissionsResponse(
          await onboarding.installationPermissions(
            principalOf(request),
            tenantOf(request),
            installationIdOf(request),
          ),
        ),
      );
    },
  );
}

function registerProjectRepositories(
  app: FastifyInstance,
  onboarding: RepositoryOnboarding,
): void {
  app.post(
    "/api/v1/tenants/:tenant/projects/:project/repositories",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const partition = partitionOf(request);
      const key = request.headers["idempotency-key"];
      if (typeof key !== "string")
        throw new TypeError("idempotency key is absent");
      nativeHttpSend(
        reply,
        projectRepositoryBindResponse(
          partition,
          await onboarding.bindRepository(
            principalOf(request),
            partition,
            parseProjectRepositoryBind(request.body, key),
          ),
        ),
      );
    },
  );
  app.get(
    "/api/v1/tenants/:tenant/projects/:project/repositories",
    async (request, reply) => {
      const reach = record(request.query)["reach"];
      nativeHttpSend(
        reply,
        projectRepositoriesResponse(
          await onboarding.projectRepositories(
            principalOf(request),
            partitionOf(request),
            {
              reach: reach === undefined || booleanQueryField("reach", reach),
            },
          ),
        ),
      );
    },
  );
}

function registerProjectRepositoryLanding(
  app: FastifyInstance,
  onboarding: RepositoryOnboarding,
): void {
  app.put(
    "/api/v1/tenants/:tenant/projects/:project/repositories/landing",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const written = parseProjectRepositoryLanding(request.body);
      nativeHttpSend(
        reply,
        projectRepositoryLandingResponse(
          await onboarding.setLanding(
            principalOf(request),
            partitionOf(request),
            written,
          ),
        ),
      );
    },
  );
}

function registerProjectRepositoryRetirement(
  app: FastifyInstance,
  onboarding: RepositoryOnboarding,
): void {
  app.put(
    "/api/v1/tenants/:tenant/projects/:project/repositories/retirement",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        projectRepositoryRetirementResponse(
          await onboarding.retireRepository(
            principalOf(request),
            partitionOf(request),
            parseProjectRepositoryRetirement(request.body),
          ),
        ),
      );
    },
  );
}

function registerProjectRepositoryConfigurations(
  app: FastifyInstance,
  onboarding: RepositoryOnboarding,
): void {
  app.put(
    "/api/v1/tenants/:tenant/projects/:project/repositories/configurations",
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      nativeHttpSend(
        reply,
        projectRepositoryConfigureResponse(
          await onboarding.configureRepository(
            principalOf(request),
            partitionOf(request),
            parseProjectRepositoryConfigure(request.body),
          ),
        ),
      );
    },
  );
}

function latestExecutionListQuery(
  value: unknown,
  partition: Partition,
): LatestExecutionListQuery {
  const query = fieldsOnly(value, ["cursor", "latest", "limit"]);
  return {
    ...(query["cursor"] === undefined
      ? {}
      : {
          after: parseLatestExecutionCursor(
            textField(query, "cursor"),
            partition,
          ),
        }),
    limit: integerField(query, "limit", 50),
  };
}

function executionListQuery(
  value: unknown,
  partition: Partition,
): ExecutionListQuery {
  const query = fieldsOnly(value, [
    "cursor",
    "latest",
    "limit",
    "state",
    "ticket",
  ]);
  return {
    ...(query["cursor"] === undefined
      ? {}
      : {
          after: parseExecutionCursor(textField(query, "cursor"), partition),
        }),
    limit: integerField(query, "limit", 50),
    ...(query["ticket"] === undefined
      ? {}
      : { ticket: asTicketIdField(query, "ticket") }),
    ...executionSelection(query["state"]),
  };
}

function executionSelection(value: unknown): {
  readonly selection?:
    | { readonly selection: "NonTerminal" }
    | {
        readonly selection: "Selected";
        readonly states: readonly ExecutionStanding[];
      };
} {
  if (value === undefined) return {};
  const values = Array.isArray(value) ? value : [value];
  if (values.some((state) => typeof state !== "string"))
    throw new TypeError("state is not text");
  if (values.length === 1 && values[0] === "NonTerminal")
    return { selection: { selection: "NonTerminal" } };
  if (values.length < 1) throw executionSelectionRefused(undefined);
  const refused = (values as readonly string[]).find(
    (state) =>
      state === "NonTerminal" ||
      !allExecutionStandings.includes(state as ExecutionStanding),
  );
  if (refused !== undefined) throw executionSelectionRefused(refused);
  return {
    selection: {
      selection: "Selected",
      states: values as ExecutionStanding[],
    },
  };
}

function phaseFilter(value: unknown): {
  readonly phaseFilter?:
    | { readonly selection: "NonTerminal" }
    | { readonly selection: "Selected"; readonly phases: readonly Phase[] };
} {
  if (value === undefined) return {};
  const values = Array.isArray(value) ? value : [value];
  if (values.some((phase) => typeof phase !== "string"))
    throw new TypeError("phase is not text");
  if (values.length === 1 && values[0] === "NonTerminal")
    return { phaseFilter: { selection: "NonTerminal" } };
  if (
    values.length < 1 ||
    values.some(
      (phase) => phase === "NonTerminal" || !phaseTags.includes(phase as Phase),
    )
  )
    throw new RangeError("phase selection is invalid");
  return {
    phaseFilter: { selection: "Selected", phases: values as Phase[] },
  };
}

function asTicketIdField(
  fields: Readonly<Record<string, unknown>>,
  name: string,
): TicketId {
  const value = integerField(fields, name);
  if (value < 1) throw new RangeError(`${name} is below the first ticket`);
  return value as TicketId;
}

function registerOperations(app: FastifyInstance, web: InitialNativeWeb): void {
  const root = "/api/v1/tenants/:tenant/projects/:project/operations";
  app.post(
    root,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const partition = partitionOf(request);
      const fields = fieldsOnly(request.body, ["operation", "mutation"]);
      const key = request.headers["idempotency-key"];
      if (typeof key !== "string")
        throw new TypeError("idempotency key is absent");
      const parsed = parseSubmission(
        textField(fields, "operation"),
        key,
        fields["mutation"],
      );
      const session = request.viaSession;
      const token = request.viaToken;
      const result = await web.submit(principalOf(request), {
        partition,
        ...parsed,
        ...(session === undefined ? {} : { viaSession: session }),
        ...(token === undefined
          ? {}
          : { viaToken: { token: token.token, name: token.name } }),
      });
      nativeHttpSend(reply, submissionResponse(partition, result));
    },
  );
  app.get(`${root}/:operation`, async (request, reply) => {
    const params = record(request.params);
    const result = await web.operation(
      principalOf(request),
      partitionOf(request),
      asOperationId(textField(params, "operation")),
    );
    nativeHttpSend(reply, operationResponse(result));
  });
  app.delete(`${root}/:operation`, async (request, reply) => {
    const params = record(request.params);
    const result = await web.cancel(
      principalOf(request),
      partitionOf(request),
      asOperationId(textField(params, "operation")),
    );
    nativeHttpSend(reply, cancellationResponse(result));
  });
}

function booleanQueryField(name: string, value: unknown): boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  throw new TypeError(`${name} is not true or false`);
}

function registerConfigurations(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  const root = "/api/v1/tenants/:tenant/projects/:project/configurations";
  app.get(root, async (request, reply) => {
    const query = fieldsOnly(request.query, ["cursor", "latest", "limit"]);
    const cursor = query["cursor"];
    const latest = query["latest"];
    const partition = partitionOf(request);
    const result = await web.configurations(principalOf(request), partition, {
      ...(cursor === undefined
        ? {}
        : {
            after: parseConfigurationCursor(
              textField(query, "cursor"),
              partition,
            ),
          }),
      limit: integerField(query, "limit", 50),
      ...(latest === undefined
        ? {}
        : { latest: booleanQueryField("latest", latest) }),
    });
    nativeHttpSend(reply, configurationsResponse(result));
  });
  app.post(
    `${root}/imports`,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const result = await web.importRepositoryConfigurations(
        principalOf(request),
        partitionOf(request),
        parseRepositoryConfigurationImport(request.body),
      );
      nativeHttpSend(reply, repositoryConfigurationImportResponse(result));
    },
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.configurationHead,
    (request, principal, partition) =>
      web.repositoryConfigurationHead(
        principal,
        partition,
        parseRepositoryConfigurationHead(request.query),
      ),
    repositoryConfigurationHeadResponse,
  );
  app.get(`${root}/:revision`, async (request, reply) => {
    const params = record(request.params);
    const result = await web.configuration(
      principalOf(request),
      partitionOf(request),
      asConfigurationRevisionId(textField(params, "revision")),
    );
    nativeHttpSend(reply, configurationResponse(result));
  });
}

function registerDraftInitialization(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  app.get(
    "/api/v1/tenants/:tenant/projects/:project/draft-initializations/:revision",
    async (request, reply) => {
      const selection = parseConfigurationSelection(
        fieldsOnly(request.query, ["work", "evaluation", "finalization"]),
      );
      const result = await web.initializeDraft(
        principalOf(request),
        partitionOf(request),
        asConfigurationRevisionId(
          textField(record(request.params), "revision"),
        ),
        selection,
      );
      nativeHttpSend(reply, draftInitializationResponse(result));
    },
  );
}

function registerDrafts(app: FastifyInstance, web: InitialNativeWeb): void {
  const root = "/api/v1/tenants/:tenant/projects/:project/drafts";
  app.get(root, async (request, reply) => {
    const query = fieldsOnly(request.query, ["cursor", "limit"]);
    const cursor = query["cursor"];
    const partition = partitionOf(request);
    const result = await web.drafts(principalOf(request), partition, {
      ...(cursor === undefined
        ? {}
        : { cursor: parseDraftCursor(textField(query, "cursor"), partition) }),
      limit: integerField(query, "limit", draftPageLimitDefault),
    });
    nativeHttpSend(reply, draftsResponse(result));
  });
  app.post(
    root,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const session = request.viaSession;
      const result = await web.createDraft(principalOf(request), {
        partition: partitionOf(request),
        ...parseDraftCreation(request.body),
        ...(session === undefined ? {} : { originSession: session }),
      });
      nativeHttpSend(reply, draftCreationResponse(result));
    },
  );
  app.get(`${root}/:ticket`, async (request, reply) => {
    const result = await web.draft(
      principalOf(request),
      partitionOf(request),
      asTicketIdField(record(request.params), "ticket"),
    );
    nativeHttpSend(reply, draftResponse(result));
  });
  app.put(
    `${root}/:ticket`,
    { preValidation: requireVersionedJson },
    async (request, reply) => {
      const result = await web.reviseDraft(principalOf(request), {
        partition: partitionOf(request),
        ticket: asTicketIdField(record(request.params), "ticket"),
        ...parseDraftRevision(request.body),
      });
      nativeHttpSend(reply, draftRevisionResponse(result));
    },
  );
  registerDraftDeletion(app, web);
}

function registerDraftDeletion(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerBodylessRoutes(app, (scope) => {
    scope.delete(nativeHttpRoutes.draft, async (request, reply) => {
      const query = fieldsOnly(request.query, ["expectedVersion"]);
      const result = await web.deleteDraft(principalOf(request), {
        partition: partitionOf(request),
        ticket: asTicketIdField(record(request.params), "ticket"),
        expectedVersion: integerField(query, "expectedVersion"),
      });
      nativeHttpSend(reply, draftDeletionResponse(result));
    });
  });
}

function registerEndpoint<Value>(
  app: FastifyInstance,
  endpoint: {
    readonly method: "GET" | "POST" | "PUT" | "DELETE";
    readonly path: string;
    readonly body?: z.ZodType;
    readonly bodyLimit?: number;
  },
  read: (
    request: FastifyRequest,
    principal: Principal,
    partition: Partition,
  ) => Promise<Value>,
  respond: (value: Value, partition: Partition) => NativeHttpResponse,
): void {
  registerEndpointRoute(app, endpoint.body, {
    method: endpoint.method,
    url: endpoint.path,
    ...(endpoint.bodyLimit === undefined
      ? {}
      : { bodyLimit: endpoint.bodyLimit }),
    handler: async (request, reply) => {
      const partition = partitionOf(request);
      nativeHttpSend(
        reply,
        respond(
          await read(request, principalOf(request), partition),
          partition,
        ),
      );
    },
  });
}

function registerEndpointRoute(
  app: FastifyInstance,
  body: z.ZodType | undefined,
  route: RouteOptions,
): void {
  if (body === undefined) app.route(route);
  else if (body.safeParse(undefined).success)
    registerOptionalBodyRoutes(app, (scope) => {
      scope.route(route);
    });
  else app.route({ ...route, preValidation: requireVersionedJson });
}

function registerActionReach(
  app: FastifyInstance,
  reach: TicketActionReaches,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.ticketActionReach,
    (request, principal, partition) =>
      reach.read(
        principal,
        partition,
        asTicketIdField(record(request.params), "ticket"),
      ),
    ticketActionReachResponse,
  );
}

function registerTicketLandings(
  app: FastifyInstance,
  landings: TicketLandingReads,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.ticketLandings,
    (request, principal, partition) =>
      landings.read(
        principal,
        partition,
        asTicketIdField(record(request.params), "ticket"),
      ),
    ticketLandingsResponse,
  );
}

function registerTicketTakes(app: FastifyInstance, takes: TicketTakes): void {
  for (const [endpoint, kind] of [
    [nativeHttpEndpoints.ticketTake, "Take"],
    [nativeHttpEndpoints.ticketReturn, "Return"],
  ] as const)
    registerEndpoint(
      app,
      endpoint,
      (request, principal, partition) =>
        takes.write(
          principal,
          partition,
          asTicketIdField(record(request.params), "ticket"),
          kind,
        ),
      ticketTakeResponse,
    );
}

function registerTicketProposalMerges(
  app: FastifyInstance,
  merges: TicketProposalMerges,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.ticketProposalMerge,
    (request, principal, partition) =>
      merges.merge(
        principal,
        partition,
        asTicketIdField(record(request.params), "ticket"),
      ),
    ticketProposalMergeResponse,
  );
}

function registerLandingQueues(
  app: FastifyInstance,
  queues: LandingQueueReads,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.landingQueues,
    (_request, principal, partition) => queues.read(principal, partition),
    landingQueuesResponse,
  );
}

function registerAccessTokens(
  app: FastifyInstance,
  tokens: AccessTokenService,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.accessTokens,
    (_request, principal, partition) => tokens.listed(principal, partition),
    accessTokensResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.mintAccessToken,
    (request, principal, partition) =>
      tokens.mint(
        principal,
        partition,
        nativeHttpEndpoints.mintAccessToken.body.parse(request.body),
      ),
    accessTokenMintedResponse,
  );
  app.delete(nativeHttpRoutes.accessToken, async (request, reply) => {
    nativeHttpSend(
      reply,
      accessTokenDeletedResponse(
        await tokens.deleted(
          principalOf(request),
          partitionOf(request),
          textField(record(request.params), "token"),
        ),
      ),
    );
  });
}

function registerConnectorsName(request: FastifyRequest): string {
  return connectorNameSchema.parse(textField(record(request.params), "name"));
}

function registerConnectors(
  app: FastifyInstance,
  connectors: ProjectConnectorAdministration,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.connectors,
    (_request, principal, partition) => connectors.listed(principal, partition),
    connectorsResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.connectorHistory,
    (request, principal, partition) =>
      connectors.history(
        principal,
        partition,
        nativeHttpEndpoints.connectorHistory.query.parse(request.query).before,
      ),
    connectorHistoryResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.writeConnector,
    (request, principal, partition) => {
      const name = registerConnectorsName(request);
      const { expectedRevision, ...written } =
        nativeHttpEndpoints.writeConnector.body.parse(request.body);
      return connectors.written(principal, partition, {
        connector: connectorSchema.parse({ ...written, name }),
        ...(expectedRevision === undefined ? {} : { expectedRevision }),
      });
    },
    connectorWrittenResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.removeConnector,
    (request, principal, partition) => {
      const name = registerConnectorsName(request);
      const { expectedRevision } =
        nativeHttpEndpoints.removeConnector.query.parse(request.query);
      return connectors.removed(principal, partition, {
        name,
        ...(expectedRevision === undefined ? {} : { expectedRevision }),
      });
    },
    connectorRemovedResponse,
  );
}

function registerProjectLifecycle(
  app: FastifyInstance,
  creation: ProjectCreation | undefined,
  deletions: UnrunDeletions | undefined,
): void {
  if (creation !== undefined) registerProjectCreation(app, creation);
  if (deletions !== undefined) registerUnrunDeletions(app, deletions);
}

function registerActions(
  app: FastifyInstance,
  reports: ActionReports | undefined,
  reach: TicketActionReaches | undefined,
  approvals: ActionApprovals | undefined,
): void {
  if (reports !== undefined) registerActionReports(app, reports);
  if (reach !== undefined) registerActionReach(app, reach);
  if (approvals !== undefined) registerActionApprovals(app, approvals);
}

function registerProjectIssued(
  app: FastifyInstance,
  accessTokens: AccessTokenService | undefined,
  connectors: ProjectConnectorAdministration | undefined,
): void {
  if (accessTokens !== undefined) registerAccessTokens(app, accessTokens);
  if (connectors !== undefined) registerConnectors(app, connectors);
}

function registerTicketDoors(
  app: FastifyInstance,
  landings: TicketLandingReads | undefined,
  landingQueues: LandingQueueReads | undefined,
  takes: TicketTakes | undefined,
  proposalMerges: TicketProposalMerges | undefined,
): void {
  if (landings !== undefined) registerTicketLandings(app, landings);
  if (landingQueues !== undefined) registerLandingQueues(app, landingQueues);
  if (takes !== undefined) registerTicketTakes(app, takes);
  if (proposalMerges !== undefined)
    registerTicketProposalMerges(app, proposalMerges);
}

function registerEndpointSession(request: FastifyRequest): SessionId {
  return asSessionId(textField(record(request.params), "session"));
}

function registerEpicParam(request: FastifyRequest): number {
  return integerField(record(request.params), "epic");
}

function registerEpics(app: FastifyInstance, web: InitialNativeWeb): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.listEpics,
    (request, principal, partition) =>
      web.epics(principal, partition, parseEpicList(request.query)),
    epicReadResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.viewEpic,
    (request, principal, partition) =>
      web.epic(principal, partition, registerEpicParam(request)),
    epicReadResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.epicHistory,
    (request, principal, partition) =>
      web.epicHistory(
        principal,
        partition,
        registerEpicParam(request),
        parseEpicHistory(request.query),
      ),
    epicReadResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.epicGraph,
    (request, principal, partition) =>
      web.epicGraph(principal, partition, registerEpicParam(request)),
    epicReadResponse,
  );
  registerEndpoint(
    app,
    { ...nativeHttpEndpoints.writeEpic, bodyLimit: epicWriteBodyBytesMax },
    (request, principal, partition) =>
      web.writeEpic(principal, partition, parseEpicWrite(request.body)),
    epicWriteResponse,
  );
}

function registerThreadReads(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.threads,
    (_request, principal, partition) => web.threads(principal, partition),
    threadsResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.thread,
    (request, principal, partition) => {
      const query = nativeHttpEndpoints.thread.query.parse(request.query);
      return web.thread(
        principal,
        partition,
        registerEndpointSession(request),
        {
          ...(query.before === undefined ? {} : { before: query.before }),
          limit: query.limit,
        },
      );
    },
    threadResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.threadTranscript,
    (request, principal, partition) => {
      const query = nativeHttpEndpoints.threadTranscript.query.parse(
        request.query,
      );
      return web.threadTranscript(
        principal,
        partition,
        registerEndpointSession(request),
        {
          ...(query.stream === undefined
            ? {}
            : { stream: asSessionStoreStream(query.stream) }),
          after: query.after,
          limit: query.limit,
        },
      );
    },
    sessionTranscriptResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.threadContext,
    (request, principal, partition) =>
      web.threadContext(
        principal,
        partition,
        registerEndpointSession(request),
        nativeHttpEndpoints.threadContext.query.parse(request.query),
      ),
    sessionContextResponse,
  );
}

function registerThreadOfferReplies(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.replyThreadOffer,
    (request, principal, partition) =>
      web.replyThreadOffer(principal, partition, {
        session: registerEndpointSession(request),
        ...parseThreadOfferReply(request.body),
      }),
    threadMessageResponse,
  );
}

function registerThreadWrites(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEndpoint(
    app,
    nativeHttpEndpoints.openThread,
    (request, principal, partition) =>
      web.openThread(principal, partition, parseThreadOpen(request.body)),
    (result, partition) => openThreadResponse(partition, result),
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.sendThreadMessage,
    (request, principal, partition) =>
      web.sendThreadMessage(principal, partition, {
        session: registerEndpointSession(request),
        ...parseThreadMessage(request.body),
      }),
    threadMessageResponse,
  );
  registerThreadOfferReplies(app, web);
  registerEndpoint(
    app,
    nativeHttpEndpoints.stopThreadTurn,
    (request, principal, partition) => {
      nativeHttpEndpoints.stopThreadTurn.body.parse(request.body);
      return web.stopThreadTurn(principal, partition, {
        session: registerEndpointSession(request),
        turn: asSessionTurnId(textField(record(request.params), "turn")),
      });
    },
    threadTurnStopResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.closeThread,
    (request, principal, partition) => {
      nativeHttpEndpoints.closeThread.body.parse(request.body);
      return web.closeThread(
        principal,
        partition,
        registerEndpointSession(request),
      );
    },
    closeThreadResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.renameThread,
    (request, principal, partition) =>
      web.renameThread(principal, partition, {
        session: registerEndpointSession(request),
        ...parseThreadRename(request.body),
      }),
    renameThreadResponse,
  );
  registerEndpoint(
    app,
    nativeHttpEndpoints.hideThread,
    (request, principal, partition) =>
      web.hideThread(principal, partition, {
        session: registerEndpointSession(request),
        ...parseThreadHide(request.body),
      }),
    hideThreadResponse,
  );
}

function registerProjectViews(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  registerEpics(app, web);
  registerDispatchView(app, web);
}

function registerDispatchView(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  app.get(
    "/api/v1/tenants/:tenant/projects/:project/dispatch-view",
    async (request, reply) => {
      const query = fieldsOnly(request.query, ["after", "limit", "watermark"]);
      const result = await web.dispatchView(
        principalOf(request),
        partitionOf(request),
        {
          ...(query["after"] === undefined
            ? {}
            : { after: asTicketIdField(query, "after") }),
          limit: integerField(query, "limit", 50),
          ...(query["watermark"] === undefined
            ? {}
            : { watermark: integerField(query, "watermark") }),
        },
      );
      nativeHttpSend(reply, dispatchViewResponse(result));
    },
  );
}

function registerNotifications(
  app: FastifyInstance,
  web: InitialNativeWeb,
): void {
  app.get(
    "/api/v1/tenants/:tenant/projects/:project/notifications",
    async (request, reply) => {
      const query = fieldsOnly(request.query, ["after", "limit"]);
      const result = await web.notifications(
        principalOf(request),
        partitionOf(request),
        {
          after: integerField(query, "after", 0),
          limit: integerField(query, "limit", 50),
        },
      );
      nativeHttpSend(reply, notificationsResponse(result));
    },
  );
}

function streamCursor(request: FastifyRequest): number | undefined {
  const query = fieldsOnly(request.query, ["after"]);
  if (query["after"] !== undefined) return integerField(query, "after");
  const header = request.headers["last-event-id"];
  if (header === undefined) return undefined;
  if (typeof header !== "string")
    throw new TypeError("last event id is not text");
  return integerField({ "last-event-id": header }, "last-event-id");
}

async function serveProjectEvents(
  request: FastifyRequest,
  reply: FastifyReply,
  web: InitialNativeWeb,
  hub: ProjectStreamHub,
): Promise<void> {
  const partition = partitionOf(request);
  const principal = principalOf(request);
  const after = streamCursor(request);
  const standing = await web.project(principal, partition, { limit: 1 });
  if (standing.result !== "Found") {
    nativeHttpSend(reply, projectEntryResponse(standing));
    return;
  }
  const watching: { stream?: ProjectStream; abandoned: boolean } = {
    abandoned: false,
  };
  request.raw.on("close", () => {
    watching.abandoned = true;
    watching.stream?.close();
  });
  const opened = await hub.open({
    partition,
    principal,
    after,
    expiresAtMs: request.bearerExpiresAtMs,
  });
  if (opened.opened === "AtCapacity") {
    await serverBusy(reply);
    return;
  }
  watching.stream = opened.stream;
  if (watching.abandoned) {
    opened.stream.close();
    return;
  }
  reply.hijack();
  opened.stream.begin(projectStreamSocket(reply));
}

function registerProjectEvents(
  app: FastifyInstance,
  web: InitialNativeWeb,
  hub: ProjectStreamHub,
): void {
  app.get(
    "/api/v1/tenants/:tenant/projects/:project/events",
    { config: { streaming: true } },
    (request, reply) => serveProjectEvents(request, reply, web, hub),
  );
}

async function serveThreadLive(
  request: FastifyRequest,
  reply: FastifyReply,
  web: InitialNativeWeb,
  hub: ThreadLiveHub,
): Promise<void> {
  const partition = partitionOf(request);
  const session = registerEndpointSession(request);
  const listening: { connection?: ThreadLiveConnection; abandoned: boolean } = {
    abandoned: false,
  };
  request.raw.on("close", () => {
    listening.abandoned = true;
    listening.connection?.close();
  });
  const principal = principalOf(request);
  const read = () => web.thread(principal, partition, session, { limit: 1 });
  const standing = await read();
  if (standing.result !== "Found") {
    nativeHttpSend(reply, threadResponse(standing));
    return;
  }
  if (listening.abandoned) return;
  const opened = hub.open({
    partition,
    session,
    expiresAtMs: request.bearerExpiresAtMs,
    admitted: async () => (await read()).result === "Found",
  });
  if (opened.opened === "AtCapacity") {
    await serverBusy(reply);
    return;
  }
  listening.connection = opened.connection;
  reply.hijack();
  opened.connection.begin(threadLiveSocket(reply));
}

function registerChatEndpoint<Value>(
  app: FastifyInstance,
  endpoint: {
    readonly method: "GET" | "POST" | "PUT" | "DELETE";
    readonly path: string;
    readonly body?: z.ZodType;
  },
  read: (
    request: FastifyRequest,
    principal: Principal,
    tenant: TenantId,
  ) => Promise<Value>,
  respond: (value: Value, tenant: TenantId) => NativeHttpResponse,
): void {
  registerEndpointRoute(app, endpoint.body, {
    method: endpoint.method,
    url: endpoint.path,
    handler: async (request, reply) => {
      const tenant = tenantOf(request);
      nativeHttpSend(
        reply,
        respond(await read(request, principalOf(request), tenant), tenant),
      );
    },
  });
}

function registerChatReads(app: FastifyInstance, chat: MemberChat): void {
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.chatAbilities,
    (_request, principal, tenant) => chat.abilities(principal, tenant),
    chatAbilitiesResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.chatProjects,
    (request, principal, tenant) => {
      const query = nativeHttpEndpoints.chatProjects.query.parse(request.query);
      return chat.projects(principal, tenant, {
        ...(query.after === undefined
          ? {}
          : { after: asProjectId(query.after) }),
        limit: query.limit,
      });
    },
    chatProjectsResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.chatThreads,
    (_request, principal, tenant) => chat.threads(principal, tenant),
    chatThreadsResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.chatThread,
    (request, principal, tenant) => {
      const query = nativeHttpEndpoints.chatThread.query.parse(request.query);
      return chat.thread(principal, tenant, registerEndpointSession(request), {
        ...(query.before === undefined ? {} : { before: query.before }),
        limit: query.limit,
      });
    },
    threadResponse,
  );
}

function registerChatSessionReads(
  app: FastifyInstance,
  chat: MemberChat,
): void {
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.chatThreadTranscript,
    (request, principal, tenant) => {
      const query = nativeHttpEndpoints.chatThreadTranscript.query.parse(
        request.query,
      );
      return chat.threadTranscript(
        principal,
        tenant,
        registerEndpointSession(request),
        {
          ...(query.stream === undefined
            ? {}
            : { stream: asSessionStoreStream(query.stream) }),
          after: query.after,
          limit: query.limit,
        },
      );
    },
    sessionTranscriptResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.chatThreadContext,
    (request, principal, tenant) =>
      chat.threadContext(
        principal,
        tenant,
        registerEndpointSession(request),
        nativeHttpEndpoints.chatThreadContext.query.parse(request.query),
      ),
    sessionContextResponse,
  );
}

function registerChatWrites(app: FastifyInstance, chat: MemberChat): void {
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.openChatThread,
    (request, principal, tenant) =>
      chat.openThread(principal, tenant, parseThreadOpen(request.body)),
    (result, tenant) => openChatThreadResponse(tenant, result),
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.sendChatThreadMessage,
    (request, principal, tenant) =>
      chat.sendThreadMessage(principal, tenant, {
        session: registerEndpointSession(request),
        ...parseChatThreadMessage(request.body),
      }),
    chatThreadMessageResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.stopChatThreadTurn,
    (request, principal, tenant) => {
      nativeHttpEndpoints.stopChatThreadTurn.body.parse(request.body);
      return chat.stopThreadTurn(principal, tenant, {
        session: registerEndpointSession(request),
        turn: asSessionTurnId(textField(record(request.params), "turn")),
      });
    },
    threadTurnStopResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.closeChatThread,
    (request, principal, tenant) => {
      nativeHttpEndpoints.closeChatThread.body.parse(request.body);
      return chat.closeThread(
        principal,
        tenant,
        registerEndpointSession(request),
      );
    },
    closeThreadResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.renameChatThread,
    (request, principal, tenant) =>
      chat.renameThread(principal, tenant, {
        session: registerEndpointSession(request),
        ...parseThreadRename(request.body),
      }),
    renameThreadResponse,
  );
  registerChatEndpoint(
    app,
    nativeHttpEndpoints.hideChatThread,
    (request, principal, tenant) =>
      chat.hideThread(principal, tenant, {
        session: registerEndpointSession(request),
        ...parseThreadHide(request.body),
      }),
    hideThreadResponse,
  );
}

async function serveChatThreadLive(
  request: FastifyRequest,
  reply: FastifyReply,
  chat: MemberChat,
  hub: ThreadLiveHub,
): Promise<void> {
  const tenant = tenantOf(request);
  const session = registerEndpointSession(request);
  const listening: { connection?: ThreadLiveConnection; abandoned: boolean } = {
    abandoned: false,
  };
  request.raw.on("close", () => {
    listening.abandoned = true;
    listening.connection?.close();
  });
  const principal = principalOf(request);
  const read = () => chat.thread(principal, tenant, session, { limit: 1 });
  const standing = await read();
  if (standing.result !== "Found") {
    nativeHttpSend(reply, threadResponse(standing));
    return;
  }
  if (listening.abandoned) return;
  const opened = hub.open({
    partition: memberScopePartition(tenant, principal),
    session,
    expiresAtMs: request.bearerExpiresAtMs,
    admitted: async () => (await read()).result === "Found",
  });
  if (opened.opened === "AtCapacity") {
    await serverBusy(reply);
    return;
  }
  listening.connection = opened.connection;
  reply.hijack();
  opened.connection.begin(threadLiveSocket(reply));
}

function registerMemberChat(
  app: FastifyInstance,
  chat: MemberChat,
  hub: ThreadLiveHub | undefined,
): void {
  registerChatReads(app, chat);
  registerChatSessionReads(app, chat);
  registerChatWrites(app, chat);
  if (hub !== undefined)
    app.get(
      nativeHttpRoutes.chatThreadLive,
      { config: { streaming: true } },
      (request, reply) => serveChatThreadLive(request, reply, chat, hub),
    );
}

function registerThreadLive(
  app: FastifyInstance,
  web: InitialNativeWeb,
  hub: ThreadLiveHub,
): void {
  app.get(
    nativeHttpRoutes.threadLive,
    { config: { streaming: true } },
    (request, reply) => serveThreadLive(request, reply, web, hub),
  );
}

function nativeHttpServer(limits: NativeHttpLimits): FastifyInstance {
  const app = fastify({
    bodyLimit: nativeHttpBodyBytesMax,
    requestTimeout: limits.requestTimeoutMs,
    routerOptions: { maxParamLength: nativeHttpPathSegmentCharsMax },
    forceCloseConnections: "idle",
    http: { maxHeaderSize: nativeHttpHeaderBytesMax },
  });
  nativeHttpMediaTypeServed(app);
  return app;
}

export function nativeHttpMediaTypeServed(app: FastifyInstance): void {
  app.addContentTypeParser(
    nativeHttpMediaType,
    { parseAs: "string", bodyLimit: nativeHttpBodyBytesMax },
    app.getDefaultJsonParser("error", "error"),
  );
  app.addHook("onSend", (_request, reply) => {
    if (!reply.hasHeader("cache-control")) {
      void reply.header("cache-control", "no-store");
    }
    return Promise.resolve();
  });
}

function registerPlacements(
  app: FastifyInstance,
  placement: ExecutionPlacementAdministration | undefined,
  sessionPlacement: SessionPlacementAdministration | undefined,
): void {
  if (placement !== undefined)
    registerPlacement(
      app,
      nativeHttpRoutes.executionPlacement,
      placement,
      parseExecutionPlacement,
      executionPlacementBody,
      (result) => placementWriteResponse(result, executionPlacementBody),
    );
  if (sessionPlacement !== undefined)
    registerPlacement(
      app,
      nativeHttpRoutes.sessionPlacement,
      sessionPlacement,
      parseSessionPlacement,
      sessionPlacementBody,
      sessionPlacementWriteResponse,
    );
}

function registerOnboarding(
  app: FastifyInstance,
  onboarding: RepositoryOnboarding,
): void {
  registerForgeInstallations(app, onboarding);
  registerProjectRepositories(app, onboarding);
  registerProjectRepositoryLanding(app, onboarding);
  registerProjectRepositoryRetirement(app, onboarding);
  registerProjectRepositoryConfigurations(app, onboarding);
}

function registerForge(
  app: FastifyInstance,
  credentials: ForgeCredentialMinting | undefined,
  onboarding: RepositoryOnboarding | undefined,
): void {
  if (credentials !== undefined) registerForgeCredentials(app, credentials);
  if (onboarding !== undefined) registerOnboarding(app, onboarding);
}

function registerFailures(app: FastifyInstance): void {
  app.setErrorHandler((failure, _request, reply) => {
    nativeHttpSend(reply, failureResponse(failure));
  });
}

export function createNativeHttpApp(
  web: InitialNativeWeb,
  authentication: PrincipalAuthentication,
  readiness: NativeHttpReadiness,
  authority: InstallationAuthorityRead,
  limits: NativeHttpLimits = nativeHttpLimitsDefault,
  hub?: ProjectStreamHub,
  selectorSettings?: SelectorProjectSettingsAdministration,
  forgeCredentials?: ForgeCredentialMinting,
  onboarding?: RepositoryOnboarding,
  creation?: ProjectCreation,
  placement?: ExecutionPlacementAdministration,
  sessionPlacement?: SessionPlacementAdministration,
  threadLive?: ThreadLiveHub,
  actionReports?: ActionReports,
  actionReach?: TicketActionReaches,
  landings?: TicketLandingReads,
  personalRunners?: PersonalRunnerService,
  threadLimits?: ThreadLimitAdministration,
  chat?: MemberChat,
  inbox?: ProjectInbox,
  agentAccounts?: AgentAccountService,
  runnerReleases?: WorkerRunnerReleases,
  landingQueues?: LandingQueueReads,
  deletions?: UnrunDeletions,
  takes?: TicketTakes,
  proposalMerges?: TicketProposalMerges,
  accessTokens?: AccessTokenService,
  connectors?: ProjectConnectorAdministration,
  appearance?: AppearanceService,
  projectAppearance?: ProjectAppearanceServices,
  agreements?: AgreementStandings,
  actionApprovals?: ActionApprovals,
): FastifyInstance {
  const app = nativeHttpServer(limits);
  registerAuthentication(app, authentication, chat, agreements);
  registerCapacity(app, limits.concurrentRequestsMax);
  registerPublic(app, readiness, authority, runnerReleases);
  registerInventory(app, web);
  registerProjectLifecycle(app, creation, deletions);
  registerProject(app, web);
  registerHostedRuns(app, web);
  registerProjectAbilities(app, web);
  registerProjectIssued(app, accessTokens, connectors);
  if (selectorSettings !== undefined)
    registerSelectorSettings(app, selectorSettings);
  if (inbox !== undefined) registerInbox(app, inbox);
  registerForge(app, forgeCredentials, onboarding);
  registerOperations(app, web);
  registerProjectArtifacts(app, web, limits.projectArtifactUploadBytesMax);
  registerNotifications(app, web);
  if (hub !== undefined) registerProjectEvents(app, web, hub);
  registerConfigurations(app, web);
  registerDraftInitialization(app, web);
  registerDrafts(app, web);
  registerThreadReads(app, web);
  if (threadLive !== undefined) registerThreadLive(app, web, threadLive);
  registerThreadWrites(app, web);
  if (threadLimits !== undefined) registerThreadLimits(app, threadLimits);
  if (chat !== undefined) registerMemberChat(app, chat, threadLive);
  registerProjectViews(app, web);
  if (personalRunners !== undefined)
    registerPersonalRunners(app, personalRunners);
  registerPlacements(app, placement, sessionPlacement);
  registerActions(app, actionReports, actionReach, actionApprovals);
  registerTicketDoors(app, landings, landingQueues, takes, proposalMerges);
  registerOwnSettings(app, agentAccounts, appearance, projectAppearance);
  registerFailures(app);
  return app;
}
