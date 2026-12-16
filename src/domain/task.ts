import type {
  TaskDefinition,
  TaskIdentity,
  TaskObligation,
} from "./generated/modelTypes.ts";

export function workTaskIdentity(ticket: number, cycle: number): TaskIdentity {
  return { type: "WorkTask", value: { ticket, cycle } };
}

export function evaluationTaskOf(
  ticket: number,
  workCycle: number,
  stage: number,
  generation: number,
  evaluator: number,
): TaskIdentity {
  return {
    type: "EvaluationTask",
    value: { ticket, workCycle, stage, generation, evaluator },
  };
}

export function taskIdentityEquals(
  left: TaskIdentity,
  right: TaskIdentity,
): boolean {
  if (left.type === "WorkTask") {
    return (
      right.type === "WorkTask" &&
      left.value.ticket === right.value.ticket &&
      left.value.cycle === right.value.cycle
    );
  }
  return (
    right.type === "EvaluationTask" &&
    left.value.ticket === right.value.ticket &&
    left.value.workCycle === right.value.workCycle &&
    left.value.stage === right.value.stage &&
    left.value.generation === right.value.generation &&
    left.value.evaluator === right.value.evaluator
  );
}

export function taskOwner(identity: TaskIdentity): number {
  return identity.value.ticket;
}

export function taskIdentityValid(identity: TaskIdentity): boolean {
  if (identity.type === "WorkTask")
    return identity.value.ticket > 0 && identity.value.cycle > 0;
  return (
    identity.value.ticket > 0 &&
    identity.value.workCycle > 0 &&
    identity.value.stage > 0 &&
    identity.value.generation > 0 &&
    identity.value.evaluator > 0
  );
}

export function taskDefinitionValid(definition: TaskDefinition): boolean {
  return (
    definition.workload > 0 &&
    definition.inputs > 0 &&
    definition.executionRequirements > 0 &&
    definition.resultContract > 0
  );
}

export function taskObligationValid(obligation: TaskObligation): boolean {
  return (
    taskIdentityValid(obligation.task) &&
    taskDefinitionValid(obligation.definition) &&
    obligation.contextRef > 0
  );
}

export function taskDefinitionEquals(
  left: TaskDefinition,
  right: TaskDefinition,
): boolean {
  return (
    left.workload === right.workload &&
    left.inputs === right.inputs &&
    left.executionRequirements === right.executionRequirements &&
    left.resultContract === right.resultContract
  );
}

export function taskObligationEquals(
  left: TaskObligation,
  right: TaskObligation,
): boolean {
  return (
    taskIdentityEquals(left.task, right.task) &&
    taskDefinitionEquals(left.definition, right.definition) &&
    left.contextRef === right.contextRef
  );
}
