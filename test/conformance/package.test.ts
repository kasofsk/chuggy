import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import {
  decodeTicketDecision,
  decodeTicketGraph,
} from "../../src/generated/model-api.ts";
import type {
  EvaluationVerdict,
  FailureKind,
  FinalizationResult,
  ReleasedTicket,
  TaskDefinition,
  TicketCommand,
  TicketDecision,
  TicketEvent,
  TicketGraph,
  TaskObligation,
} from "../../src/domain/generated/modelTypes.ts";
import {
  alwaysPolicy,
  commandValid,
  decide,
  type EvaluationFailurePolicy,
} from "../../src/domain/deciders.ts";
import {
  applyDecision,
  decisionValid,
  graphInvariant,
} from "../../src/domain/decisionValid.ts";
import { graphEquals } from "../../src/domain/equality.ts";
import { currentTaskObligations } from "../../src/domain/evaluation.ts";
import { workTaskObligation } from "../../src/domain/ticket.ts";
import { decodeTrace, stateValue, type ItfState } from "../itf/decode.ts";
import { decodeWith } from "../itf/vocabulary.ts";

const TRACES = join(
  import.meta.dirname,
  "..",
  "..",
  "node_modules",
  "@kasofsk",
  "chug-ticket-domain",
  "model",
  "ticket-domain",
  "traces",
);

const rework = alwaysPolicy("ReworkEvaluationFailure");
const escalate = alwaysPolicy("EscalateEvaluationFailure");
const invalidate = alwaysPolicy({
  type: "InvalidateEvaluationFailure",
  value: 1601,
});

const NO_DECISION: TicketDecision = {
  type: "TicketRefused",
  value: { type: "TicketNotFound", value: 0 },
};

const WORK: TaskDefinition = {
  workload: 1,
  inputs: 1,
  executionRequirements: 1,
  resultContract: 1,
};
const EVALUATOR: TaskDefinition = {
  workload: 2,
  inputs: 2,
  executionRequirements: 2,
  resultContract: 2,
};

function released(
  ticket: number,
  dependencies: readonly number[],
  revised = false,
): ReleasedTicket {
  return {
    id: ticket,
    content: ticket * 100 + (revised ? 51 : 1),
    dependencies: new Set(dependencies),
    workConfiguration: WORK,
    evaluationPlan: {
      stages: [
        {
          key: 10,
          evaluators: [
            { key: 11, task: EVALUATOR },
            { key: 12, task: EVALUATOR },
          ],
        },
        { key: 20, evaluators: [{ key: 21, task: EVALUATOR }] },
      ],
    },
    finalizationConfiguration: 1,
  };
}

function workObligation(prior: TicketGraph, id: number): TaskObligation {
  const ticket = prior.tickets.get(id);
  if (
    ticket === undefined ||
    typeof ticket.state === "string" ||
    ticket.state.type !== "Work"
  ) {
    throw new Error(`ticket ${String(id)} is not in Work`);
  }
  return workTaskObligation(ticket, ticket.workCyclesStarted);
}

function evaluatorObligation(prior: TicketGraph, id: number): TaskObligation {
  const state = prior.tickets.get(id)?.state;
  if (
    state === undefined ||
    typeof state === "string" ||
    state.type !== "Evaluation"
  ) {
    throw new Error(`ticket ${String(id)} is not in Evaluation`);
  }
  const obligation = currentTaskObligations(state.value)[0];
  if (obligation === undefined) throw new Error("no current evaluator");
  return obligation;
}

function failure(
  prior: TicketGraph,
  evidence: number,
  work: boolean,
  kind: FailureKind,
): TicketCommand {
  const obligation = work
    ? workObligation(prior, 1)
    : evaluatorObligation(prior, 1);
  return {
    type: "ReportTaskTerminal",
    value: {
      type: "TerminalFailureReport",
      value: { ticket: 1, failure: { task: obligation.task, evidence }, kind },
    },
  };
}

function invalidation(prior: TicketGraph, evidence: number): TicketCommand {
  const state = prior.tickets.get(1)?.state;
  if (
    state === undefined ||
    typeof state === "string" ||
    state.type !== "Evaluation"
  )
    throw new Error("invalidation: ticket 1 is not in Evaluation");
  return {
    type: "InvalidateEvaluation",
    value: { ticket: 1, workCycle: state.value.workCycle, evidence },
  };
}

function verdict(
  prior: TicketGraph,
  resultRef: number,
  v: EvaluationVerdict,
): TicketCommand {
  return {
    type: "ReportTaskTerminal",
    value: {
      type: "EvaluationResultReport",
      value: {
        ticket: 1,
        result: { obligation: evaluatorObligation(prior, 1), resultRef },
        verdict: v,
      },
    },
  };
}

function finalization(
  prior: TicketGraph,
  result: FinalizationResult,
): TicketCommand {
  const state = prior.tickets.get(1)?.state;
  if (
    state === undefined ||
    typeof state === "string" ||
    state.type !== "Finalization"
  ) {
    throw new Error("ticket 1 is not in Finalization");
  }
  const { workCycle, generation } = state.value;
  return {
    type: "ReportFinalizationResult",
    value: { ticket: 1, workCycle, generation, result },
  };
}

function simulatedUpdate(
  action: string,
  prior: TicketGraph,
): TicketCommand | undefined {
  const update = (ticket: number, dependencies: number[]): TicketCommand => ({
    type: "UpdateTicket",
    value: {
      ticket,
      expectedRevision: prior.tickets.get(ticket)?.revision ?? 1,
      definition: released(ticket, dependencies, true),
    },
  });
  switch (action) {
    case "updateOne":
      return update(1, []);
    case "updateOneOnTwo":
      return update(1, [2]);
    case "updateTwoFree":
      return update(2, []);
    case "updateTwoOnOne":
      return update(2, [1]);
    default:
      return undefined;
  }
}

function simulated(action: string, prior: TicketGraph): TicketCommand {
  const update = simulatedUpdate(action, prior);
  if (update !== undefined) return update;
  switch (action) {
    case "createOne":
      return { type: "CreateTicket", value: released(1, []) };
    case "createTwo":
      return { type: "CreateTicket", value: released(2, [1]) };
    case "dispatchOne":
      return { type: "DispatchTicket", value: { ticket: 1, source: 1001 } };
    case "dispatchTwo":
      return { type: "DispatchTicket", value: { ticket: 2, source: 2001 } };
    case "revokeOne":
      return { type: "RevokeTicket", value: 1 };
    case "resumeOne":
      return { type: "ResumeTicket", value: 1 };
    case "passWorkOne":
      return {
        type: "ReportTaskTerminal",
        value: {
          type: "WorkResultReport",
          value: {
            ticket: 1,
            result: { obligation: workObligation(prior, 1), resultRef: 501 },
            acceptedSourceRef: 501,
          },
        },
      };
    case "failWorkOne":
      return failure(prior, 508, true, "ProcessFailure");
    case "unavailableWorkOne":
      return failure(prior, 509, true, "ExecutionUnavailableFailure");
    case "passEvaluatorOne":
      return verdict(prior, 502, "EvaluatorPass");
    case "failEvaluatorOne":
      return verdict(prior, 503, "EvaluatorFail");
    case "unavailableEvaluatorOne":
      return failure(prior, 504, false, "ExecutionUnavailableFailure");
    case "invalidateOne":
      return invalidation(prior, 510);
    case "invalidateFailedEvaluatorOne":
      return verdict(prior, 511, "EvaluatorFail");
    case "completeFinalizationOne":
      return finalization(prior, { type: "FinalizationSucceeded", value: 505 });
    case "reworkFinalizationOne":
      return finalization(prior, { type: "FinalizationNeedsWork", value: 506 });
    case "unavailableFinalizationOne":
      return finalization(prior, {
        type: "FinalizationResultUnavailable",
        value: 507,
      });
    default:
      throw new Error(`unknown simulation action ${action}`);
  }
}

function finalizationReport(
  event: TicketEvent & {
    type:
      | "TicketFinalizationSucceeded"
      | "TicketFinalizationNeedsWork"
      | "TicketFinalizationUnavailable";
  },
): TicketCommand {
  const { ticket, workCycle, generation, evidence } = event.value;
  const result: FinalizationResult =
    event.type === "TicketFinalizationSucceeded"
      ? { type: "FinalizationSucceeded", value: evidence }
      : event.type === "TicketFinalizationNeedsWork"
        ? { type: "FinalizationNeedsWork", value: evidence }
        : { type: "FinalizationResultUnavailable", value: evidence };
  return {
    type: "ReportFinalizationResult",
    value: { ticket, workCycle, generation, result },
  };
}

function commandOf(event: TicketEvent): TicketCommand {
  switch (event.type) {
    case "TicketCreated":
      return { type: "CreateTicket", value: event.value };
    case "TicketUpdated":
      return {
        type: "UpdateTicket",
        value: {
          ticket: event.value.ticket,
          expectedRevision: event.value.revision - 1,
          definition: event.value.definition,
        },
      };
    case "TicketDispatched":
      return { type: "DispatchTicket", value: event.value };
    case "TicketRevoked":
      return { type: "RevokeTicket", value: event.value };
    case "TicketWorkResumed":
    case "TicketEvaluationResumed":
    case "TicketFinalizationResumed":
      return { type: "ResumeTicket", value: event.value };
    case "TicketWorkResultAccepted":
      return {
        type: "ReportTaskTerminal",
        value: { type: "WorkResultReport", value: event.value },
      };
    case "TicketWorkProcessFailed":
    case "TicketWorkExecutionUnavailable": {
      const { ticket, task, evidence } = event.value;
      const kind: FailureKind =
        event.type === "TicketWorkProcessFailed"
          ? "ProcessFailure"
          : "ExecutionUnavailableFailure";
      return {
        type: "ReportTaskTerminal",
        value: {
          type: "TerminalFailureReport",
          value: { ticket, failure: { task, evidence }, kind },
        },
      };
    }
    case "TicketEvaluationInvalidated":
      return { type: "InvalidateEvaluation", value: event.value };
    case "TicketEvaluationFailureEscalated":
    case "TicketEvaluationFailureInvalidated":
    case "TicketEvaluationProgressed":
    case "TicketEvaluationPassed":
    case "TicketEvaluationBlocked":
    case "TicketEvaluationReworkStarted":
      return { type: "ReportTaskTerminal", value: event.value.report };
    case "TicketFinalizationSucceeded":
    case "TicketFinalizationNeedsWork":
    case "TicketFinalizationUnavailable":
      return finalizationReport(event);
  }
}

function policyOf(event: TicketEvent): EvaluationFailurePolicy {
  if (event.type === "TicketEvaluationFailureInvalidated")
    return alwaysPolicy({
      type: "InvalidateEvaluationFailure",
      value: event.value.evidence,
    });
  return event.type === "TicketEvaluationFailureEscalated" ? escalate : rework;
}

interface Trace {
  readonly file: string;
  readonly kind: "scenario" | "simulation";
  readonly states: readonly ItfState[];
}

function load(file: string): Trace {
  const raw = JSON.parse(readFileSync(join(TRACES, file), "utf8")) as {
    "#meta"?: { kind?: unknown };
  };
  const kind = raw["#meta"]?.kind;
  if (kind !== "scenario" && kind !== "simulation") {
    throw new Error(`${file}: #meta.kind is ${String(kind)}`);
  }
  return { file, kind, states: decodeTrace(raw).states };
}

const files = readdirSync(TRACES)
  .filter((f) => f.endsWith(".itf.json"))
  .sort();

const tally = { steps: 0, rebuilt: 0, evolveOnly: [] as string[] };

test("the corpus is the one the package's index lists", () => {
  const index = JSON.parse(
    readFileSync(join(TRACES, "index.json"), "utf8"),
  ) as {
    traces: readonly { file: string }[];
  };
  assert.deepEqual(files, index.traces.map((t) => t.file).sort());
  assert.ok(files.length > 0, "no trace to replay");
});

for (const file of files) {
  test(file, () => {
    const trace = load(file);
    for (const state of trace.states.slice(1)) {
      const where = `${file}[${String(state.index)}]`;
      const prior = decodeWith(
        decodeTicketGraph,
        stateValue(state, "priorGraph"),
      );
      const graph = decodeWith(decodeTicketGraph, stateValue(state, "graph"));
      const decision = decodeWith(
        decodeTicketDecision,
        stateValue(state, "lastDecision"),
      );
      tally.steps += 1;

      assert.ok(graphInvariant(prior), `${where}: prior graph invariant`);
      assert.ok(graphInvariant(graph), `${where}: graph invariant`);
      assert.ok(decisionValid(prior, decision), `${where}: decision valid`);
      assert.ok(
        graphEquals(applyDecision(prior, decision), graph),
        `${where}: evolve`,
      );

      let rebuilt:
        readonly [TicketCommand, EvaluationFailurePolicy] | undefined;
      if (trace.kind === "simulation") {
        const action = stateValue(state, "mbt::actionTaken");
        if (typeof action !== "string") throw new Error(`${where}: no action`);
        rebuilt = [
          simulated(action, prior),
          action === "invalidateFailedEvaluatorOne" ? invalidate : rework,
        ];
      } else if (decision.type === "TicketDecided") {
        rebuilt = [
          commandOf(decision.value.event),
          policyOf(decision.value.event),
        ];
      }
      if (rebuilt === undefined) {
        tally.evolveOnly.push(
          isDeepStrictEqual(decision, NO_DECISION)
            ? `${where} sentinel`
            : `${where} refusal`,
        );
        continue;
      }
      const [command, policy] = rebuilt;
      assert.ok(
        commandValid(command),
        `${where}: the rebuilt command is valid`,
      );
      assert.deepStrictEqual(
        decide(prior, command, policy),
        decision,
        `${where}: decide`,
      );
      tally.rebuilt += 1;
    }
  });
}

test("every step replays, and every step that names a command is decided", () => {
  assert.equal(tally.steps, tally.rebuilt + tally.evolveOnly.length);
  assert.equal(tally.rebuilt, 437);
  assert.equal(tally.evolveOnly.length, 58, tally.evolveOnly.join("\n"));
});
