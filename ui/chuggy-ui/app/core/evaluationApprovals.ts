import type { ApprovalRole } from "../../../../src/contract/rosters.ts";
import type {
  ExecutionResponse,
  ExecutionSummary,
  NativeActionResponse,
} from "../../../../src/contract/responses.ts";
import { copyOrDataText } from "./copy.ts";
import type { Copy, CopyText } from "./copy.ts";
import { nativeActionAnswers } from "./nativeActionAnswers.ts";
import type { TicketAction } from "./ticketActions.ts";
import { stageEvaluatorsCurrent, stageLabel } from "./ticketLedger.ts";
import type { Ledger, StageNames } from "./ticketLedger.ts";

type ApprovalAsks = NonNullable<NativeActionResponse["approval"]>;

export type ApprovalApprovers =
  | { readonly by: "Role"; readonly role: Copy }
  | { readonly by: "People"; readonly people: readonly string[] };

export interface ApprovalAsked {
  readonly action: string;
  readonly answers: readonly TicketAction[];
  readonly step: string;
  readonly cycle: number;
  readonly instructions: string | undefined;
  readonly approvers: ApprovalApprovers;
  readonly run: number | undefined;
  readonly work: number | undefined;
}

function approvalRoleLabel(role: ApprovalRole): Copy {
  switch (role) {
    case "Developer":
      return { id: "ticket-approval-approvers-developer" };
    case "Admin":
      return { id: "ticket-approval-approvers-admin" };
  }
}

export function approvalApproversOf(
  approvers: ApprovalAsks["approvers"],
): ApprovalApprovers {
  return typeof approvers === "string"
    ? { by: "Role", role: approvalRoleLabel(approvers) }
    : { by: "People", people: approvers };
}

function approvalStepName(
  asks: ApprovalAsks,
  ledger: Ledger | undefined,
  names: StageNames,
  text: CopyText,
): string {
  const name = copyOrDataText(text, stageLabel(asks.stage, names));
  const stage = ledger?.cycles
    .find((cycle) => cycle.ordinal === asks.workCycle)
    ?.stages.find((row) => row.kind === "Ran" && row.stage === asks.stage);
  const many =
    stage?.kind === "Ran" && stageEvaluatorsCurrent(stage).length > 1;
  return many ? `${name} · ${String(asks.evaluator)}` : name;
}

function approvalRuns(
  asks: ApprovalAsks,
  ledger: Ledger | undefined,
): { readonly run: number | undefined; readonly work: number | undefined } {
  const cycle = ledger?.cycles.find((held) => held.ordinal === asks.workCycle);
  const run = cycle?.stages
    .flatMap((row) => (row.kind === "Ran" ? row.evaluators : []))
    .flatMap((row) => row.set.executions)
    .find((execution) => execution.execution === asks.execution)?.task;
  return { run, work: cycle?.work?.executions.at(-1)?.task };
}

export function evaluationApprovalsAsked(
  open: readonly NativeActionResponse[],
  ledger: Ledger | undefined,
  names: StageNames,
  text: CopyText,
): readonly ApprovalAsked[] {
  const asked = open.flatMap((action) => {
    const asks = action.approval;
    if (action.kind !== "EvaluationApproval" || asks === undefined) return [];
    return [
      {
        asks,
        approval: {
          action: action.action,
          answers: nativeActionAnswers(action),
          step: approvalStepName(asks, ledger, names, text),
          cycle: asks.workCycle,
          instructions: asks.instructions,
          approvers: approvalApproversOf(asks.approvers),
          ...approvalRuns(asks, ledger),
        },
      },
    ];
  });
  return asked.map(({ asks, approval }) =>
    asked.some(
      (other) =>
        other.approval !== approval &&
        other.approval.step === approval.step &&
        other.approval.cycle === approval.cycle,
    )
      ? { ...approval, step: `${approval.step} · ${String(asks.evaluator)}` }
      : approval,
  );
}

export function evaluationApprovalsAnswerable(
  asked: readonly ApprovalAsked[],
): boolean {
  return asked.some((approval) => approval.answers.length > 0);
}

export type ApprovalStanding = "Waiting" | "Answered" | "Withdrawn";

export function approvalStandingOf(
  execution: Pick<ExecutionSummary, "status">,
): ApprovalStanding {
  switch (execution.status) {
    case "Terminal":
      return "Answered";
    case "Cancelled":
      return "Withdrawn";
    case "Queued":
    case "Admitted":
    case "Launching":
    case "Running":
    case "Awaiting":
      return "Waiting";
  }
}

export function approvalHappened(execution: ExecutionSummary): {
  readonly at: string;
  readonly happened: Copy;
} {
  const standing = approvalStandingOf(execution);
  const endedAt = execution.terminalAt;
  if (standing === "Waiting" || endedAt === undefined)
    return {
      at: execution.registeredAt,
      happened: { id: "figures-happened-asked" },
    };
  return {
    at: endedAt,
    happened:
      standing === "Answered"
        ? { id: "figures-happened-answered" }
        : { id: "figures-happened-withdrawn" },
  };
}

export function approvalAnsweredLine(
  read: ExecutionResponse,
): Copy | undefined {
  const answered = read.result?.approval;
  if (answered === undefined) return undefined;
  switch (answered.resolution) {
    case "Approve":
      return { id: "ticket-approval-approved-by" };
    case "Reject":
      return { id: "ticket-approval-rejected-by" };
  }
}
