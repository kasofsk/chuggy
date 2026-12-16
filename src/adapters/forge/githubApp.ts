import { z } from "zod";

import {
  asForgeAccountId,
  asForgeInstallationId,
  type ForgeInstallationId,
} from "../../interpreter/forgeInstallation.ts";
import type {
  ForgeAccountInstallationRead,
  ForgeAppDescribed,
  ForgeApps,
  ForgeInstallationAccount,
  ForgeInstallationDirectory,
  ForgeInstallationPermissionsRead,
} from "../../interpreter/forgeDirectory.ts";
import {
  githubAppRead,
  githubAppSend,
  githubAppState,
  type GithubAppOptions,
  type GithubAppState,
} from "./githubAppRequest.ts";

const githubAppReadStatus = 200;

const githubAppInstallPath = "installations/new";

export const githubOAuthPaths = {
  authorize: "/login/oauth/authorize",
  token: "/login/oauth/access_token",
} as const;

const githubAppSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  html_url: z.string().min(1),
  client_id: z.string().min(1),
});

const githubAccountInstallationSchema = z.object({
  id: z.number().int().positive(),
  app_id: z.number().int().positive(),
  account: z.object({ id: z.number().int().positive() }),
});

const githubPermissionLevels = ["read", "write", "admin"] as const;

type GithubPermissionLevel = (typeof githubPermissionLevels)[number];

const githubPermissionsSchema = z.record(
  z.string(),
  z.enum(githubPermissionLevels),
);

type GithubPermissions = z.infer<typeof githubPermissionsSchema>;

const githubAppPermissionsSchema = z.object({
  permissions: githubPermissionsSchema,
});

const githubInstallationPermissionsSchema = z.object({
  app_id: z.number().int().positive(),
  html_url: z.string().min(1),
  permissions: githubPermissionsSchema,
});

function githubWebUrl(htmlUrl: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(htmlUrl);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  if (url.username !== "" || url.password !== "") return undefined;
  return url;
}

function githubAppWebUrls(
  htmlUrl: string,
): { readonly installUrl: string; readonly authorizeUrl: string } | undefined {
  const url = githubWebUrl(htmlUrl);
  if (url === undefined) return undefined;
  if (url.search !== "" || url.hash !== "") return undefined;
  return {
    installUrl: new URL(
      githubAppInstallPath,
      url.pathname.endsWith("/") ? url : new URL(`${url.pathname}/`, url),
    ).toString(),
    authorizeUrl: new URL(githubOAuthPaths.authorize, url.origin).toString(),
  };
}

export function githubApps(options: GithubAppOptions): ForgeApps {
  const own = githubAppState(options);
  let described: ForgeAppDescribed | undefined;
  return {
    app: async () => {
      if (described !== undefined) return described;
      const answered = await githubAppSend(own, {
        url: new URL("/app", own.apiUrl),
        method: "GET",
        okStatus: githubAppReadStatus,
      });
      if (answered.answered !== "Answer") return { described: "Unavailable" };
      const read = await githubAppRead(own, answered.response, githubAppSchema);
      const urls =
        read === undefined ? undefined : githubAppWebUrls(read.html_url);
      if (read === undefined || urls === undefined)
        return { described: "Unavailable" };
      described = {
        described: "App",
        app: {
          id: String(read.id),
          slug: read.slug,
          clientId: read.client_id,
          ...urls,
        },
      };
      return described;
    },
  };
}

function githubAccountInstallationUrl(
  own: GithubAppState,
  account: ForgeInstallationAccount,
): URL {
  const collection = account.accountKind === "User" ? "users" : "orgs";
  return new URL(
    `/${collection}/${encodeURIComponent(account.account)}/installation`,
    own.apiUrl,
  );
}

async function githubAccountInstallationRead(
  own: GithubAppState,
  account: ForgeInstallationAccount,
): Promise<ForgeAccountInstallationRead> {
  const answered = await githubAppSend(own, {
    url: githubAccountInstallationUrl(own, account),
    method: "GET",
    okStatus: githubAppReadStatus,
  });
  if (answered.answered === "Denied") return { read: "Missing" };
  if (answered.answered === "Unavailable") return { read: "Unavailable" };
  const read = await githubAppRead(
    own,
    answered.response,
    githubAccountInstallationSchema,
  );
  if (read === undefined) return { read: "Unavailable" };
  if (String(read.app_id) !== own.appId) return { read: "Missing" };
  return {
    read: "Installation",
    installationId: asForgeInstallationId(String(read.id)),
    accountId: asForgeAccountId(String(read.account.id)),
  };
}

function githubPermissionsBehind(
  requested: GithubPermissions,
  granted: GithubPermissions,
): boolean {
  const held = new Map<string, GithubPermissionLevel>(Object.entries(granted));
  return Object.entries(requested).some(([name, level]) => {
    const holding = held.get(name);
    const holdingRank =
      holding === undefined ? -1 : githubPermissionLevels.indexOf(holding);
    return holdingRank < githubPermissionLevels.indexOf(level);
  });
}

async function githubAppSchemaRead<T>(
  own: GithubAppState,
  url: URL,
  schema: z.ZodType<T>,
): Promise<
  | { readonly read: "Answer"; readonly value: T }
  | { readonly read: "Denied" }
  | { readonly read: "Unavailable" }
> {
  const answered = await githubAppSend(own, {
    url,
    method: "GET",
    okStatus: githubAppReadStatus,
  });
  if (answered.answered === "Denied") return { read: "Denied" };
  if (answered.answered === "Unavailable") return { read: "Unavailable" };
  const value = await githubAppRead(own, answered.response, schema);
  return value === undefined
    ? { read: "Unavailable" }
    : { read: "Answer", value };
}

async function githubInstallationPermissionsRead(
  own: GithubAppState,
  installationId: ForgeInstallationId,
): Promise<ForgeInstallationPermissionsRead> {
  const installation = await githubAppSchemaRead(
    own,
    new URL(
      `/app/installations/${encodeURIComponent(installationId)}`,
      own.apiUrl,
    ),
    githubInstallationPermissionsSchema,
  );
  if (installation.read !== "Answer") return installation;
  if (String(installation.value.app_id) !== own.appId)
    return { read: "Denied" };
  const settingsUrl = githubWebUrl(installation.value.html_url);
  if (settingsUrl === undefined) return { read: "Unavailable" };
  const app = await githubAppSchemaRead(
    own,
    new URL("/app", own.apiUrl),
    githubAppPermissionsSchema,
  );
  if (app.read !== "Answer") return { read: "Unavailable" };
  return {
    read: "Permissions",
    permissions: githubPermissionsBehind(
      app.value.permissions,
      installation.value.permissions,
    )
      ? "Behind"
      : "Current",
    settingsUrl: settingsUrl.toString(),
  };
}

export function githubInstallationDirectory(
  options: GithubAppOptions,
): ForgeInstallationDirectory {
  const own = githubAppState(options);
  return {
    accountInstallation: (account) =>
      githubAccountInstallationRead(own, account),
    installationPermissions: (installationId) =>
      githubInstallationPermissionsRead(own, installationId),
  };
}
