import type { MarkdownNodeOf } from "./markdownTree.ts";

type Table = MarkdownNodeOf<"table">;
type TableCell = MarkdownNodeOf<"tableCell">;

export const markdownColumnClassNames = [
  "run-report-column run-report-column-mark",
  "run-report-column run-report-column-word",
  "run-report-column run-report-column-name",
  "run-report-column run-report-column-phrase",
  "run-report-column run-report-column-path",
  "run-report-column run-report-column-prose",
] as const;

export const markdownColumnLineMax: readonly number[] = [3, 7, 10, 13];

export const markdownColumnLines = 5;

const prose = markdownColumnClassNames.length - 1;

interface Counted {
  readonly type: string;
  readonly value?: string;
  readonly children?: readonly Counted[];
}

interface Wanted {
  total: number;
  longest: number;
  word: number;
  blanks: number;
}

function lettered(wanted: Wanted): void {
  wanted.total += wanted.blanks + 1;
  wanted.blanks = 0;
  wanted.word += 1;
  if (wanted.word > wanted.longest) wanted.longest = wanted.word;
}

function counted(wanted: Wanted, value: string): void {
  for (let at = 0; at < value.length; at += 1) {
    const code = value.charCodeAt(at);
    const blank = code === 32 || code === 9 || code === 10;
    if (blank) wanted.blanks += 1;
    else lettered(wanted);
    if (blank || code === 45) wanted.word = 0;
  }
}

function markdownColumnStep(line: number): number {
  const step = markdownColumnLineMax.findIndex((most) => line <= most);
  return step < 0 ? markdownColumnLineMax.length : step;
}

function markdownCellsStep(cells: readonly TableCell[]): number {
  const wanted: Wanted = { total: 0, longest: 0, word: 0, blanks: 0 };
  cells.forEach((cell, at) => {
    if (at > 0) counted(wanted, " | ");
    const pending: Counted[] = [...cell.children].reverse();
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (next.type === "inlineCode") lettered(wanted);
      if (next.value !== undefined) counted(wanted, next.value);
      pending.push(...[...(next.children ?? [])].reverse());
    }
    wanted.word = 0;
  });
  const word = markdownColumnStep(wanted.longest);
  const folded = markdownColumnStep(
    Math.ceil(wanted.total / markdownColumnLines),
  );
  return Math.max(word, folded < markdownColumnLineMax.length ? folded : prose);
}

function markdownCellWithin(cell: TableCell, step: number): boolean {
  if (step >= prose) return true;
  const first = cell.children[0]?.position?.start.offset;
  const last = cell.children.at(-1)?.position?.end.offset;
  if (first === undefined || last === undefined)
    return cell.children.length === 0;
  const phrase = markdownColumnLineMax.at(-1) ?? 0;
  const most = markdownColumnLineMax[step] ?? phrase * markdownColumnLines;
  return last - first <= most;
}

function markdownCellClosed(cell: TableCell | undefined): boolean {
  const from = cell?.position?.start.offset;
  const end = cell?.position?.end.offset;
  const held = cell?.children.at(-1)?.position;
  if (from === undefined || end === undefined || held === undefined)
    return false;
  const first = held.start.offset;
  const last = held.end.offset;
  if (first === undefined || last === undefined) return false;
  return first > from && end - last > 1;
}

export function markdownColumnsStepped(
  table: Table,
  open: boolean,
): readonly number[] {
  const columns = table.children[0]?.children.length ?? 0;
  const steps = Array.from({ length: columns }, () => 0);
  table.children.forEach((row, line) => {
    const cells = row.children;
    const drawn = Math.min(cells.length, columns);
    const ending =
      open &&
      line === table.children.length - 1 &&
      !markdownCellClosed(cells.at(-1));
    for (let at = 0; at < drawn; at += 1) {
      const now = steps[at] ?? 0;
      const cell = cells[at];
      const more = at === columns - 1 && cells.length > columns;
      if (cell === undefined) continue;
      if (!more && markdownCellWithin(cell, now)) continue;
      const step = markdownCellsStep(more ? cells.slice(at) : [cell]);
      const unsure = ending && at === drawn - 1 && step < prose;
      if (!unsure && step > now) steps[at] = step;
    }
  });
  return steps;
}
