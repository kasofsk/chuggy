import { z } from "zod";

import { isBoundedText } from "./http.ts";

export const actionDocumentVersion = 1;

export const actionIdentityCharsMax = 128;

export const actionNameCharsMax = 256;

export const actionDocumentSchema = z.strictObject({
  version: z.literal(actionDocumentVersion),
  action: z
    .string()
    .max(actionIdentityCharsMax)
    .regex(/^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/u),
  name: z.string().refine((value) => isBoundedText(value, actionNameCharsMax)),
});
