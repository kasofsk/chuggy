import { accessShadowProcessLog } from "../interpreter/accessShadow.ts";
import type {
  ClusterId,
  SchedulerOwnerId,
} from "../interpreter/executionScheduler.ts";
import { executionSchedulerPass } from "../interpreter/executionSchedulerRun.ts";
import type {
  ExecutionSchedulerService,
  SchedulerPassNotice,
} from "../interpreter/executionSchedulerRun.ts";
import type { FinalizerOwnerId } from "../interpreter/finalizer.ts";
import { finalizerProcessLog } from "../interpreter/finalizerTelemetry.ts";
import {
  finalizerPass,
  type FinalizerService,
} from "../interpreter/finalizerRun.ts";
import type { ProjectAccess } from "../interpreter/projectAccess.ts";
import type { Partition, RecoveryEpoch } from "../interpreter/projectStore.ts";
import {
  sessionSchedulerPass,
  type SessionSchedulerService,
} from "../interpreter/sessionSchedulerRun.ts";
import {
  threadWakePass,
  type ThreadWakeService,
} from "../interpreter/threadWake.ts";
import type {
  RuntimePrecondition,
  ServiceRuntime,
  ServiceRuntimeConfig,
} from "../interpreter/serviceRuntime.ts";
import { serviceRuntime } from "../interpreter/serviceRuntime.ts";
import {
  asServiceLeaseHolder,
  serviceLeaseActingMillisecondsDefault,
  serviceLeaseQuantum,
  serviceLeaseReleased,
  type ServiceLeaseHolder,
  type ServiceLeasePort,
  type ServiceLeaseService,
} from "../interpreter/serviceLease.ts";
import { postgresServiceLease } from "../adapters/postgres/serviceLease.ts";
import {
  ticketServiceRunOnce,
  type TicketServiceRuntimeConfig,
  type TicketServiceRuntimeService,
} from "../interpreter/ticketServiceRun.ts";
import {
  composeFinalizerService,
  composeForgeRepositoryMinting,
  composeSchedulerBriefingReads,
  composeTicketServiceCredentials,
  type FinalizerServiceRuntime,
} from "../compose.ts";
import {
  githubInstallationTokensOptions,
  githubInstallationTokensPrecondition,
} from "../adapters/forge/githubInstallationTokens.ts";
import type { ForgeAppKey } from "../interpreter/forgeInstallation.ts";
import { systemPacing } from "../adapters/runtime/systemPacing.ts";
import type pg from "pg";
import { randomUUID } from "node:crypto";
import {
  postgresLimitsDefault,
  postgresPool,
  type PostgresLimits,
} from "../adapters/postgres/pool.ts";
import { postgresProjectDecision } from "../adapters/postgres/projectDecision.ts";
import { postgresProjectDiscovery } from "../adapters/postgres/projectDiscovery.ts";
import { postgresProjectStore } from "../adapters/postgres/projectStore.ts";
import { postgresProjectRepositoryBinding } from "../adapters/postgres/repositoryConfiguration.ts";
import { postgresExecutionSourceHistory } from "../adapters/postgres/executionSourceHistory.ts";
import { executionSourceObservation } from "../interpreter/executionSourceObservation.ts";
import {
  credentialFilesPrecondition,
  type CredentialFilesOptions,
} from "../adapters/credentials/credentialFiles.ts";
import {
  gitPromotion,
  type GitPromotionOptions,
} from "../adapters/git/gitPromotion.ts";
import {
  gitAvailablePrecondition,
  gitScratchWritablePrecondition,
} from "../adapters/git/gitPrerequisites.ts";
import { postgresExecutionScheduler } from "../adapters/postgres/scheduler.ts";
import { postgresSessionScheduler } from "../adapters/postgres/sessionScheduler.ts";
import { postgresThreadWakes } from "../adapters/postgres/thread.ts";
import { postgresEvaluationStack } from "../adapters/postgres/evaluationStack.ts";
import { postgresTicketBrief } from "../adapters/postgres/ticketBrief.ts";
import { evaluationStackSpawn } from "../interpreter/evaluationStackSpawn.ts";
import { postgresTicketLandings } from "../adapters/postgres/ticketLandings.ts";
import { postgresDependencyResults } from "../adapters/postgres/dependencyDeliveries.ts";
import { gitCommitAncestry } from "../adapters/git/gitCommitAncestry.ts";
import { dependencyPinning } from "../interpreter/dependencyDelivery.ts";
import { artifactStore } from "../adapters/artifacts/artifactStore.ts";
import { postgresWorkerPoolRoster } from "../adapters/postgres/workerPool.ts";
import {
  finalizerRole,
  schedulerRole,
  ticketServiceRole,
} from "../adapters/postgres/schema.ts";
import { postgresDomainConfigurationPrecondition } from "../adapters/postgres/domainConfiguration.ts";
import { postgresWorkerCatalogPrecondition } from "../adapters/postgres/workerCatalog.ts";
import { postgresExecutionRoutingPrecondition } from "../adapters/postgres/executionPlacement.ts";
import { postgresSessionRoutingPrecondition } from "../adapters/postgres/sessionPlacement.ts";
import { postgresSessionLaunchPrecondition } from "../adapters/postgres/workerPoolSessions.ts";
import type { SessionRouting } from "../interpreter/sessionPlacement.ts";
import type { SessionLaunchFacts } from "../interpreter/workerPoolSessions.ts";
import type { OfferedWorker } from "../interpreter/workerCatalog.ts";
import {
  currentRuntimeSchemaContract,
  postgresRuntimeSchema,
} from "../adapters/postgres/runtimeSchema.ts";
import {
  journalLegalityPrecondition,
  runtimePreconditionAnswer,
  schemaCompatibilityPrecondition,
} from "../interpreter/serviceRuntime.ts";
import { postgresJournalLegality } from "../adapters/postgres/journal.ts";
import type { Config } from "../domain/config.ts";
import { checkedReworkCap, type ReworkCap } from "../interpreter/reworkCap.ts";
import { asOwnerId } from "../interpreter/projectStore.ts";
import type { TicketServiceConfig } from "../interpreter/ticketService.ts";
import type { FinalizerConfig } from "../interpreter/finalizer.ts";
import {
  accessAuthorityComposed,
  type AccessAuthoritySettings,
} from "./accessAuthority.ts";

export function controlPlanePreconditions(
  pool: pg.Pool,
): readonly RuntimePrecondition[] {
  return [
    schemaCompatibilityPrecondition(
      postgresRuntimeSchema(pool),
      currentRuntimeSchemaContract,
    ),
  ];
}

export interface ControlPlaneRequirements {
  readonly pool: pg.Pool;
  readonly additional?: readonly RuntimePrecondition[];
}

export interface ProcessDatabaseConfig {
  readonly url: string;
  readonly limits?: PostgresLimits;
}

function ownedProcess(
  pool: pg.Pool,
  runtime: ServiceRuntime,
  authority?: { close(): void },
): ServiceRuntime {
  let closed = false;
  return {
    start: () => {
      if (closed)
        throw new Error("process cannot restart after resources close");
      return runtime.start();
    },
    health: () => runtime.health(),
    settled: () => runtime.settled(),
    stop: async () => {
      if (closed) return { stopped: "Stopped" };
      const stopped = await runtime.stop();
      await pool.end();
      authority?.close();
      closed = true;
      return stopped;
    },
  };
}

export function postgresRolePrecondition(
  pool: pg.Pool,
  expected: string,
): RuntimePrecondition {
  return {
    name: "database-role",
    check: async (signal) => {
      signal.throwIfAborted();
      const found = await pool.query<{ current_role: string }>(
        "SELECT current_user AS current_role",
      );
      signal.throwIfAborted();
      return runtimePreconditionAnswer(
        found.rows[0]?.current_role === expected,
        `this process connected as ${found.rows[0]?.current_role ?? "no role"} rather than ${expected}`,
      );
    },
  };
}

function recoveryEpochPrecondition(
  pool: pg.Pool,
  expected: RecoveryEpoch,
): RuntimePrecondition {
  return {
    name: "recovery-epoch-current",
    check: async (signal) => {
      signal.throwIfAborted();
      const current = await postgresProjectStore(pool).currentRecoveryEpoch();
      signal.throwIfAborted();
      return runtimePreconditionAnswer(
        current === expected,
        `the current recovery epoch is ${current} rather than the ${expected} this process was issued under`,
      );
    },
  };
}

function processPool(database: ProcessDatabaseConfig): pg.Pool {
  return postgresPool(database.url, database.limits);
}

function processPreconditions(
  requirements: ControlPlaneRequirements,
): readonly RuntimePrecondition[] {
  return [
    ...controlPlanePreconditions(requirements.pool),
    ...(requirements.additional ?? []),
  ];
}

export interface ControlPlaneLease {
  readonly port: ServiceLeasePort;
  readonly holder: ServiceLeaseHolder;
  readonly statementMillisecondsMax: number;
  readonly lost: (why: string) => void;
}

function controlPlaneLeaseLost(
  service: ServiceLeaseService,
): (why: string) => void {
  return (why) => {
    process.stderr.write(
      `${service.toLowerCase()}: this copy stops, since it cannot keep the service lease: ${why}\n`,
    );
    process.exit(1);
  };
}

function controlPlaneLease(
  pool: pg.Pool,
  database: ProcessDatabaseConfig,
  service: ServiceLeaseService,
): ControlPlaneLease {
  return {
    port: postgresServiceLease(pool, service),
    holder: asServiceLeaseHolder(randomUUID()),
    statementMillisecondsMax: (database.limits ?? postgresLimitsDefault)
      .statementTimeoutMs,
    lost: controlPlaneLeaseLost(service),
  };
}

function controlPlaneLeased(
  run: (signal: AbortSignal) => Promise<void>,
  lease: ControlPlaneLease,
  requirements: ControlPlaneRequirements,
  config: ServiceRuntimeConfig,
): ServiceRuntime {
  return serviceLeaseReleased(
    serviceRuntime(
      serviceLeaseQuantum(
        { run },
        lease.port,
        {
          holder: lease.holder,
          actingMilliseconds: serviceLeaseActingMillisecondsDefault,
          statementMillisecondsMax: lease.statementMillisecondsMax,
        },
        { monotonicNow: () => performance.now(), pacing: systemPacing },
        lease.lost,
      ),
      systemPacing,
      processPreconditions(requirements),
      config,
    ),
    lease.port,
    lease.holder,
  );
}

function schedulerProcessNoticeLine(notice: SchedulerPassNotice): string {
  const { partition, attempt } = notice.attempt;
  const where = `execution scheduler: ${partition.tenant}/${partition.project} attempt ${attempt}`;
  switch (notice.notice) {
    case "SiteFault":
      return `${where} withdrawn, its pod failed on the site: ${notice.why}\n`;
    case "ErrorUnwritten":
      return `${where} ended ${notice.ended}, and its error text was not stored: ${notice.why}: ${JSON.stringify(notice.text)}\n`;
  }
}

export function schedulerProcess(
  service: ExecutionSchedulerService,
  sessions: SessionSchedulerService,
  wakes: ThreadWakeService,
  identity: {
    readonly owner: SchedulerOwnerId;
    readonly recoveryEpoch: RecoveryEpoch;
    readonly cluster: ClusterId;
  },
  requirements: ControlPlaneRequirements,
  config: ServiceRuntimeConfig,
  lease: ControlPlaneLease,
): ServiceRuntime {
  return controlPlaneLeased(
    async () => {
      const report = await executionSchedulerPass(
        service,
        identity.owner,
        identity.recoveryEpoch,
        identity.cluster,
      );
      for (const notice of report.notices)
        process.stderr.write(schedulerProcessNoticeLine(notice));
      const woken = await threadWakePass(wakes);
      if (woken.truncatedAt !== undefined)
        process.stderr.write(
          `thread wakes: change ${String(woken.truncatedAt)} wakes more threads than one pass reads, and the pass moved past it\n`,
        );
      await sessionSchedulerPass(sessions, identity.recoveryEpoch);
    },
    lease,
    requirements,
    config,
  );
}

export function ticketServiceProcess(
  service: TicketServiceRuntimeService,
  runtimeConfig: TicketServiceRuntimeConfig,
  requirements: ControlPlaneRequirements,
  config: ServiceRuntimeConfig,
): ServiceRuntime {
  let resumeAfter: Partition | undefined = undefined;
  return serviceRuntime(
    {
      run: async () => {
        const report = await ticketServiceRunOnce(
          service,
          runtimeConfig,
          resumeAfter,
        );
        resumeAfter = report.resumeAfter;
        for (const failure of report.failures) {
          process.stderr.write(
            `ticket service: ${failure.partition.tenant}/${failure.partition.project} ${failure.reason}: ${failure.message}\n`,
          );
        }
      },
    },
    systemPacing,
    processPreconditions(requirements),
    config,
  );
}

export function finalizerProcess(
  service: FinalizerService,
  identity: {
    readonly owner: FinalizerOwnerId;
    readonly recoveryEpoch: RecoveryEpoch;
  },
  requirements: ControlPlaneRequirements,
  config: ServiceRuntimeConfig,
  lease: ControlPlaneLease,
): ServiceRuntime {
  return controlPlaneLeased(
    async () =>
      void (await finalizerPass(
        service,
        identity.owner,
        identity.recoveryEpoch,
      )),
    lease,
    requirements,
    config,
  );
}

export interface TicketServiceProcessRootConfig {
  readonly database: ProcessDatabaseConfig;
  readonly runtime: ServiceRuntimeConfig;
  readonly pass: TicketServiceRuntimeConfig;
  readonly domain: Config;
  readonly rework: ReworkCap;
  readonly owner: string;
  readonly ticket?: TicketServiceConfig;
  readonly source: Omit<GitPromotionOptions, "credentials"> &
    CredentialFilesOptions;
  readonly artifacts: { readonly root: string };
  readonly forge?: ForgeAppKey;
}

function ticketServiceAncestry(
  source: TicketServiceProcessRootConfig["source"],
  credentials: ReturnType<typeof composeTicketServiceCredentials>,
) {
  return gitCommitAncestry({
    scratchDirectory: source.scratchDirectory,
    identity: source.identity,
    environment: source.environment,
    credentials,
    ...(source.credentialUsername === undefined
      ? {}
      : { credentialUsername: source.credentialUsername }),
  });
}

export function ticketServiceProcessRoot(
  config: TicketServiceProcessRootConfig,
): ServiceRuntime {
  const pool = processPool(config.database);
  const credentials = composeTicketServiceCredentials(
    config.source,
    composeForgeRepositoryMinting(pool, config.forge, "Settled"),
  );
  const git = gitPromotion({ ...config.source, credentials });
  const bindings = postgresProjectRepositoryBinding(pool);
  const briefs = postgresTicketBrief(pool);
  const ancestry = ticketServiceAncestry(config.source, credentials);
  const service: TicketServiceRuntimeService = {
    domain: config.domain,
    rework: checkedReworkCap(config.rework),
    discovery: postgresProjectDiscovery(pool),
    decisions: postgresProjectDecision(pool),
    projects: postgresProjectStore(pool),
    owner: asOwnerId(config.owner),
    monotonicNow: () => performance.now(),
    executionSources: executionSourceObservation(
      bindings,
      git,
      postgresExecutionSourceHistory(pool),
      ancestry,
      evaluationStackSpawn({ store: postgresEvaluationStack(pool), briefs }),
      briefs,
    ),
    ticketBriefs: briefs,
    projectArtifacts: artifactStore({ root: config.artifacts.root }),
    dependencyPinning: dependencyPinning({
      results: postgresDependencyResults(pool),
      landings: postgresTicketLandings(pool),
      bindings,
      ancestry,
    }),
    stacks: postgresEvaluationStack(pool),
    ...(config.ticket === undefined ? {} : { ticketConfig: config.ticket }),
  };
  return ownedProcess(
    pool,
    ticketServiceProcess(
      service,
      config.pass,
      {
        pool,
        additional: [
          postgresRolePrecondition(pool, ticketServiceRole),
          postgresDomainConfigurationPrecondition(pool, config.domain),
          journalLegalityPrecondition(postgresJournalLegality(pool)),
          gitAvailablePrecondition(config.source.environment),
          gitScratchWritablePrecondition(config.source.scratchDirectory),
          credentialFilesPrecondition(config.source),
          ...(config.forge === undefined
            ? []
            : [
                githubInstallationTokensPrecondition(
                  githubInstallationTokensOptions(config.forge),
                ),
              ]),
        ],
      },
      config.runtime,
    ),
  );
}

export interface SchedulerProcessRootConfig {
  readonly database: ProcessDatabaseConfig;
  readonly runtime: ServiceRuntimeConfig;
  readonly identity: {
    readonly owner: SchedulerOwnerId;
    readonly recoveryEpoch: RecoveryEpoch;
    readonly cluster: ClusterId;
  };
  readonly service: Omit<
    ExecutionSchedulerService,
    | "store"
    | "configurations"
    | "priorWorkReports"
    | "priorEvaluationReports"
    | "failedLanding"
    | "readOnlyRepositories"
    | "northStar"
    | "dependencyDeliveries"
    | "ticketBriefs"
    | "bindings"
    | "workerPools"
    | "access"
  >;
  readonly access: AccessAuthoritySettings<"Required", "Unread">;
  readonly wakes: { readonly wakesPerPassMax: number };
  readonly sessions: Omit<SessionSchedulerService, "store" | "bindings">;
  readonly sessionRouting: SessionRouting;
  readonly sessionLaunch: Pick<
    SessionLaunchFacts,
    "bounds" | "model" | "deadlineSecs"
  >;
  readonly workerCatalog: readonly OfferedWorker[];
  readonly additional?: readonly RuntimePrecondition[];
}

export function schedulerProcessRootService(
  pool: pg.Pool,
  service: SchedulerProcessRootConfig["service"],
  access: ProjectAccess,
): ExecutionSchedulerService {
  return {
    ...service,
    access,
    store: postgresExecutionScheduler(pool),
    ...composeSchedulerBriefingReads(pool),
    workerPools: postgresWorkerPoolRoster(pool),
  };
}

export function schedulerProcessRootSessions(
  pool: pg.Pool,
  sessions: SchedulerProcessRootConfig["sessions"],
): SessionSchedulerService {
  return {
    ...sessions,
    store: postgresSessionScheduler(pool),
    bindings: postgresProjectRepositoryBinding(pool),
  };
}

export function schedulerProcessRoot(
  config: SchedulerProcessRootConfig,
): ServiceRuntime {
  const authority = accessAuthorityComposed(
    config.access,
    accessShadowProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
  const pool = processPool(config.database);
  const service = schedulerProcessRootService(
    pool,
    config.service,
    authority.reading.access,
  );
  return ownedProcess(
    pool,
    schedulerProcess(
      service,
      schedulerProcessRootSessions(pool, config.sessions),
      {
        store: postgresThreadWakes(pool),
        access: authority.reading.access,
        clock: { nowIso: () => new Date().toISOString() },
        wakesPerPassMax: config.wakes.wakesPerPassMax,
      },
      config.identity,
      {
        pool,
        additional: [
          postgresRolePrecondition(pool, schedulerRole),
          recoveryEpochPrecondition(pool, config.identity.recoveryEpoch),
          postgresWorkerCatalogPrecondition(pool, config.workerCatalog),
          postgresExecutionRoutingPrecondition(
            pool,
            config.service.policy.routing,
          ),
          postgresSessionRoutingPrecondition(pool, config.sessionRouting),
          postgresSessionLaunchPrecondition(pool, {
            image: config.sessions.policy.image,
            authority: config.sessions.policy.grant,
            mirrors: config.sessions.policy.mirrors,
            placementBackoffSecs: config.sessions.config.placementBackoffSecs,
            ...config.sessionLaunch,
          }),
          ...(config.additional ?? []),
        ],
      },
      config.runtime,
      controlPlaneLease(pool, config.database, "Scheduler"),
    ),
    authority,
  );
}

export interface FinalizerProcessRootConfig {
  readonly database: ProcessDatabaseConfig;
  readonly runtime: ServiceRuntimeConfig;
  readonly identity: {
    readonly owner: FinalizerOwnerId;
    readonly recoveryEpoch: RecoveryEpoch;
  };
  readonly service: (pool: pg.Pool) => FinalizerServiceRuntime;
  readonly finalizer?: FinalizerConfig;
}

export function finalizerProcessRootService(
  pool: pg.Pool,
  config: Pick<FinalizerProcessRootConfig, "service" | "finalizer">,
): FinalizerService {
  return composeFinalizerService(
    pool,
    config.service(pool),
    config.finalizer,
    finalizerProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
}

export function finalizerProcessRoot(
  config: FinalizerProcessRootConfig,
): ServiceRuntime {
  const pool = processPool(config.database);
  const service = finalizerProcessRootService(pool, config);
  return ownedProcess(
    pool,
    finalizerProcess(
      service,
      config.identity,
      {
        pool,
        additional: [
          postgresRolePrecondition(pool, finalizerRole),
          recoveryEpochPrecondition(pool, config.identity.recoveryEpoch),
        ],
      },
      config.runtime,
      controlPlaneLease(pool, config.database, "Finalizer"),
    ),
  );
}
