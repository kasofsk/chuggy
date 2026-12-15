/**
 * The document an evaluation approval shows, derived at each read from the
 * runs of the evaluator its workload names and never stored.
 *
 * THE RUN SHOWN IS CHOSEN BEFORE IT IS JUDGED. It is the named evaluator's in
 * the approval's own work cycle, from the latest earlier stage that ran it, of
 * the newest generation it ran in there, which may be older than that stage's
 * newest. That run is shown or nothing is: one that did not pass, or whose
 * result an attempt did not report, is not passed over for an older one.
 *
 * AN APPROVAL SHOWING NOTHING IS NOT APPROVED. Its document absent or larger
 * than a preview holds, an approval may still be rejected; one whose workload
 * shows nothing is answered as it always was.
 */

import type { EvaluationApprovalShownAbsence } from "../contract/rosters.ts";
import { outputPreviewBytesMax } from "./operationsView.ts";
import type { ExecutionId } from "./schedulerIdentity.ts";
import type { HandoffArtifact } from "./finalizerPreparation.ts";
import type { EvaluationApprovalChangesAt } from "./evaluationApprovalChanges.ts";

/** One stage and evaluator of a plan, by their keys, each counting from one. */
export interface EvaluationApprovalShownPosition {
  readonly stage: number;
  readonly evaluator: number;
}

/** Where an approval stands, and where its plan runs the evaluator it shows before it. */
export interface EvaluationApprovalShows {
  readonly workCycle: number;
  readonly stage: number;
  readonly positions: readonly EvaluationApprovalShownPosition[];
}

/** One run of an evaluator, and the artifact its result holds at the document's path where it holds one. */
export interface EvaluationApprovalShownRun extends EvaluationApprovalShownPosition {
  readonly execution: ExecutionId;
  readonly workCycle: number;
  readonly generation: number;
  /** Whether it Passed with a result an attempt reported. */
  readonly passed: boolean;
  readonly document?: {
    readonly ordinal: number;
    readonly bytes: number;
    /** The name of the declared output at its path, absent where none is declared there. */
    readonly output?: string;
  };
  /** The handoff its result holds at the change summary's path, where the approval names one and the result holds it. */
  readonly changes?: HandoffArtifact;
}

/** The document an approval shows: the execution and the artifact to fetch, or why there is none. */
export type EvaluationApprovalShown =
  | {
      readonly shown: "Document";
      readonly execution: ExecutionId;
      readonly ordinal: number;
      readonly bytes: number;
      readonly output: string;
    }
  | {
      readonly shown: "Absent";
      readonly absence: EvaluationApprovalShownAbsence;
    };

/** Whether `run` is of the evaluator `shows` names, in an earlier stage of its work cycle. */
function evaluationApprovalShownEligible(
  shows: EvaluationApprovalShows,
  run: EvaluationApprovalShownRun,
): boolean {
  return (
    run.workCycle === shows.workCycle &&
    run.stage < shows.stage &&
    shows.positions.some(
      (position) =>
        position.stage === run.stage && position.evaluator === run.evaluator,
    )
  );
}

/** Whether `run` is shown before `other`: a later stage, then a newer generation, then a later evaluator. */
function evaluationApprovalShownLater(
  run: EvaluationApprovalShownRun,
  other: EvaluationApprovalShownRun,
): boolean {
  if (run.stage !== other.stage) return run.stage > other.stage;
  if (run.generation !== other.generation)
    return run.generation > other.generation;
  return run.evaluator > other.evaluator;
}

/** The one run of the evaluator's `runs` an approval standing where `shows` says is shown, or none where none ran. */
function evaluationApprovalShownChosen(
  shows: EvaluationApprovalShows,
  runs: readonly EvaluationApprovalShownRun[],
): EvaluationApprovalShownRun | undefined {
  if (!Number.isSafeInteger(shows.stage) || shows.stage < 1)
    throw new RangeError("approval shown: the approval's stage is not a key");
  let chosen: EvaluationApprovalShownRun | undefined;
  for (const run of runs)
    if (
      evaluationApprovalShownEligible(shows, run) &&
      (chosen === undefined || evaluationApprovalShownLater(run, chosen))
    )
      chosen = run;
  return chosen;
}

/** What an approval standing where `shows` says shows, of the evaluator's `runs`. */
export function evaluationApprovalShown(
  shows: EvaluationApprovalShows,
  runs: readonly EvaluationApprovalShownRun[],
): EvaluationApprovalShown {
  const chosen = evaluationApprovalShownChosen(shows, runs);
  if (chosen === undefined)
    return { shown: "Absent", absence: "EvaluatorNotRun" };
  if (!chosen.passed) return { shown: "Absent", absence: "EvaluatorNotPassed" };
  const document = chosen.document;
  if (document?.output === undefined)
    return { shown: "Absent", absence: "DocumentNotHandedBack" };
  return {
    shown: "Document",
    execution: chosen.execution,
    ordinal: document.ordinal,
    bytes: document.bytes,
    output: document.output,
  };
}

/**
 * Where the change summary of an approval standing where `shows` says is: the
 * handoff the run it shows holds at the summary's path, or `Absent` where that
 * run did not run, did not pass, or holds none there. It is the same run the
 * document is shown from, so the two never describe different runs.
 */
export function evaluationApprovalChangesAt(
  shows: EvaluationApprovalShows,
  runs: readonly EvaluationApprovalShownRun[],
): EvaluationApprovalChangesAt {
  const chosen = evaluationApprovalShownChosen(shows, runs);
  return chosen?.passed === true && chosen.changes !== undefined
    ? { at: "Artifact", artifact: chosen.changes }
    : { at: "Absent" };
}

/** Whether an approval showing `shown` may be approved: it shows nothing, or a document a preview holds. */
export function evaluationApprovalShownApprovable(
  shown: EvaluationApprovalShown | undefined,
): boolean {
  if (shown === undefined) return true;
  return shown.shown === "Document" && shown.bytes <= outputPreviewBytesMax;
}
