import {
  emptyChangeIdentity,
  type ChangeIdentity,
} from "../../interpreter/changeIdentity.ts";
import {
  gitObjectIdPattern,
  type GitObjectId,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import { scratchRun, type GitScratch } from "./gitScratch.ts";

function gitChangeIdentityIsObjectId(value: string): boolean {
  return new RegExp(gitObjectIdPattern(), "u").test(value);
}

async function gitChangeIdentityMergeBase(
  scratch: GitScratch,
  repository: RepositoryId,
  work: GitObjectId,
  target: GitObjectId,
): Promise<string | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    argv: ["--no-replace-objects", "merge-base", work, target],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  const base = ran.stdout.trim();
  return gitChangeIdentityIsObjectId(base) ? base : undefined;
}

async function gitChangeIdentityDiff(
  scratch: GitScratch,
  repository: RepositoryId,
  base: string,
  work: GitObjectId,
): Promise<string | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    stdoutEncoding: "latin1",
    argv: [
      "--no-replace-objects",
      "diff-tree",
      "-p",
      "--unified=0",
      "--no-renames",
      "--no-ext-diff",
      "--no-textconv",
      base,
      work,
      "--",
    ],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  return ran.stdout;
}

async function gitChangeIdentityPatchId(
  scratch: GitScratch,
  repository: RepositoryId,
  diff: string,
): Promise<ChangeIdentity | undefined> {
  const ran = await scratchRun(scratch, {
    repository,
    timeoutMsMax: scratch.options.localTimeoutMsMax,
    input: Buffer.from(diff, "latin1"),
    argv: ["patch-id", "--verbatim"],
  });
  if (ran.ran === "Stopped" || ran.code !== 0) return undefined;
  const [patchId] = ran.stdout.trim().split(" ");
  return patchId !== undefined && gitChangeIdentityIsObjectId(patchId)
    ? patchId
    : undefined;
}

export async function gitChangeIdentityRead(
  scratch: GitScratch,
  repository: RepositoryId,
  work: GitObjectId,
  target: GitObjectId,
): Promise<ChangeIdentity | undefined> {
  const base = await gitChangeIdentityMergeBase(
    scratch,
    repository,
    work,
    target,
  );
  if (base === undefined) return undefined;
  const diff = await gitChangeIdentityDiff(scratch, repository, base, work);
  if (diff === undefined) return undefined;
  if (diff === "") return emptyChangeIdentity;
  return gitChangeIdentityPatchId(scratch, repository, diff);
}
