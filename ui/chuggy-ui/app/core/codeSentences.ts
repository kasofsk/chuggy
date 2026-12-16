import {
  nativeActionAnswerRefusalCodes,
  programSkipsPlannedEvaluationsCode,
  type EscalationKind,
  type NativeActionKind,
  type OperationBoundaryRefusalCode,
  type OperationState,
} from "../../../../src/contract/rosters.ts";
import type {
  OperationResponse,
  TaskIdentity,
  TicketFollowing,
} from "../../../../src/contract/responses.ts";
import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { failureWords } from "./failureWords.ts";

export function escalationKindSentence(kind: EscalationKind): Copy {
  switch (kind) {
    case "WorkFailureEscalated":
      return { id: "sentences-escalation-work-failure" };
    case "EvaluationFailureEscalated":
      return { id: "sentences-escalation-evaluation-failure" };
    case "WorkExecutionUnavailableEscalated":
      return { id: "sentences-escalation-work-unavailable" };
    case "EvaluationBlockedEscalated":
      return { id: "sentences-escalation-evaluation-blocked" };
    case "FinalizationUnavailableEscalated":
      return { id: "sentences-escalation-finalization-unavailable" };
  }
}

export function nativeActionKindSentence(kind: NativeActionKind): Copy {
  switch (kind) {
    case "TicketEscalation":
      return { id: "sentences-native-escalation" };
    case "EvaluationApproval":
      return { id: "sentences-native-evaluation-approval" };
  }
}

export function operationStateSentence(state: OperationState): Copy {
  switch (state) {
    case "Pending":
      return { id: "sentences-state-pending" };
    case "Succeeded":
      return { id: "sentences-state-succeeded" };
    case "Refused":
      return { id: "sentences-state-refused" };
    case "Answered":
      return { id: "sentences-state-answered" };
    case "Cancelled":
      return { id: "sentences-state-cancelled" };
  }
}

export type OperationRefusal =
  | Extract<OperationResponse, { readonly refusal: unknown }>["refusal"]
  | {
      readonly [Code in OperationBoundaryRefusalCode]: { readonly type: Code };
    }[OperationBoundaryRefusalCode];

function operationRefusalTicket(ticket: number): string {
  return `#${String(ticket)}`;
}

function operationRefusalTickets(tickets: readonly number[]): Copy {
  const named = tickets.map(operationRefusalTicket);
  const last = named.pop();
  if (last === undefined) return { id: "sentences-tickets-none" };
  return named.length === 0
    ? { id: "sentences-tickets-one", args: { last } }
    : { id: "sentences-tickets-many", args: { named: named.join(", "), last } };
}

function operationRefusalTask(task: TaskIdentity): Copy {
  switch (task.type) {
    case "WorkTask":
      return { id: "sentences-task-work", args: { cycle: task.value.cycle } };
    case "EvaluationTask":
      return {
        id: "sentences-task-evaluation",
        args: { cycle: task.value.workCycle, stage: task.value.stage },
      };
  }
}

type OperationRefusalNamed = Extract<
  OperationRefusal,
  { readonly value: unknown }
>;

type OperationRefusalOfDependencies = Extract<
  OperationRefusalNamed,
  {
    readonly type:
      | "DependenciesNotFound"
      | "DependenciesRevoked"
      | "DependencyCycle"
      | "DependenciesIncomplete";
  }
>;

type OperationRefusalOfReport = Extract<
  OperationRefusalNamed,
  {
    readonly type:
      "TaskNotCurrent" | "EvaluationNotCurrent" | "FinalizationNotCurrent";
  }
>;

function operationRefusalTicketSentence(refused: OperationRefusalNamed): Copy {
  switch (refused.type) {
    case "TicketAlreadyExists":
      return {
        id: "sentences-refusal-ticket-exists",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "DependenciesNotFound":
    case "DependenciesRevoked":
    case "DependencyCycle":
    case "DependenciesIncomplete":
      return operationRefusalDependenciesSentence(refused);
    case "SelfDependency":
      return {
        id: "sentences-refusal-self-dependency",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "TicketNotFound":
      return {
        id: "sentences-refusal-ticket-not-found",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "TicketNotPending":
      return {
        id: "sentences-refusal-ticket-not-pending",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "TicketIdentityMismatch":
      return {
        id: "sentences-refusal-ticket-mismatch",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "TicketRevisionStale":
      return {
        id: "sentences-refusal-revision-stale",
        args: {
          ticket: operationRefusalTicket(refused.value.ticket),
          expected: refused.value.expected,
          current: refused.value.current,
        },
      };
    case "TicketNotRevocable":
      return {
        id: "sentences-refusal-not-revocable",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "TicketNotResumable":
      return {
        id: "sentences-refusal-not-resumable",
        args: { ticket: operationRefusalTicket(refused.value) },
      };
    case "TaskNotCurrent":
    case "EvaluationNotCurrent":
    case "FinalizationNotCurrent":
      return operationRefusalReportSentence(refused);
  }
}

function operationRefusalDependenciesSentence(
  refused: OperationRefusalOfDependencies,
): Copy {
  const args = operationRefusalDependencies(refused.value);
  switch (refused.type) {
    case "DependenciesNotFound":
      return { id: "sentences-refusal-dependencies-not-found", args };
    case "DependenciesRevoked":
      return { id: "sentences-refusal-dependencies-revoked", args };
    case "DependencyCycle":
      return { id: "sentences-refusal-dependency-cycle", args };
    case "DependenciesIncomplete":
      return { id: "sentences-refusal-dependencies-incomplete", args };
  }
}

function operationRefusalReportSentence(
  refused: OperationRefusalOfReport,
): Copy {
  switch (refused.type) {
    case "TaskNotCurrent":
      return {
        id: "sentences-refusal-task-not-current",
        args: {
          task: operationRefusalTask(refused.value.task),
          ticket: operationRefusalTicket(refused.value.ticket),
        },
      };
    case "EvaluationNotCurrent":
      return {
        id: "sentences-refusal-evaluation-not-current",
        args: {
          cycle: refused.value.workCycle,
          ticket: operationRefusalTicket(refused.value.ticket),
        },
      };
    case "FinalizationNotCurrent":
      return {
        id: "sentences-refusal-finalization-not-current",
        args: {
          cycle: refused.value.workCycle,
          ticket: operationRefusalTicket(refused.value.ticket),
        },
      };
  }
}

function operationRefusalDependencies(value: {
  readonly ticket: number;
  readonly dependencies: readonly number[];
}): { readonly ticket: string; readonly dependencies: Copy } {
  return {
    ticket: operationRefusalTicket(value.ticket),
    dependencies: operationRefusalTickets(value.dependencies),
  };
}

export function operationRefusalSentence(refused: OperationRefusal): Copy {
  if ("value" in refused) return operationRefusalTicketSentence(refused);
  switch (refused.type) {
    case "AuthoringChanged":
      return { id: "sentences-refusal-authoring-changed" };
    case "ConfigurationInvalid":
      return { id: "sentences-refusal-configuration-invalid" };
    case "TicketChanged":
      return { id: "sentences-refusal-ticket-changed" };
    case "SelectionChanged":
      return { id: "sentences-refusal-selection-changed" };
    case "ExecutionSourceUnreadable":
      return { id: "sentences-refusal-source-unreadable" };
    case "ExecutionSourceDenied":
      return { id: "sentences-refusal-source-denied" };
    case "BriefNamesNoRepository":
      return { id: "sentences-refusal-brief-no-repository" };
    case "BriefChecksUncommanded":
      return { id: "sentences-refusal-brief-checks-uncommanded" };
    case "ConfigurationFromAnotherRepository":
      return { id: "sentences-refusal-configuration-elsewhere" };
    case "SelectionUnknown":
      return { id: "sentences-refusal-selection-unknown" };
    case "SelectionUnsupported":
      return { id: "sentences-refusal-selection-unsupported" };
    case "ProgramExceedsPlan":
      return { id: "sentences-refusal-program-exceeds-plan" };
    case "ProgramSkipsBriefChecks":
      return { id: "sentences-refusal-program-skips-checks" };
    case "ProgramStageOutOfPosition":
      return { id: "sentences-refusal-program-stage-misplaced" };
    case "OverridesUnsupported":
      return { id: "sentences-refusal-overrides-unsupported" };
    case "OverridesUnknown":
      return { id: "sentences-refusal-overrides-unknown" };
    case "TicketCapacityReached":
      return { id: "sentences-refusal-capacity-reached" };
    case "FinalizationRequestClosed":
      return { id: "sentences-refusal-finalization-request-closed" };
    case "OverridesMoveDefinition":
      return { id: "sentences-refusal-overrides-move-definition" };
    case "ApprovalAsWork":
      return { id: "sentences-refusal-approval-as-work" };
    case "OverridesChangeApprovalRunner":
      return { id: "sentences-refusal-overrides-change-approval" };
    case "OverridesReachConnectorWorkload":
      return { id: "sentences-refusal-overrides-reach-connector" };
    case "BriefChecksReachConnectorWorkload":
      return { id: "sentences-refusal-brief-checks-reach-connector" };
    case "ApprovalNotRunnable":
      return { id: "sentences-refusal-approval-not-runnable" };
    case "ApprovalNotAnswerable":
      return { id: "sentences-refusal-approval-not-answerable" };
  }
}

export function ticketFollowingSentence(
  following: TicketFollowing | undefined,
): Copy | undefined {
  switch (following?.verdict) {
    case undefined:
    case "Current":
    case "Moves":
      return undefined;
    case "Held":
      return {
        id: "sentences-following-held",
        args: { refusal: operationRefusalSentence({ type: following.code }) },
      };
    case "Trimmed":
      return { id: "sentences-following-trimmed" };
  }
}

export const mutationRefusalCodes = [
  "IdempotencyConflict",
  "InvalidMutation",
  "MutationNotAdmitted",
  "OperationNotPending",
  programSkipsPlannedEvaluationsCode,
  ...nativeActionAnswerRefusalCodes,
] as const;
export type MutationRefusalCode = (typeof mutationRefusalCodes)[number];

export function mutationRefusalSentence(code: MutationRefusalCode): Copy {
  switch (code) {
    case "IdempotencyConflict":
      return { id: "sentences-mutation-key-used" };
    case "InvalidMutation":
      return { id: "sentences-mutation-invalid" };
    case "MutationNotAdmitted":
      return { id: "sentences-mutation-not-admitted" };
    case "OperationNotPending":
      return { id: "sentences-mutation-decided" };
    case "ProgramSkipsPlannedEvaluations":
      return { id: "sentences-mutation-skips-evaluations" };
    case "ApproverNotAPerson":
      return { id: "sentences-mutation-approver-not-a-person" };
    case "NotAnApprover":
      return { id: "sentences-mutation-not-an-approver" };
    case "ShownDocumentUnavailable":
      return { id: "sentences-mutation-shown-document-unavailable" };
    case "ChangesUnclassified":
      return { id: "sentences-mutation-changes-unclassified" };
    case "FeedbackNotAsked":
      return { id: "sentences-mutation-feedback-not-asked" };
    case "RejectionWithoutFeedback":
      return { id: "sentences-mutation-feedback-missing" };
  }
}

export const draftRevisionRefusalCodes = [
  "DraftChanged",
  "DraftNotEditable",
] as const;
export type DraftRevisionRefusalCode =
  (typeof draftRevisionRefusalCodes)[number];

export function draftRevisionRefusalSentence(
  code: DraftRevisionRefusalCode,
): Copy {
  switch (code) {
    case "DraftChanged":
      return { id: "sentences-draft-changed" };
    case "DraftNotEditable":
      return { id: "sentences-draft-not-editable" };
  }
}

export function draftRevisionFailureSentence(failure: ApiFailure): Copy {
  const code =
    failure.outcome === "Conflict"
      ? draftRevisionRefusalCodes.find((known) => known === failure.code)
      : undefined;
  return code === undefined
    ? operationFailureSentence(failure)
    : draftRevisionRefusalSentence(code);
}

export function draftDeletionFailureSentence(failure: ApiFailure): Copy {
  const code =
    failure.outcome === "Conflict"
      ? draftRevisionRefusalCodes.find((known) => known === failure.code)
      : undefined;
  switch (code) {
    case undefined:
      return operationFailureSentence(failure);
    case "DraftChanged":
      return { id: "sentences-draft-deletion-changed" };
    case "DraftNotEditable":
      return { id: "sentences-draft-deletion-not-editable" };
  }
}

export const mutationDeferralCodes = [
  "DispatchBacklog",
  "MailboxBackpressure",
  "MailboxUnavailable",
  "ApprovalRuleUnavailable",
] as const;
export type MutationDeferralCode = (typeof mutationDeferralCodes)[number];

export function mutationDeferralSentence(code: string): Copy {
  switch (mutationDeferralCodeOf(code)) {
    case "DispatchBacklog":
      return { id: "sentences-deferral-dispatch-backlog" };
    case "MailboxBackpressure":
      return { id: "sentences-deferral-mailbox-full" };
    case "MailboxUnavailable":
      return { id: "sentences-deferral-mailbox-unavailable" };
    case "ApprovalRuleUnavailable":
      return { id: "sentences-deferral-approval-rule-unavailable" };
    case undefined:
      return { id: "sentences-deferral-unknown", args: { code } };
  }
}

function mutationRefusalCodeOf(code: string): MutationRefusalCode | undefined {
  return mutationRefusalCodes.find((known) => known === code);
}

function mutationDeferralCodeOf(
  code: string,
): MutationDeferralCode | undefined {
  return mutationDeferralCodes.find((known) => known === code);
}

export function operationFailureSentence(failure: ApiFailure): Copy {
  switch (failure.outcome) {
    case "Unauthenticated":
      return { id: "sentences-failure-signed-out" };
    case "Absent":
      return { id: "sentences-failure-absent" };
    case "Retryable":
      return {
        id: "sentences-failure-retryable",
        args: { deferral: mutationDeferralSentence(failure.code) },
      };
    case "Unreachable":
    case "Unreadable":
      return {
        id: "sentences-failure-words",
        args: { word: failureWords(failure).word },
      };
    case "Conflict":
    case "Rejected":
    case "Fault": {
      const declined = mutationRefusalCodeOf(failure.code);
      if (declined !== undefined) return mutationRefusalSentence(declined);
      return { id: "sentences-failure-refused", args: { code: failure.code } };
    }
  }
}
