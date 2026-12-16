import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  EscalationKind,
  TicketPhase,
} from "../../../../src/contract/rosters.ts";
import type { PublicMutation } from "../../../../src/contract/requests.ts";
import type {
  DispatchViewResponse,
  DraftResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";

import type { Copy } from "./copy.ts";

export const ticketUnrevocablePhases: readonly TicketPhase[] = [
  "Done",
  "Revoked",
  "Finalization",
];

export const ticketResumablePhases: readonly TicketPhase[] = ["Escalated"];

export type TicketActionName =
  "Dispatch" | "Resume" | "Revoke" | "ApproveEvaluation" | "Reject" | "Release";

export interface TicketAction {
  readonly action: TicketActionName;
  readonly mutation: PublicMutation;
}

export function ticketRevocable(phase: TicketPhase): boolean {
  return !ticketUnrevocablePhases.includes(phase);
}

export function ticketResumable(phase: TicketPhase): boolean {
  return ticketResumablePhases.includes(phase);
}

export function ticketRevisable(phase: TicketPhase): boolean {
  return phase === "Pending";
}

export function actionsFor(ticket: TicketResponse): readonly TicketAction[] {
  const offered: TicketAction[] = [];
  if (ticketResumable(ticket.phase))
    offered.push({
      action: "Resume",
      mutation: { mutation: "ResumeTicket", ticket: ticket.ticket },
    });
  if (ticketRevocable(ticket.phase))
    offered.push({
      action: "Revoke",
      mutation: { mutation: "RevokeTicket", ticket: ticket.ticket },
    });
  return offered;
}

export interface TicketAttempt {
  readonly action: TicketAction;
  readonly operation: string;
}

export type TicketAttempts = Readonly<Record<string, TicketAttempt>>;

function ticketAttemptName(
  partition: PartitionIdentity,
  ticket: number,
): string {
  return JSON.stringify([partition.tenant, partition.project, ticket]);
}

export function ticketAttemptOf(
  attempts: TicketAttempts,
  partition: PartitionIdentity,
  ticket: number,
): TicketAttempt | undefined {
  return attempts[ticketAttemptName(partition, ticket)];
}

export function ticketAttemptWith(
  attempts: TicketAttempts,
  partition: PartitionIdentity,
  ticket: number,
  attempt: TicketAttempt,
): TicketAttempts {
  return { ...attempts, [ticketAttemptName(partition, ticket)]: attempt };
}

export function ticketAttemptWithout(
  attempts: TicketAttempts,
  partition: PartitionIdentity,
  ticket: number,
): TicketAttempts {
  const written: Record<string, TicketAttempt> = { ...attempts };
  delete written[ticketAttemptName(partition, ticket)];
  return written;
}

export function draftReleaseAction(draft: DraftResponse): TicketAction {
  return {
    action: "Release",
    mutation: {
      mutation: "ReleaseDraft",
      ticket: draft.ticket,
      authoringVersion: draft.authoringVersion,
      configurationRevision: draft.configurationRevision,
    },
  };
}

export function manualDispatchAction(
  ticket: number,
  expectedTicketVersion: number,
): TicketAction {
  return {
    action: "Dispatch",
    mutation: { mutation: "ManualDispatch", ticket, expectedTicketVersion },
  };
}

export function manualDispatchActionOf(
  ticket: number,
  view: DispatchViewResponse,
): TicketAction | undefined {
  if (view.result === "Reset") return undefined;
  const candidate = view.candidates.find((entry) => entry.ticket === ticket);
  return candidate === undefined
    ? undefined
    : manualDispatchAction(ticket, candidate.ticketVersion);
}

export interface TicketActionContext {
  readonly kind?: EscalationKind | undefined;
}

const resumeDefaultCopy: Copy = {
  id: "ticket-actions-sentence-resume-default",
};

function resumeSentence(context: TicketActionContext): Copy {
  const kind = context.kind;
  if (kind === undefined) return resumeDefaultCopy;
  switch (kind) {
    case "EvaluationFailureEscalated":
      return { id: "ticket-actions-sentence-resume-rework" };
    case "WorkFailureEscalated":
    case "WorkExecutionUnavailableEscalated":
    case "EvaluationBlockedEscalated":
    case "FinalizationUnavailableEscalated":
      return resumeDefaultCopy;
  }
}

export function ticketActionSentence(
  action: TicketActionName,
  context: TicketActionContext = {},
): Copy {
  switch (action) {
    case "Dispatch":
      return { id: "ticket-actions-sentence-dispatch" };
    case "Resume":
      return resumeSentence(context);
    case "Revoke":
      return { id: "ticket-actions-sentence-revoke" };
    case "ApproveEvaluation":
      return { id: "ticket-actions-sentence-approve-evaluation" };
    case "Reject":
      return { id: "ticket-actions-sentence-reject" };
    case "Release":
      return { id: "ticket-actions-sentence-release" };
  }
}
