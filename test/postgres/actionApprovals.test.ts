/**
 * The binding declaring an action and the tickets landed in it, as the API
 * reads them from a real server for what was approved for a commit.
 *
 * A project is brought to finalization by real decisions and its permit is
 * promoted as the finalizer, as `./actionReach.test.ts` brings its own, so a
 * ticket is listed from rows the relations admit. The reads are made as the
 * API, through the store the route is composed over.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type pg from "pg";

import { postgresActionApprovals } from "../../src/adapters/postgres/actionApprovals.ts";
import { postgresActionObservations } from "../../src/adapters/postgres/actionObservation.ts";
import { postgresFinalizer } from "../../src/adapters/postgres/finalizer.ts";
import { postgresProjectRepositoryRetirement } from "../../src/adapters/postgres/repositoryBinding.ts";
import {
  apiRole,
  configurationImporterRole,
  repositoryActionImportFunction,
  ticketLandedCommitReadFunction,
} from "../../src/adapters/postgres/schema.ts";
import type { BriefFinalizationMode } from "../../src/contract/rosters.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import type { ActionApprovalsStore } from "../../src/interpreter/actionApprovals.ts";
import type { ActionReporterName } from "../../src/interpreter/actionReport.ts";
import {
  asFinalizationAttemptId,
  asGitObjectId,
  asRepositoryId,
} from "../../src/interpreter/finalizer.ts";
import {
  asProjectId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import type { RepositoryActionId } from "../../src/interpreter/repositoryAction.ts";
import {
  finalizerBindRepository,
  finalizerBriefFinalizationTarget,
  finalizerClaim,
  finalizerCommit,
  finalizerDigest,
  finalizerDrain,
  finalizerIdentity,
  finalizerPrepare,
  finalizerProject,
  finalizerPromote,
  finalizerReworked,
  finalizerRigOpen,
  type FinalizerProject,
  type FinalizerRig,
} from "./finalizerHarness.ts";
import { postgresHarnessRolePool } from "./harness.ts";

let rig: FinalizerRig;
let apiPool: pg.Pool;
let importerPool: pg.Pool;
let store: ActionApprovalsStore;
before(async () => {
  rig = await finalizerRigOpen();
  apiPool = postgresHarnessRolePool(apiRole);
  importerPool = postgresHarnessRolePool(configurationImporterRole);
  store = postgresActionApprovals(apiPool);
});
after(async () => {
  await importerPool.end();
  await apiPool.end();
  await rig.close();
});

const publish = "publish" as RepositoryActionId;

/** Declares `publish` in the project's repository as the importer. */
async function declares(project: FinalizerProject): Promise<void> {
  const { partition } = project;
  const imported = await importerPool.query<{ imported: string }>(
    `SELECT ${repositoryActionImportFunction}($1,$2,$3,$4,$5,$6::text[],$7::text[]) AS imported`,
    [
      partition.tenant,
      partition.project,
      project.repository,
      project.epoch,
      finalizerCommit(),
      [publish],
      ["Publish it"],
    ],
  );
  assert.equal(imported.rows[0]?.imported, "Imported");
}

/** A project at finalization under `mode` after `reworks` reworks, its repository declaring `publish`, its permit promoted; answers the candidate it promoted. */
async function promoted(
  label: string,
  mode: BriefFinalizationMode,
  named?: Partition,
  reworks = 0,
): Promise<{ readonly project: FinalizerProject; readonly candidate: string }> {
  const project = await finalizerProject(rig, label, undefined, reworks, named);
  await finalizerBriefFinalizationTarget(
    rig,
    project.partition,
    project.ticket,
    "refs/heads/main",
    mode,
  );
  await declares(project);
  const attempt = await finalizerPromote(rig, project, label);
  return { project, candidate: await candidateOf(project, attempt) };
}

/** The commit one attempt of the project built. */
async function candidateOf(
  project: FinalizerProject,
  attempt: string,
): Promise<string> {
  const [row] = await rig.harness.query(
    `SELECT candidate_commit FROM finalization_attempt
      WHERE tenant=$1 AND project=$2 AND attempt=$3`,
    [project.partition.tenant, project.partition.project, attempt],
  );
  return String(row?.["candidate_commit"]);
}

/** A failed attempt at the project's request, concluded as needing work and decided, which reworks the ticket into its next landing. */
async function reworkedAfterFailing(
  project: FinalizerProject,
  label: string,
): Promise<FinalizerProject> {
  const failed = await finalizerPrepare(rig, project, `${label}-failed`, {
    outcome: "Failed",
    failureKind: "MergeConflict",
  });
  const submitted = await postgresFinalizer(rig.pool).submitResult({
    claim: await finalizerClaim(rig, project, finalizerIdentity("owner")),
    attempt: asFinalizationAttemptId(failed),
    conclusion: { outcome: "FinalizationNeedsWork", kind: "MergeConflict" },
  });
  assert.equal(submitted.submitted, "Submitted");
  const drained = await finalizerDrain(
    rig.harness,
    project.partition,
    project.memory,
  );
  assert.deepEqual(drained.decided, ["Committed"]);
  return finalizerReworked(rig, project, drained.memory, label);
}

/** The commit `read_ticket_landed_commit` says the project's ticket landed at, as the API reads it. */
async function ticketLandedAt(
  project: FinalizerProject,
): Promise<string | undefined> {
  const found = await apiPool.query<{ repository_commit: string }>(
    `SELECT repository_commit FROM ${ticketLandedCommitReadFunction}($1,$2,$3)`,
    [project.partition.tenant, project.partition.project, project.ticket],
  );
  return found.rows[0]?.repository_commit;
}

/** Writes the row a change proposal leaves over the project's promoted permit, the forge's answer to its create, and each of `then`. */
async function proposed(
  project: FinalizerProject,
  status: string,
  mergeCommit: string | undefined,
  ...then: readonly (readonly [string, ...unknown[]])[]
): Promise<void> {
  const key = [
    project.partition.tenant,
    project.partition.project,
    project.request,
  ];
  await rig.as(
    `INSERT INTO finalization_change_proposal
       (tenant,project,request,permit,proposal_request,head_ref,head_commit,
        base_ref,base_commit,title,body,attempts)
     SELECT a.tenant,a.project,a.request,p.permit,$4,'refs/heads/chuggy/ticket',
            a.candidate_commit,'refs/heads/main',$5,'ticket: propose it','propose it',1
       FROM finalization_attempt a
       JOIN commit_permit p
         ON p.tenant=a.tenant AND p.project=a.project AND p.attempt=a.attempt
      WHERE a.tenant=$1 AND a.project=$2 AND a.request=$3`,
    [...key, finalizerDigest(), finalizerCommit()],
  );
  const said = (standing: string, merged?: string) =>
    JSON.stringify({
      title: "ticket: propose it",
      body: "propose it",
      status: standing,
      ...(merged === undefined ? {} : { mergeCommit: merged }),
    });
  for (const [assignments, ...values] of [
    [
      "creation=$4, creation_evidence=$5::jsonb",
      "Created",
      said(status, mergeCommit),
    ] as const,
    ...then.map(([assignments, ...values]) => [
      assignments,
      ...values.map((value) =>
        value === "merged-evidence" ? said("Merged", mergeCommit) : value,
      ),
    ]),
  ])
    await rig.as(
      `UPDATE finalization_change_proposal SET ${String(assignments)}
        WHERE tenant=$1 AND project=$2 AND request=$3`,
      [...key, ...values],
    );
}

/** The project's work cycle its finalization request was made in, as whoever migrated reads it. */
async function workCycleOf(project: FinalizerProject): Promise<number> {
  const [row] = await rig.harness.query(
    `SELECT work_cycle::int AS cycle FROM finalization_request
      WHERE tenant=$1 AND project=$2 AND request=$3`,
    [project.partition.tenant, project.partition.project, project.request],
  );
  return Number(row?.["cycle"]);
}

function landedIn(project: FinalizerProject, count = 8) {
  return store.landed(
    project.partition,
    asRepositoryId(project.repository),
    count,
  );
}

test("a ticket landed by a push is listed in the repository declaring the action, at its commit and through the cycle its request was made in", async () => {
  const { project, candidate } = await promoted("approvals-push", "Push");
  assert.deepEqual(await landedIn(project), [
    {
      ticket: asTicketId(project.ticket),
      commit: asGitObjectId(candidate),
      workCycle: await workCycleOf(project),
    },
  ]);
  assert.deepEqual(await landedIn(project, 0), []);
});

test("a ticket whose landing only proposes is not listed, however its pull request was merged after", async () => {
  const { project } = await promoted("approvals-proposes", "PullRequest");
  await proposed(project, "Merged", finalizerCommit());
  assert.deepEqual(await landedIn(project), []);
});

test("a ticket whose landing merges is listed at the merge, read afterwards as made by whoever made it", async () => {
  const { project } = await promoted("approvals-merges", "PullRequestMerge");
  const merge = finalizerCommit();
  await proposed(project, "Open", merge, [
    "merge_attempts=1, merge_reading='Accepted', merge_reading_evidence=$4::jsonb, merge_readings=1",
    "merged-evidence",
  ]);
  const [listed] = await landedIn(project);
  assert.equal(listed?.commit, merge);
});

test("a ticket is listed for its own project alone", async () => {
  const { project } = await promoted("approvals-apart", "Push");
  const beside = await promoted("approvals-beside", "Push", {
    tenant: project.partition.tenant,
    project: asProjectId(`project-approvals-${randomUUID()}`),
  });
  assert.equal(beside.project.ticket, project.ticket);
  assert.deepEqual(
    await store.landed(
      beside.project.partition,
      asRepositoryId(project.repository),
      8,
    ),
    [],
  );
  assert.equal((await landedIn(project)).length, 1);
});

test("a ticket is listed through its own project's cycle, though another project's ticket of the same number landed under a later authorization", async () => {
  const { project, candidate } = await promoted("approvals-own-cycle", "Push");
  const beside = await promoted(
    "approvals-own-cycle-beside",
    "Push",
    {
      tenant: project.partition.tenant,
      project: asProjectId(`project-approvals-${randomUUID()}`),
    },
    1,
  );
  assert.equal(beside.project.ticket, project.ticket);
  assert.ok(beside.project.authorizingSeq > project.authorizingSeq);
  assert.equal(await workCycleOf(project), 1);
  assert.equal(await workCycleOf(beside.project), 2);
  assert.deepEqual(await landedIn(project), [
    {
      ticket: asTicketId(project.ticket),
      commit: asGitObjectId(candidate),
      workCycle: 1,
    },
  ]);
});

test("a ticket is listed through the cycle of the landing its commit was taken from, past a later one that promoted nothing, and through the later one once it does", async () => {
  const { project, candidate } = await promoted("approvals-cycles", "Push");
  const second = await reworkedAfterFailing(project, "approvals-cycles");
  await finalizerPrepare(rig, second, "approvals-cycles-second-failed", {
    outcome: "Failed",
    failureKind: "MergeConflict",
  });
  assert.equal(await workCycleOf(second), 2);
  assert.equal(await ticketLandedAt(project), candidate);
  assert.deepEqual(await landedIn(project), [
    {
      ticket: asTicketId(project.ticket),
      commit: asGitObjectId(candidate),
      workCycle: 1,
    },
  ]);
  const later = await candidateOf(
    second,
    await finalizerPromote(rig, second, "approvals-cycles-second"),
  );
  assert.equal(await ticketLandedAt(second), later);
  assert.deepEqual(await landedIn(second), [
    {
      ticket: asTicketId(second.ticket),
      commit: asGitObjectId(later),
      workCycle: 2,
    },
  ]);
});

test("a ticket with attempts in two repositories is listed in the one it landed in alone", async () => {
  const { project, candidate } = await promoted("approvals-moved", "Push");
  const other = {
    ...project,
    repository: await finalizerBindRepository(
      rig,
      project.partition,
      "approvals-moved-other",
    ),
  };
  await finalizerPrepare(rig, other, "approvals-moved-other", {
    outcome: "Failed",
    failureKind: "PreparationFailed",
  });
  assert.deepEqual(await landedIn(other), [], "attempted there, landed here");
  assert.equal((await landedIn(project))[0]?.commit, candidate);
  await finalizerPromote(rig, other, "approvals-moved-again");
  assert.deepEqual(await landedIn(project), [], "landed there since");
  assert.equal((await landedIn(other)).length, 1);
});

test("the binding declaring an action is read with the commit of its newest success, and an action no live binding of the project declares is read as nothing", async () => {
  const { project } = await promoted("approvals-declared", "Push");
  const binding = {
    partition: project.partition,
    repository: asRepositoryId(project.repository),
    recoveryEpoch: project.epoch,
  };
  assert.deepEqual(await store.declared(project.partition, publish), {
    repository: binding,
  });
  const observations = postgresActionObservations(apiPool);
  const reporter = "rig-build" as ActionReporterName;
  for (const [commit, outcome] of [
    ["a", "Succeeded"],
    ["b", "Succeeded"],
    ["c", "Failed"],
  ] as const)
    await observations.record({
      partition: project.partition,
      action: publish,
      reporter,
      report: { commit: asGitObjectId(commit.repeat(40)), outcome },
    });
  assert.deepEqual(await store.declared(project.partition, publish), {
    repository: binding,
    success: "b".repeat(40),
  });
  assert.equal(
    await store.declared(project.partition, "deploy" as RepositoryActionId),
    undefined,
  );
  assert.equal(
    await store.declared(
      { ...project.partition, project: asProjectId("elsewhere") },
      publish,
    ),
    undefined,
  );
});

test("a repository since retired declares nothing and lists nothing", async () => {
  const { project } = await promoted("approvals-retired", "Push");
  const retired = await postgresProjectRepositoryRetirement(apiPool).retire({
    partition: project.partition,
    repository: asRepositoryId(project.repository),
  });
  assert.equal(retired.outcome, "Retired");
  assert.equal(await store.declared(project.partition, publish), undefined);
  assert.deepEqual(await landedIn(project), []);
});
