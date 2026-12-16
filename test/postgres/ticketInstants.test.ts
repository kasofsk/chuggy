import assert from "node:assert/strict";
import { test } from "node:test";

import { postgresNativeReads } from "../../src/adapters/postgres/nativeReads.ts";
import { apiRole } from "../../src/adapters/postgres/schema.ts";
import { asOperationTicketCommand } from "../../src/interpreter/projectCommand.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import type { ProjectMemory } from "../../src/interpreter/projectWriter.ts";
import { projectWriterDecide } from "../../src/interpreter/projectWriter.ts";
import { id } from "../domain/fixtures.ts";
import {
  postgresHarnessHistory,
  postgresHarnessJournal,
  postgresHarnessProject,
  postgresHarnessRolePool,
  postgresHarnessSubmission,
  postgresHarnessWriter,
} from "./harness.ts";
import { postgresReadHarness } from "./readHarness.ts";

const rig = postgresReadHarness();

const subject = id(1);

const followingDecisionsMax = 8;

async function committedAt(partition: Partition, seq: number): Promise<number> {
  const found = await rig.harness.query(
    `SELECT to_char(committed_at AT TIME ZONE 'UTC',
              'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at
       FROM journal_entry WHERE tenant=$1 AND project=$2 AND seq=$3`,
    [partition.tenant, partition.project, seq],
  );
  const at = found[0]?.["at"];
  if (typeof at !== "string")
    throw new Error(
      `ticket instants case: no entry at sequence ${String(seq)}`,
    );
  return Date.parse(at);
}

function readAt(value: string): number {
  const parsed = Date.parse(value);
  assert.ok(!Number.isNaN(parsed), `the read answered ${value}`);
  return parsed;
}

async function ticketRead(partition: Partition) {
  const found = await postgresNativeReads(rig.pool).ticket(partition, subject);
  if (found === undefined)
    throw new Error("ticket instants case: the ticket has no read");
  return found;
}

async function answered(
  partition: Partition,
  memory: ProjectMemory,
): Promise<ProjectMemory> {
  const writer = postgresHarnessWriter(rig.harness);
  let carried = memory;
  for (let decided = 0; decided < followingDecisionsMax; decided++) {
    const input = await rig.harness.discovery.next(partition, 300);
    if (input === undefined) return carried;
    const step = await projectWriterDecide(writer, carried, input);
    assert.equal(step.decided.decided, "Committed");
    carried = step.memory;
  }
  throw new Error("ticket instants case: the answers did not run out");
}

async function revoked(
  partition: Partition,
  label: string,
  memory: ProjectMemory,
): Promise<ProjectMemory> {
  const accepted = await rig.harness.inbox.accept({
    ...postgresHarnessSubmission(partition, label),
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: asOperationTicketCommand({
        type: "RevokeTicket",
        value: subject,
      }),
    },
  });
  assert.equal(accepted.accepted, "Accepted");
  return answered(partition, memory);
}

test("a ticket is dated by its release and by the entry that last moved it", async () => {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    "instants-two",
  );
  await postgresHarnessHistory(
    rig.harness,
    partition,
    "instants-two",
    postgresHarnessJournal().length,
  );
  const dispatched = await ticketRead(partition);
  assert.equal(dispatched.phase, "Work");
  assert.ok(dispatched.releasedAt !== undefined);
  assert.equal(readAt(dispatched.releasedAt), await committedAt(partition, 1));
  assert.equal(readAt(dispatched.changedAt), await committedAt(partition, 2));
  assert.equal(dispatched.sequence, 2);
});

test("the page a project is listed by carries the same two instants", async () => {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    "instants-page",
  );
  await postgresHarnessHistory(
    rig.harness,
    partition,
    "instants-page",
    postgresHarnessJournal().length,
  );
  const listed = await postgresNativeReads(rig.pool).project(partition, {
    limit: 10,
  });
  assert.equal(listed.result, "Found");
  const row = listed.result === "Found" ? listed.project.tickets[0] : undefined;
  const own = await ticketRead(partition);
  assert.equal(row?.releasedAt, own.releasedAt);
  assert.equal(row?.changedAt, own.changedAt);
});

test("a journal entry no reader can parse leaves the release undated", async () => {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    "instants-torn",
  );
  await postgresHarnessHistory(
    rig.harness,
    partition,
    "instants-torn",
    postgresHarnessJournal().length,
  );
  await rig.harness.query(
    `UPDATE journal_entry SET entry='not json'
      WHERE tenant=$1 AND project=$2 AND seq=1`,
    [partition.tenant, partition.project],
  );
  const torn = await ticketRead(partition);
  assert.equal(torn.releasedAt, undefined);
  assert.equal(readAt(torn.changedAt), await committedAt(partition, 2));
});

test("a ticket carried off the machine is dated by the entry that ended it", async () => {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    "instants-end",
  );
  const dispatched = await postgresHarnessHistory(
    rig.harness,
    partition,
    "instants-end",
    postgresHarnessJournal().length,
  );
  const released = await ticketRead(partition);
  const memory = await revoked(partition, "instants-end-revoke", dispatched);
  const moved = memory.ticketVersions.get(subject);
  assert.ok(moved !== undefined);
  const ended = await ticketRead(partition);
  assert.equal(ended.phase, "Revoked");
  assert.equal(ended.releasedAt, released.releasedAt);
  assert.notEqual(ended.changedAt, released.changedAt);
  assert.equal(ended.sequence, moved);
  assert.equal(readAt(ended.changedAt), await committedAt(partition, moved));
});

test("a release naming no number is a row the journal keeps and the read skips", async () => {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    "instants-unnumbered",
  );
  await postgresHarnessHistory(
    rig.harness,
    partition,
    "instants-unnumbered",
    postgresHarnessJournal().length,
  );
  await rig.harness.query(
    `UPDATE journal_entry
        SET entry='{"seq":1,"event":{"type":"TicketCreated","value":{"id":"one"}}}'
      WHERE tenant=$1 AND project=$2 AND seq=1`,
    [partition.tenant, partition.project],
  );
  const unnumbered = await ticketRead(partition);
  assert.equal(unnumbered.releasedAt, undefined);
  assert.equal(readAt(unnumbered.changedAt), await committedAt(partition, 2));
  const reads = postgresNativeReads(rig.pool);
  for (const order of ["Identity", "RecentActivity"] as const) {
    const listed = await reads.project(partition, { limit: 10, order });
    assert.equal(listed.result, "Found", `the page in ${order} order`);
    if (listed.result !== "Found") continue;
    assert.deepEqual(
      listed.project.tickets.map((each) => each.releasedAt),
      [undefined],
      `the page in ${order} order dates no release either`,
    );
  }
});

test("the API role reads both instants through the grant the migration makes", async () => {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    "instants-role",
  );
  await postgresHarnessHistory(
    rig.harness,
    partition,
    "instants-role",
    postgresHarnessJournal().length,
  );
  const asApi = postgresHarnessRolePool(apiRole);
  try {
    const reads = postgresNativeReads(asApi);
    const own = await reads.ticket(partition, subject);
    assert.equal(readAt(own?.changedAt ?? ""), await committedAt(partition, 2));
    assert.equal(
      readAt(own?.releasedAt ?? ""),
      await committedAt(partition, 1),
    );
    const listed = await reads.project(partition, { limit: 10 });
    assert.equal(listed.result, "Found");
    const row =
      listed.result === "Found" ? listed.project.tickets[0] : undefined;
    assert.equal(row?.releasedAt, own?.releasedAt);
    assert.equal(row?.changedAt, own?.changedAt);
  } finally {
    await asApi.end();
  }
});
