import { z } from "zod";

import { countSchema, ticketNumberSchema } from "./http.ts";

export const threadOfferReleaseSchema = z.strictObject({
  ticket: ticketNumberSchema,
  authoringVersion: countSchema,
});
export type ThreadOfferRelease = z.infer<typeof threadOfferReleaseSchema>;

export const threadOfferRevokeSchema = z.strictObject({
  ticket: ticketNumberSchema,
  revision: ticketNumberSchema,
});
export type ThreadOfferRevoke = z.infer<typeof threadOfferRevokeSchema>;

export const threadOfferCallSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,128}$/u);

export const threadOfferDecisions = ["Confirmed", "Declined"] as const;
export type ThreadOfferDecision = (typeof threadOfferDecisions)[number];

export const threadOfferOutcomes = [
  "Succeeded",
  "Refused",
  "Unsettled",
] as const;
export type ThreadOfferOutcome = (typeof threadOfferOutcomes)[number];

const threadOfferRefusalSchema = z.string().regex(/^[A-Za-z]{1,64}$/u);

export const threadOfferReplySchema = z.discriminatedUnion("decision", [
  z.strictObject({
    call: threadOfferCallSchema,
    decision: z.literal("Declined"),
  }),
  z.strictObject({
    call: threadOfferCallSchema,
    decision: z.literal("Confirmed"),
    outcome: z.enum(threadOfferOutcomes),
    refusal: threadOfferRefusalSchema.optional(),
  }),
]);
export type ThreadOfferReply = z.infer<typeof threadOfferReplySchema>;

export const threadOfferReplyVersion = 1;

const threadOfferReplyDocumentSchema = z.strictObject({
  version: z.literal(threadOfferReplyVersion),
  offerReply: threadOfferReplySchema,
});

export function threadOfferReplyText(reply: ThreadOfferReply): string {
  return JSON.stringify({
    version: threadOfferReplyVersion,
    offerReply: reply,
  });
}

export function threadOfferReplyRead(
  text: string,
): ThreadOfferReply | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const read = threadOfferReplyDocumentSchema.safeParse(parsed);
  return read.success ? read.data.offerReply : undefined;
}
