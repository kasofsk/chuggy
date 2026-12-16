import { z } from "zod";

import {
  errorEnvelopeSchema,
  instantSchema,
  principalCharsMax,
} from "./http.ts";

export const agreementPlaneBasePath = "/agreements/v1";

export interface AgreementPlaneRoute {
  readonly method: "GET" | "POST";
  readonly path: string;
}

export const agreementPlaneRoutes = {
  policies: { method: "GET", path: `${agreementPlaneBasePath}/policies` },
  standing: { method: "GET", path: `${agreementPlaneBasePath}/standing` },
  agreements: { method: "POST", path: `${agreementPlaneBasePath}/agreements` },
  personStanding: {
    method: "GET",
    path: `${agreementPlaneBasePath}/people/:principal/standing`,
  },
} as const satisfies Readonly<Record<string, AgreementPlaneRoute>>;

export function agreementPlanePersonStandingPath(principal: string): string {
  return agreementPlaneRoutes.personStanding.path.replace(
    ":principal",
    encodeURIComponent(principal),
  );
}

export const agreementPoliciesMax = 16;

export const agreementPolicyCharsMax = 64;

export const agreementTitleCharsMax = 256;

export const agreementVersionCharsMax = 128;

export const agreementUrlCharsMax = 2_048;

export const agreementUserAgentCharsMax = 1_024;

const agreementEncodedCharCharsMax = encodeURIComponent("\u{10FFFF}").length;

export const agreementPrincipalSegmentCharsMax =
  principalCharsMax * agreementEncodedCharCharsMax;

export const agreementPolicySchema = z
  .string()
  .max(agreementPolicyCharsMax)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

export const agreementVersionSchema = z
  .string()
  .min(1)
  .max(agreementVersionCharsMax);

export const agreementDigestChars = "sha256:".length + 64;

export const agreementDigestSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/u);

export const agreementUrlSchema = z
  .url({ protocol: /^https$/u })
  .max(agreementUrlCharsMax)
  .regex(/^https:\/\//u);

export const agreementPolicyEntrySchema = z.strictObject({
  policy: agreementPolicySchema,
  title: z.string().min(1).max(agreementTitleCharsMax),
  version: agreementVersionSchema,
  url: agreementUrlSchema,
  digest: agreementDigestSchema,
});
export type AgreementPolicyEntry = z.infer<typeof agreementPolicyEntrySchema>;

function agreementNamedOnce(entries: readonly { policy: string }[]): boolean {
  return new Set(entries.map((entry) => entry.policy)).size === entries.length;
}

export const agreementPlanePoliciesSchema = z
  .array(agreementPolicyEntrySchema)
  .max(agreementPoliciesMax)
  .refine(agreementNamedOnce, { message: "each policy is named once" });

export const agreementPoliciesSchema = z.strictObject({
  policies: agreementPlanePoliciesSchema,
});
export type AgreementPolicies = z.infer<typeof agreementPoliciesSchema>;

export const agreementStandingEntrySchema = agreementPolicyEntrySchema.extend({
  agreedAt: instantSchema.exactOptional(),
});
export type AgreementStandingEntry = z.infer<
  typeof agreementStandingEntrySchema
>;

export const agreementStandingSchema = z.strictObject({
  policies: z.array(agreementStandingEntrySchema).max(agreementPoliciesMax),
});
export type AgreementStanding = z.infer<typeof agreementStandingSchema>;

export const agreementSchema = z.strictObject({
  policy: agreementPolicySchema,
  version: agreementVersionSchema,
  digest: agreementDigestSchema,
});
export type Agreement = z.infer<typeof agreementSchema>;

export const agreementRequestSchema = z.strictObject({
  agreements: z
    .array(agreementSchema)
    .min(1)
    .max(agreementPoliciesMax)
    .refine(agreementNamedOnce, { message: "each policy is named once" }),
});
export type AgreementRequest = z.infer<typeof agreementRequestSchema>;

export const agreementPoliciesChangedCode = "PoliciesChanged";

export const agreementPoliciesChangedResponseSchema =
  errorEnvelopeSchema.extend({
    policies: agreementPlanePoliciesSchema,
  });
export type AgreementPoliciesChangedResponse = z.infer<
  typeof agreementPoliciesChangedResponseSchema
>;

export const agreementPrincipalSchema = z
  .string()
  .min(1)
  .max(principalCharsMax);
