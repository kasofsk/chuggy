import { z } from "zod";

import { actionReportDocumentSchema } from "./actionReport.ts";
import { ticketNumberSchema } from "./http.ts";
import { actionApprovalExclusions } from "./rosters.ts";

export const actionApprovalsTicketsMax = 64;

export const actionApprovalsItemsMax = 512;

export const actionApprovalEffects = ["Delete", "Replace"] as const;

export const actionApprovalsCommitSchema =
  actionReportDocumentSchema.shape.commit;

export const actionApprovalsResponseSchema = z.strictObject({
  commit: actionApprovalsCommitSchema,
  approved: z
    .array(
      z.strictObject({
        ticket: ticketNumberSchema,
        subject: z.string().min(1),
        effect: z.enum(actionApprovalEffects),
      }),
    )
    .max(actionApprovalsItemsMax),
  excluded: z
    .array(
      z.strictObject({
        ticket: ticketNumberSchema,
        why: z.enum(actionApprovalExclusions),
      }),
    )
    .max(actionApprovalsTicketsMax),
  complete: z.boolean(),
});
export type ActionApprovalsResponse = z.infer<
  typeof actionApprovalsResponseSchema
>;
