import type {
  ExecutionSummary,
  NativeActionResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import {
  escalationDetail,
  escalationDetailLine,
  escalationEvidenceLine,
  escalationStep,
  nativeActionKindLabel,
  revokedDependencyLine,
  runnerLossLine,
  runStepLine,
  usageResumeLine,
} from "./codeLabels.ts";
import type { EscalationStep } from "./codeLabels.ts";
import { copyOrDataText } from "./copy.ts";
import type { CopyText } from "./copy.ts";
import {
  evaluationApprovalsAnswerable,
  evaluationApprovalsAsked,
} from "./evaluationApprovals.ts";
import type { ApprovalAsked } from "./evaluationApprovals.ts";
import {
  ticketLandingEscalatedRefused,
  ticketLandingEscalatedRemoval,
} from "./ticketLandings.ts";
import type { TicketLanding } from "./ticketLandings.ts";
import type {
  Cycle,
  Ledger as LedgerFacts,
  RanStage,
  StageNames,
} from "./ticketLedger.ts";
import {
  cycleLastSet,
  ledgerLastSet,
  stageEvaluatorsCurrent,
  stageLabel,
} from "./ticketLedger.ts";
import { phaseIsRunning } from "./ticketPageFacts.ts";
import { ticketRunsCycleOutcome } from "./ticketRuns.ts";

export interface RunningNow {
  readonly execution: ExecutionSummary;
  readonly step: string;
  readonly cycle: number;
}

export interface NeedsYouRun {
  readonly task: number;
  readonly execution: string;
  readonly step: string | undefined;
}

export interface ReasonAttempt {
  readonly execution: string;
  readonly attempt: string;
}

export type TicketSlot =
  | {
      readonly slot: "NeedsYou";
      readonly detail: string;
      readonly where: string | undefined;
      readonly run: NeedsYouRun | undefined;
      readonly step: EscalationStep | undefined;
      readonly more: string | undefined;
      readonly reason: ReasonAttempt | undefined;
      readonly approvals: readonly ApprovalAsked[];
    }
  | {
      readonly slot: "Awaiting";
      readonly detail: string;
      readonly approvals: readonly ApprovalAsked[];
    }
  | { readonly slot: "Now"; readonly running: RunningNow }
  | { readonly slot: "Nothing" };

export interface SituationReads {
  readonly ticket: TicketResponse;
  readonly landings: readonly TicketLanding[];
  readonly ledger: LedgerFacts | undefined;
  readonly names: StageNames;
  readonly open: readonly NativeActionResponse[] | undefined;
  readonly executions: readonly ExecutionSummary[];
  readonly setupOverridable: boolean;
  readonly nowMs: number;
}

function currentCycle(facts: LedgerFacts): Cycle | undefined {
  return facts.cycles.at(-1);
}

function needsYouMore(
  reads: SituationReads,
  escalation: NonNullable<TicketResponse["escalation"]>,
  text: CopyText,
): string | undefined {
  if (escalation.usageResume !== undefined)
    return text(usageResumeLine(escalation.usageResume, reads.nowMs));
  if (escalation.lost !== undefined)
    return text(runnerLossLine(escalation.lost));
  const failed = escalation.failed;
  const line =
    failed === undefined
      ? undefined
      : runStepLine(failed, reads.setupOverridable);
  if (line !== undefined) return text(line);
  const removal = ticketLandingEscalatedRemoval(
    reads.landings,
    escalation.evidence,
  );
  if (removal !== undefined) return text(removal);
  const refused = ticketLandingEscalatedRefused(
    reads.landings,
    escalation.evidence,
  );
  if (refused !== undefined) return text(refused);
  const more =
    escalationEvidenceLine(escalation.evidence) ??
    escalationDetailLine(escalation.kind, {
      lastSet:
        reads.ledger === undefined ? undefined : ledgerLastSet(reads.ledger),
      names: reads.names,
    });
  return more === undefined ? undefined : text(more);
}

function needsYouAsked(
  detail: string,
  approvals: readonly ApprovalAsked[] = [],
): TicketSlot {
  return {
    slot: "NeedsYou",
    detail,
    where: undefined,
    run: undefined,
    step: undefined,
    more: undefined,
    reason: undefined,
    approvals,
  };
}

function needsYouStep(
  execution: ExecutionSummary,
  names: StageNames,
  text: CopyText,
): string | undefined {
  const identity = execution.identity;
  return identity.type === "WorkTask"
    ? text({ id: "ticket-situation-step-work" })
    : names?.[identity.value.stage - 1];
}

function needsYouStopped(cycle: Cycle): ExecutionSummary | undefined {
  const stage = cycle.stages
    .filter((row): row is RanStage => row.kind === "Ran")
    .at(-1);
  if (stage === undefined) return cycle.work?.executions.at(-1);
  return stageEvaluatorsCurrent(stage).find(
    (row) => row.set.verdict === "Failed" || row.set.verdict === "Blocked",
  )?.set.executions[0];
}

function needsYouWhere(
  reads: SituationReads,
  said: { readonly execution: string } | undefined,
  text: CopyText,
): {
  readonly where: string | undefined;
  readonly run: NeedsYouRun | undefined;
} {
  const cycle =
    reads.ledger === undefined ? undefined : currentCycle(reads.ledger);
  const last = cycle === undefined ? undefined : cycleLastSet(cycle);
  const stopped = last?.verdict === "Failed" || last?.verdict === "Blocked";
  const execution =
    said === undefined
      ? cycle === undefined || !stopped
        ? undefined
        : needsYouStopped(cycle)
      : reads.executions.find((row) => row.execution === said.execution);
  return {
    where:
      cycle === undefined || !stopped
        ? undefined
        : text({
            id: "ticket-situation-where",
            args: {
              outcome: ticketRunsCycleOutcome(
                cycle,
                reads.names,
                undefined,
                text,
              ),
              cycle: String(cycle.ordinal),
            },
          }),
    run:
      execution === undefined
        ? undefined
        : {
            task: execution.task,
            execution: execution.execution,
            step: needsYouStep(execution, reads.names, text),
          },
  };
}

function needsYou(
  reads: SituationReads,
  text: CopyText,
): TicketSlot | undefined {
  const ticket = reads.ticket;
  const blocked = revokedDependencyLine(ticket.revokedDependencies);
  if (blocked !== undefined) return needsYouAsked(text(blocked));
  const escalation = ticket.escalation;
  if (escalation !== undefined) {
    const said = escalation.lost ?? escalation.failed;
    const { where, run } = needsYouWhere(reads, said, text);
    return {
      slot: "NeedsYou",
      detail: text(escalationDetail(escalation)),
      where,
      run,
      step: escalationStep(escalation),
      more:
        where !== undefined && escalation.kind === "EvaluationFailureEscalated"
          ? undefined
          : needsYouMore(reads, escalation, text),
      reason:
        said?.error === undefined
          ? undefined
          : { execution: said.execution, attempt: said.attempt },
      approvals: [],
    };
  }
  return needsYouQuestion(reads, text);
}

function needsYouQuestion(
  reads: SituationReads,
  text: CopyText,
): TicketSlot | undefined {
  const open = reads.open ?? [];
  const question = open[0];
  if (question === undefined) return undefined;
  const approvals = evaluationApprovalsAsked(
    open,
    reads.ledger,
    reads.names,
    text,
  );
  const detail = text(nativeActionKindLabel(question.kind));
  if (
    approvals.length === open.length &&
    !evaluationApprovalsAnswerable(approvals)
  )
    return { slot: "Awaiting", detail, approvals };
  return needsYouAsked(detail, approvals);
}

function cycleExecutions(cycle: Cycle): readonly ExecutionSummary[] {
  return [
    ...(cycle.work?.executions ?? []),
    ...cycle.stages.flatMap((row) =>
      row.kind === "Ran"
        ? row.evaluators.flatMap((evaluator) => evaluator.set.executions)
        : [],
    ),
  ];
}

function executionLive(row: ExecutionSummary): boolean {
  return (
    row.status !== "Terminal" &&
    row.status !== "Cancelled" &&
    row.status !== "Awaiting"
  );
}

function runningNow(
  reads: SituationReads,
  text: CopyText,
): RunningNow | undefined {
  if (!phaseIsRunning(reads.ticket.phase) || reads.ledger === undefined)
    return undefined;
  const cycle = currentCycle(reads.ledger);
  if (cycle === undefined) return undefined;
  const live = cycleExecutions(cycle)
    .filter(executionLive)
    .sort((left, right) => left.task - right.task)
    .at(-1);
  if (live === undefined) return undefined;
  const identity = live.identity;
  return {
    execution: live,
    step: copyOrDataText(
      text,
      identity.type === "WorkTask"
        ? { id: "ticket-situation-running-work" }
        : stageLabel(identity.value.stage, reads.names),
    ),
    cycle: cycle.ordinal,
  };
}

export function ticketSlot(reads: SituationReads, text: CopyText): TicketSlot {
  const asked = needsYou(reads, text);
  if (asked !== undefined) return asked;
  const running = runningNow(reads, text);
  return running === undefined ? { slot: "Nothing" } : { slot: "Now", running };
}
