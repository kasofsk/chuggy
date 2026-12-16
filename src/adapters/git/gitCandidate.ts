import { textCodePointsCount } from "../../contract/http.ts";
import { assertNever } from "../../domain/assertNever.ts";
import {
  candidateBytesMax,
  candidateFilesMax,
  type CandidateFile,
  type CandidateHeld,
  type CandidateHeldQuestion,
  type CandidateIntegrated,
  type CandidateIntegration,
  type CandidatePrepared,
  type CandidatePreparation,
  type GitObjectId,
  type GitPromotionPort,
  type GitRefName,
  gitRefNamePrefix,
  type HeadAdoption,
  type HeadAdoptionQuestion,
  type ObservedTarget,
  type PathsDiffering,
  type PathsDifferingQuestion,
  type RepositoryCredential,
  type TargetContained,
} from "../../interpreter/finalizer.ts";
import {
  scratchCommitDate,
  scratchCommitShape,
  scratchCommitTree,
  scratchCommitTreeFixed,
  scratchDiffPaths,
  scratchFetchHistory,
  scratchFetchRef,
  scratchHasCommit,
  scratchIsAncestor,
  scratchKeepCommit,
  scratchMergeBase,
  scratchMergeTree,
  scratchReadRef,
  scratchWriteBlob,
  scratchWriteTree,
  type GitScratch,
  type GitScratchEntry,
} from "./gitScratch.ts";

const candidatePathCharsMax = 1_024;

const candidatePathDepthMax = 64;

const candidateReservedDirectory = ".git";

function candidateAssertPath(path: string): void {
  const chars = textCodePointsCount(path);
  if (path.length === 0 || chars > candidatePathCharsMax) {
    throw new RangeError(
      `candidate path: ${String(chars)} characters is not a path one tree entry takes`,
    );
  }
  if (/[\0\n\t]/u.test(path)) {
    throw new RangeError(
      "candidate path: a separator the index format reads as another entry",
    );
  }
  const parts = path.split("/");
  if (parts.length > candidatePathDepthMax) {
    throw new RangeError(
      `candidate path: ${String(parts.length)} components is deeper than a candidate tree goes`,
    );
  }
  for (const part of parts) {
    if (part === "" || part === "." || part === "..") {
      throw new RangeError(
        `candidate path: ${path} does not stay inside the tree`,
      );
    }
    if (part.toLowerCase() === candidateReservedDirectory) {
      throw new RangeError(
        `candidate path: ${path} names the repository itself`,
      );
    }
  }
}

function candidateAssertFiles(files: readonly CandidateFile[]): void {
  if (files.length > candidateFilesMax) {
    throw new RangeError(
      `candidate files: ${String(files.length)} is past the most one candidate is built from`,
    );
  }
  let bytes = 0;
  const seen = new Set<string>();
  for (const file of files) {
    candidateAssertPath(file.path);
    const folded = file.path.toLowerCase();
    if (seen.has(folded)) {
      throw new RangeError(`candidate files: ${file.path} is handed twice`);
    }
    seen.add(folded);
    bytes += file.content.byteLength;
  }
  if (bytes > candidateBytesMax) {
    throw new RangeError(
      `candidate files: ${String(bytes)} bytes is past the most one candidate is built from`,
    );
  }
}

function candidatePrepareMessage(preparation: CandidatePreparation): string {
  return `chug: finalize ticket ${String(preparation.ticket)}\n\nInput bundle ${preparation.bundle}.\n`;
}

function candidateIntegrateBranch(ref: GitRefName): string {
  return ref.startsWith(gitRefNamePrefix)
    ? ref.slice(gitRefNamePrefix.length)
    : ref;
}

function candidateIntegrateMessage(integration: CandidateIntegration): string {
  const { merging } = integration;
  if (merging === undefined)
    return `chug: integrate candidate ${integration.candidate}\n\nAgainst ${integration.target.ref} at ${integration.target.commit}.\n`;
  return `${merging.title}\n\nMerges ${candidateIntegrateBranch(merging.work)} into ${candidateIntegrateBranch(integration.target.ref)}.\n`;
}

async function candidateIntegrateCommit(
  scratch: GitScratch,
  integration: CandidateIntegration,
  tree: GitObjectId,
): Promise<GitObjectId | undefined> {
  const repository = integration.repository.repository;
  const date = await scratchCommitDate(
    scratch,
    repository,
    integration.candidate,
  );
  if (date === undefined) return undefined;
  return scratchCommitTreeFixed(
    scratch,
    repository,
    tree,
    [integration.target.commit, integration.candidate],
    candidateIntegrateMessage(integration),
    { ...scratch.options.identity, date },
  );
}

async function candidatePrepareBlobs(
  scratch: GitScratch,
  preparation: CandidatePreparation,
): Promise<readonly GitScratchEntry[] | undefined> {
  const entries: GitScratchEntry[] = [];
  for (const file of preparation.files) {
    const blob = await scratchWriteBlob(
      scratch,
      preparation.repository.repository,
      file.content,
    );
    if (blob === undefined) return undefined;
    entries.push({ path: file.path, blob });
  }
  return entries;
}

function candidateBaseRef(base: ObservedTarget): GitRefName {
  return base.baseRef ?? base.ref;
}

export async function candidatePrepare(
  scratch: GitScratch,
  credential: RepositoryCredential,
  preparation: CandidatePreparation,
): Promise<CandidatePrepared> {
  candidateAssertFiles(preparation.files);
  const repository = preparation.repository.repository;
  const commit = preparation.base.commit;
  const ref = candidateBaseRef(preparation.base);
  if (!(await scratchFetchRef(scratch, repository, credential, ref))) {
    return { prepared: "Failed", evidence: "RemoteUnreachable" };
  }
  if (!(await scratchHasCommit(scratch, repository, commit))) {
    return { prepared: "Failed", evidence: "ObjectMissing" };
  }
  const entries = await candidatePrepareBlobs(scratch, preparation);
  if (entries === undefined) {
    return { prepared: "Failed", evidence: "IntegrationFailed" };
  }
  const tree = await scratchWriteTree(scratch, repository, commit, entries);
  if (tree === undefined) {
    return { prepared: "Failed", evidence: "IntegrationFailed" };
  }
  const candidate = await scratchCommitTree(
    scratch,
    repository,
    tree,
    [commit],
    candidatePrepareMessage(preparation),
  );
  if (
    candidate === undefined ||
    !(await scratchKeepCommit(scratch, repository, candidate))
  ) {
    return { prepared: "Failed", evidence: "IntegrationFailed" };
  }
  return { prepared: "Candidate", candidate };
}

async function candidateIntegrateMerge(
  scratch: GitScratch,
  integration: CandidateIntegration,
): Promise<CandidateIntegrated> {
  const repository = integration.repository.repository;
  const merged = await scratchMergeTree(
    scratch,
    repository,
    integration.target.commit,
    integration.candidate,
  );
  switch (merged.merged) {
    case "Failed":
      return { integrated: "Failed", evidence: "IntegrationFailed" };
    case "Conflicted": {
      const base = await scratchMergeBase(
        scratch,
        repository,
        integration.target.commit,
        integration.candidate,
      );
      return {
        integrated: "Conflicted",
        conflict: { paths: merged.paths, truncated: merged.truncated },
        ...(base === undefined ? {} : { base }),
      };
    }
    case "Tree": {
      const candidate = await candidateIntegrateCommit(
        scratch,
        integration,
        merged.tree,
      );
      if (
        candidate === undefined ||
        !(await scratchKeepCommit(scratch, repository, candidate))
      ) {
        return { integrated: "Failed", evidence: "IntegrationFailed" };
      }
      return { integrated: "Candidate", candidate, tree: merged.tree };
    }
    default:
      return assertNever(merged);
  }
}

async function candidateHasTarget(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: Pick<CandidateIntegration, "repository" | "target">,
): Promise<boolean> {
  const repository = question.repository.repository;
  const commit = question.target.commit;
  if (await scratchHasCommit(scratch, repository, commit)) return true;
  const ref = candidateBaseRef(question.target);
  if (!(await scratchFetchRef(scratch, repository, credential, ref))) {
    return false;
  }
  return scratchHasCommit(scratch, repository, commit);
}

export async function candidateIntegrate(
  scratch: GitScratch,
  credential: RepositoryCredential,
  integration: CandidateIntegration,
): Promise<CandidateIntegrated> {
  const repository = integration.repository.repository;
  if (!(await scratchHasCommit(scratch, repository, integration.candidate))) {
    return { integrated: "Failed", evidence: "ObjectMissing" };
  }
  if (!(await candidateHasTarget(scratch, credential, integration))) {
    return { integrated: "Failed", evidence: "ObjectMissing" };
  }
  const contains = await scratchIsAncestor(
    scratch,
    repository,
    integration.target.commit,
    integration.candidate,
  );
  if (contains === undefined) {
    return { integrated: "Failed", evidence: "IntegrationFailed" };
  }
  if (contains && integration.merging === undefined) {
    const shape = await scratchCommitShape(
      scratch,
      repository,
      integration.candidate,
    );
    return shape === undefined
      ? { integrated: "Failed", evidence: "IntegrationFailed" }
      : {
          integrated: "Candidate",
          candidate: integration.candidate,
          tree: shape.tree,
        };
  }
  switch (integration.strategy) {
    case "Merge":
      return candidateIntegrateMerge(scratch, integration);
    default:
      return assertNever(integration.strategy);
  }
}

async function candidateHeldMerged(
  scratch: GitScratch,
  question: CandidateHeldQuestion,
): Promise<CandidateHeld> {
  const repository = question.repository.repository;
  const merged = await scratchMergeTree(
    scratch,
    repository,
    question.target.commit,
    question.candidate,
  );
  switch (merged.merged) {
    case "Failed":
      return "Unread";
    case "Conflicted":
      return "Unheld";
    case "Tree": {
      const shape = await scratchCommitShape(
        scratch,
        repository,
        question.target.commit,
      );
      if (shape === undefined) return "Unread";
      return merged.tree === shape.tree ? "Held" : "Unheld";
    }
    default:
      return assertNever(merged);
  }
}

export async function candidateHeld(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: CandidateHeldQuestion,
): Promise<CandidateHeld> {
  const repository = question.repository.repository;
  if (!(await scratchHasCommit(scratch, repository, question.candidate)))
    return "Unread";
  if (!(await candidateHasTarget(scratch, credential, question)))
    return "Unread";
  const reached = await scratchIsAncestor(
    scratch,
    repository,
    question.candidate,
    question.target.commit,
  );
  if (reached === undefined) return "Unread";
  if (reached) return "Held";
  return candidateHeldMerged(scratch, question);
}

export async function candidateContains(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: CandidateHeldQuestion,
): Promise<TargetContained> {
  const repository = question.repository.repository;
  if (!(await scratchHasCommit(scratch, repository, question.candidate)))
    return "Unread";
  if (!(await candidateHasTarget(scratch, credential, question)))
    return "Unread";
  const reached = await scratchIsAncestor(
    scratch,
    repository,
    question.target.commit,
    question.candidate,
  );
  if (reached === undefined) return "Unread";
  return reached ? "Contained" : "Uncontained";
}

async function candidateAdoptableBase(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: HeadAdoptionQuestion,
): Promise<GitObjectId | undefined> {
  const repository = question.repository.repository;
  const base = await scratchReadRef(
    scratch,
    repository,
    credential,
    question.baseRef,
  );
  if (base.read !== "Value") return undefined;
  if (
    !(await scratchFetchRef(scratch, repository, credential, question.baseRef))
  )
    return undefined;
  return (await scratchHasCommit(scratch, repository, base.value))
    ? base.value
    : undefined;
}

export async function candidatePathsDiffering(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: PathsDifferingQuestion,
): Promise<PathsDiffering> {
  if (question.paths.length === 0)
    throw new RangeError("paths differing: no path was asked about");
  const repository = question.repository.repository;
  if (!(await scratchHasCommit(scratch, repository, question.candidate)))
    await scratchFetchHistory(
      scratch,
      repository,
      credential,
      question.candidate,
      scratch.options.remoteTimeoutMsMax,
    );
  if (
    !(await scratchHasCommit(scratch, repository, question.candidate)) ||
    !(await candidateHasTarget(scratch, credential, question))
  )
    return { read: "Unread" };
  const differing = await scratchDiffPaths(
    scratch,
    repository,
    question.candidate,
    question.target.commit,
    question.paths,
  );
  return differing === undefined
    ? { read: "Unread" }
    : { read: "Paths", differing };
}

export async function candidateCommitTree(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: Parameters<GitPromotionPort["readCommitTree"]>[0],
): Promise<GitObjectId | undefined> {
  const repository = question.repository.repository;
  if (!(await scratchHasCommit(scratch, repository, question.commit)))
    await scratchFetchHistory(
      scratch,
      repository,
      credential,
      question.commit,
      scratch.options.remoteTimeoutMsMax,
    );
  if (!(await scratchHasCommit(scratch, repository, question.commit)))
    return undefined;
  return (await scratchCommitShape(scratch, repository, question.commit))?.tree;
}

async function candidateAdoptableHead(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: HeadAdoptionQuestion,
): Promise<boolean> {
  const repository = question.repository.repository;
  await scratchFetchRef(scratch, repository, credential, question.headRef);
  if (await scratchHasCommit(scratch, repository, question.head)) return true;
  await scratchFetchHistory(
    scratch,
    repository,
    credential,
    question.head,
    scratch.options.remoteTimeoutMsMax,
  );
  return scratchHasCommit(scratch, repository, question.head);
}

export async function candidateAdoptable(
  scratch: GitScratch,
  credential: RepositoryCredential,
  question: HeadAdoptionQuestion,
): Promise<HeadAdoption> {
  const repository = question.repository.repository;
  const base = await candidateAdoptableBase(scratch, credential, question);
  if (base === undefined) return "Unread";
  if (!(await candidateAdoptableHead(scratch, credential, question)))
    return "Unread";
  const shape = await scratchCommitShape(scratch, repository, question.head);
  if (shape === undefined) return "Unread";
  const [first, second, ...rest] = shape.parents;
  if (first !== question.pinned || second === undefined || rest.length > 0)
    return "Unadoptable";
  const onBase = await scratchIsAncestor(scratch, repository, second, base);
  if (onBase === undefined) return "Unread";
  if (!onBase) return "Unadoptable";
  const merged = await scratchMergeTree(scratch, repository, first, second);
  switch (merged.merged) {
    case "Failed":
      return "Unread";
    case "Conflicted":
      return "Unadoptable";
    case "Tree":
      return merged.tree === shape.tree ? "Adoptable" : "Unadoptable";
    default:
      return assertNever(merged);
  }
}
