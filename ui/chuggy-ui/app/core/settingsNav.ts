import type { AccessSiteAbilities } from "../../../../src/contract/accessPlane.ts";

import type { Copy } from "./copy.ts";
import { siteWorkspaceOffered } from "./siteWorkspaces.ts";

export const settingsRootRoutes = {
  project: "/$tenant/$project/settings",
  workspace: "/tenants/$tenant/settings",
} as const;

export type SettingsRootRoute =
  (typeof settingsRootRoutes)[keyof typeof settingsRootRoutes];

export const settingsRoutes = {
  project: {
    threads: "/$tenant/$project/settings/threads",
    placement: "/$tenant/$project/settings/placement",
    permissions: "/$tenant/$project/settings/permissions",
    accessTokens: "/$tenant/$project/settings/access-tokens",
    repositories: "/$tenant/$project/settings/repositories",
    connectors: "/$tenant/$project/settings/connectors",
    catalog: "/$tenant/$project/settings/catalog",
    appearance: "/$tenant/$project/settings/appearance",
    people: "/$tenant/$project/settings/workspace/people",
    accounts: "/$tenant/$project/settings/workspace/accounts",
    workspacePermissions: "/$tenant/$project/settings/workspace/permissions",
    usage: "/$tenant/$project/settings/workspace/usage",
    siteWorkspaces: "/$tenant/$project/settings/site/workspaces",
    sitePermissions: "/$tenant/$project/settings/site/permissions",
    myRunner: "/$tenant/$project/settings/workspace/runner",
    preferences: "/$tenant/$project/settings/preferences",
  },
  workspace: {
    people: "/tenants/$tenant/settings/people",
    accounts: "/tenants/$tenant/settings/accounts",
    workspacePermissions: "/tenants/$tenant/settings/permissions",
    usage: "/tenants/$tenant/settings/usage",
    siteWorkspaces: "/tenants/$tenant/settings/site/workspaces",
    sitePermissions: "/tenants/$tenant/settings/site/permissions",
    myRunner: "/tenants/$tenant/settings/runner",
    preferences: "/tenants/$tenant/settings/preferences",
  },
} as const;

type SettingsProjectRoutes = typeof settingsRoutes.project;
type SettingsWorkspaceRoutes = typeof settingsRoutes.workspace;

export type SettingsRoute =
  | SettingsProjectRoutes[keyof SettingsProjectRoutes]
  | SettingsWorkspaceRoutes[keyof SettingsWorkspaceRoutes];

export type SettingsGroupId = "project" | "workspace" | "site" | "person";

export type SettingsSectionShownBy =
  "Member" | "ProjectAdminister" | "SiteWorkspaces" | "SitePermissions";

export type SettingsSectionId =
  | "threads"
  | "placement"
  | "permissions"
  | "access-tokens"
  | "repositories"
  | "connectors"
  | "catalog"
  | "appearance"
  | "people"
  | "accounts"
  | "workspace-permissions"
  | "usage"
  | "site-workspaces"
  | "site-permissions"
  | "my-runner"
  | "preferences";

export interface SettingsSection {
  readonly id: SettingsSectionId;
  readonly group: SettingsGroupId;
  readonly label: Copy;
  readonly summary: Copy;
  readonly shownBy: SettingsSectionShownBy;
  readonly project: SettingsProjectRoutes[keyof SettingsProjectRoutes];
  readonly workspace:
    SettingsWorkspaceRoutes[keyof SettingsWorkspaceRoutes] | undefined;
}

const settingsSectionLabels = {
  threads: { id: "settings-nav-threads" },
  placement: { id: "settings-nav-placement" },
  permissions: { id: "settings-nav-permissions" },
  "access-tokens": { id: "settings-nav-access-tokens" },
  repositories: { id: "settings-nav-repositories" },
  connectors: { id: "settings-nav-connectors" },
  catalog: { id: "settings-nav-catalog" },
  appearance: { id: "settings-nav-appearance" },
  people: { id: "settings-nav-people" },
  accounts: { id: "settings-nav-accounts" },
  "workspace-permissions": { id: "settings-nav-permissions" },
  usage: { id: "settings-nav-usage" },
  "site-workspaces": { id: "settings-nav-workspaces" },
  "site-permissions": { id: "settings-nav-permissions" },
  "my-runner": { id: "settings-nav-personal-runners" },
  preferences: { id: "settings-nav-preferences" },
} as const satisfies Readonly<Record<SettingsSectionId, Copy>>;

const settingsSectionSummaries = {
  threads: { id: "settings-nav-threads-summary" },
  placement: { id: "settings-nav-placement-summary" },
  permissions: { id: "settings-nav-permissions-summary" },
  "access-tokens": { id: "settings-nav-access-tokens-summary" },
  repositories: { id: "settings-nav-repositories-summary" },
  connectors: { id: "settings-nav-connectors-summary" },
  catalog: { id: "settings-nav-catalog-summary" },
  appearance: { id: "settings-nav-appearance-summary" },
  people: { id: "settings-nav-people-summary" },
  accounts: { id: "settings-nav-accounts-summary" },
  "workspace-permissions": {
    id: "settings-nav-workspace-permissions-summary",
  },
  usage: { id: "settings-nav-usage-summary" },
  "site-workspaces": { id: "settings-nav-site-workspaces-summary" },
  "site-permissions": { id: "settings-nav-site-permissions-summary" },
  "my-runner": { id: "settings-nav-personal-runners-summary" },
  preferences: { id: "settings-nav-preferences-summary" },
} as const satisfies Readonly<Record<SettingsSectionId, Copy>>;

function settingsSectionOf(
  id: SettingsSectionId,
  group: SettingsGroupId,
  key: keyof SettingsProjectRoutes,
  shownBy: SettingsSectionShownBy = "Member",
): SettingsSection {
  const workspace: Readonly<Record<string, SettingsSection["workspace"]>> =
    settingsRoutes.workspace;
  const outside = workspace[key];
  if (group !== "project" && outside === undefined)
    throw new Error(`settings section ${id} has no address outside a project`);
  return {
    id,
    group,
    label: settingsSectionLabels[id],
    summary: settingsSectionSummaries[id],
    shownBy,
    project: settingsRoutes.project[key],
    workspace: group === "project" ? undefined : outside,
  };
}

export const settingsSections: readonly SettingsSection[] = [
  settingsSectionOf("threads", "project", "threads"),
  settingsSectionOf("placement", "project", "placement"),
  settingsSectionOf("permissions", "project", "permissions"),
  settingsSectionOf("access-tokens", "project", "accessTokens"),
  settingsSectionOf("repositories", "project", "repositories"),
  settingsSectionOf("connectors", "project", "connectors"),
  settingsSectionOf("catalog", "project", "catalog"),
  settingsSectionOf("appearance", "project", "appearance", "ProjectAdminister"),
  settingsSectionOf("people", "workspace", "people"),
  settingsSectionOf("accounts", "workspace", "accounts"),
  settingsSectionOf(
    "workspace-permissions",
    "workspace",
    "workspacePermissions",
  ),
  settingsSectionOf("usage", "workspace", "usage"),
  settingsSectionOf(
    "site-workspaces",
    "site",
    "siteWorkspaces",
    "SiteWorkspaces",
  ),
  settingsSectionOf(
    "site-permissions",
    "site",
    "sitePermissions",
    "SitePermissions",
  ),
  settingsSectionOf("my-runner", "person", "myRunner"),
  settingsSectionOf("preferences", "person", "preferences"),
];

export function settingsSection(id: SettingsSectionId): SettingsSection {
  const section = settingsSections.find((candidate) => candidate.id === id);
  if (section === undefined) throw new Error(`no settings section ${id}`);
  return section;
}

export interface SettingsNavParams {
  readonly tenant: string;
  readonly project?: string | undefined;
}

export interface SettingsNavEntry {
  readonly id: SettingsSectionId;
  readonly label: Copy;
  readonly summary: Copy;
  readonly to: SettingsRoute;
  readonly params: SettingsNavParams;
}

export interface SettingsNavGroup {
  readonly id: SettingsGroupId;
  readonly label: Copy;
  readonly name: string | undefined;
  readonly entries: readonly SettingsNavEntry[];
}

export interface SettingsNavSite {
  readonly workspaces: boolean;
  readonly permissions: boolean;
}

export interface SettingsNavProject {
  readonly address: string;
  readonly name: string;
  readonly administers: boolean;
}

export interface SettingsNavInput {
  readonly tenant: string;
  readonly tenantName: string;
  readonly project: SettingsNavProject | undefined;
  readonly site: SettingsNavSite;
}

export function settingsNavSiteDrawn(
  abilities: AccessSiteAbilities | undefined,
): SettingsNavSite {
  return {
    workspaces: siteWorkspaceOffered(abilities),
    permissions:
      abilities !== undefined &&
      (abilities.administer || abilities.manageAuthorities),
  };
}

export function settingsSectionShown(
  shownBy: SettingsSectionShownBy,
  site: SettingsNavSite,
  administers: boolean,
): boolean {
  switch (shownBy) {
    case "Member":
      return true;
    case "ProjectAdminister":
      return administers;
    case "SiteWorkspaces":
      return site.workspaces;
    case "SitePermissions":
      return site.permissions;
  }
}

const settingsGroupOrder: readonly SettingsGroupId[] = [
  "project",
  "workspace",
  "site",
  "person",
];

export const settingsGroupLabels: Readonly<Record<SettingsGroupId, Copy>> = {
  project: { id: "settings-nav-project" },
  workspace: { id: "settings-nav-workspace" },
  site: { id: "settings-nav-site" },
  person: { id: "settings-nav-person" },
};

export function settingsNav(
  input: SettingsNavInput,
): readonly SettingsNavGroup[] {
  const { tenant, project } = input;
  const params: SettingsNavParams =
    project === undefined ? { tenant } : { tenant, project: project.address };
  const names: Readonly<Record<SettingsGroupId, string | undefined>> = {
    project: project?.name,
    workspace: input.tenantName,
    site: undefined,
    person: undefined,
  };
  return settingsGroupOrder
    .map((group) => ({
      id: group,
      label: settingsGroupLabels[group],
      name: names[group],
      entries: settingsSections.flatMap((section) => {
        const to = project === undefined ? section.workspace : section.project;
        if (section.group !== group || to === undefined) return [];
        if (
          !settingsSectionShown(
            section.shownBy,
            input.site,
            project?.administers === true,
          )
        )
          return [];
        return [
          {
            id: section.id,
            label: section.label,
            summary: section.summary,
            to,
            params,
          },
        ];
      }),
    }))
    .filter((group) => group.entries.length > 0);
}
