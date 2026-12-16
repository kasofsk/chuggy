import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { ticketLatestExecutionSchema } from "../../../src/contract/responses.ts";
import type {
  ExecutionSummary,
  TicketResponse,
} from "../../../src/contract/responses.ts";
import {
  briefingCarriers,
  executionOutcomes,
  executionStatuses,
} from "../../../src/contract/rosters.ts";
import type {
  BriefingCarrier,
  ExecutionStatus,
} from "../../../src/contract/rosters.ts";
import { TicketRowExecutionCell } from "../app/browser/TicketCells.tsx";
import { projectTableRow } from "../app/core/projectTableRows.ts";
import { ticketLedger } from "../app/core/ticketLedger.ts";
import { verdictTone } from "../app/core/tones.ts";
import {
  evalIdentity,
  ledgerExecution,
  ticket21Program,
  workIdentity,
} from "./ticketLedgerFixture.ts";
import type { ExecutionShape } from "./ticketLedgerFixture.ts";
import { ticketInstants } from "./ticketInstants.ts";

afterEach(cleanup);

const working: TicketResponse = {
  ticket: 21,
  phase: "Work",
  sequence: 5,
  ...ticketInstants,
};

const runStartedAt = "2026-08-26T00:05:00.000Z";

interface Drawn {
  readonly word: string | undefined;
  readonly tone: string | undefined;
}

function ledgerDrawnOf(execution: ExecutionSummary): Drawn {
  const cycle = ticketLedger({ executions: [execution] }, ticket21Program)
    .cycles[0];
  const stage = cycle?.stages[0];
  const set =
    execution.identity.type === "WorkTask"
      ? cycle?.work
      : stage?.kind === "Ran"
        ? stage.evaluators[0]?.set
        : undefined;
  if (set === undefined) return { word: undefined, tone: undefined };
  return {
    word: set.verdict,
    tone: verdictTone(set.verdict),
  };
}

function cellDrawnOf(execution: ExecutionSummary): Drawn {
  const { container } = render(
    <TicketRowExecutionCell
      row={projectTableRow({
        ...working,
        latestExecution: ticketLatestExecutionSchema.parse(execution),
      })}
    />,
  );
  const pill = container.querySelector<HTMLElement>(".status-badge");
  const drawn = {
    word: pill?.textContent ?? undefined,
    tone: pill?.dataset["tone"],
  };
  cleanup();
  return drawn;
}

function executionOf(shape: Omit<ExecutionShape, "execution" | "task">) {
  return ledgerExecution({ execution: "execution-21-1", task: 1, ...shape });
}

function rosterExecutions(): readonly ExecutionSummary[] {
  const carriers: readonly (BriefingCarrier | undefined)[] = [
    undefined,
    ...briefingCarriers,
  ];
  return [workIdentity(1), evalIdentity(1, 1, 1)].flatMap((identity) =>
    executionStatuses.flatMap((status) =>
      [undefined, ...executionOutcomes].flatMap((outcome) =>
        carriers.flatMap((carrier) =>
          [undefined, runStartedAt].map((started) =>
            executionOf({
              identity,
              status,
              ...(outcome === undefined ? {} : { outcome }),
              ...(carrier === undefined ? {} : { carrier }),
              ...(started === undefined ? {} : { runStartedAt: started }),
            }),
          ),
        ),
      ),
    ),
  );
}

function caseName(execution: ExecutionSummary): string {
  return [
    execution.identity.type,
    execution.status,
    execution.outcome ?? "no outcome",
    execution.carrier ?? "no carrier",
    execution.runStartedAt === undefined ? "not begun" : "begun",
  ].join(" · ");
}

test("every execution is drawn in the list in the word and hue its ticket's ledger draws it in", () => {
  const executions = rosterExecutions();
  const ledger = executions.map((execution) => ({
    execution: caseName(execution),
    ...ledgerDrawnOf(execution),
  }));
  expect(ledger.every((drawn) => drawn.word !== undefined)).toBe(true);
  expect(
    executions.map((execution) => ({
      execution: caseName(execution),
      ...cellDrawnOf(execution),
    })),
  ).toEqual(ledger);
});

test("an execution still waiting for its worker reads Starting in the queued hue", () => {
  const waiting: readonly [ExecutionStatus, BriefingCarrier][] = [
    ["Queued", "Commands"],
    ["Admitted", "Commands"],
    ["Launching", "Agent"],
    ["Running", "Agent"],
  ];
  for (const [status, carrier] of waiting)
    expect(
      cellDrawnOf(executionOf({ identity: workIdentity(1), status, carrier })),
    ).toEqual({ word: "Starting", tone: "queued" });
  expect(
    cellDrawnOf(
      executionOf({
        identity: workIdentity(1),
        status: "Running",
        carrier: "Agent",
        runStartedAt,
      }),
    ),
  ).toEqual({ word: "Running", tone: "live" });
});

test("an evaluator whose process failed is drawn as a stop, and a work task's as a failure", () => {
  const failed = { status: "Terminal", outcome: "ProcessFailed" } as const;
  expect(
    cellDrawnOf(executionOf({ identity: evalIdentity(1, 1, 1), ...failed })),
  ).toEqual({ word: "Blocked", tone: "parked" });
  expect(
    cellDrawnOf(executionOf({ identity: workIdentity(1), ...failed })),
  ).toEqual({ word: "Failed", tone: "fail" });
});
