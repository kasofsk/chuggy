import { z } from "zod";

import { actionDocumentSchema } from "./actionDocument.ts";
import {
  actionReportDocumentSchema,
  allActionReportOutcomes,
} from "./actionReport.ts";
import { instantSchema } from "./http.ts";

export const allActionReachesShown = [
  "Reached",
  "Failed",
  "RolledBack",
] as const;

export const allActionReachesUnshown = ["NotYet", "Unknown"] as const;

export const allActionReaches = [
  ...allActionReachesShown,
  ...allActionReachesUnshown,
] as const;

const actionReachCommit = actionReportDocumentSchema.shape.commit;

export const actionReachObservationSchema = z.strictObject({
  outcome: z.enum(allActionReportOutcomes),
  commit: actionReachCommit,
  observedAt: instantSchema.optional(),
  receivedAt: instantSchema,
  detail: actionReportDocumentSchema.shape.detail,
  link: actionReportDocumentSchema.shape.link,
});

const actionReachDeclared = {
  action: actionDocumentSchema.shape.action,
  name: actionDocumentSchema.shape.name,
};

export const actionReachSchema = z.discriminatedUnion("reach", [
  z.strictObject({
    ...actionReachDeclared,
    reach: z.enum(allActionReachesShown),
    observation: actionReachObservationSchema,
  }),
  z.strictObject({
    ...actionReachDeclared,
    reach: z.enum(allActionReachesUnshown),
    observation: z.null(),
  }),
]);

export const ticketActionReachResponseSchema = z.union([
  z.strictObject({
    repository: z.null(),
    commit: z.null(),
    actions: z.tuple([]),
  }),
  z.strictObject({
    repository: z.string().min(1),
    commit: actionReachCommit,
    actions: z.array(actionReachSchema),
  }),
]);
export type TicketActionReachResponse = z.infer<
  typeof ticketActionReachResponseSchema
>;
