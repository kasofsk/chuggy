/**
 * What an approval shows, read over a real server: the document the earlier
 * stage's command evaluator handed back, through every read that lists the
 * approval, or the reason it cannot be shown; and where the change summary
 * that same run handed back is, for an approval whose workload names one.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type pg from "pg";

import {
  postgresInboxReads,
  postgresNativeReads,
} from "../../src/adapters/postgres/nativeReads.ts";
import type { NativeActionAsked } from "../../src/interpreter/nativeActionAnswer.ts";
import { canonicalConfigurationOf } from "../../src/interpreter/authoring.ts";
import type { ProjectMemory } from "../../src/interpreter/projectWriter.ts";
import { plainAuthoring, refinementInstance } from "../actor/harness.ts";
import { id } from "../domain/fixtures.ts";
import { postgresHarnessDrain } from "./harness.ts";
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

before(async () => {
  rig = await schedulerRigOpen();
  ingress = schedulerIngressPool();
});

after(async () => {
  await ingress.end();
  await rig.close();
});

const catalog = canonicalConfigurationOf({
  version: 2,
  image: "worker:v2",
  workloads: {
    build: {
      runner: "Agent",
      prompt: { text: "Build it." },
      worker: {
        mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
        setup: [],
        files: [],
      },
    },
    plan: {
      runner: "Commands",
      commands: ["./plan.sh"],
      handoffs: ["plan.txt"],
    },
    approval: {
      runner: "Approval",
      approvers: "Developer",
      shows: { evaluator: "plan", document: "plan.txt" },
    },
  },
  plans: {
    gated: [
      { name: "plan", evaluators: ["plan"] },
      { name: "sign-off", evaluators: ["approval"] },
    ],
  },
  defaults: { work: "build", evaluation: "gated" },
  outputs: [
    {
      name: "plan",
      path: "plan.txt",
      mediaType: "text/plain",
      renderer: "Text",
    },
  ],
});

const changesPath = "changes.json";

/** `catalog` with its approval naming a change summary its evaluator hands back beside the plan. */
const changesCatalog = (() => {
  const parsed = JSON.parse(catalog) as {
    workloads: {
      plan: { handoffs: string[] };
      approval: { shows: { changes?: string } };
    };
  };
  parsed.workloads.plan.handoffs.push(changesPath);
  parsed.workloads.approval.shows.changes = changesPath;
  return canonicalConfigurationOf(parsed);
})();

/** `changesCatalog` with its approval holding a destructive rule naming admins. */
const destructiveCatalog = (() => {
  const parsed = JSON.parse(changesCatalog) as {
    workloads: { approval: { destructive?: { approvers: string } } };
  };
  parsed.workloads.approval.destructive = { approvers: "Admin" };
  return canonicalConfigurationOf(parsed);
})();

const release = {
  authoring: {
    ...plainAuthoring,
    prog: [
      { key: 1, evaluators: [{ key: 1 }] },
      { key: 2, evaluators: [{ key: 1 }] },
    ],
  },
  config: { ...refinementInstance, maxStages: 2 },
};

interface Showing {
  readonly project: SchedulerProject;
  memory: ProjectMemory;
}

/** The ticket's newest spawn request of `kind`, registered through the real store. */
function spawnRegistered(
  at: { readonly project: SchedulerProject },
  kind: "SpawnWork" | "SpawnEvaluation",
  label: string,
): Promise<void> {
  return schedulerSpawnRegistered(rig, at.project.partition, kind, label);
}

/** The next admitted execution reported `verdict` handing back `handoffs`, decided; returns its execution. */
async function reported(
  at: Showing,
  label: string,
  verdict: "Pass" | "Fail",
  handoffs: readonly { path: string; digest: string; bytes: number }[] = [],
): Promise<string> {
  const placed = await schedulerPlacedAttempt(rig, at.project, label);
  const settled = await rig.store.terminalize(
    schedulerReport(placed.attempt, verdict, handoffs),
  );
  assert.equal(settled.terminalized, "Terminalized");
  at.memory = (
    await postgresHarnessDrain(
      rig.harness,
      at.project.partition,
      at.memory,
      release.config,
    )
  ).memory;
  return placed.attempt.execution;
}

/** A ticket whose plan stage passed handing back `handoffs`, its approval asked; returns the plan's execution. */
async function asking(
  label: string,
  handoffs: readonly { path: string; digest: string; bytes: number }[],
  configuration = catalog,
): Promise<{ readonly at: Showing; readonly plan: string }> {
  const project = await schedulerProject(
    rig,
    label,
    { tasks: 1 },
    configuration,
    undefined,
    undefined,
    release,
  );
  const at: Showing = { project, memory: project.memory };
  await spawnRegistered(at, "SpawnWork", `${label}-work`);
  await reported(at, `${label}-work`, "Pass");
  await spawnRegistered(at, "SpawnEvaluation", `${label}-plan`);
  const plan = await reported(at, `${label}-plan`, "Pass", handoffs);
  await spawnRegistered(at, "SpawnEvaluation", `${label}-approval`);
  return { at, plan };
}

/** Every read of the ticket's open approval: its ticket's, its project's and the inbox's lists, and what an answer to it is judged against. */
async function askedEverywhere(at: Showing) {
  const native = postgresNativeReads(ingress);
  const partition = at.project.partition;
  const ticketActions =
    (await native.ticketNativeActions(partition, id(at.project.ticket))) ?? [];
  const listed = (await native.nativeActions(partition, { limit: 10 })).actions;
  const inbox = (
    await postgresInboxReads(ingress).inbox(partition, {
      phases: [],
      limit: 10,
    })
  ).actions;
  const [only] = ticketActions;
  assert.ok(only !== undefined, "the approval is open");
  const asked: NativeActionAsked | undefined = await native.nativeActionAsked(
    partition,
    only.action,
  );
  return [
    ...[...ticketActions, ...listed, ...inbox].map((action) => action.approval),
    asked?.kind === "EvaluationApproval" ? asked : undefined,
  ];
}

/** What every read of the ticket's open approval says it shows. */
async function shownEverywhere(at: Showing) {
  return (await askedEverywhere(at)).map((each) => each?.shown);
}

/** Where every read of the ticket's open approval says its change summary is. */
async function changesAtEverywhere(at: Showing) {
  return (await askedEverywhere(at)).map((each) => each?.changesAt);
}

test("an approval shows the document its earlier stage's evaluator handed back, through every read", async () => {
  const { at, plan } = await asking("shows-document", [
    schedulerArtifact("plan.txt", 5),
  ]);
  const shown = await shownEverywhere(at);
  assert.equal(shown.length, 4);
  for (const each of shown) {
    assert.ok(each?.shown === "Document", "the document is shown");
    assert.equal(each.execution, plan);
    assert.equal(each.bytes, 5);
    assert.equal(each.output, "plan");
  }
});

test("an approval whose evaluator handed nothing back names the document's absence through every read", async () => {
  const { at } = await asking("shows-absent", []);
  assert.deepEqual(
    await shownEverywhere(at),
    Array(4).fill({ shown: "Absent", absence: "DocumentNotHandedBack" }),
  );
});

test("an approval naming a change summary locates the handoff the run it shows holds there, through every read", async () => {
  const summary = schedulerArtifact(changesPath, 40);
  const { at, plan } = await asking(
    "changes-located",
    [schedulerArtifact("plan.txt", 5), summary],
    changesCatalog,
  );
  const located = await changesAtEverywhere(at);
  assert.equal(located.length, 4);
  for (const each of located) {
    assert.ok(each?.at === "Artifact", "the summary is located");
    assert.equal(each.artifact.execution, plan);
    assert.equal(each.artifact.path, changesPath);
    assert.equal(each.artifact.digest, summary.digest);
    assert.equal(each.artifact.bytes, 40);
    assert.ok(each.artifact.attempt.length > 0, "the attempt is named");
  }
});

test("an approval naming a change summary its run did not hand back locates it Absent, and its document is still shown", async () => {
  const { at } = await asking(
    "changes-absent",
    [schedulerArtifact("plan.txt", 5)],
    changesCatalog,
  );
  assert.deepEqual(
    await changesAtEverywhere(at),
    Array(4).fill({ at: "Absent" }),
  );
  for (const each of await shownEverywhere(at))
    assert.equal(each?.shown, "Document");
});

test("an approval naming no change summary locates none", async () => {
  const { at } = await asking("changes-unnamed", [
    schedulerArtifact("plan.txt", 5),
    schedulerArtifact(changesPath, 40),
  ]);
  assert.deepEqual(await changesAtEverywhere(at), Array(4).fill(undefined));
});

test("an approval's destructive rule is read out of its ticket's pinned configuration through every read, and is absent where it has none", async () => {
  const handoffs = [
    schedulerArtifact("plan.txt", 5),
    schedulerArtifact(changesPath, 40),
  ];
  const { at } = await asking("destructive-read", handoffs, destructiveCatalog);
  assert.deepEqual(
    (await askedEverywhere(at)).map((each) => each?.destructive),
    Array(4).fill({ approvers: "Admin" }),
  );
  const unruled = await asking("destructive-none", handoffs, changesCatalog);
  assert.deepEqual(
    (await askedEverywhere(unruled.at)).map((each) => each?.destructive),
    Array(4).fill(undefined),
  );
});
