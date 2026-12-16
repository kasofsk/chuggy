import {
  asCanonicalConfiguration,
  asConfigurationRevisionId,
  type CanonicalConfiguration,
  type ConfigurationRevisionId,
  type DeclaredConfiguration,
  type ReleaseConfigurationFault,
} from "./authoring.ts";
import type {
  GitObjectId,
  GitRefName,
  RepositoryBinding,
  RepositoryId,
} from "./finalizer.ts";
import type { Authority } from "./operationInbox.ts";
import type { Partition } from "./projectStore.ts";
import {
  repositoryConfigurationFilesReadiness,
  repositoryConfigurationReferencedRead,
  type RepositoryConfigurationFileReady,
  type RepositoryConfigurationRefusal as JudgedRepositoryConfigurationRefusal,
} from "../contract/repositoryConfigurationReadiness.ts";
import type { RepositoryConfigurationFault } from "../contract/rosters.ts";
import { assertNever } from "../domain/assertNever.ts";
import {
  importRepositoryActions,
  type RepositoryActionImportOutcome,
  type RepositoryActionImportPorts,
} from "./repositoryAction.ts";
import {
  asRepositoryConfigurationName,
  asRepositoryConfigurationPath,
  repositoryConfigurationRoot,
  type RepositoryConfigurationName,
  type RepositoryConfigurationPath,
} from "./repositoryConfigurationIdentity.ts";
import {
  repositoryConfigurationIgnoredAnsweredMax,
  repositoryConfigurationImportRefusalsKeptMax,
  textCodePointsCount,
} from "../contract/http.ts";
import {
  repositoryDeclarationPathCharsMax,
  type RepositoryDeclarationFile,
  type RepositoryDeclarationListing,
} from "../contract/repositoryDeclaration.ts";
import {
  repositoryDeclarationUnavailableOutcome,
  type RepositoryDeclarationSnapshotRequest,
  type RepositoryDeclarationUnavailable,
} from "./repositoryDeclarationSnapshot.ts";
import type { RepositoryConfigurationReferenced } from "../contract/repositoryConfigurationReference.ts";
import {
  repositoryReadEvidenceHeld,
  type RepositoryReadEvidence,
} from "./repositoryReadEvidence.ts";
export * from "./repositoryConfigurationIdentity.ts";
export type { RepositoryConfigurationReferenced } from "../contract/repositoryConfigurationReference.ts";

export interface RepositoryConfigurationIgnored {
  readonly paths: readonly string[];
  readonly truncated: boolean;
}

export function repositoryConfigurationIgnoredField(
  ignored: RepositoryConfigurationIgnored | undefined,
): { readonly ignored?: RepositoryConfigurationIgnored } {
  return ignored === undefined ? {} : { ignored };
}

export function repositoryConfigurationIgnored(input: {
  readonly listing: RepositoryDeclarationListing;
  readonly skipped: readonly string[];
}): RepositoryConfigurationIgnored | undefined {
  if (input.listing.listed === "Unlisted") return undefined;
  const directory = repositoryConfigurationRoot.slice(0, -1);
  const outside =
    input.listing.listed === "Entries"
      ? input.listing.entries
          .filter((entry) => !(entry.directory && entry.path === directory))
          .map((entry) => (entry.directory ? `${entry.path}/` : entry.path))
      : [];
  const found = [...outside, ...input.skipped];
  const named = found
    .filter(
      (path) => textCodePointsCount(path) <= repositoryDeclarationPathCharsMax,
    )
    .sort();
  const truncated =
    input.listing.listed === "Overflowed" ||
    named.length < found.length ||
    named.length > repositoryConfigurationIgnoredAnsweredMax;
  const paths = named.slice(0, repositoryConfigurationIgnoredAnsweredMax);
  return paths.length === 0 && !truncated ? undefined : { paths, truncated };
}

export type RepositoryConfigurationSnapshotRead =
  | {
      readonly read: "Snapshot";
      readonly files: readonly RepositoryDeclarationFile[];
    }
  | { readonly read: "Absent"; readonly absent: "Commit" }
  | {
      readonly read: "Absent";
      readonly absent: "ConfigurationDirectory";
      readonly ignored?: RepositoryConfigurationIgnored;
    }
  | ({ readonly read: "Unavailable" } & RepositoryDeclarationUnavailable)
  | {
      readonly read: "Refused";
      readonly refused: "Credential" | "Snapshot";
    };

export type RepositoryConfigurationReferencedRead =
  | {
      readonly read: "Referenced";
      readonly files: readonly RepositoryConfigurationReferenced[];
    }
  | Exclude<
      RepositoryConfigurationSnapshotRead,
      | { readonly read: "Snapshot" }
      | { readonly absent: "ConfigurationDirectory" }
    >;

export interface RepositoryConfigurationSnapshotPort {
  snapshot(
    request: RepositoryDeclarationSnapshotRequest,
  ): Promise<RepositoryConfigurationSnapshotRead>;
  referenced(
    request: RepositoryDeclarationSnapshotRequest,
    paths: readonly string[],
  ): Promise<RepositoryConfigurationReferencedRead>;
}

export type RepositoryDefaultBranchRead =
  | {
      readonly read: "Branch";
      readonly branch: GitRefName;
      readonly commit: GitObjectId;
    }
  | { readonly read: "Absent" }
  | {
      readonly read: "Unavailable";
      readonly evidence?: RepositoryReadEvidence;
    };

export interface RepositoryDefaultBranchPort {
  defaultBranch(
    repository: RepositoryBinding,
  ): Promise<RepositoryDefaultBranchRead>;
}

export interface RepositoryConfigurationDeclaration {
  readonly repository: RepositoryId;
  readonly commit: GitObjectId;
  readonly name: RepositoryConfigurationName;
  readonly path: RepositoryConfigurationPath;
  readonly revision: ConfigurationRevisionId;
  readonly canonical: CanonicalConfiguration;
  readonly configuration: DeclaredConfiguration;
  readonly workloadPaths: Readonly<Record<string, string>>;
}

export type { RepositoryConfigurationFault };

export interface RepositoryConfigurationRefusal extends Omit<
  JudgedRepositoryConfigurationRefusal,
  "configurationFault"
> {
  readonly configurationFault?: ReleaseConfigurationFault;
}

export type RepositoryConfigurationImportReadiness =
  | {
      readonly readiness: "Ready";
      readonly declarations: readonly RepositoryConfigurationDeclaration[];
    }
  | {
      readonly readiness: "Refused";
      readonly faults: readonly RepositoryConfigurationRefusal[];
    };

export type RepositoryConfigurationsImported =
  | { readonly imported: "Imported" }
  | { readonly imported: "IdentityConflict" }
  | { readonly imported: "StaleBinding" };

export interface RepositoryConfigurationStore {
  importRepositoryConfigurations(input: {
    readonly partition: Partition;
    readonly binding: RepositoryBinding;
    readonly authority: Authority;
    readonly declarations: readonly RepositoryConfigurationDeclaration[];
  }): Promise<RepositoryConfigurationsImported>;
}

export interface ProjectRepositoryBindingRead {
  binding(
    partition: Partition,
    repository?: RepositoryId,
  ): Promise<RepositoryBinding | undefined>;
}

export interface RepositoryConfigurationImportPorts {
  readonly bindings: ProjectRepositoryBindingRead;
  readonly snapshots: RepositoryConfigurationSnapshotPort;
  readonly store: RepositoryConfigurationStore;
  readonly attempts: RepositoryConfigurationImportAttempts;
}

export interface RepositoryConfigurationHeadImportPorts extends RepositoryConfigurationImportPorts {
  readonly heads: RepositoryDefaultBranchPort;
}

export type RepositoryConfigurationImportOutcome =
  | { readonly result: "NotFound" }
  | { readonly result: "RepositoryAbsent" }
  | { readonly result: "SnapshotAbsent"; readonly absent: "Commit" }
  | {
      readonly result: "SnapshotAbsent";
      readonly absent: "ConfigurationDirectory";
      readonly ignored?: RepositoryConfigurationIgnored;
    }
  | ({ readonly result: "Unavailable" } & RepositoryDeclarationUnavailable)
  | {
      readonly result: "SnapshotRefused";
      readonly refused: "Credential" | "Snapshot";
    }
  | {
      readonly result: "DeclarationsRefused";
      readonly faults: readonly RepositoryConfigurationRefusal[];
    }
  | { readonly result: "IdentityConflict" }
  | { readonly result: "StaleBinding" }
  | { readonly result: "Imported"; readonly declarations: number };

export type RepositoryConfigurationImportAttempted = Exclude<
  RepositoryConfigurationImportOutcome,
  { readonly result: "NotFound" } | { readonly result: "RepositoryAbsent" }
>;

export const allRepositoryConfigurationImportAttemptResults = [
  "Imported",
  "SnapshotAbsent",
  "Unavailable",
  "SnapshotRefused",
  "DeclarationsRefused",
  "IdentityConflict",
  "StaleBinding",
] as const satisfies readonly RepositoryConfigurationImportAttempted["result"][];

export const allRepositoryConfigurationImportAbsences = [
  "Commit",
  "ConfigurationDirectory",
] as const;

export type RepositoryConfigurationImportAttemptOutcome =
  | {
      readonly result: Exclude<
        (typeof allRepositoryConfigurationImportAttemptResults)[number],
        "SnapshotAbsent"
      >;
    }
  | {
      readonly result: "SnapshotAbsent";
      readonly absent: (typeof allRepositoryConfigurationImportAbsences)[number];
    }
  | ({
      readonly result: "DeclarationsRefused";
    } & RepositoryConfigurationImportRefusalsKept);

export interface RepositoryConfigurationImportRefusalsKept {
  readonly refusals: readonly RepositoryConfigurationRefusal[];
  readonly refusalCount: number;
}

export function repositoryConfigurationImportRefusalsKept(
  faults: readonly RepositoryConfigurationRefusal[],
): RepositoryConfigurationImportRefusalsKept {
  if (faults.length === 0)
    throw new RangeError("a refused import names no refusal");
  return {
    refusals: faults.slice(0, repositoryConfigurationImportRefusalsKeptMax),
    refusalCount: faults.length,
  };
}

export interface RepositoryConfigurationImportAttempt {
  readonly attemptedAt: string;
  readonly commit?: GitObjectId;
  readonly outcome: RepositoryConfigurationImportAttemptOutcome;
}

export interface RepositoryConfigurationImportAttempts {
  record(attempt: {
    readonly partition: Partition;
    readonly repository: RepositoryId;
    readonly commit?: GitObjectId;
    readonly outcome: RepositoryConfigurationImportAttemptOutcome;
  }): Promise<void>;
}

function importRepositoryConfigurationsAttemptOutcome(
  outcome: RepositoryConfigurationImportAttempted,
): RepositoryConfigurationImportAttemptOutcome {
  switch (outcome.result) {
    case "SnapshotAbsent":
      return { result: outcome.result, absent: outcome.absent };
    case "DeclarationsRefused":
      return {
        result: outcome.result,
        ...repositoryConfigurationImportRefusalsKept(outcome.faults),
      };
    case "Unavailable":
    case "SnapshotRefused":
    case "IdentityConflict":
    case "StaleBinding":
    case "Imported":
      return { result: outcome.result };
    default:
      return assertNever(outcome);
  }
}

async function importRepositoryConfigurationsKept(
  attempts: RepositoryConfigurationImportAttempts,
  binding: RepositoryBinding,
  commit: GitObjectId | undefined,
  outcome: RepositoryConfigurationImportAttempted,
): Promise<RepositoryConfigurationImportAttempted> {
  await attempts.record({
    partition: binding.partition,
    repository: binding.repository,
    ...(commit === undefined ? {} : { commit }),
    outcome: importRepositoryConfigurationsAttemptOutcome(outcome),
  });
  return outcome;
}

export async function importRepositoryConfigurations(input: {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly commit: GitObjectId;
  readonly authority: Authority;
  readonly ports: RepositoryConfigurationImportPorts;
}): Promise<RepositoryConfigurationImportOutcome> {
  const binding = await input.ports.bindings.binding(
    input.partition,
    input.repository,
  );
  if (binding === undefined) return { result: "RepositoryAbsent" };
  return importRepositoryConfigurationsKept(
    input.ports.attempts,
    binding,
    input.commit,
    await importRepositoryConfigurationsBound({ ...input, binding }),
  );
}

export async function importRepositoryConfigurationsAtHead(input: {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly authority: Authority;
  readonly ports: RepositoryConfigurationHeadImportPorts;
}): Promise<RepositoryConfigurationImportOutcome> {
  const binding = await input.ports.bindings.binding(
    input.partition,
    input.repository,
  );
  if (binding === undefined) return { result: "RepositoryAbsent" };
  const head = await input.ports.heads.defaultBranch(binding);
  if (head.read !== "Branch")
    return importRepositoryConfigurationsHeadUnread(
      input.ports.attempts,
      binding,
      head,
    );
  return importRepositoryConfigurationsKept(
    input.ports.attempts,
    binding,
    head.commit,
    await importRepositoryConfigurationsBound({
      ...input,
      binding,
      commit: head.commit,
    }),
  );
}

export function importRepositoryConfigurationsHeadUnread(
  attempts: RepositoryConfigurationImportAttempts,
  binding: RepositoryBinding,
  head: Exclude<RepositoryDefaultBranchRead, { readonly read: "Branch" }>,
): Promise<RepositoryConfigurationImportAttempted> {
  switch (head.read) {
    case "Absent":
      return importRepositoryConfigurationsKept(attempts, binding, undefined, {
        result: "SnapshotAbsent",
        absent: "Commit",
      });
    case "Unavailable":
      return importRepositoryConfigurationsKept(
        attempts,
        binding,
        undefined,
        repositoryDeclarationUnavailableOutcome({
          unavailable:
            head.evidence !== undefined && !("git" in head.evidence)
              ? "Credential"
              : "Repository",
          ...(head.evidence === undefined ? {} : { evidence: head.evidence }),
        }),
      );
    default:
      return assertNever(head);
  }
}

async function importRepositoryConfigurationsBound(input: {
  readonly binding: RepositoryBinding;
  readonly commit: GitObjectId;
  readonly authority: Authority;
  readonly ports: RepositoryConfigurationImportPorts;
}): Promise<RepositoryConfigurationImportAttempted> {
  const binding = input.binding;
  const read = await readRepositoryConfigurations(input.ports.snapshots, {
    repository: binding,
    commit: input.commit,
  });
  if (read.result !== "Ready") return read;
  const imported = await input.ports.store.importRepositoryConfigurations({
    partition: binding.partition,
    binding,
    authority: input.authority,
    declarations: read.declarations,
  });
  switch (imported.imported) {
    case "Imported":
      return { result: "Imported", declarations: read.declarations.length };
    case "IdentityConflict":
      return { result: "IdentityConflict" };
    case "StaleBinding":
      return { result: "StaleBinding" };
    default:
      return assertNever(imported);
  }
}

export type RepositoryConfigurationRead =
  | Extract<
      RepositoryConfigurationImportOutcome,
      {
        readonly result:
          | "SnapshotAbsent"
          | "Unavailable"
          | "SnapshotRefused"
          | "DeclarationsRefused";
      }
    >
  | {
      readonly result: "Ready";
      readonly declarations: readonly RepositoryConfigurationDeclaration[];
    };

export async function readRepositoryConfigurations(
  snapshots: RepositoryConfigurationSnapshotPort,
  request: RepositoryDeclarationSnapshotRequest,
): Promise<RepositoryConfigurationRead> {
  const snapshot = await snapshots.snapshot(request);
  switch (snapshot.read) {
    case "Absent":
      return snapshot.absent === "Commit"
        ? { result: "SnapshotAbsent", absent: "Commit" }
        : {
            result: "SnapshotAbsent",
            absent: "ConfigurationDirectory",
            ...repositoryConfigurationIgnoredField(snapshot.ignored),
          };
    case "Unavailable":
      return repositoryDeclarationUnavailableOutcome(snapshot);
    case "Refused":
      return { result: "SnapshotRefused", refused: snapshot.refused };
    case "Snapshot": {
      const referenced = await readRepositoryConfigurationsReferenced(
        snapshots,
        request,
        snapshot.files,
      );
      if ("read" in referenced)
        return readRepositoryConfigurationsUnread(referenced);
      const readiness = repositoryConfigurationImportReadiness({
        repository: request.repository.repository,
        commit: request.commit,
        files: snapshot.files,
        referenced,
      });
      return readiness.readiness === "Refused"
        ? { result: "DeclarationsRefused", faults: readiness.faults }
        : { result: "Ready", declarations: readiness.declarations };
    }
    default:
      return assertNever(snapshot);
  }
}

export type RepositoryConfigurationHeadOutcome =
  | { readonly result: "NotFound" }
  | { readonly result: "RepositoryAbsent" }
  | ({ readonly result: "Unavailable" } & RepositoryDeclarationUnavailable)
  | { readonly result: "BranchAbsent" }
  | {
      readonly result: "Read";
      readonly branch: GitRefName;
      readonly commit: GitObjectId;
      readonly read: Exclude<
        RepositoryConfigurationRead,
        { readonly result: "Unavailable" }
      >;
    };

export type RepositoryConfigurationHeadPorts = Pick<
  RepositoryConfigurationHeadImportPorts,
  "bindings" | "snapshots" | "heads"
>;

export async function readRepositoryConfigurationHead(input: {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly ports: RepositoryConfigurationHeadPorts;
}): Promise<RepositoryConfigurationHeadOutcome> {
  const binding = await input.ports.bindings.binding(
    input.partition,
    input.repository,
  );
  if (binding === undefined) return { result: "RepositoryAbsent" };
  const head = await input.ports.heads.defaultBranch(binding);
  switch (head.read) {
    case "Absent":
      return { result: "BranchAbsent" };
    case "Unavailable":
      return repositoryDeclarationUnavailableOutcome({
        unavailable:
          head.evidence !== undefined && !("git" in head.evidence)
            ? "Credential"
            : "Repository",
        ...(head.evidence === undefined ? {} : { evidence: head.evidence }),
      });
    case "Branch": {
      const read = await readRepositoryConfigurations(input.ports.snapshots, {
        repository: binding,
        commit: head.commit,
      });
      return read.result === "Unavailable"
        ? read
        : { result: "Read", branch: head.branch, commit: head.commit, read };
    }
    default:
      return assertNever(head);
  }
}

async function readRepositoryConfigurationsReferenced(
  snapshots: RepositoryConfigurationSnapshotPort,
  request: RepositoryDeclarationSnapshotRequest,
  files: readonly RepositoryDeclarationFile[],
): Promise<
  | ReadonlyMap<string, RepositoryConfigurationReferenced>
  | Exclude<
      RepositoryConfigurationReferencedRead,
      { readonly read: "Referenced" }
    >
> {
  const read = await repositoryConfigurationReferencedRead<
    Exclude<
      RepositoryConfigurationReferencedRead,
      { readonly read: "Referenced" }
    >
  >(files, (paths) => snapshots.referenced(request, paths));
  return read.read === "Referenced" ? read.referenced : read.stopped;
}

function readRepositoryConfigurationsUnread(
  read: Exclude<
    RepositoryConfigurationReferencedRead,
    { readonly read: "Referenced" }
  >,
): RepositoryConfigurationRead {
  switch (read.read) {
    case "Absent":
      return { result: "SnapshotAbsent", absent: "Commit" };
    case "Unavailable":
      return repositoryDeclarationUnavailableOutcome(read);
    case "Refused":
      return { result: "SnapshotRefused", refused: read.refused };
    default:
      return assertNever(read);
  }
}

export interface RepositoryConfigurationPartitionImport {
  readonly partition: Partition;
  readonly outcome: RepositoryConfigurationImportOutcome;
}

export async function importRepositoryConfigurationPartitions(input: {
  readonly partitions: readonly Partition[];
  readonly repository: RepositoryId;
  readonly commit: GitObjectId;
  readonly authority: Authority;
  readonly ports: RepositoryConfigurationImportPorts;
}): Promise<readonly RepositoryConfigurationPartitionImport[]> {
  const imports: RepositoryConfigurationPartitionImport[] = [];
  for (const partition of input.partitions) {
    imports.push({
      partition,
      outcome: await importRepositoryConfigurations({
        partition,
        repository: input.repository,
        commit: input.commit,
        authority: input.authority,
        ports: input.ports,
      }),
    });
  }
  return imports;
}

export const repositoryBindingsPerImportMax = 1_000;

export interface RepositoryBindingListed {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly boundAt: string;
}

export interface RepositoryBindingListing {
  bindings(max: number): Promise<readonly RepositoryBindingListed[]>;
}

export type BoundRepositoryImportSkip =
  | "Unbound"
  | "RepositoryEmpty"
  | "CommitAbsent"
  | "ConfigurationDirectoryAbsent";

export type BoundRepositoryActionImportSkip = Exclude<
  BoundRepositoryImportSkip,
  "ConfigurationDirectoryAbsent"
>;

export type BoundRepositoryImportFailure<
  Outcome = RepositoryConfigurationImportOutcome,
> =
  | {
      readonly failure: "HeadUnavailable";
      readonly evidence?: RepositoryReadEvidence;
    }
  | { readonly failure: "Raised" }
  | { readonly failure: "Import"; readonly outcome: Outcome };

export type BoundRepositoryImportResult<
  Skip = BoundRepositoryImportSkip,
  Outcome = RepositoryConfigurationImportOutcome,
> =
  | {
      readonly result: "Imported";
      readonly commit: GitObjectId;
      readonly declarations: number;
    }
  | {
      readonly result: "Skipped";
      readonly why: Skip;
      readonly ignored?: RepositoryConfigurationIgnored;
    }
  | {
      readonly result: "Failed";
      readonly failure: BoundRepositoryImportFailure<Outcome>;
    };

export type BoundRepositoryActionImportResult = BoundRepositoryImportResult<
  BoundRepositoryActionImportSkip,
  RepositoryActionImportOutcome
>;

export interface BoundRepositoryImport {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly result: BoundRepositoryImportResult;
  readonly actions: BoundRepositoryActionImportResult;
}

export interface BoundRepositoryImportPorts
  extends RepositoryConfigurationHeadImportPorts, RepositoryActionImportPorts {
  readonly listing: RepositoryBindingListing;
}

type BoundRepositoryHead =
  | {
      readonly head: "Commit";
      readonly binding: RepositoryBinding;
      readonly commit: GitObjectId;
    }
  | {
      readonly head: "None";
      readonly result: BoundRepositoryImportResult<
        "Unbound" | "RepositoryEmpty",
        never
      >;
    };

const importBoundRepositoryRaised = {
  result: "Failed",
  failure: { failure: "Raised" },
} as const;

async function importBoundRepositoryHead(
  bound: RepositoryBindingListed,
  ports: BoundRepositoryImportPorts,
): Promise<BoundRepositoryHead> {
  try {
    const binding = await ports.bindings.binding(
      bound.partition,
      bound.repository,
    );
    if (binding === undefined)
      return { head: "None", result: { result: "Skipped", why: "Unbound" } };
    const head = await ports.heads.defaultBranch(binding);
    if (head.read !== "Branch")
      await importRepositoryConfigurationsHeadUnread(
        ports.attempts,
        binding,
        head,
      );
    switch (head.read) {
      case "Absent":
        return {
          head: "None",
          result: { result: "Skipped", why: "RepositoryEmpty" },
        };
      case "Unavailable":
        return {
          head: "None",
          result: {
            result: "Failed",
            failure: {
              failure: "HeadUnavailable",
              ...(head.evidence === undefined
                ? {}
                : { evidence: head.evidence }),
            },
          },
        };
      case "Branch":
        return { head: "Commit", binding, commit: head.commit };
      default:
        return assertNever(head);
    }
  } catch {
    return { head: "None", result: importBoundRepositoryRaised };
  }
}

async function importBoundRepositoryAttempted<Result>(
  attempt: () => Promise<Result>,
): Promise<Result | typeof importBoundRepositoryRaised> {
  try {
    return await attempt();
  } catch {
    return importBoundRepositoryRaised;
  }
}

function boundRepositoryImportResult(
  commit: GitObjectId,
  outcome: RepositoryConfigurationImportOutcome,
): BoundRepositoryImportResult {
  if (outcome.result === "Imported")
    return { result: "Imported", commit, declarations: outcome.declarations };
  if (outcome.result === "SnapshotAbsent")
    return outcome.absent === "Commit"
      ? { result: "Skipped", why: "CommitAbsent" }
      : {
          result: "Skipped",
          why: "ConfigurationDirectoryAbsent",
          ...repositoryConfigurationIgnoredField(outcome.ignored),
        };
  return { result: "Failed", failure: { failure: "Import", outcome } };
}

function boundRepositoryActionImportResult(
  commit: GitObjectId,
  outcome: RepositoryActionImportOutcome,
): BoundRepositoryActionImportResult {
  if (outcome.result === "Imported")
    return { result: "Imported", commit, declarations: outcome.declarations };
  if (outcome.result === "CommitAbsent")
    return { result: "Skipped", why: "CommitAbsent" };
  return { result: "Failed", failure: { failure: "Import", outcome } };
}

async function importBoundRepository(
  bound: RepositoryBindingListed,
  authority: Authority,
  ports: BoundRepositoryImportPorts,
): Promise<Pick<BoundRepositoryImport, "result" | "actions">> {
  const head = await importBoundRepositoryHead(bound, ports);
  if (head.head === "None")
    return { result: head.result, actions: head.result };
  const { binding, commit } = head;
  return {
    result: await importBoundRepositoryAttempted(async () =>
      boundRepositoryImportResult(
        commit,
        await importRepositoryConfigurations({
          partition: bound.partition,
          repository: bound.repository,
          commit,
          authority,
          ports,
        }),
      ),
    ),
    actions: await importBoundRepositoryAttempted(async () =>
      boundRepositoryActionImportResult(
        commit,
        await importRepositoryActions({ binding, commit, ports }),
      ),
    ),
  };
}

export interface BoundRepositoryImportRun {
  readonly imports: readonly BoundRepositoryImport[];
  readonly truncated: boolean;
}

export async function importBoundRepositories(input: {
  readonly authority: Authority;
  readonly ports: BoundRepositoryImportPorts;
  readonly bindingsMax?: number;
}): Promise<BoundRepositoryImportRun> {
  const bindingsMax = input.bindingsMax ?? repositoryBindingsPerImportMax;
  const listed = await input.ports.listing.bindings(bindingsMax);
  const imports: BoundRepositoryImport[] = [];
  for (const bound of listed)
    imports.push({
      partition: bound.partition,
      repository: bound.repository,
      ...(await importBoundRepository(bound, input.authority, input.ports)),
    });
  return { imports, truncated: listed.length >= bindingsMax };
}

export function boundRepositoryImportLineWhere(
  bound: Pick<BoundRepositoryImport, "partition" | "repository">,
): string {
  return `${bound.partition.tenant}/${bound.partition.project} ${bound.repository}`;
}

type BoundRepositoryImportOutcome =
  RepositoryConfigurationImportOutcome | RepositoryActionImportOutcome;

function boundRepositoryImportFailureHeld(
  failure: BoundRepositoryImportFailure<BoundRepositoryImportOutcome>,
): BoundRepositoryImportFailure<BoundRepositoryImportOutcome> {
  switch (failure.failure) {
    case "HeadUnavailable":
      return failure.evidence === undefined
        ? failure
        : {
            ...failure,
            evidence: repositoryReadEvidenceHeld(failure.evidence),
          };
    case "Raised":
      return failure;
    case "Import":
      return failure.outcome.result !== "Unavailable" ||
        failure.outcome.evidence === undefined
        ? failure
        : {
            ...failure,
            outcome: {
              ...failure.outcome,
              evidence: repositoryReadEvidenceHeld(failure.outcome.evidence),
            },
          };
    default:
      return assertNever(failure);
  }
}

function boundRepositoryImportLineIgnored(
  ignored: RepositoryConfigurationIgnored | undefined,
): string {
  return ignored === undefined ? "" : `; ignored: ${JSON.stringify(ignored)}`;
}

function boundRepositoryImportLineWords(
  result: BoundRepositoryImportResult<string, BoundRepositoryImportOutcome>,
): string {
  switch (result.result) {
    case "Imported":
      return `imported at ${result.commit}`;
    case "Skipped":
      return `skipped: ${result.why}${boundRepositoryImportLineIgnored(result.ignored)}`;
    case "Failed":
      return `failed: ${JSON.stringify(boundRepositoryImportFailureHeld(result.failure))}`;
    default:
      return assertNever(result);
  }
}

export function boundRepositoryImportLine(
  bound: BoundRepositoryImport,
): string {
  return `${boundRepositoryImportLineWhere(bound)} ${boundRepositoryImportLineWords(bound.result)}`;
}

export function boundRepositoryActionImportLine(
  bound: BoundRepositoryImport,
): string {
  return `${boundRepositoryImportLineWhere(bound)} actions ${boundRepositoryImportLineWords(bound.actions)}`;
}

export interface BoundRepositoryImportReported {
  readonly line: string;
  readonly failed: boolean;
}

export function boundRepositoryImportReport(
  bound: BoundRepositoryImport,
): readonly BoundRepositoryImportReported[] {
  return [
    {
      line: boundRepositoryImportLine(bound),
      failed: bound.result.result === "Failed",
    },
    {
      line: boundRepositoryActionImportLine(bound),
      failed: bound.actions.result === "Failed",
    },
  ];
}

export function boundRepositoryImportTruncation(
  run: BoundRepositoryImportRun,
  bindingsMax: number,
): string | undefined {
  return run.truncated
    ? `the listing filled its bound of ${String(bindingsMax)} bindings and the rest of the estate is unimported`
    : undefined;
}

export function boundRepositoryImportFinding(
  run: BoundRepositoryImportRun,
  followingFailed: number,
): string | undefined {
  const failed = run.imports.filter(
    (bound) =>
      bound.result.result === "Failed" || bound.actions.result === "Failed",
  ).length;
  const findings = [
    ...(failed === 0
      ? []
      : [`${String(failed)} of ${String(run.imports.length)} bindings failed`]),
    ...(followingFailed === 0
      ? []
      : [`following failed on ${String(followingFailed)} tickets or bindings`]),
  ];
  return findings.length === 0 ? undefined : findings.join("; ");
}

function repositoryConfigurationRevision(
  commit: GitObjectId,
  name: RepositoryConfigurationName,
): ConfigurationRevisionId {
  return asConfigurationRevisionId(`repository:${commit}:${name}`);
}

function repositoryConfigurationDeclaration(
  ready: RepositoryConfigurationFileReady,
  repository: RepositoryId,
  commit: GitObjectId,
): RepositoryConfigurationDeclaration {
  const name = asRepositoryConfigurationName(ready.name);
  const path = asRepositoryConfigurationPath(ready.path);
  if (name === undefined || path === undefined)
    throw new TypeError("a ready declaration names no configuration");
  return {
    repository,
    commit,
    name,
    path,
    revision: repositoryConfigurationRevision(commit, name),
    canonical: asCanonicalConfiguration(ready.canonical),
    configuration: ready.configuration,
    workloadPaths: ready.workloadPaths,
  };
}

export function repositoryConfigurationImportReadiness(input: {
  readonly repository: RepositoryId;
  readonly commit: GitObjectId;
  readonly files: readonly RepositoryDeclarationFile[];
  readonly referenced?: ReadonlyMap<string, RepositoryConfigurationReferenced>;
}): RepositoryConfigurationImportReadiness {
  const readiness = repositoryConfigurationFilesReadiness(input);
  return readiness.readiness === "Refused"
    ? {
        readiness: "Refused",
        faults: readiness.faults.map((fault) => fault.refusal),
      }
    : {
        readiness: "Ready",
        declarations: readiness.declarations.map((ready) =>
          repositoryConfigurationDeclaration(
            ready,
            input.repository,
            input.commit,
          ),
        ),
      };
}
