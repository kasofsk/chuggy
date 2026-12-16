import { nativeHttpPageItemsMax } from "../../../../src/contract/http.ts";
import type {
  ExecutionSummary,
  RunTotals,
  TaskIdentity,
} from "../../../../src/contract/responses.ts";
import type { RunCostBasis } from "../../../../src/contract/rosters.ts";

export function runCountLabel(value: number): string {
  return Math.trunc(value).toLocaleString("en-US");
}

type RunModelUsage = RunTotals["models"][number];

function runModelsMerged(totals: readonly RunTotals[]): RunModelUsage[] {
  const merged = new Map<string, RunModelUsage>();
  for (const total of totals)
    for (const usage of total.models) {
      const held = merged.get(usage.model);
      if (held === undefined) {
        if (merged.size >= nativeHttpPageItemsMax) continue;
        merged.set(usage.model, usage);
        continue;
      }
      merged.set(usage.model, {
        model: usage.model,
        tokensInput: held.tokensInput + usage.tokensInput,
        tokensOutput: held.tokensOutput + usage.tokensOutput,
        tokensCacheCreation:
          held.tokensCacheCreation + usage.tokensCacheCreation,
        tokensCacheRead: held.tokensCacheRead + usage.tokensCacheRead,
        costUsdMicros: held.costUsdMicros + usage.costUsdMicros,
      });
    }
  return [...merged.values()];
}

function runTotalsAdded(held: RunTotals, arriving: RunTotals): RunTotals {
  return {
    turns: held.turns + arriving.turns,
    durationMs: held.durationMs + arriving.durationMs,
    durationApiMs: held.durationApiMs + arriving.durationApiMs,
    tokensInput: held.tokensInput + arriving.tokensInput,
    tokensOutput: held.tokensOutput + arriving.tokensOutput,
    tokensCacheCreation:
      held.tokensCacheCreation + arriving.tokensCacheCreation,
    tokensCacheRead: held.tokensCacheRead + arriving.tokensCacheRead,
    costUsdMicros: held.costUsdMicros + arriving.costUsdMicros,
    costBasis: held.costBasis,
    permissionDenials: held.permissionDenials + arriving.permissionDenials,
    models: [],
  };
}

export function runTotalsSummed(
  totals: readonly RunTotals[],
): RunTotals | undefined {
  const first = totals[0];
  if (first === undefined) return undefined;
  const summed = totals.reduce(runTotalsAdded, {
    turns: 0,
    durationMs: 0,
    durationApiMs: 0,
    tokensInput: 0,
    tokensOutput: 0,
    tokensCacheCreation: 0,
    tokensCacheRead: 0,
    costUsdMicros: 0,
    costBasis: first.costBasis,
    permissionDenials: 0,
    models: [],
  });
  return { ...summed, models: runModelsMerged(totals) };
}

export type RunRollupBasis = RunCostBasis | "Mixed";

export type RunRollup = Omit<RunTotals, "costBasis"> & {
  readonly costBasis: RunRollupBasis;
};

export interface RunSpend {
  readonly executions: number;
  readonly measured: number;
  readonly totals: RunRollup | undefined;
}

function runRollupBasis(
  totals: readonly RunTotals[],
): RunRollupBasis | undefined {
  const first = totals[0];
  if (first === undefined) return undefined;
  return totals.every((each) => each.costBasis === first.costBasis)
    ? first.costBasis
    : "Mixed";
}

export function runSpendOf(summaries: readonly ExecutionSummary[]): RunSpend {
  const measured = summaries.flatMap((row) =>
    row.runTotals === undefined ? [] : [row.runTotals],
  );
  const summed = runTotalsSummed(measured);
  const basis = runRollupBasis(measured);
  return {
    executions: summaries.length,
    measured: measured.length,
    totals:
      summed === undefined || basis === undefined
        ? undefined
        : { ...summed, costBasis: basis },
  };
}

export type RunTimed = Pick<
  ExecutionSummary,
  "requirement" | "registeredAt" | "takenAt" | "terminalAt" | "carriedFrom"
>;

export interface RunTime {
  readonly ranMs: number | undefined;
  readonly waitedMs: number;
}

function runTimeInstantMs(stated: string | undefined): number | undefined {
  if (stated === undefined) return undefined;
  const at = Date.parse(stated);
  return Number.isFinite(at) ? at : undefined;
}

function runTimeAdded(held: RunTime, run: RunTimed, nowMs: number): RunTime {
  if (run.requirement === undefined || run.carriedFrom !== undefined)
    return held;
  const registeredMs = runTimeInstantMs(run.registeredAt);
  const takenMs = runTimeInstantMs(run.takenAt);
  const endMs = runTimeInstantMs(run.terminalAt) ?? nowMs;
  const waitEndMs = takenMs ?? endMs;
  const waitedMs =
    registeredMs === undefined ? 0 : Math.max(waitEndMs - registeredMs, 0);
  return {
    ranMs:
      takenMs === undefined
        ? held.ranMs
        : (held.ranMs ?? 0) + Math.max(endMs - takenMs, 0),
    waitedMs: held.waitedMs + waitedMs,
  };
}

export function runTimeOf(runs: readonly RunTimed[], nowMs: number): RunTime {
  return runs.reduce<RunTime>((held, run) => runTimeAdded(held, run, nowMs), {
    ranMs: undefined,
    waitedMs: 0,
  });
}

export function runTimeReused(runs: readonly RunTimed[]): boolean {
  return runs.length > 0 && runs.every((run) => run.carriedFrom !== undefined);
}

export function identityCycle(identity: TaskIdentity): number {
  return identity.type === "WorkTask"
    ? identity.value.cycle
    : identity.value.workCycle;
}
