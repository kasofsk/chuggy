import type {
  SessionPlacementResponse,
  ThreadResponse,
  ThreadTurnResponse,
} from "../../../../src/contract/responses.ts";
import { threadTurnsAnsweredMax } from "../../../../src/contract/http.ts";
import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import {
  costAmountFigure,
  durationFigure,
  tokenCountUnitFigure,
} from "./figures.ts";
import type { Figure } from "./figures.ts";
import { failureWords, readFailedLine } from "./failureWords.ts";
import type { PanelState } from "./freshness.ts";
import {
  runnerRouteLabel,
  runnerRouteSourceLabel,
  runnerStandingLabel,
} from "./runners.ts";
import { threadStandingLabel, threadWriting } from "./threads.ts";

export interface ThreadStatusFact {
  readonly term: Copy;
  readonly said: CopyOrData;
}

const threadStatusRunsOn: Copy = { id: "chat-status-runs-on" };

export function threadModel(
  turns: readonly ThreadTurnResponse[],
): string | undefined {
  return turns.findLast((turn) => turn.model !== undefined)?.model;
}

function threadStatusPlacement(
  placement: PanelState<SessionPlacementResponse>,
): readonly ThreadStatusFact[] {
  switch (placement.state) {
    case "Pending":
      return [
        { term: threadStatusRunsOn, said: { id: "chat-status-loading" } },
      ];
    case "Absent":
      return [{ term: threadStatusRunsOn, said: { id: "chat-status-absent" } }];
    case "Failed":
      return [
        {
          term: threadStatusRunsOn,
          said: readFailedLine(undefined, placement.failure),
        },
      ];
    case "Ready": {
      const thread = placement.value.thread;
      return [
        { term: threadStatusRunsOn, said: runnerRouteLabel(thread.route) },
        {
          term: { id: "chat-status-set-by" },
          said: runnerRouteSourceLabel(thread.source),
        },
        ...(thread.route === "Pool"
          ? [
              {
                term: { id: "chat-status-runner" } as const,
                said: runnerStandingLabel(placement.value.runners.mine),
              },
            ]
          : []),
      ];
    }
  }
}

export function threadStatusFacts(
  thread: ThreadResponse | undefined,
  placement: PanelState<SessionPlacementResponse>,
): readonly ThreadStatusFact[] {
  const model = thread === undefined ? undefined : threadModel(thread.turns);
  return [
    {
      term: { id: "chat-status-chat" },
      said:
        thread === undefined
          ? { id: "chat-status-unopened" }
          : threadStandingLabel(thread.state),
    },
    ...threadStatusPlacement(placement),
    {
      term: { id: "chat-status-model" },
      said: model ?? { id: "chat-status-model-none" },
    },
  ];
}

export interface ThreadUsage {
  readonly turns: number;
  readonly tokens: number | undefined;
  readonly costMicros: number | undefined;
  readonly durationMs: number | undefined;
  readonly whole: boolean;
}

function threadUsageAdded(
  sum: number | undefined,
  measured: number | undefined,
): number | undefined {
  return measured === undefined ? sum : (sum ?? 0) + measured;
}

export function threadUsageSummed(
  turns: readonly ThreadTurnResponse[],
  whole: boolean,
): ThreadUsage {
  return turns.reduce<ThreadUsage>(
    (usage, turn) => ({
      ...usage,
      tokens: threadUsageAdded(usage.tokens, turn.tokens),
      costMicros: threadUsageAdded(usage.costMicros, turn.costMicros),
      durationMs: threadUsageAdded(usage.durationMs, turn.durationMs),
    }),
    {
      turns: turns.length,
      tokens: undefined,
      costMicros: undefined,
      durationMs: undefined,
      whole,
    },
  );
}

export const threadUsagePagesMax = 64;

export type ThreadUsagePageRead = (page: {
  readonly before?: number;
  readonly limit: number;
}) => Promise<ApiResult<ThreadResponse>>;

export async function threadUsagePaged(
  read: ThreadUsagePageRead,
): Promise<ApiResult<ThreadUsage>> {
  const turns: ThreadTurnResponse[] = [];
  let before: number | undefined = undefined;
  for (let page = 0; page < threadUsagePagesMax; page += 1) {
    const answered = await read({
      ...(before === undefined ? {} : { before }),
      limit: threadTurnsAnsweredMax,
    });
    if (answered.outcome !== "Ok") return answered;
    turns.push(...answered.value.turns);
    before = answered.value.nextBefore;
    if (before === undefined)
      return { outcome: "Ok", value: threadUsageSummed(turns, true) };
  }
  return { outcome: "Ok", value: threadUsageSummed(turns, false) };
}

export function threadUsageTurnsText(usage: ThreadUsage): Copy {
  const args = { count: usage.turns };
  return usage.whole
    ? { id: "chat-usage-turns", args }
    : { id: "chat-usage-turns-newest", args };
}

export function threadUsageFigures(usage: ThreadUsage): readonly Figure[] {
  return [
    ...(usage.tokens === undefined ? [] : [tokenCountUnitFigure(usage.tokens)]),
    ...(usage.costMicros === undefined
      ? []
      : [costAmountFigure(usage.costMicros)]),
    ...(usage.durationMs === undefined
      ? []
      : [durationFigure(usage.durationMs)]),
  ];
}

export type ThreadClearWithheld = "Answering" | "Unopened";

export function threadClearWithheld(
  thread: Pick<ThreadResponse, "turns">,
  sending: number,
): "Answering" | undefined {
  return sending > 0 || threadWriting(thread) ? "Answering" : undefined;
}

export type ThreadCleared =
  | { readonly cleared: "Closed" }
  | { readonly cleared: "Refused"; readonly failure: ApiFailure }
  | { readonly cleared: "Busy" };

export async function threadClearedThenOpened<T>(
  close: () => Promise<ApiResult<unknown>>,
  open: () => Promise<T>,
): Promise<
  | { readonly cleared: "Refused"; readonly failure: ApiFailure }
  | { readonly cleared: "Closed"; readonly opened: T }
> {
  const closed = await close();
  if (closed.outcome !== "Ok") return { cleared: "Refused", failure: closed };
  return { cleared: "Closed", opened: await open() };
}

export interface ThreadClearedWords {
  readonly word: CopyOrData;
  readonly detail?: CopyOrData;
}

export function threadClearedWord(
  cleared: ThreadCleared | ThreadClearWithheld,
): ThreadClearedWords | undefined {
  if (cleared === "Answering") return { word: { id: "chat-clear-answering" } };
  if (cleared === "Unopened") return { word: { id: "chat-clear-unopened" } };
  switch (cleared.cleared) {
    case "Closed":
      return undefined;
    case "Busy":
      return { word: { id: "chat-clear-busy" } };
    case "Refused":
      return failureWords(cleared.failure);
  }
}
