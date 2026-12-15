/**
 * What an evaluation approval's change summary says, read at each read of the
 * approval from the artifact store and never stored.
 *
 * THE STORE LOCATES, THIS READS. The approval is derived where the artifact
 * store cannot be reached, so the store answers where the summary is: the
 * handoff of the run the approval shows, at the path its workload names. The
 * bytes are drawn here, through `HandoffContentPort`, pinned to the digest that
 * run recorded, and only after its recorded size is held to the bound a summary
 * may weigh, so a summary too large to be one is never drawn at all.
 *
 * AN OUTAGE IS NOT EVIDENCE ABOUT A SUMMARY. A store that could not be asked
 * answers `Unavailable` for this field alone; the rest of the approval's read
 * stands as it was.
 *
 * DESTRUCTIVE ENTRIES LEAD. A read summary is answered with its deletes and
 * replaces first and the rest after, each in document order, beside how many
 * of each effect it holds.
 */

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

/** Where an approval's change summary is, as the store finds it: the handoff holding it, or none. */
export type EvaluationApprovalChangesAt =
  | { readonly at: "Absent" }
  | { readonly at: "Artifact"; readonly artifact: HandoffArtifact };

/** How many changes of each effect a summary holds. */
export type EvaluationApprovalChangeCounts = Readonly<
  Record<ChangeSummaryEffect, number>
>;

/** What an approval's change summary says, or why it says nothing. */
export type EvaluationApprovalChanges =
  | {
      readonly read: "Read";
      /** The destructive changes first and then the rest, each in document order. */
      readonly changes: readonly ChangeSummaryChange[];
      readonly counts: EvaluationApprovalChangeCounts;
    }
  | { readonly read: "Absent" }
  | {
      readonly read: "Unreadable";
      readonly rule: EvaluationApprovalChangesUnreadable;
    }
  | { readonly read: "Unavailable" };

/** An approval as a store reads it, which may say where its change summary is. */
interface EvaluationApprovalChangesLocated {
  readonly changesAt?: EvaluationApprovalChangesAt;
}

/** That approval with what its summary says in place of where it is. */
export type EvaluationApprovalChangesRead<
  Approval extends EvaluationApprovalChangesLocated,
> = Omit<Approval, "changesAt"> & {
  readonly changes?: EvaluationApprovalChanges;
};

/** An action as a store reads it, which an evaluation approval's approval rides on. */
interface EvaluationApprovalChangesAction {
  readonly approval?: EvaluationApprovalChangesLocated;
}

/** That action with its approval's summary read. */
export type EvaluationApprovalChangesActionRead<
  Action extends EvaluationApprovalChangesAction,
> = Omit<Action, "approval"> & {
  readonly approval?: EvaluationApprovalChangesRead<
    NonNullable<Action["approval"]>
  >;
};

/** A read summary as an approval answers it: its destructive changes first, and the count of each effect. */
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

/**
 * What the summary at `at` says, drawn from the artifact store only where its
 * recorded size is within the bound. A composition with no store serves every
 * approval that names no summary, and raises at the first that draws one.
 */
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

/** `approval` with what its summary says in place of where it is, reading nothing where its workload names none. */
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

/** `actions` with each approval's summary read, one approval at a time. */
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
