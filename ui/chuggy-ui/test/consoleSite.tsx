import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { act, cleanup } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { StrictMode, useState } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { toJSONSchema } from "zod";
import type { z } from "zod";

import {
  builtInThemeDefault,
  builtInThemes,
} from "../../../src/contract/appearance.ts";
import { ticketActionReachResponseSchema } from "../../../src/contract/actionReach.ts";
import {
  accessCallerAccountSchema,
  accessCallerTenantsSchema,
  accessInviteLinksSchema,
  accessSiteTenantsSchema,
  accessWorkspaceLinksSchema,
  accessProjectAuthoritiesSchema,
  accessProjectPeopleSchema,
  accessSiteAbilitiesSchema,
  accessSiteAuthoritiesSchema,
  accessTenantAbilitiesSchema,
  accessTenantAuthoritiesSchema,
  accessTenantPeopleSchema,
} from "../../../src/contract/accessPlane.ts";
import {
  agentAccountsResponseSchema,
  projectAppearanceResponseSchema,
  projectImagesResponseSchema,
  projectThemeResponseSchema,
  ownedThemesResponseSchema,
  themeChoiceResponseSchema,
  chatAbilitiesResponseSchema,
  chatHostResponseSchema,
  chatThreadsResponseSchema,
  configurationResponseSchema,
  configurationsResponseSchema,
  dispatchViewResponseSchema,
  draftInitializationResponseSchema,
  draftResponseSchema,
  epicGraphResponseSchema,
  epicHistoryResponseSchema,
  epicListResponseSchema,
  epicViewResponseSchema,
  executionPlacementResponseSchema,
  executionsResponseSchema,
  runContextResponseSchema,
  runTurnsResponseSchema,
  sessionContextResponseSchema,
  forgeAppsResponseSchema,
  forgeInstallationPermissionsResponseSchema,
  forgeInstallationsResponseSchema,
  hostedRunsResponseSchema,
  inboxResponseSchema,
  personalRunnerPermitResponseSchema,
  personalRunnerResponseSchema,
  projectAbilitiesResponseSchema,
  projectInventoryResponseSchema,
  projectRepositoriesResponseSchema,
  projectResponseSchema,
  selectorProjectSettingsResponseSchema,
  selectorSettingsHistoryResponseSchema,
  projectDeletionResponseSchema,
  tenantDeletionResponseSchema,
  sessionPlacementResponseSchema,
  threadResponseSchema,
  threadsResponseSchema,
  threadTranscriptResponseSchema,
  ticketLandingsResponseSchema,
  landingQueuesResponseSchema,
  ticketNativeActionsResponseSchema,
  ticketResponseSchema,
} from "../../../src/contract/responses.ts";
import type { InboxResponse } from "../../../src/contract/responses.ts";
import { accessTokensResponseSchema } from "../../../src/contract/accessToken.ts";
import {
  connectorHistoryResponseSchema,
  connectorsResponseSchema,
} from "../../../src/contract/connectorAdministration.ts";
import { InviteProvider } from "../app/browser/InvitePage.tsx";
import { consoleRouterOver } from "../app/browser/routes.tsx";
import { SessionProvider, useSilentRefresh } from "../app/browser/session.tsx";
import { copyLocale } from "../app/copy/catalog.ts";
import type { ApiFetchInit } from "../app/core/apiRequest.ts";
import { panelQueryDefaults } from "../app/core/panelQueryDefaults.ts";
import { projectStreamHeartbeatMs } from "../app/core/projectStream.ts";
import type {
  SessionHolder,
  SessionSnapshot,
} from "../app/core/sessionHolder.ts";
import type { StreamResponse } from "../app/core/streamConnection.ts";
import { consoleNetworkHeld } from "./consoleNetwork.ts";
import {
  contextReading,
  contextRow,
  contextSessionBody,
  contextWindow,
} from "./contextFixture.ts";
import type { ConsoleNetwork } from "./consoleNetwork.ts";
import { forgeInstallationsFixture } from "./forgeInstallationsFixture.ts";
import { inviteBrowser } from "./inviteDouble.ts";
import { selectorSettingsBody } from "./selectorSettingsFixture.ts";
import { abilitiesEvery } from "./projectAbilitiesFixture.ts";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import {
  answer,
  ticketLandedNowhere,
  ticketLandingsNone,
} from "./screenHarness.tsx";
import { elementScrollToStubbed } from "./scrolling.ts";
import { sessionPlacementBody } from "./sessionPlacementFixture.ts";
import {
  permissionsAbilitiesTenant,
  permissionsPeopleListed,
  projectAuthoritiesStarting,
  projectPeopleListed,
  siteAuthoritiesStarting,
  tenantAuthoritiesStarting,
} from "./settings/permissionsFixture.tsx";
import {
  workspaceLinksListed,
  workspacesAbilitiesEvery,
  workspacesListed,
} from "./settings/siteWorkspacesFixture.tsx";
import { linksListed } from "./settings/tenantPeopleFixture.tsx";
import { frame, streamServer } from "./streamDouble.ts";
import type { StreamServer } from "./streamDouble.ts";
import {
  threadBody,
  threadMineSession,
  threadsBody,
  threadTranscriptPage,
} from "./threadFixture.ts";
import {
  creationBinding,
  creationDeclared,
  creationDraft,
  creationInitialization,
  creationListed,
  creationPartition,
} from "./ticketCreationFixture.ts";
import { ticketDispatchViewOf, ticketPageTicket } from "./ticketPageFixture.ts";
import { ConsoleStoreProvided } from "./consoleStoreProvided.tsx";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import { executionPlacementBody } from "./workRunnerFixture.ts";

export const consolePartition = creationPartition;

export const consoleRepository = "https://forge.test/kasofsk/chuggy";

const consoleEpic = {
  number: 7,
  revision: 1,
  title: "billing-epic-7",
  visibility: "Active",
  progress: {
    byPhase: {
      Pending: 1,
      Work: 0,
      Evaluation: 0,
      Finalization: 0,
      Done: 0,
      Escalated: 0,
      Revoked: 0,
    },
    drafts: 0,
    done: 0,
    total: 1,
  },
  status: "not_started",
  waitingOnOutside: [],
} as const;

const consoleInstallations = {
  ...forgeInstallationsFixture,
  installations: forgeInstallationsFixture.installations.map(
    (installation) => ({
      ...installation,
      account: `${installation.account}-org`,
    }),
  ),
};

export const consoleRouteParameters: Readonly<Record<string, string>> = {
  tenant: consolePartition.tenant,
  project: consolePartition.project,
  ticket: String(ticketPageTicket.ticket),
  task: "1",
  session: threadMineSession,
  repository: encodeURIComponent(consoleRepository),
  epic: String(consoleEpic.number),
};

export const consoleInboxTicket = 42;

const consoleInbox: InboxResponse = {
  entries: [
    {
      ticket: {
        ...ticketPageTicket,
        phase: "Pending",
        ticket: consoleInboxTicket,
      },
      actions: [],
    },
  ],
  count: 1,
  more: false,
};

interface ConsoleRead {
  readonly path: RegExp;
  readonly schema: z.ZodType;
  readonly body: (url: URL) => unknown;
}

const tenantPath = `/api/v1/tenants/${consolePartition.tenant}`;
const projectPath = `${tenantPath}/projects/${consolePartition.project}`;
const accessTenantPath = `/access/v1/tenants/${consolePartition.tenant}`;
const ticketPath = `${projectPath}/tickets/`;

function consoleTicketOf(url: URL): number {
  return Number(url.pathname.slice(ticketPath.length).split("/")[0]);
}

function consoleReadUnder(path: string, rest: string): RegExp {
  return new RegExp(
    `^${path.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}${rest}$`,
    "u",
  );
}

function consoleReadAt(path: string): RegExp {
  return consoleReadUnder(path, "");
}

const consoleReads: readonly ConsoleRead[] = [
  {
    path: consoleReadAt(`${projectPath}/epics`),
    schema: epicListResponseSchema,
    body: () => ({ epics: [consoleEpic] }),
  },
  {
    path: consoleReadAt(`${projectPath}/epics/${String(consoleEpic.number)}`),
    schema: epicViewResponseSchema,
    body: () => ({
      ...consoleEpic,
      description: "",
      tickets: [ticketPageTicket.ticket],
    }),
  },
  {
    path: consoleReadAt(
      `${projectPath}/epics/${String(consoleEpic.number)}/history`,
    ),
    schema: epicHistoryResponseSchema,
    body: () => ({
      revisions: [
        {
          revision: consoleEpic.revision,
          changedAt: "2026-08-27T00:00:00Z",
          actor: {
            kind: "user",
            subject: projectPeopleListed.people[0]?.subject ?? "",
          },
          title: consoleEpic.title,
          visibility: consoleEpic.visibility,
          changes: { kind: "Created" },
        },
      ],
    }),
  },
  {
    path: consoleReadAt(
      `${projectPath}/epics/${String(consoleEpic.number)}/graph`,
    ),
    schema: epicGraphResponseSchema,
    body: () => ({
      nodes: [
        {
          ticket: ticketPageTicket.ticket,
          phase: "Pending",
          member: true,
        },
      ],
      edges: [],
    }),
  },
  {
    path: consoleReadAt("/api/v1/projects"),
    schema: projectInventoryResponseSchema,
    body: () => ({
      projects: [{ ...consolePartition, name: consolePartition.project }],
    }),
  },
  {
    path: consoleReadAt(projectPath),
    schema: projectResponseSchema,
    body: (url) => ({
      partition: consolePartition,
      sequence: 42,
      tickets: url.searchParams.has("phase") ? [] : [ticketPageTicket],
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/abilities`),
    schema: projectAbilitiesResponseSchema,
    body: () => abilitiesEvery,
  },
  {
    path: consoleReadAt(`${projectPath}/access-tokens`),
    schema: accessTokensResponseSchema,
    body: () => ({
      tokens: [
        {
          token: "token-1",
          name: "deploy-1",
          access: "Read",
          maker: abilitiesEvery.principal,
          createdAt: "2026-08-27T00:00:00Z",
          expiresAt: "2026-09-26T00:00:00Z",
        },
      ],
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/connectors`),
    schema: connectorsResponseSchema,
    body: () => ({
      connectors: [
        {
          name: "deploy-aws",
          revision: 1,
          kind: "Aws",
          settings: { roleArn: "arn:aws:iam::123456789012:role/deploy-aws" },
        },
      ],
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/connectors/history`),
    schema: connectorHistoryResponseSchema,
    body: () => ({
      changes: [
        {
          change: 1,
          changedAt: "2026-08-27T00:00:00Z",
          author: {
            kind: "user",
            subject: projectPeopleListed.people[0]?.subject ?? "",
          },
          name: "deploy-aws",
          action: "Created",
          kind: "Aws",
          settings: { roleArn: "arn:aws:iam::123456789012:role/deploy-aws" },
        },
      ],
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/inbox`),
    schema: inboxResponseSchema,
    body: () => consoleInbox,
  },
  {
    path: consoleReadAt(`${projectPath}/selector-settings`),
    schema: selectorProjectSettingsResponseSchema,
    body: () => selectorSettingsBody(12, { northStar: "north-star-1" }),
  },
  {
    path: consoleReadAt(`${projectPath}/selector-settings/history`),
    schema: selectorSettingsHistoryResponseSchema,
    body: () => ({ revisions: [] }),
  },
  {
    path: consoleReadAt(`${projectPath}/threads`),
    schema: threadsResponseSchema,
    body: () => threadsBody(),
  },
  {
    path: consoleReadUnder(`${projectPath}/threads/`, "[^/]+"),
    schema: threadResponseSchema,
    body: (url) =>
      threadBody({
        session: decodeURIComponent(url.pathname.split("/").at(-1) ?? ""),
      }),
  },
  {
    path: consoleReadUnder(`${projectPath}/threads/`, "[^/]+/transcript"),
    schema: threadTranscriptResponseSchema,
    body: () => threadTranscriptPage(0),
  },
  {
    path: consoleReadUnder(`${projectPath}/threads/`, "[^/]+/context"),
    schema: sessionContextResponseSchema,
    body: () => contextSessionBody([{ ordinal: 1, total: 125_280 }]),
  },
  {
    path: consoleReadAt(`${projectPath}/session-placement`),
    schema: sessionPlacementResponseSchema,
    body: () => sessionPlacementBody(),
  },
  {
    path: consoleReadAt(`${projectPath}/execution-placement`),
    schema: executionPlacementResponseSchema,
    body: () => executionPlacementBody(),
  },
  {
    path: consoleReadAt(`${projectPath}/deletion`),
    schema: projectDeletionResponseSchema,
    body: () => ({ held: ["ReleasedTicket"] }),
  },
  {
    path: consoleReadAt(`${projectPath}/hosted-runs`),
    schema: hostedRunsResponseSchema,
    body: () => ({ granted: true }),
  },
  {
    path: consoleReadAt(`${projectPath}/repositories`),
    schema: projectRepositoriesResponseSchema,
    body: () => ({
      repositories: [
        creationListed(creationBinding(consoleRepository), "Imported"),
      ],
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/configurations`),
    schema: configurationsResponseSchema,
    body: () => ({
      configurations: [
        creationDeclared("n-development", consoleRepository, "dev-config-1"),
      ],
    }),
  },
  {
    path: consoleReadUnder(`${projectPath}/configurations/`, "[^/]+"),
    schema: configurationResponseSchema,
    body: (url) => ({
      ...creationInitialization.configuration,
      revision: decodeURIComponent(url.pathname.split("/").at(-1) ?? ""),
    }),
  },
  {
    path: consoleReadUnder(`${projectPath}/draft-initializations/`, "[^/]+"),
    schema: draftInitializationResponseSchema,
    body: (url) => ({
      ...creationInitialization,
      configuration: {
        ...creationInitialization.configuration,
        revision: decodeURIComponent(url.pathname.split("/").at(-1) ?? ""),
      },
    }),
  },
  {
    path: consoleReadUnder(
      `${projectPath}/executions/`,
      "[^/]+/attempts/[^/]+/turns",
    ),
    schema: runTurnsResponseSchema,
    body: () => ({
      turns: [contextRow(1, { read: 10_000 }), contextRow(2, { read: 14_000 })],
    }),
  },
  {
    path: consoleReadUnder(
      `${projectPath}/executions/`,
      "[^/]+/attempts/[^/]+/context",
    ),
    schema: runContextResponseSchema,
    body: () => ({ readings: [contextReading(1, 2, contextWindow())] }),
  },
  {
    path: consoleReadAt(`${projectPath}/executions`),
    schema: executionsResponseSchema,
    body: () => ({ executions: [] }),
  },
  {
    path: consoleReadAt(`${projectPath}/dispatch-view`),
    schema: dispatchViewResponseSchema,
    body: () => ticketDispatchViewOf(consolePartition, []),
  },
  {
    path: consoleReadUnder(ticketPath, "[0-9]+"),
    schema: ticketResponseSchema,
    body: (url) => ({ ...ticketPageTicket, ticket: consoleTicketOf(url) }),
  },
  {
    path: consoleReadUnder(ticketPath, "[0-9]+/native-actions"),
    schema: ticketNativeActionsResponseSchema,
    body: () => ({ actions: [] }),
  },
  {
    path: consoleReadUnder(ticketPath, "[0-9]+/landings"),
    schema: ticketLandingsResponseSchema,
    body: () => ticketLandingsNone,
  },
  {
    path: consoleReadAt(`${projectPath}/landing-queues`),
    schema: landingQueuesResponseSchema,
    body: () => ({ queues: [], truncated: false }),
  },
  {
    path: consoleReadUnder(ticketPath, "[0-9]+/action-reach"),
    schema: ticketActionReachResponseSchema,
    body: () => ticketLandedNowhere,
  },
  {
    path: consoleReadUnder(`${projectPath}/drafts/`, "[0-9]+"),
    schema: draftResponseSchema,
    body: () => ({ ...creationDraft, ticket: ticketPageTicket.ticket }),
  },
  {
    path: consoleReadAt(`${tenantPath}/chat/abilities`),
    schema: chatAbilitiesResponseSchema,
    body: () => ({
      principal: abilitiesEvery.principal,
      openUnscopedChat: true,
      executeHosted: true,
      registerPersonalRunner: true,
      administerTenant: true,
    }),
  },
  {
    path: consoleReadAt(`${tenantPath}/chat/threads`),
    schema: chatThreadsResponseSchema,
    body: () => ({ threads: [] }),
  },
  {
    path: consoleReadUnder(`${tenantPath}/chat/threads/`, "[^/]+"),
    schema: threadResponseSchema,
    body: (url) =>
      threadBody({
        session: decodeURIComponent(url.pathname.split("/").at(-1) ?? ""),
      }),
  },
  {
    path: consoleReadUnder(`${tenantPath}/chat/threads/`, "[^/]+/transcript"),
    schema: threadTranscriptResponseSchema,
    body: () => threadTranscriptPage(0),
  },
  {
    path: consoleReadUnder(`${tenantPath}/chat/threads/`, "[^/]+/context"),
    schema: sessionContextResponseSchema,
    body: () => contextSessionBody([{ ordinal: 1, total: 125_280 }]),
  },
  {
    path: consoleReadAt(`${tenantPath}/forge-installations`),
    schema: forgeInstallationsResponseSchema,
    body: () => consoleInstallations,
  },
  {
    path: consoleReadUnder(
      `${tenantPath}/forge-installations/`,
      "[^/]+/permissions",
    ),
    schema: forgeInstallationPermissionsResponseSchema,
    body: () => ({
      permissions: "Current",
      settingsUrl: "https://github.com/settings/installations/11",
    }),
  },
  {
    path: consoleReadAt("/api/v1/forge/github"),
    schema: forgeAppsResponseSchema,
    body: () => ({ apps: [] }),
  },
  {
    path: consoleReadAt(`${tenantPath}/personal-runner-permit`),
    schema: personalRunnerPermitResponseSchema,
    body: () => ({ granted: true }),
  },
  {
    path: consoleReadAt(`${tenantPath}/personal-runner`),
    schema: personalRunnerResponseSchema,
    body: () => ({
      runners: [
        {
          id: "runner-one",
          capabilities: [],
          registeredAt: "2026-08-26T00:00:00Z",
          live: true,
          executionsLive: false,
          held: [],
          heldTruncated: false,
        },
      ],
      projects: [],
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/appearance`),
    schema: projectAppearanceResponseSchema,
    body: () => ({
      theme: builtInThemes[builtInThemeDefault],
      layer: "BuiltInDefault",
      layers: {},
    }),
  },
  {
    path: consoleReadAt(`${projectPath}/appearance/theme`),
    schema: projectThemeResponseSchema,
    body: () => ({ administers: true }),
  },
  {
    path: consoleReadAt(`${projectPath}/appearance/images`),
    schema: projectImagesResponseSchema,
    body: () => ({ administers: true }),
  },
  {
    path: consoleReadAt("/api/v1/appearance/choice"),
    schema: themeChoiceResponseSchema,
    body: () => ({}),
  },
  {
    path: consoleReadAt("/api/v1/appearance/themes"),
    schema: ownedThemesResponseSchema,
    body: () => ({ themes: [] }),
  },
  {
    path: consoleReadAt("/api/v1/agent-accounts"),
    schema: agentAccountsResponseSchema,
    body: () => ({
      accounts: (["Claude", "Codex"] as const).map((agent) => ({
        agent,
        settings: {
          fiveHourPercent: 90,
          sevenDayPercent: 90,
          pausesThreads: false,
        },
        readings: [],
      })),
    }),
  },
  {
    path: consoleReadAt(`${tenantPath}/deletion`),
    schema: tenantDeletionResponseSchema,
    body: () => ({ held: ["Project"] }),
  },
  {
    path: consoleReadAt(`${tenantPath}/chat-host`),
    schema: chatHostResponseSchema,
    body: () => ({
      id: "host-one",
      registeredAt: "2026-08-26T00:00:00Z",
      live: true,
    }),
  },
  {
    path: consoleReadAt("/access/v1/site/abilities"),
    schema: accessSiteAbilitiesSchema,
    body: () => workspacesAbilitiesEvery,
  },
  {
    path: consoleReadAt("/access/v1/site/authorities"),
    schema: accessSiteAuthoritiesSchema,
    body: () => siteAuthoritiesStarting,
  },
  {
    path: consoleReadAt("/access/v1/site/workspaces"),
    schema: accessSiteTenantsSchema,
    body: () => workspacesListed,
  },
  {
    path: consoleReadAt("/access/v1/site/workspace-links"),
    schema: accessWorkspaceLinksSchema,
    body: () => workspaceLinksListed,
  },
  {
    path: consoleReadAt("/access/v1/workspaces"),
    schema: accessCallerTenantsSchema,
    body: () => ({ tenants: [], truncated: false }),
  },
  {
    path: consoleReadAt("/access/v1/account"),
    schema: accessCallerAccountSchema,
    body: () => ({
      subject: "subject-one",
      principal: "issuer subject-one",
      githubLogin: "ada-lovelace",
      email: "ada@example.com",
    }),
  },
  {
    path: consoleReadAt(`${accessTenantPath}/abilities`),
    schema: accessTenantAbilitiesSchema,
    body: () => permissionsAbilitiesTenant,
  },
  {
    path: consoleReadAt(`${accessTenantPath}/people`),
    schema: accessTenantPeopleSchema,
    body: () => permissionsPeopleListed,
  },
  {
    path: consoleReadAt(`${accessTenantPath}/invite-links`),
    schema: accessInviteLinksSchema,
    body: () => linksListed,
  },
  {
    path: consoleReadAt(`${accessTenantPath}/authorities`),
    schema: accessTenantAuthoritiesSchema,
    body: () => tenantAuthoritiesStarting,
  },
  {
    path: consoleReadAt(
      `${accessTenantPath}/projects/${consolePartition.project}/people`,
    ),
    schema: accessProjectPeopleSchema,
    body: () => projectPeopleListed,
  },
  {
    path: consoleReadAt(
      `${accessTenantPath}/projects/${consolePartition.project}/authorities`,
    ),
    schema: accessProjectAuthoritiesSchema,
    body: () => projectAuthoritiesStarting,
  },
];

export interface ConsoleSite extends ConsoleNetwork {
  up: boolean;
  failing: RegExp | undefined;
  readonly reads: string[];
  readonly unrouted: string[];
  readonly drifted: string[];
  readonly served: string[];
  readonly updatesInRender: string[];
  readonly cursorsDropped: number[];
  readonly stream: StreamServer;
  readonly carryingLostAtMs: () => number | undefined;
  readonly emit: (event: string, data: unknown) => void;
  readonly close: () => void;
  readonly cut: () => void;
}

const consoleSiteBusySeconds = "5";

const consoleSiteLatencyMs = 50;

function consoleSiteLate<T>(answered: () => T | Promise<T>): Promise<T> {
  return new Promise<T>((resolve) => {
    setTimeout(() => {
      resolve(answered());
    }, consoleSiteLatencyMs);
  });
}

function consoleSiteCodes(schema: z.ZodType): ReadonlySet<string> {
  const codes = new Set<string>();
  const walked = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    if (Array.isArray(node)) {
      for (const item of node) walked(item);
      return;
    }
    const held = node as Readonly<Record<string, unknown>>;
    const enumerated: unknown = held["enum"];
    const fixedValues: readonly unknown[] = Array.isArray(enumerated)
      ? enumerated
      : [];
    for (const fixed of [...fixedValues, held["const"]])
      if (typeof fixed === "string") codes.add(fixed);
    for (const value of Object.values(held)) walked(value);
  };
  walked(toJSONSchema(schema, { io: "input", unrepresentable: "any" }));
  return codes;
}

export function consoleSiteServedOf(
  schema: z.ZodType,
  body: unknown,
): readonly string[] {
  const codes = consoleSiteCodes(schema);
  const served: string[] = [];
  const walked = (node: unknown): void => {
    if (typeof node === "string") {
      if (!codes.has(node)) served.push(node);
    } else if (typeof node === "object" && node !== null)
      for (const value of Object.values(node)) walked(value);
  };
  walked(body);
  return served;
}

function consoleSiteRead(site: ConsoleSite, url: string): Response {
  const address = new URL(url, "http://console.test");
  site.reads.push(`${address.pathname}${address.search}`);
  const read = consoleReads.find((entry) => entry.path.test(address.pathname));
  if (read === undefined) {
    site.unrouted.push(`GET ${url}`);
    return answer({ error: { code: "NotFound" } }, 404);
  }
  if (site.failing?.test(address.pathname) === true)
    return answer({ error: { code: "InternalError" } }, 500);
  const body = read.body(address);
  site.served.push(...consoleSiteServedOf(read.schema, body));
  const parsed = read.schema.safeParse(body);
  if (!parsed.success) site.drifted.push(`${url}: ${parsed.error.message}`);
  return answer(body);
}

function consoleSiteAnswered(
  site: ConsoleSite,
  url: string,
  init: ApiFetchInit,
): Response {
  if (!site.up)
    return new Response("", {
      status: 503,
      headers: { "retry-after": consoleSiteBusySeconds },
    });
  if (init.method !== "GET") {
    site.unrouted.push(`${init.method} ${url}`);
    return answer({ error: { code: "NotFound" } }, 404);
  }
  return consoleSiteRead(site, url);
}

interface ConsoleSiteLogged {
  readonly id: number;
  readonly chunk: string;
}

interface ConsoleSiteStream {
  readonly logged: ConsoleSiteLogged[];
  nextId: number;
  deliveredId: number | undefined;
  lostAtMs: number | undefined;
}

function consoleSiteReplayed(
  held: ConsoleSiteStream,
  site: ConsoleSite,
): readonly string[] {
  const asked = site.stream.headersSeen.at(-1)?.["last-event-id"];
  if (asked === undefined) {
    if (held.deliveredId !== undefined)
      site.cursorsDropped.push(held.deliveredId);
    return [];
  }
  const cursor = Number(asked);
  const replayed = held.logged.filter((logged) => logged.id > cursor);
  const newest = replayed.at(-1);
  if (newest !== undefined) held.deliveredId = newest.id;
  return replayed.map((logged) => logged.chunk);
}

export function consoleSiteOpened(): ConsoleSite {
  const held: ConsoleSiteStream = {
    logged: [],
    nextId: 1,
    deliveredId: undefined,
    lostAtMs: Date.now(),
  };
  const lost = (): void => {
    held.lostAtMs ??= Date.now();
  };
  const site: ConsoleSite = {
    up: true,
    failing: undefined,
    reads: [],
    unrouted: [],
    drifted: [],
    served: [],
    updatesInRender: [],
    cursorsDropped: [],
    stream: streamServer(() => {
      if (!site.up) {
        lost();
        return { status: 503, retryAfter: consoleSiteBusySeconds };
      }
      held.lostAtMs = undefined;
      return {
        status: 200,
        chunks: [
          frame("ready", undefined, { version: 1 }),
          frame("source", undefined, { version: 1, state: "live" }),
          ...consoleSiteReplayed(held, site),
        ],
        hold: true,
      };
    }),
    carryingLostAtMs: () => held.lostAtMs,
    emit: (event, data) => {
      const id = held.nextId;
      held.nextId += 1;
      const chunk = frame(event, String(id), data);
      held.logged.push({ id, chunk });
      if (held.lostAtMs !== undefined) return;
      held.deliveredId = id;
      site.stream.push(chunk);
    },
    close: () => {
      lost();
      site.stream.close();
    },
    cut: () => {
      lost();
      site.stream.cut();
    },
    apiFetch: (url, init) =>
      consoleSiteLate(() => consoleSiteAnswered(site, url, init)),
    streamFetch: (url, init): Promise<StreamResponse> =>
      consoleSiteLate(() => site.stream.ports.fetch(url, init)),
  };
  setInterval(() => {
    if (held.lostAtMs === undefined) site.stream.push(": heartbeat\n\n");
  }, projectStreamHeartbeatMs);
  return site;
}

export interface ConsoleSession {
  readonly holder: SessionHolder;
  readonly renewals: () => number;
}

const consoleSignedIn: SessionSnapshot = {
  phase: "SignedIn",
  reason: undefined,
  configuration: undefined,
};

export function consoleSession(renewEveryMs?: number): ConsoleSession {
  let generation = 1;
  const heard = new Set<() => void>();
  const dueAt = (): number | undefined =>
    renewEveryMs === undefined ? undefined : Date.now() + renewEveryMs;
  let dueAtMs = dueAt();
  const holder: SessionHolder = {
    load: () => Promise.resolve(),
    completeCallback: () => Promise.resolve({ result: "None" as const }),
    signIn: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
    bearer: () => Promise.resolve(`token-${String(generation)}`),
    refresh: () => {
      generation += 1;
      dueAtMs = dueAt();
      for (const told of heard) told();
      return Promise.resolve(true);
    },
    refuse: () => undefined,
    refreshDueAtMs: () => dueAtMs,
    generation: () => generation,
    snapshot: () => consoleSignedIn,
    subscribe: (told) => {
      heard.add(told);
      return () => {
        heard.delete(told);
      };
    },
  };
  return { holder, renewals: () => generation - 1 };
}

function ConsoleSignedIn(props: {
  readonly history: RouterHistory;
  readonly client: QueryClient;
}): ReactNode {
  useSilentRefresh();
  const [router] = useState(() => consoleRouterOver(props.history));
  return (
    <QueryClientProvider client={props.client}>
      <ConsoleStoreProvided>
        <RouterProvider router={router} />
      </ConsoleStoreProvided>
    </QueryClientProvider>
  );
}

function consoleBrowserStubbed(): void {
  resizeObserverStubbed();
  elementScrollToStubbed();
  viewportAtEm(viewportDeskEm, {});
  vi.stubGlobal("scrollTo", () => undefined);
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
}

const consoleUpdateInRenderSaid = "while rendering a different component";

function consoleUpdatesInRenderHeard(site: ConsoleSite): void {
  const logged = console.error.bind(console);
  vi.spyOn(console, "error").mockImplementation((...said: unknown[]) => {
    const [format, updated, rendering] = said;
    if (
      typeof format === "string" &&
      format.includes(consoleUpdateInRenderSaid)
    )
      site.updatesInRender.push(
        `${String(updated)} while rendering ${String(rendering)}`,
      );
    logged(...said);
  });
}

export function consoleSiteClean(site: ConsoleSite): void {
  expect(site.unrouted, "reads with no route").toEqual([]);
  expect(site.drifted, "fixtures the contract refuses").toEqual([]);
  expect(site.updatesInRender, "states set in another's render").toEqual([]);
}

export function consoleSiteEachCase(made: (site: ConsoleSite) => void): void {
  beforeEach(() => {
    vi.useFakeTimers();
    consoleBrowserStubbed();
    const site = consoleSiteOpened();
    consoleUpdatesInRenderHeard(site);
    consoleNetworkHeld.current = site;
    made(site);
  });
  afterEach(() => {
    cleanup();
    consoleNetworkHeld.current = undefined;
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

export function consoleMounted(
  path: string,
  session: ConsoleSession = consoleSession(),
  strict = true,
  history: RouterHistory = createMemoryHistory({ initialEntries: [path] }),
  wording: string = copyLocale,
): void {
  const client = new QueryClient({
    defaultOptions: { queries: panelQueryDefaults },
  });
  const invite = inviteBrowser({ pathname: path });
  const tree = (
    <SessionProvider holder={session.holder}>
      <InviteProvider holder={invite.holder}>
        <ConsoleSignedIn history={history} client={client} />
      </InviteProvider>
    </SessionProvider>
  );
  renderCopied(strict ? <StrictMode>{tree}</StrictMode> : tree, { wording });
}

export async function consoleAdvanced(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
