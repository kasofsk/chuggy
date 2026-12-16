import { pathToFileURL } from "node:url";

import { poolBearerMint } from "../adapters/crypto/poolBearerMint.ts";
import { sessionAttemptMint } from "../adapters/crypto/sessionAttemptMint.ts";
import {
  poolPlaneMetricsAddressRead,
  poolPlaneMetricsListening,
} from "../adapters/http/poolPlaneMetrics.ts";
import { createPoolPlaneApp } from "../adapters/http/poolPlaneServer.ts";
import {
  oidcAuthentication,
  oidcFormerAudiencesRead,
} from "../adapters/http/oidc.ts";
import { postgresChatHostPlaneRegistry } from "../adapters/postgres/chatHost.ts";
import { postgresPersonalRunnerPlaneRegistry } from "../adapters/postgres/personalRunner.ts";
import { postgresPool } from "../adapters/postgres/pool.ts";
import { accessShadowProcessLog } from "../interpreter/accessShadow.ts";
import {
  workerPoolMemoryMibDefault,
  type WorkerPoolPollSettings,
} from "../interpreter/workerPool.ts";
import {
  workerPoolReportAgeMsMax,
  workerPoolReports,
} from "../interpreter/workerPoolReports.ts";
import {
  workerPoolChatImageRead,
  workerPoolImageHostsRead,
  type WorkerPoolImageHosts,
} from "../interpreter/workerPoolImagePull.ts";
import { accessAuthority, type AccessAuthority } from "./accessAuthority.ts";
import {
  planeEnvironmentPositive,
  planeEnvironmentRequired,
} from "./planeEnvironment.ts";
import { planeStopping } from "./planeStopping.ts";
import { runnerReleasesPinned } from "./runnerReleases.ts";
import { postgresProjectRepositoryBinding } from "../adapters/postgres/repositoryConfiguration.ts";
import { poolPlaneRole } from "../adapters/postgres/schema.ts";
import {
  postgresWorkerPoolAssignments,
  postgresWorkerPoolRunners,
} from "../adapters/postgres/workerPool.ts";
import { postgresWorkerPoolSessions } from "../adapters/postgres/workerPoolSessions.ts";

const callbackUrlVariable = "CHUG_POOL_PLANE_CALLBACK_URL";

const imageHostsVariable = "CHUG_POOL_PLANE_IMAGE_HOSTS";

const sessionApiUrlVariable = "CHUG_POOL_PLANE_SESSION_API_URL";

function poolPlaneSessionApiUrl(): { sessionApiUrl?: string } {
  const named = process.env[sessionApiUrlVariable];
  return named === undefined || named.length === 0
    ? {}
    : { sessionApiUrl: named };
}

function poolPlaneImageHosts(): WorkerPoolImageHosts {
  const read = workerPoolImageHostsRead(process.env[imageHostsVariable]);
  if (read.read === "Refused")
    throw new Error(`${imageHostsVariable} ${read.why}`);
  return read.hosts;
}

const chatImageVariable = "CHUG_POOL_PLANE_CHAT_IMAGE";

function poolPlaneChatImage(): { chatImage?: string } {
  const read = workerPoolChatImageRead(process.env[chatImageVariable]);
  if (read.read === "Refused")
    throw new Error(`${chatImageVariable} ${read.why}`);
  return read.image === undefined ? {} : { chatImage: read.image };
}

const metricsPortVariable = "CHUG_POOL_PLANE_METRICS_PORT";

function poolPlaneMetricsAddress() {
  const read = poolPlaneMetricsAddressRead(
    process.env["CHUG_POOL_PLANE_METRICS_HOST"],
    process.env[metricsPortVariable],
  );
  if (read.read === "Refused")
    throw new Error(`${metricsPortVariable} ${read.why}`);
  return read;
}

const formerAudiencesVariable = "CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES";

function poolPlaneIssuer() {
  const former = oidcFormerAudiencesRead(process.env[formerAudiencesVariable]);
  if (former.read === "Refused")
    throw new Error(`${formerAudiencesVariable} ${former.why}`);
  return {
    issuer: planeEnvironmentRequired("CHUG_POOL_PLANE_OIDC_ISSUER"),
    audience: planeEnvironmentRequired("CHUG_POOL_PLANE_OIDC_AUDIENCE"),
    formerAudiences: former.audiences,
    algorithms: planeEnvironmentRequired("CHUG_POOL_PLANE_OIDC_ALGORITHMS")
      .split(",")
      .map((algorithm) => algorithm.trim()),
    discoveryTimeoutMs: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_OIDC_DISCOVERY_TIMEOUT_MS",
      5_000,
    ),
    jwksTimeoutMs: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_OIDC_JWKS_TIMEOUT_MS",
      5_000,
    ),
  };
}

const formerImageHostsVariable = "CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS";

function poolPlaneFormerImageHosts(formerAudiences: readonly string[]): {
  formerImageHosts?: WorkerPoolImageHosts;
} {
  const text = process.env[formerImageHostsVariable];
  if (text === undefined) {
    if (formerAudiences.length > 0)
      throw new Error(
        `${formerAudiencesVariable} is set without ${formerImageHostsVariable}`,
      );
    return {};
  }
  if (formerAudiences.length === 0)
    throw new Error(
      `${formerImageHostsVariable} is set without ${formerAudiencesVariable}`,
    );
  const read = workerPoolImageHostsRead(text);
  if (read.read === "Refused")
    throw new Error(`${formerImageHostsVariable} ${read.why}`);
  return { formerImageHosts: read.hosts };
}

function poolPlaneSettings(
  imageHosts: WorkerPoolImageHosts,
  chatImage: { chatImage?: string },
): WorkerPoolPollSettings {
  return {
    leaseSecs: planeEnvironmentPositive("CHUG_POOL_PLANE_LEASE_SECS", 300),
    assignmentsPerPollMax: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_ASSIGNMENTS_PER_POLL_MAX",
      8,
    ),
    heldMax: planeEnvironmentPositive("CHUG_POOL_PLANE_HELD_MAX", 64),
    sessionsPerPollMax: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_SESSIONS_PER_POLL_MAX",
      4,
    ),
    sessionsHeldMax: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_SESSIONS_HELD_MAX",
      16,
    ),
    deadlineSecs: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_DEADLINE_SECS",
      3_600,
    ),
    cpuMillis: planeEnvironmentPositive("CHUG_POOL_PLANE_CPU_MILLIS", 2_000),
    memoryMib: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_MEMORY_MIB",
      workerPoolMemoryMibDefault,
    ),
    callbackUrl: planeEnvironmentRequired(callbackUrlVariable),
    ...poolPlaneSessionApiUrl(),
    pollIntervalMs: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_POLL_INTERVAL_MS",
      1_000,
    ),
    pollsMax: planeEnvironmentPositive("CHUG_POOL_PLANE_POLLS_MAX", 25),
    imageHosts,
    ...chatImage,
  };
}

/** The project authority the plane asks, its shadow logged on stderr. */
function poolPlaneAccessAuthority(): AccessAuthority<"Required", "Unread"> {
  return accessAuthority(
    "CHUG_POOL_PLANE_",
    process.env,
    {
      read: "Required",
      write: "Unread",
      timeout: "Read",
      bound: planeEnvironmentPositive,
    },
    accessShadowProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
}

async function main(): Promise<void> {
  const imageHosts = poolPlaneImageHosts();
  const chatImage = poolPlaneChatImage();
  const metricsAddress = poolPlaneMetricsAddress();
  const issuer = poolPlaneIssuer();
  const formerImageHosts = poolPlaneFormerImageHosts(issuer.formerAudiences);
  const reports = workerPoolReports({
    issuer: issuer.issuer,
    runnersMax: planeEnvironmentPositive(
      "CHUG_POOL_PLANE_METRICS_RUNNERS_MAX",
      1_000,
    ),
    ageMsMax: workerPoolReportAgeMsMax,
    now: Date.now,
  });
  const releases = runnerReleasesPinned();
  const pool = postgresPool(
    planeEnvironmentRequired("CHUG_POOL_PLANE_DATABASE_URL"),
  );
  const authentication = await oidcAuthentication(issuer).catch(
    async (failure: unknown) => {
      await pool.end();
      throw failure;
    },
  );
  const authority = poolPlaneAccessAuthority();
  const app = createPoolPlaneApp({
    authentication,
    access: authority.reading.access,
    personal: postgresPersonalRunnerPlaneRegistry(pool),
    chatHosts: postgresChatHostPlaneRegistry(pool),
    assignments: postgresWorkerPoolAssignments(pool),
    sessions: {
      store: postgresWorkerPoolSessions(pool),
      bindings: postgresProjectRepositoryBinding(pool),
      bearers: sessionAttemptMint(),
    },
    runners: postgresWorkerPoolRunners(pool),
    releases,
    reports,
    mint: poolBearerMint,
    settings: poolPlaneSettings(imageHosts, chatImage),
    ...formerImageHosts,
    ready: async () => {
      try {
        const found = await pool.query<{ current_role: string }>(
          "SELECT current_user AS current_role",
        );
        return found.rows[0]?.current_role === poolPlaneRole;
      } catch {
        return false;
      }
    },
  });
  planeStopping(app, "pool plane", pool, authority);
  await app.listen({
    host: process.env["CHUG_POOL_PLANE_HOST"] ?? "127.0.0.1",
    port: planeEnvironmentPositive("CHUG_POOL_PLANE_PORT", 3_002),
  });
  const metrics = await poolPlaneMetricsListening(reports, metricsAddress);
  if (metrics !== undefined) planeStopping(metrics, "pool plane metrics");
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await main().catch((failure: unknown) => {
    process.stderr.write(
      `pool plane: ${failure instanceof Error ? failure.message : "startup failed"}\n`,
    );
    process.exitCode = 1;
  });
