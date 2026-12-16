import { z } from "zod";

import {
  nativeHttpRoutes,
  runUsageInstantSchema,
  workerRunCredentialDefaults,
  workerRunCredentialSchema,
} from "./http.ts";
import {
  sessionCapabilities,
  sessionCapabilitiesRetired,
  sessionContainerEnds,
  type SessionCapability,
} from "./rosters.ts";
import { threadTicketWakeSettings } from "./threadWake.ts";
import type { WorkerContractFeature } from "./workerContract.ts";
import { workerImageFaults } from "./workerEnvironment.ts";

export const workerPoolTokenCharsMax = 63;
export const workerPoolIdentityCharsMax = 256;
export const workerPoolCapabilitiesMax = 64;
export const workerPoolEvidenceCharsMax = 4_096;
export const workerImageCharsMax = 512;

export const workerPoolCapabilitySchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_:-]*$/u)
  .max(workerPoolTokenCharsMax);

export const workerPoolCapabilitiesSchema = z
  .array(workerPoolCapabilitySchema)
  .max(workerPoolCapabilitiesMax);

export const workerPoolAssignmentIdentitySchema = z
  .string()
  .min(1)
  .max(workerPoolIdentityCharsMax);

const workerPoolImageSchema = z.string().min(1).max(workerImageCharsMax);

const workerPoolProjectSchema = z
  .string()
  .min(1)
  .max(workerPoolIdentityCharsMax);

export const workerPoolAssignmentSchema = z.strictObject({
  assignment: workerPoolAssignmentIdentitySchema,
  capabilities: workerPoolCapabilitiesSchema,
  image: workerPoolImageSchema.optional(),
  runtime: workerPoolImageSchema.optional(),
  project: workerPoolProjectSchema.optional(),
  cpuMillis: z.number().int().positive().safe(),
  memoryMib: z.number().int().positive().safe(),
  deadlineSecs: z.number().int().positive().safe(),
  callbackUrl: z.url(),
  bearer: z.string().min(1).max(workerPoolIdentityCharsMax),
});

export const workerPoolThreadClosedSchema = z.strictObject({
  project: workerPoolProjectSchema,
  session: z.string().min(1).max(workerPoolIdentityCharsMax),
});

export const workerPoolSessionAssignmentSchema = workerPoolAssignmentSchema
  .omit({ runtime: true, project: true })
  .extend({
    image: workerPoolImageSchema,
    thread: workerPoolThreadClosedSchema.optional(),
  });

export const assignmentOutcomeSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("Accepted") }),
  z.strictObject({
    outcome: z.literal("Refused"),
    evidence: z.string().min(1).max(workerPoolEvidenceCharsMax),
    fault: z.enum(workerImageFaults).optional(),
  }),
  z.strictObject({ outcome: z.literal("Unavailable") }),
]);

export const workerPoolPollRoute = "/v1/assignments";

export const workerPoolSettlementRoutes = {
  Accepted: `${workerPoolPollRoute}/:assignment/accepted`,
  Refused: `${workerPoolPollRoute}/:assignment/refused`,
  Unavailable: `${workerPoolPollRoute}/:assignment/unavailable`,
} as const;

export const workerPoolSettlementOutcomes = [
  "Accepted",
  "Refused",
  "Unavailable",
] as const satisfies readonly (keyof typeof workerPoolSettlementRoutes)[];

export function workerPoolSettlementPath(
  outcome: keyof typeof workerPoolSettlementRoutes,
  assignment: string,
): string {
  return workerPoolSettlementRoutes[outcome].replace(
    ":assignment",
    encodeURIComponent(assignment),
  );
}

export const workerPoolPollQuery = {
  held: "held",
  wanted: "wanted",
  wantedSessions: "wantedSessions",
  idleSecs: "idleSecs",
  sessionCapabilities: "sessionCapabilities",
  ticketWakes: "ticketWakes",
} as const;

const workerPoolQueryCountSchema = z
  .string()
  .regex(/^(?:0|[1-9][0-9]*)$/u)
  .transform(Number)
  .pipe(z.number().int().nonnegative().safe());

export const workerPoolSessionCapabilitiesSchema = z
  .array(z.enum([...sessionCapabilities, ...sessionCapabilitiesRetired]))
  .max(sessionCapabilities.length + sessionCapabilitiesRetired.length)
  .refine((named) => new Set(named).size === named.length)
  .transform((named) =>
    named.filter((capability): capability is SessionCapability =>
      (sessionCapabilities as readonly string[]).includes(capability),
    ),
  );

const workerPoolSessionCapabilitiesSeparator = ",";

export function workerPoolPollSessionCapabilitiesText(
  capabilities: readonly SessionCapability[],
): string {
  return capabilities.join(workerPoolSessionCapabilitiesSeparator);
}

export const workerPoolPollIdleSecsMax = Math.floor((2 ** 31 - 1) / 1_000);

export function workerPoolPollQuerySchema(heldMax: number) {
  return z.strictObject({
    [workerPoolPollQuery.held]: z.preprocess(
      (value): unknown[] =>
        value === undefined
          ? []
          : Array.isArray(value)
            ? (value as unknown[])
            : [value],
      z.array(workerPoolAssignmentIdentitySchema).max(heldMax),
    ),
    [workerPoolPollQuery.wanted]: workerPoolQueryCountSchema,
    [workerPoolPollQuery.wantedSessions]: workerPoolQueryCountSchema.default(0),
    [workerPoolPollQuery.idleSecs]: workerPoolQueryCountSchema
      .pipe(z.number().positive().max(workerPoolPollIdleSecsMax))
      .optional(),
    [workerPoolPollQuery.sessionCapabilities]: z
      .string()
      .transform((text) =>
        text === "" ? [] : text.split(workerPoolSessionCapabilitiesSeparator),
      )
      .pipe(workerPoolSessionCapabilitiesSchema)
      .optional(),
    [workerPoolPollQuery.ticketWakes]: z
      .enum(threadTicketWakeSettings)
      .optional(),
  });
}

export const workerRunnerHeader = "chuggy-runner";

export const workerRunnerPackageSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,62}$/u);

export const workerRunnerVersionSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/u);

export const workerRunnerSchema = z.strictObject({
  package: workerRunnerPackageSchema,
  version: workerRunnerVersionSchema,
});

export function workerRunnerOf(
  header: string | undefined,
): WorkerRunner | undefined {
  const at = header === undefined ? -1 : header.indexOf("/");
  if (header === undefined || at < 0) return undefined;
  const read = workerRunnerSchema.safeParse({
    package: header.slice(0, at),
    version: header.slice(at + 1),
  });
  return read.success ? read.data : undefined;
}

export const workerRunnerCapabilitiesHeader = "chuggy-capabilities";

export const workerRunnerCapabilitiesSchema =
  workerPoolCapabilitiesSchema.refine(
    (capabilities) => new Set(capabilities).size === capabilities.length,
  );

export type WorkerRunnerCapabilitiesNamed =
  | { readonly named: "None" }
  | { readonly named: "Set"; readonly capabilities: readonly string[] }
  | { readonly named: "Unread" };

export function workerRunnerCapabilitiesOf(
  header: string | undefined,
): WorkerRunnerCapabilitiesNamed {
  if (header === undefined) return { named: "None" };
  const read = workerRunnerCapabilitiesSchema.safeParse(
    header
      .split(",")
      .map((element) => element.replace(/^[ \t]+|[ \t]+$/gu, ""))
      .filter((element) => element !== ""),
  );
  return read.success
    ? { named: "Set", capabilities: read.data }
    : { named: "Unread" };
}

export type WorkerRunCredentialAgent = keyof typeof workerRunCredentialDefaults;

export const workerRunnerCredentialAgents = Object.keys(
  workerRunCredentialDefaults,
) as readonly WorkerRunCredentialAgent[];

export const workerRunnerCredentialsPerAgentMax = 16;

export const workerRunnerCredentialsHeader = "chuggy-credentials";

const workerRunnerCredentialsOfAgentSchema = z
  .array(workerRunCredentialSchema)
  .min(1)
  .max(workerRunnerCredentialsPerAgentMax)
  .refine((names) => new Set(names).size === names.length);

export const workerRunnerCredentialsSchema = z.strictObject(
  Object.fromEntries(
    workerRunnerCredentialAgents.map((agent) => [
      agent,
      workerRunnerCredentialsOfAgentSchema.exactOptional(),
    ]),
  ) as {
    [Agent in WorkerRunCredentialAgent]: z.ZodExactOptional<
      typeof workerRunnerCredentialsOfAgentSchema
    >;
  },
);

export function workerRunnerCredentialsOf(
  header: string | undefined,
): WorkerRunnerCredentials {
  if (header === undefined) return {};
  const named: Record<string, string[]> = {};
  for (const element of header.split(",")) {
    const token = element.replace(/^[ \t]+|[ \t]+$/gu, "");
    if (token === "") continue;
    const at = token.indexOf(":");
    if (at < 0) return {};
    const agent = token.slice(0, at);
    if (!Object.hasOwn(workerRunCredentialDefaults, agent)) return {};
    (named[agent] ??= []).push(token.slice(at + 1));
  }
  const read = workerRunnerCredentialsSchema.safeParse(named);
  return read.success ? read.data : {};
}

export const workerRunnerMemoryCeilingHeader = "chuggy-memory-ceiling";

export const workerRunnerMemoryRoomHeader = "chuggy-memory-room";

export const workerRunnerPollWaitHeader = "chuggy-poll-wait-secs";

export type WorkerRunnerCountNamed =
  | { readonly named: "None" }
  | { readonly named: "Count"; readonly count: number }
  | { readonly named: "Unread" };

export function workerRunnerCountOf(
  header: string | undefined,
): WorkerRunnerCountNamed {
  if (header === undefined) return { named: "None" };
  const read = workerPoolQueryCountSchema.safeParse(header);
  return read.success
    ? { named: "Count", count: read.data }
    : { named: "Unread" };
}

export const workerRunnerReleaseUrlCharsMax = 2_048;

export const workerRunnerReleaseSchema = workerRunnerSchema.extend({
  url: z.url().startsWith("https://").max(workerRunnerReleaseUrlCharsMax),
  integrity: z.string().regex(/^sha512-[A-Za-z0-9+/]{86}==$/u),
});

export const workerRunnerReleasesPinnedRoute = nativeHttpRoutes.runnerReleases;

export const workerRunnerReleasesPinnedSchema = z.strictObject({
  releases: z.array(workerRunnerReleaseSchema),
});

export const workerPoolCredentialOutcomeSchema = z.discriminatedUnion(
  "outcome",
  [
    z.strictObject({
      assignment: workerPoolAssignmentIdentitySchema,
      outcome: z.literal("UsageLimited"),
      resetsAt: runUsageInstantSchema.exactOptional(),
    }),
    z.strictObject({
      assignment: workerPoolAssignmentIdentitySchema,
      outcome: z.literal("CreditsExhausted"),
    }),
  ],
);

export const workerPoolCredentialPauseSchema = z.strictObject({
  agent: z.enum(workerRunnerCredentialAgents),
  credential: workerRunCredentialSchema,
  pausedUntil: runUsageInstantSchema,
});

export const workerPoolThreadsClosedMax = 64;

function workerPoolReconciliationOutcomesStopped(answer: {
  readonly stop: readonly string[];
  readonly credentialOutcomes?:
    readonly WorkerPoolCredentialOutcome[] | undefined;
}): boolean {
  const named = (answer.credentialOutcomes ?? []).map(
    (outcome) => outcome.assignment,
  );
  const stopped = new Set(answer.stop);
  return (
    new Set(named).size === named.length &&
    named.every((assignment) => stopped.has(assignment))
  );
}

export const workerPoolReconciliationSchema = z
  .strictObject({
    assignments: z.array(workerPoolAssignmentSchema),
    sessions: z.array(workerPoolSessionAssignmentSchema),
    stop: z.array(workerPoolAssignmentIdentitySchema),
    release: workerRunnerReleaseSchema.optional(),
    jobsWaiting: z.boolean().optional(),
    chatImage: workerPoolImageSchema.optional(),
    credentialOutcomes: z.array(workerPoolCredentialOutcomeSchema).optional(),
    credentialPauses: z
      .array(workerPoolCredentialPauseSchema)
      .max(
        workerRunnerCredentialAgents.length *
          workerRunnerCredentialsPerAgentMax,
      )
      .optional(),
    threadsClosed: z
      .array(workerPoolThreadClosedSchema)
      .min(1)
      .max(workerPoolThreadsClosedMax)
      .optional(),
  })
  .refine(workerPoolReconciliationOutcomesStopped);

export const workerRunnerReportRoute = "/v1/runner-report";

export const workerPoolRouteFeatures: Readonly<
  Record<
    | typeof workerPoolPollRoute
    | typeof workerRunnerReportRoute
    | (typeof workerPoolSettlementRoutes)[keyof typeof workerPoolSettlementRoutes],
    WorkerContractFeature | null
  >
> = {
  [workerPoolPollRoute]: null,
  [workerRunnerReportRoute]: null,
  [workerPoolSettlementRoutes.Accepted]: null,
  [workerPoolSettlementRoutes.Refused]: null,
  [workerPoolSettlementRoutes.Unavailable]: null,
};

export const workerRunnerHostCharsMax = 253;

export const workerRunnerReportBytesMax = 4_096;

export const workerRunnerImagePullBoundsSecs = [
  1, 5, 15, 30, 60, 120, 300, 600,
] as const;

export const workerRunnerRunBoundsSecs = [
  30, 60, 120, 300, 600, 1200, 1800, 3600, 7200,
] as const;

export const workerRunnerRefusalFaults = [
  ...workerImageFaults,
  "NoFault",
] as const;
export type WorkerRunnerRefusalFault =
  (typeof workerRunnerRefusalFaults)[number];

export const workerRunnerJobEnds = [
  "Succeeded",
  "Failed",
  "Deadline",
  "DiskLow",
  "Stopped",
  "PlacementFailed",
] as const;
export type WorkerRunnerJobEnd = (typeof workerRunnerJobEnds)[number];

export const workerRunnerRunKinds = ["Job", "Session"] as const;
export type WorkerRunnerRunKind = (typeof workerRunnerRunKinds)[number];

const workerRunnerHostSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u)
  .max(workerRunnerHostCharsMax);

const workerRunnerReportCountSchema = z.number().int().nonnegative().safe();

function workerRunnerReportKeyedSchema<
  const Labels extends readonly string[],
  Value extends z.ZodType,
>(labels: Labels, value: Value) {
  return z.strictObject(
    Object.fromEntries(labels.map((label) => [label, value.optional()])) as {
      [Label in Labels[number]]: z.ZodOptional<Value>;
    },
  );
}

function workerRunnerReportTallySchema<const Labels extends readonly string[]>(
  labels: Labels,
) {
  return workerRunnerReportKeyedSchema(labels, workerRunnerReportCountSchema);
}

function workerRunnerReportHistogramSchema(bounds: readonly number[]) {
  return z.strictObject({
    bucketCounts: z
      .array(workerRunnerReportCountSchema)
      .min(bounds.length + 1)
      .max(bounds.length + 1),
    sumSecs: z.number().nonnegative(),
  });
}

export const workerRunnerReportSchema = z.strictObject({
  host: workerRunnerHostSchema,
  uptimeSecs: z.number().nonnegative(),
  jobsRunning: workerRunnerReportCountSchema,
  concurrencyMax: workerRunnerReportCountSchema,
  sessionsRunning: workerRunnerReportCountSchema,
  sessionsMax: workerRunnerReportCountSchema,
  diskFreeBytes: workerRunnerReportCountSchema.optional(),
  diskFloorBytes: workerRunnerReportCountSchema.optional(),
  cpus: workerRunnerReportCountSchema.optional(),
  loadAverageOneMinute: z.number().nonnegative().optional(),
  memoryTotalBytes: workerRunnerReportCountSchema.optional(),
  memoryAvailableBytes: workerRunnerReportCountSchema.optional(),
  polls: workerRunnerReportCountSchema,
  pollsFailed: workerRunnerReportCountSchema,
  settlements: workerRunnerReportTallySchema(workerPoolSettlementOutcomes),
  refusals: workerRunnerReportTallySchema(workerRunnerRefusalFaults),
  jobsEnded: workerRunnerReportTallySchema(workerRunnerJobEnds),
  sessionsEnded: workerRunnerReportTallySchema(sessionContainerEnds),
  imagePullSecs: workerRunnerReportHistogramSchema(
    workerRunnerImagePullBoundsSecs,
  ),
  runSecs: workerRunnerReportKeyedSchema(
    workerRunnerRunKinds,
    workerRunnerReportHistogramSchema(workerRunnerRunBoundsSecs),
  ),
});

export const workerPoolRegistrationSchema = z.strictObject({
  pool: z.string().min(1).max(workerPoolIdentityCharsMax),
  capabilities: workerPoolCapabilitiesSchema,
});

export const workerPoolRegistrationTokenRequestSchema = z.strictObject({
  capabilities: workerPoolCapabilitiesSchema,
  lifetimeSecs: z.number().int().positive().safe(),
});

export const workerPoolRedemptionSchema = z.strictObject({
  token: z.string().min(1).max(workerPoolIdentityCharsMax),
  pool: z.string().min(1).max(workerPoolIdentityCharsMax),
  capabilities: workerPoolCapabilitiesSchema,
});

export type WorkerPoolAssignment = z.infer<typeof workerPoolAssignmentSchema>;
export type WorkerPoolSessionAssignment = z.infer<
  typeof workerPoolSessionAssignmentSchema
>;
export type AssignmentOutcome = z.infer<typeof assignmentOutcomeSchema>;
export type WorkerPoolReconciliation = z.infer<
  typeof workerPoolReconciliationSchema
>;
export type WorkerPoolCredentialOutcome = z.infer<
  typeof workerPoolCredentialOutcomeSchema
>;
export type WorkerPoolCredentialPause = z.infer<
  typeof workerPoolCredentialPauseSchema
>;
export type WorkerPoolThreadClosed = z.infer<
  typeof workerPoolThreadClosedSchema
>;
export type WorkerRunner = z.infer<typeof workerRunnerSchema>;
export type WorkerRunnerCredentials = z.infer<
  typeof workerRunnerCredentialsSchema
>;
export type WorkerRunnerRelease = z.infer<typeof workerRunnerReleaseSchema>;
export type WorkerRunnerReleasesPinned = z.infer<
  typeof workerRunnerReleasesPinnedSchema
>;
export type WorkerRunnerReport = z.infer<typeof workerRunnerReportSchema>;
export type WorkerPoolRegistration = z.infer<
  typeof workerPoolRegistrationSchema
>;
export type WorkerPoolRegistrationTokenRequest = z.infer<
  typeof workerPoolRegistrationTokenRequestSchema
>;
export type WorkerPoolRedemptionRequest = z.infer<
  typeof workerPoolRedemptionSchema
>;
