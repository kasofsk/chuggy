import { z } from "zod";

import { sessionKinds } from "./rosters.ts";
import { workerPoolAssignmentSchema } from "./workerPool.ts";

export const briefingLineCharsMax = 512;

export const pushPathsRefusedMax = 8;

export const handoffPathsMax = 8;

export const commandLinesMax = 8;

export const filesystemAccesses = [
  "None",
  "ReadWorkspace",
  "WriteWorkspace",
] as const;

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

const policyAuthorityGrantSchema = z.object({
  tools: z.array(z.string()),
  credentials: z.array(z.string()),
  network: z.boolean(),
  filesystem: z.enum(filesystemAccesses),
  mayCompleteTask: z.boolean(),
});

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

const workerConfigurationSchema = z.union([
  z.object({ mode: workerModeSchema, ...workerPreparationShape }),
  z.object({ arguments: z.array(z.string()), ...workerPreparationShape }),
]);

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
  credentialsListed:
    policyAuthorityGrantSchema.shape.credentials.exactOptional(),
  worker: workerConfigurationSchema.exactOptional(),
  targetRef: z.string().min(1).exactOptional(),
  targetMerge: z
    .object({
      ref: z.string().min(1),
      pipelinesWritable: z.boolean(),
      change: z.string().min(1).exactOptional(),
    })
    .exactOptional(),
  pushPathsRefused: z
    .array(z.string().min(1))
    .min(1)
    .max(pushPathsRefusedMax)
    .exactOptional(),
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

export const workTaskAnswerSchema = workTaskDocumentSchema
  .omit({ workerPlane: true })
  .extend({ kind: z.literal("Work") });

const sessionBoundsSchema = z.object({
  mailboxPollMs: z.number(),
  idleMs: z.number().exactOptional(),
  resultDrainMs: z.number(),
  loadTimeoutMs: z.number(),
  turnsMax: z.number(),
  budgetUsd: z.number(),
});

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
  api: z.object({ url: z.string() }),
  repository: z.object({ reference: z.string() }).exactOptional(),
  bounds: sessionBoundsSchema,
});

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

export const workerTaskAnswerSchema = z.discriminatedUnion("kind", [
  workTaskAnswerSchema,
  sessionTaskAnswerSchema,
]);

export const poolEnvelopeSchema = z.object({
  callbackUrl: workerPoolAssignmentSchema.shape.callbackUrl,
  bearer: workerPoolAssignmentSchema.shape.bearer,
  workspace: z.string(),
  timeoutSecsMax: z.number(),
  outputBytesMax: z.number(),
  providerCredentialFile: z.string().exactOptional(),
});

type LaunchedDocument<Value> = Value extends object
  ? { readonly [Key in keyof Value]: LaunchedDocument<Value[Key]> }
  : Value;

export type WorkTaskDocument = LaunchedDocument<
  z.infer<typeof workTaskDocumentSchema>
>;
export function workTaskCredentialsListed(
  task: Pick<WorkTaskDocument, "authority" | "credentialsListed">,
): readonly string[] {
  return task.credentialsListed ?? task.authority.credentials;
}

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
