import { z } from "zod";

import type {
  ForgeInstallationRepositories,
  ForgeRepositoriesRead,
  ForgeRepositorySelection,
  ForgeRepositorySummary,
} from "../../interpreter/forgeDirectory.ts";
import {
  asForgeAccountId,
  asForgeRepositoryName,
  type ForgeAccountId,
  type ForgeInstallation,
  type ForgeInstallationTokens,
} from "../../interpreter/forgeInstallation.ts";
import {
  githubAppBound,
  githubAppRead,
  githubBearerSend,
  githubRequestBounds,
  type GithubRequestBounds,
  type GithubRequestOptions,
} from "./githubAppRequest.ts";

export const githubInstallationRepositoriesDefaults = {
  repositoriesMax: 500,
  pageSize: 100,
} as const;

const githubListingStatus = 200;

const githubRepositoriesSchema = z.object({
  total_count: z.number().int().nonnegative(),
  repository_selection: z.enum(["all", "selected"]),
  repositories: z.array(
    z.object({
      id: z.number().int().positive(),
      owner: z.object({ id: z.number().int().positive() }),
      name: z.string().min(1),
      full_name: z.string().min(1),
      clone_url: z.string().min(1),
      default_branch: z.string().min(1),
      private: z.boolean(),
    }),
  ),
});

type GithubRepositoryRow = z.infer<
  typeof githubRepositoriesSchema
>["repositories"][number];

export interface GithubInstallationRepositoriesOptions extends GithubRequestOptions {
  readonly tokens: ForgeInstallationTokens;
  readonly repositoriesMax?: number;
}

interface GithubInstallationRepositoriesState {
  readonly bounds: GithubRequestBounds;
  readonly tokens: ForgeInstallationTokens;
  readonly repositoriesMax: number;
  readonly pageSize: number;
}

function githubRepositoriesUrl(
  own: GithubInstallationRepositoriesState,
  page: number,
): URL {
  const url = new URL("/installation/repositories", own.bounds.apiUrl);
  url.searchParams.set("per_page", String(own.pageSize));
  url.searchParams.set("page", String(page));
  return url;
}

function githubRepositorySummary(
  row: GithubRepositoryRow,
): ForgeRepositorySummary {
  return {
    id: String(row.id),
    name: asForgeRepositoryName(row.name),
    fullName: row.full_name,
    url: row.clone_url,
    defaultBranch: row.default_branch,
    private: row.private,
  };
}

const githubRepositorySelections = {
  all: "All",
  selected: "Selected",
} as const satisfies Record<string, ForgeRepositorySelection>;

function githubRepositoriesAccount(
  owners: readonly number[],
): ForgeAccountId | undefined | "Mixed" {
  const first = owners[0];
  if (first === undefined) return undefined;
  if (owners.some((owner) => owner !== first)) return "Mixed";
  return asForgeAccountId(String(first));
}

async function githubRepositoriesPaged(
  own: GithubInstallationRepositoriesState,
  bearer: string,
): Promise<ForgeRepositoriesRead> {
  const collected: ForgeRepositorySummary[] = [];
  const owners: number[] = [];
  let total = 0;
  let selection: ForgeRepositorySelection | undefined;
  for (let page = 1; collected.length < own.repositoriesMax; page += 1) {
    const answered = await githubBearerSend(
      own.bounds,
      {
        url: githubRepositoriesUrl(own, page),
        method: "GET",
        okStatus: githubListingStatus,
      },
      bearer,
    );
    if (answered.answered === "Denied") return { read: "Denied" };
    if (answered.answered === "Unavailable") return { read: "Unavailable" };
    const read = await githubAppRead(
      own.bounds,
      answered.response,
      githubRepositoriesSchema,
    );
    if (read === undefined) return { read: "Unavailable" };
    total = read.total_count;
    selection = githubRepositorySelections[read.repository_selection];
    owners.push(...read.repositories.map((row) => row.owner.id));
    try {
      collected.push(...read.repositories.map(githubRepositorySummary));
    } catch {
      return { read: "Unavailable" };
    }
    if (read.repositories.length < own.pageSize) break;
  }
  const repositories = collected.slice(0, own.repositoriesMax);
  const accountId = githubRepositoriesAccount(owners);
  if (accountId === "Mixed" || selection === undefined)
    return { read: "Unavailable" };
  return {
    read: "Repositories",
    repositories,
    truncated: total > repositories.length,
    selection,
    ...(accountId === undefined ? {} : { accountId }),
  };
}

export function githubInstallationRepositories(
  options: GithubInstallationRepositoriesOptions,
): ForgeInstallationRepositories {
  const repositoriesMax = githubAppBound(
    options.repositoriesMax ??
      githubInstallationRepositoriesDefaults.repositoriesMax,
    "the repositories answered",
  );
  const own: GithubInstallationRepositoriesState = {
    bounds: githubRequestBounds(options),
    tokens: options.tokens,
    repositoriesMax,
    pageSize: Math.min(
      repositoriesMax,
      githubInstallationRepositoriesDefaults.pageSize,
    ),
  };
  return {
    repositories: async (
      installation: ForgeInstallation,
    ): Promise<ForgeRepositoriesRead> => {
      const minted = await own.tokens.mint({
        installation,
        permissions: "read",
        unheld: true,
      });
      if (minted.minted === "Denied") return { read: "Denied" };
      if (minted.minted === "Unavailable") return { read: "Unavailable" };
      return githubRepositoriesPaged(own, minted.token);
    },
  };
}
