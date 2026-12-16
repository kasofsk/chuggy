import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";

import { oidcPrincipal } from "../../interpreter/nativeWeb.ts";
import type { PrincipalAuthentication } from "./server.ts";

export interface OidcAuthenticationConfig {
  readonly issuer: string;
  readonly audience: string;
  readonly formerAudiences?: readonly string[];
  readonly algorithms: readonly string[];
  readonly discoveryTimeoutMs: number;
  readonly jwksTimeoutMs: number;
}

const discoverySchema = z.object({
  issuer: z.string(),
  jwks_uri: z.string(),
});

const millisecondsPerSecond = 1_000;

export const oidcInvalidTokenCodes = new Set([
  "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JWKS_MULTIPLE_MATCHING_KEYS",
  "ERR_JWKS_NO_MATCHING_KEY",
  "ERR_JWS_INVALID",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED",
  "ERR_JWT_EXPIRED",
  "ERR_JWT_INVALID",
]);

function oidcInvalidToken(failure: unknown): boolean {
  if (typeof failure !== "object" || failure === null) return false;
  if (!("code" in failure)) return false;
  const code: unknown = failure.code;
  return typeof code === "string" && oidcInvalidTokenCodes.has(code);
}

function oidcUsableSubject(subject: unknown): subject is string {
  return typeof subject === "string" && subject !== "";
}

export const oidcVerifiableAlgorithms = new Set([
  "EdDSA",
  "ES256",
  "ES384",
  "ES512",
  "Ed25519",
  "PS256",
  "PS384",
  "PS512",
  "RS256",
  "RS384",
  "RS512",
]);

function positiveDuration(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError(`${what} must be a positive integer`);
  return value;
}

function secureUrl(value: string, what: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "")
    throw new RangeError(`${what} must be an HTTPS URL without credentials`);
  return url;
}

export type OidcFormerAudiencesRead =
  | { readonly read: "Audiences"; readonly audiences: readonly string[] }
  | { readonly read: "Refused"; readonly why: string };

export function oidcFormerAudiencesRead(
  text: string | undefined,
): OidcFormerAudiencesRead {
  if (text === undefined || text.trim().length === 0)
    return { read: "Audiences", audiences: [] };
  const audiences = text.split(",").map((audience) => audience.trim());
  if (audiences.includes(""))
    return { read: "Refused", why: "names an empty audience" };
  return { read: "Audiences", audiences };
}

function oidcAudiences(config: OidcAuthenticationConfig): string | string[] {
  const former = config.formerAudiences ?? [];
  return former.length === 0 ? config.audience : [config.audience, ...former];
}

function oidcAcceptedFormerOnly(
  config: OidcAuthenticationConfig,
  aud: string | string[] | undefined,
): boolean {
  const former = config.formerAudiences ?? [];
  const named = aud === undefined ? [] : typeof aud === "string" ? [aud] : aud;
  return (
    named.some((audience) => former.includes(audience)) &&
    !named.includes(config.audience)
  );
}

export function oidcConfigurationChecked(
  config: OidcAuthenticationConfig,
): OidcAuthenticationConfig {
  const issuer = secureUrl(config.issuer, "OIDC issuer");
  if (issuer.search !== "" || issuer.hash !== "")
    throw new RangeError("OIDC issuer must not contain a query or fragment");
  if (config.audience.length === 0)
    throw new RangeError("OIDC audience is empty");
  for (const former of config.formerAudiences ?? []) {
    if (former.length === 0)
      throw new RangeError("OIDC former audience is empty");
    if (former === config.audience)
      throw new RangeError("OIDC former audience is the audience itself");
  }
  if (config.algorithms.length === 0)
    throw new RangeError("OIDC algorithms are empty");
  const refused = config.algorithms.filter(
    (algorithm) => !oidcVerifiableAlgorithms.has(algorithm),
  );
  if (refused.length > 0)
    throw new RangeError(
      `OIDC algorithms must verify with a published key: ${refused
        .map((algorithm) => JSON.stringify(algorithm))
        .join(",")}`,
    );
  positiveDuration(config.discoveryTimeoutMs, "OIDC discovery timeout");
  positiveDuration(config.jwksTimeoutMs, "OIDC JWKS timeout");
  return config;
}

function discoveryUrl(issuer: string): URL {
  const url = new URL(issuer);
  url.pathname = `${url.pathname.replace(/\/$/u, "")}/.well-known/openid-configuration`;
  return url;
}

async function discoverJwks(
  config: OidcAuthenticationConfig,
  fetcher: typeof fetch,
): Promise<URL> {
  const response = await fetcher(discoveryUrl(config.issuer), {
    signal: AbortSignal.timeout(config.discoveryTimeoutMs),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error("OIDC discovery failed");
  const discovered = discoverySchema.parse(await response.json());
  if (discovered.issuer !== config.issuer)
    throw new Error("OIDC discovery returned a different issuer");
  return secureUrl(discovered.jwks_uri, "OIDC JWKS URI");
}

export async function oidcAuthentication(
  input: OidcAuthenticationConfig,
  fetcher: typeof fetch = fetch,
): Promise<PrincipalAuthentication> {
  const config = oidcConfigurationChecked(input);
  const jwks = createRemoteJWKSet(await discoverJwks(config, fetcher), {
    timeoutDuration: config.jwksTimeoutMs,
  });
  return {
    authenticateBearer: async (token) => {
      let verified;
      try {
        verified = await jwtVerify(token, jwks, {
          issuer: config.issuer,
          audience: oidcAudiences(config),
          algorithms: [...config.algorithms],
          requiredClaims: ["sub"],
        });
      } catch (failure) {
        return {
          authenticated: oidcInvalidToken(failure)
            ? "InvalidToken"
            : "AuthorityUnavailable",
        };
      }
      const subject = verified.payload.sub;
      if (!oidcUsableSubject(subject)) return { authenticated: "InvalidToken" };
      const expiry = verified.payload.exp;
      return {
        authenticated: "Bearer",
        bearer: {
          principal: oidcPrincipal(config.issuer, subject),
          ...(oidcAcceptedFormerOnly(config, verified.payload.aud)
            ? { viaFormerAudience: true as const }
            : {}),
          ...(expiry === undefined
            ? {}
            : { expiresAtMs: expiry * millisecondsPerSecond }),
        },
      };
    },
  };
}
