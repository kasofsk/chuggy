/**
 * Two copies of the ticket service over one database, which take no service
 * lease: each project's turn is fenced by the project's own, so an input is
 * journaled once whichever copy decides it, including when the copy that took
 * it first is stopped mid-turn and the other takes the project over, and the
 * first's turn then goes on to commit late.
 *
 * THE TURN IS THE REAL ONE over the real store, under the writer's own role;
 * the copy stopped mid-turn is held once it has taken the project and loaded
 * its journal, before it commits what it decided.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { ticketServiceRunOnce } from "../../src/interpreter/ticketServiceRun.ts";
import type { OwnerId } from "../../src/interpreter/projectStore.ts";
import {
  postgresHarnessExpire,
  postgresHarnessOpen,
  postgresHarnessOwner,
  postgresHarnessProject,
  postgresHarnessReleaseSubmission,
  postgresHarnessWriter,
  type PostgresHarness,
} from "./harness.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";

let harness: PostgresHarness;
before(async () => {
  harness = await postgresHarnessOpen();
});
after(async () => {
  await harness.close();
});

/** The bounds each copy runs a pass under. */
const runtimeConfig = { projectsPerPassMax: 8, projectLeaseSeconds: 60 };

/** A commit the first copy to reach it is held at until `release`, and every later one passes. */
function heldCommit(): {
  readonly reached: Promise<void>;
  readonly release: () => void;
  readonly hold: () => Promise<void>;
} {
  let reach = (): void => undefined;
  let release = (): void => undefined;
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let taken = false;
  return {
    reached,
    release,
    hold: () => {
      if (taken) return Promise.resolve();
      taken = true;
      reach();
      return released;
    },
  };
}

/** One copy's pass, under `owner`, each commit it makes first passing `before` and recorded into `answers`. */
function copyOf(
  owner: OwnerId,
  before: () => Promise<void>,
  answers: string[],
) {
  const writer = postgresHarnessWriter(harness);
  return () =>
    ticketServiceRunOnce(
      {
        domain: writer.config,
        rework: writer.rework,
        discovery: harness.discovery,
        decisions: {
          ...writer.decisions,
          decide: async (decision) => {
            await before();
            const decided = await writer.decisions.decide(decision);
            answers.push(decided.decided);
            return decided;
          },
        },
        projects: writer.store,
        executionSources: writer.executionSources,
        ticketBriefs: writer.ticketBriefs,
        projectArtifacts: writer.projectArtifacts,
        dependencyPinning: writer.dependencyPinning,
        owner,
        monotonicNow: () => 0,
      },
      runtimeConfig,
    );
}

/** How many entries the project's journal holds, and the state of every input decided into it. */
async function journaled(partition: Partition): Promise<{
  readonly entries: number;
  readonly inputs: readonly string[];
}> {
  const [counted] = (await harness.query(
    `SELECT count(*)::int AS entries FROM journal_entry WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project],
  )) as readonly { entries: number }[];
  const inputs = (await harness.query(
    `SELECT state FROM decision_input WHERE tenant=$1 AND project=$2 ORDER BY input_id`,
    [partition.tenant, partition.project],
  )) as readonly { state: string }[];
  return {
    entries: counted?.entries ?? -1,
    inputs: inputs.map((row) => row.state),
  };
}

for (const shared of [true, false]) {
  const owners = shared ? "one owner" : "an owner each";
  test(`two copies under ${owners} journal an input once when the first is stopped mid-turn and commits late`, async () => {
    const label = shared ? "copies-shared" : "copies-own";
    const partition = await postgresHarnessProject(harness.store, label);
    await harness.inbox.accept(
      await postgresHarnessReleaseSubmission(harness, partition, label),
    );
    const firstOwner = postgresHarnessOwner(`${label}-first`);
    const held = heldCommit();
    const firstAnswers: string[] = [];
    const secondAnswers: string[] = [];
    const first = copyOf(firstOwner, held.hold, firstAnswers);
    const second = copyOf(
      shared ? firstOwner : postgresHarnessOwner(`${label}-second`),
      () => Promise.resolve(),
      secondAnswers,
    );
    const firstPass = first();
    await held.reached;

    if (!shared) {
      assert.equal((await second()).activated, 0);
      assert.deepEqual((await journaled(partition)).entries, 0);
      await postgresHarnessExpire(harness, partition);
    }
    const taken = await second();
    assert.equal(taken.activated, 1);
    const decided = await journaled(partition);
    assert.equal(decided.entries, 1);
    assert.deepEqual(decided.inputs, ["Journaled"]);

    held.release();
    await firstPass;
    await second();
    assert.deepEqual(await journaled(partition), decided);
    assert.deepEqual(secondAnswers, ["Committed"]);
    assert.equal(firstAnswers.length, 1);
    assert.notEqual(firstAnswers[0], "Committed");
  });
}
