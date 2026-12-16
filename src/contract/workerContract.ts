import { z } from "zod";

export const workerContractRelease = "1.106.0";

export const workerContractHeader = "chuggy-worker-contract";

export const workerContractFeaturesHeader = "chuggy-worker-features";

export interface WorkerContractVersion {
  readonly major: number;
  readonly minor: number;
}

export const workerContractUnnamed: WorkerContractVersion = {
  major: 1,
  minor: 0,
};

export const workerContractRunDiskLow: WorkerContractVersion = {
  major: 1,
  minor: 17,
};

export const workerContractMemoryRoom: WorkerContractVersion = {
  major: 1,
  minor: 21,
};

export const workerContractRunnerReport: WorkerContractVersion = {
  major: 1,
  minor: 28,
};

export const workerContractRunUsage: WorkerContractVersion = {
  major: 1,
  minor: 32,
};

export const workerContractTargetRef: WorkerContractVersion = {
  major: 1,
  minor: 34,
};

export const workerContractEvaluatedTree: WorkerContractVersion = {
  major: 1,
  minor: 35,
};

export const workerContractRunContext: WorkerContractVersion = {
  major: 1,
  minor: 44,
};

export const workerContractSessionContext: WorkerContractVersion = {
  major: 1,
  minor: 45,
};

export const workerContractCredentialOutcome: WorkerContractVersion = {
  major: 1,
  minor: 49,
};

export const workerContractCredentialPauses: WorkerContractVersion = {
  major: 1,
  minor: 78,
};

export const workerContractRunnerAgentsAdvertised: WorkerContractVersion = {
  major: 1,
  minor: 50,
};

export const workerContractCredentialBundles: WorkerContractVersion = {
  major: 1,
  minor: 74,
};

export const workerContractRunCredential: WorkerContractVersion = {
  major: 1,
  minor: 77,
};

export const workerContractRunCredentialAbsent: WorkerContractVersion = {
  major: 1,
  minor: 94,
};

export const workerContractSessionCapabilitiesNamed: WorkerContractVersion = {
  major: 1,
  minor: 97,
};

export const workerContractFeatures = {
  RunnerSessions: { major: 1, minor: 3 },
  LiveStops: { major: 1, minor: 5 },
  ProjectReads: { major: 1, minor: 8 },
  RunnerReleases: { major: 1, minor: 11 },
  RunnerProjects: { major: 1, minor: 15 },
  RunDiskLow: workerContractRunDiskLow,
  TicketDispatch: { major: 1, minor: 20 },
  MemoryRoom: workerContractMemoryRoom,
  ChatHost: { major: 1, minor: 27 },
  RunnerReport: workerContractRunnerReport,
  UnscopedChat: { major: 1, minor: 29 },
  RunUsage: workerContractRunUsage,
  TargetRef: workerContractTargetRef,
  EvaluatedTree: workerContractEvaluatedTree,
  ThreadOffer: { major: 1, minor: 36 },
  RunContext: workerContractRunContext,
  SessionContext: workerContractSessionContext,
  CredentialOutcome: workerContractCredentialOutcome,
  RunnerAgentsAdvertised: workerContractRunnerAgentsAdvertised,
  CredentialBundles: workerContractCredentialBundles,
  RunCredential: workerContractRunCredential,
  CredentialPauses: workerContractCredentialPauses,
  ChatThreadsClosed: { major: 1, minor: 93 },
  RunCredentialAbsent: workerContractRunCredentialAbsent,
  SessionCapabilitiesNamed: workerContractSessionCapabilitiesNamed,
  ChatSessionThreads: { major: 1, minor: 98 },
  TargetMerge: undefined,
  PushPathsRefused: undefined,
  HandoffPaths: undefined,
  ThreadTicketWakes: undefined,
} as const satisfies Readonly<
  Record<string, WorkerContractVersion | undefined>
>;
export type WorkerContractFeature = keyof typeof workerContractFeatures;

export interface WorkerContractPeer {
  readonly release: string | undefined;
  readonly features: readonly string[] | undefined;
}

const workerContractReleasePattern =
  /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/u;

export function workerContractVersionOf(
  release: string,
): WorkerContractVersion | undefined {
  const parts = workerContractReleasePattern.exec(release);
  return parts === null
    ? undefined
    : { major: Number(parts[1]), minor: Number(parts[2]) };
}

export function workerContractVersionText(
  version: WorkerContractVersion,
): string {
  return `${String(version.major)}.${String(version.minor)}`;
}

function workerContractFeatureVersion(
  feature: WorkerContractFeature,
): WorkerContractVersion | undefined {
  return workerContractFeatures[feature];
}

export function workerContractFeaturesText(
  names: readonly WorkerContractFeature[],
): string {
  return names.join(", ");
}

export function workerContractFeaturesOf(
  text: string | undefined,
): readonly string[] | undefined {
  if (text === undefined) return undefined;
  const names = text
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return names.length === 0 ? undefined : names;
}

export function workerContractImplements(
  feature: WorkerContractFeature,
  peer: WorkerContractPeer,
): boolean {
  if (peer.features !== undefined) return peer.features.includes(feature);
  const first = workerContractFeatureVersion(feature);
  const spoken =
    peer.release === undefined
      ? workerContractUnnamed
      : workerContractVersionOf(peer.release);
  if (first === undefined || spoken === undefined) return false;
  return (
    spoken.major > first.major ||
    (spoken.major === first.major && spoken.minor >= first.minor)
  );
}

const workerContractVersionTextSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u);

export const contractVersionRefusalSchema = z.object({
  action: z.literal("stop"),
  reason: z.literal("UnsupportedContractVersion"),
  accepted: z.object({
    min: workerContractVersionTextSchema,
    max: workerContractVersionTextSchema,
  }),
});
export type ContractVersionRefusal = z.infer<
  typeof contractVersionRefusalSchema
>;

export const contractVersionRefusalStatus = 409;
