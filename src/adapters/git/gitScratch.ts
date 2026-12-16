import { createHash, randomUUID } from "node:crypto";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  asGitObjectId,
  asGitRefName,
  conflictPathsMax,
  gitObjectIdPattern,
  type GitObjectId,
  type GitRefName,
  type ObservedTarget,
  type RepositoryCredential,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import type {
  RepositoryGitCommand,
  RepositoryGitEvidence,
} from "../../interpreter/repositoryReadEvidence.ts";
import {
  gitCredentialArguments,
  gitCredentialHelperText,
  gitRun,
  gitRunAssertVersion,
  gitRunEnvironment,
  gitRunSetup,
  type GitEnvironment,
  type GitRan,
} from "./gitRun.ts";

export interface GitCommitIdentity {
  readonly name: string;
  readonly email: string;
}

export interface GitScratchOptions {
  readonly directory: string;
  readonly identity: GitCommitIdentity;
  readonly environment: GitEnvironment;
  readonly credentialUsername: string;
  readonly localTimeoutMsMax: number;
  readonly remoteTimeoutMsMax: number;
  readonly promotionTimeoutMsMax: number;
}

export interface GitScratch {
  readonly options: GitScratchOptions;
  readonly helperPath: string;
  readonly initialised: Set<string>;
}

export interface GitScratchCall {
  readonly repository: RepositoryId;
  readonly argv: readonly string[];
  readonly timeoutMsMax: number;
  readonly credential?: RepositoryCredential;
  readonly indexFile?: string;
  readonly environment?: GitEnvironment;
  readonly input?: Uint8Array | string;
  readonly outputBytesMax?: number;
  readonly stdoutEncoding?: "utf8" | "latin1";
}

export interface GitScratchEntry {
  readonly path: string;
  readonly blob: GitObjectId;
}

export type ScratchRead<Value> =
  | { readonly read: "Value"; readonly value: Value }
  | { readonly read: "Absent" }
  | { readonly read: "Unreachable"; readonly evidence?: RepositoryGitEvidence };

export type ScratchMerged =
  | { readonly merged: "Tree"; readonly tree: GitObjectId }
  | {
      readonly merged: "Conflicted";
      readonly paths: readonly string[];
      readonly truncated: boolean;
    }
  | { readonly merged: "Failed" };

export type ScratchFound = "Yes" | "No" | "Unread";

interface ScratchSaid {
  readonly code: number;
  readonly stdout?: string;
}

interface ScratchAsked {
  readonly argv: readonly string[];
  readonly input?: string;
  readonly yes: ScratchSaid;
  readonly no?: ScratchSaid;
}

export type ScratchPushed =
  | { readonly pushed: "Advanced" }
  | { readonly pushed: "Refused" }
  | { readonly pushed: "Declined"; readonly reason: string }
  | { readonly pushed: "TimedOut" }
  | { readonly pushed: "Unknown" };

const scratchNoMatchingRefCode = 2;

const scratchRefusedSummary = "[rejected]";

const scratchDeclinedSummary = "[remote rejected]";

const scratchEntryMode = "100644";

const scratchHelperMode = 0o700;

export function scratchDigestOf(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function scratchOpen(options: GitScratchOptions): GitScratch {
  for (const ms of [
    options.localTimeoutMsMax,
    options.remoteTimeoutMsMax,
    options.promotionTimeoutMsMax,
  ]) {
    if (!Number.isSafeInteger(ms) || ms <= 0) {
      throw new RangeError(
        "git scratch: a timeout is not a positive count of milliseconds",
      );
    }
  }
  gitRunAssertVersion(options.environment);
  mkdirSync(options.directory, { recursive: true });
  const helperPath = join(options.directory, "credential-helper");
  writeFileSync(helperPath, gitCredentialHelperText, {
    mode: scratchHelperMode,
  });
  chmodSync(helperPath, scratchHelperMode);
  return { options, helperPath, initialised: new Set() };
}

export function scratchRepositoryDirectory(
  scratch: GitScratch,
  repository: RepositoryId,
): string {
  const directory = join(
    scratch.options.directory,
    scratchDigestOf(repository),
  );
  if (!scratch.initialised.has(directory)) {
    mkdirSync(directory, { recursive: true });
    gitRunSetup(
      ["init", "-q", "--bare", directory],
      scratch.options.environment,
    );
    scratch.initialised.add(directory);
  }
  return directory;
}

export function scratchRun(
  scratch: GitScratch,
  call: GitScratchCall,
): Promise<GitRan> {
  const directory = scratchRepositoryDirectory(scratch, call.repository);
  const resolved = gitRunEnvironment(
    scratch.options.environment,
    scratch.options.credentialUsername,
    call.credential,
  );
  const environment = {
    ...resolved,
    ...(call.indexFile === undefined ? {} : { GIT_INDEX_FILE: call.indexFile }),
    ...call.environment,
  };
  const prefix =
    call.credential === undefined
      ? []
      : gitCredentialArguments(scratch.helperPath);
  return gitRun({
    directory,
    argv: [...prefix, ...call.argv],
    timeoutMsMax: call.timeoutMsMax,
    environment,
    ...(call.outputBytesMax === undefined
      ? {}
      : { outputBytesMax: call.outputBytesMax }),
    ...(call.stdoutEncoding === undefined
      ? {}
      : { stdoutEncoding: call.stdoutEncoding }),
    input: call.input ?? "",
  });
}

export function scratchRemoteArguments(
  repository: RepositoryId,
  ...rest: readonly string[]
): readonly string[] {
  return ["--", repository, ...rest];
}

function scratchObjectIdOf(value: string | undefined): GitObjectId | undefined {
  if (value === undefined) return undefined;
  if (!new RegExp(gitObjectIdPattern(), "u").test(value)) return undefined;
  return asGitObjectId(value);
}

function scratchWrittenObjectOf(ran: GitRan): GitObjectId | undefined {
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  return scratchObjectIdOf(ran.stdout.trim());
}

export function scratchGitEvidence(
  git: RepositoryGitCommand,
  ran: GitRan,
): RepositoryGitEvidence {
  return ran.ran === "Exited"
    ? { git, exited: ran.code }
    : { git, stopped: ran.stopped };
}

export function scratchObserveHeadCall(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential | undefined,
): GitScratchCall {
  return {
    repository,
    ...(credential === undefined ? {} : { credential }),
    timeoutMsMax: scratch.options.remoteTimeoutMsMax,
    argv: [
      "ls-remote",
      "--symref",
      "--exit-code",
      ...scratchRemoteArguments(repository, "HEAD"),
    ],
  };
}

export async function scratchObserveHead(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential | undefined,
): Promise<ScratchRead<ObservedTarget>> {
  return scratchObserveHeadRead(
    await scratchRun(
      scratch,
      scratchObserveHeadCall(scratch, repository, credential),
    ),
  );
}

export function scratchObserveHeadRead(
  ran: GitRan,
): ScratchRead<ObservedTarget> {
  if (ran.ran === "Exited" && ran.code === scratchNoMatchingRefCode)
    return { read: "Absent" };
  if (ran.ran === "Stopped" || ran.code !== 0)
    return {
      read: "Unreachable",
      evidence: scratchGitEvidence("ls-remote", ran),
    };
  const named = /^ref: (refs\/[^\t\n]+)\tHEAD$/mu.exec(ran.stdout);
  const stood = /^([0-9a-f]+)\tHEAD$/mu.exec(ran.stdout);
  const commit = scratchObjectIdOf(stood?.[1]);
  const ref: string | undefined = named?.[1];
  if (ref === undefined || commit === undefined) return { read: "Absent" };
  return { read: "Value", value: { ref: asGitRefName(ref), commit } };
}

function scratchReadRefCommit(
  stdout: string,
  ref: GitRefName,
): GitObjectId | undefined {
  for (const line of stdout.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0 || line.slice(tab + 1) !== ref) continue;
    return scratchObjectIdOf(line.slice(0, tab));
  }
  return undefined;
}

export async function scratchReadRef(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential,
  ref: GitRefName,
): Promise<ScratchRead<GitObjectId>> {
  const ran = await scratchRun(scratch, {
    repository,
    credential,
    timeoutMsMax: scratch.options.remoteTimeoutMsMax,
    argv: [
      "ls-remote",
      "--exit-code",
      ...scratchRemoteArguments(repository, ref),
    ],
  });
  if (ran.ran === "Stopped") return { read: "Unreachable" };
  if (ran.code === scratchNoMatchingRefCode) return { read: "Absent" };
  if (ran.code !== 0) return { read: "Unreachable" };
  const commit = scratchReadRefCommit(ran.stdout, ref);
  if (commit === undefined) return { read: "Absent" };
  return { read: "Value", value: commit };
}

export async function scratchFetchRef(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential,
  ref: GitRefName,
): Promise<boolean> {
  const ran = await scratchRun(scratch, {
    repository,
    credential,
    timeoutMsMax: scratch.options.remoteTimeoutMsMax,
    argv: [
      "fetch",
      "--quiet",
      "--no-tags",
      ...scratchRemoteArguments(
        repository,
        `+${ref}:refs/chuggy/target/${scratchDigestOf(ref)}`,
      ),
    ],
  });
  return ran.ran === "Exited" && ran.code === 0;
}

function scratchHistoryRef(commit: GitObjectId): string {
  return `refs/chuggy/history/${commit}`;
}

export async function scratchFetchHistory(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential | undefined,
  commit: GitObjectId,
  timeoutMsMax: number,
): Promise<void> {
  try {
    await scratchRun(scratch, {
      repository,
      ...(credential === undefined ? {} : { credential }),
      timeoutMsMax,
      argv: [
        "fetch",
        "--quiet",
        "--no-tags",
        ...scratchRemoteArguments(
          repository,
          `+${commit}:${scratchHistoryRef(commit)}`,
        ),
      ],
    });
  } catch {
    return;
  }
}

function scratchSaid(
  code: number,
  stdout: string,
  said: ScratchSaid | undefined,
): boolean {
  if (said?.code !== code) return false;
  return said.stdout === undefined || said.stdout === stdout.trim();
}

async function scratchFind(
  scratch: GitScratch,
  repository: RepositoryId,
  asked: ScratchAsked,
): Promise<ScratchFound> {
  let ran: GitRan;
  try {
    ran = await scratchRun(scratch, {
      repository,
      timeoutMsMax: scratch.options.localTimeoutMsMax,
      argv: [
        "--no-replace-objects",
        "-c",
        "core.commitGraph=false",
        ...asked.argv,
      ],
      ...(asked.input === undefined ? {} : { input: asked.input }),
    });
  } catch {
    return "Unread";
  }
  if (ran.ran !== "Exited") return "Unread";
  if (scratchSaid(ran.code, ran.stdout, asked.yes)) return "Yes";
  return scratchSaid(ran.code, ran.stdout, asked.no) ? "No" : "Unread";
}

export function scratchHoldsHistory(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<ScratchFound> {
  return scratchFind(scratch, repository, {
    argv: [
      "rev-parse",
      "--quiet",
      "--verify",
      `${scratchHistoryRef(commit)}^{commit}`,
    ],
    yes: { code: 0, stdout: commit },
    no: { code: 1 },
  });
}

export function scratchNamesCommit(
  scratch: GitScratch,
  repository: RepositoryId,
  object: GitObjectId,
): Promise<ScratchFound> {
  return scratchFind(scratch, repository, {
    argv: ["cat-file", "--batch-check=%(objecttype)"],
    input: `${object}\n`,
    yes: { code: 0, stdout: "commit" },
    no: { code: 0, stdout: `${object} missing` },
  });
}

export function scratchReaches(
  scratch: GitScratch,
  repository: RepositoryId,
  candidate: GitObjectId,
  tip: GitObjectId,
): Promise<ScratchFound> {
  return scratchFind(scratch, repository, {
    argv: ["merge-base", "--is-ancestor", candidate, tip],
    yes: { code: 0 },
    no: { code: 1 },
  });
}

export function scratchWalksHistory(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<ScratchFound> {
  return scratchFind(scratch, repository, {
    argv: ["rev-list", "--count", commit],
    yes: { code: 0 },
  });
}

export async function scratchHasCommit(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<boolean> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: ["cat-file", "-e", `${commit}^{commit}`],
  });
  return ran.ran === "Exited" && ran.code === 0;
}

export interface ScratchCommitWritten {
  readonly name: string;
  readonly email: string;
  readonly subject: string;
}

export async function scratchCommitWritten(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<ScratchCommitWritten | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: [
      "--no-replace-objects",
      "show",
      "--no-patch",
      "--format=%an%n%ae%n%s",
      commit,
      "--",
    ],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  const [name, email, subject] = ran.stdout.split("\n");
  return name === undefined || email === undefined || subject === undefined
    ? undefined
    : { name, email, subject };
}

export async function scratchCommitDate(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<string | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: [
      "--no-replace-objects",
      "show",
      "--no-patch",
      "--date=raw",
      "--format=%cd",
      commit,
      "--",
    ],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  const raw = ran.stdout.trim();
  return /^\d+ [+-]\d{4}$/u.test(raw) ? `@${raw}` : undefined;
}

export interface ScratchCommitShape {
  readonly tree: GitObjectId;
  readonly parents: readonly GitObjectId[];
}

export async function scratchCommitShape(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<ScratchCommitShape | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: [
      "--no-replace-objects",
      "show",
      "--no-patch",
      "--format=%T %P",
      commit,
      "--",
    ],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  const [tree, ...parents] = ran.stdout.trim().split(" ");
  const shape = {
    tree: scratchObjectIdOf(tree),
    parents: parents.map(scratchObjectIdOf),
  };
  if (shape.tree === undefined) return undefined;
  const read: GitObjectId[] = [];
  for (const parent of shape.parents) {
    if (parent === undefined) return undefined;
    read.push(parent);
  }
  return { tree: shape.tree, parents: read };
}

export async function scratchIsAncestor(
  scratch: GitScratch,
  repository: RepositoryId,
  candidate: GitObjectId,
  tip: GitObjectId,
): Promise<boolean | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: ["merge-base", "--is-ancestor", candidate, tip],
  });
  if (ran.ran === "Stopped") return undefined;
  if (ran.code === 0) return true;
  if (ran.code === 1) return false;
  return undefined;
}

export async function scratchMergeBase(
  scratch: GitScratch,
  repository: RepositoryId,
  left: GitObjectId,
  right: GitObjectId,
): Promise<GitObjectId | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: ["merge-base", left, right],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  return scratchObjectIdOf(ran.stdout.trim());
}

export async function scratchWriteBlob(
  scratch: GitScratch,
  repository: RepositoryId,
  content: Uint8Array,
): Promise<GitObjectId | undefined> {
  return scratchWrittenObjectOf(
    await scratchRun(scratch, {
      repository,
      timeoutMsMax: scratch.options.localTimeoutMsMax,
      argv: ["hash-object", "-w", "--stdin"],
      input: content,
    }),
  );
}

async function scratchWriteTreeHolds(
  scratch: GitScratch,
  repository: RepositoryId,
  indexFile: string,
  entries: readonly GitScratchEntry[],
): Promise<boolean> {
  if (entries.length === 0) return true;
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    indexFile,
    argv: [
      "ls-files",
      "--stage",
      "-z",
      "--",
      ...entries.map((entry) => `:(literal)${entry.path}`),
    ],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return false;
  const staged = new Set(ran.stdout.split("\0"));
  return entries.every((entry) =>
    staged.has(`${scratchEntryMode} ${entry.blob} 0\t${entry.path}`),
  );
}

export async function scratchWriteTree(
  scratch: GitScratch,
  repository: RepositoryId,
  base: GitObjectId,
  entries: readonly GitScratchEntry[],
): Promise<GitObjectId | undefined> {
  const directory = scratchRepositoryDirectory(scratch, repository);
  const indexFile = join(directory, `chuggy-index-${randomUUID()}`);
  const timeoutMsMax = scratch.options.localTimeoutMsMax;
  try {
    const read = await scratchRun(scratch, {
      repository,
      timeoutMsMax,
      indexFile,
      argv: ["read-tree", base],
    });
    if (read.ran === "Stopped" || read.code !== 0) return undefined;
    const added = await scratchRun(scratch, {
      repository,
      timeoutMsMax,
      indexFile,
      argv: ["update-index", "-z", "--index-info"],
      input: entries
        .map((entry) => `${scratchEntryMode} ${entry.blob}\t${entry.path}\0`)
        .join(""),
    });
    if (added.ran === "Stopped" || added.code !== 0) return undefined;
    if (
      !(await scratchWriteTreeHolds(scratch, repository, indexFile, entries))
    ) {
      return undefined;
    }
    return scratchWrittenObjectOf(
      await scratchRun(scratch, {
        repository,
        timeoutMsMax,
        indexFile,
        argv: ["write-tree"],
      }),
    );
  } finally {
    rmSync(indexFile, { force: true });
  }
}

export async function scratchCommitTree(
  scratch: GitScratch,
  repository: RepositoryId,
  tree: GitObjectId,
  parents: readonly GitObjectId[],
  message: string,
): Promise<GitObjectId | undefined> {
  const { name, email } = scratch.options.identity;
  return scratchWrittenObjectOf(
    await scratchRun(scratch, {
      repository,
      timeoutMsMax: scratch.options.localTimeoutMsMax,
      argv: [
        "-c",
        `user.name=${name}`,
        "-c",
        `user.email=${email}`,
        "commit-tree",
        tree,
        ...parents.flatMap((parent) => ["-p", parent]),
        "-m",
        message,
      ],
    }),
  );
}

export async function scratchCommitTreeFixed(
  scratch: GitScratch,
  repository: RepositoryId,
  tree: GitObjectId,
  parents: readonly GitObjectId[],
  message: string,
  identity: GitCommitIdentity & { readonly date: string },
): Promise<GitObjectId | undefined> {
  return scratchWrittenObjectOf(
    await scratchRun(scratch, {
      repository,
      timeoutMsMax: scratch.options.localTimeoutMsMax,
      environment: {
        GIT_AUTHOR_NAME: identity.name,
        GIT_AUTHOR_EMAIL: identity.email,
        GIT_AUTHOR_DATE: identity.date,
        GIT_COMMITTER_NAME: identity.name,
        GIT_COMMITTER_EMAIL: identity.email,
        GIT_COMMITTER_DATE: identity.date,
      },
      argv: [
        "commit-tree",
        tree,
        ...parents.flatMap((parent) => ["-p", parent]),
        "-m",
        message,
      ],
    }),
  );
}

export async function scratchKeepCommit(
  scratch: GitScratch,
  repository: RepositoryId,
  commit: GitObjectId,
): Promise<boolean> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: ["update-ref", `refs/chuggy/candidate/${commit}`, commit],
  });
  return ran.ran === "Exited" && ran.code === 0;
}

function scratchConflictedPaths(stdout: string): ScratchMerged {
  const fields = stdout.split("\0");
  const paths: string[] = [];
  for (const field of fields.slice(1)) {
    if (field === "") break;
    if (paths.length === conflictPathsMax) {
      return { merged: "Conflicted", paths, truncated: true };
    }
    paths.push(field);
  }
  return { merged: "Conflicted", paths, truncated: false };
}

export async function scratchDiffPaths(
  scratch: GitScratch,
  repository: RepositoryId,
  from: GitObjectId,
  to: GitObjectId,
  paths: readonly string[],
): Promise<
  { readonly paths: readonly string[]; readonly truncated: boolean } | undefined
> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: [
      "diff",
      "--name-only",
      "--no-renames",
      "-z",
      from,
      to,
      "--",
      ...paths.map((path) => `:(literal)${path}`),
    ],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  const named = ran.stdout.split("\0").filter((field) => field !== "");
  return {
    paths: named.slice(0, conflictPathsMax),
    truncated: named.length > conflictPathsMax,
  };
}

export async function scratchMergeTree(
  scratch: GitScratch,
  repository: RepositoryId,
  into: GitObjectId,
  from: GitObjectId,
): Promise<ScratchMerged> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: ["merge-tree", "--write-tree", "-z", "--name-only", into, from],
  });
  if (ran.ran === "Stopped") return { merged: "Failed" };
  if (ran.code === 1) return scratchConflictedPaths(ran.stdout);
  if (ran.code !== 0) return { merged: "Failed" };
  const tree = scratchObjectIdOf(ran.stdout.split("\0")[0]?.trim());
  return tree === undefined ? { merged: "Failed" } : { merged: "Tree", tree };
}

export function scratchPushFailed(stdout: string): ScratchPushed {
  const summary = stdout
    .split("\n")
    .find((line) => line.startsWith("!\t"))
    ?.split("\t")
    .slice(2)
    .join("\t");
  if (summary?.startsWith(scratchRefusedSummary) === true)
    return { pushed: "Refused" };
  if (summary?.startsWith(scratchDeclinedSummary) !== true)
    return { pushed: "Unknown" };
  const reason = summary.slice(scratchDeclinedSummary.length).trim();
  return {
    pushed: "Declined",
    reason: /^\((.*)\)$/su.exec(reason)?.[1] ?? reason,
  };
}

export type ScratchLease = GitObjectId | "Absent";

function scratchLeaseArgument(ref: GitRefName, lease: ScratchLease): string {
  return `--force-with-lease=${ref}:${lease === "Absent" ? "" : lease}`;
}

export async function scratchPush(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential,
  candidate: GitObjectId,
  ref: GitRefName,
  lease?: ScratchLease,
): Promise<ScratchPushed> {
  const ran = await scratchRun(scratch, {
    repository,
    credential,
    timeoutMsMax: scratch.options.promotionTimeoutMsMax,
    argv: [
      "push",
      "--porcelain",
      "--atomic",
      ...(lease === undefined ? [] : [scratchLeaseArgument(ref, lease)]),
      ...scratchRemoteArguments(repository, `${candidate}:${ref}`),
    ],
  });
  if (ran.ran === "Stopped") {
    return ran.stopped === "Timeout"
      ? { pushed: "TimedOut" }
      : { pushed: "Unknown" };
  }
  if (ran.code === 0) return { pushed: "Advanced" };
  return scratchPushFailed(ran.stdout);
}

export async function scratchPushDelete(
  scratch: GitScratch,
  repository: RepositoryId,
  credential: RepositoryCredential,
  ref: GitRefName,
  lease: GitObjectId,
): Promise<ScratchPushed> {
  const ran = await scratchRun(scratch, {
    repository,
    credential,
    timeoutMsMax: scratch.options.promotionTimeoutMsMax,
    argv: [
      "push",
      "--porcelain",
      "--atomic",
      scratchLeaseArgument(ref, lease),
      ...scratchRemoteArguments(repository, `:${ref}`),
    ],
  });
  if (ran.ran === "Stopped") {
    return ran.stopped === "Timeout"
      ? { pushed: "TimedOut" }
      : { pushed: "Unknown" };
  }
  if (ran.code === 0) return { pushed: "Advanced" };
  return scratchPushFailed(ran.stdout);
}
