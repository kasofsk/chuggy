import { QueryClient } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { ConsoleStoreBareProvided } from "./consoleStoreBare.tsx";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { App } from "../app/browser/App.tsx";
import { InviteProvider } from "../app/browser/InvitePage.tsx";
import { SessionProvider } from "../app/browser/session.tsx";
import {
  projectCreationPathIn,
  projectCreationRoutePath,
} from "../app/core/projectCreation.ts";
import { inviteBrowser, inviteSession } from "./inviteDouble.ts";
import { answer, scriptedFetch, settled } from "./screenHarness.tsx";

beforeEach(() => {
  vi.stubGlobal("scrollTo", () => undefined);
});

async function moved(address: string): Promise<void> {
  history.replaceState(null, "", address);
  await settled();
}

afterEach(async () => {
  await moved("/");
  cleanup();
  vi.unstubAllGlobals();
});

async function fieldsAt(address: string): Promise<readonly string[]> {
  vi.stubGlobal("fetch", scriptedFetch(() => answer({}, 404)).fetch);
  const { session } = inviteSession("SignedIn");
  const { holder } = inviteBrowser({ pathname: "/" });
  renderCopied(
    <SessionProvider holder={session}>
      <InviteProvider holder={holder}>
        <ConsoleStoreBareProvided>
          <App
            queryClient={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          />
        </ConsoleStoreBareProvided>
      </InviteProvider>
    </SessionProvider>,
  );
  await settled();
  await moved(address);
  return ["Workspace", "Project"].map(
    (name) => screen.getByRole<HTMLInputElement>("textbox", { name }).value,
  );
}

test("the form starts on the workspace its address names, its project still to type", async () => {
  expect(
    await fieldsAt(`${projectCreationRoutePath}?workspace=northwind`),
  ).toStrictEqual(["northwind", ""]);
});

test.each(["northwind", "123", "true", "null"])(
  "the address a workspace called %s sends its reader to is read back as that workspace",
  async (workspace) => {
    expect(await fieldsAt(projectCreationPathIn(workspace))).toStrictEqual([
      workspace,
      "",
    ]);
  },
);

test.each([
  ["no workspace", projectCreationRoutePath],
  ["what no workspace is called", `${projectCreationRoutePath}?workspace=No`],
  ["a number", `${projectCreationRoutePath}?workspace=123`],
])("an address naming %s starts the form empty", async (_named, address) => {
  expect(await fieldsAt(address)).toStrictEqual(["", ""]);
});
