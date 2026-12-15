/**
 * Which approvers an evaluation approval is answered under, and why: the one
 * rule its read reports and its answer is held to.
 *
 * A DESTRUCTIVE RULE IS DECIDED BY THE SUMMARY. Where the workload has one, a
 * summary reading a `Delete` or a `Replace` puts its approvers in force, and so
 * does a summary that is absent or unreadable, since a change chuggy could not
 * classify is not taken to be safe. A summary the artifact store could not be
 * asked for leaves the rule unknown. A workload with no destructive rule is
 * answered under its own approvers whatever its summary says.
 *
 * NOTHING IS STORED. The approvers are the ticket's pinned configuration and
 * the summary its immutable artifact, so the rule an answer was made under is
 * derived again from both.
 */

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

/** An approval's destructive rule, as its workload states it. */
export interface EvaluationApprovalDestructive {
  readonly approvers: ApprovalApprovers;
}

/** The rule an approval is answered under: whose approvers and why, or that it is not known. */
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

/** What the rule is decided from: the workload's approvers, its destructive rule where it has one, and what its summary says. */
export interface EvaluationApprovalRuled {
  readonly approvers: ApprovalApprovers;
  readonly destructive?: EvaluationApprovalDestructive | undefined;
  readonly changes?: EvaluationApprovalChanges | undefined;
}

/** The rule `approval` is answered under. */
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

/** Whether `rule` lets an Approve be given at all: a change chuggy could not classify is never approved. */
export function evaluationApprovalRuleApprovable(
  rule: EvaluationApprovalRule,
): boolean {
  return !(
    rule.inForce === "Destructive" &&
    (rule.because === "SummaryAbsent" || rule.because === "SummaryUnreadable")
  );
}
