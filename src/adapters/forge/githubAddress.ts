import { asForgeAccount } from "../../interpreter/forgeInstallation.ts";
import type { ForgeRepositoryAddress } from "../../interpreter/repositoryWorkerReach.ts";

export interface GithubAddress {
  readonly owner: string;
  readonly name: string;
}

export const githubRepositoryHost = "github.com";

export const githubAddressSegmentPattern = /^[A-Za-z0-9._-]+$/u;

export function githubAddressOf(
  repository: string,
  host: string,
): GithubAddress | undefined {
  let url: URL;
  try {
    url = new URL(repository);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.host !== host) return undefined;
  if (url.username !== "" || url.password !== "") return undefined;
  if (url.search !== "" || url.hash !== "") return undefined;
  const segments = url.pathname
    .replace(/\.git$/u, "")
    .split("/")
    .slice(1);
  const [owner, name] = segments;
  if (segments.length !== 2 || owner === undefined || name === undefined) {
    return undefined;
  }
  return githubAddressSegmentPattern.test(owner) &&
    githubAddressSegmentPattern.test(name)
    ? { owner, name }
    : undefined;
}

export function githubRepositoryAddressOf(
  repository: string,
): ForgeRepositoryAddress | undefined {
  const address = githubAddressOf(repository, githubRepositoryHost);
  return address === undefined
    ? undefined
    : { account: asForgeAccount(address.owner), name: address.name };
}
