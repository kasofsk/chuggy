import { asTicketId } from "../../src/domain/ids.ts";
import { asGitObjectId } from "../../src/interpreter/finalizer.ts";
import type {
  StackEntry,
  StackMember,
  StackPhase,
  StackPolicy,
} from "../../src/interpreter/stackChoice.ts";

function commit(number: number) {
  return asGitObjectId(number.toString(16).padStart(40, "0"));
}

export function member(ticket: number, at = 1): StackMember {
  return { ticket: asTicketId(ticket), commit: commit(ticket * 100 + at) };
}

export function entry(
  ticket: number,
  policy: StackPolicy,
  phase: StackPhase,
  over: Partial<StackEntry> = {},
): StackEntry {
  return {
    ticket: asTicketId(ticket),
    policy,
    phase,
    rank: ticket,
    commit: member(ticket).commit,
    stack: undefined,
    ...over,
  };
}
