import { z } from "zod";

import { asBoundedText } from "./boundedText.ts";
import type { QueueFailedChecks } from "./queueFailedChecks.ts";
import {
  finalizerIdentityCharsMax,
  type CandidateFile,
  type ConflictSummary,
  type FinalizationAttemptId,
  type FinalizationAttemptOutcome,
  type FinalizationClaim,
  type FinalizationFailureKind,
  type FinalizationRecheckReason,
  type GitObjectId,
  type GitRefName,
  type InputBundle,
  type InputBundleId,
  type InputBundleReference,
  type IntegrationStrategy,
  type ObservedTarget,
  type RepositoryId,
} from "./finalizer.ts";
import type { Partition } from "./projectStore.ts";
import type { StackMember } from "./stackChoice.ts";
import {
  candidateBytesMax,
  candidateExecutionsMax,
  candidateFilesMax,
} from "./finalizer.ts";
import type { AttemptId, ExecutionId } from "./schedulerIdentity.ts";
import type {
  ArtifactDigest,
  ArtifactFailure,
  ArtifactPath,
  ArtifactSite,
  ResultManifestId,
} from "./resultManifest.ts";

declare const projectArtifactIdBrand: unique symbol;
declare const canonicalFinalizationBrand: unique symbol;

export type ProjectArtifactId = string & {
  readonly [projectArtifactIdBrand]: true;
};

export type CanonicalFinalization = string & {
  readonly [canonicalFinalizationBrand]: true;
};

export type FinalizationDigestFunction = (
  canonical: CanonicalFinalization,
) => string;

export const conflictManifestBytesMax = 262_144;

export const handoffReservedDirectory = ".git";

export function asProjectArtifactId(value: string): ProjectArtifactId {
  return asBoundedText(
    value,
    "project artifact",
    finalizerIdentityCharsMax,
  ) as ProjectArtifactId;
}

export interface PinnedConfiguration {
  readonly revision: string;
  readonly digest: string;
}

export interface HandoffWork {
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly spawn: string;
  readonly task: number;
  readonly manifest: ResultManifestId;
  readonly configuration: PinnedConfiguration;
}

export interface HandoffArtifact {
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly path: ArtifactPath;
  readonly digest: ArtifactDigest;
  readonly bytes: number;
}

export interface HandoffSource {
  readonly execution: ExecutionId;
  readonly attempt: AttemptId;
  readonly repository: RepositoryId;
  readonly ref: GitRefName;
  readonly commit: GitObjectId;
  readonly base: GitObjectId;
  readonly expectedBase: GitObjectId;
}

export interface HandoffGathering {
  readonly work: readonly HandoffWork[];
  readonly artifacts: readonly HandoffArtifact[];
  readonly sources: readonly HandoffSource[];
}

interface TicketHandoffBase {
  readonly manifests: readonly ResultManifestId[];
  readonly configuration: PinnedConfiguration;
}

export type TicketHandoff =
  | (TicketHandoffBase & {
      readonly kind: "Artifacts";
      readonly artifacts: readonly HandoffArtifact[];
    })
  | (TicketHandoffBase & {
      readonly kind: "Source";
      readonly source: HandoffSource;
    });

export type HandoffRefusal =
  | "ConfigurationDisagrees"
  | "PathIsReserved"
  | "PathIsDeclaredTwice"
  | "TooManyArtifacts"
  | "TooManyBytes"
  | "TooManyExecutions"
  | "SourceDeclaredTwice"
  | "SourceAndArtifactsMixed"
  | "SourceBaseDisagrees";

export const allHandoffRefusals: readonly HandoffRefusal[] = [
  "ConfigurationDisagrees",
  "PathIsReserved",
  "PathIsDeclaredTwice",
  "TooManyArtifacts",
  "TooManyBytes",
  "TooManyExecutions",
  "SourceDeclaredTwice",
  "SourceAndArtifactsMixed",
  "SourceBaseDisagrees",
];

export type HandoffAccepted =
  | { readonly accepted: "Handoff"; readonly handoff: TicketHandoff }
  | {
      readonly accepted: "Refused";
      readonly refusal: HandoffRefusal;
      readonly configuration: PinnedConfiguration;
    }
  | { readonly accepted: "NoPassedWork" };

function handoffOneConfiguration(work: readonly HandoffWork[]): boolean {
  const first = work[0];
  if (first === undefined) return false;
  return work.every(
    (each) =>
      each.configuration.revision === first.configuration.revision &&
      each.configuration.digest === first.configuration.digest,
  );
}

function handoffPathRefusal(
  artifacts: readonly HandoffArtifact[],
): HandoffRefusal | undefined {
  const seen = new Set<string>();
  for (const artifact of artifacts) {
    if (artifact.path.split("/")[0] === handoffReservedDirectory) {
      return "PathIsReserved";
    }
    if (seen.has(artifact.path)) return "PathIsDeclaredTwice";
    seen.add(artifact.path);
  }
  return undefined;
}

function handoffArtifactRefusal(
  artifacts: readonly HandoffArtifact[],
): HandoffRefusal | undefined {
  if (artifacts.length > candidateFilesMax) return "TooManyArtifacts";
  const bytes = artifacts.reduce((total, each) => total + each.bytes, 0);
  if (bytes > candidateBytesMax) return "TooManyBytes";
  return handoffPathRefusal(artifacts);
}

export function handoffSuperseded(
  gathering: HandoffGathering,
): HandoffGathering {
  const latest = gathering.work.reduce<HandoffWork | undefined>(
    (highest, each) =>
      highest === undefined || each.task > highest.task ? each : highest,
    undefined,
  );
  if (latest === undefined) return gathering;
  const work = gathering.work.filter((each) => each.spawn === latest.spawn);
  const declared = new Set<string>(work.map((each) => each.execution));
  return {
    work,
    artifacts: gathering.artifacts.filter((each) =>
      declared.has(each.execution),
    ),
    sources: gathering.sources.filter((each) => declared.has(each.execution)),
  };
}

export function handoffAccepted(gathering: HandoffGathering): HandoffAccepted {
  const first = gathering.work[0];
  if (first === undefined) return { accepted: "NoPassedWork" };
  const configuration = first.configuration;
  if (gathering.work.length > candidateExecutionsMax) {
    return { accepted: "Refused", refusal: "TooManyExecutions", configuration };
  }
  if (gathering.sources.length > 1) {
    return {
      accepted: "Refused",
      refusal: "SourceDeclaredTwice",
      configuration,
    };
  }
  if (gathering.sources.length > 0 && gathering.artifacts.length > 0) {
    return {
      accepted: "Refused",
      refusal: "SourceAndArtifactsMixed",
      configuration,
    };
  }
  if (gathering.sources.some((source) => source.base !== source.expectedBase)) {
    return {
      accepted: "Refused",
      refusal: "SourceBaseDisagrees",
      configuration,
    };
  }
  const refusal = handoffArtifactRefusal(gathering.artifacts);
  if (refusal !== undefined) {
    return { accepted: "Refused", refusal, configuration };
  }
  if (!handoffOneConfiguration(gathering.work)) {
    return {
      accepted: "Refused",
      refusal: "ConfigurationDisagrees",
      configuration,
    };
  }
  return {
    accepted: "Handoff",
    handoff: {
      manifests: [...new Set(gathering.work.map((each) => each.manifest))],
      configuration,
      ...(gathering.sources[0] === undefined
        ? { kind: "Artifacts", artifacts: gathering.artifacts }
        : { kind: "Source", source: gathering.sources[0] }),
    },
  };
}

export interface HandoffRequest {
  readonly partition: Partition;
  readonly artifacts: readonly HandoffArtifact[];
}

export type HandoffRead =
  | { readonly read: "Files"; readonly files: readonly CandidateFile[] }
  | {
      readonly read: "Rejected";
      readonly failure: ArtifactFailure;
      readonly at: ArtifactSite;
    }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number };

export interface HandoffContentPort {
  readHandoff(request: HandoffRequest): Promise<HandoffRead>;
}

export interface ProjectArtifactWrite {
  readonly partition: Partition;
  readonly artifact: ProjectArtifactId;
  readonly content: Uint8Array;
}

export type ProjectArtifactWritten =
  | { readonly written: "Artifact"; readonly digest: ArtifactDigest }
  | { readonly written: "Unavailable"; readonly retryAfterSeconds: number };

export interface ProjectArtifactReadRequest {
  readonly partition: Partition;
  readonly artifact: ProjectArtifactId;
}

export type ProjectArtifactRead =
  | { readonly read: "Content"; readonly content: Uint8Array }
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number };

export interface ProjectArtifactPort {
  writeArtifact(write: ProjectArtifactWrite): Promise<ProjectArtifactWritten>;
  readArtifact(
    request: ProjectArtifactReadRequest,
  ): Promise<ProjectArtifactRead>;
}

export interface PreparationIdentity {
  readonly attempt: FinalizationAttemptId;
  readonly bundle: InputBundleId;
  readonly conflict: ProjectArtifactId;
}

export interface FinalizerIdentityFactory {
  next(partition: Partition): PreparationIdentity;
}

export interface AttemptRecord {
  readonly claim: FinalizationClaim;
  readonly repository: RepositoryId;
  readonly attempt: FinalizationAttemptId;
  readonly bundle: InputBundle;
  readonly target: ObservedTarget;
  readonly strategy: IntegrationStrategy;
  readonly configuration: PinnedConfiguration;
  readonly outcome: FinalizationAttemptOutcome;
  readonly candidate?: GitObjectId;
  readonly failureKind?: FinalizationFailureKind;
  readonly conflictManifest?: ProjectArtifactId;
  readonly conflictDigest?: string;
  readonly proposalBase?: Pick<ObservedTarget, "ref" | "commit">;
  readonly groupCommit?: GitObjectId;
  readonly failedChecks?: QueueFailedChecks;
  readonly recheckCommit?: GitObjectId;
  readonly recheckReason?: FinalizationRecheckReason;
  readonly recheckBaseRef?: GitRefName;
  readonly restackBeneath?: readonly StackMember[];
  readonly attemptDigest: string;
}

export type AttemptRecorded =
  { readonly recorded: "Attempt" } | { readonly recorded: "Fenced" };

export interface FinalizerPreparationStore {
  handoffGathering(claim: FinalizationClaim): Promise<HandoffGathering>;

  recordAttempt(record: AttemptRecord): Promise<AttemptRecorded>;
}

export const finalizationDigestFormat = "chuggy:finalization:v1";

export const inputBundleCanonicalPart = "bundle";

export const changeProposalCanonicalPart = "proposal";

function finalizationParts(parts: readonly string[]): CanonicalFinalization {
  return parts
    .map((part) => `${String(part.length)}:${part}`)
    .join("") as CanonicalFinalization;
}

export function canonicalInputBundle(
  partition: Partition,
  bundle: InputBundleId,
  references: readonly InputBundleReference[],
): CanonicalFinalization {
  return finalizationParts([
    finalizationDigestFormat,
    inputBundleCanonicalPart,
    partition.tenant,
    partition.project,
    bundle,
    String(references.length),
    ...references.flatMap((reference) => [
      reference.kind,
      reference.reference,
      reference.digest ?? "",
    ]),
  ]);
}

export function canonicalChangeProposalRequest(
  claim: FinalizationClaim,
): CanonicalFinalization {
  return finalizationParts([
    finalizationDigestFormat,
    changeProposalCanonicalPart,
    claim.partition.tenant,
    claim.partition.project,
    String(claim.ticket),
    claim.request,
  ]);
}

const attemptApprovalRetiredPart = "false";

export function canonicalFinalizationAttempt(
  record: Omit<AttemptRecord, "attemptDigest">,
): CanonicalFinalization {
  return finalizationParts([
    finalizationDigestFormat,
    "attempt",
    record.claim.partition.tenant,
    record.claim.partition.project,
    record.claim.request,
    String(record.claim.requestGeneration),
    record.attempt,
    record.repository,
    record.bundle.bundle,
    record.bundle.digest,
    record.target.ref,
    record.target.commit,
    record.strategy,
    record.configuration.revision,
    record.configuration.digest,
    attemptApprovalRetiredPart,
    record.outcome,
    record.candidate ?? "",
    record.failureKind ?? "",
    record.conflictManifest ?? "",
    record.conflictDigest ?? "",
    ...(record.target.baseRef === undefined ? [] : [record.target.baseRef]),
    ...(record.proposalBase === undefined
      ? []
      : ["proposalBase", record.proposalBase.ref, record.proposalBase.commit]),
    ...(record.groupCommit === undefined
      ? []
      : ["groupCommit", record.groupCommit]),
    ...(record.failedChecks === undefined
      ? []
      : [
          "failedChecks",
          String(record.failedChecks.names.length),
          ...record.failedChecks.names,
          String(record.failedChecks.truncated),
        ]),
    ...(record.recheckCommit === undefined
      ? []
      : ["recheckCommit", record.recheckCommit]),
    ...(record.recheckReason === undefined
      ? []
      : ["recheckReason", record.recheckReason]),
    ...(record.recheckBaseRef === undefined
      ? []
      : ["recheckBaseRef", record.recheckBaseRef]),
    ...(record.restackBeneath === undefined
      ? []
      : [
          "restackBeneath",
          ...record.restackBeneath.flatMap((member) => [
            String(member.ticket),
            member.commit,
          ]),
        ]),
  ]);
}

export interface ConflictManifest {
  readonly request: string;
  readonly attempt: FinalizationAttemptId;
  readonly strategy: IntegrationStrategy;
  readonly candidate: GitObjectId;
  readonly target: ObservedTarget;
  readonly base?: GitObjectId;
  readonly conflict: ConflictSummary;
}

export interface FinalizationEvidence {
  readonly attempt: FinalizationAttemptId;
  readonly attemptDigest: string;
  readonly targetCommit: GitObjectId;
  readonly proposalBase?: GitObjectId;
  readonly failureKind: FinalizationFailureKind;
  readonly recheckCommit?: GitObjectId;
  readonly conflictManifest?: ProjectArtifactId;
  readonly conflictManifestDigest?: string;
  readonly preparation: readonly InputBundleReference[];
}

export const conflictManifestSchemaVersion = 1;

function conflictManifestPaths(manifest: ConflictManifest): {
  readonly paths: readonly string[];
  readonly truncated: boolean;
} {
  const encoder = new TextEncoder();
  const paths: string[] = [];
  let bytes = 0;
  for (const path of manifest.conflict.paths) {
    bytes += encoder.encode(path).length;
    if (bytes > conflictManifestBytesMax) {
      return { paths, truncated: true };
    }
    paths.push(path);
  }
  return { paths, truncated: manifest.conflict.truncated };
}

const conflictManifestDocumentSchema = z.strictObject({
  version: z.literal(conflictManifestSchemaVersion),
  request: z.string(),
  attempt: z.string(),
  strategy: z.string(),
  candidate: z.string(),
  targetRef: z.string(),
  targetCommit: z.string(),
  mergeBase: z.string().nullable(),
  conflictingPaths: z.array(z.string().min(1)).readonly(),
  truncated: z.boolean(),
});
type ConflictManifestDocument = z.infer<typeof conflictManifestDocumentSchema>;

export function conflictManifestText(manifest: ConflictManifest): string {
  const held = conflictManifestPaths(manifest);
  const document: ConflictManifestDocument = {
    version: conflictManifestSchemaVersion,
    request: manifest.request,
    attempt: manifest.attempt,
    strategy: manifest.strategy,
    candidate: manifest.candidate,
    targetRef: manifest.target.ref,
    targetCommit: manifest.target.commit,
    mergeBase: manifest.base ?? null,
    conflictingPaths: held.paths,
    truncated: held.truncated,
  };
  return `${JSON.stringify(document)}\n`;
}

export function conflictManifestRead(
  content: Uint8Array,
): ConflictSummary | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(content),
    );
  } catch {
    return undefined;
  }
  const read = conflictManifestDocumentSchema.safeParse(parsed);
  return read.success
    ? { paths: read.data.conflictingPaths, truncated: read.data.truncated }
    : undefined;
}
