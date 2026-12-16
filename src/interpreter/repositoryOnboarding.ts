import { assertNever } from "../domain/assertNever.ts";
import {
  bootstrapConfigurationRevision,
  releaseConfigurationReadiness,
  type AuthoringStore,
  type CanonicalConfiguration,
  type ConfigurationRevisionId,
} from "./authoring.ts";
import { bootstrapConfiguration } from "./bootstrapConfiguration.ts";
import type {
  GitRefName,
  RepositoryBinding,
  RepositoryCredentialPort,
  RepositoryId,
} from "./finalizer.ts";
import {
  importRepositoryConfigurations,
  importRepositoryConfigurationsHeadUnread,
  repositoryConfigurationIgnoredField,
  type RepositoryConfigurationIgnored,
  type RepositoryConfigurationImportAttempt,
  type RepositoryConfigurationImportPorts,
  type RepositoryDefaultBranchPort,
} from "./repositoryConfiguration.ts";
import type {
  ForgeAppDescription,
  ForgeApps,
  ForgeInstallationDirectory,
  ForgeInstallationPermissions,
  ForgeInstallationRepositories,
  ForgeRepositorySelection,
  ForgeRepositorySummary,
} from "./forgeDirectory.ts";
import {
  workerPodForgeApp,
  type ForgeAccount,
  type ForgeAccountId,
  type ForgeAccountKind,
  type ForgeApp,
  type ForgeId,
  type ForgeInstallationId,
  type ForgeInstallationStore,
} from "./forgeInstallation.ts";
import type {
  ForgeInstallationClaimed,
  ForgeInstallationClaims,
  ForgeInstallationRecording,
} from "./forgeInstallationClaim.ts";
import {
  forgeAccountProof,
  type ForgeAccountProof,
  type ForgeAppClaim,
  type ForgeAuthorizationGrant,
  type ForgeUser,
  type ForgeUserAuthorization,
  type ForgeUserInstallation,
} from "./forgeAuthorization.ts";
import type { Authority, OperationId } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition, TenantId } from "./projectStore.ts";
import type {
  ProjectRepositoryBindings,
  ProjectRepositoryBindingWrite,
  ProjectRepositoryBound,
  ProjectRepositoryLandingStore,
  ProjectRepositoryLandingWrite,
  ProjectRepositoryRetirementStore,
  RepositoryFinalization,
} from "./repositoryBinding.ts";
import {
  type ForgeRepositoryAddress,
  repositoryWorkerReaches,
  type RepositoryWorkerReach,
} from "./repositoryWorkerReach.ts";

export interface ForgeAppSummary extends ForgeAppDescription {
  readonly app: ForgeApp;
}

export interface ForgeAuthorizationClient {
  readonly clientId: string;
  readonly authorizeUrl: string;
}

export type ForgeAppsResult =
  | {
      readonly result: "Apps";
      readonly apps: readonly ForgeAppSummary[];
      readonly authorization?: ForgeAuthorizationClient;
    }
  | { readonly result: "NotConfigured" }
  | { readonly result: "Unavailable" };

export interface ForgeAuthorizedApp {
  readonly app: ForgeApp;
  readonly claim: ForgeAppClaim;
}

export interface ForgeAuthorizedAccount {
  readonly account: ForgeAccount;
  readonly accountKind: ForgeAccountKind;
  readonly proof: ForgeAccountProof;
  readonly apps: readonly ForgeAuthorizedApp[];
}

export type ForgeAuthorizationResult =
  | {
      readonly result: "Authorized";
      readonly accounts: readonly ForgeAuthorizedAccount[];
      readonly truncated: boolean;
    }
  | { readonly result: "Refused" }
  | { readonly result: "Spent" }
  | { readonly result: "NotConfigured" }
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" };

export type ForgeInstallationsResult =
  | {
      readonly result: "Installations";
      readonly installations: readonly ForgeInstallationClaimed[];
      readonly truncated: boolean;
    }
  | { readonly result: "NotFound" };

export type ForgeRepositoriesResult =
  | {
      readonly result: "Repositories";
      readonly repositories: readonly ForgeRepositorySummary[];
      readonly truncated: boolean;
      readonly selection: ForgeRepositorySelection;
      readonly accountId?: ForgeAccountId;
    }
  | { readonly result: "NotConfigured" }
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" };

export type ForgeInstallationPermissionsResult =
  | {
      readonly result: "Permissions";
      readonly permissions: ForgeInstallationPermissions;
      readonly settingsUrl: string;
    }
  | { readonly result: "NotConfigured" }
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" };

export const allProjectRepositoryConfigurationsDeferrals = [
  "NotConfigured",
  "NoBootstrapImage",
  "DefaultBranchAbsent",
  "DefaultBranchUnavailable",
  "RepositoryAbsent",
  "SnapshotAbsent",
  "SnapshotUnavailable",
  "SnapshotRefused",
  "DeclarationsRefused",
  "IdentityConflict",
  "BootstrapDiffers",
  "StaleBinding",
  "NotFound",
  "ParentNotFound",
  "StepFailed",
] as const;

export type ProjectRepositoryConfigurationsDeferral =
  (typeof allProjectRepositoryConfigurationsDeferrals)[number];

export type ProjectRepositoryConfigurationsHeld =
  | { readonly result: "Imported"; readonly count: number }
  | {
      readonly result: "Bootstrapped";
      readonly revision: ConfigurationRevisionId;
    };

export type ProjectRepositoryConfigurationsResult =
  | { readonly result: "Imported"; readonly count: number }
  | {
      readonly result: "Bootstrapped";
      readonly revision: ConfigurationRevisionId;
      readonly ignored?: RepositoryConfigurationIgnored;
    }
  | {
      readonly result: "Deferred";
      readonly reason: ProjectRepositoryConfigurationsDeferral;
    };

export type ProjectRepositoryWorkerUnreached = Exclude<
  RepositoryWorkerReach,
  { readonly reach: "Covered" }
>;

type ProjectRepositoryWorkerReachField = {
  readonly workerReach?: ProjectRepositoryWorkerUnreached;
};

export type ProjectRepositoryBindResult =
  | ({
      readonly result: "Bound";
      readonly repository: RepositoryId;
      readonly landing: RepositoryFinalization;
      readonly configurations: ProjectRepositoryConfigurationsResult;
    } & ProjectRepositoryWorkerReachField)
  | { readonly result: "AlreadyBound"; readonly repository: RepositoryId }
  | { readonly result: "NotInstalled" }
  | { readonly result: "OperationConflict" }
  | { readonly result: "BoundElsewhere" }
  | { readonly result: "EpochChanged" }
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" };

export type ProjectRepositoryListed = ProjectRepositoryBound & {
  readonly lastImport?: RepositoryConfigurationImportAttempt;
} & ProjectRepositoryWorkerReachField &
  (
    | { readonly configured: false }
    | {
        readonly configured: true;
        readonly configurationsHeld: ProjectRepositoryConfigurationsHeld;
      }
  );

export interface ProjectRepositoriesQuery {
  readonly reach: boolean;
}

export type ProjectRepositoriesResult =
  | {
      readonly result: "Repositories";
      readonly repositories: readonly ProjectRepositoryListed[];
    }
  | { readonly result: "NotFound" };

export type ProjectRepositoryConfigureResult =
  | {
      readonly result: "Configurations";
      readonly repository: RepositoryId;
      readonly configurations: ProjectRepositoryConfigurationsResult;
    }
  | { readonly result: "Retired" }
  | { readonly result: "NotBound" }
  | { readonly result: "NotFound" };

export type ProjectRepositoryLandingResult =
  | { readonly result: "Written"; readonly repository: ProjectRepositoryBound }
  | {
      readonly result: "LandingMoved";
      readonly repository: ProjectRepositoryBound;
    }
  | { readonly result: "NotBound" }
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" };

export type ProjectRepositoryRetirementResult =
  | { readonly result: "Retired"; readonly repository: ProjectRepositoryBound }
  | { readonly result: "NotBound" }
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" };

export interface ForgeAuthorizationRequest extends ForgeAuthorizationGrant {
  readonly forge: ForgeId;
}

export interface ProjectRepositoryBindRequest {
  readonly repository: RepositoryId;
  readonly operation: OperationId;
}

export interface RepositoryOnboardingForgeApp {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly addressOf: (
    repository: string,
  ) => ForgeRepositoryAddress | undefined;
  readonly apps: ForgeApps;
  readonly directory: ForgeInstallationDirectory;
  readonly installationRepositories: ForgeInstallationRepositories;
}

export interface RepositoryOnboardingAuthorization {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly user: ForgeUserAuthorization;
}

export interface RepositoryConfigurationsHeld {
  readonly declared: ReadonlyMap<RepositoryId, number>;
  readonly bootstraps: ReadonlyMap<
    ConfigurationRevisionId,
    CanonicalConfiguration
  >;
}

export interface RepositoryConfigurationsHeldRead {
  held(query: {
    readonly partition: Partition;
    readonly repositories: readonly RepositoryId[];
    readonly bootstraps: readonly ConfigurationRevisionId[];
  }): Promise<RepositoryConfigurationsHeld>;
}

export interface RepositoryConfigurationImportAttemptsRead {
  attempted(query: {
    readonly partition: Partition;
    readonly repositories: readonly RepositoryId[];
  }): Promise<ReadonlyMap<RepositoryId, RepositoryConfigurationImportAttempt>>;
}

export interface RepositoryConfigurationsPorts {
  readonly heads: RepositoryDefaultBranchPort;
  readonly imports: RepositoryConfigurationImportPorts;
  readonly authoring: Pick<AuthoringStore, "createConfiguration">;
  readonly bootstrapImage?: string;
  readonly publicOrigin?: string;
}

export interface RepositoryOnboardingPorts {
  readonly access: ProjectAccess;
  readonly forgeApps: readonly RepositoryOnboardingForgeApp[];
  readonly credentials: RepositoryCredentialPort;
  readonly installations: ForgeInstallationStore;
  readonly recording: ForgeInstallationRecording;
  readonly claims: ForgeInstallationClaims;
  readonly bindings: ProjectRepositoryBindings;
  readonly binding: ProjectRepositoryBindingWrite;
  readonly landing: ProjectRepositoryLandingStore;
  readonly retirement: ProjectRepositoryRetirementStore;
  readonly configurationsHeld: RepositoryConfigurationsHeldRead;
  readonly importAttempts: RepositoryConfigurationImportAttemptsRead;
  readonly configurations?: RepositoryConfigurationsPorts;
  readonly authorization?: RepositoryOnboardingAuthorization;
}

export interface RepositoryOnboarding {
  forgeApps(): Promise<ForgeAppsResult>;

  authorizeForge(
    principal: Principal,
    tenant: TenantId,
    request: ForgeAuthorizationRequest,
  ): Promise<ForgeAuthorizationResult>;

  installations(
    principal: Principal,
    tenant: TenantId,
  ): Promise<ForgeInstallationsResult>;

  installationRepositories(
    principal: Principal,
    tenant: TenantId,
    installationId: ForgeInstallationId,
  ): Promise<ForgeRepositoriesResult>;

  installationPermissions(
    principal: Principal,
    tenant: TenantId,
    installationId: ForgeInstallationId,
  ): Promise<ForgeInstallationPermissionsResult>;

  bindRepository(
    principal: Principal,
    partition: Partition,
    request: ProjectRepositoryBindRequest,
  ): Promise<ProjectRepositoryBindResult>;

  projectRepositories(
    principal: Principal,
    partition: Partition,
    query: ProjectRepositoriesQuery,
  ): Promise<ProjectRepositoriesResult>;

  setLanding(
    principal: Principal,
    partition: Partition,
    written: ProjectRepositoryLandingWrite,
  ): Promise<ProjectRepositoryLandingResult>;

  retireRepository(
    principal: Principal,
    partition: Partition,
    repository: RepositoryId,
  ): Promise<ProjectRepositoryRetirementResult>;

  configureRepository(
    principal: Principal,
    partition: Partition,
    repository: RepositoryId,
  ): Promise<ProjectRepositoryConfigureResult>;
}

function heldForgeApp(
  ports: RepositoryOnboardingPorts,
  forge: ForgeId,
  app: ForgeApp,
): RepositoryOnboardingForgeApp | undefined {
  return ports.forgeApps.find(
    (held) => held.forge === forge && held.app === app,
  );
}

async function describedForgeApps(
  ports: RepositoryOnboardingPorts,
): Promise<ForgeAppsResult> {
  if (ports.forgeApps.length === 0) return { result: "NotConfigured" };
  const apps: ForgeAppSummary[] = [];
  let authorization: ForgeAuthorizationClient | undefined;
  for (const held of ports.forgeApps) {
    const described = await held.apps.app();
    if (described.described !== "App") return { result: "Unavailable" };
    apps.push({ app: held.app, ...described.app });
    if (
      held.forge === ports.authorization?.forge &&
      held.app === ports.authorization.app
    )
      authorization = {
        clientId: described.app.clientId,
        authorizeUrl: described.app.authorizeUrl,
      };
  }
  return {
    result: "Apps",
    apps,
    ...(authorization === undefined ? {} : { authorization }),
  };
}

function administersTenant(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  tenant: TenantId,
): Promise<Authority | undefined> {
  return ports.access.authorizeTenant(principal, tenant, "AdministerTenant");
}

interface ForgeAuthorizationContext {
  readonly authorization: RepositoryOnboardingAuthorization;
  readonly tenant: TenantId;
  readonly authority: Authority;
}

async function authorizedAppClaim(
  ports: RepositoryOnboardingPorts,
  context: ForgeAuthorizationContext,
  held: RepositoryOnboardingForgeApp,
  installation: ForgeUserInstallation,
): Promise<ForgeAppClaim> {
  const found =
    held.app === context.authorization.app
      ? {
          read: "Installation" as const,
          installationId: installation.installationId,
          accountId: installation.accountId,
        }
      : await held.directory.accountInstallation({
          account: installation.account,
          accountKind: installation.accountKind,
        });
  if (found.read === "Missing") return "Missing";
  if (found.read === "Unavailable") return "Unavailable";
  if (found.accountId !== installation.accountId) return "Missing";
  const recorded = await ports.recording.record({
    forge: held.forge,
    app: held.app,
    account: installation.account,
    accountKind: installation.accountKind,
    installationId: found.installationId,
    tenant: context.tenant,
    authority: context.authority,
  });
  return recorded === "AlreadyRecorded" ? "AlreadyClaimed" : "Claimed";
}

async function authorizedAccount(
  ports: RepositoryOnboardingPorts,
  context: ForgeAuthorizationContext,
  user: ForgeUser,
  installation: ForgeUserInstallation,
): Promise<ForgeAuthorizedAccount> {
  const proof = forgeAccountProof(user, installation);
  const apps: ForgeAuthorizedApp[] = [];
  if (proof === "Proven")
    for (const held of ports.forgeApps)
      if (held.forge === context.authorization.forge)
        apps.push({
          app: held.app,
          claim: await authorizedAppClaim(ports, context, held, installation),
        });
  return {
    account: installation.account,
    accountKind: installation.accountKind,
    proof,
    apps,
  };
}

async function authorizeForge(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  tenant: TenantId,
  request: ForgeAuthorizationRequest,
): Promise<ForgeAuthorizationResult> {
  const authority = await administersTenant(ports, principal, tenant);
  if (authority === undefined) return { result: "NotFound" };
  const authorization = ports.authorization;
  if (authorization === undefined || authorization.forge !== request.forge)
    return { result: "NotConfigured" };
  const read = await authorization.user.authorized({
    code: request.code,
    redirectUri: request.redirectUri,
    codeVerifier: request.codeVerifier,
  });
  if (read.authorized !== "User") return { result: read.authorized };
  const context = { authorization, tenant, authority };
  const accounts: ForgeAuthorizedAccount[] = [];
  for (const installation of read.installations)
    accounts.push(
      await authorizedAccount(ports, context, read.user, installation),
    );
  return { result: "Authorized", accounts, truncated: read.truncated };
}

async function claimedForgeApp(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  tenant: TenantId,
  installationId: ForgeInstallationId,
): Promise<
  | {
      readonly claim: ForgeInstallationClaimed;
      readonly forge: RepositoryOnboardingForgeApp;
    }
  | { readonly result: "NotConfigured" | "NotFound" }
> {
  if ((await administersTenant(ports, principal, tenant)) === undefined)
    return { result: "NotFound" };
  const claim = await ports.claims.claim(tenant, installationId);
  if (claim === undefined) return { result: "NotFound" };
  const forge = heldForgeApp(ports, claim.forge, claim.app);
  if (forge === undefined) return { result: "NotConfigured" };
  return { claim, forge };
}

async function installationRepositories(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  tenant: TenantId,
  installationId: ForgeInstallationId,
): Promise<ForgeRepositoriesResult> {
  const held = await claimedForgeApp(ports, principal, tenant, installationId);
  if ("result" in held) return held;
  const { claim, forge } = held;
  const read = await forge.installationRepositories.repositories({
    forge: claim.forge,
    app: claim.app,
    account: claim.account,
    installationId: claim.installationId,
  });
  switch (read.read) {
    case "Repositories":
      return {
        result: "Repositories",
        repositories: read.repositories,
        truncated: read.truncated,
        selection: read.selection,
        ...(read.accountId === undefined ? {} : { accountId: read.accountId }),
      };
    case "Denied":
      return { result: "NotFound" };
    case "Unavailable":
      return { result: "Unavailable" };
    default:
      return assertNever(read);
  }
}

async function installationPermissions(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  tenant: TenantId,
  installationId: ForgeInstallationId,
): Promise<ForgeInstallationPermissionsResult> {
  const held = await claimedForgeApp(ports, principal, tenant, installationId);
  if ("result" in held) return held;
  const read = await held.forge.directory.installationPermissions(
    held.claim.installationId,
  );
  switch (read.read) {
    case "Permissions":
      return {
        result: "Permissions",
        permissions: read.permissions,
        settingsUrl: read.settingsUrl,
      };
    case "Denied":
      return { result: "NotFound" };
    case "Unavailable":
      return { result: "Unavailable" };
    default:
      return assertNever(read);
  }
}

async function bindRepositoryBootstrapped(
  configurations: RepositoryConfigurationsPorts,
  binding: RepositoryBinding,
  head: {
    readonly branch: GitRefName;
    readonly ignored: RepositoryConfigurationIgnored | undefined;
  },
  authority: Authority,
): Promise<ProjectRepositoryConfigurationsResult> {
  if (configurations.bootstrapImage === undefined)
    return { result: "Deferred", reason: "NoBootstrapImage" };
  const created = await configurations.authoring.createConfiguration({
    partition: binding.partition,
    authority,
    revision: bootstrapConfigurationRevision(binding.repository),
    canonical: bootstrapConfiguration({
      repository: binding.repository,
      defaultBranch: head.branch,
      image: configurations.bootstrapImage,
      ...(configurations.publicOrigin === undefined
        ? {}
        : { publicOrigin: configurations.publicOrigin }),
    }),
  });
  switch (created.created) {
    case "Created":
    case "AlreadyExists":
      return {
        result: "Bootstrapped",
        revision: created.revision.revision,
        ...repositoryConfigurationIgnoredField(head.ignored),
      };
    case "IdentityConflict":
      return { result: "Deferred", reason: "BootstrapDiffers" };
    case "ParentNotFound":
      return { result: "Deferred", reason: "ParentNotFound" };
    default:
      return assertNever(created);
  }
}

async function bindRepositoryConfigurations(
  ports: RepositoryOnboardingPorts,
  binding: RepositoryBinding,
  authority: Authority,
): Promise<ProjectRepositoryConfigurationsResult> {
  const configurations = ports.configurations;
  if (configurations === undefined)
    return { result: "Deferred", reason: "NotConfigured" };
  const head = await configurations.heads.defaultBranch(binding);
  if (head.read !== "Branch") {
    await importRepositoryConfigurationsHeadUnread(
      configurations.imports.attempts,
      binding,
      head,
    );
    return {
      result: "Deferred",
      reason:
        head.read === "Absent"
          ? "DefaultBranchAbsent"
          : "DefaultBranchUnavailable",
    };
  }
  const imported = await importRepositoryConfigurations({
    partition: binding.partition,
    repository: binding.repository,
    commit: head.commit,
    authority,
    ports: configurations.imports,
  });
  switch (imported.result) {
    case "Imported":
      return { result: "Imported", count: imported.declarations };
    case "SnapshotAbsent":
      return imported.absent === "ConfigurationDirectory"
        ? bindRepositoryBootstrapped(
            configurations,
            binding,
            { branch: head.branch, ignored: imported.ignored },
            authority,
          )
        : { result: "Deferred", reason: "SnapshotAbsent" };
    case "Unavailable":
      return { result: "Deferred", reason: "SnapshotUnavailable" };
    case "SnapshotRefused":
      return { result: "Deferred", reason: "SnapshotRefused" };
    case "DeclarationsRefused":
      return { result: "Deferred", reason: "DeclarationsRefused" };
    case "IdentityConflict":
      return { result: "Deferred", reason: "IdentityConflict" };
    case "StaleBinding":
      return { result: "Deferred", reason: "StaleBinding" };
    case "RepositoryAbsent":
      return { result: "Deferred", reason: "RepositoryAbsent" };
    case "NotFound":
      return { result: "Deferred", reason: "NotFound" };
    default:
      return assertNever(imported);
  }
}

async function boundRepositoryConfigurations(
  ports: RepositoryOnboardingPorts,
  binding: RepositoryBinding,
  authority: Authority,
): Promise<ProjectRepositoryConfigurationsResult> {
  try {
    return await bindRepositoryConfigurations(ports, binding, authority);
  } catch {
    return { result: "Deferred", reason: "StepFailed" };
  }
}

async function boundRepositoryLanding(
  ports: RepositoryOnboardingPorts,
  partition: Partition,
  request: ProjectRepositoryBindRequest,
): Promise<RepositoryFinalization> {
  const bound = await ports.landing.landing(partition, request.repository);
  if (bound === undefined)
    throw new Error("repository onboarding: a bound repository has no binding");
  return bound.landing;
}

async function boundRepositoryWorkerReaches(
  ports: RepositoryOnboardingPorts,
  partition: Partition,
  repositories: readonly RepositoryId[],
): Promise<ReadonlyMap<RepositoryId, RepositoryWorkerReach>> {
  const worker = ports.forgeApps.find((held) => held.app === workerPodForgeApp);
  if (worker === undefined || repositories.length === 0) return new Map();
  return repositoryWorkerReaches(
    { ...worker, installations: ports.installations },
    partition.tenant,
    repositories,
  ).catch(
    () =>
      new Map(
        repositories.map((repository) => [
          repository,
          { reach: "Unknown" } as const,
        ]),
      ),
  );
}

function projectRepositoryWorkerReachField(
  reach: RepositoryWorkerReach | undefined,
): ProjectRepositoryWorkerReachField {
  return reach === undefined || reach.reach === "Covered"
    ? {}
    : { workerReach: reach };
}

async function bindRepository(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  partition: Partition,
  request: ProjectRepositoryBindRequest,
): Promise<ProjectRepositoryBindResult> {
  const authority = await ports.access.authorize(
    principal,
    partition,
    "Administer",
  );
  if (authority === undefined) return { result: "NotFound" };
  return boundRepository(ports, partition, authority, request);
}

async function boundRepository(
  ports: RepositoryOnboardingPorts,
  partition: Partition,
  authority: Authority,
  request: ProjectRepositoryBindRequest,
): Promise<ProjectRepositoryBindResult> {
  const recoveryEpoch = await ports.binding.currentRecoveryEpoch();
  const binding: RepositoryBinding = {
    partition,
    repository: request.repository,
    recoveryEpoch,
  };
  const proved = await ports.credentials.credential(binding);
  if (proved.resolved === "Denied") return { result: "NotInstalled" };
  if (proved.resolved === "Unavailable") return { result: "Unavailable" };
  const outcome = await ports.binding.bind({
    partition,
    repository: request.repository,
    recoveryEpoch,
    operation: request.operation,
    authority,
  });
  switch (outcome) {
    case "Bound":
      return {
        result: "Bound",
        repository: request.repository,
        landing: await boundRepositoryLanding(ports, partition, request),
        configurations: await boundRepositoryConfigurations(
          ports,
          binding,
          authority,
        ),
        ...projectRepositoryWorkerReachField(
          (
            await boundRepositoryWorkerReaches(ports, partition, [
              request.repository,
            ])
          ).get(request.repository),
        ),
      };
    case "AlreadyBound":
      return { result: "AlreadyBound", repository: request.repository };
    case "OperationConflict":
      return { result: "OperationConflict" };
    case "RepositoryBoundElsewhere":
      return { result: "BoundElsewhere" };
    case "RecoveryEpochMismatch":
      return { result: "EpochChanged" };
    case "ProjectAbsent":
      return { result: "NotFound" };
    default:
      return assertNever(outcome);
  }
}

export function repositorySettingsAuthority(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<Authority | undefined> {
  return access.authorize(principal, partition, "Administer");
}

export function repositoryReaderAuthority(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<Authority | undefined> {
  return access.authorize(principal, partition, "Read");
}

async function setLanding(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  partition: Partition,
  write: ProjectRepositoryLandingWrite,
): Promise<ProjectRepositoryLandingResult> {
  const authority = await repositorySettingsAuthority(
    ports.access,
    principal,
    partition,
  );
  if (authority === undefined) return { result: "NotFound" };
  const written = await ports.landing.setLanding({ ...write, partition });
  switch (written.outcome) {
    case "Written":
      return { result: "Written", repository: written.binding };
    case "LandingMoved":
      return { result: "LandingMoved", repository: written.binding };
    case "NotBound":
      return { result: "NotBound" };
    case "Unavailable":
      return { result: "Unavailable" };
    default:
      return assertNever(written);
  }
}

async function retireRepository(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  partition: Partition,
  repository: RepositoryId,
): Promise<ProjectRepositoryRetirementResult> {
  const authority = await ports.access.authorize(
    principal,
    partition,
    "Administer",
  );
  if (authority === undefined) return { result: "NotFound" };
  const written = await ports.retirement.retire({ partition, repository });
  switch (written.outcome) {
    case "Retired":
      return { result: "Retired", repository: written.binding };
    case "NotBound":
      return { result: "NotBound" };
    case "Unavailable":
      return { result: "Unavailable" };
    default:
      return assertNever(written);
  }
}

function heldConfigurations(
  ports: RepositoryOnboardingPorts,
  partition: Partition,
  repositories: readonly RepositoryId[],
): Promise<RepositoryConfigurationsHeld> {
  return ports.configurationsHeld.held({
    partition,
    repositories,
    bootstraps: repositories.map(bootstrapConfigurationRevision),
  });
}

function heldRepositoryConfigurations(
  held: RepositoryConfigurationsHeld,
  repository: RepositoryId,
): ProjectRepositoryConfigurationsHeld | undefined {
  const declared = held.declared.get(repository) ?? 0;
  if (declared > 0) return { result: "Imported", count: declared };
  const revision = bootstrapConfigurationRevision(repository);
  const bootstrap = held.bootstraps.get(revision);
  if (
    bootstrap !== undefined &&
    releaseConfigurationReadiness(bootstrap).readiness === "Ready"
  )
    return { result: "Bootstrapped", revision };
  return undefined;
}

interface ListedRepositoryReads {
  readonly held: RepositoryConfigurationsHeld;
  readonly attempted: ReadonlyMap<
    RepositoryId,
    RepositoryConfigurationImportAttempt
  >;
  readonly reaches: ReadonlyMap<RepositoryId, RepositoryWorkerReach>;
}

function listedRepository(
  row: ProjectRepositoryBound,
  reads: ListedRepositoryReads,
): ProjectRepositoryListed {
  const configurationsHeld = heldRepositoryConfigurations(
    reads.held,
    row.repository,
  );
  const lastImport = reads.attempted.get(row.repository);
  const listed = {
    ...row,
    ...(lastImport === undefined ? {} : { lastImport }),
    ...projectRepositoryWorkerReachField(reads.reaches.get(row.repository)),
  };
  return configurationsHeld === undefined
    ? { ...listed, configured: false }
    : { ...listed, configured: true, configurationsHeld };
}

async function projectRepositories(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  partition: Partition,
  query: ProjectRepositoriesQuery,
): Promise<ProjectRepositoriesResult> {
  if (
    (await repositoryReaderAuthority(ports.access, principal, partition)) ===
    undefined
  )
    return { result: "NotFound" };
  const bound = await ports.bindings.bindings(partition);
  const repositories = bound.map((row) => row.repository);
  const held = await heldConfigurations(ports, partition, repositories);
  const attempted = await ports.importAttempts.attempted({
    partition,
    repositories,
  });
  const reaches = query.reach
    ? await boundRepositoryWorkerReaches(
        ports,
        partition,
        bound
          .filter((row) => row.retiredAt === undefined)
          .map((row) => row.repository),
      )
    : new Map<RepositoryId, RepositoryWorkerReach>();
  return {
    result: "Repositories",
    repositories: bound.map((row) =>
      listedRepository(row, { held, attempted, reaches }),
    ),
  };
}

async function configureRepository(
  ports: RepositoryOnboardingPorts,
  principal: Principal,
  partition: Partition,
  repository: RepositoryId,
): Promise<ProjectRepositoryConfigureResult> {
  const authority = await ports.access.authorize(
    principal,
    partition,
    "Administer",
  );
  if (authority === undefined) return { result: "NotFound" };
  const bound = await ports.landing.landing(partition, repository);
  if (bound === undefined) return { result: "NotBound" };
  if (bound.retiredAt !== undefined) return { result: "Retired" };
  const held = heldRepositoryConfigurations(
    await heldConfigurations(ports, partition, [repository]),
    repository,
  );
  if (held !== undefined)
    return { result: "Configurations", repository, configurations: held };
  const binding: RepositoryBinding = {
    partition,
    repository,
    recoveryEpoch: await ports.binding.currentRecoveryEpoch(),
  };
  return {
    result: "Configurations",
    repository,
    configurations: await boundRepositoryConfigurations(
      ports,
      binding,
      authority,
    ),
  };
}

export function repositoryOnboarding(
  ports: RepositoryOnboardingPorts,
): RepositoryOnboarding {
  return {
    forgeApps: () => describedForgeApps(ports),

    authorizeForge: (principal, tenant, request) =>
      authorizeForge(ports, principal, tenant, request),

    installations: async (principal, tenant) => {
      if ((await administersTenant(ports, principal, tenant)) === undefined)
        return { result: "NotFound" };
      const page = await ports.claims.claims(tenant);
      return {
        result: "Installations",
        installations: page.claims,
        truncated: page.truncated,
      };
    },

    installationRepositories: (principal, tenant, installationId) =>
      installationRepositories(ports, principal, tenant, installationId),

    installationPermissions: (principal, tenant, installationId) =>
      installationPermissions(ports, principal, tenant, installationId),

    bindRepository: (principal, partition, request) =>
      bindRepository(ports, principal, partition, request),

    projectRepositories: (principal, partition, query) =>
      projectRepositories(ports, principal, partition, query),

    setLanding: (principal, partition, written) =>
      setLanding(ports, principal, partition, written),

    retireRepository: (principal, partition, repository) =>
      retireRepository(ports, principal, partition, repository),

    configureRepository: (principal, partition, repository) =>
      configureRepository(ports, principal, partition, repository),
  };
}
