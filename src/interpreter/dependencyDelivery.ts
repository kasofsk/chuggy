import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import { nativeHttpDraftDependenciesMax } from "../contract/http.ts";
import type { ChangeProposalStatus } from "./changeProposal.ts";
import type { CommitAncestry, CommitAncestryPort } from "./commitAncestry.ts";
import type { DispatchSource } from "./executionSource.ts";
import type { GitObjectId, GitRefName, RepositoryId } from "./finalizer.ts";
import type { DependencyPins } from "./projectDecision.ts";
import type { Partition } from "./projectStore.ts";
import type { ProjectRepositoryBindingRead } from "./repositoryConfiguration.ts";
import type { ResultManifestId } from "./resultManifest.ts";
import type { ExecutionId } from "./schedulerIdentity.ts";
import type { TicketBriefPort } from "./ticketBrief.ts";
import {
  ticketLandingProposal,
  ticketLandingState,
  type TicketLandingRecord,
  type TicketLandingsStore,
} from "./ticketLandings.ts";

export const dependencyDeliveriesMax = nativeHttpDraftDependenciesMax;

export interface DependencyResult {
  readonly manifest: ResultManifestId;
  readonly repository?: RepositoryId;
  readonly commit?: GitObjectId;
  readonly ref?: GitRefName;
}

export interface DependencyAccepted {
  readonly dependency: TicketId;
  readonly result: number;
}

export interface DependencyResultPort {
  accepted(
    partition: Partition,
    dependency: TicketId,
    result: number,
  ): Promise<DependencyResult | undefined>;
}

export interface DependencyProposal {
  readonly url?: string;
  readonly headRef: string;
  readonly headCommit: GitObjectId;
  readonly baseRef: string;
  readonly status?: ChangeProposalStatus;
  readonly mergedHead?: GitObjectId;
}

export type DependencyChange =
  | {
      readonly change: "Landed";
      readonly commit: GitObjectId;
      readonly ref: string;
      readonly proposal?: DependencyProposal;
    }
  | { readonly change: "Proposed"; readonly proposal: DependencyProposal }
  | {
      readonly change: "Committed";
      readonly commit: GitObjectId;
      readonly ref?: GitRefName;
    }
  | { readonly change: "Unsourced" };

function dependencyChangeProposal(
  landing: TicketLandingRecord,
): DependencyProposal | undefined {
  if (landing.proposal === undefined) return undefined;
  const { url, headRef, headCommit, baseRef, status, mergedHead } =
    ticketLandingProposal(landing.proposal);
  return {
    ...(url === undefined ? {} : { url }),
    headRef,
    headCommit,
    baseRef,
    ...(status === undefined ? {} : { status }),
    ...(mergedHead === undefined ? {} : { mergedHead }),
  };
}

export function dependencyChange(
  result: DependencyResult,
  landing: TicketLandingRecord | undefined,
): DependencyChange {
  if (landing?.request === "Fulfilled" && landing.concluded === "Succeeded") {
    const standing = ticketLandingState(landing);
    const proposal = dependencyChangeProposal(landing);
    if (standing.state === "Landed") {
      const ref = proposal?.baseRef ?? landing.attempt?.targetRef;
      if (ref === undefined)
        throw new Error(
          "dependency delivery: a landing at a commit names no ref it landed on",
        );
      return {
        change: "Landed",
        commit: standing.landedCommit,
        ref,
        ...(proposal === undefined ? {} : { proposal }),
      };
    }
    if (proposal !== undefined) return { change: "Proposed", proposal };
  }
  if (result.commit === undefined) return { change: "Unsourced" };
  return {
    change: "Committed",
    commit: result.commit,
    ...(result.ref === undefined ? {} : { ref: result.ref }),
  };
}

export function dependencyChangeCommit(
  change: DependencyChange,
): GitObjectId | undefined {
  switch (change.change) {
    case "Landed":
    case "Committed":
      return change.commit;
    case "Proposed":
      return change.proposal.headCommit;
    case "Unsourced":
      return undefined;
    default:
      return assertNever(change);
  }
}

async function dependencyLandingNewest(
  landings: TicketLandingsStore,
  partition: Partition,
  dependency: TicketId,
): Promise<TicketLandingRecord | undefined> {
  return (await landings.landings(partition, dependency, 1))?.at(-1);
}

export interface DependencyPinningPorts {
  readonly results: DependencyResultPort;
  readonly landings: TicketLandingsStore;
  readonly bindings: ProjectRepositoryBindingRead;
  readonly ancestry: CommitAncestryPort;
}

export interface DependencyPinningPort {
  pins(input: {
    readonly partition: Partition;
    readonly source: DispatchSource;
    readonly accepted: readonly DependencyAccepted[];
  }): Promise<DependencyPins>;
}

async function dependencyPinningAncestries(
  ports: DependencyPinningPorts,
  partition: Partition,
  repository: RepositoryId,
  tip: GitObjectId,
  commits: readonly GitObjectId[],
): Promise<readonly (readonly [GitObjectId, CommitAncestry])[]> {
  if (commits.length === 0) return [];
  const binding = await ports.bindings.binding(partition, repository);
  if (binding === undefined) return [];
  return Promise.all(
    commits.map(async (candidate) => {
      const ancestry = await ports.ancestry
        .ancestry({ repository: binding, candidate, tip })
        .catch((): CommitAncestry => "Unknown");
      return [candidate, ancestry] as const;
    }),
  );
}

async function dependencyPinningOf(
  ports: DependencyPinningPorts,
  partition: Partition,
  source: DispatchSource,
  accepted: readonly DependencyAccepted[],
): Promise<DependencyPins> {
  if (accepted.length > dependencyDeliveriesMax)
    throw new RangeError(
      "dependency delivery: a ticket names more dependencies than a draft may",
    );
  const results: ResultManifestId[] = [];
  const asked = new Set<GitObjectId>();
  for (const { dependency, result } of accepted) {
    const found = await ports.results.accepted(partition, dependency, result);
    if (found === undefined)
      throw new Error(
        "dependency delivery: a dependency's accepted result is not one its rows hold",
      );
    results.push(found.manifest);
    if (
      source.repository === undefined ||
      found.repository !== source.repository
    )
      continue;
    const commit = dependencyChangeCommit(
      dependencyChange(
        found,
        await dependencyLandingNewest(ports.landings, partition, dependency),
      ),
    );
    if (commit !== undefined) asked.add(commit);
  }
  const answered =
    source.repository === undefined || source.commit === undefined
      ? []
      : await dependencyPinningAncestries(
          ports,
          partition,
          source.repository,
          source.commit,
          [...asked],
        );
  return {
    results,
    ancestors: answered.flatMap(([commit, ancestry]) =>
      ancestry === "Ancestor" ? [commit] : [],
    ),
    nonAncestors: answered.flatMap(([commit, ancestry]) =>
      ancestry === "NotAncestor" ? [commit] : [],
    ),
  };
}

export function dependencyPinning(
  ports: DependencyPinningPorts,
): DependencyPinningPort {
  return {
    pins: ({ partition, source, accepted }) =>
      dependencyPinningOf(ports, partition, source, accepted),
  };
}

export interface DependencyPinnedResult extends DependencyResult {
  readonly dependency: TicketId;
  readonly report?: string;
}

export interface DependencyPinned {
  readonly repository?: RepositoryId;
  readonly began?: GitObjectId;
  readonly startsAtBegan: boolean;
  readonly results: readonly DependencyPinnedResult[];
  readonly ancestors: readonly GitObjectId[];
  readonly nonAncestors: readonly GitObjectId[];
}

export type DependencyPinnedRead =
  | { readonly read: "Pinned"; readonly pinned: DependencyPinned }
  | { readonly read: "Unavailable" };

export interface DependencyPinnedPort {
  pinned(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<DependencyPinnedRead>;
}

export interface DependencyRepository {
  readonly repository: RepositoryId;
  readonly own: boolean;
}

export interface DependencyHistory {
  readonly commit: GitObjectId;
  readonly began: GitObjectId;
  readonly startsAtBegan: boolean;
  readonly ancestry: CommitAncestry;
}

export interface DependencyDelivery {
  readonly dependency: TicketId;
  readonly title?: string;
  readonly repository?: DependencyRepository;
  readonly change: DependencyChange;
  readonly history?: DependencyHistory;
  readonly report?: string;
}

export type DependencyDeliveriesRead =
  | {
      readonly read: "Deliveries";
      readonly deliveries: readonly DependencyDelivery[];
    }
  | { readonly read: "Unavailable" };

export interface DependencyDeliveriesPort {
  deliveries(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<DependencyDeliveriesRead>;
}

export interface DependencyDeliveriesPorts {
  readonly pinned: DependencyPinnedPort;
  readonly landings: TicketLandingsStore;
  readonly briefs: TicketBriefPort;
}

function dependencyDeliveriesReadOne(
  pinned: DependencyPinned,
  result: DependencyPinnedResult,
  landing: TicketLandingRecord | undefined,
  title: string | undefined,
): DependencyDelivery {
  const change = dependencyChange(result, landing);
  const commit = dependencyChangeCommit(change);
  const own =
    result.repository !== undefined && result.repository === pinned.repository;
  const ancestry: CommitAncestry =
    commit === undefined
      ? "Unknown"
      : pinned.ancestors.includes(commit)
        ? "Ancestor"
        : pinned.nonAncestors.includes(commit)
          ? "NotAncestor"
          : "Unknown";
  return {
    dependency: result.dependency,
    ...(title === undefined ? {} : { title }),
    ...(result.repository === undefined
      ? {}
      : { repository: { repository: result.repository, own } }),
    change,
    ...(own && commit !== undefined && pinned.began !== undefined
      ? {
          history: {
            commit,
            began: pinned.began,
            startsAtBegan: pinned.startsAtBegan,
            ancestry,
          },
        }
      : {}),
    ...(result.report === undefined ? {} : { report: result.report }),
  };
}

async function dependencyDeliveriesReadOf(
  ports: DependencyDeliveriesPorts,
  partition: Partition,
  execution: ExecutionId,
): Promise<DependencyDeliveriesRead> {
  const read = await ports.pinned.pinned(partition, execution);
  if (read.read === "Unavailable") return read;
  const gathered: {
    readonly result: DependencyPinnedResult;
    readonly landing: TicketLandingRecord | undefined;
    readonly title: string | undefined;
  }[] = [];
  for (const result of read.pinned.results) {
    gathered.push({
      result,
      landing: await dependencyLandingNewest(
        ports.landings,
        partition,
        result.dependency,
      ),
      title: (await ports.briefs.brief(partition, result.dependency))?.title,
    });
  }
  return {
    read: "Deliveries",
    deliveries: gathered.map(({ result, landing, title }) =>
      dependencyDeliveriesReadOne(read.pinned, result, landing, title),
    ),
  };
}

export function dependencyDeliveriesRead(
  ports: DependencyDeliveriesPorts,
): DependencyDeliveriesPort {
  return {
    deliveries: (partition, execution) =>
      dependencyDeliveriesReadOf(ports, partition, execution),
  };
}
