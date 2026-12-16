import { QueryClient } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";

import { conversationWaitWordAfterMs } from "../app/browser/conversation/ConversationLines.tsx";
import { DetailsSlot, TopBarSlot } from "../app/browser/shell/slots.tsx";
import shellSheet from "../app/browser/shell/shell.css?raw";
import tokenSheet from "../app/styles/tokens.css?raw";
import {
  viewportColumnAsideEm,
  viewportNarrowEm,
  viewportTwoColumnEm,
} from "../app/browser/shell/viewport.ts";
import {
  chatPaneSizes,
  chatPaneSizeStrip,
  chatPaneStoreKey,
} from "../app/core/chatPane.ts";
import type { ChatPaneMove } from "../app/core/chatPane.ts";
import {
  hostedRunsQuery,
  sessionPlacementQuery,
} from "../app/core/projectQueries.ts";
import {
  abilitiesEvery,
  abilitiesFetch,
  abilitiesUnrefusing,
} from "./projectAbilitiesFixture.ts";
import { sessionPlacementBody } from "./sessionPlacementFixture.ts";
import {
  threadBody,
  threadEntry,
  threadMineSession,
  threadOtherSession,
  threadTranscriptPage,
  threadTurn,
} from "./threadFixture.ts";
import { sheetConditioned, sheetDeclared, sheetRules } from "./sheet.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import { answer, settled, turned } from "./screenHarness.tsx";
import {
  chatDrawn,
  edgeDrawn,
  edgePointer,
  edgePulled,
  edgeShare,
  edgeText,
  emOf,
  frameDivided,
  frameShortEm,
  frameTallEm,
  mounted,
  navDrawn,
  panePlaced,
  pressed,
  accountMenuOpened,
  shareOf,
  shellFrameEachCase,
  shellRoute,
  stripShare,
  styleless,
} from "./shellFrame.tsx";
import {
  chatPaneHistoryChosen,
  chatPaneHistoryOpened,
  chatPaneMenuChosen,
  chatPaneMenuOffers,
} from "./chatPaneMenu.tsx";
import { atlas, shellRouteHeld } from "./shellRouter.tsx";
import { walkHeightMostEm, walkReplayed } from "./shellWalk.tsx";
import type * as ChatPaneModule from "../app/browser/shell/ChatPane.tsx";
import type * as RouterModule from "@tanstack/react-router";

let pageDrawn: () => ReactNode = () => null;

let paneDrawn: () => void = () => undefined;

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("../app/browser/shell/ChatPane.tsx", async (importOriginal) => {
  const original = await importOriginal<typeof ChatPaneModule>();
  return {
    ...original,
    ChatPane: (props: ComponentProps<typeof original.ChatPane>) => {
      paneDrawn();
      return <original.ChatPane {...props} />;
    },
  };
});

vi.mock("@tanstack/react-router", async (importOriginal) =>
  (await import("./shellRouter.tsx")).routerDouble(
    await importOriginal<typeof RouterModule>(),
    { outlet: () => pageDrawn(), params: () => shellRouteHeld.params },
  ),
);

shellFrameEachCase(() => {
  pageDrawn = () => null;
  paneDrawn = () => undefined;
  shellRouteHeld.params = atlas;
});

async function tooltipNamed(name: string): Promise<void> {
  const button = screen.getByRole("button", { name });
  expect(button.parentElement?.closest("[tabindex]")).toBeNull();
  fireEvent.focus(button);
  expect((await screen.findByRole("tooltip")).textContent).toBe(name);
  fireEvent.blur(button);
}

test("the chat pane sits beside the pages at the two-column width, no narrower than its least", async () => {
  await mounted(viewportTwoColumnEm);
  expect(chatDrawn()).not.toBeNull();
  expect(navDrawn()).not.toBeNull();
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(edgeDrawn().getAttribute("aria-orientation")).toBe("vertical");
  expect(edgeShare()).toBeCloseTo(
    100 - (emOf(chatPaneSizes.horizontal.chatMin) / viewportTwoColumnEm) * 100,
  );
  styleless();
});

test("at the desk width the pane starts at its default share", async () => {
  await mounted(viewportDeskEm);
  expect(edgeShare()).toBeCloseTo(
    100 - shareOf(chatPaneSizes.horizontal.chatDefault),
  );
  styleless();
});

test("the bar spans the frame rather than sharing the row with the pane", async () => {
  await mounted(viewportDeskEm);
  const nav = navDrawn();
  expect(nav).not.toBeNull();
  expect(
    nav?.closest("[data-chat]"),
    "the bar was drawn inside the tracks the chat pane divides",
  ).toBeNull();
  expect(
    document.querySelector(".shell-banner")?.closest("[data-chat]"),
  ).toBeNull();
  expect(chatDrawn()?.closest("[data-chat]")).not.toBeNull();
  styleless();
});

test("under that width it starts as the strip under the pages, and expanding it takes the whole body with no full-screen control", async () => {
  await mounted(viewportTwoColumnEm - 1);
  expect(chatDrawn()).toBeNull();
  expect(navDrawn()).not.toBeNull();
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(edgeDrawn().getAttribute("aria-orientation")).toBe("horizontal");
  styleless();
  await pressed("Expand chat");
  expect(chatDrawn()).not.toBeNull();
  expect(frameDivided()).toBe("down chat-bottom");
  expect(document.querySelector("[data-chat]")?.getAttribute("data-chat")).toBe(
    "full",
  );
  expect(screen.queryByRole("button", { name: "Collapse" })).toBeNull();
  expect(await chatPaneMenuOffers()).toStrictEqual(["History"]);
  await pressed("Back");
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(localStorage.getItem(chatPaneStoreKey)).toBeNull();
  styleless();
});

test("under that width a stored pane opens as the strip whatever it is, and widened is drawn as stored", async () => {
  for (const presentation of ["Docked", "Collapsed", "Full"]) {
    const stored = JSON.stringify({ placement: "Left", presentation });
    localStorage.setItem(chatPaneStoreKey, stored);
    const frame = await mounted(viewportTwoColumnEm - 1);
    expect(frameDivided(), presentation).toBe("down pages | chat-bottom");
    await pressed("Expand chat");
    await pressed("Back");
    expect(localStorage.getItem(chatPaneStoreKey), presentation).toBe(stored);
    viewportAtEm(viewportDeskEm);
    await frame.redrawn();
    expect(frameDivided(), presentation).toBe(
      presentation === "Full" ? "across chat-left" : "across chat-left | pages",
    );
    cleanup();
  }
  styleless();
});

test("under that width a reload after an expand opens the pane as the strip", async () => {
  await mounted(viewportTwoColumnEm - 1);
  await pressed("Expand chat");
  expect(frameDivided()).toBe("down chat-bottom");
  cleanup();
  await mounted(viewportTwoColumnEm - 1);
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(localStorage.getItem(chatPaneStoreKey)).toBeNull();
  styleless();
});

test("under that width the strip draws a vertical glyph, and is named Chat", async () => {
  await mounted(viewportTwoColumnEm - 1);
  const glyph = Array.from(
    screen
      .getByRole("button", { name: "Expand chat" })
      .querySelectorAll("path"),
    (path) => path.getAttribute("d"),
  ).join(" ");
  expect(glyph).toContain("M3 15h18M9 10l3-3 3 3");
  expect(
    screen.getByRole("button", { name: "Expand chat" }).textContent,
  ).toContain("Chat");
  styleless();
});

test("the pane's icon controls name themselves again on focus", async () => {
  await mounted(viewportDeskEm);
  await tooltipNamed("New");
  await tooltipNamed("Collapse");
  await tooltipNamed("Chat menu");
  styleless();
});

test("collapsing leaves a strip whose own control expands it again", async () => {
  await mounted(viewportDeskEm);
  await pressed("Collapse");
  expect(chatDrawn()).toBeNull();
  expect(navDrawn()).not.toBeNull();
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(edgeShare()).toBeCloseTo(100 - stripShare(viewportDeskEm));
  styleless();
  await pressed("Expand chat");
  expect(chatDrawn()).not.toBeNull();
  expect(edgeShare()).toBeCloseTo(75);
  styleless();
});

test("full screen takes the body under the bar, and exiting puts the pages back", async () => {
  await mounted(viewportDeskEm);
  await chatPaneMenuChosen("Full screen");
  expect(chatDrawn()).not.toBeNull();
  expect(navDrawn()).not.toBeNull();
  expect(frameDivided()).toBe("across chat-right");
  styleless();
  await chatPaneMenuChosen("Exit full screen");
  expect(navDrawn()).not.toBeNull();
  expect(frameDivided()).toBe("across pages | chat-right");
  styleless();
});

test("a collapsed pane goes straight to full screen and back to its column", async () => {
  await mounted(viewportDeskEm);
  await pressed("Collapse");
  await pressed("Expand chat");
  await chatPaneMenuChosen("Full screen");
  expect(frameDivided()).toBe("across chat-right");
  await chatPaneMenuChosen("Exit full screen");
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(edgeShare()).toBeCloseTo(75);
  styleless();
});

async function edgeDragged(byEm: number): Promise<void> {
  await edgePulled(byEm * 16, false);
}

async function edgeKeyed(key: string): Promise<void> {
  await turned(() => {
    edgeDrawn().focus();
    fireEvent.keyDown(edgeDrawn(), { key });
  });
  await settled();
}

test("the edge is a separator a keyboard moves, and a reload draws it where the reader left it", async () => {
  await mounted(viewportDeskEm);
  expect(edgeDrawn().tabIndex).toBe(0);
  const before = edgeShare();
  await edgeKeyed("ArrowLeft");
  const moved = edgeShare();
  expect(moved).toBeLessThan(before);
  expect(chatDrawn()).not.toBeNull();
  cleanup();
  await mounted(viewportDeskEm);
  expect(edgeShare()).toBeCloseTo(moved);
  styleless();
});

test("the edge is a hairline in the edge's colour, and the stronger one while hovered or held", async () => {
  await mounted(viewportDeskEm);
  const rules = sheetRules(shellSheet, []);
  const edge = edgeDrawn();
  expect(sheetDeclared(rules, edge, "width")).toBe("var(--hairline)");
  expect(sheetDeclared(rules, edge, "background")).toBe("var(--edge)");
  for (const state of ["hover", "active"]) {
    edge.setAttribute("data-separator", state);
    expect(sheetDeclared(rules, edge, "background")).toBe("var(--edge-strong)");
  }
  styleless();
});

test("the screens sit the bar's gap under its first row", async () => {
  await mounted(viewportDeskEm);
  const rules = sheetRules(shellSheet, []);
  const bar = document.querySelector(".topbar");
  const rows = document.querySelector(".topbar-rows");
  if (bar === null || rows === null) throw new Error("the bar is not drawn");
  expect(sheetDeclared(rules, bar, "gap")).toBe("var(--space-1)");
  expect(sheetDeclared(rules, bar, "padding")).toBe(
    "var(--space-2) var(--topbar-inline)",
  );
  expect(sheetDeclared(rules, rows, "margin-top")).toBe(
    "calc(-1 * var(--space-1))",
  );
  styleless();
});

test("the edge under the pages is a hairline across the frame", async () => {
  await mounted(viewportTwoColumnEm - 1);
  const edge = edgeDrawn();
  expect(edge.getAttribute("aria-orientation")).toBe("horizontal");
  expect(sheetDeclared(sheetRules(shellSheet, []), edge, "height")).toBe(
    "var(--hairline)",
  );
  styleless();
});

test("the edge is drawn over both panels, and a keyboard's focus rings it", async () => {
  await mounted(viewportDeskEm);
  const rules = sheetRules(shellSheet, []);
  const edge = edgeDrawn();
  expect(sheetDeclared(rules, edge, "position")).toBe("relative");
  expect(sheetDeclared(rules, edge, "z-index")).toBe("1");
  expect(sheetDeclared(rules, edge, "box-shadow")).toBe("");
  const ring = rules.find(
    (rule) => rule.selectorText === ".chat-separator:focus-visible",
  );
  expect(ring?.style.getPropertyValue("outline")).toBe("");
  expect(ring?.style.getPropertyValue("border-radius")).toBe("0px");
  styleless();
});

function paneUnderLeast(): readonly (readonly string[])[] {
  const least = Number.parseFloat(chatPaneSizes.horizontal.chatMin);
  const queried = sheetRules(shellSheet, [`(max-width: ${least}em)`]);
  const contained = sheetConditioned(shellSheet, CSSContainerRule);
  return Array.from(chatDrawn()?.children ?? [], (part) =>
    [queried, contained].map((rules) =>
      sheetDeclared(rules, part, "visibility"),
    ),
  );
}

test("beside the pages a panel under the pane's least draws none of it, and over the whole body it does", async () => {
  paneDocked();
  const frame = await mounted(viewportDeskEm);
  const hidden = ["hidden", "hidden"];
  expect(paneUnderLeast()).toEqual([hidden, hidden]);
  const media = sheetConditioned(shellSheet, CSSMediaRule);
  for (const part of chatDrawn()?.children ?? [])
    for (const rules of [sheetRules(shellSheet, []), media])
      expect(sheetDeclared(rules, part, "visibility")).toBe("");
  viewportAtEm(viewportTwoColumnEm - 1, {});
  await frame.redrawn();
  await pressed("Expand chat");
  expect(frameDivided()).toBe("down chat-bottom");
  expect(paneUnderLeast()).toEqual([
    ["", ""],
    ["", ""],
  ]);
  styleless();
});

test("the pane is drawn in a container, so its sheets lay out at the pane's width", async () => {
  await mounted(viewportDeskEm);
  expect(chatDrawn()?.parentElement?.classList.contains("@container")).toBe(
    true,
  );
  styleless();
});

test("the edge is named for the pane it sizes, and says the pane's share", async () => {
  await mounted(viewportDeskEm, undefined, undefined, {
    heightEm: frameTallEm,
  });
  const edge = screen.getByRole("separator", { name: "Chat size" });
  expect(edge).toBe(edgeDrawn());
  expect(edgeShare()).toBeCloseTo(
    100 - shareOf(chatPaneSizes.horizontal.chatDefault),
  );
  expect(edgeText()).toBe(chatPaneSizes.horizontal.chatDefault);
  await panePlaced("Bottom");
  expect(edgeShare()).toBeCloseTo(pagesOverDefaultShare());
  expect(edgeText()).toBe(
    `${String(Math.round(100 - pagesOverDefaultShare()))}%`,
  );
  await panePlaced("Left");
  expect(edgeText()).toBe(chatPaneSizes.horizontal.chatDefault);
  styleless();
});

test("a drag widens the pane, and the edge says how far it went", async () => {
  await mounted(viewportDeskEm);
  await edgeDragged(-10);
  const pane =
    shareOf(chatPaneSizes.horizontal.chatDefault) + (10 / viewportDeskEm) * 100;
  expect(edgeShare()).toBeCloseTo(100 - pane);
  expect(edgeText()).toBe(`${String(Math.round(pane))}%`);
  expect(localStorage.getItem(chatPaneStoreKey)).toBeNull();
  styleless();
});

test("the edge says the pane's share while a drag is held", async () => {
  await mounted(viewportDeskEm);
  const edge = edgeDrawn();
  const across = {
    at: edge.getBoundingClientRect(),
    vertical: false,
    buttons: 1,
  };
  await turned(() => {
    edge.dispatchEvent(edgePointer("pointerdown", 0, across));
    document.dispatchEvent(edgePointer("pointermove", -8 * 16, across));
  });
  await settled();
  expect(edgeText()).toBe("35%");
  await turned(() => {
    document.dispatchEvent(edgePointer("pointermove", -16 * 16, across));
  });
  await settled();
  expect(edgeText()).toBe("45%");
  await turned(() => {
    document.dispatchEvent(
      edgePointer("pointerup", -16 * 16, { ...across, buttons: 0 }),
    );
  });
  await settled();
  expect(edgeText()).toBe("45%");
  styleless();
});

test("a drag held into the strip leaves the pane there, docked, until it is let go", async () => {
  paneDocked();
  await mounted(viewportDeskEm);
  const edge = edgeDrawn();
  const across = {
    at: edge.getBoundingClientRect(),
    vertical: false,
    buttons: 1,
  };
  const toStrip = viewportDeskEm * 16;
  await turned(() => {
    edge.dispatchEvent(edgePointer("pointerdown", 0, across));
    document.dispatchEvent(edgePointer("pointermove", toStrip, across));
  });
  await settled();
  expect(edgeShare()).toBeCloseTo(100 - stripShare(viewportDeskEm));
  expect(chatDrawn()).not.toBeNull();
  expect(localStorage.getItem(chatPaneStoreKey)).toContain('"Docked"');
  await turned(() => {
    document.dispatchEvent(
      edgePointer("pointerup", toStrip, { ...across, buttons: 0 }),
    );
  });
  await settled();
  expect(edgeShare()).toBeCloseTo(100 - stripShare(viewportDeskEm));
  expect(localStorage.getItem(chatPaneStoreKey)).toContain('"Collapsed"');
  styleless();
});

test("a double click on the edge leaves the pane at the width the reader dragged it to", async () => {
  await mounted(viewportDeskEm);
  await edgeDragged(-8);
  const dragged = edgeShare();
  const at = edgeDrawn().getBoundingClientRect();
  await turned(() => {
    fireEvent.doubleClick(edgeDrawn(), {
      clientX: at.left,
      clientY: at.top + at.height / 2,
    });
  });
  await settled();
  expect(edgeShare()).toBeCloseTo(dragged);
  styleless();
});

test("a store the browser refuses still expands the pane to the width dragged on the page", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("refused");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("refused");
  });
  await mounted(viewportDeskEm);
  await edgeDragged(-8);
  const dragged = edgeShare();
  await pressed("Collapse");
  await panePlaced("Left");
  await panePlaced("Right");
  await pressed("Expand chat");
  expect(edgeShare()).toBeCloseTo(dragged);
  styleless();
});

test("a stored width the window has grown too narrow for expands the pane to its least", async () => {
  const wide = 200;
  const frame = await mounted(wide);
  await edgeDragged(30);
  expect(edgeShare()).toBeCloseTo(
    100 - (emOf(chatPaneSizes.horizontal.chatMin) / wide) * 100,
  );
  await pressed("Collapse");
  viewportAtEm(viewportTwoColumnEm, {});
  await frame.redrawn();
  await pressed("Expand chat");
  expect(chatDrawn()).not.toBeNull();
  expect(edgeShare()).toBeCloseTo(
    100 - (emOf(chatPaneSizes.horizontal.chatMin) / viewportTwoColumnEm) * 100,
  );
  styleless();
});

test("a layout stored for other panels expands the pane to its default", async () => {
  await mounted(viewportDeskEm);
  await edgeDragged(-8);
  const written = Array.from({ length: localStorage.length }, (_each, at) =>
    localStorage.key(at),
  ).filter((key) => key !== null && key !== chatPaneStoreKey);
  expect(written).toHaveLength(1);
  localStorage.setItem(
    written[0] ?? "",
    JSON.stringify({ pages: 60, chat: 40 }),
  );
  await pressed("Collapse");
  await pressed("Expand chat");
  expect(edgeShare()).toBeCloseTo(
    100 - shareOf(chatPaneSizes.horizontal.chatDefault),
  );
  styleless();
});

test("a drag draws neither the page nor the conversation again", async () => {
  const drawn = { page: 0, pane: 0 };
  pageDrawn = () => {
    drawn.page += 1;
    return null;
  };
  paneDrawn = () => {
    drawn.pane += 1;
  };
  await mounted(viewportDeskEm + 40);
  const before = { ...drawn };
  await edgeDragged(-6);
  await edgeDragged(-6);
  expect(edgeText()).toBe("35%");
  expect(drawn).toStrictEqual(before);
  styleless();
});

test("a pane whose default is narrower than its least opens and expands at its least", async () => {
  const viewportEm = 64;
  await mounted(viewportEm);
  const least =
    100 - (emOf(chatPaneSizes.horizontal.chatMin) / viewportEm) * 100;
  expect(shareOf(chatPaneSizes.horizontal.chatDefault)).toBeLessThan(
    100 - least,
  );
  expect(edgeShare()).toBeCloseTo(least);
  await pressed("Collapse");
  await pressed("Expand chat");
  expect(edgeShare()).toBeCloseTo(least);
  styleless();
});

test("a drag past the pane's narrowest collapses it to the strip, and dragging the strip out expands it", async () => {
  await mounted(viewportDeskEm);
  await edgeDragged(15);
  expect(chatDrawn()).toBeNull();
  expect(screen.getByRole("button", { name: "Expand chat" })).toBeDefined();
  expect(edgeShare()).toBeCloseTo(100 - stripShare(viewportDeskEm));
  expect(localStorage.getItem(chatPaneStoreKey)).toContain("Collapsed");
  await edgeDragged(-25);
  expect(chatDrawn()).not.toBeNull();
  expect(localStorage.getItem(chatPaneStoreKey)).toContain("Docked");
  styleless();
});

test("the keyboard collapses the pane at the edge's end and expands it from the other", async () => {
  await mounted(viewportDeskEm);
  await edgeKeyed("End");
  expect(chatDrawn()).toBeNull();
  expect(localStorage.getItem(chatPaneStoreKey)).toContain("Collapsed");
  await edgeKeyed("Home");
  expect(chatDrawn()).not.toBeNull();
  expect(localStorage.getItem(chatPaneStoreKey)).toContain("Docked");
  styleless();
});

test("the edge moved all the way toward the pages leaves them their least", async () => {
  await mounted(viewportDeskEm);
  await edgeKeyed("Home");
  expect(edgeShare()).toBeCloseTo(
    (emOf(chatPaneSizes.horizontal.pagesMin) / viewportDeskEm) * 100,
  );
  expect(chatDrawn()).not.toBeNull();
  styleless();
});

test("after a reload Expand restores the width the reader dragged before collapsing by the control", async () => {
  await mounted(viewportDeskEm);
  await edgeDragged(-10);
  const dragged = edgeShare();
  await pressed("Collapse");
  cleanup();
  await mounted(viewportDeskEm);
  expect(chatDrawn()).toBeNull();
  await pressed("Expand chat");
  expect(edgeShare()).toBeCloseTo(dragged);
  styleless();
});

test("a window resized leaves the pane its width and gives the pages the difference", async () => {
  await mounted(viewportDeskEm);
  const pane =
    (shareOf(chatPaneSizes.horizontal.chatDefault) / 100) * viewportDeskEm;
  const wider = viewportDeskEm + 20;
  viewportAtEm(wider, {});
  await settled();
  expect(edgeShare()).toBeCloseTo(100 - (pane / wider) * 100);
  styleless();
});

test("a pane stored collapsed is drawn as the strip, and expanding it restores a share", async () => {
  localStorage.setItem(
    chatPaneStoreKey,
    JSON.stringify({ placement: "Right", presentation: "Collapsed" }),
  );
  await mounted(viewportDeskEm);
  expect(chatDrawn()).toBeNull();
  expect(edgeShare()).toBeCloseTo(100 - stripShare(viewportDeskEm));
  await pressed("Expand chat");
  expect(chatDrawn()).not.toBeNull();
  expect(edgeShare()).toBeCloseTo(75);
  styleless();
});

test("a store the browser refuses still draws the pane at its default share", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("refused");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("refused");
  });
  await mounted(viewportDeskEm);
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(edgeShare()).toBeCloseTo(75);
  await edgeKeyed("ArrowLeft");
  expect(edgeShare()).toBeLessThan(75);
  styleless();
});

test("collapsing and expanding the pane, by its control or a drag, leaves the page as the reader left it", async () => {
  pageDrawn = () => <input aria-label="Draft" />;
  await mounted(viewportDeskEm);
  const draft = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Draft",
  });
  draft.value = "half a thought";
  await pressed("Collapse");
  await pressed("Expand chat");
  await edgeDragged(15);
  await edgeDragged(-25);
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  expect(draft.value).toBe("half a thought");
  styleless();
});

test("filling the frame and leaving it keeps the pane and what is typed in it", async () => {
  await mounted(viewportDeskEm);
  const pane = chatDrawn();
  fireEvent.change(composerDrawn(), { target: { value: "half a thought" } });
  await chatPaneMenuChosen("Full screen");
  expect(chatDrawn()).toBe(pane);
  await chatPaneMenuChosen("Exit full screen");
  expect(chatDrawn()).toBe(pane);
  expect(composerDrawn().value).toBe("half a thought");
  styleless();
});

test("moving the pane to the other side and under the pages keeps it and what is typed in it", async () => {
  await mounted(viewportDeskEm, undefined, undefined, {
    heightEm: frameTallEm,
  });
  const pane = chatDrawn();
  fireEvent.change(composerDrawn(), { target: { value: "half a thought" } });
  for (const placement of ["Left", "Bottom", "Right"]) {
    await panePlaced(placement);
    expect(chatDrawn(), placement).toBe(pane);
  }
  expect(composerDrawn().value).toBe("half a thought");
  styleless();
});

test("the details read the column the pane leaves, not the viewport", async () => {
  pageDrawn = () => (
    <>
      <p>page</p>
      <DetailsSlot>
        <p>aside</p>
      </DetailsSlot>
    </>
  );
  await mounted(viewportDeskEm);
  await pressed("Details");
  expect(screen.getByText("page").closest("[hidden]")).not.toBeNull();
  await pressed("Collapse");
  expect(screen.getByText("aside")).toBeDefined();
  expect(screen.getByText("page").closest("[hidden]")).toBeNull();
  styleless();
});

test("pressing a screen puts a filled pane back beside the pages", async () => {
  await mounted(viewportDeskEm);
  await chatPaneMenuChosen("Full screen");
  expect(frameDivided()).toBe("across chat-right");
  await turned(() => {
    screen.getByRole("link", { name: /Inbox/u }).click();
  });
  await settled();
  expect(frameDivided()).toBe("across pages | chat-right");
  styleless();
});

test("pressing a screen leaves a collapsed pane collapsed", async () => {
  await mounted(viewportDeskEm);
  await pressed("Collapse");
  await turned(() => {
    screen.getByRole("link", { name: /Inbox/u }).click();
  });
  await settled();
  expect(chatDrawn()).toBeNull();
  expect(edgeShare()).toBeCloseTo(100 - stripShare(viewportDeskEm));
  styleless();
});

function paneDocked(): void {
  localStorage.setItem(
    chatPaneStoreKey,
    JSON.stringify({ placement: "Right", presentation: "Docked" }),
  );
}

test("on a phone the pane opens as the strip under the page, expanded keeps the banner, the project's row and the places' bar, and pressing the inbox draws it", async () => {
  pageDrawn = () => <p>the screen</p>;
  paneDocked();
  await mounted(viewportNarrowEm - 1);
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(chatDrawn()).toBeNull();
  expect(screen.getByText("the screen")).toBeDefined();
  await pressed("Expand chat");
  expect(frameDivided()).toBe("down chat-bottom");
  expect(chatDrawn()).not.toBeNull();
  expect(navDrawn()?.closest(".shell-under")).toBeNull();
  expect(navDrawn()?.classList.contains("topbar-phone")).toBe(true);
  expect(screen.queryByRole("button", { name: "Account menu" })).not.toBeNull();
  expect(document.querySelector(".shell-banner")).not.toBeNull();
  expect(screen.queryByText("the screen")).toBeNull();
  await turned(() => {
    screen.getByRole("link", { name: /Inbox/u }).click();
  });
  await settled();
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(chatDrawn()).toBeNull();
  expect(screen.getByRole("button", { name: "Expand chat" })).toBeDefined();
  expect(screen.getByText("the screen")).toBeDefined();
  expect(navDrawn()).not.toBeNull();
  expect(localStorage.getItem(chatPaneStoreKey)).toBe(
    JSON.stringify({ placement: "Right", presentation: "Docked" }),
  );
  styleless();
});

test("below two columns an open pane takes the nav's row and the page's, and the strip and two columns draw them", async () => {
  pageDrawn = () => (
    <TopBarSlot>
      <span>ticket 44</span>
    </TopBarSlot>
  );
  const frame = await mounted(viewportTwoColumnEm - 1);
  expect(navDrawn()).not.toBeNull();
  expect(screen.getByText("ticket 44")).toBeDefined();
  await pressed("Expand chat");
  expect(navDrawn()).toBeNull();
  expect(screen.queryByText("ticket 44")).toBeNull();
  expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Account menu" })).toBeDefined();
  expect(chatDrawn()?.closest(".shell-under")).not.toBeNull();
  await pressed("Back");
  expect(navDrawn()).not.toBeNull();
  expect(screen.getByText("ticket 44")).toBeDefined();
  viewportAtEm(viewportDeskEm);
  await frame.redrawn();
  await chatPaneMenuChosen("Full screen");
  expect(navDrawn()).not.toBeNull();
  await pressed("Collapse");
  expect(navDrawn()).not.toBeNull();
  styleless();
});

function slideDrawn(): string | null | undefined {
  return document
    .querySelector(".shell-under")
    ?.getAttribute("data-chat-slide");
}

async function slideEnded(animationName: string): Promise<void> {
  const panel = chatDrawn()?.closest(".chat-panel");
  if (panel === null || panel === undefined)
    throw new Error("no pane's panel to end a slide on");
  const ended = new Event("webkitAnimationEnd", { bubbles: true });
  Object.defineProperty(ended, "animationName", { value: animationName });
  await turned(() => {
    panel.dispatchEvent(ended);
  });
  await settled();
}

test("below two columns the pane slides up from the strip over the page and the nav, and back down into it", async () => {
  pageDrawn = () => <input aria-label="Draft" />;
  await mounted(viewportTwoColumnEm - 1, undefined, undefined, {
    motion: true,
  });
  const draft = screen.getByRole("textbox", { name: "Draft" });
  expect(slideDrawn()).toBeNull();
  await pressed("Expand chat");
  expect(slideDrawn()).toBe("opening");
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(chatDrawn()).not.toBeNull();
  expect(navDrawn()).not.toBeNull();
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  await slideEnded("chat-history-held");
  expect(slideDrawn()).toBe("opening");
  await slideEnded("chat-slide-up");
  expect(slideDrawn()).toBeNull();
  expect(frameDivided()).toBe("down chat-bottom");
  expect(navDrawn()).toBeNull();
  await pressed("Back");
  expect(slideDrawn()).toBe("closing");
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(chatDrawn()).not.toBeNull();
  expect(navDrawn()).not.toBeNull();
  await slideEnded("chat-slide-down");
  expect(slideDrawn()).toBeNull();
  expect(chatDrawn()).toBeNull();
  expect(screen.getByRole("button", { name: "Expand chat" })).toBeDefined();
  styleless();
});

test("a reader who takes less motion gets the open pane and the strip at once, and two columns never slide", async () => {
  const frame = await mounted(viewportTwoColumnEm - 1, undefined, undefined, {
    motion: false,
  });
  await pressed("Expand chat");
  expect(slideDrawn()).toBeNull();
  expect(frameDivided()).toBe("down chat-bottom");
  expect(navDrawn()).toBeNull();
  await pressed("Back");
  expect(slideDrawn()).toBeNull();
  expect(chatDrawn()).toBeNull();
  viewportAtEm(viewportDeskEm, { motion: true });
  await frame.redrawn();
  await chatPaneMenuChosen("Full screen");
  expect(slideDrawn(), "Full screen").toBeNull();
  for (const press of ["Collapse", "Expand chat"]) {
    await pressed(press);
    expect(slideDrawn(), press).toBeNull();
  }
  styleless();
});

test("the sheet slides the pane from the strip's height, and only for a reader who takes motion", () => {
  const under = document.createElement("div");
  under.className = "shell-under";
  under.setAttribute("data-chat-slide", "opening");
  const panel = document.createElement("div");
  panel.className = "chat-panel";
  under.append(panel);
  document.body.append(under);
  expect(
    sheetDeclared(
      sheetRules(tokenSheet, []),
      document.documentElement,
      "--height-chat-strip",
    ),
  ).toBe(chatPaneSizeStrip);
  expect(sheetDeclared(sheetRules(shellSheet, []), panel, "animation")).toBe(
    "",
  );
  const moving = sheetRules(shellSheet, [
    "(prefers-reduced-motion: no-preference)",
  ]);
  expect(sheetDeclared(moving, panel, "position")).toBe("absolute");
  expect(sheetDeclared(moving, panel, "animation")).toContain("chat-slide-up");
  expect(sheetDeclared(moving, panel, "animation")).toContain(
    "var(--duration-2)",
  );
  expect(sheetDeclared(moving, panel, "animation")).toContain(
    "var(--ease-out)",
  );
  under.setAttribute("data-chat-slide", "closing");
  expect(sheetDeclared(moving, panel, "animation-name")).toBe(
    "chat-slide-down",
  );
  under.remove();
});

test("a pane given the whole frame is marked as one to read, and beside the pages it is not", async () => {
  await mounted(viewportDeskEm);
  expect(chatDrawn()?.classList.contains("chat-reading")).toBe(false);
  await chatPaneMenuChosen("Full screen");
  expect(chatDrawn()?.classList.contains("chat-reading")).toBe(true);
  await chatPaneMenuChosen("Exit full screen");
  expect(chatDrawn()?.classList.contains("chat-reading")).toBe(false);
  styleless();
});

test("repositioning the pane divides the frame the other way and is remembered", async () => {
  await mounted(viewportDeskEm);
  await panePlaced("Left");
  expect(frameDivided()).toBe("across chat-left | pages");
  expect(edgeShare()).toBeCloseTo(25);
  expect(localStorage.getItem(chatPaneStoreKey)).toContain("Left");
  styleless();
});

test("repositioning a collapsed pane keeps it the strip", async () => {
  localStorage.setItem(
    chatPaneStoreKey,
    JSON.stringify({ placement: "Right", presentation: "Collapsed" }),
  );
  await mounted(viewportDeskEm);
  expect(screen.getByRole("button", { name: "Expand chat" })).toBeDefined();
  await panePlaced("Left");
  expect(frameDivided()).toBe("across chat-left | pages");
  expect(edgeShare()).toBeCloseTo(stripShare(viewportDeskEm));
  expect(localStorage.getItem(chatPaneStoreKey)).toContain("Collapsed");
  expect(screen.getByRole("button", { name: "Expand chat" })).toBeDefined();
  styleless();
});

test("each side the pane sits on keeps its own width", async () => {
  await mounted(viewportDeskEm);
  await edgeDragged(-10);
  const right = edgeShare();
  await panePlaced("Left");
  expect(edgeShare()).toBeCloseTo(
    shareOf(chatPaneSizes.horizontal.chatDefault),
  );
  await panePlaced("Right");
  expect(edgeShare()).toBeCloseTo(right);
  styleless();
});

test("a page outlives the pane moving to the other side of it and back", async () => {
  pageDrawn = () => <input aria-label="Draft" />;
  await mounted(viewportDeskEm);
  const draft = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Draft",
  });
  draft.value = "half a thought";
  await panePlaced("Left");
  expect(frameDivided()).toBe("across chat-left | pages");
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  await panePlaced("Right");
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  expect(draft.value).toBe("half a thought");
  styleless();
});

function pagesOverDefaultShare(): number {
  return 100 - (emOf(chatPaneSizes.vertical.chatDefault) / frameTallEm) * 100;
}

test("a pane moved under the pages takes its own height there, and its own width back beside them", async () => {
  pageDrawn = () => <input aria-label="Draft" />;
  await mounted(viewportDeskEm, undefined, undefined, {
    heightEm: frameTallEm,
  });
  const draft = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Draft",
  });
  draft.value = "half a thought";
  await panePlaced("Bottom");
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(edgeShare()).toBeCloseTo(pagesOverDefaultShare());
  await panePlaced("Right");
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(edgeShare()).toBeCloseTo(
    100 - shareOf(chatPaneSizes.horizontal.chatDefault),
  );
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  expect(draft.value).toBe("half a thought");
  styleless();
});

test("a pane moved back under the pages takes the height the reader left it at there", async () => {
  await mounted(viewportDeskEm, undefined, undefined, {
    heightEm: frameTallEm,
  });
  await panePlaced("Bottom");
  await edgeKeyed("ArrowUp");
  const under = edgeShare();
  expect(under).toBeLessThan(pagesOverDefaultShare());
  await panePlaced("Right");
  await panePlaced("Bottom");
  expect(edgeShare()).toBeCloseTo(under);
  styleless();
});

test("a pane under the pages keeps its share, open, as the frame grows taller and shorter again", async () => {
  const frame = await mounted(viewportDeskEm, undefined, undefined, {
    heightEm: frameShortEm,
  });
  await panePlaced("Bottom");
  const least = shareOf(chatPaneSizes.vertical.chatMin) + 2;
  await edgePulled(
    ((100 - edgeShare() - least) / 100) * frameShortEm * 16,
    true,
  );
  expect(edgeShare()).toBeCloseTo(100 - least);
  for (const heightEm of [frameTallEm, frameShortEm]) {
    viewportAtEm(viewportDeskEm, { heightEm });
    await frame.redrawn();
    expect(edgeShare(), `at ${String(heightEm)}em`).toBeCloseTo(100 - least);
    expect(chatDrawn(), `at ${String(heightEm)}em`).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Expand chat" })).toBeNull();
    expect(localStorage.getItem(chatPaneStoreKey)).toContain('"Docked"');
  }
  styleless();
});

test("a pane moved under the pages, then left, then back right keeps its right width", async () => {
  await mounted(viewportDeskEm, undefined, undefined, {
    heightEm: frameTallEm,
  });
  await edgeDragged(-10);
  const right = edgeShare();
  await panePlaced("Bottom");
  const bottom = edgeShare();
  await panePlaced("Left");
  const left = edgeShare();
  await panePlaced("Right");
  expect(frameDivided()).toBe("across pages | chat-right");
  expect({ right, bottom, left, back: edgeShare() }).toEqual({
    right,
    bottom,
    left,
    back: right,
  });
  styleless();
});

test("a width dragged beside the pages and a height dragged under them are each drawn again after a reload", async () => {
  const frame = { heightEm: frameTallEm };
  await mounted(viewportDeskEm, undefined, undefined, frame);
  await edgeDragged(-10);
  const right = edgeShare();
  await panePlaced("Bottom");
  await edgeKeyed("ArrowUp");
  const under = edgeShare();
  await panePlaced("Right");
  cleanup();
  await mounted(viewportDeskEm, undefined, undefined, frame);
  expect(edgeShare()).toBeCloseTo(right);
  await panePlaced("Bottom");
  expect(edgeShare()).toBeCloseTo(under);
  styleless();
});

test("a page outlives the viewport narrowing past the two-column width", async () => {
  paneDocked();
  pageDrawn = () => <input aria-label="Draft" />;
  const frame = await mounted(viewportTwoColumnEm - 1, undefined, undefined, {
    heightEm: frameTallEm,
  });
  viewportAtEm(viewportDeskEm, { heightEm: frameTallEm });
  await frame.redrawn();
  expect(frameDivided()).toBe("across pages | chat-right");
  const draft = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Draft",
  });
  draft.value = "half a thought";
  viewportAtEm(viewportTwoColumnEm - 1, { heightEm: frameTallEm });
  await frame.redrawn();
  expect(frameDivided()).toBe("down pages | chat-bottom");
  expect(screen.getByRole("textbox", { name: "Draft" })).toBe(draft);
  expect(draft.value).toBe("half a thought");
  styleless();
});

test("a viewport widened on a thread's own page lays the pane beside the pages on the way back", async () => {
  paneDocked();
  const frame = await mounted(viewportTwoColumnEm - 1, undefined, undefined, {
    heightEm: frameTallEm,
  });
  expect(frameDivided()).toBe("down pages | chat-bottom");
  shellRouteHeld.params = { ...atlas, session: threadMineSession };
  await frame.redrawn();
  expect(frameDivided()).toBe("across pages");
  viewportAtEm(viewportDeskEm, { heightEm: frameTallEm });
  await frame.redrawn();
  shellRouteHeld.params = atlas;
  await frame.redrawn();
  expect(frameDivided()).toBe("across pages | chat-right");
  expect(edgeShare()).toBeCloseTo(
    100 - shareOf(chatPaneSizes.horizontal.chatDefault),
  );
  styleless();
});

const draggedAcross: ChatPaneMove = { move: "Dragged", share: 46.875 };
const shortened: ChatPaneMove = { move: "Resized", heightEm: frameShortEm };
const heightened: ChatPaneMove = { move: "Resized", heightEm: frameTallEm };

const shortenedPastLeast: ChatPaneMove = { move: "Resized", heightEm: 7 };

test.each([
  [
    "placed under the pages, on the left and back on the right, then filled and restored",
    [
      { move: "Placed", placement: "Bottom" },
      { move: "Placed", placement: "Left" },
      { move: "Placed", placement: "Right" },
      { move: "Filled" },
      { move: "Restored" },
    ],
  ],
  [
    "dragged, collapsed, a thread visited, and expanded",
    [
      draggedAcross,
      { move: "Collapsed" },
      { move: "Visited" },
      { move: "Expanded" },
    ],
  ],
  [
    "dragged, collapsed, placed on the left and back, and expanded",
    [
      draggedAcross,
      { move: "Collapsed" },
      { move: "Placed", placement: "Left" },
      { move: "Placed", placement: "Right" },
      { move: "Expanded" },
    ],
  ],
  [
    "dragged, collapsed, reloaded, and expanded",
    [
      draggedAcross,
      { move: "Collapsed" },
      { move: "Reloaded" },
      { move: "Expanded" },
    ],
  ],
  [
    "collapsed and placed on the left",
    [{ move: "Collapsed" }, { move: "Placed", placement: "Left" }],
  ],
  [
    "dragged, placed under the pages, on the left and back on the right",
    [
      draggedAcross,
      { move: "Placed", placement: "Bottom" },
      { move: "Placed", placement: "Left" },
      { move: "Placed", placement: "Right" },
    ],
  ],
  [
    "placed under the pages on a short frame, dragged near its least, and the frame heightened",
    [
      { move: "Placed", placement: "Bottom" },
      shortened,
      { move: "Dragged", share: 35 },
      heightened,
      shortened,
    ],
  ],
  [
    "placed under the pages on a short frame, dragged into the strip, the frame heightened, and expanded",
    [
      { move: "Placed", placement: "Bottom" },
      shortened,
      { move: "Dragged", share: 0 },
      heightened,
      { move: "Expanded" },
    ],
  ],
  [
    "narrowed on a short frame into the strip under the pages, the frame heightened, and expanded",
    [shortened, { move: "Narrowed" }, heightened, { move: "Expanded" }],
  ],
  [
    "placed under the pages, the frame shortened, placed right and back, and collapsed and expanded",
    [
      { move: "Placed", placement: "Bottom" },
      shortened,
      { move: "Placed", placement: "Right" },
      { move: "Placed", placement: "Bottom" },
      { move: "Collapsed" },
      { move: "Expanded" },
    ],
  ],
  [
    "placed under the pages where the strip is over its least, collapsed, the frame grown, and expanded",
    [
      { move: "Placed", placement: "Bottom" },
      shortenedPastLeast,
      { move: "Collapsed" },
      heightened,
      { move: "Expanded" },
    ],
  ],
  [
    "collapsed under the pages, reloaded where the strip is over its least, and the frame grown",
    [
      { move: "Placed", placement: "Bottom" },
      { move: "Collapsed" },
      shortenedPastLeast,
      { move: "Reloaded" },
      heightened,
    ],
  ],
  [
    "placed under the pages where the strip is over its least, dragged into it, the frame grown, and expanded",
    [
      { move: "Placed", placement: "Bottom" },
      shortenedPastLeast,
      { move: "Dragged", share: 0 },
      heightened,
      { move: "Expanded" },
    ],
  ],
  [
    "placed under the pages on a frame so tall its default is under its least, shortened until the strip is over it, collapsed and expanded",
    [
      { move: "Resized", heightEm: walkHeightMostEm },
      { move: "Placed", placement: "Bottom" },
      shortenedPastLeast,
      { move: "Collapsed" },
      { move: "Expanded" },
    ],
  ],
  [
    "placed under the pages on a frame so tall its default is under its least, placed right, collapsed and expanded, and placed back under where the strip is over its least",
    [
      { move: "Resized", heightEm: walkHeightMostEm },
      { move: "Placed", placement: "Bottom" },
      { move: "Resized", heightEm: 84.75 },
      { move: "Placed", placement: "Right" },
      { move: "Collapsed" },
      { move: "Expanded" },
      shortenedPastLeast,
      { move: "Placed", placement: "Bottom" },
    ],
  ],
  [
    "dragged into the strip under the pages, the frame shortened, and expanded",
    [
      { move: "Placed", placement: "Bottom" },
      { move: "Dragged", share: 0 },
      { move: "Resized", heightEm: 30.5 },
      { move: "Expanded" },
    ],
  ],
  [
    "dragged, narrowed past the two-column width into the strip, expanded, collapsed, and widened",
    [
      draggedAcross,
      { move: "Narrowed" },
      { move: "Expanded" },
      { move: "Collapsed" },
      { move: "Widened" },
    ],
  ],
] satisfies readonly (readonly [string, readonly ChatPaneMove[]])[])(
  "the frame is drawn as the trail says when %s",
  async (named, moves) => {
    await walkReplayed(moves, named);
    styleless();
  },
);

test("the bar draws the screens and an account menu, which holds the settings, the preferences and signing out", async () => {
  await mounted(viewportDeskEm);
  const nav = navDrawn();
  expect(
    [...(nav?.querySelectorAll("a") ?? [])].map((link) => link.textContent),
  ).not.toContain("Runners");
  expect(screen.queryByRole("button", { name: "Chat" })).toBeNull();
  expect(screen.queryByRole("link", { name: "chuggy" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
  const menu = await accountMenuOpened();
  expect(
    within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toStrictEqual(["Settings", "Preferences", "Sign out"]);
  expect(within(menu).queryAllByRole("menuitemradio")).toStrictEqual([]);
  styleless();
});

test.each(["Docked", "Collapsed", "Full"] as const)(
  "on a thread's own page the pages are drawn alone under the bar, with the pane left %s",
  async (presentation) => {
    localStorage.setItem(
      chatPaneStoreKey,
      JSON.stringify({ placement: "Right", presentation }),
    );
    shellRouteHeld.params = { ...atlas, session: threadMineSession };
    pageDrawn = () => <p>the thread's page</p>;
    await mounted(viewportNarrowEm - 1);
    expect(chatDrawn()).toBeNull();
    expect(screen.queryByRole("button", { name: "Expand chat" })).toBeNull();
    expect(navDrawn()).not.toBeNull();
    expect(screen.getByText("the thread's page")).toBeDefined();
    expect(frameDivided()).toBe("across pages");
    expect(screen.queryByRole("separator")).toBeNull();
    expect(localStorage.getItem(chatPaneStoreKey)).toContain(presentation);
    styleless();
  },
);

test("below two columns the preferences offer no placement", async () => {
  await mounted(viewportNarrowEm - 1);
  expect(
    screen.queryByRole("radiogroup", { name: "Chat position" }),
  ).toBeNull();
  expect(screen.queryByRole("radio", { name: "Left" })).toBeNull();
  styleless();
});

function twoThreadsServed(): typeof fetch {
  return ((url: string) => {
    for (const session of [threadMineSession, threadOtherSession]) {
      if (url.includes(`/threads/${session}/transcript`))
        return Promise.resolve(answer(threadTranscriptPage(0)));
      if (url.includes(`/threads/${session}`))
        return Promise.resolve(
          answer(
            threadBody({
              session,
              mine: session === threadMineSession,
              owner: session === threadMineSession ? "geoff" : "ada",
            }),
          ),
        );
    }
    if (url.includes("/threads"))
      return Promise.resolve(
        answer({
          threads: [
            threadEntry({
              session: threadMineSession,
              owner: "geoff",
              mine: true,
              title: "mine",
            }),
            threadEntry({ session: threadOtherSession, title: "theirs" }),
          ],
        }),
      );
    return Promise.resolve(shellRoute(url));
  }) as unknown as typeof fetch;
}

test("a thread picked in History is held again after a trip to a thread's own page", async () => {
  const frame = await mounted(viewportDeskEm, twoThreadsServed());
  const held = (): string | undefined =>
    chatDrawn()?.querySelector("header h2")?.textContent ?? undefined;
  expect(held()).toBe("mine");
  await chatPaneHistoryChosen(/^theirs,/);
  expect(held()).toBe("theirs");
  shellRouteHeld.params = { ...atlas, session: threadOtherSession };
  await frame.redrawn();
  expect(chatDrawn()).toBeNull();
  shellRouteHeld.params = atlas;
  await frame.redrawn();
  expect(held()).toBe("theirs");
  expect(
    within(await chatPaneHistoryOpened())
      .getByRole("button", { name: /^theirs,/ })
      .getAttribute("aria-current"),
  ).toBe("true");
  styleless();
});

const openedSession = "thread-new";

function threadServed(listed: readonly unknown[]): typeof fetch {
  return ((url: string, init?: { readonly method?: string }) => {
    if (init?.method === "POST")
      return Promise.resolve(
        answer(
          threadEntry({ session: openedSession, owner: "geoff", mine: true }),
        ),
      );
    if (url.includes(`/threads/${openedSession}/transcript`))
      return Promise.resolve(answer(threadTranscriptPage(0)));
    if (url.includes(`/threads/${openedSession}`))
      return Promise.resolve(
        answer(
          threadBody({ session: openedSession, streamless: true, turns: [] }),
        ),
      );
    if (url.includes("/threads")) return answer({ threads: listed });
    return Promise.resolve(shellRoute(url));
  }) as unknown as typeof fetch;
}

function composerDrawn(): HTMLTextAreaElement {
  return screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
}

function answeringThreadServed(): typeof fetch {
  return ((url: string) => {
    if (url.includes(`/threads/${threadMineSession}/transcript`))
      return Promise.resolve(answer(threadTranscriptPage(0)));
    if (url.includes(`/threads/${threadMineSession}`))
      return Promise.resolve(
        answer(
          threadBody({
            session: threadMineSession,
            turns: [threadTurn({ turn: "thread-turn-1", state: "Queued" })],
          }),
        ),
      );
    if (url.includes("/threads"))
      return Promise.resolve(
        answer({
          threads: [
            threadEntry({
              session: threadMineSession,
              owner: "geoff",
              mine: true,
            }),
          ],
        }),
      );
    return Promise.resolve(shellRoute(url));
  }) as unknown as typeof fetch;
}

test("New is offered beside a thread of the reader's own that is still answering", async () => {
  await mounted(viewportDeskEm, answeringThreadServed());
  const button = screen.getByRole("button", { name: "New" });
  expect(button.hasAttribute("disabled")).toBe(false);
  await tooltipNamed("New");
  styleless();
});

test("starting a thread holds it at once, and the box takes the caret", async () => {
  await mounted(viewportDeskEm, threadServed([]));
  await pressed("New");
  expect(screen.getByRole("region", { name: "Conversation" })).toBeDefined();
  expect(
    document.activeElement,
    "a reader who started a thread had to click the box before typing in it",
  ).toBe(composerDrawn());
  styleless();
});

function headerItem(element: HTMLElement): Element | null {
  const header = chatDrawn()?.querySelector("header");
  let item: Element | null = element;
  while (item !== null && item.parentElement !== header)
    item = item.parentElement;
  return item;
}

test("the pane's title and every control of it stand in the header's one row", async () => {
  await mounted(
    viewportDeskEm,
    threadServed([
      threadEntry({
        session: openedSession,
        owner: "geoff",
        mine: true,
        title: "held",
      }),
    ]),
  );
  const header = chatDrawn()?.querySelector("header");
  expect(header?.classList.contains("flex")).toBe(true);
  const region = screen.getByRole("complementary", { name: "Chat" });
  expect(region.contains(header ?? null)).toBe(true);
  expect(region.querySelector("h1")).toBeNull();
  expect(
    within(region).getByRole("heading", { level: 2, name: "held" }),
  ).toBeDefined();
  const title = headerItem(screen.getByRole("heading", { name: "held" }));
  expect(title).not.toBeNull();
  expect(title?.classList.contains("flex-1")).toBe(true);
  expect(title?.classList.contains("min-w-0")).toBe(true);
  const controls = headerItem(screen.getByRole("button", { name: "New" }));
  expect(controls?.classList.contains("chat-icons")).toBe(true);
  expect(
    within(header ?? document.body)
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? button.textContent),
  ).toStrictEqual(["New", "Collapse", "Chat menu"]);
  for (const name of ["New", "Collapse", "Chat menu"])
    expect(controls?.contains(screen.getByRole("button", { name })), name).toBe(
      true,
    );
  expect(
    [...(header?.children ?? [])].filter(
      (item) => item.getAttribute("role") !== "status",
    ),
  ).toStrictEqual([title, controls]);
  styleless();
});

test("a thread the reader arrived at leaves the caret where it was", async () => {
  await mounted(
    viewportDeskEm,
    threadServed([
      threadEntry({ session: openedSession, owner: "geoff", mine: true }),
    ]),
  );
  expect(composerDrawn()).toBeDefined();
  expect(document.activeElement).toBe(document.body);
  styleless();
});

test("New after a refused first message holds the thread it opens", async () => {
  const read: string[] = [];
  const served = threadServed([]);
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) => {
    if (init?.method === "POST" && url.endsWith("/messages"))
      return Promise.resolve(answer({ error: { code: "Invalid" } }, 400));
    if (init?.method !== "POST") read.push(url);
    return served(url, init);
  }) as unknown as typeof fetch);
  fireEvent.change(composerDrawn(), { target: { value: "hello" } });
  await turned(() => {
    screen.getByRole("button", { name: "Send" }).click();
  });
  await settled();
  expect(read.some((url) => url.includes(`/threads/${openedSession}`))).toBe(
    false,
  );
  await pressed("New");
  expect(read.some((url) => url.includes(`/threads/${openedSession}`))).toBe(
    true,
  );
  styleless();
});

function heldBack(): {
  readonly let: Promise<void>;
  readonly go: () => void;
} {
  let go = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    go = resolve;
  });
  return {
    let: held,
    go: () => {
      go();
    },
  };
}

test("a thread opened while the pane was collapsed is the one the pane holds when expanded", async () => {
  const opening = heldBack();
  const read: string[] = [];
  const served = threadServed([]);
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) => {
    if (init?.method === "POST")
      return opening.let.then(() => served(url, init));
    read.push(url);
    return served(url, init);
  }) as unknown as typeof fetch);
  await pressed("New");
  await pressed("Collapse");
  await turned(opening.go);
  await settled();
  await pressed("Expand chat");
  expect(read.some((url) => url.endsWith(`/threads/${openedSession}`))).toBe(
    true,
  );
  expect(screen.getByRole("region", { name: "Conversation" })).toBeDefined();
  styleless();
});

function helloAsks(): readonly Element[] {
  return Array.from(
    chatDrawn()?.querySelectorAll('[data-message-id$="-ask"]') ?? [],
  ).filter((ask) => ask.textContent === "hello");
}

test("a first message is drawn once from the press until its thread is read, and no loading line stands in for it", async () => {
  const opening = heldBack();
  const taking = heldBack();
  const reading = heldBack();
  const served = threadServed([]);
  let turn = "";
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string; readonly body?: string },
  ) => {
    if (init?.method === "POST" && url.endsWith("/messages")) {
      turn = (JSON.parse(init.body ?? "") as { readonly turn: string }).turn;
      return taking.let.then(() => answer({ turn, ordinal: 1 }, 202));
    }
    if (init?.method === "POST")
      return opening.let.then(() => served(url, init));
    if (url.endsWith(`/threads/${openedSession}`))
      return reading.let.then(() =>
        answer(
          threadBody({
            session: openedSession,
            streamless: true,
            turns: [threadTurn({ turn, input: "hello", state: "Queued" })],
          }),
        ),
      );
    return served(url, init);
  }) as unknown as typeof fetch);
  fireEvent.change(composerDrawn(), { target: { value: "hello" } });
  await turned(() => {
    screen.getByRole("button", { name: "Send" }).click();
  });
  const drawnOnce = (): void => {
    expect(helloAsks()).toHaveLength(1);
    expect(screen.queryByText("Loading…")).toBeNull();
  };
  drawnOnce();
  for (const answered of [opening, taking, reading]) {
    await turned(answered.go);
    await settled();
    drawnOnce();
  }
  expect(turn).not.toBe("");
  expect(composerDrawn().value).toBe("");
  styleless();
});

function unhostedServed(): typeof fetch {
  const served = threadServed([]);
  return ((url: string, init?: { readonly method?: string }) =>
    init?.method === "POST" && url.endsWith("/threads")
      ? Promise.resolve(
          answer({ error: { code: "HostedRunsNotGranted" } }, 403),
        )
      : served(url, init)) as unknown as typeof fetch;
}

function heldBox(): HTMLTextAreaElement {
  return screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
}

test("a first message the hosted grant refuses stays in the box, read-only, over the refusal", async () => {
  await mounted(viewportDeskEm, unhostedServed());
  fireEvent.change(composerDrawn(), { target: { value: "hello" } });
  await turned(() => {
    screen.getByRole("button", { name: "Send" }).click();
  });
  await settled();
  expect(heldBox().value).toBe("hello");
  expect(heldBox().readOnly).toBe(true);
  expect(
    within(screen.getByRole("region", { name: "Conversation" })).getByText(
      "Needs hosted runs",
    ),
  ).toBeTruthy();
  styleless();
});

test("New the hosted grant refuses puts the refusal where the composer was", async () => {
  await mounted(viewportDeskEm, unhostedServed());
  await pressed("New");
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
  expect(screen.getByText("Needs hosted runs")).toBeTruthy();
  styleless();
});

function postsNamed(posts: readonly string[]): readonly string[] {
  return posts.map((url) => (url.endsWith("/close") ? "close" : "open"));
}

function heldThreadServed(
  posts: string[],
  open: () => Promise<unknown>,
  keys: string[] = [],
): typeof fetch {
  const served = threadServed([
    threadEntry({ session: openedSession, owner: "geoff", mine: true }),
  ]);
  return ((
    url: string,
    init?: { readonly method?: string; readonly body?: string },
  ) => {
    if (init?.method !== "POST") return served(url, init);
    posts.push(url);
    if (!url.endsWith("/threads")) return served(url, init);
    const asked = JSON.parse(init.body ?? "null") as { readonly key: string };
    keys.push(asked.key);
    return open();
  }) as unknown as typeof fetch;
}

function anotherOpened(): Promise<unknown> {
  return Promise.resolve(
    answer(threadEntry({ session: openedSession, owner: "geoff", mine: true })),
  );
}

test("New beside a thread of the reader's own opens another and closes none", async () => {
  const posts: string[] = [];
  await mounted(viewportDeskEm, heldThreadServed(posts, anotherOpened));
  await pressed("New");
  expect(postsNamed(posts)).toStrictEqual(["open"]);
  styleless();
});

test("New pressed again after a failed open asks under the same key, and after an opened one under another", async () => {
  const posts: string[] = [];
  const keys: string[] = [];
  const answers = [
    () => Promise.resolve(answer({ error: { code: "Unavailable" } }, 500)),
    anotherOpened,
    anotherOpened,
  ];
  await mounted(
    viewportDeskEm,
    heldThreadServed(
      posts,
      () => (answers[keys.length - 1] ?? anotherOpened)(),
      keys,
    ),
  );
  await pressed("New");
  await pressed("New");
  await pressed("New");
  expect(keys).toHaveLength(3);
  expect(keys[1], "a retried open minted a fresh key").toBe(keys[0]);
  expect(keys[2], "a start after an opened one reused its key").not.toBe(
    keys[1],
  );
  styleless();
});

test("New pressed after a lost answer, with the pane collapsed and expanded between, asks under the same key", async () => {
  const posts: string[] = [];
  const keys: string[] = [];
  await mounted(
    viewportDeskEm,
    heldThreadServed(
      posts,
      () =>
        keys.length === 1
          ? Promise.reject(new TypeError("the answer was lost"))
          : anotherOpened(),
      keys,
    ),
  );
  await pressed("New");
  await pressed("Collapse");
  await pressed("Expand chat");
  await pressed("New");
  expect(keys).toHaveLength(2);
  expect(keys[1], "the pane brought back minted a fresh key").toBe(keys[0]);
  styleless();
});

test("an open that answers while the pane is collapsed is drawn when expanded, and the next New asks under another key", async () => {
  const opening = heldBack();
  const keys: string[] = [];
  const served = threadServed([]);
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string; readonly body?: string },
  ) => {
    if (init?.method !== "POST") return served(url, init);
    const asked = JSON.parse(init.body ?? "null") as { readonly key: string };
    keys.push(asked.key);
    return keys.length === 1
      ? opening.let.then(() => served(url, init))
      : served(url, init);
  }) as unknown as typeof fetch);
  await pressed("New");
  await pressed("Collapse");
  await turned(opening.go);
  await settled();
  await pressed("Expand chat");
  expect(screen.getByRole("region", { name: "Conversation" })).toBeDefined();
  expect(composerDrawn()).toBeDefined();
  await pressed("New");
  expect(keys).toHaveLength(2);
  expect(keys[1], "the open that answered left its key standing").not.toBe(
    keys[0],
  );
  styleless();
});

test("New the door refuses at the reader's thread limit says so", async () => {
  const posts: string[] = [];
  await mounted(
    viewportDeskEm,
    heldThreadServed(posts, () =>
      Promise.resolve(
        answer({ error: { code: "ThreadLimitReached" }, threadsMax: 2 }, 409),
      ),
    ),
  );
  await pressed("New");
  expect(postsNamed(posts)).toStrictEqual(["open"]);
  expect(screen.getByText("Refused · Chat limit reached")).toBeTruthy();
  styleless();
});

test("New the hosted grant refuses closes nothing, and the refusal is drawn", async () => {
  const posts: string[] = [];
  await mounted(
    viewportDeskEm,
    heldThreadServed(posts, () =>
      Promise.resolve(answer({ error: { code: "HostedRunsNotGranted" } }, 403)),
    ),
  );
  await pressed("New");
  expect(postsNamed(posts)).toStrictEqual(["open"]);
  expect(screen.getByText("Needs hosted runs")).toBeTruthy();
  styleless();
});

async function commanded(text: string): Promise<void> {
  const box = composerDrawn();
  fireEvent.change(box, { target: { value: text } });
  box.setSelectionRange(text.length, text.length);
  fireEvent.select(box);
  await settled();
  await turned(() => {
    fireEvent.keyDown(box, { key: "Enter" });
  });
  await settled();
}

function commandSaid(): string {
  const said = within(conversationRegion())
    .getAllByRole("status")
    .find((line) => (line.textContent ?? "").startsWith("/"));
  if (said === undefined) throw new Error("no command said anything");
  return said.textContent ?? "";
}

function heldClosedServed(
  posts: string[],
  open: () => Promise<unknown>,
  close: () => Promise<unknown>,
): typeof fetch {
  const served = heldThreadServed(posts, open);
  return ((url: string, init?: { readonly method?: string }) => {
    if (init?.method !== "POST" || !url.endsWith("/close"))
      return served(url, init);
    posts.push(url);
    return close();
  }) as unknown as typeof fetch;
}

function closeDone(): Promise<unknown> {
  return Promise.resolve(
    answer(
      threadEntry({
        session: openedSession,
        owner: "geoff",
        mine: true,
        state: "Closed",
      }),
    ),
  );
}

test("/clear closes the reader's thread and only then opens another, and sends nothing", async () => {
  const posts: string[] = [];
  const closing = heldBack();
  await mounted(
    viewportDeskEm,
    heldClosedServed(posts, anotherOpened, () => closing.let.then(closeDone)),
  );
  await commanded("/clear");
  expect(postsNamed(posts), "an open asked before the close answered").toEqual([
    "close",
  ]);
  await turned(closing.go);
  await settled();
  expect(postsNamed(posts)).toStrictEqual(["close", "open"]);
  expect(
    posts.some((url) => url.endsWith("/messages")),
    "/clear was sent to the agent",
  ).toBe(false);
  styleless();
});

test("/clear whose close is refused opens nothing, and says the refusal over the box", async () => {
  const posts: string[] = [];
  await mounted(
    viewportDeskEm,
    heldClosedServed(posts, anotherOpened, () =>
      Promise.resolve(answer({ error: { code: "Conflict" } }, 409)),
    ),
  );
  await commanded("/clear");
  expect(postsNamed(posts)).toStrictEqual(["close"]);
  expect(commandSaid()).toBe("/clear·Refused · Conflict");
  styleless();
});

async function clearedWhileOpening(
  first: () => Promise<void>,
): Promise<readonly (readonly string[])[]> {
  const posts: string[] = [];
  const opening = heldBack();
  await mounted(
    viewportDeskEm,
    heldClosedServed(posts, () => opening.let.then(anotherOpened), closeDone),
  );
  await first();
  await commanded("/clear");
  expect(commandSaid()).toBe("/clear·A chat is already starting");
  const held = postsNamed(posts);
  await turned(opening.go);
  await settled();
  return [held, postsNamed(posts)];
}

test("/clear while /clear's start is on its way closes and opens nothing more", async () => {
  expect(await clearedWhileOpening(() => commanded("/clear"))).toStrictEqual([
    ["close", "open"],
    ["close", "open"],
  ]);
  styleless();
});

test("/clear while New's start is on its way closes and opens nothing", async () => {
  expect(await clearedWhileOpening(() => pressed("New"))).toStrictEqual([
    ["open"],
    ["open"],
  ]);
  styleless();
});

async function mountedPostsRecorded(
  served: typeof fetch,
): Promise<readonly string[]> {
  const posts: string[] = [];
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) => {
    if (init?.method === "POST") posts.push(url);
    return served(url, init);
  }) as unknown as typeof fetch);
  return posts;
}

test("/clear in the box of a reader with no thread opens nothing, and sends nothing", async () => {
  const posts = await mountedPostsRecorded(threadServed([]));
  await commanded("/clear");
  expect(posts).toStrictEqual([]);
  expect(commandSaid()).toBe("/clear·No chat to clear");
  styleless();
});

test("/clear while the reader's thread answers closes nothing, and says why", async () => {
  const posts = await mountedPostsRecorded(answeringThreadServed());
  await commanded("/clear");
  expect(posts).toStrictEqual([]);
  expect(commandSaid()).toBe("/clear·Chat is answering");
  styleless();
});

function pagedThreadServed(): typeof fetch {
  const served = placedServed(
    threadServed([
      threadEntry({ session: openedSession, owner: "geoff", mine: true }),
    ]),
    { thread: "Pool" },
  );
  return ((url: string, init?: { readonly method?: string }) => {
    if (
      init?.method === "POST" ||
      !url.includes(`/threads/${openedSession}`) ||
      url.includes("/transcript")
    )
      return served(url, init);
    const older = url.includes("before=1");
    return Promise.resolve(
      answer(
        threadBody({
          session: openedSession,
          streamless: true,
          turns: [
            threadTurn({
              turn: older ? "thread-turn-1" : "thread-turn-2",
              ordinal: older ? 1 : 2,
              model: older ? "claude-sonnet-4" : "claude-opus-4",
              tokens: 1_000,
              costMicros: 10_000,
              durationMs: 2_000,
            }),
          ],
          ...(older ? {} : { nextBefore: 1 }),
        }),
      ),
    );
  }) as unknown as typeof fetch;
}

test("/status says the thread's standing, where it runs and its model, and sends nothing", async () => {
  const posts: string[] = [];
  const served = pagedThreadServed();
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) => {
    if (init?.method === "POST") posts.push(url);
    return served(url, init);
  }) as unknown as typeof fetch);
  await commanded("/status");
  const said = commandSaid();
  for (const word of ["Chat Open", "Runs on Runners", "Model claude-opus-4"])
    expect(said).toContain(word);
  expect(posts).toStrictEqual([]);
  styleless();
});

test("/usage sums every page of the thread's turns", async () => {
  await mounted(viewportDeskEm, pagedThreadServed());
  await commanded("/usage");
  expect(commandSaid()).toBe("/usage·2 turns·2.0k tok·$0.02·4s");
  styleless();
});

function grantedLaterServed(listed: readonly unknown[]): {
  readonly served: typeof fetch;
  readonly grant: () => void;
} {
  const served = threadServed(listed);
  let granted = false;
  return {
    served: ((url: string, init?: { readonly method?: string }) =>
      !granted && init?.method === "POST" && url.endsWith("/threads")
        ? Promise.resolve(
            answer({ error: { code: "HostedRunsNotGranted" } }, 403),
          )
        : served(url, init)) as unknown as typeof fetch,
    grant: () => {
      granted = true;
    },
  };
}

async function grantedAfterRefusal(listed: readonly unknown[]): Promise<void> {
  const server = grantedLaterServed(listed);
  await mounted(
    viewportDeskEm,
    placedServed(server.served, { thread: "InCluster" }),
  );
  await pressed("New");
  expect(screen.getByText("Needs hosted runs")).toBeTruthy();
  server.grant();
  await pressed("New");
  expect(screen.queryAllByText("Needs hosted runs")).toStrictEqual([]);
  styleless();
}

test("New after the grant is given leaves no refusal standing, with no thread held", async () => {
  await grantedAfterRefusal([]);
});

test("New after the grant is given leaves no refusal standing, with a thread held", async () => {
  await grantedAfterRefusal([
    threadEntry({ session: openedSession, owner: "geoff", mine: true }),
  ]);
});

test("a message to a held thread the hosted grant refuses stays in the box, read-only, over the refusal", async () => {
  const served = threadServed([
    threadEntry({ session: openedSession, owner: "geoff", mine: true }),
  ]);
  let sends = 0;
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) => {
    if (init?.method !== "POST" || !url.endsWith("/messages"))
      return served(url, init);
    sends += 1;
    return Promise.resolve(
      answer({ error: { code: "HostedRunsNotGranted" } }, 403),
    );
  }) as unknown as typeof fetch);
  fireEvent.change(composerDrawn(), { target: { value: "hello" } });
  await turned(() => {
    screen.getByRole("button", { name: "Send" }).click();
  });
  await settled();
  expect(heldBox().value).toBe("hello");
  expect(heldBox().readOnly).toBe(true);
  expect(screen.getByText("Needs hosted runs")).toBeTruthy();
  expect(screen.queryByText("Closed")).toBeNull();
  await turned(() => {
    fireEvent.keyDown(heldBox(), { key: "Enter" });
  });
  await settled();
  expect(sends, "a held box sent its message again").toBe(1);
  styleless();
});

test("the bar's places are Tickets and Epics, with the Inbox beside the account menu", async () => {
  await mounted(viewportDeskEm);
  const bar = navDrawn() ?? document.body;
  expect(
    within(bar)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toStrictEqual(["Tickets", "Epics"]);
  expect(screen.getByRole("link", { name: "Inbox" })).toBeTruthy();
  styleless();
});

function grantReadServed(
  granted: boolean,
  listed: readonly unknown[],
  state: "Open" | "Orphaned" = "Open",
): typeof fetch {
  const served = threadServed(listed);
  return ((url: string, init?: { readonly method?: string }) => {
    if (url.endsWith("/hosted-runs"))
      return Promise.resolve(answer({ granted }));
    if (url.endsWith(`/threads/${openedSession}`) && init?.method !== "POST")
      return Promise.resolve(
        answer(
          threadBody({
            session: openedSession,
            streamless: true,
            turns: [],
            state,
          }),
        ),
      );
    return served(url, init);
  }) as unknown as typeof fetch;
}

test("a reader the tenant grants no hosted runs is told so where the composer would be, before typing", async () => {
  await mounted(viewportDeskEm, grantReadServed(false, []));
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
  const conversation = within(
    screen.getByRole("region", { name: "Conversation" }),
  );
  expect(conversation.getByText("Needs hosted runs")).toBeTruthy();
  expect(conversation.getByText("· Granted by the operator")).toBeTruthy();
  styleless();
});

test("a reader the tenant grants hosted runs is offered the composer", async () => {
  await mounted(viewportDeskEm, grantReadServed(true, []));
  expect(composerDrawn()).toBeTruthy();
  expect(screen.queryByText("Needs hosted runs")).toBeNull();
  styleless();
});

test("a held thread's box takes nothing where the grant is read as not given, and says so once", async () => {
  await mounted(
    viewportDeskEm,
    grantReadServed(false, [
      threadEntry({ session: openedSession, owner: "geoff", mine: true }),
    ]),
  );
  expect(heldBox().readOnly).toBe(true);
  expect(
    within(screen.getByRole("region", { name: "Conversation" })).getByText(
      "Needs hosted runs",
    ),
  ).toBeTruthy();
  expect(screen.getAllByText("Needs hosted runs")).toHaveLength(1);
  styleless();
});

test("a held thread that takes no messages has the grant said beside New", async () => {
  await mounted(
    viewportDeskEm,
    grantReadServed(
      false,
      [
        threadEntry({
          session: openedSession,
          owner: "geoff",
          mine: true,
          state: "Orphaned",
        }),
      ],
      "Orphaned",
    ),
  );
  const conversation = within(
    screen.getByRole("region", { name: "Conversation" }),
  );
  expect(conversation.getByText("Closed")).toBeTruthy();
  expect(conversation.queryByText("Needs hosted runs")).toBeNull();
  expect(screen.getAllByText("Needs hosted runs")).toHaveLength(1);
  styleless();
});

function placedServed(
  served: typeof fetch,
  placement: Parameters<typeof sessionPlacementBody>[0],
): typeof fetch {
  return ((url: string, init?: { readonly method?: string }) =>
    url.endsWith("/session-placement")
      ? Promise.resolve(answer(sessionPlacementBody(placement)))
      : served(url, init)) as unknown as typeof fetch;
}

function conversationRegion(): HTMLElement {
  return screen.getByRole("region", { name: "Conversation" });
}

test("a reader without the hosted grant is offered the composer where threads run on runners", async () => {
  await mounted(
    viewportDeskEm,
    placedServed(grantReadServed(false, []), { thread: "Pool" }),
  );
  expect(composerDrawn()).toBeTruthy();
  expect(screen.queryByText("Needs hosted runs")).toBeNull();
  styleless();
});

test("a reader without the hosted grant is told so where threads run hosted", async () => {
  await mounted(
    viewportDeskEm,
    placedServed(grantReadServed(false, []), { thread: "InCluster" }),
  );
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
  expect(
    within(conversationRegion()).getByText("Needs hosted runs"),
  ).toBeTruthy();
  styleless();
});

test.each([
  ["Unregistered", "No chat host"],
  ["Offline", "Chat host offline"],
] as const)(
  "a reader whose runner is %s is told %s under a composer that still takes text",
  async (mine, said) => {
    await mounted(
      viewportDeskEm,
      placedServed(grantReadServed(false, []), { thread: "Pool", mine }),
    );
    expect(heldBox().readOnly).toBe(false);
    expect(within(conversationRegion()).getByText(said)).toBeTruthy();
    styleless();
  },
);

test("a reader with no chat host is pointed at their own runners' page", async () => {
  await mounted(
    viewportDeskEm,
    placedServed(grantReadServed(true, []), {
      thread: "Pool",
      mine: "Unregistered",
    }),
  );
  expect(
    within(conversationRegion()).getByRole("link", {
      name: "Personal runners",
    }),
  ).toBeTruthy();
  styleless();
});

test("a held thread that takes no messages points a reader with no runner at their own runner's page", async () => {
  await mounted(
    viewportDeskEm,
    placedServed(
      grantReadServed(
        true,
        [
          threadEntry({
            session: openedSession,
            owner: "geoff",
            mine: true,
            state: "Orphaned",
          }),
        ],
        "Orphaned",
      ),
      { thread: "Pool", mine: "Unregistered" },
    ),
  );
  const conversation = within(conversationRegion());
  expect(conversation.getByText("Closed")).toBeTruthy();
  expect(conversation.queryByText("No chat host")).toBeNull();
  expect(screen.getByRole("link", { name: "Personal runners" })).toBeTruthy();
  styleless();
});

test("a reader whose runner is live is told nothing about it", async () => {
  await mounted(
    viewportDeskEm,
    placedServed(grantReadServed(false, []), { thread: "Pool", mine: "Live" }),
  );
  expect(screen.queryByText("No chat host")).toBeNull();
  expect(screen.queryByText("Chat host offline")).toBeNull();
  styleless();
});

async function sentRefusedNoRunner(
  door: "/threads" | "/messages",
): Promise<void> {
  const served = threadServed(
    door === "/messages"
      ? [threadEntry({ session: openedSession, owner: "geoff", mine: true })]
      : [],
  );
  await mounted(
    viewportDeskEm,
    placedServed(
      ((url: string, init?: { readonly method?: string }) =>
        init?.method === "POST" && url.endsWith(door)
          ? Promise.resolve(answer({ error: { code: "NoRunner" } }, 403))
          : served(url, init)) as unknown as typeof fetch,
      { thread: "Pool", mine: "Live" },
    ),
  );
  await helloSent();
}

async function helloSent(): Promise<void> {
  fireEvent.change(composerDrawn(), { target: { value: "hello" } });
  await turned(() => {
    screen.getByRole("button", { name: "Send" }).click();
  });
  await settled();
}

test("a message the door refuses for no runner stays in the box, which still takes text", async () => {
  await sentRefusedNoRunner("/messages");
  expect(heldBox().value).toBe("hello");
  expect(heldBox().readOnly).toBe(false);
  expect(within(conversationRegion()).getByText("No chat host")).toBeTruthy();
  styleless();
});

test("New the door refuses for no runner closes nothing, and the box says so", async () => {
  const posts: string[] = [];
  let mine: "Live" | "Unregistered" = "Live";
  const served = heldThreadServed(posts, () =>
    Promise.resolve(answer({ error: { code: "NoRunner" } }, 403)),
  );
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) =>
    url.endsWith("/session-placement")
      ? Promise.resolve(answer(sessionPlacementBody({ thread: "Pool", mine })))
      : served(url, init)) as unknown as typeof fetch);
  expect(screen.queryByText("No chat host")).toBeNull();
  mine = "Unregistered";
  await pressed("New");
  expect(postsNamed(posts)).toStrictEqual(["open"]);
  expect(within(conversationRegion()).getByText("No chat host")).toBeTruthy();
  expect(screen.queryByText(/^Refused/u)).toBeNull();
  styleless();
});

async function placementReread(client: QueryClient): Promise<void> {
  await turned(() => {
    void client.invalidateQueries({
      queryKey: sessionPlacementQuery(atlas).queryKey,
    });
  });
  await settled();
}

interface PaneMoving {
  thread: "Pool" | "InCluster" | undefined;
  refusing: "/threads" | "/messages" | undefined;
}

function movingServed(moving: PaneMoving, served: typeof fetch): typeof fetch {
  return ((url: string, init?: { readonly method?: string }) => {
    if (url.endsWith("/session-placement"))
      return Promise.resolve(
        moving.thread === undefined
          ? answer({ error: { code: "Unavailable" } }, 500)
          : answer(sessionPlacementBody({ thread: moving.thread })),
      );
    if (
      moving.refusing !== undefined &&
      init?.method === "POST" &&
      url.endsWith(moving.refusing)
    )
      return Promise.resolve(
        answer({ error: { code: "HostedRunsNotGranted" } }, 403),
      );
    return served(url, init);
  }) as unknown as typeof fetch;
}

test("a message the hosted grant refuses where the read said runners is held until runners are read again", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const moving: PaneMoving = { thread: "Pool", refusing: "/messages" };
  await mounted(
    viewportDeskEm,
    movingServed(
      moving,
      threadServed([
        threadEntry({ session: openedSession, owner: "geoff", mine: true }),
      ]),
    ),
    client,
  );
  moving.thread = "InCluster";
  await helloSent();
  expect(heldBox().readOnly).toBe(true);
  expect(
    within(conversationRegion()).getByText("Needs hosted runs"),
  ).toBeTruthy();
  expect(client.getQueryData(hostedRunsQuery(atlas).queryKey)).toStrictEqual({
    granted: false,
  });
  moving.thread = "Pool";
  moving.refusing = undefined;
  await placementReread(client);
  expect(heldBox().readOnly).toBe(false);
  expect(heldBox().value).toBe("hello");
  styleless();
});

test("a first message the hosted grant refuses where the read said runners stays held", async () => {
  const moving: PaneMoving = { thread: "Pool", refusing: "/threads" };
  await mounted(
    viewportDeskEm,
    movingServed(moving, grantReadServed(false, [])),
  );
  moving.thread = "InCluster";
  await helloSent();
  expect(heldBox().value).toBe("hello");
  expect(heldBox().readOnly).toBe(true);
  expect(
    within(conversationRegion()).getByText("Needs hosted runs"),
  ).toBeTruthy();
  styleless();
});

test.each([
  ["a message", "/messages", true],
  ["a first message", "/threads", false],
] as const)(
  "%s the hosted grant refuses while the placement reads fail stays held",
  async (_said, refusing, held) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const moving: PaneMoving = { thread: "Pool", refusing };
    await mounted(
      viewportDeskEm,
      movingServed(moving, grantReadServed(false, ownThread(held))),
      client,
    );
    moving.thread = undefined;
    await helloSent();
    await placementReread(client);
    expect(heldBox().value).toBe("hello");
    expect(heldBox().readOnly).toBe(true);
    moving.thread = "Pool";
    moving.refusing = undefined;
    await placementReread(client);
    expect(heldBox().readOnly).toBe(false);
    expect(heldBox().value).toBe("hello");
    styleless();
  },
);

function ownThread(held: boolean): readonly unknown[] {
  return held
    ? [threadEntry({ session: openedSession, owner: "geoff", mine: true })]
    : [];
}

async function typedUnhosted(
  held: boolean,
  moving: PaneMoving,
): Promise<QueryClient> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await mounted(
    viewportDeskEm,
    movingServed(moving, grantReadServed(false, ownThread(held))),
    client,
  );
  fireEvent.change(composerDrawn(), { target: { value: "hello" } });
  return client;
}

test.each([
  ["with a thread", true],
  ["before a thread", false],
] as const)(
  "a placement poll that fails keeps the composer on runners without the grant (%s)",
  async (_said, held) => {
    const moving: PaneMoving = { thread: "Pool", refusing: undefined };
    const client = await typedUnhosted(held, moving);
    moving.thread = undefined;
    await placementReread(client);
    expect(screen.queryByText("Needs hosted runs")).toBeNull();
    expect(heldBox().readOnly).toBe(false);
    expect(heldBox().value).toBe("hello");
    styleless();
  },
);

test.each([
  ["with a thread", true],
  ["before a thread", false],
] as const)(
  "a route read as hosted under typed text holds it read-only (%s)",
  async (_said, held) => {
    const moving: PaneMoving = { thread: "Pool", refusing: undefined };
    const client = await typedUnhosted(held, moving);
    moving.thread = "InCluster";
    await placementReread(client);
    expect(heldBox().value).toBe("hello");
    expect(heldBox().readOnly).toBe(true);
    expect(
      within(conversationRegion()).getByText("Needs hosted runs"),
    ).toBeTruthy();
    styleless();
  },
);

test.each([
  ["a message", "/messages", true],
  ["a first message", "/threads", false],
] as const)(
  "%s the hosted grant refuses after a poll landed mid-send stays held",
  async (_said, refusing, held) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let refuses = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      refuses = resolve;
    });
    const moving: PaneMoving = { thread: "Pool", refusing };
    const served = movingServed(
      moving,
      grantReadServed(false, ownThread(held)),
    );
    await mounted(
      viewportDeskEm,
      ((url: string, init?: { readonly method?: string }) =>
        init?.method === "POST" && url.endsWith(refusing)
          ? gate.then(() => served(url, init))
          : served(url, init)) as unknown as typeof fetch,
      client,
    );
    fireEvent.change(composerDrawn(), { target: { value: "hello" } });
    await turned(() => {
      screen.getByRole("button", { name: "Send" }).click();
    });
    await placementReread(client);
    moving.thread = undefined;
    await turned(refuses);
    await settled();
    await placementReread(client);
    expect(heldBox().value).toBe("hello");
    expect(heldBox().readOnly).toBe(true);
    styleless();
  },
);

test.each([
  ["a message", "/messages", true],
  ["a first message", "/threads", false],
] as const)(
  "%s the hosted grant refuses gives way to its re-read saying runners",
  async (_said, refusing, held) => {
    const moving: PaneMoving = { thread: "Pool", refusing };
    await mounted(
      viewportDeskEm,
      movingServed(moving, grantReadServed(false, ownThread(held))),
    );
    await helloSent();
    expect(heldBox().value).toBe("hello");
    expect(heldBox().readOnly).toBe(false);
    styleless();
  },
);

test("a first message the hosted grant refuses has every screen read the grant as withheld", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const moving: PaneMoving = { thread: "Pool", refusing: "/threads" };
  await mounted(viewportDeskEm, movingServed(moving, threadServed([])), client);
  await helloSent();
  expect(client.getQueryData(hostedRunsQuery(atlas).queryKey)).toStrictEqual({
    granted: false,
  });
  styleless();
});

test.each([
  ["with a thread", true],
  ["before a thread", false],
] as const)(
  "New the hosted grant refuses while the placement reads fail says so (%s)",
  async (_said, held) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const moving: PaneMoving = { thread: "Pool", refusing: "/threads" };
    await mounted(
      viewportDeskEm,
      movingServed(moving, grantReadServed(false, ownThread(held))),
      client,
    );
    moving.thread = undefined;
    await pressed("New");
    expect(screen.getAllByText("Needs hosted runs")).toHaveLength(1);
    moving.thread = "Pool";
    moving.refusing = undefined;
    await placementReread(client);
    expect(screen.queryByText("Needs hosted runs")).toBeNull();
    styleless();
  },
);

test("New that opens after one refused for the grant drops what that one met", async () => {
  const moving: PaneMoving = { thread: "Pool", refusing: "/threads" };
  await mounted(
    viewportDeskEm,
    movingServed(moving, grantReadServed(false, [])),
  );
  moving.thread = undefined;
  await pressed("New");
  expect(screen.getByText("Needs hosted runs")).toBeTruthy();
  moving.refusing = undefined;
  await pressed("New");
  expect(screen.queryByText("Needs hosted runs")).toBeNull();
  styleless();
});

test("a route read as hosted under an emptied box draws the grant in its place", async () => {
  const moving: PaneMoving = { thread: "Pool", refusing: undefined };
  const client = await typedUnhosted(false, moving);
  fireEvent.change(composerDrawn(), { target: { value: "" } });
  moving.thread = "InCluster";
  await placementReread(client);
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
  expect(
    within(conversationRegion()).getByText("Needs hosted runs"),
  ).toBeTruthy();
  styleless();
});

test("New the hosted grant refuses where the read said runners reads the placement again", async () => {
  let thread: "Pool" | "InCluster" = "Pool";
  const served = heldThreadServed([], () =>
    Promise.resolve(answer({ error: { code: "HostedRunsNotGranted" } }, 403)),
  );
  await mounted(viewportDeskEm, ((
    url: string,
    init?: { readonly method?: string },
  ) => {
    if (url.endsWith("/hosted-runs"))
      return Promise.resolve(answer({ granted: false }));
    if (url.endsWith("/session-placement"))
      return Promise.resolve(answer(sessionPlacementBody({ thread })));
    return served(url, init);
  }) as unknown as typeof fetch);
  expect(heldBox().readOnly).toBe(false);
  thread = "InCluster";
  await pressed("New");
  expect(heldBox().readOnly).toBe(true);
  expect(screen.getAllByText("Needs hosted runs")).toHaveLength(1);
  styleless();
});

function lastWord(): string | undefined {
  return Array.from(
    conversationRegion().querySelectorAll(".conversation-meta p [data-word]"),
    (status) => status.textContent,
  ).at(-1);
}

async function waitedWord(): Promise<string | undefined> {
  await act(() => vi.advanceTimersByTimeAsync(conversationWaitWordAfterMs));
  return lastWord();
}

test.each([
  ["Offline", "Pool", "Waiting", "Waiting"],
  ["Unregistered", "Pool", "Waiting", "Waiting"],
  ["Live", "Pool", "", "Queued"],
  ["Offline", "InCluster", "", "Queued"],
] as const)(
  "a queued turn with the reader's runner %s on %s reads %j at once and %s once it has lasted",
  async (mine, thread, atOnce, lasted) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await mounted(
      viewportDeskEm,
      placedServed(answeringThreadServed(), { thread, mine }),
    );
    expect(lastWord()).toBe(atOnce);
    expect(
      conversationRegion().querySelectorAll(".conversation-waiting-engine"),
    ).toHaveLength(1);
    expect(await waitedWord()).toBe(lasted);
    styleless();
  },
);

test("another member's queued turn reads Queued whatever the reader's runner", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await mounted(
    viewportDeskEm,
    placedServed(
      ((url: string) => {
        if (url.includes(`/threads/${threadOtherSession}/transcript`))
          return Promise.resolve(answer(threadTranscriptPage(0)));
        if (url.includes(`/threads/${threadOtherSession}`))
          return Promise.resolve(
            answer(
              threadBody({
                session: threadOtherSession,
                mine: false,
                owner: "ada",
                turns: [threadTurn({ turn: "thread-turn-1", state: "Queued" })],
              }),
            ),
          );
        if (url.includes("/threads"))
          return Promise.resolve(
            answer({
              threads: [threadEntry({ session: threadOtherSession })],
            }),
          );
        return Promise.resolve(shellRoute(url));
      }) as unknown as typeof fetch,
      { thread: "Pool", mine: "Offline" },
    ),
  );
  await chatPaneHistoryChosen(/^New chat,/);
  expect(await waitedWord()).toBe("Queued");
  expect(screen.queryByText("Waiting")).toBeNull();
  styleless();
});

test("a first message whose open the door refuses for no runner stays in the box, which says so", async () => {
  await sentRefusedNoRunner("/threads");
  expect(heldBox().value).toBe("hello");
  expect(heldBox().readOnly).toBe(false);
  expect(within(conversationRegion()).getByText("No chat host")).toBeTruthy();
  expect(screen.queryByText(/^Refused/u)).toBeNull();
  styleless();
});

test("editing a message the door refused for no runner takes the refusal away", async () => {
  await sentRefusedNoRunner("/messages");
  expect(within(conversationRegion()).getByText("No chat host")).toBeTruthy();
  await turned(() => {
    fireEvent.change(composerDrawn(), { target: { value: "hello again" } });
  });
  expect(screen.queryByText("No chat host")).toBeNull();
  styleless();
});

test.each([
  ["on runners", "Pool"],
  ["before the route is read", undefined],
] as const)(
  "a thread opened %s does not take the grant as given",
  async (_said, opened) => {
    const moving: PaneMoving = {
      thread: opened === undefined ? undefined : "InCluster",
      refusing: "/threads",
    };
    const served = movingServed(moving, threadServed([]));
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await mounted(
      viewportDeskEm,
      ((url: string, init?: { readonly method?: string }) =>
        url.endsWith("/hosted-runs")
          ? new Promise(() => undefined)
          : served(url, init)) as unknown as typeof fetch,
      client,
    );
    await pressed("New");
    expect(screen.getByText("Needs hosted runs")).toBeTruthy();
    moving.thread = opened;
    moving.refusing = undefined;
    await placementReread(client);
    await pressed("New");
    moving.thread = "InCluster";
    await placementReread(client);
    expect(heldBox().readOnly).toBe(true);
    expect(
      within(conversationRegion()).getByText("Needs hosted runs"),
    ).toBeTruthy();
    styleless();
  },
);

test("a page's own bar content is drawn in a row of its own", async () => {
  pageDrawn = () => (
    <TopBarSlot>
      <span>ticket 44</span>
    </TopBarSlot>
  );
  await mounted(viewportDeskEm);
  expect(screen.getByText("ticket 44")).toBeDefined();
  styleless();
});

test("a page that hands the shell no details gets no toggle", async () => {
  pageDrawn = () => <p>page</p>;
  await mounted(viewportDeskEm);
  expect(screen.queryByRole("button", { name: "Details" })).toBeNull();
  styleless();
});

test("the page column only stretches its wrapper for a page that fills it", async () => {
  pageDrawn = () => <p>page</p>;
  await mounted(viewportDeskEm);
  const wrapper = screen.getByText("page").parentElement;
  expect(wrapper?.className).toContain("self-start");
  expect(wrapper?.className).toContain("has-[[data-fills-page]]:self-stretch");
  expect(wrapper?.className).toContain("has-[[data-fills-page]]:max-w-none");
  expect(wrapper?.className).toContain("has-[[data-fills-page]]:p-0");
  expect(wrapper?.className).toContain("has-[[data-fills-page]]:w-full");
  styleless();
});

test("the details are a container, so a sheet in them lays out at the aside's width", async () => {
  pageDrawn = () => (
    <DetailsSlot openFirst>
      <p>aside</p>
    </DetailsSlot>
  );
  await mounted(viewportDeskEm, undefined, undefined, {
    columnEm: viewportColumnAsideEm,
  });
  expect(screen.getByText("aside").parentElement?.className).toContain(
    "@container",
  );
  styleless();
});

test("where the pages' column holds the details beside the page they open there", async () => {
  pageDrawn = () => (
    <>
      <p>page</p>
      <DetailsSlot openFirst>
        <p>aside</p>
      </DetailsSlot>
    </>
  );
  await mounted(viewportDeskEm - 1, undefined, undefined, {
    columnEm: viewportColumnAsideEm,
  });
  expect(screen.getByText("page")).toBeDefined();
  expect(screen.getByText("aside")).toBeDefined();
  await pressed("Details");
  expect(screen.queryByText("aside")).toBeNull();
  expect(screen.getByText("page")).toBeDefined();
  styleless();
});

test("where the pages' column cannot hold them the details take the middle from the page, however wide the viewport", async () => {
  pageDrawn = () => (
    <>
      <p>page</p>
      <DetailsSlot openFirst>
        <p>aside</p>
      </DetailsSlot>
    </>
  );
  await mounted(viewportDeskEm * 2, undefined, undefined, {
    columnEm: viewportColumnAsideEm - 1,
  });
  expect(screen.queryByText("aside")).toBeNull();
  expect(screen.getByText("page")).toBeDefined();
  await pressed("Details");
  expect(screen.getByText("aside")).toBeDefined();
  const hiddenScroller = screen.getByText("page").closest("[hidden]");
  expect(hiddenScroller).not.toBeNull();
  expect(hiddenScroller?.className ?? "").not.toContain("grid");
  styleless();
});

test("details the reader closed stay closed through a drag that narrows the column and widens it again", async () => {
  pageDrawn = () => (
    <>
      <p>page</p>
      <DetailsSlot openFirst>
        <p>aside</p>
      </DetailsSlot>
    </>
  );
  await mounted(viewportDeskEm + 20);
  expect(screen.getByText("aside")).toBeDefined();
  await pressed("Details");
  expect(screen.queryByText("aside")).toBeNull();
  await edgeDragged(-20);
  await edgeDragged(20);
  expect(screen.queryByText("aside")).toBeNull();
  expect(screen.getByText("page")).toBeDefined();
  styleless();
});

const heldOwn = threadEntry({
  session: openedSession,
  owner: "geoff",
  mine: true,
  title: "held",
});

async function offeredToChange(): Promise<Record<string, boolean>> {
  const named = (role: string, name: string): boolean =>
    screen.queryByRole(role, { name }) !== null;
  const offered = {
    new: named("button", "New"),
    box: named("textbox", "Message"),
  };
  const items = await chatPaneMenuOffers();
  return {
    ...offered,
    rename: items.includes("Rename"),
    close: items.includes("Close"),
  };
}

function viewOnlySaid(within_: HTMLElement | null): number {
  return within(within_ ?? document.body).queryAllByText("View only").length;
}

test("a reader who may not mutate is told View only once in the bar and once where the first message would be typed", async () => {
  await mounted(
    viewportDeskEm,
    abilitiesFetch({ ...abilitiesEvery, mutate: false }, threadServed([])),
  );
  expect(await offeredToChange()).toStrictEqual({
    new: false,
    rename: false,
    close: false,
    box: false,
  });
  expect(viewOnlySaid(navDrawn())).toBe(1);
  expect(viewOnlySaid(conversationRegion())).toBe(1);
  expect(viewOnlySaid(null)).toBe(2);
  styleless();
});

test("a reader who may not mutate keeps a held thread's title and transcript, with View only where its box would be", async () => {
  await mounted(
    viewportDeskEm,
    abilitiesFetch(
      { ...abilitiesEvery, mutate: false },
      threadServed([heldOwn]),
    ),
  );
  expect(screen.getByRole("heading", { name: "held" })).toBeDefined();
  expect(await offeredToChange()).toStrictEqual({
    new: false,
    rename: false,
    close: false,
    box: false,
  });
  expect(viewOnlySaid(conversationRegion())).toBe(1);
  expect(screen.getByRole("button", { name: "Collapse" })).toBeDefined();
  expect(await chatPaneMenuOffers()).toStrictEqual([
    "History",
    "Open",
    "Copy link",
    "Full screen",
  ]);
  styleless();
});

test.each(abilitiesUnrefusing)(
  "a reader the abilities read %s is offered everything that changes a thread, and is told nothing",
  async (_said, abilities) => {
    await mounted(
      viewportDeskEm,
      abilitiesFetch(abilities, threadServed([heldOwn])),
    );
    expect(await offeredToChange()).toStrictEqual({
      new: true,
      rename: true,
      close: true,
      box: true,
    });
    expect(viewOnlySaid(null)).toBe(0);
    styleless();
  },
);

test.each(abilitiesUnrefusing)(
  "a reader the abilities read %s is offered the first message's box",
  async (_said, abilities) => {
    await mounted(viewportDeskEm, abilitiesFetch(abilities, threadServed([])));
    expect(await offeredToChange()).toMatchObject({ new: true, box: true });
    expect(viewOnlySaid(null)).toBe(0);
    styleless();
  },
);

test("View only stands in place of the hosted grant's line, not beside it", async () => {
  await mounted(
    viewportDeskEm,
    abilitiesFetch(
      { ...abilitiesEvery, mutate: false },
      grantReadServed(false, []),
    ),
  );
  expect(viewOnlySaid(conversationRegion())).toBe(1);
  expect(screen.queryByText("Needs hosted runs")).toBeNull();
  cleanup();
  await mounted(
    viewportDeskEm,
    abilitiesFetch(
      { ...abilitiesEvery, mutate: false },
      grantReadServed(false, [heldOwn]),
    ),
  );
  expect(viewOnlySaid(conversationRegion())).toBe(1);
  expect(screen.queryByText("Needs hosted runs")).toBeNull();
  styleless();
});
