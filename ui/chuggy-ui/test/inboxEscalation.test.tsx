/**
 * An escalation reaching the inbox and leaving it, which no pure function can
 * express: the row's membership is the server's, read again on a live frame,
 * and the cache holds it between. The shell is mounted beside the screen, so
 * the badge and the list are read as the one value they are meant to be.
 */

import { QueryClient } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { copyCatalogEn, copyTextEn } from "../app/copy/catalog.ts";
import { copyTextOf } from "../app/copy/copyBundle.ts";
import { CopyProvider } from "../app/copy/CopyProvider.tsx";
import { copyPseudoBundleOf } from "../app/copy/copyPseudo.ts";
import { inboxActionLabel } from "../app/core/inboxAnswers.ts";

import type {
  InboxEntryResponse,
  ProjectNativeActionResponse,
  ProjectTicket,
} from "../../../src/contract/responses.ts";
import { InboxScreen } from "../app/browser/Inbox.tsx";
import {
  openedStream,
  ScreenHarness,
  settled,
  turned,
} from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import { inboxEntry } from "./inboxFixture.ts";
import {
  inboxOutlet,
  inboxShellMounted,
  inboxShellEachCase,
  inboxShellServed,
} from "./inboxShellHarness.tsx";
import { ticketInstants } from "./ticketInstants.ts";
import { projectPartition } from "./projectFixture.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerShellStubbed(() => inboxOutlet()),
);

inboxShellEachCase();

const escalation: ProjectNativeActionResponse = {
  ticket: 11,
  action: "action-eleven",
  kind: "TicketEscalation",
  authorizingSequence: 51,
  admits: ["Resume", "Revoke"],
  answerable: true,
};

const escalated: ProjectTicket = {
  ticket: 11,
  title: "Land the release notes",
  phase: "Escalated",
  sequence: 6,
  ...ticketInstants,
};

const awaiting = inboxEntry(escalated, { actions: [escalation] });

/** The count the bar's inbox badge carries, and nothing where the inbox is
 * clear. */
function badge(): string | undefined {
  const entry = screen.queryByRole("link", { name: /^Inbox/u });
  const count =
    entry?.querySelector('.count-badge [aria-hidden="true"]')?.textContent ??
    "";
  if (count === "") return undefined;
  expect(entry?.getAttribute("aria-label")).toBe(`Inbox, ${count} unread`);
  return count;
}

function openActions(actions: readonly unknown[]): string {
  return frame("NativeAction", "12", {
    version: 1,
    resource: "11",
    representation: { actions },
  });
}

function mounted(route: (url: string) => Response) {
  return inboxShellMounted(route);
}

test("an escalation opening puts its ticket in the inbox and its answer takes it out", async () => {
  let entries: readonly InboxEntryResponse[] = [];
  const { api, server } = mounted(inboxShellServed(() => entries));
  await settled();
  expect(screen.getByText("Inbox is clear")).toBeDefined();
  expect(badge()).toBeUndefined();

  entries = [awaiting];
  await turned(() => {
    server.push(openActions([escalation]));
  });
  await settled();
  expect(screen.getByRole("button", { name: "resume" })).toBeDefined();
  expect(screen.getByRole("button", { name: "revoke" })).toBeDefined();
  expect(badge()).toBe("1");

  await turned(() => {
    screen.getByRole("button", { name: "resume" }).click();
  });
  expect(api.submissions()).toBe(1);
  expect(
    screen.queryByRole("button", { name: "resume" }),
    "the answered row left the inbox before a frame said the question was answered",
  ).not.toBeNull();
  expect(badge()).toBe("1");

  entries = [];
  await turned(() => {
    server.push(openActions([]));
  });
  await settled();
  expect(screen.queryByRole("button", { name: "resume" })).toBeNull();
  expect(screen.getByText("Inbox is clear")).toBeDefined();
  expect(badge()).toBeUndefined();
});

/**
 * One read is one failed state. A reread that fails keeps the escalation it
 * last drew answerable and the badge counting it, and says only that it was
 * not updated.
 */
test("a reread that fails leaves the escalation it drew answerable, and counted", async () => {
  let entries: readonly InboxEntryResponse[] | undefined = [awaiting];
  const { server } = mounted(inboxShellServed(() => entries));
  await settled();
  expect(badge()).toBe("1");
  entries = undefined;
  await turned(() => {
    server.push(openActions([escalation]));
  });
  await settled();
  expect(badge()).toBe("1");
  expect(screen.getByRole("button", { name: "resume" })).toBeDefined();
  expect(screen.getByText("Not updated")).toBeDefined();
  expect(screen.queryByText("Inbox is clear")).toBeNull();
});

/** The served policy refuses `style-src` but `'self'`, so nothing drawn here —
 * loaded, answered or clicked — may append a runtime style element. */
test("nothing the inbox draws is a runtime style element", async () => {
  const held = mounted(inboxShellServed(() => [awaiting]));
  await settled();
  expect(document.querySelectorAll("style").length).toBe(0);
  await turned(() => {
    screen.getByRole("button", { name: "resume" }).click();
  });
  expect(held.api.submissions()).toBe(1);
  expect(document.querySelectorAll("style").length).toBe(0);
});

test("an open action's answers are drawn under the catalog's words for them, which a wording alters", async () => {
  vi.stubGlobal(
    "fetch",
    inboxShellServed(() => [awaiting]),
  );
  render(
    <CopyProvider wording="en-x-pseudo">
      <ScreenHarness
        partition={projectPartition}
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
        transport={openedStream().ports.fetch}
      >
        <InboxScreen partition={projectPartition} />
      </ScreenHarness>
    </CopyProvider>,
  );
  await settled();
  const pseudo = copyTextOf(copyPseudoBundleOf(copyCatalogEn));
  for (const action of ["Resume", "Revoke"] as const) {
    const name = pseudo(inboxActionLabel(action));
    expect(name).not.toBe(copyTextEn(inboxActionLabel(action)));
    expect(screen.getByRole("button", { name })).toBeDefined();
  }
  expect(screen.queryByRole("button", { name: "resume" })).toBeNull();
  expect(screen.queryByRole("button", { name: "revoke" })).toBeNull();
});
