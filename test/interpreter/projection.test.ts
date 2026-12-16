import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createTicketCommand,
  dispatchTicketCommand,
  reportFinalizationResultCommand,
  reportTaskTerminalCommand,
  resumeTicketCommand,
  type TicketCommand,
} from "../../src/actor/command.ts";
import {
  alwaysPolicy,
  decide,
  type EvaluationFailurePolicy,
} from "../../src/domain/deciders.ts";
import { evolve } from "../../src/domain/evolve.ts";
import { genesis, replayGraph, type Entry } from "../../src/actor/journal.ts";
import { actorInit, journalStep } from "../../src/actor/state.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import type {
  TicketEvent,
  TicketGraph,
  Ticket,
} from "../../src/domain/generated/modelTypes.ts";
import { evaluationTaskOf, workTaskIdentity } from "../../src/domain/task.ts";
import { phaseOf } from "../../src/domain/phase.ts";
import { resumeOf } from "../../src/domain/ticket.ts";
import {
  IntegrityContradiction,
  projectionChanges,
  projectionOf,
} from "../../src/interpreter/projectWriter.ts";
import type { TicketProjection } from "../../src/interpreter/projectDecision.ts";
import {
  journaledEventOf,
  plainDefinitionOf,
  plainPolicy,
  refinementInstance,
} from "../actor/harness.ts";
import { aDispatchSource } from "../../src/domain/config.ts";
import {
  acceptedOf,
  id,
  judgedReport,
  owedTaskOf,
  producedReport,
} from "../domain/fixtures.ts";

const history: readonly TicketCommand[] = [
  createTicketCommand(plainDefinitionOf(1)),
  dispatchTicketCommand(id(1), aDispatchSource),
  reportTaskTerminalCommand(producedReport(workTaskIdentity(1, 1))),
  reportTaskTerminalCommand(
    judgedReport(evaluationTaskOf(1, 1, 1, 1, 1), "EvaluatorPass"),
  ),
  reportFinalizationResultCommand(id(1), 1, 1, {
    type: "FinalizationSucceeded",
    value: 1,
  }),
];

function eventOn(
  graph: TicketGraph,
  command: TicketCommand,
  policy: EvaluationFailurePolicy = plainPolicy,
): TicketEvent {
  return acceptedOf(decide(graph, command, policy)).event;
}

function decidedOn(
  graph: TicketGraph,
  command: TicketCommand,
  policy: EvaluationFailurePolicy = plainPolicy,
): TicketGraph {
  return evolve(graph, eventOn(graph, command, policy));
}

function journalOf(): readonly Entry[] {
  return history.reduce(
    (state, event) =>
      journalStep(refinementInstance, state, event, plainPolicy),
    actorInit(),
  ).journal;
}

function folded(): ReadonlyMap<number, TicketProjection> {
  const table = new Map<number, TicketProjection>();
  let graph: TicketGraph = genesis;
  for (const command of history) {
    const event = eventOn(graph, command);
    const post = evolve(graph, event);
    for (const row of projectionChanges(graph, post, event)) {
      table.set(row.ticket, row);
    }
    graph = post;
  }
  return table;
}

test("folding what each decision changed reaches the table a rebuild reads", () => {
  const rebuilt = new Map(
    projectionOf(replayGraph(journalOf())).map((row) => [row.ticket, row]),
  );
  assert.deepEqual(folded(), rebuilt);
  assert.equal(rebuilt.get(id(1))?.phase, "Done");
});

test("a decision reports exactly the tickets whose complete state changed", () => {
  const released = journalStep(
    refinementInstance,
    actorInit(),
    createTicketCommand(plainDefinitionOf(1)),
    plainPolicy,
  );
  const dispatched = journalStep(
    refinementInstance,
    released,
    dispatchTicketCommand(id(1), aDispatchSource),
    plainPolicy,
  );
  assert.deepEqual(
    projectionChanges(
      released.view.post,
      dispatched.view.post,
      journaledEventOf(dispatched),
    ),
    [
      {
        ticket: id(1),
        revision: 1,
        phase: "Work",
        dependable: true,
        escalation: "NoEscalation",
      },
    ],
  );
  assert.deepEqual(
    projectionChanges(
      dispatched.view.post,
      dispatched.view.post,
      journaledEventOf(dispatched),
    ),
    [],
  );
  const completed = journalStep(
    refinementInstance,
    dispatched,
    reportTaskTerminalCommand(producedReport(workTaskIdentity(1, 1))),
    plainPolicy,
  );
  assert.deepEqual(
    projectionChanges(
      dispatched.view.post,
      completed.view.post,
      journaledEventOf(completed),
    ),
    [
      {
        ticket: id(1),
        revision: 1,
        phase: "Evaluation",
        dependable: true,
        escalation: "NoEscalation",
      },
    ],
  );
});

test("a release is a change although it leaves no phase", () => {
  const released = journalStep(
    refinementInstance,
    actorInit(),
    createTicketCommand(plainDefinitionOf(1)),
    plainPolicy,
  );
  assert.equal(released.journal.at(-1)?.event.type, "TicketCreated");
  assert.deepEqual(
    projectionChanges(genesis, released.view.post, journaledEventOf(released)),
    [
      {
        ticket: id(1),
        revision: 1,
        phase: "Pending",
        dependable: true,
        escalation: "NoEscalation",
      },
    ],
  );
});

function walledHistory(): readonly (readonly [
  TicketCommand,
  EvaluationFailurePolicy,
])[] {
  const steps: (readonly [TicketCommand, EvaluationFailurePolicy])[] = [];
  let graph: TicketGraph = genesis;
  const step = (event: TicketCommand, policy = plainPolicy) => {
    steps.push([event, policy]);
    graph = decidedOn(graph, event, policy);
  };
  step(createTicketCommand(plainDefinitionOf(1)));
  step(dispatchTicketCommand(id(1), aDispatchSource));
  for (const cycle of [0, 1]) {
    const work = owedTaskOf(graph);
    step(reportTaskTerminalCommand(producedReport(work)));
    const judge = owedTaskOf(graph);
    step(
      reportTaskTerminalCommand(judgedReport(judge, "EvaluatorFail")),
      alwaysPolicy(
        cycle === 1 ? "EscalateEvaluationFailure" : "ReworkEvaluationFailure",
      ),
    );
    if (cycle === 1) step(resumeTicketCommand(id(1)));
  }
  return steps;
}

function ticketFacts(ticket: Ticket) {
  const state = ticket.state;
  return {
    phase: typeof state === "string" ? state : state.type,
    escalation:
      typeof state !== "string" && state.type === "Escalated"
        ? state.value.type
        : "NoEscalation",
  };
}

test("every projected row is the graph the step it names left behind", () => {
  let graph: TicketGraph = genesis;
  const seen: string[] = [];
  for (const [event, policy] of walledHistory()) {
    graph = decidedOn(graph, event, policy);
    const row = projectionOf(graph).find((each) => each.ticket === id(1));
    assert.ok(row !== undefined);
    assert.deepEqual(ticketFacts(ticketAt(graph, id(1))), {
      phase: row.phase,
      escalation: row.escalation,
    });
    seen.push(`${row.phase}/${resumeOf(ticketAt(graph, id(1)).state)}`);
  }
  assert.ok(seen.includes("Escalated/ResumeRework"));
  assert.equal(seen.at(-1), "Work/NoResume");
});

test("a decision's evidence lands on the ticket it escalated and no other", () => {
  const graph = [
    [createTicketCommand(plainDefinitionOf(2)), plainPolicy] as const,
    ...walledHistory().slice(0, -1),
  ].reduce(
    (state, [event, policy]) => decidedOn(state, event, policy),
    genesis,
  );
  assert.equal(
    ticketFacts(ticketAt(graph, id(1))).escalation,
    "EvaluationFailureEscalated",
  );
  assert.deepEqual(
    projectionOf(graph, { ticket: id(1), evidence: "RefUnreadable" }),
    [
      {
        ticket: id(1),
        revision: 1,
        phase: "Escalated",
        dependable: true,
        escalation: "EvaluationFailureEscalated",
        escalationEvidence: "RefUnreadable",
      },
      {
        ticket: id(2),
        revision: 1,
        phase: phaseOf(ticketAt(graph, id(2)).state),
        dependable: true,
        escalation: "NoEscalation",
      },
    ],
  );
  const resumed = decidedOn(graph, resumeTicketCommand(id(1)));
  assert.throws(
    () => projectionOf(resumed, { ticket: id(1), evidence: "RefUnreadable" }),
    IntegrityContradiction,
  );
});
