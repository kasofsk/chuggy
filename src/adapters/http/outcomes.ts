import { z } from "zod";

import {
  accessTokenLimitReachedCode,
  accessTokenMintForbiddenCode,
  accessTokenNameTakenCode,
  type AccessTokenMintedResponse,
  type AccessTokenResponse,
  type AccessTokensResponse,
} from "../../contract/accessToken.ts";
import {
  connectorLimitReachedCode,
  connectorNotFoundCode,
  connectorStaleCode,
  type ConnectorChangeResponse,
  type ConnectorHistoryResponse,
  type ConnectorStaleResponse,
  type ConnectorStandingResponse,
  type ConnectorsResponse,
} from "../../contract/connectorAdministration.ts";
import { assertNever } from "../../domain/assertNever.ts";
import type {
  ProjectConnectorChange,
  ProjectConnectorHistoryRead,
  ProjectConnectorRemoved,
  ProjectConnectorStanding,
  ProjectConnectorWritten,
  ProjectConnectorsListed,
} from "../../interpreter/projectConnectors.ts";
import type {
  AccessTokenDeleted,
  AccessTokenMinted,
  AccessTokenRecord,
  AccessTokensListed,
} from "../../interpreter/accessToken.ts";
import type { TicketId } from "../../domain/ids.ts";
import type {
  ConfigurationPage,
  ConfigurationRevisionResource,
  DraftInitializationRead,
  DraftDeleted,
  DraftLanding,
  DraftPage,
  DraftResource,
} from "../../interpreter/authoring.ts";
import type { DispatchViewPage } from "../../interpreter/dispatchView.ts";
import type {
  AuthorizedResult,
  NativeActionPage,
  NativeCancellation,
  NativeDraftCreated,
  NativeDraftRevised,
  NativeSubmissionResult,
  OperationResource,
  ProjectInventoryPage,
  ProjectRead,
  TicketNativeAction,
  TicketNativeActionHistoryPage,
  TicketResource,
} from "../../interpreter/nativeWeb.ts";
import type { SessionTranscriptRead } from "../../interpreter/sessionTranscriptPage.ts";
import type { ProjectInboxPage } from "../../interpreter/projectInbox.ts";
import type { EpicRefusal } from "../../domain/epics.ts";
import type { EpicRead, EpicWritten } from "../../interpreter/epics.ts";
import type { TicketTakeWritten } from "../../interpreter/ticketTake.ts";
import type { TicketProposalMerged } from "../../interpreter/ticketProposalMerge.ts";
import type { SessionStoreEntry } from "../../interpreter/sessionTranscript.ts";
import type {
  SelectorProjectSettingsHistoryRead,
  SelectorProjectSettingsRead,
  SelectorProjectSettingsRecord,
  SelectorProjectSettingsRefusal,
  SelectorProjectSettingsWritten,
} from "../../interpreter/selectorProjectSettings.ts";
import type {
  ExecutionPage,
  ExecutionResource,
  ExecutionSummary,
  LatestExecutionPage,
  ProjectOperationalStatus,
  OutputContentRead,
} from "../../interpreter/operationsView.ts";
import type {
  ProjectArtifactFetched,
  ProjectArtifactUploaded,
} from "../../interpreter/projectArtifact.ts";
import type {
  RunConfigurationRead,
  RunEvidenceContentRead,
  RunTranscriptRead,
  RunContextPage,
  RunTurnsPage,
} from "../../interpreter/runEvidence.ts";
import type { SessionContextPageRead } from "../../interpreter/sessionContext.ts";
import type {
  Accepted,
  Cancelled,
  OperationId,
} from "../../interpreter/operationInbox.ts";
import type { NotificationBatch } from "../../interpreter/notifications.ts";
import {
  agreementRequiredCode,
  artifactUnavailableCode,
  hostedRunsNotGrantedCode,
  noRunnerCode,
  programSkipsPlannedEvaluationsCode,
  proposalMergeForbiddenCode,
  proposalMergeRefusedCode,
  threadLimitReachedCode,
  briefFinalizationModeOf,
  type BriefFinalizationMode,
  type NativeActionAnswerRefusalCode,
  type TicketTakeRefusalCode,
  type ProposalMergeRefusal,
  type ProjectArtifactUploadRefusalCode,
  type ProjectImageRefusalCode,
  type ThreadMessageRefusalCode,
} from "../../contract/rosters.ts";
import type { RepositoryFinalization } from "../../interpreter/repositoryBinding.ts";
import type {
  ThreadClosing,
  ThreadHiding,
  ThreadMessageSent,
  ThreadOpening,
  ThreadRead,
  ThreadRenaming,
  ThreadTurnStopping,
  ThreadTurnRecord,
  ThreadsRead,
} from "../../interpreter/threadRead.ts";
import { ProjectAccessUnavailable } from "../../interpreter/projectAccess.ts";
import { AgreementStandingUnavailable } from "../../interpreter/agreementStanding.ts";
import type { ForgeCredentialMinted } from "../../interpreter/forgeCredentials.ts";
import type {
  ForgeAppsResult,
  ForgeAuthorizationResult,
  ForgeInstallationsResult,
  ForgeInstallationPermissionsResult,
  ForgeRepositoriesResult,
  ProjectRepositoriesResult,
  ProjectRepositoryBindResult,
  ProjectRepositoryConfigureResult,
  ProjectRepositoryLandingResult,
  ProjectRepositoryRetirementResult,
} from "../../interpreter/repositoryOnboarding.ts";
import type {
  NamedPartition,
  Partition,
  TenantId,
} from "../../interpreter/projectStore.ts";
import type { ChatAbilitiesResponse } from "../../contract/responses.ts";
import type {
  MemberChatProjectsRead,
  MemberChatThreadsRead,
} from "../../interpreter/memberChat.ts";
import type {
  ProjectCreationField,
  ProjectCreationResult,
} from "../../interpreter/projectCreation.ts";
import {
  projectDisplayNameCharsMax,
  projectNameCharsMax,
  reservedTenantNames,
} from "../../contract/requests.ts";
import type { DraftBrief } from "../../interpreter/ticketBrief.ts";
import {
  repositoryConfigurationIgnoredField,
  type RepositoryConfigurationDeclaration,
  type RepositoryConfigurationHeadOutcome,
  type RepositoryConfigurationImportOutcome,
} from "../../interpreter/repositoryConfiguration.ts";
import {
  nativeHttpError,
  nativeHttpMediaType,
  projectArtifactEncoding,
} from "../../contract/http.ts";
import {
  encodeConfigurationCursor,
  encodeDraftCursor,
  encodeExecutionCursor,
  encodeInventoryCursor,
  encodeLatestExecutionCursor,
  encodeNativeActionCursor,
  encodeNativeActionHistoryCursor,
  encodeTicketActivityCursor,
  encodeTicketNumberCursor,
} from "./contract.ts";
import {
  encodeDispatchViewResponse,
  encodeNotificationsResponse,
  encodeOperationResponse,
  encodeProjectInventoryResponse,
  encodeProposalSubmissionResponse,
} from "./codecs.ts";

import type {
  PersonalRunnerAllowed,
  PersonalRunnerCredentials,
  PersonalRunnerDeregistered,
  PersonalRunnerDisallowed,
  PersonalRunnerRead,
  PersonalRunnerTokenRedeemed,
  WorkerPoolTokenMinted,
} from "../../interpreter/personalRunnerRegistration.ts";
import type {
  ChatHostCredentials,
  ChatHostDeregistered,
  ChatHostRead,
} from "../../interpreter/chatHostRegistration.ts";
import type { ExecutionPlacementView } from "../../interpreter/executionPlacement.ts";
import type {
  PlacementRead,
  PlacementWritten,
} from "../../interpreter/placementRoute.ts";
import type { ThreadLimitView } from "../../interpreter/threadLimit.ts";
import {
  sessionPlacementLeadCompatibility,
  sessionPlacementProjectRunnersCompatibility,
  type SessionPlacementView,
  type SessionPlacementWritten,
} from "../../interpreter/sessionPlacement.ts";
import type {
  AgentAccountPressed,
  AgentAccountRetired,
  AgentAccountTurnedOff,
  AgentAccountTurnedOn,
  AgentAccountView,
} from "../../interpreter/agentAccount.ts";
import type {
  OwnedTheme,
  OwnedThemeCreated,
  OwnedThemeDeleted,
  OwnedThemeWritten,
  ThemeChosen,
  ThemeContrastRefused,
} from "../../interpreter/appearance.ts";
import type { ThemeChoice } from "../../contract/appearance.ts";
import type {
  ProjectAppearanceView,
  ProjectThemeOverrideChosen,
  ProjectThemeView,
  ProjectThemeWritten,
} from "../../interpreter/projectAppearance.ts";
import type {
  ProjectImageNamed,
  ProjectImagesView,
} from "../../interpreter/projectImages.ts";
import type {
  AgentAccountsResponse,
  AgentPause,
  OwnedThemeResponse,
  OwnedThemesResponse,
  ThemeChoiceResponse,
  ProjectThemeResponse,
  ProjectAppearanceResponse,
  ProjectImagesResponse,
  ChatHostCredentialsResponse,
  ChatHostResponse,
  ExecutionPlacementResponse,
  PersonalRunnerCredentialsResponse,
  PersonalRunnerPermitResponse,
  PersonalRunnerResponse,
  ThreadLimitResponse,
  RunnerListedResponse,
  SessionPlacementResponse,
} from "../../contract/responses.ts";
import {
  agentAccountCredentialInUseCode,
  agentAccountCredentialsOffFullCode,
  deletionHeldCode,
  projectCreatedSchema,
  type ProjectCreatedResponse,
} from "../../contract/responses.ts";
import type { WorkerRunnerListed } from "../../interpreter/workerRunnerRelease.ts";

import type { ActionReportResponse } from "../../contract/actionReport.ts";
import type { ActionReported } from "../../interpreter/actionReport.ts";
import type { ActionApprovalsResponse } from "../../contract/actionApprovals.ts";
import type { ActionApprovalsRead } from "../../interpreter/actionApprovals.ts";
import type { TicketActionReachResponse } from "../../contract/actionReach.ts";
import type {
  ProjectAbilitiesResponse,
  RepositoryConfigurationHeadDeclaration,
  LandingQueuesResponse,
  TicketLandingsResponse,
} from "../../contract/responses.ts";
import { configurationRevisionDigest } from "../../interpreter/configurationDigest.ts";
import type { LandingQueues } from "../../interpreter/landingQueues.ts";
import type {
  UnrunDeleted,
  UnrunDeletionStanding,
} from "../../interpreter/unrunDeletion.ts";
import type { TicketLandings } from "../../interpreter/ticketLandings.ts";
import type {
  ActionReachRead,
  TicketActionReach,
} from "../../interpreter/ticketActionReach.ts";

export interface NativeHttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

function response(
  status: number,
  body: unknown,
  headers: Readonly<Record<string, string>> = {},
): NativeHttpResponse {
  return {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": nativeHttpMediaType,
      ...headers,
    },
    body,
  };
}

const clientFaultStatusMin = 400;
const clientFaultStatusMax = 499;

export const invalidRequestIssuesMax = 8;

export const invalidRequestReasonCharsMax = 1_024;

function invalidRequestIssueLine(issue: z.core.$ZodIssue): string {
  const at = issue.path.join(".");
  return at.length === 0 ? issue.message : `${at}: ${issue.message}`;
}

function invalidRequestReason(failure: unknown): string | undefined {
  const stated =
    failure instanceof z.ZodError
      ? failure.issues
          .slice(0, invalidRequestIssuesMax)
          .map(invalidRequestIssueLine)
          .join("\n")
      : failure instanceof RangeError
        ? failure.message
        : "";
  const points = [...stated];
  if (points.length === 0) return undefined;
  return points.slice(0, invalidRequestReasonCharsMax).join("");
}

function invalidRequest(status: number, reason?: string): NativeHttpResponse {
  return response(
    status,
    nativeHttpError("InvalidRequest", reason ?? "The request is invalid."),
  );
}

function requestShapeFault(failure: unknown): boolean {
  return (
    failure instanceof RangeError ||
    failure instanceof TypeError ||
    failure instanceof z.ZodError
  );
}

function transportFaultField(failure: unknown, field: string): unknown {
  return typeof failure === "object" && failure !== null
    ? (failure as Readonly<Record<string, unknown>>)[field]
    : undefined;
}

function transportFaultStatus(failure: unknown): number | undefined {
  const status = transportFaultField(failure, "statusCode");
  return typeof status === "number" &&
    status >= clientFaultStatusMin &&
    status <= clientFaultStatusMax
    ? status
    : undefined;
}

const transportFaultReasons: ReadonlyMap<string, string> = new Map([
  [
    "FST_ERR_CTP_EMPTY_JSON_BODY",
    "The request body is empty, but its media type says it carries JSON.",
  ],
  [
    "FST_ERR_CTP_INVALID_JSON_BODY",
    "The request body could not be parsed as JSON.",
  ],
  [
    "FST_ERR_CTP_INVALID_MEDIA_TYPE",
    "The request media type is not one this route reads.",
  ],
  [
    "FST_ERR_CTP_INVALID_CONTENT_LENGTH",
    "The request body is not the length its content-length header gives.",
  ],
]);

function transportFaultReason(failure: unknown): string | undefined {
  const code = transportFaultField(failure, "code");
  return typeof code === "string" ? transportFaultReasons.get(code) : undefined;
}

export function failureResponse(failure: unknown): NativeHttpResponse {
  if (failure instanceof ProjectAccessUnavailable)
    return retry(503, authorityRetryAfterSeconds, "AuthorityUnavailable");
  if (failure instanceof AgreementStandingUnavailable)
    return agreementUnavailableResponse();
  const status = transportFaultStatus(failure);
  if (status === 413)
    return response(
      413,
      nativeHttpError("BodyTooLarge", "The request body is too large."),
    );
  if (status !== undefined)
    return invalidRequest(status, transportFaultReason(failure));
  if (requestShapeFault(failure))
    return invalidRequest(400, invalidRequestReason(failure));
  return response(
    500,
    nativeHttpError("InternalError", "The request could not be completed."),
  );
}

function operationPath(partition: Partition, operation: OperationId): string {
  return [
    "/api/v1/tenants",
    encodeURIComponent(partition.tenant),
    "projects",
    encodeURIComponent(partition.project),
    "operations",
    encodeURIComponent(operation),
  ].join("/");
}

export const authorityRetryAfterSeconds = 1;

function retry(
  status: number,
  seconds: number,
  code: string,
): NativeHttpResponse {
  return response(
    status,
    nativeHttpError(code, "The request can be retried."),
    {
      "retry-after": String(seconds),
    },
  );
}

function acceptedResponse(
  partition: Partition,
  accepted: Accepted,
): NativeHttpResponse {
  switch (accepted.accepted) {
    case "Accepted":
    case "Original":
      return response(
        202,
        encodeProposalSubmissionResponse({
          operation: accepted.operation.operation,
          state: accepted.operation.state,
        }),
        {
          location: operationPath(partition, accepted.operation.operation),
        },
      );
    case "IdempotencyConflict":
      return response(
        409,
        nativeHttpError(
          "IdempotencyConflict",
          "The idempotency key conflicts.",
        ),
      );
    case "InvalidCommand":
      return response(
        422,
        nativeHttpError("InvalidMutation", "The mutation was not accepted."),
      );
    case "Backpressure":
      return retry(429, accepted.retryAfterSeconds, "MailboxBackpressure");
    case "Unavailable":
      return retry(503, accepted.retryAfterSeconds, "MailboxUnavailable");
    case "NotAdmitted":
      return response(
        409,
        nativeHttpError("MutationNotAdmitted", "The mutation is not admitted."),
      );
  }
}

export function submissionResponse(
  partition: Partition,
  result: NativeSubmissionResult,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Backlogged":
      return retry(429, result.retryAfterSeconds, "DispatchBacklog");
    case "ProgramSkipsPlannedEvaluations":
      return response(
        403,
        nativeHttpError(
          programSkipsPlannedEvaluationsCode,
          "The draft's program runs less than its configuration plans: it leaves out the plan's last stages, or an evaluator of a stage it keeps, or, over a plan its overrides replace or add, it runs some workload at fewer positions than the catalog's plan for its selection, or the catalog's default where the catalog holds no plan of that name. Releasing it needs the project's skip_planned_evaluations permit, which its administrators hold. Revise the program to run the whole plan, or have someone holding the permit release it. A program keeping a later stage of the plan and leaving out an earlier one is refused whoever releases it, as ProgramStageOutOfPosition.",
        ),
      );
    case "AnswerRefused":
      return nativeActionAnswerRefusalResponse(result.code);
    case "ApprovalRuleUnavailable":
      return retry(503, authorityRetryAfterSeconds, "ApprovalRuleUnavailable");
    case "Authorized":
      return acceptedResponse(partition, result.acceptance);
    default:
      return assertNever(result);
  }
}

function nativeActionAnswerRefusalResponse(
  code: NativeActionAnswerRefusalCode,
): NativeHttpResponse {
  switch (code) {
    case "ApproverNotAPerson":
      return response(
        403,
        nativeHttpError(
          code,
          "An evaluation approval is answered by a person, never by an agent or through a session.",
        ),
      );
    case "NotAnApprover":
      return response(
        403,
        nativeHttpError(
          code,
          "The approvers of the approval's rule in force, as the ticket was released with them, do not name you.",
        ),
      );
    case "ShownDocumentUnavailable":
      return response(
        409,
        nativeHttpError(
          code,
          "The approval's document is absent or too large to show, so it may be rejected and not approved.",
        ),
      );
    case "ChangesUnclassified":
      return response(
        409,
        nativeHttpError(
          code,
          "The approval's destructive rule is in force and its change summary is absent or unreadable, so the change cannot be classified: it may be rejected and not approved.",
        ),
      );
    case "FeedbackNotAsked":
      return response(
        422,
        nativeHttpError(
          code,
          "Only an answer to an evaluation approval carries feedback.",
        ),
      );
    case "RejectionWithoutFeedback":
      return response(
        422,
        nativeHttpError(
          code,
          "Rejecting the work needs feedback saying what is wrong with it.",
        ),
      );
    default:
      return assertNever(code);
  }
}

export function operationResponse(
  resource: OperationResource | undefined,
): NativeHttpResponse {
  return resource === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, encodeOperationResponse(resource));
}

export function projectResponse(result: ProjectRead): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Behind":
      return response(409, {
        ...nativeHttpError(
          "ProjectionBehind",
          "The projection has not reached the required sequence.",
        ),
        observedSequence: result.observedSequence,
      });
    case "Found":
      return response(200, {
        partition: result.project.partition,
        sequence: result.project.sequence,
        tickets: result.project.tickets,
        ...(result.project.nextAfter === undefined
          ? {}
          : { nextAfter: result.project.nextAfter }),
        ...(result.project.nextRecentActivityAfter === undefined
          ? {}
          : {
              nextCursor: encodeTicketActivityCursor(
                result.project.partition,
                result.project.nextRecentActivityAfter,
              ),
            }),
        ...(result.project.nextNumberAfter === undefined
          ? {}
          : {
              nextCursor: encodeTicketNumberCursor(
                result.project.partition,
                result.project.nextNumberAfter,
              ),
            }),
        ...(result.project.matched === undefined
          ? {}
          : { matched: result.project.matched }),
      });
  }
}

export function projectEntryResponse(result: ProjectRead): NativeHttpResponse {
  return result.result === "Found"
    ? response(200, result.project.partition)
    : response(404, nativeHttpError("NotFound", "Resource not found."));
}

export function ticketResponse(
  resource: TicketResource | undefined,
): NativeHttpResponse {
  return resource === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, resource);
}

export function ticketNativeActionsResponse(
  actions: readonly TicketNativeAction[] | undefined,
): NativeHttpResponse {
  return actions === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, { actions });
}

export function nativeActionsResponse(
  partition: Partition,
  result: AuthorizedResult<NativeActionPage>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        actions: result.value.actions,
        ...(result.value.nextAfter === undefined
          ? {}
          : {
              nextCursor: encodeNativeActionCursor(
                partition,
                result.value.nextAfter,
              ),
            }),
      });
}

export function ticketNativeActionHistoryResponse(
  partition: Partition,
  ticket: TicketId,
  page: TicketNativeActionHistoryPage | undefined,
): NativeHttpResponse {
  return page === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        actions: page.actions,
        ...(page.nextAfter === undefined
          ? {}
          : {
              nextCursor: encodeNativeActionHistoryCursor(partition, {
                ticket,
                ...page.nextAfter,
              }),
            }),
      });
}

export function operationalStatusResponse(
  result: AuthorizedResult<ProjectOperationalStatus>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, result.value);
}

export function hostedRunsResponse(
  result: AuthorizedResult<boolean>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, { granted: result.value });
}

export function projectAbilitiesResponse(
  result: AuthorizedResult<ProjectAbilitiesResponse>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, result.value);
}

function selectorProjectSettingsBody(
  settings: SelectorProjectSettingsRecord,
): unknown {
  return {
    partition: settings.partition,
    revision: settings.revision,
    overrides: settings.overrides,
    effective: settings.effective,
  };
}

export function selectorProjectSettingsResponse(
  result: SelectorProjectSettingsRead,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, selectorProjectSettingsBody(result.settings));
}

function selectorProjectSettingsRefusal(
  refusal: SelectorProjectSettingsRefusal,
): NativeHttpResponse {
  switch (refusal) {
    case "SettingsWriteContended":
      return retry(503, 1, refusal);
    default:
      return assertNever(refusal);
  }
}

export function selectorProjectSettingsWriteResponse(
  result: SelectorProjectSettingsWritten,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Conflict":
      return response(409, {
        ...nativeHttpError(
          "SettingsRevisionConflict",
          "The selector settings moved under this write.",
        ),
        settings: selectorProjectSettingsBody(result.settings),
        ...(result.movedBy === undefined ? {} : { movedBy: result.movedBy }),
      });
    case "Refused":
      return selectorProjectSettingsRefusal(result.refusal);
    case "Written":
      return response(200, selectorProjectSettingsBody(result.settings));
    default:
      return assertNever(result);
  }
}

export function selectorSettingsHistoryResponse(
  result: SelectorProjectSettingsHistoryRead,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, { revisions: result.revisions });
}

export function executionsResponse(
  partition: Partition,
  result: AuthorizedResult<ExecutionPage>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        executions: result.value.executions,
        ...(result.value.nextAfter === undefined
          ? {}
          : {
              nextCursor: encodeExecutionCursor(
                partition,
                result.value.nextAfter,
              ),
            }),
      });
}

export function latestExecutionsResponse(
  partition: Partition,
  result: AuthorizedResult<LatestExecutionPage>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        executions: result.value.executions,
        ...(result.value.nextAfter === undefined
          ? {}
          : {
              nextCursor: encodeLatestExecutionCursor(
                partition,
                result.value.nextAfter,
              ),
            }),
      });
}

export function executionResponse(
  resource: ExecutionResource | undefined,
): NativeHttpResponse {
  return resource === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, resource);
}

export function executionSummaryResponse(
  summary: ExecutionSummary | undefined,
): NativeHttpResponse {
  return summary === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, summary);
}

export function outputContentResponse(
  result: OutputContentRead,
): NativeHttpResponse {
  switch (result.read) {
    case "Content":
      return response(200, result);
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "TooLarge":
      return response(413, {
        ...nativeHttpError(
          "OutputTooLarge",
          "The output is too large to preview.",
        ),
        bytes: result.bytes,
      });
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, "OutputUnavailable");
    case "Corrupt":
      return response(
        409,
        nativeHttpError("OutputCorrupt", "The output failed verification."),
      );
  }
}

export function projectArtifactUploadResponse(
  result: AuthorizedResult<ProjectArtifactUploaded>,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  const value = result.value;
  switch (value.uploaded) {
    case "Artifact":
      return response(201, { artifact: value.artifact, digest: value.digest });
    case "NotAnImage":
      return response(
        415,
        nativeHttpError(
          "UnsupportedMediaType" satisfies ProjectArtifactUploadRefusalCode,
          "The media type is not an admitted image type.",
        ),
      );
    case "Unavailable":
      return retry(503, value.retryAfterSeconds, artifactUnavailableCode);
  }
}

export function projectArtifactTooLargeResponse(
  bytesMax: number,
): NativeHttpResponse {
  return response(413, {
    ...nativeHttpError(
      "ArtifactTooLarge" satisfies ProjectArtifactUploadRefusalCode,
      "The artifact is too large.",
    ),
    bytesMax,
  });
}

export function projectArtifactReadResponse(
  result: ProjectArtifactFetched,
): NativeHttpResponse {
  switch (result.fetched) {
    case "Content":
      return response(
        200,
        {
          content: Buffer.from(result.content).toString(
            projectArtifactEncoding,
          ),
          mediaType: result.mediaType,
          encoding: projectArtifactEncoding,
        },
        { "x-content-type-options": "nosniff" },
      );
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, artifactUnavailableCode);
  }
}

export function runTurnsResponse(
  page: RunTurnsPage | undefined,
): NativeHttpResponse {
  return page === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, page);
}

export function runContextResponse(
  page: RunContextPage | undefined,
): NativeHttpResponse {
  return page === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, page);
}

export function runTranscriptResponse(
  result: RunTranscriptRead,
): NativeHttpResponse {
  switch (result.read) {
    case "Page":
      return response(200, result.page);
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, "TranscriptUnavailable");
    case "Corrupt":
      return response(
        409,
        nativeHttpError(
          "TranscriptCorrupt",
          "The transcript failed verification.",
        ),
      );
  }
}

export function runConfigurationResponse(
  result: RunConfigurationRead,
): NativeHttpResponse {
  switch (result.read) {
    case "Content":
      return response(200, result);
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, "ConfigurationUnavailable");
    case "Corrupt":
      return response(
        409,
        nativeHttpError(
          "ConfigurationCorrupt",
          "The configuration snapshot failed verification.",
        ),
      );
  }
}

export function runErrorResponse(
  result: RunEvidenceContentRead,
): NativeHttpResponse {
  switch (result.read) {
    case "Content":
      return response(200, result);
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, "RunErrorUnavailable");
    case "Corrupt":
      return response(
        409,
        nativeHttpError(
          "RunErrorCorrupt",
          "The error text failed verification.",
        ),
      );
  }
}

function cancellationFound(cancellation: Cancelled): NativeHttpResponse {
  switch (cancellation.cancelled) {
    case "Cancelled":
    case "AlreadyCancelled":
      return response(200, {
        operation: cancellation.operation.operation,
        state: cancellation.operation.state,
      });
    case "NotPending":
      return response(409, {
        ...nativeHttpError(
          "OperationNotPending",
          "The operation is no longer pending.",
        ),
        state: cancellation.state,
      });
    case "Unknown":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
  }
}

export function cancellationResponse(
  result: NativeCancellation,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Found":
      return cancellationFound(result.cancellation);
  }
}

export function notificationsResponse(
  result: AuthorizedResult<NotificationBatch>,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Authorized":
      return response(200, encodeNotificationsResponse(result.value));
  }
}

export function inventoryResponse(
  page: ProjectInventoryPage,
): NativeHttpResponse {
  return response(
    200,
    encodeProjectInventoryResponse({
      projects: page.projects,
      ...(page.nextAfter === undefined
        ? {}
        : { nextCursor: encodeInventoryCursor(page.nextAfter) }),
    }),
  );
}

function resourcePath(
  partition: Partition,
  collection: string,
  identity: string | number,
): string {
  return [
    "/api/v1/tenants",
    encodeURIComponent(partition.tenant),
    "projects",
    encodeURIComponent(partition.project),
    collection,
    encodeURIComponent(String(identity)),
  ].join("/");
}

function briefBody(brief: DraftBrief): unknown {
  return {
    ...(brief.title === undefined ? {} : { title: brief.title }),
    intent: brief.intent,
    links: [...brief.links],
    images: [...brief.images],
    checks: [...brief.checks],
    ...(brief.repository === undefined ? {} : { repository: brief.repository }),
    ...(brief.branch === undefined ? {} : { branch: brief.branch }),
    ...(brief.finalization === undefined
      ? {}
      : { finalization: { ...brief.finalization } }),
  };
}

function draftBody(draft: DraftResource): Readonly<Record<string, unknown>> {
  return {
    partition: draft.partition,
    ticket: draft.ticket,
    authoringVersion: draft.authoringVersion,
    state: draft.state,
    ...(draft.releasedAuthoringVersion === undefined
      ? {}
      : { releasedAuthoringVersion: draft.releasedAuthoringVersion }),
    configurationRevision: draft.configurationRevision,
    ...(draft.configurationVersion === undefined
      ? {}
      : { configurationVersion: draft.configurationVersion }),
    authoring: {
      dependencies: [...draft.authoring.deps],
      program: draft.authoring.prog,
    },
    ...(draft.brief === undefined ? {} : { brief: briefBody(draft.brief) }),
    ...(draft.overrides === undefined ? {} : { overrides: draft.overrides }),
    ...(draft.selection === undefined ? {} : { selection: draft.selection }),
  };
}

export function configurationResponse(
  resource: ConfigurationRevisionResource | undefined,
): NativeHttpResponse {
  return resource === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, resource);
}

export function configurationsResponse(
  result: AuthorizedResult<ConfigurationPage>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        configurations: result.value.configurations,
        ...(result.value.nextAfter === undefined
          ? {}
          : {
              nextCursor: encodeConfigurationCursor(
                result.value.partition,
                result.value.nextAfter,
              ),
            }),
      });
}

export function forgeCredentialResponse(
  result: ForgeCredentialMinted,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    case "Authorized":
      return response(200, {
        token: result.value.token,
        expiresAtMs: result.value.expiresAtMs,
      });
    default:
      return assertNever(result);
  }
}

function runnerListedBody(runner: WorkerRunnerListed | undefined): {
  runner?: RunnerListedResponse;
} {
  return runner === undefined
    ? {}
    : {
        runner: {
          package: runner.package,
          version: runner.version,
          ...(runner.pinned === undefined ? {} : { pinned: runner.pinned }),
        },
      };
}

export function executionPlacementBody(
  view: ExecutionPlacementView,
): ExecutionPlacementResponse {
  return {
    work: view.routes.Work,
    evaluation: view.routes.Evaluation,
    choices: [...view.choices],
  };
}

export function sessionPlacementBody(
  view: SessionPlacementView,
): SessionPlacementResponse {
  return {
    thread: view.routes.Thread,
    lead: sessionPlacementLeadCompatibility.lead,
    leadOffering: sessionPlacementLeadCompatibility.leadOffering,
    leadOfferings: [...sessionPlacementLeadCompatibility.leadOfferings],
    choices: [...view.choices],
    runners: {
      mine: view.runners.mine,
      inquiry: view.runners.inquiry,
      project: sessionPlacementProjectRunnersCompatibility,
    },
  };
}

export function placementReadResponse<View>(
  result: PlacementRead<View>,
  body: (view: View) => unknown,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, body(result.view));
    default:
      return assertNever(result);
  }
}

function hostedRunsRefused(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      hostedRunsNotGrantedCode,
      "The tenant has not granted this caller hosted runs.",
    ),
  );
}

function noRunnerRefused(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      noRunnerCode,
      "This caller has registered no runner on the project.",
    ),
  );
}

export function placementWriteResponse<View>(
  result: PlacementWritten<View>,
  body: (view: View) => unknown,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "HostedRunsNotGranted":
      return hostedRunsRefused();
    case "Written":
    case "Unchanged":
      return response(200, body(result.view));
    default:
      return assertNever(result);
  }
}

export function sessionPlacementWriteResponse(
  result: SessionPlacementWritten,
): NativeHttpResponse {
  return placementWriteResponse(result, sessionPlacementBody);
}

function noContent(): NativeHttpResponse {
  return {
    status: 204,
    headers: { "cache-control": "no-store" },
    body: undefined,
  };
}

export function personalRunnerTokenResponse(
  result: WorkerPoolTokenMinted,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "LimitReached":
      return response(
        409,
        nativeHttpError(
          "TokenLimitReached",
          "The caller already holds their bound of live registration tokens in this tenant.",
        ),
      );
    case "Minted":
      return response(201, {
        token: result.value.token,
        expiresAtMs: result.value.expiresAtMs,
      });
    default:
      return assertNever(result);
  }
}

function personalRunnerCredentialsBody(
  credentials: PersonalRunnerCredentials,
): PersonalRunnerCredentialsResponse {
  return {
    kind: "Personal",
    tenant: credentials.tenant,
    owner: credentials.owner,
    capabilities: [...credentials.capabilities],
    tokenUrl: credentials.tokenUrl,
    audience: credentials.audience,
    planeUrl: credentials.planeUrl,
    ...(credentials.registryHost === undefined
      ? {}
      : { registryHost: credentials.registryHost }),
    clientId: credentials.clientId,
    clientSecret: credentials.clientSecret,
  };
}

export function personalRunnerRedemptionResponse(
  result: PersonalRunnerTokenRedeemed,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "LimitReached":
      return response(
        409,
        nativeHttpError(
          "RunnerLimitReached",
          "The member already holds their bound of runners in this tenant; remove one and redeem the token again.",
        ),
      );
    case "Registered":
      return response(201, personalRunnerCredentialsBody(result.value));
    case "HostRegistered":
      return response(201, chatHostCredentialsBody(result.value));
    default:
      return assertNever(result);
  }
}

function chatHostCredentialsBody(
  credentials: ChatHostCredentials,
): ChatHostCredentialsResponse {
  return {
    kind: "ChatHost",
    tenant: credentials.tenant,
    owner: credentials.owner,
    tokenUrl: credentials.tokenUrl,
    audience: credentials.audience,
    planeUrl: credentials.planeUrl,
    ...(credentials.registryHost === undefined
      ? {}
      : { registryHost: credentials.registryHost }),
    clientId: credentials.clientId,
    clientSecret: credentials.clientSecret,
  };
}

export function chatHostResponse(result: ChatHostRead): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, {
        id: result.value.id,
        registeredAt: result.value.registeredAt,
        ...(result.value.polledAt === undefined
          ? {}
          : { polledAt: result.value.polledAt }),
        live: result.value.live,
        ...runnerListedBody(result.value.runner),
        ...(result.value.sessionCapabilities === undefined
          ? {}
          : { sessionCapabilities: [...result.value.sessionCapabilities] }),
      } satisfies ChatHostResponse);
    default:
      return assertNever(result);
  }
}

export function chatHostDeregisteredResponse(
  result: ChatHostDeregistered,
): NativeHttpResponse {
  switch (result) {
    case "Deregistered":
      return noContent();
    case "NotFound":
      return notFound();
    default:
      return assertNever(result);
  }
}

export function personalRunnerResponse(
  result: PersonalRunnerRead,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, {
        runners: result.value.runners.map((runner) => ({
          id: runner.id,
          capabilities: [...runner.capabilities],
          registeredAt: runner.registeredAt,
          ...(runner.polledAt === undefined
            ? {}
            : { polledAt: runner.polledAt }),
          live: runner.live,
          executionsLive: runner.executionsLive,
          ...runnerListedBody(runner.runner),
          held: runner.held.map(({ project, ticket, identity }) => ({
            project,
            ticket,
            identity,
          })),
          heldTruncated: runner.heldTruncated,
        })),
        projects: result.value.projects.map(
          ({ project, priority, waiting, waitingTruncated }) => ({
            project,
            priority,
            waiting,
            waitingTruncated,
          }),
        ),
        pauses: result.value.pauses.map(({ agent, pause }) => ({
          agent,
          pause: { ...pause, reasons: [...pause.reasons] },
        })),
      } satisfies PersonalRunnerResponse);
    default:
      return assertNever(result);
  }
}

export function personalRunnerPermitResponse(
  granted: boolean,
): NativeHttpResponse {
  return response(200, { granted } satisfies PersonalRunnerPermitResponse);
}

export function threadLimitBody(view: ThreadLimitView): ThreadLimitResponse {
  return { threadsMax: view.threadsMax, administers: view.administers };
}

function agentAccountsResponsePause(
  pause: AgentAccountView["credentials"][number]["pause"],
): { pause?: AgentPause } {
  return pause === undefined
    ? {}
    : { pause: { ...pause, reasons: [...pause.reasons] } };
}

function agentAccountsResponseHeldPause(
  pause: AgentAccountView["pause"],
): Pick<AgentAccountsResponse["accounts"][number], "pause"> {
  return pause === undefined
    ? {}
    : {
        pause: {
          ...pause,
          reasons: [...pause.reasons],
          credentials: [...pause.credentials],
        },
      };
}

export function agentAccountsResponse(
  accounts: readonly AgentAccountView[],
): NativeHttpResponse {
  return response(200, {
    accounts: accounts.map((account) => ({
      agent: account.agent,
      settings: { ...account.settings },
      readings: account.readings.map((reading) => ({ ...reading })),
      ...(account.limit === undefined ? {} : { limit: { ...account.limit } }),
      ...agentAccountsResponseHeldPause(account.pause),
      credentials: account.credentials.map((credential) => ({
        name: credential.name,
        readings: credential.readings.map((reading) => ({ ...reading })),
        ...agentAccountsResponsePause(credential.pause),
      })),
    })),
  } satisfies AgentAccountsResponse);
}

export function agentAccountPressedResponse(
  result: AgentAccountPressed,
): NativeHttpResponse {
  switch (result) {
    case "Pressed":
      return noContent();
    case "NotHardPaused":
      return response(
        409,
        nativeHttpError(
          "NotHardPaused",
          "No limit holds this agent of the account paused.",
        ),
      );
    default:
      return assertNever(result);
  }
}

export function agentAccountRetiredResponse(
  result: AgentAccountRetired,
): NativeHttpResponse {
  switch (result) {
    case "Retired":
      return noContent();
    case "NotHeld":
      return notFound();
    case "CredentialInUse":
      return response(
        409,
        nativeHttpError(
          agentAccountCredentialInUseCode,
          "A live runner of the account still names this credential.",
        ),
      );
    default:
      return assertNever(result);
  }
}

export function agentAccountTurnedOffResponse(
  result: AgentAccountTurnedOff,
): NativeHttpResponse {
  switch (result) {
    case "Off":
      return noContent();
    case "OffFull":
      return response(
        409,
        nativeHttpError(
          agentAccountCredentialsOffFullCode,
          "As many credentials of this agent as the account holds off are off.",
        ),
      );
    default:
      return assertNever(result);
  }
}

export function agentAccountTurnedOnResponse(
  result: AgentAccountTurnedOn,
): NativeHttpResponse {
  switch (result) {
    case "On":
      return noContent();
    case "NotOff":
      return notFound();
    default:
      return assertNever(result);
  }
}

export function agentAccountWrittenResponse(): NativeHttpResponse {
  return noContent();
}

const themeContrastRefusalPairsMax = 6;

function themeContrastRefusedResponse(
  refused: ThemeContrastRefused,
): NativeHttpResponse {
  const named = refused.failures
    .slice(0, themeContrastRefusalPairsMax)
    .map(
      (failure) =>
        `${failure.foreground} on ${failure.background} in ${failure.scheme} is ${failure.ratio.toFixed(2)}, under ${String(failure.ratioMin)}`,
    );
  const unnamed = refused.failures.length - named.length;
  return response(
    422,
    nativeHttpError(
      "ThemeContrastInsufficient",
      `The theme draws ${String(refused.failures.length)} pairs below the contrast they need: ${named.join("; ")}${unnamed > 0 ? `; and ${String(unnamed)} more` : ""}.`,
    ),
  );
}

function ownedThemeBody(theme: OwnedTheme): OwnedThemeResponse {
  return { theme: theme.theme, document: theme.document };
}

export function ownedThemesResponse(
  themes: readonly OwnedTheme[],
): NativeHttpResponse {
  return response(200, {
    themes: themes.map(ownedThemeBody),
  } satisfies OwnedThemesResponse);
}

export function ownedThemeResponse(
  theme: OwnedTheme | undefined,
): NativeHttpResponse {
  return theme === undefined
    ? notFound()
    : response(200, ownedThemeBody(theme));
}

export function ownedThemeCreatedResponse(
  result: OwnedThemeCreated,
): NativeHttpResponse {
  switch (result.result) {
    case "Created":
      return response(201, ownedThemeBody(result.theme));
    case "LimitReached":
      return response(
        409,
        nativeHttpError(
          "ThemeLimitReached",
          "The caller already owns their bound of themes.",
        ),
      );
    case "ContrastInsufficient":
      return themeContrastRefusedResponse(result);
    default:
      return assertNever(result);
  }
}

export function ownedThemeWrittenResponse(
  result: OwnedThemeWritten,
): NativeHttpResponse {
  switch (result.result) {
    case "Written":
      return noContent();
    case "NotFound":
      return notFound();
    case "ContrastInsufficient":
      return themeContrastRefusedResponse(result);
    default:
      return assertNever(result);
  }
}

export function ownedThemeDeletedResponse(
  result: OwnedThemeDeleted,
): NativeHttpResponse {
  switch (result) {
    case "Deleted":
      return noContent();
    case "NotFound":
      return notFound();
    default:
      return assertNever(result);
  }
}

export function themeChoiceResponse(
  choice: ThemeChoice | undefined,
): NativeHttpResponse {
  return response(200, {
    ...(choice === undefined ? {} : { choice: { ...choice } }),
  } satisfies ThemeChoiceResponse);
}

export function themeChosenResponse(result: ThemeChosen): NativeHttpResponse {
  switch (result) {
    case "Chosen":
      return noContent();
    case "ThemeNotFound":
      return response(
        422,
        nativeHttpError(
          "ThemeNotFound",
          "The choice names no theme the caller owns.",
        ),
      );
    default:
      return assertNever(result);
  }
}

export function projectThemeBody(view: ProjectThemeView): ProjectThemeResponse {
  return {
    ...(view.document === undefined ? {} : { document: view.document }),
    administers: view.administers,
  };
}

export function projectThemeWrittenResponse(
  result: ProjectThemeWritten,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "ContrastInsufficient":
      return themeContrastRefusedResponse(result);
    case "Written":
    case "Unchanged":
      return response(200, projectThemeBody(result.view));
    default:
      return assertNever(result);
  }
}

export function projectThemeOverrideBody(
  choice: ThemeChoice | undefined,
): ThemeChoiceResponse {
  return choice === undefined ? {} : { choice: { ...choice } };
}

export function projectThemeOverrideChosenResponse(
  result: ProjectThemeOverrideChosen,
): NativeHttpResponse {
  return result === "NotFound" ? notFound() : themeChosenResponse(result);
}

export function projectAppearanceBody(
  view: ProjectAppearanceView,
): ProjectAppearanceResponse {
  const { override, projectDefault, global } = view.layers;
  return {
    theme: view.theme,
    layer: view.layer,
    layers: {
      ...(override === undefined ? {} : { override: { ...override } }),
      ...(projectDefault === undefined ? {} : { projectDefault }),
      ...(global === undefined ? {} : { global: { ...global } }),
    },
  };
}

export function projectImagesBody(
  view: ProjectImagesView,
): ProjectImagesResponse {
  const { icon, banner } = view.images;
  return {
    ...(icon === undefined ? {} : { icon }),
    ...(banner === undefined ? {} : { banner }),
    administers: view.administers,
  };
}

function projectImageRefusal(
  code: ProjectImageRefusalCode,
  message: string,
  extra: Readonly<Record<string, number>> = {},
): NativeHttpResponse {
  return response(422, { ...nativeHttpError(code, message), ...extra });
}

export function projectImageNamedResponse(
  result: ProjectImageNamed,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "ImageNotFound":
      return projectImageRefusal(
        "ImageNotFound",
        "The project holds no such artifact.",
      );
    case "ImageTypeNotAdmitted":
      return projectImageRefusal(
        "ImageTypeNotAdmitted",
        "The artifact is not an image type a project's icon or banner may be.",
      );
    case "ImageTooLarge":
      return projectImageRefusal(
        "ImageTooLarge",
        "The artifact is too large for its role.",
        { bytesMax: result.bytesMax },
      );
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, artifactUnavailableCode);
    case "Written":
    case "Unchanged":
      return response(200, projectImagesBody(result.view));
    default:
      return assertNever(result);
  }
}

export function personalRunnerAllowedResponse(
  result: PersonalRunnerAllowed,
): NativeHttpResponse {
  switch (result) {
    case "Allowed":
      return noContent();
    case "NotFound":
      return notFound();
    case "LimitReached":
      return response(
        409,
        nativeHttpError(
          "AllowlistLimitReached",
          "The member's runners already serve their bound of projects.",
        ),
      );
    default:
      return assertNever(result);
  }
}

export function personalRunnerDisallowedResponse(
  result: PersonalRunnerDisallowed,
): NativeHttpResponse {
  switch (result) {
    case "Removed":
      return noContent();
    case "NotFound":
      return notFound();
    default:
      return assertNever(result);
  }
}

export function personalRunnerDeregisteredResponse(
  result: PersonalRunnerDeregistered,
): NativeHttpResponse {
  switch (result) {
    case "Deregistered":
      return noContent();
    case "NotFound":
      return notFound();
    default:
      return assertNever(result);
  }
}

export function actionReportResponse(
  result: ActionReported,
): NativeHttpResponse {
  switch (result.result) {
    case "Recorded":
    case "Repeated":
    case "Ignored": {
      const body: ActionReportResponse = { report: result.result };
      return response(200, body);
    }
    case "NotFound":
      return notFound();
    case "Refused":
      return response(
        422,
        nativeHttpError("ReportRefused", "The report could not be read."),
      );
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ReportUnavailable");
    default:
      return assertNever(result);
  }
}

export function actionApprovalsResponse(
  result: ActionApprovalsRead,
): NativeHttpResponse {
  switch (result.result) {
    case "Answered": {
      const { answer } = result;
      const body: ActionApprovalsResponse = {
        commit: answer.commit,
        approved: [...answer.approved],
        excluded: [...answer.excluded],
        complete: answer.complete,
      };
      return response(200, body);
    }
    case "NotFound":
      return notFound();
    case "CommitInvalid":
      return invalidRequest(
        400,
        "The commit is not a full lowercase hexadecimal object name.",
      );
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ApprovalsUnavailable");
    default:
      return assertNever(result);
  }
}

function ticketActionReachAction(
  read: ActionReachRead,
): TicketActionReachResponse["actions"][number] {
  const { mark } = read;
  const declared = { action: read.action, name: read.name };
  switch (mark.reach) {
    case "NotYet":
    case "Unknown":
      return { ...declared, reach: mark.reach, observation: null };
    case "Reached":
    case "Failed":
    case "RolledBack": {
      const { outcome, commit, observedAt, receivedAt, detail, link } =
        mark.observation;
      return {
        ...declared,
        reach: mark.reach,
        observation: {
          outcome,
          commit,
          receivedAt,
          ...(observedAt === undefined ? {} : { observedAt }),
          ...(detail === undefined ? {} : { detail }),
          ...(link === undefined ? {} : { link }),
        },
      };
    }
    default:
      return assertNever(mark);
  }
}

export function ticketActionReachResponse(
  reach: TicketActionReach | undefined,
): NativeHttpResponse {
  if (reach === undefined) return notFound();
  const body: TicketActionReachResponse =
    reach.landed === "Nowhere"
      ? { repository: null, commit: null, actions: [] }
      : {
          repository: reach.repository,
          commit: reach.commit,
          actions: reach.actions.map(ticketActionReachAction),
        };
  return response(200, body);
}

export function ticketLandingsResponse(
  landings: TicketLandings | undefined,
): NativeHttpResponse {
  if (landings === undefined) return notFound();
  const body: TicketLandingsResponse = {
    landings: [...landings.landings],
    truncated: landings.truncated,
    ...(landings.stacks === undefined
      ? {}
      : {
          stacks: {
            cycles: landings.stacks.cycles.map((cycle) =>
              cycle.prepared === "Stacked"
                ? { ...cycle, beneath: [...cycle.beneath] }
                : cycle,
            ),
            truncated: landings.stacks.truncated,
          },
        }),
  };
  return response(200, body);
}

export function landingQueuesResponse(
  read: LandingQueues | undefined,
): NativeHttpResponse {
  if (read === undefined) return notFound();
  const body: LandingQueuesResponse = {
    queues: read.queues.map((queue) => ({
      repository: queue.repository,
      ...(queue.target === undefined ? {} : { target: queue.target }),
      holder: Number(queue.holder),
      holderSince: queue.holderSince,
      holderPhase: queue.holderPhase,
      waiting: queue.waiting.map(Number),
    })),
    truncated: read.truncated,
  };
  return response(200, body);
}

function tenantResourcePath(
  tenant: TenantId,
  collection: string,
  identity: string,
): string {
  return [
    "/api/v1/tenants",
    encodeURIComponent(tenant),
    collection,
    encodeURIComponent(identity),
  ].join("/");
}

export function notFound(): NativeHttpResponse {
  return response(404, nativeHttpError("NotFound", "Resource not found."));
}

export function unrunDeletionStandingResponse<Holding extends string>(
  standing: UnrunDeletionStanding<Holding>,
): NativeHttpResponse {
  switch (standing.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, { held: standing.held });
    default:
      return assertNever(standing);
  }
}

export function unrunDeletedResponse<Holding extends string>(
  deleted: UnrunDeleted<Holding>,
): NativeHttpResponse {
  switch (deleted.result) {
    case "Deleted":
      return noContent();
    case "NotFound":
      return notFound();
    case "Held":
      return response(409, {
        ...nativeHttpError(
          deletionHeldCode,
          "It has run work, or holds what has, and is not deleted.",
        ),
        held: deleted.held,
      });
    default:
      return assertNever(deleted);
  }
}

export function sessionBearerRefusedResponse(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      "InsufficientScope",
      "A session bearer is not admitted to this route.",
    ),
    { "www-authenticate": 'Bearer error="insufficient_scope"' },
  );
}

export function accessTokenRefusedResponse(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      "InsufficientScope",
      "An access token is not admitted to this route.",
    ),
    { "www-authenticate": 'Bearer error="insufficient_scope"' },
  );
}

export function agreementRequiredResponse(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      agreementRequiredCode,
      "This deployment's policies must be agreed to in the console.",
    ),
  );
}

function agreementUnavailableResponse(): NativeHttpResponse {
  return response(
    503,
    nativeHttpError(
      "AuthorityUnavailable",
      "Agreement to this deployment's policies could not be checked.",
    ),
    { "retry-after": String(authorityRetryAfterSeconds) },
  );
}

export function accessTokenReadOnlyResponse(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError("InsufficientScope", "This access token may only read."),
    { "www-authenticate": 'Bearer error="insufficient_scope"' },
  );
}

function forgeNotConfigured(): NativeHttpResponse {
  return response(
    404,
    nativeHttpError(
      "ForgeNotConfigured",
      "This deployment names no such forge app.",
    ),
  );
}

export function forgeAppsResponse(result: ForgeAppsResult): NativeHttpResponse {
  switch (result.result) {
    case "Apps":
      return response(200, {
        apps: result.apps.map((app) => ({
          app: app.app,
          id: app.id,
          slug: app.slug,
          installUrl: app.installUrl,
        })),
        ...(result.authorization === undefined
          ? {}
          : {
              authorization: {
                clientId: result.authorization.clientId,
                authorizeUrl: result.authorization.authorizeUrl,
              },
            }),
      });
    case "NotConfigured":
      return forgeNotConfigured();
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    default:
      return assertNever(result);
  }
}

export function forgeAuthorizationResponse(
  result: ForgeAuthorizationResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Authorized":
      return response(200, {
        accounts: result.accounts.map((account) => ({
          account: account.account,
          accountKind: account.accountKind,
          proof: account.proof,
          apps: account.apps.map((app) => ({ app: app.app, claim: app.claim })),
        })),
        truncated: result.truncated,
      });
    case "Refused":
      return response(
        422,
        nativeHttpError(
          "AuthorizationRefused",
          "The forge did not accept the authorization.",
        ),
      );
    case "Spent":
      return response(
        502,
        nativeHttpError(
          "AuthorizationSpent",
          "The forge redeemed the authorization but could not be read.",
        ),
      );
    case "NotConfigured":
      return forgeNotConfigured();
    case "NotFound":
      return notFound();
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    default:
      return assertNever(result);
  }
}

export function forgeInstallationsResponse(
  result: ForgeInstallationsResult,
): NativeHttpResponse {
  return result.result === "Installations"
    ? response(200, {
        installations: result.installations,
        truncated: result.truncated,
      })
    : notFound();
}

export function forgeRepositoriesResponse(
  result: ForgeRepositoriesResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Repositories":
      return response(200, {
        repositories: result.repositories,
        truncated: result.truncated,
        selection: result.selection,
        ...(result.accountId === undefined
          ? {}
          : { accountId: result.accountId }),
      });
    case "NotConfigured":
      return forgeNotConfigured();
    case "NotFound":
      return notFound();
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    default:
      return assertNever(result);
  }
}

export function forgeInstallationPermissionsResponse(
  result: ForgeInstallationPermissionsResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Permissions":
      return response(200, {
        permissions: result.permissions,
        settingsUrl: result.settingsUrl,
      });
    case "NotConfigured":
      return forgeNotConfigured();
    case "NotFound":
      return notFound();
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    default:
      return assertNever(result);
  }
}

const projectNameInvalid: Readonly<
  Record<ProjectCreationField, { readonly code: string; readonly rule: string }>
> = {
  tenant: {
    code: "TenantNameInvalid",
    rule: `A tenant name is at most ${String(projectNameCharsMax)} lowercase letters, digits and hyphens, beginning and ending with a letter or digit.`,
  },
  project: {
    code: "ProjectNameInvalid",
    rule: `A project name is at most ${String(projectNameCharsMax)} lowercase letters, digits and hyphens, beginning and ending with a letter or digit.`,
  },
  name: {
    code: "ProjectDisplayNameInvalid",
    rule: `A project's display name is at most ${String(projectDisplayNameCharsMax)} characters once trimmed, is not empty, and holds no control character.`,
  },
};

function tenantCreationRefused(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      "TenantCreationNotPermitted",
      "The site does not permit this caller to create a tenant.",
    ),
  );
}

function projectCreatedBody(project: NamedPartition): ProjectCreatedResponse {
  return projectCreatedSchema.parse(project);
}

export function projectCreationResponse(
  result: ProjectCreationResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Created":
      return response(201, projectCreatedBody(result.project), {
        location: tenantResourcePath(
          result.project.tenant,
          "projects",
          result.project.project,
        ),
      });
    case "AlreadyCreated":
      return response(200, projectCreatedBody(result.project));
    case "ProjectExists":
      return response(
        409,
        nativeHttpError(
          "ProjectExists",
          "The tenant already has a project of that name.",
        ),
      );
    case "TenantTaken":
      return response(
        409,
        nativeHttpError("TenantTaken", "Another principal holds the tenant."),
      );
    case "OperationConflict":
      return response(
        409,
        nativeHttpError(
          "OperationConflict",
          "The operation identity names a different request.",
        ),
      );
    case "NameInvalid":
      return response(
        422,
        nativeHttpError(
          projectNameInvalid[result.field].code,
          projectNameInvalid[result.field].rule,
        ),
      );
    case "TenantCreationNotPermitted":
      return tenantCreationRefused();
    case "TenantReserved":
      return response(
        422,
        nativeHttpError(
          "TenantNameReserved",
          `A new tenant may not be named ${reservedTenantNames.join(", ")}.`,
        ),
      );
    case "NotConfigured":
      return response(
        404,
        nativeHttpError(
          "ProjectCreationNotConfigured",
          "This deployment creates no projects.",
        ),
      );
    default:
      return assertNever(result);
  }
}

function projectRepositoryBody<
  Bound extends { readonly landing: RepositoryFinalization },
>(
  bound: Bound,
): Omit<Bound, "landing"> & {
  readonly landing: { readonly mode: BriefFinalizationMode };
  readonly finalization: RepositoryFinalization;
} {
  return {
    ...bound,
    landing: { mode: briefFinalizationModeOf(bound.landing) },
    finalization: bound.landing,
  };
}

export function projectRepositoryBindResponse(
  partition: Partition,
  result: ProjectRepositoryBindResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Bound":
      return response(
        201,
        {
          ...projectRepositoryBody({
            repository: result.repository,
            landing: result.landing,
          }),
          configurations: result.configurations,
          ...(result.workerReach === undefined
            ? {}
            : { workerReach: result.workerReach }),
        },
        {
          location: resourcePath(partition, "repositories", result.repository),
        },
      );
    case "AlreadyBound":
      return response(200, { repository: result.repository });
    case "NotInstalled":
      return response(
        422,
        nativeHttpError(
          "RepositoryNotInstalled",
          "No claimed installation grants the repository.",
        ),
      );
    case "OperationConflict":
      return response(
        409,
        nativeHttpError(
          "OperationConflict",
          "The operation identity names a different request.",
        ),
      );
    case "BoundElsewhere":
      return response(
        409,
        nativeHttpError(
          "RepositoryBound",
          "The repository is bound to another project.",
        ),
      );
    case "EpochChanged":
      return retry(503, authorityRetryAfterSeconds, "RecoveryEpochChanged");
    case "NotFound":
      return notFound();
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    default:
      return assertNever(result);
  }
}

export function projectRepositoriesResponse(
  result: ProjectRepositoriesResult,
): NativeHttpResponse {
  return result.result === "Repositories"
    ? response(200, {
        repositories: result.repositories.map(projectRepositoryBody),
      })
    : notFound();
}

export function projectRepositoryLandingResponse(
  result: ProjectRepositoryLandingResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Written":
      return response(200, {
        repository: projectRepositoryBody(result.repository),
      });
    case "LandingMoved":
      return response(409, {
        ...nativeHttpError(
          "RepositoryLandingMoved",
          "The repository's settings are not the ones this write was made against.",
        ),
        repository: projectRepositoryBody(result.repository),
      });
    case "NotBound":
    case "NotFound":
      return notFound();
    case "Unavailable":
      return retry(
        503,
        authorityRetryAfterSeconds,
        "RepositoryLandingContended",
      );
    default:
      return assertNever(result);
  }
}

export function projectRepositoryRetirementResponse(
  result: ProjectRepositoryRetirementResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Retired":
      return response(200, {
        repository: projectRepositoryBody(result.repository),
      });
    case "NotBound":
    case "NotFound":
      return notFound();
    case "Unavailable":
      return retry(
        503,
        authorityRetryAfterSeconds,
        "RepositoryRetirementContended",
      );
    default:
      return assertNever(result);
  }
}

export function projectRepositoryConfigureResponse(
  result: ProjectRepositoryConfigureResult,
): NativeHttpResponse {
  switch (result.result) {
    case "Configurations":
      return response(200, {
        repository: result.repository,
        configurations: result.configurations,
      });
    case "Retired":
      return response(
        409,
        nativeHttpError(
          "RepositoryRetired",
          "The repository's binding is retired; bind it again to configure it.",
        ),
      );
    case "NotBound":
    case "NotFound":
      return notFound();
    default:
      return assertNever(result);
  }
}

export function repositoryConfigurationImportResponse(
  result: RepositoryConfigurationImportOutcome,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
    case "RepositoryAbsent":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "SnapshotAbsent":
      return result.absent === "Commit"
        ? response(404, nativeHttpError("NotFound", "Resource not found."))
        : response(422, {
            ...nativeHttpError(
              "RepositoryConfigurationsAbsent",
              "The commit declares no configurations.",
            ),
            ...repositoryConfigurationIgnoredField(result.ignored),
          });
    case "Unavailable":
      return retry(503, 1, "RepositoryUnavailable");
    case "SnapshotRefused":
      return response(
        422,
        nativeHttpError(
          "RepositorySnapshotRefused",
          "The snapshot was refused.",
        ),
      );
    case "DeclarationsRefused":
      return response(422, {
        ...nativeHttpError(
          "RepositoryConfigurationsRefused",
          "The repository configurations were refused.",
        ),
        faults: result.faults,
      });
    case "IdentityConflict":
      return response(
        409,
        nativeHttpError(
          "ConfigurationIdentityConflict",
          "The configuration identity conflicts.",
        ),
      );
    case "StaleBinding":
      return response(
        409,
        nativeHttpError(
          "RepositoryBindingChanged",
          "The repository binding changed.",
        ),
      );
    case "Imported":
      return response(200, { imported: true });
    default:
      return assertNever(result);
  }
}

function repositoryConfigurationHeadDeclarations(
  declarations: readonly RepositoryConfigurationDeclaration[],
): readonly RepositoryConfigurationHeadDeclaration[] {
  return declarations.map((declaration) => ({
    name: declaration.name,
    path: declaration.path,
    revision: declaration.revision,
    canonical: declaration.canonical,
    digest: configurationRevisionDigest(declaration.canonical),
    ...(Object.keys(declaration.workloadPaths).length === 0
      ? {}
      : { workloadPaths: declaration.workloadPaths }),
  }));
}

export function repositoryConfigurationHeadResponse(
  result: RepositoryConfigurationHeadOutcome,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
    case "RepositoryAbsent":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, 1, "RepositoryUnavailable");
    case "BranchAbsent":
      return response(200, { head: { state: "BranchAbsent" } });
    case "Read": {
      const at = { branch: result.branch, commit: result.commit };
      const { read } = result;
      switch (read.result) {
        case "SnapshotAbsent":
          return response(200, {
            head:
              read.absent === "Commit"
                ? { state: "CommitAbsent", ...at }
                : {
                    state: "ConfigurationsAbsent",
                    ...at,
                    ...repositoryConfigurationIgnoredField(read.ignored),
                  },
          });
        case "SnapshotRefused":
          return response(200, {
            head: { state: "SnapshotRefused", ...at, refused: read.refused },
          });
        case "DeclarationsRefused":
          return response(200, {
            head: {
              state: "ConfigurationsRefused",
              ...at,
              faults: read.faults,
            },
          });
        case "Ready":
          return response(200, {
            head: {
              state: "Ready",
              ...at,
              configurations: repositoryConfigurationHeadDeclarations(
                read.declarations,
              ),
            },
          });
        default:
          return assertNever(read);
      }
    }
    default:
      return assertNever(result);
  }
}

export function draftResponse(
  resource: DraftResource | undefined,
): NativeHttpResponse {
  return resource === undefined
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, draftBody(resource));
}

export function draftsResponse(
  result: AuthorizedResult<DraftPage>,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  const page = result.value;
  return response(200, {
    drafts: page.drafts.map(draftBody),
    ...(page.nextCursor === undefined
      ? {}
      : { nextCursor: encodeDraftCursor(page.partition, page.nextCursor) }),
    more: page.more,
  });
}

export function draftInitializationResponse(
  result: AuthorizedResult<DraftInitializationRead>,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  const initialized = result.value;
  if (initialized.initialized === "ConfigurationNotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  if (initialized.initialized === "ConfigurationIncomplete")
    return response(
      409,
      nativeHttpError(
        "ConfigurationIncomplete",
        "The configuration is not ready.",
      ),
    );
  if (initialized.initialized === "PolicyUnavailable")
    return retry(503, 1, "DraftInitializationUnavailable");
  if (initialized.initialized === "SelectionUnknown")
    return response(
      409,
      nativeHttpError(
        "SelectionUnknown",
        "The selection names nothing the configuration holds.",
      ),
    );
  if (initialized.initialized === "ApprovalAsWork")
    return response(
      409,
      nativeHttpError(
        "ApprovalAsWork",
        "The selection names an approval as the work.",
      ),
    );
  const value = initialized.value;
  return response(200, {
    configuration: value.configuration,
    fence: {
      projectSequence: value.projectSequence,
      configurationDigest: value.configuration.digest,
    },
    defaults: {
      dependencies: [...value.defaults.deps],
      program: value.defaults.prog,
    },
    choices: value.choices,
    dependencyCandidates: value.dependencyCandidates,
    dependencyCandidatesTruncated: value.dependencyCandidatesTruncated,
    ...(value.commandedCheckStage === undefined
      ? {}
      : { commandedCheckStage: value.commandedCheckStage }),
    commandedCheckStageNote: value.commandedCheckStageNote,
  });
}

const draftLandingUnbranched = nativeHttpError(
  "LandingUnbranched",
  "The brief names no branch to open a pull request from.",
);

function draftWrittenBody(
  draft: DraftResource,
  landing: DraftLanding,
): unknown {
  return { ...draftBody(draft), landing };
}

function draftCreated(value: NativeDraftCreated): NativeHttpResponse {
  switch (value.created) {
    case "Created":
      return response(201, draftWrittenBody(value.draft, value.landing), {
        location: resourcePath(
          value.draft.partition,
          "drafts",
          value.draft.ticket,
        ),
      });
    case "ConfigurationNotFound":
    case "RepositoryNotBound":
    case "ArtifactNotBound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, value.retryAfterSeconds, "ArtifactUnavailable");
    case "LandingUnbranched":
      return response(422, draftLandingUnbranched);
    case "EpicUnavailable":
      return response(
        409,
        nativeHttpError(value.reason, epicRefusalMessage[value.reason]),
      );
    case "Stale":
      return response(409, {
        ...nativeHttpError(
          "DraftInitializationStale",
          "The draft initialization is stale.",
        ),
        currentProjectSequence: value.currentProjectSequence,
      });
    case "NotActive":
      return response(409, {
        ...nativeHttpError(
          "ProjectNotActive",
          "The project is not active, so it takes no new draft.",
        ),
        lifecycle: value.lifecycle,
      });
  }
}

export function draftCreationResponse(
  result: AuthorizedResult<NativeDraftCreated>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : draftCreated(result.value);
}

function draftRevised(value: NativeDraftRevised): NativeHttpResponse {
  switch (value.revised) {
    case "Revised":
      return response(200, draftWrittenBody(value.draft, value.landing));
    case "NotFound":
    case "ConfigurationNotFound":
    case "RepositoryNotBound":
    case "ArtifactNotBound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, value.retryAfterSeconds, "ArtifactUnavailable");
    case "LandingUnbranched":
      return response(422, draftLandingUnbranched);
    case "Stale":
      return response(409, {
        ...nativeHttpError("DraftChanged", "The draft has changed."),
        currentVersion: value.currentVersion,
      });
    case "NotDraft":
      return response(409, {
        ...nativeHttpError("DraftNotEditable", "The draft is not editable."),
        state: value.state,
      });
  }
}

export function draftRevisionResponse(
  result: AuthorizedResult<NativeDraftRevised>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : draftRevised(result.value);
}

function draftDeleted(value: DraftDeleted): NativeHttpResponse {
  switch (value.deleted) {
    case "Deleted":
      return response(200, draftBody(value.draft));
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Stale":
      return response(409, {
        ...nativeHttpError("DraftChanged", "The draft has changed."),
        currentVersion: value.currentVersion,
      });
    case "NotDraft":
      return response(409, {
        ...nativeHttpError("DraftNotEditable", "The draft is not editable."),
        state: value.state,
      });
  }
}

export function draftDeletionResponse(
  result: AuthorizedResult<DraftDeleted>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : draftDeleted(result.value);
}

export function dispatchViewResponse(
  result: AuthorizedResult<DispatchViewPage>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, encodeDispatchViewResponse(result.value));
}

function sessionTranscriptEntryBody(entry: SessionStoreEntry): unknown {
  return {
    ...(entry.uuid === undefined ? {} : { uuid: entry.uuid }),
    type: entry.type,
    ...(entry.timestamp === undefined ? {} : { timestamp: entry.timestamp }),
    ...(entry.message === undefined ? {} : { message: entry.message }),
  };
}

export function sessionTranscriptResponse(
  result: SessionTranscriptRead,
): NativeHttpResponse {
  switch (result.read) {
    case "Page":
      return response(200, {
        ...result.page,
        entries: result.page.entries.map(sessionTranscriptEntryBody),
      });
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Unavailable":
      return retry(503, result.retryAfterSeconds, "TranscriptUnavailable");
  }
}

export function sessionContextResponse(
  result: SessionContextPageRead,
): NativeHttpResponse {
  return result.read === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, result.page);
}

export function inboxResponse(
  result: AuthorizedResult<ProjectInboxPage>,
  partition: Partition,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  const page = result.value;
  return response(200, {
    entries: page.entries,
    count: page.count,
    more: page.nextAfter !== undefined,
    ...(page.nextAfter === undefined
      ? {}
      : { nextCursor: encodeTicketActivityCursor(partition, page.nextAfter) }),
  });
}

function threadTurnBody(turn: ThreadTurnRecord): unknown {
  return {
    turn: turn.turn,
    ordinal: turn.ordinal,
    inputKind: turn.inputKind,
    state: turn.state,
    input: turn.input,
    ...(turn.result === undefined ? {} : { result: turn.result }),
    ...(turn.failure === undefined ? {} : { failure: turn.failure }),
    ...(turn.measured === undefined
      ? {}
      : {
          model: turn.measured.model,
          tokens: turn.measured.tokens,
          costMicros: turn.measured.costMicros,
          durationMs: turn.measured.durationMs,
          tools: turn.measured.tools,
        }),
    ...(turn.batchFirst === undefined ? {} : { batchFirst: turn.batchFirst }),
    ...(turn.batchLast === undefined ? {} : { batchLast: turn.batchLast }),
  };
}

export function threadsResponse(result: ThreadsRead): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, { threads: result.threads });
}

export function threadResponse(result: ThreadRead): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        ...result.thread,
        turns: result.turns.map(threadTurnBody),
        ...(result.nextBefore === undefined
          ? {}
          : { nextBefore: result.nextBefore }),
        streams: result.streams,
        ...(result.jobsStanding ? { jobsStanding: true } : {}),
        ...(result.chatHostCapabilities === undefined
          ? {}
          : { chatHostCapabilities: result.chatHostCapabilities }),
      });
}

export function openThreadResponse(
  partition: Partition,
  result: ThreadOpening,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  if (result.result === "HostedRunsNotGranted") return hostedRunsRefused();
  if (result.result === "NoRunner") return noRunnerRefused();
  if (result.result === "ThreadLimitReached")
    return response(409, {
      ...nativeHttpError(
        threadLimitReachedCode,
        "You hold as many open threads in this project as your limit allows.",
      ),
      threadsMax: result.threadsMax,
    });
  return response(result.result === "Opened" ? 201 : 200, result.thread, {
    location: resourcePath(partition, "threads", result.thread.session),
  });
}

export function chatAbilitiesResponse(
  abilities: ChatAbilitiesResponse,
): NativeHttpResponse {
  return response(200, abilities);
}

export function chatThreadsResponse(
  result: MemberChatThreadsRead,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, { threads: result.threads });
}

export function chatProjectsResponse(
  result: MemberChatProjectsRead,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, {
        projects: result.projects,
        ...(result.nextAfter === undefined
          ? {}
          : { nextAfter: result.nextAfter }),
      });
}

function chatNoHostRefused(): NativeHttpResponse {
  return response(
    403,
    nativeHttpError(
      noRunnerCode,
      "This caller has registered no chat host in the tenant.",
    ),
  );
}

export function chatThreadMessageResponse(
  result: ThreadMessageSent,
): NativeHttpResponse {
  return result.result === "NoRunner"
    ? chatNoHostRefused()
    : threadMessageResponse(result);
}

export function openChatThreadResponse(
  tenant: TenantId,
  result: ThreadOpening,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  if (result.result === "HostedRunsNotGranted") return hostedRunsRefused();
  if (result.result === "NoRunner") return chatNoHostRefused();
  if (result.result === "ThreadLimitReached")
    return response(409, {
      ...nativeHttpError(
        threadLimitReachedCode,
        "You hold as many open threads of your own as your limit allows.",
      ),
      threadsMax: result.threadsMax,
    });
  return response(result.result === "Opened" ? 201 : 200, result.thread, {
    location: [
      "/api/v1/tenants",
      encodeURIComponent(tenant),
      "chat/threads",
      encodeURIComponent(result.thread.session),
    ].join("/"),
  });
}

export function closeThreadResponse(result: ThreadClosing): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  return response(200, result.thread);
}

export function renameThreadResponse(
  result: ThreadRenaming,
): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  if (result.result === "NotYourThread")
    return response(
      403,
      nativeHttpError(
        threadMessageRefusalCode.NotYourThread,
        "The thread is not yours to rename.",
      ),
    );
  return response(200, result.thread);
}

export function hideThreadResponse(result: ThreadHiding): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  if (result.result === "NotYourThread")
    return response(
      403,
      nativeHttpError(
        threadMessageRefusalCode.NotYourThread,
        "The thread is not yours to hide.",
      ),
    );
  return response(200, result.thread);
}

const threadMessageRefusalCode: Readonly<
  Record<
    Exclude<
      ThreadMessageSent["result"],
      | "NotFound"
      | "HostedRunsNotGranted"
      | "NoRunner"
      | "Sent"
      | "AlreadySent"
      | "ImagesUnavailable"
    >,
    ThreadMessageRefusalCode
  >
> = {
  NotYourThread: "NotYourThread",
  Closed: "ThreadClosed",
  TooLarge: "ThreadTurnTooLarge",
  Backlogged: "ThreadBacklogged",
  ImageUnknown: "ThreadImageUnknown",
};

export function threadMessageResponse(
  result: ThreadMessageSent,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "HostedRunsNotGranted":
      return hostedRunsRefused();
    case "NoRunner":
      return noRunnerRefused();
    case "NotYourThread":
      return response(
        403,
        nativeHttpError(
          threadMessageRefusalCode.NotYourThread,
          "The thread is not yours to write.",
        ),
      );
    case "Closed":
      return response(
        409,
        nativeHttpError(
          threadMessageRefusalCode.Closed,
          "The thread takes no more turns.",
        ),
      );
    case "TooLarge":
      return response(400, {
        ...nativeHttpError(
          threadMessageRefusalCode.TooLarge,
          "The project's own context and this message do not fit one turn.",
        ),
        charsMax: result.charsMax,
      });
    case "Backlogged":
      return retry(
        429,
        result.retryAfterSeconds,
        threadMessageRefusalCode.Backlogged,
      );
    case "ImageUnknown":
      return response(
        400,
        nativeHttpError(
          threadMessageRefusalCode.ImageUnknown,
          "An image this message names is not one of this project's.",
        ),
      );
    case "ImagesUnavailable":
      return retry(503, result.retryAfterSeconds, artifactUnavailableCode);
    case "Sent":
    case "AlreadySent":
      return response(202, { turn: result.turn, ordinal: result.ordinal });
  }
}

export function threadTurnStopResponse(
  result: ThreadTurnStopping,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "NotYourThread":
      return response(
        403,
        nativeHttpError(
          threadMessageRefusalCode.NotYourThread,
          "The thread is not yours to stop.",
        ),
      );
    case "Closed":
      return response(
        409,
        nativeHttpError(
          threadMessageRefusalCode.Closed,
          "The thread takes no more turns.",
        ),
      );
    case "Stopped":
    case "AlreadyEnded":
      return response(200, { stopped: result.result });
  }
}

export function epicReadResponse<Value>(
  result: EpicRead<Value>,
): NativeHttpResponse {
  return result.result === "NotFound"
    ? response(404, nativeHttpError("NotFound", "Resource not found."))
    : response(200, result.value);
}

const epicRefusalMessage: Readonly<Record<EpicRefusal["reason"], string>> = {
  MissingEpic: "The project has no such epic.",
  StaleRevision: "The epic has been revised since the revision expected.",
  ArchivedEpic:
    "An epic kept archived keeps its tickets; unarchive it to change them.",
  EmptyTitle: "The title is empty.",
  LongTitle: "The title is longer than an epic's title may be.",
  LongSummary: "The summary is longer than an epic's summary may be.",
  ManyTickets: "The epic names more tickets than an epic may hold.",
  LargeContent: "The epic is larger than an epic may be.",
  UnknownTickets: "The epic names tickets the project does not have.",
};

export function epicWriteResponse(result: EpicWritten): NativeHttpResponse {
  if (result.result === "NotFound")
    return response(404, nativeHttpError("NotFound", "Resource not found."));
  if (result.result === "Forbidden")
    return response(
      403,
      nativeHttpError("Forbidden", "The caller may not write epics."),
    );
  const outcome = result.outcome;
  if (outcome.kind === "Saved")
    return response(200, { epic: outcome.epic, revision: outcome.revision });
  if (outcome.reason === "MissingEpic")
    return response(
      404,
      nativeHttpError(outcome.reason, epicRefusalMessage[outcome.reason]),
    );
  return response(409, {
    ...nativeHttpError(outcome.reason, epicRefusalMessage[outcome.reason]),
    ...(outcome.reason === "StaleRevision" ? { current: outcome.current } : {}),
    ...(outcome.reason === "UnknownTickets"
      ? { tickets: outcome.tickets }
      : {}),
  });
}

const ticketTakeRefusalMessage: Readonly<
  Record<TicketTakeRefusalCode, string>
> = {
  TakerNotAPerson:
    "A ticket is taken and returned by a person, never by an agent.",
  Unreleased: "A draft never released is its author's.",
  TicketDone: "The ticket is Done and runs nothing more.",
  TicketRevoked: "The ticket is Revoked and runs nothing more.",
  NotTaker: "Only the member who took the ticket may return it.",
};

export function ticketTakeResponse(
  result: TicketTakeWritten,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return response(404, nativeHttpError("NotFound", "Resource not found."));
    case "Forbidden":
      return response(
        403,
        nativeHttpError("Forbidden", "The caller may not take tickets."),
      );
    case "Refused":
      return response(
        result.reason === "TakerNotAPerson" ? 403 : 409,
        nativeHttpError(result.reason, ticketTakeRefusalMessage[result.reason]),
      );
    case "Written":
      return response(200, {
        outcome: result.outcome,
        ...(result.owner === undefined ? {} : { owner: result.owner }),
      });
  }
}

const proposalMergeRefusalMessage: Readonly<
  Record<ProposalMergeRefusal, string>
> = {
  Closed: "The pull request is closed without being merged.",
  Conflicting: "The pull request conflicts with its base.",
  Blocked:
    "The forge's own rules block the merge: a branch protection, a required review or check, or a draft.",
  Behind: "The pull request's base has moved past it.",
  HeadMoved:
    "The pull request's head was pushed after it was evaluated, so chuggy will not merge it.",
  NotMergeable: "The forge would not merge the pull request.",
  AppDenied: "The forge refused this deployment's app the merge.",
};

export function ticketProposalMergeResponse(
  result: TicketProposalMerged,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Forbidden":
      return response(
        403,
        nativeHttpError(
          proposalMergeForbiddenCode,
          "Merging a ticket's pull request needs the project's merge_proposals permit, which its administrators hold.",
        ),
      );
    case "Unavailable":
      return retry(503, authorityRetryAfterSeconds, "ForgeUnavailable");
    case "Merged":
      return response(200, {
        outcome: "Merged",
        ...(result.mergeCommit === undefined
          ? {}
          : { mergeCommit: result.mergeCommit }),
        ...(result.url === undefined ? {} : { url: result.url }),
      });
    case "Refused":
      return response(409, {
        ...nativeHttpError(
          proposalMergeRefusedCode,
          proposalMergeRefusalMessage[result.refused],
        ),
        refused: result.refused,
        ...(result.url === undefined ? {} : { url: result.url }),
      });
    default:
      return assertNever(result);
  }
}

function accessTokenBody(record: AccessTokenRecord): AccessTokenResponse {
  return {
    token: record.token,
    name: record.name,
    access: record.access,
    maker: record.maker,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}

export function accessTokensResponse(
  result: AccessTokensListed,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, {
        tokens: result.value.map(accessTokenBody),
      } satisfies AccessTokensResponse);
    default:
      return assertNever(result);
  }
}

export function accessTokenMintedResponse(
  result: AccessTokenMinted,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Forbidden":
      return response(
        403,
        nativeHttpError(
          accessTokenMintForbiddenCode,
          "Making an access token needs the project's make_access_tokens permit, which its administrators hold and so does a reader the tenant lets register a personal runner.",
        ),
      );
    case "LimitReached":
      return response(
        409,
        nativeHttpError(
          accessTokenLimitReachedCode,
          result.bound === "Held"
            ? "The caller holds as many access tokens in the project as they may."
            : "The project holds as many access tokens as it may.",
        ),
      );
    case "NameTaken":
      return response(
        409,
        nativeHttpError(
          accessTokenNameTakenCode,
          "The caller already holds an access token of that name in the project.",
        ),
      );
    case "Minted":
      return response(201, {
        ...accessTokenBody(result.value),
        secret: result.value.secret,
      } satisfies AccessTokenMintedResponse);
    default:
      return assertNever(result);
  }
}

export function accessTokenDeletedResponse(
  result: AccessTokenDeleted,
): NativeHttpResponse {
  switch (result) {
    case "Deleted":
      return noContent();
    case "NotFound":
      return notFound();
    default:
      return assertNever(result);
  }
}

function connectorStandingBody(
  standing: ProjectConnectorStanding,
): ConnectorStandingResponse {
  return { ...standing.connector, revision: standing.revision };
}

function connectorStale(standing: number | undefined): NativeHttpResponse {
  const refused = nativeHttpError(
    connectorStaleCode,
    "The connector's revision is not the one this request was made against.",
  );
  return response(409, {
    ...refused,
    ...(standing === undefined ? {} : { standing }),
  } satisfies ConnectorStaleResponse);
}

export function connectorsResponse(
  result: ProjectConnectorsListed,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, {
        connectors: result.connectors.map(connectorStandingBody),
      } satisfies ConnectorsResponse);
    default:
      return assertNever(result);
  }
}

export function connectorWrittenResponse(
  result: ProjectConnectorWritten,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Created":
    case "Changed":
      return response(
        result.result === "Created" ? 201 : 200,
        connectorStandingBody(result.standing),
      );
    case "Stale":
      return connectorStale(result.standing);
    case "LimitReached":
      return response(
        409,
        nativeHttpError(
          connectorLimitReachedCode,
          "The project holds as many connectors as it may.",
        ),
      );
    default:
      return assertNever(result);
  }
}

export function connectorRemovedResponse(
  result: ProjectConnectorRemoved,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Removed":
      return noContent();
    case "Absent":
      return response(
        404,
        nativeHttpError(
          connectorNotFoundCode,
          "The project holds no connector of that name.",
        ),
      );
    case "Stale":
      return connectorStale(result.standing);
    default:
      return assertNever(result);
  }
}

function connectorChangeBody(
  change: ProjectConnectorChange,
): ConnectorChangeResponse {
  const recorded = {
    change: change.change,
    changedAt: change.changedAt,
    author: change.authority,
  };
  return change.action === "Removed"
    ? { ...recorded, name: change.name, action: change.action }
    : { ...recorded, ...change.connector, action: change.action };
}

export function connectorHistoryResponse(
  result: ProjectConnectorHistoryRead,
): NativeHttpResponse {
  switch (result.result) {
    case "NotFound":
      return notFound();
    case "Found":
      return response(200, {
        changes: result.changes.map(connectorChangeBody),
        ...(result.next === undefined ? {} : { next: result.next }),
      } satisfies ConnectorHistoryResponse);
    default:
      return assertNever(result);
  }
}
