import { partitionPath } from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { parseProjectStreamEvent } from "../../../../src/contract/events.ts";
import type {
  ProjectSourceState,
  ProjectStreamEvent,
} from "../../../../src/contract/events.ts";

import { openStream, streamHeaders } from "./streamConnection.ts";
import type {
  StreamAttempt,
  StreamCause,
  StreamEnd,
  StreamHandle,
  StreamLadder,
  StreamPorts,
} from "./streamConnection.ts";
import type { StreamFrame } from "./streamFrames.ts";
import type { Copy } from "./copy.ts";

export const streamPathSegment = "events";

export const projectStreamHeartbeatMs = 20_000;
export const projectStreamSilenceMs = 3 * projectStreamHeartbeatMs;

export type ProjectStreamConnection =
  "Opening" | "Open" | "Waiting" | "Stopped";

export interface ProjectStreamStatus {
  readonly connection: ProjectStreamConnection;
  readonly source: ProjectSourceState | "unknown";
  readonly cause: StreamCause | undefined;
  readonly answered: boolean;
}

export interface ProjectStreamHeld {
  lastSequence: number | undefined;
  source: ProjectSourceState | "unknown";
  answered: boolean;
}

export function projectStreamHeldInitial(): ProjectStreamHeld {
  return { lastSequence: undefined, source: "unknown", answered: false };
}

export function projectStreamCarrying(status: ProjectStreamStatus): boolean {
  return status.connection === "Open" && status.source === "live";
}

export function projectStreamHolding(status: ProjectStreamStatus): boolean {
  return status.connection === "Open" && status.answered;
}

export function projectStreamUnanswered(status: ProjectStreamStatus): boolean {
  return status.connection === "Opening" && !status.answered;
}

export type ProjectStreamNotice =
  | { readonly notice: "Quiet" }
  | { readonly notice: "Reconnecting" }
  | { readonly notice: "NotLive"; readonly detail?: Copy };

function projectStreamNotLive(
  status: ProjectStreamStatus,
): ProjectStreamNotice {
  if (status.source === "degraded")
    return { notice: "NotLive", detail: { id: "stream-delayed" } };
  if (status.cause === "Refused")
    return { notice: "NotLive", detail: { id: "stream-refused" } };
  return { notice: "NotLive" };
}

export function projectStreamNotice(
  status: ProjectStreamStatus,
  lapsed: boolean,
  exhausted: boolean,
): ProjectStreamNotice {
  if (!lapsed || projectStreamCarrying(status)) return { notice: "Quiet" };
  if (projectStreamUnanswered(status)) return { notice: "Quiet" };
  if (exhausted) return { notice: "NotLive", detail: { id: "stream-reload" } };
  const reconnecting =
    status.connection === "Opening" || status.connection === "Waiting";
  return reconnecting
    ? { notice: "Reconnecting" }
    : projectStreamNotLive(status);
}

export interface ProjectStreamHandlers {
  readonly onEvent: (event: ProjectStreamEvent) => void;
  readonly onStatus: (status: ProjectStreamStatus) => void;
  readonly onSkipped: () => void;
}

export function projectStreamUrl(partition: PartitionIdentity): string {
  return `${partitionPath(partition)}/${streamPathSegment}`;
}

export function projectStreamHeaders(
  bearer: string | undefined,
  lastSequence: number | undefined,
): Record<string, string> {
  const headers = streamHeaders(bearer);
  if (lastSequence !== undefined)
    headers["last-event-id"] = String(lastSequence);
  return headers;
}

type ProjectStreamPublish = (
  connection: ProjectStreamConnection,
  cause: StreamCause | undefined,
) => void;

function projectStreamPublisher(
  held: ProjectStreamHeld,
  handlers: ProjectStreamHandlers,
): ProjectStreamPublish {
  let published: ProjectStreamStatus | undefined;
  return (connection, cause) => {
    const status = {
      connection,
      source: held.source,
      cause,
      answered: held.answered,
    };
    if (
      published?.connection === status.connection &&
      published.source === status.source &&
      published.cause === status.cause &&
      published.answered === status.answered
    )
      return;
    published = status;
    handlers.onStatus(status);
  };
}

function projectStreamParsed(
  frame: StreamFrame,
): ProjectStreamEvent | undefined {
  try {
    return parseProjectStreamEvent({
      event: frame.event,
      id: frame.id,
      data: JSON.parse(frame.data) as unknown,
    });
  } catch {
    return undefined;
  }
}

function projectStreamFrameSequence(
  id: string | undefined,
): number | undefined {
  if (id === undefined || !/^(?:0|[1-9][0-9]*)$/u.test(id)) return undefined;
  const sequence = Number(id);
  return Number.isSafeInteger(sequence) ? sequence : undefined;
}

function projectStreamTaken(
  held: ProjectStreamHeld,
  handlers: ProjectStreamHandlers,
  publish: ProjectStreamPublish,
  frame: StreamFrame,
): void {
  const event = projectStreamParsed(frame);
  if (event === undefined) {
    held.lastSequence =
      projectStreamFrameSequence(frame.id) ?? held.lastSequence;
    handlers.onSkipped();
    return;
  }
  if (event.event === "source") held.source = event.data.state;
  else held.lastSequence = event.sequence ?? held.lastSequence;
  handlers.onEvent(event);
  publish("Open", undefined);
}

function projectStreamRefused(
  held: ProjectStreamHeld,
  status: number,
): StreamEnd | undefined {
  if (status === 401) return { stop: "Refused" };
  if (status === 503) held.source = "degraded";
  return undefined;
}

function projectStreamAttempt(
  partition: PartitionIdentity,
  held: ProjectStreamHeld,
  handlers: ProjectStreamHandlers,
  publish: ProjectStreamPublish,
): StreamAttempt {
  return {
    url: projectStreamUrl(partition),
    headers: (bearer) => projectStreamHeaders(bearer, held.lastSequence),
    refused: (status) => projectStreamRefused(held, status),
    cut: true,
    persists: true,
    silenceMs: projectStreamSilenceMs,
    opened: () => {
      held.answered = true;
      publish("Open", undefined);
    },
    frame: (frame) => {
      projectStreamTaken(held, handlers, publish, frame);
    },
  };
}

function projectStreamLadder(
  held: ProjectStreamHeld,
  publish: ProjectStreamPublish,
): StreamLadder {
  return {
    opening: () => {
      publish("Opening", undefined);
    },
    waiting: (cause) => {
      held.answered = true;
      publish("Waiting", cause);
    },
    stopped: (cause) => {
      held.answered = true;
      publish("Stopped", cause);
    },
  };
}

export function openProjectStream(
  ports: StreamPorts,
  partition: PartitionIdentity,
  handlers: ProjectStreamHandlers,
  held: ProjectStreamHeld = projectStreamHeldInitial(),
): StreamHandle {
  const publish = projectStreamPublisher(held, handlers);
  return openStream(
    ports,
    projectStreamAttempt(partition, held, handlers, publish),
    projectStreamLadder(held, publish),
  );
}
