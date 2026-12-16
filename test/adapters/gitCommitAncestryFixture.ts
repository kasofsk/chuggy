import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import {
  gitCommitAncestry,
  type GitCommitAncestryOptions,
} from "../../src/adapters/git/gitCommitAncestry.ts";
import type { GitEnvironment } from "../../src/adapters/git/gitRun.ts";
import { scratchDigestOf } from "../../src/adapters/git/gitScratch.ts";
import type {
  CommitAncestry,
  CommitAncestryQuestion,
} from "../../src/interpreter/commitAncestry.ts";
import {
  asGitObjectId,
  asRepositoryCredential,
  asRepositoryId,
  type CredentialResolved,
  type GitObjectId,
  type RepositoryCredentialPort,
} from "../../src/interpreter/finalizer.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";

import {
  gitStandInFaulted,
  gitStandInLines,
  gitStandInOpen,
  gitStandInReleased,
  type GitStandInFault,
} from "./gitStandIn.ts";

export const fixtureSecret = "fixture-secret-a1b2c3";

type FixtureServing = "Whole" | "Stalled" | "Slowed";

const fixtureServeText = [
  "#!/bin/sh",
  'here=$(dirname "$0")',
  "held() {",
  "  deadline=$(($(date +%s) + 20))",
  '  while [ ! -e "$here/released" ] && [ -d "$here" ] && [ "$(date +%s)" -lt "$deadline" ]; do',
  "    sleep 0.01",
  "  done",
  "}",
  'read serving < "$here/serving"',
  'echo served >> "$here/served"',
  '"$here/scratch/credential-helper" get > "$here/credential"',
  'case "$serving" in',
  'Stalled) "$@" | { dd bs=1 count=600 2>/dev/null; held; } ;;',
  'Slowed) "$@" | { dd bs=1 count=600 2>/dev/null; held; cat; } ;;',
  '*) exec "$@" ;;',
  "esac",
  "",
].join("\n");

const fixtureVerbs = [
  "fetch",
  "rev-parse",
  "cat-file",
  "merge-base",
  "rev-list",
] as const;
export type FixtureVerb = (typeof fixtureVerbs)[number];

export interface Fixture {
  readonly directory: string;
  readonly remote: string;
  readonly seed: string;
  readonly scratch: string;
  readonly base: GitObjectId;
  readonly candidate: GitObjectId;
  readonly stray: GitObjectId;
  readonly tip: GitObjectId;
}

export function fixtureGit(directory: string, ...args: string[]): string {
  return execFileSync(
    "git",
    ["-C", directory, "-c", "commit.gpgsign=false", ...args],
    { encoding: "utf8" },
  ).trim();
}

export function fixtureAnswers(directory: string, ...args: string[]): boolean {
  try {
    execFileSync("git", ["-C", directory, ...args], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function fixtureCommit(seed: string, file: string): GitObjectId {
  writeFileSync(join(seed, file), `${file}\n`);
  fixtureGit(seed, "add", "-A");
  fixtureGit(
    seed,
    "commit",
    "-qm",
    `${file} ${randomBytes(1024).toString("hex")}`,
  );
  return asGitObjectId(fixtureGit(seed, "rev-parse", "HEAD"));
}

function fixtureHistory(
  seed: string,
  remote: string,
): Pick<Fixture, "base" | "candidate" | "stray" | "tip"> {
  const base = fixtureCommit(seed, "base");
  fixtureGit(seed, "checkout", "-q", "-b", "stray");
  const stray = fixtureCommit(seed, "stray");
  fixtureGit(seed, "checkout", "-q", "-b", "work", base);
  const candidate = fixtureCommit(seed, "candidate");
  fixtureGit(seed, "checkout", "-q", "main");
  fixtureGit(seed, "merge", "-q", "--no-ff", "-m", "tip", "work");
  const tip = asGitObjectId(fixtureGit(seed, "rev-parse", "HEAD"));
  fixtureGit(seed, "push", "-q", remote, "main:main");
  return { base, candidate, stray, tip };
}

export function fixtureRepositoriesOpened(
  t: TestContext,
  prefix: string,
): Pick<Fixture, "directory" | "remote" | "seed"> {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => {
    rmSync(directory, { recursive: true, force: true });
  });
  const remote = join(directory, "origin.git");
  const seed = join(directory, "seed");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["init", "-q", "-b", "main", seed]);
  fixtureGit(seed, "config", "user.name", "fixture");
  fixtureGit(seed, "config", "user.email", "fixture@example.test");
  return { directory, remote, seed };
}

function fixtureConfigurationText(directory: string): string {
  return [
    "[uploadpack]",
    `\tpackObjectsHook = ${join(directory, "serve")}`,
    "\tallowFilter = true",
    "[pack]",
    "\twindow = 0",
    "",
  ].join("\n");
}

export function fixtureOpen(t: TestContext): Fixture {
  const { directory, remote, seed } = fixtureRepositoriesOpened(
    t,
    "chuggy-ancestry-git-",
  );
  writeFileSync(join(directory, "serve"), fixtureServeText, { mode: 0o755 });
  writeFileSync(join(directory, "serving"), "Whole\n");
  writeFileSync(
    join(directory, "gitconfig"),
    fixtureConfigurationText(directory),
  );
  return {
    directory,
    remote,
    seed,
    scratch: join(directory, "scratch"),
    ...fixtureHistory(seed, remote),
  };
}

export function fixtureServe(fixture: Fixture, serving: FixtureServing): void {
  writeFileSync(join(fixture.directory, "serving"), `${serving}\n`);
}

export function fixtureReleased(fixture: Fixture): void {
  writeFileSync(join(fixture.directory, "released"), "");
  const recording = join(fixture.directory, "recording");
  if (existsSync(recording)) gitStandInReleased(recording);
}

export function fixtureFaulted(
  fixture: Fixture,
  verb: FixtureVerb,
  fault: GitStandInFault,
): void {
  gitStandInFaulted(join(fixture.directory, "recording"), verb, fault);
}

export function fixtureRecorded(fixture: Fixture): GitEnvironment {
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: join(fixture.directory, "gitconfig"),
    PATH: gitStandInOpen(join(fixture.directory, "recording"), fixtureVerbs),
  };
}

export function fixtureRecordedLines(fixture: Fixture): readonly string[] {
  return gitStandInLines(join(fixture.directory, "recording"));
}

export function fixtureRecordedCount(
  fixture: Fixture,
  line: FixtureVerb | "ended",
): number {
  return fixtureRecordedLines(fixture).filter((written) => written === line)
    .length;
}

export function fixtureServed(fixture: Fixture): number {
  const served = join(fixture.directory, "served");
  if (!existsSync(served)) return 0;
  return readFileSync(served, "utf8").split("\n").filter(Boolean).length;
}

export function fixtureScratchRepository(
  fixture: Fixture,
  repository: string = fixture.remote,
): string {
  return join(fixture.scratch, scratchDigestOf(repository));
}

export const fixtureSettledMs = 500;

export function fixtureClock(): {
  readonly monotonicNowMs: () => number;
  readonly pass: (ms: number) => void;
} {
  let nowMs = 0;
  return {
    monotonicNowMs: () => nowMs,
    pass: (ms) => {
      nowMs += ms;
    },
  };
}

export async function fixtureUntil(
  awaited: string,
  came: () => boolean | Promise<boolean>,
): Promise<void> {
  for (let waits = 0; waits < 400; waits += 1) {
    if (await came()) return;
    await sleep(25);
  }
  assert.fail(`${awaited} never came`);
}

export function fixtureServing(
  fixture: Fixture,
  served: number,
): Promise<void> {
  return fixtureUntil("the fetch", () => fixtureServed(fixture) === served);
}

export function fixtureHistoryHeld(
  fixture: Fixture,
  tip: GitObjectId,
): boolean {
  return fixtureAnswers(
    fixtureScratchRepository(fixture),
    "rev-parse",
    "--quiet",
    "--verify",
    `refs/chuggy/history/${tip}`,
  );
}

export function fixtureNewer(fixture: Fixture, file = "newer"): GitObjectId {
  const newer = fixtureCommit(fixture.seed, file);
  fixtureGit(fixture.seed, "push", "-q", fixture.remote, "main:main");
  return newer;
}

export function fixtureTwin(fixture: Fixture): string {
  const twin = join(fixture.directory, "twin.git");
  execFileSync("git", ["clone", "-q", "--bare", fixture.remote, twin]);
  return twin;
}

export const fixtureReads: readonly (readonly [
  FixtureVerb,
  "candidate" | "stray",
  CommitAncestry,
])[] = [
  ["rev-parse", "candidate", "Ancestor"],
  ["cat-file", "candidate", "Ancestor"],
  ["merge-base", "candidate", "Ancestor"],
  ["rev-list", "stray", "NotAncestor"],
];

export function fixtureCredentials(
  resolved: CredentialResolved,
): RepositoryCredentialPort {
  return { credential: () => Promise.resolve(resolved) };
}

export function fixturePort(
  fixture: Fixture,
  chosen: Partial<GitCommitAncestryOptions> = {},
): ReturnType<typeof gitCommitAncestry> {
  return gitCommitAncestry({
    scratchDirectory: fixture.scratch,
    identity: { name: "chug", email: "chug@example.test" },
    environment: {
      ...process.env,
      GIT_CONFIG_GLOBAL: join(fixture.directory, "gitconfig"),
    },
    credentials: fixtureCredentials({
      resolved: "Credential",
      credential: asRepositoryCredential(fixtureSecret),
    }),
    ...chosen,
  });
}

export function fixtureQuestion(
  fixture: Fixture,
  candidate: GitObjectId,
  tip: GitObjectId = fixture.tip,
  repository: string = fixture.remote,
): CommitAncestryQuestion {
  return {
    repository: {
      partition: {
        tenant: asTenantId("tenant"),
        project: asProjectId("project"),
      },
      repository: asRepositoryId(repository),
      recoveryEpoch: asRecoveryEpoch("epoch"),
    },
    candidate,
    tip,
  };
}
