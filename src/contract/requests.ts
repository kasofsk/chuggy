import { z } from "zod";

import { themeDocumentSchema } from "./appearance.ts";
import {
  countSchema,
  digestSchema,
  forgeAuthorizationTextCharsMax,
  forgeAuthorizationVerifierCharsMax,
  forgeAuthorizationVerifierCharsMin,
  identitySchema,
  approvalFeedbackCharsMax,
  isApprovalFeedback,
  selectorSettingsTextCharsMax,
  sessionEfforts,
  sessionModelSchema,
  threadMessageCharsMax,
  threadMessageImagesMax,
  threadOpenKeyCharsMax,
  threadOpenKeyPattern,
  threadTitleCharsMax,
  threadsOpenMax,
  ticketNumberSchema,
} from "./http.ts";
import { authoringSchema } from "./authoring.ts";
import { briefSchema } from "./brief.ts";
import { configurationOverridesSchema } from "./configurationOverrides.ts";
import { configurationSelectionSchema } from "./configurationSelection.ts";
import { consolePageSchema } from "./consolePage.ts";
import { threadOfferReplySchema } from "./threadOffers.ts";
import {
  briefFinalizationModes,
  briefGitMergeModes,
  briefGitMergePolicies,
  forgeCredentialPermissions,
  forgeIds,
  nativeActionResolutions,
  leadOfferings,
  personalRunnerPriorities,
  placementRoutes,
} from "./rosters.ts";
import {
  workerPoolCapabilitiesSchema,
  workerPoolIdentityCharsMax,
} from "./workerPool.ts";

const bodyIdentitySchema = z.string().min(1);

export const publicMutationSchema = z.discriminatedUnion("mutation", [
  z.strictObject({
    mutation: z.literal("RevokeTicket"),
    ticket: ticketNumberSchema,
    expectedRevision: ticketNumberSchema.optional(),
  }),
  z.strictObject({
    mutation: z.literal("ResumeTicket"),
    ticket: ticketNumberSchema,
  }),
  z.strictObject({
    mutation: z.literal("ReleaseDraft"),
    ticket: ticketNumberSchema,
    authoringVersion: countSchema,
    configurationRevision: z.string(),
  }),
  z.strictObject({
    mutation: z.literal("UpdateTicket"),
    ticket: ticketNumberSchema,
    expectedRevision: ticketNumberSchema,
    authoringVersion: countSchema,
    configurationRevision: z.string(),
  }),
  z.strictObject({
    mutation: z.literal("ChangeTicketOverrides"),
    ticket: ticketNumberSchema,
    action: z.string(),
    authorizingSequence: countSchema,
    overrides: configurationOverridesSchema,
  }),
  z.strictObject({
    mutation: z.literal("ResolveNativeAction"),
    action: z.string(),
    authorizingSequence: countSchema,
    resolution: z.enum(nativeActionResolutions),
    feedback: z
      .string()
      .min(1)
      .max(approvalFeedbackCharsMax)
      .refine(isApprovalFeedback, "feedback is not text an answer carries")
      .optional(),
  }),
  z.strictObject({
    mutation: z.literal("ManualDispatch"),
    ticket: ticketNumberSchema,
    expectedTicketVersion: countSchema,
  }),
]);

export type PublicMutation = z.infer<typeof publicMutationSchema>;

export const repositoryConfigurationImportSchema = z.strictObject({
  repository: bodyIdentitySchema,
});

export const forgeCredentialRequestSchema = z.strictObject({
  repository: bodyIdentitySchema,
  permissions: z.enum(forgeCredentialPermissions),
});

export const forgeAuthorizationSchema = z.strictObject({
  forge: z.enum(forgeIds),
  code: z.string().min(1).max(forgeAuthorizationTextCharsMax),
  redirectUri: z.string().min(1).max(forgeAuthorizationTextCharsMax),
  codeVerifier: z
    .string()
    .min(forgeAuthorizationVerifierCharsMin)
    .max(forgeAuthorizationVerifierCharsMax),
});

export const projectNameCharsMax = 39;

export const projectNameSchema = z
  .string()
  .max(projectNameCharsMax)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u);

export const projectDisplayNameCharsMax = 100;

export const projectDisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(projectDisplayNameCharsMax)
  .regex(/^\P{Cc}*$/u);

export const reservedTenantNames = [
  "access",
  "agreements",
  "api",
  "auth",
  "forge",
  "health",
  "invite",
  "projects",
  "tenants",
] as const;

export function tenantNameReserved(name: string): boolean {
  return reservedTenantNames.some((reserved) => reserved === name);
}

export const projectCreationSchema = z.strictObject({
  tenant: bodyIdentitySchema,
  project: bodyIdentitySchema,
  name: z.string(),
});

export const projectRepositoryBindSchema = z.strictObject({
  repository: bodyIdentitySchema,
});

export const repositoryFinalizationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("GitMerge"),
    mode: z.enum(briefGitMergeModes),
    policy: z.enum(briefGitMergePolicies),
  }),
  z.strictObject({ kind: z.literal("PullRequest") }),
  z.strictObject({ kind: z.literal("None") }),
]);
export type RepositoryFinalizationBody = z.infer<
  typeof repositoryFinalizationSchema
>;

export const repositoryLandingSchema = z.strictObject({
  mode: z.enum(briefFinalizationModes),
});
export type RepositoryLanding = z.infer<typeof repositoryLandingSchema>;

export function repositoryFinalizationOfLanding(
  landing: RepositoryLanding,
): RepositoryFinalizationBody {
  switch (landing.mode) {
    case "Push":
    case "PullRequestMerge":
      return { kind: "GitMerge", mode: landing.mode, policy: "Direct" };
    case "PullRequest":
    case "None":
      return { kind: landing.mode };
  }
}

export const repositoryLandingWrittenSchema = z.union([
  repositoryFinalizationSchema,
  repositoryLandingSchema,
]);

export const projectRepositoryLandingSchema = z.strictObject({
  repository: bodyIdentitySchema,
  expected: repositoryLandingWrittenSchema,
  landing: repositoryLandingWrittenSchema,
  pipelinesWritable: z.strictObject({
    expected: z.boolean(),
    wanted: z.boolean(),
  }),
  pipelinesRunnable: z
    .strictObject({
      expected: z.boolean(),
      wanted: z.boolean(),
    })
    .optional(),
});

export const executionPlacementSchema = z.strictObject({
  work: z.enum(placementRoutes),
  evaluation: z.enum(placementRoutes),
});

export const sessionPlacementSchema = z.strictObject({
  thread: z.enum(placementRoutes),
  lead: z.enum(placementRoutes),
  leadOffering: z.enum(leadOfferings).optional(),
});

export const projectThemeSchema = z.strictObject({
  document: themeDocumentSchema.optional(),
});

export const projectImageSchema = z.strictObject({
  artifact: identitySchema,
});

export const personalRunnerProjectSchema = z.strictObject({
  priority: z.enum(personalRunnerPriorities),
});

export const threadLimitSchema = z.strictObject({
  threadsMax: z.number().int().min(1).max(threadsOpenMax),
});

const agentAccountPercentSchema = z.number().int().min(1).max(100);

export const agentAccountSettingsSchema = z.strictObject({
  fiveHourPercent: agentAccountPercentSchema,
  sevenDayPercent: agentAccountPercentSchema,
  pausesThreads: z.boolean(),
});

export const projectRepositoryRetirementSchema = z.strictObject({
  repository: bodyIdentitySchema,
});

export const projectRepositoryConfigureSchema = z.strictObject({
  repository: bodyIdentitySchema,
});

export const draftCreationSchema = z.strictObject({
  configurationRevision: bodyIdentitySchema,
  configurationDigest: digestSchema,
  expectedProjectSequence: countSchema,
  authoring: authoringSchema,
  brief: briefSchema,
  overrides: configurationOverridesSchema.optional(),
  selection: configurationSelectionSchema.optional(),
  epic: z.number().int().safe().positive().optional(),
});

export const draftRevisionSchema = z.strictObject({
  expectedVersion: countSchema,
  configurationRevision: bodyIdentitySchema,
  authoring: authoringSchema,
  brief: briefSchema,
  overrides: configurationOverridesSchema.optional(),
  selection: configurationSelectionSchema.optional(),
});

export const submissionSchema = z.strictObject({
  operation: bodyIdentitySchema,
  mutation: publicMutationSchema,
});

const selectorSettingsTextSchema = z
  .string()
  .min(1)
  .max(selectorSettingsTextCharsMax);

export const selectorProjectOverridesSchema = z.strictObject({
  northStar: selectorSettingsTextSchema.optional(),
  threadStandingRules: selectorSettingsTextSchema.optional(),
  threadModel: sessionModelSchema.optional(),
  threadEffort: z.enum(sessionEfforts).optional(),
});

export const selectorProjectSettingsSchema = z.strictObject({
  expectedRevision: countSchema,
  overrides: selectorProjectOverridesSchema,
});

export const chatThreadMessageSchema = z.strictObject({
  turn: bodyIdentitySchema,
  message: z.string().min(1).max(threadMessageCharsMax),
  images: z.array(bodyIdentitySchema).max(threadMessageImagesMax).optional(),
});

export const threadMessageSchema = chatThreadMessageSchema.extend({
  page: consolePageSchema.optional(),
});

export const threadOfferReplyRequestSchema = z.strictObject({
  turn: bodyIdentitySchema,
  reply: threadOfferReplySchema,
});

export const threadOpenSchema = z.strictObject({
  key: z.string().min(1).max(threadOpenKeyCharsMax).regex(threadOpenKeyPattern),
});

export const threadRenameRequestSchema = z.strictObject({
  title: z.string().max(threadTitleCharsMax),
});

export const threadHideRequestSchema = z.strictObject({
  hidden: z.boolean(),
});

export const personalRunnerRedemptionSchema = z.strictObject({
  token: z.string().min(1).max(workerPoolIdentityCharsMax),
  capabilities: workerPoolCapabilitiesSchema,
});

export const registrationTokenRequestSchema = z.strictObject({
  lifetimeSecs: z.number().int().positive().safe(),
  capabilities: workerPoolCapabilitiesSchema.optional().meta({
    deprecated: true,
    description:
      "Ignored. A runner declares its capabilities when it redeems the token.",
  }),
});

export type PersonalRunnerRedemptionRequest = z.infer<
  typeof personalRunnerRedemptionSchema
>;
export type RegistrationTokenRequest = Omit<
  z.infer<typeof registrationTokenRequestSchema>,
  "capabilities"
>;
