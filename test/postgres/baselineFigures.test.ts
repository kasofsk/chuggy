/**
 * Each bound and roster in `migrations/figures.ts` that the schema still
 * states is the one an installed database holds. The baseline writes them as
 * literal text, so without this read a figure and the schema could disagree
 * while every suite naming the figure stayed green.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import type pg from "pg";
import {
  agentAccountCredentialHoldsFunction,
  agentAccountCredentialKeptFunction,
  agentAccountCredentialOffFunction,
  agentAccountCredentialRetireFunction,
  agentAccountPauseHoldingFunction,
  projectDeleteFunction,
  projectDeletionHoldsFunction,
} from "../../src/adapters/postgres/schema.ts";
import {
  accessTokenNameCharsMaxAt212,
  agentAccountCredentialOffSecsAt191,
  agentAccountCredentialsKeptMaxAt163,
  agentAccountCredentialsOffMaxAt191,
  agentAccountRunnerPolledSecsMaxAt170,
  agentAccountRunnerPolledSecsMaxAt171,
  attemptInvocationBytesMax,
  leadObservationTokensPerDecisionAt011,
  projectDeletionHoldingsAt222,
  projectDeletionRelationsAt222,
  sessionAttemptInvocationBytesMax,
  tenantDisplayNameCharsMaxAt186,
  ticketReadFunctionsAt103,
} from "../../src/adapters/postgres/schema/migrations/figures.ts";
import { migratedDatabase } from "./migrationHarness.ts";

/** Every figure `pattern` captures in `text`, of which there must be one at least. */
function baselineFiguresCaptured(
  text: string,
  pattern: RegExp,
  figure: string,
): number[] {
  const captured = [...text.matchAll(pattern)].map((match) => Number(match[1]));
  assert.ok(captured.length > 0, `${figure} is stated where it is read`);
  return captured;
}

async function baselineFiguresConstraint(
  subject: pg.Pool,
  relation: string,
  constraint: string,
): Promise<string> {
  const found = await subject.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(c.oid) AS definition
       FROM pg_constraint c
      WHERE c.conrelid = $1::regclass AND c.conname = $2`,
    [relation, constraint],
  );
  const definition = found.rows[0]?.definition;
  assert.ok(definition !== undefined, `${constraint} is installed`);
  return definition;
}

async function baselineFiguresBody(
  subject: pg.Pool,
  signature: string,
): Promise<string> {
  const found = await subject.query<{ body: string }>(
    "SELECT prosrc AS body FROM pg_proc WHERE oid = $1::regprocedure",
    [signature],
  );
  const body = found.rows[0]?.body;
  assert.ok(body !== undefined, `${signature} is installed`);
  return body;
}

test("every column bound a figure names is the one its check holds", async () => {
  await migratedDatabase("baseline_figure_checks", async (subject) => {
    for (const [figure, value, relation, constraint, pattern] of [
      [
        "leadObservationTokensPerDecisionAt011",
        leadObservationTokensPerDecisionAt011,
        "session_turn",
        "session_turn_text_is_bounded",
        /\blength\(input\) <= (\d+)/gu,
      ],
      [
        "attemptInvocationBytesMax",
        attemptInvocationBytesMax,
        "execution_attempt",
        "execution_attempt_invocation_is_bounded",
        /octet_length\(\(invocation\)::text\) <= (\d+)/gu,
      ],
      [
        "sessionAttemptInvocationBytesMax",
        sessionAttemptInvocationBytesMax,
        "session_attempt",
        "session_attempt_invocation_is_bounded",
        /octet_length\(\(invocation\)::text\) <= (\d+)/gu,
      ],
      [
        "tenantDisplayNameCharsMaxAt186",
        tenantDisplayNameCharsMaxAt186,
        "tenant",
        "tenant_display_name_is_bounded",
        /char_length\(display_name\) <= (\d+)/gu,
      ],
      [
        "accessTokenNameCharsMaxAt212",
        accessTokenNameCharsMaxAt212,
        "operation",
        "operation_via_token_name_is_bounded",
        /char_length\(via_token_name\) <= (\d+)/gu,
      ],
    ] as const) {
      const definition = await baselineFiguresConstraint(
        subject,
        relation,
        constraint,
      );
      for (const held of baselineFiguresCaptured(definition, pattern, figure))
        assert.equal(held, value, `${constraint} holds ${figure}`);
    }
  });
});

test("every function bound a figure names is the one its body holds", async () => {
  await migratedDatabase("baseline_figure_bodies", async (subject) => {
    for (const [figure, value, signature, pattern] of [
      [
        "agentAccountCredentialsKeptMaxAt163",
        agentAccountCredentialsKeptMaxAt163 - 1,
        `public.${agentAccountCredentialKeptFunction}(text, text, text)`,
        /FROM held\)\s+- (\d+), 0\)/gu,
      ],
      [
        "agentAccountRunnerPolledSecsMaxAt170",
        agentAccountRunnerPolledSecsMaxAt170,
        `public.${agentAccountPauseHoldingFunction}(text, text)`,
        /last_polled_at>now\(\)-make_interval\(secs=>(\d+)\)/gu,
      ],
      [
        "agentAccountRunnerPolledSecsMaxAt171",
        agentAccountRunnerPolledSecsMaxAt171,
        `public.${agentAccountCredentialRetireFunction}(text, text, text)`,
        /last_polled_at>now\(\)-make_interval\(secs=>(\d+)\)/gu,
      ],
      [
        "agentAccountCredentialOffSecsAt191",
        agentAccountCredentialOffSecsAt191,
        `public.${agentAccountCredentialHoldsFunction}(text, text)`,
        /now\(\)\+make_interval\(secs=>(\d+)\)/gu,
      ],
      [
        "agentAccountCredentialsOffMaxAt191",
        agentAccountCredentialsOffMaxAt191,
        `public.${agentAccountCredentialOffFunction}(text, text, text)`,
        /\)\s+>= (\d+) THEN/gu,
      ],
    ] as const) {
      const body = await baselineFiguresBody(subject, signature);
      for (const held of baselineFiguresCaptured(body, pattern, figure))
        assert.equal(held, value, `${signature} holds ${figure}`);
    }
  });
});

test("every function a ticket read joins per ticket is estimated at one row", async () => {
  await migratedDatabase("baseline_figure_rows", async (subject) => {
    for (const signature of ticketReadFunctionsAt103) {
      const found = await subject.query<{ rows: number }>(
        "SELECT prorows::float8 AS rows FROM pg_proc WHERE oid = $1::regprocedure",
        [signature],
      );
      assert.deepEqual(found.rows, [{ rows: 1 }], signature);
    }
  });
});

test("a project's deletion reads the holdings and empties the relations its rosters name, in their order", async () => {
  await migratedDatabase("baseline_figure_rosters", async (subject) => {
    const holds = await baselineFiguresBody(
      subject,
      `public.${projectDeletionHoldsFunction}(text, text)`,
    );
    assert.deepEqual(
      [
        ...holds.matchAll(
          /FROM public\.(\w+) h WHERE h\.tenant=p\.tenant AND h\.project=p\.project\) THEN '(\w+)'/gu,
        ),
      ].map(([, relation, holding]) => [holding, relation]),
      Object.entries(projectDeletionHoldingsAt222),
    );
    const deletion = await baselineFiguresBody(
      subject,
      `public.${projectDeleteFunction}(text, text)`,
    );
    assert.deepEqual(
      [
        ...deletion.matchAll(
          /DELETE FROM public\.(\w+) d WHERE d\.tenant=in_tenant AND d\.project=in_project;/gu,
        ),
      ].map(([, relation]) => relation),
      projectDeletionRelationsAt222,
    );
  });
});
