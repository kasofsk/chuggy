export function tableText(drawn: Element): string {
  const copy = drawn.cloneNode(true);
  if (!(copy instanceof Element)) return "";
  for (const label of copy.querySelectorAll(".tabular-label")) label.remove();
  return copy.textContent;
}

export interface TableCard {
  readonly title: string;
  readonly labels: readonly (string | undefined)[];
  readonly actionsLast: boolean;
}

export function tableCards(table: HTMLElement): readonly TableCard[] {
  if (!table.classList.contains("tabular-stacked"))
    throw new Error("the table is not stacked");
  return Array.from(
    table.querySelectorAll(":scope > tbody > tr:not(.tabular-below)"),
    (row) => {
      const [first, ...rest] = Array.from(row.children);
      if (first?.getAttribute("role") !== "rowheader")
        throw new Error("a row is not headed by the cell naming it");
      if (first.querySelector(".tabular-label") !== null)
        throw new Error("a row's title draws a label");
      return {
        title: tableText(first),
        labels: rest.map(
          (cell) => cell.querySelector(".tabular-label")?.textContent,
        ),
        actionsLast:
          rest.at(-1)?.classList.contains("tabular-actions") === true,
      };
    },
  );
}
