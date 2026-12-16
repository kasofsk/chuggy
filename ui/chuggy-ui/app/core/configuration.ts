import { z } from "zod";

export const consoleConfigurationPath = "/config.json";
export const consoleScopesMax = 32;

export const consoleCookieDomainCharsMax = 253;

const consoleCookieDomainPattern = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/iu;

export const consoleConfigurationSchema = z.object({
  issuer: z.url({ protocol: /^https?$/u }),
  clientId: z.string().min(1),
  audience: z.string().min(1),
  redirectUri: z.string().min(1),
  scopes: z.array(z.string().min(1)).min(1).max(consoleScopesMax),
  inviteCookieDomain: z
    .string()
    .regex(consoleCookieDomainPattern)
    .max(consoleCookieDomainCharsMax)
    .optional(),
  agreements: z.boolean().optional(),
});

export type ConsoleConfiguration = Readonly<
  z.infer<typeof consoleConfigurationSchema>
>;

export function parseConsoleConfiguration(
  value: unknown,
): ConsoleConfiguration {
  const parsed = consoleConfigurationSchema.parse(value);
  return { ...parsed, issuer: parsed.issuer.replace(/\/+$/u, "") };
}
