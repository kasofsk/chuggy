/**
 * The scheduler as a process.
 *
 * TWO COPIES TAKE TURNS RATHER THAN SHARE A PASS. Most of a pass would be safe
 * run twice at once: a request is claimed, an admission locks its cluster, a
 * launch, a resume and a wake are each locked and fenced on a generation or a
 * key, and a cleanup repeated is a deletion answered as done. Three steps are
 * not. Two copies placing different sessions of one account or one cluster
 * each count the attempts against its ceiling under only their own session's
 * lock, so both pass it. A copy whose preparation outlasts an attempt's lease
 * has the attempt reaped and reopened by the other, so two pods run for one
 * task until the first is cancelled. And a copy left on an earlier recovery
 * epoch fences every live attempt of the current one, since the execution
 * fence never asks which epoch is current. So each tick is taken only by the
 * copy holding the scheduler's service lease, and any other copy is a standby
 * that takes the lease once it is given back or lapses.
 */

import { pathToFileURL } from "node:url";

import { sessionAttemptMint } from "../adapters/crypto/sessionAttemptMint.ts";
import { githubPipelinePaths } from "../adapters/forge/githubPipelines.ts";
import { kubernetesSessionLaunch } from "../adapters/kubernetes/sessionLaunch.ts";
import {
  kubernetesNamespacePrecondition,
  kubernetesWorkerLaunch,
} from "../adapters/kubernetes/workerLaunch.ts";
import {
  suppliedExecutionPolicy,
  suppliedRuntimeFacts,
} from "../adapters/supplied/schedulerPorts.ts";
import { silentSchedulerTelemetry } from "../interpreter/executionScheduler.ts";
import type { ServiceRuntime } from "../interpreter/serviceRuntime.ts";
import { blessedPracticeCatalog } from "../interpreter/taskBriefing.ts";
import { schedulerProcessRoot } from "./controlPlane.ts";
import {
  schedulerCommandConfig,
  type SchedulerCommandConfig,
} from "./schedulerConfig.ts";

function schedulerRuntime(config: SchedulerCommandConfig): ServiceRuntime {
  return schedulerProcessRoot({
    database: config.database,
    runtime: config.runtime,
    identity: config.identity,
    service: {
      placement: kubernetesWorkerLaunch(config.workers),
      policy: suppliedExecutionPolicy(config.policy),
      runtimeFacts: suppliedRuntimeFacts(config.runtimeFacts),
      practices: blessedPracticeCatalog,
      pipelinePaths: githubPipelinePaths,
      workerRuntime: config.workers.runtimeImage,
      poolMemoryMib: config.poolMemoryMib,
      config: config.scheduler,
      ticketService: config.ticketService,
      finalizer: config.finalizer,
      metrics: silentSchedulerTelemetry,
    },
    access: config.access,
    wakes: { wakesPerPassMax: config.threadWakesPerPassMax },
    sessions: {
      placement: kubernetesSessionLaunch(config.sessions),
      bearers: sessionAttemptMint(),
      policy: config.sessionPolicy,
      config: config.sessionScheduler,
    },
    sessionRouting: config.sessionRouting,
    sessionLaunch: {
      bounds: config.sessions.bounds,
      model: config.sessions.model,
      deadlineSecs: config.sessions.activeDeadlineSecs,
    },
    workerCatalog: config.workerCatalog,
    additional: [kubernetesNamespacePrecondition(config.workers)],
  });
}

/**
 * Ends the process where the drain it was given has run out. A stop waits on
 * the pool's own close, and a connection still being attempted holds that open
 * for as long as the connection wait allows.
 */
function schedulerDrainExpired(): void {
  process.stderr.write("execution scheduler: shutdown drain expired\n", () => {
    process.exit(1);
  });
}

function schedulerShutdown(
  runtime: ServiceRuntime,
  drainMilliseconds: number,
): () => Promise<void> {
  let stopping = false;
  return async () => {
    if (stopping) return;
    stopping = true;
    const expired = setTimeout(schedulerDrainExpired, drainMilliseconds);
    const stopped = await runtime.stop();
    clearTimeout(expired);
    if (stopped.stopped === "DrainExpired") schedulerDrainExpired();
  };
}

/** Holds the process for the started run and reports a loop that ended in failure. */
async function schedulerSettled(
  runtime: ServiceRuntime,
  shutdown: () => Promise<void>,
): Promise<void> {
  const ended = await runtime.settled();
  if (ended.live) return;
  process.stderr.write(
    `execution scheduler: ${ended.failure ?? "unknown failure"}\n`,
  );
  process.exitCode = 1;
  await shutdown();
}

export async function schedulerMain(
  environment: NodeJS.ProcessEnv,
  root: (config: SchedulerCommandConfig) => ServiceRuntime = schedulerRuntime,
): Promise<void> {
  const config = schedulerCommandConfig(environment);
  const runtime = root(config);
  const shutdown = schedulerShutdown(
    runtime,
    config.runtime.shutdownDrainMilliseconds,
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void shutdown().catch((failure: unknown) => {
        const message =
          failure instanceof Error ? failure.message : "unknown failure";
        process.stderr.write(`execution scheduler shutdown: ${message}\n`);
        process.exitCode = 1;
      });
    });
  }
  const started = await runtime.start();
  if (started.started === "Started") return schedulerSettled(runtime, shutdown);
  if (started.started === "Stopped") return;
  process.stderr.write(
    `execution scheduler: could not run without ${started.precondition} ${started.verdict.toLowerCase()} — ${started.why}\n`,
  );
  process.exitCode = 2;
  await shutdown();
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await schedulerMain(process.env).catch((failure: unknown) => {
    const message =
      failure instanceof Error ? failure.message : "unknown startup failure";
    process.stderr.write(`execution scheduler: ${message}\n`);
    process.exitCode = 1;
  });
