import { assertNever } from "../domain/assertNever.ts";
import type { allActionReaches } from "../contract/actionReach.ts";
import type { ActionReportOutcome } from "./actionReport.ts";
import type { CommitAncestry } from "./commitAncestry.ts";
import type { GitObjectId } from "./finalizer.ts";
import type { PublicInstant } from "./publicResource.ts";

export type ActionReach = (typeof allActionReaches)[number];

export const actionReachEarlierSuccessesMax = 16;

export const actionReachEarlierRowsMax = 256;

export const actionReachEarlierReadMax = actionReachEarlierRowsMax + 1;

export interface ActionReachObservation {
  readonly ordinal: number;
  readonly outcome: ActionReportOutcome;
  readonly commit: GitObjectId;
  readonly observedAt?: PublicInstant;
  readonly receivedAt: PublicInstant;
  readonly detail?: string;
  readonly link?: string;
}

export interface ActionReachNewest {
  readonly success?: ActionReachObservation;
  readonly report?: ActionReachObservation;
}

export interface ActionReachEarlierSuccess {
  readonly observation: ActionReachObservation;
  readonly sinceLanded: boolean;
}

export interface ActionReachView {
  readonly newest: ActionReachNewest;
  readonly earlier: readonly ActionReachEarlierSuccess[] | undefined;
  readonly answers: ReadonlyMap<GitObjectId, CommitAncestry>;
}

export type ActionReachMark =
  | {
      readonly reach: "Reached" | "Failed" | "RolledBack";
      readonly observation: ActionReachObservation;
    }
  | { readonly reach: "NotYet" | "Unknown" };

export type ActionReachNext =
  | { readonly next: "Ask"; readonly tip: GitObjectId }
  | {
      readonly next: "ReadEarlier";
      readonly beneath: number;
      readonly count: number;
    }
  | { readonly next: "Marked"; readonly mark: ActionReachMark };

function actionReachViewAsserted(view: ActionReachView): void {
  const { success, report } = view.newest;
  const newestSucceeded = report?.outcome === "Succeeded";
  if (
    (report === undefined && success !== undefined) ||
    (success !== undefined && success.outcome !== "Succeeded") ||
    (newestSucceeded && success?.ordinal !== report.ordinal) ||
    (!newestSucceeded &&
      success !== undefined &&
      report !== undefined &&
      success.ordinal >= report.ordinal)
  )
    throw new RangeError("action reach: the newest reports are not one log's");
  const earlier = view.earlier ?? [];
  if (earlier.length > actionReachEarlierReadMax)
    throw new RangeError("action reach: more successes than a reading reads");
  let beneath = success?.ordinal ?? 0;
  for (const { observation } of earlier) {
    if (observation.outcome !== "Succeeded" || observation.ordinal >= beneath)
      throw new RangeError("action reach: the earlier successes are not so");
    beneath = observation.ordinal;
  }
}

function actionReachWeighed(
  view: ActionReachView,
  observation: ActionReachObservation,
  reach: "Reached" | "Failed" | "RolledBack",
): ActionReachNext | undefined {
  const answer = view.answers.get(observation.commit);
  switch (answer) {
    case undefined:
      return { next: "Ask", tip: observation.commit };
    case "Ancestor":
      return { next: "Marked", mark: { reach, observation } };
    case "Unknown":
      return { next: "Marked", mark: { reach: "Unknown" } };
    case "NotAncestor":
      return undefined;
    default:
      return assertNever(answer);
  }
}

function actionReachWalked(
  view: ActionReachView,
  earlier: readonly ActionReachEarlierSuccess[],
  before: readonly GitObjectId[],
): ActionReachNext {
  const weighed = new Set(before);
  const weighedMax = weighed.size + actionReachEarlierSuccessesMax;
  for (const { observation, sinceLanded } of earlier.slice(
    0,
    actionReachEarlierRowsMax,
  )) {
    if (!sinceLanded || weighed.has(observation.commit)) continue;
    if (weighed.size >= weighedMax)
      return { next: "Marked", mark: { reach: "Unknown" } };
    const rolledBack = actionReachWeighed(view, observation, "RolledBack");
    if (rolledBack !== undefined) return rolledBack;
    weighed.add(observation.commit);
  }
  const past = earlier[actionReachEarlierRowsMax];
  return {
    next: "Marked",
    mark: { reach: past?.sinceLanded === true ? "Unknown" : "NotYet" },
  };
}

export function actionReachNext(view: ActionReachView): ActionReachNext {
  actionReachViewAsserted(view);
  const { success, report } = view.newest;
  const reached =
    success === undefined
      ? undefined
      : actionReachWeighed(view, success, "Reached");
  if (reached !== undefined) return reached;
  const failure = report?.outcome === "Failed" ? report : undefined;
  const failed =
    failure === undefined
      ? undefined
      : actionReachWeighed(view, failure, "Failed");
  if (failed !== undefined) return failed;
  if (success === undefined)
    return { next: "Marked", mark: { reach: "NotYet" } };
  if (view.earlier === undefined)
    return {
      next: "ReadEarlier",
      beneath: success.ordinal,
      count: actionReachEarlierReadMax,
    };
  return actionReachWalked(
    view,
    view.earlier,
    failure === undefined ? [success.commit] : [success.commit, failure.commit],
  );
}
