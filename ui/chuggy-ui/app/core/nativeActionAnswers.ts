import {
  approvalFeedbackCharsMax,
  isApprovalFeedback,
  outputPreviewBytesMax,
} from "../../../../src/contract/http.ts";
import { nativeActionKindResolutions } from "../../../../src/contract/rosters.ts";
import type { NativeActionResolution } from "../../../../src/contract/rosters.ts";
import type { NativeActionResponse } from "../../../../src/contract/responses.ts";

import type { TicketAction, TicketActionName } from "./ticketActions.ts";

export function nativeActionAnswerName(
  resolution: NativeActionResolution,
): TicketActionName {
  switch (resolution) {
    case "Resume":
      return "Resume";
    case "Revoke":
      return "Revoke";
    case "Approve":
      return "ApproveEvaluation";
    case "Reject":
      return "Reject";
  }
}

export function nativeActionOffered(action: NativeActionResponse): boolean {
  switch (action.kind) {
    case "EvaluationApproval":
      return action.answerable;
    case "TicketEscalation":
      return true;
  }
}

export function nativeActionAnswerApproval(action: TicketActionName): boolean {
  switch (action) {
    case "ApproveEvaluation":
    case "Reject":
      return true;
    case "Dispatch":
    case "Resume":
    case "Revoke":
    case "Release":
      return false;
  }
}

export type NativeActionApproveWithheld =
  "ShownDocumentUnavailable" | "ChangesUnclassified";

export function nativeActionApproveWithheld(
  action: NativeActionResponse,
): NativeActionApproveWithheld | undefined {
  const asks = action.approval;
  if (asks === undefined) return undefined;
  const shown = asks.shown;
  if (
    shown !== undefined &&
    (shown.shown === "Absent" || shown.bytes > outputPreviewBytesMax)
  )
    return "ShownDocumentUnavailable";
  return asks.rule.inForce === "Destructive" &&
    asks.rule.because !== "SummaryDestructive"
    ? "ChangesUnclassified"
    : undefined;
}

export function nativeActionAnswers(
  action: NativeActionResponse,
): readonly TicketAction[] {
  if (!nativeActionOffered(action)) return [];
  const kind = action.kind;
  const resolutions: readonly NativeActionResolution[] =
    nativeActionKindResolutions[kind];
  const withheld = nativeActionApproveWithheld(action) !== undefined;
  return resolutions
    .filter(
      (resolution) =>
        action.admits.includes(resolution) &&
        !(withheld && resolution === "Approve"),
    )
    .map((resolution) => ({
      action: nativeActionAnswerName(resolution),
      mutation: {
        mutation: "ResolveNativeAction",
        action: action.action,
        authorizingSequence: action.authorizingSequence,
        resolution,
      },
    }));
}

export function nativeActionsAnswers(
  actions: readonly NativeActionResponse[],
): readonly TicketAction[] {
  return actions.flatMap((action) => nativeActionAnswers(action));
}

export function nativeActionAnswerKey(offer: TicketAction): string {
  return offer.mutation.mutation === "ResolveNativeAction"
    ? `${offer.mutation.action}/${offer.action}`
    : offer.action;
}

export function approvalFeedbackClamped(typed: string): string {
  return typed.slice(0, approvalFeedbackCharsMax);
}

export function approvalAnswerSendable(
  action: TicketActionName,
  typed: string,
): boolean {
  const feedback = typed.trim();
  if (feedback === "") return action !== "Reject";
  return isApprovalFeedback(feedback);
}

export function approvalAnswerWith(
  offer: TicketAction,
  typed: string,
): TicketAction {
  const feedback = typed.trim();
  if (offer.mutation.mutation !== "ResolveNativeAction" || feedback === "")
    return offer;
  return { ...offer, mutation: { ...offer.mutation, feedback } };
}
