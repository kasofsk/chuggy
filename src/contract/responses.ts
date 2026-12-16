import {
  approvalApproversSchema,
  approvalWorkloadSchema,
  configurationFollowingSchema,
  configurationReferencePathSchema,
  configurationRequirementCapabilitiesMax,
} from "./configurationDocument.ts";
import { configurationSelectionSchema } from "./configurationSelection.ts";
import {
  epicRevisionFields,
  epicTicketsMax,
  epicVisibilitySchema,
} from "./epics.ts";
import { z } from "zod";

import {
  agentAccountCredentialsMax,
  imageMediaTypes,
  projectArtifactEncoding,
  agentSessionPromptCharsMax,
  countSchema,
  cursorSchema,
  forgeAuthorizationAccountsAnsweredMax,
  forgeInstallationsAnsweredMax,
  proposalForgeFailureCharsMax,
  proposalForgeMessageCharsMax,
  proposalMergeStateCharsMax,
  proposalQueueWordCharsMax,
  queueFailedCheckCharsMax,
  queueFailedChecksMax,
  forgeRepositoriesAnsweredMax,
  projectRepositoriesAnsweredMax,
  repositoryConfigurationImportRefusalsKeptMax,
  repositoryConfigurationIgnoredAnsweredMax,
  digestSchema,
  dispatchViewSchemaVersion,
  identitySchema,
  instantSchema,
  isBoundedText,
  nativeHttpDraftDependenciesMax,
  nativeHttpPageItemsMax,
  partitionSchema,
  personalRunnerHeldAnsweredMax,
  personalRunnerProjectsMax,
  personalRunnersMax,
  personalRunnerWaitingCountedMax,
  resultReportCharsMax,
  approvalFeedbackCharsMax,
  principalCharsMax,
  runContextItemsMax,
  runContextNameCharsMax,
  runContextPageReadingsMax,
  runContextPathCharsMax,
  runContextReadingsMax,
  runModelCharsMax,
  runOutcomeLabelCharsMax,
  runToolUseIdCharsMax,
  runTranscriptPageBatchesMax,
  runTurnSeriesMax,
  sessionContextPageTurnsMax,
  sessionStoreStreamCharsMax,
  sessionStoreStreamsAnswered,
  sessionTranscriptEntriesMax,
  sessionTurnContextReadingsMax,
  sessionTurnModelCharsMax,
  sessionTurnResultCharsMax,
  sessionTurnToolNameCharsMax,
  sessionTurnToolsMax,
  threadTitleCharsMax,
  threadTurnRecordedCharsMax,
  threadTurnsAnsweredMax,
  threadsAnsweredMax,
  ticketLandingsAnsweredMax,
  ticketLandingStackDepthMax,
  ticketLandingStacksAnsweredMax,
  ticketNumberSchema,
  landingQueueHolderSinceDigits,
  landingQueueTicketsAnsweredMax,
  workerRunCredentialSchema,
} from "./http.ts";
import { actionReportDocumentSchema } from "./actionReport.ts";
import { changeSummaryChangesMax } from "./changeSummary.ts";
import { authoringResponseSchema, programStageSchema } from "./authoring.ts";
import {
  briefBranchSchema,
  briefFinalizationResponseSchema,
  briefRepositorySchema,
  briefResponseSchema,
  briefTitleCharsMax,
} from "./brief.ts";
import { configurationOverridesSchema } from "./configurationOverrides.ts";
import {
  workerPoolCapabilitiesSchema,
  workerPoolCapabilitySchema,
  workerPoolEvidenceCharsMax,
  workerRunnerSchema,
  workerRunnerVersionSchema,
} from "./workerPool.ts";
import {
  agentAccountSettingsSchema,
  projectDisplayNameCharsMax,
  repositoryFinalizationSchema,
  repositoryLandingSchema,
  selectorProjectOverridesSchema,
} from "./requests.ts";
import {
  accountAgents,
  agentPauseReasons,
  architectures,
  artifactRoles,
  attemptEvidences,
  attemptStates,
  blockedReasons,
  briefingCarriers,
  changeProposalCreations,
  changeProposalMergeabilities,
  changeProposalMergeReasons,
  changeProposalMergeWaits,
  changeProposalStatuses,
  changeProposalMergeOutcomes,
  changeProposalMerges,
  draftLandingSources,
  draftReleaseRefusalCodes,
  draftStates,
  escalationKinds,
  executionOutcomes,
  executionStatuses,
  executionTaskKinds,
  finalizationAttemptOutcomes,
  finalizationFailureKinds,
  finalizationRecheckReasons,
  evaluationUnstackedReasons,
  finalizationUnavailableKinds,
  gitEvidences,
  nativeActionKindResolutions,
  nativeActionKinds,
  nativeActionResolutions,
  evaluationApprovalShownAbsences,
  changeSummaryEffects,
  evaluationApprovalChangesUnreadables,
  evaluationApprovalDestructiveRuleReasons,
  evaluationApprovalWorkloadRuleReasons,
  type ChangeSummaryEffect,
  nativeActionStates,
  notificationKinds,
  type NativeActionKind,
  type NativeActionResolution,
  operatingSystems,
  operationBoundaryRefusalCodes,
  type OperationTicketRefusalCode,
  operationStates,
  outputContentEncodings,
  outputRenderers,
  personalRunnerWaits,
  personalRunnerPriorities,
  phaseRoster,
  placementRouteSources,
  leadOfferings,
  placementRoutes,
  repositoryConfigurationFaults,
  requirementSources,
  resultVerdicts,
  resumePoints,
  runCompactionTriggers,
  runContextCategoryKinds,
  runCostBases,
  runStepEvidences,
  runUsageWindows,
  schedulerFreshnesses,
  sessionCapabilities,
  sessionRunnerStandings,
  sessionScopes,
  projectLifecycles,
  sessionTurnFailures,
  sessionTurnInputKinds,
  sessionTurnStates,
  threadStandings,
  threadTurnStops,
  ticketLandingStates,
  forgeAccountKinds,
  forgeAccountProofs,
  forgeAppClaims,
  forgeInstallationPermissions,
  forgeRepositorySelections,
  forgeApps,
  projectRepositoryConfigurationDeferrals,
  repositoryConfigurationImportAbsences,
  repositoryConfigurationImportResults,
  workerHeldCredentialAbsences,
  ticketTakeOutcomes,
  proposalMergeRefusals,
} from "./rosters.ts";
import { accessProjectRoles } from "./accessPlane.ts";
import {
  themeChoiceSchema,
  themeDocumentSchema,
  themeLayers,
  themeNumberSchema,
  themesOwnedMax,
} from "./appearance.ts";

const page = <T extends z.ZodType>(item: T) =>
  z.array(item).max(nativeHttpPageItemsMax);

const partitionValueSchema = partitionSchema.strip();

export const installationResponseSchema = z.object({
  installation: identitySchema,
});
export type InstallationResponse = z.infer<typeof installationResponseSchema>;

export const namedProjectSchema = z.strictObject({
  ...partitionSchema.shape,
  name: z.string().min(1).max(projectDisplayNameCharsMax),
});
export type NamedProject = z.infer<typeof namedProjectSchema>;

export const inventoryProjectSchema = z.strictObject({
  ...namedProjectSchema.shape,
  icon: identitySchema.optional(),
});
export type InventoryProject = z.infer<typeof inventoryProjectSchema>;

export const projectInventoryResponseSchema = z.strictObject({
  projects: page(inventoryProjectSchema),
  nextCursor: z.string().optional(),
});
export type ProjectInventoryResponse = z.infer<
  typeof projectInventoryResponseSchema
>;

export const projectCreatedSchema = namedProjectSchema;
export type ProjectCreatedResponse = z.infer<typeof projectCreatedSchema>;

const runTokensSchema = z.object({
  tokensInput: countSchema,
  tokensOutput: countSchema,
  tokensCacheCreation: countSchema,
  tokensCacheRead: countSchema,
});

export const runModelUsageSchema = runTokensSchema.extend({
  model: z.string().min(1).max(runModelCharsMax),
  costUsdMicros: countSchema,
});

export const runTotalsSchema = runTokensSchema.extend({
  turns: countSchema,
  durationMs: countSchema,
  durationApiMs: countSchema,
  costUsdMicros: countSchema,
  costBasis: z.enum(runCostBases),
  models: page(runModelUsageSchema),
  permissionDenials: countSchema,
  resultSubtype: z.string().min(1).max(runOutcomeLabelCharsMax).optional(),
  stopReason: z.string().min(1).max(runOutcomeLabelCharsMax).optional(),
  credential: workerRunCredentialSchema.optional(),
});
export type RunTotals = z.infer<typeof runTotalsSchema>;

export const runToolUseIdSchema = z
  .string()
  .refine((value) => isBoundedText(value, runToolUseIdCharsMax));

export const runTurnSchema = runTokensSchema.extend({
  ordinal: countSchema,
  model: z.string().min(1).max(runModelCharsMax),
  parentToolUseId: runToolUseIdSchema.optional(),
  recordedAt: instantSchema,
});

const runContextNameSchema = z
  .string()
  .refine((value) => isBoundedText(value, runContextNameCharsMax));

const runContextList = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.array(z.strictObject(shape)).max(runContextItemsMax);

const runContextNamedTokens = {
  name: runContextNameSchema,
  tokens: countSchema,
};

export const runContextWindowSchema = z.strictObject({
  model: z.string().min(1).max(runModelCharsMax),
  totalTokens: countSchema,
  maxTokens: countSchema,
  autoCompactThreshold: countSchema.optional(),
  categories: runContextList({
    ...runContextNamedTokens,
    kind: z.enum(runContextCategoryKinds),
  }),
  memoryFiles: runContextList({
    path: z
      .string()
      .refine((value) => isBoundedText(value, runContextPathCharsMax)),
    tokens: countSchema,
  }),
  mcpTools: runContextList({
    server: runContextNameSchema,
    ...runContextNamedTokens,
  }),
  systemTools: runContextList(runContextNamedTokens),
  systemPromptSections: runContextList(runContextNamedTokens),
  skills: z
    .strictObject({
      total: countSchema,
      included: countSchema,
      tokens: countSchema,
      items: runContextList(runContextNamedTokens),
    })
    .optional(),
  agents: runContextList({ type: runContextNameSchema, tokens: countSchema }),
  messages: z
    .strictObject({
      toolCalls: countSchema,
      toolResults: countSchema,
      attachments: countSchema,
      assistant: countSchema,
      user: countSchema,
      byTool: runContextList({
        name: runContextNameSchema,
        callTokens: countSchema,
        resultTokens: countSchema,
      }),
    })
    .optional(),
});
export type RunContextWindow = z.infer<typeof runContextWindowSchema>;

export const runCompactionSchema = z.strictObject({
  trigger: z.enum(runCompactionTriggers),
  tokensBefore: countSchema,
  tokensAfter: countSchema.optional(),
});
export type RunCompaction = z.infer<typeof runCompactionSchema>;

export function runContextReadingSchemaOf<Shape extends z.ZodRawShape>(
  shape: Shape,
) {
  const reading = {
    ordinal: z.number().int().positive().max(runContextReadingsMax),
    afterTurn: z.number().int().nonnegative().max(runTurnSeriesMax),
    window: runContextWindowSchema.optional(),
    ...shape,
  };
  return z.discriminatedUnion("cause", [
    z.strictObject({
      ...reading,
      cause: z.literal("Compaction"),
      compaction: runCompactionSchema.optional(),
    }),
    z.strictObject({ ...reading, cause: z.enum(["Start", "End"]) }),
  ]);
}

export const runContextOfferedSchema = runContextReadingSchemaOf({});
export type RunContextOffered = z.infer<typeof runContextOfferedSchema>;

export const runContextReadingSchema = runContextReadingSchemaOf({
  recordedAt: instantSchema,
});
export type RunContextReading = z.infer<typeof runContextReadingSchema>;

export function sessionContextReadingSchemaOf<Shape extends z.ZodRawShape>(
  shape: Shape,
) {
  const reading = { window: runContextWindowSchema.optional(), ...shape };
  return z.discriminatedUnion("cause", [
    z.strictObject({
      ...reading,
      cause: z.literal("Compaction"),
      compaction: runCompactionSchema.optional(),
    }),
    z.strictObject({ ...reading, cause: z.literal("End") }),
  ]);
}

export const sessionContextOfferedSchema = sessionContextReadingSchemaOf({});
export type SessionContextOffered = z.infer<typeof sessionContextOfferedSchema>;

export const sessionContextReadingSchema = sessionContextReadingSchemaOf({
  recordedAt: instantSchema,
});
export type SessionContextReading = z.infer<typeof sessionContextReadingSchema>;

const runConfigurationRefSchema = z.strictObject({
  digest: digestSchema,
  bytes: countSchema,
  recordedAt: instantSchema,
});

const runTranscriptRefSchema = z.strictObject({
  batches: countSchema,
  bytes: countSchema,
  highWaterBatch: countSchema,
  observedAt: instantSchema,
});

export const executionRunSchema = z.object({
  startedAt: instantSchema,
  configuration: runConfigurationRefSchema.optional(),
  transcript: runTranscriptRefSchema.optional(),
  turnsRecorded: countSchema,
  readingsRecorded: countSchema.optional(),
  totals: runTotalsSchema.optional(),
});
export type ExecutionRun = z.infer<typeof executionRunSchema>;

export const agentPauseSchema = z
  .strictObject({
    until: instantSchema.optional(),
    off: z.literal(true).optional(),
    reasons: z
      .array(z.enum(agentPauseReasons))
      .min(1)
      .max(agentPauseReasons.length),
    pressed: z.boolean(),
  })
  .refine(
    (pause) => (pause.until === undefined) !== (pause.off === undefined),
    {
      message: "a pause names exactly one of until and off",
    },
  );
export type AgentPause = z.infer<typeof agentPauseSchema>;

export const runnerSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("Pool"), pool: identitySchema }),
  z.strictObject({ kind: z.literal("Personal"), owner: identitySchema }),
]);
export type Runner = z.infer<typeof runnerSchema>;

export const runnerLossSchema = z.strictObject({
  runner: runnerSchema,
  execution: identitySchema,
  attempt: identitySchema,
  evidence: z.enum(attemptEvidences),
  error: z.object({ bytes: countSchema }).optional(),
  losses: countSchema,
  resumed: countSchema,
});
export type RunnerLoss = z.infer<typeof runnerLossSchema>;

export const runStepFailureSchema = z
  .strictObject({
    evidence: z.enum(runStepEvidences),
    execution: identitySchema,
    attempt: identitySchema,
    error: z.object({ bytes: countSchema }).optional(),
    absent: z
      .strictObject({
        credential: identitySchema,
        reason: z.enum(workerHeldCredentialAbsences),
      })
      .optional(),
  })
  .refine(
    (failed) =>
      (failed.evidence === "RunCredentialAbsent") ===
      (failed.absent !== undefined),
  );
export type RunStepFailure = z.infer<typeof runStepFailureSchema>;

export const ticketEscalationSchema = z.object({
  kind: z.enum(escalationKinds),
  evidence: z
    .union([
      z.enum(blockedReasons),
      z.enum(gitEvidences),
      z.enum(finalizationUnavailableKinds),
    ])
    .optional(),
  resumeAt: z.enum(resumePoints),
  lost: runnerLossSchema.optional(),
  failed: runStepFailureSchema.optional(),
  usageResume: z
    .strictObject({
      until: instantSchema.optional(),
      off: z.literal(true).optional(),
    })
    .refine(
      (resume) => resume.until === undefined || resume.off === undefined,
      {
        message: "a usage resume names at most one of until and off",
      },
    )
    .optional(),
});
export type TicketEscalation = z.infer<typeof ticketEscalationSchema>;

export const configurationVersionSchema = z.strictObject({
  name: identitySchema,
  number: ticketNumberSchema,
});

export const ticketEpicSchema = z.strictObject({
  number: ticketNumberSchema,
  title: z.string(),
  visibility: epicVisibilitySchema,
});

export const ticketFollowingSchema = z.discriminatedUnion("verdict", [
  z.strictObject({ verdict: z.literal("Current") }),
  z.strictObject({ verdict: z.literal("Moves") }),
  z.strictObject({
    verdict: z.literal("Held"),
    code: z.enum(draftReleaseRefusalCodes),
  }),
  z.strictObject({ verdict: z.literal("Trimmed") }),
]);
export type TicketFollowing = z.infer<typeof ticketFollowingSchema>;

export const ticketResponseSchema = z.object({
  ticket: ticketNumberSchema,
  title: z.string().max(briefTitleCharsMax).optional(),
  repository: briefRepositorySchema.optional(),
  revision: ticketNumberSchema,
  creator: identitySchema.optional(),
  owner: identitySchema.optional(),
  phase: z.enum(phaseRoster),
  sequence: countSchema,
  changedAt: instantSchema,
  releasedAt: instantSchema.optional(),
  escalation: ticketEscalationSchema.optional(),
  revokedDependencies: page(ticketNumberSchema),
  openDependencies: page(
    z.strictObject({ ticket: ticketNumberSchema, phase: z.enum(phaseRoster) }),
  ),
  brief: briefResponseSchema.optional(),
  configurationRevision: identitySchema.optional(),
  configurationVersion: configurationVersionSchema.optional(),
  overrides: configurationOverridesSchema.optional(),
  selection: configurationSelectionSchema.optional(),
  program: authoringResponseSchema.shape.program.optional(),
  dependencies: page(ticketNumberSchema).optional(),
  following: ticketFollowingSchema.optional(),
  runTotals: runTotalsSchema.optional(),
  epics: page(ticketEpicSchema).optional(),
});
export type TicketResponse = z.infer<typeof ticketResponseSchema>;

const evaluationApprovalShownSchema = z
  .discriminatedUnion("shown", [
    z.strictObject({
      shown: z.literal("Document"),
      execution: identitySchema,
      ordinal: countSchema,
      bytes: countSchema,
      output: z.string().min(1),
    }),
    z.strictObject({
      shown: z.literal("Absent"),
      absence: z.enum(evaluationApprovalShownAbsences),
    }),
  ])
  .describe(
    "The document the approval's workload shows, present where it shows one and derived at each read: the execution of the evaluator it names in the same work cycle, from the latest earlier stage that ran it, of the newest generation it ran in there, where that run Passed with a result an attempt reported; with the artifact's ordinal on that execution's artifact route, its size in bytes, and the name of the declared output it matches. Otherwise why it is absent: EvaluatorNotRun, EvaluatorNotPassed, or DocumentNotHandedBack. An Approve of an approval whose document is absent, or too large for the artifact route to answer its content, is refused ShownDocumentUnavailable, and a Reject is not.",
  );

const evaluationApprovalChangesSchema = z
  .discriminatedUnion("read", [
    z.strictObject({
      read: z.literal("Read"),
      changes: z
        .array(
          z.strictObject({
            subject: z.string().min(1),
            effect: z.enum(changeSummaryEffects),
          }),
        )
        .max(changeSummaryChangesMax),
      counts: z.strictObject(
        Object.fromEntries(
          changeSummaryEffects.map((effect) => [effect, countSchema]),
        ) as Record<ChangeSummaryEffect, typeof countSchema>,
      ),
    }),
    z.strictObject({ read: z.literal("Absent") }),
    z.strictObject({
      read: z.literal("Unreadable"),
      rule: z.enum(evaluationApprovalChangesUnreadables),
    }),
    z.strictObject({ read: z.literal("Unavailable") }),
  ])
  .describe(
    "What the change summary the approval's workload names says, present where it names one and read at each read: Read with its Delete and Replace changes first and then the rest, each in document order, and how many of each effect it holds; Absent where the run the approval shows did not run, did not pass, or handed back no file at the summary's path; Unreadable with the rule the file failed, ContentUnverified where its stored bytes are not the ones the run recorded; or Unavailable where the artifact store could not be asked, which leaves the rest of the read as it is.",
  );

const evaluationApprovalRuleSchema = z
  .discriminatedUnion("inForce", [
    z.strictObject({
      inForce: z.literal("Workload"),
      because: z.enum(evaluationApprovalWorkloadRuleReasons),
      approvers: approvalApproversSchema,
    }),
    z.strictObject({
      inForce: z.literal("Destructive"),
      because: z.enum(evaluationApprovalDestructiveRuleReasons),
      approvers: approvalApproversSchema,
    }),
    z.strictObject({
      inForce: z.literal("Unknown"),
      because: z.literal("SummaryUnavailable"),
    }),
  ])
  .describe(
    "The rule the approval is answered under, derived at each read from its approvers, its destructive rule and what its change summary says: Workload, its own approvers, because it has no destructive rule or because its summary reads no Delete and no Replace; Destructive, its destructive rule's approvers, because its summary reads a Delete or a Replace, or is absent or unreadable, in which case an Approve is refused ChangesUnclassified whoever gives it and a Reject is not; or Unknown, because the summary its destructive rule turns on could not be asked of the artifact store, in which case an answer is told 503 ApprovalRuleUnavailable and may be given again.",
  );

const nativeActionFields = {
  action: identitySchema,
  kind: z.enum(nativeActionKinds),
  authorizingSequence: countSchema,
  admits: z
    .array(z.enum(nativeActionResolutions))
    .min(1)
    .max(nativeActionResolutions.length),
  approval: z
    .strictObject({
      execution: identitySchema,
      workCycle: ticketNumberSchema,
      stage: ticketNumberSchema.describe(
        "The stage's positive key, as a task identity names it.",
      ),
      generation: ticketNumberSchema,
      evaluator: ticketNumberSchema,
      instructions: approvalWorkloadSchema.shape.instructions,
      approvers: approvalApproversSchema,
      destructive: z
        .strictObject({ approvers: approvalApproversSchema })
        .optional(),
      shown: evaluationApprovalShownSchema.optional(),
      changes: evaluationApprovalChangesSchema.optional(),
      rule: evaluationApprovalRuleSchema,
    })
    .optional()
    .describe(
      "What an EvaluationApproval asks, present on that kind alone: the execution it stands for, which reads Awaiting until it is answered or no longer owed, where that execution stands in the ticket's evaluation, its workload's instructions, approvers and destructive rule, where it has one, as the ticket was released with them, the document it shows where that workload shows one, what the change summary it names says where it names one, and the rule it is answered under.",
    ),
  answerable: z
    .boolean()
    .describe(
      "Whether the caller of this read may answer this action: for an EvaluationApproval, whether the approvers of its rule in force name them and they are a person rather than an agent or a session; never where that rule is Unknown.",
    ),
};

function nativeActionKindAdmits(
  kind: NativeActionKind,
): readonly NativeActionResolution[] {
  return nativeActionKindResolutions[kind];
}

const nativeActionAdmitsItsKind = (value: {
  readonly kind: NativeActionKind;
  readonly admits: readonly NativeActionResolution[];
  readonly approval?: unknown;
}) =>
  value.admits.every((resolution) =>
    nativeActionKindAdmits(value.kind).includes(resolution),
  ) && (value.kind === "EvaluationApproval") === (value.approval !== undefined);

const nativeActionPairing =
  "a native action admits an answer its kind does not ask for, or asks what only an EvaluationApproval asks";

export const nativeActionResponseSchema = z
  .object(nativeActionFields)
  .refine(nativeActionAdmitsItsKind, nativeActionPairing);
export type NativeActionResponse = z.infer<typeof nativeActionResponseSchema>;

export const ticketNativeActionsResponseSchema = z.object({
  actions: page(nativeActionResponseSchema),
});
export type TicketNativeActionsResponse = z.infer<
  typeof ticketNativeActionsResponseSchema
>;

export const projectNativeActionResponseSchema = z
  .object({ ticket: ticketNumberSchema, ...nativeActionFields })
  .refine(nativeActionAdmitsItsKind, nativeActionPairing);
export type ProjectNativeActionResponse = z.infer<
  typeof projectNativeActionResponseSchema
>;

export const projectNativeActionsResponseSchema = z.object({
  actions: page(projectNativeActionResponseSchema),
  nextCursor: cursorSchema.optional(),
});
export type ProjectNativeActionsResponse = z.infer<
  typeof projectNativeActionsResponseSchema
>;

export const nativeActionRecordResponseSchema = z
  .strictObject({
    action: identitySchema,
    kind: z.enum(nativeActionKinds),
    authorizingSequence: countSchema,
    state: z.enum(nativeActionStates),
    resolution: z.enum(nativeActionResolutions).optional(),
    execution: identitySchema.optional(),
    answeredBy: z.string().min(1).max(principalCharsMax).optional(),
    answeredAt: instantSchema.optional(),
  })
  .refine(
    (value) =>
      (value.state === "Resolved") === (value.resolution !== undefined) &&
      (value.resolution === undefined ||
        nativeActionKindResolutions[value.kind].some(
          (resolution) => resolution === value.resolution,
        )) &&
      (value.answeredBy === undefined) === (value.answeredAt === undefined) &&
      (value.answeredBy === undefined || value.state === "Resolved"),
    "a native action's resolution, or who answered it, disagrees with its state or its kind",
  );
export type NativeActionRecordResponse = z.infer<
  typeof nativeActionRecordResponseSchema
>;

export const ticketNativeActionHistoryResponseSchema = z.object({
  actions: page(nativeActionRecordResponseSchema),
  nextCursor: cursorSchema.optional(),
});
export type TicketNativeActionHistoryResponse = z.infer<
  typeof ticketNativeActionHistoryResponseSchema
>;

export const operationalStatusResponseSchema = z.object({
  observedAt: instantSchema,
  schedulerFreshness: z.enum(schedulerFreshnesses),
  queued: countSchema,
  admitted: countSchema,
  launching: countSchema,
  running: countSchema,
  clusterSlotsMax: countSchema,
  clusterActive: countSchema,
  accountMaximum: countSchema,
  accountActive: countSchema,
  accountReservationDeficit: countSchema,
});
export type OperationalStatusResponse = z.infer<
  typeof operationalStatusResponseSchema
>;

export const selectorEffectiveSettingsResponseSchema = z.strictObject({
  northStar: z.string().min(1).optional(),
  threadStandingRules: z.string().min(1),
});

export const selectorProjectSettingsResponseSchema = z.strictObject({
  partition: partitionValueSchema,
  revision: countSchema,
  overrides: selectorProjectOverridesSchema,
  effective: selectorEffectiveSettingsResponseSchema,
});
export type SelectorProjectSettingsResponse = z.infer<
  typeof selectorProjectSettingsResponseSchema
>;

const selectorAdministratorResponseSchema = z.strictObject({
  kind: identitySchema,
  subject: identitySchema,
});

export const selectorSettingsRevisionResponseSchema = z.strictObject({
  revision: countSchema,
  overrides: selectorProjectOverridesSchema,
  administrator: selectorAdministratorResponseSchema,
  recordedAt: instantSchema,
});

export const selectorSettingsConflictResponseSchema = z.object({
  settings: selectorProjectSettingsResponseSchema,
  movedBy: z
    .strictObject({
      administrator: selectorAdministratorResponseSchema,
      recordedAt: instantSchema,
    })
    .optional(),
});
export type SelectorSettingsConflictResponse = z.infer<
  typeof selectorSettingsConflictResponseSchema
>;

export const selectorSettingsHistoryResponseSchema = z.strictObject({
  revisions: page(selectorSettingsRevisionResponseSchema),
});
export type SelectorSettingsHistoryResponse = z.infer<
  typeof selectorSettingsHistoryResponseSchema
>;

export const executionRequirementSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("Container"),
    operatingSystem: z.enum(operatingSystems),
    architecture: z.enum(architectures),
    image: z.string().min(1),
  }),
  z.strictObject({
    mode: z.literal("Capability"),
    operatingSystem: z.enum(operatingSystems),
    architecture: z.enum(architectures),
    capabilities: z
      .array(workerPoolCapabilitySchema)
      .min(1)
      .max(configurationRequirementCapabilitiesMax),
  }),
]);

export const workerSchema = z.strictObject({
  name: identitySchema,
  version: identitySchema,
});

export const taskIdentitySchema = z.union([
  z.object({
    type: z.literal("WorkTask"),
    value: z.object({ ticket: ticketNumberSchema, cycle: ticketNumberSchema }),
  }),
  z.object({
    type: z.literal("EvaluationTask"),
    value: z.object({
      ticket: ticketNumberSchema,
      workCycle: ticketNumberSchema,
      stage: ticketNumberSchema,
      generation: ticketNumberSchema,
      evaluator: ticketNumberSchema,
    }),
  }),
]);
export type TaskIdentity = z.infer<typeof taskIdentitySchema>;

export const executionSummarySchema = z.object({
  execution: identitySchema,
  ticket: ticketNumberSchema,
  task: countSchema,
  taskKind: z.enum(executionTaskKinds),
  identity: taskIdentitySchema,
  cluster: identitySchema,
  configurationRevision: identitySchema,
  configurationVersion: configurationVersionSchema.optional(),
  requirementIdentity: identitySchema,
  requirement: executionRequirementSchema.optional(),
  requirementDigest: digestSchema.optional(),
  requirementSource: z.enum(requirementSources).optional(),
  request: identitySchema.optional(),
  worker: workerSchema.optional(),
  platformDefaultVersion: ticketNumberSchema.optional(),
  resources: z
    .object({
      cpuMillis: countSchema.optional(),
      memoryMib: countSchema.optional(),
    })
    .optional(),
  status: z.enum(executionStatuses),
  outcome: z.enum(executionOutcomes).optional(),
  retriesSpent: countSchema,
  relaunches: countSchema.optional(),
  registeredAt: instantSchema,
  startedAt: instantSchema.optional(),
  takenAt: instantSchema.optional(),
  runStartedAt: instantSchema.optional(),
  carrier: z.enum(briefingCarriers).optional(),
  terminalAt: instantSchema.optional(),
  runTotals: runTotalsSchema.optional(),
  mine: z.boolean().optional(),
  personalRunnerWait: z.enum(personalRunnerWaits).optional(),
  paused: agentPauseSchema.optional(),
  personalRunnerRoom: z
    .strictObject({ freeMib: countSchema, neededMib: countSchema })
    .optional(),
  carriedFrom: z
    .strictObject({
      execution: identitySchema,
      task: countSchema,
      workCycle: ticketNumberSchema,
    })
    .optional(),
});
export type ExecutionSummary = z.infer<typeof executionSummarySchema>;

export const ticketLatestExecutionSchema = executionSummarySchema.pick({
  execution: true,
  task: true,
  identity: true,
  status: true,
  outcome: true,
  carrier: true,
  runStartedAt: true,
  requirement: true,
  worker: true,
  registeredAt: true,
  terminalAt: true,
});
export type TicketLatestExecution = z.infer<typeof ticketLatestExecutionSchema>;

export const projectTicketSchema = ticketResponseSchema.extend({
  latestExecution: ticketLatestExecutionSchema.optional(),
});
export type ProjectTicket = z.infer<typeof projectTicketSchema>;

export const projectResponseSchema = z.object({
  partition: partitionValueSchema,
  sequence: countSchema,
  tickets: page(projectTicketSchema),
  nextAfter: ticketNumberSchema.optional(),
  nextCursor: cursorSchema.optional(),
  matched: countSchema.optional(),
});
export type ProjectResponse = z.infer<typeof projectResponseSchema>;

export const executionsResponseSchema = z.object({
  executions: page(executionSummarySchema),
  nextCursor: cursorSchema.optional(),
});
export type ExecutionsResponse = z.infer<typeof executionsResponseSchema>;

const outputDefinitionSchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  mediaType: z.string().min(1),
  renderer: z.enum(outputRenderers),
});

const resultArtifactSchema = z.object({
  ordinal: countSchema,
  role: z.enum(artifactRoles),
  path: z.string().min(1),
  digest: z.string().min(1),
  bytes: countSchema,
  output: outputDefinitionSchema.optional(),
});

const executionAttemptSchema = z.object({
  attempt: identitySchema,
  number: countSchema,
  generation: countSchema,
  state: z.enum(attemptStates),
  openedAt: instantSchema,
  claimedAt: instantSchema.optional(),
  endedAt: instantSchema.optional(),
  evidence: z.enum(attemptEvidences).optional(),
  run: executionRunSchema.optional(),
  error: z.object({ bytes: countSchema }).optional(),
  refusal: z.string().min(1).max(workerPoolEvidenceCharsMax).optional(),
});

const executionResultApprovalSchema = z.strictObject({
  action: identitySchema,
  principal: z.string().min(1).max(principalCharsMax),
  resolution: z.enum(nativeActionKindResolutions.EvaluationApproval),
  answeredAt: instantSchema,
  feedback: z.string().min(1).max(approvalFeedbackCharsMax).optional(),
});

const executionResultSchema = z
  .object({
    manifest: identitySchema,
    attempt: identitySchema.optional(),
    approval: executionResultApprovalSchema.optional(),
    schemaVersion: countSchema,
    digest: z.string().min(1),
    verdict: z.enum(resultVerdicts),
    recordedAt: instantSchema,
    artifacts: page(resultArtifactSchema),
    report: z.string().min(1).max(resultReportCharsMax).optional(),
  })
  .refine(
    (value) => (value.attempt === undefined) !== (value.approval === undefined),
    "a result is a worker attempt's or an approval's answer, and never both",
  );

export const executionResponseSchema = executionSummarySchema.extend({
  attempts: page(executionAttemptSchema),
  result: executionResultSchema.optional(),
});
export type ExecutionResponse = z.infer<typeof executionResponseSchema>;

export const outputContentResponseSchema = z.object({
  read: z.literal("Content"),
  mediaType: z.string().min(1),
  renderer: z.enum(outputRenderers),
  encoding: z.enum(outputContentEncodings),
  content: z.string(),
});
export type OutputContentResponse = z.infer<typeof outputContentResponseSchema>;

export const projectArtifactUploadedResponseSchema = z.object({
  artifact: z.string().min(1),
  digest: z.string().min(1),
});
export type ProjectArtifactUploadedResponse = z.infer<
  typeof projectArtifactUploadedResponseSchema
>;

export const projectArtifactResponseSchema = z.object({
  content: z.string(),
  mediaType: z.enum(imageMediaTypes),
  encoding: z.literal(projectArtifactEncoding),
});
export type ProjectArtifactResponse = z.infer<
  typeof projectArtifactResponseSchema
>;

export const runTurnsResponseSchema = z.object({
  turns: page(runTurnSchema),
  nextAfter: countSchema.optional(),
});
export type RunTurnsResponse = z.infer<typeof runTurnsResponseSchema>;

export const runContextResponseSchema = z.object({
  readings: z.array(runContextReadingSchema).max(runContextPageReadingsMax),
  nextAfter: countSchema.optional(),
});
export type RunContextResponse = z.infer<typeof runContextResponseSchema>;

const runTranscriptBatchAt = {
  batch: countSchema,
  recordedAt: instantSchema,
  bytes: countSchema,
};

const runTranscriptBatchSchema = z.discriminatedUnion("read", [
  z.object({
    ...runTranscriptBatchAt,
    read: z.literal("Content"),
    content: z.string(),
  }),
  z.object({ ...runTranscriptBatchAt, read: z.literal("Missing") }),
  z.object({ ...runTranscriptBatchAt, read: z.literal("Corrupt") }),
]);

export const runTranscriptResponseSchema = z.object({
  batches: z.array(runTranscriptBatchSchema).max(runTranscriptPageBatchesMax),
  observedAt: instantSchema,
  complete: z.boolean(),
  nextAfter: countSchema.optional(),
});
export type RunTranscriptResponse = z.infer<typeof runTranscriptResponseSchema>;

export const runConfigurationResponseSchema = z.object({
  read: z.literal("Content"),
  digest: digestSchema,
  bytes: countSchema,
  content: z.string(),
});
export type RunConfigurationResponse = z.infer<
  typeof runConfigurationResponseSchema
>;

export const runErrorResponseSchema = z.object({
  read: z.literal("Content"),
  content: z.string(),
});
export type RunErrorResponse = z.infer<typeof runErrorResponseSchema>;

const operationIdentitySchema = {
  operation: identitySchema,
  acceptedAt: z.iso.datetime({ offset: true }),
};

const ticketRefusalValueSchemas = {
  TicketAlreadyExists: ticketNumberSchema,
  DependenciesNotFound: z.strictObject({
    ticket: ticketNumberSchema,
    dependencies: page(ticketNumberSchema).min(1),
  }),
  DependenciesRevoked: z.strictObject({
    ticket: ticketNumberSchema,
    dependencies: page(ticketNumberSchema).min(1),
  }),
  DependencyCycle: z.strictObject({
    ticket: ticketNumberSchema,
    dependencies: page(ticketNumberSchema).min(1),
  }),
  SelfDependency: ticketNumberSchema,
  TicketNotFound: ticketNumberSchema,
  TicketNotPending: ticketNumberSchema,
  TicketIdentityMismatch: ticketNumberSchema,
  TicketRevisionStale: z.strictObject({
    ticket: ticketNumberSchema,
    expected: ticketNumberSchema,
    current: ticketNumberSchema,
  }),
  DependenciesIncomplete: z.strictObject({
    ticket: ticketNumberSchema,
    dependencies: page(ticketNumberSchema).min(1),
  }),
  TicketNotRevocable: ticketNumberSchema,
  TicketNotResumable: ticketNumberSchema,
  TaskNotCurrent: z.strictObject({
    ticket: ticketNumberSchema,
    task: taskIdentitySchema,
  }),
  EvaluationNotCurrent: z.strictObject({
    ticket: ticketNumberSchema,
    workCycle: ticketNumberSchema,
  }),
  FinalizationNotCurrent: z.strictObject({
    ticket: ticketNumberSchema,
    workCycle: ticketNumberSchema,
    generation: ticketNumberSchema,
  }),
} satisfies Record<OperationTicketRefusalCode, z.ZodType>;

const operationRefusedSchema = {
  ...operationIdentitySchema,
  state: z.literal("Refused"),
  refusedHead: countSchema,
  refusedLifecycleGeneration: countSchema,
};

function operationTicketRefusedSchema<Code extends OperationTicketRefusalCode>(
  code: Code,
) {
  return z.strictObject({
    ...operationRefusedSchema,
    code: z.literal(code),
    refusal: z.strictObject({
      type: z.literal(code),
      value: ticketRefusalValueSchemas[code],
    }),
  });
}

const operationRefusedResponseSchema = z.discriminatedUnion("code", [
  operationTicketRefusedSchema("TicketAlreadyExists"),
  operationTicketRefusedSchema("DependenciesNotFound"),
  operationTicketRefusedSchema("DependenciesRevoked"),
  operationTicketRefusedSchema("DependencyCycle"),
  operationTicketRefusedSchema("SelfDependency"),
  operationTicketRefusedSchema("TicketNotFound"),
  operationTicketRefusedSchema("TicketNotPending"),
  operationTicketRefusedSchema("TicketIdentityMismatch"),
  operationTicketRefusedSchema("TicketRevisionStale"),
  operationTicketRefusedSchema("DependenciesIncomplete"),
  operationTicketRefusedSchema("TicketNotRevocable"),
  operationTicketRefusedSchema("TicketNotResumable"),
  operationTicketRefusedSchema("TaskNotCurrent"),
  operationTicketRefusedSchema("EvaluationNotCurrent"),
  operationTicketRefusedSchema("FinalizationNotCurrent"),
  z.strictObject({
    ...operationRefusedSchema,
    code: z.enum(operationBoundaryRefusalCodes),
  }),
]);

export const operationResponseSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...operationIdentitySchema, state: z.literal("Pending") }),
  z.strictObject({
    ...operationIdentitySchema,
    state: z.literal("Succeeded"),
    decidedSequence: countSchema,
  }),
  operationRefusedResponseSchema,
  z.strictObject({ ...operationIdentitySchema, state: z.literal("Answered") }),
  z.strictObject({ ...operationIdentitySchema, state: z.literal("Cancelled") }),
]);
export type OperationResponse = z.infer<typeof operationResponseSchema>;

export const operationAcceptanceSchema = z.strictObject({
  operation: identitySchema,
  state: z.enum(operationStates),
});
export type OperationAcceptance = z.infer<typeof operationAcceptanceSchema>;

export const notificationSchema = z.strictObject({
  ordinal: countSchema,
  kind: z.enum(notificationKinds),
  resource: identitySchema,
  projectSequence: countSchema.optional(),
  authoringVersion: countSchema.optional(),
});

export const notificationsResponseSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("Reset"), cursor: countSchema }),
  z.strictObject({
    result: z.literal("Events"),
    cursor: countSchema,
    events: page(notificationSchema),
  }),
]);
export type NotificationsResponse = z.infer<typeof notificationsResponseSchema>;

export const dispatchViewTokenSchema = z.strictObject({
  tenant: identitySchema,
  project: identitySchema,
  recoveryEpoch: identitySchema,
  schemaVersion: z.literal(dispatchViewSchemaVersion),
  watermark: countSchema,
  digest: digestSchema,
});

const dispatchCandidateSchema = z.strictObject({
  ticket: ticketNumberSchema,
  ticketVersion: countSchema,
  dependencies: page(ticketNumberSchema),
  program: page(programStageSchema),
  configurationRevision: identitySchema,
  configurationVersion: configurationVersionSchema.optional(),
  configurationDigest: digestSchema,
  configurationCanonical: z.string().min(1),
});

export const dispatchViewResponseSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("Reset") }),
  z.strictObject({
    result: z.literal("Page"),
    token: dispatchViewTokenSchema,
    candidates: page(dispatchCandidateSchema),
    nextAfter: ticketNumberSchema.optional(),
    notificationCursor: countSchema,
  }),
]);
export type DispatchViewResponse = z.infer<typeof dispatchViewResponseSchema>;

export const configurationResponseSchema = z.object({
  partition: partitionValueSchema,
  revision: identitySchema,
  parent: identitySchema.optional(),
  canonical: z.string().min(1),
  digest: z.string().min(1),
  version: configurationVersionSchema.optional(),
  workloadPaths: z
    .record(z.string().min(1), configurationReferencePathSchema)
    .optional()
    .describe(
      "The repository file each catalog workload named by path was read from, by the name the catalog holds it under. Absent for an authored revision, and for one imported before imports kept it.",
    ),
});
export type ConfigurationResponse = z.infer<typeof configurationResponseSchema>;

const configurationProvenanceSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("Authored") }),
  z.object({
    source: z.literal("Repository"),
    repository: identitySchema,
    commit: identitySchema,
    path: z.string().min(1),
    name: identitySchema,
  }),
]);

const configurationSummaryBase = {
  revision: identitySchema,
  parent: identitySchema.optional(),
  digest: z.string().min(1),
  createdAt: instantSchema,
  provenance: configurationProvenanceSchema,
  version: configurationVersionSchema.optional(),
};

const configurationSummarySchema = z.discriminatedUnion("readiness", [
  z.object({
    ...configurationSummaryBase,
    readiness: z.literal("Incomplete"),
  }),
  z.object({
    ...configurationSummaryBase,
    readiness: z.literal("Ready"),
    image: z.string().min(1),
    worker: workerSchema.optional(),
    practices: page(z.string().min(1)),
    workInstructionsCount: countSchema.optional(),
    reviewInstructionsCount: countSchema.optional(),
    evaluationStagesCount: countSchema,
    catalog: z
      .object({
        workloads: page(z.string().min(1)),
        plans: page(z.string().min(1)),
        finalizers: page(z.string().min(1)),
        defaults: z.object({
          work: z.string().min(1),
          evaluation: z.string().min(1),
          finalization: z.string().min(1).optional(),
          configuration: configurationFollowingSchema.optional(),
        }),
      })
      .optional(),
  }),
]);
export type ConfigurationSummary = z.infer<typeof configurationSummarySchema>;

export const configurationsResponseSchema = z.object({
  configurations: page(configurationSummarySchema),
  nextCursor: cursorSchema.optional(),
});
export type ConfigurationsResponse = z.infer<
  typeof configurationsResponseSchema
>;

export const repositoryConfigurationIgnoredSchema = z.object({
  paths: z
    .array(z.string().min(1))
    .max(repositoryConfigurationIgnoredAnsweredMax),
  truncated: z.boolean(),
});
export type RepositoryConfigurationIgnoredResponse = z.infer<
  typeof repositoryConfigurationIgnoredSchema
>;

const repositoryConfigurationIgnoredShape = {
  ignored: repositoryConfigurationIgnoredSchema.optional(),
};

export const repositoryConfigurationImportedSchema = z.object({
  imported: z.literal(true),
});

export const repositoryConfigurationsAbsentSchema = z.object({
  ...repositoryConfigurationIgnoredShape,
});

export const repositoryConfigurationRefusalSchema = z.object({
  path: z.string().min(1),
  fault: z.enum(repositoryConfigurationFaults),
  configurationFault: identitySchema.optional(),
  reference: z.string().min(1).optional(),
  chars: z.number().int().positive().optional(),
  charsMax: z.number().int().positive().optional(),
});

export type RepositoryConfigurationRefusalResponse = z.infer<
  typeof repositoryConfigurationRefusalSchema
>;

export const repositoryConfigurationRefusalsSchema = z.object({
  faults: page(repositoryConfigurationRefusalSchema),
});
export type RepositoryConfigurationRefusals = z.infer<
  typeof repositoryConfigurationRefusalsSchema
>;

export const repositoryConfigurationHeadDeclarationSchema = z.object({
  name: identitySchema,
  path: configurationReferencePathSchema,
  revision: identitySchema,
  canonical: z.string().min(1),
  digest: z.string().min(1),
  workloadPaths: z
    .record(z.string().min(1), configurationReferencePathSchema)
    .optional(),
});

export type RepositoryConfigurationHeadDeclaration = z.infer<
  typeof repositoryConfigurationHeadDeclarationSchema
>;

const repositoryConfigurationHeadAt = {
  branch: identitySchema,
  commit: identitySchema,
};

export const repositoryConfigurationHeadResponseSchema = z.object({
  head: z.discriminatedUnion("state", [
    z.object({ state: z.literal("BranchAbsent") }),
    z.object({
      state: z.literal("CommitAbsent"),
      ...repositoryConfigurationHeadAt,
    }),
    z.object({
      state: z.literal("ConfigurationsAbsent"),
      ...repositoryConfigurationHeadAt,
      ...repositoryConfigurationIgnoredShape,
    }),
    z.object({
      state: z.literal("SnapshotRefused"),
      ...repositoryConfigurationHeadAt,
      refused: z.enum(["Credential", "Snapshot"]),
    }),
    z.object({
      state: z.literal("ConfigurationsRefused"),
      ...repositoryConfigurationHeadAt,
      faults: page(repositoryConfigurationRefusalSchema),
    }),
    z.object({
      state: z.literal("Ready"),
      ...repositoryConfigurationHeadAt,
      configurations: z.array(repositoryConfigurationHeadDeclarationSchema),
    }),
  ]),
});
export type RepositoryConfigurationHeadResponse = z.infer<
  typeof repositoryConfigurationHeadResponseSchema
>;

export const draftResponseSchema = z.object({
  partition: partitionValueSchema,
  ticket: ticketNumberSchema,
  authoringVersion: countSchema,
  state: z.enum(draftStates),
  releasedAuthoringVersion: countSchema.optional(),
  configurationRevision: identitySchema,
  configurationVersion: configurationVersionSchema.optional(),
  authoring: authoringResponseSchema,
  brief: briefResponseSchema.optional(),
  overrides: configurationOverridesSchema.optional(),
  selection: configurationSelectionSchema.optional(),
});
export type DraftResponse = z.infer<typeof draftResponseSchema>;

export const draftLandingResponseSchema = briefFinalizationResponseSchema.and(
  z.object({ source: z.enum(draftLandingSources) }),
);

export const draftWrittenResponseSchema = draftResponseSchema.extend({
  landing: draftLandingResponseSchema.optional(),
});
export type DraftWrittenResponse = z.infer<typeof draftWrittenResponseSchema>;

export const draftsResponseSchema = z.object({
  drafts: page(draftResponseSchema),
  nextCursor: cursorSchema.optional(),
  more: z.boolean(),
});
export type DraftsResponse = z.infer<typeof draftsResponseSchema>;

export const draftInitializationResponseSchema = z.object({
  configuration: configurationResponseSchema,
  fence: z.object({
    projectSequence: countSchema,
    configurationDigest: digestSchema,
  }),
  defaults: authoringResponseSchema,
  choices: z.object({
    programStagesMax: countSchema,
    evaluatorsMax: countSchema,
  }),
  dependencyCandidates: page(ticketNumberSchema),
  dependencyCandidatesTruncated: z.boolean(),
  commandedCheckStage: ticketNumberSchema.optional(),
  commandedCheckStageNote: z.string().min(1).optional(),
});
export type DraftInitializationResponse = z.infer<
  typeof draftInitializationResponseSchema
>;

const sessionTurnMeasureShape = {
  model: z.string().min(1).max(sessionTurnModelCharsMax).optional(),
  tokens: countSchema.optional(),
  costMicros: countSchema.optional(),
  durationMs: countSchema.optional(),
  tools: z
    .array(z.string().min(1).max(sessionTurnToolNameCharsMax))
    .max(sessionTurnToolsMax)
    .optional(),
  batchFirst: countSchema.optional(),
  batchLast: countSchema.optional(),
};

export const sessionStoreStreamResponseSchema = z.object({
  stream: z.string().min(1).max(sessionStoreStreamCharsMax),
  batches: countSchema,
});
export type SessionStoreStreamResponse = z.infer<
  typeof sessionStoreStreamResponseSchema
>;

export const sessionTranscriptEntryResponseSchema = z.object({
  uuid: identitySchema.optional(),
  type: identitySchema,
  timestamp: instantSchema.optional(),
  message: z.unknown(),
});

export const sessionTranscriptCompactionResponseSchema = z.object({
  boundary: identitySchema,
  at: instantSchema.optional(),
  trigger: z.enum(runCompactionTriggers).optional(),
  tokensBefore: countSchema.optional(),
  tokensAfter: countSchema.optional(),
});

export const sessionTranscriptResponseSchema = z.object({
  stream: z.string().min(1).max(sessionStoreStreamCharsMax),
  entries: z
    .array(sessionTranscriptEntryResponseSchema)
    .max(sessionTranscriptEntriesMax),
  held: z.array(identitySchema).max(sessionTranscriptEntriesMax).optional(),
  cut: countSchema.optional(),
  compaction: z
    .object({ boundary: identitySchema, at: instantSchema.optional() })
    .optional(),
  compactions: z
    .array(sessionTranscriptCompactionResponseSchema)
    .min(1)
    .max(sessionTranscriptEntriesMax)
    .optional(),
  elided: countSchema,
  truncated: z.boolean(),
  nextAfter: countSchema.optional(),
});
export type SessionTranscriptResponse = z.infer<
  typeof sessionTranscriptResponseSchema
>;

export const sessionContextTurnResponseSchema = z.object({
  turn: identitySchema,
  ordinal: countSchema,
  readings: z
    .array(sessionContextReadingSchema)
    .min(1)
    .max(sessionTurnContextReadingsMax),
});

export const sessionContextResponseSchema = z.object({
  turns: z
    .array(sessionContextTurnResponseSchema)
    .max(sessionContextPageTurnsMax),
  systemPrompt: z.string().min(1).max(agentSessionPromptCharsMax).optional(),
  nextAfter: countSchema.optional(),
});
export type SessionContextResponse = z.infer<
  typeof sessionContextResponseSchema
>;

export const inboxEntryResponseSchema = z.object({
  ticket: projectTicketSchema,
  actions: page(projectNativeActionResponseSchema),
});
export type InboxEntryResponse = z.infer<typeof inboxEntryResponseSchema>;

export const inboxResponseSchema = z.object({
  entries: page(inboxEntryResponseSchema),
  count: countSchema,
  more: z.boolean(),
  nextCursor: cursorSchema.optional(),
});
export type InboxResponse = z.infer<typeof inboxResponseSchema>;

export const threadEntryResponseSchema = z.object({
  session: identitySchema,
  owner: identitySchema.optional(),
  state: z.enum(threadStandings),
  mine: z.boolean(),
  turns: countSchema,
  agentReference: identitySchema.optional(),
  title: z.string().max(threadTitleCharsMax).optional(),
  openedAt: instantSchema,
  lastActivityAt: instantSchema,
  hidden: z.boolean(),
});
export type ThreadEntryResponse = z.infer<typeof threadEntryResponseSchema>;

export const threadsResponseSchema = z.object({
  threads: z.array(threadEntryResponseSchema).max(threadsAnsweredMax),
});
export type ThreadsResponse = z.infer<typeof threadsResponseSchema>;

export const chatThreadEntryResponseSchema = threadEntryResponseSchema.extend({
  scope: z.enum(sessionScopes),
  project: identitySchema.optional(),
});
export type ChatThreadEntryResponse = z.infer<
  typeof chatThreadEntryResponseSchema
>;

export const chatThreadsResponseSchema = z.object({
  threads: z.array(chatThreadEntryResponseSchema).max(threadsAnsweredMax),
});
export type ChatThreadsResponse = z.infer<typeof chatThreadsResponseSchema>;

export const threadTurnResponseSchema = z.object({
  turn: identitySchema,
  ordinal: countSchema,
  inputKind: z.enum(sessionTurnInputKinds),
  state: z.enum(sessionTurnStates),
  input: z.string().max(threadTurnRecordedCharsMax),
  result: z.string().max(sessionTurnResultCharsMax).optional(),
  failure: z.enum(sessionTurnFailures).optional(),
  ...sessionTurnMeasureShape,
});
export type ThreadTurnResponse = z.infer<typeof threadTurnResponseSchema>;

export const threadResponseSchema = z.object({
  session: identitySchema,
  owner: identitySchema.optional(),
  state: z.enum(threadStandings),
  mine: z.boolean(),
  agentReference: identitySchema.optional(),
  title: z.string().max(threadTitleCharsMax).optional(),
  openedAt: instantSchema,
  lastActivityAt: instantSchema,
  hidden: z.boolean(),
  turns: z.array(threadTurnResponseSchema).max(threadTurnsAnsweredMax),
  nextBefore: countSchema.optional(),
  streams: z
    .array(sessionStoreStreamResponseSchema)
    .max(sessionStoreStreamsAnswered),
  jobsStanding: z.literal(true).optional(),
  chatHostCapabilities: z.array(z.enum(sessionCapabilities)).optional(),
});
export type ThreadResponse = z.infer<typeof threadResponseSchema>;

export const threadTranscriptResponseSchema = sessionTranscriptResponseSchema;
export type ThreadTranscriptResponse = SessionTranscriptResponse;

export const threadRenameResponseSchema = threadEntryResponseSchema;
export type ThreadRenameResponse = ThreadEntryResponse;
export const threadHideResponseSchema = threadEntryResponseSchema;
export type ThreadHideResponse = ThreadEntryResponse;

export const threadMessageAcceptedSchema = z.object({
  turn: identitySchema,
  ordinal: countSchema,
});
export type ThreadMessageAccepted = z.infer<typeof threadMessageAcceptedSchema>;

export const threadTurnStopResponseSchema = z.object({
  stopped: z.enum(threadTurnStops),
});
export type ThreadTurnStopResponse = z.infer<
  typeof threadTurnStopResponseSchema
>;

export const forgeAppResponseSchema = z.object({
  app: z.enum(forgeApps),
  id: identitySchema,
  slug: identitySchema,
  installUrl: z.string().min(1),
});
export type ForgeAppResponse = z.infer<typeof forgeAppResponseSchema>;

export const forgeAuthorizationClientSchema = z.object({
  clientId: identitySchema,
  authorizeUrl: z.string().min(1),
});
export type ForgeAuthorizationClientResponse = z.infer<
  typeof forgeAuthorizationClientSchema
>;

export const forgeAppsResponseSchema = z.object({
  apps: z.array(forgeAppResponseSchema).max(forgeApps.length),
  authorization: forgeAuthorizationClientSchema.optional(),
});
export type ForgeAppsResponse = z.infer<typeof forgeAppsResponseSchema>;

export const forgeInstallationResponseSchema = z.object({
  forge: identitySchema,
  app: z.enum(forgeApps),
  account: identitySchema,
  accountKind: z.enum(forgeAccountKinds),
  installationId: identitySchema,
  claimedAt: instantSchema,
});
export type ForgeInstallationResponse = z.infer<
  typeof forgeInstallationResponseSchema
>;

export const forgeInstallationsResponseSchema = z.object({
  installations: z
    .array(forgeInstallationResponseSchema)
    .max(forgeInstallationsAnsweredMax),
  truncated: z.boolean(),
});
export type ForgeInstallationsResponse = z.infer<
  typeof forgeInstallationsResponseSchema
>;

export const forgeAuthorizedAccountResponseSchema = z.object({
  account: identitySchema,
  accountKind: z.enum(forgeAccountKinds),
  proof: z.enum(forgeAccountProofs),
  apps: z
    .array(z.object({ app: z.enum(forgeApps), claim: z.enum(forgeAppClaims) }))
    .max(forgeApps.length),
});
export type ForgeAuthorizedAccountResponse = z.infer<
  typeof forgeAuthorizedAccountResponseSchema
>;

export const forgeAuthorizationResponseSchema = z.object({
  accounts: z
    .array(forgeAuthorizedAccountResponseSchema)
    .max(forgeAuthorizationAccountsAnsweredMax),
  truncated: z.boolean(),
});
export type ForgeAuthorizationResponse = z.infer<
  typeof forgeAuthorizationResponseSchema
>;

const forgeNumberSchema = identitySchema.regex(/^[1-9][0-9]*$/u);

export const forgeRepositoryResponseSchema = z.object({
  id: forgeNumberSchema,
  name: identitySchema,
  fullName: z.string().min(1),
  url: z.string().min(1),
  defaultBranch: z.string().min(1),
  private: z.boolean(),
});
export type ForgeRepositoryResponse = z.infer<
  typeof forgeRepositoryResponseSchema
>;

export const forgeRepositoriesResponseSchema = z.object({
  repositories: z
    .array(forgeRepositoryResponseSchema)
    .max(forgeRepositoriesAnsweredMax),
  truncated: z.boolean(),
  selection: z.enum(forgeRepositorySelections),
  accountId: forgeNumberSchema.optional(),
});
export type ForgeRepositoriesResponse = z.infer<
  typeof forgeRepositoriesResponseSchema
>;

export const forgeInstallationPermissionsResponseSchema = z.object({
  permissions: z.enum(forgeInstallationPermissions),
  settingsUrl: z.string().min(1),
});
export type ForgeInstallationPermissionsResponse = z.infer<
  typeof forgeInstallationPermissionsResponseSchema
>;

export const bootstrapConfigurationName = "bootstrap";

export const bootstrapConfigurationRevisionPrefix = `${bootstrapConfigurationName}:`;

const projectRepositoryImportedSchema = z.object({
  result: z.literal("Imported"),
  count: countSchema,
});
const projectRepositoryBootstrappedSchema = z.object({
  result: z.literal("Bootstrapped"),
  revision: identitySchema,
});
export const projectRepositoryConfigurationsHeldSchema = z.discriminatedUnion(
  "result",
  [projectRepositoryImportedSchema, projectRepositoryBootstrappedSchema],
);
export type ProjectRepositoryConfigurationsHeldResponse = z.infer<
  typeof projectRepositoryConfigurationsHeldSchema
>;

export const projectRepositoryConfigurationsSchema = z.discriminatedUnion(
  "result",
  [
    projectRepositoryImportedSchema,
    projectRepositoryBootstrappedSchema.extend(
      repositoryConfigurationIgnoredShape,
    ),
    z.object({
      result: z.literal("Deferred"),
      reason: z.enum(projectRepositoryConfigurationDeferrals),
    }),
  ],
);
export type ProjectRepositoryConfigurationsResponse = z.infer<
  typeof projectRepositoryConfigurationsSchema
>;

export const projectRepositoryWorkerReachSchema = z.discriminatedUnion(
  "reach",
  [
    z.object({
      reach: z.literal("Unselected"),
      installationId: identitySchema,
      settingsUrl: z.string().min(1),
    }),
    z.object({ reach: z.literal("Unclaimed"), account: identitySchema }),
    z.object({ reach: z.literal("Unknown") }),
  ],
);
export type ProjectRepositoryWorkerReachResponse = z.infer<
  typeof projectRepositoryWorkerReachSchema
>;

export const projectRepositoryBoundSchema = z.object({
  repository: z.string().min(1),
  landing: repositoryLandingSchema,
  finalization: repositoryFinalizationSchema,
  configurations: projectRepositoryConfigurationsSchema,
  workerReach: projectRepositoryWorkerReachSchema.optional(),
});
export type ProjectRepositoryBoundResponse = z.infer<
  typeof projectRepositoryBoundSchema
>;

export const projectRepositoryAlreadyBoundSchema = z.object({
  repository: z.string().min(1),
});
export type ProjectRepositoryAlreadyBoundResponse = z.infer<
  typeof projectRepositoryAlreadyBoundSchema
>;

export const projectRepositoryResponseSchema = z.object({
  repository: z.string().min(1),
  boundAt: instantSchema,
  landing: repositoryLandingSchema,
  finalization: repositoryFinalizationSchema,
  pipelinesWritable: z.boolean(),
  pipelinesRunnable: z.boolean(),
  retiredAt: instantSchema.optional(),
});
export type ProjectRepositoryResponse = z.infer<
  typeof projectRepositoryResponseSchema
>;

export const repositoryConfigurationImportAttemptSchema = z.object({
  attemptedAt: instantSchema,
  commit: actionReportDocumentSchema.shape.commit.optional(),
  outcome: z.discriminatedUnion("result", [
    z.object({
      result: z.literal("SnapshotAbsent"),
      absent: z.enum(repositoryConfigurationImportAbsences),
    }),
    z.object({
      result: z.literal("DeclarationsRefused"),
      refusals: z
        .array(repositoryConfigurationRefusalSchema)
        .min(1)
        .max(repositoryConfigurationImportRefusalsKeptMax)
        .optional(),
      refusalCount: z.number().int().positive().optional(),
    }),
    z.object({
      result: z
        .enum(repositoryConfigurationImportResults)
        .exclude(["SnapshotAbsent", "DeclarationsRefused"]),
    }),
  ]),
});
export type RepositoryConfigurationImportAttemptResponse = z.infer<
  typeof repositoryConfigurationImportAttemptSchema
>;

export const projectRepositoryListedSchema =
  projectRepositoryResponseSchema.extend({
    configured: z.boolean(),
    configurationsHeld: projectRepositoryConfigurationsHeldSchema.optional(),
    lastImport: repositoryConfigurationImportAttemptSchema.optional(),
    workerReach: projectRepositoryWorkerReachSchema.optional(),
  });
export type ProjectRepositoryListedResponse = z.infer<
  typeof projectRepositoryListedSchema
>;

export const projectRepositoryConfiguredSchema = z.object({
  repository: z.string().min(1),
  configurations: projectRepositoryConfigurationsSchema,
});
export type ProjectRepositoryConfiguredResponse = z.infer<
  typeof projectRepositoryConfiguredSchema
>;

export const projectRepositoryLandingWrittenSchema = z.object({
  repository: projectRepositoryResponseSchema,
});
export type ProjectRepositoryLandingWrittenResponse = z.infer<
  typeof projectRepositoryLandingWrittenSchema
>;

export const projectRepositoryLandingConflictSchema = z.object({
  repository: projectRepositoryResponseSchema,
});
export type ProjectRepositoryLandingConflictResponse = z.infer<
  typeof projectRepositoryLandingConflictSchema
>;

export const projectRepositoryRetiredSchema = z.object({
  repository: projectRepositoryResponseSchema,
});
export type ProjectRepositoryRetiredResponse = z.infer<
  typeof projectRepositoryRetiredSchema
>;

export const projectRepositoriesResponseSchema = z.object({
  repositories: z
    .array(projectRepositoryListedSchema)
    .max(projectRepositoriesAnsweredMax),
});
export type ProjectRepositoriesResponse = z.infer<
  typeof projectRepositoriesResponseSchema
>;

const placementRouteResolvedSchema = z.object({
  route: z.enum(placementRoutes),
  source: z.enum(placementRouteSources),
});

export const executionPlacementResponseSchema = z.object({
  work: placementRouteResolvedSchema,
  evaluation: placementRouteResolvedSchema,
  choices: z.array(z.enum(placementRoutes)).max(placementRoutes.length),
});
export type ExecutionPlacementResponse = z.infer<
  typeof executionPlacementResponseSchema
>;

export const sessionPlacementResponseSchema = z.object({
  thread: placementRouteResolvedSchema,
  lead: placementRouteResolvedSchema,
  leadOffering: z.enum(leadOfferings),
  leadOfferings: z.array(z.enum(leadOfferings)).max(leadOfferings.length),
  choices: z.array(z.enum(placementRoutes)).max(placementRoutes.length),
  runners: z.object({
    mine: z.enum(sessionRunnerStandings),
    inquiry: z.enum(sessionRunnerStandings).optional(),
    project: z.enum(sessionRunnerStandings),
  }),
});
export type SessionPlacementResponse = z.infer<
  typeof sessionPlacementResponseSchema
>;

export const projectDeletionHoldings = [
  "ReleasedTicket",
  "Execution",
  "Session",
  "ActionObservation",
] as const;

export const tenantDeletionHoldings = [
  "Project",
  "PersonalRunner",
  "ChatHost",
  "Session",
] as const;

export const deletionHeldCode = "DeletionHeld";

export const projectDeletionResponseSchema = z.strictObject({
  held: z.array(z.enum(projectDeletionHoldings)),
});
export type ProjectDeletionResponse = z.infer<
  typeof projectDeletionResponseSchema
>;

export const tenantDeletionResponseSchema = z.strictObject({
  held: z.array(z.enum(tenantDeletionHoldings)),
});
export type TenantDeletionResponse = z.infer<
  typeof tenantDeletionResponseSchema
>;

export const threadLimitResponseSchema = z.strictObject({
  threadsMax: z.number().int().min(1),
  administers: z.boolean(),
});
export type ThreadLimitResponse = z.infer<typeof threadLimitResponseSchema>;

export const hostedRunsResponseSchema = z.strictObject({
  granted: z.boolean(),
});
export type HostedRunsResponse = z.infer<typeof hostedRunsResponseSchema>;

export const epicProgressSchema = z.strictObject({
  byPhase: z.strictObject(
    Object.fromEntries(phaseRoster.map((phase) => [phase, countSchema])) as {
      readonly [Phase in (typeof phaseRoster)[number]]: typeof countSchema;
    },
  ),
  drafts: countSchema,
  done: countSchema,
  total: countSchema,
});

export const epicStatusRoster = [
  "empty",
  "done",
  "attention",
  "not_started",
  "in_progress",
] as const;

export const epicSummaryResponseSchema = z.strictObject({
  number: ticketNumberSchema,
  revision: ticketNumberSchema,
  title: z.string(),
  summary: z.string().optional(),
  visibility: epicVisibilitySchema,
  progress: epicProgressSchema,
  status: z.enum(epicStatusRoster),
  waitingOnOutside: page(ticketNumberSchema),
});
export type EpicSummaryResponse = z.infer<typeof epicSummaryResponseSchema>;

export const epicListResponseSchema = z.strictObject({
  epics: page(epicSummaryResponseSchema),
  nextAfter: ticketNumberSchema.optional(),
});
export type EpicListResponse = z.infer<typeof epicListResponseSchema>;

export const epicViewResponseSchema = epicSummaryResponseSchema.extend({
  description: z.string(),
  tickets: z.array(ticketNumberSchema).max(epicTicketsMax),
});
export type EpicViewResponse = z.infer<typeof epicViewResponseSchema>;

export const epicHistoryResponseSchema = z.strictObject({
  revisions: page(
    z.strictObject({
      revision: ticketNumberSchema,
      changedAt: instantSchema,
      actor: z.strictObject({ kind: identitySchema, subject: identitySchema }),
      title: z.string(),
      visibility: epicVisibilitySchema,
      changes: z.discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("Created") }),
        z.strictObject({
          kind: z.literal("Revised"),
          fields: z
            .array(z.enum(epicRevisionFields))
            .max(epicRevisionFields.length),
          added: z.array(ticketNumberSchema).max(epicTicketsMax),
          removed: z.array(ticketNumberSchema).max(epicTicketsMax),
        }),
      ]),
    }),
  ),
  nextAfter: ticketNumberSchema.optional(),
});
export type EpicHistoryResponse = z.infer<typeof epicHistoryResponseSchema>;

export const epicGraphResponseSchema = z.strictObject({
  nodes: z
    .array(
      z.strictObject({
        ticket: ticketNumberSchema,
        title: z.string().optional(),
        phase: z.enum(phaseRoster).optional(),
        member: z.boolean(),
      }),
    )
    .max(epicTicketsMax * (1 + nativeHttpDraftDependenciesMax)),
  edges: z
    .array(z.strictObject({ from: ticketNumberSchema, to: ticketNumberSchema }))
    .max(epicTicketsMax * nativeHttpDraftDependenciesMax),
});
export type EpicGraphResponse = z.infer<typeof epicGraphResponseSchema>;

export const epicWriteResponseSchema = z.strictObject({
  epic: ticketNumberSchema,
  revision: ticketNumberSchema,
});
export type EpicWriteResponse = z.infer<typeof epicWriteResponseSchema>;

export const ticketTakeResponseSchema = z.strictObject({
  outcome: z.enum(ticketTakeOutcomes),
  owner: identitySchema.optional(),
});
export type TicketTakeResponse = z.infer<typeof ticketTakeResponseSchema>;

export const epicRefusalResponseSchema = z.strictObject({
  error: z.strictObject({ code: identitySchema, message: z.string() }),
  current: ticketNumberSchema.optional(),
  tickets: page(ticketNumberSchema).optional(),
});
export type EpicRefusalResponse = z.infer<typeof epicRefusalResponseSchema>;

export const projectAbilitiesResponseSchema = z.strictObject({
  principal: identitySchema,
  mutate: z.boolean(),
  dispatch: z.boolean(),
  manageSelector: z.boolean(),
  overrideTicketConfig: z.boolean(),
  skipPlannedEvaluations: z.boolean(),
  mergeProposals: z.boolean(),
  makeAccessTokens: z.boolean(),
  administer: z.boolean(),
  writeEpic: z.boolean(),
});
export type ProjectAbilitiesResponse = z.infer<
  typeof projectAbilitiesResponseSchema
>;

export const chatAbilitiesResponseSchema = z.strictObject({
  principal: identitySchema,
  openUnscopedChat: z.boolean(),
  executeHosted: z.boolean(),
  registerPersonalRunner: z.boolean(),
  administerTenant: z.boolean(),
});
export type ChatAbilitiesResponse = z.infer<typeof chatAbilitiesResponseSchema>;

export const chatProjectResponseSchema = z.object({
  project: identitySchema,
  lifecycle: z.enum(projectLifecycles),
  role: z.enum(accessProjectRoles),
});
export type ChatProjectResponse = z.infer<typeof chatProjectResponseSchema>;

export const chatProjectsResponseSchema = z.object({
  projects: page(chatProjectResponseSchema),
  nextAfter: identitySchema.optional(),
});
export type ChatProjectsResponse = z.infer<typeof chatProjectsResponseSchema>;

export const workerPoolTokenResponseSchema = z.object({
  token: z.string().min(1),
  expiresAtMs: z.number().int().nonnegative().safe(),
});
export type WorkerPoolTokenResponse = z.infer<
  typeof workerPoolTokenResponseSchema
>;

function workerPoolEndpointAllowed(text: string): boolean {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "") return false;
  if (url.protocol === "https:") return true;
  const loopback =
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/u.test(url.hostname);
  return url.protocol === "http:" && loopback;
}

export const workerPoolEndpointSchema = z
  .string()
  .refine(workerPoolEndpointAllowed, {
    error:
      "is not an https URL, or an http URL on the loopback, carrying no credentials",
  });

export const workerPoolRegistryHostSchema = z
  .string()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::[0-9]{1,5})?$/u,
  );

export const workerPoolCredentialsSchema = z.strictObject({
  tenant: identitySchema,
  project: identitySchema,
  pool: identitySchema,
  capabilities: workerPoolCapabilitiesSchema,
  tokenUrl: workerPoolEndpointSchema,
  audience: z.string().min(1),
  planeUrl: workerPoolEndpointSchema,
  registryHost: workerPoolRegistryHostSchema.optional(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});
export type WorkerPoolCredentialsResponse = z.infer<
  typeof workerPoolCredentialsSchema
>;

export const runnerListedSchema = workerRunnerSchema.extend({
  pinned: workerRunnerVersionSchema.optional(),
});
export type RunnerListedResponse = z.infer<typeof runnerListedSchema>;

export const personalRunnerCredentialsSchema = z.strictObject({
  kind: z.literal("Personal"),
  tenant: identitySchema,
  owner: identitySchema,
  capabilities: workerPoolCapabilitiesSchema,
  tokenUrl: workerPoolEndpointSchema,
  audience: z.string().min(1),
  planeUrl: workerPoolEndpointSchema,
  registryHost: workerPoolRegistryHostSchema.optional(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});
export type PersonalRunnerCredentialsResponse = z.infer<
  typeof personalRunnerCredentialsSchema
>;

const personalRunnerHeldSchema = z.strictObject({
  project: identitySchema,
  ticket: ticketNumberSchema,
  identity: taskIdentitySchema,
});

const personalRunnerListedSchema = z.strictObject({
  id: identitySchema,
  capabilities: z.array(z.string().min(1)),
  registeredAt: instantSchema,
  polledAt: instantSchema.optional(),
  live: z.boolean(),
  executionsLive: z.boolean(),
  runner: runnerListedSchema.optional(),
  held: z.array(personalRunnerHeldSchema).max(personalRunnerHeldAnsweredMax),
  heldTruncated: z.boolean(),
});

export const personalRunnerResponseSchema = z.strictObject({
  runners: z.array(personalRunnerListedSchema).min(1).max(personalRunnersMax),
  projects: z
    .array(
      z.strictObject({
        project: identitySchema,
        priority: z.enum(personalRunnerPriorities),
        waiting: countSchema.max(personalRunnerWaitingCountedMax),
        waitingTruncated: z.boolean(),
      }),
    )
    .max(personalRunnerProjectsMax),
  pauses: z
    .array(
      z.strictObject({
        agent: z.enum(accountAgents),
        pause: agentPauseSchema,
      }),
    )
    .max(accountAgents.length)
    .optional(),
});
export type PersonalRunnerResponse = z.infer<
  typeof personalRunnerResponseSchema
>;

const agentAccountReadingSchema = z.strictObject({
  window: z.enum(runUsageWindows),
  utilization: z.number().nonnegative(),
  resetsAt: instantSchema,
  observedAt: instantSchema,
});

const agentAccountCredentialSchema = z.strictObject({
  name: workerRunCredentialSchema,
  readings: z.array(agentAccountReadingSchema).max(runUsageWindows.length),
  pause: agentPauseSchema.optional(),
});

const agentAccountPauseSchema = agentPauseSchema.extend({
  credentials: z
    .array(workerRunCredentialSchema)
    .min(1)
    .max(agentAccountCredentialsMax)
    .optional(),
});

const agentAccountSchema = z.strictObject({
  agent: z.enum(accountAgents),
  settings: agentAccountSettingsSchema,
  readings: z.array(agentAccountReadingSchema).max(runUsageWindows.length),
  limit: z
    .strictObject({
      window: z.enum(runUsageWindows).optional(),
      resetsAt: instantSchema.optional(),
      observedAt: instantSchema,
    })
    .optional(),
  pause: agentAccountPauseSchema.optional(),
  credentials: z
    .array(agentAccountCredentialSchema)
    .max(agentAccountCredentialsMax)
    .optional(),
});
export type AgentAccount = z.infer<typeof agentAccountSchema>;
export type AgentAccountCredential = z.infer<
  typeof agentAccountCredentialSchema
>;

export const agentAccountsResponseSchema = z.strictObject({
  accounts: z.array(agentAccountSchema).length(accountAgents.length),
});
export type AgentAccountsResponse = z.infer<typeof agentAccountsResponseSchema>;

export const ownedThemeSchema = z.strictObject({
  theme: themeNumberSchema,
  document: themeDocumentSchema,
});
export type OwnedThemeResponse = z.infer<typeof ownedThemeSchema>;

export const ownedThemesResponseSchema = z.strictObject({
  themes: z.array(ownedThemeSchema).max(themesOwnedMax),
});
export type OwnedThemesResponse = z.infer<typeof ownedThemesResponseSchema>;

export const themeChoiceResponseSchema = z.strictObject({
  choice: themeChoiceSchema.optional(),
});
export type ThemeChoiceResponse = z.infer<typeof themeChoiceResponseSchema>;

export const projectThemeResponseSchema = z.strictObject({
  document: themeDocumentSchema.optional(),
  administers: z.boolean(),
});
export type ProjectThemeResponse = z.infer<typeof projectThemeResponseSchema>;

export const projectAppearanceResponseSchema = z.strictObject({
  theme: themeDocumentSchema,
  layer: z.enum(themeLayers),
  layers: z.strictObject({
    override: themeChoiceSchema.optional(),
    projectDefault: themeDocumentSchema.optional(),
    global: themeChoiceSchema.optional(),
  }),
});
export type ProjectAppearanceResponse = z.infer<
  typeof projectAppearanceResponseSchema
>;

export const projectImagesResponseSchema = z.strictObject({
  icon: identitySchema.optional(),
  banner: identitySchema.optional(),
  administers: z.boolean(),
});
export type ProjectImagesResponse = z.infer<typeof projectImagesResponseSchema>;

export const agentAccountCredentialInUseCode = "CredentialInUse";

export const agentAccountCredentialsOffFullCode = "OffFull";

export const chatHostCredentialsSchema = z.strictObject({
  kind: z.literal("ChatHost"),
  tenant: identitySchema,
  owner: identitySchema,
  tokenUrl: workerPoolEndpointSchema,
  audience: z.string().min(1),
  planeUrl: workerPoolEndpointSchema,
  registryHost: workerPoolRegistryHostSchema.optional(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});
export type ChatHostCredentialsResponse = z.infer<
  typeof chatHostCredentialsSchema
>;

export const chatHostResponseSchema = z.strictObject({
  id: identitySchema,
  registeredAt: instantSchema,
  polledAt: instantSchema.optional(),
  live: z.boolean(),
  runner: runnerListedSchema.optional(),
  sessionCapabilities: z.array(z.enum(sessionCapabilities)).optional(),
});
export type ChatHostResponse = z.infer<typeof chatHostResponseSchema>;

export const personalRunnerPermitResponseSchema = z.strictObject({
  granted: z.boolean(),
});
export type PersonalRunnerPermitResponse = z.infer<
  typeof personalRunnerPermitResponseSchema
>;

const landingCommitSchema = actionReportDocumentSchema.shape.commit;

const ticketLandingRecheckSchema = z.strictObject({
  reason: z.enum(finalizationRecheckReasons),
  baseRef: z.string().min(1).optional(),
});

const ticketLandingFailedChecksSchema = z.strictObject({
  names: z
    .array(z.string().min(1).max(queueFailedCheckCharsMax))
    .min(1)
    .max(queueFailedChecksMax)
    .readonly(),
  truncated: z.boolean(),
});

const ticketLandingAttemptSchema = z.strictObject({
  outcome: z.enum(finalizationAttemptOutcomes),
  failureKind: z.enum(finalizationFailureKinds).optional(),
  recheck: ticketLandingRecheckSchema.optional(),
  failedChecks: ticketLandingFailedChecksSchema.optional(),
  targetRef: z.string().min(1),
  targetCommit: landingCommitSchema,
  candidateCommit: landingCommitSchema.optional(),
  preparedAt: instantSchema,
});

const ticketLandingConflictSchema = z.strictObject({
  paths: z.array(z.string().min(1)).readonly(),
  truncated: z.boolean(),
});

function ticketLandingForgeTextSchema(charsMax: number) {
  return z.string().refine((value) => isBoundedText(value, charsMax));
}

const ticketLandingMergeAnswerSchema = z.strictObject({
  askedAt: instantSchema,
  answeredAt: instantSchema.optional(),
  outcome: z.enum(changeProposalMergeOutcomes).optional(),
  status: countSchema.optional(),
  failure: ticketLandingForgeTextSchema(
    proposalForgeFailureCharsMax,
  ).optional(),
  message: ticketLandingForgeTextSchema(
    proposalForgeMessageCharsMax,
  ).optional(),
  messageCut: z.literal(true).optional(),
});

const ticketLandingProposalSchema = z.strictObject({
  url: actionReportDocumentSchema.shape.link,
  headRef: z.string().min(1),
  headCommit: landingCommitSchema,
  baseRef: z.string().min(1),
  creation: z.enum(changeProposalCreations).optional(),
  status: z.enum(changeProposalStatuses).optional(),
  merge: z.enum(changeProposalMerges).optional(),
  mergeReason: z.enum(changeProposalMergeReasons).optional(),
  mergeability: z.enum(changeProposalMergeabilities).optional(),
  mergeState: z.string().min(1).max(proposalMergeStateCharsMax).optional(),
  mergeCommit: landingCommitSchema.optional(),
  mergedHead: landingCommitSchema.optional(),
  mergesAsked: countSchema.optional(),
  mergeAnswer: ticketLandingMergeAnswerSchema.optional(),
});

const ticketLandingFields = {
  cycle: ticketNumberSchema,
  generation: ticketNumberSchema,
  attempts: countSchema,
  attempt: ticketLandingAttemptSchema.optional(),
  conflict: ticketLandingConflictSchema.optional(),
  proposal: ticketLandingProposalSchema.optional(),
};

const ticketLandingHoldSchema = z.strictObject({
  kind: z.enum(finalizationUnavailableKinds),
  passes: ticketNumberSchema,
  since: instantSchema,
  removal: z
    .strictObject({
      reason: z.string().min(1).max(proposalQueueWordCharsMax),
      actor: z.string().min(1).max(proposalQueueWordCharsMax).optional(),
    })
    .optional(),
  refused: ticketLandingConflictSchema.optional(),
  failedChecks: ticketLandingFailedChecksSchema.optional(),
});

export const ticketLandingSchema = z.discriminatedUnion("state", [
  z.strictObject({
    ...ticketLandingFields,
    state: z.literal("Held"),
    hold: ticketLandingHoldSchema,
  }),
  z.strictObject({
    ...ticketLandingFields,
    state: z.literal("Unavailable"),
    hold: ticketLandingHoldSchema.optional(),
  }),
  z.strictObject({
    ...ticketLandingFields,
    state: z.literal("AwaitingMerge"),
    wait: z.strictObject({
      reason: z.enum(changeProposalMergeWaits),
      checkedAt: instantSchema,
    }),
  }),
  z.strictObject({
    ...ticketLandingFields,
    state: z.literal("Landed"),
    landedCommit: landingCommitSchema,
  }),
  z.strictObject({
    ...ticketLandingFields,
    state: z
      .enum(ticketLandingStates)
      .exclude(["Held", "Unavailable", "AwaitingMerge", "Landed"]),
  }),
]);
export type TicketLandingResponse = z.infer<typeof ticketLandingSchema>;

export const ticketLandingStackSchema = z.discriminatedUnion("prepared", [
  z.strictObject({
    cycle: ticketNumberSchema,
    restacked: z.literal(true).optional(),
    prepared: z.literal("Stacked"),
    beneath: z
      .array(
        z.strictObject({
          ticket: ticketNumberSchema,
          commit: landingCommitSchema,
        }),
      )
      .min(1)
      .max(ticketLandingStackDepthMax),
    reference: z.string().min(1),
    tip: landingCommitSchema,
  }),
  z.strictObject({
    cycle: ticketNumberSchema,
    restacked: z.literal(true).optional(),
    prepared: z.literal("Unstacked"),
    reason: z.enum(evaluationUnstackedReasons),
  }),
]);
export type TicketLandingStackResponse = z.infer<
  typeof ticketLandingStackSchema
>;

export const ticketLandingsResponseSchema = z.strictObject({
  landings: z.array(ticketLandingSchema).max(ticketLandingsAnsweredMax),
  truncated: z.boolean(),
  stacks: z
    .strictObject({
      cycles: z
        .array(ticketLandingStackSchema)
        .min(1)
        .max(ticketLandingStacksAnsweredMax),
      truncated: z.boolean(),
    })
    .optional(),
});
export type TicketLandingsResponse = z.infer<
  typeof ticketLandingsResponseSchema
>;

export const ticketProposalMergeResponseSchema = z.strictObject({
  outcome: z.literal("Merged"),
  mergeCommit: landingCommitSchema.optional(),
  url: actionReportDocumentSchema.shape.link,
});
export type TicketProposalMergeResponse = z.infer<
  typeof ticketProposalMergeResponseSchema
>;

export const ticketProposalMergeRefusedResponseSchema = z.strictObject({
  error: z.strictObject({ code: identitySchema, message: z.string() }),
  refused: z.enum(proposalMergeRefusals),
  url: actionReportDocumentSchema.shape.link,
});
export type TicketProposalMergeRefusedResponse = z.infer<
  typeof ticketProposalMergeRefusedResponseSchema
>;

export const landingQueueSchema = z.strictObject({
  repository: briefRepositorySchema,
  target: briefBranchSchema.optional(),
  holder: ticketNumberSchema,
  holderSince: z.iso.datetime({ precision: landingQueueHolderSinceDigits }),
  holderPhase: z.enum(phaseRoster),
  waiting: z.array(ticketNumberSchema).max(landingQueueTicketsAnsweredMax - 1),
});

export const landingQueuesResponseSchema = z.strictObject({
  queues: z.array(landingQueueSchema).max(landingQueueTicketsAnsweredMax),
  truncated: z.boolean(),
});
export type LandingQueuesResponse = z.infer<typeof landingQueuesResponseSchema>;
