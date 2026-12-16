import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { memberChatRoutes } from "./memberChat.ts";
import { navRoutes } from "./shellNav.ts";
import type { NavParams, NavRoute } from "./shellNav.ts";
import type { WorkspaceNamed } from "./workspaceNames.ts";

export interface ShellCrumb {
  readonly label: string;
  readonly link?: { readonly to: NavRoute; readonly params: NavParams };
}

const screenRoutes: Readonly<Record<string, NavRoute>> = {
  inbox: navRoutes.inbox,
  settings: navRoutes.settings,
};

export interface ShellCrumbNames {
  readonly workspace: WorkspaceNamed;
  readonly project: (partition: PartitionIdentity) => string;
}

const overviewLabel = "tickets";

function beneath(partition: PartitionIdentity, pathname: string): string[] {
  const base = `/${encodeURIComponent(partition.tenant)}/${encodeURIComponent(partition.project)}`;
  if (!pathname.startsWith(base)) return [];
  return pathname
    .slice(base.length)
    .split("/")
    .filter((segment) => segment !== "")
    .map((segment) => decodeURIComponent(segment));
}

export function shellCrumbs(
  partition: PartitionIdentity,
  pathname: string,
  names: ShellCrumbNames,
): readonly ShellCrumb[] {
  const params: NavParams = {
    tenant: partition.tenant,
    project: partition.project,
  };
  const [screen, first, ...rest] = beneath(partition, pathname);
  const crumbs: ShellCrumb[] = [
    { label: names.workspace(partition.tenant) },
    {
      label: names.project(partition),
      link: { to: navRoutes.overview, params },
    },
  ];
  if (screen === undefined) return [...crumbs, { label: overviewLabel }];
  const route = screenRoutes[screen];
  const link =
    route === undefined
      ? screen === "tickets"
        ? { to: navRoutes.overview, params }
        : undefined
      : { to: route, params };
  const page: ShellCrumb = {
    label: screen === "tickets" ? overviewLabel : screen,
    ...(link === undefined ? {} : { link }),
  };
  if (first === undefined) return [...crumbs, page];
  return [
    ...crumbs,
    page,
    { label: first },
    ...rest.map((label) => ({ label })),
  ];
}

export function memberChatCrumbs(
  tenant: string,
  named: WorkspaceNamed,
): readonly ShellCrumb[] {
  return [
    { label: named(tenant) },
    { label: memberChatRoutes.chat.split("/").at(-1) ?? "" },
  ];
}
