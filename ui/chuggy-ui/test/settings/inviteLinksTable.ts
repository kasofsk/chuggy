import { fireEvent, screen, within } from "@testing-library/react";

import { copyTextEn } from "../../app/copy/catalog.ts";
import { copyOrDataText } from "../../app/core/copy.ts";
import { instantText } from "../../app/core/figures.ts";
import { turned } from "../screenHarness.tsx";
import { tableText } from "../tableText.ts";

export function linksTable(): HTMLElement {
  return screen.getByRole("table", { name: /^(Invite|Signup) links$/u });
}

export function linkRows(): readonly HTMLElement[] {
  return within(linksTable()).getAllByRole("row").slice(1);
}

export function linkHeadings(): readonly string[] {
  return within(linksTable())
    .getAllByRole("columnheader")
    .map((heading) => heading.textContent);
}

export function linkCells(
  row: HTMLElement,
): Readonly<Record<string, HTMLElement>> {
  const headings = linkHeadings();
  const drawn = [
    within(row).getByRole("rowheader"),
    ...within(row).getAllByRole("cell"),
  ];
  return Object.fromEntries(
    drawn.map((cell, index) => [headings[index] ?? "", cell]),
  );
}

export function linkColumn(heading: string): readonly (string | undefined)[] {
  return linkRows().map((row) => {
    const cell = linkCells(row)[heading];
    return cell === undefined ? undefined : tableText(cell);
  });
}

export function linkStatuses(): readonly (string | undefined)[] {
  return linkRows().map(
    (row) =>
      linkCells(row)["Status"]?.querySelector(".status-badge")?.textContent,
  );
}

export function linkWhen(atMs: number): string {
  return copyOrDataText(copyTextEn, instantText(new Date(atMs), new Date()));
}

export function linkRevocations(): readonly (string | null)[] {
  return within(linksTable())
    .queryAllByRole("button", { name: "Revoke" })
    .map((button) => button.closest("tr")?.textContent ?? null);
}

export function linkStackedLabels(): readonly (readonly string[])[] {
  return linkRows().map((row) =>
    Array.from(row.querySelectorAll(".tabular-label")).map(
      (label) => label.textContent,
    ),
  );
}

export function revocationQuestion(): HTMLElement | null {
  return screen.queryByRole("group", { name: "Revoke link" });
}

export function revocationQuestionSpans(): boolean {
  return revocationQuestion()?.closest("td")?.colSpan === linkHeadings().length;
}

export async function revocationAsked(row: number): Promise<void> {
  await turned(() => {
    fireEvent.click(
      within(linkRows()[row] ?? linksTable()).getByRole("button"),
    );
  });
}

export async function revokedFirst(): Promise<void> {
  await revocationAsked(0);
  const asked = revocationQuestion();
  if (asked === null) throw new Error("nothing asked");
  await turned(() => {
    fireEvent.click(within(asked).getByRole("button", { name: "Revoke" }));
  });
}
