import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import type { ReactNode } from "react";

import { PreferencesChatPosition } from "../app/browser/settings/PreferencesPage.tsx";
import { Shell } from "../app/browser/Shell.tsx";
import { chatPaneSizeStrip } from "../app/core/chatPane.ts";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import { elementScrollToStubbed } from "./scrolling.ts";
import { atlas } from "./shellRouter.tsx";
import { viewportAtEm } from "./viewport.ts";
import type { ViewportFrame } from "./viewport.ts";
import {
  answer,
  apiDouble,
  openedStream,
  operationAt,
  ScreenHarness,
  settled,
  turned,
} from "./screenHarness.tsx";

export function shellFrameEachCase(reset: () => void): void {
  beforeAll(() => {
    Element.prototype.scrollIntoView = () => undefined;
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => undefined;
    Element.prototype.releasePointerCapture = () => undefined;
  });
  beforeEach(() => {
    resizeObserverStubbed();
    elementScrollToStubbed();
  });
  afterEach(() => {
    cleanup();
    reset();
    localStorage.clear();
    document.documentElement.style.fontSize = "";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
}

export function styleless(): void {
  expect(document.querySelectorAll("style")).toHaveLength(0);
}

export function shellRoute(url: string): Response {
  if (url.includes("/threads")) return answer({ threads: [] });
  return answer({ projects: [{ ...atlas, name: atlas.project }] });
}

export async function mounted(
  em: number,
  served?: typeof fetch,
  client: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
  frame: ViewportFrame = {},
): Promise<{ readonly redrawn: () => Promise<void> }> {
  const api = apiDouble({
    operation: operationAt("Pending"),
    route: shellRoute,
  });
  viewportAtEm(em, frame);
  vi.stubGlobal("fetch", served ?? api.fetch);
  const server = openedStream();
  const drawn = (): ReactNode => (
    <ScreenHarness
      partition={atlas}
      client={client}
      transport={server.ports.fetch}
    >
      <Shell partition={atlas} />
      <PreferencesChatPosition />
    </ScreenHarness>
  );
  const view = renderCopied(drawn());
  await settled();
  return {
    redrawn: async () => {
      view.rerender(drawn());
      await settled();
    },
  };
}

export function chatDrawn(): HTMLElement | null {
  return screen.queryByRole("complementary", { name: "Chat" });
}

export function navDrawn(): HTMLElement | null {
  return screen.queryByRole("navigation", { name: "Console" });
}

export function frameDivided(): string {
  const group = document.querySelector("[data-group]");
  if (!(group instanceof HTMLElement)) return "";
  const parts = Array.from(group.children, (child) =>
    child.getAttribute("role") === "separator" ? "|" : child.id,
  );
  const axis = group.style.flexDirection === "column" ? "down" : "across";
  return `${axis} ${parts.join(" ")}`;
}

export function edgeDrawn(): HTMLElement {
  return screen.getByRole("separator");
}

export function edgeText(): string | null {
  return edgeDrawn().getAttribute("aria-valuetext");
}

export function edgeShare(): number {
  return Number(edgeDrawn().getAttribute("aria-valuenow"));
}

export function emOf(size: string): number {
  expect(size).toMatch(/rem$/u);
  return Number.parseFloat(size);
}

export function shareOf(size: string): number {
  expect(size).toMatch(/%$/u);
  return Number.parseFloat(size);
}

export function stripShare(em: number): number {
  return (emOf(chatPaneSizeStrip) / em) * 100;
}

export async function pressed(name: string): Promise<void> {
  await turned(() => {
    screen.getByRole("button", { name }).click();
  });
  await settled();
}

export function edgePointer(
  type: string,
  byPx: number,
  options: {
    readonly at: DOMRect;
    readonly vertical: boolean;
    readonly buttons: number;
  },
): PointerEvent {
  const { at } = options;
  return new PointerEvent(type, {
    bubbles: true,
    button: 0,
    buttons: options.buttons,
    clientX: at.left + at.width / 2 + (options.vertical ? 0 : byPx),
    clientY: at.top + at.height / 2 + (options.vertical ? byPx : 0),
    pointerId: 1,
    pointerType: "mouse",
  });
}

export async function edgePulled(
  byPx: number,
  vertical: boolean,
): Promise<void> {
  const edge = edgeDrawn();
  const along = { at: edge.getBoundingClientRect(), vertical };
  const held = edgePointer("pointerdown", 0, { ...along, buttons: 1 });
  const moved = edgePointer("pointermove", byPx, { ...along, buttons: 1 });
  const released = edgePointer("pointerup", byPx, { ...along, buttons: 0 });
  await turned(() => {
    edge.dispatchEvent(held);
    document.dispatchEvent(moved);
    document.dispatchEvent(released);
  });
  await settled();
}

export const frameTallEm = 50;
export const frameShortEm = frameTallEm / 5;

export async function accountMenuOpened(): Promise<HTMLElement> {
  await turned(() => {
    fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), {
      key: "ArrowDown",
    });
  });
  return screen.findByRole("menu");
}

export async function panePlaced(placement: string): Promise<void> {
  const group = screen.getByRole("radiogroup", { name: "Chat position" });
  await turned(() => {
    within(group).getByRole("radio", { name: placement }).click();
  });
  await settled();
}
