import { vi } from "vitest";

import { viewportEmPixels, viewportHeightEmDefault } from "./viewportSizes.ts";

export { viewportDeskEm } from "./viewportSizes.ts";

const viewportAsked = /(min|max)-width:\s*([0-9.]+)em/u;

export interface ViewportFrame {
  readonly columnEm?: number;
  readonly heightEm?: number;
  readonly motion?: boolean;
}

function viewportMatches(
  query: string,
  em: number,
  frame: ViewportFrame | undefined,
): boolean {
  if (query.includes("prefers-reduced-motion: no-preference"))
    return frame?.motion === true;
  if (query.includes("prefers-reduced-motion: reduce"))
    return frame?.motion === false;
  const asked = viewportAsked.exec(query);
  if (asked === null) return false;
  const width = Number(asked[2]);
  return asked[1] === "min" ? em >= width : em <= width;
}

export function viewportAtEm(em: number, frame?: ViewportFrame): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    return {
      matches: viewportMatches(query, em, frame),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  });
  if (frame !== undefined) viewportAtEmFramed(em, frame);
}

interface ViewportBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface ViewportObserved {
  readonly callback: ResizeObserverCallback;
  readonly observer: ResizeObserver;
  readonly observed: Set<Element>;
}

const viewportObservers = new Set<ViewportObserved>();

let viewportRestyled: MutationObserver | undefined;

function viewportAtEmGrown(element: HTMLElement): number {
  const grown = Number.parseFloat(element.style.flexGrow);
  return Number.isFinite(grown) && grown > 0 ? grown : 1;
}

function viewportAtEmPanels(group: HTMLElement): readonly HTMLElement[] {
  return Array.from(group.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.hasAttribute("data-panel"),
  );
}

function viewportAtEmChildBox(
  element: HTMLElement,
  group: HTMLElement,
  groupBox: ViewportBox,
  frame: ViewportFrame,
): ViewportBox | undefined {
  const across = group.style.flexDirection !== "column";
  const axis = across ? groupBox.width : groupBox.height;
  const panels = viewportAtEmPanels(group);
  const total = panels.reduce(
    (sum, panel) => sum + viewportAtEmGrown(panel),
    0,
  );
  const stated =
    frame.columnEm !== undefined && across && panels.length > 1
      ? frame.columnEm * viewportEmPixels
      : undefined;
  const length = (panel: HTMLElement): number => {
    if (stated !== undefined)
      return panel.id === "pages" ? stated : axis - stated;
    return (axis * viewportAtEmGrown(panel)) / total;
  };
  let start = 0;
  for (const child of Array.from(group.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const size = child.hasAttribute("data-panel") ? length(child) : 0;
    if (child === element)
      return across
        ? { left: start, top: 0, width: size, height: groupBox.height }
        : { left: 0, top: start, width: groupBox.width, height: size };
    start += size;
  }
  return undefined;
}

const viewportUnplaced: ViewportBox = { left: 0, top: 0, width: 0, height: 0 };

function viewportAtEmBox(
  element: Element,
  em: number,
  frame: ViewportFrame,
): ViewportBox | undefined {
  if (!(element instanceof HTMLElement)) return undefined;
  const groupBox = {
    left: 0,
    top: 0,
    width: em * viewportEmPixels,
    height: (frame.heightEm ?? viewportHeightEmDefault) * viewportEmPixels,
  };
  if (element.hasAttribute("data-group")) return groupBox;
  const group = element.parentElement;
  if (group === null || !group.hasAttribute("data-group")) return undefined;
  return viewportAtEmChildBox(element, group, groupBox, frame);
}

function viewportFramesDelivered(): void {
  for (const held of [...viewportObservers]) {
    const entries = [...held.observed].map((target) => {
      const box = target.getBoundingClientRect();
      const size = { inlineSize: box.width, blockSize: box.height };
      return {
        target,
        contentRect: box,
        borderBoxSize: [size],
        contentBoxSize: [size],
        devicePixelContentBoxSize: [size],
      };
    });
    if (entries.length > 0) held.callback(entries, held.observer);
  }
}

function viewportAtEmDelivered(): void {
  setTimeout(viewportFramesDelivered, 0);
}

class ViewportResizeObserver {
  readonly held: ViewportObserved;

  constructor(callback: ResizeObserverCallback) {
    this.held = {
      callback,
      observer: this,
      observed: new Set(),
    };
    viewportObservers.add(this.held);
  }

  observe(target: Element): void {
    this.held.observed.add(target);
    viewportAtEmDelivered();
  }

  unobserve(target: Element): void {
    this.held.observed.delete(target);
  }

  disconnect(): void {
    this.held.observed.clear();
    viewportObservers.delete(this.held);
  }
}

function viewportAtEmFramed(em: number, frame: ViewportFrame): void {
  document.documentElement.style.fontSize = `${String(viewportEmPixels)}px`;
  const measured = (read: (box: ViewportBox) => number) =>
    function (this: HTMLElement): number {
      const box = viewportAtEmBox(this, em, frame);
      return box === undefined ? 0 : read(box);
    };
  const prototype = HTMLElement.prototype;
  vi.spyOn(prototype, "offsetWidth", "get").mockImplementation(
    measured((box) => box.width),
  );
  vi.spyOn(prototype, "offsetHeight", "get").mockImplementation(
    measured((box) => box.height),
  );
  vi.spyOn(prototype, "offsetLeft", "get").mockImplementation(
    measured((box) => box.left),
  );
  vi.spyOn(prototype, "offsetTop", "get").mockImplementation(
    measured((box) => box.top),
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element): DOMRect {
      const box = viewportAtEmBox(this, em, frame) ?? viewportUnplaced;
      return {
        ...box,
        x: box.left,
        y: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
        toJSON: () => box,
      };
    },
  );
  if (globalThis.ResizeObserver !== ViewportResizeObserver) {
    viewportObservers.clear();
    vi.stubGlobal("ResizeObserver", ViewportResizeObserver);
  }
  viewportRestyled?.disconnect();
  viewportRestyled = new MutationObserver(viewportAtEmDelivered);
  viewportRestyled.observe(document.body, {
    attributes: true,
    attributeFilter: ["style"],
    subtree: true,
  });
  viewportAtEmDelivered();
}
