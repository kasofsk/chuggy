import {
  nativeHttpEndpoints,
  endpointPath,
  type EndpointParameters,
} from "../../../../src/contract/endpoints.ts";

import type {
  ConnectorHistoryResponse,
  ConnectorStandingResponse,
  ConnectorWriteRequest,
  ConnectorsResponse,
} from "../../../../src/contract/connectorAdministration.ts";
import { partitionPath } from "../../../../src/contract/http.ts";
import type {
  PartitionIdentity,
  ProjectImageRole,
} from "../../../../src/contract/http.ts";
import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import {
  ownedThemeSchema,
  agentAccountsResponseSchema,
  chatHostResponseSchema,
  configurationResponseSchema,
  configurationsResponseSchema,
  dispatchViewResponseSchema,
  draftInitializationResponseSchema,
  draftResponseSchema,
  draftsResponseSchema,
  executionPlacementResponseSchema,
  personalRunnerPermitResponseSchema,
  personalRunnerResponseSchema,
  projectDeletionResponseSchema,
  tenantDeletionResponseSchema,
  executionsResponseSchema,
  forgeAppsResponseSchema,
  forgeAuthorizationResponseSchema,
  forgeInstallationPermissionsResponseSchema,
  forgeInstallationsResponseSchema,
  forgeRepositoriesResponseSchema,
  operationAcceptanceSchema,
  operationResponseSchema,
  outputContentResponseSchema,
  projectArtifactResponseSchema,
  projectImagesResponseSchema,
  projectThemeResponseSchema,
  projectArtifactUploadedResponseSchema,
  projectCreatedSchema,
  projectInventoryResponseSchema,
  projectRepositoriesResponseSchema,
  projectRepositoryAlreadyBoundSchema,
  projectRepositoryBoundSchema,
  projectRepositoryConfiguredSchema,
  projectRepositoryLandingWrittenSchema,
  projectRepositoryRetiredSchema,
  projectResponseSchema,
  repositoryConfigurationImportedSchema,
  selectorProjectSettingsResponseSchema,
  selectorSettingsHistoryResponseSchema,
  sessionPlacementResponseSchema,
  ticketNativeActionsResponseSchema,
  ticketResponseSchema,
  workerPoolTokenResponseSchema,
} from "../../../../src/contract/responses.ts";
import type {
  AgentAccountsResponse,
  ProjectDeletionResponse,
  TenantDeletionResponse,
  ChatHostResponse,
  ConfigurationResponse,
  ConfigurationsResponse,
  DispatchViewResponse,
  DraftInitializationResponse,
  DraftResponse,
  DraftsResponse,
  ExecutionPlacementResponse,
  PersonalRunnerPermitResponse,
  PersonalRunnerResponse,
  ExecutionsResponse,
  ForgeAppsResponse,
  ForgeAuthorizationResponse,
  ForgeInstallationPermissionsResponse,
  ForgeInstallationsResponse,
  ForgeRepositoriesResponse,
  OperationAcceptance,
  OwnedThemeResponse,
  OperationResponse,
  OutputContentResponse,
  ProjectArtifactResponse,
  ProjectImagesResponse,
  ProjectThemeResponse,
  ProjectArtifactUploadedResponse,
  ProjectCreatedResponse,
  InventoryProject,
  ProjectInventoryResponse,
  ProjectRepositoriesResponse,
  ProjectRepositoryAlreadyBoundResponse,
  ProjectRepositoryBoundResponse,
  ProjectRepositoryConfiguredResponse,
  ProjectRepositoryResponse,
  ProjectResponse,
  SelectorProjectSettingsResponse,
  SelectorSettingsHistoryResponse,
  SessionPlacementResponse,
  TicketNativeActionsResponse,
  TicketResponse,
  WorkerPoolTokenResponse,
} from "../../../../src/contract/responses.ts";
import type { AccessTokenMintRequest } from "../../../../src/contract/accessToken.ts";
import type { epicWriteRequestSchema } from "../../../../src/contract/epics.ts";
import type {
  agentAccountSettingsSchema,
  draftCreationSchema,
  draftRevisionSchema,
  executionPlacementSchema,
  personalRunnerProjectSchema,
  forgeAuthorizationSchema,
  projectCreationSchema,
  projectRepositoryBindSchema,
  projectRepositoryConfigureSchema,
  projectRepositoryLandingSchema,
  projectRepositoryRetirementSchema,
  RegistrationTokenRequest,
  repositoryConfigurationImportSchema,
  selectorProjectSettingsSchema,
  sessionPlacementSchema,
  submissionSchema,
  threadMessageSchema,
  chatThreadMessageSchema,
  threadOfferReplyRequestSchema,
} from "../../../../src/contract/requests.ts";
import type {
  ThemeChoice,
  ThemeDocument,
} from "../../../../src/contract/appearance.ts";
import type {
  AccountAgent,
  PersonalRunnerPriority,
} from "../../../../src/contract/rosters.ts";
import type { z } from "zod";

import { apiRead } from "./apiRequest.ts";
import type {
  ApiBytes,
  ApiPorts,
  ApiRequest,
  ApiResult,
} from "./apiRequest.ts";

export const projectInventoryPagesMax = 32;

export const configurationPagesMax = 8;

type QueryValue = string | number | readonly string[] | undefined;

type Query = Readonly<Record<string, QueryValue>>;

function apiPath(base: string, query: Query = {}): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (typeof value === "string" || typeof value === "number")
      search.set(name, String(value));
    else for (const member of value) search.append(name, member);
  }
  const rendered = search.toString();
  return rendered === "" ? base : `${base}?${rendered}`;
}

function apiSegments(
  partition: PartitionIdentity,
  ...segments: readonly (string | number)[]
): string {
  return [
    partitionPath(partition),
    ...segments.map((segment) => encodeURIComponent(String(segment))),
  ].join("/");
}

export function apiGet<T>(
  ports: ApiPorts,
  path: string,
  parse: (value: unknown) => T,
  signal?: AbortSignal,
): Promise<ApiResult<T>> {
  const request: ApiRequest = {
    method: "GET",
    path,
    ...(signal ? { signal } : {}),
  };
  return apiRead(ports, request, parse);
}

interface ApiEndpoint<Value, Body, Path extends string> {
  readonly method: "GET" | "POST";
  readonly path: Path;
  readonly response: z.ZodType<Value>;
  readonly body?: z.ZodType<Body>;
}

interface ApiEndpointRequest<Body, Path extends string> {
  readonly parameters: EndpointParameters<Path>;
  readonly query?: Query;
  readonly body?: Body;
  readonly timeoutMs?: number;
}

function apiProjectEndpoint<
  Value,
  Body,
  Path extends string,
  Arguments extends unknown[],
>(
  endpoint: ApiEndpoint<Value, Body, Path>,
  input: (
    partition: PartitionIdentity,
    ...args: Arguments
  ) => ApiEndpointRequest<Body, Path>,
) {
  return apiScopedEndpoint(endpoint, input);
}

function apiTenantEndpoint<
  Value,
  Body,
  Path extends string,
  Arguments extends unknown[],
>(
  endpoint: ApiEndpoint<Value, Body, Path>,
  input: (tenant: string, ...args: Arguments) => ApiEndpointRequest<Body, Path>,
) {
  return apiScopedEndpoint(endpoint, input);
}

function apiScopedEndpoint<
  Value,
  Body,
  Path extends string,
  Scope,
  Arguments extends unknown[],
>(
  endpoint: ApiEndpoint<Value, Body, Path>,
  input: (scope: Scope, ...args: Arguments) => ApiEndpointRequest<Body, Path>,
) {
  return (
    ports: ApiPorts,
    scope: Scope,
    ...args: Arguments
  ): Promise<ApiResult<Value>> => {
    const request = input(scope, ...args);
    return apiRead(
      ports,
      {
        method: endpoint.method,
        path: apiPath(
          endpointPath(endpoint.path, request.parameters),
          request.query,
        ),
        ...(request.body === undefined ? {} : { body: request.body }),
        ...(request.timeoutMs === undefined
          ? {}
          : { timeoutMs: request.timeoutMs }),
      },
      (value) => endpoint.response.parse(value),
    );
  };
}

function apiFilled(
  route: string,
  params: Readonly<Record<string, string>>,
): string {
  let path = route;
  for (const [name, value] of Object.entries(params))
    path = path.replace(`:${name}`, encodeURIComponent(value));
  return path;
}

export function apiForgeApps(
  ports: ApiPorts,
): Promise<ApiResult<ForgeAppsResponse>> {
  return apiGet(ports, nativeHttpRoutes.forgeApps, (value) =>
    forgeAppsResponseSchema.parse(value),
  );
}

export function apiForgeInstallations(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<ForgeInstallationsResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.forgeInstallations, { tenant }),
    (value) => forgeInstallationsResponseSchema.parse(value),
  );
}

export function apiForgeAuthorization(
  ports: ApiPorts,
  tenant: string,
  grant: z.infer<typeof forgeAuthorizationSchema>,
): Promise<ApiResult<ForgeAuthorizationResponse>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiFilled(nativeHttpRoutes.forgeAuthorizations, { tenant }),
      body: grant,
    },
    (value) => forgeAuthorizationResponseSchema.parse(value),
  );
}

export function apiForgeInstallationRepositories(
  ports: ApiPorts,
  tenant: string,
  installationId: string,
): Promise<ApiResult<ForgeRepositoriesResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.forgeInstallationRepositories, {
      tenant,
      installationId,
    }),
    (value) => forgeRepositoriesResponseSchema.parse(value),
  );
}

export function apiForgeInstallationPermissions(
  ports: ApiPorts,
  tenant: string,
  installationId: string,
): Promise<ApiResult<ForgeInstallationPermissionsResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.forgeInstallationPermissions, {
      tenant,
      installationId,
    }),
    (value) => forgeInstallationPermissionsResponseSchema.parse(value),
  );
}

export function apiProjectRepositories(
  ports: ApiPorts,
  partition: PartitionIdentity,
  query: { readonly reach: boolean },
): Promise<ApiResult<ProjectRepositoriesResponse>> {
  return apiGet(
    ports,
    apiPath(apiSegments(partition, "repositories"), {
      reach: query.reach ? undefined : "false",
    }),
    (value) => projectRepositoriesResponseSchema.parse(value),
  );
}

export type ProjectRepositoryBindAnswer =
  ProjectRepositoryBoundResponse | ProjectRepositoryAlreadyBoundResponse;

const projectRepositoryBindAnswerSchema = projectRepositoryBoundSchema.or(
  projectRepositoryAlreadyBoundSchema,
);

export function apiBindProjectRepository(
  ports: ApiPorts,
  partition: PartitionIdentity,
  bind: z.infer<typeof projectRepositoryBindSchema>,
  operation: string,
): Promise<ApiResult<ProjectRepositoryBindAnswer>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiSegments(partition, "repositories"),
      body: bind,
      idempotencyKey: operation,
    },
    (value) => projectRepositoryBindAnswerSchema.parse(value),
  );
}

export function apiWriteProjectRepositoryLanding(
  ports: ApiPorts,
  partition: PartitionIdentity,
  written: z.infer<typeof projectRepositoryLandingSchema>,
): Promise<ApiResult<ProjectRepositoryResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "repositories", "landing"),
      body: written,
    },
    (value) => projectRepositoryLandingWrittenSchema.parse(value).repository,
  );
}

export function apiRetireProjectRepository(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: z.infer<typeof projectRepositoryRetirementSchema>,
): Promise<ApiResult<ProjectRepositoryResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "repositories", "retirement"),
      body: request,
    },
    (value) => projectRepositoryRetiredSchema.parse(value).repository,
  );
}

export function apiConfigureProjectRepository(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: z.infer<typeof projectRepositoryConfigureSchema>,
): Promise<ApiResult<ProjectRepositoryConfiguredResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "repositories", "configurations"),
      body: request,
    },
    (value) => projectRepositoryConfiguredSchema.parse(value),
  );
}

export function apiExecutionPlacement(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<ExecutionPlacementResponse>> {
  return apiGet(ports, apiSegments(partition, "execution-placement"), (value) =>
    executionPlacementResponseSchema.parse(value),
  );
}

export function apiWriteExecutionPlacement(
  ports: ApiPorts,
  partition: PartitionIdentity,
  written: z.infer<typeof executionPlacementSchema>,
): Promise<ApiResult<ExecutionPlacementResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "execution-placement"),
      body: written,
    },
    (value) => executionPlacementResponseSchema.parse(value),
  );
}

export function apiSessionPlacement(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<SessionPlacementResponse>> {
  return apiGet(ports, apiSegments(partition, "session-placement"), (value) =>
    sessionPlacementResponseSchema.parse(value),
  );
}

export function apiWriteSessionPlacement(
  ports: ApiPorts,
  partition: PartitionIdentity,
  written: z.infer<typeof sessionPlacementSchema>,
): Promise<ApiResult<SessionPlacementResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "session-placement"),
      body: written,
    },
    (value) => sessionPlacementResponseSchema.parse(value),
  );
}

export function apiPersonalRunnerPermit(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<PersonalRunnerPermitResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.personalRunnerPermit, { tenant }),
    (value) => personalRunnerPermitResponseSchema.parse(value),
  );
}

export function apiPersonalRunner(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<PersonalRunnerResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.personalRunner, { tenant }),
    (value) => personalRunnerResponseSchema.parse(value),
  );
}

export function apiMintPersonalRunnerToken(
  ports: ApiPorts,
  tenant: string,
  request: RegistrationTokenRequest,
): Promise<ApiResult<WorkerPoolTokenResponse>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiFilled(nativeHttpRoutes.personalRunnerRegistrationTokens, {
        tenant,
      }),
      body: request,
    },
    (value) => workerPoolTokenResponseSchema.parse(value),
  );
}

export function apiChatHost(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<ChatHostResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.chatHost, { tenant }),
    (value) => chatHostResponseSchema.parse(value),
  );
}

export function apiMintChatHostToken(
  ports: ApiPorts,
  tenant: string,
  request: RegistrationTokenRequest,
): Promise<ApiResult<WorkerPoolTokenResponse>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiFilled(nativeHttpRoutes.chatHostRegistrationTokens, { tenant }),
      body: request,
    },
    (value) => workerPoolTokenResponseSchema.parse(value),
  );
}

export function apiProjectDeletion(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<ProjectDeletionResponse>> {
  return apiGet(ports, apiSegments(partition, "deletion"), (value) =>
    projectDeletionResponseSchema.parse(value),
  );
}

export function apiDeleteProject(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    { method: "DELETE", path: apiSegments(partition, "deletion") },
    () => undefined,
  );
}

export function apiTenantDeletion(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<TenantDeletionResponse>> {
  return apiGet(
    ports,
    apiFilled(nativeHttpRoutes.tenantDeletion, { tenant }),
    (value) => tenantDeletionResponseSchema.parse(value),
  );
}

export function apiDeleteTenant(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiFilled(nativeHttpRoutes.tenantDeletion, { tenant }),
    },
    () => undefined,
  );
}

export function apiWriteThemeChoice(
  ports: ApiPorts,
  choice: ThemeChoice,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    { method: "PUT", path: nativeHttpRoutes.themeChoice, body: choice },
    () => undefined,
  );
}

export function apiCreateOwnTheme(
  ports: ApiPorts,
  document: ThemeDocument,
): Promise<ApiResult<OwnedThemeResponse>> {
  return apiRead(
    ports,
    { method: "POST", path: nativeHttpRoutes.ownThemes, body: document },
    (value) => ownedThemeSchema.parse(value),
  );
}

export function apiWriteOwnTheme(
  ports: ApiPorts,
  theme: number,
  document: ThemeDocument,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: endpointPath(nativeHttpRoutes.ownTheme, { theme }),
      body: document,
    },
    () => undefined,
  );
}

export function apiDeleteOwnTheme(
  ports: ApiPorts,
  theme: number,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: endpointPath(nativeHttpRoutes.ownTheme, { theme }),
    },
    () => undefined,
  );
}

export function apiWriteProjectThemeOverride(
  ports: ApiPorts,
  partition: PartitionIdentity,
  choice: ThemeChoice | undefined,
): Promise<ApiResult<undefined>> {
  const path = endpointPath(nativeHttpRoutes.projectThemeOverride, partition);
  return apiRead(
    ports,
    choice === undefined
      ? { method: "DELETE", path }
      : { method: "PUT", path, body: choice },
    () => undefined,
  );
}

export function apiWriteProjectTheme(
  ports: ApiPorts,
  partition: PartitionIdentity,
  document: ThemeDocument | undefined,
): Promise<ApiResult<ProjectThemeResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: endpointPath(nativeHttpRoutes.projectTheme, partition),
      body: document === undefined ? {} : { document },
    },
    (value) => projectThemeResponseSchema.parse(value),
  );
}

export function apiProjectImages(
  ports: ApiPorts,
  partition: PartitionIdentity,
  signal?: AbortSignal,
): Promise<ApiResult<ProjectImagesResponse>> {
  return apiGet(
    ports,
    endpointPath(nativeHttpRoutes.projectImages, partition),
    (value) => projectImagesResponseSchema.parse(value),
    signal,
  );
}

export function apiWriteProjectImage(
  ports: ApiPorts,
  partition: PartitionIdentity,
  role: ProjectImageRole,
  artifact: string | undefined,
): Promise<ApiResult<ProjectImagesResponse>> {
  const path = endpointPath(nativeHttpRoutes.projectImage, {
    ...partition,
    role,
  });
  return apiRead(
    ports,
    artifact === undefined
      ? { method: "DELETE", path }
      : { method: "PUT", path, body: { artifact } },
    (value) => projectImagesResponseSchema.parse(value),
  );
}

export function apiDeregisterChatHost(
  ports: ApiPorts,
  tenant: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiFilled(nativeHttpRoutes.chatHost, { tenant }),
    },
    () => undefined,
  );
}

export function apiPersonalRunnerServes(
  ports: ApiPorts,
  partition: PartitionIdentity,
  serves: boolean,
  priority?: PersonalRunnerPriority,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: serves ? "PUT" : "DELETE",
      path: apiFilled(nativeHttpRoutes.personalRunnerProject, {
        tenant: partition.tenant,
        project: partition.project,
      }),
      ...(serves && priority !== undefined
        ? {
            body: {
              priority,
            } satisfies z.infer<typeof personalRunnerProjectSchema>,
          }
        : {}),
    },
    () => undefined,
  );
}

export function apiDeregisterPersonalRunner(
  ports: ApiPorts,
  tenant: string,
  runner: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiFilled(nativeHttpRoutes.personalRunnerRunner, {
        tenant,
        runner,
      }),
    },
    () => undefined,
  );
}

export function apiDeregisterMemberRunner(
  ports: ApiPorts,
  tenant: string,
  subject: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiFilled(nativeHttpRoutes.personalRunnerMember, {
        tenant,
        subject,
      }),
    },
    () => undefined,
  );
}

export function apiAgentAccounts(
  ports: ApiPorts,
): Promise<ApiResult<AgentAccountsResponse>> {
  return apiGet(ports, nativeHttpRoutes.agentAccounts, (value) =>
    agentAccountsResponseSchema.parse(value),
  );
}

export function apiWriteAgentAccountSettings(
  ports: ApiPorts,
  agent: AccountAgent,
  written: z.infer<typeof agentAccountSettingsSchema>,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiFilled(nativeHttpRoutes.agentAccountSettings, { agent }),
      body: written,
    },
    () => undefined,
  );
}

export function apiPressAgentAccount(
  ports: ApiPorts,
  agent: AccountAgent,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiFilled(nativeHttpRoutes.agentAccountPresses, { agent }),
    },
    () => undefined,
  );
}

export function apiRetireAgentAccountCredential(
  ports: ApiPorts,
  agent: AccountAgent,
  credential: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiFilled(nativeHttpRoutes.agentAccountCredential, {
        agent,
        credential,
      }),
    },
    () => undefined,
  );
}

export function apiTurnOffAgentAccountCredential(
  ports: ApiPorts,
  agent: AccountAgent,
  credential: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiFilled(nativeHttpRoutes.agentAccountCredentialOff, {
        agent,
        credential,
      }),
    },
    () => undefined,
  );
}

export function apiTurnOnAgentAccountCredential(
  ports: ApiPorts,
  agent: AccountAgent,
  credential: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiFilled(nativeHttpRoutes.agentAccountCredentialOff, {
        agent,
        credential,
      }),
    },
    () => undefined,
  );
}

export function apiProjectInventory(
  ports: ApiPorts,
  page: { readonly cursor?: string | undefined } = {},
): Promise<ApiResult<ProjectInventoryResponse>> {
  return apiGet(
    ports,
    apiPath(nativeHttpRoutes.projects, { cursor: page.cursor }),
    (value) => projectInventoryResponseSchema.parse(value),
  );
}

export function apiCreateProject(
  ports: ApiPorts,
  creation: z.infer<typeof projectCreationSchema>,
  operation: string,
): Promise<ApiResult<ProjectCreatedResponse>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: nativeHttpRoutes.projects,
      body: creation,
      idempotencyKey: operation,
    },
    (value) => projectCreatedSchema.parse(value),
  );
}

export async function apiProjectInventoryAll(
  ports: ApiPorts,
): Promise<ApiResult<readonly InventoryProject[]>> {
  const partitions: InventoryProject[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < projectInventoryPagesMax; page += 1) {
    const answered = await apiProjectInventory(ports, { cursor });
    if (answered.outcome !== "Ok") return answered;
    partitions.push(...answered.value.projects);
    cursor = answered.value.nextCursor;
    if (cursor === undefined) return { outcome: "Ok", value: partitions };
  }
  return { outcome: "Ok", value: partitions };
}

export interface ProjectPage {
  readonly active?: true | undefined;
  readonly after?: number | undefined;
  readonly creator?: string | undefined;
  readonly cursor?: string | undefined;
  readonly epic?: number | undefined;
  readonly limit?: number | undefined;
  readonly minimumSequence?: number | undefined;
  readonly order?: "RecentActivity" | "Newest" | "Oldest" | undefined;
  readonly owner?: string | undefined;
  readonly phase?: readonly string[] | undefined;
  readonly q?: string | undefined;
}

export function apiProject(
  ports: ApiPorts,
  partition: PartitionIdentity,
  page: ProjectPage = {},
  signal?: AbortSignal,
): Promise<ApiResult<ProjectResponse>> {
  return apiGet(
    ports,
    apiPath(partitionPath(partition), {
      active: page.active === true ? "true" : undefined,
      after: page.after,
      creator: page.creator,
      cursor: page.cursor,
      epic: page.epic,
      limit: page.limit,
      minimumSequence: page.minimumSequence,
      order: page.order,
      owner: page.owner,
      phase: page.phase,
      q: page.q,
    }),
    (value) => projectResponseSchema.parse(value),
    signal,
  );
}

export function apiTicket(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
): Promise<ApiResult<TicketResponse>> {
  return apiGet(ports, apiSegments(partition, "tickets", ticket), (value) =>
    ticketResponseSchema.parse(value),
  );
}

export function apiDispatchView(
  ports: ApiPorts,
  partition: PartitionIdentity,
  page: { readonly after?: number; readonly limit?: number } = {},
): Promise<ApiResult<DispatchViewResponse>> {
  return apiGet(
    ports,
    apiPath(apiSegments(partition, "dispatch-view"), page),
    (value) => dispatchViewResponseSchema.parse(value),
  );
}

export function apiTicketDispatchView(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
): Promise<ApiResult<DispatchViewResponse>> {
  return apiDispatchView(ports, partition, {
    ...(ticket > 1 ? { after: ticket - 1 } : {}),
    limit: 1,
  });
}

export function apiTicketNativeActions(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
): Promise<ApiResult<TicketNativeActionsResponse>> {
  return apiGet(
    ports,
    apiSegments(partition, "tickets", ticket, "native-actions"),
    (value) => ticketNativeActionsResponseSchema.parse(value),
  );
}

export const apiTicketActionReach = apiProjectEndpoint(
  nativeHttpEndpoints.ticketActionReach,
  (partition, ticket: number) => ({ parameters: { ...partition, ticket } }),
);

export const apiRepositoryHeadTimeoutMs = 60_000;

export const apiRepositoryConfigurationHead = apiProjectEndpoint(
  nativeHttpEndpoints.configurationHead,
  (partition, repository: string) => ({
    parameters: partition,
    query: { repository },
    timeoutMs: apiRepositoryHeadTimeoutMs,
  }),
);

export const apiTicketLandings = apiProjectEndpoint(
  nativeHttpEndpoints.ticketLandings,
  (partition, ticket: number) => ({ parameters: { ...partition, ticket } }),
);

export const apiTakeTicket = apiProjectEndpoint(
  nativeHttpEndpoints.ticketTake,
  (partition, ticket: number) => ({
    parameters: { ...partition, ticket },
    body: {},
  }),
);

export const apiReturnTicket = apiProjectEndpoint(
  nativeHttpEndpoints.ticketReturn,
  (partition, ticket: number) => ({
    parameters: { ...partition, ticket },
    body: {},
  }),
);

export const apiMergeTicketProposal = apiProjectEndpoint(
  nativeHttpEndpoints.ticketProposalMerge,
  (partition, ticket: number) => ({
    parameters: { ...partition, ticket },
    body: {},
  }),
);

export const apiLandingQueues = apiProjectEndpoint(
  nativeHttpEndpoints.landingQueues,
  (partition) => ({ parameters: partition }),
);

export interface InboxPage {
  readonly cursor?: string | undefined;
  readonly limit?: number | undefined;
}

export const apiInbox = apiProjectEndpoint(
  nativeHttpEndpoints.inbox,
  (partition, page: InboxPage) => ({
    parameters: partition,
    query: { cursor: page.cursor, limit: page.limit },
  }),
);

export interface ExecutionsPage {
  readonly cursor?: string | undefined;
  readonly limit?: number | undefined;
  readonly ticket?: number | undefined;
  readonly state?: string | undefined;
}

export function apiExecutions(
  ports: ApiPorts,
  partition: PartitionIdentity,
  page: ExecutionsPage = {},
): Promise<ApiResult<ExecutionsResponse>> {
  return apiGet(
    ports,
    apiPath(apiSegments(partition, "executions"), {
      cursor: page.cursor,
      limit: page.limit,
      ticket: page.ticket,
      state: page.state,
    }),
    (value) => executionsResponseSchema.parse(value),
  );
}

export const apiExecution = apiProjectEndpoint(
  nativeHttpEndpoints.execution,
  (partition, execution: string) => ({
    parameters: { ...partition, execution },
  }),
);

export function apiOutputContent(
  ports: ApiPorts,
  partition: PartitionIdentity,
  execution: string,
  ordinal: number,
): Promise<ApiResult<OutputContentResponse>> {
  return apiGet(
    ports,
    apiSegments(partition, "executions", execution, "artifacts", ordinal),
    (value) => outputContentResponseSchema.parse(value),
  );
}

export const apiUploadTimeoutMs = 60_000;

export function apiUploadProjectArtifact(
  ports: ApiPorts,
  partition: PartitionIdentity,
  bytes: ApiBytes,
): Promise<ApiResult<ProjectArtifactUploadedResponse>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: endpointPath(nativeHttpRoutes.projectArtifacts, partition),
      bytes,
      timeoutMs: apiUploadTimeoutMs,
    },
    (value) => projectArtifactUploadedResponseSchema.parse(value),
  );
}

export function apiProjectArtifact(
  ports: ApiPorts,
  partition: PartitionIdentity,
  artifact: string,
  signal?: AbortSignal,
): Promise<ApiResult<ProjectArtifactResponse>> {
  return apiGet(
    ports,
    endpointPath(nativeHttpRoutes.projectArtifact, { ...partition, artifact }),
    (value) => projectArtifactResponseSchema.parse(value),
    signal,
  );
}

export const apiRunTranscript = apiProjectEndpoint(
  nativeHttpEndpoints.runTranscript,
  (partition, execution: string, attempt: string, after: number) => ({
    parameters: { ...partition, execution, attempt },
    query: { after },
  }),
);

export const apiRunConfiguration = apiProjectEndpoint(
  nativeHttpEndpoints.runConfiguration,
  (partition, execution: string, attempt: string) => ({
    parameters: { ...partition, execution, attempt },
  }),
);

export const apiRunTurns = apiProjectEndpoint(
  nativeHttpEndpoints.runTurns,
  (
    partition,
    execution: string,
    attempt: string,
    page: { readonly after?: number | undefined; readonly limit: number },
  ) => ({
    parameters: { ...partition, execution, attempt },
    query: { after: page.after, limit: page.limit },
  }),
);

export const apiRunContext = apiProjectEndpoint(
  nativeHttpEndpoints.runContext,
  (
    partition,
    execution: string,
    attempt: string,
    page: { readonly after?: number | undefined; readonly limit: number },
  ) => ({
    parameters: { ...partition, execution, attempt },
    query: { after: page.after, limit: page.limit },
  }),
);

export const apiRunError = apiProjectEndpoint(
  nativeHttpEndpoints.runError,
  (partition, execution: string, attempt: string) => ({
    parameters: { ...partition, execution, attempt },
  }),
);

export function apiOperation(
  ports: ApiPorts,
  partition: PartitionIdentity,
  operation: string,
  signal?: AbortSignal,
): Promise<ApiResult<OperationResponse>> {
  return apiGet(
    ports,
    apiSegments(partition, "operations", operation),
    (value) => operationResponseSchema.parse(value),
    signal,
  );
}

export function apiConfigurations(
  ports: ApiPorts,
  partition: PartitionIdentity,
  page: {
    readonly cursor?: string | undefined;
    readonly latest?: boolean | undefined;
  } = {},
): Promise<ApiResult<ConfigurationsResponse>> {
  return apiGet(
    ports,
    apiPath(apiSegments(partition, "configurations"), {
      cursor: page.cursor,
      latest: page.latest === undefined ? undefined : String(page.latest),
    }),
    (value) => configurationsResponseSchema.parse(value),
  );
}

export function apiConfiguration(
  ports: ApiPorts,
  partition: PartitionIdentity,
  revision: string,
): Promise<ApiResult<ConfigurationResponse>> {
  return apiGet(
    ports,
    apiSegments(partition, "configurations", revision),
    (value) => configurationResponseSchema.parse(value),
  );
}

export function apiDraftInitialization(
  ports: ApiPorts,
  partition: PartitionIdentity,
  revision: string,
): Promise<ApiResult<DraftInitializationResponse>> {
  return apiGet(
    ports,
    apiSegments(partition, "draft-initializations", revision),
    (value) => draftInitializationResponseSchema.parse(value),
  );
}

export function apiDraft(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
): Promise<ApiResult<DraftResponse>> {
  return apiGet(ports, apiSegments(partition, "drafts", ticket), (value) =>
    draftResponseSchema.parse(value),
  );
}

export function apiDeleteDraft(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
  expectedVersion: number,
): Promise<ApiResult<DraftResponse>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiPath(apiSegments(partition, "drafts", ticket), {
        expectedVersion,
      }),
    },
    (value) => draftResponseSchema.parse(value),
  );
}

export function apiDrafts(
  ports: ApiPorts,
  partition: PartitionIdentity,
  page: {
    readonly cursor?: string | undefined;
    readonly limit?: number | undefined;
  } = {},
): Promise<ApiResult<DraftsResponse>> {
  return apiGet(
    ports,
    apiPath(apiSegments(partition, "drafts"), {
      cursor: page.cursor,
      limit: page.limit,
    }),
    (value) => draftsResponseSchema.parse(value),
  );
}

export const apiHostedRuns = apiProjectEndpoint(
  nativeHttpEndpoints.hostedRuns,
  (partition) => ({ parameters: partition }),
);

export const apiProjectAbilities = apiProjectEndpoint(
  nativeHttpEndpoints.abilities,
  (partition) => ({ parameters: partition }),
);

export const apiAccessTokens = apiProjectEndpoint(
  nativeHttpEndpoints.accessTokens,
  (partition) => ({ parameters: partition }),
);

export const apiMintAccessToken = apiProjectEndpoint(
  nativeHttpEndpoints.mintAccessToken,
  (partition, request: AccessTokenMintRequest) => ({
    parameters: partition,
    body: request,
  }),
);

export function apiDeleteAccessToken(
  ports: ApiPorts,
  partition: PartitionIdentity,
  token: string,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: endpointPath(nativeHttpRoutes.accessToken, { ...partition, token }),
    },
    () => undefined,
  );
}

export interface SessionTranscriptPage {
  readonly stream?: string | undefined;
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
}

export interface SessionContextPage {
  readonly after: number;
  readonly limit: number;
}

export const apiThreads = apiProjectEndpoint(
  nativeHttpEndpoints.threads,
  (partition) => ({ parameters: partition }),
);

export const apiOpenThread = apiProjectEndpoint(
  nativeHttpEndpoints.openThread,
  (partition, key: string) => ({ parameters: partition, body: { key } }),
);

export const apiThread = apiProjectEndpoint(
  nativeHttpEndpoints.thread,
  (
    partition,
    session: string,
    page: { readonly before?: number; readonly limit?: number } = {},
  ) => ({
    parameters: { ...partition, session },
    query: { before: page.before, limit: page.limit },
  }),
);

export const apiThreadTranscript = apiProjectEndpoint(
  nativeHttpEndpoints.threadTranscript,
  (partition, session: string, page: SessionTranscriptPage = {}) => ({
    parameters: { ...partition, session },
    query: { stream: page.stream, after: page.after, limit: page.limit },
  }),
);

export const apiThreadContext = apiProjectEndpoint(
  nativeHttpEndpoints.threadContext,
  (partition, session: string, page: SessionContextPage) => ({
    parameters: { ...partition, session },
    query: { after: page.after, limit: page.limit },
  }),
);

export const apiSendThreadMessage = apiProjectEndpoint(
  nativeHttpEndpoints.sendThreadMessage,
  (
    partition,
    session: string,
    message: z.infer<typeof threadMessageSchema>,
  ) => ({ parameters: { ...partition, session }, body: message }),
);

export const apiReplyThreadOffer = apiProjectEndpoint(
  nativeHttpEndpoints.replyThreadOffer,
  (
    partition,
    session: string,
    reply: z.infer<typeof threadOfferReplyRequestSchema>,
  ) => ({ parameters: { ...partition, session }, body: reply }),
);

export const apiCloseThread = apiProjectEndpoint(
  nativeHttpEndpoints.closeThread,
  (partition, session: string) => ({
    parameters: { ...partition, session },
    body: {},
  }),
);

export const apiStopTimeoutMs = 5_000;

export const apiStopThreadTurn = apiProjectEndpoint(
  nativeHttpEndpoints.stopThreadTurn,
  (partition, session: string, turn: string) => ({
    parameters: { ...partition, session, turn },
    body: {},
    timeoutMs: apiStopTimeoutMs,
  }),
);

export const apiRenameThread = apiProjectEndpoint(
  nativeHttpEndpoints.renameThread,
  (partition, session: string, title: string) => ({
    parameters: { ...partition, session },
    body: { title },
  }),
);

export const apiChatAbilities = apiTenantEndpoint(
  nativeHttpEndpoints.chatAbilities,
  (tenant) => ({ parameters: { tenant } }),
);

export const apiChatThreads = apiTenantEndpoint(
  nativeHttpEndpoints.chatThreads,
  (tenant) => ({ parameters: { tenant } }),
);

export const apiOpenChatThread = apiTenantEndpoint(
  nativeHttpEndpoints.openChatThread,
  (tenant, key: string) => ({ parameters: { tenant }, body: { key } }),
);

export const apiChatThread = apiTenantEndpoint(
  nativeHttpEndpoints.chatThread,
  (
    tenant,
    session: string,
    page: { readonly before?: number; readonly limit?: number } = {},
  ) => ({
    parameters: { tenant, session },
    query: { before: page.before, limit: page.limit },
  }),
);

export const apiChatThreadTranscript = apiTenantEndpoint(
  nativeHttpEndpoints.chatThreadTranscript,
  (tenant, session: string, page: SessionTranscriptPage = {}) => ({
    parameters: { tenant, session },
    query: { stream: page.stream, after: page.after, limit: page.limit },
  }),
);

export const apiChatThreadContext = apiTenantEndpoint(
  nativeHttpEndpoints.chatThreadContext,
  (tenant, session: string, page: SessionContextPage) => ({
    parameters: { tenant, session },
    query: { after: page.after, limit: page.limit },
  }),
);

export const apiSendChatThreadMessage = apiTenantEndpoint(
  nativeHttpEndpoints.sendChatThreadMessage,
  (
    tenant,
    session: string,
    message: z.infer<typeof chatThreadMessageSchema>,
  ) => ({
    parameters: { tenant, session },
    body: message,
  }),
);

export const apiCloseChatThread = apiTenantEndpoint(
  nativeHttpEndpoints.closeChatThread,
  (tenant, session: string) => ({
    parameters: { tenant, session },
    body: {},
  }),
);

export const apiStopChatThreadTurn = apiTenantEndpoint(
  nativeHttpEndpoints.stopChatThreadTurn,
  (tenant, session: string, turn: string) => ({
    parameters: { tenant, session, turn },
    body: {},
    timeoutMs: apiStopTimeoutMs,
  }),
);

export const apiRenameChatThread = apiTenantEndpoint(
  nativeHttpEndpoints.renameChatThread,
  (tenant, session: string, title: string) => ({
    parameters: { tenant, session },
    body: { title },
  }),
);

export function apiSelectorSettings(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<SelectorProjectSettingsResponse>> {
  return apiGet(ports, apiSegments(partition, "selector-settings"), (value) =>
    selectorProjectSettingsResponseSchema.parse(value),
  );
}

export function apiWriteSelectorSettings(
  ports: ApiPorts,
  partition: PartitionIdentity,
  written: z.infer<typeof selectorProjectSettingsSchema>,
): Promise<ApiResult<SelectorProjectSettingsResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "selector-settings"),
      body: written,
    },
    (value) => selectorProjectSettingsResponseSchema.parse(value),
  );
}

export interface SelectorSettingsHistoryPage {
  readonly before?: number | undefined;
  readonly limit?: number | undefined;
}

export function apiSelectorSettingsHistory(
  ports: ApiPorts,
  partition: PartitionIdentity,
  page: SelectorSettingsHistoryPage = {},
): Promise<ApiResult<SelectorSettingsHistoryResponse>> {
  return apiGet(
    ports,
    apiPath(apiSegments(partition, "selector-settings", "history"), {
      before: page.before,
      limit: page.limit,
    }),
    (value) => selectorSettingsHistoryResponseSchema.parse(value),
  );
}

export function apiConnectors(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<ConnectorsResponse>> {
  return apiGet(
    ports,
    endpointPath(nativeHttpEndpoints.connectors.path, partition),
    (value) => nativeHttpEndpoints.connectors.response.parse(value),
  );
}

export function apiWriteConnector(
  ports: ApiPorts,
  partition: PartitionIdentity,
  name: string,
  written: ConnectorWriteRequest,
): Promise<ApiResult<ConnectorStandingResponse>> {
  return apiRead(
    ports,
    {
      method: nativeHttpEndpoints.writeConnector.method,
      path: endpointPath(nativeHttpEndpoints.writeConnector.path, {
        ...partition,
        name,
      }),
      body: written,
    },
    (value) => nativeHttpEndpoints.writeConnector.response.parse(value),
  );
}

export function apiRemoveConnector(
  ports: ApiPorts,
  partition: PartitionIdentity,
  name: string,
  expectedRevision: number,
): Promise<ApiResult<undefined>> {
  return apiRead(
    ports,
    {
      method: nativeHttpEndpoints.removeConnector.method,
      path: apiPath(
        endpointPath(nativeHttpEndpoints.removeConnector.path, {
          ...partition,
          name,
        }),
        { expectedRevision },
      ),
    },
    () => undefined,
  );
}

export function apiConnectorHistory(
  ports: ApiPorts,
  partition: PartitionIdentity,
  before?: number,
): Promise<ApiResult<ConnectorHistoryResponse>> {
  return apiGet(
    ports,
    apiPath(
      endpointPath(nativeHttpEndpoints.connectorHistory.path, partition),
      {
        before,
      },
    ),
    (value) => nativeHttpEndpoints.connectorHistory.response.parse(value),
  );
}

export function apiSubmitOperation(
  ports: ApiPorts,
  partition: PartitionIdentity,
  submission: z.infer<typeof submissionSchema>,
  signal?: AbortSignal,
): Promise<ApiResult<OperationAcceptance>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiSegments(partition, "operations"),
      body: submission,
      idempotencyKey: submission.operation,
      ...(signal ? { signal } : {}),
    },
    (value) => operationAcceptanceSchema.parse(value),
  );
}

export function apiCancelOperation(
  ports: ApiPorts,
  partition: PartitionIdentity,
  operation: string,
  signal?: AbortSignal,
): Promise<ApiResult<OperationAcceptance>> {
  return apiRead(
    ports,
    {
      method: "DELETE",
      path: apiSegments(partition, "operations", operation),
      ...(signal ? { signal } : {}),
    },
    (value) => operationAcceptanceSchema.parse(value),
  );
}

export function apiImportRepositoryConfigurations(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: z.infer<typeof repositoryConfigurationImportSchema>,
): Promise<ApiResult<{ readonly imported: true }>> {
  return apiRead(
    ports,
    {
      method: "POST",
      path: apiSegments(partition, "configurations", "imports"),
      body: request,
    },
    (value) => repositoryConfigurationImportedSchema.parse(value),
  );
}

export function apiCreateDraft(
  ports: ApiPorts,
  partition: PartitionIdentity,
  creation: z.infer<typeof draftCreationSchema>,
): Promise<ApiResult<DraftResponse>> {
  return apiRead(
    ports,
    { method: "POST", path: apiSegments(partition, "drafts"), body: creation },
    (value) => draftResponseSchema.parse(value),
  );
}

export function apiReviseDraft(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
  revision: z.infer<typeof draftRevisionSchema>,
): Promise<ApiResult<DraftResponse>> {
  return apiRead(
    ports,
    {
      method: "PUT",
      path: apiSegments(partition, "drafts", ticket),
      body: revision,
    },
    (value) => draftResponseSchema.parse(value),
  );
}

export interface EpicsPage {
  readonly search?: string | undefined;
  readonly visibility?: string | undefined;
  readonly ticket?: number | undefined;
  readonly sort?: string | undefined;
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
}

export const apiEpics = apiProjectEndpoint(
  nativeHttpEndpoints.listEpics,
  (partition, page: EpicsPage) => ({
    parameters: partition,
    query: {
      search: page.search,
      visibility: page.visibility,
      ticket: page.ticket,
      sort: page.sort,
      after: page.after,
      limit: page.limit,
    },
  }),
);

export const apiEpic = apiProjectEndpoint(
  nativeHttpEndpoints.viewEpic,
  (partition, epic: number) => ({ parameters: { ...partition, epic } }),
);

export const apiEpicHistory = apiProjectEndpoint(
  nativeHttpEndpoints.epicHistory,
  (partition, epic: number, page: EpicsPage = {}) => ({
    parameters: { ...partition, epic },
    query: { after: page.after, limit: page.limit },
  }),
);

export const apiEpicGraph = apiProjectEndpoint(
  nativeHttpEndpoints.epicGraph,
  (partition, epic: number) => ({ parameters: { ...partition, epic } }),
);

export const apiWriteEpic = apiProjectEndpoint(
  nativeHttpEndpoints.writeEpic,
  (partition, body: z.infer<typeof epicWriteRequestSchema>) => ({
    parameters: partition,
    body,
  }),
);
