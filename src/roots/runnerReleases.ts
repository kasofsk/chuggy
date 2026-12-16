import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  workerRunnerReleasesRead,
  type WorkerRunnerReleases,
} from "../interpreter/workerRunnerRelease.ts";

export const runnerReleasesPath = fileURLToPath(
  new URL("./runnerReleases.json", import.meta.url),
);

export function runnerReleasesPinned(
  path: string = runnerReleasesPath,
): WorkerRunnerReleases {
  try {
    return workerRunnerReleasesRead(JSON.parse(readFileSync(path, "utf8")));
  } catch (failure) {
    throw new Error(
      `${path} is no pin of each runner package's release: ${failure instanceof Error ? failure.message : String(failure)}`,
      { cause: failure },
    );
  }
}
