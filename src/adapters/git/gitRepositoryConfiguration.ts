import { join } from "node:path";
import { setTimeout as gitRepositoryConfigurationPause } from "node:timers/promises";

import { textCodePointsCount } from "../../contract/http.ts";
import { assertNever } from "../../domain/assertNever.ts";
import type {
  RepositoryBinding,
  RepositoryCredential,
  RepositoryCredentialPort,
  RepositoryId,
} from "../../interpreter/finalizer.ts";
import {
  repositoryActionRoot,
  type RepositoryActionSnapshotPort,
} from "../../interpreter/repositoryAction.ts";
import {
  repositoryConfigurationIgnored,
  repositoryConfigurationIgnoredField,
  repositoryConfigurationRoot,
  type RepositoryConfigurationIgnored,
  type RepositoryConfigurationReferenced,
  type RepositoryConfigurationReferencedRead,
  type RepositoryConfigurationSnapshotPort,
  type RepositoryConfigurationSnapshotRead,
  type RepositoryDefaultBranchPort,
  type RepositoryDefaultBranchRead,
} from "../../interpreter/repositoryConfiguration.ts";
import {
  repositoryDeclarationFileCharsMax,
  repositoryDeclarationRoot,
  repositoryDeclarationsMax,
  type RepositoryDeclarationEntry,
  type RepositoryDeclarationFile,
  type RepositoryDeclarationListing,
} from "../../contract/repositoryDeclaration.ts";
import type {
  RepositoryDeclarationSnapshotRead,
  RepositoryDeclarationSnapshotRequest,
} from "../../interpreter/repositoryDeclarationSnapshot.ts";
import type {
  CredentialMintEvidence,
  RepositoryCredentialEvidence,
  RepositoryCredentialRefusal,
  RepositoryGitEvidence,
  RepositoryReadEvidence,
} from "../../interpreter/repositoryReadEvidence.ts";
import {
  scratchGitEvidence,
  scratchObserveHeadCall,
  scratchObserveHeadRead,
  scratchOpen,
  scratchRemoteArguments,
  scratchRun,
  type GitCommitIdentity,
  type GitScratch,
  type GitScratchCall,
} from "./gitScratch.ts";
import {
  gitRunSaid,
  gitTimeoutMs,
  type GitEnvironment,
  type GitRan,
} from "./gitRun.ts";

export interface GitRepositoryConfigurationOptions {
  readonly scratchDirectory: string;
  readonly identity: GitCommitIdentity;
  readonly environment: GitEnvironment;
  readonly credentials: RepositoryCredentialPort;
  readonly credentialUsername?: string;
  readonly localTimeoutSecsMax?: number;
  readonly localTimeoutMsMax?: number;
  readonly remoteTimeoutSecsMax?: number;
  readonly remoteTimeoutMsMax?: number;
  readonly remoteFailed?: (
    failed: GitRepositoryConfigurationRemoteFailed,
  ) => void;
  readonly remoteRetry?: GitRepositoryConfigurationRetry;
  readonly monotonicNowMs?: () => number;
}

export const gitRepositoryConfigurationDefaults = {
  credentialUsername: "chuggy",
  localTimeoutSecsMax: 60,
  remoteTimeoutSecsMax: 300,
  monotonicNowMs: (): number => performance.now(),
} as const;

export type GitRepositoryConfigurationRemoteCommand =
  "ls-remote" | "fetch" | "cat-file";

export interface GitRepositoryConfigurationRemoteFailed {
  readonly repository: RepositoryBinding;
  readonly git: GitRepositoryConfigurationRemoteCommand;
  readonly exited: number;
  readonly retrying: boolean;
  readonly said: string;
}

export interface GitRepositoryConfigurationRetry {
  readonly pauseMs: number;
  readonly elapsedMsMax: number;
}

export function gitRepositoryConfigurationRemoteFailedWords(
  failed: GitRepositoryConfigurationRemoteFailed,
): string {
  return `git ${failed.git} exited ${String(failed.exited)}${failed.retrying ? ", trying again" : ""}: ${failed.said}`;
}

export const gitRepositoryConfigurationReadsInFlightMax = 4;

interface GitRepositoryConfigurationTurns {
  reads: number;
  last: Promise<void>;
}

interface GitRepositoryConfigurationRetries extends GitRepositoryConfigurationRetry {
  readonly monotonicNowMs: () => number;
  elapsedMs: number;
}

interface GitRepositoryConfigurationState {
  readonly scratch: GitScratch;
  readonly credentials: RepositoryCredentialPort;
  readonly turns: Map<RepositoryId, GitRepositoryConfigurationTurns>;
  readonly remoteFailed?: (
    failed: GitRepositoryConfigurationRemoteFailed,
  ) => void;
  readonly retries?: GitRepositoryConfigurationRetries;
}

interface GitRepositoryConfigurationRemoteRead {
  readonly repository: RepositoryBinding;
  readonly git: GitRepositoryConfigurationRemoteCommand;
  readonly call: GitScratchCall;
  readonly failed?: (ran: GitRepositoryConfigurationExitedRan) => boolean;
}

type GitRepositoryConfigurationExitedRan = Extract<
  GitRan,
  { readonly ran: "Exited" }
>;

interface GitRepositoryConfigurationEntry {
  readonly mode: string;
  readonly object: string;
  readonly path: string;
}

interface GitRepositoryConfigurationTreeRead {
  readonly entries: readonly GitRepositoryConfigurationEntry[];
  readonly skipped: readonly string[];
}

type GitRepositoryConfigurationDirectoryRead =
  | Exclude<RepositoryDeclarationSnapshotRead, { readonly read: "Snapshot" }>
  | {
      readonly read: "Snapshot";
      readonly files: readonly RepositoryDeclarationFile[];
      readonly skipped: readonly string[];
    };

type GitRepositoryConfigurationAuthorization =
  | {
      readonly authorized: "Credential";
      readonly credential: RepositoryCredential;
    }
  | {
      readonly authorized: "NoCredential";
      readonly evidence: RepositoryCredentialEvidence;
    }
  | {
      readonly authorized: "Unavailable";
      readonly evidence: RepositoryCredentialEvidence;
    };

type GitRepositoryConfigurationUnavailable = Extract<
  RepositoryDeclarationSnapshotRead,
  { readonly read: "Unavailable" }
>;

interface GitRepositoryConfigurationCommit {
  readonly request: RepositoryDeclarationSnapshotRequest;
  readonly credential?: RepositoryCredential;
}

type GitRepositoryConfigurationCommitRead<Found> =
  | { readonly read: "Fetched"; readonly found: Found }
  | Exclude<RepositoryDeclarationSnapshotRead, { readonly read: "Snapshot" }>;

type GitRepositoryConfigurationBlobRead =
  | { readonly blob: "Text"; readonly text: string }
  | { readonly blob: "TooLarge" }
  | { readonly blob: "Unfetched" };

const gitRepositoryConfigurationTreeOutputBytesMax =
  (repositoryDeclarationsMax + 1) * 512;
const gitRepositoryConfigurationBlobOutputBytesMax =
  repositoryDeclarationFileCharsMax * 4 + 1;

const gitRepositoryConfigurationScratchDirectory = "configuration";

const gitRepositoryConfigurationRemoteName = "configuration-source";

const gitRepositoryConfigurationFilter = "blob:none";

const gitRepositoryConfigurationHousekeeping = [
  "-c",
  "gc.autoDetach=false",
  "-c",
  "maintenance.autoDetach=false",
] as const;

const gitRepositoryConfigurationRetriedCode = 128;

const gitRepositoryConfigurationRetryTimeoutMsMin = 1_000;

function gitRepositoryConfigurationCredentialEvidence(
  credential: RepositoryCredentialRefusal,
  evidence: CredentialMintEvidence | undefined,
): RepositoryCredentialEvidence {
  return { credential, ...evidence };
}

async function gitRepositoryConfigurationCredential(
  own: GitRepositoryConfigurationState,
  repository: RepositoryBinding,
): Promise<GitRepositoryConfigurationAuthorization> {
  const resolved = await own.credentials.credential(repository);
  switch (resolved.resolved) {
    case "Credential":
      return { authorized: "Credential", credential: resolved.credential };
    case "Denied":
      return {
        authorized: "NoCredential",
        evidence: gitRepositoryConfigurationCredentialEvidence(
          "Denied",
          resolved.evidence,
        ),
      };
    case "Unavailable":
      return {
        authorized: "Unavailable",
        evidence: gitRepositoryConfigurationCredentialEvidence(
          "Unavailable",
          resolved.evidence,
        ),
      };
    default:
      return assertNever(resolved);
  }
}

function gitRepositoryConfigurationEvidence(
  authorization: GitRepositoryConfigurationAuthorization,
  git: RepositoryGitEvidence,
): RepositoryReadEvidence {
  return authorization.authorized === "NoCredential"
    ? { ...authorization.evidence, ...git }
    : git;
}

function gitRepositoryConfigurationExited(
  ran: GitRan,
): ran is Extract<GitRan, { readonly ran: "Exited" }> {
  return ran.ran === "Exited" && ran.code === 0;
}

function gitRepositoryConfigurationRemoteFailedRan(
  read: GitRepositoryConfigurationRemoteRead,
  ran: GitRan,
): ran is GitRepositoryConfigurationExitedRan {
  if (ran.ran !== "Exited") return false;
  return read.failed === undefined ? ran.code !== 0 : read.failed(ran);
}

function gitRepositoryConfigurationRemoteTold(
  own: GitRepositoryConfigurationState,
  read: GitRepositoryConfigurationRemoteRead,
  ran: GitRepositoryConfigurationExitedRan,
  retrying: boolean,
): void {
  own.remoteFailed?.({
    repository: read.repository,
    git: read.git,
    exited: ran.code,
    retrying,
    said: gitRunSaid(
      ran.stderr,
      read.call.credential === undefined ? [] : [read.call.credential],
    ),
  });
}

function gitRepositoryConfigurationRetryTimeoutMs(
  retries: GitRepositoryConfigurationRetries,
  call: GitScratchCall,
): number | undefined {
  const leftMs = retries.elapsedMsMax - retries.elapsedMs - retries.pauseMs;
  const timeoutMsMax = Math.min(call.timeoutMsMax, leftMs);
  return timeoutMsMax >= gitRepositoryConfigurationRetryTimeoutMsMin
    ? timeoutMsMax
    : undefined;
}

async function gitRepositoryConfigurationRetried(
  own: GitRepositoryConfigurationState,
  retries: GitRepositoryConfigurationRetries,
  read: GitRepositoryConfigurationRemoteRead,
  timeoutMsMax: number,
): Promise<GitRan> {
  const startedMs = retries.monotonicNowMs();
  try {
    await gitRepositoryConfigurationPause(retries.pauseMs);
    const ran = await scratchRun(own.scratch, { ...read.call, timeoutMsMax });
    if (gitRepositoryConfigurationRemoteFailedRan(read, ran))
      gitRepositoryConfigurationRemoteTold(own, read, ran, false);
    return ran;
  } finally {
    retries.elapsedMs += retries.monotonicNowMs() - startedMs;
  }
}

async function gitRepositoryConfigurationRemote(
  own: GitRepositoryConfigurationState,
  read: GitRepositoryConfigurationRemoteRead,
): Promise<GitRan> {
  const ran = await scratchRun(own.scratch, read.call);
  if (!gitRepositoryConfigurationRemoteFailedRan(read, ran)) return ran;
  const retries = own.retries;
  const timeoutMsMax =
    retries !== undefined && ran.code === gitRepositoryConfigurationRetriedCode
      ? gitRepositoryConfigurationRetryTimeoutMs(retries, read.call)
      : undefined;
  gitRepositoryConfigurationRemoteTold(
    own,
    read,
    ran,
    timeoutMsMax !== undefined,
  );
  return retries === undefined || timeoutMsMax === undefined
    ? ran
    : gitRepositoryConfigurationRetried(own, retries, read, timeoutMsMax);
}

function gitRepositoryConfigurationFetchArguments(
  repository: RepositoryId,
): readonly string[] {
  const remote = `remote.${gitRepositoryConfigurationRemoteName}`;
  return [
    ...gitRepositoryConfigurationHousekeeping,
    "-c",
    `${remote}.url=${repository}`,
    "-c",
    `${remote}.promisor=true`,
    "-c",
    `${remote}.partialclonefilter=${gitRepositoryConfigurationFilter}`,
  ];
}

function gitRepositoryConfigurationCredentialUnavailable(
  authorization: Extract<
    GitRepositoryConfigurationAuthorization,
    { readonly authorized: "Unavailable" }
  >,
): GitRepositoryConfigurationUnavailable {
  return {
    read: "Unavailable",
    unavailable: "Credential",
    evidence: authorization.evidence,
  };
}

async function gitRepositoryConfigurationProbe(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
): Promise<"Answered" | GitRepositoryConfigurationUnavailable> {
  const authorization = await gitRepositoryConfigurationCredential(
    own,
    request.repository,
  );
  if (authorization.authorized === "Unavailable")
    return gitRepositoryConfigurationCredentialUnavailable(authorization);
  const repository = request.repository.repository;
  const probe = await gitRepositoryConfigurationRemote(own, {
    repository: request.repository,
    git: "ls-remote",
    call: {
      repository,
      ...(authorization.authorized === "Credential"
        ? { credential: authorization.credential }
        : {}),
      timeoutMsMax: own.scratch.options.remoteTimeoutMsMax,
      argv: ["ls-remote", ...scratchRemoteArguments(repository)],
    },
  });
  if (gitRepositoryConfigurationExited(probe)) return "Answered";
  return {
    read: "Unavailable",
    unavailable: "Repository",
    evidence: gitRepositoryConfigurationEvidence(
      authorization,
      scratchGitEvidence("ls-remote", probe),
    ),
  };
}

async function gitRepositoryConfigurationFetch(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
  credential: RepositoryCredential | undefined,
): Promise<boolean> {
  const repository = request.repository.repository;
  const fetched = await gitRepositoryConfigurationRemote(own, {
    repository: request.repository,
    git: "fetch",
    call: {
      repository,
      ...(credential === undefined ? {} : { credential }),
      timeoutMsMax: own.scratch.options.remoteTimeoutMsMax,
      argv: [
        ...gitRepositoryConfigurationFetchArguments(repository),
        "fetch",
        "--quiet",
        "--no-tags",
        "--depth=1",
        `--filter=${gitRepositoryConfigurationFilter}`,
        gitRepositoryConfigurationRemoteName,
        `+${request.commit}:refs/chuggy/configuration/${request.commit}`,
      ],
    },
  });
  return gitRepositoryConfigurationExited(fetched);
}

function gitRepositoryConfigurationEntries(
  stdout: string,
): GitRepositoryConfigurationTreeRead | undefined {
  const entries: GitRepositoryConfigurationEntry[] = [];
  const skipped: string[] = [];
  for (const row of stdout.split("\0")) {
    if (row === "") continue;
    const matched = /^(\d{6}) blob ([0-9a-f]+)\t([^\0]+)$/u.exec(row);
    if (matched === null) return undefined;
    const [, mode, object, path] = matched;
    if (mode === undefined || object === undefined || path === undefined)
      return undefined;
    if (!path.endsWith(".json")) {
      skipped.push(path);
      continue;
    }
    entries.push({ mode, object, path });
    if (entries.length > repositoryDeclarationsMax) return undefined;
  }
  return { entries, skipped };
}

async function gitRepositoryConfigurationTree(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
  root: string,
): Promise<GitRepositoryConfigurationTreeRead | "Refused"> {
  const ran = await scratchRun(own.scratch, {
    repository: request.repository.repository,
    timeoutMsMax: own.scratch.options.localTimeoutMsMax,
    argv: ["ls-tree", "-r", "-z", request.commit, "--", root],
    outputBytesMax: gitRepositoryConfigurationTreeOutputBytesMax,
  });
  if (!gitRepositoryConfigurationExited(ran)) return "Refused";
  return gitRepositoryConfigurationEntries(ran.stdout) ?? "Refused";
}

async function gitRepositoryConfigurationBlob(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
  object: string,
): Promise<GitRepositoryConfigurationBlobRead> {
  const repository = commit.request.repository.repository;
  const ran = await gitRepositoryConfigurationRemote(own, {
    repository: commit.request.repository,
    git: "cat-file",
    call: {
      repository,
      ...(commit.credential === undefined
        ? {}
        : { credential: commit.credential }),
      timeoutMsMax: own.scratch.options.localTimeoutMsMax,
      argv: [
        ...gitRepositoryConfigurationFetchArguments(repository),
        "cat-file",
        "blob",
        object,
      ],
      outputBytesMax: gitRepositoryConfigurationBlobOutputBytesMax,
    },
  });
  if (ran.ran === "Stopped" && ran.stopped === "OutputCeiling")
    return { blob: "TooLarge" };
  if (!gitRepositoryConfigurationExited(ran)) return { blob: "Unfetched" };
  return textCodePointsCount(ran.stdout) > repositoryDeclarationFileCharsMax
    ? { blob: "TooLarge" }
    : { blob: "Text", text: ran.stdout };
}

async function gitRepositoryConfigurationFile(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
  entry: GitRepositoryConfigurationEntry,
): Promise<RepositoryDeclarationFile | "Refused" | "Unfetched"> {
  if (
    entry.mode !== "100644" &&
    entry.mode !== "100755" &&
    entry.mode !== "120000"
  )
    return "Refused";
  const read = await gitRepositoryConfigurationBlob(own, commit, entry.object);
  switch (read.blob) {
    case "Text":
      return {
        path: entry.path,
        kind: entry.mode === "120000" ? "Symlink" : "File",
        content: read.text,
      };
    case "TooLarge":
      return "Refused";
    case "Unfetched":
      return "Unfetched";
    default:
      return assertNever(read);
  }
}

async function gitRepositoryConfigurationFiles(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
  entries: readonly GitRepositoryConfigurationEntry[],
): Promise<readonly RepositoryDeclarationFile[] | "Refused" | "Unfetched"> {
  const files: RepositoryDeclarationFile[] = [];
  for (const entry of entries) {
    const file = await gitRepositoryConfigurationFile(own, commit, entry);
    if (file === "Refused" || file === "Unfetched") return file;
    files.push(file);
  }
  return files;
}

function gitRepositoryConfigurationBegun(
  own: GitRepositoryConfigurationState,
  repository: RepositoryId,
): GitRepositoryConfigurationTurns | undefined {
  const turns = own.turns.get(repository) ?? {
    reads: 0,
    last: Promise.resolve(),
  };
  if (turns.reads >= gitRepositoryConfigurationReadsInFlightMax)
    return undefined;
  turns.reads += 1;
  own.turns.set(repository, turns);
  return turns;
}

function gitRepositoryConfigurationEnded(
  own: GitRepositoryConfigurationState,
  repository: RepositoryId,
  turns: GitRepositoryConfigurationTurns,
): void {
  turns.reads -= 1;
  if (turns.reads === 0) own.turns.delete(repository);
}

function gitRepositoryConfigurationInTurn<Found>(
  turns: GitRepositoryConfigurationTurns,
  reads: () => Promise<Found>,
): Promise<Found> {
  const read = turns.last.then(reads);
  turns.last = read.then(
    () => undefined,
    () => undefined,
  );
  return read;
}

async function gitRepositoryConfigurationFetchedInTurn<Found>(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
  reads: (commit: GitRepositoryConfigurationCommit) => Promise<Found>,
): Promise<GitRepositoryConfigurationCommitRead<Found>> {
  const authorization = await gitRepositoryConfigurationCredential(
    own,
    request.repository,
  );
  if (authorization.authorized === "Unavailable")
    return gitRepositoryConfigurationCredentialUnavailable(authorization);
  const credential =
    authorization.authorized === "Credential"
      ? authorization.credential
      : undefined;
  if (!(await gitRepositoryConfigurationFetch(own, request, credential)))
    return { read: "Absent" };
  return {
    read: "Fetched",
    found: await reads({
      request,
      ...(credential === undefined ? {} : { credential }),
    }),
  };
}

async function gitRepositoryConfigurationFetched<Found>(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
  reads: (commit: GitRepositoryConfigurationCommit) => Promise<Found>,
): Promise<GitRepositoryConfigurationCommitRead<Found>> {
  const repository = request.repository.repository;
  const turns = gitRepositoryConfigurationBegun(own, repository);
  if (turns === undefined) return { read: "Absent" };
  try {
    const probed = await gitRepositoryConfigurationProbe(own, request);
    if (probed !== "Answered") return probed;
    return await gitRepositoryConfigurationInTurn(turns, () =>
      gitRepositoryConfigurationFetchedInTurn(own, request, reads),
    );
  } finally {
    gitRepositoryConfigurationEnded(own, repository, turns);
  }
}

async function gitRepositoryConfigurationDirectory(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
  root: string,
): Promise<GitRepositoryConfigurationDirectoryRead> {
  const tree = await gitRepositoryConfigurationTree(own, commit.request, root);
  if (tree === "Refused") return { read: "Refused" };
  const files = await gitRepositoryConfigurationFiles(
    own,
    commit,
    tree.entries,
  );
  if (files === "Refused") return { read: "Refused" };
  if (files === "Unfetched") return { read: "Absent" };
  return { read: "Snapshot", files, skipped: tree.skipped };
}

function gitRepositoryConfigurationListingEntries(
  stdout: string,
): readonly RepositoryDeclarationEntry[] | undefined {
  const entries: RepositoryDeclarationEntry[] = [];
  for (const row of stdout.split("\0")) {
    if (row === "") continue;
    const matched = /^\d{6} (blob|tree|commit) [0-9a-f]+\t([^\0]+)$/u.exec(row);
    if (matched === null) return undefined;
    const [, type, path] = matched;
    if (type === undefined || path === undefined) return undefined;
    entries.push({ path, directory: type === "tree" });
  }
  return entries;
}

async function gitRepositoryConfigurationListing(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
): Promise<RepositoryDeclarationListing> {
  const ran = await scratchRun(own.scratch, {
    repository: request.repository.repository,
    timeoutMsMax: own.scratch.options.localTimeoutMsMax,
    argv: ["ls-tree", "-z", request.commit, "--", repositoryDeclarationRoot],
    outputBytesMax: gitRepositoryConfigurationTreeOutputBytesMax,
  });
  if (ran.ran === "Stopped" && ran.stopped === "OutputCeiling")
    return { listed: "Overflowed" };
  if (!gitRepositoryConfigurationExited(ran)) return { listed: "Unlisted" };
  const entries = gitRepositoryConfigurationListingEntries(ran.stdout);
  return entries === undefined
    ? { listed: "Unlisted" }
    : { listed: "Entries", entries };
}

async function gitRepositoryConfigurationReferencedEntry(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
  path: string,
): Promise<GitRepositoryConfigurationEntry | "Absent" | "Refused"> {
  const ran = await scratchRun(own.scratch, {
    repository: request.repository.repository,
    timeoutMsMax: own.scratch.options.localTimeoutMsMax,
    argv: ["ls-tree", "-z", request.commit, "--", path],
    outputBytesMax: gitRepositoryConfigurationTreeOutputBytesMax,
  });
  if (ran.ran === "Stopped" && ran.stopped === "OutputCeiling") return "Absent";
  if (!gitRepositoryConfigurationExited(ran)) return "Refused";
  for (const row of ran.stdout.split("\0")) {
    const matched =
      /^(\d{6}) (?:blob|tree|commit) ([0-9a-f]+)\t([^\0]+)$/u.exec(row);
    const [, mode, object, listed] = matched ?? [];
    if (mode !== undefined && object !== undefined && listed === path)
      return { mode, object, path };
  }
  return "Absent";
}

async function gitRepositoryConfigurationReferencedFile(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
  path: string,
): Promise<RepositoryConfigurationReferenced | "Refused" | "Unfetched"> {
  const entry = await gitRepositoryConfigurationReferencedEntry(
    own,
    commit.request,
    path,
  );
  if (entry === "Refused") return "Refused";
  if (entry === "Absent") return { path, found: "Absent" };
  if (entry.mode === "120000") return { path, found: "Symlink" };
  if (entry.mode !== "100644" && entry.mode !== "100755")
    return { path, found: "Absent" };
  const read = await gitRepositoryConfigurationBlob(own, commit, entry.object);
  switch (read.blob) {
    case "Text":
      return { path, found: "File", content: read.text };
    case "TooLarge":
      return { path, found: "TooLarge" };
    case "Unfetched":
      return "Unfetched";
    default:
      return assertNever(read);
  }
}

async function gitRepositoryConfigurationReferencedFiles(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
  paths: readonly string[],
): Promise<RepositoryConfigurationReferencedRead> {
  const files: RepositoryConfigurationReferenced[] = [];
  for (const path of paths) {
    const file = await gitRepositoryConfigurationReferencedFile(
      own,
      commit,
      path,
    );
    if (file === "Refused") return { read: "Refused", refused: "Snapshot" };
    if (file === "Unfetched") return { read: "Absent", absent: "Commit" };
    files.push(file);
  }
  return { read: "Referenced", files };
}

async function gitRepositoryConfigurationReferenced(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
  paths: readonly string[],
): Promise<RepositoryConfigurationReferencedRead> {
  const read = await gitRepositoryConfigurationFetched(own, request, (commit) =>
    gitRepositoryConfigurationReferencedFiles(own, commit, paths),
  );
  switch (read.read) {
    case "Fetched":
      return read.found;
    case "Absent":
      return { read: "Absent", absent: "Commit" };
    case "Unavailable":
      return read;
    case "Refused":
      return { read: "Refused", refused: "Snapshot" };
    default:
      return assertNever(read);
  }
}

function gitRepositoryConfigurationSnapshot(
  read: GitRepositoryConfigurationDirectoryRead,
  ignored?: RepositoryConfigurationIgnored,
): RepositoryConfigurationSnapshotRead {
  switch (read.read) {
    case "Snapshot":
      return read.files.length === 0
        ? {
            read: "Absent",
            absent: "ConfigurationDirectory",
            ...repositoryConfigurationIgnoredField(ignored),
          }
        : { read: "Snapshot", files: read.files };
    case "Absent":
      return { read: "Absent", absent: "Commit" };
    case "Unavailable":
      return read;
    case "Refused":
      return { read: "Refused", refused: "Snapshot" };
    default:
      return assertNever(read);
  }
}

async function gitRepositoryConfigurationDeclaredFiles(
  own: GitRepositoryConfigurationState,
  commit: GitRepositoryConfigurationCommit,
): Promise<RepositoryConfigurationSnapshotRead> {
  const read = await gitRepositoryConfigurationDirectory(
    own,
    commit,
    repositoryConfigurationRoot,
  );
  if (read.read !== "Snapshot" || read.files.length > 0)
    return gitRepositoryConfigurationSnapshot(read);
  const ignored = repositoryConfigurationIgnored({
    listing: await gitRepositoryConfigurationListing(own, commit.request),
    skipped: read.skipped,
  });
  return gitRepositoryConfigurationSnapshot(read, ignored);
}

async function gitRepositoryConfigurationDeclared(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
): Promise<RepositoryConfigurationSnapshotRead> {
  const read = await gitRepositoryConfigurationFetched(own, request, (commit) =>
    gitRepositoryConfigurationDeclaredFiles(own, commit),
  );
  return read.read === "Fetched"
    ? read.found
    : gitRepositoryConfigurationSnapshot(read);
}

async function gitRepositoryConfigurationActions(
  own: GitRepositoryConfigurationState,
  request: RepositoryDeclarationSnapshotRequest,
): Promise<RepositoryDeclarationSnapshotRead> {
  const read = await gitRepositoryConfigurationFetched(own, request, (commit) =>
    gitRepositoryConfigurationDirectory(own, commit, repositoryActionRoot),
  );
  const directory = read.read === "Fetched" ? read.found : read;
  return directory.read === "Snapshot"
    ? { read: "Snapshot", files: directory.files }
    : directory;
}

async function gitRepositoryDefaultBranch(
  own: GitRepositoryConfigurationState,
  repository: RepositoryBinding,
): Promise<RepositoryDefaultBranchRead> {
  const authorization = await gitRepositoryConfigurationCredential(
    own,
    repository,
  );
  if (authorization.authorized === "Unavailable")
    return { read: "Unavailable", evidence: authorization.evidence };
  const observed = scratchObserveHeadRead(
    await gitRepositoryConfigurationRemote(own, {
      repository,
      git: "ls-remote",
      call: scratchObserveHeadCall(
        own.scratch,
        repository.repository,
        authorization.authorized === "Credential"
          ? authorization.credential
          : undefined,
      ),
      failed: (ran) => scratchObserveHeadRead(ran).read === "Unreachable",
    }),
  );
  switch (observed.read) {
    case "Value":
      return {
        read: "Branch",
        branch: observed.value.ref,
        commit: observed.value.commit,
      };
    case "Absent":
      return { read: "Absent" };
    case "Unreachable":
      return observed.evidence === undefined
        ? { read: "Unavailable" }
        : {
            read: "Unavailable",
            evidence: gitRepositoryConfigurationEvidence(
              authorization,
              observed.evidence,
            ),
          };
    default:
      return assertNever(observed);
  }
}

function gitRepositoryConfigurationRetriesOf(
  options: GitRepositoryConfigurationOptions,
): { readonly retries?: GitRepositoryConfigurationRetries } {
  const retry = options.remoteRetry;
  if (retry === undefined) return {};
  for (const ms of [retry.pauseMs, retry.elapsedMsMax])
    if (!Number.isSafeInteger(ms) || ms < 0)
      throw new RangeError(
        "git repository configuration: a retry bound is not a count of milliseconds",
      );
  return {
    retries: {
      pauseMs: retry.pauseMs,
      elapsedMsMax: retry.elapsedMsMax,
      monotonicNowMs:
        options.monotonicNowMs ??
        gitRepositoryConfigurationDefaults.monotonicNowMs,
      elapsedMs: 0,
    },
  };
}

export function gitRepositoryConfiguration(
  options: GitRepositoryConfigurationOptions,
): RepositoryConfigurationSnapshotPort &
  RepositoryActionSnapshotPort &
  RepositoryDefaultBranchPort {
  const remoteTimeoutMsMax = gitTimeoutMs(
    options.remoteTimeoutSecsMax,
    options.remoteTimeoutMsMax,
    gitRepositoryConfigurationDefaults.remoteTimeoutSecsMax,
  );
  const own: GitRepositoryConfigurationState = {
    scratch: scratchOpen({
      directory: join(
        options.scratchDirectory,
        gitRepositoryConfigurationScratchDirectory,
      ),
      identity: options.identity,
      environment: options.environment,
      credentialUsername:
        options.credentialUsername ??
        gitRepositoryConfigurationDefaults.credentialUsername,
      localTimeoutMsMax: gitTimeoutMs(
        options.localTimeoutSecsMax,
        options.localTimeoutMsMax,
        gitRepositoryConfigurationDefaults.localTimeoutSecsMax,
      ),
      remoteTimeoutMsMax,
      promotionTimeoutMsMax: remoteTimeoutMsMax,
    }),
    credentials: options.credentials,
    turns: new Map(),
    ...(options.remoteFailed === undefined
      ? {}
      : { remoteFailed: options.remoteFailed }),
    ...gitRepositoryConfigurationRetriesOf(options),
  };
  return {
    snapshot: (request) => gitRepositoryConfigurationDeclared(own, request),
    referenced: (request, paths) =>
      gitRepositoryConfigurationReferenced(own, request, paths),
    actionSnapshot: (request) =>
      gitRepositoryConfigurationActions(own, request),
    defaultBranch: (repository) => gitRepositoryDefaultBranch(own, repository),
  };
}
