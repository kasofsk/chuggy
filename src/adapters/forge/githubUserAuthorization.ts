import { z } from "zod";

import { forgeAuthorizationAccountsAnsweredMax } from "../../contract/http.ts";
import type {
  ForgeAuthorizationGrant,
  ForgeMembershipRead,
  ForgeUser,
  ForgeUserAuthorization,
  ForgeUserAuthorized,
  ForgeUserInstallation,
} from "../../interpreter/forgeAuthorization.ts";
import type { ForgeApps } from "../../interpreter/forgeDirectory.ts";
import {
  allForgeAccountKinds,
  asForgeAccount,
  asForgeAccountId,
  asForgeInstallationId,
} from "../../interpreter/forgeInstallation.ts";
import { githubOAuthPaths } from "./githubApp.ts";
import {
  githubAppBound,
  githubAppRead,
  githubBearerSend,
  githubRequestBounds,
  githubSecretText,
  githubWebSend,
  type GithubAppAnswered,
  type GithubRequestBounds,
  type GithubRequestOptions,
} from "./githubAppRequest.ts";

export interface GithubUserAuthorizationOptions extends GithubRequestOptions {
  readonly app: ForgeApps;
  readonly appId: string;
  readonly clientSecretPath: string;
  readonly clientSecretBytesMax?: number;
  readonly installationsMax?: number;
  readonly credentialsRefused?: () => void;
}

export function githubCredentialsRefusedDefault(): void {
  process.stderr.write(
    "github user authorization: the forge refused the portal app's client id and secret\n",
  );
}

export const githubUserAuthorizationDefaults = {
  clientSecretBytesMax: 1_024,
  installationsMax: forgeAuthorizationAccountsAnsweredMax,
  pageSize: 100,
} as const;

const githubAnsweredStatus = 200;

const githubCredentialsRefusedError = "incorrect_client_credentials";

const githubRedemptionSchema = z.object({
  access_token: z.string().min(1).optional(),
  error: z.string().optional(),
});

const githubUserSchema = z.object({
  id: z.number().int().positive(),
  login: z.string().min(1),
});

const githubUserInstallationsSchema = z.object({
  total_count: z.number().int().nonnegative(),
  installations: z.array(
    z.object({
      id: z.number().int().positive(),
      app_id: z.number().int().positive(),
      account: z.object({
        id: z.number().int().positive(),
        login: z.string().min(1),
        type: z.enum(allForgeAccountKinds),
      }),
    }),
  ),
});

type GithubUserInstallationRow = z.infer<
  typeof githubUserInstallationsSchema
>["installations"][number];

const githubMembershipSchema = z.object({
  state: z.string(),
  role: z.string(),
  organization: z.object({ id: z.number().int().positive() }),
});

interface GithubUserAuthorizationState {
  readonly bounds: GithubRequestBounds;
  readonly app: ForgeApps;
  readonly appId: string;
  readonly clientSecretPath: string;
  readonly clientSecretBytesMax: number;
  readonly installationsMax: number;
  readonly pageSize: number;
  readonly credentialsRefused: () => void;
}

type GithubRead<T> =
  | { readonly read: "Answer"; readonly value: T }
  | { readonly read: "Refused" }
  | { readonly read: "Unavailable" };

async function githubUserRead<T>(
  own: GithubUserAuthorizationState,
  url: URL,
  token: string,
  schema: z.ZodType<T>,
): Promise<GithubRead<T>> {
  const answered = await githubBearerSend(
    own.bounds,
    { url, method: "GET", okStatus: githubAnsweredStatus },
    token,
  );
  return githubAnswerRead(own, answered, schema);
}

async function githubAnswerRead<T>(
  own: GithubUserAuthorizationState,
  answered: GithubAppAnswered,
  schema: z.ZodType<T>,
): Promise<GithubRead<T>> {
  if (answered.answered === "Denied") return { read: "Refused" };
  if (answered.answered === "Unavailable") return { read: "Unavailable" };
  const value = await githubAppRead(own.bounds, answered.response, schema);
  return value === undefined
    ? { read: "Unavailable" }
    : { read: "Answer", value };
}

type GithubClientSecretRead =
  | { readonly read: "Secret"; readonly secret: string }
  | { readonly read: "Absent" }
  | { readonly read: "Unreadable" };

async function githubClientSecretRead(
  own: Pick<
    GithubUserAuthorizationState,
    "clientSecretPath" | "clientSecretBytesMax"
  >,
): Promise<GithubClientSecretRead> {
  let text: string;
  try {
    text = await githubSecretText(
      own.clientSecretPath,
      own.clientSecretBytesMax,
    );
  } catch (error: unknown) {
    return (error as { readonly code?: unknown }).code === "ENOENT"
      ? { read: "Absent" }
      : { read: "Unreadable" };
  }
  const secret = text.trim();
  return secret.length === 0 ? { read: "Absent" } : { read: "Secret", secret };
}

async function githubRedeemed(
  own: GithubUserAuthorizationState,
  grant: ForgeAuthorizationGrant,
): Promise<GithubRead<string>> {
  const described = await own.app.app();
  if (described.described !== "App") return { read: "Unavailable" };
  const secret = await githubClientSecretRead(own);
  if (secret.read !== "Secret") return { read: "Unavailable" };
  const read = await githubAnswerRead(
    own,
    await githubWebSend(own.bounds, {
      url: new URL(githubOAuthPaths.token, described.app.authorizeUrl),
      method: "POST",
      okStatus: githubAnsweredStatus,
      body: {
        client_id: described.app.clientId,
        client_secret: secret.secret,
        code: grant.code,
        redirect_uri: grant.redirectUri,
        code_verifier: grant.codeVerifier,
      },
    }),
    githubRedemptionSchema,
  );
  if (read.read !== "Answer") return read;
  if (read.value.access_token !== undefined)
    return { read: "Answer", value: read.value.access_token };
  if (read.value.error === githubCredentialsRefusedError) {
    own.credentialsRefused();
    return { read: "Unavailable" };
  }
  return read.value.error === undefined
    ? { read: "Unavailable" }
    : { read: "Refused" };
}

function githubUserInstallationsUrl(
  own: GithubUserAuthorizationState,
  page: number,
): URL {
  const url = new URL("/user/installations", own.bounds.apiUrl);
  url.searchParams.set("per_page", String(own.pageSize));
  url.searchParams.set("page", String(page));
  return url;
}

interface GithubUserInstallationRows {
  readonly rows: readonly GithubUserInstallationRow[];
  readonly truncated: boolean;
}

async function githubUserInstallationRows(
  own: GithubUserAuthorizationState,
  token: string,
): Promise<GithubRead<GithubUserInstallationRows>> {
  const rows: GithubUserInstallationRow[] = [];
  let total = 0;
  for (let page = 1; rows.length < own.installationsMax; page += 1) {
    const read = await githubUserRead(
      own,
      githubUserInstallationsUrl(own, page),
      token,
      githubUserInstallationsSchema,
    );
    if (read.read !== "Answer") return read;
    total = read.value.total_count;
    rows.push(...read.value.installations);
    if (read.value.installations.length < own.pageSize) break;
  }
  const kept = rows.slice(0, own.installationsMax);
  return {
    read: "Answer",
    value: {
      rows: kept.filter((row) => String(row.app_id) === own.appId),
      truncated: total > kept.length,
    },
  };
}

async function githubMembership(
  own: GithubUserAuthorizationState,
  token: string,
  organization: string,
): Promise<ForgeMembershipRead> {
  const read = await githubUserRead(
    own,
    new URL(
      `/user/memberships/orgs/${encodeURIComponent(organization)}`,
      own.bounds.apiUrl,
    ),
    token,
    githubMembershipSchema,
  );
  if (read.read !== "Answer") return { read: read.read };
  return {
    read: "Membership",
    organizationId: asForgeAccountId(String(read.value.organization.id)),
    active: read.value.state === "active",
    owner: read.value.role === "admin",
  };
}

async function githubUserInstallation(
  own: GithubUserAuthorizationState,
  token: string,
  row: GithubUserInstallationRow,
): Promise<ForgeUserInstallation> {
  const of = {
    installationId: asForgeInstallationId(String(row.id)),
    account: asForgeAccount(row.account.login),
    accountId: asForgeAccountId(String(row.account.id)),
  };
  return row.account.type === "User"
    ? { ...of, accountKind: "User" }
    : {
        ...of,
        accountKind: "Organization",
        membership: await githubMembership(own, token, of.account),
      };
}

async function githubReached(
  own: GithubUserAuthorizationState,
  token: string,
): Promise<ForgeUserAuthorized> {
  const user = await githubUserRead(
    own,
    new URL("/user", own.bounds.apiUrl),
    token,
    githubUserSchema,
  );
  if (user.read !== "Answer") return { authorized: "Spent" };
  const listed = await githubUserInstallationRows(own, token);
  if (listed.read !== "Answer") return { authorized: "Spent" };
  try {
    const person: ForgeUser = {
      id: asForgeAccountId(String(user.value.id)),
      login: asForgeAccount(user.value.login),
    };
    const installations: ForgeUserInstallation[] = [];
    for (const row of listed.value.rows)
      installations.push(await githubUserInstallation(own, token, row));
    return {
      authorized: "User",
      user: person,
      installations,
      truncated: listed.value.truncated,
    };
  } catch {
    return { authorized: "Spent" };
  }
}

export function githubUserAuthorization(
  options: GithubUserAuthorizationOptions,
): ForgeUserAuthorization {
  if (options.appId.length === 0)
    throw new RangeError("github user authorization: the app id is empty");
  if (options.clientSecretPath.length === 0)
    throw new RangeError("github user authorization: the secret path is empty");
  const installationsMax = githubAppBound(
    options.installationsMax ??
      githubUserAuthorizationDefaults.installationsMax,
    "the installations answered",
  );
  const own: GithubUserAuthorizationState = {
    bounds: githubRequestBounds(options),
    app: options.app,
    appId: options.appId,
    clientSecretPath: options.clientSecretPath,
    clientSecretBytesMax: githubAppBound(
      options.clientSecretBytesMax ??
        githubUserAuthorizationDefaults.clientSecretBytesMax,
      "the client secret bound",
    ),
    installationsMax,
    pageSize: Math.min(
      installationsMax,
      githubUserAuthorizationDefaults.pageSize,
    ),
    credentialsRefused:
      options.credentialsRefused ?? githubCredentialsRefusedDefault,
  };
  return {
    authorized: async (grant) => {
      const token = await githubRedeemed(own, grant);
      if (token.read !== "Answer") return { authorized: token.read };
      return githubReached(own, token.value);
    },
  };
}

export async function githubClientSecretPresence(
  options: Pick<
    GithubUserAuthorizationOptions,
    "clientSecretPath" | "clientSecretBytesMax"
  >,
): Promise<"Present" | "Absent" | "Unreadable"> {
  const read = await githubClientSecretRead({
    clientSecretPath: options.clientSecretPath,
    clientSecretBytesMax:
      options.clientSecretBytesMax ??
      githubUserAuthorizationDefaults.clientSecretBytesMax,
  });
  return read.read === "Secret" ? "Present" : read.read;
}
