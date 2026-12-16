import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { ForgeCallbackPage } from "../app/browser/ForgeCallbackPage.tsx";
import { forgeAuthorizeTransactionKey } from "../app/core/forgeAuthorization.ts";
import { forgeInstallTransactionKey } from "../app/core/forgeInstallation.ts";
import { forgeReturnKey } from "../app/core/forgeReturn.ts";
import {
  answer,
  drawnStrict,
  heldAnswer,
  settled,
  turned,
} from "./screenHarness.tsx";
import { centeredPageSaid } from "./centeredPageDrawn.ts";
import type { DrawnStrict, SentRequest } from "./screenHarness.tsx";
import type * as BrowserPorts from "../app/browser/ports.ts";

const held = vi.hoisted(
  (): {
    arrived: Record<string, unknown>;
    navigated: unknown[];
    replaced: string[];
  } => ({ arrived: {}, navigated: [], replaced: [] }),
);

vi.mock("../app/browser/ports.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof BrowserPorts>()),
  sleepMs: () => Promise.resolve(),
  currentOrigin: () => "https://console.test",
  replaceLocation: (url: string) => {
    held.replaced.push(url);
  },
}));

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerSearchHeld(held),
);

const transaction = {
  state: "a-state",
  verifier: "a-verifier-".padEnd(43, "v"),
  tenant: "vteng",
  returnPath: "/vteng/chuggy/repositories",
  installs: [] as string[],
};

function reaching(worker: string): unknown {
  return {
    accounts: [
      {
        account: "kasofsk",
        accountKind: "Organization",
        proof: "Proven",
        apps: [
          { app: "portal", claim: "Claimed" },
          { app: "worker", claim: worker },
        ],
      },
      {
        account: "globex",
        accountKind: "Organization",
        proof: "NotOwner",
        apps: [],
      },
    ],
    truncated: false,
  };
}

const authorized = reaching("Claimed");
const workerless = reaching("Missing");
const nothing = { accounts: [], truncated: false };

const client = {
  clientId: "Iv1.portal",
  authorizeUrl: "https://forge.test/login/oauth/authorize",
};

const portal = {
  app: "portal",
  id: "1",
  slug: "chuggy-portal",
  installUrl: "https://forge.test/apps/chuggy-portal/installations/new",
};

const worker = {
  app: "worker",
  id: "2",
  slug: "chuggy-worker",
  installUrl: "https://forge.test/apps/chuggy-worker/installations/new",
};

const apps = { apps: [portal, worker], authorization: client };

function through(...installs: readonly string[]): void {
  sessionStorage.setItem(
    forgeAuthorizeTransactionKey,
    JSON.stringify({ ...transaction, installs }),
  );
}

beforeEach(() => {
  held.arrived = { code: "a-code", state: "a-state" };
  held.navigated.length = 0;
  held.replaced.length = 0;
  through();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function drawCallback(
  redeemed: () => Response | Promise<Response> = () => answer(authorized),
  described: () => Response = () => answer(apps),
): Promise<DrawnStrict> {
  return drawnStrict(<ForgeCallbackPage />, (request) =>
    request.method === "POST" ? redeemed() : described(),
  );
}

function posts(sent: readonly SentRequest[]): readonly SentRequest[] {
  return sent.filter((request) => request.method === "POST");
}

const returned = { href: transaction.returnPath, replace: true };

function heldWord(): unknown {
  return JSON.parse(sessionStorage.getItem(forgeReturnKey) ?? "null");
}

function refusedWith(code: string, status: number): () => Response {
  return () =>
    answer({ error: { code, message: "The forge said no." } }, status);
}

function heldInstall(): unknown {
  return JSON.parse(
    sessionStorage.getItem(forgeInstallTransactionKey) ?? "null",
  );
}

function leftFor(): { readonly address: string; readonly state: string } {
  expect(held.replaced).toHaveLength(1);
  const url = new URL(held.replaced[0] ?? "");
  return {
    address: `${url.origin}${url.pathname}`,
    state: url.searchParams.get("state") ?? "",
  };
}

const notInstalled = {
  tenant: transaction.tenant,
  standing: "Uninstalled",
  status: "NotInstalled",
};

test("a matching state redeems the code once, for the stored tenant, with the stored verifier", async () => {
  const { sent } = await drawCallback();
  expect(posts(sent)).toHaveLength(1);
  expect(posts(sent)[0]?.url).toContain("/tenants/vteng/forge-authorizations");
  expect(posts(sent)[0]?.body).toStrictEqual({
    forge: "github",
    code: "a-code",
    redirectUri: "https://console.test/forge/github/callback",
    codeVerifier: transaction.verifier,
  });
});

test("a redeemed authorization replaces this address with where it started, drawing no account and holding no word", async () => {
  await drawCallback();
  expect(held.navigated.at(-1)).toStrictEqual(returned);
  expect(heldWord()).toBeNull();
  expect(centeredPageSaid()).toStrictEqual({
    title: "Connecting GitHub",
    actions: [],
  });
});

test("an authorization reaching no account goes on to the portal's install, holding its transaction and no word", async () => {
  const { sent } = await drawCallback(() => answer(nothing));
  const left = leftFor();
  expect(left.address).toBe(portal.installUrl);
  expect(left.state).toBeTruthy();
  expect(heldInstall()).toStrictEqual({
    state: left.state,
    tenant: transaction.tenant,
    returnPath: transaction.returnPath,
    installs: ["portal"],
  });
  expect(sent.map((request) => request.method)).toStrictEqual(["POST", "GET"]);
  expect(held.navigated).not.toContainEqual(returned);
  expect(heldWord()).toBeNull();
  expect(centeredPageSaid()).toStrictEqual({
    title: "Connecting GitHub",
    actions: [],
  });
});

test("an account claimed without the worker app goes on to the worker's install", async () => {
  await drawCallback(() => answer(workerless));
  const left = leftFor();
  expect(left.address).toBe(worker.installUrl);
  expect(heldInstall()).toStrictEqual({
    state: left.state,
    tenant: transaction.tenant,
    returnPath: transaction.returnPath,
    installs: ["worker"],
  });
  expect(held.navigated).not.toContainEqual(returned);
  expect(heldWord()).toBeNull();
});

test("each install gone on to carries a state drawn for it, never the authorization's", async () => {
  await drawCallback(() => answer(nothing));
  const first = leftFor().state;
  cleanup();
  held.replaced.length = 0;
  through();
  await drawCallback(() => answer(nothing));
  expect(first).not.toBe(transaction.state);
  expect(leftFor().state).not.toBe(first);
});

const portalClaimed = {
  truncated: false,
  installations: [
    {
      forge: "github",
      app: "portal",
      account: "kasofsk",
      accountKind: "Organization",
      installationId: "11",
      claimedAt: "2026-11-16T05:50:00Z",
    },
  ],
};

const portalGranted = {
  repositories: [
    {
      id: "1296269",
      name: "chuggy",
      fullName: "kasofsk/chuggy",
      url: "https://forge.test/kasofsk/chuggy.git",
      defaultBranch: "main",
      private: true,
    },
  ],
  truncated: false,
  selection: "Selected",
  accountId: "1342004",
};

function readingPortal(
  granted: () => Response,
): (request: SentRequest) => Response {
  return (request) => {
    if (request.url.endsWith("/forge-installations/11/repositories"))
      return granted();
    if (request.url.endsWith("/tenants/vteng/forge-installations"))
      return answer(portalClaimed);
    return answer(apps);
  };
}

function drawReadingPortal(granted: () => Response): Promise<DrawnStrict> {
  const read = readingPortal(granted);
  return drawnStrict(<ForgeCallbackPage />, (request) =>
    request.method === "POST" ? answer(workerless) : read(request),
  );
}

test("the worker's install opens with the portal installation's chosen repositories on that account", async () => {
  await drawReadingPortal(() => answer(portalGranted));
  const url = new URL(held.replaced[0] ?? "");
  expect(held.replaced).toHaveLength(1);
  expect(`${url.origin}${url.pathname}`).toBe(
    `${worker.installUrl}/permissions`,
  );
  expect(url.searchParams.get("suggested_target_id")).toBe("1342004");
  expect(url.searchParams.getAll("repository_ids[]")).toStrictEqual([
    "1296269",
  ]);
  expect(heldInstall()).toMatchObject({
    state: url.searchParams.get("state"),
    installs: ["worker"],
  });
});

test.each<readonly [string, () => Response]>([
  [
    "was given every repository",
    () => answer({ ...portalGranted, selection: "All" }),
  ],
  ["could not be read", () => answer({}, 503)],
])(
  "a portal installation that %s still sends the person on to the worker's plain install",
  async (_said, granted) => {
    await drawReadingPortal(granted);
    const left = leftFor();
    expect(left.address).toBe(worker.installUrl);
    expect(heldInstall()).toMatchObject({
      state: left.state,
      installs: ["worker"],
    });
  },
);

test("a press back from the portal's install goes on to the worker's, carrying both", async () => {
  through("portal");
  await drawCallback(() => answer(workerless));
  const left = leftFor();
  expect(left.address).toBe(worker.installUrl);
  expect(heldInstall()).toMatchObject({ installs: ["portal", "worker"] });
});

test("a press that has been through the portal's install and still reaches nothing returns with Not installed", async () => {
  through("portal");
  const { sent } = await drawCallback(() => answer(nothing));
  expect(held.replaced).toStrictEqual([]);
  expect(posts(sent)).toHaveLength(sent.length);
  expect(held.navigated.at(-1)).toStrictEqual(returned);
  expect(heldWord()).toStrictEqual(notInstalled);
  expect(heldInstall()).toBeNull();
});

test("a press that has been through the worker's install and still lacks it returns with no word", async () => {
  through("portal", "worker");
  await drawCallback(() => answer(workerless));
  expect(held.replaced).toStrictEqual([]);
  expect(held.navigated.at(-1)).toStrictEqual(returned);
  expect(heldWord()).toBeNull();
});

test.each([
  ["holds no key for the app", () => answer({ ...apps, apps: [worker] })],
  ["answers no client to authorize", () => answer({ apps: [portal, worker] })],
  ["does not answer its apps", () => answer({}, 503)],
])(
  "a deployment that %s sends nobody on, and the return carries Not installed",
  async (_said, described) => {
    await drawCallback(() => answer(nothing), described);
    expect(held.replaced).toStrictEqual([]);
    expect(held.navigated.at(-1)).toStrictEqual(returned);
    expect(heldWord()).toStrictEqual(notInstalled);
    expect(heldInstall()).toBeNull();
  },
);

test("a partial answer reaching nothing installs nothing and returns with Partial", async () => {
  const { sent } = await drawCallback(() =>
    answer({ accounts: [], truncated: true }),
  );
  expect(held.replaced).toStrictEqual([]);
  expect(posts(sent)).toHaveLength(sent.length);
  expect(heldWord()).toMatchObject({
    standing: "Uninstalled",
    status: "Partial",
  });
});

test("the code and state leave the address while it is redeemed", async () => {
  await drawCallback();
  expect(held.navigated).toStrictEqual([
    {
      to: "/forge/github/callback",
      search: { code: undefined, state: undefined, error: undefined },
      replace: true,
    },
    returned,
  ]);
});

test("a code the forge would not redeem returns with Refused, and goes on to no install", async () => {
  await drawCallback(refusedWith("AuthorizationRefused", 422));
  expect(held.replaced).toStrictEqual([]);
  expect(held.navigated.at(-1)).toStrictEqual(returned);
  expect(heldWord()).toMatchObject({ standing: "Failed", status: "Refused" });
});

test.each<readonly [string, () => Response, () => void]>([
  [
    "goes on to the install it leaves to be made",
    () => answer(nothing),
    () => {
      expect(leftFor().address).toBe(portal.installUrl);
    },
  ],
  [
    "returns with Refused",
    refusedWith("AuthorizationRefused", 422),
    () => {
      expect(held.navigated.at(-1)).toStrictEqual(returned);
      expect(heldWord()).toMatchObject({
        standing: "Failed",
        status: "Refused",
      });
    },
  ],
])(
  "a code answered after its page was left %s",
  async (_where, redeemed, arrived) => {
    const redeeming = heldAnswer();
    await drawCallback(() => redeeming.answered);
    cleanup();
    held.navigated.length = 0;
    await turned(() => {
      redeeming.release(redeemed());
    });
    await settled();
    arrived();
  },
);

test("a code the forge spent before it could be read returns with Start again", async () => {
  const { sent } = await drawCallback(refusedWith("AuthorizationSpent", 502));
  expect(posts(sent)).toHaveLength(1);
  expect(held.navigated.at(-1)).toStrictEqual(returned);
  expect(heldWord()).toMatchObject({
    standing: "Failed",
    status: "Spent",
  });
});

test("a person who declined at the forge returns with Declined, on the landing's frame, and nothing is posted", async () => {
  held.arrived = { error: "access_denied", state: "a-state" };
  expect((await drawCallback()).sent).toStrictEqual([]);
  expect(held.navigated).toStrictEqual([returned]);
  expect(centeredPageSaid()).toStrictEqual({
    title: "Back from GitHub",
    actions: [],
  });
  expect(heldWord()).toMatchObject({
    standing: "Unfinished",
    status: "Declined",
  });
});

test("a state that is not this tab's redeems nothing, stays and links home", async () => {
  held.arrived = { ...held.arrived, state: "someone-else" };
  const { sent } = await drawCallback();
  expect(sent).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual({
    title: "GitHub sent you back unexpectedly",
    actions: ["Home"],
  });
  expect(
    screen.getByRole<HTMLAnchorElement>("link", { name: "Home" }).pathname,
  ).toBe("/");
  expect(held.navigated).not.toContainEqual(returned);
  expect(heldWord()).toBeNull();
});

test("a callback carrying no state redeems nothing", async () => {
  held.arrived = { code: "a-code" };
  expect((await drawCallback()).sent).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual({
    title: "GitHub sent you back unexpectedly",
    actions: ["Home"],
  });
});

test("the transaction is spent, and the callback opened again redeems nothing", async () => {
  await drawCallback();
  expect(sessionStorage.getItem(forgeAuthorizeTransactionKey)).toBeNull();
  cleanup();
  expect((await drawCallback()).sent).toStrictEqual([]);
  expect(centeredPageSaid()).toStrictEqual({
    title: "GitHub sent you back unexpectedly",
    actions: ["Home"],
  });
});

test("the code is posted once however often the page is drawn", async () => {
  const landed = await drawCallback();
  landed.redraw();
  await settled();
  expect(posts(landed.sent)).toHaveLength(1);
  expect(
    screen.queryByRole("heading", {
      name: "GitHub sent you back unexpectedly",
    }),
  ).toBeNull();
});

test("a press is sent on once however often the page is drawn", async () => {
  const landed = await drawCallback(() => answer(nothing));
  landed.redraw();
  await settled();
  expect(posts(landed.sent)).toHaveLength(1);
  expect(held.replaced).toHaveLength(1);
});
