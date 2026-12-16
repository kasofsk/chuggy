import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";

import {
  artifactOwnedFile,
  artifactProjectDirectory,
} from "../../src/adapters/artifacts/artifactKey.ts";
import { finalizerRowValue } from "../../src/adapters/postgres/finalizerRows.ts";
import { finalizationFunction } from "../../src/adapters/postgres/schema.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import type {
  Ticket,
  TicketLedger,
} from "../../src/domain/generated/modelTypes.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import { ledgerAt } from "../../src/domain/ledger.ts";
import { phaseOf } from "../../src/domain/phase.ts";
import {
  projectWriterSpawnSourceRef,
  type ProjectMemory,
} from "../../src/interpreter/projectWriter.ts";
import {
  allInputBundleReferenceKinds,
  asInputBundleId,
  type InputBundleReference,
} from "../../src/interpreter/finalizer.ts";
import { canonicalInputBundle } from "../../src/interpreter/finalizerPreparation.ts";
import { postgresExecutionSourceHistory } from "../../src/adapters/postgres/executionSourceHistory.ts";
import { executionSourceObservation } from "../../src/interpreter/executionSourceObservation.ts";
import { postgresHarnessObservedCommit } from "./harness.ts";
import { digestFold } from "../../src/interpreter/resultManifest.ts";
import {
  finalizerClaim,
  finalizerCommit,
  finalizerDrain,
  finalizerExpireClaim,
  finalizerGitVerb,
  finalizerIdentity,
  finalizerMovingPort,
  finalizerPassOnce,
  finalizerPrepare,
  finalizerProject,
  finalizerRemoteCommit,
  finalizerRemotePort,
  finalizerRigOpen,
  finalizerSerializedSubject,
  finalizerSubject,
  type FinalizerProject,
  type FinalizerRemote,
  type FinalizerRig,
} from "./finalizerHarness.ts";

let rig: FinalizerRig;
before(async () => {
  rig = await finalizerRigOpen();
});
after(async () => {
  await rig.close();
});

interface ReworkReference {
  readonly reference_kind: string;
  readonly reference_id: string;
  readonly reference_digest: string | null;
}

interface ReworkAttempt {
  readonly attempt: string;
  readonly attempt_digest: string;
  readonly target_commit: string;
  readonly conflict_manifest: string;
  readonly conflict_manifest_digest: string;
}

interface ReworkBundle {
  readonly bundle: string;
  readonly digest: string;
  readonly references: readonly ReworkReference[];
}

async function reworkBundleOf(
  project: FinalizerProject,
  kind = "SpawnWork",
): Promise<ReworkBundle> {
  const pinned = (await rig.harness.query(
    `SELECT input_bundle AS bundle, input_bundle_digest AS digest
       FROM execution_request
      WHERE tenant=$1 AND project=$2 AND kind=$3
      ORDER BY authorizing_seq DESC LIMIT 1`,
    [project.partition.tenant, project.partition.project, kind],
  )) as readonly { bundle: string; digest: string }[];
  const row = pinned[0];
  if (row === undefined) {
    throw new Error("finalizer rework: the decision authorized no work set");
  }
  const references = (await rig.harness.query(
    `SELECT reference_kind, reference_id, reference_digest
       FROM input_bundle_reference
      WHERE tenant=$1 AND project=$2 AND bundle=$3 ORDER BY ordinal`,
    [project.partition.tenant, project.partition.project, row.bundle],
  )) as readonly unknown[] as readonly ReworkReference[];
  return { ...row, references };
}

async function reworkAttemptOf(
  project: FinalizerProject,
): Promise<ReworkAttempt> {
  const found = (await rig.harness.query(
    `SELECT attempt, attempt_digest, target_commit, conflict_manifest,
            conflict_manifest_digest
       FROM finalization_attempt
      WHERE tenant=$1 AND project=$2 AND outcome='Failed'`,
    [project.partition.tenant, project.partition.project],
  )) as readonly unknown[] as readonly ReworkAttempt[];
  const row = found[0];
  if (row === undefined) {
    throw new Error("finalizer rework: no failure was concluded");
  }
  return row;
}

async function reworkPhaseOf(project: FinalizerProject): Promise<unknown> {
  const rows = await rig.harness.query(
    `SELECT phase FROM ticket_projection WHERE tenant=$1 AND project=$2 AND ticket=$3`,
    [project.partition.tenant, project.partition.project, project.ticket],
  );
  return rows[0]?.["phase"];
}

async function reworked(label: string): Promise<{
  project: FinalizerProject;
  remote: FinalizerRemote;
  attempt: ReworkAttempt;
  bundle: ReworkBundle;
  decided: ReworkStanding;
}> {
  const { project, remote } = await finalizerSubject(rig, label, [
    { path: "base.txt", content: "candidate\n" },
  ]);
  const conflicting = finalizerMovingPort(finalizerRemotePort(rig), () => {
    finalizerRemoteCommit(remote, "base.txt", "moved\n", "moved");
  });
  const prepared = await finalizerPassOnce(rig, project, conflicting, label);
  assert.equal(prepared.preparations, 1, "the conflict was prepared");
  await finalizerExpireClaim(rig, project);
  const concluded = await finalizerPassOnce(
    rig,
    project,
    finalizerRemotePort(rig),
    `${label}-conclude`,
  );
  assert.equal(concluded.conclusions, 1, "the failure was submitted");
  const drained = await finalizerDrain(
    rig.harness,
    project.partition,
    project.memory,
  );
  assert.deepEqual(drained.decided, ["Committed"], "the result was decided");
  return {
    project,
    remote,
    attempt: await reworkAttemptOf(project),
    bundle: await reworkBundleOf(project),
    decided: reworkStandingIn(drained.memory, project.ticket),
  };
}

interface ReworkStanding {
  readonly ticket: Ticket;
  readonly ledger: TicketLedger;
}

function reworkStandingIn(
  memory: ProjectMemory,
  ticket: number,
): ReworkStanding {
  return {
    ticket: ticketAt(memory.graph, asTicketId(ticket)),
    ledger: ledgerAt(memory.ledgers, ticket),
  };
}

function reworkTicketBefore(project: FinalizerProject): ReworkStanding {
  return reworkStandingIn(project.memory, project.ticket);
}

async function reworkSpawnsOf(
  project: FinalizerProject,
): Promise<readonly string[]> {
  const rows = (await rig.harness.query(
    `SELECT request FROM execution_request
      WHERE tenant=$1 AND project=$2 AND kind='SpawnWork' ORDER BY authorizing_seq`,
    [project.partition.tenant, project.partition.project],
  )) as readonly { request: string }[];
  return rows.map((row) => row.request);
}

function reworkReference(
  bundle: ReworkBundle,
  kind: string,
): ReworkReference | undefined {
  const named = bundle.references.filter(
    (each) => each.reference_kind === kind,
  );
  assert.ok(named.length <= 1, `${kind} is named at most once`);
  return named[0];
}

async function reworkJournalSettledOn(
  project: FinalizerProject,
  attemptDigest: string,
): Promise<void> {
  const journalled = (await rig.harness.query(
    `SELECT entry::jsonb AS entry FROM journal_entry
      WHERE tenant=$1 AND project=$2 ORDER BY seq`,
    [project.partition.tenant, project.partition.project],
  )) as readonly {
    entry: { event: { type: string; value: { evidence?: number } } };
  }[];
  assert.deepEqual(
    journalled.map((row) => row.entry.event.type),
    [
      "TicketCreated",
      "TicketDispatched",
      "TicketWorkResultAccepted",
      "TicketEvaluationPassed",
      "TicketFinalizationSucceeded",
    ],
    "work, its judgement and its finalization are one decision each",
  );
  assert.equal(
    journalled.at(-1)?.entry.event.value.evidence,
    digestFold(attemptDigest),
    "the result's evidence is the attempt it settled on",
  );
}

test("a clean automatic integration concludes without spawning a rework", async () => {
  const { project, remote } = await finalizerSubject(rig, "clean", [
    { path: "one.txt", content: "one\n" },
  ]);
  const before = reworkTicketBefore(project);
  const spawns = await reworkSpawnsOf(project);
  const moving = finalizerMovingPort(finalizerRemotePort(rig), () => {
    finalizerRemoteCommit(remote, "other.txt", "other\n", "other");
  });
  assert.equal(
    (await finalizerPassOnce(rig, project, moving, "clean")).preparations,
    1,
  );
  const port = finalizerRemotePort(rig);
  for (const round of ["promote", "conclude"]) {
    assert.equal(await reworkPhaseOf(project), "Finalization", round);
    await finalizerExpireClaim(rig, project);
    const pass = await finalizerPassOnce(rig, project, port, `clean-${round}`);
    assert.equal(pass.holds, 0, round);
  }
  const attempt = (await rig.harness.query(
    `SELECT candidate_commit, target_commit, attempt_digest FROM finalization_attempt
      WHERE tenant=$1 AND project=$2`,
    [project.partition.tenant, project.partition.project],
  )) as readonly {
    candidate_commit: string;
    target_commit: string;
    attempt_digest: string;
  }[];
  assert.equal(attempt.length, 1);
  assert.notEqual(attempt[0]?.candidate_commit, attempt[0]?.target_commit);
  assert.equal(
    finalizerGitVerb(remote.origin, "rev-parse", "refs/heads/main"),
    attempt[0]?.candidate_commit,
  );

  const drained = await finalizerDrain(
    rig.harness,
    project.partition,
    project.memory,
  );
  assert.deepEqual(drained.decided, ["Committed"]);
  const decided = reworkStandingIn(drained.memory, project.ticket);
  assert.equal(phaseOf(decided.ticket.state), "Done");
  await reworkJournalSettledOn(project, attempt[0]?.attempt_digest ?? "");
  assert.equal(decided.ledger.completions, before.ledger.completions + 1);
  assert.equal(
    decided.ledger.spawned,
    before.ledger.spawned,
    "nothing further was spawned",
  );
  assert.deepEqual(await reworkSpawnsOf(project), spawns);
  assert.deepEqual(
    await rig.harness.query(
      `SELECT count(*)::text AS made FROM input_bundle_reference
        WHERE tenant=$1 AND project=$2
          AND reference_kind IN ('FinalizationAttempt','ConflictManifest')`,
      [project.partition.tenant, project.partition.project],
    ),
    [{ made: "0" }],
  );
});

test("a concluded merge conflict returns the ticket to work with a bundle naming its evidence", async () => {
  const { project, attempt, bundle, decided } = await reworked("rework");
  const before = reworkTicketBefore(project);
  assert.equal(
    decided.ledger.completions,
    before.ledger.completions,
    "nothing completed",
  );
  assert.ok(
    decided.ledger.spawned > before.ledger.spawned,
    "a fresh work set was spawned",
  );
  assert.equal(await reworkPhaseOf(project), "Work");
  assert.deepEqual(reworkReference(bundle, "FinalizationAttempt"), {
    reference_kind: "FinalizationAttempt",
    reference_id: attempt.attempt,
    reference_digest: attempt.attempt_digest,
  });
  assert.deepEqual(reworkReference(bundle, "ConflictManifest"), {
    reference_kind: "ConflictManifest",
    reference_id: attempt.conflict_manifest,
    reference_digest: attempt.conflict_manifest_digest,
  });
  assert.deepEqual(reworkReference(bundle, "TargetCommit"), {
    reference_kind: "TargetCommit",
    reference_id: attempt.target_commit,
    reference_digest: null,
  });
  assert.deepEqual(reworkReference(bundle, "ChangeBase"), {
    reference_kind: "ChangeBase",
    reference_id: attempt.target_commit,
    reference_digest: null,
  });
  assert.equal(
    reworkReference(bundle, "Repository")?.reference_id,
    project.repository,
  );
  assert.equal(
    reworkReference(bundle, "ConfigurationRevision")?.reference_id,
    project.configurationRevision,
  );
  assert.equal(
    reworkReference(bundle, "ResultManifest")?.reference_id?.startsWith(
      "manifest-",
    ),
    true,
  );
});

async function reworkQueueChecksFailed(
  label: string,
  recheckCommit?: string,
): Promise<{
  readonly project: FinalizerProject;
  readonly bundle: ReworkBundle;
  readonly target: string;
  readonly proposalBase: string;
}> {
  const project = await finalizerProject(rig, label);
  await finalizerClaim(rig, project, finalizerIdentity(`owner-${label}`));
  const proposalBase = "9".repeat(40);
  const target = finalizerCommit();
  const attempt = await finalizerPrepare(rig, project, label, {
    target,
    outcome: "Failed",
    failureKind: "QueueChecksFailed",
    proposalBase: { ref: "refs/heads/main", commit: proposalBase },
    ...(recheckCommit === undefined ? {} : { recheckCommit }),
  });
  const submitted = (await rig.as(
    `SELECT result FROM ${finalizationFunction}($1,$2,$3,$4,'FinalizationNeedsWork','QueueChecksFailed',$5,$6,$7,'finalizer-subject')`,
    [
      project.partition.tenant,
      project.partition.project,
      project.request,
      attempt,
      project.requestGeneration,
      project.epoch,
      finalizerIdentity("operation"),
    ],
  )) as readonly { result: string }[];
  assert.equal(submitted[0]?.result, "Submitted");
  const drained = await finalizerDrain(
    rig.harness,
    project.partition,
    project.memory,
  );
  assert.deepEqual(drained.decided, ["Committed"]);
  return {
    project,
    bundle: await reworkBundleOf(project),
    target,
    proposalBase,
  };
}

test("a queue's failed checks name the base the rework's change starts at", async () => {
  const { project, bundle, target, proposalBase } =
    await reworkQueueChecksFailed("rework-queue-base");
  assert.equal(reworkReference(bundle, "TargetCommit")?.reference_id, target);
  assert.equal(reworkReference(bundle, "Recheck"), undefined);
  assert.deepEqual(reworkReference(bundle, "ChangeBase"), {
    reference_kind: "ChangeBase",
    reference_id: proposalBase,
    reference_digest: null,
  });
  assert.equal(
    await postgresExecutionSourceHistory(
      rig.harness.writerPool,
    ).failedLandingBase(project.partition, project.ticket),
    proposalBase,
  );
});

test("a queue's failed checks naming a re-check commit pin it over the base their proposal failed on", async () => {
  const head = finalizerCommit();
  const { bundle, target, proposalBase } = await reworkQueueChecksFailed(
    "rework-queue-recheck",
    head,
  );
  assert.notEqual(target, proposalBase);
  assert.deepEqual(reworkReference(bundle, "Recheck"), {
    reference_kind: "Recheck",
    reference_id: head,
    reference_digest: null,
  });
  assert.equal(
    reworkReference(bundle, "TargetCommit")?.reference_id,
    proposalBase,
  );
  assert.equal(
    reworkReference(bundle, "ChangeBase")?.reference_id,
    proposalBase,
  );
});

test("the bundle's digest is over exactly the references it stored", async () => {
  const { project, bundle } = await reworked("rework-digest");
  const references: readonly InputBundleReference[] = bundle.references.map(
    (each) => ({
      kind: finalizerRowValue(
        allInputBundleReferenceKinds,
        each.reference_kind,
        "bundle reference kind",
      ),
      reference: each.reference_id,
      ...(each.reference_digest === null
        ? {}
        : { digest: each.reference_digest }),
    }),
  );
  assert.equal(
    bundle.digest,
    createHash("sha256")
      .update(
        canonicalInputBundle(
          project.partition,
          asInputBundleId(bundle.bundle),
          references,
        ),
        "utf8",
      )
      .digest("hex"),
  );
});

test("the objective is formed from the bundle alone, with no ref read and no finalizer row", async () => {
  const { project, remote, bundle } = await reworked("rework-objective");
  const conflict = reworkReference(bundle, "ConflictManifest");
  const named = reworkReference(bundle, "TargetCommit");
  assert.ok(conflict !== undefined && named !== undefined);
  const stored = readFileSync(
    artifactOwnedFile(
      artifactProjectDirectory(
        rig.artifactRoot,
        project.partition.tenant,
        project.partition.project,
      ),
      conflict.reference_id,
    ),
  );
  assert.equal(
    createHash("sha256").update(stored).digest("hex"),
    conflict.reference_digest,
    "the manifest is not the one the bundle pinned",
  );
  const objective = JSON.parse(stored.toString("utf8")) as Record<
    string,
    unknown
  >;
  assert.equal(
    objective["attempt"],
    reworkReference(bundle, "FinalizationAttempt")?.reference_id,
  );
  assert.equal(objective["targetCommit"], named.reference_id);
  assert.equal(objective["strategy"], "Merge");
  assert.deepEqual(objective["conflictingPaths"], ["base.txt"]);
  assert.equal(
    objective["mergeBase"],
    finalizerGitVerb(remote.seed, "rev-parse", "HEAD~1"),
  );
  finalizerRemoteCommit(remote, "later.txt", "later\n", "later");
  assert.notEqual(
    finalizerGitVerb(remote.origin, "rev-parse", "refs/heads/main"),
    objective["targetCommit"],
    "the objective is only as stable as the ref it was read from",
  );
});

test("a target ref that moved afterwards changes nothing the bundle names", async () => {
  const { project, remote, bundle } = await reworked("rework-moved");
  const moved = finalizerRemoteCommit(remote, "later.txt", "later\n", "later");
  assert.equal(
    finalizerGitVerb(remote.origin, "rev-parse", "refs/heads/main"),
    moved,
  );
  assert.notEqual(reworkReference(bundle, "TargetCommit")?.reference_id, moved);
  assert.deepEqual(await reworkBundleOf(project), bundle);
});

test("a rework runs at the accepted source with no observation", async () => {
  const { project, decided } = await reworked("rework-evaluation");
  const sourced = await executionSourceObservation(
    {
      binding: () => {
        throw new Error("a rework reads no repository binding");
      },
    },
    {
      observeTarget: () => {
        throw new Error("a rework reads no remote");
      },
    },
    postgresExecutionSourceHistory(rig.harness.pool),
    {
      ancestry: () => {
        throw new Error("a rework after a merge's conflict asks no ancestry");
      },
    },
  ).spawnSource({
    partition: project.partition,
    ticket: project.ticket,
    source: projectWriterSpawnSourceRef(decided.ticket.state),
    kind: "Work",
  });
  assert.deepEqual(sourced, {
    repository: project.repository,
    target: { commit: postgresHarnessObservedCommit },
    manifests: [],
    changeBase: postgresHarnessObservedCommit,
  });
});

test("a serialized ticket whose target did not move lands its accepted commit itself", async () => {
  const { project, remote, worked } = await finalizerSerializedSubject(
    rig,
    "serial-held",
  );
  const port = finalizerRemotePort(rig);

  assert.equal(
    (await finalizerPassOnce(rig, project, port, "serial-held")).preparations,
    1,
  );
  for (const round of ["promote", "conclude"]) {
    await finalizerExpireClaim(rig, project);
    await finalizerPassOnce(rig, project, port, `serial-held-${round}`);
  }

  assert.equal(
    finalizerGitVerb(remote.origin, "rev-parse", "refs/heads/main"),
    worked,
    "the tip is the commit that was evaluated, with no merge between",
  );
});

test("a serialized ticket whose target moved is sent back to re-check, naming its accepted commit", async () => {
  const { project, remote, worked } = await finalizerSerializedSubject(
    rig,
    "serial-moved",
  );
  finalizerRemoteCommit(remote, "other.txt", "other\n", "other");
  const port = finalizerRemotePort(rig);

  assert.equal(
    (await finalizerPassOnce(rig, project, port, "serial-moved")).preparations,
    1,
  );
  const attempts = (await rig.harness.query(
    `SELECT outcome, failure_kind, recheck_commit, candidate_commit
       FROM finalization_attempt WHERE tenant=$1 AND project=$2`,
    [project.partition.tenant, project.partition.project],
  )) as readonly {
    outcome: string;
    failure_kind: string | null;
    recheck_commit: string | null;
    candidate_commit: string | null;
  }[];
  assert.deepEqual(attempts, [
    {
      outcome: "Failed",
      failure_kind: "RecheckRequired",
      recheck_commit: worked,
      candidate_commit: null,
    },
  ]);

  await finalizerExpireClaim(rig, project);
  const concluded = await finalizerPassOnce(
    rig,
    project,
    port,
    "serial-moved-conclude",
  );
  assert.equal(concluded.conclusions, 1);
  const drained = await finalizerDrain(
    rig.harness,
    project.partition,
    project.memory,
  );
  assert.deepEqual(drained.decided, ["Committed"]);
  assert.equal(
    reworkReference(await reworkBundleOf(project), "Recheck")?.reference_id,
    worked,
  );
  assert.notEqual(
    finalizerGitVerb(remote.origin, "rev-parse", "refs/heads/main"),
    worked,
    "nothing landed",
  );
});
