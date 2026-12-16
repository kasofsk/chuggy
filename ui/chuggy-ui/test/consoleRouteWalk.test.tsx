import { screen } from "@testing-library/react";
import { createMemoryHistory } from "@tanstack/react-router";
import { expect, test, vi } from "vitest";
import { z } from "zod";

import { consoleRouterOver } from "../app/browser/routes.tsx";
import { copyPseudoLocale } from "../app/copy/copyPseudo.ts";
import { repositoryConfigurationsDirectory } from "../app/core/repositoryConfigurations.ts";
import { creationImageTypesLabel } from "../app/core/ticketCreation.ts";
import { inboxPhases } from "../../../src/contract/http.ts";
import { connectorCredentialPrefix } from "../../../src/contract/workerEnvironment.ts";
import {
  consoleAdvanced,
  consoleInboxTicket,
  consoleMounted,
  consoleRouteParameters,
  consoleSession,
  consoleSiteClean,
  consoleSiteEachCase,
  consoleSiteServedOf,
} from "./consoleSite.tsx";
import type { ConsoleSite } from "./consoleSite.tsx";
import { ticketPageTicket } from "./ticketPageFixture.ts";
import type * as BrowserPorts from "../app/browser/ports.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./consoleNetwork.ts")).consolePortsOver(
    await importOriginal<typeof BrowserPorts>(),
  ),
);

let site: ConsoleSite;

consoleSiteEachCase((made) => {
  site = made;
});

const consoleRouteWalkSettleMs = 1_000;

function consoleRouteAddress(path: string): string {
  return path.replace(/\$([A-Za-z]+)/gu, (_whole, name: string) => {
    const value = consoleRouteParameters[name];
    if (value === undefined)
      throw new Error(`no fixture fills the parameter ${name} of ${path}`);
    return value;
  });
}

const consoleRoutePaths = Object.values(
  consoleRouterOver(createMemoryHistory()).routesById,
)
  .filter((route) => !route.isRoot)
  .map((route) => route.fullPath);

test("the router declares routes for the walk to visit", () => {
  expect(consoleRoutePaths.length).toBeGreaterThan(1);
});

test("the old runners address is replaced by Personal runners", async () => {
  const router = consoleRouterOver(
    createMemoryHistory({
      initialEntries: [
        "/elsewhere",
        consoleRouteAddress("/$tenant/$project/runners"),
      ],
    }),
  );
  await router.load();
  expect(router.state.location.pathname).toBe(
    consoleRouteAddress("/$tenant/$project/settings/workspace/runner"),
  );
  expect(router.history.length).toBe(2);
});

const consoleRouteCode = 'code, pre, kbd, samp, [translate="no"]';

const consoleRouteAttributes = ["aria-label", "title", "placeholder"] as const;

const consoleRouteContractNamed = [
  repositoryConfigurationsDirectory,
  creationImageTypesLabel,
  connectorCredentialPrefix,
];

function consoleRouteWordShaped(bare: string): boolean {
  return (
    /[\p{L}\p{N}][-_/.@:#=+~][\p{L}\p{N}]/u.test(bare) ||
    /^[A-Z]{2,}$/u.test(bare)
  );
}

function consoleRouteWordBare(word: string): string {
  return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function consoleRouteDataLetters(values: readonly string[]): Set<string> {
  return new Set(
    values
      .flatMap((value) => value.split(/\s+/u).map(consoleRouteWordBare))
      .filter(consoleRouteWordShaped)
      .flatMap((word) => word.match(/\p{L}+/gu) ?? []),
  );
}

function consoleRouteWordData(word: string, letters: Set<string>): boolean {
  const bare = consoleRouteWordBare(word);
  if (!/[A-Za-z]/u.test(bare) || /\p{N}/u.test(bare)) return true;
  return (
    consoleRouteWordShaped(bare) &&
    (bare.match(/\p{L}+/gu) ?? []).every((run) => letters.has(run))
  );
}

function consoleRoutePlain(
  root: HTMLElement,
  data: readonly string[],
): readonly string[] {
  const letters = consoleRouteDataLetters(data);
  const found: string[] = [];
  const said = (text: string, where: string): void => {
    const plain = text
      .split(/\s+/u)
      .filter((word) => word !== "" && !consoleRouteWordData(word, letters));
    if (plain.length > 0) found.push(`${where} "${text.trim()}"`);
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || parent.closest(consoleRouteCode) !== null) continue;
    if (parent.closest("script, style") !== null) continue;
    said(node.textContent ?? "", "text");
  }
  for (const element of root.querySelectorAll("*"))
    for (const name of consoleRouteAttributes) {
      const value = element.getAttribute(name);
      if (value !== null) said(value, name);
    }
  return found;
}

test("the pseudo check names plain English, and passes pseudo words and data", () => {
  const drawn = document.createElement("div");
  drawn.innerHTML = [
    "<p>[Ƞḗḗẇ ŧīīƈķḗḗŧ] acme-co #42 · 1,204 · 73d</p>",
    "<p>kasofsk/chuggy · n-development · PNG</p>",
    "<p>Billing</p>",
    "<p>chuggy</p>",
    "<p>Acme-co</p>",
    "<p>Read</p>",
    "<p>Read-only</p>",
    "<p>acme-only</p>",
    "<p>user/assistant</p>",
    "<p>the thread is waiting</p>",
    "<p>thread/waiting</p>",
    "<p>Sign-in</p>",
    "<p>OK</p>",
    '<code>npm ci</code><span translate="no">settings</span>',
    '<button aria-label="Close" title="[Ƈŀǿǿşḗḗ]"></button>',
  ].join("");
  expect(
    consoleRoutePlain(drawn, [
      "acme-co",
      "Read",
      "user",
      "assistant",
      "it is waiting on the thread",
      "https://forge.test/kasofsk/chuggy",
      "repository:cfaca0a:n-development",
      "PNG, JPEG",
    ]),
  ).toStrictEqual([
    'text "Billing"',
    'text "chuggy"',
    'text "Acme-co"',
    'text "Read"',
    'text "Read-only"',
    'text "acme-only"',
    'text "user/assistant"',
    'text "the thread is waiting"',
    'text "thread/waiting"',
    'text "Sign-in"',
    'text "OK"',
    'aria-label "Close"',
  ]);
});

test("a read's codes are not served, and every other string it answers with is", () => {
  const schema = z.object({
    state: z.enum(["Open", "Pending"]),
    kind: z.literal("Plan"),
    phase: z.union([z.literal("Held"), z.literal("Landed")]),
    title: z.string(),
    labels: z.array(z.string()),
  });
  expect(
    consoleSiteServedOf(schema, {
      state: "Open",
      kind: "Plan",
      phase: "Held",
      title: "billing-epic-7",
      labels: ["acme-co"],
    }),
  ).toStrictEqual(["billing-epic-7", "acme-co"]);
});

test.each(consoleRoutePaths)(
  "%s says nothing but data outside the catalog under the pseudo wording",
  async (path) => {
    consoleMounted(
      consoleRouteAddress(path),
      consoleSession(),
      true,
      undefined,
      copyPseudoLocale,
    );
    await consoleAdvanced(consoleRouteWalkSettleMs);
    expect(
      consoleRoutePlain(document.body, [
        ...site.served,
        ...consoleRouteContractNamed,
      ]),
      `plain English on ${path}`,
    ).toStrictEqual([]);
  },
);

test.each(consoleRoutePaths)("%s draws over the site", async (path) => {
  consoleMounted(consoleRouteAddress(path));
  await consoleAdvanced(consoleRouteWalkSettleMs);
  expect(screen.queryByText("Page failed")).toBeNull();
  expect(screen.queryByText("Not found")).toBeNull();
  consoleSiteClean(site);
});

const consoleInboxNoAction = "no action can be sent from here yet";

function consoleInboxReads(reads: readonly string[]) {
  const phased = new RegExp(`[?&]phase=(${inboxPhases.join("|")})(&|$)`, "u");
  return {
    inbox: reads.filter((read) => /\/inbox(\?|$)/u.test(read)).length,
    joined: reads.filter(
      (read) =>
        phased.test(read) ||
        /\/projects\/[^/]+\/native-actions(\?|$)/u.test(read) ||
        new RegExp(`/tickets/${String(consoleInboxTicket)}(/|\\?|$)`, "u").test(
          read,
        ),
    ),
  };
}

test.each(consoleRoutePaths)(
  "%s reads the inbox once, and none of what it was joined from",
  async (path) => {
    consoleMounted(consoleRouteAddress(path), consoleSession(), false);
    await consoleAdvanced(consoleRouteWalkSettleMs);
    const read = consoleInboxReads(site.reads);
    expect(read.joined).toStrictEqual([]);
    const inProject = path === "/" || path.startsWith("/$tenant/$project");
    expect(read.inbox).toBe(inProject ? 1 : 0);
  },
);

const consoleInboxFrames: readonly (readonly [
  string,
  string,
  unknown,
  number,
])[] = [
  [
    "an open action",
    "NativeAction",
    { version: 1, resource: "42", representation: { actions: [] } },
    1,
  ],
  [
    "a ticket the inbox holds",
    "Ticket",
    {
      version: 1,
      resource: String(consoleInboxTicket),
      representation: { ...ticketPageTicket, ticket: consoleInboxTicket },
    },
    1,
  ],
  [
    "a ticket arriving in a phase the inbox holds",
    "Ticket",
    {
      version: 1,
      resource: String(ticketPageTicket.ticket),
      representation: {
        ...ticketPageTicket,
        phase: "Escalated",
        escalation: { kind: "WorkFailureEscalated", resumeAt: "ResumeWork" },
      },
    },
    1,
  ],
  [
    "a ticket the inbox neither holds nor would",
    "Ticket",
    {
      version: 1,
      resource: String(ticketPageTicket.ticket),
      representation: { ...ticketPageTicket, sequence: 43 },
    },
    0,
  ],
];

test.each(consoleInboxFrames)(
  "a frame about %s reads the inbox again that many times under the shell",
  async (_about, event, data, rereads) => {
    consoleMounted(
      consoleRouteAddress("/$tenant/$project/inbox"),
      consoleSession(),
      false,
    );
    await consoleAdvanced(consoleRouteWalkSettleMs);
    expect(screen.getByText(consoleInboxNoAction)).toBeDefined();
    site.reads.length = 0;
    site.emit(event, data);
    await consoleAdvanced(consoleRouteWalkSettleMs);
    expect(consoleInboxReads(site.reads).inbox).toBe(rereads);
    if (rereads === 0) expect(site.reads).toStrictEqual([]);
  },
);
