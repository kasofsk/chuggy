import { z } from "zod";

import {
  workerRunnerPackageSchema,
  workerRunnerReleaseSchema,
  type WorkerRunner,
  type WorkerRunnerRelease,
} from "../contract/workerPool.ts";
import {
  workerContractImplements,
  type WorkerContractPeer,
} from "../contract/workerContract.ts";

export type WorkerRunnerReleases = ReadonlyMap<string, WorkerRunnerRelease>;

const workerRunnerPinsSchema = z.record(
  workerRunnerPackageSchema,
  workerRunnerReleaseSchema.omit({ package: true }),
);

export function workerRunnerReleasesRead(kept: unknown): WorkerRunnerReleases {
  return new Map(
    Object.entries(workerRunnerPinsSchema.parse(kept)).map(
      ([named, release]) => [named, { package: named, ...release }],
    ),
  );
}

export function workerRunnerReleaseAnswered(
  releases: WorkerRunnerReleases,
  runner: WorkerRunner | undefined,
  offered: WorkerContractPeer,
): WorkerRunnerRelease | undefined {
  return runner !== undefined &&
    workerContractImplements("RunnerReleases", offered)
    ? releases.get(runner.package)
    : undefined;
}

export interface WorkerRunnerListed extends WorkerRunner {
  readonly pinned?: string;
}

export function workerRunnerListed(
  releases: WorkerRunnerReleases,
  runner: WorkerRunner | undefined,
): WorkerRunnerListed | undefined {
  if (runner === undefined) return undefined;
  const named = { package: runner.package, version: runner.version };
  const pinned = releases.get(runner.package)?.version;
  return pinned === undefined ? named : { ...named, pinned };
}
