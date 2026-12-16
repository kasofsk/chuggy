import { QueryClient } from "@tanstack/react-query";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderCopied } from "../copied.tsx";
import { expect, vi } from "vitest";
import type { MockInstance } from "vitest";
import type { ReactNode } from "react";

import type {
  AccessProjectAuthorities,
  AccessProjectPeople,
  AccessSiteAbilities,
  AccessSiteAuthorities,
  AccessTenantAbilities,
  AccessTenantAuthorities,
  AccessTenantPeople,
} from "../../../../src/contract/accessPlane.ts";
import { ProjectPermissionsPage } from "../../app/browser/settings/ProjectPermissionsPage.tsx";
import { SitePermissionsPage } from "../../app/browser/settings/SitePermissionsPage.tsx";
import { TenantPermissionsPage } from "../../app/browser/settings/TenantPermissionsPage.tsx";
import {
  siteAbilitiesQuery,
  sitePermissionsQuery,
  tenantAbilitiesQuery,
  tenantPeopleQuery,
  tenantPermissionsQuery,
} from "../../app/core/tenantQueries.ts";
import {
  answer,
  drawnStrict,
  openedStream,
  ScreenHarness,
  scriptedFetch,
  sectionOf,
  settled,
  turned,
} from "../screenHarness.tsx";
import type { DrawnStrict, SentRequest } from "../screenHarness.tsx";
import { tableText } from "../tableText.ts";

interface PermissionsSent {
  readonly sent: readonly SentRequest[];
}

export const permissionsTenant = "acme-co";

export const tenantAuthoritiesPath = `/access/v1/tenants/${permissionsTenant}/authorities`;

export const siteAuthoritiesPath = "/access/v1/site/authorities";

export const siteAbilitiesPath = "/access/v1/site/abilities";

export const siteAbilitiesNone: AccessSiteAbilities = {
  administer: false,
  createAccount: false,
  createTenant: false,
  manageAuthorities: false,
};

export const permissionsAbilitiesPath = `/access/v1/tenants/${permissionsTenant}/abilities`;

export const permissionsPeoplePath = `/access/v1/tenants/${permissionsTenant}/people`;

export const permissionsPeopleListed: AccessTenantPeople = {
  tenant: permissionsTenant,
  projects: [],
  people: [
    {
      subject: "s-ada",
      mine: false,
      tenantRoles: ["Admin"],
      hostedRuns: false,
      personalRunners: false,
      unscopedChat: true,
      projects: [],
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
  ],
  otherIssuers: 0,
  truncated: false,
};

export const permissionsAbilitiesTenant: AccessTenantAbilities = {
  tenant: permissionsTenant,
  roles: [],
  grantHostedRuns: false,
  grantPersonalRunners: false,
  grantUnscopedChat: false,
  administerTenant: false,
  createAccount: false,
  manageAuthorities: true,
  manageSiteHeldAuthorities: false,
  projects: [],
  truncated: false,
};

export const permissionsAbilitiesSite: AccessTenantAbilities = {
  ...permissionsAbilitiesTenant,
  manageAuthorities: false,
  manageSiteHeldAuthorities: true,
};

export const permissionsAbilitiesNone: AccessTenantAbilities = {
  ...permissionsAbilitiesTenant,
  manageAuthorities: false,
};

export const tenantAuthoritiesStarting: AccessTenantAuthorities = {
  tenant: permissionsTenant,
  authorities: [
    {
      authority: "AdminGranters",
      people: [],
      groups: ["TenantAdmins"],
      unnamed: 0,
    },
    {
      authority: "MemberGranters",
      people: [],
      groups: ["TenantAdmins"],
      unnamed: 0,
    },
    {
      authority: "HostedRunsGranters",
      people: [],
      groups: ["SiteAdmins"],
      unnamed: 0,
    },
    {
      authority: "AuthorityManagers",
      people: [],
      groups: ["TenantAdmins"],
      unnamed: 0,
    },
  ],
  truncated: false,
};

export const siteAuthoritiesStarting: AccessSiteAuthorities = {
  authorities: [
    {
      authority: "AccountCreators",
      people: [],
      groups: ["SiteAdmins"],
      tenants: [permissionsTenant, "globex-co"],
      unnamed: 0,
    },
    {
      authority: "TenantCreators",
      people: [],
      groups: ["SiteAdmins"],
      tenants: [],
      unnamed: 0,
    },
    {
      authority: "AuthorityManagers",
      people: [],
      groups: [],
      tenants: [],
      unnamed: 0,
    },
  ],
  truncated: false,
};

export const siteAuthoritiesHeld: AccessSiteAuthorities = {
  ...siteAuthoritiesStarting,
  authorities: [
    ...siteAuthoritiesStarting.authorities.filter(
      (held) => held.authority !== "AuthorityManagers",
    ),
    {
      authority: "AuthorityManagers",
      people: [
        {
          subject: "s-ada",
          mine: false,
          account: true,
          email: "ada@example.com",
        },
      ],
      groups: [],
      tenants: [permissionsTenant],
      unnamed: 2,
    },
  ],
};

export const permissionsProject = "atlas-web";

export const projectAuthoritiesPath = `/access/v1/tenants/${permissionsTenant}/projects/${permissionsProject}/authorities`;

export const projectPeoplePath = `/access/v1/tenants/${permissionsTenant}/projects/${permissionsProject}/people`;

export const projectAuthoritiesStarting: AccessProjectAuthorities = {
  tenant: permissionsTenant,
  project: permissionsProject,
  authorities: (
    [
      "AdminGranters",
      "DeveloperGranters",
      "DispatcherGranters",
      "ViewerGranters",
      "AuthorityManagers",
    ] as const
  ).map((authority) => ({
    authority,
    people: [],
    groups: ["TenantAdmins", "ProjectAdmins"],
    unnamed: 0,
  })),
  truncated: false,
};

export const projectPeopleListed: AccessProjectPeople = {
  tenant: permissionsTenant,
  project: permissionsProject,
  people: permissionsPeopleListed.people.map((person) => ({
    subject: person.subject,
    mine: person.mine,
    tenantAdmin: false,
    roles: ["Developer"],
    ...(person.account
      ? { account: true, email: person.email, githubLogin: person.githubLogin }
      : { account: false }),
  })),
  otherIssuers: 0,
  truncated: false,
};

export function unanswered(): Promise<Response> {
  return new Promise<Response>(() => undefined);
}

export interface PermissionsDrawing {
  readonly tenant?: () => Response | Promise<Response>;
  readonly site?: () => Response | Promise<Response>;
  readonly abilities?: () => Response;
  readonly people?: () => Response;
  readonly removed?: () => Response;
  readonly added?: () => Response | Promise<Response>;
}

function permissionsPageDrawn(
  page: ReactNode,
  drawing: PermissionsDrawing,
): Promise<DrawnStrict> {
  const tenant = drawing.tenant ?? (() => answer(tenantAuthoritiesStarting));
  const site = drawing.site ?? (() => answer({}, 404));
  const abilities = drawing.abilities ?? (() => answer({}, 404));
  const people = drawing.people ?? (() => answer({}, 404));
  const removed =
    drawing.removed ?? (() => new Response(null, { status: 204 }));
  const added = drawing.added ?? (() => new Response(null, { status: 204 }));
  return drawnStrict(page, (request: SentRequest) => {
    if (request.method === "DELETE") return removed();
    if (request.method === "POST") return added();
    if (request.url === permissionsPeoplePath) return people();
    if (request.url === tenantAuthoritiesPath) return tenant();
    if (request.url === siteAuthoritiesPath) return site();
    if (request.url === permissionsAbilitiesPath) return abilities();
    return answer({}, 404);
  });
}

export function drawPermissions(
  drawing: PermissionsDrawing = {},
): Promise<DrawnStrict> {
  return permissionsPageDrawn(<TenantPermissionsPage />, drawing);
}

export function drawSitePermissions(
  drawing: PermissionsDrawing = {},
): Promise<DrawnStrict> {
  return permissionsPageDrawn(<SitePermissionsPage />, {
    site: () => answer(siteAuthoritiesStarting),
    ...drawing,
  });
}

export function expectPermissionsReread(
  invalidated: MockInstance<QueryClient["invalidateQueries"]>,
): void {
  for (const query of [
    tenantPermissionsQuery,
    sitePermissionsQuery,
    siteAbilitiesQuery,
    tenantPeopleQuery,
    tenantAbilitiesQuery,
  ])
    expect(invalidated).toHaveBeenCalledWith({
      queryKey: query(permissionsTenant).queryKey,
    });
}

function permissionsDrawnWords(node: Node): string {
  if (node instanceof HTMLButtonElement) return "";
  if (!(node instanceof Element)) return node.textContent ?? "";
  return [...node.childNodes].map(permissionsDrawnWords).join("");
}

export function permissionsDrawn(
  title: string,
): readonly { readonly name: string; readonly holders: readonly string[] }[] {
  return within(sectionOf(title))
    .getAllByRole("row")
    .slice(1)
    .map((row) => ({
      name: within(row).getByRole("rowheader").textContent,
      holders: within(row)
        .queryAllByRole("listitem")
        .map(permissionsDrawnWords),
    }));
}

export function removalsSent(drawn: PermissionsSent): readonly SentRequest[] {
  return drawn.sent.filter((request) => request.method === "DELETE");
}

export function additionsSent(drawn: PermissionsSent): readonly SentRequest[] {
  return drawn.sent.filter((request) => request.method === "POST");
}

export function readsOf(drawn: PermissionsSent, path: string): number {
  return drawn.sent.filter((request) => request.url === path).length;
}

export function removeButtons(title: string): readonly string[] {
  return within(sectionOf(title))
    .queryAllByRole("button", { name: /^Remove / })
    .map((button) => button.textContent);
}

export function permissionCell(title: string, name: string): string {
  const row = within(sectionOf(title))
    .getByRole("rowheader", { name })
    .closest("tr");
  if (row === null) throw new Error(`no row draws ${name}`);
  const cell = within(row).getAllByRole("cell")[0];
  return cell === undefined ? "" : tableText(cell);
}

export function sectionDrawn(title: string): boolean {
  return (
    screen.queryByRole("region", { name: new RegExp(`^${title}`) }) !== null
  );
}

export interface ProjectPermissionsDrawing {
  readonly authorities?: () => Response | Promise<Response>;
  readonly people?: () => Response;
  readonly removed?: () => Response;
  readonly added?: () => Response | Promise<Response>;
}

export async function drawProjectPermissions(
  drawing: ProjectPermissionsDrawing = {},
): Promise<PermissionsSent> {
  const authorities =
    drawing.authorities ?? (() => answer(projectAuthoritiesStarting));
  const people = drawing.people ?? (() => answer(projectPeopleListed));
  const scripted = scriptedFetch((request) => {
    if (request.method === "DELETE")
      return drawing.removed?.() ?? new Response(null, { status: 204 });
    if (request.method === "POST")
      return drawing.added?.() ?? new Response(null, { status: 204 });
    if (request.url === projectAuthoritiesPath) return authorities();
    if (request.url === projectPeoplePath) return people();
    return answer({}, 404);
  });
  vi.stubGlobal("fetch", scripted.fetch);
  renderCopied(
    <ScreenHarness
      partition={{ tenant: permissionsTenant, project: permissionsProject }}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={openedStream().ports.fetch}
    >
      <ProjectPermissionsPage />
    </ScreenHarness>,
  );
  await settled();
  return { sent: scripted.sent };
}

export function addButtons(title: string): readonly string[] {
  return within(sectionOf(title))
    .queryAllByRole("button", { name: /^Add to / })
    .map((button) => button.textContent);
}

export async function opened(title: string, permission: string): Promise<void> {
  await turned(() => {
    fireEvent.click(
      within(sectionOf(title)).getByRole("button", {
        name: `Add to ${permission}`,
      }),
    );
  });
  await settled();
}

export function dialog(): HTMLElement {
  return screen.getByRole("dialog", { name: "Add holder" });
}

export function choicesOffered(): readonly string[] {
  return within(dialog())
    .queryAllByRole("radio")
    .map((radio) => {
      const label = document.querySelector(`label[for="${radio.id}"]`);
      return label?.textContent ?? "";
    });
}

export async function chosen(name: string): Promise<void> {
  await turned(() => {
    fireEvent.click(within(dialog()).getByRole("radio", { name }));
  });
}

export async function added(): Promise<void> {
  await turned(() => {
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add" }));
  });
  await settled();
}
