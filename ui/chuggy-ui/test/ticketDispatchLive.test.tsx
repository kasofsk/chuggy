import { QueryClient } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { PartitionIdentity } from "../../../src/contract/http.ts";
import {
  apiDouble,
  openedStream,
  operationAt,
  ScreenHarness,
  settled,
  turned,
} from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import {
  ticketDispatchViewOf,
  ticketPageCandidate,
  ticketPageDependency,
  ticketPageRoutes,
} from "./ticketPageFixture.ts";
import { dispatchButtonName } from "./ticketDispatchPressed.ts";
import { ticketInstants } from "./ticketInstants.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import { TicketPageEveryTab } from "./ticketPageEveryTab.tsx";

const atlas: PartitionIdentity = { tenant: "acme", project: "atlas" };

beforeEach(() => {
  viewportAtEm(viewportDeskEm);
});

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerTicketStubbed("11"),
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function readingSlowly(answering: typeof fetch, turns: number): typeof fetch {
  return (async (url: string, init?: unknown) => {
    const answered = await (
      answering as unknown as (u: string, i?: unknown) => Promise<Response>
    )(url, init);
    for (let turn = 0; turn < turns; turn += 1) await tick();
    return answered;
  }) as unknown as typeof fetch;
}

function drawn(
  dispatchable: () => boolean,
  turns = 0,
): ReturnType<typeof openedStream> {
  const api = apiDouble({
    operation: operationAt("Succeeded"),
    route: ticketPageRoutes(atlas, () =>
      ticketDispatchViewOf(atlas, dispatchable() ? [ticketPageCandidate] : []),
    ),
  });
  vi.stubGlobal("fetch", readingSlowly(api.fetch, turns));
  const server = openedStream();
  renderCopied(
    <ScreenHarness
      partition={atlas}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={server.ports.fetch}
    >
      <TicketPageEveryTab />
    </ScreenHarness>,
  );
  return server;
}

function dependencyDoneFrame(): string {
  return frame("Ticket", "8", {
    version: 1,
    resource: String(ticketPageDependency.ticket),
    representation: ticketPageDependency,
  });
}

function unrelatedTicketFrame(): string {
  return frame("Ticket", "7", {
    version: 1,
    resource: "40",
    representation: {
      ticket: 40,
      phase: "Work",
      sequence: 6,
      ...ticketInstants,
    },
  });
}

test("a dependency's frame makes this ticket's dispatch availability be read again", async () => {
  let dispatchable = false;
  const server = drawn(() => dispatchable);
  await settled();
  expect(screen.queryByRole("button", { name: dispatchButtonName })).toBeNull();

  dispatchable = true;
  await turned(() => {
    server.push(dependencyDoneFrame());
  });
  await settled();

  expect(
    screen.getByRole("button", { name: dispatchButtonName }),
  ).toBeDefined();
});

function configurationFrame(): string {
  return frame("Configuration", "9", {
    version: 1,
    resource: "r2",
    representation: {
      partition: atlas,
      revision: "r2",
      canonical: "{}",
      digest: "d".repeat(64),
    },
  });
}

test("a configuration frame leaves the dispatch entry where it was read", async () => {
  let dispatchable = false;
  const server = drawn(() => dispatchable);
  await settled();

  dispatchable = true;
  await turned(() => {
    server.push(configurationFrame());
  });
  await settled();

  expect(screen.queryByRole("button", { name: dispatchButtonName })).toBeNull();
});

test("a frame arriving while a read is in flight is still read for", async () => {
  let dispatchable = false;
  const server = drawn(() => dispatchable, 2);
  await settled();
  expect(screen.queryByRole("button", { name: dispatchButtonName })).toBeNull();

  await turned(() => {
    server.push(unrelatedTicketFrame());
  });
  dispatchable = true;
  await turned(() => {
    server.push(dependencyDoneFrame());
  });
  await settled();

  expect(
    screen.getByRole("button", { name: dispatchButtonName }),
  ).toBeDefined();
});

test("a burst of frames leaves the dispatch entry correct once it stops", async () => {
  let dispatchable = false;
  const server = drawn(() => dispatchable, 2);
  await settled();

  dispatchable = true;
  for (let pushed = 0; pushed < 10; pushed += 1)
    await turned(() => {
      server.push(dependencyDoneFrame());
    });
  await settled();

  expect(
    screen.getByRole("button", { name: dispatchButtonName }),
  ).toBeDefined();
});
