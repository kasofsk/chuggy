import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { Copy } from "./copy.ts";
import {
  settingsRootRoutes,
  settingsRoutes,
  settingsSection,
} from "./settingsNav.ts";
import type {
  SettingsNavParams,
  SettingsRootRoute,
  SettingsRoute,
} from "./settingsNav.ts";

export const navRoutes = {
  overview: "/$tenant/$project",
  inbox: "/$tenant/$project/inbox",
  epics: "/$tenant/$project/epics",
  settings: settingsRootRoutes.project,
  ticketNew: "/$tenant/$project/tickets/new",
  thread: "/$tenant/$project/threads/$session",
} as const;

export type NavRoute = (typeof navRoutes)[keyof typeof navRoutes];

export const navMoved = {
  "/$tenant/$project/catalog": settingsRoutes.project.catalog,
  "/$tenant/$project/repositories": settingsRoutes.project.repositories,
  "/$tenant/$project/repositories/$repository":
    "/$tenant/$project/settings/repositories/$repository",
  "/$tenant/$project/connectors": settingsRoutes.project.connectors,
  "/$tenant/$project/runners": settingsRoutes.project.myRunner,
} as const;

export interface NavParams {
  readonly tenant: string;
  readonly project: string;
  readonly session?: string | undefined;
}

export type NavEntryId = "overview" | "epics" | "inbox";

export interface NavEntry {
  readonly id: NavEntryId;
  readonly label: Copy;
  readonly to: NavRoute;
  readonly params: NavParams;
}

function navParamsOf(partition: PartitionIdentity): NavParams {
  return { tenant: partition.tenant, project: partition.project };
}

export function shellNav(partition: PartitionIdentity): readonly NavEntry[] {
  const params = navParamsOf(partition);
  return [
    {
      id: "overview",
      label: { id: "shell-nav-tickets" },
      to: navRoutes.overview,
      params,
    },
    {
      id: "epics",
      label: { id: "shell-nav-epics" },
      to: navRoutes.epics,
      params,
    },
    { id: "inbox", label: { id: "shell-inbox" }, to: navRoutes.inbox, params },
  ];
}

export const shellNavPhoneItemsMax = 4;

export interface ShellNavPhone {
  readonly items: readonly NavEntry[];
  readonly more: readonly NavEntry[];
}

export function shellNavPhone(
  entries: readonly NavEntry[],
  itemsMax: number = shellNavPhoneItemsMax,
): ShellNavPhone {
  if (!Number.isInteger(itemsMax) || itemsMax < 2)
    throw new RangeError("a phone's bar holds a place and More at least");
  if (entries.length <= itemsMax) return { items: entries, more: [] };
  const kept = itemsMax - 1;
  return { items: entries.slice(0, kept), more: entries.slice(kept) };
}

export interface ShellAccountFrame {
  readonly tenant: string | undefined;
  readonly project: string | undefined;
}

export interface ShellAccountEntry {
  readonly id: "settings" | "preferences";
  readonly label: Copy;
  readonly to: SettingsRootRoute | SettingsRoute;
  readonly params: SettingsNavParams;
}

export function shellAccountNav(
  frame: ShellAccountFrame,
): readonly ShellAccountEntry[] {
  const { tenant, project } = frame;
  if (tenant === undefined) return [];
  const preferences = settingsSection("preferences");
  const settings = { id: "settings", label: { id: "settings-nav" } } as const;
  if (project === undefined)
    return [
      { ...settings, to: settingsRootRoutes.workspace, params: { tenant } },
      {
        id: "preferences",
        label: preferences.label,
        to: settingsRoutes.workspace.preferences,
        params: { tenant },
      },
    ];
  const params = { tenant, project };
  return [
    { ...settings, to: settingsRootRoutes.project, params },
    {
      id: "preferences",
      label: preferences.label,
      to: preferences.project,
      params,
    },
  ];
}

function navEntryPath(entry: NavEntry): string {
  return entry.to
    .replace("$tenant", encodeURIComponent(entry.params.tenant))
    .replace("$project", encodeURIComponent(entry.params.project));
}

const ticketNewSegment = "new";

export function navEntryCurrent(entry: NavEntry, pathname: string): boolean {
  const path = navEntryPath(entry);
  const at = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (entry.to !== navRoutes.overview)
    return at === path || at.startsWith(`${path}/`);
  if (at === path) return true;
  const ticketPrefix = `${path}/tickets/`;
  if (!at.startsWith(ticketPrefix)) return false;
  const [ticket, ...rest] = at.slice(ticketPrefix.length).split("/");
  if (ticket === "" || ticket === undefined) return false;
  if (ticket === ticketNewSegment) return false;
  return rest.length === 0 || (rest.length === 1 && rest[0] === "edit");
}
