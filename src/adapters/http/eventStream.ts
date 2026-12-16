import type { FastifyReply } from "fastify";

import { assertNever } from "../../domain/assertNever.ts";
import { asTicketId, type TicketId } from "../../domain/ids.ts";
import type { ProjectStreamEvent } from "../../contract/events.ts";
import type { ThreadLiveStreamEvent } from "../../contract/threadLive.ts";
import { asConfigurationRevisionId } from "../../interpreter/authoring.ts";
import type { NativeWeb, Principal } from "../../interpreter/nativeWeb.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import type {
  EventStreamSink,
  ProjectResourceReader,
  ProjectStreamSink,
} from "../../interpreter/projectStream.ts";
import type { ThreadLiveSink } from "../../interpreter/threadLive.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import { asExecutionId } from "../../interpreter/schedulerIdentity.ts";
import {
  configurationResponse,
  draftResponse,
  executionSummaryResponse,
  operationResponse,
  projectEntryResponse,
  ticketNativeActionsResponse,
  ticketResponse,
  type NativeHttpResponse,
} from "./outcomes.ts";

export const projectStreamMediaType = "text/event-stream";

export type StreamedNativeWeb = Pick<
  NativeWeb,
  | "configuration"
  | "draft"
  | "executionSummary"
  | "operation"
  | "project"
  | "ticket"
  | "ticketNativeActions"
>;

const projectEntryLimit = 1;

function ticketOf(resource: string): TicketId {
  if (!/^[1-9][0-9]*$/u.test(resource))
    throw new RangeError("a change row names an unreadable ticket");
  return asTicketId(Number(resource));
}

function representationOf(
  found: NativeHttpResponse,
): Readonly<Record<string, unknown>> | null {
  return found.status === 200
    ? (found.body as Readonly<Record<string, unknown>>)
    : null;
}

async function ticketKeyedRead(
  web: StreamedNativeWeb,
  kind: "Ticket" | "Draft" | "NativeAction",
  principal: Principal,
  partition: Partition,
  ticket: TicketId,
): Promise<NativeHttpResponse> {
  switch (kind) {
    case "Ticket":
      return ticketResponse(await web.ticket(principal, partition, ticket));
    case "Draft":
      return draftResponse(await web.draft(principal, partition, ticket));
    case "NativeAction":
      return ticketNativeActionsResponse(
        await web.ticketNativeActions(principal, partition, ticket),
      );
  }
}

export function projectResourceReader(
  web: StreamedNativeWeb,
): ProjectResourceReader {
  return {
    read: async (principal, partition, kind, resource) => {
      switch (kind) {
        case "Ticket":
        case "Draft":
        case "NativeAction":
          return representationOf(
            await ticketKeyedRead(
              web,
              kind,
              principal,
              partition,
              ticketOf(resource),
            ),
          );
        case "Operation":
          return representationOf(
            operationResponse(
              await web.operation(
                principal,
                partition,
                asOperationId(resource),
              ),
            ),
          );
        case "Execution":
          return representationOf(
            executionSummaryResponse(
              await web.executionSummary(
                principal,
                partition,
                asExecutionId(resource),
              ),
            ),
          );
        case "Configuration":
          return representationOf(
            configurationResponse(
              await web.configuration(
                principal,
                partition,
                asConfigurationRevisionId(resource),
              ),
            ),
          );
        case "Project":
          return representationOf(
            projectEntryResponse(
              await web.project(principal, partition, {
                limit: projectEntryLimit,
              }),
            ),
          );
        case "Session":
          return null;
        default:
          return assertNever(kind);
      }
    },
  };
}

function frameOf(event: ProjectStreamEvent): string {
  const sequence = event.event === "source" ? undefined : event.sequence;
  const identity = sequence === undefined ? "" : `id: ${String(sequence)}\n`;
  return `event: ${event.event}\n${identity}data: ${JSON.stringify(event.data)}\n\n`;
}

export const projectStreamHeaders: Readonly<Record<string, string>> = {
  "content-type": projectStreamMediaType,
  "cache-control": "no-store",
  connection: "keep-alive",
  "x-accel-buffering": "no",
};

function cut(raw: FastifyReply["raw"]): void {
  const socket = raw.socket;
  try {
    if (socket?.writableEnded === true) socket.destroy();
    else socket?.resetAndDestroy();
  } catch {
    socket?.destroy();
  }
  raw.destroy();
}

interface EventStreamSocket<Event> extends EventStreamSink<Event> {
  sentBytes(): number;
  cut(): void;
}

function cutWhenPeerEnds(raw: FastifyReply["raw"], cutting: () => void): void {
  const socket = raw.socket;
  socket?.prependOnceListener("end", cutting);
  raw.once("close", () => socket?.removeListener("end", cutting));
}

function eventStreamSocket<Event>(
  reply: FastifyReply,
  frameOf: (event: Event) => string,
): EventStreamSocket<Event> {
  const raw = reply.raw;
  let answered = false;
  let ended = false;
  let sentBytes = 0;
  cutWhenPeerEnds(raw, () => {
    ended = true;
    cut(raw);
  });
  const write = (text: string): boolean => {
    if (ended || raw.writableEnded) return true;
    if (!answered) {
      answered = true;
      raw.writeHead(200, projectStreamHeaders);
    }
    sentBytes += Buffer.byteLength(text);
    return raw.write(text);
  };
  return {
    send: (event) => write(frameOf(event)),
    beat: () => write(":\n\n"),
    whenDrained: (drained) => {
      raw.once("drain", drained);
    },
    sentBytes: () => sentBytes,
    end: () => {
      if (ended) return;
      ended = true;
      raw.end();
      if (raw.writableLength > 0) cut(raw);
    },
    cut: () => {
      ended = true;
      cut(raw);
    },
  };
}

export function projectStreamSocket(reply: FastifyReply): ProjectStreamSink {
  return eventStreamSocket(reply, frameOf);
}

export function threadLiveFramed(event: ThreadLiveStreamEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

export function threadLiveSocket(reply: FastifyReply): ThreadLiveSink {
  return {
    ...eventStreamSocket(reply, (frame: string) => frame),
    pendingBytes: () => reply.raw.writableLength,
  };
}
