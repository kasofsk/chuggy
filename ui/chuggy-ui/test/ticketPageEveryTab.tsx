import { fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import { TicketPage } from "../app/browser/TicketPage.tsx";
import {
  TicketConfigurationTab,
  TicketOverviewTab,
  TicketRunsTab,
  TicketUsageTab,
} from "../app/browser/ticket/TicketPageTabs.tsx";
import { TicketLandingTab } from "../app/browser/ticket/TicketLandingPage.tsx";
import { TicketRunAt } from "../app/browser/ticket/TicketRunPage.tsx";
import type { TicketRunView } from "../app/core/ticketRuns.ts";
import { turned } from "./screenHarness.tsx";

export function TicketPageEveryTab(): ReactNode {
  return (
    <TicketPage>
      <TicketOverviewTab />
      <TicketRunsTab />
      <TicketConfigurationTab />
      <TicketUsageTab />
    </TicketPage>
  );
}

export function TicketRunPageAt(props: {
  readonly task: number;
  readonly view?: TicketRunView;
  readonly step?: string;
}): ReactNode {
  const { view, step } = props;
  return (
    <TicketPage>
      <TicketRunAt
        task={props.task}
        asked={{
          ...(view === undefined ? {} : { view }),
          ...(step === undefined ? {} : { step }),
        }}
      />
    </TicketPage>
  );
}

export function TicketLandingPageAt(): ReactNode {
  return (
    <TicketPage>
      <TicketLandingTab />
    </TicketPage>
  );
}

export function ticketHeader(): HTMLElement {
  const header = document.querySelector<HTMLElement>("header.page-header");
  if (header === null) throw new Error("no ticket header drawn");
  return header;
}

export async function ticketHeaderMenuOpened(): Promise<HTMLElement> {
  await turned(() => {
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), {
      key: "ArrowDown",
    });
  });
  return screen.getByRole("menu");
}

export async function ticketHeaderMenuEntries(): Promise<readonly string[]> {
  if (screen.queryByRole("button", { name: "More actions" }) === null)
    return [];
  const menu = await ticketHeaderMenuOpened();
  return [...menu.querySelectorAll("[role=menuitem], a")].map(
    (item) => item.textContent ?? "",
  );
}

export async function ticketHeaderMenuChosen(name: string): Promise<void> {
  const menu = await ticketHeaderMenuOpened();
  await turned(() => {
    fireEvent.click(within(menu).getByRole("menuitem", { name }));
  });
}
