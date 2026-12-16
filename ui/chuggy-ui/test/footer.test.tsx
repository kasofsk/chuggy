/**
 * The footer: at the foot of a page outside every project, under its bar rather
 * than among the bar's controls, and nowhere in the shell around a project.
 */

import { QueryClient } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { beforeEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../src/contract/http.ts";
import { Landing } from "../app/browser/routes.tsx";
import { Shell } from "../app/browser/Shell.tsx";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import {
  answer,
  apiDouble,
  openedStream,
  operationAt,
  ScreenHarness,
  settled,
  screenCleanedEach,
} from "./screenHarness.tsx";
import type * as RouterModule from "@tanstack/react-router";

const atlas: PartitionIdentity = { tenant: "acme", project: "atlas" };

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof RouterModule>()),
  Link: (props: { readonly children?: ReactNode }) => (
    <a href="/">{props.children}</a>
  ),
  Outlet: () => null,
  useNavigate: () => () => undefined,
  useParams: () => atlas,
  useRouterState: (await import("./routerStubbed.tsx")).routerStateStubbed(),
}));

beforeEach(resizeObserverStubbed);

screenCleanedEach();

const footerText = "Copyright 2026. chuggy";

function mount(children: ReactNode): void {
  const api = apiDouble({
    operation: operationAt("Pending"),
    route: () => answer({ projects: [{ ...atlas, name: atlas.project }] }),
  });
  viewportAtEm(viewportDeskEm);
  vi.stubGlobal("fetch", api.fetch);
  const server = openedStream();
  renderCopied(
    <ScreenHarness
      partition={atlas}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={server.ports.fetch}
    >
      {children}
    </ScreenHarness>,
  );
}

test("the shell around a project draws no footer, in its bar or anywhere", async () => {
  mount(<Shell partition={atlas} />);
  await settled();
  expect(screen.getByRole("button", { name: "Account menu" })).toBeDefined();
  expect(screen.queryByText(footerText)).toBeNull();
});

test("the landing ends on the footer, outside the bar", async () => {
  mount(<Landing />);
  await settled();
  const footer = screen.getByRole("contentinfo");
  expect(footer.textContent).toBe(footerText);
  expect(footer.closest("header")).toBeNull();
  expect(
    screen.getByRole("main").compareDocumentPosition(footer) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
