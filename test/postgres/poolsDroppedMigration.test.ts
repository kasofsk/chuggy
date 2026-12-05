/**
 * 222 is taken over a database holding pools, their tokens, owner fallbacks
 * and pinned executions, and leaves none of their relations, the pin's column,
 * or a `WorkerPool` holding, while every other row of the projects stands.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import type pg from "pg";

import { postgresMigrate } from "../../src/adapters/postgres/pool.ts";
import { migration222 } from "../../src/adapters/postgres/schema/migrations/222-pools-dropped.ts";
import { migratedBefore, migrationDatabase } from "./migrationHarness.ts";

const dropped = [
  "worker_pool",
  "worker_pool_registration_token",
  "project_owner_fallback",
];

const pins = { unpinned: null, strict: "Strict", preferred: "Preferred" };

/** An execution of the project's ticket `ticket`, pinned `pin`. */
function executionPinned(
  ticket: number,
  name: string,
  pin: string | null,
): string {
  const at = String(ticket);
  return `
  INSERT INTO execution_request
    (tenant,project,request,authorizing_seq,effect_position,ticket,ticket_version,
     kind,capacity_account,configuration_revision,configuration_digest,
     input_bundle,input_bundle_digest)
  VALUES('tenant','project','request-${name}',${at},0,${at},${at},'SpawnWork',
         'account','revision','digest','bundle',repeat('b',64));
  INSERT INTO execution
    (tenant,project,execution,ticket,task,source_request,account,cluster,
     configuration_revision,configuration_digest,requirement_identity,requirement_value,
     requirement_digest,requirement_source,platform_default_version,status,owner,owner_fallback)
  VALUES('tenant','project','execution-${name}',${at},1,'request-${name}','account','cluster',
         'revision','digest','execution-${name}','{}'::jsonb,
         'digest','TicketDefault',1,'Queued','member',${pin === null ? "NULL" : `'${pin}'`});`;
}

/** A pool, a token and a fallback for `project`. */
function poolSeeded(project: string): string {
  return `
  INSERT INTO project(tenant,project,lifecycle) VALUES('tenant','${project}','Active');
  INSERT INTO worker_pool(tenant,project,pool,principal,client_id,class)
  VALUES('tenant','${project}','pool','principal-${project}','client-${project}','Dedicated');
  INSERT INTO worker_pool_registration_token(token_digest,tenant,project,expires_at)
  VALUES(md5('${project}')||md5('${project}'),'tenant','${project}',now()+interval '1 day');
  INSERT INTO project_owner_fallback(tenant,project,fallback,set_by_kind,set_by_subject,set_at)
  VALUES('tenant','${project}','Preferred','Member','member',now());`;
}

const seeded = `
  SET session_replication_role=replica;
  INSERT INTO tenant(tenant,display_name) VALUES('tenant','tenant');
  ${poolSeeded("project")}
  ${poolSeeded("unrun")}
  ${Object.entries(pins)
    .map(([name, pin], index) => executionPinned(index + 1, name, pin))
    .join("\n")}
  SET session_replication_role=origin;`;

/** Every row naming the tenant's projects in a relation 222 keeps, each execution without its pin. */
async function rowsKept(subject: pg.Pool): Promise<Record<string, unknown>> {
  const relations = (
    await subject.query<{ relation: string }>(
      `SELECT c.table_name AS relation FROM information_schema.columns c
        WHERE c.table_schema='public' AND c.column_name IN ('tenant','project')
          AND c.table_name <> ALL($1::text[])
          AND EXISTS(SELECT 1 FROM information_schema.tables t
                      WHERE t.table_schema='public' AND t.table_name=c.table_name
                        AND t.table_type='BASE TABLE')
        GROUP BY c.table_name HAVING count(*) = 2
        ORDER BY 1`,
      [dropped],
    )
  ).rows.map((row) => row.relation);
  const kept: Record<string, unknown> = {};
  for (const relation of relations) {
    const rows = (
      await subject.query<{ row: Record<string, unknown> }>(
        `SELECT to_jsonb(r) - 'owner_fallback' AS row FROM public.${relation} r
          WHERE r.tenant='tenant' ORDER BY to_jsonb(r)::text`,
      )
    ).rows.map((row) => row.row);
    if (rows.length > 0) kept[relation] = rows;
  }
  return kept;
}

async function relationsStanding(subject: pg.Pool): Promise<unknown> {
  return (
    await subject.query(
      `SELECT r AS relation FROM unnest($1::text[]) r
        WHERE to_regclass('public.' || r) IS NOT NULL ORDER BY 1`,
      [dropped],
    )
  ).rows;
}

async function pinColumn(subject: pg.Pool): Promise<unknown> {
  return (
    await subject.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='execution'
          AND column_name='owner_fallback'`,
    )
  ).rows;
}

async function holds(subject: pg.Pool, project: string): Promise<unknown> {
  return (
    await subject.query<{ held: string[] }>(
      "SELECT project_deletion_holds('tenant',$1) AS held",
      [project],
    )
  ).rows[0]?.held;
}

test("222 is taken over pools, tokens, fallbacks and pinned executions, drops their relations and the pin, keeps every other row, and deletes a project a pool alone held", async () => {
  await migrationDatabase("pools_dropped", async (subject) => {
    await migratedBefore(subject, migration222.version);
    await subject.query(seeded);

    assert.deepEqual(await relationsStanding(subject), [
      { relation: "project_owner_fallback" },
      { relation: "worker_pool" },
      { relation: "worker_pool_registration_token" },
    ]);
    for (const relation of dropped)
      assert.equal(
        (await subject.query(`SELECT 1 FROM ${relation}`)).rowCount,
        2,
        relation,
      );
    assert.deepEqual(
      (
        await subject.query(
          "SELECT execution, owner_fallback FROM execution ORDER BY execution",
        )
      ).rows,
      [
        { execution: "execution-preferred", owner_fallback: "Preferred" },
        { execution: "execution-strict", owner_fallback: "Strict" },
        { execution: "execution-unpinned", owner_fallback: null },
      ],
    );
    assert.deepEqual(await holds(subject, "unrun"), ["WorkerPool"]);
    assert.deepEqual(await holds(subject, "project"), [
      "Execution",
      "WorkerPool",
    ]);
    const keptBefore = await rowsKept(subject);
    assert.equal(
      (keptBefore["execution"] as unknown[] | undefined)?.length,
      Object.keys(pins).length,
    );

    assert.ok((await postgresMigrate(subject)).includes(migration222.version));

    assert.deepEqual(await relationsStanding(subject), []);
    assert.deepEqual(await pinColumn(subject), []);
    assert.deepEqual(await rowsKept(subject), keptBefore);
    assert.equal(
      (
        await subject.query(
          `SELECT 1 FROM pg_proc WHERE proname='project_deletion_holds'
              AND prosrc LIKE '%WorkerPool%'`,
        )
      ).rowCount,
      0,
    );
    assert.deepEqual(await holds(subject, "project"), ["Execution"]);
    assert.deepEqual(await holds(subject, "unrun"), []);
    assert.deepEqual(
      (
        await subject.query(
          "SELECT outcome, held FROM delete_unrun_project('tenant','unrun')",
        )
      ).rows,
      [{ outcome: "Deleted", held: [] }],
    );
    assert.equal(
      (
        await subject.query(
          "SELECT 1 FROM project WHERE tenant='tenant' AND project='unrun'",
        )
      ).rowCount,
      0,
    );
  });
});
