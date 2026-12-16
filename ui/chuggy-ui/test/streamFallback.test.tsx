import { QueryClient, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../src/contract/http.ts";
import {
  fallbackIntervalMs,
  fallbackIntervalMsMax,
} from "../app/core/projectFallback.ts";
import { projectResourceKey } from "../app/core/projectQueryKeys.ts";
import {
  streamGraceMs,
  useProjectFallbackExhausted,
} from "../app/browser/stream.tsx";
import { openedStream, ScreenHarness, settled } from "./screenHarness.tsx";
import type { StreamTransport } from "./screenHarness.tsx";
import type * as BrowserPorts from "../app/browser/ports.ts";
import { ticketInstants } from "./ticketInstants.ts";

const waits = vi.hoisted(() => ({ asked: [] as number[] }));

vi.mock("../app/browser/ports.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof BrowserPorts>()),
  sleepMs: (ms: number) => {
    waits.asked.push(ms);
    return Promise.resolve();
  },
}));

afterEach(() => {
  cleanup();
  waits.asked.length = 0;
});

const atlas: PartitionIdentity = { tenant: "acme", project: "atlas" };
const held = projectResourceKey(atlas, "Ticket", "3");

function Spent(): ReactNode {
  return <p>{useProjectFallbackExhausted() ? "spent" : "unspent"}</p>;
}

async function heldEntryAfter(
  transport: StreamTransport,
  children: ReactNode = null,
): Promise<QueryClient> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(held, {
    ticket: 3,
    phase: "Work",
    sequence: 9,
    ...ticketInstants,
  });
  render(
    <ScreenHarness partition={atlas} client={client} transport={transport}>
      <Spent />
      {children}
    </ScreenHarness>,
  );
  await settled();
  return client;
}

test("a connection that has not opened yet is read past by the fallback", async () => {
  const client = await heldEntryAfter(() => new Promise(() => undefined));
  expect(client.getQueryState(held)?.isInvalidated).toBe(true);
  expect(screen.getByText("spent")).toBeDefined();
});

test("a stream that has opened spends none of the fallback's budget", async () => {
  await heldEntryAfter(openedStream().ports.fetch);
  expect(screen.getByText("unspent")).toBeDefined();
});

function Failing(): ReactNode {
  useQuery({
    queryKey: projectResourceKey(atlas, "Ticket", "4"),
    queryFn: () => Promise.reject(new Error("the API answered 500")),
  });
  return null;
}

test("a fallback whose reads all fail waits longer between them, up to its ceiling", async () => {
  await heldEntryAfter(() => new Promise(() => undefined), <Failing />);
  const polled = waits.asked.filter((ms) => ms >= fallbackIntervalMs);
  expect(polled.slice(0, 4)).toEqual([
    streamGraceMs,
    fallbackIntervalMs,
    fallbackIntervalMs * 2,
    fallbackIntervalMs * 4,
  ]);
  expect(Math.max(...polled)).toBe(fallbackIntervalMsMax);
});
