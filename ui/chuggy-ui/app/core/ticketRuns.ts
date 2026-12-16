import type {
  ExecutionResponse,
  ExecutionSummary,
} from "../../../../src/contract/responses.ts";
import { copyOrDataText } from "./copy.ts";
import type { Copy, CopyText } from "./copy.ts";
import { durationFigure, tokenCountText } from "./figures.ts";
import type { Figure } from "./figures.ts";
import { digestShortened } from "./labels.ts";
import type { Label } from "./labels.ts";
import { runTimeOf } from "./runTotals.ts";
import type { RunSpend } from "./runTotals.ts";
import { ticketLandingSummary } from "./ticketLandings.ts";
import type { TicketLanding, TicketLandingsJoined } from "./ticketLandings.ts";
import {
  cycleLastSet,
  executionIsApproval,
  setVerdict,
  setVerdictLabel,
  stageLabel,
} from "./ticketLedger.ts";
import type {
  Cycle,
  CycleStanding,
  EvaluatorRow,
  Ledger,
  SetVerdict,
  StageNames,
  StageRow,
} from "./ticketLedger.ts";
import type { Tone } from "./tones.ts";

export interface TicketRunStep {
  readonly kind: "Run";
  readonly task: number;
  readonly name: string;
  readonly cycle: number;
  readonly verdict: SetVerdict;
  readonly execution: ExecutionSummary;
  readonly superseded: boolean;
  readonly approval: boolean;
}

export interface TicketRunGap {
  readonly kind: "Gap";
  readonly name: string;
  readonly words: string;
}

export interface TicketRunLanding {
  readonly kind: "Landing";
  readonly name: string;
  readonly landing: TicketLanding | undefined;
  readonly lands: boolean;
}

export type TicketRunsRow = TicketRunStep | TicketRunGap | TicketRunLanding;

export interface TicketRunsCycle {
  readonly ordinal: number;
  readonly standing: CycleStanding;
  readonly outcome: string;
  readonly executions: readonly ExecutionSummary[];
  readonly spend: RunSpend;
  readonly rows: readonly TicketRunsRow[];
}

export interface TicketRunsPlan {
  readonly names: StageNames;
  readonly lands: boolean;
}

function ticketRunsStep(
  execution: ExecutionSummary,
  name: string,
  superseded: boolean,
): TicketRunStep {
  return {
    kind: "Run",
    task: execution.task,
    name,
    cycle:
      execution.identity.type === "WorkTask"
        ? execution.identity.value.cycle
        : execution.identity.value.workCycle,
    verdict: setVerdict([execution]),
    execution,
    superseded,
    approval: executionIsApproval(execution),
  };
}

export function ticketRunVerdictLabel(
  verdict: SetVerdict,
  approval: boolean,
): Copy {
  if (!approval) return setVerdictLabel(verdict);
  switch (verdict) {
    case "Passed":
      return { id: "ticket-verdict-approved" };
    case "Failed":
      return { id: "ticket-verdict-rejected" };
    case "Awaiting":
    case "Starting":
    case "Running":
    case "Cancelled":
    case "Blocked":
      return setVerdictLabel(verdict);
  }
}

function ticketRunsEvaluatorSteps(
  name: string,
  evaluators: readonly EvaluatorRow[],
): readonly TicketRunStep[] {
  const many =
    evaluators.filter((row) => row.standing === "Current").length > 1;
  return evaluators.flatMap((row) =>
    row.set.executions.map((execution) =>
      ticketRunsStep(
        execution,
        many ? `${name} · ${String(row.key)}` : name,
        row.standing === "Superseded",
      ),
    ),
  );
}

function ticketRunsStageRows(
  row: StageRow,
  names: StageNames,
  text: CopyText,
): readonly TicketRunsRow[] {
  const name = copyOrDataText(text, stageLabel(row.stage, names));
  switch (row.kind) {
    case "Ran":
      return ticketRunsEvaluatorSteps(name, row.evaluators);
    case "Skipped":
    case "Queued":
      return [
        {
          kind: "Gap",
          name,
          words: text({ id: "ticket-finalization-not-reached" }),
        },
      ];
    case "Missing":
      return [
        { kind: "Gap", name, words: text({ id: "ticket-steps-not-on-page" }) },
      ];
  }
}

function ticketRunsCycleStep(
  cycle: Cycle,
  names: StageNames,
  text: CopyText,
): string {
  const last = cycleLastSet(cycle);
  return last?.stage === undefined
    ? text({ id: "ticket-situation-step-work" })
    : copyOrDataText(text, stageLabel(last.stage, names));
}

export function ticketRunsCycleOutcome(
  cycle: Cycle,
  names: StageNames,
  landing: TicketLanding | undefined,
  text: CopyText,
): string {
  const last = cycleLastSet(cycle);
  if (last === undefined) return text({ id: "ticket-runs-work-not-on-page" });
  const args = { step: ticketRunsCycleStep(cycle, names, text) };
  switch (last.verdict) {
    case "Starting":
      return text({ id: "ticket-runs-starting", args });
    case "Running":
      return text({ id: "ticket-runs-running", args });
    case "Awaiting":
      return text({ id: "ticket-runs-awaiting", args });
    case "Failed":
      return cycle.standing === "Superseded" && last.stage !== undefined
        ? text({ id: "ticket-runs-sent-back", args })
        : text({ id: "ticket-runs-failed-at", args });
    case "Blocked":
      return text({ id: "ticket-runs-blocked-at", args });
    case "Cancelled":
      return text({ id: "ticket-verdict-cancelled" });
    case "Passed":
      return landing === undefined
        ? text({ id: "ticket-verdict-passed" })
        : ticketLandingSummary(landing);
  }
}

function ticketRunsCycleOf(
  cycle: Cycle,
  plan: TicketRunsPlan,
  landings: TicketLandingsJoined,
  text: CopyText,
): TicketRunsCycle {
  const landing = landings.byCycle.get(cycle.ordinal)?.at(-1);
  const work = (cycle.work?.executions ?? []).map((execution) =>
    ticketRunsStep(execution, text({ id: "ticket-steps-phase-work" }), false),
  );
  const stages = cycle.stages.flatMap((row) =>
    ticketRunsStageRows(row, plan.names, text),
  );
  const landed: readonly TicketRunsRow[] =
    landing !== undefined || cycle.standing === "Current"
      ? [
          {
            kind: "Landing",
            name: text({ id: "ticket-steps-phase-finalization" }),
            landing,
            lands: plan.lands,
          },
        ]
      : [];
  const runs = [...work, ...stages].filter(
    (row): row is TicketRunStep => row.kind === "Run",
  );
  return {
    ordinal: cycle.ordinal,
    standing: cycle.standing,
    outcome: ticketRunsCycleOutcome(cycle, plan.names, landing, text),
    executions: runs.map((row) => row.execution),
    spend: cycle.spend,
    rows: [...work, ...stages, ...landed],
  };
}

export function ticketRunsOf(
  ledger: Ledger,
  landings: TicketLandingsJoined,
  plan: TicketRunsPlan,
  text: CopyText,
): readonly TicketRunsCycle[] {
  return [...ledger.cycles]
    .reverse()
    .map((cycle) => ticketRunsCycleOf(cycle, plan, landings, text));
}

export function ticketRunsFind(
  cycles: readonly TicketRunsCycle[],
  task: number,
): TicketRunStep | undefined {
  for (const cycle of cycles)
    for (const row of cycle.rows)
      if (row.kind === "Run" && row.task === task) return row;
  return undefined;
}

export function ticketRunTaskOf(segment: string): number | undefined {
  return /^[0-9]+$/u.test(segment) && Number.isSafeInteger(Number(segment))
    ? Number(segment)
    : undefined;
}

export function ticketRunLive(verdict: SetVerdict): boolean {
  return verdict === "Starting" || verdict === "Running";
}

export const ticketRunViews = [
  "Summary",
  "Transcript",
  "Details",
  "Output",
  "Context",
] as const;

export type TicketRunView = (typeof ticketRunViews)[number];

export interface TicketRunQuery {
  readonly view?: TicketRunView;
  readonly step?: string;
}

export function ticketRunQueryOf(
  search: Readonly<Record<string, unknown>>,
): TicketRunQuery {
  const asked = search["view"];
  const step = search["step"];
  const view = ticketRunViews.find(
    (each) =>
      typeof asked === "string" && each.toLowerCase() === asked.toLowerCase(),
  );
  return {
    ...(view === undefined ? {} : { view }),
    ...(typeof step === "string" && step.length > 0 ? { step } : {}),
  };
}

export interface TicketRunOffers {
  readonly approval: boolean;
  readonly commands: boolean;
  readonly agent: boolean;
  readonly carried: boolean;
}

export function ticketRunViewsOffered(
  offers: TicketRunOffers,
): readonly TicketRunView[] {
  if (offers.approval) return ["Summary"];
  return ticketRunViews.filter((view) => {
    switch (view) {
      case "Summary":
      case "Details":
        return true;
      case "Transcript":
        return !offers.carried;
      case "Output":
        return offers.commands;
      case "Context":
        return offers.agent && !offers.carried;
    }
  });
}

export function ticketRunViewShown(
  asked: TicketRunView | undefined,
  offered: readonly TicketRunView[],
  live: boolean,
): TicketRunView {
  if (asked !== undefined && offered.includes(asked)) return asked;
  return live && offered.includes("Transcript") ? "Transcript" : "Summary";
}

const ticketRunImageHexHead = 8;
const ticketRunImageHexTail = 6;

export function ticketRunImageLabel(image: string): Label {
  const at = image.lastIndexOf(":");
  const hex = image.slice(at + 1);
  const cut =
    image.includes("@") &&
    at !== -1 &&
    hex.length > ticketRunImageHexHead + ticketRunImageHexTail
      ? `${image.slice(0, at + 1)}${hex.slice(0, ticketRunImageHexHead)}…${hex.slice(-ticketRunImageHexTail)}`
      : image;
  return { text: cut, title: image };
}

const ticketRunCpuMillis = 1_000;

type TicketRunTotals = NonNullable<ExecutionSummary["runTotals"]>;

export interface TicketRunDetails {
  readonly runner: string | undefined;
  readonly image: Label | undefined;
  readonly worker: string | undefined;
  readonly cpus: string | undefined;
  readonly waited: Figure | undefined;
  readonly attempts: number;
  readonly model: string | undefined;
  readonly credential: string | undefined;
  readonly turns: number | undefined;
  readonly apiTime: Figure | undefined;
  readonly tokens: string | undefined;
  readonly execution: Label;
}

function ticketRunTokens(totals: TicketRunTotals, text: CopyText): string {
  return text({
    id: "ticket-run-tokens",
    args: {
      input: tokenCountText(totals.tokensInput),
      output: tokenCountText(totals.tokensOutput),
      write: tokenCountText(totals.tokensCacheCreation),
      read: tokenCountText(totals.tokensCacheRead),
    },
  });
}

const ticketRunModeWords: Readonly<
  Record<NonNullable<ExecutionResponse["requirement"]>["mode"], Copy>
> = {
  Container: { id: "ticket-run-mode-container" },
  Capability: { id: "ticket-run-mode-capability" },
};

function ticketRunCredential(execution: ExecutionResponse): string | undefined {
  const named = new Set<string>();
  for (const attempt of execution.attempts) {
    const credential = attempt.run?.totals?.credential;
    if (credential !== undefined) named.add(credential);
  }
  return named.size === 0 ? undefined : [...named].join(", ");
}

function ticketRunWaited(execution: ExecutionResponse, nowMs: number): Figure {
  return durationFigure(runTimeOf([execution], nowMs).waitedMs);
}

export function ticketRunDetailsOf(
  execution: ExecutionResponse,
  nowMs: number,
  text: CopyText,
): TicketRunDetails {
  const requirement = execution.requirement;
  const totals = execution.runTotals;
  const cpuMillis = execution.resources?.cpuMillis;
  const models = totals?.models.map((usage) => usage.model) ?? [];
  return {
    runner:
      requirement === undefined
        ? undefined
        : [
            requirement.operatingSystem,
            requirement.architecture,
            text(ticketRunModeWords[requirement.mode]),
          ].join(" · "),
    image:
      requirement?.mode === "Container"
        ? ticketRunImageLabel(requirement.image)
        : undefined,
    worker:
      execution.worker === undefined
        ? undefined
        : `${execution.worker.name} ${execution.worker.version}`,
    cpus:
      cpuMillis === undefined
        ? undefined
        : String(cpuMillis / ticketRunCpuMillis),
    waited:
      execution.carriedFrom === undefined
        ? ticketRunWaited(execution, nowMs)
        : undefined,
    attempts: execution.attempts.length,
    model: models.length === 0 ? undefined : models.join(", "),
    credential: ticketRunCredential(execution),
    turns: totals?.turns,
    apiTime:
      totals === undefined ? undefined : durationFigure(totals.durationApiMs),
    tokens: totals === undefined ? undefined : ticketRunTokens(totals, text),
    execution: {
      text: digestShortened(execution.execution),
      title: execution.execution,
    },
  };
}

export type TicketRunMark =
  "Check" | "Cross" | "Spin" | "Alert" | "Slash" | "Open" | "Merge";

export function ticketRunMarkOf(verdict: SetVerdict): TicketRunMark {
  switch (verdict) {
    case "Passed":
      return "Check";
    case "Failed":
      return "Cross";
    case "Starting":
    case "Running":
      return "Spin";
    case "Awaiting":
    case "Blocked":
      return "Alert";
    case "Cancelled":
      return "Slash";
  }
}

export interface TicketRunMarked {
  readonly mark: TicketRunMark;
  readonly tone: Tone;
}

export function ticketRunLandingMarked(
  landing: TicketLanding,
): TicketRunMarked {
  switch (landing.state) {
    case "Failed":
      return { mark: "Cross", tone: "fail" };
    case "Unavailable":
      return { mark: "Alert", tone: "parked" };
    case "Invalidated":
      return { mark: "Slash", tone: "retired" };
    case "Running":
    case "Held":
    case "AwaitingMerge":
    case "Proposed":
    case "Landed":
      return { mark: "Merge", tone: "finalization" };
  }
}

export function ticketRunsRowName(row: TicketRunsRow): string {
  return row.name;
}

export function ticketRunsLandingCycle(
  cycles: readonly TicketRunsCycle[],
): number | undefined {
  const landed = cycles.find((cycle) =>
    cycle.rows.some(
      (row) => row.kind === "Landing" && row.landing !== undefined,
    ),
  );
  return (
    landed ??
    cycles.find((cycle) => cycle.rows.some((row) => row.kind === "Landing"))
  )?.ordinal;
}
