import { act, fireEvent, screen, within } from "@testing-library/react";

import { settled } from "./screenHarness.tsx";

export async function chatPaneMenuOpened(): Promise<HTMLElement> {
  fireEvent.keyDown(screen.getByRole("button", { name: "Chat menu" }), {
    key: "ArrowDown",
  });
  return screen.findByRole("menu");
}

export async function chatPaneMenuOffers(): Promise<readonly string[]> {
  const menu = await chatPaneMenuOpened();
  const offered = within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent);
  fireEvent.keyDown(menu, { key: "Escape" });
  await settled();
  return offered;
}

export async function chatPaneMenuChosen(name: string): Promise<void> {
  const menu = await chatPaneMenuOpened();
  await act(async () => {
    fireEvent.click(within(menu).getByRole("menuitem", { name }));
    await Promise.resolve();
  });
  await settled();
}

export async function chatPaneHistoryOpened(): Promise<HTMLElement> {
  await chatPaneMenuChosen("History");
  return screen.findByRole("dialog", { name: "History" });
}

export async function chatPaneHistoryChosen(name: RegExp): Promise<void> {
  const history = await chatPaneHistoryOpened();
  await act(async () => {
    fireEvent.click(within(history).getByRole("button", { name }));
    await Promise.resolve();
  });
  await settled();
}
