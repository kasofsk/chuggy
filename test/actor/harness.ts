import assert from "node:assert/strict";

import {
  createTicketCommand,
  dispatchTicketCommand,
  reportTaskTerminalCommand,
  type TicketCommand,
} from "../../src/actor/command.ts";
import {
  failedObligations,
  refinementInvariants,
} from "../../src/actor/obligations.ts";
import {
  emitNext,
  journalStep,
  type ActorState,
} from "../../src/actor/state.ts";
import {
  aDispatchSource,
  evaluatorOf,
  releasedTicketOf,
  type Config,
} from "../../src/domain/config.ts";
import {
  alwaysPolicy,
  type EvaluationFailurePolicy,
} from "../../src/domain/deciders.ts";
import { evaluationTaskOf, workTaskIdentity } from "../../src/domain/task.ts";
import type {
  EvaluationVerdict,
  TicketEvent,
  ReleasedTicket,
  StageDefinition,
} from "../../src/domain/generated/modelTypes.ts";
import type { ReleaseAuthoring } from "../../src/interpreter/authoring.ts";
import { bundleHolds, evaluateBundle } from "../conformance/evaluate.ts";
import { id, judgedReport, producedReport } from "../domain/fixtures.ts";

export const refinementInstance: Config = {
  nTickets: 2,
  nTasks: 1,
  maxStages: 1,
};

export const flatPlan: readonly StageDefinition[] = [
  { key: 1, evaluators: [evaluatorOf(1)] },
];

export function plainDefinitionOf(
  ticket: number,
  dependencies: ReadonlySet<number> = new Set<number>(),
): ReleasedTicket {
  return releasedTicketOf(ticket, dependencies, flatPlan);
}

export const plainDefinition: ReleasedTicket = plainDefinitionOf(1);

export const plainAuthoring: ReleaseAuthoring = {
  deps: new Set<number>(),
  prog: [{ key: 1, evaluators: [{ key: 1 }] }],
};

export const plainDisposition = "ReworkEvaluationFailure" as const;

export const plainPolicy: EvaluationFailurePolicy =
  alwaysPolicy(plainDisposition);

export function lastEventOf(
  state: ActorState,
): TicketEvent["type"] | undefined {
  const last = state.view.last;
  return last === "NoDecision" || last.type === "Refused"
    ? undefined
    : last.value.event.type;
}

export function journaledEventOf(state: ActorState): TicketEvent {
  const entry = state.journal.at(-1);
  if (entry === undefined) throw new Error("the state has journaled nothing");
  return entry.event;
}

export function assertStep(
  config: Config,
  state: ActorState,
  at: string,
  failed: readonly string[] = [],
): void {
  const verdict = evaluateBundle(config, state.view);
  assert.ok(
    bundleHolds(verdict),
    `${at}: the domain bundle went red: ${[...verdict.failed, ...verdict.refused].join(", ")}`,
  );
  assert.deepEqual(
    failedObligations(config, state, refinementInvariants),
    failed,
    `${at}: the refinement obligations disagree with the expected seam`,
  );
}

export function stepEmit(
  config: Config,
  state: ActorState,
  command: TicketCommand,
  name: TicketEvent["type"],
  failed: readonly string[] = [],
  policy: EvaluationFailurePolicy = plainPolicy,
): ActorState {
  const journaled = journalStep(config, state, command, policy);
  assert.equal(lastEventOf(journaled), name);
  assertStep(config, journaled, `${name} (journaled)`, failed);
  const emitted = emitNext(journaled);
  assertStep(config, emitted, `${name} (emitted)`, failed);
  return emitted;
}

export function walkToFirstJudgement(
  config: Config,
  state: ActorState,
): ActorState {
  state = stepEmit(
    config,
    state,
    createTicketCommand(plainDefinition),
    "TicketCreated",
  );
  state = stepEmit(
    config,
    state,
    dispatchTicketCommand(id(1), aDispatchSource),
    "TicketDispatched",
  );
  const work = workTaskIdentity(1, 1);
  return stepEmit(
    config,
    state,
    reportTaskTerminalCommand(producedReport(work)),
    "TicketWorkResultAccepted",
  );
}

export function firstJudgement(verdict: EvaluationVerdict): TicketCommand {
  const judge = evaluationTaskOf(1, 1, 1, 1, 1);
  return reportTaskTerminalCommand(judgedReport(judge, verdict));
}
