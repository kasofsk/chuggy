import { expect, test } from "vitest";

import { parseProjectStreamEvent } from "../../../src/contract/events.ts";
import type { ProjectStreamFrame } from "../../../src/contract/events.ts";
import { projectCacheCommands } from "../app/core/projectCacheCommands.ts";
import {
  projectPartitionKey,
  projectResourceKey,
} from "../app/core/projectQueryKeys.ts";
import { threadMineSession } from "./threadFixture.ts";
import { sessionChangeResource } from "./sessionTranscriptFixture.ts";
import { runSummary } from "./runPageFixture.tsx";
import { ticketInstants } from "./ticketInstants.ts";

const partition = { tenant: "acme", project: "atlas" };
const ticket = { ticket: 3, phase: "Work", sequence: 9, ...ticketInstants };

function decoded(
  frame: ProjectStreamFrame,
): ReturnType<typeof parseProjectStreamEvent> {
  return parseProjectStreamEvent(frame);
}

test("a reset invalidates the whole partition and nothing narrower", () => {
  const commands = projectCacheCommands(
    partition,
    decoded({ event: "reset", data: { version: 1 } }),
  );
  expect(commands).toEqual([
    { command: "InvalidatePartition", key: projectPartitionKey(partition) },
  ]);
});

test("ready and source touch the cache at all", () => {
  expect(
    projectCacheCommands(
      partition,
      decoded({ event: "ready", data: { version: 1 } }),
    ),
  ).toEqual([]);
  expect(
    projectCacheCommands(
      partition,
      decoded({
        event: "source",
        data: { version: 1, state: "degraded" },
      }),
    ),
  ).toEqual([]);
});

test("a change writes the representation and offers it to the lists", () => {
  const operation = {
    operation: "op-1",
    acceptedAt: "2026-08-26T00:00:00Z",
    state: "Pending",
  };
  const commands = projectCacheCommands(
    partition,
    decoded({
      event: "Operation",
      id: "12",
      data: { version: 1, resource: "op-1", representation: operation },
    }),
  );
  expect(commands[0]).toEqual({
    command: "WriteResource",
    key: projectResourceKey(partition, "Operation", "op-1"),
    representation: operation,
  });
  expect(commands[1]).toEqual({
    command: "FoldLists",
    kind: "Operation",
    resource: "op-1",
    representation: operation,
  });
});

test("a ticket frame is written by the rule the page's confirmations share", () => {
  const commands = projectCacheCommands(
    partition,
    decoded({
      event: "Ticket",
      id: "12",
      data: { version: 1, resource: "3", representation: ticket },
    }),
  );
  const [revised, fold] = commands;
  if (revised?.command !== "ReviseResource")
    throw new Error("the ticket frame was not revised against what is held");
  expect(revised.key).toEqual(projectResourceKey(partition, "Ticket", "3"));
  expect(revised.revise(undefined)).toEqual({
    arrival: "Write",
    representation: ticket,
  });
  expect(revised.revise({ ...ticket, sequence: 12 })).toEqual({
    arrival: "Keep",
  });
  const brief = { intent: "ship it", links: [] };
  expect(revised.revise({ ...ticket, sequence: 4, brief })).toEqual({
    arrival: "Write",
    representation: { ...ticket, brief },
  });
  expect(fold).toEqual({
    command: "FoldLists",
    kind: "Ticket",
    resource: "3",
    representation: ticket,
  });
});

test("a null representation has the entry read again rather than left stale", () => {
  const commands = projectCacheCommands(
    partition,
    decoded({
      event: "Ticket",
      id: "13",
      data: { version: 1, resource: "3", representation: null },
    }),
  );
  expect(commands[0]).toEqual({
    command: "RereadResource",
    key: projectResourceKey(partition, "Ticket", "3"),
  });
  expect(commands[1]).toEqual({
    command: "FoldLists",
    kind: "Ticket",
    resource: "3",
    representation: null,
  });
});

test("an execution frame has its key read again and offers its row to the lists", () => {
  const commands = projectCacheCommands(
    partition,
    decoded({
      event: "Execution",
      id: "15",
      data: { version: 1, resource: "e1", representation: runSummary() },
    }),
  );
  expect(commands).toEqual([
    {
      command: "RereadResource",
      key: projectResourceKey(partition, "Execution", "e1"),
    },
    {
      command: "FoldLists",
      kind: "Execution",
      resource: "e1",
      representation: runSummary(),
    },
  ]);
});

test("a Project frame invalidates the partition rather than writing", () => {
  const commands = projectCacheCommands(
    partition,
    decoded({
      event: "Project",
      id: "20",
      data: { version: 1, resource: "atlas", representation: partition },
    }),
  );
  expect(commands).toEqual([
    { command: "InvalidatePartition", key: projectPartitionKey(partition) },
  ]);
});

test("a Project tombstone invalidates too, and drops nothing by hand", () => {
  const commands = projectCacheCommands(
    partition,
    decoded({
      event: "Project",
      id: "21",
      data: { version: 1, resource: "atlas", representation: null },
    }),
  );
  expect(commands).toEqual([
    { command: "InvalidatePartition", key: projectPartitionKey(partition) },
  ]);
});

test("a representation the kind's schema rejects never becomes an event", () => {
  expect(() =>
    decoded({
      event: "Ticket",
      id: "14",
      data: { version: 1, resource: "3", representation: { ticket: "three" } },
    }),
  ).toThrow();
});

test("a session names itself", () => {
  const named = sessionChangeResource(threadMineSession, "turn-7");
  const session = projectCacheCommands(
    partition,
    decoded({
      event: "Session",
      id: "31",
      data: { version: 1, resource: named, representation: null },
    }),
  );
  expect(session[1]).toEqual({
    command: "FoldLists",
    kind: "Session",
    resource: named,
    representation: null,
  });
});

test("a body the wire would not send never becomes an event", () => {
  expect(() =>
    decoded({
      event: "NativeAction",
      id: "32",
      data: {
        version: 1,
        resource: "42",
        representation: { actions: "none" },
      },
    }),
  ).toThrow();
});
