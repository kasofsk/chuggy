import type { FastifyInstance } from "fastify";

import type {
  SessionPlaneService,
  WorkerPlaneServerService,
  WorkerRunEvidencePorts,
} from "../../src/adapters/http/workerPlaneServer.ts";
import {
  workerContractFeaturesHeader,
  workerContractHeader,
} from "../../src/contract/workerContract.ts";
import type { SessionPlaneAuthority } from "../../src/interpreter/sessionPlane.ts";
import type {
  WorkerTaskPort,
  WorkerTaskRead,
} from "../../src/interpreter/workerPlane.ts";

const workerPlaneFixtureLeaseSecs = 300;

export const runTotalsBody = {
  turns: 2,
  durationMs: 10,
  durationApiMs: 5,
  tokensInput: 1,
  tokensOutput: 2,
  tokensCacheCreation: 3,
  tokensCacheRead: 4,
  costUsdMicros: 7,
  costBasis: "List",
  models: [],
  permissionDenials: 0,
} as const;

export const runContextReadingBody = {
  ordinal: 2,
  afterTurn: 7,
  cause: "Compaction",
  compaction: { trigger: "Auto", tokensBefore: 160_000, tokensAfter: 12_000 },
  window: {
    model: "claude-fixture",
    totalTokens: 12_000,
    maxTokens: 200_000,
    autoCompactThreshold: 167_000,
    categories: [
      { name: "System prompt", tokens: 3_000, kind: "Used" },
      { name: "Free space", tokens: 155_000, kind: "Free" },
      { name: "Autocompact buffer", tokens: 33_000, kind: "Buffer" },
      { name: "MCP tools", tokens: 900, kind: "Deferred" },
    ],
    memoryFiles: [{ path: "/workspace/repository/CLAUDE.md", tokens: 2_100 }],
    mcpTools: [{ server: "chuggy", name: "read_ticket", tokens: 300 }],
    systemTools: [{ name: "Bash", tokens: 1_200 }],
    systemPromptSections: [{ name: "Environment", tokens: 400 }],
    skills: {
      total: 2,
      included: 1,
      tokens: 80,
      items: [{ name: "layering", tokens: 80 }],
    },
    agents: [{ type: "Explore", tokens: 150 }],
    messages: {
      toolCalls: 2_000,
      toolResults: 4_000,
      attachments: 0,
      assistant: 1_000,
      user: 500,
      byTool: [{ name: "Bash", callTokens: 2_000, resultTokens: 4_000 }],
    },
  },
} as const;

export const runContextWindowBare = {
  model: "claude-fixture",
  totalTokens: 0,
  maxTokens: 200_000,
  categories: [],
  memoryFiles: [],
  mcpTools: [],
  systemTools: [],
  systemPromptSections: [],
  agents: [],
} as const;

export const inertRunEvidence: WorkerRunEvidencePorts = {
  configurations: { record: () => Promise.resolve("Stored") },
  transcripts: { record: () => Promise.resolve("Stored") },
  turns: {
    record: () => Promise.resolve({ recorded: "Recorded", turnsRecorded: 0 }),
  },
  totals: { record: () => Promise.resolve("Stored") },
  context: { record: () => Promise.resolve("Stored") },
  endings: { end: () => Promise.resolve(true) },
};

export const inertTasks: WorkerTaskPort = {
  work: () => Promise.resolve(undefined),
  workload: () => Promise.resolve(undefined),
  session: () => Promise.resolve(undefined),
};

export function attemptTasks(
  found: WorkerTaskRead | undefined,
): WorkerTaskPort {
  return {
    ...inertTasks,
    work: () => Promise.resolve(found),
    workload: () =>
      Promise.resolve(
        found === undefined
          ? undefined
          : { taskKind: "Work", personal: true, overridden: false },
      ),
  };
}

export function inertWorkerPlane(
  uploadBytesMax: number,
): Omit<WorkerPlaneServerService, "sessions"> {
  return {
    authority: { authenticate: () => Promise.resolve(undefined) },
    tasks: inertTasks,
    heartbeats: { heartbeat: () => Promise.resolve(true) },
    heartbeatLeaseSecs: workerPlaneFixtureLeaseSecs,
    artifacts: { store: () => Promise.resolve({ stored: "Stored" }) },
    projectArtifacts: {
      readArtifact: () => Promise.resolve({ read: "NotFound" }),
    },
    reservations: {
      reserve: () => Promise.resolve({ reserved: "Reserved" }),
    },
    reports: { report: () => Promise.resolve({ ingested: "Fenced" }) },
    runEvidence: inertRunEvidence,
    ready: () => Promise.resolve(true),
    uploadBytesMax,
  };
}

export function inertSessionPlane(
  authority: SessionPlaneAuthority,
): SessionPlaneService {
  return {
    authority,
    heartbeats: { heartbeat: () => Promise.resolve(true) },
    heartbeatLeaseSecs: workerPlaneFixtureLeaseSecs,
    references: { bind: () => Promise.resolve("Bound") },
    standings: { stand: () => Promise.resolve("Recorded") },
    ticketWakes: {
      readTicketWakes: () => Promise.resolve(undefined),
      chooseTicketWakes: () =>
        Promise.resolve({ chosen: "Recorded", wakes: {} }),
    },
    turns: { claim: () => Promise.resolve(undefined) },
    settlements: {
      answer: () => Promise.resolve("Answered"),
      fail: () => Promise.resolve("Failed"),
    },
    watches: { watched: () => Promise.resolve(undefined) },
    live: { publish: () => Promise.resolve("Published") },
    holds: { hold: () => Promise.resolve(true) },
    losses: {
      lose: () => Promise.resolve(true),
      turnFailure: () =>
        Promise.resolve({ turnFailure: undefined, sessionClosed: false }),
    },
    records: { record: () => Promise.resolve("Stored") },
    queries: {
      batches: () => Promise.resolve([]),
      streams: () => Promise.resolve([]),
    },
    store: {
      storeBatch: () => Promise.resolve({ stored: "Stored" }),
      readBatch: () => Promise.resolve({ read: "NotFound" }),
    },
    turnPollIntervalMs: 1_000,
    turnPollSecsMax: 1,
    pollsMax: 64,
  };
}

export async function taskFetched(
  plane: Pick<FastifyInstance, "inject">,
  bearer: string,
  release?: string,
  features?: string,
): Promise<{ readonly status: number; readonly body: unknown }> {
  const response = await plane.inject({
    method: "GET",
    url: "/v1/task",
    headers: {
      authorization: `Bearer ${bearer}`,
      ...(release === undefined ? {} : { [workerContractHeader]: release }),
      ...(features === undefined
        ? {}
        : { [workerContractFeaturesHeader]: features }),
    },
  });
  return {
    status: response.statusCode,
    body: JSON.parse(response.body) as unknown,
  };
}
