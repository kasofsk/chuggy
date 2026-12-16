import type {
  CommitAncestry,
  CommitAncestryPort,
  CommitAncestryQuestion,
} from "./commitAncestry.ts";
import type { RepositoryId } from "./finalizer.ts";

export type ActionReachAncestryDecided = Exclude<CommitAncestry, "Unknown">;

export interface ActionReachAncestryOptions {
  readonly port: CommitAncestryPort;
  readonly monotonicNowMs: () => number;
  readonly decidedMax?: number;
  readonly undecidedMax?: number;
  readonly undecidedRepositoryMax?: number;
  readonly undecidedWaitSecs?: number;
  readonly asksInFlightMax?: number;
}

export const actionReachAncestryDefaults = {
  decidedMax: 4096,
  undecidedMax: 64,
  undecidedRepositoryMax: 32,
  undecidedWaitSecs: 30,
  asksInFlightMax: 4,
} as const;

export interface ActionReachAncestryAsked {
  readonly put: boolean;
  readonly answer: Promise<CommitAncestry>;
}

export interface ActionReachAncestry {
  decided(
    question: CommitAncestryQuestion,
  ): ActionReachAncestryDecided | undefined;
  ask(question: CommitAncestryQuestion): ActionReachAncestryAsked;
}

export interface ActionReachAncestryReading {
  readonly bound: Promise<"Unknown">;
  asksLeft: number;
  timePassed: boolean;
}

export async function actionReachAncestryAnswer(
  ancestry: ActionReachAncestry,
  reading: ActionReachAncestryReading,
  question: CommitAncestryQuestion,
): Promise<CommitAncestry> {
  const decided = ancestry.decided(question);
  if (decided !== undefined) return decided;
  if (reading.timePassed || reading.asksLeft < 1) return "Unknown";
  const asked = ancestry.ask(question);
  if (asked.put) reading.asksLeft -= 1;
  return Promise.race([asked.answer, reading.bound]);
}

interface ActionReachAncestryWait {
  readonly repository: RepositoryId;
  readonly endsMs: number;
}

interface ActionReachAncestryAsking {
  readonly repository: RepositoryId;
  readonly asked: Promise<CommitAncestry>;
}

interface ActionReachAncestryState {
  readonly port: CommitAncestryPort;
  readonly monotonicNowMs: () => number;
  readonly decided: Map<string, ActionReachAncestryDecided>;
  readonly waits: Map<string, ActionReachAncestryWait>;
  readonly asking: Map<string, ActionReachAncestryAsking>;
  readonly decidedMax: number;
  readonly undecidedMax: number;
  readonly undecidedRepositoryMax: number;
  readonly undecidedWaitSecs: number;
  readonly asksInFlightMax: number;
}

function actionReachAncestryKey(question: CommitAncestryQuestion): string {
  return `${question.candidate} ${question.tip} ${question.repository.repository}`;
}

function actionReachAncestryKept(
  own: ActionReachAncestryState,
  key: string,
  answer: ActionReachAncestryDecided,
): void {
  if (own.decided.size >= own.decidedMax) {
    const first = own.decided.keys().next();
    if (first.done !== true) own.decided.delete(first.value);
  }
  own.decided.set(key, answer);
}

function actionReachAncestryWaitsPassed(own: ActionReachAncestryState): void {
  const nowMs = own.monotonicNowMs();
  for (const [key, { endsMs }] of own.waits)
    if (endsMs <= nowMs) own.waits.delete(key);
}

function actionReachAncestryUndecidedFull(
  own: ActionReachAncestryState,
  repository: RepositoryId,
): boolean {
  const undecided = [...own.waits.values(), ...own.asking.values()];
  const ofRepository = undecided.filter(
    (each) => each.repository === repository,
  );
  return (
    undecided.length >= own.undecidedMax ||
    ofRepository.length >= own.undecidedRepositoryMax
  );
}

async function actionReachAncestryPut(
  own: ActionReachAncestryState,
  question: CommitAncestryQuestion,
): Promise<CommitAncestry> {
  try {
    return await own.port.ancestry(question);
  } catch {
    return "Unknown";
  }
}

function actionReachAncestryAnswered(
  own: ActionReachAncestryState,
  key: string,
  repository: RepositoryId,
  answer: CommitAncestry,
): CommitAncestry {
  own.asking.delete(key);
  if (answer === "Unknown")
    own.waits.set(key, {
      repository,
      endsMs: own.monotonicNowMs() + own.undecidedWaitSecs * 1000,
    });
  else actionReachAncestryKept(own, key, answer);
  return answer;
}

function actionReachAncestryAsk(
  own: ActionReachAncestryState,
  question: CommitAncestryQuestion,
): ActionReachAncestryAsked {
  const key = actionReachAncestryKey(question);
  const { repository } = question.repository;
  const decided = own.decided.get(key);
  if (decided !== undefined)
    return { put: false, answer: Promise.resolve(decided) };
  const joined = own.asking.get(key);
  if (joined !== undefined) return { put: false, answer: joined.asked };
  actionReachAncestryWaitsPassed(own);
  if (
    own.waits.has(key) ||
    actionReachAncestryUndecidedFull(own, repository) ||
    own.asking.size >= own.asksInFlightMax
  )
    return { put: false, answer: Promise.resolve("Unknown") };
  const asked = actionReachAncestryPut(own, question).then((answer) =>
    actionReachAncestryAnswered(own, key, repository, answer),
  );
  own.asking.set(key, { repository, asked });
  return { put: true, answer: asked };
}

export function actionReachAncestry(
  options: ActionReachAncestryOptions,
): ActionReachAncestry {
  const resolved = { ...actionReachAncestryDefaults, ...options };
  for (const bound of [
    resolved.decidedMax,
    resolved.undecidedMax,
    resolved.undecidedRepositoryMax,
    resolved.undecidedWaitSecs,
    resolved.asksInFlightMax,
  ]) {
    if (!Number.isSafeInteger(bound) || bound <= 0)
      throw new RangeError(
        "action reach ancestry: a bound or a wait is not a positive integer",
      );
  }
  const own: ActionReachAncestryState = {
    port: resolved.port,
    monotonicNowMs: resolved.monotonicNowMs,
    decided: new Map(),
    waits: new Map(),
    asking: new Map(),
    decidedMax: resolved.decidedMax,
    undecidedMax: resolved.undecidedMax,
    undecidedRepositoryMax: resolved.undecidedRepositoryMax,
    undecidedWaitSecs: resolved.undecidedWaitSecs,
    asksInFlightMax: resolved.asksInFlightMax,
  };
  return {
    decided: (question) => own.decided.get(actionReachAncestryKey(question)),
    ask: (question) => actionReachAncestryAsk(own, question),
  };
}
