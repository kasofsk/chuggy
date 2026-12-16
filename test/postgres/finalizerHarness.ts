import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import type pg from "pg";

import {
  reportTaskTerminalCommand,
  type TicketCommand,
} from "../../src/actor/command.ts";
import { postgresPool } from "../../src/adapters/postgres/pool.ts";
import {
  accountIdentityFunction,
  finalizerRole,
} from "../../src/adapters/postgres/schema.ts";
import { artifactStore } from "../../src/adapters/artifacts/artifactStore.ts";
import {
  artifactAttemptFile,
  artifactProjectDirectory,
} from "../../src/adapters/artifacts/artifactKey.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import { evaluationTaskOf, workTaskIdentity } from "../../src/domain/task.ts";
import type {
  TaskIdentity,
  TicketGraph,
} from "../../src/domain/generated/modelTypes.ts";
import { postgresFinalizer } from "../../src/adapters/postgres/finalizer.ts";
import type { BriefFinalizationMode } from "../../src/contract/rosters.ts";
import type { ChangeProposalForges } from "../../src/interpreter/changeProposal.ts";
import { postgresEvaluationStack } from "../../src/adapters/postgres/evaluationStack.ts";
import { postgresTicketBrief } from "../../src/adapters/postgres/ticketBrief.ts";
import { restackRefusals } from "../../src/interpreter/stackRestack.ts";
import { materialDigest } from "../../src/interpreter/ticketDefinition.ts";
import { gitPromotion } from "../../src/adapters/git/gitPromotion.ts";
import {
  finalizerPass,
  type FinalizerPassReport,
  type FinalizerService,
} from "../../src/interpreter/finalizerRun.ts";
import {
  allGitObjectIdChars,
  asFinalizationAttemptId,
  asFinalizerOwnerId,
  asInputBundleId,
  asRepositoryCredential,
  checkedFinalizerConfig,
  finalizerDefaults,
  type AncestryProved,
  type CandidateHeld,
  type CandidateIntegrated,
  type CandidatePrepared,
  type CandidatePromoted,
  type CandidatePromotion,
  type FinalizationAttemptOutcome,
  type FinalizationClaim,
  type FinalizerConfig,
  type GitPromotionPort,
  type ObservedTarget,
  type PathsDiffering,
  type StackFolded,
  type TargetContained,
  type TargetObserved,
} from "../../src/interpreter/finalizer.ts";
import {
  asProjectArtifactId,
  type CanonicalFinalization,
  type FinalizerIdentityFactory,
} from "../../src/interpreter/finalizerPreparation.ts";
import {
  silentFinalizerTelemetry,
  type FinalizerTelemetry,
} from "../../src/interpreter/finalizerTelemetry.ts";
import {
  artifactDigestChars,
  asArtifactPath,
} from "../../src/interpreter/resultManifest.ts";
import { asOperationTicketCommand } from "../../src/interpreter/operationInbox.ts";
import { isCompletionTicketCommand } from "../../src/interpreter/projectCommand.ts";
import { executionSchedulerAuthorityKind } from "../../src/interpreter/executionScheduler.ts";
import {
  asRecoveryEpoch,
  type Lifecycle,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import { type ProjectMemory } from "../../src/interpreter/projectWriter.ts";
import {
  postgresHarnessDrain,
  postgresHarnessHistory,
  postgresHarnessJournal,
  postgresHarnessOpen,
  postgresHarnessProject,
  postgresHarnessCompletion,
  postgresHarnessReport,
  postgresHarnessSubmission,
  postgresHarnessUrl,
  type PostgresHarness,
  type PostgresHarnessDrained,
} from "./harness.ts";

const finalizerNoForges: ChangeProposalForges = {
  selector: { select: () => undefined },
  bindingOf: () => undefined,
};

export function finalizerRolePool(): pg.Pool {
  const url = new URL(postgresHarnessUrl());
  url.searchParams.set("options", `-c role=${finalizerRole}`);
  return postgresPool(url.toString());
}

export interface FinalizerRig {
  readonly harness: PostgresHarness;
  readonly pool: pg.Pool;
  readonly artifactRoot: string;
  readonly gitRoot: string;
  readonly as: (
    sql: string,
    values?: readonly unknown[],
  ) => Promise<readonly Record<string, unknown>[]>;
  readonly refusal: (
    sql: string,
    values?: readonly unknown[],
  ) => Promise<string>;
  readonly ownerRefusal: (
    sql: string,
    values?: readonly unknown[],
  ) => Promise<string>;
  readonly close: () => Promise<void>;
}

async function finalizerRefused(
  run: () => Promise<unknown>,
  sql: string,
): Promise<string> {
  try {
    await run();
  } catch (refused) {
    return refused instanceof Error ? refused.message : String(refused);
  }
  throw new Error(`finalizer harness: the server allowed \`${sql}\``);
}

export async function finalizerRigOpen(): Promise<FinalizerRig> {
  const harness = await postgresHarnessOpen();
  const pool = finalizerRolePool();
  const artifactRoot = mkdtempSync(join(tmpdir(), "chuggy-artifacts-"));
  const gitRoot = mkdtempSync(join(tmpdir(), "chuggy-remotes-"));
  const as = async (
    sql: string,
    values?: readonly unknown[],
  ): Promise<readonly Record<string, unknown>[]> =>
    (await pool.query(sql, values === undefined ? undefined : [...values]))
      .rows as readonly Record<string, unknown>[];
  return {
    harness,
    pool,
    artifactRoot,
    gitRoot,
    as,
    refusal: (sql, values) => finalizerRefused(() => as(sql, values), sql),
    ownerRefusal: (sql, values) =>
      finalizerRefused(() => harness.query(sql, values), sql),
    close: async () => {
      await pool.end();
      await harness.close();
      rmSync(artifactRoot, { recursive: true, force: true });
      rmSync(gitRoot, { recursive: true, force: true });
    },
  };
}

export function finalizerGitVerb(
  directory: string,
  ...args: readonly string[]
): string {
  return execFileSync("git", ["-C", directory, ...args], {
    encoding: "utf8",
  }).trim();
}

export interface FinalizerRemote {
  readonly origin: string;
  readonly seed: string;
}

export function finalizerRemoteCommit(
  remote: FinalizerRemote,
  path: string,
  content: string,
  message: string,
): string {
  writeFileSync(join(remote.seed, path), content);
  finalizerGitVerb(remote.seed, "add", "-A");
  finalizerGitVerb(
    remote.seed,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    message,
  );
  finalizerGitVerb(remote.seed, "push", "-q", remote.origin, "main:main");
  return finalizerGitVerb(remote.seed, "rev-parse", "HEAD");
}

export function finalizerRemoteAttempt(
  remote: FinalizerRemote,
  path: string,
  content: string,
  ref: string,
): string {
  finalizerGitVerb(remote.seed, "checkout", "-q", "-B", "attempt");
  writeFileSync(join(remote.seed, path), content);
  finalizerGitVerb(remote.seed, "add", "-A");
  finalizerGitVerb(
    remote.seed,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    path,
  );
  const commit = finalizerGitVerb(remote.seed, "rev-parse", "HEAD");
  finalizerGitVerb(remote.seed, "push", "-q", remote.origin, `HEAD:${ref}`);
  finalizerGitVerb(remote.seed, "checkout", "-q", "main");
  return commit;
}

export function finalizerRemoteOpen(
  rig: FinalizerRig,
  label: string,
): FinalizerRemote {
  const directory = mkdtempSync(join(rig.gitRoot, `${label}-`));
  const remote = {
    origin: join(directory, "origin.git"),
    seed: join(directory, "seed"),
  };
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote.origin]);
  execFileSync("git", ["init", "-q", "-b", "main", remote.seed]);
  finalizerGitVerb(remote.seed, "config", "user.name", "fixture");
  finalizerGitVerb(remote.seed, "config", "user.email", "fixture@example.test");
  finalizerRemoteCommit(remote, "base.txt", "base\n", "base");
  return remote;
}

export interface FinalizerRemotePortOptions {
  readonly promotionTimeoutMsMax?: number;
  readonly scratch?: string;
}

export function finalizerRemotePort(
  rig: FinalizerRig,
  {
    promotionTimeoutMsMax,
    scratch = "adapter",
  }: FinalizerRemotePortOptions = {},
): GitPromotionPort {
  return gitPromotion({
    scratchDirectory: join(rig.gitRoot, scratch),
    identity: { name: "chug", email: "chug@example.test" },
    environment: process.env,
    ...(promotionTimeoutMsMax === undefined ? {} : { promotionTimeoutMsMax }),
    credentials: {
      credential: () =>
        Promise.resolve({
          resolved: "Credential",
          credential: asRepositoryCredential("unused"),
        }),
    },
  });
}

export function finalizerMovingPort(
  port: GitPromotionPort,
  move: () => void,
): GitPromotionPort {
  return {
    ...port,
    prepareCandidate: async (preparation) => {
      const prepared = await port.prepareCandidate(preparation);
      move();
      return prepared;
    },
  };
}

export function finalizerRacingPort(
  port: GitPromotionPort,
  race: () => void,
): GitPromotionPort {
  return {
    ...port,
    promoteCandidate: (promotion) => {
      race();
      return port.promoteCandidate(promotion);
    },
  };
}

export async function finalizerQuiesce(
  rig: FinalizerRig,
  project: FinalizerProject,
): Promise<void> {
  await rig.as(
    `UPDATE finalization_request SET state='Invalidated'
      WHERE state IN ('Open','Registered')
        AND NOT (tenant=$1 AND project=$2 AND request=$3)`,
    [project.partition.tenant, project.partition.project, project.request],
  );
}

export function finalizerPassOnce(
  rig: FinalizerRig,
  project: FinalizerProject,
  git: GitPromotionPort,
  label: string,
  forges?: ChangeProposalForges,
  bounds: Partial<FinalizerConfig> = {},
): Promise<FinalizerPassReport> {
  return finalizerPass(
    finalizerService(rig, git, silentFinalizerTelemetry, forges, bounds),
    asFinalizerOwnerId(`owner-${label}`),
    asRecoveryEpoch(project.epoch),
  );
}

export async function finalizerSubject(
  rig: FinalizerRig,
  label: string,
  handoffs: readonly FinalizerHandoff[],
): Promise<{
  project: FinalizerProject;
  remote: FinalizerRemote;
  work: FinalizerWork;
}> {
  const remote = finalizerRemoteOpen(rig, label);
  const project = await finalizerProject(rig, label, remote.origin);
  await finalizerQuiesce(rig, project);
  const work = await finalizerPassedWork(rig, project, label, handoffs);
  return { project, remote, work };
}

export interface FinalizerProject {
  readonly partition: Partition;
  readonly request: string;
  readonly ticket: number;
  readonly authorizingSeq: number;
  readonly requestGeneration: number;
  readonly epoch: string;
  readonly repository: string;
  readonly configurationRevision: string;
  readonly configurationDigest: string;
  readonly memory: ProjectMemory;
}

export type FinalizerDrained = PostgresHarnessDrained;

export function finalizerDrain(
  harness: PostgresHarness,
  partition: Partition,
  memory: ProjectMemory,
): Promise<FinalizerDrained> {
  return postgresHarnessDrain(harness, partition, memory);
}

export async function finalizerAccept(
  harness: PostgresHarness,
  partition: Partition,
  label: string,
  event: TicketCommand,
): Promise<string> {
  if (isCompletionTicketCommand(event)) {
    await postgresHarnessCompletion(
      harness,
      partition,
      `operation-${label}-${randomUUID()}`,
      event,
    );
    return "Accepted";
  }
  const accepted = await harness.inbox.accept({
    ...postgresHarnessSubmission(partition, label),
    command: {
      version: 1,
      command: "Decide",
      ticketCommand: asOperationTicketCommand(event),
    },
  });
  return accepted.accepted;
}

export function finalizerTaskDone(
  graph: TicketGraph,
  task: TaskIdentity,
  verdict: "Pass" | "Fail" = "Pass",
): TicketCommand {
  return reportTaskTerminalCommand(postgresHarnessReport(graph, task, verdict));
}

export function finalizerEvaluation(cycle: number): TaskIdentity {
  return evaluationTaskOf(1, cycle, 1, 1, 1);
}

async function finalizerReport(
  harness: PostgresHarness,
  partition: Partition,
  memory: ProjectMemory,
  label: string,
  task: TaskIdentity,
  verdict: "Pass" | "Fail" = "Pass",
): Promise<ProjectMemory> {
  const accepted = await finalizerAccept(
    harness,
    partition,
    label,
    finalizerTaskDone(memory.graph, task, verdict),
  );
  if (accepted !== "Accepted") {
    throw new Error(`finalizer harness: the report was ${accepted}`);
  }
  const drained = await finalizerDrain(harness, partition, memory);
  const refused = drained.decided.find((each) => each !== "Committed");
  if (refused !== undefined) {
    throw new Error(`finalizer harness: a queued decision was ${refused}`);
  }
  return drained.memory;
}

export async function finalizerReworked(
  rig: FinalizerRig,
  project: FinalizerProject,
  memory: ProjectMemory,
  label: string,
): Promise<FinalizerProject> {
  let carried = memory;
  for (const task of [
    workTaskIdentity(project.ticket, 2),
    finalizerEvaluation(2),
  ])
    carried = await finalizerReport(
      rig.harness,
      project.partition,
      carried,
      `${label}-${task.type}`,
      task,
    );
  const [row] = await rig.harness.query(
    `SELECT request, authorizing_seq::text AS seq, request_generation::text AS generation
       FROM finalization_request
      WHERE tenant=$1 AND project=$2 AND state='Open'`,
    [project.partition.tenant, project.partition.project],
  );
  if (row === undefined)
    throw new Error(
      "finalizer harness: the second evaluation opened no landing",
    );
  return {
    ...project,
    request: String(row["request"]),
    authorizingSeq: Number(row["seq"]),
    requestGeneration: Number(row["generation"]),
    memory: carried,
  };
}

export async function finalizerBindRepository(
  rig: FinalizerRig,
  partition: Partition,
  label: string,
  named?: string,
): Promise<string> {
  const repository = named ?? `repository-${label}-${randomUUID()}`;
  await rig.harness.query(
    `INSERT INTO project_repository (tenant, project, repository, recovery_epoch, landing_kind, landing_mode, landing_policy)
     VALUES ($1,$2,$3,$4,'GitMerge','Push','Direct')`,
    [
      partition.tenant,
      partition.project,
      repository,
      await rig.harness.store.currentRecoveryEpoch(),
    ],
  );
  return repository;
}

async function finalizerBind(
  rig: FinalizerRig,
  partition: Partition,
  repository: string,
): Promise<{
  epoch: string;
  repository: string;
  revision: string;
  digest: string;
}> {
  const epoch = await rig.harness.store.currentRecoveryEpoch();
  const found = (await rig.harness.query(
    `SELECT revision, digest FROM configuration_revision WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project],
  )) as readonly { revision: string; digest: string }[];
  const pinned = found[0];
  if (pinned === undefined) {
    throw new Error("finalizer harness: the release pinned no configuration");
  }
  return { epoch, repository, ...pinned };
}

export async function finalizerEntering(
  rig: FinalizerRig,
  label: string,
  repository?: string,
  named?: Partition,
): Promise<{
  partition: Partition;
  repository: string;
  memory: ProjectMemory;
}> {
  const partition = await postgresHarnessProject(
    rig.harness.store,
    label,
    named,
  );
  const bound = await finalizerBindRepository(
    rig,
    partition,
    label,
    repository,
  );
  const first = await postgresHarnessHistory(
    rig.harness,
    partition,
    label,
    postgresHarnessJournal().length,
  );
  return {
    partition,
    repository: bound,
    memory: await finalizerReport(
      rig.harness,
      partition,
      first,
      label,
      workTaskIdentity(1, 1),
    ),
  };
}

const finalizerReworksMax = 1;

async function finalizerReworkCycle(
  rig: FinalizerRig,
  partition: Partition,
  memory: ProjectMemory,
  label: string,
  cycle: number,
): Promise<ProjectMemory> {
  const failed = await finalizerReport(
    rig.harness,
    partition,
    memory,
    `${label}-rework-${String(cycle)}`,
    finalizerEvaluation(cycle),
    "Fail",
  );
  return finalizerReport(
    rig.harness,
    partition,
    failed,
    `${label}-rework-work-${String(cycle)}`,
    workTaskIdentity(1, cycle + 1),
  );
}

export async function finalizerProject(
  rig: FinalizerRig,
  label: string,
  repository?: string,
  reworks = 0,
  named?: Partition,
): Promise<FinalizerProject> {
  if (reworks > finalizerReworksMax) {
    throw new Error(
      "finalizer harness: the released ticket cannot rework that often",
    );
  }
  const entering = await finalizerEntering(rig, label, repository, named);
  const partition = entering.partition;
  let carried = entering.memory;
  let cycle = 1;
  for (let reworked = 0; reworked < reworks; reworked++) {
    carried = await finalizerReworkCycle(rig, partition, carried, label, cycle);
    cycle += 1;
  }
  const memory = await finalizerReport(
    rig.harness,
    partition,
    carried,
    label,
    finalizerEvaluation(cycle),
  );
  const found = (await rig.harness.query(
    `SELECT request, ticket::text AS ticket, authorizing_seq::text AS seq,
            request_generation::text AS generation
       FROM finalization_request WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project],
  )) as readonly {
    request: string;
    ticket: string;
    seq: string;
    generation: string;
  }[];
  const row = found[0];
  if (row === undefined) {
    throw new Error(
      "finalizer harness: the evaluation left no finalization request",
    );
  }
  const bound = await finalizerBind(rig, partition, entering.repository);
  await finalizerBriefBranch(rig, partition, Number(row.ticket), null);
  return {
    partition,
    request: row.request,
    ticket: Number(row.ticket),
    authorizingSeq: Number(row.seq),
    requestGeneration: Number(row.generation),
    epoch: bound.epoch,
    repository: bound.repository,
    configurationRevision: bound.revision,
    configurationDigest: bound.digest,
    memory,
  };
}

type StoredBrief = Readonly<Record<string, unknown>>;

function storedBriefDigest(brief: StoredBrief): string {
  const images = (brief["images"] as readonly unknown[] | undefined) ?? [];
  return materialDigest({
    ...brief,
    images: images.length === 0 ? undefined : images,
  });
}

function finalizerReleasedMaterial(
  brief: StoredBrief,
  rest: Readonly<Record<string, unknown>> = { tasks: [] },
): { definition: string; digest: string } {
  const finalization = brief["finalization"] as StoredBrief | undefined;
  const material = {
    ...rest,
    content: { digest: storedBriefDigest(brief) },
    finalization: {
      ...finalization,
      digest: materialDigest(finalization ?? {}),
    },
  };
  return {
    definition: JSON.stringify(material),
    digest: materialDigest(material),
  };
}

export async function finalizerStoreReleasedBrief(
  query: (sql: string, values: readonly unknown[]) => Promise<unknown>,
  keys: readonly unknown[],
  brief: StoredBrief,
): Promise<void> {
  const released = finalizerReleasedMaterial(brief);
  await query(
    `INSERT INTO ticket_definition (tenant,project,ticket,definition,digest,brief)
     VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb)`,
    [...keys, released.definition, released.digest, JSON.stringify(brief)],
  );
}

export interface FinalizerSibling {
  readonly landing: "Direct" | "Serialized" | "Stacked";
  readonly phase: string;
  readonly pending: boolean;
  readonly target?: string;
  readonly after?: number;
  readonly mode?: BriefFinalizationMode;
  readonly repository?: string | null;
  readonly branch?: string;
}

export async function finalizerSibling(
  rig: FinalizerRig,
  project: FinalizerProject,
  label: string,
  how: FinalizerSibling,
): Promise<FinalizerProject> {
  const ticket = project.ticket + 1;
  const request = finalizerIdentity(`request-${label}`);
  const keys = [project.partition.tenant, project.partition.project, ticket];
  const [found] = await rig.harness.query(
    `SELECT brief FROM ticket_definition WHERE tenant=$1 AND project=$2 AND ticket=$3`,
    [project.partition.tenant, project.partition.project, project.ticket],
  );
  const brief = found?.["brief"] as StoredBrief | null | undefined;
  if (brief === null || brief === undefined)
    throw new Error("finalizer harness: the project's ticket has no brief");
  const rest = Object.fromEntries(
    Object.entries(brief).filter(
      ([field]) =>
        field !== "landing" &&
        field !== "finalization" &&
        field !== "repository",
    ),
  );
  const repository =
    how.repository === undefined ? project.repository : how.repository;
  await finalizerStoreReleasedBrief(
    (sql, values) => rig.harness.query(sql, [...values]),
    keys,
    {
      ...rest,
      ...(how.branch === undefined ? {} : { branch: how.branch }),
      ...(repository === null ? {} : { repository }),
      ...(how.landing === "Direct" ? {} : { landing: how.landing }),
      finalization: {
        mode: how.mode ?? "Push",
        ...(how.target === undefined ? {} : { target: how.target }),
      },
    },
  );
  await rig.harness.query(
    `INSERT INTO ticket_projection (tenant, project, ticket, phase, seq)
     VALUES ($1,$2,$3,$4,$5)`,
    [...keys, how.phase, project.authorizingSeq + 100],
  );
  await rig.harness.query(
    `INSERT INTO finalization_request
       (tenant, project, request, authorizing_seq, effect_position, ticket,
        ticket_version, request_generation, kind, state, work_cycle,
        finalization_generation)
     VALUES ($1,$2,$3,$4,1,$5,$4,1,'RunFinalizer',$6,1,1)`,
    [
      project.partition.tenant,
      project.partition.project,
      request,
      project.authorizingSeq + (how.after ?? 0),
      ticket,
      how.pending ? "Open" : "Fulfilled",
    ],
  );
  return { ...project, ticket, request };
}

async function finalizerReleasedBrief(
  rig: FinalizerRig,
  partition: Partition,
  ticket: number,
  edit: (brief: StoredBrief) => StoredBrief,
): Promise<void> {
  const keys = [partition.tenant, partition.project, ticket];
  const [row] = await rig.harness.query(
    `SELECT brief,definition FROM ticket_definition
      WHERE tenant=$1 AND project=$2 AND ticket=$3`,
    keys,
  );
  const brief = row?.["brief"] as StoredBrief | null | undefined;
  if (row === undefined || brief === null || brief === undefined)
    throw new Error("finalizer harness: the ticket was released with no brief");
  const edited = edit(brief);
  const released = finalizerReleasedMaterial(
    edited,
    row["definition"] as StoredBrief,
  );
  await rig.harness.query(
    `UPDATE ticket_definition SET brief=$4::jsonb,definition=$5::jsonb,digest=$6
      WHERE tenant=$1 AND project=$2 AND ticket=$3`,
    [...keys, JSON.stringify(edited), released.definition, released.digest],
  );
}

function briefWith(
  brief: StoredBrief,
  field: string,
  value: unknown,
): StoredBrief {
  const rest = Object.fromEntries(
    Object.entries(brief).filter(([key]) => key !== field),
  );
  return value === null ? rest : { ...rest, [field]: value };
}

export async function finalizerBriefBranch(
  rig: FinalizerRig,
  partition: Partition,
  ticket: number,
  branch: string | null,
): Promise<void> {
  await finalizerReleasedBrief(rig, partition, ticket, (brief) =>
    briefWith(brief, "branch", branch),
  );
}

export async function finalizerBriefFinalizationTarget(
  rig: FinalizerRig,
  partition: Partition,
  ticket: number,
  target: string,
  mode: BriefFinalizationMode = "Push",
): Promise<void> {
  await finalizerReleasedBrief(rig, partition, ticket, (brief) =>
    briefWith(brief, "finalization", { mode, target }),
  );
}

export async function finalizerBriefProposal(
  rig: FinalizerRig,
  partition: Partition,
  ticket: number,
  branch: string,
  target?: string,
): Promise<void> {
  await finalizerReleasedBrief(rig, partition, ticket, (brief) =>
    briefWith(briefWith(brief, "branch", branch), "finalization", {
      mode: "PullRequestMerge",
      ...(target === undefined ? {} : { target }),
    }),
  );
}

export async function finalizerBriefLandsNothing(
  rig: FinalizerRig,
  partition: Partition,
  ticket: number,
): Promise<void> {
  await finalizerReleasedBrief(rig, partition, ticket, (brief) =>
    briefWith(brief, "finalization", { mode: "None" }),
  );
}

export async function finalizerBriefLanding(
  rig: FinalizerRig,
  partition: Partition,
  ticket: number,
  landing: "Direct" | "Serialized" | "Stacked",
  repository: string,
): Promise<void> {
  await finalizerReleasedBrief(rig, partition, ticket, (brief) =>
    briefWith(
      briefWith(
        briefWith(brief, "landing", landing === "Direct" ? null : landing),
        "finalization",
        brief["finalization"] ?? { mode: "Push" },
      ),
      "repository",
      repository,
    ),
  );
}

function finalizerHex(): string {
  return `${randomUUID()}${randomUUID()}`.replaceAll("-", "");
}

export function finalizerCommit(): string {
  return finalizerHex().slice(0, allGitObjectIdChars[0]);
}

export function finalizerDigest(): string {
  return finalizerHex().slice(0, artifactDigestChars);
}

export function finalizerIdentity(label: string): string {
  return `${label}-${randomUUID()}`;
}

export interface FinalizerAttempt {
  readonly attempt?: string;
  readonly target?: string;
  readonly targetRef?: string;
  readonly outcome?: FinalizationAttemptOutcome;
  readonly candidate?: string | null;
  readonly failureKind?: string | null;
  readonly conflictManifest?: {
    readonly artifact: string;
    readonly digest: string;
  };
  readonly recheckCommit?: string;
  readonly restack?: {
    readonly tickets: readonly number[];
    readonly commits: readonly string[];
  };
  readonly recheckReason?: string;
  readonly recheckBaseRef?: string;
  readonly proposalBase?: { readonly ref: string; readonly commit: string };
  readonly failedChecks?: {
    readonly names: readonly string[];
    readonly truncated: boolean;
  };
}

export async function finalizerBundle(
  rig: FinalizerRig,
  project: FinalizerProject,
  label: string,
): Promise<{ bundle: string; digest: string }> {
  const bundle = finalizerIdentity(`bundle-${label}`);
  const digest = finalizerDigest();
  await rig.as(
    `INSERT INTO input_bundle (tenant, project, bundle, digest) VALUES ($1,$2,$3,$4)`,
    [project.partition.tenant, project.partition.project, bundle, digest],
  );
  await rig.as(
    `INSERT INTO input_bundle_reference
       (tenant, project, bundle, ordinal, reference_kind, reference_id, reference_digest)
     VALUES ($1,$2,$3,1,'ConfigurationRevision',$4,$5)`,
    [
      project.partition.tenant,
      project.partition.project,
      bundle,
      project.configurationRevision,
      project.configurationDigest,
    ],
  );
  return { bundle, digest };
}

export async function finalizerPrepare(
  rig: FinalizerRig,
  project: FinalizerProject,
  label: string,
  attempt: FinalizerAttempt = {},
): Promise<string> {
  const identity = attempt.attempt ?? finalizerIdentity(`attempt-${label}`);
  const outcome = attempt.outcome ?? "Prepared";
  const bundle = await finalizerBundle(rig, project, label);
  await rig.as(
    `INSERT INTO finalization_attempt
       (tenant, project, attempt, request, ticket, repository, input_bundle,
        input_bundle_digest, target_ref,
        target_commit, strategy, configuration_revision, configuration_digest,
        outcome, candidate_commit, failure_kind, attempt_digest,
        conflict_manifest, conflict_manifest_digest, proposal_base_ref,
        proposal_base_commit, recheck_commit, recheck_reason, recheck_base_ref,
        restack_tickets, restack_commits, queue_failed_checks,
        queue_failed_checks_truncated)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$21,$9,'Merge',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$22,$23,$24,$25,$26,$27)`,
    [
      project.partition.tenant,
      project.partition.project,
      identity,
      project.request,
      project.ticket,
      project.repository,
      bundle.bundle,
      bundle.digest,
      attempt.target ?? finalizerCommit(),
      project.configurationRevision,
      project.configurationDigest,
      outcome,
      outcome === "Failed" ? null : (attempt.candidate ?? finalizerCommit()),
      outcome === "Failed" ? (attempt.failureKind ?? "MergeConflict") : null,
      finalizerDigest(),
      attempt.conflictManifest?.artifact ?? null,
      attempt.conflictManifest?.digest ?? null,
      attempt.proposalBase?.ref ?? null,
      attempt.proposalBase?.commit ?? null,
      attempt.recheckCommit ?? null,
      attempt.targetRef ?? "refs/heads/main",
      attempt.recheckReason ?? null,
      attempt.recheckBaseRef ?? null,
      attempt.restack?.tickets ?? null,
      attempt.restack?.commits ?? null,
      attempt.failedChecks === undefined
        ? null
        : [...attempt.failedChecks.names],
      attempt.failedChecks?.truncated ?? null,
    ],
  );
  return identity;
}

export async function finalizerClaim(
  rig: FinalizerRig,
  project: FinalizerProject,
  owner: string,
): Promise<FinalizationClaim> {
  const claimed = await rig.as(
    `UPDATE finalization_request
        SET state='Registered', claim_owner=$4, claim_generation=claim_generation+1,
            claim_expires_at=now()+interval '60 seconds', recovery_epoch=$5
      WHERE tenant=$1 AND project=$2 AND request=$3 AND state='Open'
      RETURNING claim_generation::text AS claim_generation`,
    [
      project.partition.tenant,
      project.partition.project,
      project.request,
      owner,
      project.epoch,
    ],
  );
  const row = claimed[0];
  if (claimed.length !== 1 || row === undefined) {
    throw new Error("finalizer harness: the request was not claimable");
  }
  return {
    partition: project.partition,
    request: project.request,
    ticket: asTicketId(project.ticket),
    authorizingSeq: project.authorizingSeq,
    requestGeneration: project.requestGeneration,
    claimGeneration: Number(row["claim_generation"]),
    state: "Registered",
    kind: "RunFinalizer",
    recoveryEpoch: asRecoveryEpoch(project.epoch),
    owner: asFinalizerOwnerId(owner),
  };
}

export async function finalizerPromote(
  rig: FinalizerRig,
  project: FinalizerProject,
  label: string,
): Promise<string> {
  const candidate = finalizerCommit();
  const attempt = await finalizerPrepare(rig, project, label, { candidate });
  const permit = await finalizerGrantPermit(rig, project, attempt, label);
  await rig.as(
    `INSERT INTO finalization_reconciliation
       (tenant, project, permit, candidate_commit, target_ref, verdict, observed_commit)
     VALUES ($1,$2,$3,$4,'refs/heads/main','Promoted',$4)`,
    [project.partition.tenant, project.partition.project, permit, candidate],
  );
  await rig.as(
    `UPDATE commit_permit SET state='Concluded', concluded_at=now()
      WHERE tenant=$1 AND project=$2 AND permit=$3`,
    [project.partition.tenant, project.partition.project, permit],
  );
  return attempt;
}

export interface FinalizerGitFake extends GitPromotionPort {
  readonly acts: string[];
  target: TargetObserved;
  promotion: CandidatePromoted;
  ancestry: AncestryProved;
  preparation?: CandidatePrepared;
  integration?: CandidateIntegrated;
  held: CandidateHeld;
  contained: TargetContained;
  differing: PathsDiffering;
  fold: StackFolded;
  beforePromotion?: (promotion: CandidatePromotion) => Promise<void>;
}

export function finalizerGit(target: ObservedTarget): FinalizerGitFake {
  const fake: FinalizerGitFake = {
    acts: [],
    target: { observed: "Target", target },
    promotion: { promoted: "Advanced" },
    ancestry: { proved: "Ancestor", observed: target.commit },
    held: "Unheld",
    contained: "Contained",
    differing: { read: "Paths", differing: { paths: [], truncated: false } },
    fold: { folded: "Stack", commit: target.commit, tree: target.commit },
    readPathsDiffering: () => {
      fake.acts.push("differing");
      return Promise.resolve(fake.differing);
    },
    observeTarget: () => {
      fake.acts.push("observe");
      return Promise.resolve(fake.target);
    },
    prepareCandidate: () => {
      fake.acts.push("prepare");
      if (fake.preparation === undefined) {
        throw new Error("finalizer harness: the pass asked for a preparation");
      }
      return Promise.resolve(fake.preparation);
    },
    prepareSource: () => {
      fake.acts.push("prepare-source");
      if (fake.preparation === undefined) {
        throw new Error("finalizer harness: the pass asked for a preparation");
      }
      return Promise.resolve(fake.preparation);
    },
    proveCandidateHeld: () => {
      fake.acts.push("held");
      return Promise.resolve(fake.held);
    },
    proveTargetContained: () => {
      fake.acts.push("contained");
      return Promise.resolve(fake.contained);
    },
    integrateCandidate: () => {
      fake.acts.push("integrate");
      if (fake.integration === undefined) {
        throw new Error("finalizer harness: the pass asked for an integration");
      }
      return Promise.resolve(fake.integration);
    },
    promoteCandidate: async (promotion) => {
      fake.acts.push("promote");
      await fake.beforePromotion?.(promotion);
      return fake.promotion;
    },
    proveCandidateAncestry: () => {
      fake.acts.push("prove");
      return Promise.resolve(fake.ancestry);
    },
    proveHeadAdoptable: () => {
      fake.acts.push("adopt");
      return Promise.resolve("Unadoptable");
    },
    readCommitTree: () => {
      throw new Error("finalizer harness: the pass asked for a commit's tree");
    },
    mintStack: () => Promise.resolve({ minted: "Conflicted" }),
    foldStack: () => Promise.resolve(fake.fold),
    removeStack: () => Promise.resolve({ removed: "Removed" }),
    removeUnrecordedStack: () => Promise.resolve({ removed: "Removed" }),
  };
  return fake;
}

export function finalizerIdentities(): FinalizerIdentityFactory {
  return {
    next: () => ({
      attempt: asFinalizationAttemptId(finalizerIdentity("attempt")),
      bundle: asInputBundleId(finalizerIdentity("bundle")),
      conflict: asProjectArtifactId(finalizerIdentity("conflict")),
    }),
  };
}

export function finalizerDigestOf(canonical: CanonicalFinalization): string {
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function finalizerService(
  rig: FinalizerRig,
  git: GitPromotionPort,
  metrics: FinalizerTelemetry = silentFinalizerTelemetry,
  forges?: ChangeProposalForges,
  bounds: Partial<FinalizerConfig> = {},
): FinalizerService {
  const artifacts = artifactStore({ root: rig.artifactRoot });
  return {
    store: postgresFinalizer(rig.pool),
    git,
    forges: forges ?? finalizerNoForges,
    ticketBriefs: postgresTicketBrief(rig.pool),
    stacks: postgresEvaluationStack(rig.pool),
    restackRefusals: restackRefusals(),
    handoffs: artifacts,
    artifacts,
    pipelinePaths: [".github/workflows/"],
    identities: finalizerIdentities(),
    digestOf: finalizerDigestOf,
    config: checkedFinalizerConfig({
      ...finalizerDefaults,
      claimStepsPerPassMax: 1,
      ...bounds,
    }),
    metrics,
  };
}

export interface FinalizerHandoff {
  readonly path: string;
  readonly content: string;
}

export interface FinalizerWork {
  readonly execution: string;
  readonly attempt: string;
  readonly manifest: string;
}

export function finalizerStoreArtifact(
  rig: FinalizerRig,
  project: FinalizerProject,
  work: FinalizerWork,
  handoff: FinalizerHandoff,
): void {
  const file = artifactAttemptFile(
    artifactProjectDirectory(
      rig.artifactRoot,
      project.partition.tenant,
      project.partition.project,
    ),
    work.execution,
    work.attempt,
    asArtifactPath(handoff.path),
  );
  if (file === undefined) {
    throw new Error(`finalizer harness: ${handoff.path} resolves nowhere`);
  }
  mkdirSync(dirname(file), { recursive: true });
  rmSync(file, { force: true });
  writeFileSync(file, handoff.content, { mode: 0o440 });
  chmodSync(file, 0o440);
}

async function finalizerSpawnRequest(
  rig: FinalizerRig,
  project: FinalizerProject,
): Promise<{ request: string; task: number; ordinal: number }> {
  const found = (await rig.harness.query(
    `SELECT t.request, t.task::text AS task,
            (SELECT count(*) FROM execution_result r
              WHERE r.tenant = t.tenant AND r.project = t.project)::text AS taken
       FROM execution_request_task t
       JOIN execution_request q
         ON q.tenant = t.tenant AND q.project = t.project AND q.request = t.request
      WHERE t.tenant = $1 AND t.project = $2 AND t.kind = 'Work'
        AND q.kind = 'SpawnWork' AND q.ticket = $3
        AND NOT EXISTS (SELECT 1 FROM execution e
                         WHERE e.tenant = t.tenant AND e.project = t.project
                           AND e.ticket = $3 AND e.task = t.task)
      ORDER BY t.task LIMIT 1`,
    [project.partition.tenant, project.partition.project, project.ticket],
  )) as readonly { request: string; task: string; taken: string }[];
  const row = found[0];
  if (row === undefined) {
    throw new Error("finalizer harness: the dispatch left no work task");
  }
  return {
    request: row.request,
    task: Number(row.task),
    ordinal: Number(row.taken) + 1,
  };
}

async function finalizerCompletion(
  rig: FinalizerRig,
  project: FinalizerProject,
  label: string,
): Promise<string> {
  const operation = finalizerIdentity(`completion-${label}`);
  await rig.harness.query(
    `INSERT INTO operation
       (tenant, project, operation, authority_kind, authority_subject, admission,
        key_version, key_digest, payload_digest, command, command_tag)
     VALUES ($1,$2,$3,'${executionSchedulerAuthorityKind}','fixture',
             'CorrectnessReducing','fixture-v1',$4,$4,'{}','ReportTaskTerminal')`,
    [
      project.partition.tenant,
      project.partition.project,
      operation,
      finalizerDigest(),
    ],
  );
  return operation;
}

async function finalizerDeclareHandoffs(
  rig: FinalizerRig,
  project: FinalizerProject,
  work: FinalizerWork,
  handoffs: readonly FinalizerHandoff[],
): Promise<void> {
  for (const [index, handoff] of handoffs.entries()) {
    await rig.harness.query(
      `INSERT INTO execution_result_artifact
         (tenant, project, manifest, ordinal, role, path, digest, bytes)
       VALUES ($1,$2,$3,$4,'Handoff',$5,$6,$7)`,
      [
        project.partition.tenant,
        project.partition.project,
        work.manifest,
        index + 1,
        handoff.path,
        createHash("sha256").update(handoff.content, "utf8").digest("hex"),
        Buffer.byteLength(handoff.content, "utf8"),
      ],
    );
    finalizerStoreArtifact(rig, project, work, handoff);
  }
}

export async function finalizerPassedWork(
  rig: FinalizerRig,
  project: FinalizerProject,
  label: string,
  handoffs: readonly FinalizerHandoff[],
  digest: string = finalizerDigest(),
): Promise<FinalizerWork> {
  const work: FinalizerWork = {
    execution: finalizerIdentity(`execution-${label}`),
    attempt: finalizerIdentity(`attempt-run-${label}`),
    manifest: finalizerIdentity(`manifest-${label}`),
  };
  const { tenant, project: named } = project.partition;
  const request = await finalizerSpawnRequest(rig, project);
  await rig.harness.query(
    `INSERT INTO execution
       (tenant, project, execution, ticket, task, source_request, account, cluster,
        configuration_revision, configuration_digest, status)
     SELECT $1,$2,$3,$4,$5,$6,a.account,a.cluster,$7,$8,'Running'
       FROM capacity_account a WHERE a.account = ${accountIdentityFunction}($1,$2)`,
    [
      tenant,
      named,
      work.execution,
      project.ticket,
      request.task,
      request.request,
      project.configurationRevision,
      project.configurationDigest,
    ],
  );
  await rig.harness.query(
    `INSERT INTO execution_attempt
       (tenant, project, execution, attempt, attempt_number, recovery_epoch, state, ended_at,
        capability, capability_secret_digest, manifest)
     VALUES ($1,$2,$3,$4,1,$5,'Reported',now(),
             'capability-' || gen_random_uuid(), repeat('0',64), 'manifest-' || gen_random_uuid())`,
    [tenant, named, work.execution, work.attempt, project.epoch],
  );
  await rig.harness.query(
    `INSERT INTO execution_result
       (tenant, project, manifest, execution, attempt, manifest_ordinal,
        schema_version, digest, verdict)
     VALUES ($1,$2,$3,$4,$5,$6,1,$7,'Pass')`,
    [
      tenant,
      named,
      work.manifest,
      work.execution,
      work.attempt,
      request.ordinal,
      digest,
    ],
  );
  await rig.harness.query(
    `UPDATE execution
        SET status='Terminal', outcome='Passed', result_manifest=$4,
            completion_operation=$5, terminal_at=now()
      WHERE tenant=$1 AND project=$2 AND execution=$3`,
    [
      tenant,
      named,
      work.execution,
      work.manifest,
      await finalizerCompletion(rig, project, label),
    ],
  );
  await finalizerDeclareHandoffs(rig, project, work, handoffs);
  return work;
}

const finalizerSpawnTasksMax = 8;

export async function finalizerSpawnTasks(
  rig: FinalizerRig,
  project: FinalizerProject,
  tasks: readonly number[],
): Promise<void> {
  if (tasks.length > finalizerSpawnTasksMax) {
    throw new Error(
      "finalizer harness: that is more work tasks than a case widens a spawn by",
    );
  }
  const found = (await rig.harness.query(
    `SELECT t.request FROM execution_request_task t
       JOIN execution_request q
         ON q.tenant = t.tenant AND q.project = t.project AND q.request = t.request
      WHERE t.tenant = $1 AND t.project = $2 AND t.kind = 'Work'
        AND q.kind = 'SpawnWork' AND q.ticket = $3
      ORDER BY t.task DESC LIMIT 1`,
    [project.partition.tenant, project.partition.project, project.ticket],
  )) as readonly { request: string }[];
  const spawn = found[0];
  if (spawn === undefined) {
    throw new Error("finalizer harness: the ticket has no work spawn to widen");
  }
  for (const task of tasks) {
    await rig.harness.query(
      `INSERT INTO execution_request_task
         (tenant, project, request, task, kind, cycle)
       VALUES ($1,$2,$3,$4,'Work',$4)`,
      [
        project.partition.tenant,
        project.partition.project,
        spawn.request,
        task,
      ],
    );
  }
}

export async function finalizerDeclareSource(
  rig: FinalizerRig,
  project: FinalizerProject,
  work: FinalizerWork,
  ref: string,
  commit: string,
  declared?: string,
): Promise<void> {
  const base = declared ?? finalizerCommit();
  await rig.harness.query(
    `INSERT INTO execution_result_source
       (tenant, project, manifest, repository, ref, commit, base, expected_base)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`,
    [
      project.partition.tenant,
      project.partition.project,
      work.manifest,
      project.repository,
      ref,
      commit,
      base,
    ],
  );
}

export async function finalizerSerializedSubject(
  rig: FinalizerRig,
  label: string,
): Promise<{
  project: FinalizerProject;
  remote: FinalizerRemote;
  worked: string;
}> {
  const { project, remote, work } = await finalizerSubject(rig, label, []);
  const base = finalizerGitVerb(remote.origin, "rev-parse", "refs/heads/main");
  const ref = `refs/heads/chuggy/tickets/${String(project.ticket)}/attempts/one`;
  const worked = finalizerRemoteAttempt(remote, "worker.txt", "worker\n", ref);
  await finalizerDeclareSource(rig, project, work, ref, worked, base);
  await finalizerBriefLanding(
    rig,
    project.partition,
    project.ticket,
    "Serialized",
    project.repository,
  );
  return { project, remote, worked };
}

export async function finalizerEntries(
  rig: FinalizerRig,
  partition: Partition,
): Promise<number> {
  const counted = (await rig.harness.query(
    `SELECT count(*)::text AS held FROM journal_entry WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project],
  )) as readonly { held: string }[];
  return Number(counted[0]?.held ?? "-1");
}

export async function finalizerPhase(
  rig: FinalizerRig,
  partition: Partition,
): Promise<unknown> {
  const found = await rig.harness.query(
    `SELECT phase FROM ticket_projection WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project],
  );
  return found[0]?.["phase"];
}

export async function finalizerLifecycle(
  rig: FinalizerRig,
  partition: Partition,
  lifecycle: Lifecycle,
): Promise<void> {
  await rig.harness.query(
    `UPDATE project SET lifecycle=$3 WHERE tenant=$1 AND project=$2`,
    [partition.tenant, partition.project, lifecycle],
  );
}

export async function finalizerExpireClaim(
  rig: FinalizerRig,
  project: FinalizerProject,
): Promise<void> {
  await rig.as(
    `UPDATE finalization_request SET claim_expires_at = now() - interval '1 hour'
      WHERE tenant=$1 AND project=$2 AND claim_owner IS NOT NULL`,
    [project.partition.tenant, project.partition.project],
  );
}

export async function finalizerGrantPermit(
  rig: FinalizerRig,
  project: FinalizerProject,
  attempt: string,
  label: string,
): Promise<string> {
  const permit = finalizerIdentity(`permit-${label}`);
  await rig.as(
    `INSERT INTO commit_permit
       (tenant, project, permit, attempt, recovery_epoch, lifecycle_generation)
     VALUES ($1,$2,$3,$4,$5,1)`,
    [
      project.partition.tenant,
      project.partition.project,
      permit,
      attempt,
      project.epoch,
    ],
  );
  return permit;
}
