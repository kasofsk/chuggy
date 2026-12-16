/**
 * The site's workspaces as the access plane answers them, and their page
 * drawn against a plane a case scripts: the reader's site abilities and the
 * list at their own paths, and every creation answered by the case.
 *
 * The site's workspace links are read at a path of their own, which answers
 * as a plane that keeps none unless the case says what it lists. The page is
 * drawn under a clipboard a case reads back, because a made link's copy
 * control is drawn only where there is one.
 */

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

/** Where the site's workspaces are listed, and where one is made. */
export const siteWorkspacesPath = "/access/v1/site/workspaces";

/** Where the site's workspace links are listed, and where one is made. */
export const siteWorkspaceLinksPath = "/access/v1/site/workspace-links";

/** Where one workspace link is revoked. */
export function siteWorkspaceLinkPath(link: string): string {
  return `${siteWorkspaceLinksPath}/${link}`;
}

export const workspacesWithheld = "A site admin creates workspaces";

/** The button that opens the New workspace dialog, and the dialog's name. */
export const workspaceOpener = "New workspace";

/** The New workspace dialog, open. */
export function workspaceDialog(): HTMLElement {
  return screen.getByRole("dialog", { name: workspaceOpener });
}

/** A reader who may make a workspace and hand account creation on with it. */
export const workspacesAbilitiesEvery: AccessSiteAbilities = {
  administer: true,
  createAccount: true,
  createTenant: true,
  manageAuthorities: true,
};

/** A reader who may make a workspace and nothing else. */
export const workspacesAbilitiesCreator: AccessSiteAbilities = {
  ...siteAbilitiesNone,
  createTenant: true,
};

/**
 * Workspaces out of name order, so a page that sorted them would show: one
 * with an account, an identity and a count beyond them, the reader's own
 * beside a subject no directory answered for, one whose admins are only
 * counted, and one with none.
 */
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

/** A workspace link nobody used, which is every state but the one that names who did. */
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

/** One workspace link the reader made, open, with no note and handing nothing on unless a case says otherwise. */
export function workspaceLinkListed(
  link: string,
  over: Partial<Omit<WorkspaceLinkUnused, "link">> = {},
): AccessWorkspaceLink {
  return { ...workspaceLinkMade, state: "Open", ...over, link };
}

/** A workspace link in each of its four states, newest first: the open one
 * noted and handing account creation on, the used one by a subject the
 * directory cannot name. */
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

/** What the plane answers a creation with: made, or found already theirs. */
export function workspaceCreated(status = 201): Response {
  return answer(
    { tenant: "northwind-co", subject: "s-owner", created: status === 201 },
    status,
  );
}

export interface WorkspacesDrawing {
  readonly abilities?: () => Response | Promise<Response>;
  /** What the list answers, read again after a creation. */
  readonly listing?: () => Response | Promise<Response>;
  /** What a creation is answered with. */
  readonly sent?: () => Response | Promise<Response>;
  /** What the site's links answer, a plane that keeps none where a case says nothing. */
  readonly links?: () => Response | Promise<Response>;
  /** What a link made or one revoked is answered with. */
  readonly linked?: (request: SentRequest) => Response | Promise<Response>;
  /** Every text the page put on the clipboard, in order. */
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

/** Every request the page sent but its reads. */
export function creationsSent(drawn: DrawnStrict): readonly SentRequest[] {
  return drawn.sent.filter((request) => request.method !== "GET");
}

/** One admin's line as a case reads it: each part it draws, a space between. */
function adminDrawn(line: HTMLElement): string {
  const who = line.firstElementChild;
  return who === null
    ? line.textContent
    : [...who.children].map((part) => part.textContent).join(" ");
}

/** One workspace's row, found by its name. */
export function workspaceRow(name: string): HTMLElement {
  const row = screen
    .getAllByRole("rowheader")
    .find((header) => header.textContent === name)
    ?.closest("tr");
  if (row === null || row === undefined)
    throw new Error(`no row draws ${name}`);
  return row;
}

/** Each row the table draws, in its order: the name, a line an admin, then
 * whom its admins may invite. */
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
