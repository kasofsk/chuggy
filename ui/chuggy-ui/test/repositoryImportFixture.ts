import { answer } from "./screenHarness.tsx";

export const repositoryImportRefused = {
  attemptedAt: "2026-10-17T09:30:00.000000Z",
  commit: "cfaca0a0f14ec03845a4e01458ac6c3a56d52a23",
  outcome: {
    result: "DeclarationsRefused",
    refusals: [
      {
        path: ".chug/configurations/basic-coding.json",
        fault: "EnvelopeInvalid",
      },
    ],
    refusalCount: 1,
  },
};

export function repositoryImportRefusedBinding(
  repository: string,
  retiredAt?: string,
): unknown {
  return {
    repository,
    boundAt: "2026-09-11T00:00:00Z",
    landing: { mode: "Push" },
    finalization: { kind: "GitMerge", mode: "Push", policy: "Direct" },
    pipelinesWritable: false,
    pipelinesRunnable: false,
    configured: true,
    lastImport: repositoryImportRefused,
    ...(retiredAt === undefined ? {} : { retiredAt }),
  };
}

export const repositoryImportListingReachUnasked = "/repositories?reach=false";

export function repositoryImportListed(
  repositories: readonly unknown[],
  served: (url: string) => Response,
): (url: string) => Response {
  return (url) =>
    url.endsWith(repositoryImportListingReachUnasked)
      ? answer({ repositories })
      : served(url);
}

export function repositoryImportListedOver(
  repositories: readonly unknown[],
): (served: typeof fetch) => typeof fetch {
  return (served) =>
    ((url: string, init?: RequestInit) =>
      url.endsWith(repositoryImportListingReachUnasked)
        ? Promise.resolve(answer({ repositories }))
        : served(url, init)) as typeof fetch;
}
