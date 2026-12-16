import assert from "node:assert/strict";
import { test } from "node:test";

import type pg from "pg";

import { workerPlaneRole } from "../../src/adapters/postgres/schema.ts";
import { migrations } from "../../src/adapters/postgres/schema/migrations/index.ts";
import { postgresSessionPlane } from "../../src/adapters/postgres/sessionPlane.ts";
import { postgresWorkerReportStore } from "../../src/adapters/postgres/workerPlane.ts";
import type { SessionContextOffered } from "../../src/contract/responses.ts";
import {
  asSessionBearerSecret,
  asSessionTurnId,
} from "../../src/interpreter/agentSession.ts";
import {
  asAttemptCapabilitySecret,
  asAttemptId,
  asExecutionId,
} from "../../src/interpreter/executionScheduler.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";

function currentOverloads(name: string): readonly string[] {
  const touched = new RegExp(
    `(CREATE (?:OR REPLACE )?|DROP )FUNCTION (?:IF EXISTS )?(?:public\\.)?${name}\\(([^)]*)\\)`,
    "gu",
  );
  const live = new Map<number, string>();
  for (const statement of migrations.flatMap(({ statements }) => statements))
    for (const [, verb, parameters] of statement.matchAll(touched)) {
      const arity =
        parameters?.trim() === "" ? 0 : (parameters?.split(",").length ?? 0);
      live.delete(arity);
      if (verb !== "DROP ") live.set(arity, statement);
    }
  return [...live.values()];
}

function currentDefinition(name: string): string {
  const latest = currentOverloads(name).at(-1);
  if (latest === undefined)
    throw new Error(
      `no migration creates ${name}, so there is nothing to read`,
    );
  return latest;
}

function workerResultDefinition(): string {
  const carrying = currentOverloads("submit_worker_result").filter(
    (statement) =>
      statement.includes("FROM execution_request q") &&
      !statement.includes("in_evaluated_tree"),
  );
  if (carrying.length !== 1)
    throw new Error(
      `${String(carrying.length)} live overloads of submit_worker_result carry its body`,
    );
  return carrying[0] ?? "";
}

test("the worker role can execute its boundaries and read forge installations", () => {
  const grants = migrations
    .flatMap(({ statements }) => statements)
    .flatMap((statement) => statement.split(";"))
    .map((statement) => statement.trim())
    .filter(
      (statement) =>
        statement.startsWith("GRANT") &&
        statement.endsWith("TO " + workerPlaneRole),
    );
  assert.ok(grants.length > 0);
  for (const grant of grants)
    assert.match(
      grant,
      /^GRANT (?:ALL ON FUNCTION|USAGE ON SCHEMA|SELECT ON TABLE public[.]forge_installation TO chuggy_worker_plane$)/u,
    );
  for (const name of [
    "store_worker_result_report",
    "record_worker_run_configuration",
    "record_worker_run_transcript_batch",
    "record_worker_run_turns",
    "record_worker_run_total",
    "record_worker_run_usage",
    "record_worker_run_limit",
    "read_worker_task",
    "read_worker_task_workload",
    "read_session_task",
  ])
    assert.ok(
      grants.some((grant) => grant.includes("public." + name + "(")),
      name,
    );
});

const attempt = {
  partition: { tenant: asTenantId("tenant"), project: asProjectId("project") },
  execution: asExecutionId("execution"),
  attempt: asAttemptId("attempt"),
  generation: 4,
};

function transactionalPool(
  query: (statement: unknown) => Promise<{ readonly rows: readonly unknown[] }>,
): pg.Pool {
  return {
    connect: () =>
      Promise.resolve({
        query: (statement: unknown) =>
          typeof statement === "string"
            ? Promise.resolve({ rows: [] })
            : query(statement),
        on: () => undefined,
        removeListener: () => undefined,
        release: () => undefined,
      }),
  } as unknown as pg.Pool;
}

test("every worker boundary fences against the latest recovery epoch", () => {
  const fence =
    /SELECT epoch FROM recovery_epoch\s+ORDER BY ordinal DESC LIMIT 1/u;
  for (const name of ["read_worker_attempt", "lose_worker_attempt"])
    assert.match(currentDefinition(name), fence);
  for (const overload of currentOverloads("submit_worker_result"))
    if (!fence.test(overload))
      assert.match(
        overload,
        /FROM submit_worker_result\(/u,
        "an overload without the fence delegates to the one carrying it",
      );
  assert.match(workerResultDefinition(), fence);
});

test("terminal attempts authenticate only as non-live report authority", () => {
  const boundary = currentDefinition("read_worker_attempt");
  assert.match(boundary, /a\.state IN \('Placing','Running'\)/u);
  assert.match(boundary, /e\.status IN \('Launching','Running'\)/u);
  assert.match(boundary, /a\.state='Reported' AND e\.status='Terminal'/u);
});

test("result submission follows the scheduler completion lock order", () => {
  const boundary = workerResultDefinition();
  const request = boundary.search(/FROM execution_request q[^;]*FOR UPDATE;/u);
  const execution = boundary.indexOf("FOR UPDATE OF e");
  const project = boundary.indexOf("FROM project");
  const attempt = boundary.indexOf("UPDATE execution_attempt");
  assert.ok(request >= 0 && request < execution);
  assert.ok(execution < project);
  assert.ok(project < attempt);
  assert.doesNotMatch(boundary, /FOR UPDATE OF q,e,a/u);
});

test("losing a report passes only the capability digest, generation and closed evidence", async () => {
  const statements: unknown[] = [];
  const pool = {
    query: (statement: unknown) => {
      statements.push(statement);
      return Promise.resolve({ rows: [{ ended: true }] });
    },
  } as unknown as pg.Pool;
  const store = postgresWorkerReportStore(
    pool,
    asAttemptCapabilitySecret("held"),
  );
  assert.equal(
    await store.attemptEnded(attempt, "Lost", "ManifestInvalid"),
    true,
  );
  const statement = statements[0] as {
    readonly template: readonly string[];
    readonly rawValues: readonly unknown[];
  };
  assert.match(statement.template.join(""), /lose_worker_attempt/u);
  assert.equal(statement.rawValues[1], 4);
  assert.equal(statement.rawValues[2], "ManifestInvalid");
  assert.notEqual(statement.rawValues[0], "held");
});

test("the result boundary's durable conflict stays distinct from fencing", async () => {
  const pool = transactionalPool(() =>
    Promise.resolve({
      rows: [
        {
          terminalized: "Conflicting",
          outcome: null,
          operation: null,
          incident: "incident-one",
        },
      ],
    }),
  );
  const store = postgresWorkerReportStore(
    pool,
    asAttemptCapabilitySecret("held"),
  );
  const terminalized = store.terminalize as unknown as (
    report: unknown,
  ) => Promise<unknown>;
  const result = await terminalized({
    ...attempt,
    manifest: {
      manifest: "manifest",
      schemaVersion: 1,
      digest: "d".repeat(64),
      verdict: "Pass",
      handoffs: [],
      diagnostics: [],
    },
  });
  assert.deepEqual(result, {
    terminalized: "Conflicting",
    incident: "incident-one",
  });
});

test("a source handoff crosses the worker boundary as a distinct value", async () => {
  const statements: unknown[] = [];
  const pool = transactionalPool((statement: unknown) => {
    statements.push(statement);
    return Promise.resolve({
      rows: [
        {
          terminalized: "Terminalized",
          outcome: "Passed",
          operation: "operation-one",
          incident: null,
        },
      ],
    });
  });
  const store = postgresWorkerReportStore(
    pool,
    asAttemptCapabilitySecret("held"),
  );
  await store.terminalize({
    ...attempt,
    manifest: {
      manifest: "manifest",
      schemaVersion: 2,
      digest: "d".repeat(64),
      verdict: "Pass",
      handoffs: [],
      diagnostics: [],
      source: {
        repository: "repository-one",
        ref: "refs/heads/chuggy/tickets/ticket-one/attempts/attempt-one",
        commit: "a".repeat(40),
        base: "b".repeat(40),
      },
    },
  } as never);
  const statement = statements[0] as {
    readonly template: readonly string[];
    readonly rawValues: readonly unknown[];
  };
  assert.match(statement.template.join(""), /::jsonb,\s*::jsonb/u);
  assert.equal(
    statement.rawValues[7],
    JSON.stringify({
      repository: "repository-one",
      ref: "refs/heads/chuggy/tickets/ticket-one/attempts/attempt-one",
      commit: "a".repeat(40),
      base: "b".repeat(40),
    }),
  );
});

test("a current worker result persists its report in the completion transaction", async () => {
  const statements: unknown[] = [];
  const pool = transactionalPool((statement) => {
    statements.push(statement);
    return Promise.resolve({
      rows:
        statements.length === 1
          ? [
              {
                terminalized: "Terminalized",
                outcome: "Passed",
                operation: "operation-one",
                incident: null,
              },
            ]
          : [{ stored: true }],
    });
  });
  const store = postgresWorkerReportStore(
    pool,
    asAttemptCapabilitySecret("held"),
  );
  await store.terminalize({
    ...attempt,
    manifest: {
      manifest: "manifest",
      schemaVersion: 3,
      digest: "d".repeat(64),
      verdict: "Pass",
      report: "Changed the parser and ran its focused test.",
      handoffs: [],
      diagnostics: [],
    },
  } as never);
  const stored = statements[1] as {
    readonly template: readonly string[];
    readonly rawValues: readonly unknown[];
  };
  assert.match(stored.template.join(""), /store_worker_result_report/u);
  assert.equal(
    stored.rawValues[2],
    "Changed the parser and ran its focused test.",
  );
});

const measured = {
  model: "claude-haiku-4-5",
  tokens: 48_182,
  costMicros: 38_160,
  durationMs: 5_195,
  tools: ["Bash", "Read"],
};

interface RecordedQuery {
  readonly text: string;
  readonly values: readonly unknown[];
}

function recordingPool(recorded: RecordedQuery[]): pg.Pool {
  return {
    query: (statement: RecordedQuery) => {
      recorded.push({ text: statement.text, values: statement.values });
      return Promise.resolve({ rows: [{ answered: "Answered" }] });
    },
  } as unknown as pg.Pool;
}

function only(recorded: readonly RecordedQuery[]): RecordedQuery {
  const [statement, ...rest] = recorded;
  assert.equal(
    rest.length,
    0,
    "answering a turn asked more than one statement",
  );
  if (statement === undefined)
    throw new Error("answering a turn asked nothing");
  return statement;
}

function recordedAnswer(
  recorded: RecordedQuery[],
  measurement?: typeof measured,
  readings?: readonly SessionContextOffered[],
): Promise<unknown> {
  return postgresSessionPlane(recordingPool(recorded)).answer({
    secret: asSessionBearerSecret(`chgs_${"a".repeat(32)}`),
    generation: 3,
    turn: asSessionTurnId("turn-7"),
    result: "done",
    batchFirst: 12,
    batchLast: 14,
    ...(measurement === undefined ? {} : { measured: measurement }),
    ...(readings === undefined ? {} : { readings }),
  });
}

test("a measured turn binds the five to the positions the contract declares", async () => {
  const recorded: RecordedQuery[] = [];

  assert.equal(await recordedAnswer(recorded, measured), "Answered");
  const statement = only(recorded);
  assert.match(statement.text, /answer_session_turn\(/u);
  assert.deepEqual(statement.values.slice(4), [
    12,
    14,
    measured.model,
    measured.tokens,
    measured.costMicros,
    measured.durationMs,
    measured.tools,
    null,
  ]);
});

test("a turn with nothing measured binds the five as absent together", async () => {
  const recorded: RecordedQuery[] = [];

  await recordedAnswer(recorded);

  assert.deepEqual(only(recorded).values.slice(4), [
    12,
    14,
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
});

test("a turn's readings bind as one array after the measurement, in the order the turn took them", async () => {
  const recorded: RecordedQuery[] = [];
  const readings: readonly SessionContextOffered[] = [
    {
      cause: "Compaction",
      compaction: { trigger: "Auto", tokensBefore: 160_000 },
    },
    { cause: "End" },
  ];

  await recordedAnswer(recorded, undefined, readings);

  const statement = only(recorded);
  assert.match(statement.text, /::jsonb\)::text AS answered/u);
  assert.equal(statement.values.length, 12);
  assert.deepEqual(JSON.parse(String(statement.values[11])), readings);
});
