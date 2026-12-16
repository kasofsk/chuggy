import type { Config } from "../../src/domain/config.ts";
import { liveTickets, ticketAt } from "../../src/domain/ticketGraph.ts";
import type {
  LastDecision,
  TicketDecision,
  TicketGraph,
} from "../../src/domain/generated/modelTypes.ts";
import { evolve } from "../../src/domain/evolve.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import {
  evolveLedgers,
  genesisLedgers,
  ledgerAt,
  type Ledgers,
} from "../../src/domain/ledger.ts";
import { phaseOf } from "../../src/domain/phase.ts";
import type { StepView } from "../../src/domain/invariants.ts";
import { replayStep, type Picks } from "../conformance/dispatch.ts";
import { bundleHolds, evaluateBundle } from "../conformance/evaluate.ts";
import { initialView } from "../domain/fixtures.ts";
import { drawnPicks, walkActionOf, walkActions, type Drawn } from "./draws.ts";
import { pickFrom, randomOf } from "./random.ts";

export const walkStepsMax = 40;

export type Decide = (
  config: Config,
  graph: TicketGraph,
  action: string,
  picks: Picks,
) => TicketDecision | undefined;

export const decideViaTable: Decide = (_config, graph, action, picks) =>
  replayStep(graph, action, picks);

export interface WalkStep {
  readonly action: string;
  readonly drawn: Drawn;
}

export interface StepFailure {
  readonly failed: readonly string[];
  readonly refused: readonly string[];
  readonly emissions: readonly string[];
  readonly broke: string | undefined;
}

export interface WalkFinding {
  readonly step: number;
  readonly action: string;
  readonly failure: StepFailure;
}

export interface WalkOutcome {
  readonly steps: readonly WalkStep[];
  readonly finding: WalkFinding | undefined;
}

export function walkInit(config: Config): TicketGraph {
  const refusals: string[] = [];
  if (config.nTasks < 1) refusals.push("a phase carries a real task set");
  if (config.nTickets < 1) {
    refusals.push("the release bound must admit at least one ticket");
  }
  if (config.maxStages < 1) {
    refusals.push("at least one authorable plan must exist");
  }
  if (refusals.length > 0) {
    throw new Error(`walk: no initial state: ${refusals.join("; ")}`);
  }
  return { tickets: new Map() };
}

export type CompletionCounts = Map<TicketId, number>;

export function creditCompletions(
  counts: CompletionCounts,
  subject: TicketId | undefined,
  last: LastDecision,
): readonly string[] {
  if (last === "NoDecision" || last.type !== "Decided") return [];
  if (last.value.event.type !== "TicketFinalizationSucceeded") return [];
  if (subject === undefined) {
    return ["a completion on a step with no drawn ticket to charge it to"];
  }
  counts.set(subject, (counts.get(subject) ?? 0) + 1);
  return [];
}

export function viewAfter(
  view: StepView,
  decision: TicketDecision | undefined,
): StepView {
  if (decision === undefined) return view;
  if (decision.type === "TicketRefused") {
    return {
      pre: view.post,
      preLedgers: view.postLedgers,
      last: { type: "Refused", value: decision.value },
      post: view.post,
      postLedgers: view.postLedgers,
    };
  }
  return {
    pre: view.post,
    preLedgers: view.postLedgers,
    last: { type: "Decided", value: decision.value },
    post: evolve(view.post, decision.value.event),
    postLedgers: evolveLedgers(
      view.post,
      view.postLedgers,
      decision.value.event,
    ),
  };
}

export function completionFindings(
  counts: CompletionCounts,
  graph: TicketGraph,
  ledgers: Ledgers,
): readonly string[] {
  return liveTickets(graph).flatMap((id) => {
    const emitted = counts.get(id) ?? 0;
    const state = ticketAt(graph, id).state;
    const stored = ledgerAt(ledgers, id).completions;
    return emitted === stored && (stored === 1) === (state === "Done")
      ? []
      : [
          `ticket ${String(id)}: ${String(emitted)} completion(s) counted, ${String(stored)} in the ledger, state ${phaseOf(state)}`,
        ];
  });
}

function brokenFailure(why: string): StepFailure {
  return { failed: [], refused: [], emissions: [], broke: why };
}

type StepOutcome =
  | { readonly kind: "refused"; readonly why: string }
  | { readonly kind: "threw"; readonly why: string }
  | {
      readonly kind: "stepped";
      readonly view: StepView;
      readonly failure: StepFailure | undefined;
    };

function walkStepOutcome(
  config: Config,
  before: StepView,
  counts: CompletionCounts,
  step: WalkStep,
  decide: Decide,
): StepOutcome {
  const graph = before.post;
  const ledgers = before.postLedgers;
  const acted = walkActionOf(step.action);
  if (!acted.enabledIn(config, graph, ledgers)) {
    return { kind: "refused", why: `${step.action} is not enabled here` };
  }
  if (!acted.permitsIn(config, graph, ledgers, step.drawn)) {
    return {
      kind: "refused",
      why: `${step.action} does not permit this draw here`,
    };
  }
  let view: StepView;
  try {
    view = viewAfter(
      before,
      decide(config, graph, step.action, drawnPicks(step.drawn)),
    );
  } catch (error: unknown) {
    const why = error instanceof Error ? error.message : String(error);
    return { kind: "threw", why };
  }
  const decided = view === before ? "NoDecision" : view.last;
  const emissions = [
    ...creditCompletions(counts, step.drawn.ticket, decided),
    ...completionFindings(counts, view.post, view.postLedgers),
  ];
  const verdict = evaluateBundle(config, view);
  const failure =
    bundleHolds(verdict) && emissions.length === 0
      ? undefined
      : {
          failed: verdict.failed,
          refused: verdict.refused,
          emissions,
          broke: undefined,
        };
  return { kind: "stepped", view, failure };
}

export function walkRun(
  config: Config,
  seed: number,
  stepsMax: number,
  decide: Decide = decideViaTable,
): WalkOutcome {
  const random = randomOf(seed);
  let view = initialView(walkInit(config), genesisLedgers);
  const opening = evaluateBundle(config, view);
  if (!bundleHolds(opening)) {
    const failure = {
      failed: opening.failed,
      refused: opening.refused,
      emissions: [],
      broke: undefined,
    };
    return { steps: [], finding: { step: 0, action: "init", failure } };
  }
  const counts: CompletionCounts = new Map();
  const steps: WalkStep[] = [];
  for (let index = 1; index <= stepsMax; index++) {
    const graph = view.post;
    const ledgers = view.postLedgers;
    const enabled = walkActions.filter((entry) =>
      entry.enabledIn(config, graph, ledgers),
    );
    if (enabled.length === 0) {
      const why =
        "no action is enabled, and the model proves the stutter covers every dead end";
      return {
        steps,
        finding: { step: index, action: "step", failure: brokenFailure(why) },
      };
    }
    const acted = pickFrom(random, enabled);
    const step: WalkStep = {
      action: acted.action,
      drawn: acted.drawIn(config, graph, ledgers, random),
    };
    steps.push(step);
    const outcome = walkStepOutcome(config, view, counts, step, decide);
    if (outcome.kind !== "stepped") {
      const why =
        outcome.kind === "refused"
          ? `the machine refused its own draw: ${outcome.why}`
          : `the decider threw: ${outcome.why}`;
      const finding = {
        step: index,
        action: step.action,
        failure: brokenFailure(why),
      };
      return { steps, finding };
    }
    if (outcome.failure !== undefined) {
      return {
        steps,
        finding: { step: index, action: step.action, failure: outcome.failure },
      };
    }
    view = outcome.view;
  }
  return { steps, finding: undefined };
}

export type ReplayOutcome =
  | { readonly kind: "invalid"; readonly at: number; readonly why: string }
  | { readonly kind: "clean" }
  | {
      readonly kind: "finding";
      readonly at: number;
      readonly finding: WalkFinding;
    };

export function walkReplay(
  config: Config,
  steps: readonly WalkStep[],
  decide: Decide = decideViaTable,
): ReplayOutcome {
  let view = initialView(walkInit(config), genesisLedgers);
  const counts: CompletionCounts = new Map();
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    if (step === undefined) {
      throw new Error(`walk: no step ${String(index)} to replay`);
    }
    const at = index + 1;
    const outcome = walkStepOutcome(config, view, counts, step, decide);
    if (outcome.kind === "refused") {
      return { kind: "invalid", at, why: outcome.why };
    }
    if (outcome.kind === "threw") {
      const finding = {
        step: at,
        action: step.action,
        failure: brokenFailure(`the decider threw: ${outcome.why}`),
      };
      return { kind: "finding", at, finding };
    }
    if (outcome.failure !== undefined) {
      const finding = {
        step: at,
        action: step.action,
        failure: outcome.failure,
      };
      return { kind: "finding", at, finding };
    }
    view = outcome.view;
  }
  return { kind: "clean" };
}

export interface RecordedStep {
  readonly step: WalkStep;
  readonly view: StepView;
}

export function walkRecord(
  config: Config,
  steps: readonly WalkStep[],
  decide: Decide = decideViaTable,
): readonly RecordedStep[] {
  let view = initialView(walkInit(config), genesisLedgers);
  const counts: CompletionCounts = new Map();
  const recorded: RecordedStep[] = [];
  for (const step of steps) {
    const outcome = walkStepOutcome(config, view, counts, step, decide);
    if (outcome.kind !== "stepped") {
      throw new Error(
        `walk: ${step.action} cannot be recorded here: ${outcome.why}`,
      );
    }
    recorded.push({ step, view: outcome.view });
    view = outcome.view;
  }
  return recorded;
}
