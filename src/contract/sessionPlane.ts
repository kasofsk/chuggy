import { z } from "zod";

import {
  agentSessionPromptCharsMax,
  countSchema,
  identitySchema,
  isBoundedText,
  nativeHttpPageItemsMax,
  sessionCapabilitiesMax,
  sessionEfforts,
  sessionIdentityCharsMax,
  sessionLiveEventsMax,
  sessionModelSchema,
  sessionStoreBatchBytesMax,
  sessionStoreBatchesMax,
  sessionStorePageBatchesMax,
  sessionStoreStreamCharsMax,
  sessionTurnContextReadingsMax,
  sessionTurnInputCharsMax,
  sessionTurnModelCharsMax,
  sessionTurnResultCharsMax,
  sessionTurnSeriesMax,
  sessionTurnToolNameCharsMax,
  sessionTurnToolsMax,
} from "./http.ts";
import {
  workerPlaneAnswersRefusingVersions,
  type WorkerPlaneAnswers,
} from "./planeAnswers.ts";
import {
  sessionStoreStreamResponseSchema,
  sessionContextOfferedSchema,
} from "./responses.ts";
import {
  agentReportedTurnFailures,
  sessionCapabilities,
  sessionContainerEnds,
  sessionKinds,
  sessionTurnInputKinds,
} from "./rosters.ts";
import { sessionLiveEventSchema } from "./sessionLive.ts";
import {
  allThreadJobWakeReasons,
  threadTicketWakeSettings,
} from "./threadWake.ts";
import type { WorkerContractFeature } from "./workerContract.ts";
import {
  workerCredentialAbsentSchema,
  workerCredentialAnswerSchema,
  workerCredentialRepositorySchema,
  workerPlaneRefusalSchema,
  workerPlaneRetrySchema,
  workerPlaneStopSchema,
  type WorkerPlaneRoute,
} from "./workerPlane.ts";

export {
  jsonTextBytes,
  repositoryIdentityCharsMax,
  sessionIdentityCharsMax,
  sessionLiveBlockCharsMax,
  sessionLiveBlocksMax,
  sessionLiveEventsMax,
  sessionLiveMessageCharsMax,
  sessionLiveTextBytesMax,
  sessionStoreBatchBytesMax,
  sessionStoreBatchesMax,
  sessionStorePageBatchesMax,
  sessionStoreStreamCharsMax,
  sessionTurnContextReadingsMax,
  sessionTurnModelCharsMax,
  sessionTurnResultCharsMax,
  sessionTurnToolNameCharsMax,
  sessionTurnToolsMax,
} from "./http.ts";
export {
  agentReportedTurnFailures,
  sessionCapabilities,
  sessionContainerEnds,
  sessionContextCauses,
} from "./rosters.ts";
export {
  allThreadJobWakeReasons,
  threadTicketWakeSettings,
  threadTicketWakesEffective,
} from "./threadWake.ts";
export {
  isSessionLiveText,
  sessionLiveBlockKinds,
  sessionLiveEventSchema,
} from "./sessionLive.ts";

export const sessionPlaneRoutes = {
  facts: { method: "GET", path: "/v1/session" },
  heartbeat: { method: "POST", path: "/v1/session/heartbeat" },
  reference: { method: "PUT", path: "/v1/session/reference" },
  turn: { method: "GET", path: "/v1/session/turn" },
  turnAnswer: { method: "POST", path: "/v1/session/turn/answer" },
  turnFailure: { method: "POST", path: "/v1/session/turn/failure" },
  turnLive: { method: "POST", path: "/v1/session/turn/live" },
  turnStopped: { method: "POST", path: "/v1/session/turn/stopped" },
  held: { method: "POST", path: "/v1/session/held" },
  standing: { method: "PUT", path: "/v1/session/standing" },
  ticketWakes: { method: "PUT", path: "/v1/session/ticket-wakes" },
  wake: { method: "POST", path: "/v1/session/wake" },
  storeStreams: { method: "GET", path: "/v1/session/store" },
  storeBatch: { method: "PUT", path: "/v1/session/store/*" },
  storePage: { method: "GET", path: "/v1/session/store/*" },
  credential: { method: "POST", path: "/v1/session/credential" },
  ended: { method: "POST", path: "/v1/session/ended" },
} as const satisfies Readonly<Record<string, WorkerPlaneRoute>>;
export type SessionPlaneRouteName = keyof typeof sessionPlaneRoutes;

export const sessionPlaneRouteFeatures: Readonly<
  Record<SessionPlaneRouteName, WorkerContractFeature | null>
> = {
  facts: null,
  heartbeat: null,
  reference: null,
  turn: null,
  turnAnswer: null,
  turnFailure: null,
  turnLive: null,
  turnStopped: null,
  held: null,
  standing: null,
  ticketWakes: "ThreadTicketWakes",
  wake: null,
  storeStreams: null,
  storeBatch: null,
  storePage: null,
  credential: null,
  ended: null,
};

export const sessionBearerPrefix = "chgs_";

export const sessionBearerPattern = /^chgs_[A-Za-z0-9_-]{32,240}$/u;

const sessionStoreStreamRefused = /[\p{Cc}\s]/u;

export function isSessionStoreStream(value: string): boolean {
  return (
    isBoundedText(value, sessionStoreStreamCharsMax) &&
    !sessionStoreStreamRefused.test(value)
  );
}

export const sessionIdentitySchema = z
  .string()
  .refine((value) => isBoundedText(value, sessionIdentityCharsMax));

export const sessionCredentialSchema = z.strictObject({
  repository: workerCredentialRepositorySchema,
});

export const sessionReferenceSchema = z.strictObject({
  reference: sessionIdentitySchema,
});

export const sessionTurnMeasuredSchema = z.strictObject({
  model: z
    .string()
    .refine((value) => isBoundedText(value, sessionTurnModelCharsMax)),
  tokens: countSchema,
  costMicros: countSchema,
  durationMs: countSchema,
  tools: z
    .array(
      z
        .string()
        .refine((value) => isBoundedText(value, sessionTurnToolNameCharsMax)),
    )
    .max(sessionTurnToolsMax),
});

const sessionStoreBatchNumberSchema = z
  .number()
  .int()
  .positive()
  .max(sessionStoreBatchesMax);

export const sessionTurnAnswerSchema = z
  .strictObject({
    turn: sessionIdentitySchema,
    result: z.string().max(sessionTurnResultCharsMax),
    measured: sessionTurnMeasuredSchema.optional(),
    readings: z
      .array(sessionContextOfferedSchema)
      .min(1)
      .max(sessionTurnContextReadingsMax)
      .optional(),
    batchFirst: sessionStoreBatchNumberSchema.optional(),
    batchLast: sessionStoreBatchNumberSchema.optional(),
  })
  .refine(
    (offered) =>
      (offered.batchFirst === undefined) ===
        (offered.batchLast === undefined) &&
      (offered.batchFirst ?? 0) <= (offered.batchLast ?? 0),
  );

export const sessionTurnFailureSchema = z.strictObject({
  turn: sessionIdentitySchema,
  failure: z.enum(agentReportedTurnFailures),
});

export const sessionTurnLiveSchema = z.strictObject({
  turn: sessionIdentitySchema,
  events: z.array(sessionLiveEventSchema).min(1).max(sessionLiveEventsMax),
});

export const sessionTurnStoppedSchema = z.strictObject({
  turn: sessionIdentitySchema,
});

export const sessionStandingSchema = z.strictObject({
  standing: z.boolean(),
});

export const sessionTicketWakesChoiceSchema = z.strictObject({
  thread: z.enum(threadTicketWakeSettings).nullable(),
});

export const sessionTicketWakesSchema = z.object({
  thread: z.enum(threadTicketWakeSettings).optional(),
  host: z.enum(threadTicketWakeSettings).optional(),
  effective: z.enum(threadTicketWakeSettings),
});

export const sessionWakeSchema = z.strictObject({
  wake: z.enum(allThreadJobWakeReasons),
  resource: sessionIdentitySchema,
  event: sessionIdentitySchema,
});

export const sessionWokenAnswerSchema = z.union([
  z.object({
    woken: z.enum(["Woken", "AlreadyWoken"]),
    ordinal: z.number().int().positive().max(sessionTurnSeriesMax),
  }),
  z.object({ woken: z.enum(["NoThread", "Closed", "Backlogged"]) }),
]);

export const sessionEndedSchema = z.strictObject({
  phase: z.enum(sessionContainerEnds),
});

export const sessionFactsAnswerSchema = z.object({
  tenant: identitySchema,
  project: identitySchema,
  session: sessionIdentitySchema,
  kind: z.enum(sessionKinds),
  capabilities: z
    .array(z.enum(sessionCapabilities))
    .max(sessionCapabilitiesMax),
  credentialSlot: sessionIdentitySchema,
  agentReference: sessionIdentitySchema.optional(),
  systemPrompt: z.string().min(1).max(agentSessionPromptCharsMax).optional(),
  model: sessionModelSchema.optional(),
  effort: z.enum(sessionEfforts).optional(),
  shellCredentialHanded: z.literal(true).optional(),
  ticketWakes: sessionTicketWakesSchema.optional(),
});

export const sessionTurnClaimedSchema = z.object({
  turn: sessionIdentitySchema,
  ordinal: z.number().int().positive().max(sessionTurnSeriesMax),
  inputKind: z.enum(sessionTurnInputKinds),
  input: z.string().max(sessionTurnInputCharsMax),
});

export const sessionTurnStoppedAnswerSchema = z.object({
  turn: sessionIdentitySchema,
});

export const sessionStoreStreamsAnswerSchema = z.object({
  streams: z
    .array(sessionStoreStreamResponseSchema)
    .max(nativeHttpPageItemsMax),
});

export const sessionStorePageAnswerSchema = z.object({
  batches: z
    .array(
      z.union([
        z.object({
          batch: sessionStoreBatchNumberSchema,
          content: z.string().max(sessionStoreBatchBytesMax),
        }),
        z.object({
          batch: sessionStoreBatchNumberSchema,
          read: z.literal("Missing"),
        }),
      ]),
    )
    .max(sessionStorePageBatchesMax),
  nextAfter: sessionStoreBatchNumberSchema.optional(),
});

const sessionSettleRefusalSchema = workerPlaneRefusalSchema([
  "Conflict",
  "Fenced",
]);

export const sessionPlaneAnswers = workerPlaneAnswersRefusingVersions({
  facts: { 200: sessionFactsAnswerSchema, 401: workerPlaneStopSchema },
  heartbeat: {
    204: "empty",
    401: workerPlaneStopSchema,
    409: workerPlaneStopSchema,
  },
  reference: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: sessionSettleRefusalSchema,
  },
  turn: {
    200: sessionTurnClaimedSchema,
    204: "empty",
    401: workerPlaneStopSchema,
  },
  turnAnswer: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: sessionSettleRefusalSchema,
  },
  turnFailure: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: sessionSettleRefusalSchema,
  },
  turnLive: {
    200: sessionTurnStoppedAnswerSchema,
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    503: workerPlaneRetrySchema,
  },
  turnStopped: {
    200: sessionTurnStoppedAnswerSchema,
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
  },
  held: {
    204: "empty",
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["Fenced"]),
  },
  standing: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["Fenced", "NotChatHostThread"]),
  },
  ticketWakes: {
    200: sessionTicketWakesSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["Fenced", "NotThread"]),
  },
  wake: {
    200: sessionWokenAnswerSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    404: workerPlaneRefusalSchema(["NotConfigured"]),
    409: workerPlaneRefusalSchema([
      "Fenced",
      "NotChatHostThread",
      "NotAdmitted",
    ]),
    503: workerPlaneRetrySchema,
  },
  storeStreams: {
    200: sessionStoreStreamsAnswerSchema,
    400: workerPlaneRefusalSchema(["InvalidQuery"]),
    401: workerPlaneStopSchema,
    413: workerPlaneRefusalSchema(["TooManyStreams"]),
  },
  storeBatch: {
    204: "empty",
    400: workerPlaneRefusalSchema([
      "InvalidPath",
      "InvalidStream",
      "InvalidBatch",
    ]),
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["OutOfOrder", "Conflict"]),
    413: workerPlaneRefusalSchema(["QuotaExceeded"]),
    415: workerPlaneStopSchema,
    503: workerPlaneRetrySchema,
  },
  storePage: {
    200: sessionStorePageAnswerSchema,
    400: workerPlaneRefusalSchema([
      "InvalidPath",
      "InvalidStream",
      "InvalidQuery",
    ]),
    401: workerPlaneStopSchema,
    503: workerPlaneRetrySchema,
  },
  credential: {
    200: workerCredentialAnswerSchema,
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    404: workerCredentialAbsentSchema,
    503: workerPlaneRetrySchema,
  },
  ended: {
    204: "empty",
    400: workerPlaneStopSchema,
    401: workerPlaneStopSchema,
    409: workerPlaneRefusalSchema(["Fenced"]),
  },
} as const satisfies WorkerPlaneAnswers<SessionPlaneRouteName>);
