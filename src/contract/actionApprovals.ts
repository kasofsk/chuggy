/**
 * What the read of an action's approvals at one commit answers: each `Delete`
 * and `Replace` a ticket that commit brought in approved under the destructive
 * rule, and each ticket weighed that approves nothing because something about
 * it could not be read.
 *
 * AN ANSWER IS BOUNDED, in the tickets it weighs and in the items it lists.
 * `complete` is false where a ticket was left unweighed by either bound, so
 * an answer that is not complete says less than every ticket would.
 */

import { z } from "zod";

import { actionReportDocumentSchema } from "./actionReport.ts";
import { ticketNumberSchema } from "./http.ts";
import { actionApprovalExclusions } from "./rosters.ts";

/** How many landed tickets one read weighs, newest landing first. */
export const actionApprovalsTicketsMax = 64;

/** How many approved items one answer lists, each ticket's counted once per subject and effect. */
export const actionApprovalsItemsMax = 512;

/** The effects an approval of a change summary approves: those that destroy what their subject was. */
export const actionApprovalEffects = ["Delete", "Replace"] as const;

/** A commit, at either width git addresses an object at, as a report names one. */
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
