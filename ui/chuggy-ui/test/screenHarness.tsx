import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { StrictMode, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, vi } from "vitest";

import type { PartitionIdentity } from "../../../src/contract/http.ts";
import type { SessionHolder } from "../app/core/sessionHolder.ts";
import { SessionProvider } from "../app/browser/session.tsx";
import { ShellSlots, useShellSlotHolder } from "../app/browser/shell/slots.tsx";
import { ProjectStreamProvider } from "../app/browser/stream.tsx";
import type { ConsoleStore } from "../app/browser/store.ts";
import { ConsoleStoreProvided } from "./consoleStoreProvided.tsx";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import { frame, streamServer } from "./streamDouble.ts";
import type { StreamServer } from "./streamDouble.ts";

export function screenCleanedEach(spiesRestored = false): void {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    if (spiesRestored) vi.restoreAllMocks();
  });
}

export function screenTableEachCase(): void {
  beforeEach(resizeObserverStubbed);
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });
}

export const settleFlushesMax = 8;

export function queryClientUnretried(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

export function holderDouble(): SessionHolder {
  return {
    load: () => Promise.resolve(),
    completeCallback: () => Promise.resolve({ result: "None" as const }),
    signIn: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
    bearer: () => Promise.resolve("token"),
    refresh: () => Promise.resolve(true),
    refuse: () => undefined,
    refreshDueAtMs: () => undefined,
    generation: () => 1,
    snapshot: () => ({
      phase: "SignedIn" as const,
      reason: undefined,
      configuration: undefined,
    }),
    subscribe: () => () => undefined,
  };
}

export function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/vnd.chuggy.v1+json" },
  });
}

export function operationAt(state: string): unknown {
  return {
    operation: "op-one",
    acceptedAt: "2026-08-26T10:00:00Z",
    state,
  };
}

export interface ApiDouble {
  readonly fetch: typeof fetch;
  readonly submissions: () => number;
  readonly submitted: () => unknown;
}

interface ApiDoubleInit {
  readonly method?: string;
  readonly body?: string;
}

export const ticketLandedNowhere = {
  repository: null,
  commit: null,
  actions: [],
};

export const ticketLandingsNone = { landings: [], truncated: false };

export const landingQueuesNone = { queues: [], truncated: false };

export function apiDouble(served: {
  readonly operation: unknown;
  readonly route: (url: string) => Response | Promise<Response>;
  readonly reach?: (url: string) => Response | Promise<Response>;
  readonly landings?: (url: string) => Response | Promise<Response>;
  readonly queues?: (url: string) => Response | Promise<Response>;
}): ApiDouble {
  let submissions = 0;
  let submitted: unknown;
  const respond = (
    url: string,
    init?: ApiDoubleInit,
  ): Response | Promise<Response> => {
    if (init?.method === "POST") {
      submissions += 1;
      submitted = JSON.parse(init.body ?? "null");
      return answer({ operation: "op-one", state: "Pending" }, 202);
    }
    if (url.includes("/operations/")) return answer(served.operation);
    if (url.includes("/action-reach"))
      return served.reach?.(url) ?? answer(ticketLandedNowhere);
    if (url.includes("/landings"))
      return served.landings?.(url) ?? answer(ticketLandingsNone);
    if (url.includes("/landing-queues"))
      return served.queues?.(url) ?? answer(landingQueuesNone);
    return served.route(url);
  };
  return {
    submissions: () => submissions,
    submitted: () => submitted,
    fetch: ((url: string, init?: ApiDoubleInit) =>
      Promise.resolve(respond(url, init))) as unknown as typeof fetch,
  };
}

export interface SentRequest {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

export function scriptedFetch(
  answered: (request: SentRequest) => Response | Promise<Response>,
): {
  readonly fetch: typeof fetch;
  readonly sent: readonly SentRequest[];
} {
  const sent: SentRequest[] = [];
  const fetching = ((url: string, init?: ApiDoubleInit) => {
    const request: SentRequest = {
      method: init?.method ?? "GET",
      url,
      body: init?.body === undefined ? undefined : JSON.parse(init.body),
    };
    sent.push(request);
    return Promise.resolve(answered(request));
  }) as unknown as typeof fetch;
  return { fetch: fetching, sent };
}

export function heldAnswer(): {
  readonly answered: Promise<Response>;
  readonly release: (response: Response) => void;
} {
  let release: (response: Response) => void = () => undefined;
  const answered = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { answered, release };
}

export interface DrawnStrict {
  readonly sent: readonly SentRequest[];
  readonly client: QueryClient;
  readonly redraw: () => void;
}

export async function drawnStrict(
  page: ReactNode,
  answered: (request: SentRequest) => Response | Promise<Response>,
): Promise<DrawnStrict> {
  const scripted = scriptedFetch(answered);
  vi.stubGlobal("fetch", scripted.fetch);
  const sent = scripted.sent;
  const client = queryClientUnretried();
  const holder = holderDouble();
  const drawn = (nudge: number): ReactNode => (
    <StrictMode>
      <SessionProvider holder={holder}>
        <QueryClientProvider client={client}>
          <ConsoleStoreProvided>
            <span>{nudge}</span>
            {page}
          </ConsoleStoreProvided>
        </QueryClientProvider>
      </SessionProvider>
    </StrictMode>
  );
  const view = renderCopied(drawn(0));
  await settled();
  return {
    sent,
    client,
    redraw: () => {
      view.rerender(drawn(1));
    },
  };
}

export function ticketPageAmbientRoute(url: string): Response | undefined {
  if (url.includes("/dispatch-view")) return answer({ result: "Reset" });
  if (url.includes("/native-actions")) return answer({ actions: [] });
  return undefined;
}

export function openedStream(): StreamServer {
  return streamServer([
    {
      status: 200,
      chunks: [
        frame("ready", undefined, { version: 1 }),
        frame("source", undefined, { version: 1, state: "live" }),
      ],
      hold: true,
    },
  ]);
}

export type StreamTransport = NonNullable<
  Parameters<typeof ProjectStreamProvider>[0]["transport"]
>;

function ScreenHarnessSlotSinks(): ReactNode {
  const holdTopBar = useShellSlotHolder("topBar");
  const holdDetails = useShellSlotHolder("details");
  return (
    <>
      <div ref={holdTopBar} />
      <div ref={holdDetails} />
    </>
  );
}

export function ScreenHarness(props: {
  readonly partition: PartitionIdentity;
  readonly client: QueryClient;
  readonly transport: StreamTransport;
  readonly store?: ConsoleStore;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <SessionProvider holder={holderDouble()}>
      <QueryClientProvider client={props.client}>
        <ConsoleStoreProvided store={props.store}>
          <ProjectStreamProvider
            partition={props.partition}
            transport={props.transport}
          >
            <ShellSlots>
              <ScreenHarnessSlotSinks />
              {props.children}
            </ShellSlots>
          </ProjectStreamProvider>
        </ConsoleStoreProvided>
      </QueryClientProvider>
    </SessionProvider>
  );
}

export async function turned(
  doing: () => void = () => undefined,
): Promise<void> {
  await act(async () => {
    doing();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

export async function settled(): Promise<void> {
  for (let flush = 0; flush < settleFlushesMax; flush += 1) await turned();
}

export function sectionOf(title: string): HTMLElement {
  return screen.getByRole("region", { name: new RegExp(`^${title}`) });
}

export async function press(name: string): Promise<void> {
  await turned(() => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
  await settled();
}

export interface Visit {
  readonly Visited: (props: { readonly children: ReactNode }) => ReactNode;
  readonly visited: (here: boolean) => Promise<void>;
}

export function visitHeld(): Visit {
  let here = true;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  function Visited(props: { readonly children: ReactNode }): ReactNode {
    const present = useSyncExternalStore(subscribe, () => here);
    return present ? props.children : null;
  }
  return {
    Visited,
    visited: async (next) => {
      await turned(() => {
        here = next;
        for (const listener of listeners) listener();
      });
      await settled();
    },
  };
}
