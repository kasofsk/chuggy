import { z } from "zod";

import type { ProcessDatabaseConfig } from "./controlPlane.ts";

export const positiveInteger = z.number().int().positive();

export const commandDatabaseSchema = z
  .object({
    url: z.string().min(1),
    limits: z
      .object({
        connectionsMax: positiveInteger,
        connectionWaitMs: positiveInteger,
        statementTimeoutMs: positiveInteger,
      })
      .strict()
      .optional(),
  })
  .strict();

export const commandRuntimeSchema = z
  .object({
    idleIntervalMilliseconds: positiveInteger,
    shutdownDrainMilliseconds: positiveInteger,
  })
  .strict();

export function commandDatabaseConfig(
  database: z.infer<typeof commandDatabaseSchema>,
): ProcessDatabaseConfig {
  return {
    url: database.url,
    ...(database.limits === undefined ? {} : { limits: database.limits }),
  };
}

export function decodedCommandConfiguration<Schema extends z.ZodType>(
  variable: string,
  schema: Schema,
  environment: NodeJS.ProcessEnv,
): z.infer<Schema> {
  const encoded = environment[variable];
  if (encoded === undefined || encoded.length === 0)
    throw new Error(`${variable} is required`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(encoded);
  } catch {
    throw new Error(`${variable} must be valid JSON`);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const path = result.error.issues[0]?.path.join(".") || "value";
    throw new Error(`${variable}.${path} is invalid`);
  }
  return result.data;
}
