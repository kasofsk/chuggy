import { z } from "zod";

import { identitySchema, repositoryIdentityCharsMax } from "./http.ts";
import {
  briefFinalizationProposes,
  briefGitMergeModes,
  briefGitMergePolicies,
  type BriefFinalizationMode,
  type BriefGitMergeMode,
  type BriefGitMergePolicy,
} from "./rosters.ts";

export const briefLineCharsMax = 512;

export const briefTitleCharsMax = 256;

export const briefIntentCharsMax = 16_384;

export const briefLinksMax = 8;

export const briefImagesMax = 8;

export const briefChecksMax = 8;

export const briefBranchCharsMax = 256;

export const briefRepositoryCharsMax = repositoryIdentityCharsMax;

export const briefLinkScheme = "https://";

export const briefBranchPrefix = "refs/heads/";

export const briefLinkSchema = z
  .string()
  .max(briefLineCharsMax)
  .startsWith(briefLinkScheme);

export const briefImageSchema = identitySchema;

export const briefBranchSchema = z
  .string()
  .max(briefBranchCharsMax)
  .startsWith(briefBranchPrefix);

export const briefRepositorySchema = z
  .string()
  .min(1)
  .max(briefRepositoryCharsMax);

export const briefCheckSchema = z.string().min(1).max(briefLineCharsMax);

export const briefTitleSchema = z.string().min(1).max(briefTitleCharsMax);

export const briefIntentSchema = z
  .string()
  .min(1, { error: "the statement is empty, so say what the ticket is for" })
  .max(briefIntentCharsMax, {
    error: `the statement is longer than the ${String(briefIntentCharsMax)} characters an intent holds`,
  });

const briefFinalizationShapes = {
  GitMerge: {
    kind: z.literal("GitMerge"),
    mode: z.enum(briefGitMergeModes),
    target: briefBranchSchema.optional(),
    policy: z.enum(briefGitMergePolicies),
  },
  PullRequest: {
    kind: z.literal("PullRequest"),
    target: briefBranchSchema.optional(),
  },
  None: { kind: z.literal("None") },
} as const;

export const briefFinalizationSchema = z.discriminatedUnion("kind", [
  z.strictObject(briefFinalizationShapes.GitMerge),
  z.strictObject(briefFinalizationShapes.PullRequest),
  z.strictObject(briefFinalizationShapes.None),
]);

export type BriefFinalizationBody = z.output<typeof briefFinalizationSchema>;

export const briefFinalizationModeSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("Push"),
    target: briefBranchSchema.optional(),
  }),
  z.strictObject({
    mode: z.literal("PullRequest"),
    target: briefBranchSchema.optional(),
  }),
  z.strictObject({
    mode: z.literal("PullRequestMerge"),
    target: briefBranchSchema.optional(),
  }),
  z.strictObject({ mode: z.literal("None") }),
]);

export type BriefFinalizationOf<Target> =
  | {
      readonly kind: "GitMerge";
      readonly mode: BriefGitMergeMode;
      readonly target?: Target;
      readonly policy: BriefGitMergePolicy;
    }
  | { readonly kind: "PullRequest"; readonly target?: Target }
  | { readonly kind: "None" };

export type BriefFinalizationForward<Target> =
  | {
      readonly forward: "Mapped";
      readonly finalization?: BriefFinalizationOf<Target>;
    }
  | { readonly forward: "Refused"; readonly reason: string };

export const briefSerializedUnfinalizedError =
  "a Serialized or Stacked landing orders a finalization, so a brief naming one names the finalization it orders";

export const briefPullRequestSerializedError =
  "a pull request is merged by a person and nothing orders it, so it lands under no Serialized or Stacked landing";

export const briefNoneSerializedError =
  "a landing of nothing has nothing to order, so it lands under no Serialized or Stacked landing";

export function briefFinalizationForward<Target extends string>(
  finalization:
    | {
        readonly mode: BriefFinalizationMode;
        readonly target?: Target | undefined;
      }
    | undefined,
  landing: BriefGitMergePolicy | undefined,
): BriefFinalizationForward<Target> {
  const serialized = landing === "Serialized" || landing === "Stacked";
  if (finalization === undefined)
    return serialized
      ? {
          forward: "Refused",
          reason: briefSerializedUnfinalizedError,
        }
      : { forward: "Mapped" };
  const target =
    finalization.target === undefined ? {} : { target: finalization.target };
  switch (finalization.mode) {
    case "Push":
    case "PullRequestMerge":
      return {
        forward: "Mapped",
        finalization: {
          kind: "GitMerge",
          mode: finalization.mode,
          ...target,
          policy: landing ?? "Direct",
        },
      };
    case "PullRequest":
      return serialized
        ? {
            forward: "Refused",
            reason: briefPullRequestSerializedError,
          }
        : {
            forward: "Mapped",
            finalization: { kind: "PullRequest", ...target },
          };
    case "None":
      return serialized
        ? {
            forward: "Refused",
            reason: briefNoneSerializedError,
          }
        : { forward: "Mapped", finalization: { kind: "None" } };
  }
}

export function briefFinalizationOpensProposal(
  finalization:
    | { readonly kind?: string | undefined; readonly mode?: string | undefined }
    | undefined,
): boolean {
  return (
    finalization?.kind === "PullRequest" ||
    briefFinalizationProposes(finalization?.mode)
  );
}

export function briefLandingIsWhole(value: {
  readonly branch?: string | undefined;
  readonly finalization?:
    | {
        readonly kind?: string | undefined;
        readonly mode?: string | undefined;
        readonly target?: string | undefined;
      }
    | undefined;
}): boolean {
  const finalization = value.finalization;
  if (
    finalization === undefined ||
    !briefFinalizationOpensProposal(finalization)
  )
    return true;
  if (value.branch === undefined) return false;
  return (
    finalization.target === undefined || value.branch !== finalization.target
  );
}

const briefLandingWholeError =
  "a pull request is opened from a branch of its own, into another where it names one";

const briefFields = {
  title: briefTitleSchema.optional(),
  intent: briefIntentSchema,
  links: z.array(briefLinkSchema).max(briefLinksMax),
  checks: z.array(briefCheckSchema).max(briefChecksMax).optional(),
  images: z.array(briefImageSchema).max(briefImagesMax).optional(),
  repository: briefRepositorySchema.optional(),
  branch: briefBranchSchema.optional(),
} as const;

function briefWrittenRefusal(value: {
  readonly finalization?:
    | z.output<typeof briefFinalizationSchema>
    | z.output<typeof briefFinalizationModeSchema>
    | undefined;
  readonly landing?: BriefGitMergePolicy | undefined;
}): string | undefined {
  const { finalization, landing } = value;
  if (finalization !== undefined && "kind" in finalization) return undefined;
  const forward = briefFinalizationForward(finalization, landing);
  return forward.forward === "Refused" ? forward.reason : undefined;
}

function briefLandingBesideKind(value: {
  readonly finalization?: object | undefined;
  readonly landing?: string | undefined;
}): boolean {
  return (
    value.landing !== undefined &&
    value.finalization !== undefined &&
    "kind" in value.finalization
  );
}

export const briefLandingBesideKindError =
  "a finalization naming its kind names its own policy, so no landing is named beside it";

export const briefSchema = z
  .strictObject({
    ...briefFields,
    finalization: z
      .union([briefFinalizationSchema, briefFinalizationModeSchema])
      .optional(),
    landing: z.enum(briefGitMergePolicies).optional(),
  })
  .refine(briefLandingIsWhole, { error: briefLandingWholeError })
  .refine((value) => !briefLandingBesideKind(value), {
    error: briefLandingBesideKindError,
  })
  .refine(
    (value) => briefWrittenRefusal(value) !== briefSerializedUnfinalizedError,
    { error: briefSerializedUnfinalizedError },
  )
  .refine(
    (value) => briefWrittenRefusal(value) !== briefPullRequestSerializedError,
    { error: briefPullRequestSerializedError },
  )
  .refine((value) => briefWrittenRefusal(value) !== briefNoneSerializedError, {
    error: briefNoneSerializedError,
  });

export type TicketBriefBody = z.infer<typeof briefSchema>;

export const briefFinalizationResponseSchema = z.discriminatedUnion("kind", [
  z.object(briefFinalizationShapes.GitMerge),
  z.object(briefFinalizationShapes.PullRequest),
  z.object(briefFinalizationShapes.None),
]);

export const briefResponseSchema = z
  .object({
    ...briefFields,
    finalization: briefFinalizationResponseSchema.optional(),
  })
  .refine(briefLandingIsWhole, { error: briefLandingWholeError });
