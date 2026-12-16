import { operationAbandonWords } from "./codeLabels.ts";
import {
  operationRefusalSentence,
  operationStateSentence,
} from "./codeSentences.ts";
import type { OperationStep } from "./operationFollow.ts";
import type { TicketAction, TicketActionName } from "./ticketActions.ts";
import type { Copy, CopyOrData, CopyText } from "./copy.ts";

const inboxStepWords = {
  Submitting: { id: "inbox-step-submitting" },
  Backlogged: { id: "inbox-step-busy" },
  Following: { id: "inbox-step-waiting" },
  Confirming: { id: "inbox-step-updating" },
} as const;

export interface InboxAnswer {
  readonly action: TicketAction;
  readonly step: OperationStep;
}

export function inboxActionLabel(action: TicketActionName): Copy {
  switch (action) {
    case "Dispatch":
      return { id: "inbox-action-dispatch" };
    case "Resume":
      return { id: "inbox-action-resume" };
    case "Revoke":
      return { id: "inbox-action-revoke" };
    case "ApproveEvaluation":
      return { id: "inbox-action-approve" };
    case "Reject":
      return { id: "inbox-action-reject" };
    case "Release":
      return { id: "inbox-action-release" };
  }
}

export function inboxAnswerFinished(step: OperationStep): boolean {
  return step.step === "Settled" || step.step === "Abandoned";
}

export function inboxAnswerInFlight(step: OperationStep | undefined): boolean {
  return step !== undefined && !inboxAnswerFinished(step);
}

export function inboxStepSentence(step: OperationStep, text: CopyText): string {
  switch (step.step) {
    case "Submitting":
    case "Backlogged":
    case "Following":
    case "Confirming":
      return text(inboxStepWords[step.step]);
    case "Settled":
      return text(
        step.refusal === undefined
          ? operationStateSentence(step.state)
          : operationRefusalSentence(step.refusal),
      );
    case "Abandoned":
      return text(operationAbandonWords(step.cause).word);
  }
}

export function inboxStepDetail(step: OperationStep): CopyOrData | undefined {
  return step.step === "Abandoned"
    ? operationAbandonWords(step.cause).detail
    : undefined;
}

export function inboxAnswerRefusal(
  step: OperationStep,
  text: CopyText,
): string | undefined {
  if (step.step === "Settled")
    return step.state === "Succeeded" || step.state === "Answered"
      ? undefined
      : inboxStepSentence(step, text);
  return inboxStepSentence(step, text);
}
