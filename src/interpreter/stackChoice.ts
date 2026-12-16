import type { TicketId } from "../domain/ids.ts";
import type { GitObjectId } from "./finalizer.ts";

export const stackDepthMax = 3;

export const stackFailuresMax = 2;

export type StackPolicy = "Serialized" | "Stacked";

export type StackPhase = "Work" | "Ready" | "Evaluation" | "Pending";

export interface StackMember {
  readonly ticket: TicketId;
  readonly commit: GitObjectId;
}

export interface StackStanding {
  readonly beneath: readonly StackMember[];
  readonly landings: readonly StackMember[];
  readonly unreadable?: true;
}

export interface StackEntry {
  readonly ticket: TicketId;
  readonly policy: StackPolicy;
  readonly phase: StackPhase;
  readonly rank: number;
  readonly commit: GitObjectId;
  readonly stack: StackStanding | undefined;
}

export interface StackCandidate {
  readonly ticket: TicketId;
  readonly policy: StackPolicy;
  readonly stackFailures: number;
  readonly rank: number | undefined;
}

function stackSame(left: StackMember, right: StackMember): boolean {
  return left.ticket === right.ticket && left.commit === right.commit;
}

function stackMembersSame(
  left: readonly StackMember[],
  right: readonly StackMember[],
): boolean {
  return (
    left.length === right.length &&
    left.every((member, at) => {
      const other = right[at];
      return other !== undefined && stackSame(member, other);
    })
  );
}

export function stackStands(
  standing: StackStanding,
  queue: readonly StackEntry[],
): boolean {
  const { beneath, landings } = standing;
  if (standing.unreadable === true) return false;
  if (landings.length > beneath.length) return false;
  if (!stackMembersSame(landings, beneath.slice(0, landings.length)))
    return false;
  return beneath.slice(landings.length).every((member) => {
    const entry = queue.find((candidate) => candidate.ticket === member.ticket);
    return (
      entry !== undefined &&
      (entry.phase === "Evaluation" || entry.phase === "Pending") &&
      entry.commit === member.commit
    );
  });
}

function stackOrdered(queue: readonly StackEntry[]): readonly StackEntry[] {
  return [...queue].sort(
    (left, right) => left.rank - right.rank || left.ticket - right.ticket,
  );
}

function stackMemberAt(
  line: readonly StackEntry[],
  at: number,
  queue: readonly StackEntry[],
): boolean {
  const entry = line[at];
  if (entry === undefined) return false;
  if (at === 0)
    return (
      (entry.phase === "Evaluation" || entry.phase === "Pending") &&
      (entry.stack === undefined || stackStands(entry.stack, queue))
    );
  const before = line.slice(0, at).map(stackMemberOf);
  return (
    entry.phase === "Pending" &&
    entry.policy === "Stacked" &&
    entry.stack !== undefined &&
    stackMembersSame(entry.stack.beneath, before) &&
    stackStands(entry.stack, queue)
  );
}

function stackMemberOf(entry: StackEntry): StackMember {
  return { ticket: entry.ticket, commit: entry.commit };
}

export function stackFor(
  candidate: StackCandidate,
  queue: readonly StackEntry[],
): readonly StackMember[] | undefined {
  if (candidate.policy !== "Stacked") return undefined;
  if (candidate.stackFailures >= stackFailuresMax) return undefined;
  const others = queue.filter((entry) => entry.ticket !== candidate.ticket);
  const line = stackOrdered(others).filter(
    (entry) => candidate.rank === undefined || entry.rank < candidate.rank,
  );
  if (line.length === 0 || line.length > stackDepthMax) return undefined;
  if (!line.every((_, at) => stackMemberAt(line, at, others))) return undefined;
  return line.map(stackMemberOf);
}
