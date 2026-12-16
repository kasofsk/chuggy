import { assertNever } from "./assertNever.ts";
import type { TicketState } from "./generated/modelTypes.ts";

export type Phase = TicketState extends infer State
  ? State extends string
    ? State
    : State extends { readonly type: infer Tag }
      ? Tag
      : never
  : never;

export const phaseTags: readonly Phase[] = [
  "Pending",
  "Work",
  "Evaluation",
  "Finalization",
  "Done",
  "Escalated",
  "Revoked",
];

export function phaseOf(state: TicketState): Phase {
  return typeof state === "string" ? state : state.type;
}

export function isSettled(phase: Phase): boolean {
  switch (phase) {
    case "Done":
    case "Escalated":
    case "Revoked":
      return true;
    case "Pending":
    case "Work":
    case "Evaluation":
    case "Finalization":
      return false;
    default:
      return assertNever(phase);
  }
}

export function isTerminalPhase(phase: Phase): boolean {
  return phase === "Done" || phase === "Revoked";
}

export const nonTerminalPhaseTags: readonly Phase[] = phaseTags.filter(
  (phase) => !isTerminalPhase(phase),
);

export function isTerminal(state: TicketState): boolean {
  return isTerminalPhase(phaseOf(state));
}

export function isPending(state: TicketState): boolean {
  return state === "Pending";
}

export function isEscalated(state: TicketState): boolean {
  return phaseOf(state) === "Escalated";
}

export function revocationAllowed(state: TicketState): boolean {
  const phase = phaseOf(state);
  return phase !== "Done" && phase !== "Revoked" && phase !== "Finalization";
}
