import { z } from "zod";

import {
  connectorChangesPageMax,
  connectorNameSchema,
  connectorVariants,
  connectorsProjectMax,
} from "./connectors.ts";
import { errorEnvelopeSchema, identitySchema, instantSchema } from "./http.ts";

export const connectorRevisionSchema = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);

export const connectorWriteRequestSchema = connectorVariants({
  expectedRevision: connectorRevisionSchema.exactOptional(),
});
export type ConnectorWriteRequest = z.infer<typeof connectorWriteRequestSchema>;

export const connectorStandingSchema = connectorVariants({
  name: connectorNameSchema,
  revision: connectorRevisionSchema,
});
export type ConnectorStandingResponse = z.infer<typeof connectorStandingSchema>;

export const connectorsResponseSchema = z.strictObject({
  connectors: z.array(connectorStandingSchema).max(connectorsProjectMax),
});
export type ConnectorsResponse = z.infer<typeof connectorsResponseSchema>;

export const connectorStaleCode = "ConnectorStale";

export const connectorLimitReachedCode = "ConnectorLimitReached";

export const connectorNotFoundCode = "ConnectorNotFound";

export const connectorStaleResponseSchema = errorEnvelopeSchema.extend({
  standing: connectorRevisionSchema.exactOptional(),
});
export type ConnectorStaleResponse = z.infer<
  typeof connectorStaleResponseSchema
>;

const connectorChangeShape = {
  change: connectorRevisionSchema,
  changedAt: instantSchema,
  author: z.strictObject({ kind: identitySchema, subject: identitySchema }),
  name: connectorNameSchema,
};

export const connectorChangeSchema = z.union([
  connectorVariants({
    ...connectorChangeShape,
    action: z.enum(["Created", "Changed"]),
  }),
  z.strictObject({ ...connectorChangeShape, action: z.literal("Removed") }),
]);
export type ConnectorChangeResponse = z.infer<typeof connectorChangeSchema>;

export const connectorHistoryResponseSchema = z.strictObject({
  changes: z.array(connectorChangeSchema).max(connectorChangesPageMax),
  next: connectorRevisionSchema.exactOptional(),
});
export type ConnectorHistoryResponse = z.infer<
  typeof connectorHistoryResponseSchema
>;
