import { screen, within } from "@testing-library/react";

import { turned } from "./screenHarness.tsx";

export const dispatchButtonName = "Dispatch";

export function dispatchAskTitle(ticket: number): string {
  return `Dispatch ticket #${String(ticket)}?`;
}

export async function dispatchConfirmed(ticket: number): Promise<void> {
  await turned(() => {
    screen.getByRole("button", { name: dispatchButtonName }).click();
  });
  const asked = screen.getByRole("dialog", { name: dispatchAskTitle(ticket) });
  await turned(() => {
    within(asked).getByRole("button", { name: "Dispatch" }).click();
  });
}
