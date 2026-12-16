import { z } from "zod";

import { identitySchema, instantSchema, isBoundedText } from "./http.ts";

export const accessTokenPrefix = "chgp_";

export const accessTokenPattern = /^chgp_[A-Za-z0-9_-]{43}$/u;

export const accessTokenAccesses = ["Read", "Write"] as const;
export type AccessTokenAccess = (typeof accessTokenAccesses)[number];

export const accessTokenNameCharsMax = 64;

export const accessTokenLifetimeDaysMax = 366;

export const accessTokensHeldMax = 16;

export const accessTokensProjectMax = 64;

export const accessTokenExpiresHeader = "chuggy-access-token-expires";

export const accessTokenWarningDays = 7;

export const accessTokenMintForbiddenCode = "AccessTokenMintForbidden";

export const accessTokenLimitReachedCode = "AccessTokenLimitReached";

export const accessTokenNameTakenCode = "AccessTokenNameTaken";

export function isAccessTokenName(value: string): boolean {
  return (
    isBoundedText(value, accessTokenNameCharsMax) &&
    /\S/u.test(value) &&
    !/[\n\r\u2028\u2029]/u.test(value)
  );
}

export const accessTokenMintRequestSchema = z.strictObject({
  name: z.string().refine(isAccessTokenName, {
    message: `a name is at most ${String(accessTokenNameCharsMax)} characters on one line and not blank`,
  }),
  access: z.enum(accessTokenAccesses),
  lifetimeDays: z.number().int().min(1).max(accessTokenLifetimeDaysMax),
});
export type AccessTokenMintRequest = z.infer<
  typeof accessTokenMintRequestSchema
>;

export const accessTokenSchema = z.strictObject({
  token: identitySchema,
  name: z.string(),
  access: z.enum(accessTokenAccesses),
  maker: identitySchema,
  createdAt: instantSchema,
  expiresAt: instantSchema,
});
export type AccessTokenResponse = z.infer<typeof accessTokenSchema>;

export const accessTokensResponseSchema = z.strictObject({
  tokens: z.array(accessTokenSchema).max(accessTokensProjectMax),
});
export type AccessTokensResponse = z.infer<typeof accessTokensResponseSchema>;

export const accessTokenMintedResponseSchema = accessTokenSchema.extend({
  secret: z.string().regex(accessTokenPattern),
});
export type AccessTokenMintedResponse = z.infer<
  typeof accessTokenMintedResponseSchema
>;
