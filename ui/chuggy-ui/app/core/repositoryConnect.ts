import type {
  ForgeAppResponse,
  ForgeInstallationResponse,
  ForgeRepositoriesResponse,
  ForgeRepositoryResponse,
} from "../../../../src/contract/responses.ts";
import { forgeApps } from "../../../../src/contract/rosters.ts";
import type { ForgeAppName } from "../../../../src/contract/rosters.ts";

import type { ApiPorts, ApiResult } from "./apiRequest.ts";
import {
  apiForgeInstallationPermissions,
  apiForgeInstallationRepositories,
  apiForgeInstallations,
} from "./apiRoutes.ts";
import type { Copy } from "./copy.ts";
import {
  forgeInstallSuggestedUrl,
  forgeInstallUrl,
} from "./forgeInstallation.ts";
import type { ForgePress } from "./forgePress.ts";

export interface RepositoryNamed {
  readonly owner: string;
  readonly name: string;
}

export function repositoryNamedLabel(named: RepositoryNamed): string {
  return `${named.owner}/${named.name}`;
}

const repositoryNamedOwner = /^[A-Za-z0-9_-]+$/u;
const repositoryNamedName = /^[A-Za-z0-9_.-]+$/u;

export function repositoryConnectNamed(
  text: string,
): RepositoryNamed | undefined {
  const path = text
    .trim()
    .replace(/^[a-z+]+:\/\//iu, "")
    .replace(/^[^@/\s]+@([^:/\s]+):/u, "$1/")
    .replace(/\/+$/u, "")
    .replace(/\.git$/iu, "");
  const segments = path.split("/");
  const hosted = segments[0]?.includes(".") === true;
  const parts = hosted ? segments.slice(1) : segments;
  const [owner, name] = parts;
  if (parts.length !== 2 || owner === undefined || name === undefined)
    return undefined;
  return repositoryNamedOwner.test(owner) &&
    repositoryNamedName.test(name) &&
    name !== "." &&
    name !== ".."
    ? { owner, name }
    : undefined;
}

function repositoryNamedKey(named: RepositoryNamed): string {
  return repositoryNamedLabel(named).toLowerCase();
}

export function repositoryNamedSame(
  one: RepositoryNamed,
  other: RepositoryNamed,
): boolean {
  return repositoryNamedKey(one) === repositoryNamedKey(other);
}

function repositoryConnectEntry(
  listed: readonly ForgeRepositoryResponse[],
  named: RepositoryNamed,
): ForgeRepositoryResponse | undefined {
  const key = repositoryNamedKey(named);
  return listed.find((held) => held.fullName.toLowerCase() === key);
}

export const repositoryConnectArrivals = ["Setup", "Console"] as const;

export type RepositoryConnectArrival =
  (typeof repositoryConnectArrivals)[number];

export interface RepositoryConnectAsked {
  readonly repository: RepositoryNamed | undefined;
  readonly arrival: RepositoryConnectArrival;
}

export const repositoryConnectUnasked: RepositoryConnectAsked = {
  repository: undefined,
  arrival: "Console",
};

export const repositoryConnectKey = "repository";

export const repositoryConnectArrivalKey = "from";
export const repositoryConnectSetup = "setup";

const repositoryConnectBase = "https://console.invalid";

export function repositoryConnectAskedOf(path: string): RepositoryConnectAsked {
  const url = new URL(path, repositoryConnectBase);
  const named = url.searchParams.get(repositoryConnectKey);
  return {
    repository: named === null ? undefined : repositoryConnectNamed(named),
    arrival:
      url.searchParams.get(repositoryConnectArrivalKey) ===
      repositoryConnectSetup
        ? "Setup"
        : "Console",
  };
}

export function repositoryConnectPath(
  path: string,
  asked: RepositoryConnectAsked,
): string {
  const url = new URL(path, repositoryConnectBase);
  url.searchParams.delete(repositoryConnectKey);
  url.searchParams.delete(repositoryConnectArrivalKey);
  if (asked.repository !== undefined)
    url.searchParams.set(
      repositoryConnectKey,
      repositoryNamedLabel(asked.repository),
    );
  if (asked.arrival === "Setup")
    url.searchParams.set(repositoryConnectArrivalKey, repositoryConnectSetup);
  return `${url.pathname}${url.search}`;
}

export function repositoryConnectSetupAddress(
  page: string,
  repository: string | undefined,
  anchor: string,
): string {
  const query = new URLSearchParams();
  if (repository !== undefined) query.set(repositoryConnectKey, repository);
  query.set(repositoryConnectArrivalKey, repositoryConnectSetup);
  return `${page}?${query.toString()}#${anchor}`;
}

export type RepositoryAppReach =
  | {
      readonly app: ForgeAppName;
      readonly reach: "Reaches";
      readonly entry: ForgeRepositoryResponse;
      readonly accountId: string | undefined;
    }
  | {
      readonly app: ForgeAppName;
      readonly reach: "Ungranted";
      readonly settings: string | undefined;
    }
  | { readonly app: ForgeAppName; readonly reach: "Uninstalled" };

function repositoryConnectClaim(
  installations: readonly ForgeInstallationResponse[],
  named: RepositoryNamed,
  app: ForgeAppName,
): ForgeInstallationResponse | undefined {
  const owner = named.owner.toLowerCase();
  return installations.find(
    (claim) => claim.app === app && claim.account.toLowerCase() === owner,
  );
}

async function repositoryConnectClaimed(
  ports: ApiPorts,
  tenant: string,
  named: RepositoryNamed,
  claim: ForgeInstallationResponse,
): Promise<ApiResult<RepositoryAppReach>> {
  const app = claim.app;
  const listed = await apiForgeInstallationRepositories(
    ports,
    tenant,
    claim.installationId,
  );
  if (listed.outcome !== "Ok") return listed;
  const entry = repositoryConnectEntry(listed.value.repositories, named);
  if (entry !== undefined)
    return {
      outcome: "Ok",
      value: {
        app,
        reach: "Reaches",
        entry,
        accountId: listed.value.accountId,
      },
    };
  const page = await apiForgeInstallationPermissions(
    ports,
    tenant,
    claim.installationId,
  );
  return {
    outcome: "Ok",
    value: {
      app,
      reach: "Ungranted",
      settings: page.outcome === "Ok" ? page.value.settingsUrl : undefined,
    },
  };
}

export async function repositoryConnectRead(
  ports: ApiPorts,
  tenant: string,
  named: RepositoryNamed,
): Promise<ApiResult<readonly RepositoryAppReach[]>> {
  const claims = await apiForgeInstallations(ports, tenant);
  if (claims.outcome !== "Ok") return claims;
  const apps: RepositoryAppReach[] = [];
  for (const app of forgeApps) {
    const claim = repositoryConnectClaim(
      claims.value.installations,
      named,
      app,
    );
    if (claim === undefined) {
      apps.push({ app, reach: "Uninstalled" });
      continue;
    }
    const one = await repositoryConnectClaimed(ports, tenant, named, claim);
    if (one.outcome !== "Ok") return one;
    apps.push(one.value);
  }
  return { outcome: "Ok", value: apps };
}

export function repositoryConnectBindable(
  apps: readonly RepositoryAppReach[],
): ForgeRepositoryResponse | undefined {
  if (apps.length !== forgeApps.length)
    throw new Error("the flow holds where each app stands, once each");
  if (apps.some((one) => one.reach !== "Reaches")) return undefined;
  const portal = apps.find((one) => one.app === "portal");
  return portal?.reach === "Reaches" ? portal.entry : undefined;
}

export function repositoryConnectLeft(
  apps: readonly RepositoryAppReach[],
): readonly ForgeAppName[] {
  return apps.filter((one) => one.reach !== "Reaches").map((one) => one.app);
}

export function repositoryConnectInstallUrl(
  held: ForgeAppResponse,
  state: string,
  apps: readonly RepositoryAppReach[],
): { readonly url: string; readonly chosen: boolean } {
  const known = apps.find(
    (one) =>
      one.app !== held.app &&
      one.reach === "Reaches" &&
      one.accountId !== undefined,
  );
  if (known?.reach !== "Reaches")
    return { url: forgeInstallUrl(held.installUrl, state), chosen: false };
  const granted: ForgeRepositoriesResponse = {
    repositories: [known.entry],
    truncated: false,
    selection: "Selected",
    accountId: known.accountId,
  };
  return {
    url: forgeInstallSuggestedUrl(held.installUrl, state, granted),
    chosen: true,
  };
}

export function repositoryConnectPress(
  tenant: string,
  returnPath: string,
): ForgePress {
  return { tenant, returnPath, installs: [...forgeApps] };
}

export const repositoryConnectReasons: Readonly<Record<ForgeAppName, Copy>> = {
  portal: { id: "repositories-connect-reason-portal" },
  worker: { id: "repositories-connect-reason-worker" },
};

export function repositoryConnectReachLine(
  reach: RepositoryAppReach,
  named: RepositoryNamed,
): Copy {
  const repository = repositoryNamedLabel(named);
  switch (reach.reach) {
    case "Reaches":
      return { id: "repositories-connect-reaches", args: { repository } };
    case "Ungranted":
      return {
        id: "repositories-connect-ungranted",
        args: { repository, account: named.owner },
      };
    case "Uninstalled":
      return {
        id: "repositories-connect-uninstalled",
        args: { account: named.owner },
      };
  }
}

export function repositoryConnectChooseLine(
  reach: RepositoryAppReach,
  named: RepositoryNamed,
  chosen: boolean,
): Copy | undefined {
  const repository = repositoryNamedLabel(named);
  const account = named.owner;
  switch (reach.reach) {
    case "Reaches":
      return undefined;
    case "Ungranted":
      return reach.settings === undefined
        ? {
            id: "repositories-connect-choose-install",
            args: { repository, account },
          }
        : { id: "repositories-connect-choose-settings", args: { repository } };
    case "Uninstalled":
      return chosen
        ? {
            id: "repositories-connect-choose-chosen",
            args: { repository, account },
          }
        : {
            id: "repositories-connect-choose-install",
            args: { repository, account },
          };
  }
}
