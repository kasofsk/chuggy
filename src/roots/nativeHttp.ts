import { apiRole } from "../adapters/postgres/schema.ts";
import { postgresApiReady } from "../adapters/postgres/apiReadiness.ts";
import { postgresPool } from "../adapters/postgres/pool.ts";
import { postgresInstallationAuthority } from "../adapters/postgres/installationAuthority.ts";
import { postgresExecutionBacklogGuard } from "../adapters/postgres/schedulerContext.ts";
import {
  createNativeHttpApp,
  nativeHttpLimitsDefault,
  type NativeHttpLimits,
  type PrincipalAuthentication,
  type UnrunDeletions,
} from "../adapters/http/server.ts";
import {
  projectResourceReader,
  threadLiveFramed,
} from "../adapters/http/eventStream.ts";
import {
  postgresProjectChangeDoorbell,
  postgresProjectChangeLog,
} from "../adapters/postgres/projectChangeLog.ts";
import { postgresSessionLiveLane } from "../adapters/postgres/sessionLive.ts";
import { systemStreamTimers } from "../adapters/runtime/systemStreamTimers.ts";
import { accessShadowProcessLog } from "../interpreter/accessShadow.ts";
import {
  projectStreamHub,
  projectStreamLimitsDefault,
  type ProjectStreamHub,
  type ProjectStreamLimits,
  type ProjectStreamNote,
  type ProjectStreamReport,
} from "../interpreter/projectStream.ts";
import {
  threadLiveHub,
  threadLiveLimitsDefault,
  type ThreadLiveHub,
  type ThreadLiveLimits,
  type ThreadLiveNote,
  type ThreadLiveReport,
} from "../interpreter/threadLive.ts";
import { assertNever } from "../domain/assertNever.ts";
import {
  oidcAuthentication,
  type OidcAuthenticationConfig,
} from "../adapters/http/oidc.ts";
import { threeBearerAuthentication } from "../adapters/http/sessionBearer.ts";
import { postgresSessionBearerAuthority } from "../adapters/postgres/sessionPlane.ts";
import { postgresAccessTokenBearerAuthority } from "../adapters/postgres/accessToken.ts";
import { accessTokenSecretDigest } from "../adapters/crypto/accessTokenMint.ts";
import {
  composeApiRepositoryCredentials,
  composeForgeCredentialMinting,
  composeForgeRepositoryMinting,
  composeNativeWeb,
  composeExecutionPlacement,
  composeProjectInbox,
  composeProjectAppearance,
  composeTicketTakes,
  composeAccessTokens,
  composeProjectConnectors,
  composeTicketProposalMerges,
  composeThreadLimits,
  composeMemberChat,
  composeProjectCreation,
  composeUnrunDeletions,
  composeRepositoryOnboarding,
  composeSelectorProjectSettings,
  composeSessionPlacement,
  type RepositoryCredentialMinting,
} from "../compose.ts";
import type { IdempotencyKeying } from "../adapters/postgres/keying.ts";
import { artifactStore } from "../adapters/artifacts/artifactStore.ts";
import type { NativeThreadPorts } from "../interpreter/nativeWeb.ts";
import { threadSessionMint } from "../adapters/crypto/threadSessionMint.ts";
import {
  postgresThreadSeeding,
  postgresThreads,
} from "../adapters/postgres/thread.ts";
import { postgresSessionStoreRows } from "../adapters/postgres/sessionStoreReads.ts";
import { postgresSessionContext } from "../adapters/postgres/sessionContext.ts";
import {
  projectArtifactUploadBytesMax,
  sessionStoreStreamsAnswered,
} from "../contract/http.ts";
import type { SessionStoreReadPort } from "../interpreter/sessionStore.ts";
import {
  runtimePreconditionAnswer,
  runtimePreconditionUndecided,
  type RuntimePreconditionVerdict,
} from "../interpreter/serviceRuntime.ts";
import {
  checkedProjectAccessUrl,
  projectAccessTimeoutMsDefault,
} from "../interpreter/projectAccess.ts";
import type { AgreementStandings } from "../interpreter/agreementStanding.ts";
import { agreementPlaneStandings } from "../adapters/agreements/standings.ts";
import { pathToFileURL } from "node:url";
import { gitRepositoryConfiguration } from "../adapters/git/gitRepositoryConfiguration.ts";
import {
  finalizerGitEnvironmentNames,
  repositoryCredentialFilesOf,
} from "../interpreter/finalizerSettings.ts";
import {
  githubInstallationTokens,
  githubInstallationTokensOptions,
  githubInstallationTokensPrecondition,
} from "../adapters/forge/githubInstallationTokens.ts";
import { githubRepositoryAddressOf } from "../adapters/forge/githubAddress.ts";
import {
  githubApps,
  githubInstallationDirectory,
} from "../adapters/forge/githubApp.ts";
import {
  githubInstallationRepositories,
  githubInstallationRepositoriesDefaults,
} from "../adapters/forge/githubInstallationRepositories.ts";
import {
  githubClientSecretPresence,
  githubUserAuthorization,
} from "../adapters/forge/githubUserAuthorization.ts";
import type {
  RepositoryOnboarding,
  RepositoryOnboardingAuthorization,
  RepositoryOnboardingForgeApp,
} from "../interpreter/repositoryOnboarding.ts";
import { forgeRepositoriesAnsweredMax } from "../contract/http.ts";
import {
  bootstrapImageFault,
  bootstrapPublicOriginFault,
} from "../interpreter/bootstrapConfiguration.ts";
import type { ForgeCredentialMinting } from "../interpreter/forgeCredentials.ts";
import type { RepositoryCredentialPort } from "../interpreter/finalizer.ts";
import type { TicketProposalMerges } from "../interpreter/ticketProposalMerge.ts";
import {
  forgeAppKeyOf,
  githubForgeId,
  portalForgeApp,
  type ForgeApp,
  type ForgeAppKey,
} from "../interpreter/forgeInstallation.ts";
import type {
  RepositoryConfigurationSnapshotPort,
  RepositoryDefaultBranchPort,
} from "../interpreter/repositoryConfiguration.ts";
import type { ProjectAccess } from "../interpreter/projectAccess.ts";
import type { ProjectInbox } from "../interpreter/projectInbox.ts";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { hydraWorkerPoolClients } from "../adapters/hydra/oauthClients.ts";
import { postgresChatHostRegistry } from "../adapters/postgres/chatHost.ts";
import { postgresAgentAccounts } from "../adapters/postgres/agentAccount.ts";
import { postgresAppearance } from "../adapters/postgres/appearance.ts";
import { appearanceService } from "../interpreter/appearance.ts";
import type { TicketUsageResumeBounds } from "../adapters/postgres/nativeReads.ts";
import { schedulerPassBounds } from "./schedulerConfig.ts";
import {
  postgresPersonalRunnerRegistrationTokens,
  postgresPersonalRunnerRegistry,
} from "../adapters/postgres/personalRunner.ts";
import {
  personalRunnerService,
  type PersonalRunnerService,
} from "../interpreter/personalRunnerRegistration.ts";
import {
  workerPoolMemoryMibDefault,
  type WorkerPoolClients,
} from "../interpreter/workerPool.ts";
import { runnerReleasesPinned } from "./runnerReleases.ts";
import type { AccessErasure } from "../interpreter/unrunDeletion.ts";
import type { ProjectCreation } from "../interpreter/projectCreation.ts";
import { accessAuthority, type AccessAuthority } from "./accessAuthority.ts";
import type { WorkerPoolSite } from "../interpreter/chatHostRegistration.ts";
import {
  workerPoolEndpointSchema,
  workerPoolRegistryHostSchema,
} from "../contract/responses.ts";
import {
  actionReporterRoster,
  actionReports,
  rosterActionReaders,
  rosterActionReporters,
  type ActionReporter,
  type ActionReports,
} from "../interpreter/actionReport.ts";
import { postgresActionObservations } from "../adapters/postgres/actionObservation.ts";
import { postgresActionApprovals } from "../adapters/postgres/actionApprovals.ts";
import { postgresTicketActionReach } from "../adapters/postgres/actionReach.ts";
import {
  postgresTicketLandingStacks,
  postgresTicketLandings,
} from "../adapters/postgres/ticketLandings.ts";
import { postgresLandingQueues } from "../adapters/postgres/landingQueues.ts";
import {
  landingQueueReads,
  type LandingQueueReads,
} from "../interpreter/landingQueues.ts";
import {
  ticketLandingReads,
  type TicketLandingReads,
} from "../interpreter/ticketLandings.ts";
import type {
  HandoffContentPort,
  ProjectArtifactPort,
} from "../interpreter/finalizerPreparation.ts";
import { gitCommitAncestry } from "../adapters/git/gitCommitAncestry.ts";
import { systemPacing } from "../adapters/runtime/systemPacing.ts";
import {
  actionApprovals,
  type ActionApprovals,
} from "../interpreter/actionApprovals.ts";
import {
  actionReachAncestry,
  type ActionReachAncestry,
} from "../interpreter/actionReachAncestry.ts";
import type { CommitAncestryPort } from "../interpreter/commitAncestry.ts";
import {
  ticketActionReaches,
  type TicketActionReaches,
} from "../interpreter/ticketActionReach.ts";
import {
  bearerSecretReaders,
  bearerSecretReporters,
} from "../adapters/reporters/bearerSecret.ts";
import { fluxSignatureReporters } from "../adapters/reporters/fluxSignature.ts";

const databaseUrlVariable = "CHUG_API_DATABASE_URL";
const idempotencyKeyingVariable = "CHUG_API_IDEMPOTENCY_KEYING";
const oidcIssuerVariable = "CHUG_API_OIDC_ISSUER";
const oidcAudienceVariable = "CHUG_API_OIDC_AUDIENCE";
const oidcAlgorithmsVariable = "CHUG_API_OIDC_ALGORITHMS";
const artifactRootVariable = "CHUG_API_ARTIFACT_ROOT";
const hydraAdminUrlVariable = "CHUG_API_HYDRA_ADMIN_URL";
const ketoTimeoutVariable = "CHUG_API_KETO_TIMEOUT_MS";
const poolTokenUrlVariable = "CHUG_API_POOL_TOKEN_URL";
const poolPlaneUrlVariable = "CHUG_API_POOL_PLANE_URL";
const poolRegistryHostVariable = "CHUG_API_POOL_REGISTRY_HOST";
const agreementPlaneUrlVariable = "CHUG_API_AGREEMENT_PLANE_URL";
const agreementPlaneTimeoutVariable = "CHUG_API_AGREEMENT_PLANE_TIMEOUT_MS";
const poolPlaneMemoryVariable = "CHUG_POOL_PLANE_MEMORY_MIB";
const threadCredentialSlotVariable = "CHUG_API_THREAD_CREDENTIAL_SLOT";
const gitScratchRootVariable = "CHUG_API_GIT_SCRATCH_ROOT";
const repositoryCredentialSourcesVariable =
  "CHUG_API_REPOSITORY_CREDENTIAL_SOURCES";
const forgeAppIdVariable = "CHUG_API_FORGE_APP_ID";
const forgeAppKeyFileVariable = "CHUG_API_FORGE_APP_KEY_FILE";
const forgeWorkerAppIdVariable = "CHUG_API_FORGE_WORKER_APP_ID";
const forgeWorkerAppKeyFileVariable = "CHUG_API_FORGE_WORKER_APP_KEY_FILE";
const forgeApiUrlVariable = "CHUG_API_FORGE_API_URL";
const forgeTimeoutVariable = "CHUG_API_FORGE_TIMEOUT_MS";
const forgeRepositoriesMaxVariable = "CHUG_API_FORGE_REPOSITORIES_MAX";
const forgeClientSecretFileVariable = "CHUG_API_FORGE_APP_CLIENT_SECRET_FILE";
const bootstrapWorkerImageVariable = "CHUG_API_BOOTSTRAP_WORKER_IMAGE";
const publicOriginVariable = "CHUG_API_PUBLIC_ORIGIN";
const actionReportersVariable = "CHUG_API_ACTION_REPORTERS";
const projectArtifactUploadBytesMaxVariable =
  "CHUG_API_PROJECT_ARTIFACT_UPLOAD_BYTES_MAX";

const schedulerPassBoundsVariable = "CHUG_SCHEDULER_PASS_BOUNDS";

function poolEndpointSetting(variable: string): string {
  const text = requiredEnvironment(variable);
  if (!workerPoolEndpointSchema.safeParse(text).success)
    throw new Error(
      `${variable} must be an https URL, or an http URL on the loopback, carrying no credentials`,
    );
  return new URL(text).toString();
}

export function workerPoolSite(): WorkerPoolSite {
  const registryHost = process.env[poolRegistryHostVariable];
  const named = registryHost !== undefined && registryHost.length > 0;
  if (named && !workerPoolRegistryHostSchema.safeParse(registryHost).success)
    throw new Error(
      `${poolRegistryHostVariable} must be a lowercase host, and a port where it names one`,
    );
  return {
    issuer: requiredEnvironment(oidcIssuerVariable),
    tokenUrl: poolEndpointSetting(poolTokenUrlVariable),
    audience: requiredEnvironment(oidcAudienceVariable),
    planeUrl: poolEndpointSetting(poolPlaneUrlVariable),
    ...(named ? { registryHost } : {}),
  };
}

const nativeRegistrationTokenDrawing = {
  draw: () => randomBytes(32).toString("base64url"),
  digest: (token: string) => createHash("sha256").update(token).digest("hex"),
  nowMs: () => Date.now(),
};

export function nativeRunnerClientSettings() {
  return {
    adminUrl: requiredEnvironment(hydraAdminUrlVariable),
    audience: requiredEnvironment(oidcAudienceVariable),
    requestTimeoutMs: positiveEnvironment(
      ketoTimeoutVariable,
      projectAccessTimeoutMsDefault,
    ),
  };
}

function nativeRunnerClients(): WorkerPoolClients {
  return hydraWorkerPoolClients(nativeRunnerClientSettings());
}

function nativePersonalRunners(
  pool: pg.Pool,
  access: ProjectAccess,
): PersonalRunnerService | undefined {
  if (process.env[hydraAdminUrlVariable] === undefined) return undefined;
  return personalRunnerService({
    access,
    site: workerPoolSite(),
    releases: runnerReleasesPinned(),
    minting: {
      tokens: postgresPersonalRunnerRegistrationTokens(pool),
      ...nativeRegistrationTokenDrawing,
    },
    ports: {
      registry: postgresPersonalRunnerRegistry(
        pool,
        nativePoolPlaneMemoryMibDefault(),
      ),
      chatHosts: postgresChatHostRegistry(pool),
      clients: nativeRunnerClients(),
      clientId: () => `chuggy-personal-${randomUUID()}`,
    },
  });
}

export function nativeActionReporters(): readonly ActionReporter[] {
  const encoded = process.env[actionReportersVariable];
  if (encoded === undefined || encoded.length === 0) return [];
  const roster = actionReporterRoster(encoded);
  if (roster.read === "Refused")
    throw new Error(`${actionReportersVariable} ${roster.why}`);
  return roster.reporters;
}

export function nativeActionReports(
  pools: Pick<NativePools, "pool">,
  reporters: readonly ActionReporter[],
): ActionReports {
  return actionReports({
    reporters: rosterActionReporters(reporters, {
      BearerSecret: bearerSecretReporters(),
      FluxSignature: fluxSignatureReporters(() => Date.now()),
    }),
    observations: postgresActionObservations(pools.pool),
  });
}

function nativeProjectInbox(
  pools: NativePools,
  access: ProjectAccess,
  usageResume: TicketUsageResumeBounds | undefined,
  handoffs: HandoffContentPort,
): ProjectInbox {
  return composeProjectInbox(pools.pool, access, usageResume, handoffs);
}

function nativeHttpLimitsUploading(uploadBytesMax: number): NativeHttpLimits {
  return {
    ...nativeHttpLimitsDefault,
    projectArtifactUploadBytesMax: uploadBytesMax,
  };
}

type NativeAccessAuthority = AccessAuthority<"Required", "Optional">;

export function nativeAccessAuthority(): NativeAccessAuthority {
  return accessAuthority(
    "CHUG_API_",
    process.env,
    {
      read: "Required",
      write: "Optional",
      timeout: "Read",
      bound: positiveEnvironment,
    },
    accessShadowProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
}

function nativeProjectCreation(
  pool: pg.Pool,
  authority: NativeAccessAuthority,
): ProjectCreation {
  const { grants, erasure } = authority;
  return composeProjectCreation(
    pool,
    authority.reading.access,
    authority.reading.claims,
    grants === undefined || erasure === undefined
      ? undefined
      : { grants, erasure },
  );
}

function nativeUnrunDeletions(
  pool: pg.Pool,
  access: ProjectAccess,
  erasure: AccessErasure | undefined,
): UnrunDeletions | undefined {
  return erasure === undefined
    ? undefined
    : composeUnrunDeletions(pool, access, erasure);
}

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.length === 0)
    throw new Error(`${name} is required`);
  return value;
}

function positiveOptionalEnvironment(name: string): number | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  if (!/^[1-9][0-9]*$/u.test(value))
    throw new Error(`${name} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error(`${name} is too large`);
  return parsed;
}

function nativePoolPlaneMemoryMibDefault(): number {
  return positiveEnvironment(
    poolPlaneMemoryVariable,
    workerPoolMemoryMibDefault,
  );
}

function positiveEnvironment(name: string, fallback: number): number {
  return positiveOptionalEnvironment(name) ?? fallback;
}

function idempotencyKeying(): IdempotencyKeying {
  const parsed: unknown = JSON.parse(
    requiredEnvironment(idempotencyKeyingVariable),
  );
  if (typeof parsed !== "object" || parsed === null)
    throw new Error(`${idempotencyKeyingVariable} must be an object`);
  const value = parsed as Readonly<Record<string, unknown>>;
  if (typeof value["current"] !== "string" || !Array.isArray(value["versions"]))
    throw new Error(`${idempotencyKeyingVariable} has an invalid shape`);
  const versions = value["versions"].map((entry) => {
    if (typeof entry !== "object" || entry === null)
      throw new Error(`${idempotencyKeyingVariable} has an invalid version`);
    const fields = entry as Readonly<Record<string, unknown>>;
    if (
      typeof fields["version"] !== "string" ||
      typeof fields["secret"] !== "string"
    )
      throw new Error(`${idempotencyKeyingVariable} has an invalid version`);
    return { version: fields["version"], secret: fields["secret"] };
  });
  if (!versions.some((entry) => entry.version === value["current"]))
    throw new Error(`${idempotencyKeyingVariable} omits its current version`);
  return { current: value["current"], versions };
}

export function nativeAgreementStandings(): AgreementStandings | undefined {
  const named = process.env[agreementPlaneUrlVariable];
  if (named === undefined || named.length === 0) return undefined;
  let url: string;
  try {
    url = checkedProjectAccessUrl(named, agreementPlaneUrlVariable);
  } catch {
    throw new Error(
      `${agreementPlaneUrlVariable} must be an HTTP or HTTPS URL carrying no credentials`,
    );
  }
  return agreementPlaneStandings({
    url,
    requestTimeoutMs: positiveEnvironment(
      agreementPlaneTimeoutVariable,
      projectAccessTimeoutMsDefault,
    ),
  });
}

function oidcConfig(): OidcAuthenticationConfig {
  return {
    issuer: requiredEnvironment(oidcIssuerVariable),
    audience: requiredEnvironment(oidcAudienceVariable),
    algorithms: requiredEnvironment(oidcAlgorithmsVariable)
      .split(",")
      .map((algorithm) => algorithm.trim()),
    discoveryTimeoutMs: positiveEnvironment(
      "CHUG_API_OIDC_DISCOVERY_TIMEOUT_MS",
      5_000,
    ),
    jwksTimeoutMs: positiveEnvironment("CHUG_API_OIDC_JWKS_TIMEOUT_MS", 5_000),
  };
}

function nativeDatabaseVerdict(
  answered: Promise<boolean>,
  refused: string,
): Promise<RuntimePreconditionVerdict> {
  return answered.then(
    (met) => runtimePreconditionAnswer(met, refused),
    runtimePreconditionUndecided,
  );
}

function apiDatabaseReady(
  pool: ReturnType<typeof postgresPool>,
): Promise<RuntimePreconditionVerdict> {
  return nativeDatabaseVerdict(
    postgresApiReady(pool),
    `must be migrated and connect as ${apiRole}`,
  );
}

function nativeReadiness(
  pool: ReturnType<typeof postgresPool>,
  access: { ready(): Promise<boolean> },
) {
  return {
    ready: async () =>
      (await apiDatabaseReady(pool)).met === "Met" && (await access.ready()),
  };
}

function nativeArtifacts(): {
  readonly artifacts: ReturnType<typeof artifactStore>;
  readonly uploadBytesMax: number;
} {
  const uploadBytesMax = positiveEnvironment(
    projectArtifactUploadBytesMaxVariable,
    projectArtifactUploadBytesMax,
  );
  return {
    artifacts: artifactStore({
      root: requiredEnvironment(artifactRootVariable),
      writeBytesMax: uploadBytesMax,
    }),
    uploadBytesMax,
  };
}

export interface NativePools {
  readonly pool: ReturnType<typeof postgresPool>;
}

function nativePools(): NativePools {
  return { pool: postgresPool(requiredEnvironment(databaseUrlVariable)) };
}

function nativeRepositoryCredentials(
  minting: RepositoryCredentialMinting | undefined,
): RepositoryCredentialPort {
  const encoded = process.env[repositoryCredentialSourcesVariable];
  const sources =
    encoded === undefined || encoded.length === 0
      ? []
      : repositoryCredentialFilesOf(
          encoded,
          repositoryCredentialSourcesVariable,
        );
  return composeApiRepositoryCredentials({ sources }, minting);
}

function nativeGitScratch() {
  const scratchDirectory = process.env[gitScratchRootVariable];
  if (scratchDirectory === undefined || scratchDirectory.length === 0)
    return undefined;
  return {
    scratchDirectory,
    identity: {
      name: "Chuggy configuration importer",
      email: "configuration-importer@chuggy.invalid",
    },
    environment: Object.fromEntries(
      finalizerGitEnvironmentNames
        .filter((name) => process.env[name] !== undefined)
        .map((name) => [name, process.env[name]]),
    ),
  };
}

function repositoryConfigurationSnapshots(
  credentials: RepositoryCredentialPort,
) {
  const scratch = nativeGitScratch();
  return scratch === undefined
    ? undefined
    : gitRepositoryConfiguration({ ...scratch, credentials });
}

export function nativeKeptAncestry(
  credentials: RepositoryCredentialPort,
): ActionReachAncestry {
  const scratch = nativeGitScratch();
  const port: CommitAncestryPort =
    scratch === undefined
      ? { ancestry: () => Promise.resolve("Unknown") }
      : gitCommitAncestry({ ...scratch, credentials });
  return actionReachAncestry({
    port,
    monotonicNowMs: () => performance.now(),
  });
}

export function nativeActionReach(
  pools: Pick<NativePools, "pool">,
  access: ProjectAccess,
  ancestry: ActionReachAncestry,
): TicketActionReaches {
  return ticketActionReaches({
    access,
    store: postgresTicketActionReach(pools.pool),
    ancestry,
    pacing: systemPacing,
  });
}

export function nativeActionApprovals(
  pools: Pick<NativePools, "pool">,
  reporters: readonly ActionReporter[],
  handoffs: HandoffContentPort,
  ancestry: ActionReachAncestry,
): ActionApprovals {
  return actionApprovals({
    readers: rosterActionReaders(reporters, {
      BearerSecret: bearerSecretReaders(),
    }),
    store: postgresActionApprovals(pools.pool),
    ancestry,
    handoffs,
    pacing: systemPacing,
  });
}

export function nativeTicketLandings(
  pools: Pick<NativePools, "pool">,
  access: ProjectAccess,
  artifacts: Pick<ProjectArtifactPort, "readArtifact">,
): TicketLandingReads {
  return ticketLandingReads({
    access,
    store: postgresTicketLandings(pools.pool),
    stacks: postgresTicketLandingStacks(pools.pool),
    artifacts,
  });
}

export function nativeLandingQueues(
  pools: Pick<NativePools, "pool">,
  access: ProjectAccess,
): LandingQueueReads {
  return landingQueueReads({
    access,
    store: postgresLandingQueues(pools.pool),
  });
}

function forgeAppKey(
  idVariable: string,
  keyFileVariable: string,
): ForgeAppKey | undefined {
  return forgeAppKeyOf(
    {
      appId: idVariable,
      appKeyFile: keyFileVariable,
      apiUrl: forgeApiUrlVariable,
      timeoutMs: forgeTimeoutVariable,
    },
    process.env,
    positiveOptionalEnvironment,
  );
}

export function forgePortalKey(): ForgeAppKey | undefined {
  return forgeAppKey(forgeAppIdVariable, forgeAppKeyFileVariable);
}

const forgeKeyFileVariables: Readonly<Record<ForgeApp, string>> = {
  portal: forgeAppKeyFileVariable,
  worker: forgeWorkerAppKeyFileVariable,
};

export interface ForgeAppPair {
  readonly app: ForgeApp;
  readonly key: ForgeAppKey;
}

export function forgeAppPairs(): readonly ForgeAppPair[] {
  const portal = forgePortalKey();
  const worker = forgeAppKey(
    forgeWorkerAppIdVariable,
    forgeWorkerAppKeyFileVariable,
  );
  return [
    ...(portal === undefined ? [] : [{ app: portalForgeApp, key: portal }]),
    ...(worker === undefined ? [] : [{ app: "worker" as const, key: worker }]),
  ];
}

async function forgeKeyUnusable(
  keyFileVariable: string,
  key: ForgeAppKey,
): Promise<string | undefined> {
  const verdict = await githubInstallationTokensPrecondition(
    githubInstallationTokensOptions(key),
  ).check(new AbortController().signal);
  return verdict.met === "Met"
    ? undefined
    : `${keyFileVariable}: ${verdict.why}`;
}

function forgeAppHalf(pair: ForgeAppPair): RepositoryOnboardingForgeApp {
  const options = githubInstallationTokensOptions(pair.key);
  return {
    forge: githubForgeId,
    app: pair.app,
    addressOf: githubRepositoryAddressOf,
    apps: githubApps(options),
    directory: githubInstallationDirectory(options),
    installationRepositories: githubInstallationRepositories({
      ...options,
      tokens: githubInstallationTokens(options),
      repositoriesMax: forgeRepositoriesMax(),
    }),
  };
}

export async function forgeKeysUnusable(
  pairs: readonly ForgeAppPair[],
): Promise<string | undefined> {
  for (const pair of pairs) {
    const unusable = await forgeKeyUnusable(
      forgeKeyFileVariables[pair.app],
      pair.key,
    );
    if (unusable !== undefined) return unusable;
  }
  return undefined;
}

async function forgeKeysReady(
  pairs: readonly ForgeAppPair[],
  pools: NativePools,
): Promise<void> {
  const unusable = await forgeKeysUnusable(pairs);
  if (unusable === undefined) return;
  await pools.pool.end();
  throw new Error(unusable);
}

function forgeRepositoriesMax(): number {
  const asked = positiveEnvironment(
    forgeRepositoriesMaxVariable,
    githubInstallationRepositoriesDefaults.repositoriesMax,
  );
  if (asked > forgeRepositoriesAnsweredMax)
    throw new Error(
      `${forgeRepositoriesMaxVariable} must be at most ${String(forgeRepositoriesAnsweredMax)}`,
    );
  return asked;
}

function bootstrapWorkerImage(): string | undefined {
  const image = process.env[bootstrapWorkerImageVariable];
  if (image === undefined || image.length === 0) return undefined;
  const fault = bootstrapImageFault(image);
  if (fault !== undefined)
    throw new Error(
      `${bootstrapWorkerImageVariable} cannot be named by a bootstrap configuration: ${fault}`,
    );
  return image;
}

export function nativePublicOrigin(): string | undefined {
  const publicOrigin = process.env[publicOriginVariable];
  if (publicOrigin === undefined || publicOrigin.length === 0) return undefined;
  const fault = bootstrapPublicOriginFault(publicOrigin);
  if (fault !== undefined)
    throw new Error(
      `${publicOriginVariable} must be an http or https origin with nothing after it, such as https://chuggy.example, that a bootstrap configuration can name: ${fault}`,
    );
  return publicOrigin;
}

export interface NativeForge {
  readonly credentials: RepositoryCredentialPort;
  readonly minting: ForgeCredentialMinting | undefined;
  readonly onboarding: RepositoryOnboarding;
  readonly proposalMerges: TicketProposalMerges;
  readonly repositories:
    | (RepositoryConfigurationSnapshotPort & RepositoryDefaultBranchPort)
    | undefined;
}

async function nativeForge(
  pools: NativePools,
  access: ProjectAccess,
): Promise<NativeForge> {
  const pairs = forgeAppPairs();
  await forgeKeysReady(pairs, pools);
  const portal = pairs.find((pair) => pair.app === portalForgeApp);
  const others = pairs
    .filter((pair) => pair.app !== portalForgeApp)
    .map(forgeAppHalf);
  const image = bootstrapWorkerImage();
  const publicOrigin = nativePublicOrigin();
  const minting = composeForgeRepositoryMinting(
    pools.pool,
    portal?.key,
    "Settled",
  );
  const credentials = nativeRepositoryCredentials(minting);
  const repositories = repositoryConfigurationSnapshots(credentials);
  const half = portal === undefined ? undefined : forgeAppHalf(portal);
  const authorization = await nativeForgeAuthorization(portal, half, pools);
  return {
    credentials,
    minting:
      minting === undefined
        ? undefined
        : composeForgeCredentialMinting(pools.pool, access, minting.tokens),
    proposalMerges: composeTicketProposalMerges(
      pools.pool,
      access,
      minting?.tokens,
    ),
    repositories,
    onboarding: composeRepositoryOnboarding({
      apiPool: pools.pool,
      access,
      credentials,
      forgeApps: half === undefined ? others : [half, ...others],
      ...(repositories === undefined ? {} : { repositories }),
      ...(image === undefined ? {} : { bootstrapImage: image }),
      ...(publicOrigin === undefined ? {} : { publicOrigin }),
      ...(authorization === undefined ? {} : { authorization }),
    }),
  };
}

async function nativeForgeRefused(
  pools: NativePools,
  why: string,
): Promise<never> {
  await pools.pool.end();
  throw new Error(why);
}

export type ForgeClientSecretSetting<T> =
  | { readonly setting: "Named"; readonly path: string; readonly portal: T }
  | { readonly setting: "Absent" }
  | { readonly setting: "Refused"; readonly why: string };

export async function forgeClientSecretSetting<T>(
  portal: T | undefined,
): Promise<ForgeClientSecretSetting<T>> {
  const path = process.env[forgeClientSecretFileVariable];
  if (path === undefined || path.length === 0) return { setting: "Absent" };
  const presence = await githubClientSecretPresence({
    clientSecretPath: path,
  });
  if (presence === "Absent") return { setting: "Absent" };
  if (presence === "Unreadable")
    return {
      setting: "Refused",
      why: `${forgeClientSecretFileVariable}: the file it names cannot be read`,
    };
  if (portal === undefined)
    return {
      setting: "Refused",
      why: `${forgeClientSecretFileVariable} is named without ${forgeAppIdVariable}`,
    };
  return { setting: "Named", path, portal };
}

async function nativeForgeAuthorization(
  portal: ForgeAppPair | undefined,
  half: RepositoryOnboardingForgeApp | undefined,
  pools: NativePools,
): Promise<RepositoryOnboardingAuthorization | undefined> {
  const secret = await forgeClientSecretSetting(
    portal === undefined || half === undefined
      ? undefined
      : { key: portal.key, half },
  );
  switch (secret.setting) {
    case "Absent":
      return undefined;
    case "Refused":
      return nativeForgeRefused(pools, secret.why);
    case "Named":
      return {
        forge: githubForgeId,
        app: portalForgeApp,
        user: githubUserAuthorization({
          ...githubInstallationTokensOptions(secret.portal.key),
          app: secret.portal.half.apps,
          clientSecretPath: secret.path,
        }),
      };
    default:
      return assertNever(secret);
  }
}

function streamNoteText(note: ProjectStreamNote): string {
  const totals = `streams=${String(note.streamsOpen)} rows=${String(note.rowsRead)}`;
  switch (note.note) {
    case "Sourced":
      return `source is ${note.state}, ${totals}`;
    case "Refused":
      return `refused a stream at capacity, ${totals}`;
    case "SlowClientClosed":
      return `closed a stream that stopped reading, ${totals}`;
    case "Swept":
      return `swept ${String(note.removed)} change rows, ${totals}`;
    case "ReadFailed":
      return `the change log read failed: ${note.failure}, ${totals}`;
    default:
      return assertNever(note);
  }
}

type HubNote = ProjectStreamNote | ThreadLiveNote;

const clientNotes: ReadonlySet<HubNote["note"]> = new Set([
  "Refused",
  "SlowClientClosed",
  "PendingClosed",
  "SentClosed",
] as const);

export const nativeNoteQuietMs = 60_000;

interface NoteRun {
  readonly total: number;
  readonly run: number;
  readonly next: number;
  readonly atMs: number;
  readonly writtenAtMs: number;
}

function nativeNotes<Note extends HubNote>(
  name: string,
  text: (note: Note) => string,
): { noted(note: Note): void } {
  const runs = new Map<string, NoteRun>();
  return {
    noted: (note) => {
      if (!clientNotes.has(note.note)) {
        process.stderr.write(`${name}: ${text(note)}\n`);
        return;
      }
      const atMs = Date.now();
      const before = runs.get(note.note);
      const began =
        before === undefined || atMs - before.atMs >= nativeNoteQuietMs;
      const run = began ? 1 : before.run + 1;
      const next = began ? 1 : before.next;
      const total = (before?.total ?? 0) + 1;
      const overdue =
        before === undefined || atMs - before.writtenAtMs >= nativeNoteQuietMs;
      const written = run === next || overdue;
      runs.set(note.note, {
        total,
        run,
        next: run === next ? 2 * next : next,
        atMs,
        writtenAtMs: written ? atMs : before.writtenAtMs,
      });
      if (written)
        process.stderr.write(`${name}: ${text(note)} times=${String(total)}\n`);
    },
  };
}

export function nativeStreamReport(): ProjectStreamReport {
  return nativeNotes("project stream", streamNoteText);
}

export function nativeThreadLiveReport(): ThreadLiveReport {
  return nativeNotes("thread live", threadLiveNoteText);
}

function nativeStreamLimits(): ProjectStreamLimits {
  return {
    ...projectStreamLimitsDefault,
    connectionsMax: positiveEnvironment(
      "CHUG_API_STREAM_CONNECTIONS_MAX",
      projectStreamLimitsDefault.connectionsMax,
    ),
    maxAgeMs: positiveEnvironment(
      "CHUG_API_STREAM_MAX_AGE_MS",
      projectStreamLimitsDefault.maxAgeMs,
    ),
    heartbeatMs: positiveEnvironment(
      "CHUG_API_STREAM_HEARTBEAT_MS",
      projectStreamLimitsDefault.heartbeatMs,
    ),
    sweepMs: positiveEnvironment(
      "CHUG_API_STREAM_SWEEP_MS",
      projectStreamLimitsDefault.sweepMs,
    ),
    sweepRowsMax: positiveEnvironment(
      "CHUG_API_STREAM_SWEEP_ROWS_MAX",
      projectStreamLimitsDefault.sweepRowsMax,
    ),
  };
}

export function nativeStreamHub(
  pool: ReturnType<typeof postgresPool>,
  web: Parameters<typeof projectResourceReader>[0],
): ProjectStreamHub {
  return projectStreamHub({
    log: postgresProjectChangeLog(pool),
    doorbell: postgresProjectChangeDoorbell(
      requiredEnvironment(databaseUrlVariable),
    ),
    reader: projectResourceReader(web),
    timers: systemStreamTimers,
    report: nativeStreamReport(),
    limits: nativeStreamLimits(),
  });
}

function threadLiveNoteText(note: ThreadLiveNote): string {
  const totals = `connections=${String(note.connectionsOpen)} sessions=${String(note.sessionsHeld)} heldBytes=${String(note.heldBytes)} pendingBytes=${String(note.pendingBytes)} sentBytes=${String(note.sentBytes)} events=${String(note.eventsHeard)} unread=${String(note.payloadsUnread)} shed=${String(note.payloadsShed)}`;
  switch (note.note) {
    case "Sourced":
      return `the lane is ${note.source}, ${totals}`;
    case "Refused":
      return `refused a connection at capacity, ${totals}`;
    case "SlowClientClosed":
      return `cut a connection that stopped reading, ${totals}`;
    case "PendingClosed":
      return `cut a connection behind past what the connections behind may hold unwritten, ${totals}`;
    case "SentClosed":
      return `cut the connection written the most, past what the open connections may have been written, ${totals}`;
    case "Unread":
      return `dropped payloads that were not live events, ${totals}`;
    case "Shed":
      return `left payloads unread past what one window reads, and dropped what was held, ${totals}`;
    default:
      return assertNever(note);
  }
}

export function nativeThreadLiveLimits(): ThreadLiveLimits {
  const defaults = threadLiveLimitsDefault;
  return {
    connectionsMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_CONNECTIONS_MAX",
      defaults.connectionsMax,
    ),
    sessionReadersMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_SESSION_READERS_MAX",
      defaults.sessionReadersMax,
    ),
    maxAgeMs: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_MAX_AGE_MS",
      defaults.maxAgeMs,
    ),
    heartbeatMs: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_HEARTBEAT_MS",
      defaults.heartbeatMs,
    ),
    slowClientWaitMs: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_SLOW_CLIENT_WAIT_MS",
      defaults.slowClientWaitMs,
    ),
    pendingBytesMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_PENDING_BYTES_MAX",
      defaults.pendingBytesMax,
    ),
    sentBytesMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_SENT_BYTES_MAX",
      defaults.sentBytesMax,
    ),
    sessionsHeldMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_SESSIONS_HELD_MAX",
      defaults.sessionsHeldMax,
    ),
    heldBytesMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_HELD_BYTES_MAX",
      defaults.heldBytesMax,
    ),
    sessionTextBytesMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_SESSION_TEXT_BYTES_MAX",
      defaults.sessionTextBytesMax,
    ),
    sessionIdleMs: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_SESSION_IDLE_MS",
      defaults.sessionIdleMs,
    ),
    windowMs: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_WINDOW_MS",
      defaults.windowMs,
    ),
    windowEventsMax: positiveEnvironment(
      "CHUG_API_THREAD_LIVE_WINDOW_EVENTS_MAX",
      defaults.windowEventsMax,
    ),
  };
}

export function nativeThreadLiveHub(): ThreadLiveHub {
  return threadLiveHub({
    lane: postgresSessionLiveLane(requiredEnvironment(databaseUrlVariable)),
    timers: systemStreamTimers,
    report: nativeThreadLiveReport(),
    framed: threadLiveFramed,
    limits: nativeThreadLiveLimits(),
  });
}

function nativeShutdown(
  app: ReturnType<typeof createNativeHttpApp>,
  streamsClosed: () => Promise<void>,
  drainMs: number,
): () => Promise<void> {
  let started = false;
  return async () => {
    if (started) return;
    started = true;
    await streamsClosed();
    const force = setTimeout(() => {
      app.server.closeAllConnections();
    }, drainMs);
    try {
      await app.close();
    } finally {
      clearTimeout(force);
    }
  };
}

function nativeShutdownSignals(shutdown: () => Promise<void>): void {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void shutdown().catch((failure: unknown) => {
        const message =
          failure instanceof Error ? failure.message : "unknown failure";
        process.stderr.write(`native HTTP shutdown: ${message}\n`);
        process.exitCode = 1;
      });
    });
  }
}

export function nativeStopping(
  app: ReturnType<typeof createNativeHttpApp>,
  pools: NativePools,
  hubs: readonly Pick<ProjectStreamHub, "close">[],
  authority?: Pick<NativeAccessAuthority, "close">,
): void {
  const streamsClosed = async (): Promise<void> => {
    for (const hub of hubs) await hub.close();
  };
  app.addHook("onClose", async () => {
    await streamsClosed();
    await pools.pool.end();
    authority?.close();
  });
  nativeShutdownSignals(
    nativeShutdown(
      app,
      streamsClosed,
      positiveEnvironment("CHUG_API_SHUTDOWN_DRAIN_MS", 15_000),
    ),
  );
}

export function nativeAuthentication(
  oidc: PrincipalAuthentication,
  pools: NativePools,
): PrincipalAuthentication {
  return threeBearerAuthentication(
    oidc,
    postgresSessionBearerAuthority(pools.pool),
    postgresAccessTokenBearerAuthority(pools.pool, accessTokenSecretDigest),
  );
}

async function nativeAuthenticationStarted(
  config: OidcAuthenticationConfig,
  pools: NativePools,
): Promise<PrincipalAuthentication> {
  const oidc = await oidcAuthentication(config).catch(
    async (failure: unknown) => {
      await pools.pool.end();
      throw failure;
    },
  );
  return nativeAuthentication(oidc, pools);
}

function nativeDatabaseRefusal(
  database: string,
  verdict: RuntimePreconditionVerdict,
): string | undefined {
  switch (verdict.met) {
    case "Met":
      return undefined;
    case "Refused":
      return `${database} ${verdict.why}`;
    case "Undecided":
      return `${database} could not be reached or queried — ${verdict.why}`;
    default:
      return assertNever(verdict);
  }
}

export async function nativeDatabasesReady(
  pool: ReturnType<typeof postgresPool>,
): Promise<void> {
  const refusal = nativeDatabaseRefusal(
    "the native HTTP database",
    await apiDatabaseReady(pool),
  );
  if (refusal === undefined) return;
  await pool.end();
  throw new Error(refusal);
}

export function nativeThreadPorts(
  pools: NativePools,
  artifacts: SessionStoreReadPort,
): NativeThreadPorts {
  return {
    threads: postgresThreads(pools.pool, {
      streamsMax: sessionStoreStreamsAnswered,
    }),
    sessions: threadSessionMint(),
    seeding: postgresThreadSeeding(pools.pool),
    rows: postgresSessionStoreRows(pools.pool),
    store: artifacts,
    context: postgresSessionContext(pools.pool),
    credentialSlot: requiredEnvironment(threadCredentialSlotVariable),
  };
}

function nativeComposedWeb(
  pools: NativePools,
  keying: IdempotencyKeying,
  access: ProjectAccess,
  artifacts: ReturnType<typeof artifactStore>,
  ports: {
    readonly repositories: NativeForge["repositories"];
    readonly threads: NativeThreadPorts;
    readonly usageResume: TicketUsageResumeBounds;
  },
) {
  return composeNativeWeb(
    pools.pool,
    keying,
    access,
    postgresExecutionBacklogGuard(pools.pool),
    undefined,
    undefined,
    undefined,
    artifacts,
    ports.repositories,
    ports.threads,
    ports.usageResume,
    nativePoolPlaneMemoryMibDefault(),
  );
}

function nativeUsageResumeBounds(): TicketUsageResumeBounds {
  const bounds = schedulerPassBounds({
    [schedulerPassBoundsVariable]: process.env[schedulerPassBoundsVariable],
  });
  return {
    lossesMax: bounds.attemptRetriesMax,
    rateLimitsMax: bounds.attemptRateLimitsMax,
  };
}

function nativeListening(
  app: ReturnType<typeof createNativeHttpApp>,
): Promise<string> {
  return app.listen({
    host: process.env["CHUG_API_HOST"] ?? "127.0.0.1",
    port: positiveEnvironment("CHUG_API_PORT", 3_000),
  });
}

async function main(): Promise<void> {
  const keying = idempotencyKeying();
  const authenticationConfig = oidcConfig();
  const agreements = nativeAgreementStandings();
  const reporters = nativeActionReporters();
  const pools = nativePools();
  const { pool } = pools;
  await nativeDatabasesReady(pool);
  const authentication = await nativeAuthenticationStarted(
    authenticationConfig,
    pools,
  );
  const authority = nativeAccessAuthority();
  const access = authority.reading.access;
  const { artifacts, uploadBytesMax } = nativeArtifacts();
  const forge = await nativeForge(pools, access);
  const threads = nativeThreadPorts(pools, artifacts);
  const usageResume = nativeUsageResumeBounds();
  const web = nativeComposedWeb(pools, keying, access, artifacts, {
    repositories: forge.repositories,
    threads,
    usageResume,
  });
  const hub = nativeStreamHub(pool, web);
  const threadLive = nativeThreadLiveHub();
  const ancestry = nativeKeptAncestry(forge.credentials);
  const app = createNativeHttpApp(
    web,
    authentication,
    nativeReadiness(pool, authority.reading.readiness),
    postgresInstallationAuthority(pool),
    nativeHttpLimitsUploading(uploadBytesMax),
    hub,
    composeSelectorProjectSettings(pool, access),
    forge.minting,
    forge.onboarding,
    nativeProjectCreation(pool, authority),
    composeExecutionPlacement(pool, access),
    composeSessionPlacement(pool, access),
    threadLive,
    nativeActionReports(pools, reporters),
    nativeActionReach(pools, access, ancestry),
    nativeTicketLandings(pools, access, artifacts),
    nativePersonalRunners(pool, access),
    composeThreadLimits(pool, access, authenticationConfig.issuer),
    composeMemberChat(pool, access, threads),
    nativeProjectInbox(pools, access, usageResume, artifacts),
    postgresAgentAccounts(pool),
    runnerReleasesPinned(),
    nativeLandingQueues(pools, access),
    nativeUnrunDeletions(pool, access, authority.erasure),
    composeTicketTakes(pool, access),
    forge.proposalMerges,
    composeAccessTokens(pool, access),
    composeProjectConnectors(pool, access),
    appearanceService(postgresAppearance(pool)),
    composeProjectAppearance(pool, access, artifacts),
    agreements,
    nativeActionApprovals(pools, reporters, artifacts, ancestry),
  );
  nativeStopping(app, pools, [hub, threadLive], authority);
  await nativeListening(app);
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await main().catch((failure: unknown) => {
    const message =
      failure instanceof Error ? failure.message : "unknown startup failure";
    process.stderr.write(`native HTTP server: ${message}\n`);
    process.exitCode = 1;
  });
