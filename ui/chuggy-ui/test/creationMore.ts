import { fireEvent, screen, waitFor } from "@testing-library/react";

export function creationMoreTrigger(): HTMLElement {
  return screen.getByRole("button", { name: /^More options/u });
}

export function creationMoreOpened(): void {
  const trigger = creationMoreTrigger();
  if (trigger.getAttribute("aria-expanded") === "false")
    fireEvent.click(trigger);
}

export function disclosed<Found>(find: () => Found): Found {
  creationMoreOpened();
  return find();
}

export async function disclosedFound<Found>(
  find: () => Promise<Found>,
): Promise<Found> {
  await waitFor(creationMoreOpened);
  return find();
}
