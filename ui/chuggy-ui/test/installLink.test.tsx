import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import type { ForgeAppName } from "../../../src/contract/rosters.ts";
import { InstallLink } from "../app/browser/repositories/InstallLink.tsx";
import { forgeInstallTransactionKey } from "../app/core/forgeInstallation.ts";
import {
  answer,
  openedStream,
  ScreenHarness,
  settled,
} from "./screenHarness.tsx";
import { renderCopied } from "./copied.tsx";
import { projectPartition } from "./projectFixture.ts";

const returnPath = "/acme/atlas/repositories";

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

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const authorization = {
  clientId: "Iv1.portal",
  authorizeUrl: "https://forge.test/login/oauth/authorize",
};

async function drawLinks(
  apps: readonly ForgeAppName[],
  held: readonly unknown[] = [portal, worker],
  authorizes = true,
): Promise<void> {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      answer(authorizes ? { apps: held, authorization } : { apps: held }),
    ),
  );
  renderCopied(
    <ScreenHarness
      partition={projectPartition}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={openedStream().ports.fetch}
    >
      {apps.map((app) => (
        <InstallLink
          key={app}
          tenant={projectPartition.tenant}
          returnPath={returnPath}
          app={app}
        />
      ))}
    </ScreenHarness>,
  );
  await settled();
}

function linkTo(name: string): HTMLAnchorElement {
  return screen.getByRole<HTMLAnchorElement>("link", { name });
}

function stateOn(link: HTMLAnchorElement): string | null {
  return new URL(link.href).searchParams.get("state");
}

function stored(): unknown {
  const held = sessionStorage.getItem(forgeInstallTransactionKey);
  return held === null ? undefined : JSON.parse(held);
}

test("an app is offered the address it is installed from, with a state on it", async () => {
  await drawLinks(["portal"]);
  const link = linkTo("Install portal");
  expect(link.href.startsWith(`${portal.installUrl}?state=`)).toBe(true);
  expect(stateOn(link)).toBeTruthy();
});

test("following a link stores the transaction the landing will match, sent on to its own app's install", async () => {
  await drawLinks(["worker"]);
  const link = linkTo("Install worker");
  fireEvent.click(link);
  await settled();
  expect(stored()).toStrictEqual({
    state: stateOn(link),
    tenant: projectPartition.tenant,
    returnPath,
    installs: ["worker"],
  });
});

test("two links are two states", async () => {
  await drawLinks(["portal", "worker"]);
  expect(stateOn(linkTo("Install portal"))).not.toBe(
    stateOn(linkTo("Install worker")),
  );
});

test("an app this deployment holds no key for is offered nothing", async () => {
  await drawLinks(["worker"], [portal]);
  expect(screen.queryByRole("link")).toBeNull();
});

test("a deployment that answers no client to authorize is offered nothing", async () => {
  await drawLinks(["portal", "worker"], [portal, worker], false);
  expect(screen.queryByRole("link")).toBeNull();
});
