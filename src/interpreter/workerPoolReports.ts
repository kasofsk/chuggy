import {
  workerPoolSettlementOutcomes,
  workerRunnerImagePullBoundsSecs,
  workerRunnerJobEnds,
  workerRunnerRefusalFaults,
  workerRunnerRunBoundsSecs,
  workerRunnerRunKinds,
  type WorkerRunner,
  type WorkerRunnerReport,
} from "../contract/workerPool.ts";
import { sessionContainerEnds } from "../contract/rosters.ts";
import type {
  MetricsFamily,
  MetricsLabels,
  MetricsValueSample,
} from "./metricsFamily.ts";
import { oidcPrincipalSubject } from "./principal.ts";
import type { PersonalRunnerIdentity } from "./workerPoolIdentity.ts";

export const workerPoolReportAgeMsMax = 180_000;

export type WorkerPoolReporter = PersonalRunnerIdentity & {
  readonly kind: "Personal";
};

export interface WorkerPoolPolled {
  readonly runner?: WorkerRunner;
  readonly memoryRoomMib?: number;
  readonly memoryCeilingMib?: number;
}

export interface WorkerPoolReportSettings {
  readonly issuer: string;
  readonly runnersMax: number;
  readonly ageMsMax: number;
  readonly now: () => number;
}

export interface WorkerPoolReports {
  polled(reporter: WorkerPoolReporter, polled: WorkerPoolPolled): void;
  reported(reporter: WorkerPoolReporter, report: WorkerRunnerReport): void;
  families(): readonly MetricsFamily[];
}

interface WorkerPoolReportHeld {
  readonly reporter: WorkerPoolReporter;
  readonly poll?: WorkerPoolPolled & { readonly atMs: number };
  readonly report?: {
    readonly atMs: number;
    readonly report: WorkerRunnerReport;
  };
}

interface WorkerPoolReportServed {
  readonly labels: MetricsLabels;
  readonly poll: (WorkerPoolPolled & { readonly atMs: number }) | undefined;
  readonly atMs: number;
  readonly report: WorkerRunnerReport;
}

const workerPoolReportBytesPerMib = 1_048_576;

function workerPoolReportLabels(
  reporter: WorkerPoolReporter,
  host: string,
  issuer: string,
): MetricsLabels {
  return {
    tenant: reporter.tenant,
    project: "",
    pool: "",
    owner: oidcPrincipalSubject(issuer, reporter.owner) ?? "",
    personal_runner: oidcPrincipalSubject(issuer, reporter.principal) ?? "",
    host,
  };
}

function workerPoolReportGauge(
  served: readonly WorkerPoolReportServed[],
  name: string,
  help: string,
  measured: (runner: WorkerPoolReportServed) => number | undefined,
): MetricsFamily {
  return {
    type: "gauge",
    name,
    help,
    samples: served.flatMap((runner): MetricsValueSample[] => {
      const value = measured(runner);
      return value === undefined ? [] : [{ labels: runner.labels, value }];
    }),
  };
}

function workerPoolReportTally<Label extends string>(
  served: readonly WorkerPoolReportServed[],
  family: { readonly name: string; readonly help: string },
  label: string,
  roster: readonly Label[],
  tallied: (
    report: WorkerRunnerReport,
  ) => Readonly<Partial<Record<Label, number | undefined>>>,
): MetricsFamily {
  return {
    type: "counter",
    ...family,
    samples: served.flatMap((runner) =>
      roster.map((value) => ({
        labels: { ...runner.labels, [label]: value },
        value: tallied(runner.report)[value] ?? 0,
      })),
    ),
  };
}

function workerPoolReportMachineFamilies(
  served: readonly WorkerPoolReportServed[],
): readonly MetricsFamily[] {
  const gauge = (
    name: string,
    help: string,
    measured: (report: WorkerRunnerReport) => number | undefined,
  ) =>
    workerPoolReportGauge(served, name, help, (runner) =>
      measured(runner.report),
    );
  return [
    gauge(
      "chuggy_runner_uptime_seconds",
      "How long the runner process has run.",
      (report) => report.uptimeSecs,
    ),
    gauge(
      "chuggy_runner_jobs_running",
      "Jobs the runner runs now.",
      (report) => report.jobsRunning,
    ),
    gauge(
      "chuggy_runner_jobs_max",
      "The most jobs the runner takes at once.",
      (report) => report.concurrencyMax,
    ),
    gauge(
      "chuggy_runner_sessions_running",
      "Sessions the runner runs now.",
      (report) => report.sessionsRunning,
    ),
    gauge(
      "chuggy_runner_sessions_max",
      "The most sessions the runner takes at once.",
      (report) => report.sessionsMax,
    ),
    gauge(
      "chuggy_runner_disk_free_bytes",
      "Disk free where the runner's backend measures it.",
      (report) => report.diskFreeBytes,
    ),
    gauge(
      "chuggy_runner_disk_floor_bytes",
      "The free disk below which the runner takes no job.",
      (report) => report.diskFloorBytes,
    ),
    gauge(
      "chuggy_runner_machine_cpus",
      "CPUs the runner's machine has.",
      (report) => report.cpus,
    ),
    gauge(
      "chuggy_runner_machine_load1",
      "The runner's machine's one-minute load average.",
      (report) => report.loadAverageOneMinute,
    ),
    gauge(
      "chuggy_runner_machine_memory_total_bytes",
      "Memory the runner's machine has.",
      (report) => report.memoryTotalBytes,
    ),
    gauge(
      "chuggy_runner_machine_memory_available_bytes",
      "Memory the runner's machine has available.",
      (report) => report.memoryAvailableBytes,
    ),
  ];
}

function workerPoolReportCountFamilies(
  served: readonly WorkerPoolReportServed[],
): readonly MetricsFamily[] {
  const counter = (
    name: string,
    help: string,
    counted: (report: WorkerRunnerReport) => number,
  ): MetricsFamily => ({
    type: "counter",
    name,
    help,
    samples: served.map((runner) => ({
      labels: runner.labels,
      value: counted(runner.report),
    })),
  });
  return [
    counter(
      "chuggy_runner_polls_total",
      "Polls the runner process has made.",
      (report) => report.polls,
    ),
    counter(
      "chuggy_runner_polls_failed_total",
      "Polls the runner process made that never reached the plane.",
      (report) => report.pollsFailed,
    ),
    workerPoolReportTally(
      served,
      {
        name: "chuggy_runner_settlements_total",
        help: "Assignments the runner process settled, by outcome.",
      },
      "outcome",
      workerPoolSettlementOutcomes,
      (report) => report.settlements,
    ),
    workerPoolReportTally(
      served,
      {
        name: "chuggy_runner_refusals_total",
        help: "Assignments the runner process refused, by the image fault named.",
      },
      "fault",
      workerRunnerRefusalFaults,
      (report) => report.refusals,
    ),
    workerPoolReportTally(
      served,
      {
        name: "chuggy_runner_jobs_ended_total",
        help: "Jobs the runner process ran that ended, by how.",
      },
      "end",
      workerRunnerJobEnds,
      (report) => report.jobsEnded,
    ),
    workerPoolReportTally(
      served,
      {
        name: "chuggy_runner_sessions_ended_total",
        help: "Sessions the runner process ran that ended, by how.",
      },
      "end",
      sessionContainerEnds,
      (report) => report.sessionsEnded,
    ),
  ];
}

function workerPoolReportHistogramNone(bounds: readonly number[]) {
  return { bucketCounts: bounds.map(() => 0).concat(0), sumSecs: 0 };
}

function workerPoolReportHistogramFamilies(
  served: readonly WorkerPoolReportServed[],
): readonly MetricsFamily[] {
  return [
    {
      type: "histogram",
      name: "chuggy_runner_image_pull_seconds",
      help: "How long each image pull the runner process made took.",
      bounds: workerRunnerImagePullBoundsSecs,
      samples: served.map((runner) => ({
        labels: runner.labels,
        bucketCounts: runner.report.imagePullSecs.bucketCounts,
        sum: runner.report.imagePullSecs.sumSecs,
      })),
    },
    {
      type: "histogram",
      name: "chuggy_runner_run_seconds",
      help: "How long each job or session the runner process ran took.",
      bounds: workerRunnerRunBoundsSecs,
      samples: served.flatMap((runner) =>
        workerRunnerRunKinds.map((kind) => {
          const run =
            runner.report.runSecs[kind] ??
            workerPoolReportHistogramNone(workerRunnerRunBoundsSecs);
          return {
            labels: { ...runner.labels, kind },
            bucketCounts: run.bucketCounts,
            sum: run.sumSecs,
          };
        }),
      ),
    },
  ];
}

function workerPoolReportPollFamilies(
  served: readonly WorkerPoolReportServed[],
): readonly MetricsFamily[] {
  return [
    {
      type: "gauge",
      name: "chuggy_runner_info",
      help: "The runner package and version the runner's latest poll named.",
      samples: served.flatMap((runner) => {
        const named = runner.poll?.runner;
        return named === undefined
          ? []
          : [
              {
                labels: {
                  ...runner.labels,
                  package: named.package,
                  version: named.version,
                },
                value: 1,
              },
            ];
      }),
    },
    workerPoolReportGauge(
      served,
      "chuggy_runner_last_poll_timestamp_seconds",
      "When the runner last polled.",
      (runner) =>
        runner.poll === undefined ? undefined : runner.poll.atMs / 1_000,
    ),
    workerPoolReportGauge(
      served,
      "chuggy_runner_last_report_timestamp_seconds",
      "When the runner last reported.",
      (runner) => runner.atMs / 1_000,
    ),
    workerPoolReportGauge(
      served,
      "chuggy_runner_memory_room_bytes",
      "The memory room the runner's latest poll named.",
      (runner) => workerPoolReportBytes(runner.poll?.memoryRoomMib),
    ),
    workerPoolReportGauge(
      served,
      "chuggy_runner_memory_ceiling_bytes",
      "The memory ceiling the runner's latest poll named.",
      (runner) => workerPoolReportBytes(runner.poll?.memoryCeilingMib),
    ),
  ];
}

function workerPoolReportBytes(mib: number | undefined): number | undefined {
  return mib === undefined ? undefined : mib * workerPoolReportBytesPerMib;
}

function workerPoolReportFresh(
  held: WorkerPoolReportHeld,
  nowMs: number,
  ageMsMax: number,
): WorkerPoolReportHeld {
  const fresh = (atMs: number) => nowMs - atMs <= ageMsMax;
  return {
    reporter: held.reporter,
    ...(held.poll !== undefined && fresh(held.poll.atMs)
      ? { poll: held.poll }
      : {}),
    ...(held.report !== undefined && fresh(held.report.atMs)
      ? { report: held.report }
      : {}),
  };
}

function workerPoolReportSwept(
  held: Map<string, WorkerPoolReportHeld>,
  nowMs: number,
  ageMsMax: number,
): void {
  for (const [principal, runner] of held) {
    const fresh = workerPoolReportFresh(runner, nowMs, ageMsMax);
    if (fresh.poll === undefined && fresh.report === undefined)
      held.delete(principal);
    else held.set(principal, fresh);
  }
}

function workerPoolReportServed(
  held: ReadonlyMap<string, WorkerPoolReportHeld>,
  issuer: string,
): readonly WorkerPoolReportServed[] {
  return [...held.values()].flatMap((runner): WorkerPoolReportServed[] =>
    runner.report === undefined
      ? []
      : [
          {
            labels: workerPoolReportLabels(
              runner.reporter,
              runner.report.report.host,
              issuer,
            ),
            poll: runner.poll,
            atMs: runner.report.atMs,
            report: runner.report.report,
          },
        ],
  );
}

export function workerPoolReports(
  settings: WorkerPoolReportSettings,
): WorkerPoolReports {
  if (!Number.isSafeInteger(settings.runnersMax) || settings.runnersMax < 1)
    throw new RangeError("worker pool reports: runnersMax must be positive");
  if (!(settings.ageMsMax > 0))
    throw new RangeError("worker pool reports: ageMsMax must be positive");
  const held = new Map<string, WorkerPoolReportHeld>();
  const swept = (nowMs: number) => {
    workerPoolReportSwept(held, nowMs, settings.ageMsMax);
  };
  const kept = (
    reporter: WorkerPoolReporter,
    made: (
      before: WorkerPoolReportHeld | undefined,
      nowMs: number,
    ) => WorkerPoolReportHeld,
  ) => {
    const nowMs = settings.now();
    swept(nowMs);
    const before = held.get(reporter.principal);
    held.delete(reporter.principal);
    held.set(reporter.principal, made(before, nowMs));
    for (const principal of held.keys()) {
      if (held.size <= settings.runnersMax) break;
      held.delete(principal);
    }
    if (held.size > settings.runnersMax)
      throw new Error("worker pool reports: held past runnersMax");
  };
  return {
    polled: (reporter, polled) => {
      kept(reporter, (before, atMs) => ({
        ...before,
        reporter,
        poll: { ...polled, atMs },
      }));
    },
    reported: (reporter, report) => {
      kept(reporter, (before, atMs) => ({
        ...before,
        reporter,
        report: { atMs, report },
      }));
    },
    families: () => {
      swept(settings.now());
      const served = workerPoolReportServed(held, settings.issuer);
      return [
        ...workerPoolReportMachineFamilies(served),
        ...workerPoolReportCountFamilies(served),
        ...workerPoolReportHistogramFamilies(served),
        ...workerPoolReportPollFamilies(served),
      ];
    },
  };
}
