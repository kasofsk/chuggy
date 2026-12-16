import { fireEvent, screen, within } from "@testing-library/react";

import {
  accessProjectRoles,
  accessTenantRoles,
  type AccessInviteLink,
  type AccessInviteLinks,
  type AccessTenantAbilities,
  type AccessTenantPeople,
} from "../../../../src/contract/accessPlane.ts";
import { ConsoleWriteToasts } from "../../app/browser/consoleWrite.tsx";
import { TenantPeoplePage } from "../../app/browser/settings/TenantPeoplePage.tsx";
import {
  answer,
  drawnStrict,
  press,
  settled,
  turned,
} from "../screenHarness.tsx";
import type { DrawnStrict, SentRequest } from "../screenHarness.tsx";
import { textSaid } from "../textSaid.ts";

export const peopleTenant = "acme-co";

export const peoplePath = `/access/v1/tenants/${peopleTenant}/people`;

export const peopleWorkspacesPath = "/access/v1/workspaces";

export const peopleWorkspaceName = "Acme Co.";

export const abilitiesPath = `/access/v1/tenants/${peopleTenant}/abilities`;

export const invitationPath = `/access/v1/tenants/${peopleTenant}/invitations`;

export const linksPath = `/access/v1/tenants/${peopleTenant}/invite-links`;

export function linkPath(link: string): string {
  return `${linksPath}/${link}`;
}

type LinkUnused = Exclude<AccessInviteLink, { state: "Used" }>;

const linkMade: Omit<LinkUnused, "link" | "state"> = {
  role: "Member",
  projects: [],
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

export function linkListed(
  link: string,
  over: Partial<Omit<LinkUnused, "link">> = {},
): AccessInviteLink {
  return { ...linkMade, state: "Open", ...over, link };
}

export const linksListed: AccessInviteLinks = {
  links: [
    linkListed("l-open", {
      projects: [
        { project: "beacon-api", roles: ["Viewer", "Developer"] },
        { project: "atlas-web", roles: ["Dispatcher"] },
      ],
    }),
    {
      ...linkMade,
      link: "l-used",
      state: "Used",
      usedBy: { subject: "s-grace" },
      usedAtMs: Date.UTC(2026, 7, 21, 9, 0),
    },
    linkListed("l-revoked", { state: "Revoked", role: "Admin" }),
    linkListed("l-expired", { state: "Expired", newAccounts: false }),
  ],
};

export const peopleListed: AccessTenantPeople = {
  tenant: peopleTenant,
  projects: ["atlas-web", "beacon-api"],
  people: [
    {
      subject: "s-ada",
      mine: true,
      tenantRoles: ["Admin"],
      hostedRuns: true,
      personalRunners: false,
      unscopedChat: true,
      projects: [{ project: "atlas-web", roles: ["Admin", "Developer"] }],
      account: true,
      email: "ada@example.com",
      githubLogin: "ada-l",
    },
    {
      subject: "s-bob",
      mine: false,
      tenantRoles: ["Member"],
      hostedRuns: false,
      personalRunners: false,
      unscopedChat: true,
      projects: [],
      account: false,
    },
    {
      subject: "s-service",
      mine: false,
      tenantRoles: [],
      hostedRuns: true,
      personalRunners: false,
      unscopedChat: true,
      projects: [],
      account: false,
    },
  ],
  otherIssuers: 0,
  truncated: false,
};

export function peopleAbilitiesAll(
  projects: readonly string[] = peopleListed.projects,
): AccessTenantAbilities {
  return {
    tenant: peopleTenant,
    roles: [...accessTenantRoles],
    grantHostedRuns: true,
    grantPersonalRunners: false,
    grantUnscopedChat: false,
    administerTenant: true,
    createAccount: true,
    manageAuthorities: true,
    manageSiteHeldAuthorities: false,
    projects: projects.map((project) => ({
      project,
      roles: [...accessProjectRoles],
      manageAuthorities: true,
    })),
    truncated: false,
  };
}

export const peopleAbilitiesNone: AccessTenantAbilities = {
  ...peopleAbilitiesAll([]),
  roles: [],
  grantHostedRuns: false,
  grantPersonalRunners: false,
  grantUnscopedChat: false,
  administerTenant: false,
  createAccount: false,
  manageAuthorities: false,
};

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export function refused(status: number, code: string): Response {
  return answer({ error: { code, message: "refused" } }, status);
}

export interface PeopleDrawing {
  readonly listing?: () => Response | Promise<Response>;
  readonly abilities?: () => Response;
  readonly links?: () => Response | Promise<Response>;
  readonly workspaces?: () => Response | Promise<Response>;
  readonly inventory?: () => Response;
  readonly changed?: (request: SentRequest) => Response | Promise<Response>;
  readonly toasts?: boolean;
}

export function drawPeople(drawing: PeopleDrawing = {}): Promise<DrawnStrict> {
  const listing = drawing.listing ?? (() => answer(peopleListed));
  const abilities = drawing.abilities ?? (() => answer(peopleAbilitiesAll()));
  const links = drawing.links ?? (() => answer({}, 404));
  const inventory = drawing.inventory ?? (() => answer({}, 404));
  const changed = drawing.changed ?? noContent;
  const workspaces =
    drawing.workspaces ??
    (() =>
      answer({
        tenants: [
          {
            tenant: peopleTenant,
            displayName: peopleWorkspaceName,
            roles: ["Admin"],
            administer: true,
          },
        ],
        truncated: false,
      }));
  const page =
    drawing.toasts === true ? (
      <>
        <TenantPeoplePage />
        <ConsoleWriteToasts />
      </>
    ) : (
      <TenantPeoplePage />
    );
  return drawnStrict(page, (request: SentRequest) => {
    if (request.url === peoplePath && request.method === "GET")
      return listing();
    if (request.url === abilitiesPath && request.method === "GET")
      return abilities();
    if (request.url === linksPath && request.method === "GET") return links();
    if (request.url === peopleWorkspacesPath && request.method === "GET")
      return workspaces();
    if (request.url === "/api/v1/projects") return inventory();
    if (request.url.startsWith("/access/v1/")) return changed(request);
    return answer({}, 404);
  });
}

export function changesSent(drawn: DrawnStrict): readonly SentRequest[] {
  return drawn.sent.filter(
    (request) =>
      request.url.startsWith("/access/v1/") && request.method !== "GET",
  );
}

export function hostedRunsPath(subject: string): string {
  return `${peoplePath}/${subject}/hosted-runs`;
}

export function personalRunnersPath(subject: string): string {
  return `${peoplePath}/${subject}/personal-runners`;
}

export function unscopedChatPath(subject: string): string {
  return `${peoplePath}/${subject}/unscoped-chat`;
}

export function listReads(drawn: DrawnStrict): number {
  return drawn.sent.filter((request) => request.url === peoplePath).length;
}

export function abilitiesReads(drawn: DrawnStrict): number {
  return drawn.sent.filter((request) => request.url === abilitiesPath).length;
}

export function linksReads(drawn: DrawnStrict): number {
  return drawn.sent.filter(
    (request) => request.url === linksPath && request.method === "GET",
  ).length;
}

export function personRow(name: string): HTMLElement {
  const row = screen
    .getAllByRole("rowheader", { hidden: true })
    .find((header) => within(header).queryByText(name) !== null)
    ?.closest("tr");
  if (row === null || row === undefined)
    throw new Error(`no row draws ${name}`);
  return row;
}

function headedBy(header: Element): string {
  let drawn = header;
  while (drawn.firstElementChild !== null) drawn = drawn.firstElementChild;
  return drawn.textContent;
}

export function namedIn(table: string): readonly string[] {
  const drawn = screen.queryByRole("table", { name: table });
  if (drawn === null) return [];
  return within(drawn).getAllByRole("rowheader").map(headedBy);
}

export function heldIn(row: HTMLElement): readonly string[] {
  return within(row)
    .queryAllByRole("listitem", { hidden: true })
    .map((chip) => chip.textContent);
}

export function projectsIn(row: HTMLElement): readonly string[] {
  return within(row)
    .queryAllByRole("term")
    .map(
      (project) =>
        `${project.textContent}: ${project.nextElementSibling?.textContent ?? ""}`,
    );
}

export async function editorOf(name: string): Promise<HTMLElement> {
  await press(`Edit ${name}`);
  return screen.getByRole("dialog", { name });
}

export function boxStill(box: HTMLElement): boolean {
  return (
    box.hasAttribute("disabled") || box.getAttribute("aria-disabled") === "true"
  );
}

function boxDrawn(box: HTMLElement): string {
  const drawn = `${box.getAttribute("aria-label") ?? box.nextElementSibling?.textContent ?? ""}${box.getAttribute("aria-checked") === "true" ? "+" : ""}`;
  return boxStill(box) ? `(${drawn})` : drawn;
}

export function boxesIn(editor: HTMLElement, group: string): readonly string[] {
  const scope =
    group === "Workspace"
      ? within(editor).getByRole("group", { name: group })
      : within(editor).getByRole("row", { name: new RegExp(`^${group}`, "u") });
  return within(scope).queryAllByRole("checkbox").map(boxDrawn);
}

export function projectsOffered(dialog: HTMLElement): readonly string[] {
  const grid = within(dialog).queryByRole("table", { name: "Projects" });
  if (grid === null) return [];
  return within(grid).getAllByRole("rowheader").map(textSaid);
}

export async function boxPressed(
  dialog: HTMLElement,
  name: string,
): Promise<void> {
  await turned(() => {
    fireEvent.click(within(dialog).getByRole("checkbox", { name }));
  });
  await settled();
}
