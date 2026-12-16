/**
 * The ticket list's rows over the project's landing queues: a queued row draws
 * its place beside its state chip, a row in no queue draws none, and a queue
 * read that fails leaves every row drawn.
 */

import { QueryClient } from "@tanstack/react-query";
import { screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useState } from "react";
import type { ReactNode } from "react";

import { ProjectTable } from "../app/browser/ProjectTable.tsx";
import type { TicketListQuery } from "../app/core/ticketListView.ts";
import { landingQueuesQuery } from "../app/core/ticketQueries.ts";
import { renderCopied } from "./copied.tsx";
import {
  answer,
  apiDouble,
  openedStream,
  ScreenHarness,
  screenTableEachCase,
  settled,
} from "./screenHarness.tsx";
import { ticketInstants } from "./ticketInstants.ts";
import { projectPartition } from "./projectFixture.ts";

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerParamsStubbed(),
);

screenTableEachCase();

const repository = "https://github.com/acme/widgets.git";

function listed(ticket: number, phase: string): unknown {
  return {
    ticket,
    title: `Row ${String(ticket)}`,
    repository,
    phase,
    sequence: ticket,
    ...ticketInstants,
  };
}

const tickets = [
  listed(11, "Finalization"),
  listed(12, "Work"),
  listed(13, "Pending"),
];

const queued = {
  queues: [
    {
      repository,
      holder: 11,
      holderSince: "2026-11-16T09:30:00.000000Z",
      holderPhase: "Finalization",
      waiting: [12],
    },
  ],
  truncated: false,
};

async function listDrawn(queues: () => Response): Promise<QueryClient> {
  const api = apiDouble({
    operation: { operation: "op-one", state: "Pending" },
    route: () => answer({ partition: projectPartition, sequence: 8, tickets }),
    queues,
  });
  vi.stubGlobal("fetch", api.fetch);
  function Addressed(): ReactNode {
    const [query, setQuery] = useState<TicketListQuery>({});
    return <ProjectTable query={query} onQuery={setQuery} />;
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderCopied(
    <ScreenHarness
      partition={projectPartition}
      client={client}
      transport={openedStream().ports.fetch}
    >
      <Addressed />
    </ScreenHarness>,
  );
  await settled();
  return client;
}

function rowOf(ticket: number): HTMLElement {
  const row = [...document.querySelectorAll<HTMLElement>(".ticket-list-number")]
    .find((number) => number.textContent === `#${String(ticket)}`)
    ?.closest("li");
  if (row === null || row === undefined)
    throw new Error(`no row for #${String(ticket)}`);
  return row;
}

test("a queued row draws its place just before its state chip, and a row in no queue draws none", async () => {
  await listDrawn(() => answer(queued));
  const holding = within(rowOf(11)).getByRole("img", {
    name: `Finalizes next: #11 holds ${repository}'s default branch, 1 of 2 in its queue`,
  });
  expect(holding.textContent).toBe("1/2");
  expect(holding.nextElementSibling?.className).toContain(
    "ticket-list-standing",
  );
  expect(
    within(rowOf(12)).getByRole("img", {
      name: `Waiting 2 of 2 to finalize: #11 holds ${repository}'s default branch`,
    }).textContent,
  ).toBe("2/2");
  expect(rowOf(13).querySelector(".finalization-queue-chip")).toBeNull();
  expect(
    rowOf(13).querySelector(".ticket-list-foot-standing")?.children,
  ).toHaveLength(1);
});

test("a queue read that fails draws no chip and leaves every row drawn", async () => {
  const client = await listDrawn(() =>
    answer({ error: { code: "InternalError" } }, 500),
  );
  await vi.waitFor(() => {
    expect(
      client.getQueryState(landingQueuesQuery(projectPartition).queryKey)
        ?.status,
    ).toBe("error");
  });
  await settled();
  expect(screen.getByText("Row 11")).toBeTruthy();
  expect(screen.getByText("Row 13")).toBeTruthy();
  expect(document.querySelector(".finalization-queue-chip")).toBeNull();
});
