import { textCodePointsCount } from "../contract/http.ts";
import {
  asForgeBindingId,
  asForgeCredentialReference,
  type ForgeBindingId,
  type ForgeCredentialReference,
} from "./changeProposal.ts";
import {
  asFinalizerOwnerId,
  asRepositoryId,
  checkedFinalizerConfig,
  finalizerDefaults,
  finalizerIdentityCharsMax,
  type FinalizerConfig,
  type FinalizerOwnerId,
  type RepositoryId,
} from "./finalizer.ts";
import { forgeAppKeyOf, type ForgeAppKey } from "./forgeInstallation.ts";
import { asRecoveryEpoch, type RecoveryEpoch } from "./projectStore.ts";
import type { ServiceRuntimeConfig } from "./serviceRuntime.ts";

export type FinalizerEnvironment = Readonly<Record<string, string | undefined>>;

export interface RepositoryCredentialFile {
  readonly repository: RepositoryId;
  readonly credentialReference?: string;
  readonly path: string;
}

export const repositoryCredentialFilesMax = 256;

export interface ForgeBindingFile {
  readonly forge: ForgeBindingId;
  readonly repositoryHost: string;
  readonly apiHost: string;
  readonly credentialReference: ForgeCredentialReference;
  readonly path?: string;
}

export const forgeBindingFilesMax = 32;

export const forgeHostCharsMax = 255;

export const forgePathCharsMax = 4_096;

export interface FinalizerGitSettings {
  readonly scratchDirectory: string;
  readonly commitName: string;
  readonly commitEmail: string;
  readonly environment: FinalizerEnvironment;
  readonly credentialUsername?: string;
  readonly localTimeoutSecsMax?: number;
  readonly remoteTimeoutSecsMax?: number;
  readonly promotionTimeoutSecsMax?: number;
}

export interface FinalizerSettings {
  readonly databaseUrl: string;
  readonly owner: FinalizerOwnerId;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly artifactRoot: string;
  readonly git: FinalizerGitSettings;
  readonly credentials: readonly RepositoryCredentialFile[];
  readonly forges: readonly ForgeBindingFile[];
  readonly forge?: ForgeAppKey;
  readonly credentialBytesMax?: number;
  readonly runtime: ServiceRuntimeConfig;
  readonly finalizer: FinalizerConfig;
}

export const finalizerRuntimeDefaults: ServiceRuntimeConfig = {
  idleIntervalMilliseconds: 1_000,
  shutdownDrainMilliseconds: 15_000,
};

export const finalizerGitEnvironmentNames: readonly string[] = [
  "GIT_SSL_CAINFO",
  "HOME",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "LANG",
  "LC_ALL",
  "NO_PROXY",
  "PATH",
  "SSL_CERT_DIR",
  "SSL_CERT_FILE",
  "TMPDIR",
  "http_proxy",
  "https_proxy",
  "no_proxy",
];

const databaseUrlVariable = "CHUG_FINALIZER_DATABASE_URL";
const ownerVariable = "CHUG_FINALIZER_OWNER";
const recoveryEpochVariable = "CHUG_FINALIZER_RECOVERY_EPOCH";
const artifactRootVariable = "CHUG_FINALIZER_ARTIFACT_ROOT";
const credentialSourcesVariable = "CHUG_FINALIZER_CREDENTIAL_SOURCES";
const forgeBindingsVariable = "CHUG_FINALIZER_FORGE_BINDINGS";
const forgeAppIdVariable = "CHUG_FINALIZER_FORGE_APP_ID";
const forgeAppKeyFileVariable = "CHUG_FINALIZER_FORGE_APP_KEY_FILE";
const forgeApiUrlVariable = "CHUG_FINALIZER_FORGE_API_URL";
const forgeTimeoutVariable = "CHUG_FINALIZER_FORGE_TIMEOUT_MS";
const credentialBytesVariable = "CHUG_FINALIZER_CREDENTIAL_BYTES_MAX";
const gitScratchRootVariable = "CHUG_FINALIZER_GIT_SCRATCH_ROOT";
const gitCommitNameVariable = "CHUG_FINALIZER_GIT_COMMIT_NAME";
const gitCommitEmailVariable = "CHUG_FINALIZER_GIT_COMMIT_EMAIL";
const gitCredentialUsernameVariable = "CHUG_FINALIZER_GIT_CREDENTIAL_USERNAME";
const gitLocalTimeoutVariable = "CHUG_FINALIZER_GIT_LOCAL_TIMEOUT_SECS_MAX";
const gitRemoteTimeoutVariable = "CHUG_FINALIZER_GIT_REMOTE_TIMEOUT_SECS_MAX";
const gitPromotionTimeoutVariable =
  "CHUG_FINALIZER_GIT_PROMOTION_TIMEOUT_SECS_MAX";
const idleIntervalVariable = "CHUG_FINALIZER_IDLE_INTERVAL_MS";
const shutdownDrainVariable = "CHUG_FINALIZER_SHUTDOWN_DRAIN_MS";
const requestClaimLeaseVariable = "CHUG_FINALIZER_REQUEST_CLAIM_LEASE_SECS";
const requestsPerPassVariable = "CHUG_FINALIZER_REQUESTS_PER_PASS_MAX";
const claimStepsPerPassVariable = "CHUG_FINALIZER_CLAIM_STEPS_PER_PASS_MAX";
const holdPassesVariable = "CHUG_FINALIZER_HOLD_PASSES_MAX";
const preparationRestartsVariable = "CHUG_FINALIZER_PREPARATION_RESTARTS_MAX";
const preparationsPerPassVariable = "CHUG_FINALIZER_PREPARATIONS_PER_PASS_MAX";
const promotionsPerPassVariable = "CHUG_FINALIZER_PROMOTIONS_PER_PASS_MAX";
const reconciliationsPerPassVariable =
  "CHUG_FINALIZER_RECONCILIATIONS_PER_PASS_MAX";
const heldPermitsPerPassVariable = "CHUG_FINALIZER_HELD_PERMITS_PER_PASS_MAX";
const proposalsPerPassVariable = "CHUG_FINALIZER_PROPOSALS_PER_PASS_MAX";
const proposalCreationsVariable = "CHUG_FINALIZER_PROPOSAL_CREATIONS_MAX";
const proposalReconciliationsVariable =
  "CHUG_FINALIZER_PROPOSAL_RECONCILIATIONS_MAX";
const proposalMergesVariable = "CHUG_FINALIZER_PROPOSAL_MERGES_MAX";
const proposalUpdatesVariable = "CHUG_FINALIZER_PROPOSAL_UPDATES_MAX";
const proposalMergeReadingsVariable =
  "CHUG_FINALIZER_PROPOSAL_MERGE_READINGS_MAX";
const proposalQueueReworksVariable =
  "CHUG_FINALIZER_PROPOSAL_QUEUE_REWORKS_MAX";

function finalizerSettingsRequired(
  environment: FinalizerEnvironment,
  name: string,
): string {
  const value = environment[name];
  if (value === undefined || value.length === 0)
    throw new Error(`${name} is required`);
  return value;
}

function finalizerSettingsBound(
  environment: FinalizerEnvironment,
  name: string,
): number | undefined {
  const value = environment[name];
  if (value === undefined) return undefined;
  if (!/^[1-9][0-9]*$/u.test(value))
    throw new RangeError(`${name} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new RangeError(`${name} is too big`);
  return parsed;
}

function finalizerSettingsBoundOr(
  environment: FinalizerEnvironment,
  name: string,
  fallback: number,
): number {
  return finalizerSettingsBound(environment, name) ?? fallback;
}

function finalizerSettingsCredentialFile(
  entry: unknown,
  variable: string = credentialSourcesVariable,
): RepositoryCredentialFile {
  if (typeof entry !== "object" || entry === null)
    throw new Error(`${variable} has an invalid entry`);
  const fields = entry as Readonly<Record<string, unknown>>;
  const path = fields["path"];
  if (
    typeof fields["repository"] !== "string" ||
    typeof path !== "string" ||
    path.length === 0
  )
    throw new Error(`${variable} has an invalid entry`);
  const credentialReference = fields["credentialReference"];
  if (
    credentialReference !== undefined &&
    (typeof credentialReference !== "string" ||
      credentialReference.length === 0)
  )
    throw new Error(`${variable} has an invalid entry`);
  return {
    repository: asRepositoryId(fields["repository"]),
    ...(credentialReference === undefined ? {} : { credentialReference }),
    path,
  };
}

export function repositoryCredentialFilesOf(
  encoded: string,
  variable: string,
): readonly RepositoryCredentialFile[] {
  const parsed: unknown = JSON.parse(encoded);
  if (!Array.isArray(parsed)) throw new Error(`${variable} must be an array`);
  if (parsed.length > repositoryCredentialFilesMax)
    throw new RangeError(
      `${variable} names ${String(parsed.length)} repositories, past the ${String(repositoryCredentialFilesMax)} one deployment holds`,
    );
  const files = parsed.map((entry) =>
    finalizerSettingsCredentialFile(entry, variable),
  );
  const identities = new Set(
    files.map((file) =>
      JSON.stringify([
        file.repository,
        file.credentialReference ?? file.repository,
      ]),
    ),
  );
  if (identities.size !== files.length)
    throw new Error(`${variable} names a credential twice`);
  return files;
}

function finalizerSettingsField(
  fields: Readonly<Record<string, unknown>>,
  name: string,
  charsMax: number,
): string {
  const value = fields[name];
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    textCodePointsCount(value) > charsMax
  )
    throw new Error(`${forgeBindingsVariable} has an invalid entry`);
  return value;
}

function finalizerSettingsHostUrl(value: string): URL | undefined {
  try {
    return new URL(`https://${value}`);
  } catch {
    return undefined;
  }
}

function finalizerSettingsHost(
  fields: Readonly<Record<string, unknown>>,
  name: string,
): string {
  const value = finalizerSettingsField(fields, name, forgeHostCharsMax);
  const url = finalizerSettingsHostUrl(value);
  if (url === undefined || url.host !== value || url.pathname !== "/")
    throw new Error(`${forgeBindingsVariable} has an invalid entry`);
  return value;
}

function finalizerSettingsForgeBinding(entry: unknown): ForgeBindingFile {
  if (typeof entry !== "object" || entry === null)
    throw new Error(`${forgeBindingsVariable} has an invalid entry`);
  const fields = entry as Readonly<Record<string, unknown>>;
  if (fields["apiHost"] === undefined) {
    throw new Error(
      `${forgeBindingsVariable} names a repository host without the API host that forge is asked through`,
    );
  }
  return {
    forge: asForgeBindingId(
      finalizerSettingsField(fields, "forge", finalizerIdentityCharsMax),
    ),
    repositoryHost: finalizerSettingsHost(fields, "repositoryHost"),
    apiHost: finalizerSettingsHost(fields, "apiHost"),
    credentialReference: asForgeCredentialReference(
      finalizerSettingsField(
        fields,
        "credentialReference",
        finalizerIdentityCharsMax,
      ),
    ),
    ...(fields["path"] === undefined
      ? {}
      : { path: finalizerSettingsField(fields, "path", forgePathCharsMax) }),
  };
}

export function forgeBindingFilesOf(
  encoded: string,
  variable: string,
): readonly ForgeBindingFile[] {
  const parsed: unknown = JSON.parse(encoded);
  if (!Array.isArray(parsed)) throw new Error(`${variable} must be an array`);
  if (parsed.length > forgeBindingFilesMax)
    throw new RangeError(
      `${variable} names ${String(parsed.length)} forges, past the ${String(forgeBindingFilesMax)} one deployment opens proposals on`,
    );
  const bindings = parsed.map(finalizerSettingsForgeBinding);
  for (const named of ["forge", "repositoryHost"] as const) {
    if (
      new Set(bindings.map((binding) => binding[named])).size !==
      bindings.length
    )
      throw new Error(`${variable} names a ${named} twice`);
  }
  return bindings;
}

function finalizerSettingsCredentials(
  environment: FinalizerEnvironment,
): readonly RepositoryCredentialFile[] {
  const encoded = environment[credentialSourcesVariable];
  return encoded === undefined || encoded.length === 0
    ? []
    : repositoryCredentialFilesOf(encoded, credentialSourcesVariable);
}

function finalizerSettingsForgeApp(
  environment: FinalizerEnvironment,
): ForgeAppKey | undefined {
  return forgeAppKeyOf(
    {
      appId: forgeAppIdVariable,
      appKeyFile: forgeAppKeyFileVariable,
      apiUrl: forgeApiUrlVariable,
      timeoutMs: forgeTimeoutVariable,
    },
    environment,
    (name) => finalizerSettingsBound(environment, name),
  );
}

function finalizerSettingsForges(
  environment: FinalizerEnvironment,
): readonly ForgeBindingFile[] {
  const encoded = environment[forgeBindingsVariable];
  return encoded === undefined || encoded.length === 0
    ? []
    : forgeBindingFilesOf(encoded, forgeBindingsVariable);
}

function finalizerSettingsGitEnvironment(
  environment: FinalizerEnvironment,
): FinalizerEnvironment {
  return Object.fromEntries(
    finalizerGitEnvironmentNames
      .filter((name) => environment[name] !== undefined)
      .map((name) => [name, environment[name]]),
  );
}

function finalizerSettingsGit(
  environment: FinalizerEnvironment,
): FinalizerGitSettings {
  const credentialUsername = environment[gitCredentialUsernameVariable];
  const local = finalizerSettingsBound(environment, gitLocalTimeoutVariable);
  const remote = finalizerSettingsBound(environment, gitRemoteTimeoutVariable);
  const promotion = finalizerSettingsBound(
    environment,
    gitPromotionTimeoutVariable,
  );
  return {
    scratchDirectory: finalizerSettingsRequired(
      environment,
      gitScratchRootVariable,
    ),
    commitName: finalizerSettingsRequired(environment, gitCommitNameVariable),
    commitEmail: finalizerSettingsRequired(environment, gitCommitEmailVariable),
    environment: finalizerSettingsGitEnvironment(environment),
    ...(credentialUsername === undefined ? {} : { credentialUsername }),
    ...(local === undefined ? {} : { localTimeoutSecsMax: local }),
    ...(remote === undefined ? {} : { remoteTimeoutSecsMax: remote }),
    ...(promotion === undefined ? {} : { promotionTimeoutSecsMax: promotion }),
  };
}

function finalizerSettingsFinalizer(
  environment: FinalizerEnvironment,
): FinalizerConfig {
  return checkedFinalizerConfig({
    requestClaimLeaseSecs: finalizerSettingsBoundOr(
      environment,
      requestClaimLeaseVariable,
      finalizerDefaults.requestClaimLeaseSecs,
    ),
    requestsPerPassMax: finalizerSettingsBoundOr(
      environment,
      requestsPerPassVariable,
      finalizerDefaults.requestsPerPassMax,
    ),
    claimStepsPerPassMax: finalizerSettingsBoundOr(
      environment,
      claimStepsPerPassVariable,
      finalizerDefaults.claimStepsPerPassMax,
    ),
    holdPassesMax: finalizerSettingsBoundOr(
      environment,
      holdPassesVariable,
      finalizerDefaults.holdPassesMax,
    ),
    preparationRestartsMax: finalizerSettingsBoundOr(
      environment,
      preparationRestartsVariable,
      finalizerDefaults.preparationRestartsMax,
    ),
    preparationsPerPassMax: finalizerSettingsBoundOr(
      environment,
      preparationsPerPassVariable,
      finalizerDefaults.preparationsPerPassMax,
    ),
    promotionsPerPassMax: finalizerSettingsBoundOr(
      environment,
      promotionsPerPassVariable,
      finalizerDefaults.promotionsPerPassMax,
    ),
    reconciliationsPerPassMax: finalizerSettingsBoundOr(
      environment,
      reconciliationsPerPassVariable,
      finalizerDefaults.reconciliationsPerPassMax,
    ),
    heldPermitsPerPassMax: finalizerSettingsBoundOr(
      environment,
      heldPermitsPerPassVariable,
      finalizerDefaults.heldPermitsPerPassMax,
    ),
    ...finalizerSettingsProposals(environment),
  });
}

function finalizerSettingsProposals(
  environment: FinalizerEnvironment,
): Pick<
  FinalizerConfig,
  | "proposalsPerPassMax"
  | "proposalCreationsMax"
  | "proposalReconciliationsMax"
  | "proposalMergesMax"
  | "proposalMergeReadingsMax"
  | "proposalUpdatesMax"
  | "proposalQueueReworksMax"
> {
  return {
    proposalsPerPassMax: finalizerSettingsBoundOr(
      environment,
      proposalsPerPassVariable,
      finalizerDefaults.proposalsPerPassMax,
    ),
    proposalCreationsMax: finalizerSettingsBoundOr(
      environment,
      proposalCreationsVariable,
      finalizerDefaults.proposalCreationsMax,
    ),
    proposalReconciliationsMax: finalizerSettingsBoundOr(
      environment,
      proposalReconciliationsVariable,
      finalizerDefaults.proposalReconciliationsMax,
    ),
    proposalMergesMax: finalizerSettingsBoundOr(
      environment,
      proposalMergesVariable,
      finalizerDefaults.proposalMergesMax,
    ),
    proposalMergeReadingsMax: finalizerSettingsBoundOr(
      environment,
      proposalMergeReadingsVariable,
      finalizerDefaults.proposalMergeReadingsMax,
    ),
    proposalUpdatesMax: finalizerSettingsBoundOr(
      environment,
      proposalUpdatesVariable,
      finalizerDefaults.proposalUpdatesMax,
    ),
    proposalQueueReworksMax: finalizerSettingsBoundOr(
      environment,
      proposalQueueReworksVariable,
      finalizerDefaults.proposalQueueReworksMax,
    ),
  };
}

export function finalizerSettingsOf(
  environment: FinalizerEnvironment,
): FinalizerSettings {
  const credentialBytesMax = finalizerSettingsBound(
    environment,
    credentialBytesVariable,
  );
  const credentials = finalizerSettingsCredentials(environment);
  const forge = finalizerSettingsForgeApp(environment);
  if (forge === undefined && credentials.length === 0)
    throw new Error(
      `${forgeAppKeyFileVariable} or ${credentialSourcesVariable} is required`,
    );
  return {
    databaseUrl: finalizerSettingsRequired(environment, databaseUrlVariable),
    owner: asFinalizerOwnerId(
      finalizerSettingsRequired(environment, ownerVariable),
    ),
    recoveryEpoch: asRecoveryEpoch(
      finalizerSettingsRequired(environment, recoveryEpochVariable),
    ),
    artifactRoot: finalizerSettingsRequired(environment, artifactRootVariable),
    git: finalizerSettingsGit(environment),
    credentials,
    forges: finalizerSettingsForges(environment),
    ...(forge === undefined ? {} : { forge }),
    ...(credentialBytesMax === undefined ? {} : { credentialBytesMax }),
    runtime: {
      idleIntervalMilliseconds: finalizerSettingsBoundOr(
        environment,
        idleIntervalVariable,
        finalizerRuntimeDefaults.idleIntervalMilliseconds,
      ),
      shutdownDrainMilliseconds: finalizerSettingsBoundOr(
        environment,
        shutdownDrainVariable,
        finalizerRuntimeDefaults.shutdownDrainMilliseconds,
      ),
    },
    finalizer: finalizerSettingsFinalizer(environment),
  };
}
