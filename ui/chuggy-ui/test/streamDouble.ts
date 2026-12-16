import type {
  StreamBody,
  StreamPorts,
  StreamResponse,
} from "../app/core/streamConnection.ts";

export interface StreamOpening {
  readonly status: number;
  readonly chunks?: readonly string[];
  readonly hold?: boolean;
  readonly cut?: boolean;
  readonly lastsMs?: number;
  readonly retryAfter?: string;
  readonly silent?: boolean;
}

export interface StreamServer {
  readonly ports: StreamPorts;
  readonly headersSeen: Record<string, string>[];
  readonly liveSeen: {
    readonly url: string;
    readonly headers: Record<string, string>;
  }[];
  readonly delaysMs: number[];
  readonly silencesMs: number[];
  readonly aborts: number[];
  readonly holding: Promise<void>;
  readonly push: (chunk: string) => void;
  readonly pushLive: (chunk: string) => void;
  readonly closeLive: () => void;
  readonly cutLive: () => void;
  readonly close: () => void;
  readonly cut: () => void;
}

type StreamChunkRead =
  | { readonly done: false; readonly value: Uint8Array }
  | { readonly done: true };

type StreamChunkWaiter = (read: StreamChunkRead | Error) => void;

function streamCut(): Error {
  return new TypeError("network error");
}

const encoder = new TextEncoder();

const liveRoutePattern = /\/threads\/[^/]+\/live$/u;

interface StreamBodyRoute {
  readonly queued: string[];
  readonly opening: StreamOpening;
  readonly signal: AbortSignal;
  readonly aborts: number[];
  readonly held: () => void;
  readonly drained: () => void;
  readonly waiting: (waiter: StreamChunkWaiter | undefined) => void;
  readonly silenced: () => void;
}

function bodyOf(route: StreamBodyRoute): StreamBody {
  const { queued, opening, signal, aborts, waiting } = route;
  return {
    getReader: () => ({
      read: async () => {
        const chunk = queued.shift();
        if (chunk !== undefined)
          return { done: false, value: encoder.encode(chunk) };
        route.drained();
        if (opening.silent === true)
          return new Promise<StreamChunkRead>((resolve) => {
            route.silenced();
            signal.addEventListener("abort", () => {
              resolve({ done: true });
            });
          });
        if (opening.cut === true) throw streamCut();
        if (opening.hold !== true) return { done: true };
        if (signal.aborted) {
          aborts.push(1);
          return { done: true };
        }
        return new Promise<StreamChunkRead>((resolve, reject) => {
          const abandoned = (): void => {
            aborts.push(1);
            waiting(undefined);
            resolve({ done: true });
          };
          waiting((read) => {
            waiting(undefined);
            signal.removeEventListener("abort", abandoned);
            if (read instanceof Error) reject(read);
            else resolve(read);
          });
          signal.addEventListener("abort", abandoned, { once: true });
          route.held();
        });
      },
      cancel: () => Promise.resolve(),
    }),
  };
}

interface StreamRoute {
  readonly answered: (signal: AbortSignal) => StreamResponse;
  readonly push: (chunk: string) => void;
  readonly close: () => void;
  readonly cut: () => void;
}

export type StreamOpenings =
  readonly StreamOpening[] | ((opened: number) => StreamOpening);

function routeOf(
  openings: StreamOpenings,
  exhaustedStatus: number,
  aborts: number[],
  held: () => void,
  lasted: (ms: number) => void,
  silenced: () => void,
): StreamRoute {
  let opened = 0;
  let pending: StreamChunkWaiter | undefined;
  let queued: string[] = [];
  return {
    answered: (signal) => {
      const opening =
        typeof openings === "function"
          ? openings(opened)
          : (openings[opened] ?? { status: exhaustedStatus });
      opened += 1;
      queued = [...(opening.chunks ?? [])];
      let drained = false;
      const body = bodyOf({
        queued,
        opening,
        signal,
        aborts,
        held,
        drained: () => {
          if (!drained) lasted(opening.lastsMs ?? 0);
          drained = true;
        },
        waiting: (waiter) => {
          pending = waiter;
        },
        silenced,
      });
      return {
        status: opening.status,
        body: opening.status >= 200 && opening.status < 300 ? body : null,
        retryAfter: opening.retryAfter,
      };
    },
    push: (chunk) => {
      const waiter = pending;
      if (waiter === undefined) {
        queued.push(chunk);
        return;
      }
      waiter({ done: false, value: encoder.encode(chunk) });
    },
    close: () => {
      pending?.({ done: true });
    },
    cut: () => {
      pending?.(streamCut());
    },
  };
}

function streamDeadlineUnpassed(signal: AbortSignal): Promise<void> {
  return new Promise<void>((_resolve, reject) => {
    const abandoned = (): void => {
      reject(new Error("abandoned"));
    };
    if (signal.aborted) abandoned();
    else signal.addEventListener("abort", abandoned, { once: true });
  });
}

interface StreamClock {
  readonly delaysMs: number[];
  readonly silencesMs: number[];
  readonly lasted: (ms: number) => void;
  readonly silenced: () => void;
  readonly ports: Pick<StreamPorts, "sleepMs" | "deadlineMs" | "nowMs">;
}

function streamClock(): StreamClock {
  const delaysMs: number[] = [];
  const silencesMs: number[] = [];
  let clockMs = 0;
  let silent = false;
  return {
    delaysMs,
    silencesMs,
    lasted: (ms) => {
      clockMs += ms;
    },
    silenced: () => {
      silent = true;
    },
    ports: {
      deadlineMs: (ms, signal) => {
        if (!silent) return streamDeadlineUnpassed(signal);
        silent = false;
        silencesMs.push(ms);
        clockMs += ms;
        return Promise.resolve();
      },
      sleepMs: (ms, signal) => {
        delaysMs.push(ms);
        clockMs += ms;
        return signal.aborted
          ? Promise.reject(new Error("abandoned"))
          : Promise.resolve();
      },
      nowMs: () => clockMs,
    },
  };
}

export function streamServer(
  openings: StreamOpenings,
  bearer = "token",
  liveOpenings: readonly StreamOpening[] = [],
): StreamServer {
  const headersSeen: Record<string, string>[] = [];
  const liveSeen: StreamServer["liveSeen"] = [];
  const aborts: number[] = [];
  let held = (): void => undefined;
  const holding = new Promise<void>((resolve) => {
    held = resolve;
  });
  const clock = streamClock();
  const project = routeOf(
    openings,
    401,
    aborts,
    () => {
      held();
    },
    clock.lasted,
    clock.silenced,
  );
  const live = routeOf(
    liveOpenings,
    404,
    aborts,
    () => undefined,
    clock.lasted,
    clock.silenced,
  );
  const ports: StreamPorts = {
    fetch: (url, init) => {
      if (liveRoutePattern.test(url)) {
        liveSeen.push({ url, headers: init.headers });
        return Promise.resolve(live.answered(init.signal));
      }
      headersSeen.push(init.headers);
      return Promise.resolve(project.answered(init.signal));
    },
    bearer: () => Promise.resolve(bearer),
    ...clock.ports,
  };
  return {
    ports,
    headersSeen,
    liveSeen,
    delaysMs: clock.delaysMs,
    silencesMs: clock.silencesMs,
    aborts,
    holding,
    push: project.push,
    pushLive: live.push,
    closeLive: live.close,
    cutLive: live.cut,
    close: project.close,
    cut: project.cut,
  };
}

export function frame(
  event: string,
  id: string | undefined,
  data: unknown,
): string {
  const lines = [`event: ${event}`];
  if (id !== undefined) lines.push(`id: ${id}`);
  lines.push(`data: ${JSON.stringify(data)}`);
  return `${lines.join("\n")}\n\n`;
}
