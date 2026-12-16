import { assertNever } from "../../domain/assertNever.ts";
import type {
  ChangeIdentity,
  ChangeIdentityPort,
  ChangeIdentityQuestion,
} from "../../interpreter/changeIdentity.ts";
import type {
  CommitAncestry,
  CommitAncestryPort,
  CommitAncestryQuestion,
} from "../../interpreter/commitAncestry.ts";
import type {
  CommitTreePort,
  CommitTreeQuestion,
} from "../../interpreter/commitTree.ts";
import type {
  GitObjectId,
  RepositoryCredential,
  RepositoryCredentialPort,
  RepositoryId,
} from "../../interpreter/finalizer.ts";
import { gitChangeIdentityRead } from "./gitChangeIdentity.ts";
import { gitTimeoutMs, type GitEnvironment } from "./gitRun.ts";
import {
  scratchFetchHistory,
  scratchCommitShape,
  scratchHoldsHistory,
  scratchNamesCommit,
  scratchOpen,
  scratchReaches,
  scratchWalksHistory,
  type GitCommitIdentity,
  type GitScratch,
  type ScratchFound,
} from "./gitScratch.ts";

export interface GitCommitAncestryOptions {
  readonly scratchDirectory: string;
  readonly identity: GitCommitIdentity;
  readonly environment: GitEnvironment;
  readonly credentials: RepositoryCredentialPort;
  readonly credentialUsername?: string;
  readonly localTimeoutSecsMax?: number;
  readonly localTimeoutMsMax?: number;
  readonly remoteTimeoutSecsMax?: number;
  readonly remoteTimeoutMsMax?: number;
  readonly answerTimeoutSecsMax?: number;
  readonly answerTimeoutMsMax?: number;
  readonly fetchesInFlightMax?: number;
  readonly fetchWaitersMax?: number;
  readonly refetchWaitSecs?: number;
  readonly refetchWaitsMax?: number;
  readonly monotonicNowMs?: () => number;
}

export const gitCommitAncestryDefaults = {
  credentialUsername: "chuggy",
  localTimeoutSecsMax: 5,
  remoteTimeoutSecsMax: 300,
  answerTimeoutSecsMax: 10,
  fetchesInFlightMax: 4,
  fetchWaitersMax: 100,
  refetchWaitSecs: 300,
  refetchWaitsMax: 1000,
  monotonicNowMs: (): number => performance.now(),
} as const;

type GitCommitAncestryBound = Promise<undefined>;

interface GitCommitAncestryWaiter {
  readonly ended: (landed: boolean) => void;
  readonly raised: (failure: unknown) => void;
}

interface GitCommitAncestryFlight {
  readonly tip: GitObjectId;
  readonly waiters: Set<GitCommitAncestryWaiter>;
}

interface GitCommitAncestryState {
  readonly scratch: GitScratch;
  readonly credentials: RepositoryCredentialPort;
  readonly flights: Map<RepositoryId, GitCommitAncestryFlight>;
  readonly refetchWaits: Map<string, number>;
  readonly fetchesInFlightMax: number;
  readonly fetchWaitersMax: number;
  readonly answerTimeoutMsMax: number;
  readonly refetchWaitSecs: number;
  readonly refetchWaitsMax: number;
  readonly monotonicNowMs: () => number;
}

async function gitCommitAncestryBounded<Value>(
  timeoutMsMax: number,
  waits: (bound: GitCommitAncestryBound) => Promise<Value>,
): Promise<Value> {
  const bound = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => {
    bound.resolve(undefined);
  }, timeoutMsMax);
  try {
    return await waits(bound.promise);
  } finally {
    clearTimeout(timer);
  }
}

async function gitCommitAncestryFetchWith(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
  credential: RepositoryCredential | undefined,
  timeoutMsMax: number,
): Promise<boolean> {
  const repository = question.repository.repository;
  await scratchFetchHistory(
    own.scratch,
    repository,
    credential,
    question.tip,
    timeoutMsMax,
  );
  const held = await scratchHoldsHistory(own.scratch, repository, question.tip);
  return held === "Yes";
}

async function gitCommitAncestryFetch(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
): Promise<boolean> {
  const timeoutMsMax = own.scratch.options.remoteTimeoutMsMax;
  const beganMs = own.monotonicNowMs();
  const resolved = await gitCommitAncestryBounded(timeoutMsMax, (bound) =>
    Promise.race([own.credentials.credential(question.repository), bound]),
  );
  if (resolved === undefined) return false;
  const transferTimeoutMsMax = timeoutMsMax - (own.monotonicNowMs() - beganMs);
  switch (resolved.resolved) {
    case "Credential":
      return gitCommitAncestryFetchWith(
        own,
        question,
        resolved.credential,
        transferTimeoutMsMax,
      );
    case "Denied":
      return gitCommitAncestryFetchWith(
        own,
        question,
        undefined,
        transferTimeoutMsMax,
      );
    case "Unavailable":
      return false;
    default:
      return assertNever(resolved);
  }
}

function gitCommitAncestryRefetchKey(question: CommitAncestryQuestion): string {
  return `${question.tip} ${question.repository.repository}`;
}

function gitCommitAncestryRefetchWaits(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
): boolean {
  const endsMs = own.refetchWaits.get(gitCommitAncestryRefetchKey(question));
  return endsMs !== undefined && own.monotonicNowMs() < endsMs;
}

function gitCommitAncestryRefetchWaitBegins(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
): void {
  const key = gitCommitAncestryRefetchKey(question);
  own.refetchWaits.delete(key);
  if (own.refetchWaits.size >= own.refetchWaitsMax) {
    const first = own.refetchWaits.keys().next();
    if (first.done !== true) own.refetchWaits.delete(first.value);
  }
  own.refetchWaits.set(key, own.monotonicNowMs() + own.refetchWaitSecs * 1000);
}

function gitCommitAncestryFlight(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
): GitCommitAncestryFlight | undefined {
  const repository = question.repository.repository;
  if (own.flights.size >= own.fetchesInFlightMax) return undefined;
  const flight: GitCommitAncestryFlight = {
    tip: question.tip,
    waiters: new Set(),
  };
  const ends = (tell: (waiter: GitCommitAncestryWaiter) => void): void => {
    own.flights.delete(repository);
    flight.waiters.forEach(tell);
  };
  own.flights.set(repository, flight);
  gitCommitAncestryFetch(own, question).then(
    (landed) => {
      if (!landed) gitCommitAncestryRefetchWaitBegins(own, question);
      ends((waiter) => {
        waiter.ended(landed);
      });
    },
    (failure: unknown) => {
      ends((waiter) => {
        waiter.raised(failure);
      });
    },
  );
  return flight;
}

function gitCommitAncestryWaits(
  own: GitCommitAncestryState,
  flight: GitCommitAncestryFlight,
  asker: GitCommitAncestryBound,
): Promise<boolean | undefined> {
  if (flight.waiters.size >= own.fetchWaitersMax)
    return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const waiter: GitCommitAncestryWaiter = { ended: resolve, raised: reject };
    flight.waiters.add(waiter);
    void asker.then(() => {
      flight.waiters.delete(waiter);
      resolve(undefined);
    });
  });
}

function gitCommitAncestryRead(
  asker: GitCommitAncestryBound,
  found: Promise<ScratchFound>,
): Promise<ScratchFound> {
  return Promise.race([found, asker.then((): ScratchFound => "Unread")]);
}

async function gitCommitAncestryHeld(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
  asker: GitCommitAncestryBound,
): Promise<boolean> {
  const repository = question.repository.repository;
  let flight = own.flights.get(repository);
  if (flight?.tip !== question.tip) {
    const held = await gitCommitAncestryRead(
      asker,
      scratchHoldsHistory(own.scratch, repository, question.tip),
    );
    if (held !== "No") return held === "Yes";
    if (gitCommitAncestryRefetchWaits(own, question)) return false;
    flight =
      own.flights.get(repository) ?? gitCommitAncestryFlight(own, question);
    if (flight === undefined) return false;
  }
  const landed = await gitCommitAncestryWaits(own, flight, asker);
  if (landed === undefined) return false;
  if (flight.tip === question.tip) return landed;
  return gitCommitAncestryHeld(own, question, asker);
}

async function gitCommitAncestryDecide(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
  asker: GitCommitAncestryBound,
): Promise<CommitAncestry> {
  const { candidate, tip } = question;
  if (candidate.length !== tip.length) return "Unknown";
  const { scratch } = own;
  const repository = question.repository.repository;
  const named = await gitCommitAncestryRead(
    asker,
    scratchNamesCommit(scratch, repository, candidate),
  );
  const reached =
    named === "Yes"
      ? await gitCommitAncestryRead(
          asker,
          scratchReaches(scratch, repository, candidate, tip),
        )
      : named;
  switch (reached) {
    case "Yes":
      return "Ancestor";
    case "Unread":
      return "Unknown";
    case "No": {
      const walked = await gitCommitAncestryRead(
        asker,
        scratchWalksHistory(scratch, repository, tip),
      );
      return walked === "Yes" ? "NotAncestor" : "Unknown";
    }
    default:
      return assertNever(reached);
  }
}

async function gitCommitAncestryAnswer(
  own: GitCommitAncestryState,
  question: CommitAncestryQuestion,
  asker: GitCommitAncestryBound,
): Promise<CommitAncestry> {
  if (!(await gitCommitAncestryHeld(own, question, asker))) return "Unknown";
  return gitCommitAncestryDecide(own, question, asker);
}

async function gitCommitAncestryTree(
  own: GitCommitAncestryState,
  question: CommitTreeQuestion,
  asker: GitCommitAncestryBound,
): Promise<GitObjectId | undefined> {
  const held = await gitCommitAncestryHeld(
    own,
    {
      repository: question.repository,
      candidate: question.commit,
      tip: question.commit,
    },
    asker,
  );
  if (!held) return undefined;
  const shape = await Promise.race([
    scratchCommitShape(
      own.scratch,
      question.repository.repository,
      question.commit,
    ),
    asker.then((): undefined => undefined),
  ]);
  return shape?.tree;
}

async function gitCommitAncestryChangeIdentity(
  own: GitCommitAncestryState,
  question: ChangeIdentityQuestion,
  asker: GitCommitAncestryBound,
): Promise<ChangeIdentity | undefined> {
  for (const commit of [question.work, question.target]) {
    const held = await gitCommitAncestryHeld(
      own,
      { repository: question.repository, candidate: commit, tip: commit },
      asker,
    );
    if (!held) return undefined;
  }
  return Promise.race([
    gitChangeIdentityRead(
      own.scratch,
      question.repository.repository,
      question.work,
      question.target,
    ),
    asker.then((): undefined => undefined),
  ]);
}

export function gitCommitAncestry(
  options: GitCommitAncestryOptions,
): CommitAncestryPort & CommitTreePort & ChangeIdentityPort {
  const resolved = { ...gitCommitAncestryDefaults, ...options };
  const localTimeoutMsMax = gitTimeoutMs(
    options.localTimeoutSecsMax,
    options.localTimeoutMsMax,
    gitCommitAncestryDefaults.localTimeoutSecsMax,
  );
  const remoteTimeoutMsMax = gitTimeoutMs(
    options.remoteTimeoutSecsMax,
    options.remoteTimeoutMsMax,
    gitCommitAncestryDefaults.remoteTimeoutSecsMax,
  );
  const answerTimeoutMsMax = gitTimeoutMs(
    options.answerTimeoutSecsMax,
    options.answerTimeoutMsMax,
    gitCommitAncestryDefaults.answerTimeoutSecsMax,
  );
  for (const bound of [
    resolved.fetchesInFlightMax,
    resolved.fetchWaitersMax,
    resolved.refetchWaitSecs,
    resolved.refetchWaitsMax,
  ]) {
    if (!Number.isSafeInteger(bound) || bound <= 0) {
      throw new RangeError(
        "git commit ancestry: a bound or a wait is not a positive integer",
      );
    }
  }
  const own: GitCommitAncestryState = {
    scratch: scratchOpen({
      directory: resolved.scratchDirectory,
      identity: resolved.identity,
      environment: resolved.environment,
      credentialUsername: resolved.credentialUsername,
      localTimeoutMsMax,
      remoteTimeoutMsMax,
      promotionTimeoutMsMax: remoteTimeoutMsMax,
    }),
    credentials: resolved.credentials,
    flights: new Map(),
    refetchWaits: new Map(),
    fetchesInFlightMax: resolved.fetchesInFlightMax,
    fetchWaitersMax: resolved.fetchWaitersMax,
    answerTimeoutMsMax,
    refetchWaitSecs: resolved.refetchWaitSecs,
    refetchWaitsMax: resolved.refetchWaitsMax,
    monotonicNowMs: resolved.monotonicNowMs,
  };
  return {
    ancestry: (question) =>
      gitCommitAncestryBounded(own.answerTimeoutMsMax, (asker) =>
        gitCommitAncestryAnswer(own, question, asker),
      ),
    tree: (question) =>
      gitCommitAncestryBounded(own.answerTimeoutMsMax, (asker) =>
        gitCommitAncestryTree(own, question, asker),
      ),
    changeIdentity: (question) =>
      gitCommitAncestryBounded(own.answerTimeoutMsMax, (asker) =>
        gitCommitAncestryChangeIdentity(own, question, asker),
      ),
  };
}
