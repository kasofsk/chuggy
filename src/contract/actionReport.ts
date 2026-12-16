import { z } from "zod";

import { isBoundedText } from "./http.ts";

export const actionReportVersion = 1;

export const allActionReportOutcomes = ["Succeeded", "Failed"] as const;

export const actionReportInstantCharsMax = 64;

export const actionReportDetailCharsMax = 1_024;

export const actionReportLinkCharsMax = 2_048;

const actionReportCommit = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

const actionReportLinkVisible = /^[!-~]+$/u;

const actionReportLinkWritten = /^https:\/\/[^/\\?#@]+(?:[/?#]|$)/u;

function actionReportLinkReadsBare(text: string): boolean {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  return url.username === "" && url.password === "";
}

const actionReportLinkSchema = z
  .string()
  .max(actionReportLinkCharsMax)
  .regex(actionReportLinkVisible)
  .regex(actionReportLinkWritten)
  .refine(actionReportLinkReadsBare);

export function isActionReportLink(text: string): boolean {
  return actionReportLinkSchema.safeParse(text).success;
}

export const actionReportDocumentSchema = z.strictObject({
  version: z.literal(actionReportVersion),
  commit: z.string().regex(actionReportCommit),
  outcome: z.enum(allActionReportOutcomes),
  observedAt: z.iso
    .datetime({ offset: true })
    .max(actionReportInstantCharsMax)
    .optional(),
  detail: z
    .string()
    .min(1)
    .max(actionReportDetailCharsMax)
    .refine((value) => isBoundedText(value, actionReportDetailCharsMax))
    .optional(),
  link: actionReportLinkSchema.optional(),
});
export type ActionReportDocument = z.infer<typeof actionReportDocumentSchema>;

export const allActionReportResults = [
  "Recorded",
  "Repeated",
  "Ignored",
] as const;

export const actionReportResponseSchema = z.object({
  report: z.enum(allActionReportResults),
});
export type ActionReportResponse = z.infer<typeof actionReportResponseSchema>;
