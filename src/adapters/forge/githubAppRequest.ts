import { open } from "node:fs/promises";
import { createPrivateKey, type KeyObject } from "node:crypto";

import { SignJWT } from "jose";
import { z } from "zod";

import type { CredentialMintEvidence } from "../../interpreter/repositoryReadEvidence.ts";
import { githubResponseTextOf } from "./githubResponse.ts";

export interface GithubRequestOptions {
  readonly fetch: typeof fetch;
  readonly apiUrl?: string;
  readonly requestTimeoutMs?: number;
  readonly responseBytesMax?: number;
}

export interface GithubAppOptions extends GithubRequestOptions {
  readonly appId: string;
  readonly privateKeyPath: string;
  readonly privateKeyBytesMax?: number;
  readonly currentTimeEpochMs?: () => number;
}

export const githubAppDefaults = {
  apiUrl: "https://api.github.com",
  requestTimeoutMs: 30_000,
  responseBytesMax: 1_048_576,
  privateKeyBytesMax: 16_384,
} as const;

const githubAcceptMediaType = "application/vnd.github+json";
const githubRequestMediaType = "application/json";

const githubApiVersion = "2022-11-28";

const githubUserAgent = "chuggy-api";

const githubAppJwtAlgorithm = "RS256";

const githubAppKeyType = "rsa";

const githubAppJwtBackdateSecs = 60;

const githubAppJwtLifetimeSecs = 540;

const githubRefusalSchema = z.object({ message: z.string() });

const githubDeniedStatuses: readonly number[] = [401, 403, 404, 422];

function githubThrottled(response: Response): boolean {
  return (
    response.status === 403 &&
    (response.headers.get("x-ratelimit-remaining") === "0" ||
      response.headers.has("retry-after"))
  );
}

const millisecondsPerSecond = 1_000;

export interface GithubRequestBounds {
  readonly requestFetch: typeof fetch;
  readonly apiUrl: string;
  readonly requestTimeoutMs: number;
  readonly responseBytesMax: number;
}

export interface GithubAppState extends GithubRequestBounds {
  readonly appId: string;
  readonly privateKeyPath: string;
  readonly privateKeyBytesMax: number;
  readonly currentTimeEpochMs: () => number;
}

export function githubAppBound(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new RangeError(`github app: ${what} is not a positive bound`);
  return value;
}

function githubAppApiUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new RangeError("github app: the API URL is not HTTP");
  if (url.username !== "" || url.password !== "")
    throw new RangeError("github app: the API URL carries credentials");
  return url.toString();
}

export function githubRequestBounds(
  options: GithubRequestOptions,
): GithubRequestBounds {
  return {
    requestFetch: options.fetch,
    apiUrl: githubAppApiUrl(options.apiUrl ?? githubAppDefaults.apiUrl),
    requestTimeoutMs: githubAppBound(
      options.requestTimeoutMs ?? githubAppDefaults.requestTimeoutMs,
      "the request timeout",
    ),
    responseBytesMax: githubAppBound(
      options.responseBytesMax ?? githubAppDefaults.responseBytesMax,
      "the response bound",
    ),
  };
}

export function githubAppState(options: GithubAppOptions): GithubAppState {
  if (options.appId.length === 0)
    throw new RangeError("github app: the app id is empty");
  if (options.privateKeyPath.length === 0)
    throw new RangeError("github app: the private key path is empty");
  return {
    ...githubRequestBounds(options),
    appId: options.appId,
    privateKeyPath: options.privateKeyPath,
    privateKeyBytesMax: githubAppBound(
      options.privateKeyBytesMax ?? githubAppDefaults.privateKeyBytesMax,
      "the private key bound",
    ),
    currentTimeEpochMs: options.currentTimeEpochMs ?? Date.now,
  };
}

export async function githubSecretText(
  path: string,
  bytesMax: number,
): Promise<string> {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(bytesMax + 1);
    const read = await handle.read(buffer, 0, buffer.length, 0);
    if (read.bytesRead > bytesMax)
      throw new RangeError("github app: a secret file passed its bound");
    return buffer.subarray(0, read.bytesRead).toString("utf8");
  } finally {
    await handle.close().catch(() => undefined);
  }
}

export async function githubAppKey(
  own: Pick<GithubAppState, "privateKeyPath" | "privateKeyBytesMax">,
): Promise<KeyObject> {
  const key = createPrivateKey(
    await githubSecretText(own.privateKeyPath, own.privateKeyBytesMax),
  );
  if (key.asymmetricKeyType !== githubAppKeyType)
    throw new RangeError("github app: the private key is not an RSA key");
  return key;
}

async function githubAppJwt(
  own: GithubAppState,
  key: KeyObject,
): Promise<string> {
  const issuedAtSecs =
    Math.floor(own.currentTimeEpochMs() / millisecondsPerSecond) -
    githubAppJwtBackdateSecs;
  return new SignJWT({})
    .setProtectedHeader({ alg: githubAppJwtAlgorithm })
    .setIssuer(own.appId)
    .setIssuedAt(issuedAtSecs)
    .setExpirationTime(issuedAtSecs + githubAppJwtLifetimeSecs)
    .sign(key);
}

export type GithubAppAnswered =
  | { readonly answered: "Answer"; readonly response: Response }
  | {
      readonly answered: "Denied";
      readonly evidence?: CredentialMintEvidence;
      readonly message?: string;
    }
  | {
      readonly answered: "Unavailable";
      readonly evidence?: CredentialMintEvidence;
    };

export interface GithubAppRequest {
  readonly url: URL;
  readonly method: "GET" | "POST";
  readonly okStatus: number;
  readonly body?: unknown;
  readonly refusalMessage?: true;
}

interface GithubRequestHeaders {
  readonly accept: string;
  readonly authorization?: string;
}

async function githubSend(
  own: GithubRequestBounds,
  request: GithubAppRequest,
  headers: GithubRequestHeaders,
): Promise<GithubAppAnswered> {
  let response: Response;
  try {
    response = await own.requestFetch(request.url, {
      method: request.method,
      headers: {
        ...headers,
        "content-type": githubRequestMediaType,
        "user-agent": githubUserAgent,
        "x-github-api-version": githubApiVersion,
      },
      ...(request.body === undefined
        ? {}
        : { body: JSON.stringify(request.body) }),
      redirect: "error",
      signal: AbortSignal.timeout(own.requestTimeoutMs),
    });
  } catch {
    return { answered: "Unavailable", evidence: { mint: "Request" } };
  }
  if (response.status === request.okStatus)
    return { answered: "Answer", response };
  const throttled = githubThrottled(response);
  if (!githubDeniedStatuses.includes(response.status) || throttled) {
    await response.body?.cancel().catch(() => undefined);
    return {
      answered: "Unavailable",
      evidence: {
        mint: throttled ? "Throttle" : "Status",
        status: response.status,
      },
    };
  }
  return githubSendDenied(own, request, response);
}

async function githubSendDenied(
  own: GithubRequestBounds,
  request: GithubAppRequest,
  response: Response,
): Promise<GithubAppAnswered> {
  const evidence = { mint: "Status", status: response.status } as const;
  if (request.refusalMessage !== true) {
    await response.body?.cancel().catch(() => undefined);
    return { answered: "Denied", evidence };
  }
  const refusal = await githubAppRead(own, response, githubRefusalSchema);
  return refusal === undefined
    ? { answered: "Denied", evidence }
    : { answered: "Denied", evidence, message: refusal.message };
}

export function githubBearerSend(
  own: GithubRequestBounds,
  request: GithubAppRequest,
  bearer: string,
): Promise<GithubAppAnswered> {
  return githubSend(own, request, {
    accept: githubAcceptMediaType,
    authorization: `Bearer ${bearer}`,
  });
}

export function githubPublicSend(
  own: GithubRequestBounds,
  request: GithubAppRequest,
): Promise<GithubAppAnswered> {
  return githubSend(own, request, { accept: githubAcceptMediaType });
}

export function githubWebSend(
  own: GithubRequestBounds,
  request: GithubAppRequest,
): Promise<GithubAppAnswered> {
  return githubSend(own, request, { accept: githubRequestMediaType });
}

export async function githubAppSend(
  own: GithubAppState,
  request: GithubAppRequest,
): Promise<GithubAppAnswered> {
  let bearer: string;
  try {
    bearer = await githubAppJwt(own, await githubAppKey(own));
  } catch {
    return { answered: "Unavailable", evidence: { mint: "Key" } };
  }
  return githubBearerSend(own, request, bearer);
}

export async function githubAppRead<T>(
  own: Pick<GithubRequestBounds, "responseBytesMax">,
  response: Response,
  schema: z.ZodType<T>,
): Promise<T | undefined> {
  try {
    return schema.parse(
      JSON.parse(
        await githubResponseTextOf(
          response,
          own.responseBytesMax,
          "github app",
        ),
      ),
    );
  } catch {
    return undefined;
  }
}
