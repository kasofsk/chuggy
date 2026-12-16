import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import type { Readable } from "node:stream";

import {
  excerptBounded,
  excerptCharsMax,
  excerptFlat,
  excerptRedact,
  excerptRedacted,
} from "../../contract/excerpt.ts";
import type { RepositoryCredential } from "../../interpreter/finalizer.ts";

export type GitEnvironment = Readonly<Record<string, string | undefined>>;

const gitVersionMin: { readonly major: number; readonly minor: number } = {
  major: 2,
  minor: 39,
};

const gitOutputBytesMax = 4 * 1024 * 1024;

const gitRunSetupTimeoutMsMax = 30_000;

const gitRunDrainSecs = 1;

const gitRunKillGraceSecs = 5;

const gitRunAmbientOverrides: readonly string[] = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_TEST_COMMIT_GRAPH",
];

const gitCredentialUserVariable = "CHUGGY_GIT_USERNAME";

export const gitCredentialSecretVariable = "CHUGGY_GIT_CREDENTIAL";

export const gitRunRedacted = excerptRedacted;

export const gitRunSaidCharsMax = excerptCharsMax;

export const gitCredentialHelperText = [
  "#!/bin/sh",
  '[ "${1:-}" = get ] || exit 0',
  `printf 'username=%s\\npassword=%s\\n' "$${gitCredentialUserVariable}" "$${gitCredentialSecretVariable}"`,
  "",
].join("\n");

export type GitRan =
  | {
      readonly ran: "Exited";
      readonly code: number;
      readonly stdout: string;
      readonly stderr: string;
    }
  | {
      readonly ran: "Stopped";
      readonly stopped: "Timeout" | "OutputCeiling" | "Killed";
    };

export interface GitCall {
  readonly directory: string;
  readonly argv: readonly string[];
  readonly timeoutMsMax: number;
  readonly environment: GitEnvironment;
  readonly outputBytesMax?: number;
  readonly input?: Uint8Array | string;
  readonly stdoutEncoding?: "utf8" | "latin1";
}

const gitRunIgnored = (): void => undefined;

function gitRunStop(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (child.signalCode !== null) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    return;
  }
}

function gitRunEnd(child: ChildProcess): void {
  child.stdin?.destroy();
  child.stdout?.destroy();
  child.stderr?.destroy();
  gitRunStop(child, "SIGTERM");
  setTimeout(() => {
    gitRunStop(child, "SIGKILL");
  }, gitRunKillGraceSecs * 1000).unref();
  child.unref();
}

function gitRunCollect(
  stream: Readable | null,
  chunks: Buffer[],
  bytesMax: number,
  exceeded: () => void,
): void {
  let bytes = 0;
  stream?.on("data", (chunk: Buffer) => {
    bytes += chunk.byteLength;
    if (bytes > bytesMax) {
      exceeded();
      return;
    }
    chunks.push(chunk);
  });
  stream?.on("error", gitRunIgnored);
}

function gitRunExited(
  code: number | null,
  stdout: readonly Buffer[],
  stderr: readonly Buffer[],
  stdoutEncoding: "utf8" | "latin1",
): GitRan {
  if (code === null) return { ran: "Stopped", stopped: "Killed" };
  return {
    ran: "Exited",
    code,
    stdout: Buffer.concat(stdout).toString(stdoutEncoding),
    stderr: Buffer.concat(stderr).toString("utf8"),
  };
}

export function gitTimeoutMs(
  secs: number | undefined,
  ms: number | undefined,
  defaultSecs: number,
): number {
  if (secs !== undefined && ms !== undefined) {
    throw new RangeError(
      "git: a timeout is named in seconds and in milliseconds",
    );
  }
  const [count, unitMs] =
    ms === undefined ? [secs ?? defaultSecs, 1000] : [ms, 1];
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new RangeError("git: a timeout is not a positive count of its unit");
  }
  return count * unitMs;
}

export function gitRun(call: GitCall): Promise<GitRan> {
  const argv = ["-C", call.directory, ...call.argv];
  return new Promise((resolve, reject) => {
    const child = spawn("git", argv, {
      env: call.environment,
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let drain: NodeJS.Timeout | undefined;
    let settled = false;
    const settle = (answer: GitRan): void => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      clearTimeout(drain);
      gitRunEnd(child);
      resolve(answer);
    };
    const deadline = setTimeout(() => {
      settle({ ran: "Stopped", stopped: "Timeout" });
    }, call.timeoutMsMax);
    const ceiling = (): void => {
      settle({ ran: "Stopped", stopped: "OutputCeiling" });
    };
    const bytesMax = call.outputBytesMax ?? gitOutputBytesMax;
    const stdoutEncoding = call.stdoutEncoding ?? "utf8";
    gitRunCollect(child.stdout, stdout, bytesMax, ceiling);
    gitRunCollect(child.stderr, stderr, bytesMax, ceiling);
    child.on("exit", (code) => {
      if (settled) return;
      drain = setTimeout(() => {
        settle(gitRunExited(code, stdout, stderr, stdoutEncoding));
      }, gitRunDrainSecs * 1000);
    });
    child.on("close", (code) => {
      settle(gitRunExited(code, stdout, stderr, stdoutEncoding));
    });
    child.on("error", (failure: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      clearTimeout(drain);
      reject(new Error(`git ${call.argv[0] ?? ""}: ${failure.message}`));
    });
    child.stdin?.on("error", gitRunIgnored);
    child.stdin?.end(call.input ?? "");
  });
}

export function gitRunSaid(
  written: string,
  secrets: readonly string[],
): string {
  return excerptBounded(
    excerptRedact(written, secrets)
      .split(/[\r\n]/u)
      .map(excerptFlat)
      .find((said) => said !== "") ?? "",
  );
}

export function gitVersionAdmits(version: string): boolean {
  const parsed = /(\d+)\.(\d+)/u.exec(version);
  if (parsed === null) return false;
  const major = Number(parsed[1]);
  const minor = Number(parsed[2]);
  return (
    major > gitVersionMin.major ||
    (major === gitVersionMin.major && minor >= gitVersionMin.minor)
  );
}

export function gitRunSetup(
  argv: readonly string[],
  environment: GitEnvironment,
  timeoutMsMax: number = gitRunSetupTimeoutMsMax,
): string {
  return execFileSync("git", [...argv], {
    encoding: "utf8",
    env: environment,
    timeout: timeoutMsMax,
    killSignal: "SIGKILL",
  });
}

export function gitRunAssertVersion(environment: GitEnvironment): void {
  const version = gitRunSetup(["--version"], environment);
  if (!gitVersionAdmits(version)) {
    throw new Error(
      `git: ${version.trim()} cannot write merge trees or verbatim patch-ids; ${String(gitVersionMin.major)}.${String(gitVersionMin.minor)} is the floor`,
    );
  }
}

export function gitRunEnvironment(
  base: GitEnvironment,
  username: string,
  credential?: RepositoryCredential,
): GitEnvironment {
  return {
    ...base,
    ...Object.fromEntries(
      gitRunAmbientOverrides.map((name) => [name, undefined]),
    ),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    [gitCredentialUserVariable]:
      credential === undefined ? undefined : username,
    [gitCredentialSecretVariable]: credential,
  };
}

export function gitCredentialArguments(helperPath: string): readonly string[] {
  return ["-c", "credential.helper=", "-c", `credential.helper=${helperPath}`];
}
