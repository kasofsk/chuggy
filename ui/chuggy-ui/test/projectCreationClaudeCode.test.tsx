import { fireEvent, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { copyTextEn } from "../app/copy/catalog.ts";
import { ProjectCreationPage } from "../app/browser/ProjectCreation.tsx";
import { Landing } from "../app/browser/routes.tsx";
import {
  claudeCodeLine,
  claudeCodeLineAbout,
  claudeCodeLineCopy,
} from "../app/core/claudeCodeLine.ts";
import {
  accessHolding,
  administered,
  drawn,
  joined,
  served,
  submit,
  workspaceChoice,
  projectCreationEachCase,
} from "./projectCreationDrawn.tsx";
import { answer, heldAnswer, press, settled } from "./screenHarness.tsx";
import { portsSite } from "./portsDoubled.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsClipboarded(importOriginal),
);

vi.mock("@tanstack/react-router", async (importOriginal) =>
  (await import("./routerStubbed.tsx")).routerNavigationSettled(importOriginal),
);

projectCreationEachCase();

function created(): Promise<Response> {
  return Promise.resolve(answer({ tenant: "acme", project: "atlas" }, 201));
}

function line(): HTMLElement | null {
  return document.querySelector("code");
}

function bar(): HTMLElement | null {
  return screen.queryByRole("button", {
    name: copyTextEn(claudeCodeLineAbout),
  });
}

function opened(): HTMLElement {
  const pressed = bar();
  if (pressed === null) throw new Error("no line is drawn");
  fireEvent.click(pressed);
  const drawnLine = line();
  if (drawnLine === null) throw new Error("the bar opened no line");
  return drawnLine;
}

function copyControl(): HTMLElement | null {
  return screen.queryByRole("button", { name: copyTextEn(claudeCodeLineCopy) });
}

function precedes(earlier: Node, later: Node): boolean {
  return (
    (earlier.compareDocumentPosition(later) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
    0
  );
}

test("the page a project is made at draws the line folded under its heading, and its bar opens the line for its own site, broken between its words", async () => {
  served([], created, accessHolding([administered("mimage")]));
  await drawn(<ProjectCreationPage />);
  expect(line()).toBeNull();
  const folded = bar();
  if (folded === null) throw new Error("no line is drawn");
  expect(
    precedes(screen.getByRole("heading", { name: "New project" }), folded),
  ).toBe(true);
  const drawnLine = opened();
  expect(drawnLine.textContent).toBe(claudeCodeLine(portsSite.origin));
  expect(drawnLine.classList.contains("wrap-anywhere")).toBe(true);
  expect(document.querySelectorAll("code")).toHaveLength(1);
});

test("the welcome page draws the line open under its heading, for its own site, broken between its words, with no bar to open it", async () => {
  served([], created, accessHolding([administered("mimage")]));
  await drawn(<Landing />);
  expect(bar()).toBeNull();
  expect(screen.getByText(copyTextEn(claudeCodeLineAbout))).toBeDefined();
  const drawnLine = line();
  if (drawnLine === null) throw new Error("no line is drawn");
  expect(
    precedes(
      screen.getByRole("heading", { name: "Welcome to chuggy" }),
      drawnLine,
    ),
  ).toBe(true);
  expect(drawnLine.textContent).toBe(claudeCodeLine(portsSite.origin));
  expect(drawnLine.classList.contains("wrap-anywhere")).toBe(true);
  expect(document.querySelectorAll("code")).toHaveLength(1);
});

test.each([
  ["the page a project is made at", <ProjectCreationPage key="page" />],
  ["the welcome page", <Landing key="landing" />],
] as const)(
  "%s says the control's name on it as a word",
  async (_page, page) => {
    served([], created, accessHolding([administered("mimage")]));
    await drawn(page);
    const control = copyControl();
    if (control === null) throw new Error("no control is drawn");
    expect(control.textContent).toContain(copyTextEn(claudeCodeLineCopy));
  },
);

test("the page a project is made at draws the line over the form", async () => {
  served([], created, accessHolding([administered("mimage")]));
  await drawn(<ProjectCreationPage />);
  const drawnLine = opened();
  expect(precedes(drawnLine, workspaceChoice())).toBe(true);
  expect(precedes(drawnLine, submit())).toBe(true);
});

test("the control puts the whole line on the clipboard while it is folded, says so, and asks the network for nothing", async () => {
  served([], created, accessHolding([administered("mimage")]));
  const asked = vi.fn(fetch);
  vi.stubGlobal("fetch", asked);
  await drawn(<ProjectCreationPage />);
  const before = asked.mock.calls.length;
  expect(before).toBeGreaterThan(0);
  await press(copyTextEn(claudeCodeLineCopy));
  expect(line()).toBeNull();
  expect(portsSite.copied).toStrictEqual([claudeCodeLine(portsSite.origin)]);
  expect(
    screen
      .getAllByRole("status")
      .map((status) => status.textContent)
      .filter((said) => said !== ""),
  ).toStrictEqual(["Copied"]);
  expect(asked.mock.calls.length).toBe(before);
});

test("the line is drawn while the workspaces read is unsettled, and is the same line once the choice arrives", async () => {
  const unsettled = heldAnswer();
  served([], created, {
    ...accessHolding([]),
    workspaces: () => unsettled.answered,
  });
  await drawn(<ProjectCreationPage />);
  expect(screen.getByText("Loading…")).toBeDefined();
  const early = opened();
  expect(early.textContent).toBe(claudeCodeLine(portsSite.origin));
  expect(copyControl()).not.toBeNull();
  unsettled.release(
    answer({ tenants: [administered("mimage")], truncated: false }),
  );
  await settled();
  expect(workspaceChoice().textContent).toContain("mimage");
  expect(line()).toBe(early);
});

test.each([
  ["no workspace", []],
  ["none to add to", [joined("zephyr")]],
] as const)(
  "the page a project is made at draws no line and no control for a reader with %s, who is drawn the empty state",
  async (_reader, tenants) => {
    served([], created, accessHolding(tenants));
    await drawn(<ProjectCreationPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(
      /^No workspace|^Not a workspace admin/u,
    );
    expect(bar()).toBeNull();
    expect(line()).toBeNull();
    expect(copyControl()).toBeNull();
    expect(screen.queryByText(copyTextEn(claudeCodeLineAbout))).toBeNull();
  },
);
