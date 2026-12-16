import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest";

import type { AccessCallerTenant } from "../../../src/contract/accessPlane.ts";
import { ConsoleWriteToasts } from "../app/browser/consoleWrite.tsx";
import { SessionProvider } from "../app/browser/session.tsx";
import { ConsoleStoreProvided } from "./consoleStoreProvided.tsx";
import { portsSite } from "./portsDoubled.ts";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import {
  answer,
  holderDouble,
  screenCleanedEach,
  settled,
  turned,
} from "./screenHarness.tsx";

export function projectCreationEachCase(): void {
  beforeAll(() => {
    Element.prototype.scrollIntoView = () => undefined;
    Element.prototype.hasPointerCapture = () => false;
  });
  beforeEach(() => {
    resizeObserverStubbed();
    localStorage.clear();
  });
  afterEach(() => {
    portsSite.copied.length = 0;
  });
  screenCleanedEach();
}

export interface ProjectCreationPosted {
  readonly key: string | undefined;
  readonly body: unknown;
}

interface Init {
  readonly method?: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

type Answered = () => Response | Promise<Response>;

export interface ProjectCreationAccess {
  readonly workspaces: Answered;
  readonly abilities: Answered;
}

const unanswered: Answered = () => answer({}, 404);

const accessUnanswered: ProjectCreationAccess = {
  workspaces: unanswered,
  abilities: unanswered,
};

export function administered(tenant: string): AccessCallerTenant {
  return { tenant, displayName: tenant, roles: ["Admin"], administer: true };
}

export function joined(tenant: string): AccessCallerTenant {
  return { tenant, displayName: tenant, roles: ["Member"], administer: false };
}

export function accessHolding(
  tenants: readonly AccessCallerTenant[],
  creator = false,
): ProjectCreationAccess {
  return {
    workspaces: () => answer({ tenants, truncated: false }),
    abilities: creator
      ? () =>
          answer({
            administer: false,
            createAccount: false,
            createTenant: true,
            manageAuthorities: false,
          })
      : unanswered,
  };
}

export function served(
  projects: readonly unknown[],
  created: () => Promise<Response>,
  access: ProjectCreationAccess = accessUnanswered,
): ProjectCreationPosted[] {
  const posted: ProjectCreationPosted[] = [];
  vi.stubGlobal("fetch", (url: string, init?: Init) => {
    if (init?.method === "POST" && url === "/api/v1/projects") {
      posted.push({
        key: init.headers?.["idempotency-key"],
        body: JSON.parse(init.body ?? "null"),
      });
      return created();
    }
    if (url === "/access/v1/workspaces")
      return Promise.resolve(access.workspaces());
    if (url === "/access/v1/site/abilities")
      return Promise.resolve(access.abilities());
    return Promise.resolve(answer({ projects }));
  });
  return posted;
}

export async function drawn(
  children: ReactNode,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
): Promise<void> {
  renderCopied(
    <SessionProvider holder={holderDouble()}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SessionProvider>,
  );
  await settled();
}

export async function redrawable(
  children: ReactNode,
  client: QueryClient,
): Promise<(shown: boolean) => Promise<void>> {
  const tree = (shown: boolean): ReactNode => (
    <SessionProvider holder={holderDouble()}>
      <QueryClientProvider client={client}>
        <ConsoleStoreProvided>
          {shown ? children : null}
          <ConsoleWriteToasts />
        </ConsoleStoreProvided>
      </QueryClientProvider>
    </SessionProvider>
  );
  const view = renderCopied(tree(true));
  await settled();
  return async (shown) => {
    await turned(() => {
      view.rerender(tree(shown));
    });
    await settled();
  };
}

export function typed(label: string, value: string): void {
  fireEvent.change(screen.getByRole("textbox", { name: label }), {
    target: { value },
  });
}

export function submit(): HTMLElement {
  return screen.getByRole("button", { name: "Create project" });
}

export async function pressed(): Promise<void> {
  await turned(() => {
    fireEvent.click(submit());
  });
  await settled();
}

export function answerLine(): HTMLElement | null {
  const row = submit().parentElement;
  return row === null ? null : within(row).queryByRole("status");
}

export function ruleUnder(label: string): HTMLElement {
  const box = screen.getByRole("textbox", { name: label });
  const line = document.getElementById(
    box.getAttribute("aria-describedby") ?? "",
  );
  if (line === null) throw new Error(`nothing describes ${label}`);
  return line;
}

export function faulted(label: string): boolean {
  return ruleUnder(label).classList.contains("form-field-error");
}

export function errorOf(control: HTMLElement): string | null {
  const lines = (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id))
    .filter((line) => line?.classList.contains("form-field-error") === true);
  return lines[0]?.textContent ?? null;
}

export function errorUnder(label: string): string | null {
  return errorOf(screen.getByRole("textbox", { name: label }));
}

export function workspaceChoice(): HTMLElement {
  return screen.getByRole("button", { name: /^Workspace / });
}

export function workspaceCaptions(): readonly HTMLElement[] {
  return screen
    .queryAllByText("Workspace")
    .filter((caption) => !caption.classList.contains("visually-hidden"));
}

export async function workspaceEntries(): Promise<readonly string[]> {
  fireEvent.keyDown(workspaceChoice(), { key: "ArrowDown" });
  const menu = await screen.findByRole("menu");
  const entries = within(menu)
    .getAllByRole("menuitemradio")
    .map((entry) => entry.textContent);
  fireEvent.keyDown(menu, { key: "Escape" });
  await waitFor(() => {
    expect(screen.queryByRole("menu")).toBeNull();
  });
  return entries;
}

export async function workspaceChosen(entry: string): Promise<void> {
  fireEvent.keyDown(workspaceChoice(), { key: "ArrowDown" });
  fireEvent.click(
    within(await screen.findByRole("menu")).getByRole("menuitemradio", {
      name: entry,
    }),
  );
  await waitFor(() => {
    expect(screen.queryByRole("menu")).toBeNull();
  });
}
