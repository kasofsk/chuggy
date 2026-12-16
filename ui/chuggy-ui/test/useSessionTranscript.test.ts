import { act, render, renderHook } from "@testing-library/react";
import { createElement, StrictMode } from "react";
import { expect, test, vi } from "vitest";

import { sessionStorePageBatchesMax } from "../../../src/contract/http.ts";
import type { ApiPorts } from "../app/core/apiRequest.ts";
import { sessionTranscriptReadsInFlightMax } from "../app/core/sessionTranscript.ts";
import {
  useSessionTranscript,
  type SessionTranscriptRead,
  type SessionTranscriptWalk,
} from "../app/browser/thread/useSessionTranscript.ts";
import { threadHomeOf } from "../app/core/threadHome.ts";
import { projectPartition } from "./projectFixture.ts";
import {
  transcriptStream,
  sessionTranscriptPage,
} from "./sessionTranscriptFixture.ts";

const portsHeld = vi.hoisted(() => ({
  current: undefined as unknown as ApiPorts,
}));

vi.mock("../app/browser/api.ts", () => ({
  useApiPorts: () => portsHeld.current,
}));

function afterAsked(url: string): number {
  return Number(new URL(url, "https://console").searchParams.get("after"));
}

function settledPorts(batches: number): ApiPorts {
  return {
    fetch: (url) =>
      Promise.resolve({
        status: 200,
        headers: { get: () => null },
        text: () =>
          Promise.resolve(
            JSON.stringify(sessionTranscriptPage(afterAsked(url), batches)),
          ),
      } as unknown as Response),
    bearer: () => Promise.resolve("token"),
    sleepMs: () => Promise.resolve(),
  };
}

interface FetchCall {
  readonly url: string;
  readonly respond: (body: unknown, status?: number) => void;
}

function heldPorts(): {
  readonly ports: ApiPorts;
  readonly calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  return {
    calls,
    ports: {
      fetch: (url) =>
        new Promise<Response>((resolve) => {
          calls.push({
            url,
            respond: (body, status = 200) => {
              resolve({
                status,
                headers: { get: () => null },
                text: () => Promise.resolve(JSON.stringify(body)),
              } as unknown as Response);
            },
          });
        }),
      bearer: () => Promise.resolve("token"),
      sleepMs: () => Promise.resolve(),
    },
  };
}

function askedAt(
  calls: readonly FetchCall[],
  after: number,
): FetchCall | undefined {
  return [...calls].reverse().find((call) => afterAsked(call.url) === after);
}

function pageAt(
  uuid: string,
  said: { readonly cut?: number; readonly nextAfter?: number },
): unknown {
  return {
    stream: transcriptStream,
    entries: [{ uuid, type: "assistant", message: { content: [] } }],
    held: [uuid],
    cut: said.cut ?? 1,
    elided: 0,
    truncated: false,
    ...(said.nextAfter === undefined ? {} : { nextAfter: said.nextAfter }),
  };
}

const flushesPerAnswer = 6;

async function answering(
  call: FetchCall | undefined,
  body: unknown,
  status = 200,
): Promise<void> {
  await act(async () => {
    call?.respond(body, status);
    for (let flush = 0; flush < flushesPerAnswer; flush += 1)
      await Promise.resolve();
  });
}

function readAt(highWaterBatch: number): SessionTranscriptRead {
  return {
    of: { thread: "thread-atlas", home: threadHomeOf(projectPartition) },
    stream: transcriptStream,
    highWaterBatch,
  };
}

async function flushed(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

test("a walk that threw is a settled walk", async () => {
  portsHeld.current = {
    fetch: () =>
      Promise.resolve({
        status: 503,
        headers: { get: () => null },
        text: () => Promise.resolve("{}"),
      } as unknown as Response),
    bearer: () => Promise.resolve("token"),
    sleepMs: () => Promise.reject(new Error("the reader left")),
  };
  const { result } = renderHook(() => useSessionTranscript(readAt(1)));
  await act(async () => {
    for (let flush = 0; flush < flushesPerAnswer; flush += 1)
      await Promise.resolve();
  });
  expect(
    result.current.reading,
    "a walk that threw left the conversation reading",
  ).toBe(false);
});

test("a walk under a StrictMode root settles", async () => {
  portsHeld.current = settledPorts(2);
  let walked: SessionTranscriptWalk | undefined = undefined;
  const Walking = (): null => {
    walked = useSessionTranscript(readAt(2));
    return null;
  };
  const view = render(createElement(StrictMode, null, createElement(Walking)));
  await act(async () => {
    for (let flush = 0; flush < flushesPerAnswer; flush += 1)
      await Promise.resolve();
  });
  const settled = walked as SessionTranscriptWalk | undefined;
  expect(settled?.reading, "a StrictMode remount left the walk reading").toBe(
    false,
  );
  expect(
    settled?.held.entries.map((entry) => entry.uuid),
    "the second walk folded the page the first had, and stalled on it",
  ).toEqual(["uuid-p", "uuid-q", "uuid-a", "uuid-b", "uuid-c"]);
  expect(
    settled?.held.unreached,
    "a StrictMode remount left the store drawn as unreached",
  ).toBe(false);
  view.unmount();
});

test("a walk pages to the end of the store", async () => {
  portsHeld.current = settledPorts(2);
  const { result } = renderHook(() => useSessionTranscript(readAt(2)));
  await flushed();
  expect(result.current.held.entries.map((entry) => entry.uuid)).toEqual([
    "uuid-p",
    "uuid-q",
    "uuid-a",
    "uuid-b",
    "uuid-c",
  ]);
});

test("a rise of highWaterBatch mid-page keeps the page the walk already fetched", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result, rerender } = renderHook(
    (read: SessionTranscriptRead) => useSessionTranscript(read),
    { initialProps: readAt(1) },
  );
  await flushed();
  expect(held.calls.length).toBe(1);
  rerender(readAt(2));
  await flushed();
  expect(held.calls.length).toBe(2);
  await answering(held.calls[0], sessionTranscriptPage(0, 2));
  await answering(
    held.calls[1],
    { error: { code: "InternalError", message: "no" } },
    500,
  );
  expect(
    result.current.held.entries.map((entry) => entry.uuid),
    "a page the superseded walk had already fetched was dropped",
  ).toEqual(["uuid-p", "uuid-q"]);
  expect(
    held.calls.length,
    "the superseded walk asked for a further page after being told to stop",
  ).toBe(2);
});

test("a page both walks were answered for is folded once and the walk goes on", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result, rerender } = renderHook(
    (read: SessionTranscriptRead) => useSessionTranscript(read),
    { initialProps: readAt(1) },
  );
  await flushed();
  rerender(readAt(4));
  await flushed();
  const both = held.calls.filter((call) => afterAsked(call.url) === 0);
  expect(both.length, "the rise of the mark left one walk asking").toBe(2);
  const first = pageAt("uuid-first", { nextAfter: 1 });
  await answering(both[0], first);
  await answering(both[1], first);
  await answering(
    askedAt(held.calls, 1),
    pageAt("uuid-second", { nextAfter: 2 }),
  );
  await answering(
    askedAt(held.calls, 2),
    pageAt("uuid-third", { nextAfter: 3 }),
  );
  await answering(
    askedAt(held.calls, 3),
    pageAt("uuid-fourth", { nextAfter: 4 }),
  );
  expect(
    result.current.held.entries.map((entry) => entry.uuid),
    "the walk stopped at the page the superseded walk had already folded",
  ).toStrictEqual(["uuid-first", "uuid-second", "uuid-third", "uuid-fourth"]);
  expect(
    result.current.held.unreached,
    "a walk that reached the mark drew the store as unread",
  ).toBe(false);
});

const walkedStoreBatches = 202;

test("a store of many pages draws nothing until the walk has read it whole", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const second = sessionStorePageBatchesMax;
  const third = sessionStorePageBatchesMax * 2;
  const { result } = renderHook(() =>
    useSessionTranscript(readAt(sessionStorePageBatchesMax * 3)),
  );
  await flushed();
  await answering(
    askedAt(held.calls, 0),
    pageAt("uuid-first", { nextAfter: second }),
  );
  expect(
    result.current.reading,
    "a walk with pages still to read said it had finished",
  ).toBe(true);
  expect(
    result.current.held.entries,
    "a page landing mid-walk was drawn as the conversation",
  ).toStrictEqual([]);
  await answering(
    askedAt(held.calls, second),
    pageAt("uuid-second", { nextAfter: third }),
  );
  expect(result.current.held.entries).toStrictEqual([]);
  await answering(askedAt(held.calls, third), pageAt("uuid-last", {}));
  expect(result.current.reading).toBe(false);
  expect(
    result.current.held.entries.map((entry) => entry.uuid),
    "the walk settled on less than it had read",
  ).toStrictEqual(["uuid-first", "uuid-second", "uuid-last"]);
});

test("a mark that rises after the first settle draws each page as it lands", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result, rerender } = renderHook(
    (read: SessionTranscriptRead) => useSessionTranscript(read),
    { initialProps: readAt(1) },
  );
  await flushed();
  await answering(askedAt(held.calls, 0), pageAt("uuid-first", {}));
  expect(result.current.reading).toBe(false);
  rerender(readAt(walkedStoreBatches));
  await flushed();
  await answering(
    askedAt(held.calls, 1),
    pageAt("uuid-next", { nextAfter: 2 }),
  );
  expect(
    result.current.held.entries.map((entry) => entry.uuid),
    "a page after the first settle waited for the walk to reach the mark",
  ).toStrictEqual(["uuid-first", "uuid-next"]);
  expect(result.current.reading).toBe(false);
});

test("a walk asks the cursors below the mark at once", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  renderHook(() => useSessionTranscript(readAt(walkedStoreBatches)));
  await flushed();
  expect(held.calls.length).toBe(sessionTranscriptReadsInFlightMax);
  expect(held.calls.map((call) => afterAsked(call.url))).toStrictEqual(
    held.calls.map((_call, at) => at * sessionStorePageBatchesMax),
  );
});

test("a page read ahead at a cursor the walk does not ask is not folded", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result } = renderHook(() =>
    useSessionTranscript(readAt(walkedStoreBatches)),
  );
  await flushed();
  await answering(
    askedAt(held.calls, sessionStorePageBatchesMax),
    pageAt("uuid-ahead", { nextAfter: sessionStorePageBatchesMax * 2 }),
  );
  await answering(
    askedAt(held.calls, 0),
    pageAt("uuid-here", { nextAfter: 1 }),
  );
  await answering(
    askedAt(held.calls, 1),
    pageAt("uuid-next", { nextAfter: 1 }),
  );
  expect(
    result.current.held.entries.map((entry) => entry.uuid),
    "a page at a cursor the walk never asked for was folded into the pane",
  ).toStrictEqual(["uuid-here", "uuid-next"]);
});

test("a reset drops what the walk had read ahead of it", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result } = renderHook(() =>
    useSessionTranscript(readAt(walkedStoreBatches)),
  );
  await flushed();
  const beyond = sessionStorePageBatchesMax * 2;
  const ahead = askedAt(held.calls, beyond);
  await answering(
    askedAt(held.calls, 0),
    pageAt("uuid-first", { nextAfter: sessionStorePageBatchesMax }),
  );
  await answering(
    askedAt(held.calls, sessionStorePageBatchesMax),
    pageAt("uuid-moved", { cut: 9, nextAfter: beyond }),
  );
  await answering(
    ahead,
    pageAt("uuid-stale", { cut: 9, nextAfter: sessionStorePageBatchesMax * 3 }),
  );
  await answering(
    askedAt(held.calls, 0),
    pageAt("uuid-again", { cut: 9, nextAfter: sessionStorePageBatchesMax }),
  );
  await answering(
    askedAt(held.calls, sessionStorePageBatchesMax),
    pageAt("uuid-more", { cut: 9, nextAfter: beyond }),
  );
  await answering(
    askedAt(held.calls, beyond),
    pageAt("uuid-fresh", { cut: 9, nextAfter: beyond }),
  );
  expect(
    held.calls.filter((call) => afterAsked(call.url) === beyond).length,
    "the re-walk took an answer read under the cut the pane had abandoned",
  ).toBe(2);
  expect(
    result.current.held.entries.map((entry) => entry.uuid),
    "a page read under the cut the pane abandoned was folded into the re-walk",
  ).toStrictEqual(["uuid-again", "uuid-more", "uuid-fresh"]);
});

test("a read that failed ahead of the walk is the walk's failure at that cursor", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result } = renderHook(() =>
    useSessionTranscript(readAt(walkedStoreBatches)),
  );
  await flushed();
  await answering(
    askedAt(held.calls, sessionStorePageBatchesMax),
    { error: { code: "InternalError", message: "no" } },
    500,
  );
  expect(
    result.current.held.failure,
    "a cursor the walk had not reached failed the walk",
  ).toBeUndefined();
  await answering(
    askedAt(held.calls, 0),
    pageAt("uuid-here", { nextAfter: sessionStorePageBatchesMax }),
  );
  expect(result.current.held.failure).toBeDefined();
  expect(
    held.calls.filter(
      (call) => afterAsked(call.url) === sessionStorePageBatchesMax,
    ).length,
    "the walk read again at a cursor whose answer it already had",
  ).toBe(1);
});

test("an unmount mid-page writes no further state and asks nothing more", async () => {
  const held = heldPorts();
  portsHeld.current = held.ports;
  const { result, unmount } = renderHook(() => useSessionTranscript(readAt(1)));
  await flushed();
  expect(held.calls.length).toBe(1);
  const before = result.current;
  unmount();
  await act(async () => {
    held.calls[0]?.respond(sessionTranscriptPage(0, 2));
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(
    result.current,
    "a read that answered after unmount changed what the hook had returned",
  ).toBe(before);
  expect(held.calls.length, "an unmounted walk asked for a further page").toBe(
    1,
  );
});
