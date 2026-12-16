import { z } from "zod";

import {
  nativeHttpDraftDependenciesMax,
  nativeHttpDraftEvaluatorsMax,
  nativeHttpDraftStagesMax,
  ticketNumberSchema,
} from "./http.ts";

export {
  nativeHttpDraftDependenciesMax,
  nativeHttpDraftEvaluatorsMax,
  nativeHttpDraftStagesMax,
};

export const evaluatorDefinitionSchema = z.strictObject({
  key: ticketNumberSchema,
});

export const programStageSchema = z.strictObject({
  key: ticketNumberSchema,
  evaluators: z
    .array(evaluatorDefinitionSchema)
    .max(nativeHttpDraftEvaluatorsMax),
});

export const authoringSchema = z.strictObject({
  dependencies: z
    .array(ticketNumberSchema)
    .max(nativeHttpDraftDependenciesMax)
    .refine((values) => new Set(values).size === values.length),
  program: z.array(programStageSchema).max(nativeHttpDraftStagesMax),
});

export type ReleaseAuthoringBody = z.infer<typeof authoringSchema>;

export type ReleaseAuthoringProgram = readonly {
  readonly key: number;
  readonly evaluators: readonly { readonly key: number }[];
}[];

export const programStageResponseSchema = programStageSchema.strip().extend({
  evaluators: z
    .array(evaluatorDefinitionSchema.strip())
    .max(nativeHttpDraftEvaluatorsMax),
});

export const authoringResponseSchema = authoringSchema.strip().extend({
  program: z.array(programStageResponseSchema).max(nativeHttpDraftStagesMax),
});
