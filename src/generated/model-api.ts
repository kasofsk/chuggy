import * as z from "zod";

import type {
  EvaluationReworkEntry,
  WorkCause,
  ReleasedContent,
  WorkInput,
  WorkExecution,
  WorkEscalation,
  EvaluationFailureEscalation,
  EvaluationTaskIdentity,
  FinalizationOperation,
  FinalizationEscalation,
  EvaluationInput,
  TaskDefinition,
  EvaluatorDefinition,
  StageDefinition,
  EvaluationPlan,
  EvaluatorResult,
  EvaluatorStatus,
  StageRun,
  EvaluationProgress,
  EvaluationState,
  EvaluationInstance,
  Escalation,
  FinalizationResult,
  FinalizationResultReport,
  ArtifactMark,
  ReleasedTicket,
  TicketState,
  Ticket,
  TicketLedger,
  WorkTaskIdentity,
  TaskIdentity,
  InstallationId,
  TicketRef,
  TicketGraph,
  TaskObligation,
  ValidatedTaskResult,
  EvaluationVerdict,
  TaskFailure,
  FailureKind,
  TaskTerminalReport,
  TaskTerminalFact,
  EvaluationReworkFact,
  EvaluationInvalidatedFact,
  EvaluationFailureInvalidatedFact,
  WorkResultAcceptedEvent,
  WorkFailureEvent,
  FinalizationFact,
  TicketUpdate,
  TicketEvent,
  TicketTaskObligation,
  FinalizationObligation,
  TaskCancellation,
  Obligation,
  SuccessfulTicketDecision,
  InvalidateEvaluationRequest,
  TicketCommand,
  RefusedDependencies,
  CurrentTaskRefusal,
  CurrentFinalizationRefusal,
  CurrentEvaluationRefusal,
  StaleRevision,
  TicketRefusal,
  TicketDecision,
  LastDecision,
  Entry,
  EvaluationFailureDisposition,
  Resume,
} from "../domain/generated/modelTypes.ts";

export type ModelJson =
  | null
  | boolean
  | number
  | string
  | readonly ModelJson[]
  | { readonly [key: string]: ModelJson };

function encodeJson(value: unknown): ModelJson {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value))
      throw new TypeError("model integer is not a safe JavaScript integer");
    return value;
  }
  if (value instanceof Set) return [...value].map(encodeJson);
  if (value instanceof Map)
    return [...value].map(([key, item]) => [encodeJson(key), encodeJson(item)]);
  if (Array.isArray(value)) return value.map(encodeJson);
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, encodeJson(item)]),
    );
  throw new TypeError("value is not a model JSON value");
}

function distinctJson(values: readonly unknown[]): boolean {
  const seen = new Set<string>();
  for (const value of values) {
    const key = JSON.stringify(value);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export const evaluationReworkEntrySchema: z.ZodType<EvaluationReworkEntry> = z
  .object({
    evaluator: z.number().int().safe(),
    resultRef: z.number().int().safe(),
  })
  .readonly();
const evaluationReworkEntrySchemaWire: z.ZodType<EvaluationReworkEntry> = z
  .object({
    evaluator: z.number().int().safe(),
    resultRef: z.number().int().safe(),
  })
  .readonly();
export function encodeEvaluationReworkEntry(
  value: EvaluationReworkEntry,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationReworkEntry(
  value: unknown,
): EvaluationReworkEntry {
  return evaluationReworkEntrySchemaWire.parse(value);
}

export const workCauseSchema: z.ZodType<WorkCause> = z.union([
  z.literal("InitialWork"),
  z
    .object({
      type: z.literal("EvaluationRework"),
      value: z.array(evaluationReworkEntrySchema).readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationRework"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("StackInvalidated"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
const workCauseSchemaWire: z.ZodType<WorkCause> = z.union([
  z.literal("InitialWork"),
  z
    .object({
      type: z.literal("EvaluationRework"),
      value: z.array(evaluationReworkEntrySchemaWire).readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationRework"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("StackInvalidated"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
export function encodeWorkCause(value: WorkCause): ModelJson {
  return encodeJson(value);
}
export function decodeWorkCause(value: unknown): WorkCause {
  return workCauseSchemaWire.parse(value);
}

export const releasedContentSchema: z.ZodType<ReleasedContent> = z
  .number()
  .int()
  .safe();
const releasedContentSchemaWire: z.ZodType<ReleasedContent> = z
  .number()
  .int()
  .safe();
export function encodeReleasedContent(value: ReleasedContent): ModelJson {
  return encodeJson(value);
}
export function decodeReleasedContent(value: unknown): ReleasedContent {
  return releasedContentSchemaWire.parse(value);
}

export const workInputSchema: z.ZodType<WorkInput> = z
  .object({
    released: releasedContentSchema,
    cause: workCauseSchema,
    retryEvidence: z.array(z.number().int().safe()).readonly(),
  })
  .readonly();
const workInputSchemaWire: z.ZodType<WorkInput> = z
  .object({
    released: releasedContentSchemaWire,
    cause: workCauseSchemaWire,
    retryEvidence: z.array(z.number().int().safe()).readonly(),
  })
  .readonly();
export function encodeWorkInput(value: WorkInput): ModelJson {
  return encodeJson(value);
}
export function decodeWorkInput(value: unknown): WorkInput {
  return workInputSchemaWire.parse(value);
}

export const workExecutionSchema: z.ZodType<WorkExecution> = z
  .object({ input: workInputSchema, source: z.number().int().safe() })
  .readonly();
const workExecutionSchemaWire: z.ZodType<WorkExecution> = z
  .object({ input: workInputSchemaWire, source: z.number().int().safe() })
  .readonly();
export function encodeWorkExecution(value: WorkExecution): ModelJson {
  return encodeJson(value);
}
export function decodeWorkExecution(value: unknown): WorkExecution {
  return workExecutionSchemaWire.parse(value);
}

export const workEscalationSchema: z.ZodType<WorkEscalation> = z
  .object({
    resumeInput: workInputSchema,
    source: z.number().int().safe(),
    evidence: z.number().int().safe(),
  })
  .readonly();
const workEscalationSchemaWire: z.ZodType<WorkEscalation> = z
  .object({
    resumeInput: workInputSchemaWire,
    source: z.number().int().safe(),
    evidence: z.number().int().safe(),
  })
  .readonly();
export function encodeWorkEscalation(value: WorkEscalation): ModelJson {
  return encodeJson(value);
}
export function decodeWorkEscalation(value: unknown): WorkEscalation {
  return workEscalationSchemaWire.parse(value);
}

export const evaluationFailureEscalationSchema: z.ZodType<EvaluationFailureEscalation> =
  z
    .object({
      evidence: z.array(evaluationReworkEntrySchema).readonly(),
      source: z.number().int().safe(),
    })
    .readonly();
const evaluationFailureEscalationSchemaWire: z.ZodType<EvaluationFailureEscalation> =
  z
    .object({
      evidence: z.array(evaluationReworkEntrySchemaWire).readonly(),
      source: z.number().int().safe(),
    })
    .readonly();
export function encodeEvaluationFailureEscalation(
  value: EvaluationFailureEscalation,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationFailureEscalation(
  value: unknown,
): EvaluationFailureEscalation {
  return evaluationFailureEscalationSchemaWire.parse(value);
}

export const evaluationTaskIdentitySchema: z.ZodType<EvaluationTaskIdentity> = z
  .object({
    ticket: z.number().int().safe(),
    workCycle: z.number().int().safe(),
    stage: z.number().int().safe(),
    generation: z.number().int().safe(),
    evaluator: z.number().int().safe(),
  })
  .readonly();
const evaluationTaskIdentitySchemaWire: z.ZodType<EvaluationTaskIdentity> = z
  .object({
    ticket: z.number().int().safe(),
    workCycle: z.number().int().safe(),
    stage: z.number().int().safe(),
    generation: z.number().int().safe(),
    evaluator: z.number().int().safe(),
  })
  .readonly();
export function encodeEvaluationTaskIdentity(
  value: EvaluationTaskIdentity,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationTaskIdentity(
  value: unknown,
): EvaluationTaskIdentity {
  return evaluationTaskIdentitySchemaWire.parse(value);
}

export const finalizationOperationSchema: z.ZodType<FinalizationOperation> = z
  .object({
    workCycle: z.number().int().safe(),
    generation: z.number().int().safe(),
    input: z.number().int().safe(),
    source: z.number().int().safe(),
  })
  .readonly();
const finalizationOperationSchemaWire: z.ZodType<FinalizationOperation> = z
  .object({
    workCycle: z.number().int().safe(),
    generation: z.number().int().safe(),
    input: z.number().int().safe(),
    source: z.number().int().safe(),
  })
  .readonly();
export function encodeFinalizationOperation(
  value: FinalizationOperation,
): ModelJson {
  return encodeJson(value);
}
export function decodeFinalizationOperation(
  value: unknown,
): FinalizationOperation {
  return finalizationOperationSchemaWire.parse(value);
}

export const finalizationEscalationSchema: z.ZodType<FinalizationEscalation> = z
  .object({
    finalization: finalizationOperationSchema,
    evidence: z.number().int().safe(),
  })
  .readonly();
const finalizationEscalationSchemaWire: z.ZodType<FinalizationEscalation> = z
  .object({
    finalization: finalizationOperationSchemaWire,
    evidence: z.number().int().safe(),
  })
  .readonly();
export function encodeFinalizationEscalation(
  value: FinalizationEscalation,
): ModelJson {
  return encodeJson(value);
}
export function decodeFinalizationEscalation(
  value: unknown,
): FinalizationEscalation {
  return finalizationEscalationSchemaWire.parse(value);
}

export const evaluationInputSchema: z.ZodType<EvaluationInput> = z
  .object({
    ticket: z.number().int().safe(),
    workResult: z.number().int().safe(),
    acceptedSourceRef: z.number().int().safe(),
  })
  .readonly();
const evaluationInputSchemaWire: z.ZodType<EvaluationInput> = z
  .object({
    ticket: z.number().int().safe(),
    workResult: z.number().int().safe(),
    acceptedSourceRef: z.number().int().safe(),
  })
  .readonly();
export function encodeEvaluationInput(value: EvaluationInput): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationInput(value: unknown): EvaluationInput {
  return evaluationInputSchemaWire.parse(value);
}

export const taskDefinitionSchema: z.ZodType<TaskDefinition> = z
  .object({
    workload: z.number().int().safe(),
    inputs: z.number().int().safe(),
    executionRequirements: z.number().int().safe(),
    resultContract: z.number().int().safe(),
  })
  .readonly();
const taskDefinitionSchemaWire: z.ZodType<TaskDefinition> = z
  .object({
    workload: z.number().int().safe(),
    inputs: z.number().int().safe(),
    executionRequirements: z.number().int().safe(),
    resultContract: z.number().int().safe(),
  })
  .readonly();
export function encodeTaskDefinition(value: TaskDefinition): ModelJson {
  return encodeJson(value);
}
export function decodeTaskDefinition(value: unknown): TaskDefinition {
  return taskDefinitionSchemaWire.parse(value);
}

export const evaluatorDefinitionSchema: z.ZodType<EvaluatorDefinition> = z
  .object({ key: z.number().int().safe(), task: taskDefinitionSchema })
  .readonly();
const evaluatorDefinitionSchemaWire: z.ZodType<EvaluatorDefinition> = z
  .object({ key: z.number().int().safe(), task: taskDefinitionSchemaWire })
  .readonly();
export function encodeEvaluatorDefinition(
  value: EvaluatorDefinition,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluatorDefinition(value: unknown): EvaluatorDefinition {
  return evaluatorDefinitionSchemaWire.parse(value);
}

export const stageDefinitionSchema: z.ZodType<StageDefinition> = z
  .object({
    key: z.number().int().safe(),
    evaluators: z.array(evaluatorDefinitionSchema).readonly(),
  })
  .readonly();
const stageDefinitionSchemaWire: z.ZodType<StageDefinition> = z
  .object({
    key: z.number().int().safe(),
    evaluators: z.array(evaluatorDefinitionSchemaWire).readonly(),
  })
  .readonly();
export function encodeStageDefinition(value: StageDefinition): ModelJson {
  return encodeJson(value);
}
export function decodeStageDefinition(value: unknown): StageDefinition {
  return stageDefinitionSchemaWire.parse(value);
}

export const evaluationPlanSchema: z.ZodType<EvaluationPlan> = z
  .object({ stages: z.array(stageDefinitionSchema).readonly() })
  .readonly();
const evaluationPlanSchemaWire: z.ZodType<EvaluationPlan> = z
  .object({ stages: z.array(stageDefinitionSchemaWire).readonly() })
  .readonly();
export function encodeEvaluationPlan(value: EvaluationPlan): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationPlan(value: unknown): EvaluationPlan {
  return evaluationPlanSchemaWire.parse(value);
}

export const evaluatorResultSchema: z.ZodType<EvaluatorResult> = z.union([
  z
    .object({
      type: z.literal("EvaluatorPassed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluatorFailed"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
const evaluatorResultSchemaWire: z.ZodType<EvaluatorResult> = z.union([
  z
    .object({
      type: z.literal("EvaluatorPassed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluatorFailed"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
export function encodeEvaluatorResult(value: EvaluatorResult): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluatorResult(value: unknown): EvaluatorResult {
  return evaluatorResultSchemaWire.parse(value);
}

export const evaluatorStatusSchema: z.ZodType<EvaluatorStatus> = z.union([
  z.literal("Awaiting"),
  z
    .object({ type: z.literal("Produced"), value: evaluatorResultSchema })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluatorProcessFailed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluatorExecutionUnavailable"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
const evaluatorStatusSchemaWire: z.ZodType<EvaluatorStatus> = z.union([
  z.literal("Awaiting"),
  z
    .object({ type: z.literal("Produced"), value: evaluatorResultSchemaWire })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluatorProcessFailed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluatorExecutionUnavailable"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
export function encodeEvaluatorStatus(value: EvaluatorStatus): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluatorStatus(value: unknown): EvaluatorStatus {
  return evaluatorStatusSchemaWire.parse(value);
}

export const stageRunSchema: z.ZodType<StageRun> = z
  .object({
    stageIndex: z.number().int().safe(),
    generation: z.number().int().safe(),
    evaluators: z
      .map(z.number().int().safe(), evaluatorStatusSchema)
      .readonly(),
  })
  .readonly();
const stageRunSchemaWire: z.ZodType<StageRun> = z
  .object({
    stageIndex: z.number().int().safe(),
    generation: z.number().int().safe(),
    evaluators: z
      .array(z.tuple([z.number().int().safe(), evaluatorStatusSchemaWire]))
      .refine((entries) => distinctJson(entries.map(([key]) => key)), {
        message: "map contains a duplicate key",
      })
      .transform((entries) => new Map(entries)),
  })
  .readonly();
export function encodeStageRun(value: StageRun): ModelJson {
  return encodeJson(value);
}
export function decodeStageRun(value: unknown): StageRun {
  return stageRunSchemaWire.parse(value);
}

export const evaluationProgressSchema: z.ZodType<EvaluationProgress> = z
  .object({
    completedStages: z.array(stageRunSchema).readonly(),
    stage: stageRunSchema,
  })
  .readonly();
const evaluationProgressSchemaWire: z.ZodType<EvaluationProgress> = z
  .object({
    completedStages: z.array(stageRunSchemaWire).readonly(),
    stage: stageRunSchemaWire,
  })
  .readonly();
export function encodeEvaluationProgress(value: EvaluationProgress): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationProgress(value: unknown): EvaluationProgress {
  return evaluationProgressSchemaWire.parse(value);
}

export const evaluationStateSchema: z.ZodType<EvaluationState> = z.union([
  z
    .object({ type: z.literal("Running"), value: evaluationProgressSchema })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationPassed"),
      value: z.array(stageRunSchema).readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationFailed"),
      value: z.array(stageRunSchema).readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationBlocked"),
      value: evaluationProgressSchema,
    })
    .readonly(),
]);
const evaluationStateSchemaWire: z.ZodType<EvaluationState> = z.union([
  z
    .object({ type: z.literal("Running"), value: evaluationProgressSchemaWire })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationPassed"),
      value: z.array(stageRunSchemaWire).readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationFailed"),
      value: z.array(stageRunSchemaWire).readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationBlocked"),
      value: evaluationProgressSchemaWire,
    })
    .readonly(),
]);
export function encodeEvaluationState(value: EvaluationState): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationState(value: unknown): EvaluationState {
  return evaluationStateSchemaWire.parse(value);
}

export const evaluationInstanceSchema: z.ZodType<EvaluationInstance> = z
  .object({
    workCycle: z.number().int().safe(),
    input: evaluationInputSchema,
    plan: evaluationPlanSchema,
    state: evaluationStateSchema,
  })
  .readonly();
const evaluationInstanceSchemaWire: z.ZodType<EvaluationInstance> = z
  .object({
    workCycle: z.number().int().safe(),
    input: evaluationInputSchemaWire,
    plan: evaluationPlanSchemaWire,
    state: evaluationStateSchemaWire,
  })
  .readonly();
export function encodeEvaluationInstance(value: EvaluationInstance): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationInstance(value: unknown): EvaluationInstance {
  return evaluationInstanceSchemaWire.parse(value);
}

export const escalationSchema: z.ZodType<Escalation> = z.union([
  z
    .object({
      type: z.literal("WorkFailureEscalated"),
      value: workEscalationSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("WorkExecutionUnavailableEscalated"),
      value: workEscalationSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationFailureEscalated"),
      value: evaluationFailureEscalationSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationBlockedEscalated"),
      value: evaluationInstanceSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationUnavailableEscalated"),
      value: finalizationEscalationSchema,
    })
    .readonly(),
]);
const escalationSchemaWire: z.ZodType<Escalation> = z.union([
  z
    .object({
      type: z.literal("WorkFailureEscalated"),
      value: workEscalationSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("WorkExecutionUnavailableEscalated"),
      value: workEscalationSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationFailureEscalated"),
      value: evaluationFailureEscalationSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationBlockedEscalated"),
      value: evaluationInstanceSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationUnavailableEscalated"),
      value: finalizationEscalationSchemaWire,
    })
    .readonly(),
]);
export function encodeEscalation(value: Escalation): ModelJson {
  return encodeJson(value);
}
export function decodeEscalation(value: unknown): Escalation {
  return escalationSchemaWire.parse(value);
}

export const finalizationResultSchema: z.ZodType<FinalizationResult> = z.union([
  z
    .object({
      type: z.literal("FinalizationSucceeded"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationNeedsWork"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationResultUnavailable"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
const finalizationResultSchemaWire: z.ZodType<FinalizationResult> = z.union([
  z
    .object({
      type: z.literal("FinalizationSucceeded"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationNeedsWork"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationResultUnavailable"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
export function encodeFinalizationResult(value: FinalizationResult): ModelJson {
  return encodeJson(value);
}
export function decodeFinalizationResult(value: unknown): FinalizationResult {
  return finalizationResultSchemaWire.parse(value);
}

export const finalizationResultReportSchema: z.ZodType<FinalizationResultReport> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      generation: z.number().int().safe(),
      result: finalizationResultSchema,
    })
    .readonly();
const finalizationResultReportSchemaWire: z.ZodType<FinalizationResultReport> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      generation: z.number().int().safe(),
      result: finalizationResultSchemaWire,
    })
    .readonly();
export function encodeFinalizationResultReport(
  value: FinalizationResultReport,
): ModelJson {
  return encodeJson(value);
}
export function decodeFinalizationResultReport(
  value: unknown,
): FinalizationResultReport {
  return finalizationResultReportSchemaWire.parse(value);
}

export const artifactMarkSchema: z.ZodType<ArtifactMark> = z.union([
  z.literal("NoArtifact"),
  z
    .object({
      type: z.literal("ProducedArtifact"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
const artifactMarkSchemaWire: z.ZodType<ArtifactMark> = z.union([
  z.literal("NoArtifact"),
  z
    .object({
      type: z.literal("ProducedArtifact"),
      value: z.number().int().safe(),
    })
    .readonly(),
]);
export function encodeArtifactMark(value: ArtifactMark): ModelJson {
  return encodeJson(value);
}
export function decodeArtifactMark(value: unknown): ArtifactMark {
  return artifactMarkSchemaWire.parse(value);
}

export const releasedTicketSchema: z.ZodType<ReleasedTicket> = z
  .object({
    id: z.number().int().safe(),
    content: releasedContentSchema,
    dependencies: z.set(z.number().int().safe()).readonly(),
    workConfiguration: taskDefinitionSchema,
    evaluationPlan: evaluationPlanSchema,
    finalizationConfiguration: z.number().int().safe(),
  })
  .readonly();
const releasedTicketSchemaWire: z.ZodType<ReleasedTicket> = z
  .object({
    id: z.number().int().safe(),
    content: releasedContentSchemaWire,
    dependencies: z
      .array(z.number().int().safe())
      .refine(distinctJson, { message: "set contains a duplicate" })
      .transform((items) => new Set(items)),
    workConfiguration: taskDefinitionSchemaWire,
    evaluationPlan: evaluationPlanSchemaWire,
    finalizationConfiguration: z.number().int().safe(),
  })
  .readonly();
export function encodeReleasedTicket(value: ReleasedTicket): ModelJson {
  return encodeJson(value);
}
export function decodeReleasedTicket(value: unknown): ReleasedTicket {
  return releasedTicketSchemaWire.parse(value);
}

export const ticketStateSchema: z.ZodType<TicketState> = z.union([
  z.literal("Pending"),
  z.object({ type: z.literal("Work"), value: workExecutionSchema }).readonly(),
  z
    .object({ type: z.literal("Evaluation"), value: evaluationInstanceSchema })
    .readonly(),
  z
    .object({
      type: z.literal("Finalization"),
      value: finalizationOperationSchema,
    })
    .readonly(),
  z
    .object({ type: z.literal("Escalated"), value: escalationSchema })
    .readonly(),
  z.literal("Done"),
  z.literal("Revoked"),
]);
const ticketStateSchemaWire: z.ZodType<TicketState> = z.union([
  z.literal("Pending"),
  z
    .object({ type: z.literal("Work"), value: workExecutionSchemaWire })
    .readonly(),
  z
    .object({
      type: z.literal("Evaluation"),
      value: evaluationInstanceSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("Finalization"),
      value: finalizationOperationSchemaWire,
    })
    .readonly(),
  z
    .object({ type: z.literal("Escalated"), value: escalationSchemaWire })
    .readonly(),
  z.literal("Done"),
  z.literal("Revoked"),
]);
export function encodeTicketState(value: TicketState): ModelJson {
  return encodeJson(value);
}
export function decodeTicketState(value: unknown): TicketState {
  return ticketStateSchemaWire.parse(value);
}

export const ticketSchema: z.ZodType<Ticket> = z
  .object({
    definition: releasedTicketSchema,
    revision: z.number().int().safe(),
    workCyclesStarted: z.number().int().safe(),
    state: ticketStateSchema,
  })
  .readonly();
const ticketSchemaWire: z.ZodType<Ticket> = z
  .object({
    definition: releasedTicketSchemaWire,
    revision: z.number().int().safe(),
    workCyclesStarted: z.number().int().safe(),
    state: ticketStateSchemaWire,
  })
  .readonly();
export function encodeTicket(value: Ticket): ModelJson {
  return encodeJson(value);
}
export function decodeTicket(value: unknown): Ticket {
  return ticketSchemaWire.parse(value);
}

export const ticketLedgerSchema: z.ZodType<TicketLedger> = z
  .object({
    closedEvaluations: z.array(evaluationInstanceSchema).readonly(),
    spawned: z.number().int().safe(),
    completions: z.number().int().safe(),
  })
  .readonly();
const ticketLedgerSchemaWire: z.ZodType<TicketLedger> = z
  .object({
    closedEvaluations: z.array(evaluationInstanceSchemaWire).readonly(),
    spawned: z.number().int().safe(),
    completions: z.number().int().safe(),
  })
  .readonly();
export function encodeTicketLedger(value: TicketLedger): ModelJson {
  return encodeJson(value);
}
export function decodeTicketLedger(value: unknown): TicketLedger {
  return ticketLedgerSchemaWire.parse(value);
}

export const workTaskIdentitySchema: z.ZodType<WorkTaskIdentity> = z
  .object({ ticket: z.number().int().safe(), cycle: z.number().int().safe() })
  .readonly();
const workTaskIdentitySchemaWire: z.ZodType<WorkTaskIdentity> = z
  .object({ ticket: z.number().int().safe(), cycle: z.number().int().safe() })
  .readonly();
export function encodeWorkTaskIdentity(value: WorkTaskIdentity): ModelJson {
  return encodeJson(value);
}
export function decodeWorkTaskIdentity(value: unknown): WorkTaskIdentity {
  return workTaskIdentitySchemaWire.parse(value);
}

export const taskIdentitySchema: z.ZodType<TaskIdentity> = z.union([
  z
    .object({ type: z.literal("WorkTask"), value: workTaskIdentitySchema })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationTask"),
      value: evaluationTaskIdentitySchema,
    })
    .readonly(),
]);
const taskIdentitySchemaWire: z.ZodType<TaskIdentity> = z.union([
  z
    .object({ type: z.literal("WorkTask"), value: workTaskIdentitySchemaWire })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationTask"),
      value: evaluationTaskIdentitySchemaWire,
    })
    .readonly(),
]);
export function encodeTaskIdentity(value: TaskIdentity): ModelJson {
  return encodeJson(value);
}
export function decodeTaskIdentity(value: unknown): TaskIdentity {
  return taskIdentitySchemaWire.parse(value);
}

export const installationIdSchema: z.ZodType<InstallationId> = z.string();
const installationIdSchemaWire: z.ZodType<InstallationId> = z.string();
export function encodeInstallationId(value: InstallationId): ModelJson {
  return encodeJson(value);
}
export function decodeInstallationId(value: unknown): InstallationId {
  return installationIdSchemaWire.parse(value);
}

export const ticketRefSchema: z.ZodType<TicketRef> = z
  .object({
    installation: installationIdSchema,
    ticket: z.number().int().safe(),
  })
  .readonly();
const ticketRefSchemaWire: z.ZodType<TicketRef> = z
  .object({
    installation: installationIdSchemaWire,
    ticket: z.number().int().safe(),
  })
  .readonly();
export function encodeTicketRef(value: TicketRef): ModelJson {
  return encodeJson(value);
}
export function decodeTicketRef(value: unknown): TicketRef {
  return ticketRefSchemaWire.parse(value);
}

export const ticketGraphSchema: z.ZodType<TicketGraph> = z
  .object({ tickets: z.map(z.number().int().safe(), ticketSchema).readonly() })
  .readonly();
const ticketGraphSchemaWire: z.ZodType<TicketGraph> = z
  .object({
    tickets: z
      .array(z.tuple([z.number().int().safe(), ticketSchemaWire]))
      .refine((entries) => distinctJson(entries.map(([key]) => key)), {
        message: "map contains a duplicate key",
      })
      .transform((entries) => new Map(entries)),
  })
  .readonly();
export function encodeTicketGraph(value: TicketGraph): ModelJson {
  return encodeJson(value);
}
export function decodeTicketGraph(value: unknown): TicketGraph {
  return ticketGraphSchemaWire.parse(value);
}

export const taskObligationSchema: z.ZodType<TaskObligation> = z
  .object({
    task: taskIdentitySchema,
    definition: taskDefinitionSchema,
    contextRef: z.number().int().safe(),
  })
  .readonly();
const taskObligationSchemaWire: z.ZodType<TaskObligation> = z
  .object({
    task: taskIdentitySchemaWire,
    definition: taskDefinitionSchemaWire,
    contextRef: z.number().int().safe(),
  })
  .readonly();
export function encodeTaskObligation(value: TaskObligation): ModelJson {
  return encodeJson(value);
}
export function decodeTaskObligation(value: unknown): TaskObligation {
  return taskObligationSchemaWire.parse(value);
}

export const validatedTaskResultSchema: z.ZodType<ValidatedTaskResult> = z
  .object({
    obligation: taskObligationSchema,
    resultRef: z.number().int().safe(),
  })
  .readonly();
const validatedTaskResultSchemaWire: z.ZodType<ValidatedTaskResult> = z
  .object({
    obligation: taskObligationSchemaWire,
    resultRef: z.number().int().safe(),
  })
  .readonly();
export function encodeValidatedTaskResult(
  value: ValidatedTaskResult,
): ModelJson {
  return encodeJson(value);
}
export function decodeValidatedTaskResult(value: unknown): ValidatedTaskResult {
  return validatedTaskResultSchemaWire.parse(value);
}

export const evaluationVerdictSchema: z.ZodType<EvaluationVerdict> = z.union([
  z.literal("EvaluatorPass"),
  z.literal("EvaluatorFail"),
]);
const evaluationVerdictSchemaWire: z.ZodType<EvaluationVerdict> = z.union([
  z.literal("EvaluatorPass"),
  z.literal("EvaluatorFail"),
]);
export function encodeEvaluationVerdict(value: EvaluationVerdict): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationVerdict(value: unknown): EvaluationVerdict {
  return evaluationVerdictSchemaWire.parse(value);
}

export const taskFailureSchema: z.ZodType<TaskFailure> = z
  .object({ task: taskIdentitySchema, evidence: z.number().int().safe() })
  .readonly();
const taskFailureSchemaWire: z.ZodType<TaskFailure> = z
  .object({ task: taskIdentitySchemaWire, evidence: z.number().int().safe() })
  .readonly();
export function encodeTaskFailure(value: TaskFailure): ModelJson {
  return encodeJson(value);
}
export function decodeTaskFailure(value: unknown): TaskFailure {
  return taskFailureSchemaWire.parse(value);
}

export const failureKindSchema: z.ZodType<FailureKind> = z.union([
  z.literal("ProcessFailure"),
  z.literal("ExecutionUnavailableFailure"),
]);
const failureKindSchemaWire: z.ZodType<FailureKind> = z.union([
  z.literal("ProcessFailure"),
  z.literal("ExecutionUnavailableFailure"),
]);
export function encodeFailureKind(value: FailureKind): ModelJson {
  return encodeJson(value);
}
export function decodeFailureKind(value: unknown): FailureKind {
  return failureKindSchemaWire.parse(value);
}

export const taskTerminalReportSchema: z.ZodType<TaskTerminalReport> = z.union([
  z
    .object({
      type: z.literal("WorkResultReport"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          result: validatedTaskResultSchema,
          acceptedSourceRef: z.number().int().safe(),
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationResultReport"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          result: validatedTaskResultSchema,
          verdict: evaluationVerdictSchema,
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TerminalFailureReport"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          failure: taskFailureSchema,
          kind: failureKindSchema,
        })
        .readonly(),
    })
    .readonly(),
]);
const taskTerminalReportSchemaWire: z.ZodType<TaskTerminalReport> = z.union([
  z
    .object({
      type: z.literal("WorkResultReport"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          result: validatedTaskResultSchemaWire,
          acceptedSourceRef: z.number().int().safe(),
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationResultReport"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          result: validatedTaskResultSchemaWire,
          verdict: evaluationVerdictSchemaWire,
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TerminalFailureReport"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          failure: taskFailureSchemaWire,
          kind: failureKindSchemaWire,
        })
        .readonly(),
    })
    .readonly(),
]);
export function encodeTaskTerminalReport(value: TaskTerminalReport): ModelJson {
  return encodeJson(value);
}
export function decodeTaskTerminalReport(value: unknown): TaskTerminalReport {
  return taskTerminalReportSchemaWire.parse(value);
}

export const taskTerminalFactSchema: z.ZodType<TaskTerminalFact> = z
  .object({ ticket: z.number().int().safe(), report: taskTerminalReportSchema })
  .readonly();
const taskTerminalFactSchemaWire: z.ZodType<TaskTerminalFact> = z
  .object({
    ticket: z.number().int().safe(),
    report: taskTerminalReportSchemaWire,
  })
  .readonly();
export function encodeTaskTerminalFact(value: TaskTerminalFact): ModelJson {
  return encodeJson(value);
}
export function decodeTaskTerminalFact(value: unknown): TaskTerminalFact {
  return taskTerminalFactSchemaWire.parse(value);
}

export const evaluationReworkFactSchema: z.ZodType<EvaluationReworkFact> = z
  .object({
    ticket: z.number().int().safe(),
    report: taskTerminalReportSchema,
    evidence: z.array(evaluationReworkEntrySchema).readonly(),
  })
  .readonly();
const evaluationReworkFactSchemaWire: z.ZodType<EvaluationReworkFact> = z
  .object({
    ticket: z.number().int().safe(),
    report: taskTerminalReportSchemaWire,
    evidence: z.array(evaluationReworkEntrySchemaWire).readonly(),
  })
  .readonly();
export function encodeEvaluationReworkFact(
  value: EvaluationReworkFact,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationReworkFact(
  value: unknown,
): EvaluationReworkFact {
  return evaluationReworkFactSchemaWire.parse(value);
}

export const evaluationInvalidatedFactSchema: z.ZodType<EvaluationInvalidatedFact> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      evidence: z.number().int().safe(),
    })
    .readonly();
const evaluationInvalidatedFactSchemaWire: z.ZodType<EvaluationInvalidatedFact> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      evidence: z.number().int().safe(),
    })
    .readonly();
export function encodeEvaluationInvalidatedFact(
  value: EvaluationInvalidatedFact,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationInvalidatedFact(
  value: unknown,
): EvaluationInvalidatedFact {
  return evaluationInvalidatedFactSchemaWire.parse(value);
}

export const evaluationFailureInvalidatedFactSchema: z.ZodType<EvaluationFailureInvalidatedFact> =
  z
    .object({
      ticket: z.number().int().safe(),
      report: taskTerminalReportSchema,
      evidence: z.number().int().safe(),
    })
    .readonly();
const evaluationFailureInvalidatedFactSchemaWire: z.ZodType<EvaluationFailureInvalidatedFact> =
  z
    .object({
      ticket: z.number().int().safe(),
      report: taskTerminalReportSchemaWire,
      evidence: z.number().int().safe(),
    })
    .readonly();
export function encodeEvaluationFailureInvalidatedFact(
  value: EvaluationFailureInvalidatedFact,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationFailureInvalidatedFact(
  value: unknown,
): EvaluationFailureInvalidatedFact {
  return evaluationFailureInvalidatedFactSchemaWire.parse(value);
}

export const workResultAcceptedEventSchema: z.ZodType<WorkResultAcceptedEvent> =
  z
    .object({
      ticket: z.number().int().safe(),
      result: validatedTaskResultSchema,
      acceptedSourceRef: z.number().int().safe(),
    })
    .readonly();
const workResultAcceptedEventSchemaWire: z.ZodType<WorkResultAcceptedEvent> = z
  .object({
    ticket: z.number().int().safe(),
    result: validatedTaskResultSchemaWire,
    acceptedSourceRef: z.number().int().safe(),
  })
  .readonly();
export function encodeWorkResultAcceptedEvent(
  value: WorkResultAcceptedEvent,
): ModelJson {
  return encodeJson(value);
}
export function decodeWorkResultAcceptedEvent(
  value: unknown,
): WorkResultAcceptedEvent {
  return workResultAcceptedEventSchemaWire.parse(value);
}

export const workFailureEventSchema: z.ZodType<WorkFailureEvent> = z
  .object({
    ticket: z.number().int().safe(),
    task: taskIdentitySchema,
    evidence: z.number().int().safe(),
  })
  .readonly();
const workFailureEventSchemaWire: z.ZodType<WorkFailureEvent> = z
  .object({
    ticket: z.number().int().safe(),
    task: taskIdentitySchemaWire,
    evidence: z.number().int().safe(),
  })
  .readonly();
export function encodeWorkFailureEvent(value: WorkFailureEvent): ModelJson {
  return encodeJson(value);
}
export function decodeWorkFailureEvent(value: unknown): WorkFailureEvent {
  return workFailureEventSchemaWire.parse(value);
}

export const finalizationFactSchema: z.ZodType<FinalizationFact> = z
  .object({
    ticket: z.number().int().safe(),
    workCycle: z.number().int().safe(),
    generation: z.number().int().safe(),
    evidence: z.number().int().safe(),
  })
  .readonly();
const finalizationFactSchemaWire: z.ZodType<FinalizationFact> = z
  .object({
    ticket: z.number().int().safe(),
    workCycle: z.number().int().safe(),
    generation: z.number().int().safe(),
    evidence: z.number().int().safe(),
  })
  .readonly();
export function encodeFinalizationFact(value: FinalizationFact): ModelJson {
  return encodeJson(value);
}
export function decodeFinalizationFact(value: unknown): FinalizationFact {
  return finalizationFactSchemaWire.parse(value);
}

export const ticketUpdateSchema: z.ZodType<TicketUpdate> = z
  .object({
    ticket: z.number().int().safe(),
    revision: z.number().int().safe(),
    definition: releasedTicketSchema,
  })
  .readonly();
const ticketUpdateSchemaWire: z.ZodType<TicketUpdate> = z
  .object({
    ticket: z.number().int().safe(),
    revision: z.number().int().safe(),
    definition: releasedTicketSchemaWire,
  })
  .readonly();
export function encodeTicketUpdate(value: TicketUpdate): ModelJson {
  return encodeJson(value);
}
export function decodeTicketUpdate(value: unknown): TicketUpdate {
  return ticketUpdateSchemaWire.parse(value);
}

export const ticketEventSchema: z.ZodType<TicketEvent> = z.union([
  z
    .object({ type: z.literal("TicketCreated"), value: releasedTicketSchema })
    .readonly(),
  z
    .object({ type: z.literal("TicketUpdated"), value: ticketUpdateSchema })
    .readonly(),
  z
    .object({
      type: z.literal("TicketDispatched"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          source: z.number().int().safe(),
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketRevoked"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkResumed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationResumed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationResumed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkResultAccepted"),
      value: workResultAcceptedEventSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkProcessFailed"),
      value: workFailureEventSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkExecutionUnavailable"),
      value: workFailureEventSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationProgressed"),
      value: taskTerminalFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationPassed"),
      value: taskTerminalFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationReworkStarted"),
      value: evaluationReworkFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationFailureEscalated"),
      value: evaluationReworkFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationInvalidated"),
      value: evaluationInvalidatedFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationFailureInvalidated"),
      value: evaluationFailureInvalidatedFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationBlocked"),
      value: taskTerminalFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationSucceeded"),
      value: finalizationFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationNeedsWork"),
      value: finalizationFactSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationUnavailable"),
      value: finalizationFactSchema,
    })
    .readonly(),
]);
const ticketEventSchemaWire: z.ZodType<TicketEvent> = z.union([
  z
    .object({
      type: z.literal("TicketCreated"),
      value: releasedTicketSchemaWire,
    })
    .readonly(),
  z
    .object({ type: z.literal("TicketUpdated"), value: ticketUpdateSchemaWire })
    .readonly(),
  z
    .object({
      type: z.literal("TicketDispatched"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          source: z.number().int().safe(),
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketRevoked"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkResumed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationResumed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationResumed"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkResultAccepted"),
      value: workResultAcceptedEventSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkProcessFailed"),
      value: workFailureEventSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketWorkExecutionUnavailable"),
      value: workFailureEventSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationProgressed"),
      value: taskTerminalFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationPassed"),
      value: taskTerminalFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationReworkStarted"),
      value: evaluationReworkFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationFailureEscalated"),
      value: evaluationReworkFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationInvalidated"),
      value: evaluationInvalidatedFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationFailureInvalidated"),
      value: evaluationFailureInvalidatedFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketEvaluationBlocked"),
      value: taskTerminalFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationSucceeded"),
      value: finalizationFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationNeedsWork"),
      value: finalizationFactSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketFinalizationUnavailable"),
      value: finalizationFactSchemaWire,
    })
    .readonly(),
]);
export function encodeTicketEvent(value: TicketEvent): ModelJson {
  return encodeJson(value);
}
export function decodeTicketEvent(value: unknown): TicketEvent {
  return ticketEventSchemaWire.parse(value);
}

export const ticketTaskObligationSchema: z.ZodType<TicketTaskObligation> = z
  .object({ ticket: z.number().int().safe(), task: taskObligationSchema })
  .readonly();
const ticketTaskObligationSchemaWire: z.ZodType<TicketTaskObligation> = z
  .object({ ticket: z.number().int().safe(), task: taskObligationSchemaWire })
  .readonly();
export function encodeTicketTaskObligation(
  value: TicketTaskObligation,
): ModelJson {
  return encodeJson(value);
}
export function decodeTicketTaskObligation(
  value: unknown,
): TicketTaskObligation {
  return ticketTaskObligationSchemaWire.parse(value);
}

export const finalizationObligationSchema: z.ZodType<FinalizationObligation> = z
  .object({
    ticket: z.number().int().safe(),
    finalization: finalizationOperationSchema,
    configuration: z.number().int().safe(),
  })
  .readonly();
const finalizationObligationSchemaWire: z.ZodType<FinalizationObligation> = z
  .object({
    ticket: z.number().int().safe(),
    finalization: finalizationOperationSchemaWire,
    configuration: z.number().int().safe(),
  })
  .readonly();
export function encodeFinalizationObligation(
  value: FinalizationObligation,
): ModelJson {
  return encodeJson(value);
}
export function decodeFinalizationObligation(
  value: unknown,
): FinalizationObligation {
  return finalizationObligationSchemaWire.parse(value);
}

export const taskCancellationSchema: z.ZodType<TaskCancellation> = z
  .object({ ticket: z.number().int().safe(), task: taskIdentitySchema })
  .readonly();
const taskCancellationSchemaWire: z.ZodType<TaskCancellation> = z
  .object({ ticket: z.number().int().safe(), task: taskIdentitySchemaWire })
  .readonly();
export function encodeTaskCancellation(value: TaskCancellation): ModelJson {
  return encodeJson(value);
}
export function decodeTaskCancellation(value: unknown): TaskCancellation {
  return taskCancellationSchemaWire.parse(value);
}

export const obligationSchema: z.ZodType<Obligation> = z.union([
  z
    .object({
      type: z.literal("ExecuteTask"),
      value: ticketTaskObligationSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizeTicket"),
      value: finalizationObligationSchema,
    })
    .readonly(),
  z
    .object({ type: z.literal("CancelTask"), value: taskCancellationSchema })
    .readonly(),
]);
const obligationSchemaWire: z.ZodType<Obligation> = z.union([
  z
    .object({
      type: z.literal("ExecuteTask"),
      value: ticketTaskObligationSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizeTicket"),
      value: finalizationObligationSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("CancelTask"),
      value: taskCancellationSchemaWire,
    })
    .readonly(),
]);
export function encodeObligation(value: Obligation): ModelJson {
  return encodeJson(value);
}
export function decodeObligation(value: unknown): Obligation {
  return obligationSchemaWire.parse(value);
}

export const successfulTicketDecisionSchema: z.ZodType<SuccessfulTicketDecision> =
  z
    .object({
      event: ticketEventSchema,
      obligations: z.array(obligationSchema).readonly(),
    })
    .readonly();
const successfulTicketDecisionSchemaWire: z.ZodType<SuccessfulTicketDecision> =
  z
    .object({
      event: ticketEventSchemaWire,
      obligations: z.array(obligationSchemaWire).readonly(),
    })
    .readonly();
export function encodeSuccessfulTicketDecision(
  value: SuccessfulTicketDecision,
): ModelJson {
  return encodeJson(value);
}
export function decodeSuccessfulTicketDecision(
  value: unknown,
): SuccessfulTicketDecision {
  return successfulTicketDecisionSchemaWire.parse(value);
}

export const invalidateEvaluationRequestSchema: z.ZodType<InvalidateEvaluationRequest> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      evidence: z.number().int().safe(),
    })
    .readonly();
const invalidateEvaluationRequestSchemaWire: z.ZodType<InvalidateEvaluationRequest> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      evidence: z.number().int().safe(),
    })
    .readonly();
export function encodeInvalidateEvaluationRequest(
  value: InvalidateEvaluationRequest,
): ModelJson {
  return encodeJson(value);
}
export function decodeInvalidateEvaluationRequest(
  value: unknown,
): InvalidateEvaluationRequest {
  return invalidateEvaluationRequestSchemaWire.parse(value);
}

export const ticketCommandSchema: z.ZodType<TicketCommand> = z.union([
  z
    .object({ type: z.literal("CreateTicket"), value: releasedTicketSchema })
    .readonly(),
  z
    .object({
      type: z.literal("UpdateTicket"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          expectedRevision: z.number().int().safe(),
          definition: releasedTicketSchema,
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("DispatchTicket"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          source: z.number().int().safe(),
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({ type: z.literal("RevokeTicket"), value: z.number().int().safe() })
    .readonly(),
  z
    .object({ type: z.literal("ResumeTicket"), value: z.number().int().safe() })
    .readonly(),
  z
    .object({
      type: z.literal("InvalidateEvaluation"),
      value: invalidateEvaluationRequestSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("ReportTaskTerminal"),
      value: taskTerminalReportSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("ReportFinalizationResult"),
      value: finalizationResultReportSchema,
    })
    .readonly(),
]);
const ticketCommandSchemaWire: z.ZodType<TicketCommand> = z.union([
  z
    .object({
      type: z.literal("CreateTicket"),
      value: releasedTicketSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("UpdateTicket"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          expectedRevision: z.number().int().safe(),
          definition: releasedTicketSchemaWire,
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("DispatchTicket"),
      value: z
        .object({
          ticket: z.number().int().safe(),
          source: z.number().int().safe(),
        })
        .readonly(),
    })
    .readonly(),
  z
    .object({ type: z.literal("RevokeTicket"), value: z.number().int().safe() })
    .readonly(),
  z
    .object({ type: z.literal("ResumeTicket"), value: z.number().int().safe() })
    .readonly(),
  z
    .object({
      type: z.literal("InvalidateEvaluation"),
      value: invalidateEvaluationRequestSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("ReportTaskTerminal"),
      value: taskTerminalReportSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("ReportFinalizationResult"),
      value: finalizationResultReportSchemaWire,
    })
    .readonly(),
]);
export function encodeTicketCommand(value: TicketCommand): ModelJson {
  return encodeJson(value);
}
export function decodeTicketCommand(value: unknown): TicketCommand {
  return ticketCommandSchemaWire.parse(value);
}

export const refusedDependenciesSchema: z.ZodType<RefusedDependencies> = z
  .object({
    ticket: z.number().int().safe(),
    dependencies: z.set(z.number().int().safe()).readonly(),
  })
  .readonly();
const refusedDependenciesSchemaWire: z.ZodType<RefusedDependencies> = z
  .object({
    ticket: z.number().int().safe(),
    dependencies: z
      .array(z.number().int().safe())
      .refine(distinctJson, { message: "set contains a duplicate" })
      .transform((items) => new Set(items)),
  })
  .readonly();
export function encodeRefusedDependencies(
  value: RefusedDependencies,
): ModelJson {
  return encodeJson(value);
}
export function decodeRefusedDependencies(value: unknown): RefusedDependencies {
  return refusedDependenciesSchemaWire.parse(value);
}

export const currentTaskRefusalSchema: z.ZodType<CurrentTaskRefusal> = z
  .object({ ticket: z.number().int().safe(), task: taskIdentitySchema })
  .readonly();
const currentTaskRefusalSchemaWire: z.ZodType<CurrentTaskRefusal> = z
  .object({ ticket: z.number().int().safe(), task: taskIdentitySchemaWire })
  .readonly();
export function encodeCurrentTaskRefusal(value: CurrentTaskRefusal): ModelJson {
  return encodeJson(value);
}
export function decodeCurrentTaskRefusal(value: unknown): CurrentTaskRefusal {
  return currentTaskRefusalSchemaWire.parse(value);
}

export const currentFinalizationRefusalSchema: z.ZodType<CurrentFinalizationRefusal> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      generation: z.number().int().safe(),
    })
    .readonly();
const currentFinalizationRefusalSchemaWire: z.ZodType<CurrentFinalizationRefusal> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
      generation: z.number().int().safe(),
    })
    .readonly();
export function encodeCurrentFinalizationRefusal(
  value: CurrentFinalizationRefusal,
): ModelJson {
  return encodeJson(value);
}
export function decodeCurrentFinalizationRefusal(
  value: unknown,
): CurrentFinalizationRefusal {
  return currentFinalizationRefusalSchemaWire.parse(value);
}

export const currentEvaluationRefusalSchema: z.ZodType<CurrentEvaluationRefusal> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
    })
    .readonly();
const currentEvaluationRefusalSchemaWire: z.ZodType<CurrentEvaluationRefusal> =
  z
    .object({
      ticket: z.number().int().safe(),
      workCycle: z.number().int().safe(),
    })
    .readonly();
export function encodeCurrentEvaluationRefusal(
  value: CurrentEvaluationRefusal,
): ModelJson {
  return encodeJson(value);
}
export function decodeCurrentEvaluationRefusal(
  value: unknown,
): CurrentEvaluationRefusal {
  return currentEvaluationRefusalSchemaWire.parse(value);
}

export const staleRevisionSchema: z.ZodType<StaleRevision> = z
  .object({
    ticket: z.number().int().safe(),
    expected: z.number().int().safe(),
    current: z.number().int().safe(),
  })
  .readonly();
const staleRevisionSchemaWire: z.ZodType<StaleRevision> = z
  .object({
    ticket: z.number().int().safe(),
    expected: z.number().int().safe(),
    current: z.number().int().safe(),
  })
  .readonly();
export function encodeStaleRevision(value: StaleRevision): ModelJson {
  return encodeJson(value);
}
export function decodeStaleRevision(value: unknown): StaleRevision {
  return staleRevisionSchemaWire.parse(value);
}

export const ticketRefusalSchema: z.ZodType<TicketRefusal> = z.union([
  z
    .object({
      type: z.literal("TicketAlreadyExists"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependenciesNotFound"),
      value: refusedDependenciesSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependenciesRevoked"),
      value: refusedDependenciesSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependencyCycle"),
      value: refusedDependenciesSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("SelfDependency"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotFound"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotPending"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketIdentityMismatch"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketRevisionStale"),
      value: staleRevisionSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependenciesIncomplete"),
      value: refusedDependenciesSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotRevocable"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotResumable"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TaskNotCurrent"),
      value: currentTaskRefusalSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationNotCurrent"),
      value: currentFinalizationRefusalSchema,
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationNotCurrent"),
      value: currentEvaluationRefusalSchema,
    })
    .readonly(),
]);
const ticketRefusalSchemaWire: z.ZodType<TicketRefusal> = z.union([
  z
    .object({
      type: z.literal("TicketAlreadyExists"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependenciesNotFound"),
      value: refusedDependenciesSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependenciesRevoked"),
      value: refusedDependenciesSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependencyCycle"),
      value: refusedDependenciesSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("SelfDependency"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotFound"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotPending"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketIdentityMismatch"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketRevisionStale"),
      value: staleRevisionSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("DependenciesIncomplete"),
      value: refusedDependenciesSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotRevocable"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketNotResumable"),
      value: z.number().int().safe(),
    })
    .readonly(),
  z
    .object({
      type: z.literal("TaskNotCurrent"),
      value: currentTaskRefusalSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("FinalizationNotCurrent"),
      value: currentFinalizationRefusalSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("EvaluationNotCurrent"),
      value: currentEvaluationRefusalSchemaWire,
    })
    .readonly(),
]);
export function encodeTicketRefusal(value: TicketRefusal): ModelJson {
  return encodeJson(value);
}
export function decodeTicketRefusal(value: unknown): TicketRefusal {
  return ticketRefusalSchemaWire.parse(value);
}

export const ticketDecisionSchema: z.ZodType<TicketDecision> = z.union([
  z
    .object({ type: z.literal("TicketRefused"), value: ticketRefusalSchema })
    .readonly(),
  z
    .object({
      type: z.literal("TicketDecided"),
      value: successfulTicketDecisionSchema,
    })
    .readonly(),
]);
const ticketDecisionSchemaWire: z.ZodType<TicketDecision> = z.union([
  z
    .object({
      type: z.literal("TicketRefused"),
      value: ticketRefusalSchemaWire,
    })
    .readonly(),
  z
    .object({
      type: z.literal("TicketDecided"),
      value: successfulTicketDecisionSchemaWire,
    })
    .readonly(),
]);
export function encodeTicketDecision(value: TicketDecision): ModelJson {
  return encodeJson(value);
}
export function decodeTicketDecision(value: unknown): TicketDecision {
  return ticketDecisionSchemaWire.parse(value);
}

export const lastDecisionSchema: z.ZodType<LastDecision> = z.union([
  z.literal("NoDecision"),
  z
    .object({
      type: z.literal("Decided"),
      value: successfulTicketDecisionSchema,
    })
    .readonly(),
  z
    .object({ type: z.literal("Refused"), value: ticketRefusalSchema })
    .readonly(),
]);
const lastDecisionSchemaWire: z.ZodType<LastDecision> = z.union([
  z.literal("NoDecision"),
  z
    .object({
      type: z.literal("Decided"),
      value: successfulTicketDecisionSchemaWire,
    })
    .readonly(),
  z
    .object({ type: z.literal("Refused"), value: ticketRefusalSchemaWire })
    .readonly(),
]);
export function encodeLastDecision(value: LastDecision): ModelJson {
  return encodeJson(value);
}
export function decodeLastDecision(value: unknown): LastDecision {
  return lastDecisionSchemaWire.parse(value);
}

export const entrySchema: z.ZodType<Entry> = z
  .object({ seq: z.number().int().safe(), event: ticketEventSchema })
  .readonly();
const entrySchemaWire: z.ZodType<Entry> = z
  .object({ seq: z.number().int().safe(), event: ticketEventSchemaWire })
  .readonly();
export function encodeEntry(value: Entry): ModelJson {
  return encodeJson(value);
}
export function decodeEntry(value: unknown): Entry {
  return entrySchemaWire.parse(value);
}

export const evaluationFailureDispositionSchema: z.ZodType<EvaluationFailureDisposition> =
  z.union([
    z.literal("ReworkEvaluationFailure"),
    z.literal("EscalateEvaluationFailure"),
    z
      .object({
        type: z.literal("InvalidateEvaluationFailure"),
        value: z.number().int().safe(),
      })
      .readonly(),
  ]);
const evaluationFailureDispositionSchemaWire: z.ZodType<EvaluationFailureDisposition> =
  z.union([
    z.literal("ReworkEvaluationFailure"),
    z.literal("EscalateEvaluationFailure"),
    z
      .object({
        type: z.literal("InvalidateEvaluationFailure"),
        value: z.number().int().safe(),
      })
      .readonly(),
  ]);
export function encodeEvaluationFailureDisposition(
  value: EvaluationFailureDisposition,
): ModelJson {
  return encodeJson(value);
}
export function decodeEvaluationFailureDisposition(
  value: unknown,
): EvaluationFailureDisposition {
  return evaluationFailureDispositionSchemaWire.parse(value);
}

export const resumeSchema: z.ZodType<Resume> = z.union([
  z.literal("NoResume"),
  z.literal("ResumeWork"),
  z.literal("ResumeRework"),
  z.literal("ResumeEvaluation"),
  z.literal("ResumeFinalization"),
]);
const resumeSchemaWire: z.ZodType<Resume> = z.union([
  z.literal("NoResume"),
  z.literal("ResumeWork"),
  z.literal("ResumeRework"),
  z.literal("ResumeEvaluation"),
  z.literal("ResumeFinalization"),
]);
export function encodeResume(value: Resume): ModelJson {
  return encodeJson(value);
}
export function decodeResume(value: unknown): Resume {
  return resumeSchemaWire.parse(value);
}
