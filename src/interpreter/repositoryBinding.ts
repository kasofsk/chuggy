import { asRepositoryId, type RepositoryId } from "./finalizer.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
  asOperationId,
  type Authority,
  type OperationId,
} from "./operationInbox.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type Partition,
  type RecoveryEpoch,
} from "./projectStore.ts";
import {
  asBriefFinalization,
  type BriefGitMergeFinalization,
  type BriefNoFinalization,
  type BriefPullRequestFinalization,
} from "./ticketBrief.ts";

export interface RepositoryBindingRequest {
  readonly tenant: string;
  readonly project: string;
  readonly repository: string;
  readonly recoveryEpoch: string;
  readonly operation: string;
  readonly authorityKind: string;
  readonly authoritySubject: string;
}

export interface RepositoryBindingCommand {
  readonly partition: Partition;
  readonly repository: RepositoryId;
  readonly recoveryEpoch: RecoveryEpoch;
  readonly operation: OperationId;
  readonly authority: Authority;
}

export type RepositoryBindingOutcome =
  | "Bound"
  | "AlreadyBound"
  | "OperationConflict"
  | "RecoveryEpochMismatch"
  | "RepositoryBoundElsewhere"
  | "ProjectAbsent";

export function checkedRepositoryBindingCommand(
  request: RepositoryBindingRequest,
): RepositoryBindingCommand {
  return {
    partition: {
      tenant: asTenantId(request.tenant),
      project: asProjectId(request.project),
    },
    repository: asRepositoryId(request.repository),
    recoveryEpoch: asRecoveryEpoch(request.recoveryEpoch),
    operation: asOperationId(request.operation),
    authority: {
      kind: asAuthorityKind(request.authorityKind),
      subject: asAuthoritySubject(request.authoritySubject),
    },
  };
}

export interface RepositoryBindingWriter {
  readonly role: string;
  readonly canExecute: boolean;
}

export interface ProjectRepositoryBindingWrite {
  currentRecoveryEpoch(): Promise<RecoveryEpoch>;
  bind(command: RepositoryBindingCommand): Promise<RepositoryBindingOutcome>;
}

export interface RepositoryBindingAdministration extends ProjectRepositoryBindingWrite {
  writer(): Promise<RepositoryBindingWriter>;
}

export type RepositoryFinalization =
  | Omit<BriefGitMergeFinalization, "target">
  | Omit<BriefPullRequestFinalization, "target">
  | BriefNoFinalization;

export function asRepositoryFinalization(value: {
  readonly kind: string;
  readonly mode?: string | undefined;
  readonly policy?: string | undefined;
}): RepositoryFinalization {
  const finalization = asBriefFinalization({ ...value, target: undefined });
  switch (finalization.kind) {
    case "GitMerge":
      return {
        kind: finalization.kind,
        mode: finalization.mode,
        policy: finalization.policy,
      };
    case "PullRequest":
      return { kind: finalization.kind };
    case "None":
      return finalization;
  }
}

export interface ProjectRepositoryBound {
  readonly repository: RepositoryId;
  readonly boundAt: string;
  readonly landing: RepositoryFinalization;
  readonly pipelinesWritable: boolean;
  readonly pipelinesRunnable: boolean;
  readonly retiredAt?: string;
}

export interface ProjectRepositoryBindings {
  bindings(partition: Partition): Promise<readonly ProjectRepositoryBound[]>;
}

export interface ProjectRepositorySettingWrite {
  readonly expected: boolean;
  readonly wanted: boolean;
}

export interface ProjectRepositoryLandingWrite {
  readonly repository: RepositoryId;
  readonly expected: RepositoryFinalization;
  readonly landing: RepositoryFinalization;
  readonly pipelinesWritable: ProjectRepositorySettingWrite;
  readonly pipelinesRunnable?: ProjectRepositorySettingWrite;
}

export interface ProjectRepositoryLandingCommand extends ProjectRepositoryLandingWrite {
  readonly partition: Partition;
}

export type ProjectRepositoryLandingOutcome =
  | { readonly outcome: "Written"; readonly binding: ProjectRepositoryBound }
  | {
      readonly outcome: "LandingMoved";
      readonly binding: ProjectRepositoryBound;
    }
  | { readonly outcome: "NotBound" }
  | { readonly outcome: "Unavailable" };

export interface ProjectRepositoryLandingStore {
  landing(
    partition: Partition,
    repository: RepositoryId,
  ): Promise<ProjectRepositoryBound | undefined>;

  setLanding(
    command: ProjectRepositoryLandingCommand,
  ): Promise<ProjectRepositoryLandingOutcome>;
}

export interface ProjectRepositoryRetirementCommand {
  readonly partition: Partition;
  readonly repository: RepositoryId;
}

export type ProjectRepositoryRetirementOutcome =
  | { readonly outcome: "Retired"; readonly binding: ProjectRepositoryBound }
  | { readonly outcome: "NotBound" }
  | { readonly outcome: "Unavailable" };

export interface ProjectRepositoryRetirementStore {
  retire(
    command: ProjectRepositoryRetirementCommand,
  ): Promise<ProjectRepositoryRetirementOutcome>;
}
