/**
 * The documents a pod is launched with, and the bounds on the task one carries.
 * The grant, the worker configuration and the execution profile are the
 * interpreter's, restated here and held against it by
 * `test/contract/workerTask.test.ts`.
 */

import { z } from "zod";

import { sessionKinds } from "./rosters.ts";
import { workerPoolAssignmentSchema } from "./workerPool.ts";

/** The longest single briefing line, which is one criterion, constraint or instruction. */
export const briefingLineCharsMax = 512;

/** The most paths one work task's push may be refused a change to. */
export const pushPathsRefusedMax = 8;

/** The most files one evaluation task may hand back by name. */
export const handoffPathsMax = 8;

/** The most command lines one stage may name, whichever stage it is. */
export const commandLinesMax = 8;

/** Every filesystem reach a grant may name, in the interpreter's order. */
export const filesystemAccesses = [
  "None",
  "ReadWorkspace",
  "WriteWorkspace",
] as const;

/** The reasoning efforts Codex names for `model_reasoning_effort`, in its own order. */
export const codexReasoningEfforts = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
  "persistent",
] as const;

/** What task policy granted one attempt, restating the interpreter's `PolicyAuthorityGrant`. */
const policyAuthorityGrantSchema = z.object({
  tools: z.array(z.string()),
  credentials: z.array(z.string()),
  network: z.boolean(),
  filesystem: z.enum(filesystemAccesses),
  mayCompleteTask: z.boolean(),
});

/** How the worker runs a task: one agent, or the command lines a check stage resolved to. */
const workerModeSchema = z.union([
  z.object({
    type: z.literal("SingleAgent"),
    agent: z.literal("Claude"),
    arguments: z.array(z.string()),
  }),
  z.object({
    type: z.literal("SingleAgent"),
    agent: z.literal("Codex"),
    arguments: z.array(z.string()),
    model: z.string(),
    effort: z.enum(codexReasoningEfforts).exactOptional(),
  }),
  z.object({ type: z.literal("Commands"), commands: z.array(z.string()) }),
]);

const workerPreparationShape = {
  setup: z.array(z.string()),
  files: z.array(z.object({ path: z.string(), content: z.string() })),
};

/** The worker configuration an invocation carries; one that predates modes carries bare agent arguments. */
const workerConfigurationSchema = z.union([
  z.object({ mode: workerModeSchema, ...workerPreparationShape }),
  z.object({ arguments: z.array(z.string()), ...workerPreparationShape }),
]);

/** What a worker is handed: its fenced identity, its pinned inputs, what it may do and where its plane is. */
export const workTaskDocumentSchema = z.object({
  tenant: z.string(),
  project: z.string(),
  execution: z.string(),
  attempt: z.string(),
  generation: z.number(),
  ticket: z.number(),
  task: z.number(),
  taskKind: z.string(),
  stage: z.number().exactOptional(),
  sourceRequest: z.string(),
  inputBundle: z.string(),
  inputBundleDigest: z.string(),
  configurationRevision: z.string(),
  configurationDigest: z.string(),
  profile: z.object({ profile: z.string(), runtimeVersion: z.string() }),
  requirementIdentity: z.string(),
  requirementDigest: z.string(),
  briefing: z.object({
    templateVersion: z.number(),
    purpose: z.string(),
    text: z.string(),
  }),
  authority: policyAuthorityGrantSchema,
  /** The credentials the job's configuration listed, which may name more than `authority` grants; a task without it lists the granted ones. */
  credentialsListed:
    policyAuthorityGrantSchema.shape.credentials.exactOptional(),
  worker: workerConfigurationSchema.exactOptional(),
  /** The ref the ticket's finalization lands on, absent where it lands on none its brief or binding names. */
  targetRef: z.string().min(1).exactOptional(),
  /** What the core merges into the workspace to meet the change it lands beside, absent where the task merges nothing. */
  targetMerge: z
    .object({
      /** The ref merged: a push's target, a proposal's base, or `HEAD` where that base is the branch the remote defaults to. */
      ref: z.string().min(1),
      /** Whether the task's own repository's binding lets pipelines be written, and so whether a target's change to them may be merged. */
      pipelinesWritable: z.boolean(),
      /** The change commit of the failed landing a rework follows, merged after the target, and absent on every other task. */
      change: z.string().min(1).exactOptional(),
    })
    .exactOptional(),
  /** The pathspecs a push of this task's may change nothing under, absent where its binding allows pipelines or its forge names no such path. */
  pushPathsRefused: z
    .array(z.string().min(1))
    .min(1)
    .max(pushPathsRefusedMax)
    .exactOptional(),
  /**
   * The files a passing evaluation task hands back, relative to the repository
   * root, absent on every other task. On a passing task the core fails it with
   * a report naming the path where a named file is missing, is not a regular
   * file inside the checkout, or is larger than `workerPlaneUploadBytesMax`.
   */
  handoffPaths: z
    .array(z.string().min(1))
    .min(1)
    .max(handoffPathsMax)
    .exactOptional(),
  workerPlane: z.object({
    url: z.string(),
    capabilityFile: z.string(),
    capability: z.string(),
    manifest: z.string(),
  }),
});

/** What a worker fetches of its task: the document it is launched with, less the plane it fetched it from. */
export const workTaskAnswerSchema = workTaskDocumentSchema
  .omit({ workerPlane: true })
  .extend({ kind: z.literal("Work") });

/** Every bound a session pod runs under, each one the deployment named; `idleMs` is absent where the session has no idle limit. */
const sessionBoundsSchema = z.object({
  mailboxPollMs: z.number(),
  idleMs: z.number().exactOptional(),
  resultDrainMs: z.number(),
  loadTimeoutMs: z.number(),
  turnsMax: z.number(),
  budgetUsd: z.number(),
});

/** What a session is handed: its fenced identity, what it may do, and where its mailbox and its repository are. */
export const sessionTaskDocumentSchema = z.object({
  tenant: z.string(),
  project: z.string(),
  session: z.string(),
  kind: z.string(),
  attempt: z.string(),
  generation: z.number(),
  capabilities: z.array(z.string()),
  credentialSlot: z.string(),
  agentReference: z.string().exactOptional(),
  authority: policyAuthorityGrantSchema,
  workerPlane: z.object({ url: z.string(), capabilityFile: z.string() }),
  /** Where the pod's own tools reach the API, an origin the client appends the versioned path to. */
  api: z.object({ url: z.string() }),
  /** The repository reference the pod resolves against the site's own map, absent where the project binds none. */
  repository: z.object({ reference: z.string() }).exactOptional(),
  bounds: sessionBoundsSchema,
});

/**
 * What a session fetches of its task: the document it is launched with, less
 * its plane, and less what its site adds unless a pool holds the attempt, in
 * which case the site's API, bounds and model are all present, because a pool's
 * harness is launched with nothing else that names them. It is told from a work
 * task by its own session kind, which is already the document's `kind`.
 */
export const sessionTaskAnswerSchema = sessionTaskDocumentSchema
  .omit({ workerPlane: true, api: true, bounds: true })
  .extend({
    kind: z.enum(sessionKinds),
    api: sessionTaskDocumentSchema.shape.api.exactOptional(),
    bounds: sessionBoundsSchema.exactOptional(),
    model: z.string().min(1).exactOptional(),
  })
  .refine(
    (task) =>
      (task.api === undefined) === (task.bounds === undefined) &&
      (task.api === undefined) === (task.model === undefined),
  );

/** What `GET /v1/task` answers, whichever kind of bearer asked. */
export const workerTaskAnswerSchema = z.discriminatedUnion("kind", [
  workTaskAnswerSchema,
  sessionTaskAnswerSchema,
]);

/** What a pool's pod is launched with in place of a task document. */
export const poolEnvelopeSchema = z.object({
  callbackUrl: workerPoolAssignmentSchema.shape.callbackUrl,
  bearer: workerPoolAssignmentSchema.shape.bearer,
  workspace: z.string(),
  timeoutSecsMax: z.number(),
  outputBytesMax: z.number(),
  providerCredentialFile: z.string().exactOptional(),
});

/** A document as its launcher builds it, which nothing after the launcher writes to. */
type LaunchedDocument<Value> = Value extends object
  ? { readonly [Key in keyof Value]: LaunchedDocument<Value[Key]> }
  : Value;

export type WorkTaskDocument = LaunchedDocument<
  z.infer<typeof workTaskDocumentSchema>
>;
/** The credentials a work task's configuration listed, which a task from before `credentialsListed` reads as its granted ones. */
export function workTaskCredentialsListed(
  task: Pick<WorkTaskDocument, "authority" | "credentialsListed">,
): readonly string[] {
  return task.credentialsListed ?? task.authority.credentials;
}

/** What a work task's core merges in, where it merges anything. */
export type WorkTaskTargetMerge = NonNullable<WorkTaskDocument["targetMerge"]>;
export type WorkTaskAnswer = LaunchedDocument<
  z.infer<typeof workTaskAnswerSchema>
>;
export type SessionBounds = LaunchedDocument<
  z.infer<typeof sessionBoundsSchema>
>;
export type SessionTaskDocument = LaunchedDocument<
  z.infer<typeof sessionTaskDocumentSchema>
>;
export type SessionTaskAnswer = LaunchedDocument<
  z.infer<typeof sessionTaskAnswerSchema>
>;
export type PoolEnvelope = LaunchedDocument<z.infer<typeof poolEnvelopeSchema>>;
