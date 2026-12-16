module chuggy_api {
  import task_contract.* from "../node_modules/@kasofsk/chug-ticket-domain/model/task-contract/task"
  import evaluation_protocol.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/evaluation/evaluation"
  import ticket_domain.* from "../node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket"
  import chuggy_ticket.* from "./ticket"
  import chuggy_refinement.* from "./refinement"
  import chuggy_identity.* from "./identity"

  type ApiWorkTaskIdentity = WorkTaskIdentity
  type ApiEvaluationTaskIdentity = EvaluationTaskIdentity
  type ApiTaskIdentity = TaskIdentity
  type ApiFailureKind = FailureKind
  type ApiTaskDefinition = TaskDefinition
  type ApiTaskObligation = TaskObligation
  type ApiTaskFailure = TaskFailure
  type ApiValidatedTaskResult = ValidatedTaskResult
  type ApiTaskTerminalReport = TaskTerminalReport
  type ApiEvaluatorDefinition = EvaluatorDefinition
  type ApiStageDefinition = StageDefinition
  type ApiEvaluationPlan = EvaluationPlan
  type ApiEvaluationInput = EvaluationInput
  type ApiEvaluationVerdict = EvaluationVerdict
  type ApiEvaluatorResult = EvaluatorResult
  type ApiEvaluatorStatus = EvaluatorStatus
  type ApiEvaluationReworkEntry = EvaluationReworkEntry
  type ApiStageRun = StageRun
  type ApiEvaluationProgress = EvaluationProgress
  type ApiEvaluationState = EvaluationState
  type ApiEvaluationInstance = EvaluationInstance
  type ApiEvaluationFailureDisposition = EvaluationFailureDisposition
  type ApiResume = Resume
  type ApiWorkCause = WorkCause
  type ApiWorkInput = WorkInput
  type ApiWorkExecution = WorkExecution
  type ApiWorkEscalation = WorkEscalation
  type ApiEvaluationFailureEscalation = EvaluationFailureEscalation
  type ApiFinalizationEscalation = FinalizationEscalation
  type ApiEscalation = Escalation
  type ApiFinalizationResult = FinalizationResult
  type ApiFinalizationResultReport = FinalizationResultReport
  type ApiArtifactMark = ArtifactMark
  type ApiReleasedContent = ReleasedContent
  type ApiReleasedTicket = ReleasedTicket
  type ApiTicketState = TicketState
  type ApiTicket = Ticket
  type ApiTicketLedger = TicketLedger
  type ApiInstallationId = InstallationId
  type ApiTicketRef = TicketRef
  type ApiTicketGraph = TicketGraph
  type ApiFinalizationOperation = FinalizationOperation
  type ApiTaskTerminalFact = TaskTerminalFact
  type ApiEvaluationReworkFact = EvaluationReworkFact
  type ApiEvaluationInvalidatedFact = EvaluationInvalidatedFact
  type ApiEvaluationFailureInvalidatedFact = EvaluationFailureInvalidatedFact
  type ApiWorkResultAcceptedEvent = WorkResultAcceptedEvent
  type ApiWorkFailureEvent = WorkFailureEvent
  type ApiFinalizationFact = FinalizationFact
  type ApiTicketUpdate = TicketUpdate
  type ApiTicketEvent = TicketEvent
  type ApiTicketTaskObligation = TicketTaskObligation
  type ApiFinalizationObligation = FinalizationObligation
  type ApiTaskCancellation = TaskCancellation
  type ApiObligation = Obligation
  type ApiSuccessfulTicketDecision = SuccessfulTicketDecision
  type ApiTicketCommand = TicketCommand
  type ApiRefusedDependencies = RefusedDependencies
  type ApiCurrentTaskRefusal = CurrentTaskRefusal
  type ApiCurrentFinalizationRefusal = CurrentFinalizationRefusal
  type ApiCurrentEvaluationRefusal = CurrentEvaluationRefusal
  type ApiInvalidateEvaluationRequest = InvalidateEvaluationRequest
  type ApiStaleRevision = StaleRevision
  type ApiTicketRefusal = TicketRefusal
  type ApiTicketDecision = TicketDecision
  type ApiLastDecision = LastDecision

  type ApiEntry = Entry

  var apiClock: int
  action apiInit = all { apiClock' = 0 }
  action apiStep = all { apiClock' = apiClock }
}
