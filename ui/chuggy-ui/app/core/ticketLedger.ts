import type {
  ExecutionSummary,
  ExecutionsResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type { ExecutionTaskKind } from "../../../../src/contract/rosters.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { identityCycle, runSpendOf } from "./runTotals.ts";
import type { RunSpend } from "./runTotals.ts";

export type TicketProgram = NonNullable<TicketResponse["program"]>;

export type SetVerdict =
  | "Passed"
  | "Failed"
  | "Starting"
  | "Running"
  | "Awaiting"
  | "Cancelled"
  | "Blocked";

export type CycleStanding = "Current" | "Superseded";

export type CycleArtifact = "Produced" | "None" | "Unknown";

export interface TaskSet {
  readonly executions: readonly ExecutionSummary[];
  readonly expected: number;
  readonly verdict: SetVerdict;
}

export interface EvaluatorRow {
  readonly key: number;
  readonly generation: number;
  readonly set: TaskSet;
  readonly standing: CycleStanding;
}

export interface RanStage {
  readonly kind: "Ran";
  readonly stage: number;
  readonly evaluators: readonly EvaluatorRow[];
  readonly expected: number;
  readonly verdict: SetVerdict;
}

export type StageRow =
  | RanStage
  | { readonly kind: "Skipped"; readonly stage: number; readonly after: number }
  | { readonly kind: "Queued"; readonly stage: number; readonly after: number }
  | { readonly kind: "Missing"; readonly stage: number };

export interface Cycle {
  readonly ordinal: number;
  readonly work: TaskSet | undefined;
  readonly artifact: CycleArtifact;
  readonly stages: readonly StageRow[];
  readonly standing: CycleStanding;
  readonly spend: RunSpend;
  readonly complete: boolean;
}

export interface Ledger {
  readonly cycles: readonly Cycle[];
  readonly truncated: boolean;
  readonly spend: RunSpend;
  readonly complete: boolean;
}

export interface ClosedSet {
  readonly taskKind: ExecutionTaskKind;
  readonly stage: number | undefined;
  readonly verdict: SetVerdict;
}

function pageTruncated(page: ExecutionsResponse): boolean {
  return page.nextCursor !== undefined;
}

function taskSetOf(
  executions: readonly ExecutionSummary[],
  expected: number,
): TaskSet {
  return {
    executions,
    expected,
    verdict: setVerdict(executions),
  };
}

export type SetVerdictRow = Pick<
  ExecutionSummary,
  "status" | "outcome" | "identity" | "carrier" | "runStartedAt"
>;

function executionStopped(row: SetVerdictRow): boolean {
  return (
    row.outcome === "Blocked" ||
    (row.outcome === "ProcessFailed" && row.identity.type === "EvaluationTask")
  );
}

export function executionIsApproval(
  row: Pick<ExecutionSummary, "requirement" | "identity">,
): boolean {
  return (
    row.identity.type === "EvaluationTask" && row.requirement === undefined
  );
}

export function executionStarting(row: SetVerdictRow): boolean {
  if (row.status === "Queued" || row.status === "Admitted") return true;
  return (
    (row.status === "Launching" || row.status === "Running") &&
    row.carrier === "Agent" &&
    row.runStartedAt === undefined
  );
}

export function setVerdict(executions: readonly SetVerdictRow[]): SetVerdict {
  const open = executions.filter(
    (row) => row.status !== "Terminal" && row.status !== "Cancelled",
  );
  if (open.length > 0) {
    if (open.every((row) => row.status === "Awaiting")) return "Awaiting";
    return executions.every(executionStarting) ? "Starting" : "Running";
  }
  if (executions.every((row) => row.status === "Cancelled")) return "Cancelled";
  if (executions.some(executionStopped)) return "Blocked";
  return executions.every((row) => row.outcome === "Passed")
    ? "Passed"
    : "Failed";
}

interface CycleBucket {
  work: ExecutionSummary[] | undefined;
  evaluations: ExecutionSummary[];
}

function cycleBucket(
  cycles: Map<number, CycleBucket>,
  cycle: number,
): CycleBucket {
  const held = cycles.get(cycle);
  if (held !== undefined) return held;
  const fresh: CycleBucket = { work: undefined, evaluations: [] };
  cycles.set(cycle, fresh);
  return fresh;
}

function cycleBucketsOf(page: ExecutionsResponse): Map<number, CycleBucket> {
  const ordered = [...page.executions].sort(
    (left, right) => left.task - right.task,
  );
  const cycles = new Map<number, CycleBucket>();
  for (const row of ordered) {
    const identity = row.identity;
    const bucket = cycleBucket(cycles, identityCycle(identity));
    if (identity.type === "WorkTask") {
      bucket.work = [...(bucket.work ?? []), row];
      continue;
    }
    bucket.evaluations = [...bucket.evaluations, row];
  }
  return cycles;
}

function stageExpected(
  stage: number,
  evaluators: number,
  program: TicketProgram,
): number {
  return program[stage - 1]?.evaluators.length ?? evaluators;
}

interface StageAggregate {
  readonly stage: number;
  readonly evaluators: readonly EvaluatorRow[];
  readonly expected: number;
  readonly verdict: SetVerdict;
}

function evaluatorRowsOf(
  key: number,
  byGeneration: ReadonlyMap<number, ExecutionSummary>,
): readonly EvaluatorRow[] {
  const highest = Math.max(...byGeneration.keys());
  return [...byGeneration.entries()]
    .sort(([left], [right]) => right - left)
    .map(([generation, execution]) => ({
      key,
      generation,
      set: taskSetOf([execution], 1),
      standing: generation === highest ? "Current" : "Superseded",
    }));
}

function stageAggregatesOf(
  rows: readonly ExecutionSummary[],
  program: TicketProgram,
): Map<number, StageAggregate> {
  const byStage = new Map<number, Map<number, Map<number, ExecutionSummary>>>();
  for (const row of rows) {
    if (row.identity.type !== "EvaluationTask") continue;
    const { stage, generation, evaluator } = row.identity.value;
    const stageMap =
      byStage.get(stage) ?? new Map<number, Map<number, ExecutionSummary>>();
    byStage.set(stage, stageMap);
    const evaluatorMap =
      stageMap.get(evaluator) ?? new Map<number, ExecutionSummary>();
    stageMap.set(evaluator, evaluatorMap);
    evaluatorMap.set(generation, row);
  }
  const aggregates = new Map<number, StageAggregate>();
  for (const [stage, stageMap] of byStage) {
    const evaluators: EvaluatorRow[] = [...stageMap.entries()]
      .sort(([left], [right]) => left - right)
      .flatMap(([key, byGeneration]) => evaluatorRowsOf(key, byGeneration));
    const current = evaluators.filter((row) => row.standing === "Current");
    const executions = current.flatMap((row) => row.set.executions);
    aggregates.set(stage, {
      stage,
      evaluators,
      expected: stageExpected(stage, current.length, program),
      verdict: setVerdict(executions),
    });
  }
  return aggregates;
}

export function stageEvaluatorsCurrent(
  stage: RanStage,
): readonly EvaluatorRow[] {
  return stage.evaluators.filter((row) => row.standing === "Current");
}

export function setVerdictSettled(verdict: SetVerdict): boolean {
  switch (verdict) {
    case "Starting":
    case "Running":
    case "Awaiting":
      return false;
    case "Passed":
    case "Failed":
    case "Cancelled":
    case "Blocked":
      return true;
  }
}

function stageStopped(verdict: SetVerdict): boolean {
  return verdict === "Failed" || verdict === "Cancelled";
}

function programStageRow(
  stage: number,
  aggregates: ReadonlyMap<number, StageAggregate>,
  highest: number,
): StageRow {
  const aggregate = aggregates.get(stage);
  if (aggregate !== undefined) return { kind: "Ran", ...aggregate };
  const last = aggregates.get(highest);
  if (stage < highest || last === undefined) return { kind: "Missing", stage };
  return stageStopped(last.verdict)
    ? { kind: "Skipped", stage, after: highest }
    : { kind: "Queued", stage, after: highest };
}

function stageRowsOf(
  aggregates: ReadonlyMap<number, StageAggregate>,
  declared: number,
): readonly StageRow[] {
  if (aggregates.size === 0) return [];
  const highest = Math.max(...aggregates.keys());
  const rows: StageRow[] = [];
  for (let stage = 1; stage <= declared; stage++)
    rows.push(programStageRow(stage, aggregates, highest));
  for (const [stage, aggregate] of [...aggregates].sort(
    (left, right) => left[0] - right[0],
  ))
    if (stage > declared) rows.push({ kind: "Ran", ...aggregate });
  return rows;
}

function cycleArtifactOf(work: TaskSet | undefined): CycleArtifact {
  if (work === undefined) return "Unknown";
  return work.verdict === "Passed" ? "Produced" : "None";
}

function cycleComplete(
  work: TaskSet | undefined,
  stages: readonly StageRow[],
  truncated: boolean,
): boolean {
  if (truncated || work === undefined) return false;
  if (stages.some((row) => row.kind === "Missing")) return false;
  return stages.every(
    (row) =>
      row.kind !== "Ran" || stageEvaluatorsCurrent(row).length >= row.expected,
  );
}

function cycleFacts(
  bucket: CycleBucket,
  program: TicketProgram,
  standing: CycleStanding,
  page: ExecutionsResponse,
): Omit<Cycle, "ordinal"> {
  const work =
    bucket.work === undefined ? undefined : taskSetOf(bucket.work, 1);
  const stages = stageRowsOf(
    stageAggregatesOf(bucket.evaluations, program),
    program.length,
  );
  const held = [...(bucket.work ?? []), ...bucket.evaluations];
  return {
    work,
    artifact: cycleArtifactOf(work),
    stages,
    standing,
    spend: runSpendOf(held),
    complete: cycleComplete(work, stages, pageTruncated(page)),
  };
}

export function ticketLedger(
  page: ExecutionsResponse,
  program: TicketProgram,
): Ledger {
  const buckets = [...cycleBucketsOf(page).entries()].sort(
    ([left], [right]) => left - right,
  );
  const truncated = pageTruncated(page);
  const cycles: readonly Cycle[] = buckets.map(([cycle, bucket], index) => ({
    ordinal: cycle,
    ...cycleFacts(
      bucket,
      program,
      index === buckets.length - 1 ? "Current" : "Superseded",
      page,
    ),
  }));
  return {
    cycles,
    truncated,
    spend: runSpendOf(page.executions),
    complete: !truncated && cycles.every((cycle) => cycle.complete),
  };
}

export function cycleLastSet(cycle: Cycle): ClosedSet | undefined {
  const ran = cycle.stages.filter((row): row is RanStage => row.kind === "Ran");
  const last = ran.at(-1);
  if (last !== undefined)
    return {
      taskKind: "Evaluation",
      stage: last.stage,
      verdict: last.verdict,
    };
  if (cycle.work === undefined) return undefined;
  return {
    taskKind: "Work",
    stage: undefined,
    verdict: cycle.work.verdict,
  };
}

export function ledgerLastSet(ledger: Ledger): ClosedSet | undefined {
  const cycle = ledger.cycles.at(-1);
  return cycle === undefined ? undefined : cycleLastSet(cycle);
}

export type StageNames = readonly string[] | undefined;

export function stageLabel(stage: number, names: StageNames): CopyOrData {
  return (
    names?.[stage - 1] ?? {
      id: "ticket-stage-number",
      args: { stage: String(stage) },
    }
  );
}

export function cycleLabel(ordinal: number): Copy {
  return { id: "ticket-cycle-number", args: { cycle: String(ordinal) } };
}

export function setVerdictLabel(verdict: SetVerdict): Copy {
  switch (verdict) {
    case "Passed":
      return { id: "ticket-verdict-passed" };
    case "Failed":
      return { id: "ticket-verdict-failed" };
    case "Starting":
      return { id: "ticket-verdict-starting" };
    case "Running":
      return { id: "ticket-verdict-running" };
    case "Awaiting":
      return { id: "ticket-verdict-awaiting" };
    case "Cancelled":
      return { id: "ticket-verdict-cancelled" };
    case "Blocked":
      return { id: "ticket-verdict-blocked" };
  }
}

export function cycleStandingLabel(standing: CycleStanding): Copy | undefined {
  switch (standing) {
    case "Current":
      return { id: "ticket-cycle-current" };
    case "Superseded":
      return undefined;
  }
}
