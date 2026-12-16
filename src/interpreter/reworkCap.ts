import {
  alwaysPolicy,
  type EvaluationFailurePolicy,
} from "../domain/deciders.ts";
import type {
  EvaluationFailureDisposition,
  Ticket,
  TicketLedger,
} from "../domain/generated/modelTypes.ts";
import { evaluationFailureReworksStarted } from "../domain/ticket.ts";

export interface ReworkCap {
  readonly cyclesMax: number;
}

export function checkedReworkCap(cap: ReworkCap): ReworkCap {
  if (!Number.isSafeInteger(cap.cyclesMax) || cap.cyclesMax < 0) {
    throw new RangeError(
      `rework cap must be a non-negative whole number of cycles, not ${String(cap.cyclesMax)}`,
    );
  }
  return cap;
}

export function reworkDisposition(
  ticket: Ticket,
  ledger: TicketLedger,
  cyclesMax: number,
): EvaluationFailureDisposition {
  return evaluationFailureReworksStarted(ticket, ledger) >= cyclesMax
    ? "EscalateEvaluationFailure"
    : "ReworkEvaluationFailure";
}

export function reworkPolicy(
  ticket: Ticket,
  ledger: TicketLedger,
  cyclesMax: number,
  dead: ReadonlyMap<number, number> = new Map(),
): EvaluationFailurePolicy {
  const counted = alwaysPolicy(reworkDisposition(ticket, ledger, cyclesMax));
  return (instance) => {
    const found = dead.get(instance.workCycle);
    return found === undefined
      ? counted(instance)
      : { type: "InvalidateEvaluationFailure", value: found };
  };
}
