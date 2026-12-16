import {
  decodeTicketGraph as decodeTicketGraphValue,
  decodeLastDecision as decodeLastDecisionValue,
  decodeTicketLedger as decodeTicketLedgerValue,
} from "../../src/generated/model-api.ts";
import type {
  TicketGraph,
  EvaluationInstance,
  EvaluationProgress,
  EvaluationReworkEntry,
  EvaluationReworkFact,
  Escalation,
  EvaluationState,
  EvaluatorStatus,
  FinalizationFact,
  FinalizationOperation,
  FinalizationResult,
  LastDecision,
  Obligation,
  StageRun,
  TaskIdentity,
  TaskDefinition,
  TaskObligation,
  TaskTerminalFact,
  ValidatedTaskResult,
  ReleasedTicket,
  EvaluationPlan,
  TaskTerminalReport,
  Ticket,
  TicketCommand,
  TicketEvent,
  TicketRefusal,
  TicketState,
  WorkEscalation,
  WorkFailureEvent,
  WorkInput,
} from "../../src/domain/generated/modelTypes.ts";
import { asTicketId, type TicketId } from "../../src/domain/ids.ts";
import type { Ledgers } from "../../src/domain/ledger.ts";
import { describe, encodeValue, type ItfValue } from "./decode.ts";

export function itfToWire(value: ItfValue): unknown {
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map(itfToWire);
  switch (value.kind) {
    case "variant": {
      const payload = value.value;
      const nullary =
        typeof payload === "object" &&
        !Array.isArray(payload) &&
        payload.kind === "tuple" &&
        payload.elements.length === 0;
      return nullary
        ? value.tag
        : { type: value.tag, value: itfToWire(payload) };
    }
    case "set":
      return value.elements.map(itfToWire);
    case "map":
      return value.entries.map(([key, item]) => [
        itfToWire(key),
        itfToWire(item),
      ]);
    case "tuple":
      return value.elements.map(itfToWire);
    case "record":
      return Object.fromEntries(
        [...value.fields].map(([name, item]) => [name, itfToWire(item)]),
      );
    default:
      throw new Error(`vocabulary: cannot read ${describe(value)}`);
  }
}

export function decodeTicketGraph(value: ItfValue): TicketGraph {
  return decodeTicketGraphValue({ tickets: itfToWire(value) });
}

export function decodeLastDecision(value: ItfValue): LastDecision {
  return decodeLastDecisionValue(itfToWire(value));
}

export function decodeDecidedStep(
  value: ItfValue,
): Extract<LastDecision, { readonly type: "Decided" }>["value"] | undefined {
  if (
    typeof value === "object" &&
    !Array.isArray(value) &&
    value.kind === "variant" &&
    value.tag === "Refused"
  )
    return undefined;
  const last = decodeLastDecision(value);
  return last !== "NoDecision" && last.type === "Decided"
    ? last.value
    : undefined;
}

export function decodeTicketId(value: ItfValue): TicketId {
  return asTicketId(Number(itfToWire(value)));
}

export function decodeWith<Value>(
  decoder: (raw: unknown) => Value,
  value: ItfValue,
): Value {
  return decoder(itfToWire(value));
}

export function encodeInt(value: number): ItfValue {
  return BigInt(value);
}

export function encodeOption(drawn: ItfValue | undefined): unknown {
  return drawn === undefined
    ? { tag: "None", value: { "#tup": [] } }
    : { tag: "Some", value: encodeValue(drawn) };
}

export function encodeSumValue<Payload>(
  value: string | { readonly type: string; readonly value: Payload },
  payload: (inner: Payload) => ItfValue,
): ItfValue {
  if (typeof value === "string") return encodeNullary(value);
  return encodeVariant(value.type, payload(value.value));
}

function encodeNullary(tag: string): ItfValue {
  return { kind: "variant", tag, value: { kind: "tuple", elements: [] } };
}

function encodeVariant(tag: string, value: ItfValue): ItfValue {
  return { kind: "variant", tag, value };
}

function encodeRecord(
  fields: readonly (readonly [string, ItfValue])[],
): ItfValue {
  return { kind: "record", fields: new Map(fields) };
}

export function encodeDependencies(
  dependencies: ReadonlySet<number>,
): ItfValue {
  return {
    kind: "set",
    elements: [...dependencies].sort((a, b) => a - b).map((d) => encodeInt(d)),
  };
}

function encodeTaskDefinition(definition: TaskDefinition): ItfValue {
  return encodeRecord([
    ["workload", encodeInt(definition.workload)],
    ["inputs", encodeInt(definition.inputs)],
    ["executionRequirements", encodeInt(definition.executionRequirements)],
    ["resultContract", encodeInt(definition.resultContract)],
  ]);
}

export function encodePlanStages(stages: EvaluationPlan["stages"]): ItfValue {
  return stages.map((stage) =>
    encodeRecord([
      ["key", encodeInt(stage.key)],
      [
        "evaluators",
        stage.evaluators.map((entry) =>
          encodeRecord([
            ["key", encodeInt(entry.key)],
            ["task", encodeTaskDefinition(entry.task)],
          ]),
        ),
      ],
    ]),
  );
}

function encodeTaskObligation(obligation: TaskObligation): ItfValue {
  return encodeRecord([
    ["task", encodeTaskIdentity(obligation.task)],
    ["definition", encodeTaskDefinition(obligation.definition)],
    ["contextRef", encodeInt(obligation.contextRef)],
  ]);
}

function encodeValidatedTaskResult(result: ValidatedTaskResult): ItfValue {
  return encodeRecord([
    ["obligation", encodeTaskObligation(result.obligation)],
    ["resultRef", encodeInt(result.resultRef)],
  ]);
}

export function encodeReleasedTicket(definition: ReleasedTicket): ItfValue {
  return encodeRecord([
    ["id", encodeInt(definition.id)],
    ["content", encodeInt(definition.content)],
    ["dependencies", encodeDependencies(definition.dependencies)],
    ["workConfiguration", encodeTaskDefinition(definition.workConfiguration)],
    [
      "evaluationPlan",
      encodeRecord([
        ["stages", encodePlanStages(definition.evaluationPlan.stages)],
      ]),
    ],
    [
      "finalizationConfiguration",
      encodeInt(definition.finalizationConfiguration),
    ],
  ]);
}

export function encodeTaskTerminalReport(report: TaskTerminalReport): ItfValue {
  switch (report.type) {
    case "WorkResultReport":
      return encodeVariant(
        "WorkResultReport",
        encodeRecord([
          ["ticket", encodeInt(report.value.ticket)],
          ["result", encodeValidatedTaskResult(report.value.result)],
          ["acceptedSourceRef", encodeInt(report.value.acceptedSourceRef)],
        ]),
      );
    case "EvaluationResultReport":
      return encodeVariant(
        "EvaluationResultReport",
        encodeRecord([
          ["ticket", encodeInt(report.value.ticket)],
          ["result", encodeValidatedTaskResult(report.value.result)],
          ["verdict", encodeNullary(report.value.verdict)],
        ]),
      );
    case "TerminalFailureReport":
      return encodeVariant(
        "TerminalFailureReport",
        encodeRecord([
          ["ticket", encodeInt(report.value.ticket)],
          [
            "failure",
            encodeRecord([
              ["task", encodeTaskIdentity(report.value.failure.task)],
              ["evidence", encodeInt(report.value.failure.evidence)],
            ]),
          ],
          ["kind", encodeNullary(report.value.kind)],
        ]),
      );
  }
}

export function encodeFinalizationResult(result: FinalizationResult): ItfValue {
  return encodeVariant(result.type, encodeInt(result.value));
}

export function encodeTicketCommand(command: TicketCommand): ItfValue {
  switch (command.type) {
    case "CreateTicket":
      return encodeVariant(command.type, encodeReleasedTicket(command.value));
    case "UpdateTicket":
      return encodeVariant(
        command.type,
        encodeRecord([
          ["ticket", encodeInt(command.value.ticket)],
          ["expectedRevision", encodeInt(command.value.expectedRevision)],
          ["definition", encodeReleasedTicket(command.value.definition)],
        ]),
      );
    case "DispatchTicket":
      return encodeVariant(
        command.type,
        encodeRecord([
          ["ticket", encodeInt(command.value.ticket)],
          ["source", encodeInt(command.value.source)],
        ]),
      );
    case "RevokeTicket":
    case "ResumeTicket":
      return encodeVariant(command.type, encodeInt(command.value));
    case "ReportTaskTerminal":
      return encodeVariant(
        command.type,
        encodeTaskTerminalReport(command.value),
      );
    case "InvalidateEvaluation":
      return encodeVariant(
        command.type,
        encodeRecord([
          ["ticket", encodeInt(command.value.ticket)],
          ["workCycle", encodeInt(command.value.workCycle)],
          ["evidence", encodeInt(command.value.evidence)],
        ]),
      );
    case "ReportFinalizationResult":
      return encodeVariant(
        command.type,
        encodeRecord([
          ["ticket", encodeInt(command.value.ticket)],
          ["workCycle", encodeInt(command.value.workCycle)],
          ["generation", encodeInt(command.value.generation)],
          ["result", encodeFinalizationResult(command.value.result)],
        ]),
      );
  }
}

export function encodeTicketRefusal(refusal: TicketRefusal): ItfValue {
  switch (refusal.type) {
    case "TicketAlreadyExists":
    case "SelfDependency":
    case "TicketNotFound":
    case "TicketNotPending":
    case "TicketIdentityMismatch":
    case "TicketNotRevocable":
    case "TicketNotResumable":
      return encodeVariant(refusal.type, encodeInt(refusal.value));
    case "DependenciesNotFound":
    case "DependenciesRevoked":
    case "DependencyCycle":
    case "DependenciesIncomplete":
      return encodeVariant(
        refusal.type,
        encodeRecord([
          ["ticket", encodeInt(refusal.value.ticket)],
          ["dependencies", encodeDependencies(refusal.value.dependencies)],
        ]),
      );
    case "TicketRevisionStale":
      return encodeVariant(
        refusal.type,
        encodeRecord([
          ["ticket", encodeInt(refusal.value.ticket)],
          ["expected", encodeInt(refusal.value.expected)],
          ["current", encodeInt(refusal.value.current)],
        ]),
      );
    case "TaskNotCurrent":
      return encodeVariant(
        refusal.type,
        encodeRecord([
          ["ticket", encodeInt(refusal.value.ticket)],
          ["task", encodeTaskIdentity(refusal.value.task)],
        ]),
      );
    case "EvaluationNotCurrent":
      return encodeVariant(
        refusal.type,
        encodeRecord([
          ["ticket", encodeInt(refusal.value.ticket)],
          ["workCycle", encodeInt(refusal.value.workCycle)],
        ]),
      );
    case "FinalizationNotCurrent":
      return encodeVariant(
        refusal.type,
        encodeRecord([
          ["ticket", encodeInt(refusal.value.ticket)],
          ["workCycle", encodeInt(refusal.value.workCycle)],
          ["generation", encodeInt(refusal.value.generation)],
        ]),
      );
  }
}

function encodeEvaluatorStatus(status: EvaluatorStatus): ItfValue {
  if (status === "Awaiting") return encodeNullary("Awaiting");
  if (status.type === "Produced")
    return encodeVariant(
      "Produced",
      encodeVariant(status.value.type, encodeInt(status.value.value)),
    );
  return encodeVariant(status.type, encodeInt(status.value));
}

function encodeStageRun(run: StageRun): ItfValue {
  return encodeRecord([
    ["stageIndex", encodeInt(run.stageIndex)],
    ["generation", encodeInt(run.generation)],
    [
      "evaluators",
      {
        kind: "map",
        entries: [...run.evaluators.keys()]
          .sort((a, b) => a - b)
          .map((evaluator) => {
            const status = run.evaluators.get(evaluator);
            if (status === undefined)
              throw new Error(
                `vocabulary: no status for evaluator ${String(evaluator)}`,
              );
            return [
              encodeInt(evaluator),
              encodeEvaluatorStatus(status),
            ] as const;
          }),
      },
    ],
  ]);
}

function encodeEvaluationProgress(progress: EvaluationProgress): ItfValue {
  return encodeRecord([
    ["completedStages", progress.completedStages.map(encodeStageRun)],
    ["stage", encodeStageRun(progress.stage)],
  ]);
}

function encodeEvaluationState(state: EvaluationState): ItfValue {
  switch (state.type) {
    case "Running":
    case "EvaluationBlocked":
      return encodeVariant(state.type, encodeEvaluationProgress(state.value));
    case "EvaluationPassed":
    case "EvaluationFailed":
      return encodeVariant(state.type, state.value.map(encodeStageRun));
  }
}

function encodeEvaluationInstance(instance: EvaluationInstance): ItfValue {
  return encodeRecord([
    ["workCycle", encodeInt(instance.workCycle)],
    [
      "input",
      encodeRecord([
        ["ticket", encodeInt(instance.input.ticket)],
        ["workResult", encodeInt(instance.input.workResult)],
        ["acceptedSourceRef", encodeInt(instance.input.acceptedSourceRef)],
      ]),
    ],
    [
      "plan",
      encodeRecord([["stages", encodePlanStages(instance.plan.stages)]]),
    ],
    ["state", encodeEvaluationState(instance.state)],
  ]);
}

export function encodeTaskIdentity(identity: TaskIdentity): ItfValue {
  switch (identity.type) {
    case "WorkTask":
      return encodeVariant(
        "WorkTask",
        encodeRecord([
          ["ticket", encodeInt(identity.value.ticket)],
          ["cycle", encodeInt(identity.value.cycle)],
        ]),
      );
    case "EvaluationTask":
      return encodeVariant(
        "EvaluationTask",
        encodeRecord([
          ["ticket", encodeInt(identity.value.ticket)],
          ["workCycle", encodeInt(identity.value.workCycle)],
          ["stage", encodeInt(identity.value.stage)],
          ["generation", encodeInt(identity.value.generation)],
          ["evaluator", encodeInt(identity.value.evaluator)],
        ]),
      );
  }
}

function encodeReworkEvidence(
  evidence: readonly EvaluationReworkEntry[],
): ItfValue {
  return evidence.map((entry) =>
    encodeRecord([
      ["evaluator", encodeInt(entry.evaluator)],
      ["resultRef", encodeInt(entry.resultRef)],
    ]),
  );
}

function encodeWorkInput(input: WorkInput): ItfValue {
  return encodeRecord([
    ["released", encodeInt(input.released)],
    [
      "cause",
      encodeSumValue<readonly EvaluationReworkEntry[] | number>(
        input.cause,
        (payload) =>
          typeof payload === "number"
            ? encodeInt(payload)
            : encodeReworkEvidence(payload),
      ),
    ],
    ["retryEvidence", input.retryEvidence.map(encodeInt)],
  ]);
}

function encodeWorkEscalation(escalation: WorkEscalation): ItfValue {
  return encodeRecord([
    ["resumeInput", encodeWorkInput(escalation.resumeInput)],
    ["source", encodeInt(escalation.source)],
    ["evidence", encodeInt(escalation.evidence)],
  ]);
}

function encodeEscalation(escalation: Escalation): ItfValue {
  switch (escalation.type) {
    case "WorkFailureEscalated":
    case "WorkExecutionUnavailableEscalated":
      return encodeVariant(
        escalation.type,
        encodeWorkEscalation(escalation.value),
      );
    case "EvaluationFailureEscalated":
      return encodeVariant(
        escalation.type,
        encodeRecord([
          ["evidence", encodeReworkEvidence(escalation.value.evidence)],
          ["source", encodeInt(escalation.value.source)],
        ]),
      );
    case "EvaluationBlockedEscalated":
      return encodeVariant(
        escalation.type,
        encodeEvaluationInstance(escalation.value),
      );
    case "FinalizationUnavailableEscalated":
      return encodeVariant(
        escalation.type,
        encodeRecord([
          [
            "finalization",
            encodeFinalizationOperation(escalation.value.finalization),
          ],
          ["evidence", encodeInt(escalation.value.evidence)],
        ]),
      );
  }
}

function encodeTicketState(state: TicketState): ItfValue {
  if (typeof state === "string") return encodeNullary(state);
  switch (state.type) {
    case "Work":
      return encodeVariant(
        "Work",
        encodeRecord([
          ["input", encodeWorkInput(state.value.input)],
          ["source", encodeInt(state.value.source)],
        ]),
      );
    case "Evaluation":
      return encodeVariant("Evaluation", encodeEvaluationInstance(state.value));
    case "Finalization":
      return encodeVariant(
        "Finalization",
        encodeFinalizationOperation(state.value),
      );
    case "Escalated":
      return encodeVariant("Escalated", encodeEscalation(state.value));
  }
}

function encodeTicket(ticket: Ticket): ItfValue {
  return encodeRecord([
    ["definition", encodeReleasedTicket(ticket.definition)],
    ["revision", encodeInt(ticket.revision)],
    ["workCyclesStarted", encodeInt(ticket.workCyclesStarted)],
    ["state", encodeTicketState(ticket.state)],
  ]);
}

export function decodeLedgers(value: ItfValue): Ledgers {
  const wire = itfToWire(value);
  if (!Array.isArray(wire))
    throw new Error(`vocabulary: ledgers are not a map: ${describe(value)}`);
  return new Map(
    wire.map((entry: unknown) => {
      if (!Array.isArray(entry) || entry.length !== 2)
        throw new Error("vocabulary: a ledger entry is not a pair");
      return [Number(entry[0]), decodeTicketLedgerValue(entry[1])] as const;
    }),
  );
}

export function encodeLedgers(ledgers: Ledgers): ItfValue {
  return {
    kind: "map",
    entries: [...ledgers.keys()]
      .sort((a, b) => a - b)
      .map((id) => {
        const ledger = ledgers.get(id);
        if (ledger === undefined)
          throw new Error(`vocabulary: no ledger ${String(id)} to encode`);
        return [
          encodeInt(id),
          encodeRecord([
            [
              "closedEvaluations",
              ledger.closedEvaluations.map(encodeEvaluationInstance),
            ],
            ["spawned", encodeInt(ledger.spawned)],
            ["completions", encodeInt(ledger.completions)],
          ]),
        ] as const;
      }),
  };
}

export function encodeTicketGraph(graph: TicketGraph): ItfValue {
  return {
    kind: "map",
    entries: [...graph.tickets.keys()]
      .sort((a, b) => a - b)
      .map((id) => {
        const ticket = graph.tickets.get(id);
        if (ticket === undefined)
          throw new Error(`vocabulary: no ticket ${String(id)} to encode`);
        return [encodeInt(id), encodeTicket(ticket)] as const;
      }),
  };
}

function encodeTaskTerminalFact(fact: TaskTerminalFact): ItfValue {
  return encodeRecord([
    ["ticket", encodeInt(fact.ticket)],
    ["report", encodeTaskTerminalReport(fact.report)],
  ]);
}

function encodeEvaluationReworkFact(fact: EvaluationReworkFact): ItfValue {
  return encodeRecord([
    ["ticket", encodeInt(fact.ticket)],
    ["report", encodeTaskTerminalReport(fact.report)],
    ["evidence", encodeReworkEvidence(fact.evidence)],
  ]);
}

function encodeWorkFailureEvent(fact: WorkFailureEvent): ItfValue {
  return encodeRecord([
    ["ticket", encodeInt(fact.ticket)],
    ["task", encodeTaskIdentity(fact.task)],
    ["evidence", encodeInt(fact.evidence)],
  ]);
}

function encodeFinalizationFact(fact: FinalizationFact): ItfValue {
  return encodeRecord([
    ["ticket", encodeInt(fact.ticket)],
    ["workCycle", encodeInt(fact.workCycle)],
    ["generation", encodeInt(fact.generation)],
    ["evidence", encodeInt(fact.evidence)],
  ]);
}

export function encodeTicketEvent(event: TicketEvent): ItfValue {
  switch (event.type) {
    case "TicketCreated":
      return encodeVariant(event.type, encodeReleasedTicket(event.value));
    case "TicketUpdated":
      return encodeVariant(
        event.type,
        encodeRecord([
          ["ticket", encodeInt(event.value.ticket)],
          ["revision", encodeInt(event.value.revision)],
          ["definition", encodeReleasedTicket(event.value.definition)],
        ]),
      );
    case "TicketDispatched":
      return encodeVariant(
        event.type,
        encodeRecord([
          ["ticket", encodeInt(event.value.ticket)],
          ["source", encodeInt(event.value.source)],
        ]),
      );
    case "TicketRevoked":
    case "TicketWorkResumed":
    case "TicketEvaluationResumed":
    case "TicketFinalizationResumed":
      return encodeVariant(event.type, encodeInt(event.value));
    case "TicketWorkResultAccepted":
      return encodeVariant(
        event.type,
        encodeRecord([
          ["ticket", encodeInt(event.value.ticket)],
          ["result", encodeValidatedTaskResult(event.value.result)],
          ["acceptedSourceRef", encodeInt(event.value.acceptedSourceRef)],
        ]),
      );
    case "TicketWorkProcessFailed":
    case "TicketWorkExecutionUnavailable":
      return encodeVariant(event.type, encodeWorkFailureEvent(event.value));
    case "TicketEvaluationProgressed":
    case "TicketEvaluationPassed":
    case "TicketEvaluationBlocked":
      return encodeVariant(event.type, encodeTaskTerminalFact(event.value));
    case "TicketEvaluationReworkStarted":
    case "TicketEvaluationFailureEscalated":
      return encodeVariant(event.type, encodeEvaluationReworkFact(event.value));
    case "TicketEvaluationInvalidated":
      return encodeVariant(
        event.type,
        encodeRecord([
          ["ticket", encodeInt(event.value.ticket)],
          ["workCycle", encodeInt(event.value.workCycle)],
          ["evidence", encodeInt(event.value.evidence)],
        ]),
      );
    case "TicketEvaluationFailureInvalidated":
      return encodeVariant(
        event.type,
        encodeRecord([
          ["ticket", encodeInt(event.value.ticket)],
          ["report", encodeTaskTerminalReport(event.value.report)],
          ["evidence", encodeInt(event.value.evidence)],
        ]),
      );
    case "TicketFinalizationSucceeded":
    case "TicketFinalizationNeedsWork":
    case "TicketFinalizationUnavailable":
      return encodeVariant(event.type, encodeFinalizationFact(event.value));
  }
}

function encodeFinalizationOperation(
  operation: FinalizationOperation,
): ItfValue {
  return encodeRecord([
    ["workCycle", encodeInt(operation.workCycle)],
    ["generation", encodeInt(operation.generation)],
    ["input", encodeInt(operation.input)],
    ["source", encodeInt(operation.source)],
  ]);
}

export function encodeObligation(obligation: Obligation): ItfValue {
  switch (obligation.type) {
    case "ExecuteTask":
      return encodeVariant(
        obligation.type,
        encodeRecord([
          ["ticket", encodeInt(obligation.value.ticket)],
          ["task", encodeTaskObligation(obligation.value.task)],
        ]),
      );
    case "FinalizeTicket":
      return encodeVariant(
        obligation.type,
        encodeRecord([
          ["ticket", encodeInt(obligation.value.ticket)],
          [
            "finalization",
            encodeFinalizationOperation(obligation.value.finalization),
          ],
          ["configuration", encodeInt(obligation.value.configuration)],
        ]),
      );
    case "CancelTask":
      return encodeVariant(
        obligation.type,
        encodeRecord([
          ["ticket", encodeInt(obligation.value.ticket)],
          ["task", encodeTaskIdentity(obligation.value.task)],
        ]),
      );
  }
}

export function encodeLastDecision(last: LastDecision): ItfValue {
  if (last === "NoDecision") return encodeNullary("NoDecision");
  if (last.type === "Refused")
    return encodeVariant("Refused", encodeTicketRefusal(last.value));
  return encodeVariant(
    "Decided",
    encodeRecord([
      ["event", encodeTicketEvent(last.value.event)],
      ["obligations", last.value.obligations.map(encodeObligation)],
    ]),
  );
}
