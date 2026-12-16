import { setTimeout as githubInstallationTokensWait } from "node:timers/promises";

import { z } from "zod";

import {
  allForgeGrantedReads,
  asForgeInstallationToken,
  forgeAppKeyOf,
  forgePermissionSets,
  type ForgeAppKey,
  type ForgeGrantedRead,
  type ForgeAppKeyVariables,
  type ForgeInstallationToken,
  type ForgeInstallationTokens,
  type ForgeTokenMinted,
  type ForgeTokenRequest,
} from "../../interpreter/forgeInstallation.ts";
import {
  runtimePreconditionAnswer,
  type RuntimePrecondition,
} from "../../interpreter/serviceRuntime.ts";
import {
  githubAppBound,
  githubAppDefaults,
  githubAppKey,
  githubAppRead,
  githubAppSend,
  githubAppState,
  type GithubAppAnswered,
  type GithubAppOptions,
  type GithubAppState,
} from "./githubAppRequest.ts";

export interface GithubInstallationTokensOptions extends GithubAppOptions {
  readonly tokenMarginMs?: number;
  readonly cachedTokensMax?: number;
  readonly tokenSettleMs?: number;
  readonly tokenSettleWait?: (ms: number) => Promise<unknown>;
}

export const githubInstallationTokensDefaults = {
  ...githubAppDefaults,
  tokenMarginMs: 60_000,
  cachedTokensMax: 256,
} as const;

export const githubInstallationTokensSettleMs = 5_000;

export function githubInstallationTokensSettled(
  options: GithubInstallationTokensOptions,
): GithubInstallationTokensOptions {
  return { ...options, tokenSettleMs: githubInstallationTokensSettleMs };
}

export type GithubInstallationTokensVariables = ForgeAppKeyVariables;

export function githubInstallationTokensOptions(
  key: ForgeAppKey,
): GithubInstallationTokensOptions {
  return {
    fetch,
    appId: key.appId,
    privateKeyPath: key.keyFile,
    apiUrl: key.apiUrl ?? githubInstallationTokensDefaults.apiUrl,
    requestTimeoutMs:
      key.requestTimeoutMs ?? githubInstallationTokensDefaults.requestTimeoutMs,
  };
}

export function githubInstallationTokensSettings(
  named: GithubInstallationTokensVariables,
  environment: Readonly<Record<string, string | undefined>>,
  positive: (name: string, fallback: number) => number,
): GithubInstallationTokensOptions | undefined {
  const key = forgeAppKeyOf(named, environment, (name) =>
    positive(name, githubInstallationTokensDefaults.requestTimeoutMs),
  );
  return key === undefined ? undefined : githubInstallationTokensOptions(key);
}

const githubMintedStatus = 201;

const githubInstallationReadStatus = 200;

const githubAccessTokenSchema = z.object({
  token: z.string().min(1),
  expires_at: z.string().min(1),
});

const githubInstallationGrantSchema = z.object({
  permissions: z.object({
    workflows: z.string().optional(),
    checks: z.string().optional(),
    statuses: z.string().optional(),
  }),
});

type GithubInstallationGrants = z.infer<
  typeof githubInstallationGrantSchema
>["permissions"];

const githubGrantedReadPermissions = {
  checks: "checks",
  commitStatuses: "statuses",
} as const satisfies Record<ForgeGrantedRead, keyof GithubInstallationGrants>;

const githubReadGrantedLevels: readonly string[] = ["read", "write"];

interface GithubInstallationTokensState {
  readonly app: GithubAppState;
  readonly tokenMarginMs: number;
  readonly cachedTokensMax: number;
  readonly cached: Map<string, GithubCachedToken>;
  readonly tokenSettleMs?: number;
  readonly tokenSettleWait: (ms: number) => Promise<unknown>;
}

interface GithubCachedToken {
  readonly token: ForgeInstallationToken;
  readonly expiresAtMs: number;
  readonly granted?: readonly ForgeGrantedRead[];
}

type GithubInstallationTokensRefused = Exclude<
  ForgeTokenMinted,
  { readonly minted: "Token" }
>;

type GithubInstallationTokensAsked =
  | {
      readonly asked: "Permissions";
      readonly permissions: Readonly<Record<string, string>>;
      readonly granted?: readonly ForgeGrantedRead[];
    }
  | {
      readonly asked: "Refused";
      readonly refused: GithubInstallationTokensRefused;
    };

const githubUnselectedStatus = 422;
const githubUnselectedMessage = "not accessible to the parent installation";

function githubInstallationTokensRefusal(
  answered: Exclude<GithubAppAnswered, { readonly answered: "Answer" }>,
): GithubInstallationTokensRefused {
  const unselected =
    answered.answered === "Denied" &&
    answered.evidence?.status === githubUnselectedStatus &&
    answered.message?.includes(githubUnselectedMessage) === true;
  return {
    minted: answered.answered,
    ...(answered.evidence === undefined ? {} : { evidence: answered.evidence }),
    ...(unselected ? { unselected: true } : {}),
  };
}

function githubInstallationTokensPath(request: ForgeTokenRequest): string {
  return `/app/installations/${encodeURIComponent(request.installation.installationId)}`;
}

function githubInstallationTokensUrl(
  own: GithubInstallationTokensState,
  request: ForgeTokenRequest,
): URL {
  return new URL(
    `${githubInstallationTokensPath(request)}/access_tokens`,
    own.app.apiUrl,
  );
}

async function githubInstallationTokensGrants(
  own: GithubInstallationTokensState,
  request: ForgeTokenRequest,
): Promise<GithubInstallationGrants | GithubInstallationTokensRefused> {
  const answered = await githubAppSend(own.app, {
    url: new URL(githubInstallationTokensPath(request), own.app.apiUrl),
    method: "GET",
    okStatus: githubInstallationReadStatus,
  });
  if (answered.answered !== "Answer")
    return githubInstallationTokensRefusal(answered);
  const read = await githubAppRead(
    own.app,
    answered.response,
    githubInstallationGrantSchema,
  );
  if (read === undefined)
    return { minted: "Unavailable", evidence: { mint: "Body" } };
  return read.permissions;
}

function githubInstallationTokensReadsNarrowed(
  request: ForgeTokenRequest,
): readonly ForgeGrantedRead[] {
  const permissions = forgePermissionSets[request.permissions];
  return allForgeGrantedReads.filter((read) => permissions[read] === "read");
}

function githubInstallationTokensPipelinesAsked(
  request: ForgeTokenRequest,
): "write" | undefined {
  return request.pipelinesAllowed === true
    ? forgePermissionSets[request.permissions].pipelines
    : undefined;
}

async function githubInstallationTokensPermissions(
  own: GithubInstallationTokensState,
  request: ForgeTokenRequest,
): Promise<GithubInstallationTokensAsked> {
  const permissions = forgePermissionSets[request.permissions];
  const spelled = {
    contents: permissions.contents,
    ...(permissions.changeProposals === undefined
      ? {}
      : { pull_requests: permissions.changeProposals }),
    ...(permissions.pipelineRuns === undefined
      ? {}
      : { actions: permissions.pipelineRuns }),
  };
  const pipelines = githubInstallationTokensPipelinesAsked(request);
  const reads = githubInstallationTokensReadsNarrowed(request);
  if (pipelines === undefined && reads.length === 0)
    return { asked: "Permissions", permissions: spelled };
  const grants = await githubInstallationTokensGrants(own, request);
  if ("minted" in grants) return { asked: "Refused", refused: grants };
  const granted = reads.filter((read) =>
    githubReadGrantedLevels.includes(
      grants[githubGrantedReadPermissions[read]] ?? "",
    ),
  );
  return {
    asked: "Permissions",
    permissions: {
      ...spelled,
      ...(pipelines !== undefined && grants.workflows === "write"
        ? { workflows: pipelines }
        : {}),
      ...Object.fromEntries(
        granted.map((read) => [githubGrantedReadPermissions[read], "read"]),
      ),
    },
    ...(reads.length === 0 ? {} : { granted }),
  };
}

function githubInstallationTokensCacheKey(request: ForgeTokenRequest): string {
  return JSON.stringify([
    request.installation.installationId,
    request.repositories === undefined
      ? null
      : [...request.repositories].sort(),
    request.permissions,
    githubInstallationTokensPipelinesAsked(request) ?? null,
  ]);
}

function githubInstallationTokensBody(
  request: ForgeTokenRequest,
  permissions: Readonly<Record<string, string>>,
): unknown {
  return {
    ...(request.repositories === undefined
      ? {}
      : { repositories: [...request.repositories] }),
    permissions,
  };
}

async function githubInstallationTokensSend(
  own: GithubInstallationTokensState,
  request: ForgeTokenRequest,
): Promise<ForgeTokenMinted> {
  const asked = await githubInstallationTokensPermissions(own, request);
  if (asked.asked === "Refused") return asked.refused;
  const answered = await githubAppSend(own.app, {
    url: githubInstallationTokensUrl(own, request),
    method: "POST",
    okStatus: githubMintedStatus,
    body: githubInstallationTokensBody(request, asked.permissions),
    refusalMessage: true,
  });
  if (answered.answered !== "Answer")
    return githubInstallationTokensRefusal(answered);
  const granted = await githubAppRead(
    own.app,
    answered.response,
    githubAccessTokenSchema,
  );
  if (granted === undefined)
    return { minted: "Unavailable", evidence: { mint: "Body" } };
  const expiresAtMs = Date.parse(granted.expires_at);
  if (!Number.isSafeInteger(expiresAtMs))
    return { minted: "Unavailable", evidence: { mint: "Expiry" } };
  return {
    minted: "Token",
    token: asForgeInstallationToken(granted.token),
    expiresAtMs,
    ...(asked.granted === undefined ? {} : { granted: asked.granted }),
  };
}

async function githubInstallationTokensFresh(
  own: GithubInstallationTokensState,
  request: ForgeTokenRequest,
): Promise<ForgeTokenMinted> {
  const minted = await githubInstallationTokensSend(own, request);
  if (minted.minted === "Token" && own.tokenSettleMs !== undefined)
    await own.tokenSettleWait(own.tokenSettleMs);
  return minted;
}

function githubInstallationTokensCached(
  own: GithubInstallationTokensState,
  key: string,
): GithubCachedToken | undefined {
  const usableUntilMs = own.app.currentTimeEpochMs() + own.tokenMarginMs;
  for (const [cachedKey, cached] of own.cached) {
    if (cached.expiresAtMs <= usableUntilMs) own.cached.delete(cachedKey);
  }
  return own.cached.get(key);
}

function githubInstallationTokensHold(
  own: GithubInstallationTokensState,
  key: string,
  held: GithubCachedToken,
): void {
  if (own.cached.size >= own.cachedTokensMax) {
    const oldest = own.cached.keys().next();
    if (!oldest.done) own.cached.delete(oldest.value);
  }
  own.cached.set(key, held);
}

function githubInstallationTokensState(
  options: GithubInstallationTokensOptions,
): GithubInstallationTokensState {
  return {
    app: githubAppState(options),
    tokenMarginMs: githubAppBound(
      options.tokenMarginMs ?? githubInstallationTokensDefaults.tokenMarginMs,
      "the token margin",
    ),
    cachedTokensMax: githubAppBound(
      options.cachedTokensMax ??
        githubInstallationTokensDefaults.cachedTokensMax,
      "the tokens held",
    ),
    cached: new Map(),
    ...(options.tokenSettleMs === undefined
      ? {}
      : {
          tokenSettleMs: githubAppBound(
            options.tokenSettleMs,
            "the token settling",
          ),
        }),
    tokenSettleWait: options.tokenSettleWait ?? githubInstallationTokensWait,
  };
}

export function githubInstallationTokens(
  options: GithubInstallationTokensOptions,
): ForgeInstallationTokens {
  const own = githubInstallationTokensState(options);
  return {
    mint: async (request) => {
      if (
        request.repositories !== undefined &&
        request.repositories.length === 0
      )
        throw new RangeError("github tokens: a mint names no repository");
      if (request.unheld === true)
        return githubInstallationTokensFresh(own, request);
      const key = githubInstallationTokensCacheKey(request);
      const held = githubInstallationTokensCached(own, key);
      if (held !== undefined) return { minted: "Token", ...held };
      const minted = await githubInstallationTokensFresh(own, request);
      if (minted.minted === "Token")
        githubInstallationTokensHold(own, key, {
          token: minted.token,
          expiresAtMs: minted.expiresAtMs,
          ...(minted.granted === undefined ? {} : { granted: minted.granted }),
        });
      return minted;
    },
  };
}

export function githubInstallationTokensPrecondition(
  options: GithubInstallationTokensOptions,
): RuntimePrecondition {
  const own = githubInstallationTokensState(options);
  return {
    name: "forge-app-key-usable",
    check: async (signal) => {
      signal.throwIfAborted();
      const usable = await githubAppKey(own.app).then(
        () => true,
        () => false,
      );
      return runtimePreconditionAnswer(
        usable,
        "the forge app key this deployment names is not a readable RSA private key",
      );
    },
  };
}
