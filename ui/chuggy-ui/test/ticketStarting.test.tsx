import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import {
  runAttempt,
  runEvidenceOf,
  runPageDrawn,
  runSummary,
  runPageEachCase,
  runTicket,
} from "./runPageFixture.tsx";
import type { RunPageServed } from "./runPageFixture.tsx";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerTicketStubbed("11"),
);

/**
 * One agent run on the ticket page from its registration to its worker's run.
 * An attempt opens, and a cluster places it, while the worker's image may still
 * be pulling, so each place the page names the set's status says so until the
 * run itself has started.
 */

runPageEachCase();

interface LaunchStep {
  readonly route: string;
  readonly step: string;
  readonly status: string;
  readonly attempt?: string;
  readonly started: boolean;
  readonly word: string;
}

/** A pool claim leaves its execution Launching; a cluster's placement moves it to Running. */
const launchSteps: readonly LaunchStep[] = [
  {
    route: "pool",
    step: "queued",
    status: "Queued",
    started: false,
    word: "Starting",
  },
  {
    route: "pool",
    step: "claimed",
    status: "Launching",
    attempt: "Placing",
    started: false,
    word: "Starting",
  },
  {
    route: "pool",
    step: "started",
    status: "Launching",
    attempt: "Placing",
    started: true,
    word: "Running",
  },
  {
    route: "cluster",
    step: "admitted",
    status: "Admitted",
    started: false,
    word: "Starting",
  },
  {
    route: "cluster",
    step: "placed",
    status: "Running",
    attempt: "Running",
    started: false,
    word: "Starting",
  },
  {
    route: "cluster",
    step: "started",
    status: "Running",
    attempt: "Running",
    started: true,
    word: "Running",
  },
];

const openedAt = "2026-08-27T00:00:05Z";
const runStartedAt = "2026-08-27T00:03:00Z";

function launchServed(step: LaunchStep): RunPageServed {
  const summary = runSummary({
    status: step.status,
    outcome: undefined,
    runTotals: undefined,
    carrier: "Agent",
    ...(step.attempt === undefined ? {} : { startedAt: openedAt }),
    ...(step.started ? { runStartedAt } : {}),
  });
  const run = runEvidenceOf(0, {
    startedAt: runStartedAt,
    turnsRecorded: 0,
    totals: undefined,
    transcript: undefined,
  });
  return {
    ticket: runTicket("Work", { program: [] }),
    executions: [summary],
    execution: {
      ...summary,
      attempts:
        step.attempt === undefined
          ? []
          : [
              runAttempt("a1", {
                state: step.attempt,
                openedAt,
                run: step.started ? run : undefined,
              }),
            ],
    },
    transcripts: [],
  };
}

test.each(launchSteps)(
  "a $route run $step reads $word on its row's mark, its cycle and the Now card",
  async (step) => {
    const drawn = await runPageDrawn(launchServed(step));
    const mark = drawn.container.querySelector(
      ".ticket-runs-rows .ticket-run-mark",
    );
    expect(mark?.getAttribute("data-tone")).toBe(
      step.word === "Starting" ? "queued" : "live",
    );
    expect(
      drawn.container.querySelector(".ticket-runs-outcome")?.textContent,
    ).toBe(`${step.word} work`);
    const now = screen.getByRole("region", { name: "Now" });
    expect(now.querySelector(".ticket-card-title")?.textContent).toBe(
      `${step.word} Work`,
    );
  },
);
