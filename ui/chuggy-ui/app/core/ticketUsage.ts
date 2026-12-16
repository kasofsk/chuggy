import type { ExecutionSummary } from "../../../../src/contract/responses.ts";
import { runSpendOf } from "./runTotals.ts";
import type { RunSpend } from "./runTotals.ts";
import { ticketOverviewRunTime } from "./ticketOverview.ts";
import type { TicketOverviewRunTime } from "./ticketOverview.ts";
import { copyOrDataText } from "./copy.ts";
import type { CopyText } from "./copy.ts";
import { stageLabel } from "./ticketLedger.ts";
import type { StageNames } from "./ticketLedger.ts";

export interface TicketUsageStep {
  readonly label: string;
  readonly runs: number;
  readonly time: TicketOverviewRunTime;
  readonly spend: RunSpend;
}

export interface TicketUsageSteps {
  readonly steps: readonly TicketUsageStep[];
  readonly total: TicketUsageStep;
}

const ticketUsageWorkOrdinal = 0;

function ticketUsageOrdinal(summary: ExecutionSummary): number {
  return summary.identity.type === "WorkTask"
    ? ticketUsageWorkOrdinal
    : summary.identity.value.stage;
}

function ticketUsageStep(
  label: string,
  executions: readonly ExecutionSummary[],
  nowMs: number,
): TicketUsageStep | undefined {
  const time = ticketOverviewRunTime(executions, nowMs);
  if (time === undefined) return undefined;
  return {
    label,
    runs: executions.length,
    time,
    spend: runSpendOf(executions),
  };
}

export function ticketUsageStepsOf(
  executions: readonly ExecutionSummary[],
  names: StageNames,
  nowMs: number,
  text: CopyText,
): TicketUsageSteps | undefined {
  const total = ticketUsageStep(
    text({ id: "ticket-usage-total" }),
    executions,
    nowMs,
  );
  if (total === undefined) return undefined;
  const grouped = new Map<number, ExecutionSummary[]>();
  for (const summary of executions) {
    const ordinal = ticketUsageOrdinal(summary);
    const held = grouped.get(ordinal);
    if (held === undefined) grouped.set(ordinal, [summary]);
    else held.push(summary);
  }
  const steps = [...grouped]
    .sort(([left], [right]) => left - right)
    .flatMap(([ordinal, runs]) => {
      const step = ticketUsageStep(
        ordinal === ticketUsageWorkOrdinal
          ? text({ id: "ticket-steps-phase-work" })
          : copyOrDataText(text, stageLabel(ordinal, names)),
        runs,
        nowMs,
      );
      return step === undefined ? [] : [step];
    });
  return { steps, total };
}
