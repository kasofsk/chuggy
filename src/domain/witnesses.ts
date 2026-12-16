import { type Config } from "./config.ts";
import type { StepView } from "./invariants.ts";

export interface Witness {
  readonly witness: string;
  readonly claim: (config: Config, view: StepView) => boolean;
}

export function stageAdvanceNever(_config: Config, view: StepView): boolean {
  return (
    view.last === "NoDecision" ||
    view.last.type !== "Decided" ||
    view.last.value.event.type !== "TicketEvaluationProgressed" ||
    view.last.value.obligations.length === 0
  );
}

export const witnesses: readonly Witness[] = [
  { witness: "stageAdvanceNever", claim: stageAdvanceNever },
];
