import { z } from "zod";

export const connectorKinds = ["Aws", "Gcp", "Azure", "Anthropic"] as const;
export type ConnectorKind = (typeof connectorKinds)[number];

export const connectorNameCharsMax = 40;

export const connectorNamePattern = new RegExp(
  `^(?=.{1,${String(connectorNameCharsMax)}}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`,
  "u",
);

export function isConnectorName(value: string): boolean {
  return connectorNamePattern.test(value);
}

export const connectorNameSchema = z.string().refine(isConnectorName, {
  message: `a connector name is at most ${String(connectorNameCharsMax)} lower-case letters, digits and inner hyphens`,
});

export const connectorsProjectMax = 32;

export const connectorChangesPageMax = 100;

export const connectorIdentifierCharsMax = 256;

export const connectorRoleArnCharsMax = 2048;

const connectorIdentifierPattern = /^[!-z|~]+$/u;

function connectorIdentifierSchema(charsMax: number) {
  return z.string().min(1).max(charsMax).regex(connectorIdentifierPattern);
}

export const awsConnectorSettingsSchema = z.strictObject({
  roleArn: connectorIdentifierSchema(connectorRoleArnCharsMax).startsWith(
    "arn:",
  ),
  sessionTags: z.boolean().exactOptional(),
});

export const gcpConnectorSettingsSchema = z.strictObject({
  projectNumber: connectorIdentifierSchema(connectorIdentifierCharsMax).regex(
    /^[0-9]+$/u,
  ),
  pool: connectorIdentifierSchema(connectorIdentifierCharsMax),
  provider: connectorIdentifierSchema(connectorIdentifierCharsMax),
  serviceAccount: z
    .email()
    .max(connectorIdentifierCharsMax)
    .regex(connectorIdentifierPattern)
    .exactOptional(),
});

export const azureConnectorSettingsSchema = z.strictObject({
  tenantId: connectorIdentifierSchema(connectorIdentifierCharsMax),
  clientId: connectorIdentifierSchema(connectorIdentifierCharsMax),
});

export const anthropicConnectorSettingsSchema = z.strictObject({
  organizationId: connectorIdentifierSchema(connectorIdentifierCharsMax),
  federationRuleId: connectorIdentifierSchema(connectorIdentifierCharsMax),
  serviceAccountId: connectorIdentifierSchema(
    connectorIdentifierCharsMax,
  ).exactOptional(),
  workspaceId: connectorIdentifierSchema(
    connectorIdentifierCharsMax,
  ).exactOptional(),
});

export const connectorSettingsSchemas = {
  Aws: awsConnectorSettingsSchema,
  Gcp: gcpConnectorSettingsSchema,
  Azure: azureConnectorSettingsSchema,
  Anthropic: anthropicConnectorSettingsSchema,
} as const satisfies Record<ConnectorKind, z.ZodType>;

export function connectorVariants<Shape extends z.ZodRawShape>(shape: Shape) {
  return z.discriminatedUnion("kind", [
    z.strictObject({
      ...shape,
      kind: z.literal("Aws"),
      settings: awsConnectorSettingsSchema,
    }),
    z.strictObject({
      ...shape,
      kind: z.literal("Gcp"),
      settings: gcpConnectorSettingsSchema,
    }),
    z.strictObject({
      ...shape,
      kind: z.literal("Azure"),
      settings: azureConnectorSettingsSchema,
    }),
    z.strictObject({
      ...shape,
      kind: z.literal("Anthropic"),
      settings: anthropicConnectorSettingsSchema,
    }),
  ]);
}

export const connectorSchema = connectorVariants({ name: connectorNameSchema });
export type Connector = z.infer<typeof connectorSchema>;
