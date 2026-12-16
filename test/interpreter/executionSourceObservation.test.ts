import assert from "node:assert/strict";
import test from "node:test";

import {
  changeBaseStepsMax,
  executionSourceObservation,
} from "../../src/interpreter/executionSourceObservation.ts";
import type {
  ExecutionSourceHistoryPort,
  TicketSourceRow,
} from "../../src/interpreter/executionSourceObservation.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import type {
  EvaluationStackSpawn,
  StackSpawned,
} from "../../src/interpreter/evaluationStackSpawn.ts";
import type { EvaluationStack } from "../../src/interpreter/evaluationStack.ts";
import { unsourcedTicketReference } from "../../src/interpreter/executionSource.ts";
import type { ChangeIdentityQuestion } from "../../src/interpreter/changeIdentity.ts";
import {
  asBriefIntent,
  type DraftBrief,
  type TicketBriefPort,
} from "../../src/interpreter/ticketBrief.ts";
import type {
  CommitAncestry,
  CommitAncestryQuestion,
  CommitAncestryPort,
} from "../../src/interpreter/commitAncestry.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type GitObjectId,
  type TargetObserved,
} from "../../src/interpreter/finalizer.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";
import {
  asResultManifestId,
  digestFold,
} from "../../src/interpreter/resultManifest.ts";

const partition = {
  tenant: asTenantId("tenant"),
  project: asProjectId("project"),
};

const noHistory: ExecutionSourceHistoryPort = {
  workSource: () => {
    throw new Error("an observation reads no history");
  },
  ticketSource: () => {
    throw new Error("an observation reads no history");
  },
  workResultBases: () => {
    throw new Error("an observation reads no history");
  },
  failedLandingBase: () => {
    throw new Error("an observation reads no history");
  },
};

const noAncestry: CommitAncestryPort = {
  ancestry: () => {
    throw new Error("nothing here asks about ancestry");
  },
};

function observingBinding(
  observed: unknown[],
): ReturnType<typeof executionSourceObservation> {
  return executionSourceObservation(
    {
      binding: () =>
        Promise.resolve({
          partition,
          repository: asRepositoryId("project-default"),
          recoveryEpoch: asRecoveryEpoch("epoch"),
        }),
    },
    {
      observeTarget: (repository) => {
        observed.push(repository);
        return Promise.resolve({
          observed: "Target",
          target: {
            ref: asGitRefName(repository.targetRef ?? "refs/heads/work"),
            commit: asGitObjectId("a".repeat(40)),
          },
        });
      },
    },
    noHistory,
    noAncestry,
  );
}

function observingUncalled(): {
  subject: ReturnType<typeof executionSourceObservation>;
  bindingReads: () => number;
} {
  let bindingReads = 0;
  const subject = executionSourceObservation(
    {
      binding: () => {
        bindingReads += 1;
        return Promise.resolve(undefined);
      },
    },
    {
      observeTarget: () => {
        throw new Error("mutable Git must not be observed");
      },
    },
    noHistory,
    noAncestry,
  );
  return { subject, bindingReads: () => bindingReads };
}

test("a brief naming no repository is dispatched at the reserved reference", async () => {
  const { subject, bindingReads } = observingUncalled();
  assert.deepEqual(await subject.observe({ partition, ticket: 3 }), {
    observed: "Source",
    source: { reference: unsourcedTicketReference },
  });
  assert.equal(bindingReads(), 0);
});

test("a repository the project has not bound is unreadable", async () => {
  const { subject, bindingReads } = observingUncalled();
  assert.deepEqual(
    await subject.observe({
      partition,
      ticket: 1,
      repository: asRepositoryId("unbound"),
    }),
    { observed: "Unreadable", evidence: "RefUnreadable" },
  );
  assert.equal(bindingReads(), 1);
});

test("the ticket's own branch is the last word on what work is observed against", async () => {
  const observed: unknown[] = [];
  const subject = observingBinding(observed);
  const source = await subject.observe({
    partition,
    ticket: 1,
    repository: asRepositoryId("project-default"),
    ref: asGitRefName("refs/heads/ticket"),
  });
  assert.deepEqual(observed, [
    {
      partition,
      repository: "project-default",
      recoveryEpoch: "epoch",
      targetRef: "refs/heads/ticket",
    },
  ]);
  assert.deepEqual(source, {
    observed: "Source",
    source: {
      reference: digestFold("a".repeat(40)),
      repository: "project-default",
      commit: "a".repeat(40),
      ref: "refs/heads/ticket",
    },
  });
});

const ticketBranch = "refs/heads/ticket";

const workRefCommit = asGitObjectId("e".repeat(40));

function observingWithout(
  absent: string,
  observed: (string | undefined)[],
  evidence: Extract<TargetObserved, { observed: "Unreadable" }>["evidence"],
): ReturnType<typeof executionSourceObservation> {
  return executionSourceObservation(
    {
      binding: () =>
        Promise.resolve({
          partition,
          repository: asRepositoryId("project-default"),
          recoveryEpoch: asRecoveryEpoch("epoch"),
        }),
    },
    {
      observeTarget: (repository) => {
        observed.push(repository.targetRef);
        const answer: TargetObserved =
          repository.targetRef === absent
            ? { observed: "Unreadable", evidence }
            : {
                observed: "Target",
                target: {
                  ref: asGitRefName(repository.targetRef ?? "refs/heads/head"),
                  commit: workRefCommit,
                },
              };
        return Promise.resolve(answer);
      },
    },
    noHistory,
    noAncestry,
  );
}

test("a brief branch the remote does not hold is based on the binding's own target", async () => {
  const observed: (string | undefined)[] = [];
  const source = await observingWithout(
    ticketBranch,
    observed,
    "RefUnreadable",
  ).observe({
    partition,
    ticket: 1,
    repository: asRepositoryId("project-default"),
    ref: asGitRefName(ticketBranch),
  });
  assert.deepEqual(observed, [ticketBranch, undefined]);
  assert.deepEqual(source, {
    observed: "Source",
    source: {
      reference: digestFold(workRefCommit),
      repository: "project-default",
      commit: workRefCommit,
      ref: ticketBranch,
    },
  });
});

test("a branch nobody can read is unreadable still, and is asked about once", async () => {
  const observed: (string | undefined)[] = [];
  const source = await observingWithout(
    ticketBranch,
    observed,
    "RemoteUnreachable",
  ).observe({
    partition,
    ticket: 1,
    repository: asRepositoryId("project-default"),
    ref: asGitRefName(ticketBranch),
  });
  assert.deepEqual(source, {
    observed: "Unreadable",
    evidence: "RemoteUnreachable",
  });
  assert.deepEqual(observed, [ticketBranch]);
});

function observingBound(
  observed: unknown[],
): ReturnType<typeof executionSourceObservation> {
  return executionSourceObservation(
    {
      binding: (asked, repository) =>
        Promise.resolve({
          partition: asked,
          repository: repository ?? asRepositoryId("repository-oldest"),
          recoveryEpoch: asRecoveryEpoch("epoch"),
        }),
    },
    {
      observeTarget: (repository) => {
        observed.push(repository.repository);
        return Promise.resolve({
          observed: "Target",
          target: {
            ref: asGitRefName(repository.targetRef ?? "refs/heads/main"),
            commit: asGitObjectId("f".repeat(40)),
          },
        });
      },
    },
    noHistory,
    noAncestry,
  );
}

test("two tickets of one project are each observed in the repository their brief names", async () => {
  const observed: unknown[] = [];
  const subject = observingBound(observed);
  const sources = [];
  for (const [ticket, repository] of [
    [1, "repository-oldest"],
    [2, "repository-sibling"],
  ] as const) {
    const source = await subject.observe({
      partition,
      ticket,
      repository: asRepositoryId(repository),
    });
    sources.push(
      source.observed === "Source" ? source.source.repository : undefined,
    );
  }
  assert.deepEqual(observed, ["repository-oldest", "repository-sibling"]);
  assert.deepEqual(sources, ["repository-oldest", "repository-sibling"]);
});

const acceptedCommit = asGitObjectId("c".repeat(40));
const acceptedReference = digestFold(acceptedCommit);

const dispatchedCommit = asGitObjectId("d".repeat(40));

type WorkResultBases = (commit: string) => readonly GitObjectId[];

function producing(
  produced: ReadonlyMap<string, readonly GitObjectId[]>,
): WorkResultBases {
  return (commit) => produced.get(commit) ?? [];
}

const acceptedOnce = producing(new Map([[acceptedCommit, [dispatchedCommit]]]));

function spawningFrom(
  row: TicketSourceRow | undefined,
  bases: WorkResultBases = acceptedOnce,
  asked: string[] = [],
  landed?: {
    readonly base: GitObjectId;
    readonly answer: CommitAncestry | Error;
    readonly questions: CommitAncestryQuestion[];
  },
): ReturnType<typeof executionSourceObservation> {
  return executionSourceObservation(
    {
      binding: (asking, repository) => {
        if (landed === undefined)
          throw new Error("a spawn must not read the project binding");
        return Promise.resolve({
          partition: asking,
          repository: repository ?? asRepositoryId("project-default"),
          recoveryEpoch: asRecoveryEpoch("epoch"),
        });
      },
    },
    {
      observeTarget: () => {
        throw new Error("mutable Git must not be observed");
      },
    },
    {
      workSource: () =>
        Promise.resolve({ manifests: [asResultManifestId("manifest-one")] }),
      ticketSource: () => Promise.resolve(row),
      workResultBases: (_partition, ticket, commit, limit) => {
        assert.equal(ticket, 1, "the walk left the ticket's own results");
        asked.push(commit);
        return Promise.resolve(bases(commit).slice(0, limit));
      },
      failedLandingBase: (_partition, ticket) => {
        assert.equal(ticket, 1, "the landing read left the ticket");
        return Promise.resolve(landed?.base);
      },
    },
    landed === undefined
      ? noAncestry
      : {
          ancestry: (question) => {
            landed.questions.push(question);
            return landed.answer instanceof Error
              ? Promise.reject(landed.answer)
              : Promise.resolve(landed.answer);
          },
        },
  );
}

test("a rework runs at the source the ticket carries and judges nothing", async () => {
  assert.deepEqual(
    await spawningFrom({
      repository: asRepositoryId("work-repository"),
      commit: acceptedCommit,
      ref: asGitRefName(ticketBranch),
    }).spawnSource({
      partition,
      ticket: 1,
      source: acceptedReference,
      kind: "Work",
    }),
    {
      repository: "work-repository",
      target: { commit: acceptedCommit, ref: ticketBranch },
      manifests: [],
      changeBase: dispatchedCommit,
    },
  );
});

test("an evaluation runs at that same source, over the manifests its work produced", async () => {
  assert.deepEqual(
    await spawningFrom({
      repository: asRepositoryId("work-repository"),
      commit: acceptedCommit,
    }).spawnSource({
      partition,
      ticket: 1,
      source: acceptedReference,
      kind: "Evaluation",
    }),
    {
      repository: "work-repository",
      target: { commit: acceptedCommit },
      manifests: ["manifest-one"],
      changeBase: dispatchedCommit,
    },
  );
});

async function changeBaseOver(
  bases: WorkResultBases,
): Promise<{ changeBase: string | undefined; asked: readonly string[] }> {
  const asked: string[] = [];
  const sourced = await spawningFrom(
    { repository: asRepositoryId("work-repository"), commit: acceptedCommit },
    bases,
    asked,
  ).spawnSource({
    partition,
    ticket: 1,
    source: acceptedReference,
    kind: "Evaluation",
  });
  return { changeBase: sourced?.changeBase, asked };
}

test("the change's base is walked back through every work result of the ticket", async () => {
  const reworked = asGitObjectId("b".repeat(40));
  const { changeBase, asked } = await changeBaseOver(
    producing(
      new Map([
        [acceptedCommit, [reworked]],
        [reworked, [dispatchedCommit]],
      ]),
    ),
  );
  assert.equal(changeBase, dispatchedCommit);
  assert.deepEqual(asked, [acceptedCommit, reworked, dispatchedCommit]);
});

test("a source no work of the ticket produced is where its change started", async () => {
  assert.equal(
    (await changeBaseOver(producing(new Map()))).changeBase,
    acceptedCommit,
  );
});

test("a commit two of the ticket's results claim names no base", async () => {
  const { changeBase } = await changeBaseOver(
    producing(
      new Map([
        [acceptedCommit, [dispatchedCommit, asGitObjectId("e".repeat(40))]],
      ]),
    ),
  );
  assert.equal(changeBase, undefined);
});

test("a walk that does not end within its bound names no base", async () => {
  let produced = 0;
  const { changeBase, asked } = await changeBaseOver(() => {
    produced += 1;
    return [asGitObjectId(produced.toString(16).padStart(40, "0"))];
  });
  assert.equal(changeBase, undefined);
  assert.equal(asked.length, changeBaseStepsMax + 1);
});

test("a ticket whose source names no repository has nothing for a bundle to name", async () => {
  assert.equal(
    await spawningFrom({}).spawnSource({
      partition,
      ticket: 1,
      source: unsourcedTicketReference,
      kind: "Work",
    }),
    undefined,
  );
});

test("a reference no row carries answers the same nothing", async () => {
  assert.equal(
    await spawningFrom(undefined).spawnSource({
      partition,
      ticket: 1,
      source: acceptedReference,
      kind: "Evaluation",
    }),
    undefined,
  );
});

const landedBase = asGitObjectId("9".repeat(40));

async function landedChangeBase(
  kind: "Work" | "Evaluation",
  answer: CommitAncestry | Error,
): Promise<{
  changeBase: string | undefined;
  questions: readonly CommitAncestryQuestion[];
}> {
  const questions: CommitAncestryQuestion[] = [];
  const sourced = await spawningFrom(
    { repository: asRepositoryId("work-repository"), commit: acceptedCommit },
    acceptedOnce,
    [],
    { base: landedBase, answer, questions },
  ).spawnSource({ partition, ticket: 1, source: acceptedReference, kind });
  return { changeBase: sourced?.changeBase, questions };
}

test("an evaluation of a commit holding the failed landing's base starts its change there", async () => {
  const { changeBase, questions } = await landedChangeBase(
    "Evaluation",
    "Ancestor",
  );
  assert.equal(changeBase, landedBase);
  assert.deepEqual(
    questions.map((question) => [
      question.repository.repository,
      question.candidate,
      question.tip,
    ]),
    [["work-repository", landedBase, acceptedCommit]],
  );
});

test("a later work cycle at a commit holding the failed landing's base starts its change there", async () => {
  assert.equal(
    (await landedChangeBase("Work", "Ancestor")).changeBase,
    landedBase,
  );
});

test("a commit not holding the failed landing's base keeps the walked-back base", async () => {
  assert.equal(
    (await landedChangeBase("Evaluation", "NotAncestor")).changeBase,
    dispatchedCommit,
  );
});

test("a commit whose ancestry is unknown keeps the walked-back base", async () => {
  assert.equal(
    (await landedChangeBase("Evaluation", "Unknown")).changeBase,
    dispatchedCommit,
  );
});

const acceptedTree = asGitObjectId("e".repeat(40));

async function treedSpawn(
  kind: "Work" | "Evaluation",
  answer: GitObjectId | undefined | Error,
  bound = true,
): Promise<{
  expectedTree: string | undefined;
  asked: readonly string[];
}> {
  const asked: string[] = [];
  const sourced = await executionSourceObservation(
    {
      binding: (asking, repository) =>
        Promise.resolve(
          bound
            ? {
                partition: asking,
                repository: repository ?? asRepositoryId("project-default"),
                recoveryEpoch: asRecoveryEpoch("epoch"),
              }
            : undefined,
        ),
    },
    {
      observeTarget: () => {
        throw new Error("mutable Git must not be observed");
      },
    },
    {
      workSource: () =>
        Promise.resolve({ manifests: [asResultManifestId("manifest-one")] }),
      ticketSource: () =>
        Promise.resolve({
          repository: asRepositoryId("work-repository"),
          commit: acceptedCommit,
        }),
      workResultBases: (_partition, _ticket, commit) =>
        Promise.resolve(acceptedOnce(commit)),
      failedLandingBase: () => Promise.resolve(undefined),
    },
    {
      ...noAncestry,
      tree: (question) => {
        asked.push(question.commit);
        return answer instanceof Error
          ? Promise.reject(answer)
          : Promise.resolve(answer);
      },
    },
  ).spawnSource({ partition, ticket: 1, source: acceptedReference, kind });
  return { expectedTree: sourced?.expectedTree, asked };
}

test("an evaluation is bound to the tree of the commit it judges", async () => {
  assert.deepEqual(await treedSpawn("Evaluation", acceptedTree), {
    expectedTree: acceptedTree,
    asked: [acceptedCommit],
  });
});

test("a work cycle is bound to no tree and asks for none", async () => {
  assert.deepEqual(await treedSpawn("Work", acceptedTree), {
    expectedTree: undefined,
    asked: [],
  });
});

test("an evaluation whose commit's tree cannot be read, or whose binding is gone, is bound to none", async () => {
  for (const unreadable of [undefined, new Error("the scratch is full")])
    assert.equal(
      (await treedSpawn("Evaluation", unreadable)).expectedTree,
      undefined,
    );
  assert.deepEqual(await treedSpawn("Evaluation", acceptedTree, false), {
    expectedTree: undefined,
    asked: [],
  });
});

test("a commit whose ancestry question rejects keeps the walked-back base", async () => {
  assert.equal(
    (
      await landedChangeBase(
        "Evaluation",
        new Error("the credential source raised"),
      )
    ).changeBase,
    dispatchedCommit,
  );
});

const stackedCommit = asGitObjectId("5".repeat(40));
const stackedTree = asGitObjectId("6".repeat(40));

function stackingAnswering(
  answer: StackSpawned,
  asked: unknown[] = [],
): EvaluationStackSpawn {
  return {
    spawned: (input) => {
      asked.push(input);
      return Promise.resolve(answer);
    },
  };
}

const acceptedAtWorkHistory: ExecutionSourceHistoryPort = {
  workSource: () =>
    Promise.resolve({ manifests: [asResultManifestId("manifest-one")] }),
  ticketSource: () =>
    Promise.resolve({
      repository: asRepositoryId("work-repository"),
      commit: acceptedCommit,
      ref: asGitRefName("refs/heads/work"),
    }),
  workResultBases: (_partition, _ticket, commit) =>
    Promise.resolve(acceptedOnce(commit)),
  failedLandingBase: () => Promise.resolve(undefined),
};

function spawnStacked(
  kind: "Work" | "Evaluation",
  stacking: EvaluationStackSpawn,
  cycle: number | null = 3,
  deferredPasses?: number,
) {
  return executionSourceObservation(
    {
      binding: (asking, repository) =>
        Promise.resolve({
          partition: asking,
          repository: repository ?? asRepositoryId("project-default"),
          recoveryEpoch: asRecoveryEpoch("epoch"),
        }),
    },
    {
      observeTarget: () => {
        throw new Error("mutable Git must not be observed");
      },
    },
    acceptedAtWorkHistory,
    { ...noAncestry, tree: () => Promise.resolve(acceptedTree) },
    stacking,
  ).spawnSource({
    partition,
    ticket: 1,
    source: acceptedReference,
    kind,
    ...(cycle === null ? {} : { cycle }),
    ...(deferredPasses === undefined ? {} : { deferredPasses }),
  });
}

const stackedRecord: EvaluationStack = {
  ticket: asTicketId(1),
  cycle: 3,
  repository: "work-repository",
  target: "refs/heads/main",
  tip: asGitObjectId("a".repeat(40)),
  beneath: [{ ticket: asTicketId(9), commit: asGitObjectId("9".repeat(40)) }],
  stackCommit: stackedCommit,
  stackTree: stackedTree,
};

const stackRead: StackSpawned = { stack: "Stack", record: stackedRecord };

test("an evaluation over a stack runs on the stack's commit and ref, bound to the stack's tree", async () => {
  const asked: unknown[] = [];
  const sourced = await spawnStacked(
    "Evaluation",
    stackingAnswering(stackRead, asked),
    3,
    4,
  );
  assert.deepEqual(sourced?.target, {
    commit: stackedCommit,
    ref: "refs/heads/chuggy/stack/1/3",
  });
  assert.equal(sourced?.expectedTree, stackedTree);
  assert.deepEqual(sourced?.stack, { record: stackedRecord });
  assert.equal(sourced?.stackPending, undefined);
  assert.deepEqual(asked, [
    { partition, ticket: 1, cycle: 3, deferredPasses: 4 },
  ]);
});

test("an evaluation decided unstacked runs on the accepted commit, bound to its tree, exactly as before", async () => {
  const sourced = await spawnStacked(
    "Evaluation",
    stackingAnswering({ stack: "Unstacked" }),
  );
  assert.deepEqual(sourced?.target, {
    commit: acceptedCommit,
    ref: "refs/heads/work",
  });
  assert.equal(sourced?.expectedTree, acceptedTree);
  assert.equal(sourced?.stack, undefined);
  assert.equal(sourced?.stackPending, undefined);
});

test("an evaluation whose stack is not yet prepared is marked pending", async () => {
  const sourced = await spawnStacked(
    "Evaluation",
    stackingAnswering({ stack: "Pending" }),
  );
  assert.equal(sourced?.stackPending, true);
  assert.equal(sourced?.stack, undefined);
});

test("only an evaluation told its cycle reads a stack", async () => {
  const asked: unknown[] = [];
  const stacking = stackingAnswering(stackRead, asked);
  assert.equal((await spawnStacked("Work", stacking))?.stack, undefined);
  assert.equal(
    (await spawnStacked("Evaluation", stacking, null))?.stack,
    undefined,
  );
  assert.deepEqual(asked, []);
});

const landedTip = asGitObjectId("7".repeat(40));
const landedIdentity = "8".repeat(40);

interface IdentifiedSpawn {
  readonly kind?: "Work" | "Evaluation";
  readonly identity?: string | undefined | Error;
  readonly target?: TargetObserved | Error;
  readonly brief?: Pick<DraftBrief, "branch" | "finalization"> | null;
  readonly stacking?: EvaluationStackSpawn;
  readonly bound?: boolean;
}

function identifiedBriefs(
  brief: Pick<DraftBrief, "branch" | "finalization"> | null,
): TicketBriefPort {
  return {
    brief: () =>
      Promise.resolve(
        brief === null
          ? undefined
          : {
              intent: asBriefIntent("Pin the change."),
              links: [],
              images: [],
              checks: [],
              ...brief,
            },
      ),
  };
}

async function identifiedSpawn(given: IdentifiedSpawn = {}) {
  const observed: (string | undefined)[] = [];
  const asked: ChangeIdentityQuestion[] = [];
  const target = given.target ?? {
    observed: "Target",
    target: { ref: asGitRefName("refs/heads/main"), commit: landedTip },
  };
  const identity = "identity" in given ? given.identity : landedIdentity;
  const sourced = await executionSourceObservation(
    {
      binding: (asking, repository) =>
        Promise.resolve(
          given.bound === false
            ? undefined
            : {
                partition: asking,
                repository: repository ?? asRepositoryId("project-default"),
                recoveryEpoch: asRecoveryEpoch("epoch"),
              },
        ),
    },
    {
      observeTarget: (binding) => {
        observed.push(binding.targetRef);
        return target instanceof Error
          ? Promise.reject(target)
          : Promise.resolve(target);
      },
    },
    acceptedAtWorkHistory,
    {
      ...noAncestry,
      tree: () => Promise.resolve(acceptedTree),
      changeIdentity: (question) => {
        asked.push(question);
        return identity instanceof Error
          ? Promise.reject(identity)
          : Promise.resolve(identity);
      },
    },
    given.stacking,
    identifiedBriefs(given.brief === undefined ? {} : given.brief),
  ).spawnSource({
    partition,
    ticket: 1,
    source: acceptedReference,
    kind: given.kind ?? "Evaluation",
    cycle: 3,
  });
  return { sourced, observed, asked };
}

test("an evaluation pins the identity of its work commit over the tip of the repository's default", async () => {
  const { sourced, observed, asked } = await identifiedSpawn({
    brief: { branch: asGitRefName("refs/heads/work") },
  });
  assert.equal(sourced?.changeIdentity, landedIdentity);
  assert.deepEqual(observed, [undefined]);
  assert.deepEqual(
    asked.map(({ work, target }) => ({ work, target })),
    [{ work: acceptedCommit, target: landedTip }],
  );
  assert.equal(asked[0]?.repository.repository, "work-repository");
});

test("the target a change is read over is the reference its finalization names, and never its work's branch", async () => {
  const release = asGitRefName("refs/heads/release");
  for (const finalization of [
    { kind: "GitMerge", mode: "Push", policy: "Direct", target: release },
    { kind: "PullRequest", target: release },
  ] as const) {
    const { observed } = await identifiedSpawn({
      brief: { branch: asGitRefName("refs/heads/work"), finalization },
    });
    assert.deepEqual(observed, [release], finalization.kind);
  }
  assert.deepEqual((await identifiedSpawn({ brief: null })).observed, [
    undefined,
  ]);
});

test("a stacked evaluation pins the identity of the ticket's own work commit", async () => {
  const { sourced, asked } = await identifiedSpawn({
    stacking: stackingAnswering(stackRead),
  });
  assert.equal(sourced?.target.commit, stackedCommit);
  assert.equal(sourced?.changeIdentity, landedIdentity);
  assert.deepEqual(
    asked.map(({ work }) => work),
    [acceptedCommit],
  );
});

test("a work cycle pins no change identity and reads no remote for one", async () => {
  const { sourced, observed, asked } = await identifiedSpawn({ kind: "Work" });
  assert.equal(sourced?.changeIdentity, undefined);
  assert.deepEqual(observed, []);
  assert.deepEqual(asked, []);
});

test("an identity that cannot be read leaves the spawn without one and otherwise unchanged", async () => {
  const { sourced: read } = await identifiedSpawn();
  const { changeIdentity, ...rest } = read ?? {};
  assert.equal(changeIdentity, landedIdentity);
  const unreadable: readonly IdentifiedSpawn[] = [
    { identity: undefined },
    { identity: new Error("the scratch is full") },
    { target: { observed: "Unreadable", evidence: "RefUnreadable" } },
    { target: new Error("the credential source raised") },
  ];
  for (const given of unreadable)
    assert.deepEqual((await identifiedSpawn(given)).sourced, rest);
  const unbound = await identifiedSpawn({ bound: false });
  assert.equal(unbound.sourced?.changeIdentity, undefined);
  assert.deepEqual(unbound.asked, []);
});
