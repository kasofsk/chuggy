import { constants } from "node:fs";
import { access, mkdir } from "node:fs/promises";

import {
  runtimePreconditionAnswer,
  type RuntimePrecondition,
} from "../../interpreter/serviceRuntime.ts";
import { gitRun, gitVersionAdmits, type GitEnvironment } from "./gitRun.ts";

const gitAvailableTimeoutMsMax = 30_000;

export function gitAvailablePrecondition(
  environment: GitEnvironment,
): RuntimePrecondition {
  return {
    name: "git-available",
    check: async (signal) => {
      signal.throwIfAborted();
      const ran = await gitRun({
        directory: ".",
        argv: ["--version"],
        timeoutMsMax: gitAvailableTimeoutMsMax,
        environment,
      });
      if (ran.ran !== "Exited")
        return {
          met: "Undecided",
          why: `git --version did not run: ${ran.ran}`,
        };
      if (ran.code !== 0) {
        return {
          met: "Undecided",
          why: `git --version exited ${String(ran.code)}, so what this git writes is unknown`,
        };
      }
      return runtimePreconditionAnswer(
        gitVersionAdmits(ran.stdout),
        `the git on this path is not one that writes merge trees and verbatim patch-ids: ${ran.stdout}`,
      );
    },
  };
}

export function gitScratchWritablePrecondition(
  directory: string,
): RuntimePrecondition {
  return {
    name: "git-scratch-writable",
    check: async (signal) => {
      signal.throwIfAborted();
      await mkdir(directory, { recursive: true });
      signal.throwIfAborted();
      await access(directory, constants.W_OK | constants.X_OK);
      return { met: "Met" };
    },
  };
}
