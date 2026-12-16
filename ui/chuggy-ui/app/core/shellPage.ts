import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { shellCrumbs } from "./shellCrumbs.ts";
import type { ShellCrumbNames } from "./shellCrumbs.ts";

const shellPageTitleJoin = " · ";

const shellPageTitleHeadCount = 2;

export function shellPageTitle(
  partition: PartitionIdentity,
  pathname: string,
  names: ShellCrumbNames,
): string {
  const page = shellCrumbs(partition, pathname, names)
    .slice(shellPageTitleHeadCount)
    .map((crumb) => crumb.label)
    .reverse();
  return [...page, names.project(partition)].join(shellPageTitleJoin);
}

export function shellPageFocused(
  before: string | undefined,
  pathname: string,
  chatFocused: boolean,
): boolean {
  return before !== undefined && before !== pathname && !chatFocused;
}
