import type { EvaluationApprovalShownAbsence } from "../contract/rosters.ts";
import { outputPreviewBytesMax } from "../contract/http.ts";
import type { ExecutionId } from "./schedulerIdentity.ts";
import type { HandoffArtifact } from "./finalizerPreparation.ts";
import type { EvaluationApprovalChangesAt } from "./evaluationApprovalChanges.ts";

export interface EvaluationApprovalShownPosition {
  readonly stage: number;
  readonly evaluator: number;
}

export interface EvaluationApprovalShows {
  readonly workCycle: number;
  readonly stage: number;
  readonly positions: readonly EvaluationApprovalShownPosition[];
}

export interface EvaluationApprovalShownRun extends EvaluationApprovalShownPosition {
  readonly execution: ExecutionId;
  readonly workCycle: number;
  readonly generation: number;
  readonly passed: boolean;
  readonly document?: {
    readonly ordinal: number;
    readonly bytes: number;
    readonly output?: string;
  };
  readonly changes?: HandoffArtifact;
}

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

function evaluationApprovalShownLater(
  run: EvaluationApprovalShownRun,
  other: EvaluationApprovalShownRun,
): boolean {
  if (run.stage !== other.stage) return run.stage > other.stage;
  if (run.generation !== other.generation)
    return run.generation > other.generation;
  return run.evaluator > other.evaluator;
}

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

export function evaluationApprovalChangesAt(
  shows: EvaluationApprovalShows,
  runs: readonly EvaluationApprovalShownRun[],
): EvaluationApprovalChangesAt {
  const chosen = evaluationApprovalShownChosen(shows, runs);
  return chosen?.passed === true && chosen.changes !== undefined
    ? { at: "Artifact", artifact: chosen.changes }
    : { at: "Absent" };
}

export function evaluationApprovalShownApprovable(
  shown: EvaluationApprovalShown | undefined,
): boolean {
  if (shown === undefined) return true;
  return shown.shown === "Document" && shown.bytes <= outputPreviewBytesMax;
}
