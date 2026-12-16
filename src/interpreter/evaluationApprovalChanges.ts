import {
  changeSummaryBytesMax,
  changeSummaryDestructiveChanges,
  changeSummaryRead,
  type ChangeSummary,
  type ChangeSummaryChange,
} from "../contract/changeSummary.ts";
import {
  changeSummaryEffects,
  type ChangeSummaryEffect,
  type EvaluationApprovalChangesUnreadable,
} from "../contract/rosters.ts";
import type {
  HandoffArtifact,
  HandoffContentPort,
} from "./finalizerPreparation.ts";
import type { Partition } from "./projectStore.ts";

export type EvaluationApprovalChangesAt =
  | { readonly at: "Absent" }
  | { readonly at: "Artifact"; readonly artifact: HandoffArtifact };

export type EvaluationApprovalChangeCounts = Readonly<
  Record<ChangeSummaryEffect, number>
>;

export type EvaluationApprovalChanges =
  | {
      readonly read: "Read";
      readonly changes: readonly ChangeSummaryChange[];
      readonly counts: EvaluationApprovalChangeCounts;
    }
  | { readonly read: "Absent" }
  | {
      readonly read: "Unreadable";
      readonly rule: EvaluationApprovalChangesUnreadable;
    }
  | { readonly read: "Unavailable" };

interface EvaluationApprovalChangesLocated {
  readonly changesAt?: EvaluationApprovalChangesAt;
}

export type EvaluationApprovalChangesRead<
  Approval extends EvaluationApprovalChangesLocated,
> = Omit<Approval, "changesAt"> & {
  readonly changes?: EvaluationApprovalChanges;
};

interface EvaluationApprovalChangesAction {
  readonly approval?: EvaluationApprovalChangesLocated;
}

export type EvaluationApprovalChangesActionRead<
  Action extends EvaluationApprovalChangesAction,
> = Omit<Action, "approval"> & {
  readonly approval?: EvaluationApprovalChangesRead<
    NonNullable<Action["approval"]>
  >;
};

export function evaluationApprovalChangesOf(
  summary: ChangeSummary,
): EvaluationApprovalChanges {
  const destructive = changeSummaryDestructiveChanges(summary);
  const led = new Set(destructive);
  const changes = [
    ...destructive,
    ...summary.changes.filter((change) => !led.has(change)),
  ];
  if (changes.length !== summary.changes.length)
    throw new Error("approval changes: an ordering lost or gained a change");
  const counts = Object.fromEntries(
    changeSummaryEffects.map((effect) => [
      effect,
      summary.changes.filter((change) => change.effect === effect).length,
    ]),
  ) as Record<ChangeSummaryEffect, number>;
  return { read: "Read", changes, counts };
}

export async function evaluationApprovalChanges(
  handoffs: HandoffContentPort | undefined,
  partition: Partition,
  at: EvaluationApprovalChangesAt,
): Promise<EvaluationApprovalChanges> {
  if (at.at === "Absent") return { read: "Absent" };
  if (at.artifact.bytes > changeSummaryBytesMax)
    return { read: "Unreadable", rule: "BytesOverBound" };
  if (handoffs === undefined)
    throw new Error("approval changes: no handoff reader was composed");
  const drawn = await handoffs.readHandoff({
    partition,
    artifacts: [at.artifact],
  });
  if (drawn.read === "Unavailable") return { read: "Unavailable" };
  if (drawn.read === "Rejected")
    return { read: "Unreadable", rule: "ContentUnverified" };
  const [file, ...rest] = drawn.files;
  if (file === undefined || rest.length > 0 || file.path !== at.artifact.path)
    throw new Error("approval changes: a read answered other than one file");
  const read = changeSummaryRead(file.content);
  return read.read === "Read"
    ? evaluationApprovalChangesOf(read.summary)
    : { read: "Unreadable", rule: read.rule };
}

export async function evaluationApprovalChangesReadOf<
  Approval extends EvaluationApprovalChangesLocated,
>(
  handoffs: HandoffContentPort | undefined,
  partition: Partition,
  approval: Approval,
): Promise<EvaluationApprovalChangesRead<Approval>> {
  const { changesAt, ...rest } = approval;
  if (changesAt === undefined) return rest;
  return {
    ...rest,
    changes: await evaluationApprovalChanges(handoffs, partition, changesAt),
  };
}

export async function evaluationApprovalsChangesRead<
  Action extends EvaluationApprovalChangesAction,
>(
  handoffs: HandoffContentPort | undefined,
  partition: Partition,
  actions: readonly Action[],
): Promise<readonly EvaluationApprovalChangesActionRead<Action>[]> {
  const read: EvaluationApprovalChangesActionRead<Action>[] = [];
  for (const action of actions) {
    const { approval, ...rest } = action;
    read.push(
      approval === undefined
        ? rest
        : {
            ...rest,
            approval: await evaluationApprovalChangesReadOf(
              handoffs,
              partition,
              approval,
            ),
          },
    );
  }
  return read;
}
