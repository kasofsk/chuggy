import { z } from "zod";

import { checkedBearerToken, type AccessTokenSource } from "./accessToken.ts";
import { boundedResponseBytes } from "./boundedResponse.ts";
import { checkedPositiveBound } from "./bounds.ts";

const millisecondsPerSecond = 1_000;
const clientCredentialsGrantType = "client_credentials";
const clientCredentialsTokenType = "bearer";

const clientCredentialsGrantSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
  expires_in: z.number().int().positive(),
});

const clientCredentialsRefusalCodes = [
  "invalid_request",
  "invalid_client",
  "invalid_grant",
  "unauthorized_client",
  "unsupported_grant_type",
  "invalid_scope",
] as const;

type ClientCredentialsRefusalCode =
  (typeof clientCredentialsRefusalCodes)[number];

const clientCredentialsRefusalStatuses: ReadonlySet<number> = new Set([
  400, 401,
]);

const clientCredentialsLookupCodes: ReadonlySet<ClientCredentialsRefusalCode> =
  new Set(["invalid_client"]);

const clientCredentialsRefusalSchema = z.object({
  error: z.enum(clientCredentialsRefusalCodes),
});

interface ClientCredentialsConfig {
  readonly tokenUrl: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly audience: readonly string[];
  readonly scope: readonly string[];
  readonly requestTimeoutMs: number;
  readonly responseBytesMax: number;
  readonly responseReadsMax: number;
  readonly refreshMarginMs: number;
  readonly mintCooldownMs: number;
  readonly refusalConfirmMs: number;
  readonly fetch?: typeof fetch;
  readonly currentTimeEpochMs?: () => number;
  readonly monotonicMs?: () => number;
}

interface ClientCredentialsHeld {
  readonly token: string;
  readonly replaceAtEpochMs: number;
  readonly expiresAtEpochMs: number;
}

function clientCredentialsChecked(
  config: ClientCredentialsConfig,
): ClientCredentialsConfig {
  const url = new URL(config.tokenUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new RangeError("client credentials token URL is not HTTP");
  if (url.username !== "" || url.password !== "")
    throw new RangeError("client credentials token URL carries credentials");
  if (config.clientId.length === 0 || config.clientSecret.length === 0)
    throw new RangeError("client credentials identity or secret is empty");
  checkedPositiveBound(
    config.requestTimeoutMs,
    "client credentials request timeout",
  );
  checkedPositiveBound(
    config.responseBytesMax,
    "client credentials response byte bound",
  );
  checkedPositiveBound(
    config.responseReadsMax,
    "client credentials response read bound",
  );
  checkedPositiveBound(
    config.refreshMarginMs,
    "client credentials refresh margin",
  );
  checkedPositiveBound(
    config.mintCooldownMs,
    "client credentials mint cooldown",
  );
  checkedPositiveBound(
    config.refusalConfirmMs,
    "client credentials refusal confirmation",
  );
  if (config.mintCooldownMs >= config.refreshMarginMs)
    throw new RangeError(
      "client credentials mint cooldown must be shorter than its refresh margin",
    );
  return config;
}

function clientCredentialsAuthorization(
  config: ClientCredentialsConfig,
): string {
  const encoded = [config.clientId, config.clientSecret]
    .map((part) => encodeURIComponent(part))
    .join(":");
  return `Basic ${Buffer.from(encoded, "utf8").toString("base64")}`;
}

function clientCredentialsHoldMs(
  lifetimeMs: number,
  refreshMarginMs: number,
): number {
  return lifetimeMs > refreshMarginMs
    ? lifetimeMs - refreshMarginMs
    : Math.floor(lifetimeMs / 2);
}

class ClientCredentialsRefused extends Error {
  readonly status: number;
  readonly code: ClientCredentialsRefusalCode;
  constructor(status: number, code: ClientCredentialsRefusalCode) {
    super(`client credentials grant returned ${String(status)} ${code}`);
    this.name = "ClientCredentialsRefused";
    this.status = status;
    this.code = code;
  }
}

interface ClientCredentialsRefusals {
  granted(): void;
  failed(failure: unknown, atMonotonicMs: number): unknown;
}

interface ClientCredentialsRefusalFirst {
  readonly status: number;
  readonly code: ClientCredentialsRefusalCode;
  readonly atMonotonicMs: number;
}

function clientCredentialsRefusals(
  confirmMs: number,
): ClientCredentialsRefusals {
  let first: ClientCredentialsRefusalFirst | undefined;
  const seconds = (milliseconds: number): string =>
    `${String(Math.floor(milliseconds / millisecondsPerSecond))}s`;
  return {
    granted: () => {
      first = undefined;
    },
    failed: (failure, atMonotonicMs) => {
      if (
        !(failure instanceof ClientCredentialsRefused) ||
        !clientCredentialsLookupCodes.has(failure.code)
      ) {
        first = undefined;
        return failure;
      }
      if (first?.status !== failure.status || first.code !== failure.code)
        first = { status: failure.status, code: failure.code, atMonotonicMs };
      const heldMs = atMonotonicMs - first.atMonotonicMs;
      return heldMs >= confirmMs
        ? failure
        : new Error(
            `${failure.message}, a refusal being confirmed: ${seconds(heldMs)} of ${seconds(confirmMs)}`,
          );
    },
  };
}

async function clientCredentialsAnswer(
  config: ClientCredentialsConfig,
  response: Response,
): Promise<unknown> {
  const bytes = await boundedResponseBytes(
    response,
    config.responseBytesMax,
    config.responseReadsMax,
  );
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

async function clientCredentialsRefusalCode(
  config: ClientCredentialsConfig,
  response: Response,
): Promise<ClientCredentialsRefusalCode | undefined> {
  if (!clientCredentialsRefusalStatuses.has(response.status)) {
    await response.body?.cancel();
    return undefined;
  }
  try {
    const refusal = clientCredentialsRefusalSchema.safeParse(
      await clientCredentialsAnswer(config, response),
    );
    return refusal.success ? refusal.data.error : undefined;
  } catch {
    return undefined;
  }
}

async function clientCredentialsMinted(
  config: ClientCredentialsConfig,
  transport: typeof fetch,
  atEpochMs: number,
): Promise<ClientCredentialsHeld> {
  const form = new URLSearchParams({ grant_type: clientCredentialsGrantType });
  if (config.audience.length > 0)
    form.set("audience", config.audience.join(" "));
  if (config.scope.length > 0) form.set("scope", config.scope.join(" "));
  const response = await transport(new URL(config.tokenUrl), {
    method: "POST",
    headers: {
      authorization: clientCredentialsAuthorization(config),
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (response.status !== 200) {
    const code = await clientCredentialsRefusalCode(config, response);
    throw code === undefined
      ? new Error(
          `client credentials grant returned ${String(response.status)}`,
        )
      : new ClientCredentialsRefused(response.status, code);
  }
  const grant = clientCredentialsGrantSchema.parse(
    await clientCredentialsAnswer(config, response),
  );
  if (grant.token_type.toLowerCase() !== clientCredentialsTokenType)
    throw new Error("client credentials grant is not a bearer token");
  const lifetimeMs = grant.expires_in * millisecondsPerSecond;
  if (lifetimeMs <= config.mintCooldownMs)
    throw new RangeError(
      `client credentials grant lives ${String(lifetimeMs)}ms, which this client cannot operate on while keeping a ${String(config.mintCooldownMs)}ms cooldown between grants`,
    );
  return {
    token: checkedBearerToken(grant.access_token),
    replaceAtEpochMs:
      atEpochMs + clientCredentialsHoldMs(lifetimeMs, config.refreshMarginMs),
    expiresAtEpochMs: atEpochMs + lifetimeMs,
  };
}

export function clientCredentialsMonotonicMs(): number {
  return performance.now();
}

export function clientCredentialsTokenSource(
  input: ClientCredentialsConfig,
): AccessTokenSource {
  const config = clientCredentialsChecked(input);
  const transport = config.fetch ?? fetch;
  const currentTimeEpochMs = config.currentTimeEpochMs ?? Date.now;
  const monotonicMs = config.monotonicMs ?? clientCredentialsMonotonicMs;
  let held: ClientCredentialsHeld | undefined;
  let minting: Promise<ClientCredentialsHeld> | undefined;
  let attemptedAtMonotonicMs: number | undefined;
  const refusals = clientCredentialsRefusals(config.refusalConfirmMs);
  const cooling = (): boolean =>
    attemptedAtMonotonicMs !== undefined &&
    monotonicMs() - attemptedAtMonotonicMs < config.mintCooldownMs;
  const mint = (): Promise<ClientCredentialsHeld> => {
    const inFlight = minting;
    if (inFlight !== undefined) return inFlight;
    const attemptedAt = monotonicMs();
    attemptedAtMonotonicMs = attemptedAt;
    return (minting = clientCredentialsMinted(
      config,
      transport,
      currentTimeEpochMs(),
    ).then(
      (granted) => {
        held = granted;
        minting = undefined;
        refusals.granted();
        return granted;
      },
      (failure: unknown) => {
        minting = undefined;
        throw refusals.failed(failure, attemptedAt);
      },
    ));
  };
  return {
    token: async (signal) => {
      signal.throwIfAborted();
      const current = held;
      if (
        current !== undefined &&
        currentTimeEpochMs() < current.replaceAtEpochMs
      )
        return current.token;
      if (minting === undefined && cooling()) {
        if (
          current !== undefined &&
          currentTimeEpochMs() < current.expiresAtEpochMs
        )
          return current.token;
        throw new Error("client credentials grant is within its cooldown");
      }
      const granted = await mint();
      signal.throwIfAborted();
      return granted.token;
    },
    invalidate: (refused) => {
      if (held?.token === refused) held = undefined;
    },
  };
}
