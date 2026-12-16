import type {
  EvaluatorDefinition,
  FinalizationResult,
  ReleasedTicket,
  StageDefinition,
  TaskDefinition,
} from "./generated/modelTypes.ts";
import { asTicketId, type TicketId } from "./ids.ts";

export interface Config {
  readonly nTickets: number;
  readonly nTasks: number;
  readonly maxStages: number;
}

export function ticketIdUniverse(config: Config): readonly TicketId[] {
  const universe: TicketId[] = [];
  for (let j = 1; j <= config.nTickets * 2; j++) universe.push(asTicketId(j));
  return universe;
}

export function evaluatorTaskOf(key: number): TaskDefinition {
  return {
    workload: 4 * key - 3,
    inputs: 4 * key - 2,
    executionRequirements: 4 * key - 1,
    resultContract: 4 * key,
  };
}

export function evaluatorOf(key: number): EvaluatorDefinition {
  return { key, task: evaluatorTaskOf(key) };
}

export function everyEvaluator(config: Config): readonly EvaluatorDefinition[] {
  const roster: EvaluatorDefinition[] = [];
  for (let key = 1; key <= config.nTasks; key++) roster.push(evaluatorOf(key));
  return roster;
}

export function stageChoices(
  config: Config,
): readonly (readonly EvaluatorDefinition[])[] {
  let grown: (readonly EvaluatorDefinition[])[] = [[]];
  for (const entry of everyEvaluator(config))
    grown = [...grown, ...grown.map((roster) => [...roster, entry])];
  return grown.filter((roster) => roster.length >= 1);
}

export function defaultPlan(config: Config): readonly StageDefinition[] {
  return [{ key: 1, evaluators: everyEvaluator(config) }];
}

export function isValidPlan(
  config: Config,
  stages: readonly StageDefinition[],
): boolean {
  return (
    stages.length >= 1 &&
    stages.length <= config.maxStages &&
    stages.every((stage, index) => {
      const keys = stage.evaluators.map((e) => e.key);
      return (
        stage.key === index + 1 &&
        keys.length >= 1 &&
        new Set(keys).size === keys.length &&
        keys.every((key) => key >= 1 && key <= config.nTasks)
      );
    })
  );
}

export function releaseRef(id: number, slot: number): number {
  return 20 * id + slot;
}

export const revisionBand = 1000;

export function revisionRef(
  id: number,
  revision: number,
  slot: number,
): number {
  return releaseRef(id, slot) + revisionBand * (revision - 1);
}

export function revisedTicketOf(
  id: number,
  revision: number,
  dependencies: ReadonlySet<number>,
  stages: readonly StageDefinition[],
): ReleasedTicket {
  return {
    id,
    content: revisionRef(id, revision, 1),
    dependencies,
    workConfiguration: {
      workload: revisionRef(id, revision, 2),
      inputs: revisionRef(id, revision, 3),
      executionRequirements: revisionRef(id, revision, 4),
      resultContract: revisionRef(id, revision, 5),
    },
    evaluationPlan: { stages },
    finalizationConfiguration: revisionRef(id, revision, 6),
  };
}

export function releasedTicketOf(
  id: number,
  dependencies: ReadonlySet<number>,
  stages: readonly StageDefinition[],
): ReleasedTicket {
  return revisedTicketOf(id, 1, dependencies, stages);
}

export function releasedTicketBounded(
  config: Config,
  definition: ReleasedTicket,
): boolean {
  return isValidPlan(config, definition.evaluationPlan.stages);
}

export const aDispatchSource = 9;
export const anAcceptedSource = 11;
export const dispatchSources: readonly number[] = [
  aDispatchSource,
  aDispatchSource + 1,
];
export const acceptedSources: readonly number[] = [
  anAcceptedSource,
  anAcceptedSource + 1,
];

export const aFinalizationEvidence = 15;
export const finalizationEvidences: readonly number[] = [
  aFinalizationEvidence,
  aFinalizationEvidence + 1,
];

export const anInvalidationEvidence = 17;

export const finalizationResults: readonly FinalizationResult[] = (
  [
    "FinalizationSucceeded",
    "FinalizationNeedsWork",
    "FinalizationResultUnavailable",
  ] as const
).flatMap((type) => finalizationEvidences.map((value) => ({ type, value })));
