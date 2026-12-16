interface Fence {
  readonly quoted: boolean;
  readonly from: number;
  readonly indent: number;
  readonly mark: number;
  readonly width: number;
  readonly depth: number;
}

export interface MarkdownNesting {
  readonly items: number[];
  fence: Fence | undefined;
  doubt: boolean;
  clear: boolean;
  deep: boolean;
  item: boolean;
  held: number;
}

export function markdownNestingBegun(): MarkdownNesting {
  return {
    items: [],
    fence: undefined,
    doubt: false,
    clear: true,
    deep: false,
    item: false,
    held: 0,
  };
}

const nestedIndentMax = 3;

export const markdownNestedColumnMax = 32;

export function markdownBlankCode(code: number): boolean {
  return code === 32 || code === 9;
}

export function markdownBlankColumns(code: number): number {
  return code === 9 ? 4 : 1;
}

function digit(code: number): boolean {
  return code > 47 && code < 58;
}

interface Lead {
  readonly at: number;
  readonly column: number;
  readonly tabbed: boolean;
}

function markdownLead(text: string, start: number, end: number): Lead {
  let at = start;
  let column = 0;
  let tabbed = false;
  for (; at < end; at += 1) {
    const code = text.charCodeAt(at);
    if (code === 9) tabbed = true;
    else if (code !== 32) break;
    column += code === 9 ? 4 - (column % 4) : 1;
  }
  return { at, column, tabbed };
}

function markdownListMarkEnd(text: string, at: number, end: number): number {
  const code = text.charCodeAt(at);
  if (code === 45 || code === 43 || code === 42) return at + 1;
  let after = at;
  while (after < end && after - at < 9 && digit(text.charCodeAt(after)))
    after += 1;
  const delimiter = text.charCodeAt(after);
  if (after === at || after === end) return at;
  return delimiter === 46 || delimiter === 41 ? after + 1 : at;
}

interface Marks {
  readonly at: number;
  readonly quotes: number;
  readonly items: number;
}

function markdownMarksSkipped(text: string, from: number, end: number): Marks {
  let at = from;
  let quotes = 0;
  let items = 0;
  while (at < end) {
    const quoted = text.charCodeAt(at) === 62;
    let after = quoted ? at + 1 : markdownListMarkEnd(text, at, end);
    if (!quoted && (after === at || after === end)) break;
    if (!quoted && !markdownBlankCode(text.charCodeAt(after))) break;
    if (quoted) quotes += 1;
    else items += 1;
    while (after < end && markdownBlankCode(text.charCodeAt(after))) after += 1;
    at = after;
  }
  return { at, quotes, items };
}

function markdownFenceRun(text: string, at: number, end: number): number {
  const mark = text.charCodeAt(at);
  if (mark !== 96 && mark !== 126) return 0;
  let after = at;
  while (after < end && text.charCodeAt(after) === mark) after += 1;
  return after - at;
}

function markdownFenceOpens(text: string, at: number, end: number): boolean {
  const width = markdownFenceRun(text, at, end);
  if (width === 0) return false;
  if (width < 3) return at + width === end && end === text.length;
  if (text.charCodeAt(at) === 126) return true;
  return !text.slice(at + width, end).includes("`");
}

function markdownFenceMarked(
  text: string,
  at: number,
  end: number,
  fence: Fence,
): boolean {
  if (text.charCodeAt(at) !== fence.mark) return false;
  return markdownFenceRun(text, at, end) >= fence.width;
}

function markdownFenceBare(text: string, at: number, end: number): boolean {
  let after = at + markdownFenceRun(text, at, end);
  while (after < end && markdownBlankCode(text.charCodeAt(after))) after += 1;
  return after === end;
}

function markdownNestingDoubted(nesting: MarkdownNesting): 0 {
  nesting.doubt = true;
  nesting.fence = undefined;
  nesting.items.length = 0;
  nesting.item = false;
  return 0;
}

function markdownNestingClosed(nesting: MarkdownNesting, fence: Fence): number {
  nesting.fence = undefined;
  nesting.clear = true;
  nesting.deep = false;
  return fence.depth;
}

function markdownNestingListed(
  nesting: MarkdownNesting,
  fence: Fence,
  text: string,
  lead: Lead,
  end: number,
): number | undefined {
  if (lead.at === end) return fence.depth;
  if (lead.column < fence.from) {
    nesting.fence = undefined;
    return undefined;
  }
  if (lead.column < fence.indent) return markdownNestingDoubted(nesting);
  if (!markdownFenceMarked(text, lead.at, end, fence)) return fence.depth;
  if (lead.column - fence.indent > nestedIndentMax) return fence.depth;
  if (lead.column - fence.from > nestedIndentMax)
    return markdownNestingDoubted(nesting);
  if (!markdownFenceBare(text, lead.at, end)) return fence.depth;
  return markdownNestingClosed(nesting, fence);
}

function markdownNestingQuoted(
  nesting: MarkdownNesting,
  fence: Fence,
  text: string,
  lead: Lead,
  end: number,
): number | undefined {
  if (lead.at === end || text.charCodeAt(lead.at) !== 62) {
    nesting.fence = undefined;
    return undefined;
  }
  const placed =
    !lead.tabbed && lead.column >= fence.from && lead.column <= nestedIndentMax;
  if (!placed) return markdownNestingDoubted(nesting);
  const from = lead.at + (text.charCodeAt(lead.at + 1) === 32 ? 2 : 1);
  const inner = markdownLead(text, from, end);
  if (inner.at === end) return fence.depth;
  const marked = markdownFenceMarked(text, inner.at, end, fence);
  if (inner.tabbed)
    return fence.indent === 0 && !marked
      ? fence.depth
      : markdownNestingDoubted(nesting);
  if (inner.column < fence.indent) return markdownNestingDoubted(nesting);
  if (!marked) return fence.depth;
  if (inner.column > nestedIndentMax) return markdownNestingDoubted(nesting);
  if (!markdownFenceBare(text, inner.at, end)) return fence.depth;
  return markdownNestingClosed(nesting, fence);
}

function markdownNestingPopped(
  nesting: MarkdownNesting,
  column: number,
): boolean {
  const held = nesting.items.length;
  while ((nesting.items.at(-1) ?? 0) > column) nesting.items.pop();
  return nesting.items.length < held;
}

function markdownRuled(text: string, at: number, end: number): boolean {
  const mark = text.charCodeAt(at);
  if (mark !== 45 && mark !== 42) return false;
  let marks = 0;
  for (let next = at; next < end; next += 1) {
    const code = text.charCodeAt(next);
    if (code === mark) marks += 1;
    else if (!markdownBlankCode(code)) return false;
  }
  return marks > 2;
}

function markdownNestingItem(
  nesting: MarkdownNesting,
  text: string,
  lead: Lead,
  end: number,
  free: boolean,
): boolean {
  const after = markdownListMarkEnd(text, lead.at, end);
  if (after === lead.at) return false;
  let words = after;
  while (words < end && text.charCodeAt(words) === 32) words += 1;
  const spaces = words - after;
  if (spaces === 0 || spaces > 4 || words === end) return false;
  if (text.charCodeAt(words) === 9) return false;
  if (lead.column - (nesting.items.at(-1) ?? 0) > nestedIndentMax) return false;
  if (markdownRuled(text, lead.at, end)) return false;
  const first = text.charCodeAt(lead.at);
  const one = after - lead.at === 2 && first === 49;
  if (digit(first) && !one && !free) return false;
  nesting.items.push(lead.column + (words - lead.at));
  nesting.deep = false;
  nesting.item = true;
  return true;
}

function markdownFenceDepth(column: number): number {
  return 1 + (column >> 1);
}

function markdownNestingQuoteOpened(
  nesting: MarkdownNesting,
  text: string,
  lead: Lead,
  marks: Marks,
  end: number,
): number {
  if (lead.column > nestedIndentMax) return markdownNestingDoubted(nesting);
  const from = lead.at + (text.charCodeAt(lead.at + 1) === 32 ? 2 : 1);
  const inner = markdownLead(text, from, end);
  if (inner.tabbed || inner.column > nestedIndentMax || inner.at !== marks.at)
    return markdownNestingDoubted(nesting);
  markdownNestingPopped(nesting, lead.column);
  const depth =
    markdownFenceDepth(lead.column) + markdownFenceDepth(inner.column);
  nesting.fence = {
    quoted: true,
    from: lead.column,
    indent: inner.column,
    mark: text.charCodeAt(marks.at),
    width: markdownFenceRun(text, marks.at, end),
    depth,
  };
  return depth;
}

function markdownNestingOpened(
  nesting: MarkdownNesting,
  text: string,
  lead: Lead,
  marks: Marks,
  end: number,
): number {
  const width = markdownFenceRun(text, marks.at, end);
  if (width < 3) return 1;
  const clear = nesting.clear && !nesting.deep;
  const mixed = marks.quotes + marks.items > 1;
  if (lead.tabbed || mixed) return markdownNestingDoubted(nesting);
  if (marks.quotes === 0 && marks.items === 0 && lead.column === 0) return 0;
  nesting.clear = false;
  if (marks.quotes === 1)
    return markdownNestingQuoteOpened(nesting, text, lead, marks, end);
  const free = markdownNestingPopped(nesting, lead.column) || clear;
  let from = nesting.items.at(-1) ?? 0;
  let indent = lead.column;
  if (marks.items === 1) {
    if (!markdownNestingItem(nesting, text, lead, end, free))
      return markdownNestingDoubted(nesting);
    from = nesting.items.at(-1) ?? 0;
    indent = from;
  }
  if (indent - from > nestedIndentMax || indent > markdownNestedColumnMax)
    return markdownNestingDoubted(nesting);
  nesting.deep = false;
  const depth = markdownFenceDepth(indent);
  const mark = text.charCodeAt(marks.at);
  nesting.fence = { quoted: false, from, indent, mark, width, depth };
  return depth;
}

function markdownNestingPlain(
  nesting: MarkdownNesting,
  text: string,
  lead: Lead,
  marks: Marks,
  end: number,
): void {
  const clear = nesting.clear && !nesting.deep;
  nesting.clear = false;
  if (lead.tabbed) {
    nesting.items.length = 0;
    nesting.deep = true;
    return;
  }
  const free = markdownNestingPopped(nesting, lead.column) || clear;
  const marked = marks.quotes > 0 || marks.items > 0;
  const single = marks.quotes === 0 && marks.items === 1;
  if (single && markdownNestingItem(nesting, text, lead, end, free)) return;
  const near = lead.column - (nesting.items.at(-1) ?? 0) <= nestedIndentMax;
  nesting.deep = marked || !near;
}

function markdownNestingPlaced(
  nesting: MarkdownNesting,
  text: string,
  start: number,
  end: number,
): number {
  nesting.item = false;
  if (nesting.doubt) return 0;
  const lead = markdownLead(text, start, end);
  const fence = nesting.fence;
  if (fence !== undefined) {
    const held = fence.quoted
      ? markdownNestingQuoted(nesting, fence, text, lead, end)
      : markdownNestingListed(nesting, fence, text, lead, end);
    if (held !== undefined) return held;
  }
  if (lead.at === end) {
    nesting.clear = true;
    return 0;
  }
  const marks = markdownMarksSkipped(text, lead.at, end);
  if (markdownFenceOpens(text, marks.at, end))
    return markdownNestingOpened(nesting, text, lead, marks, end);
  markdownNestingPlain(nesting, text, lead, marks, end);
  return 0;
}

function markdownHeldMost(text: string, start: number, end: number): number {
  let columns = 0;
  let marks = 0;
  let at = start;
  while (at < end) {
    const code = text.charCodeAt(at);
    const blank = markdownBlankCode(code);
    let after =
      blank || code === 62 ? at + 1 : markdownListMarkEnd(text, at, end);
    if (after < end && !blank && code !== 62)
      after = markdownBlankCode(text.charCodeAt(after)) ? after : at;
    if (after === at) break;
    if (blank) columns += markdownBlankColumns(code);
    else marks += 1;
    at = after;
  }
  return marks + (columns >> 1);
}

export function markdownNestingLine(
  nesting: MarkdownNesting,
  text: string,
  start: number,
  end: number,
): number {
  const open = nesting.fence;
  const depth = markdownNestingPlaced(nesting, text, start, end);
  const coded =
    depth > 0 && open !== undefined && (nesting.fence ?? open) === open;
  if (!coded)
    nesting.held = Math.max(nesting.held, markdownHeldMost(text, start, end));
  return depth;
}
