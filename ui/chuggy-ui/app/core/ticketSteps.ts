import type { RunTimed } from "./runTotals.ts";
import {
  cycleLabel,
  cycleLastSet,
  executionIsApproval,
  stageEvaluatorsCurrent,
  stageLabel,
} from "./ticketLedger.ts";
import type {
  Cycle,
  EvaluatorRow,
  Ledger,
  RanStage,
  SetVerdict,
  StageRow,
  TaskSet,
} from "./ticketLedger.ts";
import {
  ticketLandingFragment,
  ticketLandingPullLabel,
} from "./ticketLandings.ts";
import type { TicketLanding } from "./ticketLandings.ts";
import { ticketPlanEvaluatorNumber } from "./ticketPlan.ts";
import type { TicketPlan, TicketPlanStage } from "./ticketPlan.ts";
import {
  ticketRunLandingMarked,
  ticketRunLive,
  ticketRunMarkOf,
  ticketRunsCycleOutcome,
  ticketRunVerdictLabel,
} from "./ticketRuns.ts";
import type { TicketRunMark } from "./ticketRuns.ts";
import { verdictTone } from "./tones.ts";
import type { Tone } from "./tones.ts";
import { copyOrDataText } from "./copy.ts";
import type { Copy, CopyText } from "./copy.ts";

export type TicketStepLine =
  | {
      readonly line: "Ran";
      readonly runs: readonly RunTimed[];
      readonly live: boolean;
    }
  | { readonly line: "Words"; readonly words: string };

export type TicketStepAddress =
  | { readonly to: "Run"; readonly task: number }
  | { readonly to: "Landing" }
  | undefined;

export interface TicketStepEvaluator {
  readonly name: string;
  readonly mark: TicketRunMark;
  readonly tone: Tone;
  readonly line: TicketStepLine | undefined;
  readonly address: TicketStepAddress;
}

export interface TicketStepBox {
  readonly name: string;
  readonly mark: TicketRunMark | undefined;
  readonly tone: Tone;
  readonly line: TicketStepLine;
  readonly address: TicketStepAddress;
  readonly evaluators: readonly TicketStepEvaluator[];
}

export type TicketStepPhase = "Work" | "Evaluation" | "Finalization";

export interface TicketStepColumn {
  readonly phase: TicketStepPhase;
  readonly edge: Tone | undefined;
  readonly boxes: readonly TicketStepBox[];
}

export interface TicketSteps {
  readonly cycle: number | undefined;
  readonly previous: string | undefined;
  readonly columns: readonly TicketStepColumn[];
}

export interface TicketStepsReads {
  readonly ledger: Ledger | undefined;
  readonly plan: TicketPlan;
  readonly landings: ReadonlyMap<number, readonly TicketLanding[]>;
  readonly settled: boolean;
  readonly nowMs: number;
}

const ticketStepsNotReached: Copy = { id: "ticket-finalization-not-reached" };
const ticketStepsNotStarted: Copy = { id: "ticket-steps-not-started" };

function ticketStepsWords(words: string): TicketStepLine {
  return { line: "Words", words };
}

function ticketStepsAhead(
  runs: string | undefined,
  stopped: boolean,
  text: CopyText,
): TicketStepLine {
  if (stopped) return ticketStepsWords(text(ticketStepsNotReached));
  return ticketStepsWords(runs ?? text(ticketStepsNotStarted));
}

function ticketStepsWaiting(
  name: string,
  runs: string | undefined,
  stopped: boolean,
  text: CopyText,
): TicketStepBox {
  return {
    name,
    mark: "Open",
    tone: "retired",
    line: ticketStepsAhead(runs, stopped, text),
    address: undefined,
    evaluators: [],
  };
}

interface TicketStepRan {
  readonly name: string;
  readonly mark: TicketRunMark;
  readonly tone: Tone;
  readonly line: TicketStepLine;
  readonly address: TicketStepAddress;
}

function ticketStepsSideBySide(count: number): Copy {
  return {
    id: "configuration-steps-side-by-side",
    args: { count: String(count) },
  };
}

function ticketStepsRan(
  name: string,
  set: TaskSet,
  text: CopyText,
): TicketStepRan {
  const last = [...set.executions]
    .sort((left, right) => left.task - right.task)
    .at(-1);
  const marked = {
    name,
    mark: ticketRunMarkOf(set.verdict),
    tone: verdictTone(set.verdict),
  };
  const carried = last?.carriedFrom;
  if (last !== undefined && set.executions.every(executionIsApproval))
    return {
      ...marked,
      line: ticketStepsWords(text(ticketRunVerdictLabel(set.verdict, true))),
      address: { to: "Run", task: last.task },
    };
  if (carried !== undefined)
    return {
      ...marked,
      line: ticketStepsWords(
        text({
          id: "ticket-run-reused-from",
          args: { cycle: String(carried.workCycle) },
        }),
      ),
      address: { to: "Run", task: carried.task },
    };
  return {
    ...marked,
    line: {
      line: "Ran",
      runs: set.executions,
      live: ticketRunLive(set.verdict),
    },
    address: last === undefined ? undefined : { to: "Run", task: last.task },
  };
}

function ticketStepsEvaluator(
  evaluator: TicketPlanStage["evaluators"][number],
  ran: EvaluatorRow | undefined,
  stopped: boolean,
  text: CopyText,
): TicketStepEvaluator {
  if (ran === undefined)
    return {
      name: evaluator.name,
      mark: "Open",
      tone: "retired",
      line: stopped ? ticketStepsWords(text(ticketStepsNotReached)) : undefined,
      address: undefined,
    };
  return ticketStepsRan(evaluator.name, ran.set, text);
}

function ticketStepsStageRan(
  stage: TicketPlanStage,
  row: RanStage,
  stopped: boolean,
  text: CopyText,
): TicketStepBox {
  const current = stageEvaluatorsCurrent(row);
  const keys = [
    ...stage.evaluators,
    ...current
      .filter((ran) => !stage.evaluators.some((each) => each.key === ran.key))
      .map((ran) => ({
        key: ran.key,
        name: text(ticketPlanEvaluatorNumber(ran.key)),
        runs: undefined,
      })),
  ];
  const one = keys.length <= 1 ? current[0] : undefined;
  if (one !== undefined)
    return { ...ticketStepsRan(stage.name, one.set, text), evaluators: [] };
  return {
    name: stage.name,
    mark: ticketRunMarkOf(row.verdict),
    tone: verdictTone(row.verdict),
    line: ticketStepsWords(text(ticketStepsSideBySide(keys.length))),
    address: undefined,
    evaluators: keys.map((evaluator) =>
      ticketStepsEvaluator(
        evaluator,
        current.find((ran) => ran.key === evaluator.key),
        stopped,
        text,
      ),
    ),
  };
}

function ticketStepsStageAhead(
  stage: TicketPlanStage,
  stopped: boolean,
  text: CopyText,
): TicketStepBox {
  const only = stage.evaluators.length === 1 ? stage.evaluators[0] : undefined;
  if (stage.evaluators.length <= 1)
    return ticketStepsWaiting(stage.name, only?.runs, stopped, text);
  return {
    ...ticketStepsWaiting(stage.name, undefined, false, text),
    line: ticketStepsWords(
      text(
        stopped
          ? ticketStepsNotReached
          : ticketStepsSideBySide(stage.evaluators.length),
      ),
    ),
    evaluators: stage.evaluators.map((evaluator) =>
      ticketStepsEvaluator(evaluator, undefined, false, text),
    ),
  };
}

function ticketStepsStage(
  stage: TicketPlanStage,
  row: StageRow | undefined,
  stopped: boolean,
  text: CopyText,
): TicketStepBox {
  switch (row?.kind) {
    case "Ran":
      return ticketStepsStageRan(stage, row, stopped, text);
    case "Skipped":
      return ticketStepsStageAhead(stage, true, text);
    case "Missing":
      return {
        ...ticketStepsWaiting(stage.name, undefined, false, text),
        line: ticketStepsWords(text({ id: "ticket-steps-not-on-page" })),
      };
    case "Queued":
    case undefined:
      return ticketStepsStageAhead(stage, stopped, text);
  }
}

function ticketStepsStages(
  plan: TicketPlan,
  cycle: Cycle | undefined,
  text: CopyText,
): readonly TicketPlanStage[] {
  const beyond = (cycle?.stages ?? [])
    .filter((row) => row.stage > plan.stages.length)
    .map((row) => ({
      stage: row.stage,
      name: copyOrDataText(text, stageLabel(row.stage, plan.names)),
      evaluators: [],
    }));
  return [...plan.stages, ...beyond];
}

function ticketStepsFinalizationWords(
  landing: TicketLanding,
  nowMs: number,
  text: CopyText,
): string {
  switch (landing.state) {
    case "Failed":
      return landing.failure ?? landing.word;
    case "Landed":
    case "Proposed":
      return landing.link === undefined
        ? landing.word
        : ticketLandingPullLabel(landing.link, text);
    case "Held":
    case "AwaitingMerge":
    case "Unavailable":
      return copyOrDataText(
        text,
        ticketLandingFragment(landing, nowMs).text ?? landing.word,
      );
    case "Running":
    case "Invalidated":
      return landing.word;
  }
}

function ticketStepsLanding(
  plan: TicketPlan,
  landing: TicketLanding | undefined,
  stopped: boolean,
  nowMs: number,
  text: CopyText,
): TicketStepBox {
  const name = text({ id: "ticket-steps-phase-finalization" });
  if (!plan.lands)
    return {
      name,
      mark: undefined,
      tone: "retired",
      line: ticketStepsWords(text({ id: "ticket-value-none" })),
      address: undefined,
      evaluators: [],
    };
  if (landing === undefined)
    return ticketStepsWaiting(
      name,
      plan.landing === undefined ? undefined : text(plan.landing),
      stopped,
      text,
    );
  return {
    name,
    ...ticketRunLandingMarked(landing),
    line: ticketStepsWords(ticketStepsFinalizationWords(landing, nowMs, text)),
    address: { to: "Landing" },
    evaluators: [],
  };
}

function ticketStepsFailed(verdict: SetVerdict): boolean {
  return (
    verdict === "Failed" || verdict === "Blocked" || verdict === "Cancelled"
  );
}

function ticketStepsStopped(
  cycle: Cycle | undefined,
  settled: boolean,
): boolean {
  if (cycle === undefined) return false;
  const last = cycleLastSet(cycle);
  return settled || (last !== undefined && ticketStepsFailed(last.verdict));
}

function ticketStepsEdges(
  cycle: Cycle | undefined,
  landing: TicketLanding | undefined,
): Readonly<Record<TicketStepPhase, Tone | undefined>> {
  const ran = (cycle?.stages ?? []).filter(
    (row): row is RanStage => row.kind === "Ran",
  );
  const work = cycle?.work;
  return {
    Work:
      work === undefined
        ? undefined
        : ticketStepsFailed(work.verdict)
          ? "parked"
          : "live",
    Evaluation:
      ran.length === 0
        ? undefined
        : ran.some((row) => ticketStepsFailed(row.verdict))
          ? "parked"
          : "evaluation",
    Finalization:
      landing === undefined
        ? undefined
        : ticketRunLandingMarked(landing).tone === "finalization"
          ? "finalization"
          : "parked",
  };
}

function ticketStepsPrevious(
  reads: TicketStepsReads,
  text: CopyText,
): string | undefined {
  const previous = reads.ledger?.cycles.at(-2);
  if (previous === undefined) return undefined;
  const outcome = ticketRunsCycleOutcome(
    previous,
    reads.plan.names,
    reads.landings.get(previous.ordinal)?.at(-1),
    text,
  );
  return `${text(cycleLabel(previous.ordinal))} ${outcome.charAt(0).toLowerCase()}${outcome.slice(1)}`;
}

export function ticketStepsOf(
  reads: TicketStepsReads,
  text: CopyText,
): TicketSteps {
  const { plan } = reads;
  const cycle = reads.ledger?.cycles.at(-1);
  const landing =
    cycle === undefined ? undefined : reads.landings.get(cycle.ordinal)?.at(-1);
  const stopped = ticketStepsStopped(cycle, reads.settled);
  const edges = ticketStepsEdges(cycle, landing);
  const name = text({ id: "ticket-steps-phase-work" });
  const work =
    cycle?.work === undefined
      ? ticketStepsWaiting(name, plan.work, stopped, text)
      : { ...ticketStepsRan(name, cycle.work, text), evaluators: [] };
  return {
    cycle: cycle?.ordinal,
    previous: ticketStepsPrevious(reads, text),
    columns: [
      { phase: "Work", edge: edges.Work, boxes: [work] },
      {
        phase: "Evaluation",
        edge: edges.Evaluation,
        boxes: ticketStepsStages(plan, cycle, text).map((stage) =>
          ticketStepsStage(
            stage,
            cycle?.stages.find((row) => row.stage === stage.stage),
            stopped,
            text,
          ),
        ),
      },
      {
        phase: "Finalization",
        edge: edges.Finalization,
        boxes: [ticketStepsLanding(plan, landing, stopped, reads.nowMs, text)],
      },
    ],
  };
}
