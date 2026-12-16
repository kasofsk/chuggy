import { githubInstallationTokensSettleMs } from "../adapters/forge/githubInstallationTokens.ts";
import {
  gitRepositoryConfiguration,
  gitRepositoryConfigurationRemoteFailedWords,
  type GitRepositoryConfigurationRemoteFailed,
} from "../adapters/git/gitRepositoryConfiguration.ts";
import { postgresAuthoring } from "../adapters/postgres/authoring.ts";
import { postgresConfigurationFollowing } from "../adapters/postgres/configurationFollowing.ts";
import { postgresPool } from "../adapters/postgres/pool.ts";
import { postgresRepositoryActions } from "../adapters/postgres/repositoryAction.ts";
import { postgresRepositoryBindingListing } from "../adapters/postgres/repositoryBinding.ts";
import {
  postgresProjectRepositoryBinding,
  postgresRepositoryConfigurationImportAttempts,
} from "../adapters/postgres/repositoryConfiguration.ts";
import { configurationImporterRole } from "../adapters/postgres/schema.ts";
import {
  currentRuntimeSchemaContract,
  postgresRuntimeSchema,
} from "../adapters/postgres/runtimeSchema.ts";
import {
  composeConfigurationImporterCredentials,
  composeForgeRepositoryMinting,
} from "../compose.ts";
import {
  configurationFollowingReport,
  followConfigurations,
  type ConfigurationFollowingBinding,
} from "../interpreter/configurationFollowingSweep.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
} from "../interpreter/operationInbox.ts";
import {
  boundRepositoryImportFinding,
  boundRepositoryImportLineWhere,
  boundRepositoryImportReport,
  boundRepositoryImportTruncation,
  importBoundRepositories,
  repositoryBindingsPerImportMax,
} from "../interpreter/repositoryConfiguration.ts";
import { schemaCompatibilityPrecondition } from "../interpreter/serviceRuntime.ts";
import { ticketServiceDefaults } from "../interpreter/ticketService.ts";
import { finalizerGitEnvironmentNames } from "../interpreter/finalizerSettings.ts";
import { configurationImporterConfig } from "./configurationImporterConfig.ts";

const configurationImporterLoginRole = "chuggy_configuration_importer_login";
const authority = {
  kind: asAuthorityKind("Service"),
  subject: asAuthoritySubject("configuration-mirror-importer"),
};

const configurationImporterRetryPauseMs = githubInstallationTokensSettleMs;

const configurationImporterRetrySecsMax = 60;

const configurationImporterActiveDeadlineSecs = 600;

const configurationImporterFollowingMarginSecs = 60;

function configurationImporterRemoteFailed(
  failed: GitRepositoryConfigurationRemoteFailed,
): void {
  process.stderr.write(
    `${boundRepositoryImportLineWhere(failed.repository)} ${gitRepositoryConfigurationRemoteFailedWords(failed)}\n`,
  );
}

async function importerDatabaseReady(
  pool: ReturnType<typeof postgresPool>,
): Promise<boolean> {
  const found = await pool.query<{ current_role: string; member: boolean }>(
    `SELECT current_user AS current_role,
       pg_has_role(current_user,$1,'member') AS member`,
    [configurationImporterRole],
  );
  return (
    found.rows[0]?.current_role === configurationImporterLoginRole &&
    found.rows[0]?.member === true &&
    (
      await schemaCompatibilityPrecondition(
        postgresRuntimeSchema(pool),
        currentRuntimeSchemaContract,
      ).check(new AbortController().signal)
    ).met === "Met"
  );
}

function configurationImporterPorts(
  config: ReturnType<typeof configurationImporterConfig>,
  pool: ReturnType<typeof postgresPool>,
): Parameters<typeof importBoundRepositories>[0]["ports"] {
  const environment = Object.fromEntries(
    finalizerGitEnvironmentNames
      .filter((name) => process.env[name] !== undefined)
      .map((name) => [name, process.env[name]]),
  );
  const snapshots = gitRepositoryConfiguration({
    scratchDirectory: config.git.scratchDirectory,
    identity: {
      name: "Chuggy configuration importer",
      email: "configuration-importer@chuggy.invalid",
    },
    environment,
    credentials: composeConfigurationImporterCredentials(
      { sources: config.git.credentials },
      composeForgeRepositoryMinting(pool, config.forge, "Immediate"),
    ),
    ...(config.git.credentialUsername === undefined
      ? {}
      : { credentialUsername: config.git.credentialUsername }),
    ...(config.git.localTimeoutSecsMax === undefined
      ? {}
      : { localTimeoutSecsMax: config.git.localTimeoutSecsMax }),
    ...(config.git.remoteTimeoutSecsMax === undefined
      ? {}
      : { remoteTimeoutSecsMax: config.git.remoteTimeoutSecsMax }),
    remoteFailed: configurationImporterRemoteFailed,
    remoteRetry: {
      pauseMs: configurationImporterRetryPauseMs,
      elapsedMsMax: configurationImporterRetrySecsMax * 1000,
    },
  });
  return {
    listing: postgresRepositoryBindingListing(pool),
    bindings: postgresProjectRepositoryBinding(pool),
    heads: snapshots,
    snapshots,
    store: postgresAuthoring(pool),
    attempts: postgresRepositoryConfigurationImportAttempts(pool),
    actionSnapshots: snapshots,
    actionStore: postgresRepositoryActions(pool),
  };
}

function configurationImporterFollowed(
  run: Awaited<ReturnType<typeof importBoundRepositories>>,
): readonly ConfigurationFollowingBinding[] {
  return run.imports.flatMap((bound) =>
    bound.result.result === "Imported"
      ? [
          {
            partition: bound.partition,
            repository: bound.repository,
            commit: bound.result.commit,
          },
        ]
      : [],
  );
}

async function configurationImporterFollow(
  pool: ReturnType<typeof postgresPool>,
  run: Awaited<ReturnType<typeof importBoundRepositories>>,
  startedAtMs: number,
): Promise<number> {
  const followed = await followConfigurations({
    bindings: configurationImporterFollowed(run),
    port: postgresConfigurationFollowing(
      pool,
      authority,
      ticketServiceDefaults,
    ),
    now: () => Date.now(),
    deadlineAtMs:
      startedAtMs +
      (configurationImporterActiveDeadlineSecs -
        configurationImporterFollowingMarginSecs) *
        1000,
  });
  const report = configurationFollowingReport(followed);
  for (const { line, failed } of report)
    (failed ? process.stderr : process.stdout).write(`${line}\n`);
  return report.filter((reported) => reported.failed).length;
}

async function main(): Promise<void> {
  const startedAtMs = Date.now();
  const config = configurationImporterConfig(process.env);
  const pool = postgresPool(config.database.url, config.database.limits);
  try {
    if (!(await importerDatabaseReady(pool)))
      throw new Error(
        `database must connect as ${configurationImporterLoginRole} with a current schema`,
      );
    const run = await importBoundRepositories({
      authority,
      ports: configurationImporterPorts(config, pool),
      bindingsMax: repositoryBindingsPerImportMax,
    });
    for (const bound of run.imports)
      for (const { line, failed } of boundRepositoryImportReport(bound))
        (failed ? process.stderr : process.stdout).write(`${line}\n`);
    const failed = await configurationImporterFollow(pool, run, startedAtMs);
    const finding = boundRepositoryImportFinding(run, failed);
    if (finding !== undefined)
      process.stderr.write(`configuration import: ${finding}\n`);
    const refusal = boundRepositoryImportTruncation(
      run,
      repositoryBindingsPerImportMax,
    );
    if (refusal !== undefined) throw new Error(refusal);
  } finally {
    await pool.end();
  }
}

await main().catch((failure: unknown) => {
  const message =
    failure instanceof Error ? failure.message : "unknown failure";
  process.stderr.write(`configuration import: ${message}\n`);
  process.exitCode = 1;
});
