import { screen, within } from "@testing-library/react";

import type {
  AccessSiteAbilities,
  AccessSiteTenants,
  AccessWorkspaceLink,
  AccessWorkspaceLinks,
} from "../../../../src/contract/accessPlane.ts";
import { SiteWorkspacesPage } from "../../app/browser/settings/SiteWorkspacesPage.tsx";
import { CopyProvider } from "../../app/browser/ui/copyHeld.tsx";
import { answer, drawnStrict } from "../screenHarness.tsx";
import type { DrawnStrict, SentRequest } from "../screenHarness.tsx";
import { siteAbilitiesNone, siteAbilitiesPath } from "./permissionsFixture.tsx";
import { tableText } from "../tableText.ts";

export const siteWorkspacesPath = "/access/v1/site/workspaces";

export const siteWorkspaceLinksPath = "/access/v1/site/workspace-links";

export function siteWorkspaceLinkPath(link: string): string {
  return `${siteWorkspaceLinksPath}/${link}`;
}

export const workspacesWithheld = "A site admin creates workspaces";

export const workspaceOpener = "New workspace";

export function workspaceDialog(): HTMLElement {
  return screen.getByRole("dialog", { name: workspaceOpener });
}

export const workspacesAbilitiesEvery: AccessSiteAbilities = {
  administer: true,
  createAccount: true,
  createTenant: true,
  manageAuthorities: true,
};

export const workspacesAbilitiesCreator: AccessSiteAbilities = {
  ...siteAbilitiesNone,
  createTenant: true,
};

export const workspacesListed: AccessSiteTenants = {
  tenants: [
    {
      tenant: "globex-co",
      displayName: "Globex",
      administrators: [
        {
          subject: "s-bob",
          mine: false,
          account: true,
          email: "bob@example.com",
          githubLogin: "bob-k",
        },
        { subject: "s-robot", mine: false, account: false },
      ],
      unnamed: 2,
      createAccounts: false,
    },
    {
      tenant: "acme-co",
      displayName: "Acme",
      administrators: [
        {
          subject: "s-ada",
          mine: true,
          account: true,
          email: "ada@example.com",
          githubLogin: "ada-l",
        },
        { subject: "s-dan", mine: false },
      ],
      unnamed: 0,
      createAccounts: true,
    },
    {
      tenant: "umbrella-co",
      displayName: "Umbrella",
      administrators: [],
      unnamed: 3,
      createAccounts: true,
    },
    {
      tenant: "initech-co",
      displayName: "Initech",
      administrators: [],
      unnamed: 0,
      createAccounts: false,
    },
  ],
  truncated: false,
};

type WorkspaceLinkUnused = Exclude<AccessWorkspaceLink, { state: "Used" }>;

const workspaceLinkMade: Omit<WorkspaceLinkUnused, "link" | "state"> = {
  createAccounts: false,
  newAccounts: true,
  mintedBy: {
    subject: "s-ada",
    account: true,
    email: "ada@example.com",
    githubLogin: "ada-l",
  },
  mintedAtMs: Date.UTC(2026, 7, 20, 9, 0),
  expiresAtMs: Date.UTC(2026, 7, 27, 9, 0),
};

export function workspaceLinkListed(
  link: string,
  over: Partial<Omit<WorkspaceLinkUnused, "link">> = {},
): AccessWorkspaceLink {
  return { ...workspaceLinkMade, state: "Open", ...over, link };
}

export const workspaceLinksListed: AccessWorkspaceLinks = {
  links: [
    workspaceLinkListed("w-open", {
      note: "note-for-lisbon",
      createAccounts: true,
    }),
    {
      ...workspaceLinkMade,
      link: "w-used",
      state: "Used",
      note: "note-for-grace",
      usedBy: { subject: "s-grace" },
      usedAtMs: Date.UTC(2026, 7, 21, 9, 0),
      workspace: "northwind-co",
    },
    workspaceLinkListed("w-revoked", { state: "Revoked" }),
    workspaceLinkListed("w-expired", {
      state: "Expired",
      createAccounts: true,
    }),
  ],
};

export function workspaceCreated(status = 201): Response {
  return answer(
    { tenant: "northwind-co", subject: "s-owner", created: status === 201 },
    status,
  );
}

export interface WorkspacesDrawing {
  readonly abilities?: () => Response | Promise<Response>;
  readonly listing?: () => Response | Promise<Response>;
  readonly sent?: () => Response | Promise<Response>;
  readonly links?: () => Response | Promise<Response>;
  readonly linked?: (request: SentRequest) => Response | Promise<Response>;
  readonly copied?: string[];
}

export function drawWorkspaces(
  drawing: WorkspacesDrawing = {},
): Promise<DrawnStrict> {
  const abilities =
    drawing.abilities ?? (() => answer(workspacesAbilitiesEvery));
  const listing = drawing.listing ?? (() => answer(workspacesListed));
  const sent = drawing.sent ?? (() => workspaceCreated());
  const links = drawing.links ?? (() => answer({}, 404));
  const linked = drawing.linked ?? (() => answer({}, 404));
  return drawnStrict(
    <CopyProvider
      write={(text) => {
        drawing.copied?.push(text);
        return Promise.resolve(true);
      }}
    >
      <SiteWorkspacesPage />
    </CopyProvider>,
    (request: SentRequest) => {
      if (request.url === siteAbilitiesPath) return abilities();
      if (request.url === siteWorkspacesPath)
        return request.method === "GET" ? listing() : sent();
      if (!request.url.startsWith(siteWorkspaceLinksPath))
        return answer({}, 404);
      return request.url === siteWorkspaceLinksPath && request.method === "GET"
        ? links()
        : linked(request);
    },
  );
}

export function workspaceListReads(drawn: DrawnStrict): number {
  return drawn.sent.filter(
    (request) => request.url === siteWorkspacesPath && request.method === "GET",
  ).length;
}

export function workspaceLinksReads(drawn: DrawnStrict): number {
  return drawn.sent.filter(
    (request) =>
      request.url === siteWorkspaceLinksPath && request.method === "GET",
  ).length;
}

export function creationsSent(drawn: DrawnStrict): readonly SentRequest[] {
  return drawn.sent.filter((request) => request.method !== "GET");
}

function adminDrawn(line: HTMLElement): string {
  const who = line.firstElementChild;
  return who === null
    ? line.textContent
    : [...who.children].map((part) => part.textContent).join(" ");
}

export function workspaceRow(name: string): HTMLElement {
  const row = screen
    .getAllByRole("rowheader")
    .find((header) => header.textContent === name)
    ?.closest("tr");
  if (row === null || row === undefined)
    throw new Error(`no row draws ${name}`);
  return row;
}

export function workspacesDrawn(): readonly (readonly string[])[] {
  const table = screen.queryByRole("table", { name: "Workspaces" });
  if (table === null) return [];
  return within(table)
    .getAllByRole("rowheader")
    .map((header) => {
      const row = workspaceRow(header.textContent);
      return [
        header.textContent,
        ...within(row).queryAllByRole("listitem").map(adminDrawn),
        row.lastElementChild === null ? "" : tableText(row.lastElementChild),
      ];
    });
}
