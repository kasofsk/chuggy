import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { reportTaskTerminalCommand } from "../../src/actor/command.ts";
import { postgresNativeReads } from "../../src/adapters/postgres/nativeReads.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import { phaseOf } from "../../src/domain/phase.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import { evaluationTaskOf, workTaskIdentity } from "../../src/domain/task.ts";
import type { TaskIdentity } from "../../src/domain/generated/modelTypes.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  projectedEscalationOf,
  projectWriterDecide,
  type ProjectMemory,
} from "../../src/interpreter/projectWriter.ts";
import type { NativeActionResolution } from "../../src/interpreter/projectCommand.ts";
import { plainAuthoring } from "../actor/harness.ts";
import { id } from "../domain/fixtures.ts";
import {
  postgresHarnessCompletion,
  postgresHarnessHistory,
  postgresHarnessJournal,
  postgresHarnessProject,
  postgresHarnessReport,
  postgresHarnessReleaseSubmission,
  postgresHarnessSubmission,
  postgresHarnessWriter,
} from "./harness.ts";
import { postgresReadHarness } from "./readHarness.ts";

const subject = postgresReadHarness();

const admitsDecisionsMax = 8;

async function admitsDrain(
  partition: Partition,
  memory: ProjectMemory,
): Promise<ProjectMemory> {
  const writer = postgresHarnessWriter(subject.harness);
  let carried = memory;
  for (let drained = 0; drained < admitsDecisionsMax; drained++) {
    const input = await subject.harness.discovery.next(partition, 300);
    if (input === undefined) return carried;
    const step = await projectWriterDecide(writer, carried, input);
    if (step.decided.decided !== "Committed") {
      throw new Error(
        `native admits case: a decision was ${step.decided.decided}`,
      );
    }
    carried = step.memory;
  }
  throw new Error("native admits case: the project queue did not drain");
}

async function admitsReport(
  partition: Partition,
  memory: ProjectMemory,
  label: string,
  task: TaskIdentity,
  verdict: "Pass" | "Fail",
): Promise<ProjectMemory> {
  await postgresHarnessCompletion(
    subject.harness,
    partition,
    `operation-${label}-${randomUUID()}`,
    reportTaskTerminalCommand(
      postgresHarnessReport(memory.graph, task, verdict),
    ),
  );
  return admitsDrain(partition, memory);
}

async function admitsOffered(
  partition: Partition,
  ticket: TicketId,
): Promise<readonly (readonly NativeActionResolution[])[]> {
  const open = await postgresNativeReads(subject.pool).ticketNativeActions(
    partition,
    ticket,
  );
  if (open === undefined)
    throw new Error("native admits case: the ticket has no projection");
  return open.map((action) => action.admits);
}

async function admitsResolve(
  partition: Partition,
  memory: ProjectMemory,
  label: string,
  resolution: NativeActionResolution,
): Promise<ProjectMemory> {
  const open = (
    await postgresNativeReads(subject.pool).ticketNativeActions(
      partition,
      id(1),
    )
  )?.[0];
  if (open === undefined)
    throw new Error("native admits case: the ticket has no open action");
  const accepted = await subject.harness.inbox.accept({
    ...postgresHarnessSubmission(partition, label),
    command: {
      version: 1,
      command: "ResolveNativeAction",
      action: open.action,
      authorizingSeq: open.authorizingSequence,
      resolution,
    },
  });
  if (accepted.accepted !== "Accepted")
    throw new Error(`native admits case: the answer was ${accepted.accepted}`);
  return admitsDrain(partition, memory);
}

async function admitsDependent(
  partition: Partition,
  memory: ProjectMemory,
  label: string,
): Promise<ProjectMemory> {
  const accepted = await subject.harness.inbox.accept(
    await postgresHarnessReleaseSubmission(subject.harness, partition, label, {
      ...plainAuthoring,
      deps: new Set<number>([1]),
    }),
  );
  if (accepted.accepted !== "Accepted")
    throw new Error(`native admits case: the release was ${accepted.accepted}`);
  return admitsDrain(partition, memory);
}

test("a park offers the desk its answers and a waiting ticket is asked none", async () => {
  const label = "admits-resumability";
  const partition = await postgresHarnessProject(subject.harness.store, label);
  let memory = await postgresHarnessHistory(
    subject.harness,
    partition,
    label,
    postgresHarnessJournal().length,
  );
  for (const cycle of [1, 2, 3]) {
    memory = await admitsReport(
      partition,
      memory,
      `${label}-work-${String(cycle)}`,
      workTaskIdentity(1, cycle),
      "Pass",
    );
    memory = await admitsReport(
      partition,
      memory,
      `${label}-evaluation-${String(cycle)}`,
      evaluationTaskOf(1, cycle, 1, 1, 1),
      "Fail",
    );
  }

  const walled = ticketAt(memory.graph, id(1));
  assert.equal(phaseOf(walled.state), "Escalated");
  assert.equal(
    projectedEscalationOf(walled.state),
    "EvaluationFailureEscalated",
  );
  assert.deepEqual(await admitsOffered(partition, id(1)), [
    ["Resume", "Revoke"],
  ]);

  memory = await admitsDependent(partition, memory, `${label}-dependent`);
  memory = await admitsResolve(partition, memory, `${label}-revoke`, "Revoke");

  const stranded = ticketAt(memory.graph, id(2));
  assert.equal(phaseOf(stranded.state), "Pending");
  assert.equal(projectedEscalationOf(stranded.state), "NoEscalation");
  assert.deepEqual(await admitsOffered(partition, id(2)), []);
});
