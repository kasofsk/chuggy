import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

import {
  artifactStore,
  type ArtifactStore,
} from "../adapters/artifacts/artifactStore.ts";
import { jobIdentitySigner } from "../adapters/crypto/jobIdentitySigner.ts";
import { githubRepositoryHost } from "../adapters/forge/githubAddress.ts";
import {
  githubInstallationTokens,
  githubInstallationTokensPrecondition,
  githubInstallationTokensSettings,
  githubInstallationTokensSettled,
  type GithubInstallationTokensOptions,
} from "../adapters/forge/githubInstallationTokens.ts";
import { mintedRepositoryTokens } from "../adapters/forge/mintedCredentials.ts";
import {
  createWorkerPlaneApp,
  type SessionPlaneService,
} from "../adapters/http/workerPlaneServer.ts";
import { postgresForgeInstallations } from "../adapters/postgres/forgeInstallation.ts";
import { postgresPool } from "../adapters/postgres/pool.ts";
import { postgresProjectConnectors } from "../adapters/postgres/projectConnectors.ts";
import { postgresProjectRepositoryLanding } from "../adapters/postgres/repositoryBinding.ts";
import { workerPlaneRole } from "../adapters/postgres/schema.ts";
import {
  reporterSecretBytes,
  reporterSecretBytesMax,
} from "../adapters/reporters/secretFile.ts";
import { postgresSessionLivePublisher } from "../adapters/postgres/sessionLive.ts";
import { postgresSessionPlane } from "../adapters/postgres/sessionPlane.ts";
import { postgresThreadJobWakes } from "../adapters/postgres/thread.ts";
import {
  postgresWorkerPlaneAuthority,
  postgresWorkerAttemptHeartbeats,
  postgresWorkerArtifactReservations,
  postgresWorkerReportStore,
  postgresWorkerRunConfiguration,
  postgresWorkerRunContext,
  postgresWorkerRunEnded,
  postgresWorkerRunTotal,
  postgresWorkerRunTranscript,
  postgresWorkerRunTurns,
  postgresWorkerTasks,
} from "../adapters/postgres/workerPlane.ts";
import { workerPlaneUploadBytesMax } from "../contract/http.ts";
import { accessShadowProcessLog } from "../interpreter/accessShadow.ts";
import { connectorCredentialIssuers } from "../interpreter/connectorCredential.ts";
import {
  credentialResolver,
  type CredentialIssuer,
  type CredentialResolver,
} from "../interpreter/credentialIssuers.ts";
import {
  jobIdentityIssuerSettings,
  type JobIdentityIssuing,
} from "../interpreter/jobIdentityIssuerSettings.ts";
import type { ProjectAccess } from "../interpreter/projectAccess.ts";
import { silentSchedulerTelemetry } from "../interpreter/executionScheduler.ts";
import { executionSchedulerIngest } from "../interpreter/executionSchedulerReport.ts";
import {
  githubForgeId,
  workerPodForgeApp,
} from "../interpreter/forgeInstallation.ts";
import {
  sessionLiveAllowanceLimitsDefault,
  sessionLivePublishAllowed,
  type SessionLiveAllowanceLimits,
} from "../interpreter/sessionLiveAllowance.ts";
import type { SessionLivePublishPort } from "../interpreter/sessionPlane.ts";
import { sessionSchedulerDefaults } from "../interpreter/sessionScheduler.ts";
import type { ThreadJobWakeService } from "../interpreter/threadWake.ts";
import {
  workerPlaneCredentialMinting,
  type WorkerPlaneCredentialMinting,
} from "../interpreter/workerPlaneCredentials.ts";
import { workflowRunsCredentialIssuer } from "../interpreter/workflowRunsCredential.ts";
import {
  heldCredentialIssuer,
  heldCredentialRoster,
  heldCredentialSecret,
} from "../interpreter/workerPlaneHeldCredentials.ts";
import { accessAuthority, type AccessAuthority } from "./accessAuthority.ts";
import {
  planeEnvironmentPositive as positive,
  planeEnvironmentRequired as required,
} from "./planeEnvironment.ts";
import { planeStopping } from "./planeStopping.ts";

function planeSessionWakes(
  pool: ReturnType<typeof postgresPool>,
  access: ProjectAccess | undefined,
): ThreadJobWakeService | undefined {
  if (access === undefined) return undefined;
  return {
    store: postgresThreadJobWakes(pool),
    access,
    clock: { nowIso: () => new Date().toISOString() },
  };
}

function planeSessions(
  pool: ReturnType<typeof postgresPool>,
  artifacts: ArtifactStore,
  access: ProjectAccess | undefined,
): SessionPlaneService {
  const sessions = postgresSessionPlane(pool);
  const wakes = planeSessionWakes(pool, access);
  return {
    authority: sessions,
    heartbeats: sessions,
    references: sessions,
    standings: sessions,
    ticketWakes: sessions,
    ...(wakes === undefined ? {} : { wakes }),
    turns: sessions,
    settlements: sessions,
    watches: sessions,
    live: planeSessionLive(pool),
    holds: sessions,
    losses: sessions,
    records: sessions,
    queries: sessions,
    store: artifacts,
    heartbeatLeaseSecs: positive(
      "CHUG_WORKER_PLANE_SESSION_HEARTBEAT_LEASE_SECS",
      sessionSchedulerDefaults.attemptLeaseSecs,
    ),
    turnPollIntervalMs: positive(
      "CHUG_WORKER_PLANE_SESSION_TURN_POLL_INTERVAL_MS",
      1_000,
    ),
    turnPollSecsMax: positive(
      "CHUG_WORKER_PLANE_SESSION_TURN_POLL_SECS_MAX",
      25,
    ),
    pollsMax: positive("CHUG_WORKER_PLANE_SESSION_POLLS_MAX", 64),
  };
}

function planeSessionLiveAllowanceLimits(): SessionLiveAllowanceLimits {
  const defaults = sessionLiveAllowanceLimitsDefault;
  return {
    eventsPerSecondMax: positive(
      "CHUG_WORKER_PLANE_SESSION_LIVE_EVENTS_PER_SEC_MAX",
      defaults.eventsPerSecondMax,
    ),
    eventsBurstMax: positive(
      "CHUG_WORKER_PLANE_SESSION_LIVE_EVENTS_BURST_MAX",
      defaults.eventsBurstMax,
    ),
    sessionsTrackedMax: positive(
      "CHUG_WORKER_PLANE_SESSION_LIVE_SESSIONS_TRACKED_MAX",
      defaults.sessionsTrackedMax,
    ),
  };
}

function planeSessionLive(
  pool: ReturnType<typeof postgresPool>,
): SessionLivePublishPort {
  const told = (what: string, total: number): void => {
    process.stderr.write(`worker plane: ${what}: ${String(total)}\n`);
  };
  return sessionLivePublishAllowed(
    postgresSessionLivePublisher(pool, {
      dropped: (droppedTotal) => {
        told("live events too heavy to publish", droppedTotal);
      },
    }),
    () => Date.now(),
    {
      refused: (refusedTotal) => {
        told("live posts past their session's allowance", refusedTotal);
      },
    },
    planeSessionLiveAllowanceLimits(),
  );
}

const forgeAppIdVariable = "CHUG_WORKER_PLANE_FORGE_APP_ID";
const forgeAppKeyFileVariable = "CHUG_WORKER_PLANE_FORGE_APP_KEY_FILE";
const forgeApiUrlVariable = "CHUG_WORKER_PLANE_FORGE_API_URL";
const forgeTimeoutVariable = "CHUG_WORKER_PLANE_FORGE_TIMEOUT_MS";

function planeForgeOptions(): GithubInstallationTokensOptions | undefined {
  return githubInstallationTokensSettings(
    {
      appId: forgeAppIdVariable,
      appKeyFile: forgeAppKeyFileVariable,
      apiUrl: forgeApiUrlVariable,
      timeoutMs: forgeTimeoutVariable,
    },
    process.env,
    positive,
  );
}

interface PlaneForgeCredentials {
  readonly minting: WorkerPlaneCredentialMinting;
  readonly workflowRuns: CredentialIssuer;
}

async function planeCredentials(
  pool: ReturnType<typeof postgresPool>,
): Promise<PlaneForgeCredentials | undefined> {
  const options = planeForgeOptions();
  if (options === undefined) return undefined;
  const verdict = await githubInstallationTokensPrecondition(options).check(
    new AbortController().signal,
  );
  if (verdict.met !== "Met") {
    await pool.end();
    throw new Error(`${forgeAppKeyFileVariable}: ${verdict.why}`);
  }
  const bindings = postgresProjectRepositoryLanding(pool);
  const tokens = mintedRepositoryTokens({
    forge: githubForgeId,
    app: workerPodForgeApp,
    repositoryHost: githubRepositoryHost,
    installations: postgresForgeInstallations(pool),
    tokens: githubInstallationTokens(githubInstallationTokensSettled(options)),
    bindings,
  });
  return {
    minting: workerPlaneCredentialMinting({ tokens, bindings }),
    workflowRuns: workflowRunsCredentialIssuer({ tokens, bindings }),
  };
}

const heldCredentialsVariable = "CHUG_WORKER_PLANE_HELD_CREDENTIALS";

async function planeHeldCredentialText(
  file: string,
): Promise<string | undefined> {
  return (await reporterSecretBytes(file))?.toString("utf8");
}

async function planeHeldCredentials(): Promise<readonly CredentialIssuer[]> {
  const encoded = process.env[heldCredentialsVariable];
  if (encoded === undefined || encoded.length === 0) return [];
  const roster = heldCredentialRoster(encoded);
  if (roster.read === "Refused")
    throw new Error(`${heldCredentialsVariable} ${roster.why}`);
  for (const entry of roster.held)
    if (
      heldCredentialSecret(await planeHeldCredentialText(entry.file)) ===
      undefined
    )
      throw new Error(
        `${heldCredentialsVariable} holds ${entry.credential} for ${entry.partition.tenant}/${entry.partition.project} in a file that is not a readable, non-empty regular file`,
      );
  return [heldCredentialIssuer(roster.held, planeHeldCredentialText)];
}

const identityIssuerVariable = "CHUG_WORKER_PLANE_IDENTITY_ISSUER";
const identityKeyFilesVariable = "CHUG_WORKER_PLANE_IDENTITY_KEY_FILES";

async function planeIdentity(): Promise<JobIdentityIssuing | undefined> {
  const settings = jobIdentityIssuerSettings(
    {
      issuerBaseUrl: identityIssuerVariable,
      keyFiles: identityKeyFilesVariable,
    },
    process.env,
  );
  if (settings.read === "Absent") return undefined;
  if (settings.read === "Refused") throw new Error(settings.why);
  const pems: string[] = [];
  for (const file of settings.keyFiles) {
    const bytes = await reporterSecretBytes(file);
    if (bytes === undefined)
      throw new Error(
        `${identityKeyFilesVariable} names ${file}, which is not a readable regular file of at most ${String(reporterSecretBytesMax)} bytes`,
      );
    pems.push(bytes.toString("utf8"));
  }
  const built = await jobIdentitySigner(pems);
  if (built.result === "Refused") {
    const { refusal } = built;
    const file = "key" in refusal ? settings.keyFiles[refusal.key] : undefined;
    throw new Error(
      `${identityKeyFilesVariable} names ${file ?? "no key"}, which the signer refuses: ${refusal.reason}`,
    );
  }
  return { issuerBaseUrl: settings.issuerBaseUrl, signer: built.signer };
}

function planeCredentialResolver(
  pool: ReturnType<typeof postgresPool>,
  held: readonly CredentialIssuer[],
  forge: PlaneForgeCredentials | undefined,
  identity: JobIdentityIssuing | undefined,
): CredentialResolver {
  const connectors = postgresProjectConnectors(pool);
  return credentialResolver(
    [
      ...held,
      ...(forge === undefined ? [] : [forge.workflowRuns]),
      ...connectorCredentialIssuers(identity, {
        connectors,
        nowMs: () => Date.now(),
      }),
    ],
    connectors,
  );
}

/** The project authority a wake asks, its shadow logged on stderr. */
function workerPlaneAccessAuthority(): AccessAuthority<"Optional", "Unread"> {
  return accessAuthority(
    "CHUG_WORKER_PLANE_",
    process.env,
    {
      read: "Optional",
      write: "Unread",
      timeout: "Read",
      bound: positive,
    },
    accessShadowProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
}

async function main(): Promise<void> {
  const held = await planeHeldCredentials();
  const identity = await planeIdentity();
  const pool = postgresPool(required("CHUG_WORKER_PLANE_DATABASE_URL"));
  const uploadBytesMax = positive(
    "CHUG_WORKER_PLANE_UPLOAD_BYTES_MAX",
    workerPlaneUploadBytesMax,
  );
  const artifacts = artifactStore({
    root: required("CHUG_WORKER_PLANE_ARTIFACT_ROOT"),
    writeBytesMax: uploadBytesMax,
  });
  const forge = await planeCredentials(pool);
  const authority = workerPlaneAccessAuthority();
  const app = createWorkerPlaneApp({
    authority: postgresWorkerPlaneAuthority(pool),
    tasks: postgresWorkerTasks(pool),
    heartbeats: postgresWorkerAttemptHeartbeats(pool),
    heartbeatLeaseSecs: positive("CHUG_WORKER_PLANE_HEARTBEAT_LEASE_SECS", 300),
    reservations: postgresWorkerArtifactReservations(pool),
    artifacts,
    projectArtifacts: artifacts,
    runEvidence: {
      configurations: postgresWorkerRunConfiguration(pool),
      transcripts: postgresWorkerRunTranscript(pool),
      turns: postgresWorkerRunTurns(pool),
      totals: postgresWorkerRunTotal(pool),
      context: postgresWorkerRunContext(pool),
      endings: postgresWorkerRunEnded(pool),
    },
    reports: {
      report: (secret, submission) =>
        executionSchedulerIngest(
          {
            store: postgresWorkerReportStore(pool, secret),
            artifacts,
            digestOf: (canonical) =>
              createHash("sha256").update(canonical, "utf8").digest("hex"),
            metrics: silentSchedulerTelemetry,
          },
          submission,
        ),
    },
    sessions: planeSessions(pool, artifacts, authority.reading?.access),
    ...(forge === undefined ? {} : { credentials: forge.minting }),
    heldCredentials: planeCredentialResolver(pool, held, forge, identity),
    ...(identity === undefined ? {} : { identity }),
    uploadBytesMax,
    ready: async () => {
      try {
        const found = await pool.query<{ current_role: string }>(
          "SELECT current_user AS current_role",
        );
        return found.rows[0]?.current_role === workerPlaneRole;
      } catch {
        return false;
      }
    },
  });
  planeStopping(app, "worker plane", pool, authority);
  await app.listen({
    host: process.env["CHUG_WORKER_PLANE_HOST"] ?? "127.0.0.1",
    port: positive("CHUG_WORKER_PLANE_PORT", 3_001),
  });
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await main().catch((failure: unknown) => {
    process.stderr.write(
      `worker plane: ${failure instanceof Error ? failure.message : "startup failed"}\n`,
    );
    process.exitCode = 1;
  });
