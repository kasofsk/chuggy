import { createHash, randomUUID } from "node:crypto";

import type pg from "pg";

import { artifactRootPrecondition } from "./adapters/artifacts/artifactRoot.ts";
import {
  artifactStore,
  type ArtifactStoreOptions,
} from "./adapters/artifacts/artifactStore.ts";
import {
  credentialFiles,
  credentialFilesPrecondition,
  forgeCredentialFiles,
  forgeCredentialFilesPrecondition,
  type CredentialFilesOptions,
  type ForgeCredentialFilesOptions,
} from "./adapters/credentials/credentialFiles.ts";
import { githubChangeProposals } from "./adapters/forge/githubChangeProposals.ts";
import { githubRepositoryHost } from "./adapters/forge/githubAddress.ts";
import { githubPipelinePaths } from "./adapters/forge/githubPipelines.ts";
import { githubQueueFailedChecks } from "./adapters/forge/githubQueueFailedChecks.ts";
import {
  githubInstallationTokens,
  githubInstallationTokensOptions,
  githubInstallationTokensPrecondition,
  githubInstallationTokensSettled,
} from "./adapters/forge/githubInstallationTokens.ts";
import {
  mintedRepositoryCredentials,
  mintedRepositoryTokens,
} from "./adapters/forge/mintedCredentials.ts";
import { postgresForgeInstallations } from "./adapters/postgres/forgeInstallation.ts";
import {
  forgeCredentialsByHost,
  repositoryCredentialsByHost,
} from "./interpreter/forgeCredentials.ts";
import {
  forgeBindingOf,
  type ChangeProposalForges,
  type ChangeProposalPort,
  type ForgeCredentialPort,
  type ForgeRepositoryBinding,
  type QueueFailedChecksPort,
} from "./interpreter/changeProposal.ts";
import {
  gitAvailablePrecondition,
  gitScratchWritablePrecondition,
} from "./adapters/git/gitPrerequisites.ts";
import { gitPromotion } from "./adapters/git/gitPromotion.ts";
import { postgresOperationInbox } from "./adapters/postgres/operationInbox.ts";
import { postgresEpics } from "./adapters/postgres/epics.ts";
import {
  postgresInboxReads,
  postgresNativeReads,
  type TicketUsageResumeBounds,
} from "./adapters/postgres/nativeReads.ts";
import { projectInbox, type ProjectInbox } from "./interpreter/projectInbox.ts";
import {
  postgresAuthoring,
  postgresRepositoryConfigurationsHeld,
} from "./adapters/postgres/authoring.ts";
import {
  postgresProjectRepositoryBinding,
  postgresRepositoryConfigurationImportAttempts,
  postgresRepositoryConfigurationImportAttemptsRead,
} from "./adapters/postgres/repositoryConfiguration.ts";
import {
  forgeCredentialMinting,
  type ForgeCredentialMinting,
} from "./interpreter/forgeCredentials.ts";
import {
  githubForgeId,
  portalForgeApp,
  type ForgeAppKey,
  type ForgePermissionSet,
  type ForgeRepositoryTokens,
} from "./interpreter/forgeInstallation.ts";
import {
  repositoryOnboarding,
  type RepositoryConfigurationsPorts,
  type RepositoryOnboarding,
  type RepositoryOnboardingAuthorization,
  type RepositoryOnboardingForgeApp,
} from "./interpreter/repositoryOnboarding.ts";
import {
  postgresForgeInstallationClaims,
  postgresForgeInstallationRecording,
} from "./adapters/postgres/forgeInstallation.ts";
import {
  postgresProjectRepositoryBindings,
  postgresProjectRepositoryLanding,
  postgresProjectRepositoryRetirement,
  postgresRepositoryBinding,
} from "./adapters/postgres/repositoryBinding.ts";
import { postgresNotifications } from "./adapters/postgres/notifications.ts";
import { postgresDispatchViews } from "./adapters/postgres/dispatchViews.ts";
import {
  postgresMemberChatProjects,
  postgresProjectInventory,
} from "./adapters/postgres/projectInventory.ts";
import { memberChat, type MemberChat } from "./interpreter/memberChat.ts";
import { postgresExecutionPlacement } from "./adapters/postgres/executionPlacement.ts";
import { postgresProjectAppearance } from "./adapters/postgres/projectAppearance.ts";
import { postgresProjectImages } from "./adapters/postgres/projectImages.ts";
import {
  projectImageService,
  type ProjectAppearanceServices,
} from "./interpreter/projectImages.ts";
import { postgresAppearance } from "./adapters/postgres/appearance.ts";
import { projectAppearanceService } from "./interpreter/projectAppearance.ts";
import { postgresTicketTakes } from "./adapters/postgres/ticketTake.ts";
import { ticketTakes, type TicketTakes } from "./interpreter/ticketTake.ts";
import { postgresAccessTokens } from "./adapters/postgres/accessToken.ts";
import { postgresProjectConnectors } from "./adapters/postgres/projectConnectors.ts";
import {
  projectConnectorAdministration,
  type ProjectConnectorAdministration,
} from "./interpreter/projectConnectors.ts";
import { accessTokenSecrets } from "./adapters/crypto/accessTokenMint.ts";
import {
  accessTokenService,
  type AccessTokenService,
} from "./interpreter/accessToken.ts";
import { postgresTicketProposedLandings } from "./adapters/postgres/ticketProposedLanding.ts";
import {
  ticketProposalMerges,
  type TicketProposalMerges,
} from "./interpreter/ticketProposalMerge.ts";
import {
  postgresProjectDeletion,
  postgresTenantDeletion,
} from "./adapters/postgres/unrunDeletion.ts";
import type { UnrunDeletions } from "./adapters/http/server.ts";
import {
  projectDeletion,
  tenantDeletion,
  type AccessErasure,
} from "./interpreter/unrunDeletion.ts";
import { postgresThreadLimits } from "./adapters/postgres/threadLimit.ts";
import {
  threadLimitAdministration,
  type ThreadLimitAdministration,
} from "./interpreter/threadLimit.ts";
import {
  postgresSessionPlacement,
  postgresSessionRouteReads,
} from "./adapters/postgres/sessionPlacement.ts";
import {
  sessionPlacementAdministration,
  type SessionPlacementAdministration,
} from "./interpreter/sessionPlacement.ts";
import {
  executionPlacementAdministration,
  type ExecutionPlacementAdministration,
} from "./interpreter/executionPlacement.ts";
import { postgresProjectCreation } from "./adapters/postgres/projectCreation.ts";
import {
  projectCreation,
  type ProjectCreation,
  type ProjectCreationAuthority,
  type TenantClaims,
} from "./interpreter/projectCreation.ts";
import { postgresSelectorProjectSettings } from "./adapters/postgres/selectorProjectSettings.ts";
import { authorizedProjectInventory } from "./interpreter/projectInventory.ts";
import {
  selectorProjectSettingsAdministration,
  type SelectorProjectSettingsAdministration,
} from "./interpreter/selectorProjectSettings.ts";
import { postgresFinalizer } from "./adapters/postgres/finalizer.ts";
import { postgresEvaluationStack } from "./adapters/postgres/evaluationStack.ts";
import { postgresTicketBrief } from "./adapters/postgres/ticketBrief.ts";
import {
  asFinalizationAttemptId,
  asInputBundleId,
  checkedFinalizerConfig,
  finalizerDefaults,
  type FinalizerConfig,
  type GitPromotionPort,
  type RepositoryCredentialPort,
} from "./interpreter/finalizer.ts";
import {
  asProjectArtifactId,
  type CanonicalFinalization,
  type FinalizerIdentityFactory,
  type HandoffContentPort,
  type ProjectArtifactPort,
} from "./interpreter/finalizerPreparation.ts";
import {
  projectArtifactIdentityText,
  type ProjectArtifactMinting,
} from "./interpreter/projectArtifact.ts";
import type { FinalizerService } from "./interpreter/finalizerRun.ts";
import { restackRefusals } from "./interpreter/stackRestack.ts";
import type {
  FinalizerSettings,
  ForgeBindingFile,
  RepositoryCredentialFile,
} from "./interpreter/finalizerSettings.ts";
import type { RuntimePrecondition } from "./interpreter/serviceRuntime.ts";
import {
  silentFinalizerTelemetry,
  type FinalizerTelemetry,
} from "./interpreter/finalizerTelemetry.ts";
import { postgresProjectDecision } from "./adapters/postgres/projectDecision.ts";
import { postgresProjectDiscovery } from "./adapters/postgres/projectDiscovery.ts";
import { postgresProjectStore } from "./adapters/postgres/projectStore.ts";
import type { IdempotencyKeying } from "./adapters/postgres/keying.ts";
import type { OperationInbox } from "./interpreter/operationInbox.ts";
import {
  nativeWeb,
  type NativeThreadPorts,
  type NativeWeb,
  type ProjectAccess,
  type ProjectInventory,
} from "./interpreter/nativeWeb.ts";
import type { ProjectDecision } from "./interpreter/projectDecision.ts";
import type { ProjectDiscovery } from "./interpreter/projectDiscovery.ts";
import type { ProjectStore } from "./interpreter/projectStore.ts";
import type { ExecutionBacklogGuard } from "./interpreter/schedulerContext.ts";
import { postgresOperationalReads } from "./adapters/postgres/operationalReads.ts";
import { postgresRunEvidenceReads } from "./adapters/postgres/runEvidence.ts";
import type { OutputContentPort } from "./interpreter/operationsView.ts";
import type { RunEvidenceContentPort } from "./interpreter/runEvidence.ts";
import type {
  RepositoryConfigurationSnapshotPort,
  RepositoryDefaultBranchPort,
} from "./interpreter/repositoryConfiguration.ts";
import {
  silentTicketServiceMetrics,
  ticketServiceDefaults,
  type TicketServiceConfig,
  type TicketServiceMetrics,
} from "./interpreter/ticketService.ts";
import type { ExecutionSchedulerService } from "./interpreter/executionSchedulerRun.ts";
import { dependencyDeliveriesRead } from "./interpreter/dependencyDelivery.ts";
import { postgresDependencyPins } from "./adapters/postgres/dependencyDeliveries.ts";
import {
  postgresFailedLanding,
  postgresPriorEvaluationReports,
  postgresPriorWorkReports,
} from "./adapters/postgres/evaluationReports.ts";
import { postgresPinnedConfigurations } from "./adapters/postgres/pinnedConfigurations.ts";
import {
  postgresProjectNorthStar,
  postgresReadOnlyRepositories,
} from "./adapters/postgres/repositoryBinding.ts";
import { postgresTicketLandings } from "./adapters/postgres/ticketLandings.ts";

export interface TicketService {
  readonly inbox: OperationInbox;
  readonly discovery: ProjectDiscovery;
  readonly decisions: ProjectDecision;
  readonly projects: ProjectStore;
}

export function composeProjectCreation(
  apiPool: pg.Pool,
  access: ProjectAccess,
  claims: TenantClaims,
  authority: ProjectCreationAuthority | undefined,
): ProjectCreation {
  return projectCreation({
    access,
    claims,
    store: postgresProjectCreation(apiPool),
    ...(authority === undefined ? {} : { authority }),
  });
}

export function composeUnrunDeletions(
  apiPool: pg.Pool,
  access: ProjectAccess,
  erasure: AccessErasure,
): UnrunDeletions {
  const ports = { access, erasure };
  return {
    projects: projectDeletion(ports, postgresProjectDeletion(apiPool)),
    tenants: tenantDeletion(ports, postgresTenantDeletion(apiPool)),
  };
}

export function composeSessionPlacement(
  apiPool: pg.Pool,
  access: ProjectAccess,
): SessionPlacementAdministration {
  return sessionPlacementAdministration(
    access,
    postgresSessionPlacement(apiPool),
  );
}

export function composeProjectAppearance(
  apiPool: pg.Pool,
  access: ProjectAccess,
  artifacts: Pick<ProjectArtifactPort, "readArtifact">,
): ProjectAppearanceServices {
  return {
    themes: projectAppearanceService(
      access,
      postgresProjectAppearance(apiPool),
      postgresAppearance(apiPool),
    ),
    images: projectImageService({
      access,
      store: postgresProjectImages(apiPool),
      artifacts,
    }),
  };
}

export function composeTicketTakes(
  apiPool: pg.Pool,
  access: ProjectAccess,
): TicketTakes {
  return ticketTakes(access, postgresTicketTakes(apiPool));
}

export function composeAccessTokens(
  apiPool: pg.Pool,
  access: ProjectAccess,
): AccessTokenService {
  return accessTokenService({
    access,
    store: postgresAccessTokens(apiPool),
    secrets: accessTokenSecrets(),
  });
}

export function composeProjectConnectors(
  apiPool: pg.Pool,
  access: ProjectAccess,
): ProjectConnectorAdministration {
  return projectConnectorAdministration({
    access,
    store: postgresProjectConnectors(apiPool),
  });
}

export function composeTicketProposalMerges(
  apiPool: pg.Pool,
  access: ProjectAccess,
  tokens: ForgeRepositoryTokens | undefined,
): TicketProposalMerges {
  const store = postgresTicketProposedLandings(apiPool);
  if (tokens === undefined) return ticketProposalMerges({ access, store });
  const credentials = forgeCredentialsByHost(
    [{ repositoryHost: githubRepositoryHost, tokens, permissions: "propose" }],
    { credential: () => Promise.resolve({ resolved: "Denied" }) },
  );
  return ticketProposalMerges({
    access,
    store,
    proposals: githubChangeProposals({ credentials, fetch }),
  });
}

export function composeThreadLimits(
  apiPool: pg.Pool,
  access: ProjectAccess,
  issuer: string,
): ThreadLimitAdministration {
  return threadLimitAdministration(
    access,
    postgresThreadLimits(apiPool),
    issuer,
  );
}

export function composeExecutionPlacement(
  apiPool: pg.Pool,
  access: ProjectAccess,
): ExecutionPlacementAdministration {
  return executionPlacementAdministration(
    access,
    postgresExecutionPlacement(apiPool),
  );
}

export function composeSelectorProjectSettings(
  apiPool: pg.Pool,
  access: ProjectAccess,
): SelectorProjectSettingsAdministration {
  return selectorProjectSettingsAdministration(
    access,
    postgresSelectorProjectSettings(apiPool),
  );
}

export function composeProjectInbox(
  apiPool: pg.Pool,
  access: ProjectAccess,
  usageResume?: TicketUsageResumeBounds,
  handoffs?: HandoffContentPort,
): ProjectInbox {
  return projectInbox(access, {
    store: postgresInboxReads(apiPool, usageResume),
    operationalReads: postgresOperationalReads(apiPool),
    ...(handoffs === undefined ? {} : { handoffs }),
  });
}

export interface RepositoryCredentialComposition {
  readonly minting?: RepositoryCredentialMinting;
  readonly permissions: ForgePermissionSet;
  readonly sources: readonly RepositoryCredentialFile[];
  readonly credentialBytesMax?: number;
}

export interface RepositoryCredentialMinting {
  readonly tokens: ForgeRepositoryTokens;
}

export type ForgeTokenSettling = "Settled" | "Immediate";

export function repositoryCredentialFileOptions(
  composition: RepositoryCredentialComposition,
): CredentialFilesOptions {
  return {
    sources: composition.sources,
    ...(composition.credentialBytesMax === undefined
      ? {}
      : { credentialBytesMax: composition.credentialBytesMax }),
  };
}

export function composeForgeRepositoryMinting(
  pool: pg.Pool,
  forge: ForgeAppKey | undefined,
  settling: ForgeTokenSettling,
): RepositoryCredentialMinting | undefined {
  if (forge === undefined) return undefined;
  const options = githubInstallationTokensOptions(forge);
  return {
    tokens: mintedRepositoryTokens({
      forge: githubForgeId,
      app: portalForgeApp,
      repositoryHost: githubRepositoryHost,
      installations: postgresForgeInstallations(pool),
      tokens: githubInstallationTokens(
        settling === "Settled"
          ? githubInstallationTokensSettled(options)
          : options,
      ),
      bindings: postgresProjectRepositoryLanding(pool),
    }),
  };
}

export function composeRepositoryCredentials(
  composition: RepositoryCredentialComposition,
): RepositoryCredentialPort {
  const files = credentialFiles(repositoryCredentialFileOptions(composition));
  const minting = composition.minting;
  if (minting === undefined) return files;
  return repositoryCredentialsByHost(
    [
      {
        repositoryHost: githubRepositoryHost,
        credentials: mintedRepositoryCredentials({
          tokens: minting.tokens,
          permissions: composition.permissions,
        }),
      },
    ],
    files,
  );
}

export function composeFinalizerRepositoryCredentials(
  options: CredentialFilesOptions,
  minting: RepositoryCredentialMinting | undefined,
): RepositoryCredentialPort {
  return composeRepositoryCredentials({
    ...(minting === undefined ? {} : { minting }),
    permissions: "write",
    ...options,
  });
}

export function composeTicketServiceCredentials(
  options: CredentialFilesOptions,
  minting: RepositoryCredentialMinting | undefined,
): RepositoryCredentialPort {
  return composeRepositoryCredentials({
    ...(minting === undefined ? {} : { minting }),
    permissions: "read",
    ...options,
  });
}

export function composeApiRepositoryCredentials(
  options: CredentialFilesOptions,
  minting: RepositoryCredentialMinting | undefined,
): RepositoryCredentialPort {
  return composeRepositoryCredentials({
    ...(minting === undefined ? {} : { minting }),
    permissions: "read",
    ...options,
  });
}

export function composeConfigurationImporterCredentials(
  options: CredentialFilesOptions,
  minting: RepositoryCredentialMinting | undefined,
): RepositoryCredentialPort {
  return composeRepositoryCredentials({
    ...(minting === undefined ? {} : { minting }),
    permissions: "read",
    ...options,
  });
}

export function composeForgeCredentialMinting(
  apiPool: pg.Pool,
  access: ProjectAccess,
  tokens: ForgeRepositoryTokens,
): ForgeCredentialMinting {
  return forgeCredentialMinting(
    access,
    postgresProjectRepositoryLanding(apiPool),
    tokens,
  );
}

export interface RepositoryOnboardingComposition {
  readonly apiPool: pg.Pool;
  readonly access: ProjectAccess;
  readonly credentials: RepositoryCredentialPort;
  readonly forgeApps: readonly RepositoryOnboardingForgeApp[];
  readonly repositories?: RepositoryConfigurationSnapshotPort &
    RepositoryDefaultBranchPort;
  readonly bootstrapImage?: string;
  readonly publicOrigin?: string;
  readonly authorization?: RepositoryOnboardingAuthorization;
}

function composeRepositoryConfigurations(
  composition: RepositoryOnboardingComposition,
  repositories: RepositoryConfigurationSnapshotPort &
    RepositoryDefaultBranchPort,
): RepositoryConfigurationsPorts {
  const authoring = postgresAuthoring(composition.apiPool);
  return {
    heads: repositories,
    imports: {
      bindings: postgresProjectRepositoryBinding(composition.apiPool),
      snapshots: repositories,
      store: authoring,
      attempts: postgresRepositoryConfigurationImportAttempts(
        composition.apiPool,
      ),
    },
    authoring,
    ...(composition.bootstrapImage === undefined
      ? {}
      : { bootstrapImage: composition.bootstrapImage }),
    ...(composition.publicOrigin === undefined
      ? {}
      : { publicOrigin: composition.publicOrigin }),
  };
}

export function composeRepositoryOnboarding(
  composition: RepositoryOnboardingComposition,
): RepositoryOnboarding {
  return repositoryOnboarding({
    access: composition.access,
    forgeApps: composition.forgeApps,
    credentials: composition.credentials,
    installations: postgresForgeInstallations(composition.apiPool),
    recording: postgresForgeInstallationRecording(composition.apiPool),
    claims: postgresForgeInstallationClaims(composition.apiPool),
    bindings: postgresProjectRepositoryBindings(composition.apiPool),
    binding: postgresRepositoryBinding(composition.apiPool),
    landing: postgresProjectRepositoryLanding(composition.apiPool),
    retirement: postgresProjectRepositoryRetirement(composition.apiPool),
    configurationsHeld: postgresRepositoryConfigurationsHeld(
      composition.apiPool,
    ),
    importAttempts: postgresRepositoryConfigurationImportAttemptsRead(
      composition.apiPool,
    ),
    ...(composition.repositories === undefined
      ? {}
      : {
          configurations: composeRepositoryConfigurations(
            composition,
            composition.repositories,
          ),
        }),
    ...(composition.authorization === undefined
      ? {}
      : { authorization: composition.authorization }),
  });
}

export interface FinalizerServiceRuntime {
  readonly git: GitPromotionPort;
  readonly forges: ChangeProposalForges;
  readonly pipelinePaths: readonly string[];
  readonly artifactRoot: string;
  readonly artifacts?: ArtifactStoreOptions;
  readonly failedChecks?: QueueFailedChecksPort;
}

export function composeChangeProposalForges(
  bindings: readonly ForgeBindingFile[],
  credentials: ForgeCredentialPort,
): ChangeProposalForges {
  const adapters = new Map<string, ChangeProposalPort>(
    bindings.map((binding) => [
      binding.forge,
      githubChangeProposals({
        credentials,
        fetch,
        hosts: {
          apiHost: binding.apiHost,
          repositoryHost: binding.repositoryHost,
        },
      }),
    ]),
  );
  const repositories: readonly ForgeRepositoryBinding[] = bindings.map(
    (binding) => ({
      binding: {
        forge: binding.forge,
        credential: binding.credentialReference,
      },
      repositoryHost: binding.repositoryHost,
    }),
  );
  return {
    selector: { select: (forge) => adapters.get(forge) },
    bindingOf: (repository) => forgeBindingOf(repositories, repository),
  };
}

function finalizerIdentities(): FinalizerIdentityFactory {
  return {
    next: () => ({
      attempt: asFinalizationAttemptId(`attempt-${randomUUID()}`),
      bundle: asInputBundleId(`bundle-${randomUUID()}`),
      conflict: asProjectArtifactId(`conflict-${randomUUID()}`),
    }),
  };
}

function projectArtifactMinting(): ProjectArtifactMinting {
  return {
    mint: (mediaType) =>
      asProjectArtifactId(projectArtifactIdentityText(mediaType, randomUUID())),
  };
}

function finalizerDigestOf(canonical: CanonicalFinalization): string {
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function composeFinalizerService(
  finalizerPool: pg.Pool,
  runtime: FinalizerServiceRuntime,
  config: FinalizerConfig = finalizerDefaults,
  metrics: FinalizerTelemetry = silentFinalizerTelemetry,
): FinalizerService {
  const artifacts = artifactStore({
    ...runtime.artifacts,
    root: runtime.artifactRoot,
  });
  return {
    store: postgresFinalizer(finalizerPool),
    git: runtime.git,
    forges: runtime.forges,
    ticketBriefs: postgresTicketBrief(finalizerPool),
    stacks: postgresEvaluationStack(finalizerPool),
    restackRefusals: restackRefusals(),
    handoffs: artifacts,
    artifacts,
    pipelinePaths: runtime.pipelinePaths,
    ...(runtime.failedChecks === undefined
      ? {}
      : { failedChecks: runtime.failedChecks }),
    identities: finalizerIdentities(),
    digestOf: finalizerDigestOf,
    config: checkedFinalizerConfig(config),
    metrics,
  };
}

export interface FinalizerRuntimeComposition {
  readonly preconditions: readonly RuntimePrecondition[];
  readonly service: (pool: pg.Pool) => FinalizerServiceRuntime;
}

export function composeFinalizerForgeCredentials(
  options: ForgeCredentialFilesOptions,
  minting: RepositoryCredentialMinting | undefined,
): ForgeCredentialPort {
  const files = forgeCredentialFiles(options);
  if (minting === undefined) return files;
  return forgeCredentialsByHost(
    [
      {
        repositoryHost: githubRepositoryHost,
        tokens: minting.tokens,
        permissions: "propose",
      },
    ],
    files,
  );
}

export function composeFinalizerFailedChecks(
  forge: ForgeAppKey | undefined,
  minting: RepositoryCredentialMinting | undefined,
): QueueFailedChecksPort | undefined {
  if (forge === undefined || minting === undefined) return undefined;
  const options = githubInstallationTokensOptions(forge);
  return githubQueueFailedChecks({
    fetch: options.fetch,
    ...(options.apiUrl === undefined ? {} : { apiUrl: options.apiUrl }),
    ...(options.requestTimeoutMs === undefined
      ? {}
      : { requestTimeoutMs: options.requestTimeoutMs }),
    tokens: minting.tokens,
  });
}

export function composeFinalizerRuntime(
  settings: FinalizerSettings,
): FinalizerRuntimeComposition {
  const credentialOptions: CredentialFilesOptions = {
    sources: settings.credentials,
    ...(settings.credentialBytesMax === undefined
      ? {}
      : { credentialBytesMax: settings.credentialBytesMax }),
  };
  const forgeOptions: ForgeCredentialFilesOptions = {
    bindings: settings.forges,
    ...(settings.credentialBytesMax === undefined
      ? {}
      : { credentialBytesMax: settings.credentialBytesMax }),
  };
  const git = settings.git;
  return {
    preconditions: [
      gitAvailablePrecondition(git.environment),
      gitScratchWritablePrecondition(git.scratchDirectory),
      artifactRootPrecondition(settings.artifactRoot),
      credentialFilesPrecondition(credentialOptions),
      forgeCredentialFilesPrecondition(forgeOptions),
      ...(settings.forge === undefined
        ? []
        : [
            githubInstallationTokensPrecondition(
              githubInstallationTokensOptions(settings.forge),
            ),
          ]),
    ],
    service: (pool) =>
      finalizerServiceRuntime(
        settings,
        composeForgeRepositoryMinting(pool, settings.forge, "Settled"),
        credentialOptions,
        forgeOptions,
      ),
  };
}

function finalizerServiceRuntime(
  settings: FinalizerSettings,
  minting: RepositoryCredentialMinting | undefined,
  credentialOptions: CredentialFilesOptions,
  forgeOptions: ForgeCredentialFilesOptions,
): FinalizerServiceRuntime {
  const git = settings.git;
  const credentials = composeFinalizerRepositoryCredentials(
    credentialOptions,
    minting,
  );
  const failedChecks = composeFinalizerFailedChecks(settings.forge, minting);
  return {
    ...(failedChecks === undefined ? {} : { failedChecks }),
    forges: composeChangeProposalForges(
      settings.forges,
      composeFinalizerForgeCredentials(forgeOptions, minting),
    ),
    git: gitPromotion({
      scratchDirectory: git.scratchDirectory,
      identity: { name: git.commitName, email: git.commitEmail },
      environment: git.environment,
      credentials,
      ...(git.credentialUsername === undefined
        ? {}
        : { credentialUsername: git.credentialUsername }),
      ...(git.localTimeoutSecsMax === undefined
        ? {}
        : { localTimeoutSecsMax: git.localTimeoutSecsMax }),
      ...(git.remoteTimeoutSecsMax === undefined
        ? {}
        : { remoteTimeoutSecsMax: git.remoteTimeoutSecsMax }),
      ...(git.promotionTimeoutSecsMax === undefined
        ? {}
        : { promotionTimeoutSecsMax: git.promotionTimeoutSecsMax }),
    }),
    pipelinePaths: githubPipelinePaths,
    artifactRoot: settings.artifactRoot,
  };
}

export function composeNativeWeb(
  apiPool: pg.Pool,
  keying: IdempotencyKeying,
  access: ProjectAccess,
  backlog: ExecutionBacklogGuard,
  config: TicketServiceConfig = ticketServiceDefaults,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
  inventory?: ProjectInventory,
  outputContents?: OutputContentPort &
    RunEvidenceContentPort &
    ProjectArtifactPort &
    HandoffContentPort,
  repositories?: RepositoryConfigurationSnapshotPort &
    RepositoryDefaultBranchPort,
  threads?: NativeThreadPorts,
  usageResume?: TicketUsageResumeBounds,
  memoryMibDefault?: number,
): NativeWeb {
  const inbox = postgresOperationInbox(apiPool, keying, config, metrics);
  const authoring = postgresAuthoring(apiPool);
  return nativeWeb(
    access,
    postgresNativeReads(apiPool, usageResume),
    inbox,
    authoring,
    postgresNotifications(apiPool),
    backlog,
    postgresDispatchViews(apiPool),
    inventory ??
      authorizedProjectInventory(access, postgresProjectInventory(apiPool)),
    postgresOperationalReads(apiPool, memoryMibDefault),
    outputContents,
    repositories === undefined
      ? undefined
      : {
          bindings: postgresProjectRepositoryBinding(apiPool),
          landing: postgresProjectRepositoryLanding(apiPool),
          snapshots: repositories,
          heads: repositories,
          store: authoring,
          attempts: postgresRepositoryConfigurationImportAttempts(apiPool),
        },
    postgresRunEvidenceReads(apiPool),
    outputContents,
    threads,
    postgresSessionRouteReads(apiPool),
    outputContents,
    projectArtifactMinting(),
    postgresEpics(apiPool),
    outputContents,
  );
}

export function composeMemberChat(
  apiPool: pg.Pool,
  access: ProjectAccess,
  threads: NativeThreadPorts,
): MemberChat {
  return memberChat(
    access,
    threads,
    postgresSessionRouteReads(apiPool),
    postgresMemberChatProjects(apiPool),
  );
}

export function composeTicketService(
  apiPool: pg.Pool,
  writerPool: pg.Pool,
  keying: IdempotencyKeying,
  config: TicketServiceConfig = ticketServiceDefaults,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
): TicketService {
  return {
    inbox: postgresOperationInbox(apiPool, keying, config, metrics),
    discovery: postgresProjectDiscovery(writerPool, metrics),
    decisions: postgresProjectDecision(writerPool, metrics),
    projects: postgresProjectStore(writerPool),
  };
}

export function composeSchedulerBriefingReads(
  pool: pg.Pool,
): Pick<
  ExecutionSchedulerService,
  | "configurations"
  | "priorWorkReports"
  | "priorEvaluationReports"
  | "failedLanding"
  | "readOnlyRepositories"
  | "northStar"
  | "dependencyDeliveries"
  | "ticketBriefs"
  | "bindings"
> {
  return {
    configurations: postgresPinnedConfigurations(pool),
    priorWorkReports: postgresPriorWorkReports(pool),
    priorEvaluationReports: postgresPriorEvaluationReports(pool),
    failedLanding: postgresFailedLanding(pool),
    readOnlyRepositories: postgresReadOnlyRepositories(pool),
    northStar: postgresProjectNorthStar(pool),
    dependencyDeliveries: dependencyDeliveriesRead({
      pinned: postgresDependencyPins(pool),
      landings: postgresTicketLandings(pool),
      briefs: postgresTicketBrief(pool),
    }),
    ticketBriefs: postgresTicketBrief(pool),
    bindings: postgresProjectRepositoryBinding(pool),
  };
}
