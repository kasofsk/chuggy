import { fireEvent, screen, within } from "@testing-library/react";

export function ticketListFilterControl(): HTMLElement {
  return screen.getByRole("button", { name: /^Filter/u });
}

export async function ticketListFilterOpened(
  settle: () => Promise<void>,
): Promise<HTMLElement> {
  const open = screen.queryByRole("dialog", { name: "Filter" });
  if (open !== null) return open;
  fireEvent.click(ticketListFilterControl());
  await settle();
  return screen.getByRole("dialog", { name: "Filter" });
}

export async function ticketListFilterHeld(
  field: string,
  settle: () => Promise<void>,
): Promise<string | undefined> {
  const panel = await ticketListFilterOpened(settle);
  const select = within(panel).getByRole<HTMLSelectElement>("combobox", {
    name: field,
  });
  const held = select.selectedOptions[0]?.textContent ?? undefined;
  await ticketListFilterClosed(settle);
  return held;
}

export async function ticketListFilterClosed(
  settle: () => Promise<void>,
): Promise<void> {
  if (screen.queryByRole("dialog", { name: "Filter" }) === null) return;
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: "Escape",
  });
  await settle();
}

export async function ticketListFilterChosen(
  field: string,
  option: string,
  settle: () => Promise<void>,
): Promise<void> {
  const panel = await ticketListFilterOpened(settle);
  const select = within(panel).getByRole<HTMLSelectElement>("combobox", {
    name: field,
  });
  const chosen = within(select).getByRole<HTMLOptionElement>("option", {
    name: option,
  });
  fireEvent.change(select, { target: { value: chosen.value } });
  await settle();
  await ticketListFilterClosed(settle);
}

export function ticketListFilterMarks(): readonly string[] {
  const marks = screen.queryByRole("list", { name: "Filters set" });
  if (marks === null) return [];
  return within(marks)
    .getAllByRole("button")
    .map((mark) => mark.getAttribute("aria-label") ?? "");
}
