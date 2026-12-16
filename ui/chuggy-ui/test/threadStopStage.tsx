import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { expect, vi } from "vitest";

import type {
  ThreadResponse,
  ThreadTranscriptResponse,
  ThreadTurnResponse,
} from "../../../src/contract/responses.ts";
import { ChatPane } from "../app/browser/shell/ChatPane.tsx";
import { moving } from "./conversationMoving.ts";
import {
  interruptionNote,
  interruptionSentence,
} from "./interruptionFixture.ts";
import { Routed } from "./routed.tsx";
import { answer, ScreenHarness, settled } from "./screenHarness.tsx";
import { sessionPlacementBody } from "./sessionPlacementFixture.ts";
import { frame, streamServer } from "./streamDouble.ts";
import type { StreamOpening, StreamServer } from "./streamDouble.ts";
import { threadConversationMounted } from "./threadConversationMount.tsx";
import type { ThreadConversationMounted } from "./threadConversationMount.tsx";
import { threadPartition, threadStorePage } from "./threadFixture.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";

export type StageEntry = ThreadTranscriptResponse["entries"][number];

export function stageLine(
  uuid: string,
  type: "user" | "assistant",
  message: unknown,
): StageEntry {
  return { uuid, type, timestamp: "2026-09-02T10:00:00Z", message };
}

export function stageAsked(uuid: string, text: string): StageEntry {
  return stageLine(uuid, "user", { role: "user", content: text });
}

export function stageBlock(
  uuid: string,
  id: string,
  block: unknown,
): StageEntry {
  return stageLine(uuid, "assistant", { id, content: [block] });
}

export function stageWrote(uuid: string, id: string, text: string): StageEntry {
  return stageBlock(uuid, id, { type: "text", text });
}

export function stageInterrupted(
  uuid: string,
  sentence: string = interruptionSentence,
): StageEntry {
  return stageLine(uuid, "user", interruptionNote(sentence));
}

export function stageTurn(
  ordinal: number,
  turn: string,
  input: string,
  ended:
    | "Queued"
    | "Claimed"
    | "Stopped"
    | "Waited"
    | { readonly answer: string }
    | { readonly failure: NonNullable<ThreadTurnResponse["failure"]> },
): ThreadTurnResponse {
  const listed = { turn, ordinal, inputKind: "UserMessage", input, tools: [] };
  if (ended === "Queued" || ended === "Claimed")
    return { ...listed, inputKind: "UserMessage", state: ended };
  if (ended === "Stopped" || ended === "Waited")
    return {
      ...listed,
      inputKind: "UserMessage",
      state: "Abandoned",
      failure: ended === "Stopped" ? "TurnStopped" : "TurnStoppedQueued",
    };
  if ("failure" in ended)
    return {
      ...listed,
      inputKind: "UserMessage",
      state: "Failed",
      failure: ended.failure,
    };
  return {
    ...listed,
    inputKind: "UserMessage",
    state: "Answered",
    result: ended.answer,
  };
}

export const stageFirstTurn = stageTurn(1, "turn-1", "is 40 open", {
  answer: "40 is open.",
});
export const stageFirstStored: readonly StageEntry[] = [
  stageAsked("u-a", "is 40 open"),
  stageWrote("u-b", "msg_before", "40 is open."),
];
export const stageFirstDrawn = ["> is 40 open", "40 is open. (Answered)"];

export interface StagePost {
  readonly session: string;
  readonly turn: string;
  readonly message: string | undefined;
  readonly body: unknown;
  readonly answered: (response: Response) => void;
}

export interface StageDoors {
  readonly batches: (readonly StageEntry[])[];
  readonly sends: StagePost[];
  readonly stops: StagePost[];
}

const stagePosted = /\/threads\/([^/]+)\/(?:messages|turns\/([^/]+)\/stop)$/u;

function stageRead(url: URL, doors: StageDoors): Response | undefined {
  if (url.pathname.endsWith("/hosted-runs")) return answer({ granted: true });
  if (url.pathname.endsWith("/session-placement"))
    return answer(sessionPlacementBody({ thread: "InCluster" }));
  if (!url.pathname.endsWith("/transcript")) return undefined;
  const after = Number(url.searchParams.get("after"));
  return answer(threadStorePage(doors.batches, after));
}

export function stageDoor(
  doors: StageDoors,
  reads: (
    url: URL,
    method: string,
  ) => Response | Promise<Response> | undefined = () => undefined,
): (address: string, init?: RequestInit) => Promise<Response> {
  return (address, init) => {
    const url = new URL(address, "http://console");
    const method = init?.method ?? "GET";
    const posted = method === "POST" ? stagePosted.exec(url.pathname) : null;
    if (posted === null)
      return Promise.resolve(
        reads(url, method) ??
          stageRead(url, doors) ??
          answer({ error: { code: "NotFound" } }, 404),
      );
    const body = JSON.parse(
      typeof init?.body === "string" ? init.body : "{}",
    ) as { readonly turn?: string; readonly message?: string };
    const [, session = "", stopped] = posted;
    return new Promise<Response>((answered) => {
      (stopped === undefined ? doors.sends : doors.stops).push({
        session,
        turn: stopped ?? body.turn ?? "",
        message: body.message,
        body,
        answered,
      });
    });
  };
}

export const stageProjectOpening: StreamOpening = {
  status: 200,
  chunks: [frame("ready", undefined, { version: 1 })],
  hold: true,
};

export function stageLiveOpening(
  held: Record<string, unknown> = { blocks: [] },
): StreamOpening {
  return {
    status: 200,
    chunks: [frame("snapshot", undefined, { version: 1, held })],
    hold: true,
  };
}

export interface Stage extends StageDoors, ThreadConversationMounted {
  readonly server: StreamServer;
}

export function stageMounted(
  thread: ThreadResponse,
  store: readonly (readonly StageEntry[])[],
  liveOpenings: readonly StreamOpening[] = [stageLiveOpening()],
): Stage {
  const doors: StageDoors = { batches: [...store], sends: [], stops: [] };
  vi.stubGlobal("fetch", stageDoor(doors));
  const server = streamServer([stageProjectOpening], "token", liveOpenings);
  return { ...doors, server, ...threadConversationMounted(thread, server) };
}

export async function stagePaneMounted(): Promise<{
  readonly server: StreamServer;
  readonly container: HTMLElement;
}> {
  const server = streamServer([stageProjectOpening], "token", [
    stageLiveOpening(),
  ]);
  viewportAtEm(viewportDeskEm);
  const view = renderCopied(
    <ScreenHarness
      partition={threadPartition}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={server.ports.fetch}
    >
      <Routed>
        <ChatPane
          partition={threadPartition}
          chat={{ placement: "Right", presentation: "Docked" }}
        />
      </Routed>
    </ScreenHarness>,
  );
  await settled();
  return { server, container: view.container };
}

export function stageHeard(stage: Stage, turn: string, event: unknown): void {
  stage.server.pushLive(frame("live", undefined, { version: 1, turn, event }));
}

export function stageHeardBlock(
  stage: Stage,
  turn: string,
  block: {
    readonly message: string;
    readonly index: number;
    readonly kind: string;
    readonly name?: string;
    readonly text?: string;
  },
): void {
  const { text, ...began } = block;
  stageHeard(stage, turn, { live: "Block", ...began });
  if (text === undefined) return;
  const { message, index } = block;
  stageHeard(stage, turn, { live: "Text", message, index, offset: 0, text });
}

export function stageBox(): HTMLTextAreaElement {
  return screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
}

export function stageButton(): string {
  const found = ["Stop", "Send"].filter(
    (name) => screen.queryByRole("button", { name }) !== null,
  );
  return found.join("+");
}

export async function stageSent(text: string): Promise<void> {
  fireEvent.change(stageBox(), { target: { value: text } });
  await waitFor(() => {
    expect(stageBox().value).toBe(text);
  });
  await act(async () => {
    fireEvent.keyDown(stageBox(), { key: "Enter" });
    await Promise.resolve();
  });
}

export async function stageStopped(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await Promise.resolve();
  });
}

export async function stageAnswered(
  post: StagePost | undefined,
  body: unknown,
  status = 200,
): Promise<void> {
  if (post === undefined) throw new Error("no such post was made");
  await act(async () => {
    post.answered(answer(body, status));
    await Promise.resolve();
  });
  await settled();
}

function stageAnswerDrawn(answered: Element): string {
  const parts = Array.from(
    answered.querySelectorAll(".run-report-bare, .conversation-work-line"),
    (part) =>
      part.classList.contains("conversation-work-line")
        ? `[${part.textContent}]`
        : part.textContent,
  );
  const word = answered.querySelector(
    ".conversation-meta p [data-word]:not(.visually-hidden)",
  )?.textContent;
  return [...parts, ...(word ? [`(${word})`] : [])].join(" ");
}

export function stageColumn(container: HTMLElement): readonly string[] {
  return Array.from(container.querySelectorAll("[data-message-id]"), (drawn) =>
    drawn.classList.contains("conversation-answer")
      ? stageAnswerDrawn(drawn)
      : `> ${drawn.textContent}`,
  );
}

export function stageAlarms(container: HTMLElement): readonly string[] {
  const named = (selector: string, name: string): readonly string[] =>
    Array.from(container.querySelectorAll(selector), () => name);
  return [
    ...moving(container),
    ...named(".conversation-answer .text-tone-fail", "error ink"),
    ...named(".conversation-answer .notice", "notice"),
    ...named(".conversation-work-line .num", "seconds"),
  ];
}

export async function stageColumnIs(
  container: HTMLElement,
  expected: readonly string[],
): Promise<void> {
  await waitFor(() => {
    expect(stageColumn(container)).toStrictEqual(expected);
  });
}
