export type EvaluationReworkEntry = {
  readonly evaluator: number;
  readonly resultRef: number;
};

export type WorkCause =
  | "InitialWork"
  | {
      readonly type: "EvaluationRework";
      readonly value: readonly EvaluationReworkEntry[];
    }
  | { readonly type: "FinalizationRework"; readonly value: number }
  | { readonly type: "StackInvalidated"; readonly value: number };
export const workCauseTags = [
  "InitialWork",
  "EvaluationRework",
  "FinalizationRework",
  "StackInvalidated",
] as const;

export type ReleasedContent = number;

export type WorkInput = {
  readonly released: ReleasedContent;
  readonly cause: WorkCause;
  readonly retryEvidence: readonly number[];
};

export type WorkExecution = {
  readonly input: WorkInput;
  readonly source: number;
};

export type WorkEscalation = {
  readonly resumeInput: WorkInput;
  readonly source: number;
  readonly evidence: number;
};

export type EvaluationFailureEscalation = {
  readonly evidence: readonly EvaluationReworkEntry[];
  readonly source: number;
};

export type EvaluationTaskIdentity = {
  readonly ticket: number;
  readonly workCycle: number;
  readonly stage: number;
  readonly generation: number;
  readonly evaluator: number;
};

export type FinalizationOperation = {
  readonly workCycle: number;
  readonly generation: number;
  readonly input: number;
  readonly source: number;
};

export type FinalizationEscalation = {
  readonly finalization: FinalizationOperation;
  readonly evidence: number;
};

export type EvaluationInput = {
  readonly ticket: number;
  readonly workResult: number;
  readonly acceptedSourceRef: number;
};

export type TaskDefinition = {
  readonly workload: number;
  readonly inputs: number;
  readonly executionRequirements: number;
  readonly resultContract: number;
};

export type EvaluatorDefinition = {
  readonly key: number;
  readonly task: TaskDefinition;
};

export type StageDefinition = {
  readonly key: number;
  readonly evaluators: readonly EvaluatorDefinition[];
};

export type EvaluationPlan = { readonly stages: readonly StageDefinition[] };

export type EvaluatorResult =
  | { readonly type: "EvaluatorPassed"; readonly value: number }
  | { readonly type: "EvaluatorFailed"; readonly value: number };
export const evaluatorResultTags = [
  "EvaluatorPassed",
  "EvaluatorFailed",
] as const;

export type EvaluatorStatus =
  | "Awaiting"
  | { readonly type: "Produced"; readonly value: EvaluatorResult }
  | { readonly type: "EvaluatorProcessFailed"; readonly value: number }
  | { readonly type: "EvaluatorExecutionUnavailable"; readonly value: number };
export const evaluatorStatusTags = [
  "Awaiting",
  "Produced",
  "EvaluatorProcessFailed",
  "EvaluatorExecutionUnavailable",
] as const;

export type StageRun = {
  readonly stageIndex: number;
  readonly generation: number;
  readonly evaluators: ReadonlyMap<number, EvaluatorStatus>;
};

export type EvaluationProgress = {
  readonly completedStages: readonly StageRun[];
  readonly stage: StageRun;
};

export type EvaluationState =
  | { readonly type: "Running"; readonly value: EvaluationProgress }
  | { readonly type: "EvaluationPassed"; readonly value: readonly StageRun[] }
  | { readonly type: "EvaluationFailed"; readonly value: readonly StageRun[] }
  | { readonly type: "EvaluationBlocked"; readonly value: EvaluationProgress };
export const evaluationStateTags = [
  "Running",
  "EvaluationPassed",
  "EvaluationFailed",
  "EvaluationBlocked",
] as const;

export type EvaluationInstance = {
  readonly workCycle: number;
  readonly input: EvaluationInput;
  readonly plan: EvaluationPlan;
  readonly state: EvaluationState;
};

export type Escalation =
  | { readonly type: "WorkFailureEscalated"; readonly value: WorkEscalation }
  | {
      readonly type: "WorkExecutionUnavailableEscalated";
      readonly value: WorkEscalation;
    }
  | {
      readonly type: "EvaluationFailureEscalated";
      readonly value: EvaluationFailureEscalation;
    }
  | {
      readonly type: "EvaluationBlockedEscalated";
      readonly value: EvaluationInstance;
    }
  | {
      readonly type: "FinalizationUnavailableEscalated";
      readonly value: FinalizationEscalation;
    };
export const escalationTags = [
  "WorkFailureEscalated",
  "WorkExecutionUnavailableEscalated",
  "EvaluationFailureEscalated",
  "EvaluationBlockedEscalated",
  "FinalizationUnavailableEscalated",
] as const;

export type FinalizationResult =
  | { readonly type: "FinalizationSucceeded"; readonly value: number }
  | { readonly type: "FinalizationNeedsWork"; readonly value: number }
  | { readonly type: "FinalizationResultUnavailable"; readonly value: number };
export const finalizationResultTags = [
  "FinalizationSucceeded",
  "FinalizationNeedsWork",
  "FinalizationResultUnavailable",
] as const;

export type FinalizationResultReport = {
  readonly ticket: number;
  readonly workCycle: number;
  readonly generation: number;
  readonly result: FinalizationResult;
};

export type ArtifactMark =
  "NoArtifact" | { readonly type: "ProducedArtifact"; readonly value: number };
export const artifactMarkTags = ["NoArtifact", "ProducedArtifact"] as const;

export type ReleasedTicket = {
  readonly id: number;
  readonly content: ReleasedContent;
  readonly dependencies: ReadonlySet<number>;
  readonly workConfiguration: TaskDefinition;
  readonly evaluationPlan: EvaluationPlan;
  readonly finalizationConfiguration: number;
};

export type TicketState =
  | "Pending"
  | { readonly type: "Work"; readonly value: WorkExecution }
  | { readonly type: "Evaluation"; readonly value: EvaluationInstance }
  | { readonly type: "Finalization"; readonly value: FinalizationOperation }
  | { readonly type: "Escalated"; readonly value: Escalation }
  | "Done"
  | "Revoked";
export const ticketStateTags = [
  "Pending",
  "Work",
  "Evaluation",
  "Finalization",
  "Escalated",
  "Done",
  "Revoked",
] as const;

export type Ticket = {
  readonly definition: ReleasedTicket;
  readonly revision: number;
  readonly workCyclesStarted: number;
  readonly state: TicketState;
};

export type TicketLedger = {
  readonly closedEvaluations: readonly EvaluationInstance[];
  readonly spawned: number;
  readonly completions: number;
};

export type WorkTaskIdentity = {
  readonly ticket: number;
  readonly cycle: number;
};

export type TaskIdentity =
  | { readonly type: "WorkTask"; readonly value: WorkTaskIdentity }
  | { readonly type: "EvaluationTask"; readonly value: EvaluationTaskIdentity };
export const taskIdentityTags = ["WorkTask", "EvaluationTask"] as const;

export type InstallationId = string;

export type TicketRef = {
  readonly installation: InstallationId;
  readonly ticket: number;
};

export type TicketGraph = { readonly tickets: ReadonlyMap<number, Ticket> };

export type TaskObligation = {
  readonly task: TaskIdentity;
  readonly definition: TaskDefinition;
  readonly contextRef: number;
};

export type ValidatedTaskResult = {
  readonly obligation: TaskObligation;
  readonly resultRef: number;
};

export type EvaluationVerdict = "EvaluatorPass" | "EvaluatorFail";
export const evaluationVerdictTags = [
  "EvaluatorPass",
  "EvaluatorFail",
] as const;

export type TaskFailure = {
  readonly task: TaskIdentity;
  readonly evidence: number;
};

export type FailureKind = "ProcessFailure" | "ExecutionUnavailableFailure";
export const failureKindTags = [
  "ProcessFailure",
  "ExecutionUnavailableFailure",
] as const;

export type TaskTerminalReport =
  | {
      readonly type: "WorkResultReport";
      readonly value: {
        readonly ticket: number;
        readonly result: ValidatedTaskResult;
        readonly acceptedSourceRef: number;
      };
    }
  | {
      readonly type: "EvaluationResultReport";
      readonly value: {
        readonly ticket: number;
        readonly result: ValidatedTaskResult;
        readonly verdict: EvaluationVerdict;
      };
    }
  | {
      readonly type: "TerminalFailureReport";
      readonly value: {
        readonly ticket: number;
        readonly failure: TaskFailure;
        readonly kind: FailureKind;
      };
    };
export const taskTerminalReportTags = [
  "WorkResultReport",
  "EvaluationResultReport",
  "TerminalFailureReport",
] as const;

export type TaskTerminalFact = {
  readonly ticket: number;
  readonly report: TaskTerminalReport;
};

export type EvaluationReworkFact = {
  readonly ticket: number;
  readonly report: TaskTerminalReport;
  readonly evidence: readonly EvaluationReworkEntry[];
};

export type EvaluationInvalidatedFact = {
  readonly ticket: number;
  readonly workCycle: number;
  readonly evidence: number;
};

export type EvaluationFailureInvalidatedFact = {
  readonly ticket: number;
  readonly report: TaskTerminalReport;
  readonly evidence: number;
};

export type WorkResultAcceptedEvent = {
  readonly ticket: number;
  readonly result: ValidatedTaskResult;
  readonly acceptedSourceRef: number;
};

export type WorkFailureEvent = {
  readonly ticket: number;
  readonly task: TaskIdentity;
  readonly evidence: number;
};

export type FinalizationFact = {
  readonly ticket: number;
  readonly workCycle: number;
  readonly generation: number;
  readonly evidence: number;
};

export type TicketUpdate = {
  readonly ticket: number;
  readonly revision: number;
  readonly definition: ReleasedTicket;
};

export type TicketEvent =
  | { readonly type: "TicketCreated"; readonly value: ReleasedTicket }
  | { readonly type: "TicketUpdated"; readonly value: TicketUpdate }
  | {
      readonly type: "TicketDispatched";
      readonly value: { readonly ticket: number; readonly source: number };
    }
  | { readonly type: "TicketRevoked"; readonly value: number }
  | { readonly type: "TicketWorkResumed"; readonly value: number }
  | { readonly type: "TicketEvaluationResumed"; readonly value: number }
  | { readonly type: "TicketFinalizationResumed"; readonly value: number }
  | {
      readonly type: "TicketWorkResultAccepted";
      readonly value: WorkResultAcceptedEvent;
    }
  | {
      readonly type: "TicketWorkProcessFailed";
      readonly value: WorkFailureEvent;
    }
  | {
      readonly type: "TicketWorkExecutionUnavailable";
      readonly value: WorkFailureEvent;
    }
  | {
      readonly type: "TicketEvaluationProgressed";
      readonly value: TaskTerminalFact;
    }
  | {
      readonly type: "TicketEvaluationPassed";
      readonly value: TaskTerminalFact;
    }
  | {
      readonly type: "TicketEvaluationReworkStarted";
      readonly value: EvaluationReworkFact;
    }
  | {
      readonly type: "TicketEvaluationFailureEscalated";
      readonly value: EvaluationReworkFact;
    }
  | {
      readonly type: "TicketEvaluationInvalidated";
      readonly value: EvaluationInvalidatedFact;
    }
  | {
      readonly type: "TicketEvaluationFailureInvalidated";
      readonly value: EvaluationFailureInvalidatedFact;
    }
  | {
      readonly type: "TicketEvaluationBlocked";
      readonly value: TaskTerminalFact;
    }
  | {
      readonly type: "TicketFinalizationSucceeded";
      readonly value: FinalizationFact;
    }
  | {
      readonly type: "TicketFinalizationNeedsWork";
      readonly value: FinalizationFact;
    }
  | {
      readonly type: "TicketFinalizationUnavailable";
      readonly value: FinalizationFact;
    };
export const ticketEventTags = [
  "TicketCreated",
  "TicketUpdated",
  "TicketDispatched",
  "TicketRevoked",
  "TicketWorkResumed",
  "TicketEvaluationResumed",
  "TicketFinalizationResumed",
  "TicketWorkResultAccepted",
  "TicketWorkProcessFailed",
  "TicketWorkExecutionUnavailable",
  "TicketEvaluationProgressed",
  "TicketEvaluationPassed",
  "TicketEvaluationReworkStarted",
  "TicketEvaluationFailureEscalated",
  "TicketEvaluationInvalidated",
  "TicketEvaluationFailureInvalidated",
  "TicketEvaluationBlocked",
  "TicketFinalizationSucceeded",
  "TicketFinalizationNeedsWork",
  "TicketFinalizationUnavailable",
] as const;

export type TicketTaskObligation = {
  readonly ticket: number;
  readonly task: TaskObligation;
};

export type FinalizationObligation = {
  readonly ticket: number;
  readonly finalization: FinalizationOperation;
  readonly configuration: number;
};

export type TaskCancellation = {
  readonly ticket: number;
  readonly task: TaskIdentity;
};

export type Obligation =
  | { readonly type: "ExecuteTask"; readonly value: TicketTaskObligation }
  | { readonly type: "FinalizeTicket"; readonly value: FinalizationObligation }
  | { readonly type: "CancelTask"; readonly value: TaskCancellation };
export const obligationTags = [
  "ExecuteTask",
  "FinalizeTicket",
  "CancelTask",
] as const;

export type SuccessfulTicketDecision = {
  readonly event: TicketEvent;
  readonly obligations: readonly Obligation[];
};

export type InvalidateEvaluationRequest = {
  readonly ticket: number;
  readonly workCycle: number;
  readonly evidence: number;
};

export type TicketCommand =
  | { readonly type: "CreateTicket"; readonly value: ReleasedTicket }
  | {
      readonly type: "UpdateTicket";
      readonly value: {
        readonly ticket: number;
        readonly expectedRevision: number;
        readonly definition: ReleasedTicket;
      };
    }
  | {
      readonly type: "DispatchTicket";
      readonly value: { readonly ticket: number; readonly source: number };
    }
  | { readonly type: "RevokeTicket"; readonly value: number }
  | { readonly type: "ResumeTicket"; readonly value: number }
  | {
      readonly type: "InvalidateEvaluation";
      readonly value: InvalidateEvaluationRequest;
    }
  | { readonly type: "ReportTaskTerminal"; readonly value: TaskTerminalReport }
  | {
      readonly type: "ReportFinalizationResult";
      readonly value: FinalizationResultReport;
    };
export const ticketCommandTags = [
  "CreateTicket",
  "UpdateTicket",
  "DispatchTicket",
  "RevokeTicket",
  "ResumeTicket",
  "InvalidateEvaluation",
  "ReportTaskTerminal",
  "ReportFinalizationResult",
] as const;

export type RefusedDependencies = {
  readonly ticket: number;
  readonly dependencies: ReadonlySet<number>;
};

export type CurrentTaskRefusal = {
  readonly ticket: number;
  readonly task: TaskIdentity;
};

export type CurrentFinalizationRefusal = {
  readonly ticket: number;
  readonly workCycle: number;
  readonly generation: number;
};

export type CurrentEvaluationRefusal = {
  readonly ticket: number;
  readonly workCycle: number;
};

export type StaleRevision = {
  readonly ticket: number;
  readonly expected: number;
  readonly current: number;
};

export type TicketRefusal =
  | { readonly type: "TicketAlreadyExists"; readonly value: number }
  | {
      readonly type: "DependenciesNotFound";
      readonly value: RefusedDependencies;
    }
  | {
      readonly type: "DependenciesRevoked";
      readonly value: RefusedDependencies;
    }
  | { readonly type: "DependencyCycle"; readonly value: RefusedDependencies }
  | { readonly type: "SelfDependency"; readonly value: number }
  | { readonly type: "TicketNotFound"; readonly value: number }
  | { readonly type: "TicketNotPending"; readonly value: number }
  | { readonly type: "TicketIdentityMismatch"; readonly value: number }
  | { readonly type: "TicketRevisionStale"; readonly value: StaleRevision }
  | {
      readonly type: "DependenciesIncomplete";
      readonly value: RefusedDependencies;
    }
  | { readonly type: "TicketNotRevocable"; readonly value: number }
  | { readonly type: "TicketNotResumable"; readonly value: number }
  | { readonly type: "TaskNotCurrent"; readonly value: CurrentTaskRefusal }
  | {
      readonly type: "FinalizationNotCurrent";
      readonly value: CurrentFinalizationRefusal;
    }
  | {
      readonly type: "EvaluationNotCurrent";
      readonly value: CurrentEvaluationRefusal;
    };
export const ticketRefusalTags = [
  "TicketAlreadyExists",
  "DependenciesNotFound",
  "DependenciesRevoked",
  "DependencyCycle",
  "SelfDependency",
  "TicketNotFound",
  "TicketNotPending",
  "TicketIdentityMismatch",
  "TicketRevisionStale",
  "DependenciesIncomplete",
  "TicketNotRevocable",
  "TicketNotResumable",
  "TaskNotCurrent",
  "FinalizationNotCurrent",
  "EvaluationNotCurrent",
] as const;

export type TicketDecision =
  | { readonly type: "TicketRefused"; readonly value: TicketRefusal }
  | {
      readonly type: "TicketDecided";
      readonly value: SuccessfulTicketDecision;
    };
export const ticketDecisionTags = ["TicketRefused", "TicketDecided"] as const;

export type LastDecision =
  | "NoDecision"
  | { readonly type: "Decided"; readonly value: SuccessfulTicketDecision }
  | { readonly type: "Refused"; readonly value: TicketRefusal };
export const lastDecisionTags = ["NoDecision", "Decided", "Refused"] as const;

export type Entry = { readonly seq: number; readonly event: TicketEvent };

export type EvaluationFailureDisposition =
  | "ReworkEvaluationFailure"
  | "EscalateEvaluationFailure"
  | { readonly type: "InvalidateEvaluationFailure"; readonly value: number };
export const evaluationFailureDispositionTags = [
  "ReworkEvaluationFailure",
  "EscalateEvaluationFailure",
  "InvalidateEvaluationFailure",
] as const;

export type Resume =
  | "NoResume"
  | "ResumeWork"
  | "ResumeRework"
  | "ResumeEvaluation"
  | "ResumeFinalization";
export const resumeTags = [
  "NoResume",
  "ResumeWork",
  "ResumeRework",
  "ResumeEvaluation",
  "ResumeFinalization",
] as const;
