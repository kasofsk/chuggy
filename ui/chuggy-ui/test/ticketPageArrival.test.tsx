import { QueryClient } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { PartitionIdentity } from "../../../src/contract/http.ts";
import {
  answer,
  apiDouble,
  openedStream,
  ScreenHarness,
  visitHeld,
  settled,
  turned,
} from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import { ticketDispatchViewOf } from "./ticketPageFixture.ts";
import {
  dispatchButtonName,
  dispatchConfirmed,
} from "./ticketDispatchPressed.ts";
import {
  ledgerPage,
  ticket21Parked,
  ticket21Program,
} from "./ticketLedgerFixture.ts";
import { ticketInstants } from "./ticketInstants.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import { TicketPageEveryTab } from "./ticketPageEveryTab.tsx";

const atlas: PartitionIdentity = { tenant: "vteng", project: "chuggy" };

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerParamsStubbed(() => ({
    ...atlas,
    ticket: "21",
  })),
);

const requested: string[] = [];

let visit = visitHeld();

beforeEach(() => {
  viewportAtEm(viewportDeskEm);
  requested.length = 0;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const intent = "Give the console a footer";

const ownRead = {
  brief: { intent, links: [] },
  configurationRevision: "r1",
  program: ticket21Program,
};

const parkedRead = {
  ticket: 21,
  phase: "Escalated",
  sequence: 167,
  ...ticketInstants,
  escalation: { kind: "EvaluationFailureEscalated", resumeAt: "ResumeRework" },
  ...ownRead,
};

const resumedRow = {
  ticket: 21,
  phase: "Evaluation",
  sequence: 169,
  ...ticketInstants,
};

const pendingRead = { ...parkedRead, phase: "Pending", escalation: undefined };

const dispatchedRow = { ...resumedRow, phase: "Work" };

const candidateView = ticketDispatchViewOf(atlas, [
  {
    ticket: 21,
    ticketVersion: 4,
    dependencies: [],
    program: [],
    configurationRevision: "r1",
    configurationDigest: "b".repeat(64),
    configurationCanonical: "{}",
  },
]);

function drawn(
  held: object = parkedRead,
  after: object = resumedRow,
  dispatch: unknown = { result: "Reset" },
): ReturnType<typeof openedStream> {
  const api = apiDouble({
    operation: {
      operation: "op-one",
      acceptedAt: "2026-08-26T10:00:00Z",
      state: "Succeeded",
      decidedSequence: resumedRow.sequence,
    },
    route: (url) => {
      if (url.includes("/dispatch-view"))
        return answer(
          url.endsWith("?after=20&limit=1") ? dispatch : { result: "Reset" },
        );
      if (url.includes("/native-actions")) return answer({ actions: [] });
      if (url.includes("/executions"))
        return answer(ledgerPage(ticket21Parked));
      if (url.includes("/configurations/") || url.includes("/drafts/"))
        return answer({}, 404);
      if (url.includes("/tickets/"))
        return answer(
          api.submitted() === undefined ? held : { ...after, ...ownRead },
        );
      return answer({ partition: atlas, sequence: 169, tickets: [after] });
    },
  });
  vi.stubGlobal("fetch", (url: string, init?: object) => {
    requested.push(url);
    return api.fetch(url, init);
  });
  const server = openedStream();
  visit = visitHeld();
  renderCopied(
    <ScreenHarness
      partition={atlas}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={server.ports.fetch}
    >
      <visit.Visited>
        <TicketPageEveryTab />
      </visit.Visited>
    </ScreenHarness>,
  );
  return server;
}

function ticketReads(): number {
  return requested.filter((url) => url.endsWith("/tickets/21")).length;
}

function cyclesDrawn(): number {
  return [...document.querySelectorAll(".ticket-runs-cycle")].filter((cycle) =>
    cycle.textContent.includes("Stage 2"),
  ).length;
}

function briefDrawn(): number {
  return screen.getAllByText(intent).length;
}

test("a frame carrying the project's row leaves the runs named and the brief drawn", async () => {
  const server = drawn();
  await settled();
  const held = briefDrawn();
  expect(held).toBeGreaterThan(0);
  expect(cyclesDrawn()).toBe(3);

  await turned(() => {
    server.push(
      frame("Ticket", "200", {
        version: 1,
        resource: "21",
        representation: resumedRow,
      }),
    );
  });
  await settled();

  expect(screen.getAllByText("Evaluating").length).toBeGreaterThan(0);
  expect(screen.queryByText("Ungrouped · program not loaded")).toBeNull();
  expect(cyclesDrawn()).toBe(3);
  expect(screen.getAllByText(intent)).toHaveLength(held);
});

test("an action's confirmed row leaves the runs named and the brief drawn", async () => {
  drawn();
  await settled();
  const held = briefDrawn();

  await turned(() => {
    screen.getByRole("button", { name: "Resume" }).click();
  });
  await settled();

  expect(screen.getAllByText("Evaluating").length).toBeGreaterThan(0);
  expect(screen.queryByText("Ungrouped · program not loaded")).toBeNull();
  expect(cyclesDrawn()).toBe(3);
  expect(screen.getAllByText(intent)).toHaveLength(held);
});

test("the page asks the dispatch view for the page that would hold its own ticket", async () => {
  drawn(pendingRead, dispatchedRow, candidateView);
  await settled();
  expect(
    screen.getByRole("button", { name: dispatchButtonName }),
  ).toBeDefined();
});

test("a dispatch's confirmed row leaves the runs named and the brief drawn", async () => {
  drawn(pendingRead, dispatchedRow, candidateView);
  await settled();
  const held = briefDrawn();
  expect(cyclesDrawn()).toBe(3);

  await dispatchConfirmed(21);
  await settled();

  expect(screen.getAllByText("Working").length).toBeGreaterThan(0);
  expect(screen.queryByText("Ungrouped · program not loaded")).toBeNull();
  expect(cyclesDrawn()).toBe(3);
  expect(screen.getAllByText(intent)).toHaveLength(held);
});

test("a ticket returned to while the stream holds its position is not read again, and draws what a frame wrote while it was left", async () => {
  const server = drawn();
  await settled();
  expect(ticketReads()).toBe(1);

  await visit.visited(false);
  await turned(() => {
    server.push(
      frame("Ticket", "200", {
        version: 1,
        resource: "21",
        representation: resumedRow,
      }),
    );
  });
  await settled();
  await visit.visited(true);

  expect(ticketReads()).toBe(1);
  expect(screen.getAllByText("Evaluating").length).toBeGreaterThan(0);
  expect(cyclesDrawn()).toBe(3);
});
