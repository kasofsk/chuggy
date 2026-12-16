import { createStreamDecoder } from "./streamFrames.ts";
import type { StreamFrame } from "./streamFrames.ts";

export const streamReopenDelayMsMin = 1_000;
export const streamReopenDelayMsMax = 30_000;
export const streamOpenFailuresMax = 6;
export const streamBusyOpensMax = 32;
export const streamStableMs = 30_000;
export const streamMediaType = "text/event-stream";

export interface StreamReader {
  read(): Promise<{
    readonly done: boolean;
    readonly value?: Uint8Array | undefined;
  }>;
  cancel(): Promise<void>;
}

export interface StreamBody {
  getReader(): StreamReader;
}

export interface StreamResponse {
  readonly status: number;
  readonly body: StreamBody | null;
  readonly retryAfter?: string | undefined;
}

export interface StreamPorts {
  readonly fetch: (
    url: string,
    init: {
      readonly headers: Record<string, string>;
      readonly signal: AbortSignal;
    },
  ) => Promise<StreamResponse>;
  readonly bearer: () => Promise<string | undefined>;
  readonly sleepMs: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly deadlineMs: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly nowMs: () => number;
}

export interface StreamHandle {
  readonly stop: () => void;
  readonly finished: Promise<void>;
}

export type StreamCause =
  "Closed" | "Silent" | "Failed" | "Answered" | "Busy" | "Refused" | "Unstable";

export interface StreamEnd {
  readonly stop?: StreamCause;
  readonly cause?: StreamCause;
  readonly heard?: boolean;
  readonly waitMs?: number;
}

export interface StreamAttempt {
  readonly url: string;
  readonly headers: (bearer: string | undefined) => Record<string, string>;
  readonly refused: (status: number) => StreamEnd | undefined;
  readonly opened: () => void;
  readonly frame: (frame: StreamFrame) => void;
  readonly cut?: boolean;
  readonly silenceMs?: number;
  readonly persists?: boolean;
}

export interface StreamLadder {
  readonly opening: () => void;
  readonly waiting: (cause: StreamCause | undefined) => void;
  readonly stopped: (cause: StreamCause) => void;
}

export function streamDelayMs(failures: number): number {
  const doubled = streamReopenDelayMsMin * 2 ** Math.max(failures - 1, 0);
  return Math.min(doubled, streamReopenDelayMsMax);
}

export function streamHeaders(
  bearer: string | undefined,
): Record<string, string> {
  const headers: Record<string, string> = { accept: streamMediaType };
  if (bearer !== undefined) headers["authorization"] = `Bearer ${bearer}`;
  return headers;
}

type StreamStep = Awaited<ReturnType<StreamReader["read"]>>;

async function streamDrainedRead(
  ports: StreamPorts,
  reader: StreamReader,
  silenceMs: number | undefined,
  signal: AbortSignal,
): Promise<StreamStep | "Silent"> {
  if (silenceMs === undefined) return reader.read();
  const quiet = new AbortController();
  const abandoned = (): void => {
    quiet.abort();
  };
  signal.addEventListener("abort", abandoned, { once: true });
  try {
    return await Promise.race([
      reader.read(),
      ports.deadlineMs(silenceMs, quiet.signal).then(() => "Silent" as const),
    ]);
  } finally {
    quiet.abort();
    signal.removeEventListener("abort", abandoned);
  }
}

async function streamDrained(
  ports: StreamPorts,
  body: StreamBody,
  attempt: StreamAttempt,
  frame: (frame: StreamFrame) => void,
  signal: AbortSignal,
): Promise<"Closed" | "Silent"> {
  const decoder = createStreamDecoder();
  const reader = body.getReader();
  try {
    for (;;) {
      const step = await streamDrainedRead(
        ports,
        reader,
        attempt.silenceMs,
        signal,
      );
      if (step === "Silent") return "Silent";
      if (step.done || signal.aborted) return "Closed";
      if (step.value === undefined) continue;
      for (const decoded of decoder.push(step.value)) frame(decoded);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function streamBusyWaitMs(response: StreamResponse): number | undefined {
  const named = response.retryAfter?.trim();
  if (response.status !== 503 || named === undefined) return undefined;
  if (!/^\d+$/u.test(named)) return undefined;
  return Math.min(Number(named) * 1_000, streamReopenDelayMsMax);
}

async function streamAttempted(
  ports: StreamPorts,
  attempt: StreamAttempt,
  signal: AbortSignal,
): Promise<StreamEnd> {
  let heard = false;
  try {
    const response = await ports.fetch(attempt.url, {
      headers: attempt.headers(await ports.bearer()),
      signal,
    });
    const refused = attempt.refused(response.status);
    if (refused !== undefined) return refused;
    const waitMs =
      attempt.cut === true ? streamBusyWaitMs(response) : undefined;
    if (waitMs !== undefined) return { cause: "Busy", waitMs };
    if (
      response.status < 200 ||
      response.status >= 300 ||
      response.body === null
    )
      return { cause: "Answered" };
    attempt.opened();
    const cause = await streamDrained(
      ports,
      response.body,
      attempt,
      (frame) => {
        attempt.frame(frame);
        heard = true;
      },
      signal,
    );
    return { cause, heard };
  } catch {
    return { cause: "Failed", heard };
  }
}

interface StreamCounts {
  readonly failures: number;
  readonly busy: number;
  readonly brief: number;
}

function streamNext(
  counts: StreamCounts,
  end: StreamEnd,
  openMs: number,
  attempt: StreamAttempt,
):
  | { readonly counts: StreamCounts; readonly delayMs: number }
  | { readonly stop: StreamCause } {
  const persists = attempt.persists === true;
  if (end.waitMs !== undefined) {
    const busy = Math.min(counts.busy + 1, streamBusyOpensMax);
    if (busy >= streamBusyOpensMax && !persists) return { stop: "Busy" };
    const delayMs = Math.max(end.waitMs, streamDelayMs(busy));
    return { counts: { ...counts, busy }, delayMs };
  }
  const stable = openMs >= streamStableMs;
  if (attempt.cut === true && end.heard === true) {
    const brief = stable ? 0 : counts.brief + 1;
    return {
      counts: { failures: 0, busy: 0, brief },
      delayMs: stable ? 0 : streamDelayMs(brief),
    };
  }
  const failures = stable
    ? 1
    : Math.min(counts.failures + 1, streamOpenFailuresMax);
  if (failures < streamOpenFailuresMax)
    return {
      counts: { ...counts, failures },
      delayMs: streamDelayMs(failures),
    };
  if (!persists) return { stop: "Unstable" };
  return { counts: { ...counts, failures }, delayMs: streamReopenDelayMsMax };
}

async function streamRun(
  ports: StreamPorts,
  attempt: StreamAttempt,
  ladder: StreamLadder,
  signal: AbortSignal,
): Promise<void> {
  let counts: StreamCounts = { failures: 0, busy: 0, brief: 0 };
  while (!signal.aborted) {
    ladder.opening();
    const openedAtMs = ports.nowMs();
    const end = await streamAttempted(ports, attempt, signal);
    if (signal.aborted) return;
    const next =
      end.stop === undefined
        ? streamNext(counts, end, ports.nowMs() - openedAtMs, attempt)
        : { stop: end.stop };
    if ("stop" in next) {
      ladder.stopped(next.stop);
      return;
    }
    counts = next.counts;
    ladder.waiting(end.cause);
    try {
      await ports.sleepMs(next.delayMs, signal);
    } catch {
      return;
    }
  }
}

export function openStream(
  ports: StreamPorts,
  attempt: StreamAttempt,
  ladder: StreamLadder,
): StreamHandle {
  const controller = new AbortController();
  const finished = streamRun(ports, attempt, ladder, controller.signal);
  return {
    stop: () => {
      controller.abort(new Error("the stream was closed by its caller"));
    },
    finished,
  };
}
