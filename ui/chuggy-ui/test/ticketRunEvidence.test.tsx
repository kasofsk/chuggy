import { cleanup, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import ticketSheet from "../app/browser/ticket/ticket.css?raw";
import {
  runAttempt,
  runDigest,
  runPageDrawn,
  runSummary,
  runTotals,
  runTranscriptPage,
  transcriptReads,
  runSettledLost,
  runPageEachCase,
} from "./runPageFixture.tsx";
import type { RunPageDrawn, RunPageServed } from "./runPageFixture.tsx";
import { settled, turned } from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import { ticketInstants } from "./ticketInstants.ts";
import { TicketRunPageAt } from "./ticketPageEveryTab.tsx";
import type { TicketRunView } from "../app/core/ticketRuns.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerTicketStubbed("11"),
);

runPageEachCase();

function runPage(
  served: RunPageServed,
  view?: TicketRunView,
): Promise<RunPageDrawn> {
  return runPageDrawn(
    served,
    <TicketRunPageAt task={1} {...(view === undefined ? {} : { view })} />,
  );
}

function summaryOf(drawn: RunPageDrawn): string {
  return drawn.container.querySelector(".ticket-run-body")?.textContent ?? "";
}

function rowLine(drawn: RunPageDrawn): Element | null {
  return drawn.container.querySelector(".ticket-runs-line");
}

const ticket = {
  ticket: 11,
  phase: "Pending",
  sequence: 7,
  runTotals: runTotals(9_990_000),
  ...ticketInstants,
};

function resultOf(
  attempt: string,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    manifest: "m1",
    attempt,
    schemaVersion: 3,
    digest: runDigest,
    verdict: "Pass",
    recordedAt: "2026-08-27T00:01:00Z",
    artifacts: [],
    ...over,
  };
}

test("a rising high-water mark reads exactly the batches above what is held", async () => {
  let attempt = runAttempt("a1");
  const rendered = await runPage(
    {
      ticket,
      executions: [runSummary()],
      execution: () => ({ ...runSummary(), attempts: [attempt] }),
      transcripts: [
        runTranscriptPage([1, 2], false),
        runTranscriptPage([3, 4], false),
      ],
    },
    "Transcript",
  );
  expect(transcriptReads(rendered.reads)).toEqual(["?after=0"]);

  attempt = runAttempt("a1", {
    run: {
      startedAt: "2026-08-27T00:00:00Z",
      turnsRecorded: 3,
      totals: runTotals(100_000),
      transcript: {
        batches: 4,
        bytes: 80,
        highWaterBatch: 4,
        observedAt: "2026-08-27T00:00:20Z",
      },
    },
  });
  await turned(() => {
    rendered.push(
      frame("Execution", "1", {
        version: 1,
        resource: "e1",
        representation: runSummary(),
      }),
    );
  });
  await settled();

  expect(transcriptReads(rendered.reads)).toEqual(["?after=0", "?after=2"]);
  expect(
    screen.getByRole("group", { name: "Transcript" }).textContent,
  ).toContain("batch 4");
});

test("a run whose attempt has ended reads no further", async () => {
  let attempt = runAttempt("a1");
  const rendered = await runPage(
    {
      ticket,
      executions: [runSummary()],
      execution: () => ({ ...runSummary(), attempts: [attempt] }),
      transcripts: [runTranscriptPage([1, 2], true)],
    },
    "Transcript",
  );
  expect(transcriptReads(rendered.reads)).toEqual(["?after=0"]);

  attempt = runAttempt("a1", { endedAt: "2026-08-27T00:01:00Z" });
  await turned(() => {
    rendered.push(
      frame("Execution", "1", {
        version: 1,
        resource: "e1",
        representation: runSummary(),
      }),
    );
  });
  await settled();

  expect(transcriptReads(rendered.reads)).toEqual(["?after=0"]);
});

test("a run's transcript says how many turns it took, and offers what it wrote as it was read", async () => {
  const rendered = await runPage(
    {
      ticket,
      executions: [runSummary()],
      execution: { ...runSummary(), attempts: [runAttempt("a1")] },
      transcripts: [runTranscriptPage([1, 2], true)],
    },
    "Transcript",
  );
  const body = rendered.container.querySelector(".ticket-run-body");
  expect(body?.textContent).toContain("3 turns");
  await turned(() => {
    screen.getByRole("button", { name: "Raw JSON" }).click();
  });
  expect(body?.querySelector("pre")?.textContent).toBe(
    [
      '{"type":"assistant","message":{"content":[{"type":"text","text":"batch 1"}]}}',
      '{"type":"assistant","message":{"content":[{"type":"text","text":"batch 2"}]}}',
    ].join("\n"),
  );
});

test("a run relaunched after a loss draws the report its result recorded", async () => {
  const rendered = await runPage({
    ticket,
    executions: [runSummary()],
    execution: {
      ...runSummary(),
      attempts: [
        runAttempt("a1", {
          state: "Lost",
          number: 1,
          evidence: "LeaseExpired",
          endedAt: "2026-08-27T00:00:30Z",
        }),
        runAttempt("a2", { number: 2 }),
      ],
      result: resultOf("a2", { report: "the work passed" }),
    },
    transcripts: [runTranscriptPage([1, 2], true)],
  });
  expect(summaryOf(rendered)).toBe("the work passed");
});

test("a result with no report says the run has no summary", async () => {
  const rendered = await runPage({
    ticket,
    executions: [runSummary()],
    execution: {
      ...runSummary(),
      attempts: [runAttempt("a1")],
      result: resultOf("a1", { schemaVersion: 2 }),
    },
    transcripts: [runTranscriptPage([1, 2], true)],
  });
  expect(summaryOf(rendered)).toBe("No summary");
});

test("the ticket's total is the figure the ticket read answered with", async () => {
  await runPageDrawn({
    ticket,
    executions: [runSummary(), runSummary({ execution: "e2", task: 2 })],
    execution: { ...runSummary(), attempts: [runAttempt("a1")] },
    transcripts: [runTranscriptPage([1, 2], true)],
  });
  expect(
    screen.getByRole("complementary", { name: "Properties" }).textContent,
  ).toContain("$9.99");
  expect(
    screen.getByRole("table", { name: "Usage by step" }).textContent,
  ).toContain("$0.30");
});

test("a reported run draws its markdown under Summary and keeps its line breaks", async () => {
  const rendered = await runPage({
    ticket,
    executions: [runSummary()],
    execution: {
      ...runSummary(),
      attempts: [runAttempt("a1")],
      result: resultOf("a1", { report: "**All good.**\nEvery check passed." }),
    },
    transcripts: [runTranscriptPage([1, 2], true)],
  });
  const report = rendered.container.querySelector(
    ".ticket-run-body .run-report",
  );
  expect(report?.querySelector("strong")?.textContent).toBe("All good.");
  expect(report?.querySelector("br")).toBeTruthy();
  expect(report?.textContent).toBe("All good.Every check passed.");
});

test("a run from a worker that wrote no evidence says so", async () => {
  const rendered = await runPage(
    {
      ticket: { ticket: 11, phase: "Pending", sequence: 7, ...ticketInstants },
      executions: [runSummary({ runTotals: undefined })],
      execution: {
        ...runSummary({ runTotals: undefined }),
        attempts: [runAttempt("a1", { run: undefined })],
      },
      transcripts: [],
    },
    "Transcript",
  );
  expect(summaryOf(rendered)).toBe("No transcript");
  expect(transcriptReads(rendered.reads)).toEqual([]);
});

const killed =
  "Worker exited before reporting: its container exited with status 137";

function lostRun(content: string | undefined): RunPageServed {
  const summary = runSummary({ outcome: "ProcessFailed" });
  const left = content === undefined ? {} : { error: { bytes: 70 } };
  return {
    ticket,
    executions: [summary],
    execution: {
      ...summary,
      result: runSettledLost("a1"),
      attempts: [
        runAttempt("a1", {
          state: "Lost",
          evidence: "RunFailed",
          run: undefined,
          ...left,
        }),
      ],
    },
    transcripts: [],
    ...(content === undefined
      ? {}
      : { error: { read: "Content", content: `${content}\n` } }),
  };
}

function errorReads(reads: readonly string[]): readonly string[] {
  return reads.filter((url) => url.endsWith("/error"));
}

test("a run whose worker said why it ended shows the reason on its row", async () => {
  const rendered = await runPageDrawn(lostRun(killed));
  expect(rowLine(rendered)?.textContent).toBe(killed);
  expect(errorReads(rendered.reads)).toHaveLength(1);
});

test("a run whose worker left no reason shows the settled result's line, and asks for none", async () => {
  const rendered = await runPageDrawn(lostRun(undefined));
  expect(rowLine(rendered)?.textContent).toBe(
    "The attempt a pool claimed ended before it reported a result.",
  );
  expect(errorReads(rendered.reads)).toEqual([]);
});

test("a reason that reads as markup is drawn as text", async () => {
  const written = '<img src="x" onerror="alert(1)"><b>killed</b>';
  const rendered = await runPageDrawn(lostRun(written));
  const line = rowLine(rendered);
  expect(line?.textContent).toBe(written);
  expect(line?.querySelector("img, b")).toBeNull();
});

const pullFailed =
  "Worker could not start: the runner could not pull ghcr.io/kasofsk/chuggy-worker:0.31.0 for this run. " +
  "The container engine answered: Error response from daemon: manifest for ghcr.io/kasofsk/chuggy-worker:0.31.0 not found: manifest unknown";

test("a reason longer than a row's line is drawn whole on the run's page", async () => {
  const listed = await runPageDrawn(lostRun(pullFailed));
  expect(rowLine(listed)?.textContent).not.toContain("manifest unknown");
  cleanup();
  const rendered = await runPage({
    ...lostRun(pullFailed),
    execution: {
      ...runSummary({ outcome: "ProcessFailed" }),
      attempts: [
        runAttempt("a1", {
          state: "Lost",
          evidence: "RunFailed",
          run: undefined,
          error: { bytes: 70 },
        }),
      ],
    },
  });
  expect(summaryOf(rendered)).toBe(pullFailed);
});

const tooLarge =
  "the assignment asks for 8000 CPU millis and this machine has 4000";

const refusedRun: RunPageServed = (() => {
  const summary = runSummary({
    outcome: "Blocked",
    resources: { cpuMillis: 8_000, memoryMib: 16_384 },
    runTotals: undefined,
  });
  return {
    ticket,
    executions: [summary],
    execution: {
      ...summary,
      attempts: [
        runAttempt("a1", {
          state: "Withdrawn",
          evidence: "PlacementRefused",
          run: undefined,
          refusal: tooLarge,
        }),
      ],
    },
    transcripts: [],
  };
})();

test("a run no runner could size says the runner's refusal on its row and its page, asking for no worker's text", async () => {
  const listed = await runPageDrawn(refusedRun);
  expect(rowLine(listed)?.textContent).toBe(tooLarge);
  cleanup();
  const rendered = await runPage(refusedRun);
  expect(summaryOf(rendered)).toBe(tooLarge);
  expect(errorReads([...listed.reads, ...rendered.reads])).toEqual([]);
});

const imageFault = "Worker could not start: the image has no git on its PATH";

const imageRefusedRun: RunPageServed = (() => {
  const summary = runSummary({ outcome: "Blocked", runTotals: undefined });
  return {
    ticket,
    executions: [summary],
    execution: {
      ...summary,
      attempts: [
        runAttempt("a1", {
          state: "Withdrawn",
          evidence: "PlacementRefused",
          run: undefined,
          error: { bytes: 57 },
          refusal: imageFault,
        }),
      ],
    },
    transcripts: [],
    error: { read: "Content", content: `${imageFault}\n` },
  };
})();

test("a run refused in its worker's own words draws them once on its page", async () => {
  const rendered = await runPage(imageRefusedRun);
  expect(summaryOf(rendered).split(imageFault)).toHaveLength(2);
});

function styleRules(list: CSSRuleList): readonly CSSStyleRule[] {
  return Array.from(list).flatMap((rule) =>
    rule instanceof CSSStyleRule
      ? [rule]
      : rule instanceof CSSGroupingRule
        ? styleRules(rule.cssRules)
        : [],
  );
}

function ticketDeclared(element: Element, property: string): readonly string[] {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(ticketSheet);
  return styleRules(sheet.cssRules).flatMap((rule) => {
    const value = rule.style.getPropertyValue(property);
    return value !== "" && element.matches(rule.selectorText) ? [value] : [];
  });
}

test("a row's line is held to one line and clipped", async () => {
  const rendered = await runPageDrawn(lostRun(killed));
  const line = rowLine(rendered);
  if (line === null) throw new Error("no row line drawn");
  expect(ticketDeclared(line, "white-space")).toEqual(["nowrap"]);
  expect(ticketDeclared(line, "text-overflow")).toEqual(["ellipsis"]);
  expect(ticketDeclared(line, "overflow")).toEqual(["hidden"]);
});
