import type {
  SessionBounds,
  SessionTaskAnswer,
  SessionTaskDocument,
  WorkTaskDocument,
  WorkTaskTargetMerge,
} from "../contract/workerTask.ts";
import type {
  AttemptPlacement,
  ExecutionProfile,
  WorkTaskInvocation,
} from "./executionScheduler.ts";
import type {
  SessionPlacement,
  SessionTaskInvocation,
} from "./sessionScheduler.ts";
import { taskAuthorityGrant } from "./taskAuthority.ts";
import type { TaskInvocation } from "./taskBriefing.ts";

export type WorkTaskIdentity = Pick<
  AttemptPlacement,
  | "partition"
  | "execution"
  | "attempt"
  | "generation"
  | "ticket"
  | "task"
  | "taskKind"
  | "stage"
  | "sourceRequest"
  | "inputBundle"
  | "inputBundleDigest"
  | "configurationRevision"
  | "configurationDigest"
  | "requirementIdentity"
  | "requirementDigest"
>;

export type WorkTask = Omit<WorkTaskDocument, "workerPlane">;

export function workTaskInvocation(launch: {
  readonly profile: ExecutionProfile;
  readonly invocation: TaskInvocation;
  readonly targetMerge?: WorkTaskTargetMerge;
  readonly pushPathsRefused?: readonly string[];
  readonly handoffPaths?: readonly string[];
}): WorkTaskInvocation {
  const { briefing, authority, credentialsListed, worker } = launch.invocation;
  return {
    profile: {
      profile: launch.profile.profile,
      runtimeVersion: launch.profile.runtimeVersion,
    },
    briefing: {
      templateVersion: briefing.templateVersion,
      purpose: briefing.purpose,
      text: briefing.text,
    },
    authority: taskAuthorityGrant(authority),
    credentialsListed,
    ...(worker === undefined ? {} : { worker }),
    ...(launch.targetMerge === undefined
      ? {}
      : { targetMerge: launch.targetMerge }),
    ...(launch.pushPathsRefused === undefined
      ? {}
      : { pushPathsRefused: [...launch.pushPathsRefused] }),
    ...(launch.handoffPaths === undefined
      ? {}
      : { handoffPaths: [...launch.handoffPaths] }),
  };
}

export function workTask(
  identity: WorkTaskIdentity,
  invocation: WorkTaskInvocation,
): WorkTask {
  return {
    tenant: identity.partition.tenant,
    project: identity.partition.project,
    execution: identity.execution,
    attempt: identity.attempt,
    generation: identity.generation,
    ticket: identity.ticket,
    task: identity.task,
    taskKind: identity.taskKind,
    ...(identity.stage === undefined ? {} : { stage: identity.stage }),
    sourceRequest: identity.sourceRequest,
    inputBundle: identity.inputBundle,
    inputBundleDigest: identity.inputBundleDigest,
    configurationRevision: identity.configurationRevision,
    configurationDigest: identity.configurationDigest,
    profile: invocation.profile,
    requirementIdentity: identity.requirementIdentity,
    requirementDigest: identity.requirementDigest,
    briefing: invocation.briefing,
    authority: invocation.authority,
    ...(invocation.credentialsListed === undefined
      ? {}
      : { credentialsListed: invocation.credentialsListed }),
    ...(invocation.worker === undefined ? {} : { worker: invocation.worker }),
    ...(invocation.targetRef === undefined
      ? {}
      : { targetRef: invocation.targetRef }),
    ...(invocation.targetMerge === undefined
      ? {}
      : { targetMerge: invocation.targetMerge }),
    ...(invocation.pushPathsRefused === undefined
      ? {}
      : { pushPathsRefused: invocation.pushPathsRefused }),
    ...(invocation.handoffPaths === undefined
      ? {}
      : { handoffPaths: invocation.handoffPaths }),
  };
}

export type SessionTaskIdentity = Pick<
  SessionPlacement,
  "partition" | "session" | "attempt" | "generation" | "kind" | "credentialSlot"
>;

export type SessionTask = Omit<
  SessionTaskDocument,
  "workerPlane" | "api" | "bounds"
>;

export type SessionSiteBounds = Required<SessionBounds>;

export type SessionTaskLaunch = Required<
  Pick<SessionTaskAnswer, "api" | "bounds" | "model">
>;

export function sessionTaskInvocation(
  placing: Pick<
    SessionPlacement,
    "capabilities" | "agentReference" | "authority" | "repository"
  >,
): SessionTaskInvocation {
  return {
    capabilities: placing.capabilities,
    ...(placing.agentReference === undefined
      ? {}
      : { agentReference: placing.agentReference }),
    authority: placing.authority,
    ...(placing.repository === undefined
      ? {}
      : { repository: { reference: placing.repository } }),
  };
}

export function sessionTask(
  identity: SessionTaskIdentity,
  invocation: SessionTaskInvocation,
): SessionTask {
  return {
    tenant: identity.partition.tenant,
    project: identity.partition.project,
    session: identity.session,
    kind: identity.kind,
    attempt: identity.attempt,
    generation: identity.generation,
    capabilities: invocation.capabilities,
    credentialSlot: identity.credentialSlot,
    ...(invocation.agentReference === undefined
      ? {}
      : { agentReference: invocation.agentReference }),
    authority: invocation.authority,
    ...(invocation.repository === undefined
      ? {}
      : { repository: invocation.repository }),
  };
}
