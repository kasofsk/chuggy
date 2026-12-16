import { pathToFileURL } from "node:url";

import { assertNever } from "../domain/assertNever.ts";
import { composeFinalizerRuntime } from "../compose.ts";
import { finalizerSettingsOf } from "../interpreter/finalizerSettings.ts";
import {
  runtimePreconditionUndecided,
  type RuntimePrecondition,
  type ServiceRuntime,
} from "../interpreter/serviceRuntime.ts";
import { finalizerProcessRoot } from "./controlPlane.ts";

interface RuntimePreconditionUnmet {
  readonly precondition: string;
  readonly met: "Refused" | "Undecided";
  readonly why: string;
}

const finalizerFailedExit = 1;

const finalizerCouldNotRunExit = 2;

function finalizerReport(message: string): void {
  process.stderr.write(`finalizer: ${message}\n`);
}

function finalizerMessageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : "unknown failure";
}

async function finalizerUnmet(
  preconditions: readonly RuntimePrecondition[],
): Promise<RuntimePreconditionUnmet | undefined> {
  const signal = new AbortController().signal;
  for (const precondition of preconditions) {
    const verdict = await precondition
      .check(signal)
      .catch(runtimePreconditionUndecided);
    if (verdict.met !== "Met")
      return { precondition: precondition.name, ...verdict };
  }
  return undefined;
}

function finalizerCouldNotRun(unmet: RuntimePreconditionUnmet): void {
  finalizerReport(
    `${unmet.precondition} ${unmet.met.toLowerCase()} — ${unmet.why}`,
  );
  process.exitCode = finalizerCouldNotRunExit;
}

async function finalizerStop(runtime: ServiceRuntime): Promise<boolean> {
  const stopped = await runtime.stop();
  if (stopped.stopped === "DrainExpired") {
    finalizerReport("the shutdown drain expired");
    process.exitCode = finalizerFailedExit;
    return true;
  }
  finalizerReport("stopped");
  return false;
}

async function finalizerSettled(
  runtime: ServiceRuntime,
  stop: () => Promise<void>,
  drainExpired: () => boolean,
): Promise<void> {
  const ended = await runtime.settled();
  if (ended.live) return;
  if (drainExpired()) return;
  finalizerReport(ended.failure ?? "unknown failure");
  process.exitCode = finalizerFailedExit;
  await stop();
}

export async function finalizerRun(runtime: ServiceRuntime): Promise<void> {
  let expired = false;
  let stopping: Promise<void> | undefined;
  const stop = (): Promise<void> =>
    (stopping ??= finalizerStop(runtime)
      .then((drainExpired) => {
        expired = drainExpired;
      })
      .catch((failure: unknown) => {
        finalizerReport(finalizerMessageOf(failure));
        process.exitCode = finalizerFailedExit;
      }));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void stop();
    });
  }
  finalizerReport("starting");
  const started = await runtime.start();
  switch (started.started) {
    case "Started":
      finalizerReport("ready");
      return finalizerSettled(runtime, stop, () => expired);
    case "Stopped":
      return stop();
    case "CouldNotRun":
      finalizerCouldNotRun({
        precondition: started.precondition,
        met: started.verdict,
        why: started.why,
      });
      return stop();
    default:
      return assertNever(started);
  }
}

async function main(): Promise<void> {
  const settings = finalizerSettingsOf(process.env);
  const composition = composeFinalizerRuntime(settings);
  const unmet = await finalizerUnmet(composition.preconditions);
  if (unmet !== undefined) {
    finalizerCouldNotRun(unmet);
    return;
  }
  await finalizerRun(
    finalizerProcessRoot({
      database: { url: settings.databaseUrl },
      runtime: settings.runtime,
      identity: {
        owner: settings.owner,
        recoveryEpoch: settings.recoveryEpoch,
      },
      service: composition.service,
      finalizer: settings.finalizer,
    }),
  );
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await main().catch((failure: unknown) => {
    finalizerReport(finalizerMessageOf(failure));
    process.exitCode = finalizerFailedExit;
  });
