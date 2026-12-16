import {
  changeSummaryDestructive,
  changeSummaryVersion,
} from "../contract/changeSummary.ts";
import type {
  EvaluationApprovalDestructiveRuleReason,
  EvaluationApprovalWorkloadRuleReason,
} from "../contract/rosters.ts";
import type { ApprovalApprovers } from "../contract/workloadConfiguration.ts";
import type { EvaluationApprovalChanges } from "./evaluationApprovalChanges.ts";

export interface EvaluationApprovalDestructive {
  readonly approvers: ApprovalApprovers;
}

export type EvaluationApprovalRule =
  | {
      readonly inForce: "Workload";
      readonly because: EvaluationApprovalWorkloadRuleReason;
      readonly approvers: ApprovalApprovers;
    }
  | {
      readonly inForce: "Destructive";
      readonly because: EvaluationApprovalDestructiveRuleReason;
      readonly approvers: ApprovalApprovers;
    }
  | { readonly inForce: "Unknown"; readonly because: "SummaryUnavailable" };

export interface EvaluationApprovalRuled {
  readonly approvers: ApprovalApprovers;
  readonly destructive?: EvaluationApprovalDestructive | undefined;
  readonly changes?: EvaluationApprovalChanges | undefined;
}

export function evaluationApprovalRule(
  approval: EvaluationApprovalRuled,
): EvaluationApprovalRule {
  const { destructive, changes } = approval;
  if (destructive === undefined)
    return {
      inForce: "Workload",
      because: "NoDestructiveRule",
      approvers: approval.approvers,
    };
  if (changes === undefined)
    throw new Error(
      "approval rule: a destructive rule reads with no change summary",
    );
  const held = (because: EvaluationApprovalDestructiveRuleReason) =>
    ({
      inForce: "Destructive",
      because,
      approvers: destructive.approvers,
    }) as const;
  switch (changes.read) {
    case "Read":
      return changeSummaryDestructive({
        version: changeSummaryVersion,
        changes: changes.changes,
      })
        ? held("SummaryDestructive")
        : {
            inForce: "Workload",
            because: "SummaryNotDestructive",
            approvers: approval.approvers,
          };
    case "Absent":
      return held("SummaryAbsent");
    case "Unreadable":
      return held("SummaryUnreadable");
    case "Unavailable":
      return { inForce: "Unknown", because: "SummaryUnavailable" };
  }
}

export function evaluationApprovalRuleApprovable(
  rule: EvaluationApprovalRule,
): boolean {
  return !(
    rule.inForce === "Destructive" &&
    (rule.because === "SummaryAbsent" || rule.because === "SummaryUnreadable")
  );
}
