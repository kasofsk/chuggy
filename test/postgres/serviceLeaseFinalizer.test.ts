/**
 * Two copies of the finalizer over one database: the copy holding the lease
 * promotes a change once and concludes it once, a standby does nothing while
 * the holder is mid-push even with the holder's claim lapsed under it, and
 * once the holder is killed mid-push the standby takes over, reads the push
 * the holder made, and neither pushes it again nor concludes it twice.
 *
 * THE PASS IS THE REAL ONE over the real store, under the finalizer's own
 * role; only the remote is a fake, which records every push it is asked for.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import {
  asFinalizerOwnerId,
  asGitObjectId,
  asGitRefName,
} from "../../src/interpreter/finalizer.ts";
import { finalizerPass } from "../../src/interpreter/finalizerRun.ts";
import { asRecoveryEpoch } from "../../src/interpreter/projectStore.ts";
import {
  finalizerCommit,
  finalizerDrain,
  finalizerExpireClaim,
  finalizerGit,
  finalizerPrepare,
  finalizerProject,
  finalizerQuiesce,
  finalizerRigOpen,
  finalizerService,
  type FinalizerGitFake,
  type FinalizerProject,
  type FinalizerRig,
} from "./finalizerHarness.ts";
import {
  serviceLeaseHarnessCopy,
  serviceLeaseHarnessHeld,
  serviceLeaseHarnessLapsed,
  type ServiceLeaseHarnessCopy,
} from "./serviceLeaseHarness.ts";

let rig: FinalizerRig;
before(async () => {
  rig = await finalizerRigOpen();
});
after(async () => {
  await rig.close();
});

/** How many passes a copy is given to settle one request, past the steps it takes. */
const settlePassesMax = 8;

/** A copy of the finalizer over the rig, with an owner of its own, pushing through `git`. */
function copyOf(
  project: FinalizerProject,
  git: FinalizerGitFake,
  label: string,
): ServiceLeaseHarnessCopy {
  return serviceLeaseHarnessCopy(rig.pool, "Finalizer", label, async () => {
    await finalizerPass(
      finalizerService(rig, git),
      asFinalizerOwnerId(`owner-${label}`),
      asRecoveryEpoch(project.epoch),
    );
  });
}

/** A finalizing project with one prepared attempt from `target` to `candidate`, and a remote reporting `target`. */
async function preparedProject(label: string): Promise<{
  project: FinalizerProject;
  git: FinalizerGitFake;
  candidate: string;
}> {
  const project = await finalizerProject(rig, label);
  await finalizerQuiesce(rig, project);
  const target = finalizerCommit();
  const candidate = finalizerCommit();
  await finalizerPrepare(rig, project, label, { target, candidate });
  const git = finalizerGit({
    ref: asGitRefName("refs/heads/main"),
    commit: asGitObjectId(target),
  });
  return { project, git, candidate };
}

/** What the project's request and conclusions stand at. */
async function standing(project: FinalizerProject): Promise<{
  readonly state: string | undefined;
  readonly owner: string | null | undefined;
  readonly conclusions: number;
}> {
  const { tenant, project: id } = project.partition;
  const [request] = (await rig.harness.query(
    `SELECT state, claim_owner FROM finalization_request
      WHERE tenant=$1 AND project=$2 AND request=$3`,
    [tenant, id, project.request],
  )) as readonly { state: string; claim_owner: string | null }[];
  const [made] = (await rig.harness.query(
    `SELECT count(*)::int AS made FROM operation
      WHERE tenant=$1 AND project=$2 AND authority_kind='Finalizer'`,
    [tenant, id],
  )) as readonly { made: number }[];
  return {
    state: request?.state,
    owner: request?.claim_owner,
    conclusions: made?.made ?? -1,
  };
}

/** Runs `copy` until the request is fulfilled, the writer deciding each conclusion as it lands. */
async function settled(
  project: FinalizerProject,
  copy: ServiceLeaseHarnessCopy,
): Promise<void> {
  let memory = project.memory;
  for (let pass = 0; pass < settlePassesMax; pass++) {
    if ((await standing(project)).state === "Fulfilled") return;
    await copy.pass();
    memory = (await finalizerDrain(rig.harness, project.partition, memory))
      .memory;
  }
  assert.equal((await standing(project)).state, "Fulfilled");
}

/** How many pushes the remote was asked for. */
function pushesOf(git: FinalizerGitFake): number {
  return git.acts.filter((act) => act === "promote").length;
}

test("of two copies only the lease holder finalizes, and a change is pushed and concluded once", async () => {
  const { project, git } = await preparedProject("lease-two-copies");
  const first = copyOf(project, git, "lease-two-first");
  const second = copyOf(project, git, "lease-two-second");
  await settled(project, first);
  await second.pass();
  assert.equal(second.worked(), 0);
  assert.equal(pushesOf(git), 1);
  assert.equal((await standing(project)).conclusions, 1);
  assert.deepEqual([...first.losses, ...second.losses], []);
  await serviceLeaseHarnessLapsed(rig.harness.pool, "Finalizer");
});

test("a holder killed mid-push is not doubled by the standby, before the lease lapses or after", async () => {
  const { project, git, candidate } = await preparedProject("lease-killed");
  const held = serviceLeaseHarnessHeld();
  git.beforePromotion = held.hold;
  const holder = copyOf(project, git, "lease-killed-holder");
  const standby = copyOf(project, git, "lease-killed-standby");
  void holder.pass();
  await held.reached;

  await finalizerExpireClaim(rig, project);
  const acts = git.acts.length;
  await standby.pass();
  assert.equal(standby.worked(), 0, "the standby ran while the lease was held");
  assert.equal(git.acts.length, acts);
  assert.equal(
    (await standing(project)).owner,
    "owner-lease-killed-holder",
    "the claim the holder lost under it was taken over",
  );

  git.target = {
    observed: "Target",
    target: {
      ref: asGitRefName("refs/heads/main"),
      commit: asGitObjectId(candidate),
    },
  };
  await serviceLeaseHarnessLapsed(rig.harness.pool, "Finalizer");
  await settled(project, standby);
  assert.equal(pushesOf(git), 1);
  assert.equal((await standing(project)).conclusions, 1);
  assert.deepEqual(standby.losses, []);
  assert.deepEqual(holder.losses, []);
  await serviceLeaseHarnessLapsed(rig.harness.pool, "Finalizer");
});
