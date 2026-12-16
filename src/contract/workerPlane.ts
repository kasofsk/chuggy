import { z } from "zod";

import {
  countSchema,
  digestSchema,
  identitySchema,
  isBoundedText,
  nativeHttpPageItemsMax,
  repositoryIdentityCharsMax,
  runContextPageReadingsMax,
  runModelCharsMax,
  runTurnSeriesMax,
  runUsageInstantSchema,
  textUtf8Bytes,
  workerRunCredentialSchema,
} from "./http.ts";
import {
  workerPlaneAnswersRefusingVersions,
  type WorkerPlaneAnswers,
} from "./planeAnswers.ts";
import {
  runContextOfferedSchema,
  runModelUsageSchema,
  runToolUseIdSchema,
  runTotalsSchema,
} from "./responses.ts";
import {
  artifactRoles,
  forgeApps,
  runEndedEvidences,
  runUsageWindows,
  workerHeldCredentialAbsences,
} from "./rosters.ts";
import {
  artifactFailures,
  resultManifestRejections,
} from "./workerDocuments.ts";
import {
  isHeldCredentialValueVariable,
  isHeldCredentialVariable,
} from "./workerEnvironment.ts";
import type { WorkerContractFeature } from "./workerContract.ts";
import { workerTaskAnswerSchema } from "./workerTask.ts";

export interface WorkerPlaneRoute {
  readonly method: "GET" | "POST" | "PUT";
  readonly path: string;
}

export const workerPlaneRoutes = {
  input: { method: "GET", path: "/v1/input" },
  inputArtifact: { method: "GET", path: "/v1/input/artifacts/*" },
  task: { method: "GET", path: "/v1/task" },
  heartbeat: { method: "POST", path: "/v1/heartbeat" },
  artifact: { method: "PUT", path: "/v1/artifacts/*" },
  report: { method: "POST", path: "/v1/report" },
  runConfiguration: { method: "PUT", path: "/v1/run/configuration" },
  runTranscript: { method: "PUT", path: "/v1/run/transcript/*" },
  runTurns: { method: "POST", path: "/v1/run/turns" },
  runTotals: { method: "POST", path: "/v1/run/totals" },
  runContext: { method: "POST", path: "/v1/run/context" },
  runEnded: { method: "POST", path: "/v1/run/ended" },
  credential: { method: "POST", path: "/v1/credential" },
  heldCredentials: { method: "POST", path: "/v1/credentials/held" },
} as const satisfies Readonly<Record<string, WorkerPlaneRoute>>;
export type WorkerPlaneRouteName = keyof typeof workerPlaneRoutes;

export const workerPlaneRouteFeatures: Readonly<
  Record<WorkerPlaneRouteName, WorkerContractFeature | null>
> = {
  input: null,
  inputArtifact: null,
  task: null,
  heartbeat: null,
  artifact: null,
  report: null,
  runConfiguration: null,
  runTranscript: null,
  runTurns: null,
  runTotals: null,
  runContext: null,
  runEnded: null,
  credential: null,
  heldCredentials: null,
};

export const workerPlaneBytesMediaType = "application/octet-stream";

export const workerInputReferencesMax = 1_024;

export const workerPlaneInputArtifactBytesMax = 4_194_304;

export const repositoryCredentialCharsMax = 4_096;

export {
  nativeHttpPageItemsMax,
  runConfigurationBytesMax,
  runContextItemsMax,
  runContextNameCharsMax,
  runContextPageReadingsMax,
  runContextPathCharsMax,
  runContextReadingsMax,
  runModelCharsMax,
  runOutcomeLabelCharsMax,
  runToolUseIdCharsMax,
  runTranscriptBatchBytesMax,
  runTranscriptBatchesMax,
  runTurnSeriesMax,
  runUsageInstantSecsMax,
  workerPlaneUploadBytesMax,
} from "./http.ts";
export {
  runCompactionTriggers,
  runContextCategoryKinds,
  runEndedEvidences,
  runUsageWindows,
  workerHeldCredentialAbsences,
} from "./rosters.ts";
export type { WorkerPlaneAnswer } from "./planeAnswers.ts";

export const workerRunTurnsSchema = z.strictObject({
  turns: z
    .array(
      z.strictObject({
        ordinal: z.number().int().positive().max(runTurnSeriesMax),
        model: z.string().min(1).max(runModelCharsMax),
        tokensInput: countSchema,
        tokensOutput: countSchema,
        tokensCacheCreation: countSchema,
        tokensCacheRead: countSchema,
        parentToolUseId: runToolUseIdSchema.exactOptional(),
      }),
    )
    .min(1)
    .max(nativeHttpPageItemsMax),
});

export const workerRunContextSchema = z.strictObject({
  readings: z
    .array(runContextOfferedSchema)
    .min(1)
    .max(runContextPageReadingsMax),
});

export const runUsageUtilizationMax = 100;

const runUsageReadingSchema = z.strictObject({
  utilization: z.number().nonnegative().max(runUsageUtilizationMax),
  resetsAt: runUsageInstantSchema,
  observedAt: runUsageInstantSchema,
});

export const workerRunUsageSchema = z.strictObject({
  five_hour: runUsageReadingSchema.exactOptional(),
  seven_day: runUsageReadingSchema.exactOptional(),
});

export {
  workerRunCredentialDefaults,
  workerRunCredentialSchema,
} from "./http.ts";

export const workerRunTotalsSchema = z.strictObject({
  ...runTotalsSchema.shape,
  models: z
    .array(z.strictObject(runModelUsageSchema.shape))
    .max(nativeHttpPageItemsMax),
  usage: workerRunUsageSchema.exactOptional(),
  credential: workerRunCredentialSchema.exactOptional(),
});

export const workerRunLimitSchema = z.strictObject({
  window: z.enum(runUsageWindows).exactOptional(),
  resetsAt: runUsageInstantSchema.exactOptional(),
  credential: workerRunCredentialSchema.exactOptional(),
});

export const workerPlaneStopSchema = z.object({ action: z.literal("stop") });

export const workerPlaneRetrySchema = z.object({ action: z.literal("retry") });

export function workerPlaneRefusalSchema<
  const Reasons extends readonly [string, ...string[]],
>(reasons: Reasons) {
  return z.object({ action: z.literal("stop"), reason: z.enum(reasons) });
}

const workerInputReferenceSchema = z.object({
  ordinal: z.number().int().positive().max(workerInputReferencesMax),
  kind: identitySchema,
  reference: identitySchema,
  digest: digestSchema.optional(),
});

export const workerInputAnswerSchema = z.object({
  bundle: identitySchema,
  digest: digestSchema,
  references: z.array(workerInputReferenceSchema).max(workerInputReferencesMax),
});

export const workerReportRefusalSchema = z.object({
  action: z.literal("stop"),
  reason: z.enum([...resultManifestRejections, ...artifactFailures]).optional(),
  at: z.object({ role: z.enum(artifactRoles), index: countSchema }).optional(),
});

export const workerRunTurnsAnswerSchema = z.object({
  turnsRecorded: countSchema,
});

export const workerCredentialRepositorySchema = z
  .string()
  .refine((value) => isBoundedText(value, repositoryIdentityCharsMax));

export const workerCredentialSchema = z.strictObject({
  repository: workerCredentialRepositorySchema.exactOptional(),
});

export const workerCredentialAnswerSchema = z.object({
  username: identitySchema,
  password: z.string().min(1).max(repositoryCredentialCharsMax),
  expiresAtMs: countSchema,
});

export const workerCredentialAbsences = [
  "ForgeNotConfigured",
  "NotMinted",
] as const;

export const workerCredentialUnreachedSchema = z.discriminatedUnion("reach", [
  z.object({
    reach: z.literal("Unselected"),
    repository: workerCredentialRepositorySchema,
    app: z.enum(forgeApps),
    installation: identitySchema,
  }),
  z.object({
    reach: z.literal("Refused"),
    repository: workerCredentialRepositorySchema,
    app: z.enum(forgeApps),
    installation: identitySchema,
  }),
  z.object({
    reach: z.literal("Unclaimed"),
    repository: workerCredentialRepositorySchema,
    app: z.enum(forgeApps),
  }),
]);

export const workerCredentialAbsentSchema = z.object({
  reason: z.enum(workerCredentialAbsences),
  unreached: workerCredentialUnreachedSchema.optional(),
});
export type WorkerCredentialAbsent = z.infer<
  typeof workerCredentialAbsentSchema
>;

export const workerHeldCredentialsMax = 32;

export const heldCredentialSecretCharsMax = 4_096;

export const heldCredentialBundleFilesMax = 16;

export const heldCredentialBundleVariablesMax = 16;

export const heldCredentialBundleFileBytesMax = 16_384;

export const workerHeldCredentialsSchema = z.strictObject({
  credentials: z.array(identitySchema).max(workerHeldCredentialsMax),
});

export const workerHeldCredentialSchema = z.object({
  credential: identitySchema,
  variable: identitySchema.refine(isHeldCredentialVariable),
  secret: z.string().min(1).max(heldCredentialSecretCharsMax),
  expiresAtMs: countSchema.optional(),
});

export const heldCredentialFileNamePattern =
  /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/u;

export function heldCredentialFilePlaceholder(file: string): string {
  return `{{file:${file}}}`;
}

export function heldCredentialFilesPlaced(text: string): readonly string[] {
  return Array.from(text.matchAll(/\{\{file:([^{}]*)\}\}/gu), (placed) =>
    String(placed[1]),
  );
}

function isHeldCredentialBundleText(text: string): boolean {
  return textUtf8Bytes(text) <= heldCredentialBundleFileBytesMax;
}

export const heldCredentialBundleFileSchema = z.object({
  file: z.string().regex(heldCredentialFileNamePattern),
  content: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("Secret"),
      secret: z.string().min(1).refine(isHeldCredentialBundleText),
    }),
    z.object({
      kind: z.literal("Text"),
      text: z.string().refine(isHeldCredentialBundleText),
    }),
  ]),
});

export const heldCredentialBundleVariableSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("Path"),
    variable: identitySchema.refine(isHeldCredentialVariable),
    file: z.string().regex(heldCredentialFileNamePattern),
  }),
  z.object({
    kind: z.literal("Value"),
    variable: identitySchema.refine(isHeldCredentialValueVariable),
    value: z.string().refine(isHeldCredentialBundleText),
  }),
]);
export type HeldCredentialBundleVariable = z.infer<
  typeof heldCredentialBundleVariableSchema
>;

function heldCredentialBundleVariableFiles(
  variable: HeldCredentialBundleVariable,
): readonly string[] {
  return variable.kind === "Path"
    ? [variable.file]
    : heldCredentialFilesPlaced(variable.value);
}

export const workerHeldCredentialBundleSchema = z
  .object({
    credential: identitySchema,
    files: z
      .array(heldCredentialBundleFileSchema)
      .max(heldCredentialBundleFilesMax),
    variables: z
      .array(heldCredentialBundleVariableSchema)
      .min(1)
      .max(heldCredentialBundleVariablesMax),
    expiresAtMs: countSchema.optional(),
  })
  .refine((bundle) => {
    const files = new Set(bundle.files.map((each) => each.file));
    const variables = new Set(bundle.variables.map((each) => each.variable));
    const named = [
      ...bundle.files.flatMap((each) =>
        each.content.kind === "Text"
          ? heldCredentialFilesPlaced(each.content.text)
          : [],
      ),
      ...bundle.variables.flatMap(heldCredentialBundleVariableFiles),
    ];
    return (
      files.size === bundle.files.length &&
      variables.size === bundle.variables.length &&
      named.every((file) => files.has(file))
    );
  });
export type WorkerHeldCredentialBundle = z.infer<
  typeof workerHeldCredentialBundleSchema
>;

export const workerHeldCredentialAbsentSchema = z.object({
  credential: identitySchema,
  reason: z.enum(workerHeldCredentialAbsences),
});
export type WorkerHeldCredentialAbsent = z.infer<
  typeof workerHeldCredentialAbsentSchema
>;

export const workerRunEndedSchema = z
  .strictObject({
    evidence: z.enum(runEndedEvidences),
    limit: workerRunLimitSchema.exactOptional(),
    absent: z
      .strictObject(workerHeldCredentialAbsentSchema.shape)
      .exactOptional(),
  })
  .refine(
    (ended) =>
      (ended.evidence === "RunCredentialAbsent") ===
      (ended.absent !== undefined),
  );

export const workerHeldCredentialsAnswerSchema = z.object({
  credentials: z
    .array(
      z.union([workerHeldCredentialBundleSchema, workerHeldCredentialSchema]),
    )
    .max(workerHeldCredentialsMax),
  absent: z
    .array(workerHeldCredentialAbsentSchema)
    .max(workerHeldCredentialsMax)
    .optional(),
});

const workerRunObjectAnswers = {
  204: "empty",
  401: workerPlaneStopSchema,
  409: workerPlaneRefusalSchema(["OutOfOrder", "Conflict", "Fenced"]),
  413: workerPlaneRefusalSchema(["QuotaExceeded"]),
  415: workerPlaneStopSchema,
  503: workerPlaneRetrySchema,
} as const;

export const workerPlaneAnswers = workerPlaneAnswersRefusingVersions({
  input: { 200: workerInputAnswerSchema, 401: workerPlaneStopSchema },
  inputArtifact: {
    200: "bytes",
    401: workerPlaneStopSchema,
    404: workerPlaneStopSchema,
    413: workerPlaneRefusalSchema(["QuotaExceeded"]),
    503: workerPlaneRetrySchema,
  },
  task: {
    200: workerTaskAnswerSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["TaskNotRecorded"]),
  },
  heartbeat: {
    204: "empty",
    401: workerPlaneStopSchema,
    409: workerPlaneStopSchema,
  },
  artifact: {
    204: "empty",
    400: workerPlaneRefusalSchema(["InvalidPath"]),
    401: workerPlaneStopSchema,
    409: workerPlaneStopSchema.extend({
      reason: z.enum(["Conflict", "Fenced"]).optional(),
    }),
    413: workerPlaneRefusalSchema(["QuotaExceeded"]),
    415: workerPlaneStopSchema,
    503: workerPlaneRetrySchema,
  },
  report: {
    202: workerPlaneStopSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerReportRefusalSchema,
    503: workerPlaneRetrySchema,
  },
  runConfiguration: {
    ...workerRunObjectAnswers,
    400: workerPlaneRefusalSchema(["InvalidPath"]),
  },
  runTranscript: {
    ...workerRunObjectAnswers,
    400: workerPlaneRefusalSchema(["InvalidBatch", "InvalidPath"]),
  },
  runTurns: {
    200: workerRunTurnsAnswerSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["Conflict", "Fenced"]),
  },
  runTotals: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["OutOfOrder", "Conflict", "Fenced"]),
    413: workerPlaneRefusalSchema(["QuotaExceeded"]),
  },
  runContext: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["OutOfOrder", "Conflict", "Fenced"]),
  },
  runEnded: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneStopSchema,
  },
  credential: {
    200: workerCredentialAnswerSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    404: workerCredentialAbsentSchema,
    503: workerPlaneRetrySchema,
  },
  heldCredentials: {
    200: workerHeldCredentialsAnswerSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["TaskNotRecorded"]),
    503: workerPlaneRetrySchema,
  },
} as const satisfies WorkerPlaneAnswers<WorkerPlaneRouteName>);
