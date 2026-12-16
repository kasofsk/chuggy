import { consolePageSchema } from "../../../../src/contract/consolePage.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  ConsolePage,
  ConsolePageSettingsSection,
} from "../../../../src/contract/consolePage.ts";
import type { Copy } from "./copy.ts";
import { repositoryLabel } from "./projectRepositories.ts";
import { settingsGroupLabels, settingsSection } from "./settingsNav.ts";
import type { SettingsSectionId } from "./settingsNav.ts";
import { ticketCreationQueryOf } from "./ticketCreationQuery.ts";

export interface ConsolePageMatch {
  readonly routeId: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly search: Readonly<Record<string, unknown>>;
}

function consolePageTicketOf(match: ConsolePageMatch): number {
  return Number(match.params["ticket"]);
}

function consolePageSettings(
  section?: ConsolePageSettingsSection,
): () => unknown {
  return () => ({
    page: "Settings",
    ...(section === undefined ? {} : { section }),
  });
}

function consolePageTicketNew(match: ConsolePageMatch): unknown {
  return { page: "TicketNew", ...ticketCreationQueryOf(match.search) };
}

const consolePagePlainPaths = {
  Tickets: "",
  Inbox: "inbox",
  Catalog: "settings/catalog",
  Repositories: "settings/repositories",
  Epics: "epics",
} as const satisfies Readonly<Record<string, string>>;

type ConsolePagePlain = keyof typeof consolePagePlainPaths;

const consolePageRunnersPath = "runners";

type ConsolePageSettingsRetired = "ProjectPools";

type ConsolePageSettingsDrawn = Exclude<
  ConsolePageSettingsSection,
  ConsolePageSettingsRetired
>;

const consolePageSettingsPaths: Readonly<
  Record<ConsolePageSettingsDrawn, string>
> = {
  ProjectLead: "settings/threads",
  ProjectPlacement: "settings/placement",
  ProjectPermissions: "settings/permissions",
  ProjectAccessTokens: "settings/access-tokens",
  WorkspacePeople: "settings/workspace/people",
  WorkspaceAccounts: "settings/workspace/accounts",
  WorkspacePermissions: "settings/workspace/permissions",
  WorkspaceRunners: "settings/workspace/runner",
  WorkspaceUsage: "settings/workspace/usage",
  SiteWorkspaces: "settings/site/workspaces",
  SitePermissions: "settings/site/permissions",
};

const consolePageTicketTabs = [
  "",
  "/",
  "/runs",
  "/runs/$task",
  "/landing",
  "/configuration",
  "/usage",
] as const;

const consolePageEpicTabs = [
  "",
  "/",
  "/tickets",
  "/graph",
  "/history",
  "/edit",
] as const;

function consolePageRouteId(path: string): string {
  return `/$tenant/$project/${path}`;
}

const consolePageRoutes: ReadonlyMap<
  string,
  (match: ConsolePageMatch) => unknown
> = new Map<string, (match: ConsolePageMatch) => unknown>([
  ...Object.entries(consolePagePlainPaths).map(
    ([page, path]) => [consolePageRouteId(path), () => ({ page })] as const,
  ),
  [
    "/$tenant/$project/settings/repositories/$repository",
    (match) => ({ page: "Repository", repository: match.params["repository"] }),
  ],
  ["/$tenant/$project/tickets/new", consolePageTicketNew],
  ...consolePageTicketTabs.map(
    (tab) =>
      [
        `/$tenant/$project/tickets/$ticket${tab}`,
        (match: ConsolePageMatch) => ({
          page: "Ticket",
          ticket: consolePageTicketOf(match),
        }),
      ] as const,
  ),
  [
    "/$tenant/$project/tickets/$ticket/edit",
    (match) => ({ page: "TicketEdit", ticket: consolePageTicketOf(match) }),
  ],
  ...consolePageEpicTabs.map(
    (tab) =>
      [
        `/$tenant/$project/epics/$epic${tab}`,
        (match: ConsolePageMatch) => ({
          page: "Epic",
          epic: Number(match.params["epic"]),
        }),
      ] as const,
  ),
  ["/$tenant/$project/settings", consolePageSettings()],
  ["/$tenant/$project/settings/", consolePageSettings()],
  ["/$tenant/$project/settings/workspace", consolePageSettings()],
  ["/$tenant/$project/settings/workspace/", consolePageSettings()],
  ["/$tenant/$project/settings/preferences", consolePageSettings()],
  ["/$tenant/$project/settings/appearance", consolePageSettings()],
  ...Object.entries(consolePageSettingsPaths).map(
    ([section, path]) =>
      [
        consolePageRouteId(path),
        consolePageSettings(section as ConsolePageSettingsDrawn),
      ] as const,
  ),
]);

function consolePagePathOf(page: ConsolePage): string {
  switch (page.page) {
    case "Tickets":
    case "Inbox":
    case "Catalog":
    case "Repositories":
    case "Epics":
      return consolePagePlainPaths[page.page satisfies ConsolePagePlain];
    case "Runners":
      return consolePageRunnersPath;
    case "Epic":
      return `epics/${String(page.epic)}`;
    case "Repository":
      return `settings/repositories/${encodeURIComponent(page.repository)}`;
    case "Ticket":
      return `tickets/${String(page.ticket)}`;
    case "TicketEdit":
      return `tickets/${String(page.ticket)}/edit`;
    case "TicketNew":
      if ("draft" in page) return `tickets/new?draft=${String(page.draft)}`;
      return page.from === undefined
        ? "tickets/new"
        : `tickets/new?from=${String(page.from)}`;
    case "Settings":
      return page.section === undefined || page.section === "ProjectPools"
        ? "settings"
        : consolePageSettingsPaths[page.section];
  }
}

export function consolePageHref(
  partition: PartitionIdentity,
  page: ConsolePage,
): string {
  const path = consolePagePathOf(page);
  const project = `/${encodeURIComponent(partition.tenant)}/${encodeURIComponent(partition.project)}`;
  return path === "" ? project : `${project}/${path}`;
}

export function consolePageOf(
  match: ConsolePageMatch | undefined,
): ConsolePage | undefined {
  const page =
    match === undefined
      ? undefined
      : consolePageRoutes.get(match.routeId)?.(match);
  const parsed = consolePageSchema.safeParse(page);
  return parsed.success ? parsed.data : undefined;
}

const consolePageSectionIds: Readonly<
  Record<ConsolePageSettingsDrawn, SettingsSectionId>
> = {
  ProjectLead: "threads",
  ProjectPlacement: "placement",
  ProjectPermissions: "permissions",
  ProjectAccessTokens: "access-tokens",
  WorkspacePeople: "people",
  WorkspaceAccounts: "accounts",
  WorkspacePermissions: "workspace-permissions",
  WorkspaceRunners: "my-runner",
  WorkspaceUsage: "usage",
  SiteWorkspaces: "site-workspaces",
  SitePermissions: "site-permissions",
};

const consolePageListWords: Readonly<
  Record<
    "Tickets" | "Inbox" | "Catalog" | "Repositories" | "Runners" | "Epics",
    Copy
  >
> = {
  Tickets: { id: "pages-tickets" },
  Inbox: { id: "pages-inbox" },
  Catalog: { id: "pages-catalog" },
  Repositories: { id: "pages-repositories" },
  Runners: { id: "pages-runners" },
  Epics: { id: "pages-epics" },
};

function consolePageTicketWord(ticket: number): string {
  return `#${String(ticket)}`;
}

export function consolePageLabel(page: ConsolePage): Copy {
  switch (page.page) {
    case "Tickets":
    case "Inbox":
    case "Catalog":
    case "Repositories":
    case "Runners":
    case "Epics":
      return consolePageListWords[page.page];
    case "Epic":
      return {
        id: "pages-epic",
        args: { number: consolePageTicketWord(page.epic) },
      };
    case "Ticket":
      return {
        id: "pages-ticket",
        args: { number: consolePageTicketWord(page.ticket) },
      };
    case "TicketEdit":
      return {
        id: "pages-ticket-edit",
        args: { number: consolePageTicketWord(page.ticket) },
      };
    case "TicketNew":
      if ("draft" in page)
        return {
          id: "pages-ticket-new-draft",
          args: { number: consolePageTicketWord(page.draft) },
        };
      return page.from === undefined
        ? { id: "pages-ticket-new" }
        : {
            id: "pages-ticket-new-from",
            args: { number: consolePageTicketWord(page.from) },
          };
    case "Repository":
      return {
        id: "pages-repository",
        args: { repository: repositoryLabel(page.repository) },
      };
    case "Settings": {
      if (page.section === undefined || page.section === "ProjectPools")
        return { id: "pages-settings" };
      const section = settingsSection(consolePageSectionIds[page.section]);
      return {
        id: "pages-settings-section",
        args: {
          level: settingsGroupLabels[section.group],
          section: section.label,
        },
      };
    }
  }
}
