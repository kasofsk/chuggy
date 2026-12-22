import type {
  ApprovalRole,
  ChangeSummaryEffect,
} from "../../../../src/contract/rosters.ts";
import type {
  ExecutionResponse,
  ExecutionSummary,
  NativeActionResponse,
} from "../../../../src/contract/responses.ts";
import { copyOrDataText } from "./copy.ts";
import type { Copy, CopyText } from "./copy.ts";
import {
  nativeActionAnswers,
  nativeActionApproveWithheld,
} from "./nativeActionAnswers.ts";
import type { TicketAction } from "./ticketActions.ts";
import { stageEvaluatorsCurrent, stageLabel } from "./ticketLedger.ts";
import type { Ledger, StageNames } from "./ticketLedger.ts";

type ApprovalAsks = NonNullable<NativeActionResponse["approval"]>;

export type ApprovalApprovers =
  | { readonly by: "Role"; readonly role: Copy }
  | { readonly by: "People"; readonly people: readonly string[] };

type ApprovalChange = NonNullable<
  Extract<ApprovalAsks["changes"], { readonly read: "Read" }>
>["changes"][number];

const approvalChangesUnfoldedMax = 5;

const approvalChangesCountedEffects: readonly ChangeSummaryEffect[] = [
  "Replace",
  "Delete",
  "Update",
  "Create",
];

export interface ApprovalChangeDrawn {
  readonly subject: string;
  readonly effect: ChangeSummaryEffect;
  readonly sign: string;
  readonly word: Copy;
  readonly destructive: boolean;
}

export type ApprovalChangesDrawn =
  | {
      readonly read: "Read";
      readonly counts: readonly {
        readonly word: Copy;
        readonly count: number;
      }[];
      readonly shown: readonly ApprovalChangeDrawn[];
      readonly folded: readonly ApprovalChangeDrawn[];
    }
  | { readonly read: "Said"; readonly said: Copy };

export interface ApprovalAsked {
  readonly action: string;
  readonly answers: readonly TicketAction[];
  readonly step: string;
  readonly cycle: number;
  readonly instructions: string | undefined;
  readonly approvers: ApprovalApprovers;
  readonly approversBecause: Copy | undefined;
  readonly changes: ApprovalChangesDrawn | undefined;
  readonly shown: ApprovalAsks["shown"];
  readonly shownName: Copy;
  readonly withheld: Copy | undefined;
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

export function approvalApproversInForce(
  asks: ApprovalAsks,
): ApprovalAsks["approvers"] {
  return asks.rule.inForce === "Unknown" ? asks.approvers : asks.rule.approvers;
}

function approvalApproversBecause(asks: ApprovalAsks): Copy | undefined {
  if (asks.rule.inForce !== "Destructive") return undefined;
  switch (asks.rule.because) {
    case "SummaryDestructive":
      return { id: "ticket-approval-because-destructive" };
    case "SummaryAbsent":
    case "SummaryUnreadable":
      return { id: "ticket-approval-because-unread" };
  }
}

function approvalEffectDrawn(
  effect: ChangeSummaryEffect,
): Omit<ApprovalChangeDrawn, "subject" | "effect"> {
  switch (effect) {
    case "Replace":
      return {
        sign: "±",
        word: { id: "ticket-approval-effect-replace" },
        destructive: true,
      };
    case "Delete":
      return {
        sign: "−",
        word: { id: "ticket-approval-effect-delete" },
        destructive: true,
      };
    case "Update":
      return {
        sign: "~",
        word: { id: "ticket-approval-effect-update" },
        destructive: false,
      };
    case "Create":
      return {
        sign: "+",
        word: { id: "ticket-approval-effect-create" },
        destructive: false,
      };
  }
}

function approvalChangeDrawn(change: ApprovalChange): ApprovalChangeDrawn {
  return {
    subject: change.subject,
    effect: change.effect,
    ...approvalEffectDrawn(change.effect),
  };
}

function approvalChangesDrawn(
  changes: NonNullable<ApprovalAsks["changes"]>,
): ApprovalChangesDrawn {
  switch (changes.read) {
    case "Read": {
      if (changes.changes.length === 0)
        return { read: "Said", said: { id: "ticket-approval-changes-none" } };
      const drawn = changes.changes.map(approvalChangeDrawn);
      const rest = drawn.filter((change) => !change.destructive);
      return {
        read: "Read",
        counts: approvalChangesCountedEffects
          .filter((effect) => changes.counts[effect] > 0)
          .map((effect) => ({
            word: approvalEffectDrawn(effect).word,
            count: changes.counts[effect],
          })),
        shown: [
          ...drawn.filter((change) => change.destructive),
          ...rest.slice(0, approvalChangesUnfoldedMax),
        ],
        folded: rest.slice(approvalChangesUnfoldedMax),
      };
    }
    case "Absent":
    case "Unreadable":
      return { read: "Said", said: { id: "ticket-approval-changes-unread" } };
    case "Unavailable":
      return {
        read: "Said",
        said: { id: "ticket-approval-changes-unavailable" },
      };
  }
}

function approvalShownName(asks: ApprovalAsks): Copy {
  return asks.changes === undefined
    ? { id: "ticket-approval-document" }
    : { id: "ticket-approval-plan" };
}

function approvalWithheld(
  action: NativeActionResponse,
  asks: ApprovalAsks,
): Copy | undefined {
  if (!action.answerable) return undefined;
  switch (nativeActionApproveWithheld(action)) {
    case undefined:
      return undefined;
    case "ShownDocumentUnavailable":
      return asks.changes === undefined
        ? { id: "ticket-approval-withheld-document" }
        : { id: "ticket-approval-withheld-plan" };
    case "ChangesUnclassified":
      return { id: "ticket-approval-withheld-changes" };
  }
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
          approvers: approvalApproversOf(approvalApproversInForce(asks)),
          approversBecause: approvalApproversBecause(asks),
          changes:
            asks.changes === undefined
              ? undefined
              : approvalChangesDrawn(asks.changes),
          shown: asks.shown,
          shownName: approvalShownName(asks),
          withheld: approvalWithheld(action, asks),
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
