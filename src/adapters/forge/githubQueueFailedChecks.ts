import { z } from "zod";

import type { ForgeRepositoryTokens } from "../../interpreter/forgeInstallation.ts";
import type {
  QueueFailedChecksPort,
  QueueFailedChecksRequest,
} from "../../interpreter/changeProposal.ts";
import {
  queueFailedChecksOf,
  type QueueFailedChecks,
} from "../../interpreter/queueFailedChecks.ts";
import { githubAddressOf, githubRepositoryHost } from "./githubAddress.ts";
import {
  githubAppRead,
  githubBearerSend,
  githubRequestBounds,
  type GithubRequestBounds,
  type GithubRequestOptions,
} from "./githubAppRequest.ts";

export interface GithubQueueFailedChecksOptions extends GithubRequestOptions {
  readonly tokens: ForgeRepositoryTokens;
  readonly repositoryHost?: string;
}

export const githubQueueFailedChecksPerPage = 100;

export const githubQueueFailedChecksPagesMax = 3;

const githubQueueFailedChecksStatus = 200;

const githubCheckRunFailedConclusions: readonly string[] = [
  "failure",
  "timed_out",
  "cancelled",
  "action_required",
];

const githubStatusFailedStates: readonly string[] = ["failure", "error"];

const githubCheckRunsSchema = z.object({
  total_count: z.number().int().nonnegative(),
  check_runs: z.array(
    z.object({ name: z.string(), conclusion: z.string().nullable() }),
  ),
});

const githubStatusesSchema = z.object({
  total_count: z.number().int().nonnegative(),
  statuses: z.array(z.object({ context: z.string(), state: z.string() })),
});

interface GithubQueueFailedChecksEndpoint<Page> {
  readonly path: string;
  readonly schema: z.ZodType<Page>;
  readonly total: (page: Page) => number;
  readonly entries: (page: Page) => number;
  readonly failed: (page: Page) => readonly string[];
}

const githubCheckRunsEndpoint: GithubQueueFailedChecksEndpoint<
  z.infer<typeof githubCheckRunsSchema>
> = {
  path: "check-runs",
  schema: githubCheckRunsSchema,
  total: (page) => page.total_count,
  entries: (page) => page.check_runs.length,
  failed: (page) =>
    page.check_runs
      .filter(
        (run) =>
          run.conclusion !== null &&
          githubCheckRunFailedConclusions.includes(run.conclusion),
      )
      .map((run) => run.name),
};

const githubStatusesEndpoint: GithubQueueFailedChecksEndpoint<
  z.infer<typeof githubStatusesSchema>
> = {
  path: "status",
  schema: githubStatusesSchema,
  total: (page) => page.total_count,
  entries: (page) => page.statuses.length,
  failed: (page) =>
    page.statuses
      .filter((status) => githubStatusFailedStates.includes(status.state))
      .map((status) => status.context),
};

interface GithubQueueFailedChecksFound {
  readonly names: readonly string[];
  readonly cut: boolean;
}

function githubQueueFailedChecksUrl(
  bounds: GithubRequestBounds,
  commitPath: string,
  endpoint: string,
  page: number,
): URL {
  const url = new URL(`${commitPath}/${endpoint}`, bounds.apiUrl);
  url.searchParams.set("per_page", String(githubQueueFailedChecksPerPage));
  url.searchParams.set("page", String(page));
  return url;
}

async function githubQueueFailedChecksPaged<Page>(
  bounds: GithubRequestBounds,
  commitPath: string,
  bearer: string,
  endpoint: GithubQueueFailedChecksEndpoint<Page>,
): Promise<GithubQueueFailedChecksFound | undefined> {
  const names: string[] = [];
  let seen = 0;
  let total = 0;
  for (let page = 1; page <= githubQueueFailedChecksPagesMax; page += 1) {
    const answered = await githubBearerSend(
      bounds,
      {
        url: githubQueueFailedChecksUrl(
          bounds,
          commitPath,
          endpoint.path,
          page,
        ),
        method: "GET",
        okStatus: githubQueueFailedChecksStatus,
      },
      bearer,
    );
    if (answered.answered !== "Answer") return undefined;
    const read = await githubAppRead(
      bounds,
      answered.response,
      endpoint.schema,
    );
    if (read === undefined) return undefined;
    total = endpoint.total(read);
    seen += endpoint.entries(read);
    names.push(...endpoint.failed(read));
    if (
      endpoint.entries(read) < githubQueueFailedChecksPerPage ||
      seen >= total
    )
      return { names, cut: false };
  }
  return { names, cut: seen < total };
}

export function githubQueueFailedChecks(
  options: GithubQueueFailedChecksOptions,
): QueueFailedChecksPort {
  const bounds = githubRequestBounds(options);
  const repositoryHost = options.repositoryHost ?? githubRepositoryHost;
  return {
    read: async (
      request: QueueFailedChecksRequest,
    ): Promise<QueueFailedChecks | undefined> => {
      const address = githubAddressOf(request.repository, repositoryHost);
      if (address === undefined) return undefined;
      const minted = await options.tokens
        .token(request.repository, request.partition, "readChecks")
        .catch(() => undefined);
      if (minted?.minted !== "Token") return undefined;
      const granted = minted.granted ?? [];
      const commitPath = `/repos/${encodeURIComponent(address.owner)}/${encodeURIComponent(address.name)}/commits/${encodeURIComponent(request.commit)}`;
      const found = [
        granted.includes("checks")
          ? await githubQueueFailedChecksPaged(
              bounds,
              commitPath,
              minted.token,
              githubCheckRunsEndpoint,
            )
          : undefined,
        granted.includes("commitStatuses")
          ? await githubQueueFailedChecksPaged(
              bounds,
              commitPath,
              minted.token,
              githubStatusesEndpoint,
            )
          : undefined,
      ];
      return queueFailedChecksOf(
        found.flatMap((read) => read?.names ?? []),
        found.some((read) => read?.cut === true),
      );
    },
  };
}
