/**
 * The approval positions of the cycle a ticket landed through, as the API
 * reads them from a real server for what was approved for a commit: each
 * position's newest execution, whether it was answered `Approve`, its
 * destructive rule out of the ticket's pinned configuration, and where the
 * change summary it turns on was handed back.
 *
 * A ticket is brought to its approval by real decisions and the approval is
 * answered through the mailbox as a member, as `./approvalShows.test.ts` and
 * `./approvalAnswer.test.ts` build theirs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type pg from "pg";

import { postgresActionApprovals } from "../../src/adapters/postgres/actionApprovals.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import type { ActionApprovalsStore } from "../../src/interpreter/actionApprovals.ts";
import { asGitObjectId } from "../../src/interpreter/finalizer.ts";
import { asAuthoritySubject } from "../../src/interpreter/operationInbox.ts";
import { memberAuthorityKind } from "../../src/interpreter/projectAccess.ts";
import type { ProjectMemory } from "../../src/interpreter/projectWriter.ts";
import {
  approvalShowsChangesCatalog,
  approvalShowsChangesPath,
  approvalShowsRelease,
  approvalShowsDestructiveCatalog,
} from "./approvalShowsCatalog.ts";
import { postgresHarnessDrain, postgresHarnessSubmission } from "./harness.ts";
import {
  schedulerArtifact,
  schedulerIngressPool,
  schedulerPlacedAttempt,
  schedulerProject,
  schedulerReport,
  schedulerRigOpen,
  schedulerSpawnRegistered,
  type SchedulerProject,
  type SchedulerRig,
} from "./schedulerHarness.ts";

let rig: SchedulerRig;
let ingress: pg.Pool;
let store: ActionApprovalsStore;

before(async () => {
  rig = await schedulerRigOpen();
  ingress = schedulerIngressPool();
  store = postgresActionApprovals(ingress);
});

after(async () => {
  await ingress.end();
  await rig.close();
});

interface Asking {
  readonly project: SchedulerProject;
  memory: ProjectMemory;
  readonly plan: string;
}

async function drain(at: { project: SchedulerProject; memory: ProjectMemory }) {
  at.memory = (
    await postgresHarnessDrain(
      rig.harness,
      at.project.partition,
      at.memory,
      approvalShowsRelease.config,
    )
  ).memory;
}

/** The next admitted execution passed, handing back `handoffs`, and decided; returns its execution. */
async function passed(
  at: { project: SchedulerProject; memory: ProjectMemory },
  label: string,
  handoffs: readonly { path: string; digest: string; bytes: number }[] = [],
): Promise<string> {
  const placed = await schedulerPlacedAttempt(rig, at.project, label);
  const settled = await rig.store.terminalize(
    schedulerReport(placed.attempt, "Pass", handoffs),
  );
  assert.equal(settled.terminalized, "Terminalized");
  await drain(at);
  return placed.attempt.execution;
}

/** A ticket whose plan passed handing back its plan and summary, its approval asked in work cycle 1. */
async function asking(label: string, destructive: boolean): Promise<Asking> {
  const project = await schedulerProject(
    rig,
    label,
    { tasks: 1 },
    destructive ? approvalShowsDestructiveCatalog : approvalShowsChangesCatalog,
    undefined,
    undefined,
    approvalShowsRelease,
  );
  const at = { project, memory: project.memory };
  const spawned = (kind: "SpawnWork" | "SpawnEvaluation", named: string) =>
    schedulerSpawnRegistered(rig, project.partition, kind, named);
  await spawned("SpawnWork", `${label}-work`);
  await passed(at, `${label}-work`);
  await spawned("SpawnEvaluation", `${label}-plan`);
  const plan = await passed(at, `${label}-plan`, [
    schedulerArtifact("plan.txt", 5),
    schedulerArtifact(approvalShowsChangesPath, 40),
  ]);
  await spawned("SpawnEvaluation", `${label}-approval`);
  return { ...at, plan };
}

/** Answers the ticket's open approval `Approve` as a member, and decides what that leaves. */
async function approved(at: Asking): Promise<void> {
  const [open] = (await rig.harness.query(
    `SELECT action, authorizing_seq::int AS seq FROM native_action
      WHERE tenant=$1 AND project=$2 AND kind='EvaluationApproval' AND state='Open'`,
    [at.project.partition.tenant, at.project.partition.project],
  )) as readonly { action: string; seq: number }[];
  assert.ok(open !== undefined, "the approval is open");
  const accepted = await rig.harness.inbox.accept({
    ...postgresHarnessSubmission(at.project.partition, "answer-approve"),
    authority: {
      kind: memberAuthorityKind,
      subject: asAuthoritySubject("approval-person"),
    },
    command: {
      version: 1,
      command: "ResolveNativeAction",
      action: open.action,
      authorizingSeq: open.seq,
      resolution: "Approve",
    },
  });
  assert.equal(accepted.accepted, "Accepted");
  await drain(at);
}

/** The positions read of the ticket as landed through `workCycle`. */
function positionsOf(at: Asking, workCycle = 1) {
  const ticket = asTicketId(at.project.ticket);
  return store.positions(at.project.partition, [
    { ticket, commit: asGitObjectId("a".repeat(40)), workCycle },
  ]);
}

test("an approval of the landed cycle is read with its destructive rule and where its summary was handed back, and is not approved while it stands open", async () => {
  const at = await asking("positions-open", true);
  const positions = await positionsOf(at);
  const listed = positions.get(asTicketId(at.project.ticket));
  assert.equal(listed?.length, 1);
  const [position] = listed ?? [];
  assert.equal(position?.approve, false);
  assert.deepEqual(position.destructive, { approvers: "Admin" });
  assert.equal(position.approvers, "Developer");
  assert.ok(position.changesAt?.at === "Artifact");
  assert.equal(position.changesAt.artifact.execution, at.plan);
  assert.equal(position.changesAt.artifact.path, approvalShowsChangesPath);
});

test("an approval answered Approve is read as approved", async () => {
  const at = await asking("positions-approved", true);
  await approved(at);
  const [position] =
    (await positionsOf(at)).get(asTicketId(at.project.ticket)) ?? [];
  assert.equal(position?.approve, true);
  assert.deepEqual(position.destructive, { approvers: "Admin" });
});

test("an approval whose workload has no destructive rule is read with none", async () => {
  const at = await asking("positions-unruled", false);
  await approved(at);
  const [position] =
    (await positionsOf(at)).get(asTicketId(at.project.ticket)) ?? [];
  assert.equal(position?.approve, true);
  assert.equal(position.destructive, undefined);
});

test("an approval of a cycle other than the one the ticket landed through is not read", async () => {
  const at = await asking("positions-cycle", true);
  await approved(at);
  assert.deepEqual(await positionsOf(at, 2), new Map());
});

test("no landed ticket reads no position, and asks nothing", async () => {
  const at = await asking("positions-none", true);
  assert.deepEqual(await store.positions(at.project.partition, []), new Map());
});
