/**
 * The git adapter against real bare repositories: the target read from the
 * remote, the candidate built out of artifact bytes with nothing checked out,
 * the integration that merges and the one that conflicts, the conditional ref
 * update and what the ref proves afterwards.
 *
 * A FILESYSTEM PATH IS A REMOTE GIT ACCEPTS, so every case here runs against a
 * bare repository on disk and the suite needs no network and no server. What is
 * asserted is git's own behaviour rather than a description of it: the symref
 * read, the overlay tree, the conflict exit, the refused non-fast-forward and
 * the ancestor check.
 *
 * THE NEGATIVE SPACE IS HALF THE POINT. A stale candidate must not clobber a
 * moved branch, a repeated integration must not write a second identity for one
 * piece of work, a path carrying an index separator must not become two
 * entries, a path the index format would unquote must not land under another
 * name, a read of one ref must not answer with another ref's commit, and a push
 * that stopped without saying anything must not read as a refusal.
 */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

import {
  gitPromotion,
  gitPromotionDefaults,
  type GitPromotionOptions,
} from "../../src/adapters/git/gitPromotion.ts";
import {
  gitCredentialArguments,
  gitCredentialSecretVariable,
  gitRun,
  gitRunEnvironment,
  gitRunSetup,
  gitVersionAdmits,
} from "../../src/adapters/git/gitRun.ts";
import {
  scratchDigestOf,
  scratchPushFailed,
  scratchRemoteArguments,
} from "../../src/adapters/git/gitScratch.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import {
  asCommitPermitId,
  asGitObjectId,
  asGitRefName,
  asInputBundleId,
  asRepositoryCredential,
  asRepositoryId,
  type CandidateFile,
  type CandidateIntegration,
  type CredentialResolved,
  type GitObjectId,
  type GitPromotionPort,
  type HeadAdoption,
  type ObservedTarget,
  type RepositoryBinding,
  type RepositoryCredentialPort,
} from "../../src/interpreter/finalizer.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  gitDeclineByProcReceive,
  gitDeclineWorkflowsReason,
} from "./gitDeclineFixtures.ts";

/** The secret the fixture's credential port hands out, which must never reach an argument. */
const fixtureSecret = "fixture-secret-a1b2c3";

/** One fixture: a bare origin, the clone this suite commits through, and the scratch the adapter opens. */
interface Fixture {
  readonly directory: string;
  readonly remote: string;
  readonly seed: string;
}

function fixtureGit(directory: string, ...args: string[]): string {
  return execFileSync("git", ["-C", directory, ...args], {
    encoding: "utf8",
  }).trim();
}

/** Commits one file in the seed and pushes the branch, which is how this suite moves the remote. */
function fixtureCommit(
  fixture: Fixture,
  path: string,
  content: string,
  message: string,
): string {
  writeFileSync(join(fixture.seed, path), content);
  fixtureGit(fixture.seed, "add", "-A");
  fixtureGit(
    fixture.seed,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    message,
  );
  fixtureGit(fixture.seed, "push", "-q", fixture.remote, "main:main");
  return fixtureGit(fixture.seed, "rev-parse", "HEAD");
}

function fixtureOpen(t: TestContext): Fixture {
  const directory = mkdtempSync(join(tmpdir(), "chuggy-git-"));
  t.after(() => {
    rmSync(directory, { recursive: true, force: true });
  });
  const remote = join(directory, "origin.git");
  const seed = join(directory, "seed");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["init", "-q", "-b", "main", seed]);
  fixtureGit(seed, "config", "user.name", "fixture");
  fixtureGit(seed, "config", "user.email", "fixture@example.test");
  const fixture = { directory, remote, seed };
  fixtureCommit(fixture, "base.txt", "base\n", "base");
  fixtureCommit(fixture, "keep.txt", "keep\n", "keep");
  return fixture;
}

/** The credential port the adapter is composed with, answering one resolution for every repository. */
function fixtureCredentials(
  resolved: CredentialResolved,
): RepositoryCredentialPort {
  return { credential: () => Promise.resolve(resolved) };
}

const fixtureCredential = asRepositoryCredential(fixtureSecret);

const fixtureGranted: CredentialResolved = {
  resolved: "Credential",
  credential: fixtureCredential,
};

function fixturePort(
  fixture: Fixture,
  resolved: CredentialResolved = fixtureGranted,
  scratch = "scratch",
): GitPromotionPort {
  return gitPromotion({
    scratchDirectory: join(fixture.directory, scratch),
    identity: { name: "chug", email: "chug@example.test" },
    environment: process.env,
    credentials: fixtureCredentials(resolved),
  });
}

/** Where the adapter's own bare repository for one remote is, so a suite can read what it wrote. */
function fixtureScratch(fixture: Fixture, scratch = "scratch"): string {
  return join(fixture.directory, scratch, scratchDigestOf(fixture.remote));
}

function fixtureBinding(remote: string): RepositoryBinding {
  return {
    partition: {
      tenant: asTenantId("tenant"),
      project: asProjectId("project"),
    },
    repository: asRepositoryId(remote),
    recoveryEpoch: asRecoveryEpoch("epoch-1"),
  };
}

function fixtureFiles(
  entries: readonly (readonly [string, string])[],
): readonly CandidateFile[] {
  return entries.map(([path, content]) => ({
    path,
    content: Buffer.from(content, "utf8"),
  }));
}

async function fixtureTarget(
  port: GitPromotionPort,
  binding: RepositoryBinding,
): Promise<ObservedTarget> {
  const observed = await port.observeTarget(binding);
  if (observed.observed !== "Target") {
    assert.fail(`the remote named no target: ${observed.evidence}`);
  }
  return observed.target;
}

async function fixturePrepare(
  port: GitPromotionPort,
  binding: RepositoryBinding,
  target: ObservedTarget,
  entries: readonly (readonly [string, string])[],
): Promise<GitObjectId> {
  const prepared = await port.prepareCandidate({
    repository: binding,
    ticket: asTicketId(1),
    bundle: asInputBundleId("bundle-1"),
    base: target,
    files: fixtureFiles(entries),
  });
  if (prepared.prepared !== "Candidate") {
    assert.fail(`the candidate was not built: ${prepared.evidence}`);
  }
  return prepared.candidate;
}

test("the remote's own default branch and tip are what a target is", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const target = await fixtureTarget(fixturePort(fixture), binding);
  assert.equal(target.ref, "refs/heads/main");
  assert.equal(target.commit, fixtureGit(fixture.seed, "rev-parse", "HEAD"));
});

test("a configured target ref is observed instead of the remote default", async (t) => {
  const fixture = fixtureOpen(t);
  fixtureGit(
    fixture.seed,
    "push",
    "-q",
    fixture.remote,
    "HEAD:refs/heads/release-candidate",
  );
  const binding = {
    ...fixtureBinding(fixture.remote),
    targetRef: asGitRefName("refs/heads/release-candidate"),
  };
  const target = await fixtureTarget(fixturePort(fixture), binding);
  assert.equal(target.ref, binding.targetRef);
  assert.equal(target.commit, fixtureGit(fixture.seed, "rev-parse", "HEAD"));
});

test("a remote nobody can reach is unreadable, and one naming no branch is too", async (t) => {
  const fixture = fixtureOpen(t);
  const port = fixturePort(fixture);
  const absent = await port.observeTarget(
    fixtureBinding(join(fixture.directory, "missing.git")),
  );
  assert.deepEqual(absent, {
    observed: "Unreadable",
    evidence: "RemoteUnreachable",
  });
  const empty = join(fixture.directory, "empty.git");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", empty]);
  assert.deepEqual(await port.observeTarget(fixtureBinding(empty)), {
    observed: "Unreadable",
    evidence: "RefUnreadable",
  });
});

test("a denial and an outage stay apart all the way into the evidence", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const denied = await fixturePort(fixture, {
    resolved: "Denied",
  }).observeTarget(binding);
  assert.deepEqual(denied, {
    observed: "Unreadable",
    evidence: "RemoteDenied",
  });
  const unavailable = await fixturePort(fixture, {
    resolved: "Unavailable",
  }).observeTarget(binding);
  assert.deepEqual(unavailable, {
    observed: "Unreadable",
    evidence: "RemoteUnreachable",
  });
});

test("each remote act resolves its own credential, so one withdrawn between acts is denied to the next", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const answers: CredentialResolved[] = [
    fixtureGranted,
    { resolved: "Denied" },
  ];
  let resolutions = 0;
  const port = gitPromotion({
    scratchDirectory: join(fixture.directory, "scratch"),
    identity: { name: "chug", email: "chug@example.test" },
    environment: process.env,
    credentials: {
      credential: () => {
        const answer = answers[resolutions] ?? { resolved: "Unavailable" };
        resolutions += 1;
        return Promise.resolve(answer);
      },
    },
  });
  assert.equal((await port.observeTarget(binding)).observed, "Target");
  assert.deepEqual(await port.observeTarget(binding), {
    observed: "Unreadable",
    evidence: "RemoteDenied",
  });
});

test("a candidate is the observed target with the artifacts standing in it", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["base.txt", "changed\n"],
    ["lib/new.txt", "new\n"],
  ]);
  const scratch = fixtureScratch(fixture);
  assert.deepEqual(
    fixtureGit(scratch, "ls-tree", "-r", "--name-only", candidate).split("\n"),
    ["base.txt", "keep.txt", "lib/new.txt"],
  );
  assert.equal(
    fixtureGit(scratch, "cat-file", "blob", `${candidate}:base.txt`),
    "changed",
  );
  assert.equal(
    fixtureGit(scratch, "rev-parse", `${candidate}^`),
    target.commit,
  );
});

test("the same artifacts over the same target write the same tree", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const entries = [
    ["a/one.txt", "one\n"],
    ["b/two.txt", "two\n"],
  ] as const;
  const first = await fixturePrepare(port, binding, target, entries);
  const second = await fixturePrepare(
    port,
    binding,
    target,
    [...entries].reverse(),
  );
  const scratch = fixtureScratch(fixture);
  assert.equal(
    fixtureGit(scratch, "rev-parse", `${first}^{tree}`),
    fixtureGit(scratch, "rev-parse", `${second}^{tree}`),
  );
});

test("a path no tree entry takes is refused before any object is written", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const refused = [
    [["one.txt\n100644 x\tinjected.txt", "injected\n"]],
    [["one\ttwo.txt", "tabbed\n"]],
    [["../escape.txt", "escaped\n"]],
    [["/absolute.txt", "absolute\n"]],
    [[".git/config", "hijacked\n"]],
    [["sub/.git/config", "hijacked\n"]],
    [["sub/.GIT/config", "hijacked\n"]],
    [["", "empty\n"]],
    [
      ["same.txt", "one\n"],
      ["same.txt", "two\n"],
    ],
    [
      ["Same.txt", "one\n"],
      ["same.txt", "two\n"],
    ],
  ] as const;
  for (const entries of refused) {
    await assert.rejects(
      () => fixturePrepare(port, binding, target, entries),
      RangeError,
      `${entries[0][0]} was not refused`,
    );
  }
});

test("a path that spells another one in the index format's quoting stands at its own name", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const quoted = '"\\056github\\057ci.yml"';
  const candidate = await fixturePrepare(port, binding, target, [
    [quoted, "quoted\n"],
  ]);
  const names = fixtureGit(
    fixtureScratch(fixture),
    "ls-tree",
    "-r",
    "-z",
    "--name-only",
    candidate,
  ).split("\0");
  assert.equal(names.includes(quoted), true);
  assert.equal(names.includes(".github/ci.yml"), false);
});

test("a path git will not take is a failed preparation and never a candidate missing it", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const prepared = await port.prepareCandidate({
    repository: binding,
    ticket: asTicketId(1),
    bundle: asInputBundleId("bundle-1"),
    base: target,
    files: fixtureFiles([
      ["handed.txt", "handed\n"],
      [".git.", "hijacked\n"],
    ]),
  });
  assert.deepEqual(prepared, {
    prepared: "Failed",
    evidence: "IntegrationFailed",
  });
});

test("an observed commit the remote no longer holds cannot be built on", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  fixtureGit(fixture.seed, "checkout", "-q", "--orphan", "fresh");
  writeFileSync(join(fixture.seed, "only.txt"), "only\n");
  fixtureGit(fixture.seed, "add", "-A");
  fixtureGit(
    fixture.seed,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    "fresh",
  );
  fixtureGit(
    fixture.seed,
    "push",
    "-q",
    "--force",
    fixture.remote,
    "fresh:main",
  );
  const prepared = await port.prepareCandidate({
    repository: binding,
    ticket: asTicketId(1),
    bundle: asInputBundleId("bundle-1"),
    base: target,
    files: fixtureFiles([["new.txt", "new\n"]]),
  });
  assert.deepEqual(prepared, { prepared: "Failed", evidence: "ObjectMissing" });
});

test("a worker source is accepted only at the commit its remote ref names", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const base = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  writeFileSync(join(fixture.seed, "worker.txt"), "worker\n");
  fixtureGit(fixture.seed, "add", "worker.txt");
  fixtureGit(
    fixture.seed,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    "worker",
  );
  const commit = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  const ref = "refs/heads/chuggy/tickets/1/attempts/" + "a".repeat(64);
  fixtureGit(fixture.seed, "push", "-q", fixture.remote, `HEAD:${ref}`);
  const port = fixturePort(fixture);

  assert.deepEqual(
    await port.prepareSource({
      repository: binding,
      ref: asGitRefName(ref),
      commit: asGitObjectId(commit),
      base: asGitObjectId(base),
    }),
    { prepared: "Candidate", candidate: commit },
  );
  assert.deepEqual(
    await port.prepareSource({
      repository: binding,
      ref: asGitRefName(ref),
      commit: asGitObjectId(base),
      base: asGitObjectId(base),
    }),
    { prepared: "Failed", evidence: "ObjectMissing" },
  );
});

/** Commits one file on whatever the seed has checked out, pushing nothing, and answers the commit. */
function fixtureSeedCommit(fixture: Fixture, path: string): string {
  writeFileSync(join(fixture.seed, path), `${path}\n`);
  fixtureGit(fixture.seed, "add", "-A");
  fixtureGit(fixture.seed, "-c", "commit.gpgsign=false", "commit", "-qm", path);
  return fixtureGit(fixture.seed, "rev-parse", "HEAD");
}

/** Publishes what the seed has checked out under one attempt's source ref, which the marker names. */
function fixtureSourceRef(fixture: Fixture, marker: string): string {
  const ref = `refs/heads/chuggy/tickets/1/attempts/${marker.repeat(64)}`;
  fixtureGit(fixture.seed, "push", "-q", fixture.remote, `HEAD:${ref}`);
  return ref;
}

test("a worker source squashed past the base it declares is undescended, not missing", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const target = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  const earlier = fixtureSeedCommit(fixture, "earlier.txt");
  fixtureSourceRef(fixture, "a");
  fixtureSeedCommit(fixture, "later.txt");
  fixtureGit(fixture.seed, "reset", "-q", "--soft", target);
  const squashed = fixtureSeedCommit(fixture, "squashed.txt");
  const ref = fixtureSourceRef(fixture, "b");
  const port = fixturePort(fixture);

  assert.deepEqual(
    await port.prepareSource({
      repository: binding,
      ref: asGitRefName(ref),
      commit: asGitObjectId(squashed),
      base: asGitObjectId(earlier),
    }),
    { prepared: "Undescended" },
    "a base the scratch never fetched is still an answer once the history is read",
  );
});

test("a worker source rebased past the base it declares is undescended, not missing", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const target = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  fixtureGit(fixture.seed, "checkout", "-q", "-b", "work");
  const earlier = fixtureSeedCommit(fixture, "earlier.txt");
  const earlierRef = fixtureSourceRef(fixture, "a");
  fixtureSeedCommit(fixture, "later.txt");
  fixtureGit(fixture.seed, "checkout", "-q", "main");
  fixtureCommit(fixture, "moved.txt", "moved\n", "moved");
  fixtureGit(fixture.seed, "checkout", "-q", "work");
  fixtureGit(
    fixture.seed,
    "-c",
    "commit.gpgsign=false",
    "rebase",
    "-q",
    "main",
  );
  const rebased = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  const ref = fixtureSourceRef(fixture, "b");
  const port = fixturePort(fixture);

  assert.deepEqual(
    await port.prepareSource({
      repository: binding,
      ref: asGitRefName(earlierRef),
      commit: asGitObjectId(earlier),
      base: asGitObjectId(target),
    }),
    { prepared: "Candidate", candidate: earlier },
    "the scratch now holds the base the rebase left behind",
  );
  assert.deepEqual(
    await port.prepareSource({
      repository: binding,
      ref: asGitRefName(ref),
      commit: asGitObjectId(rebased),
      base: asGitObjectId(earlier),
    }),
    { prepared: "Undescended" },
  );
});

test("a target that reaches the candidate holds it, even after reverting it", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const base = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  const work = fixtureSeedCommit(fixture, "work.txt");
  const ref = fixtureSourceRef(fixture, "a");
  assert.deepEqual(
    await port.prepareSource({
      repository: binding,
      ref: asGitRefName(ref),
      commit: asGitObjectId(work),
      base: asGitObjectId(base),
    }),
    { prepared: "Candidate", candidate: work },
  );
  const candidate = asGitObjectId(work);
  fixtureCommit(
    fixture,
    "later.txt",
    "later\n",
    "merged by a person, then more",
  );
  assert.equal(
    await port.proveCandidateHeld({
      repository: binding,
      target: await fixtureTarget(port, binding),
      candidate,
    }),
    "Held",
  );
  fixtureGit(fixture.seed, "rm", "-q", "work.txt");
  fixtureCommit(fixture, "later.txt", "reverted\n", "revert the work");
  assert.equal(
    await port.proveCandidateHeld({
      repository: binding,
      target: await fixtureTarget(port, binding),
      candidate,
    }),
    "Held",
    "a change the target has since reverted did land",
  );
});

test("a target whose merge with the candidate is its own tree holds it, and one gaining a change does not", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  assert.equal(
    await port.proveCandidateHeld({ repository: binding, target, candidate }),
    "Unheld",
    "the target it was built over holds none of its change",
  );
  fixtureCommit(fixture, "other.txt", "other\n", "other");
  assert.equal(
    await port.proveCandidateHeld({
      repository: binding,
      target: await fixtureTarget(port, binding),
      candidate,
    }),
    "Unheld",
    "a target that moved on still lacks the candidate's change",
  );
  fixtureCommit(fixture, "new.txt", "new\n", "the same change, squashed");
  const squashed = await fixtureTarget(port, binding);
  assert.equal(
    await port.proveCandidateHeld({
      repository: binding,
      target: squashed,
      candidate,
    }),
    "Held",
  );
  fixtureCommit(fixture, "new.txt", "changed\n", "conflicting");
  assert.equal(
    await port.proveCandidateHeld({
      repository: binding,
      target: await fixtureTarget(port, binding),
      candidate,
    }),
    "Unheld",
    "a conflicting target does not hold it",
  );
});

test("a candidate holds the target's tip only while the target has not moved past what it was built over", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  assert.equal(
    await port.proveTargetContained({ repository: binding, target, candidate }),
    "Contained",
  );
  fixtureCommit(fixture, "other.txt", "other\n", "other");
  assert.equal(
    await port.proveTargetContained({
      repository: binding,
      target: await fixtureTarget(port, binding),
      candidate,
    }),
    "Uncontained",
  );
});

test("a target the candidate already contains integrates to the candidate itself", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const integrated = await port.integrateCandidate({
    repository: binding,
    target,
    candidate,
    strategy: "Merge",
  });
  assert.deepEqual(integrated, {
    integrated: "Candidate",
    candidate,
    tree: fixtureGit(
      fixtureScratch(fixture),
      "rev-parse",
      `${candidate}^{tree}`,
    ),
  });
});

/** How a ticket landing on a branch other than its work's names its merge commit. */
const fixtureMerging = {
  title: "ticket 7: Footer",
  work: asGitRefName("refs/heads/chuggy/footer"),
};

/** The parents one commit records, first parent first. */
function fixtureParents(scratch: string, commit: string): string[] {
  return fixtureGit(scratch, "rev-list", "--parents", "-n", "1", commit)
    .split(" ")
    .slice(1);
}

/** A candidate built over the remote's target, and the merging integration of it against that target, moved first where `moved`. */
async function fixtureMergingIntegration(t: TestContext, moved: boolean) {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const built = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, built, [
    ["new.txt", "new\n"],
  ]);
  if (moved) fixtureCommit(fixture, "other.txt", "other\n", "other");
  const target = moved ? await fixtureTarget(port, binding) : built;
  const integration = {
    repository: binding,
    target,
    candidate,
    strategy: "Merge" as const,
    merging: fixtureMerging,
  };
  return { fixture, binding, port, target, candidate, integration };
}

/** The merge commit one integration wrote, failing the case where it wrote none. */
async function fixtureMerged(
  port: GitPromotionPort,
  integration: CandidateIntegration,
): Promise<{ readonly candidate: GitObjectId; readonly tree: GitObjectId }> {
  const integrated = await port.integrateCandidate(integration);
  if (integrated.integrated !== "Candidate") {
    assert.fail(`the merge did not integrate: ${JSON.stringify(integrated)}`);
  }
  return integrated;
}

/** The message every merging case's commit carries. */
const fixtureMergingMessage =
  "ticket 7: Footer\n\nMerges chuggy/footer into main.";

test("a ticket landing on a branch apart from its work's is a merge commit naming it, even where the target has not moved", async (t) => {
  const { fixture, port, target, candidate, integration } =
    await fixtureMergingIntegration(t, false);
  const integrated = await fixtureMerged(port, integration);
  const scratch = fixtureScratch(fixture);
  assert.notEqual(integrated.candidate, candidate);
  assert.deepEqual(fixtureParents(scratch, integrated.candidate), [
    target.commit,
    candidate,
  ]);
  assert.equal(
    integrated.tree,
    fixtureGit(scratch, "rev-parse", `${candidate}^{tree}`),
    "the merge records the candidate's own tree",
  );
  assert.equal(
    fixtureGit(scratch, "log", "-1", "--format=%B", integrated.candidate),
    fixtureMergingMessage,
  );
});

test("a ticket landing on a branch apart from its work's that moved is the same merge commit shape and message", async (t) => {
  const { fixture, port, target, candidate, integration } =
    await fixtureMergingIntegration(t, true);
  const integrated = await fixtureMerged(port, integration);
  const scratch = fixtureScratch(fixture);
  assert.deepEqual(fixtureParents(scratch, integrated.candidate), [
    target.commit,
    candidate,
  ]);
  assert.deepEqual(
    fixtureGit(
      scratch,
      "ls-tree",
      "-r",
      "--name-only",
      integrated.candidate,
    ).split("\n"),
    ["base.txt", "keep.txt", "new.txt", "other.txt"],
  );
  assert.equal(
    fixtureGit(scratch, "log", "-1", "--format=%B", integrated.candidate),
    fixtureMergingMessage,
  );
});

test("a repeated merging integration is the same commit, and once it lands the target holds the candidate", async (t) => {
  const { fixture, binding, port, target, candidate, integration } =
    await fixtureMergingIntegration(t, false);
  const first = await fixtureMerged(port, integration);
  assert.deepEqual(
    await port.integrateCandidate(integration),
    { integrated: "Candidate", ...first },
    "the same merge is written once",
  );
  const scratch = fixtureScratch(fixture);
  assert.equal(
    fixtureGit(
      scratch,
      "log",
      "-1",
      "--date=raw",
      "--format=%ad %cd",
      first.candidate,
    ),
    fixtureGit(
      scratch,
      "log",
      "-1",
      "--date=raw",
      "--format=%cd %cd",
      candidate,
    ),
    "the merge is dated at its candidate rather than at the clock",
  );
  assert.deepEqual(
    await port.promoteCandidate({
      repository: binding,
      permit: asCommitPermitId("permit-1"),
      target,
      candidate: first.candidate,
    }),
    { promoted: "Advanced" },
  );
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    first.candidate,
    "the merge commit is what the target is advanced to",
  );
  assert.equal(
    await port.proveCandidateHeld({
      repository: binding,
      target: await fixtureTarget(port, binding),
      candidate,
    }),
    "Held",
    "a target holding the merge already holds the candidate under it",
  );
});

test("a commit's tree is read from the remote by its hash, and one the remote does not hold, or a credential refused, reads as nothing", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const moved = fixtureCommit(fixture, "moved.txt", "moved\n", "moved");

  assert.equal(
    await fixturePort(fixture).readCommitTree({
      repository: binding,
      commit: asGitObjectId(moved),
    }),
    fixtureGit(fixture.remote, "rev-parse", `${moved}^{tree}`),
  );
  assert.equal(
    await fixturePort(fixture).readCommitTree({
      repository: binding,
      commit: asGitObjectId("e".repeat(40)),
    }),
    undefined,
  );
  assert.equal(
    await fixturePort(fixture, { resolved: "Denied" }, "denied").readCommitTree(
      { repository: binding, commit: asGitObjectId(moved) },
    ),
    undefined,
  );
});

test("a target that moved without conflicting is merged into the candidate", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  fixtureCommit(fixture, "other.txt", "other\n", "other");
  const moved = await fixtureTarget(port, binding);
  const integrated = await port.integrateCandidate({
    repository: binding,
    target: moved,
    candidate,
    strategy: "Merge",
  });
  if (integrated.integrated !== "Candidate") {
    assert.fail(`the merge did not integrate: ${JSON.stringify(integrated)}`);
  }
  const scratch = fixtureScratch(fixture);
  assert.equal(
    integrated.tree,
    fixtureGit(scratch, "rev-parse", `${integrated.candidate}^{tree}`),
  );
  assert.deepEqual(
    fixtureGit(
      scratch,
      "ls-tree",
      "-r",
      "--name-only",
      integrated.candidate,
    ).split("\n"),
    ["base.txt", "keep.txt", "new.txt", "other.txt"],
  );
  assert.deepEqual(
    fixtureGit(
      scratch,
      "rev-list",
      "--parents",
      "-n",
      "1",
      integrated.candidate,
    )
      .split(" ")
      .slice(1),
    [moved.commit, candidate],
  );
});

test("a genuine conflict is the conflicting paths, the merge base, and no commit at all", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["base.txt", "candidate\n"],
    ["keep.txt", "candidate\n"],
  ]);
  fixtureCommit(fixture, "base.txt", "moved\n", "moved");
  const moved = await fixtureTarget(port, binding);
  const integrated = await port.integrateCandidate({
    repository: binding,
    target: moved,
    candidate,
    strategy: "Merge",
  });
  assert.deepEqual(integrated, {
    integrated: "Conflicted",
    conflict: { paths: ["base.txt"], truncated: false },
    base: target.commit,
  });
});

test("the files a target differs from a pushed candidate in are read under the paths asked about alone, from a scratch that never held either", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const pushed = await fixtureTarget(fixturePort(fixture), binding);
  for (const directory of [".github/workflows", ".github/workflows-old"])
    mkdirSync(join(fixture.seed, directory), { recursive: true });
  fixtureCommit(fixture, ".github/workflows/ci.yml", "on: push\n", "ci");
  fixtureCommit(fixture, ".github/workflows-old/ci.yml", "old\n", "old");
  fixtureCommit(fixture, "keep.txt", "moved\n", "moved");
  const moved = await fixtureTarget(fixturePort(fixture), binding);
  const fresh = fixturePort(fixture, fixtureGranted, "fresh");
  const question = {
    repository: binding,
    target: moved,
    candidate: pushed.commit,
    paths: [".github/workflows/"],
  };

  assert.deepEqual(await fresh.readPathsDiffering(question), {
    read: "Paths",
    differing: { paths: [".github/workflows/ci.yml"], truncated: false },
  });
  assert.deepEqual(
    await fresh.readPathsDiffering({ ...question, paths: ["src/"] }),
    { read: "Paths", differing: { paths: [], truncated: false } },
  );
  assert.deepEqual(
    await fixturePort(
      fixture,
      { resolved: "Denied" },
      "denied",
    ).readPathsDiffering(question),
    { read: "Unread" },
  );
});

test("a clean promotion advances the ref, and repeating it moves nothing and sends nothing a queued branch would refuse", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const promotion = {
    repository: binding,
    permit: asCommitPermitId("permit-1"),
    target,
    candidate,
  };
  assert.deepEqual(await port.promoteCandidate({ ...promotion }), {
    promoted: "Advanced",
  });
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    candidate,
  );
  assert.deepEqual(await port.promoteCandidate({ ...promotion }), {
    promoted: "Advanced",
  });
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    candidate,
  );
  const hook = join(fixture.remote, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o700);
  assert.deepEqual(
    await port.promoteCandidate({
      ...promotion,
      permit: asCommitPermitId("permit-2"),
    }),
    { promoted: "Advanced" },
  );
});

/** The branch the cases about an uncreated branch name, which no fixture remote holds. */
const fixtureUnheldBranch = "refs/heads/chuggy/unheld";

/** The target a ticket branch nobody has created is prepared over: the default's commit under the branch's name. */
function fixtureUnheldTarget(base: ObservedTarget): ObservedTarget {
  return {
    ref: asGitRefName(fixtureUnheldBranch),
    commit: base.commit,
    baseRef: base.ref,
  };
}

test("a candidate for a branch the remote does not hold is built over its base and creates the ref", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const base = await fixtureTarget(port, binding);
  const target = fixtureUnheldTarget(base);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  assert.equal(
    fixtureGit(fixtureScratch(fixture), "rev-parse", `${candidate}^`),
    base.commit,
  );
  assert.deepEqual(
    await port.promoteCandidate({
      repository: binding,
      permit: asCommitPermitId("permit-1"),
      target,
      candidate,
    }),
    { promoted: "Advanced" },
  );
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", fixtureUnheldBranch),
    candidate,
  );
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    base.commit,
  );
});

test("a branch somebody else created under the candidate refuses the update", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const base = await fixtureTarget(port, binding);
  const target = fixtureUnheldTarget(base);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const theirs = fixtureCommit(fixture, "theirs.txt", "theirs\n", "theirs");
  fixtureGit(fixture.remote, "update-ref", fixtureUnheldBranch, theirs);
  assert.deepEqual(
    await port.promoteCandidate({
      repository: binding,
      permit: asCommitPermitId("permit-1"),
      target,
      candidate,
    }),
    { promoted: "Rejected", observed: theirs },
  );
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", fixtureUnheldBranch),
    theirs,
  );
});

test("a candidate built over a target that has moved is refused, and the ref does not move", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const moved = fixtureCommit(fixture, "other.txt", "other\n", "other");
  const promoted = await port.promoteCandidate({
    repository: binding,
    permit: asCommitPermitId("permit-1"),
    target,
    candidate,
  });
  assert.deepEqual(promoted, { promoted: "Rejected", observed: moved });
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    moved,
  );
});

test("a promotion that stopped without saying anything is ambiguous and never a refusal", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const permit = asCommitPermitId("permit-1");
  const denied = await fixturePort(fixture, {
    resolved: "Denied",
  }).promoteCandidate({ repository: binding, permit, target, candidate });
  assert.deepEqual(denied, { promoted: "Ambiguous", evidence: "RemoteDenied" });
  rmSync(fixture.remote, { recursive: true, force: true });
  assert.deepEqual(
    await port.promoteCandidate({
      repository: binding,
      permit,
      target,
      candidate,
    }),
    { promoted: "Ambiguous", evidence: "RemoteUnreachable" },
  );
});

test("what the ref proves about a candidate is read back from the remote", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const proof = { repository: binding, ref: target.ref, candidate };
  assert.deepEqual(await port.proveCandidateAncestry(proof), {
    proved: "NotAncestor",
    observed: target.commit,
  });
  await port.promoteCandidate({
    repository: binding,
    permit: asCommitPermitId("permit-1"),
    target,
    candidate,
  });
  assert.deepEqual(await port.proveCandidateAncestry(proof), {
    proved: "Ancestor",
    observed: candidate,
  });
});

/**
 * A scratch begun afresh holds no candidate, so the tip's history read whole
 * proves one the remote never took not promoted and one it took promoted. A
 * history the scratch cannot walk to its end proves nothing.
 */
test("a candidate the scratch never held is proved from the tip's history alone", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const proof = { repository: binding, ref: target.ref, candidate };
  const fresh = fixturePort(fixture, fixtureGranted, "fresh");
  assert.deepEqual(await fresh.proveCandidateAncestry(proof), {
    proved: "NotAncestor",
    observed: target.commit,
  });
  const parent = fixtureGit(fixture.remote, "rev-parse", `${target.commit}^`);
  rmSync(
    join(
      fixtureScratch(fixture, "fresh"),
      "objects",
      parent.slice(0, 2),
      parent.slice(2),
    ),
  );
  assert.deepEqual(await fresh.proveCandidateAncestry(proof), {
    proved: "Unreadable",
    evidence: "ObjectMissing",
  });
  await port.promoteCandidate({
    repository: binding,
    permit: asCommitPermitId("permit-1"),
    target,
    candidate,
  });
  assert.deepEqual(
    await fixturePort(fixture, fixtureGranted, "after").proveCandidateAncestry(
      proof,
    ),
    { proved: "Ancestor", observed: candidate },
  );
});

test("a ref another ref's tail repeats is read as itself and never as the shadow", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  fixtureGit(
    fixtureScratch(fixture),
    "push",
    "-q",
    fixture.remote,
    `${candidate}:refs/heads/decoy/refs/heads/main`,
  );
  assert.deepEqual(
    await port.proveCandidateAncestry({
      repository: binding,
      ref: target.ref,
      candidate,
    }),
    { proved: "NotAncestor", observed: target.commit },
  );
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    target.commit,
  );
});

test("a push the receiving repository declined is ambiguous, says so, and is never a refusal", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  const hook = join(fixture.remote, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o700);
  const promoted = await port.promoteCandidate({
    repository: binding,
    permit: asCommitPermitId("permit-1"),
    target,
    candidate,
  });
  assert.deepEqual(promoted, {
    promoted: "Ambiguous",
    evidence: "RemoteDeclined",
  });
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    target.commit,
  );
});

test("a push GitHub declined for a workflow file is told apart from every other decline", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    [".github/workflows/ci.yml", "on: push\n"],
  ]);
  gitDeclineByProcReceive(fixture.remote, gitDeclineWorkflowsReason);
  const promoted = await port.promoteCandidate({
    repository: binding,
    permit: asCommitPermitId("permit-1"),
    target,
    candidate,
  });
  assert.deepEqual(promoted, {
    promoted: "Ambiguous",
    evidence: "WorkflowsRefused",
  });
  assert.equal(
    fixtureGit(fixture.remote, "rev-parse", "refs/heads/main"),
    target.commit,
  );
});

/**
 * What the porcelain line says is read field by field: a remote that failed to
 * report on the ref is not one that declined it, and a declined reason is
 * carried whole with only the parentheses around it removed.
 */
test("a push's porcelain summary is refused, declined with its reason, or unknown", () => {
  const line = (summary: string) =>
    `To origin\n!\tabc:refs/heads/main\t${summary}\nDone\n`;
  assert.deepEqual(scratchPushFailed(line("[rejected] (fetch first)")), {
    pushed: "Refused",
  });
  assert.deepEqual(
    scratchPushFailed(line("[remote rejected] (protected (by rule))")),
    { pushed: "Declined", reason: "protected (by rule)" },
  );
  assert.deepEqual(scratchPushFailed(line("[remote rejected]")), {
    pushed: "Declined",
    reason: "",
  });
  assert.deepEqual(
    scratchPushFailed(
      line("[remote failure] (remote failed to report status)"),
    ),
    { pushed: "Unknown" },
  );
  assert.deepEqual(scratchPushFailed("fatal: the remote end hung up\n"), {
    pushed: "Unknown",
  });
});

/** The ref prefix a fixture's receive-pack reports under another name, and the name it reports it under. */
const fixtureUnreported = {
  sent: "refs/heads/unreported/",
  reported: "refs/heads/unreportee/",
} as const;

/**
 * Points every push to the fixture's remote, addressed as a URL, through a
 * receive-pack that applies the update and reports it on another ref's name.
 * This is how git on disk is made to print `[remote failure]`, a status the
 * remote failed to report on the ref the client sent.
 */
function fixtureMisreporting(fixture: Fixture): {
  readonly url: string;
  readonly environment: NodeJS.ProcessEnv;
} {
  const url = `file://${fixture.remote}`;
  const wrapper = join(fixture.directory, "receive-pack");
  writeFileSync(
    wrapper,
    [
      `#!${process.execPath}`,
      'const { spawn } = require("node:child_process");',
      `const needle = Buffer.from(${JSON.stringify(fixtureUnreported.sent)});`,
      `const other = Buffer.from(${JSON.stringify(fixtureUnreported.reported)});`,
      'const child = spawn("git", ["receive-pack", ...process.argv.slice(2)], { stdio: ["inherit", "pipe", "inherit"] });',
      "let held = Buffer.alloc(0);",
      'child.stdout.on("data", (chunk) => {',
      "  const data = Buffer.concat([held, chunk]);",
      "  for (let at = data.indexOf(needle); at >= 0; at = data.indexOf(needle, at)) other.copy(data, at);",
      "  let keep = Math.min(needle.length - 1, data.length);",
      "  while (keep > 0 && !needle.subarray(0, keep).equals(data.subarray(data.length - keep))) keep -= 1;",
      "  held = Buffer.from(data.subarray(data.length - keep));",
      "  process.stdout.write(data.subarray(0, data.length - keep));",
      "});",
      'child.stdout.on("end", () => process.stdout.write(held));',
      'child.on("exit", (code) => { process.exitCode = code ?? 1; });',
      "",
    ].join("\n"),
  );
  chmodSync(wrapper, 0o700);
  return {
    url,
    environment: {
      ...process.env,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: `remote.${url}.receivepack`,
      GIT_CONFIG_VALUE_0: wrapper,
    },
  };
}

/**
 * A remote that took the update and failed to report on it is unknown to the
 * push and never a decline, which is what git's `[remote failure]` line says
 * and why: the ref did move.
 */
test("a remote that failed to report on the ref is read as unknown and never as a decline", async (t) => {
  const fixture = fixtureOpen(t);
  const { url, environment } = fixtureMisreporting(fixture);
  const said = spawnSync(
    "git",
    [
      "-C",
      fixture.seed,
      "push",
      "--porcelain",
      "--atomic",
      url,
      `HEAD:${fixtureUnreported.sent}seed`,
    ],
    { encoding: "utf8", env: environment },
  );
  assert.equal(said.status, 1, said.stderr);
  assert.match(said.stdout, /^!\t\S+\t\[remote failure\]/mu);
  assert.deepEqual(scratchPushFailed(said.stdout), { pushed: "Unknown" });

  const binding = fixtureBinding(url);
  const port = gitPromotion({
    scratchDirectory: join(fixture.directory, "scratch"),
    identity: { name: "chug", email: "chug@example.test" },
    environment,
    credentials: fixtureCredentials(fixtureGranted),
  });
  const base = await fixtureTarget(port, binding);
  const target: ObservedTarget = {
    ref: asGitRefName(`${fixtureUnreported.sent}candidate`),
    commit: base.commit,
    baseRef: base.ref,
  };
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  assert.deepEqual(
    await port.promoteCandidate({
      repository: binding,
      permit: asCommitPermitId("permit-1"),
      target,
      candidate,
    }),
    { promoted: "Ambiguous", evidence: "RemoteUnreachable" },
  );
  assert.equal(fixtureGit(fixture.remote, "rev-parse", target.ref), candidate);
});

test("a remote reaches git as a path and never as an option", () => {
  assert.deepEqual(
    scratchRemoteArguments(asRepositoryId("-dash.git"), "HEAD"),
    ["--", "-dash.git", "HEAD"],
  );
});

test("a ref the remote does not hold and an unreachable remote are each their own answer", async (t) => {
  const fixture = fixtureOpen(t);
  const binding = fixtureBinding(fixture.remote);
  const port = fixturePort(fixture);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  assert.deepEqual(
    await port.proveCandidateAncestry({
      repository: binding,
      ref: asGitRefName("refs/heads/absent"),
      candidate,
    }),
    { proved: "Absent" },
  );
  rmSync(fixture.remote, { recursive: true, force: true });
  assert.deepEqual(
    await port.proveCandidateAncestry({
      repository: binding,
      ref: target.ref,
      candidate,
    }),
    { proved: "Unreadable", evidence: "RemoteUnreachable" },
  );
});

test("the credential reaches git through the environment and never an argument", async (t) => {
  const fixture = fixtureOpen(t);
  fixturePort(fixture);
  const helper = join(fixture.directory, "scratch", "credential-helper");
  const argv = [...gitCredentialArguments(helper), "credential", "fill"];
  const ran = await gitRun({
    directory: fixture.seed,
    argv,
    timeoutMsMax: gitPromotionDefaults.localTimeoutSecsMax * 1000,
    environment: gitRunEnvironment(
      process.env,
      gitPromotionDefaults.credentialUsername,
      fixtureCredential,
    ),
    input: "protocol=https\nhost=example.test\n\n",
  });
  if (ran.ran !== "Exited")
    assert.fail("git could not be asked for a credential");
  assert.equal(ran.code, 0);
  assert.match(ran.stdout, /^username=chuggy$/mu);
  assert.match(ran.stdout, new RegExp(`^password=${fixtureSecret}$`, "mu"));
  assert.ok(argv.every((argument) => !argument.includes(fixtureSecret)));
});

test("every git a promotion starts carries the credential in its environment and in none of its arguments", async (t) => {
  const fixture = fixtureOpen(t);
  const standIn = join(fixture.directory, "stand-in");
  mkdirSync(standIn);
  const argv = join(standIn, "argv");
  const carried = join(standIn, "carried");
  const git = execFileSync("sh", ["-c", "command -v git"], {
    encoding: "utf8",
  }).trim();
  writeFileSync(
    join(standIn, "git"),
    [
      "#!/bin/sh",
      `printf '%s\\n' "$*" >> '${argv}'`,
      `[ "$${gitCredentialSecretVariable}" = '${fixtureSecret}' ] && echo "$1 $2 $3 $4 $5" >> '${carried}'`,
      `exec '${git}' "$@"`,
      "",
    ].join("\n"),
    { mode: 0o755 },
  );
  const port = gitPromotion({
    scratchDirectory: join(fixture.directory, "scratch"),
    identity: { name: "chug", email: "chug@example.test" },
    environment: {
      ...process.env,
      PATH: `${standIn}:${process.env["PATH"] ?? ""}`,
    },
    credentials: fixtureCredentials(fixtureGranted),
  });
  const binding = fixtureBinding(fixture.remote);
  const target = await fixtureTarget(port, binding);
  const candidate = await fixturePrepare(port, binding, target, [
    ["new.txt", "new\n"],
  ]);
  assert.deepEqual(
    await port.promoteCandidate({
      repository: binding,
      permit: asCommitPermitId("permit-1"),
      target,
      candidate,
    }),
    { promoted: "Advanced" },
  );
  const started = readFileSync(argv, "utf8");
  assert.notEqual(started, "");
  assert.equal(started.includes(fixtureSecret), false);
  assert.match(readFileSync(carried, "utf8"), /credential\.helper=/u);
});

test("a call outruns neither its timeout nor its output ceiling", async (t) => {
  const fixture = fixtureOpen(t);
  const slow = join(fixture.directory, "slow-helper");
  writeFileSync(slow, "#!/bin/sh\nsleep 30\n");
  chmodSync(slow, 0o700);
  const stopped = await gitRun({
    directory: fixture.seed,
    argv: [...gitCredentialArguments(slow), "credential", "fill"],
    timeoutMsMax: 50,
    environment: gitRunEnvironment(process.env, "chuggy"),
    input: "protocol=https\nhost=example.test\n\n",
  });
  assert.deepEqual(stopped, { ran: "Stopped", stopped: "Timeout" });
  const flooded = await gitRun({
    directory: fixture.seed,
    argv: ["cat-file", "--batch-all-objects", "--batch-check"],
    timeoutMsMax: gitPromotionDefaults.localTimeoutSecsMax * 1000,
    environment: gitRunEnvironment(process.env, "chuggy"),
    outputBytesMax: 1,
  });
  assert.deepEqual(flooded, { ran: "Stopped", stopped: "OutputCeiling" });
});

test("a call is answered on git's own exit and never on what outlived it", async (t) => {
  const fixture = fixtureOpen(t);
  const started = Date.now();
  const ran = await gitRun({
    directory: fixture.seed,
    argv: ["-c", "alias.linger=!sh -c 'sleep 5 &'", "linger"],
    timeoutMsMax: gitPromotionDefaults.localTimeoutSecsMax * 1000,
    environment: gitRunEnvironment(process.env, "chuggy"),
  });
  assert.deepEqual(ran, { ran: "Exited", code: 0, stdout: "", stderr: "" });
  assert.ok(
    Date.now() - started < 4_000,
    "the answer waited on a grandchild holding the pipes",
  );
});

test("a git something else killed is stopped, and is not the deadline", async (t) => {
  const fixture = fixtureOpen(t);
  const ran = await gitRun({
    directory: fixture.seed,
    argv: ["-c", "alias.doom=!kill -KILL $PPID", "doom"],
    timeoutMsMax: gitPromotionDefaults.localTimeoutSecsMax * 1000,
    environment: gitRunEnvironment(process.env, "chuggy"),
  });
  assert.deepEqual(ran, { ran: "Stopped", stopped: "Killed" });
});

test("a synchronous call is killed at its bound rather than left to hang", () => {
  assert.throws(
    () =>
      gitRunSetup(
        ["-c", "alias.linger=!sleep 5", "linger"],
        gitRunEnvironment(process.env, "chuggy"),
        50,
      ),
    (failure: unknown) => (failure as { signal?: string }).signal === "SIGKILL",
  );
});

test("an ambient variable neither points a call elsewhere nor configures it", async (t) => {
  const fixture = fixtureOpen(t);
  const environment = gitRunEnvironment(
    { ...process.env, GIT_DIR: join(fixture.directory, "origin.git") },
    gitPromotionDefaults.credentialUsername,
  );
  assert.equal(environment["GIT_DIR"], undefined);
  assert.equal(environment["GIT_CONFIG_NOSYSTEM"], "1");
  const ran = await gitRun({
    directory: fixture.seed,
    argv: ["rev-parse", "--absolute-git-dir"],
    timeoutMsMax: gitPromotionDefaults.localTimeoutSecsMax * 1000,
    environment,
  });
  if (ran.ran !== "Exited") {
    assert.fail("git could not say which repository it read");
  }
  assert.equal(
    ran.stdout.trim(),
    fixtureGit(fixture.seed, "rev-parse", "--absolute-git-dir"),
  );
});

test("a timeout that is no positive count of its unit, or is named in both units, is refused at construction", (t) => {
  const fixture = fixtureOpen(t);
  const composed = (timeouts: Partial<GitPromotionOptions>) => () =>
    gitPromotion({
      scratchDirectory: join(fixture.directory, "scratch"),
      identity: { name: "chug", email: "chug@example.test" },
      environment: process.env,
      credentials: fixtureCredentials(fixtureGranted),
      ...timeouts,
    });
  for (const bound of [0, 1.5]) {
    for (const named of [
      "localTimeoutSecsMax",
      "localTimeoutMsMax",
      "remoteTimeoutSecsMax",
      "remoteTimeoutMsMax",
      "promotionTimeoutSecsMax",
      "promotionTimeoutMsMax",
    ] as const) {
      assert.throws(composed({ [named]: bound }), RangeError, named);
    }
  }
  for (const both of [
    { localTimeoutSecsMax: 1, localTimeoutMsMax: 1_000 },
    { remoteTimeoutSecsMax: 1, remoteTimeoutMsMax: 1_000 },
    { promotionTimeoutSecsMax: 1, promotionTimeoutMsMax: 1_000 },
  ]) {
    assert.throws(composed(both), RangeError);
  }
});

test("a git too old to write merge trees or verbatim patch-ids is refused by the floor", () => {
  assert.equal(gitVersionAdmits("git version 2.38.9"), false);
  assert.equal(gitVersionAdmits("git version 2.39.0"), true);
  assert.equal(gitVersionAdmits("git version 3.0.1"), true);
  assert.equal(gitVersionAdmits("no version at all"), false);
});

/** A branch the finalizer pinned, with the base moved past it since, the way a proposal behind its base stands. */
interface FixtureBehind {
  readonly fixture: Fixture;
  readonly pinned: string;
  readonly base: string;
}

function fixtureBehind(t: TestContext): FixtureBehind {
  const fixture = fixtureOpen(t);
  fixtureGit(fixture.seed, "config", "commit.gpgsign", "false");
  fixtureGit(fixture.seed, "checkout", "-q", "-b", "topic");
  writeFileSync(join(fixture.seed, "topic.txt"), "topic\n");
  fixtureGit(fixture.seed, "add", "-A");
  fixtureGit(fixture.seed, "commit", "-qm", "topic");
  const pinned = fixtureGit(fixture.seed, "rev-parse", "HEAD");
  fixtureGit(fixture.seed, "push", "-q", fixture.remote, "topic:topic");
  fixtureGit(fixture.seed, "checkout", "-q", "main");
  const base = fixtureCommit(fixture, "other.txt", "other\n", "other");
  return { fixture, pinned, base };
}

/** Pushes whatever commit the seed's HEAD stands at as the proposal's branch, which is how a head moves. */
function fixtureHeadPushed(behind: FixtureBehind): string {
  const head = fixtureGit(behind.fixture.seed, "rev-parse", "HEAD");
  fixtureGit(
    behind.fixture.seed,
    "push",
    "-qf",
    behind.fixture.remote,
    `${head}:refs/heads/topic`,
  );
  return head;
}

function fixtureAdoptable(
  behind: FixtureBehind,
  head: string,
): Promise<HeadAdoption> {
  return fixturePort(behind.fixture).proveHeadAdoptable({
    repository: fixtureBinding(behind.fixture.remote),
    pinned: asGitObjectId(behind.pinned),
    head: asGitObjectId(head),
    headRef: asGitRefName("refs/heads/topic"),
    baseRef: asGitRefName("refs/heads/main"),
  });
}

test("a head that is the pinned one with its base merged in cleanly is adoptable", async (t) => {
  const behind = fixtureBehind(t);
  fixtureGit(behind.fixture.seed, "checkout", "-q", "topic");
  fixtureGit(
    behind.fixture.seed,
    "merge",
    "-q",
    "--no-ff",
    "--no-edit",
    "main",
  );
  const head = fixtureHeadPushed(behind);
  assert.equal(await fixtureAdoptable(behind, head), "Adoptable");
  fixtureCommit(behind.fixture, "later.txt", "later\n", "later");
  assert.equal(
    await fixtureAdoptable(behind, head),
    "Adoptable",
    "a second parent the base has since moved past is still on it",
  );
});

test("a merge carrying anything but the clean merge of its parents is refused", async (t) => {
  const behind = fixtureBehind(t);
  fixtureGit(behind.fixture.seed, "checkout", "-q", "topic");
  fixtureGit(
    behind.fixture.seed,
    "merge",
    "-q",
    "--no-ff",
    "--no-edit",
    "main",
  );
  writeFileSync(join(behind.fixture.seed, "smuggled.txt"), "unreviewed\n");
  fixtureGit(behind.fixture.seed, "add", "-A");
  fixtureGit(behind.fixture.seed, "commit", "-q", "--amend", "--no-edit");
  const head = fixtureHeadPushed(behind);
  assert.equal(
    fixtureGit(behind.fixture.seed, "rev-list", "--parents", "-n", "1", head)
      .split(" ")
      .slice(1)
      .join(" "),
    `${behind.pinned} ${behind.base}`,
    "the parents are the ones an update would have",
  );
  assert.equal(await fixtureAdoptable(behind, head), "Unadoptable");
});

test("a merge with its parents swapped is refused, whatever its tree", async (t) => {
  const behind = fixtureBehind(t);
  fixtureGit(behind.fixture.seed, "checkout", "-q", "--detach", "main");
  fixtureGit(
    behind.fixture.seed,
    "merge",
    "-q",
    "--no-ff",
    "--no-edit",
    behind.pinned,
  );
  const head = fixtureHeadPushed(behind);
  assert.equal(await fixtureAdoptable(behind, head), "Unadoptable");
});

test("a rebase onto the base is refused, being no merge at all", async (t) => {
  const behind = fixtureBehind(t);
  fixtureGit(behind.fixture.seed, "checkout", "-q", "topic");
  fixtureGit(behind.fixture.seed, "rebase", "-q", "main");
  const head = fixtureHeadPushed(behind);
  assert.equal(await fixtureAdoptable(behind, head), "Unadoptable");
});

test("a merge of a commit the base never held is refused", async (t) => {
  const behind = fixtureBehind(t);
  fixtureGit(
    behind.fixture.seed,
    "checkout",
    "-q",
    "-b",
    "elsewhere",
    "main~1",
  );
  writeFileSync(join(behind.fixture.seed, "elsewhere.txt"), "elsewhere\n");
  fixtureGit(behind.fixture.seed, "add", "-A");
  fixtureGit(behind.fixture.seed, "commit", "-qm", "elsewhere");
  fixtureGit(behind.fixture.seed, "checkout", "-q", "topic");
  fixtureGit(
    behind.fixture.seed,
    "merge",
    "-q",
    "--no-ff",
    "--no-edit",
    "elsewhere",
  );
  const head = fixtureHeadPushed(behind);
  assert.equal(await fixtureAdoptable(behind, head), "Unadoptable");
});

test("a head the remote cannot give is unread rather than refused", async (t) => {
  const behind = fixtureBehind(t);
  assert.equal(await fixtureAdoptable(behind, "9".repeat(40)), "Unread");
  assert.equal(
    await fixturePort(behind.fixture, {
      resolved: "Unavailable",
    }).proveHeadAdoptable({
      repository: fixtureBinding(behind.fixture.remote),
      pinned: asGitObjectId(behind.pinned),
      head: asGitObjectId(behind.base),
      headRef: asGitRefName("refs/heads/topic"),
      baseRef: asGitRefName("refs/heads/main"),
    }),
    "Unread",
  );
});
