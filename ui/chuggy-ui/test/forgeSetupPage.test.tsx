import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { ForgeSetupPage } from "../app/browser/ForgeSetupPage.tsx";
import { forgeAuthorizeTransactionKey } from "../app/core/forgeAuthorization.ts";
import { forgeInstallTransactionKey } from "../app/core/forgeInstallation.ts";
import { forgeReturnKey } from "../app/core/forgeReturn.ts";
import { centeredPageSaid } from "./centeredPageDrawn.ts";
import { answer, drawnStrict, press, settled } from "./screenHarness.tsx";
import type { DrawnStrict } from "./screenHarness.tsx";
import type * as BrowserPorts from "../app/browser/ports.ts";

const held = vi.hoisted(
  (): {
    arrived: Record<string, unknown>;
    redirects: string[];
    replaced: string[];
    navigated: unknown[];
  } => ({
    arrived: {},
    redirects: [],
    replaced: [],
    navigated: [],
  }),
);

vi.mock("../app/browser/ports.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof BrowserPorts>()),
  sleepMs: () => Promise.resolve(),
  digest: (message: Uint8Array) => Promise.resolve(message),
  redirect: (url: string) => {
    held.redirects.push(url);
  },
  replaceLocation: (url: string) => {
    held.replaced.push(url);
  },
}));

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerSearchHeld(held),
);

const transaction = {
  state: "a-state",
  tenant: "vteng",
  returnPath: "/vteng/chuggy/repositories",
  installs: ["portal"],
};

const client = {
  clientId: "Iv1.portal",
  authorizeUrl: "https://forge.test/login/oauth/authorize",
};

const apps = { apps: [], authorization: client };

beforeEach(() => {
  held.arrived = { action: "install", state: "a-state" };
  held.redirects.length = 0;
  held.replaced.length = 0;
  held.navigated.length = 0;
  sessionStorage.setItem(
    forgeInstallTransactionKey,
    JSON.stringify(transaction),
  );
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function drawLanding(
  answered: () => Response = () => answer(apps),
): Promise<DrawnStrict> {
  return drawnStrict(<ForgeSetupPage />, answered);
}

const unexpected = {
  title: "GitHub sent you back unexpectedly",
  actions: ["Home"],
};

const returned = { href: transaction.returnPath, replace: true };

function heldWord(): unknown {
  return JSON.parse(sessionStorage.getItem(forgeReturnKey) ?? "null");
}

test("a matching install sends the person to authorize, with this tab's transaction stored", async () => {
  const { sent } = await drawLanding();
  expect(sent.map((request) => request.method)).toStrictEqual(["GET"]);
  expect(sent[0]?.url).toContain("/forge/github");
  expect(held.replaced).toHaveLength(1);
  const url = new URL(held.replaced[0] ?? "");
  expect(`${url.origin}${url.pathname}`).toBe(client.authorizeUrl);
  expect(url.searchParams.get("client_id")).toBe(client.clientId);
  const stored = JSON.parse(
    sessionStorage.getItem(forgeAuthorizeTransactionKey) ?? "{}",
  ) as Record<string, unknown>;
  expect(url.searchParams.get("state")).toBe(stored["state"]);
  expect(stored).toMatchObject({
    tenant: transaction.tenant,
    returnPath: transaction.returnPath,
    installs: transaction.installs,
  });
  expect(held.navigated).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual({
    title: "Connecting GitHub",
    actions: [],
  });
  expect(screen.getByRole("status").textContent).toBe(
    "Finishing the connection…",
  );
});

test("a matching install leaves in this address's place, so no visit back lands on it", async () => {
  await drawLanding();
  expect(held.replaced).toHaveLength(1);
  expect(held.redirects).toStrictEqual([]);
});

test("a deployment that answers no client returns with Not configured, sending nobody to the forge", async () => {
  await drawLanding(() => answer({ apps: [] }));
  expect(held.replaced).toStrictEqual([]);
  expect(held.navigated).toStrictEqual([returned]);
  expect(heldWord()).toStrictEqual({
    tenant: transaction.tenant,
    standing: "Failed",
    status: "NotConfigured",
  });
});

test("a state that is not this tab's asks nothing, stays and links home", async () => {
  held.arrived = { ...held.arrived, state: "someone-else" };
  const { sent } = await drawLanding();
  expect(sent).toStrictEqual([]);
  expect(held.replaced).toStrictEqual([]);
  expect(held.navigated).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual(unexpected);
  expect(
    screen.getByRole<HTMLAnchorElement>("link", { name: "Home" }).pathname,
  ).toBe("/");
});

function landingActs(landed: DrawnStrict): readonly unknown[] {
  return [
    ...landed.sent,
    ...held.replaced,
    ...held.redirects,
    ...held.navigated,
  ];
}

test("an update with nothing stored asks nothing, says where from without alarm and links home", async () => {
  sessionStorage.clear();
  held.arrived = { action: "update" };
  const landed = await drawLanding();
  expect(landingActs(landed)).toStrictEqual([]);
  expect(heldWord()).toBeNull();
  expect(centeredPageSaid()).toStrictEqual({
    title: "Back from GitHub",
    actions: ["Home"],
  });
  expect(screen.getByText("Go home to carry on.")).toBeTruthy();
  expect(document.querySelector(".notice-danger")).toBeNull();
  expect(
    screen.getByRole<HTMLAnchorElement>("link", { name: "Home" }).pathname,
  ).toBe("/");
});

test.each([[undefined], ["someone-else"]])(
  "an update carrying state %s against this tab's press starts nothing and offers the page it left by",
  async (state) => {
    held.arrived = { action: "update", state };
    const landed = await drawLanding();
    expect(landingActs(landed)).toStrictEqual([]);
    expect(centeredPageSaid()).toStrictEqual({
      title: "Back from GitHub",
      actions: ["Continue"],
    });
    expect(sessionStorage.getItem(forgeInstallTransactionKey)).toBeNull();
    await press("Continue");
    expect(landingActs(landed)).toStrictEqual([returned]);
    expect(heldWord()).toBeNull();
  },
);

test.each([["install"], ["request"]])(
  "an %s with nothing stored is still refused, not drawn as an update",
  async (action) => {
    sessionStorage.clear();
    held.arrived = { action, state: "a-state" };
    expect(landingActs(await drawLanding())).toStrictEqual([]);
    expect(centeredPageSaid()).toStrictEqual(unexpected);
    expect(screen.queryByText("Back from GitHub")).toBeNull();
  },
);

test("a landing carrying no state asks nothing", async () => {
  held.arrived = { action: "install" };
  expect((await drawLanding()).sent).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual(unexpected);
});

test("the transaction is spent, and the landing opened again asks nothing", async () => {
  await drawLanding();
  expect(sessionStorage.getItem(forgeInstallTransactionKey)).toBeNull();
  cleanup();
  held.replaced.length = 0;
  expect((await drawLanding()).sent).toStrictEqual([]);
  expect(held.replaced).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual(unexpected);
});

test("a request that awaits an owner asks nothing and returns with Requested, on the landing's frame", async () => {
  held.arrived = { ...held.arrived, action: "request" };
  expect((await drawLanding()).sent).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual({
    title: "Back from GitHub",
    actions: [],
  });
  expect(held.replaced).toStrictEqual([]);
  expect(held.navigated).toStrictEqual([returned]);
  expect(heldWord()).toMatchObject({
    standing: "Unfinished",
    status: "Requested",
  });
});

test("the decision survives the page being drawn again", async () => {
  const landed = await drawLanding();
  landed.redraw();
  await settled();
  expect(landed.sent).toHaveLength(1);
  expect(held.replaced).toHaveLength(1);
  expect(centeredPageSaid().title).toBe("Connecting GitHub");
});
