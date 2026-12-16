import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createHash } from "node:crypto";
import { idempotencyKeyDigestCurrent } from "../../src/adapters/postgres/keying.ts";
import { postgresOperationInbox } from "../../src/adapters/postgres/operationInbox.ts";
import { postgresPool } from "../../src/adapters/postgres/pool.ts";
import { asOperationId } from "../../src/interpreter/operationInbox.ts";
import { createTicketCommand } from "../../src/actor/command.ts";
import { encodeTicketCommand } from "../../src/generated/model-api.ts";
import { plainDefinitionOf } from "../actor/harness.ts";
import {
  postgresHarnessKeyVersionFirst,
  postgresHarnessKeyVersionLater,
  postgresHarnessKeying,
  postgresHarnessOpen,
  postgresHarnessProject,
  postgresHarnessSubmission,
  postgresHarnessUrl,
  type PostgresHarness,
} from "./harness.ts";

let harness: PostgresHarness;
before(async () => {
  harness = await postgresHarnessOpen();
});
after(async () => {
  await harness.close();
});

test("acceptance publishes one typed input and an idempotent retry returns it", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-idempotent",
  );
  const submission = postgresHarnessSubmission(partition, "accept-idempotent");
  assert.equal((await harness.inbox.accept(submission)).accepted, "Accepted");
  assert.equal((await harness.inbox.accept(submission)).accepted, "Original");
  assert.deepEqual(
    await harness.query(
      `SELECT ordinal, input_kind, base_priority, state FROM decision_input
      WHERE tenant=$1 AND project=$2`,
      [partition.tenant, partition.project],
    ),
    [
      {
        ordinal: "1",
        input_kind: "Operation",
        base_priority: "Ordinary",
        state: "Pending",
      },
    ],
  );
});

test("one key with a different typed command conflicts without allocating", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-conflict",
  );
  const submission = postgresHarnessSubmission(partition, "accept-conflict");
  await harness.inbox.accept(submission);
  const conflict = await harness.inbox.accept({
    ...submission,
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: { type: "RevokeTicket", value: 1 },
    },
  });
  assert.equal(conflict.accepted, "IdempotencyConflict");
  assert.deepEqual(
    await harness.query(
      `SELECT count(*)::text AS count FROM decision_input WHERE tenant=$1 AND project=$2`,
      [partition.tenant, partition.project],
    ),
    [{ count: "1" }],
  );
});

test("a key accepted before a rotation is found by its retry after it: the same command is its original and another a conflict", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-rotated",
  );
  const submission = postgresHarnessSubmission(partition, "accept-rotated");
  const accepted = await harness.inbox.accept(submission);
  assert.equal(accepted.accepted, "Accepted");
  const pool = postgresPool(postgresHarnessUrl());
  const rotated = postgresOperationInbox(
    pool,
    postgresHarnessKeying(postgresHarnessKeyVersionLater),
  );
  try {
    const retried = await rotated.accept(submission);
    assert.equal(retried.accepted, "Original");
    assert.equal(
      retried.accepted === "Original" ? retried.operation.operation : undefined,
      submission.operation,
    );
    assert.deepEqual(
      await rotated.accept({
        ...submission,
        command: {
          version: 1,
          command: "Decide",
          ticketCommand: { type: "RevokeTicket", value: 1 },
        },
      }),
      { accepted: "IdempotencyConflict" },
    );
  } finally {
    await pool.end();
  }
  assert.deepEqual(
    await harness.query(
      `SELECT key_version FROM operation WHERE tenant=$1 AND project=$2`,
      [partition.tenant, partition.project],
    ),
    [{ key_version: postgresHarnessKeyVersionFirst }],
  );
});

test("an operation keeps its key as a keyed digest alone, and no answer carries the key back", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-key-kept",
  );
  const submission = postgresHarnessSubmission(partition, "accept-key-kept");
  const unkeyed = createHash("sha256").update(submission.key).digest("hex");
  const answers = [
    await harness.inbox.accept(submission),
    await harness.inbox.accept(submission),
    await harness.inbox.operation(partition, submission.operation),
  ];
  for (const answer of answers)
    assert.doesNotMatch(JSON.stringify(answer), new RegExp(submission.key));
  const rows = await harness.query(
    `SELECT o.key_digest, row_to_json(o)::text AS operation,
            row_to_json(i)::text AS input
       FROM operation o JOIN decision_input i
         ON i.tenant=o.tenant AND i.project=o.project
        AND i.input_kind='Operation' AND i.input_id=o.operation
      WHERE o.tenant=$1 AND o.project=$2`,
    [partition.tenant, partition.project],
  );
  assert.equal(rows.length, 1);
  for (const row of rows) {
    assert.equal(
      row["key_digest"],
      idempotencyKeyDigestCurrent(
        postgresHarnessKeying(),
        { partition, authorityKind: submission.authority.kind },
        submission.key,
      ),
    );
    for (const kept of [row["operation"], row["input"]]) {
      assert.doesNotMatch(String(kept), new RegExp(submission.key));
      assert.doesNotMatch(String(kept), new RegExp(unkeyed));
    }
  }
});

test("a fenced revocation is accepted as a revocation is, and stored with its fence", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-fenced-revoke",
  );
  const submission = postgresHarnessSubmission(
    partition,
    "accept-fenced-revoke",
  );
  const accepted = await harness.inbox.accept({
    ...submission,
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: { type: "RevokeTicket", value: 1 },
      expectedRevision: 2,
    },
  });
  assert.equal(accepted.accepted, "Accepted");
  assert.deepEqual(
    await harness.query(
      `SELECT o.command_tag, o.admission, i.base_priority,
              o.command::jsonb->'expectedRevision' AS expected
         FROM operation o JOIN decision_input i
           ON i.tenant=o.tenant AND i.project=o.project
          AND i.input_kind='Operation' AND i.input_id=o.operation
        WHERE o.tenant=$1 AND o.project=$2`,
      [partition.tenant, partition.project],
    ),
    [
      {
        command_tag: "RevokeTicket",
        admission: "CorrectnessReducing",
        base_priority: "Safety",
        expected: 2,
      },
    ],
  );
});

test("ordinary work receives pre-acceptance backpressure at the soft bound", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-pressure",
  );
  const pool = postgresPool(postgresHarnessUrl());
  const inbox = postgresOperationInbox(pool, postgresHarnessKeying(), {
    agingIntervalSeconds: 300,
    ordinarySoftLimit: 1,
    mailboxHardLimit: 2,
    writerDecisionQuantum: 32,
    writerTimeQuantumMilliseconds: 250,
    backpressureRetryAfterSeconds: 2,
  });
  try {
    await inbox.accept(postgresHarnessSubmission(partition, "pressure-one"));
    const second = postgresHarnessSubmission(partition, "pressure-two");
    assert.deepEqual(await inbox.accept(second), {
      accepted: "Backpressure",
      retryAfterSeconds: 2,
    });
    assert.equal(await inbox.operation(partition, second.operation), undefined);
  } finally {
    await pool.end();
  }
});

test("concurrent acceptance gives every operation one distinct ordinal", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-concurrent",
  );
  const submissions = Array.from({ length: 8 }, (_, index) =>
    postgresHarnessSubmission(partition, `concurrent-${String(index)}`),
  );
  const outcomes = await Promise.all(
    submissions.map(async (submission) => harness.inbox.accept(submission)),
  );
  const ordinals = outcomes.map((outcome) => {
    assert.equal(outcome.accepted, "Accepted");
    return outcome.accepted === "Accepted" ? outcome.operation.ordinal : 0;
  });
  assert.deepEqual(
    [...ordinals].sort((a, b) => a - b),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
});

test("operation identity remains globally unique", async () => {
  const first = await postgresHarnessProject(
    harness.store,
    "accept-global-one",
  );
  const second = await postgresHarnessProject(
    harness.store,
    "accept-global-two",
  );
  const submission = postgresHarnessSubmission(first, "accept-global");
  await harness.inbox.accept(submission);
  await assert.rejects(
    () =>
      harness.inbox.accept({
        ...postgresHarnessSubmission(second, "accept-global-other"),
        operation: asOperationId(submission.operation),
      }),
    /operation_identity_is_never_reused/,
  );
});

test("native-action resolution is accepted only against its open versioned request", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "accept-native-fence",
  );
  const submission = postgresHarnessSubmission(partition, "native-fence");
  const fenced = {
    ...submission,
    command: {
      version: 1 as const,
      command: "ResolveNativeAction" as const,
      action: "absent-action",
      authorizingSeq: 1,
      resolution: "Resume" as const,
    },
  };
  assert.deepEqual(await harness.inbox.accept(fenced), {
    accepted: "InvalidCommand",
  });
  assert.equal(
    await harness.inbox.operation(partition, fenced.operation),
    undefined,
  );
});

test("durable command validation rejects a decision carrying a dispatch", async () => {
  assert.deepEqual(
    await harness.query("SELECT ticket_command_is_valid($1::jsonb) AS valid", [
      JSON.stringify({
        version: 1,
        command: "Decide",
        ticketCommand: {
          type: "DispatchTicket",
          value: { ticket: 1, source: 9 },
        },
      }),
    ]),
    [{ valid: false }],
  );
});

test("durable command validation rejects a raw CreateTicket", async () => {
  const release = encodeTicketCommand(
    createTicketCommand(plainDefinitionOf(1)),
  );
  assert.deepEqual(
    await harness.query("SELECT ticket_command_is_valid($1::jsonb) AS valid", [
      JSON.stringify({ version: 1, command: "Decide", ticketCommand: release }),
    ]),
    [{ valid: false }],
  );
});
