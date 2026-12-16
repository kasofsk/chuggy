import type { Config } from "../domain/config.ts";
import type {
  TicketCommand,
  TicketDecision,
  TicketEvent,
  TicketGraph,
} from "../domain/generated/modelTypes.ts";
import {
  commandTaken,
  decide,
  type EvaluationFailurePolicy,
} from "../domain/deciders.ts";
import type { StepView } from "../domain/invariants.ts";
import { genesisLedgers, type Ledgers } from "../domain/ledger.ts";
import { genesis, replayJournal, replayStep, type Entry } from "./journal.ts";

export interface ActorState {
  readonly view: StepView;
  readonly journal: readonly Entry[];
  readonly applied: number;
  readonly worldEffects: ReadonlySet<number>;
  readonly orphans: readonly TicketEvent[];
}

export function memoryGraph(state: ActorState): TicketGraph {
  return state.view.post;
}

export function memoryLedgers(state: ActorState): Ledgers {
  return state.view.postLedgers;
}

export function actorInit(): ActorState {
  return {
    view: {
      pre: genesis,
      preLedgers: genesisLedgers,
      last: "NoDecision",
      post: genesis,
      postLedgers: genesisLedgers,
    },
    journal: [],
    applied: 0,
    worldEffects: new Set(),
    orphans: [],
  };
}

function decideValid(
  config: Config,
  state: ActorState,
  command: TicketCommand,
  failurePolicy: EvaluationFailurePolicy,
  step: string,
): TicketDecision {
  if (!commandTaken(config, command)) {
    throw new Error(
      `${step}: ${command.type} is not a well-formed command; the machine does not take it`,
    );
  }
  return decide(memoryGraph(state), command, failurePolicy);
}

export function journalStep(
  config: Config,
  state: ActorState,
  command: TicketCommand,
  failurePolicy: EvaluationFailurePolicy,
): ActorState {
  const graph = memoryGraph(state);
  const ledgers = memoryLedgers(state);
  const decision = decideValid(
    config,
    state,
    command,
    failurePolicy,
    "journalStep",
  );
  if (decision.type === "TicketRefused") {
    return {
      ...state,
      view: {
        pre: graph,
        preLedgers: ledgers,
        last: { type: "Refused", value: decision.value },
        post: graph,
        postLedgers: ledgers,
      },
    };
  }
  const entry: Entry = {
    seq: state.journal.length + 1,
    event: decision.value.event,
  };
  const after = replayStep({ graph, ledgers }, decision.value.event);
  return {
    view: {
      pre: graph,
      preLedgers: ledgers,
      last: { type: "Decided", value: decision.value },
      post: after.graph,
      postLedgers: after.ledgers,
    },
    journal: [...state.journal, entry],
    applied: state.applied,
    worldEffects: state.worldEffects,
    orphans: state.orphans,
  };
}

export function emitNext(state: ActorState): ActorState {
  if (state.applied >= state.journal.length) {
    throw new Error(
      "emitNext: every journaled decision is already emitted; the cursor has nothing to advance onto",
    );
  }
  const seq = state.applied + 1;
  return {
    ...state,
    applied: seq,
    worldEffects: new Set([...state.worldEffects, seq]),
  };
}

export function crashRecoverTo(state: ActorState, cursor: number): ActorState {
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > state.applied) {
    throw new Error(
      `crashRecoverTo: ${String(cursor)} is not a checkpoint this run could have written`,
    );
  }
  const replayed = replayJournal(state.journal);
  return {
    ...state,
    view: {
      ...state.view,
      post: replayed.graph,
      postLedgers: replayed.ledgers,
    },
    applied: cursor,
  };
}

export function effectCrash(
  config: Config,
  state: ActorState,
  command: TicketCommand,
  failurePolicy: EvaluationFailurePolicy,
): ActorState {
  const decision = decideValid(
    config,
    state,
    command,
    failurePolicy,
    "effectCrash",
  );
  if (decision.type === "TicketRefused") {
    throw new Error(
      `effectCrash: ${command.type} is refused at this state; a refusal owes the world nothing to emit`,
    );
  }
  const replayed = replayJournal(state.journal);
  return {
    ...state,
    view: {
      ...state.view,
      post: replayed.graph,
      postLedgers: replayed.ledgers,
    },
    orphans: [...state.orphans, decision.value.event],
  };
}
