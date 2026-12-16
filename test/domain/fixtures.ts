import type { Config } from "../../src/domain/config.ts";
import {
  anAcceptedSource,
  defaultPlan,
  evaluatorTaskOf,
  releasedTicketOf,
} from "../../src/domain/config.ts";
import type {
  TicketGraph,
  EvaluationInput,
  EvaluationInstance,
  EvaluationVerdict,
  FailureKind,
  StageDefinition,
  SuccessfulTicketDecision,
  TaskIdentity,
  TaskObligation,
  TaskTerminalReport,
  Ticket,
  TicketDecision,
  TicketLedger,
  TicketState,
  ValidatedTaskResult,
} from "../../src/domain/generated/modelTypes.ts";
import {
  applyFailure,
  applyProduced,
  begin,
  currentTaskObligations,
} from "../../src/domain/evaluation.ts";
import { asTicketId, type TicketId } from "../../src/domain/ids.ts";
import type { StepView } from "../../src/domain/invariants.ts";
import { genesisLedgers, type Ledgers } from "../../src/domain/ledger.ts";
import {
  emptyLedger,
  evaluationSpawnTotal,
  initialWorkInput,
  ledgerInstances,
  producedResultRef,
  taskRefOf,
} from "../../src/domain/ticket.ts";
import { taskOwner, workTaskIdentity } from "../../src/domain/task.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";

function evaluatorOf(task: TaskIdentity): number {
  if (task.type !== "EvaluationTask")
    throw new Error("fixtures: an obligation is an evaluation task");
  return task.value.evaluator;
}

export function obligationFor(task: TaskIdentity): TaskObligation {
  if (task.type === "WorkTask")
    return {
      task,
      definition: releasedTicketOf(task.value.ticket, new Set(), [])
        .workConfiguration,
      contextRef: task.value.cycle,
    };
  return {
    task,
    definition: evaluatorTaskOf(task.value.evaluator),
    contextRef: workResultOf(task.value.ticket, task.value.workCycle),
  };
}

export function workResultOf(ticket: number, cycle: number): number {
  return producedResultRef(workTaskIdentity(ticket, cycle));
}

export function resultFor(task: TaskIdentity): ValidatedTaskResult {
  return {
    obligation: obligationFor(task),
    resultRef: producedResultRef(task),
  };
}

function inputFor(ticket: number, cycle: number): EvaluationInput {
  return {
    ticket,
    workResult: workResultOf(ticket, cycle),
    acceptedSourceRef: anAcceptedSource,
  };
}

function answer(
  instance: EvaluationInstance,
  obligation: TaskObligation,
  verdict: EvaluationVerdict,
): EvaluationInstance {
  return applyProduced(
    instance,
    obligation.task,
    { obligation, resultRef: evaluatorOf(obligation.task) },
    verdict,
  );
}

export function judgedInstance(
  ticket: number,
  cycle: number,
  stages: readonly StageDefinition[],
  verdictFor: (evaluator: number) => EvaluationVerdict = () => "EvaluatorPass",
): EvaluationInstance {
  let instance = begin(cycle, inputFor(ticket, cycle), { stages });
  for (let owed = currentTaskObligations(instance); owed.length > 0;) {
    const obligation = owed[0];
    if (obligation === undefined) break;
    instance = answer(
      instance,
      obligation,
      verdictFor(evaluatorOf(obligation.task)),
    );
    owed = currentTaskObligations(instance);
  }
  return instance;
}

export function runningInstance(
  ticket: number,
  cycle: number,
  stages: readonly StageDefinition[],
  answered: ReadonlySet<number>,
): EvaluationInstance {
  let instance = begin(cycle, inputFor(ticket, cycle), { stages });
  for (const obligation of currentTaskObligations(instance)) {
    if (answered.has(evaluatorOf(obligation.task)))
      instance = answer(instance, obligation, "EvaluatorPass");
  }
  return instance;
}

export function blockedInstance(
  ticket: number,
  cycle: number,
  stages: readonly StageDefinition[],
  stopped: ReadonlySet<number>,
): EvaluationInstance {
  let instance = begin(cycle, inputFor(ticket, cycle), { stages });
  for (let owed = currentTaskObligations(instance); owed.length > 0;) {
    const obligation = owed[0];
    if (obligation === undefined) break;
    const evaluator = evaluatorOf(obligation.task);
    instance = stopped.has(evaluator)
      ? applyFailure(
          instance,
          obligation.task,
          "ExecutionUnavailableFailure",
          evaluator,
        )
      : answer(instance, obligation, "EvaluatorPass");
    owed = currentTaskObligations(instance);
  }
  return instance;
}

export function rosterOf(stages: readonly StageDefinition[]): number {
  return stages[0]?.evaluators.length ?? 0;
}

export function acceptedOf(decision: TicketDecision): SuccessfulTicketDecision {
  if (decision.type === "TicketRefused")
    throw new Error(
      `refused ${decision.value.type} where a decision was expected`,
    );
  return decision.value;
}

export const id = (value: number): TicketId => asTicketId(value);

export function owedTaskOf(graph: TicketGraph): TaskIdentity {
  const ticket = ticketAt(graph, id(1));
  const state = ticket.state;
  if (typeof state === "string" || state.type !== "Evaluation")
    return workTaskIdentity(1, ticket.workCyclesStarted);
  const [obligation] = currentTaskObligations(state.value);
  if (obligation === undefined)
    throw new Error("fixtures: the ticket owes no task");
  return obligation.task;
}

export const depsOf = (...values: number[]): ReadonlySet<TicketId> =>
  new Set(values.map(id));

export const producedReport = (task: TaskIdentity): TaskTerminalReport => ({
  type: "WorkResultReport",
  value: {
    ticket: taskOwner(task),
    result: resultFor(task),
    acceptedSourceRef: anAcceptedSource,
  },
});

export const judgedReport = (
  task: TaskIdentity,
  verdict: EvaluationVerdict,
): TaskTerminalReport => ({
  type: "EvaluationResultReport",
  value: { ticket: taskOwner(task), result: resultFor(task), verdict },
});

export const carriedAt = (
  task: TaskIdentity,
  obligation: TaskObligation,
): TaskTerminalReport =>
  task.type === "WorkTask"
    ? {
        type: "WorkResultReport",
        value: {
          ticket: taskOwner(task),
          result: { obligation, resultRef: producedResultRef(task) },
          acceptedSourceRef: anAcceptedSource,
        },
      }
    : {
        type: "EvaluationResultReport",
        value: {
          ticket: taskOwner(task),
          result: { obligation, resultRef: producedResultRef(task) },
          verdict: "EvaluatorPass",
        },
      };

export const stoppedReport = (
  task: TaskIdentity,
  kind: FailureKind,
): TaskTerminalReport => ({
  type: "TerminalFailureReport",
  value: {
    ticket: taskOwner(task),
    failure: { task, evidence: taskRefOf(task) },
    kind,
  },
});

export const reportedAt = (
  task: TaskIdentity,
  verdict: "Pass" | "Fail",
): TaskTerminalReport => {
  if (task.type === "EvaluationTask")
    return judgedReport(
      task,
      verdict === "Pass" ? "EvaluatorPass" : "EvaluatorFail",
    );
  return verdict === "Pass"
    ? producedReport(task)
    : stoppedReport(task, "ProcessFailure");
};

export type TicketOverrides = Partial<Ticket> & {
  readonly dependencies?: ReadonlySet<number>;
  readonly stages?: readonly StageDefinition[];
};

function bornTicket(definition: Ticket["definition"]): Ticket {
  return { definition, revision: 1, workCyclesStarted: 0, state: "Pending" };
}

export function ticketOn(
  config: Config,
  overrides: TicketOverrides = {},
): Ticket {
  const { dependencies, stages, ...rest } = overrides;
  const born = bornTicket(
    releasedTicketOf(
      1,
      dependencies ?? new Set<number>(),
      stages ?? defaultPlan(config),
    ),
  );
  return { ...born, ...rest };
}

export function workState(
  ticket: Ticket,
  source: number = anAcceptedSource,
): TicketState {
  return {
    type: "Work",
    value: { input: initialWorkInput(ticket.definition), source },
  };
}

export function workEscalatedState(ticket: Ticket, evidence = 1): TicketState {
  return {
    type: "Escalated",
    value: {
      type: "WorkFailureEscalated",
      value: {
        resumeInput: initialWorkInput(ticket.definition),
        source: anAcceptedSource,
        evidence,
      },
    },
  };
}

export function finalizationState(
  instance: EvaluationInstance,
  generation = 1,
): TicketState {
  return {
    type: "Finalization",
    value: {
      workCycle: instance.workCycle,
      generation,
      input: instance.input.workResult,
      source: instance.input.acceptedSourceRef,
    },
  };
}

export function evaluationState(instance: EvaluationInstance): TicketState {
  return { type: "Evaluation", value: instance };
}

export function ledgerFor(
  ticket: Ticket,
  overrides: Partial<TicketLedger> = {},
): TicketLedger {
  const closedEvaluations =
    overrides.closedEvaluations ?? emptyLedger.closedEvaluations;
  const spawned =
    ticket.workCyclesStarted +
    evaluationSpawnTotal(
      ledgerInstances(ticket, { ...emptyLedger, closedEvaluations }),
    );
  return {
    closedEvaluations,
    spawned,
    completions: ticket.state === "Done" ? 1 : 0,
    ...overrides,
  };
}

export function graphOf(tickets: readonly Ticket[]): TicketGraph {
  const map = new Map<TicketId, Ticket>();
  tickets.forEach((ticket, index) => {
    const ticketId = id(index + 1);
    map.set(ticketId, {
      ...ticket,
      definition: { ...ticket.definition, id: ticketId },
    });
  });
  return { tickets: map };
}

export function ledgersOf(
  graph: TicketGraph,
  overrides: ReadonlyMap<number, Partial<TicketLedger>> = new Map(),
): Ledgers {
  return new Map(
    [...graph.tickets].map(([ticketId, ticket]) => [
      ticketId,
      ledgerFor(ticket, overrides.get(ticketId)),
    ]),
  );
}

export function initialView(
  post: TicketGraph,
  postLedgers: Ledgers = ledgersOf(post),
): StepView {
  return {
    pre: graphOf([]),
    preLedgers: genesisLedgers,
    last: "NoDecision",
    post,
    postLedgers,
  };
}

export interface World {
  readonly graph: TicketGraph;
  readonly ledgers: Ledgers;
}

export interface Fleet {
  readonly tickets: readonly Ticket[];
  readonly closed: readonly (readonly EvaluationInstance[])[];
}

export function worldOf(fleet: Fleet): World {
  const graph = graphOf(fleet.tickets);
  return {
    graph,
    ledgers: ledgersOf(
      graph,
      new Map(
        fleet.closed.map((closedEvaluations, at) => [
          at + 1,
          { closedEvaluations },
        ]),
      ),
    ),
  };
}

export function healthyFleet(config: Config): Fleet {
  const stages = defaultPlan(config);
  const done = judgedInstance(1, 1, stages);
  const finalizing = judgedInstance(3, 1, stages);
  const working = ticketOn(config, {
    dependencies: new Set([1]),
    workCyclesStarted: 1,
  });
  return {
    tickets: [
      ticketOn(config, { workCyclesStarted: 1, state: "Done" }),
      { ...working, state: workState(working) },
      ticketOn(config, {
        workCyclesStarted: 1,
        state: finalizationState(finalizing),
      }),
    ],
    closed: [[done], [], [finalizing]],
  };
}

export function fleetBut(
  fleet: Fleet,
  index: number,
  overrides: TicketOverrides,
  ledger: Partial<TicketLedger> = {},
): World {
  const { dependencies, stages, ...rest } = overrides;
  const tickets = fleet.tickets.map((ticket, at) =>
    at === index
      ? {
          ...ticket,
          ...rest,
          definition: {
            ...ticket.definition,
            ...(dependencies === undefined ? {} : { dependencies }),
            ...(stages === undefined ? {} : { evaluationPlan: { stages } }),
          },
        }
      : ticket,
  );
  const graph = graphOf(tickets);
  const kept = worldOf({ tickets, closed: fleet.closed }).ledgers;
  const target = id(index + 1);
  const ticket = graph.tickets.get(target);
  const base = kept.get(target);
  if (ticket === undefined || base === undefined)
    throw new Error("fixtures: fleetBut indexes outside the fleet");
  return {
    graph,
    ledgers: new Map([
      ...kept,
      [
        target,
        ledgerFor(ticket, {
          closedEvaluations: base.closedEvaluations,
          ...ledger,
        }),
      ],
    ]),
  };
}

export function accountsFor(ticket: Ticket, ledger: TicketLedger): boolean {
  return (
    ledger.spawned ===
    ticket.workCyclesStarted +
      evaluationSpawnTotal(ledgerInstances(ticket, ledger))
  );
}

export function accountsForAll(world: World): boolean {
  return [...world.graph.tickets].every(([ticketId, ticket]) => {
    const ledger = world.ledgers.get(ticketId);
    return ledger !== undefined && accountsFor(ticket, ledger);
  });
}
