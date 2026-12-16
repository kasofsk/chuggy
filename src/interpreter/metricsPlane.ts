import {
  metricsFamilySeries,
  type MetricsFamily,
  type MetricsHistogramSample,
  type MetricsLabels,
  type MetricsValueSample,
} from "./metricsFamily.ts";
import {
  escalationTags,
  type TicketEvent,
} from "../domain/generated/modelTypes.ts";
import type { WorkloadRunner } from "../contract/rosters.ts";
import type { Phase } from "../domain/phase.ts";
import { oidcPrincipalSubject } from "./principal.ts";

export const metricsPlaneDurationBoundsSecs: readonly number[] = [
  30, 60, 120, 300, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200,
];

export const metricsPlaneTicketTimeBoundsSecs: readonly number[] = [
  900, 1800, 3600, 7200, 14400, 28800, 86400, 172800, 345600, 604800, 1209600,
];

export const metricsPlaneTicketReworkBounds: readonly number[] = [
  0, 1, 2, 3, 4, 5, 7, 10,
];

export const metricsPlaneTicketCostBoundsUsd: readonly number[] = [
  0.5, 1, 2, 5, 10, 20, 50, 100, 200,
];

export const metricsPlaneEscalationBoundsSecs: readonly number[] = [
  60, 300, 900, 1800, 3600, 7200, 14400, 28800, 86400, 172800, 604800,
];

export const metricsPlaneEscalatingEvents = [
  "TicketWorkProcessFailed",
  "TicketWorkExecutionUnavailable",
  "TicketEvaluationFailureEscalated",
  "TicketEvaluationBlocked",
  "TicketFinalizationUnavailable",
] as const satisfies readonly TicketEvent["type"][];

export const metricsPlaneEventPhases = {
  TicketCreated: "Pending",
  TicketUpdated: "Pending",
  TicketDispatched: "Work",
  TicketWorkResumed: "Work",
  TicketEvaluationReworkStarted: "Work",
  TicketEvaluationFailureInvalidated: "Work",
  TicketEvaluationInvalidated: "Work",
  TicketFinalizationNeedsWork: "Work",
  TicketWorkResultAccepted: "Evaluation",
  TicketEvaluationProgressed: "Evaluation",
  TicketEvaluationResumed: "Evaluation",
  TicketEvaluationPassed: "Finalization",
  TicketFinalizationResumed: "Finalization",
  TicketWorkProcessFailed: "Escalated",
  TicketWorkExecutionUnavailable: "Escalated",
  TicketEvaluationFailureEscalated: "Escalated",
  TicketEvaluationBlocked: "Escalated",
  TicketFinalizationUnavailable: "Escalated",
  TicketFinalizationSucceeded: "Done",
  TicketRevoked: "Revoked",
} as const satisfies Record<TicketEvent["type"], Phase>;

export const metricsPlaneLandedPhases = [
  "Pending",
  "Work",
  "Evaluation",
  "Finalization",
  "Escalated",
] as const satisfies readonly Phase[];

export const metricsPlaneCycleBoundsSecs: readonly number[] = [
  60, 120, 300, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10800, 14400,
  28800,
];

export const metricsPlanePhaseTimeBoundsSecs: readonly number[] = [
  0, 60, 300, 900, 1800, 3600, 7200, 14400, 28800, 86400, 172800, 604800,
];

export const metricsPlaneWorkCycleBounds: readonly number[] = [
  1, 2, 3, 4, 5, 7, 10,
];

export const metricsPlaneAttemptWaitBoundsSecs: readonly number[] = [
  10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400,
];

export const metricsPlaneSeriesMaxDefault = 25_000;

export const metricsPlaneTicketEscalations = [
  "NoEscalation",
  ...escalationTags,
] as const;

export const metricsPlaneMemberProject = "@member";

export interface MetricsPlaneTask {
  readonly tenant: string;
  readonly project: string;
  readonly repository: string;
  readonly owner: string;
  readonly phase: "Work" | "Evaluation";
  readonly stage: string;
  readonly runner: WorkloadRunner | "";
  readonly workload: string;
  readonly placement: "Cluster" | "Pool" | "Personal";
}

export interface MetricsPlaneAttemptWaitRow {
  readonly tenant: string;
  readonly project: string;
  readonly repository: string;
  readonly owner: string;
  readonly phase: MetricsPlaneTask["phase"];
  readonly placement: MetricsPlaneTask["placement"];
  readonly buckets: readonly number[];
  readonly sum: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneAttemptRow {
  readonly task: MetricsPlaneTask;
  readonly state: string;
  readonly buckets: readonly number[];
  readonly ended: number;
  readonly durationMs: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneRunRow {
  readonly task: MetricsPlaneTask;
  readonly turns: number;
  readonly durationMs: number;
  readonly durationApiMs: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneModelRow {
  readonly task: MetricsPlaneTask;
  readonly model: string;
  readonly tokensInput: number;
  readonly tokensOutput: number;
  readonly tokensCacheCreation: number;
  readonly tokensCacheRead: number;
  readonly costUsdMicros: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneTurnRow {
  readonly tenant: string;
  readonly project: string;
  readonly owner: string;
  readonly session: "Thread";
  readonly state: string;
  readonly model: string | undefined;
  readonly buckets: readonly number[] | undefined;
  readonly ended: number;
  readonly tokens: number;
  readonly costMicros: number;
  readonly durationMs: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneTicketOwner {
  readonly tenant: string;
  readonly project: string;
  readonly repository: string;
  readonly owner: string;
}

export interface MetricsPlaneTicketRow extends MetricsPlaneTicketOwner {
  readonly phase: string;
  readonly escalation: (typeof metricsPlaneTicketEscalations)[number];
  readonly tickets: number;
}

export interface MetricsPlaneTicketEventRow extends MetricsPlaneTicketOwner {
  readonly event: TicketEvent["type"];
  readonly stage: string;
  readonly entries: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneTicketObservedRow extends MetricsPlaneTicketOwner {
  readonly buckets: readonly number[];
  readonly sum: number;
  readonly createdSecs: number;
}

export interface MetricsPlaneTicketCostRow extends MetricsPlaneTicketObservedRow {
  readonly end: "Done" | "Revoked";
}

export interface MetricsPlaneEscalationRow extends MetricsPlaneTicketObservedRow {
  readonly event: (typeof metricsPlaneEscalatingEvents)[number];
  readonly by: string;
}

export interface MetricsPlaneCycleRow extends MetricsPlaneTicketObservedRow {
  readonly began: TicketEvent["type"];
  readonly ended: TicketEvent["type"];
}

export interface MetricsPlanePhaseTimeRow extends MetricsPlaneTicketObservedRow {
  readonly phase: (typeof metricsPlaneLandedPhases)[number];
}

export const metricsPlaneAgentPauseTriggers = ["soft", "hard"] as const;

export interface MetricsPlaneAgentPausedRow {
  readonly owner: string;
  readonly agent: string;
  readonly trigger: (typeof metricsPlaneAgentPauseTriggers)[number];
  readonly paused: number;
}

export interface MetricsPlaneRows {
  readonly attempts: readonly MetricsPlaneAttemptRow[];
  readonly attemptWaits: readonly MetricsPlaneAttemptWaitRow[];
  readonly runs: readonly MetricsPlaneRunRow[];
  readonly models: readonly MetricsPlaneModelRow[];
  readonly turns: readonly MetricsPlaneTurnRow[];
  readonly tickets: readonly MetricsPlaneTicketRow[];
  readonly ticketEvents: readonly MetricsPlaneTicketEventRow[];
  readonly leadTimes: readonly MetricsPlaneTicketObservedRow[];
  readonly runTimes: readonly MetricsPlaneTicketObservedRow[];
  readonly reworks: readonly MetricsPlaneTicketObservedRow[];
  readonly costs: readonly MetricsPlaneTicketCostRow[];
  readonly escalations: readonly MetricsPlaneEscalationRow[];
  readonly workCycleDurations: readonly MetricsPlaneCycleRow[];
  readonly evaluationCycleDurations: readonly MetricsPlaneCycleRow[];
  readonly phaseTimes: readonly MetricsPlanePhaseTimeRow[];
  readonly workCycles: readonly MetricsPlaneTicketObservedRow[];
  readonly agentPauses: readonly MetricsPlaneAgentPausedRow[];
}

export type MetricsPlaneRead =
  | { readonly read: "Read"; readonly rows: MetricsPlaneRows }
  | { readonly read: "Refused"; readonly why: string };

export interface MetricsPlaneBounds {
  readonly seriesMax: number;
  readonly owner: (principal: string) => string;
}

export interface MetricsPlaneReads {
  read(bounds: MetricsPlaneBounds): Promise<MetricsPlaneRead>;
}

export interface MetricsPlaneSettings {
  readonly issuer: string;
  readonly seriesMax: number;
}

export type MetricsPlaneScrape =
  | { readonly scraped: "Page"; readonly families: readonly MetricsFamily[] }
  | { readonly scraped: "Refused"; readonly why: string };

interface MetricsPlaneSum {
  readonly labels: MetricsLabels;
  readonly values: number[];
  createdSecs: number;
}

function metricsPlaneSummed<Row extends { readonly createdSecs: number }>(
  rows: readonly Row[],
  labelled: (row: Row) => MetricsLabels,
  measured: (row: Row) => readonly number[],
): readonly MetricsPlaneSum[] {
  const sums = new Map<string, MetricsPlaneSum>();
  for (const row of rows) {
    const labels = labelled(row);
    const values = measured(row);
    const key = JSON.stringify(labels);
    const sum = sums.get(key);
    if (sum === undefined)
      sums.set(key, {
        labels,
        values: [...values],
        createdSecs: row.createdSecs,
      });
    else {
      for (const [index, value] of values.entries())
        sum.values[index] = (sum.values[index] ?? 0) + value;
      sum.createdSecs = Math.min(sum.createdSecs, row.createdSecs);
    }
  }
  return [...sums.values()];
}

function metricsPlaneValues(
  sums: readonly MetricsPlaneSum[],
  index: number,
  scale = 1,
): readonly MetricsValueSample[] {
  return sums.map(({ labels, values, createdSecs }) => ({
    labels,
    value: (values[index] ?? 0) / scale,
    createdSecs,
  }));
}

function metricsPlaneBucketed(
  bounds: readonly number[],
  buckets: readonly number[],
  sum: number,
): readonly number[] {
  if (buckets.length !== bounds.length + 1)
    throw new RangeError(
      `metrics plane: ${String(buckets.length)} buckets are not one per bound and one past them`,
    );
  return [...buckets, sum];
}

function metricsPlaneHistogram(
  sums: readonly MetricsPlaneSum[],
  bounds: readonly number[],
  scale: number,
): readonly MetricsHistogramSample[] {
  const buckets = bounds.length + 1;
  return sums.map(({ labels, values, createdSecs }) => ({
    labels,
    bucketCounts: values.slice(0, buckets),
    sum: (values[buckets] ?? 0) / scale,
    createdSecs,
  }));
}

export function metricsPlaneOwner(issuer: string, principal: string): string {
  return oidcPrincipalSubject(issuer, principal) ?? "";
}

function metricsPlaneTaskLabels(task: MetricsPlaneTask): MetricsLabels {
  return {
    tenant: task.tenant,
    project: task.project,
    repository: task.repository,
    owner: task.owner,
    phase: task.phase,
    stage: task.stage,
    runner: task.runner,
    placement: task.placement,
    workload: task.workload,
  };
}

function metricsPlaneAttemptFamilies(
  rows: readonly MetricsPlaneAttemptRow[],
  waitRows: readonly MetricsPlaneAttemptWaitRow[],
): readonly MetricsFamily[] {
  const ended = metricsPlaneSummed(
    rows,
    (row) => ({
      ...metricsPlaneTaskLabels(row.task),
      state: row.state,
    }),
    (row) => [row.ended],
  );
  const durations = metricsPlaneSummed(
    rows,
    (row) => metricsPlaneTaskLabels(row.task),
    (row) =>
      metricsPlaneBucketed(
        metricsPlaneDurationBoundsSecs,
        row.buckets,
        row.durationMs,
      ),
  );
  return [
    {
      type: "counter",
      name: "chuggy_attempts_ended_total",
      help: "Execution attempts that have ended, by their stored end state.",
      samples: metricsPlaneValues(ended, 0),
    },
    {
      type: "histogram",
      name: "chuggy_attempt_duration_seconds",
      help: "How long each ended execution attempt ran, from a runner's claim where one claimed it, else its opening, to its ending.",
      bounds: metricsPlaneDurationBoundsSecs,
      samples: metricsPlaneHistogram(
        durations,
        metricsPlaneDurationBoundsSecs,
        1_000,
      ),
    },
    {
      type: "histogram",
      name: "chuggy_attempt_wait_seconds",
      help: "How long each claimed execution attempt waited for a runner, from its opening to its claim.",
      bounds: metricsPlaneAttemptWaitBoundsSecs,
      samples: metricsPlaneHistogram(
        metricsPlaneSummed(
          waitRows,
          (row) => ({
            tenant: row.tenant,
            project: row.project,
            repository: row.repository,
            owner: row.owner,
            phase: row.phase,
            placement: row.placement,
          }),
          (row) =>
            metricsPlaneBucketed(
              metricsPlaneAttemptWaitBoundsSecs,
              row.buckets,
              row.sum,
            ),
        ),
        metricsPlaneAttemptWaitBoundsSecs,
        1_000,
      ),
    },
  ];
}

function metricsPlaneRunFamilies(
  rows: readonly MetricsPlaneRunRow[],
): readonly MetricsFamily[] {
  const runs = metricsPlaneSummed(
    rows,
    (row) => metricsPlaneTaskLabels(row.task),
    (row) => [row.turns, row.durationMs, row.durationApiMs],
  );
  return [
    {
      type: "counter",
      name: "chuggy_run_turns_total",
      help: "Agent turns the recorded runs took.",
      samples: metricsPlaneValues(runs, 0),
    },
    {
      type: "counter",
      name: "chuggy_run_duration_seconds_total",
      help: "Wall-clock time the recorded runs reported.",
      samples: metricsPlaneValues(runs, 1, 1_000),
    },
    {
      type: "counter",
      name: "chuggy_run_api_duration_seconds_total",
      help: "Time the recorded runs reported waiting on the model's API.",
      samples: metricsPlaneValues(runs, 2, 1_000),
    },
  ];
}

const metricsPlaneTokenTypes = [
  "input",
  "output",
  "cache_creation",
  "cache_read",
] as const;

function metricsPlaneTokensOf(
  row: MetricsPlaneModelRow,
  type: (typeof metricsPlaneTokenTypes)[number],
): number {
  switch (type) {
    case "input":
      return row.tokensInput;
    case "output":
      return row.tokensOutput;
    case "cache_creation":
      return row.tokensCacheCreation;
    case "cache_read":
      return row.tokensCacheRead;
  }
}

function metricsPlaneModelFamilies(
  rows: readonly MetricsPlaneModelRow[],
): readonly MetricsFamily[] {
  const tokens = metricsPlaneSummed(
    rows.flatMap((row) =>
      metricsPlaneTokenTypes.map((type) => ({
        row,
        type,
        createdSecs: row.createdSecs,
      })),
    ),
    ({ row, type }) => ({
      ...metricsPlaneTaskLabels(row.task),
      model: row.model,
      type,
    }),
    ({ row, type }) => [metricsPlaneTokensOf(row, type)],
  );
  const costs = metricsPlaneSummed(
    rows,
    (row) => ({
      ...metricsPlaneTaskLabels(row.task),
      model: row.model,
    }),
    (row) => [row.costUsdMicros],
  );
  return [
    {
      type: "counter",
      name: "chuggy_run_tokens_total",
      help: "Tokens the recorded runs spent, per model and kind of token.",
      samples: metricsPlaneValues(tokens, 0),
    },
    {
      type: "counter",
      name: "chuggy_run_cost_usd_total",
      help: "What the recorded runs cost at list price, in US dollars, per model.",
      samples: metricsPlaneValues(costs, 0, 1_000_000),
    },
  ];
}

function metricsPlaneTurnFamilies(
  rows: readonly MetricsPlaneTurnRow[],
): readonly MetricsFamily[] {
  const session = (row: MetricsPlaneTurnRow): MetricsLabels => ({
    tenant: row.tenant,
    project: row.project,
    owner: row.owner,
    session: row.session,
  });
  const measured = rows.flatMap((row) =>
    row.model === undefined ? [] : [{ ...row, model: row.model }],
  );
  const ended = metricsPlaneSummed(
    rows,
    (row) => ({ ...session(row), state: row.state }),
    (row) => [row.ended],
  );
  const spent = metricsPlaneSummed(
    measured,
    (row) => ({ ...session(row), model: row.model }),
    (row) => [row.tokens, row.costMicros],
  );
  const durations = metricsPlaneSummed(
    measured.flatMap((row) =>
      row.buckets === undefined ? [] : [{ ...row, buckets: row.buckets }],
    ),
    session,
    (row) =>
      metricsPlaneBucketed(
        metricsPlaneDurationBoundsSecs,
        row.buckets,
        row.durationMs,
      ),
  );
  return [
    {
      type: "counter",
      name: "chuggy_session_turns_ended_total",
      help: "Session turns that have ended, by their stored end state.",
      samples: metricsPlaneValues(ended, 0),
    },
    {
      type: "counter",
      name: "chuggy_session_turn_tokens_total",
      help: "Tokens the measured session turns spent, per model.",
      samples: metricsPlaneValues(spent, 0),
    },
    {
      type: "counter",
      name: "chuggy_session_turn_cost_usd_total",
      help: "What the measured session turns cost, in US dollars, per model.",
      samples: metricsPlaneValues(spent, 1, 1_000_000),
    },
    {
      type: "histogram",
      name: "chuggy_session_turn_duration_seconds",
      help: "How long each measured session turn took.",
      bounds: metricsPlaneDurationBoundsSecs,
      samples: metricsPlaneHistogram(
        durations,
        metricsPlaneDurationBoundsSecs,
        1_000,
      ),
    },
  ];
}

function metricsPlaneTicketOwnerLabels(
  row: MetricsPlaneTicketOwner,
): MetricsLabels {
  return {
    tenant: row.tenant,
    project: row.project,
    repository: row.repository,
    owner: row.owner,
  };
}

function metricsPlaneTicketFamily(
  rows: readonly MetricsPlaneTicketRow[],
): MetricsFamily {
  return {
    type: "gauge",
    name: "chuggy_tickets",
    help: "The project's tickets in each phase and escalation, by whose they are.",
    samples: rows.map((row) => ({
      labels: {
        ...metricsPlaneTicketOwnerLabels(row),
        phase: row.phase,
        escalation: row.escalation,
      },
      value: row.tickets,
    })),
  };
}

function metricsPlaneTicketHistogram<Row extends MetricsPlaneTicketObservedRow>(
  name: string,
  help: string,
  rows: readonly Row[],
  labelled: (row: Row) => MetricsLabels,
  bounds: readonly number[],
  scale: number,
): MetricsFamily {
  const sums = metricsPlaneSummed(rows, labelled, (row) =>
    metricsPlaneBucketed(bounds, row.buckets, row.sum),
  );
  return {
    type: "histogram",
    name,
    help,
    bounds,
    samples: metricsPlaneHistogram(sums, bounds, scale),
  };
}

function metricsPlaneTicketHistoryFamilies(
  rows: MetricsPlaneRows,
): readonly MetricsFamily[] {
  const events = metricsPlaneSummed(
    rows.ticketEvents,
    (row) => ({
      ...metricsPlaneTicketOwnerLabels(row),
      event: row.event,
      stage: row.stage,
    }),
    (row) => [row.entries],
  );
  return [
    {
      type: "counter",
      name: "chuggy_ticket_events_total",
      help: "Ticket journal entries, by event and the evaluation stage a report names.",
      samples: metricsPlaneValues(events, 0),
    },
    metricsPlaneTicketHistogram(
      "chuggy_ticket_lead_time_seconds",
      "How long each landed ticket took from its release to landing.",
      rows.leadTimes,
      metricsPlaneTicketOwnerLabels,
      metricsPlaneTicketTimeBoundsSecs,
      1_000,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_run_time_seconds",
      "How long each landed ticket took from its first dispatch to landing.",
      rows.runTimes,
      metricsPlaneTicketOwnerLabels,
      metricsPlaneTicketTimeBoundsSecs,
      1_000,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_reworks",
      "How many times each landed ticket was sent back to work by a result.",
      rows.reworks,
      metricsPlaneTicketOwnerLabels,
      metricsPlaneTicketReworkBounds,
      1,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_cost_usd",
      "What the runs of each ended ticket's executions cost, in US dollars, once its end has settled.",
      rows.costs,
      (row) => ({ ...metricsPlaneTicketOwnerLabels(row), end: row.end }),
      metricsPlaneTicketCostBoundsUsd,
      1_000_000,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_escalation_duration_seconds",
      "How long each ended escalation held its ticket, by the event that escalated it and the authority that ended it.",
      rows.escalations,
      (row) => ({
        ...metricsPlaneTicketOwnerLabels(row),
        event: row.event,
        by: row.by,
      }),
      metricsPlaneEscalationBoundsSecs,
      1_000,
    ),
  ];
}

function metricsPlaneCycleLabels(row: MetricsPlaneCycleRow): MetricsLabels {
  return {
    ...metricsPlaneTicketOwnerLabels(row),
    began: row.began,
    ended: row.ended,
  };
}

function metricsPlaneTicketCycleFamilies(
  rows: MetricsPlaneRows,
): readonly MetricsFamily[] {
  return [
    metricsPlaneTicketHistogram(
      "chuggy_ticket_work_cycle_duration_seconds",
      "How long each ended work cycle took, from the entry that began it to the ticket's next entry.",
      rows.workCycleDurations,
      metricsPlaneCycleLabels,
      metricsPlaneCycleBoundsSecs,
      1_000,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_evaluation_cycle_duration_seconds",
      "How long each ended evaluation cycle took, from the first of its consecutive entries leaving the ticket in evaluation to the next that did not.",
      rows.evaluationCycleDurations,
      metricsPlaneCycleLabels,
      metricsPlaneCycleBoundsSecs,
      1_000,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_phase_time_seconds",
      "How long each landed ticket spent in each phase between its release and landing, zero where it spent none.",
      rows.phaseTimes,
      (row) => ({ ...metricsPlaneTicketOwnerLabels(row), phase: row.phase }),
      metricsPlanePhaseTimeBoundsSecs,
      1_000,
    ),
    metricsPlaneTicketHistogram(
      "chuggy_ticket_work_cycles",
      "How many work cycles each landed ticket started.",
      rows.workCycles,
      metricsPlaneTicketOwnerLabels,
      metricsPlaneWorkCycleBounds,
      1,
    ),
  ];
}

function metricsPlaneAgentPausedFamily(
  rows: readonly MetricsPlaneAgentPausedRow[],
): MetricsFamily {
  const paused = new Map<
    string,
    { readonly labels: MetricsLabels; value: number }
  >();
  for (const row of rows) {
    const labels = {
      owner: row.owner,
      agent: row.agent,
      trigger: row.trigger,
    };
    const key = JSON.stringify(labels);
    const sample = paused.get(key);
    if (sample === undefined) paused.set(key, { labels, value: row.paused });
    else sample.value += row.paused;
  }
  return {
    type: "gauge",
    name: "chuggy_agent_paused",
    help: "Accounts whose agent is paused now, by owner, agent, and whether a reading at its threshold or a provider's limit paused it.",
    samples: [...paused.values()],
  };
}

export function metricsPlaneFamilies(
  rows: MetricsPlaneRows,
): readonly MetricsFamily[] {
  return [
    ...metricsPlaneAttemptFamilies(rows.attempts, rows.attemptWaits),
    ...metricsPlaneRunFamilies(rows.runs),
    ...metricsPlaneModelFamilies(rows.models),
    ...metricsPlaneTurnFamilies(rows.turns),
    metricsPlaneTicketFamily(rows.tickets),
    ...metricsPlaneTicketHistoryFamilies(rows),
    ...metricsPlaneTicketCycleFamilies(rows),
    metricsPlaneAgentPausedFamily(rows.agentPauses),
  ];
}

export function metricsPlane(
  reads: MetricsPlaneReads,
  settings: MetricsPlaneSettings,
): { readonly scrape: () => Promise<MetricsPlaneScrape> } {
  return {
    scrape: async () => {
      const read = await reads.read({
        seriesMax: settings.seriesMax,
        owner: (principal) => metricsPlaneOwner(settings.issuer, principal),
      });
      if (read.read === "Refused") return { scraped: "Refused", why: read.why };
      const families = metricsPlaneFamilies(read.rows);
      const series = metricsFamilySeries(families);
      return series > settings.seriesMax
        ? {
            scraped: "Refused",
            why: `the page would carry ${String(series)} series, past the cap of ${String(settings.seriesMax)}`,
          }
        : { scraped: "Page", families };
    },
  };
}
