import {
  repositoryBindingNarrowed,
  repositoryBindingWidened,
  repositoryTargetObserved,
  type GitObjectId,
  type GitPromotionPort,
  type GitRefName,
  type RepositoryId,
} from "./finalizer.ts";
import type { ChangeIdentity, ChangeIdentityPort } from "./changeIdentity.ts";
import type { CommitAncestry, CommitAncestryPort } from "./commitAncestry.ts";
import type { CommitTreePort } from "./commitTree.ts";
import { asTicketId } from "../domain/ids.ts";
import { stackRefOf } from "./evaluationStack.ts";
import type { EvaluationStackSpawn } from "./evaluationStackSpawn.ts";
import type { Partition } from "./projectStore.ts";
import type { ProjectRepositoryBindingRead } from "./repositoryConfiguration.ts";
import { digestFold, type ResultManifestId } from "./resultManifest.ts";
import {
  briefFinalizationTarget,
  type TicketBriefPort,
} from "./ticketBrief.ts";
import {
  unsourcedTicketReference,
  type ExecutionSourceObservation,
  type ExecutionSourceObservationPort,
} from "./executionSource.ts";

export interface WorkSourceHistory {
  readonly manifests: readonly ResultManifestId[];
}

export interface TicketSourceRow {
  readonly repository?: RepositoryId;
  readonly commit?: GitObjectId;
  readonly ref?: GitRefName;
}

export interface ExecutionSourceHistoryPort {
  workSource(partition: Partition, ticket: number): Promise<WorkSourceHistory>;
  ticketSource(
    partition: Partition,
    ticket: number,
    source: number,
  ): Promise<TicketSourceRow | undefined>;
  workResultBases(
    partition: Partition,
    ticket: number,
    commit: GitObjectId,
    limit: number,
  ): Promise<readonly GitObjectId[]>;
  failedLandingBase(
    partition: Partition,
    ticket: number,
  ): Promise<GitObjectId | undefined>;
}

export const changeBaseStepsMax = 256;

async function executionChangeBase(
  history: Pick<ExecutionSourceHistoryPort, "workResultBases">,
  partition: Partition,
  ticket: number,
  commit: GitObjectId,
): Promise<GitObjectId | undefined> {
  let at = commit;
  for (let step = 0; step <= changeBaseStepsMax; step += 1) {
    const bases = await history.workResultBases(partition, ticket, at, 2);
    const [base, ...others] = bases;
    if (base === undefined) return at;
    if (others.length > 0) return undefined;
    at = base;
  }
  return undefined;
}

async function executionSourceChangeBase(
  bindings: ProjectRepositoryBindingRead,
  ancestry: CommitAncestryPort,
  history: ExecutionSourceHistoryPort,
  request: { readonly partition: Partition; readonly ticket: number },
  row: { readonly repository: RepositoryId; readonly commit: GitObjectId },
): Promise<GitObjectId | undefined> {
  const walked = await executionChangeBase(
    history,
    request.partition,
    request.ticket,
    row.commit,
  );
  const landed = await history.failedLandingBase(
    request.partition,
    request.ticket,
  );
  if (landed === undefined || landed === walked) return walked;
  const repository = await bindings.binding(request.partition, row.repository);
  if (repository === undefined) return walked;
  const answer = await ancestry
    .ancestry({ repository, candidate: landed, tip: row.commit })
    .catch((): CommitAncestry => "Unknown");
  return answer === "Ancestor" ? landed : walked;
}

async function executionExpectedTree(
  bindings: ProjectRepositoryBindingRead,
  trees: Partial<CommitTreePort>,
  request: { readonly partition: Partition; readonly kind: string },
  row: { readonly repository: RepositoryId; readonly commit: GitObjectId },
): Promise<GitObjectId | undefined> {
  if (request.kind !== "Evaluation" || trees.tree === undefined)
    return undefined;
  const repository = await bindings.binding(request.partition, row.repository);
  if (repository === undefined) return undefined;
  return trees
    .tree({ repository, commit: row.commit })
    .catch((): undefined => undefined);
}

async function executionChangeIdentity(
  ports: {
    readonly bindings: ProjectRepositoryBindingRead;
    readonly git: Pick<GitPromotionPort, "observeTarget">;
    readonly identities: Partial<ChangeIdentityPort>;
    readonly briefs: TicketBriefPort | undefined;
  },
  request: {
    readonly partition: Partition;
    readonly ticket: number;
    readonly kind: string;
  },
  row: { readonly repository: RepositoryId; readonly commit: GitObjectId },
): Promise<ChangeIdentity | undefined> {
  const { identities, briefs } = ports;
  if (
    request.kind !== "Evaluation" ||
    identities.changeIdentity === undefined ||
    briefs === undefined
  )
    return undefined;
  const repository = await ports.bindings.binding(
    request.partition,
    row.repository,
  );
  if (repository === undefined) return undefined;
  const brief = await briefs.brief(request.partition, request.ticket);
  const observed = await ports.git
    .observeTarget(
      repositoryBindingNarrowed(
        repositoryBindingWidened(repository),
        briefFinalizationTarget(brief?.finalization),
      ),
    )
    .catch((): undefined => undefined);
  if (observed?.observed !== "Target") return undefined;
  return identities
    .changeIdentity({
      repository,
      work: row.commit,
      target: observed.target.commit,
    })
    .catch((): undefined => undefined);
}

async function executionSourceObserved(
  bindings: ProjectRepositoryBindingRead,
  git: Pick<GitPromotionPort, "observeTarget">,
  request: Parameters<ExecutionSourceObservationPort["observe"]>[0],
): ReturnType<ExecutionSourceObservationPort["observe"]> {
  if (request.repository === undefined)
    return {
      observed: "Source",
      source: { reference: unsourcedTicketReference },
    };
  const bound = await bindings.binding(request.partition, request.repository);
  if (bound === undefined)
    return { observed: "Unreadable", evidence: "RefUnreadable" };
  const observed = await repositoryTargetObserved(git, bound, request.ref);
  if (observed.observed !== "Target") return observed;
  return {
    observed: "Source",
    source: {
      reference: digestFold(observed.target.commit),
      repository: bound.repository,
      commit: observed.target.commit,
      ...(observed.target.ref === undefined
        ? {}
        : { ref: observed.target.ref }),
    },
  };
}

function executionSourceStack(
  stacks: EvaluationStackSpawn | undefined,
  request: Parameters<ExecutionSourceObservationPort["spawnSource"]>[0],
): ReturnType<EvaluationStackSpawn["spawned"]> | undefined {
  return request.kind === "Evaluation" && request.cycle !== undefined
    ? stacks?.spawned({
        partition: request.partition,
        ticket: asTicketId(request.ticket),
        cycle: request.cycle,
        deferredPasses: request.deferredPasses ?? 0,
      })
    : undefined;
}

export function executionSourceObservation(
  bindings: ProjectRepositoryBindingRead,
  git: Pick<GitPromotionPort, "observeTarget">,
  history: ExecutionSourceHistoryPort,
  ancestry: CommitAncestryPort &
    Partial<CommitTreePort> &
    Partial<ChangeIdentityPort>,
  stacks?: EvaluationStackSpawn,
  briefs?: TicketBriefPort,
): ExecutionSourceObservationPort {
  return {
    observe: (request) => executionSourceObserved(bindings, git, request),
    spawnSource: async (request) => {
      const row = await history.ticketSource(
        request.partition,
        request.ticket,
        request.source,
      );
      if (row?.repository === undefined || row.commit === undefined)
        return undefined;
      const work =
        request.kind === "Evaluation"
          ? await history.workSource(request.partition, request.ticket)
          : undefined;
      const at = { repository: row.repository, commit: row.commit };
      const changeBase = await executionSourceChangeBase(
        bindings,
        ancestry,
        history,
        request,
        at,
      );
      const stack = await executionSourceStack(stacks, request);
      const record = stack?.stack === "Stack" ? stack.record : undefined;
      const expectedTree =
        record?.stackTree ??
        (await executionExpectedTree(bindings, ancestry, request, at));
      const changeIdentity = await executionChangeIdentity(
        { bindings, git, identities: ancestry, briefs },
        request,
        at,
      );
      return {
        repository: row.repository,
        target:
          record === undefined
            ? {
                commit: row.commit,
                ...(row.ref === undefined ? {} : { ref: row.ref }),
              }
            : {
                commit: record.stackCommit,
                ref: stackRefOf(request.ticket, record.cycle),
              },
        manifests: work?.manifests ?? [],
        ...(changeBase === undefined ? {} : { changeBase }),
        ...(expectedTree === undefined ? {} : { expectedTree }),
        ...(changeIdentity === undefined ? {} : { changeIdentity }),
        ...(record === undefined ? {} : { stack: { record } }),
        ...(stack?.stack === "Pending" ? { stackPending: true as const } : {}),
      } satisfies ExecutionSourceObservation;
    },
  };
}
