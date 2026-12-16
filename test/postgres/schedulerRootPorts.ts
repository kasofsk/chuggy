import { githubPipelinePaths } from "../../src/adapters/forge/githubPipelines.ts";
import {
  executionSchedulerDefaults,
  silentSchedulerTelemetry,
} from "../../src/interpreter/executionScheduler.ts";
import type { ExecutionSchedulerService } from "../../src/interpreter/executionSchedulerRun.ts";
import { finalizerDefaults } from "../../src/interpreter/finalizer.ts";
import type { ProjectAccessSettings } from "../../src/interpreter/projectAccess.ts";
import { sessionSchedulerDefaults } from "../../src/interpreter/sessionScheduler.ts";
import type { SessionSchedulerService } from "../../src/interpreter/sessionSchedulerRun.ts";
import { blessedPracticeCatalog } from "../../src/interpreter/taskBriefing.ts";
import type { SessionLaunchFacts } from "../../src/interpreter/workerPoolSessions.ts";
import { ticketServiceDefaults } from "../../src/interpreter/ticketService.ts";
import { workerPoolMemoryMibDefault } from "../../src/interpreter/workerPool.ts";

export const schedulerRootService: Omit<
  ExecutionSchedulerService,
  | "store"
  | "configurations"
  | "priorWorkReports"
  | "priorEvaluationReports"
  | "failedLanding"
  | "readOnlyRepositories"
  | "northStar"
  | "dependencyDeliveries"
  | "ticketBriefs"
  | "bindings"
  | "workerPools"
  | "access"
> = {
  placement: {
    place: () => Promise.resolve({ placed: "Unavailable" }),
    cancel: () => Promise.resolve({ cancelled: "Accepted" }),
    observe: () => Promise.resolve({ observed: "Unfaulted" }),
    writeError: () => Promise.resolve({ written: "Written" }),
  },
  policy: {
    routing: {
      routes: { Work: "InCluster", Evaluation: "InCluster" },
      projectRoutes: new Map(),
    },
    profileFor: () =>
      Promise.resolve({
        resolved: "Denied",
        reason: "ExecutionProfileUnavailable",
      }),
  },
  runtimeFacts: { facts: () => Promise.resolve({ read: "Unavailable" }) },
  practices: blessedPracticeCatalog,
  pipelinePaths: githubPipelinePaths,
  workerRuntime: `registry.chuggy.internal/chuggy/worker-runtime@sha256:${"e".repeat(64)}`,
  poolMemoryMib: workerPoolMemoryMibDefault,
  config: executionSchedulerDefaults,
  ticketService: ticketServiceDefaults,
  finalizer: finalizerDefaults,
  metrics: silentSchedulerTelemetry,
};

export const schedulerRootSessions: Omit<
  SessionSchedulerService,
  "store" | "bindings"
> = {
  placement: {
    place: () => Promise.resolve({ placed: "Unavailable" }),
    cancel: () => Promise.resolve({ cancelled: "Accepted" }),
    observe: () => Promise.resolve({ observed: "Unended" }),
  },
  bearers: {
    mint: () => {
      throw new Error("the scheduler root suite mints no session bearer");
    },
  },
  policy: {
    profile: { profile: "session", runtimeVersion: "1" },
    image: "registry.invalid/session:1",
    grant: {
      tools: [],
      credentials: [],
      network: false,
      filesystem: "None",
      mayCompleteTask: false,
    },
    mirrors: {},
  },
  config: sessionSchedulerDefaults,
};

export const schedulerRootSessionLaunch: Pick<
  SessionLaunchFacts,
  "bounds" | "model" | "deadlineSecs"
> = {
  bounds: {
    mailboxPollMs: 1_000,
    idleMs: 2_000,
    resultDrainMs: 3_000,
    loadTimeoutMs: 4_000,
    turnsMax: 5,
    budgetUsd: 6,
  },
  model: "scheduler-root-model",
  deadlineSecs: 600,
};

export const schedulerRootAccess = {
  authority: "Keto",
  read: {
    readUrl: "http://127.0.0.1:1/",
    requestTimeoutMs: 1_000,
  } satisfies ProjectAccessSettings,
} as const;

export const schedulerRootWakes: { readonly wakesPerPassMax: number } = {
  wakesPerPassMax: 1,
};
