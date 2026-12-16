import {
  markdownBlankCode,
  markdownBlankColumns,
  markdownNestingBegun,
  markdownNestingLine,
} from "./markdownNested.ts";
import type { MarkdownNesting } from "./markdownNested.ts";

export const markdownRunCharsMax = 16_384;
export const markdownRunLinesMax = 1_024;

export const markdownLineMarksMax = 16;

export const markdownMarkRunMax = 128;

export const markdownWorkFloor = 1_000_000;
export const markdownWorkPerChar = 5_000;
export const markdownWorkMax = 32_000_000;

export const markdownWordsWorkMax = 8_000_000;

export const markdownCost = {
  call: 40_000,
  char: 330,
  line: 18_000,
  blank: 1_800,
  held: 500,
  sunk: 40,
  mark: 3_000,
  attention: 55,
  pair: 100,
  paired: 4_000,
  close: 6,
  word: 14,
  lazy: 22,
  exit: 20,
  forward: 110,
  trail: 40,
  split: 1,
  hidden: 5,
  email: 1,
  mail: 6_000,
  refused: 2,
  link: 4_500,
  escape: 2_400,
  tried: 300,
  title: 16,
  tick: 40,
  cell: 6_000,
  code: 1_800,
  coded: 25,
} as const;

export interface MarkdownRun {
  readonly end: number;
  readonly stop: "blank" | "fence" | "end" | "cut";
  readonly work: number;
  readonly exits: number;
  readonly plain: boolean;
  readonly apart: boolean;
  readonly fresh: boolean;
}

const space = 1;
const alphanumeric = 2;
const mailText = 4;
const trail = 8;
const punctuation = 16;
const split = 32;

const kinds = ((): Uint8Array => {
  const table = new Uint8Array(128);
  for (const code of [9, 10, 32]) table[code] = space;
  for (let code = 33; code < 127; code += 1) {
    const letter = (code > 64 && code < 91) || (code > 96 && code < 123);
    table[code] =
      letter || (code > 47 && code < 58)
        ? alphanumeric | mailText
        : punctuation;
  }
  const also = (marks: string, kind: number): void => {
    for (const mark of marks) {
      const code = mark.charCodeAt(0);
      table[code] = (table[code] ?? 0) | kind;
    }
  };
  also("+-._", mailText);
  also("!\"')*,.:;?_~]&", trail);
  also("!\"&'),.:;<>?]}", split);
  return table;
})();

function kindOf(code: number): number {
  return code < 128 ? (kinds[code] ?? 0) : 0;
}

const sideSpacePattern = /\s/u;
const sidePunctuationPattern = /[\p{P}\p{S}]/u;

export function markdownSideOf(code: number): 0 | 1 | 2 {
  if (code < 128) {
    if (code === 32 || (code > 8 && code < 14)) return 1;
    return (kindOf(code) & punctuation) === 0 ? 0 : 2;
  }
  const character = String.fromCharCode(code);
  if (sideSpacePattern.test(character)) return 1;
  return sidePunctuationPattern.test(character) ? 2 : 0;
}

interface Tick {
  readonly at: number;
  readonly depth: number;
  readonly bracket: number;
  readonly pending: number;
}

interface Scan {
  readonly text: string;
  readonly from: number;
  readonly carriedWork: number;
  readonly carriedChars: number;
  readonly ceiling: number;
  work: number;
  exits: number;
  lines: number;
  since: number;
  coded: number;
  plain: boolean;
  apart: boolean;
  readonly cols: number[];
  readonly marks: number[];
  left: number;
  loose: boolean;
  top: boolean;
  quoted: boolean;
  header: number;
  table: boolean;
  content: number;
  previous: number;
  escaped: boolean;
  skip: number;
  depth: number;
  bracket: number;
  readonly ticks: Map<number, Tick>;
  pending: number;
  ticked: boolean;
  readonly opens: number[];
  readonly widths: number[];
  resource: 0 | 1 | 2 | 3;
  parens: number;
  titles: number;
  angle: boolean;
  links: number;
  trail: number;
  entity: boolean;
  starts: number;
  refused: number;
  addressed: boolean;
  split: number;
  hidden: number;
  reference: number;
  item: boolean;
  sure: boolean;
}

function markdownScanFrom(
  text: string,
  from: number,
  carriedWork: number,
  carriedChars: number,
  ceiling: number,
): Scan {
  return {
    text,
    from,
    carriedWork,
    carriedChars,
    ceiling,
    work: 0,
    exits: 0,
    lines: 0,
    since: 0,
    coded: 0,
    plain: false,
    apart: false,
    cols: [],
    marks: [],
    left: 0,
    loose: true,
    top: false,
    quoted: false,
    header: 0,
    table: false,
    content: from,
    previous: 10,
    escaped: false,
    skip: 0,
    depth: 0,
    bracket: -1,
    ticks: new Map(),
    pending: 0,
    ticked: false,
    opens: [],
    widths: [],
    resource: 0,
    parens: 0,
    titles: 0,
    angle: false,
    links: 0,
    trail: 0,
    entity: false,
    starts: 0,
    refused: 0,
    addressed: false,
    split: 0,
    hidden: 0,
    reference: -1,
    item: false,
    sure: false,
  };
}

function markdownAllowance(scan: Scan, chars: number): number {
  return Math.min(
    scan.ceiling,
    markdownWorkFloor + markdownWorkPerChar * chars,
  );
}

function markdownScanChecked(scan: Scan, at: number): void {
  const chars = at - scan.from + 1;
  const words = chars - scan.coded;
  if (scan.work > markdownAllowance(scan, chars) || words > markdownRunCharsMax)
    scan.plain = true;
  const joined =
    scan.carriedWork +
    scan.work +
    scan.exits * markdownCost.exit * scan.carriedChars;
  if (joined > markdownAllowance(scan, scan.carriedChars + chars))
    scan.apart = true;
}

function markdownScanContent(scan: Scan, at: number): void {
  scan.content = at;
  scan.escaped = false;
  scan.skip = 0;
  scan.depth = 0;
  scan.bracket = -1;
  scan.ticks.clear();
  scan.pending = 0;
  scan.ticked = false;
  scan.opens.length = 0;
  scan.widths.length = 0;
  scan.resource = 0;
  scan.parens = 0;
  scan.titles = 0;
  scan.angle = false;
  scan.links = 0;
  scan.trail = 0;
  scan.entity = false;
  scan.starts = 0;
  scan.refused = 0;
  scan.addressed = false;
  scan.split = 0;
  scan.hidden = 0;
}

function markdownScanTicked(scan: Scan): void {
  if (scan.ticks.size === 0) return;
  scan.ticked = true;
  scan.ticks.clear();
}

function markdownScanWordEnd(scan: Scan): void {
  scan.links = 0;
  scan.trail = 0;
  scan.entity = false;
  scan.starts = 0;
  scan.refused = 0;
  scan.addressed = false;
  scan.split = 0;
  scan.hidden = 0;
  scan.angle = false;
  if (scan.resource === 1) scan.resource = 2;
}

function markdownScanExit(scan: Scan, at: number): void {
  scan.exits += 1;
  scan.work += (at - scan.from) * markdownCost.exit;
}

function markdownScanDoubt(scan: Scan, at: number): void {
  scan.work += (at - scan.content) * markdownCost.lazy;
  markdownScanExit(scan, at);
  scan.loose = true;
  scan.top = false;
  scan.quoted = false;
  scan.table = false;
}

function letter(code: number): boolean {
  const lower = code | 32;
  return code < 128 && lower > 96 && lower < 123;
}

function markdownScanAddressed(
  text: string,
  at: number,
  code: number,
): boolean {
  if ((code | 32) === 119)
    return (
      (text.charCodeAt(at + 1) | 32) === 119 &&
      (text.charCodeAt(at + 2) | 32) === 119 &&
      text.charCodeAt(at + 3) === 46
    );
  const head = text.slice(at, at + 8).toLowerCase();
  return head.startsWith("http://") || head === "https://";
}

function markdownScanLinked(previous: number, code: number): boolean {
  if ((code | 32) !== 119) return !letter(previous);
  return (
    (kindOf(previous) & space) !== 0 ||
    previous === 40 ||
    previous === 42 ||
    previous === 95 ||
    previous === 91 ||
    previous === 93 ||
    previous === 126
  );
}

function markdownScanNamed(scan: Scan, at: number, code: number): void {
  const before = kindOf(scan.previous);
  if ((before & alphanumeric) === 0) scan.starts += 1;
  scan.work += scan.starts * markdownCost.email;
  const lower = code | 32;
  const tried =
    ((before & mailText) === 0 && scan.previous !== 47) ||
    (lower === 119 && scan.previous === 95) ||
    (lower === 104 && !letter(scan.previous));
  if (tried) scan.work += markdownCost.tried;
  if (tried && scan.depth > 0)
    scan.work += (at - scan.bracket) * markdownCost.word;
  if (lower !== 119 && lower !== 104) return;
  if (!markdownScanAddressed(scan.text, at, code)) return;
  scan.addressed = true;
  if (!markdownScanLinked(scan.previous, code)) {
    scan.refused += 1;
    return;
  }
  scan.links += 1;
  scan.work += markdownCost.link;
}

function markdownScanTrail(scan: Scan, code: number, kind: number): void {
  const trailing =
    scan.links > 0 &&
    ((kind & trail) !== 0 || (scan.entity && (kind & alphanumeric) !== 0));
  if (!trailing) {
    scan.trail = 0;
    scan.entity = false;
    return;
  }
  scan.trail += 1;
  scan.work += scan.trail * markdownCost.trail;
  if ((kind & alphanumeric) === 0) scan.entity = code === 38;
}

function markdownScanSplit(scan: Scan, kind: number): void {
  const joined = scan.hidden > 0;
  if (!joined && !scan.addressed) return;
  if ((kind & split) !== 0) {
    scan.split += 1;
    scan.work += scan.split * markdownCost.split;
  } else if (!joined) scan.split = 0;
}

const referenceCharsMax = 32;

function markdownReferenceEnd(text: string, at: number, to: number): number {
  let end = at + 1;
  if (text.charCodeAt(end) === 35) end += 1;
  const from = end;
  const last = Math.min(to, from + referenceCharsMax);
  while (end < last && (kindOf(text.charCodeAt(end)) & alphanumeric) !== 0)
    end += 1;
  return end > from && text.charCodeAt(end) === 59 ? end : -1;
}

function markdownScanUndone(
  scan: Scan,
  at: number,
  code: number,
  to: number,
): boolean {
  if (at <= scan.reference) return true;
  const next = scan.text.charCodeAt(at + 1);
  const escapes =
    code === 92 &&
    !scan.escaped &&
    at + 1 < to &&
    (kindOf(next) & punctuation) !== 0;
  if (code === 38) scan.reference = markdownReferenceEnd(scan.text, at, to);
  if (!escapes && at > scan.reference) return false;
  scan.hidden += 1;
  if (code === 38 && scan.starts > 0) scan.work += markdownCost.mail;
  return true;
}

function markdownScanDoubted(scan: Scan): boolean {
  return scan.resource !== 0 || scan.angle || scan.links > 0;
}

function markdownScanFlanks(
  scan: Scan,
  code: number,
  end: number,
  to: number,
): { readonly opens: boolean; readonly closes: boolean } {
  const next = end < to ? scan.text.charCodeAt(end) : 10;
  const before = markdownSideOf(scan.previous);
  const after = markdownSideOf(next);
  const marks = (side: number): boolean =>
    code !== 126 && (side === 42 || side === 95 || side === 126);
  const opens = after === 0 || (after === 2 && before !== 0) || marks(next);
  const closes =
    before === 0 || (before === 2 && after !== 0) || marks(scan.previous);
  if (code !== 95) return { opens, closes };
  return {
    opens: opens && (before !== 0 || !closes),
    closes: closes && (after !== 0 || !opens),
  };
}

function markdownScanAttention(
  scan: Scan,
  at: number,
  code: number,
  to: number,
): void {
  let end = at + 1;
  while (end < to && scan.text.charCodeAt(end) === code) end += 1;
  scan.skip = end;
  const run = end - at;
  if (run > markdownMarkRunMax) scan.plain = true;
  if (end === scan.text.length || (code === 126 && run !== 2)) return;
  scan.work += markdownCost.mark;
  const { opens, closes } = markdownScanFlanks(scan, code, end, to);
  const sure = code === 42 && !markdownScanDoubted(scan);
  if (!closes) {
    if (opens && sure) {
      scan.opens.push(at);
      scan.widths.push(run);
    }
    return;
  }
  const paired = sure && !opens && scan.widths.at(-1) === run;
  const opener = paired ? (scan.opens.at(-1) ?? at) : scan.content;
  const weight = paired ? markdownCost.pair : markdownCost.attention;
  scan.work += (at - opener + 1) * ((run + 1) >> 1) * weight;
  if (paired) scan.work += markdownCost.paired;
  scan.opens.length = paired ? scan.opens.length - 1 : 0;
  scan.widths.length = scan.opens.length;
}

function markdownScanTicks(scan: Scan, at: number, to: number): void {
  let end = at + 1;
  while (end < to && scan.text.charCodeAt(end) === 96) end += 1;
  scan.skip = end;
  if (end === scan.text.length) return;
  scan.work += markdownCost.mark;
  scan.opens.length = 0;
  scan.widths.length = 0;
  const run = end - at;
  const opened = scan.ticks.get(run);
  if (markdownScanDoubted(scan)) markdownScanTicked(scan);
  if (scan.ticked || opened === undefined) {
    scan.pending += 1;
    if (!scan.ticked)
      scan.ticks.set(run, {
        at,
        depth: scan.depth,
        bracket: scan.bracket,
        pending: scan.pending - 1,
      });
    return;
  }
  for (const [width, tick] of scan.ticks)
    if (tick.at >= opened.at) scan.ticks.delete(width);
  scan.depth = opened.depth;
  scan.bracket = opened.bracket;
  scan.pending = opened.pending;
}

function markdownScanClosed(scan: Scan, at: number): void {
  scan.work += (at - scan.content + 1) * markdownCost.close + markdownCost.mark;
  scan.opens.length = 0;
  scan.widths.length = 0;
  const sure =
    scan.ticks.size === 0 && !scan.ticked && !markdownScanDoubted(scan);
  if (sure && scan.depth > 0) scan.depth -= 1;
  if (scan.depth === 0) scan.bracket = -1;
  if (scan.text.charCodeAt(at + 1) !== 40) return;
  scan.titles += 1;
  const angled = scan.text.charCodeAt(at + 2) === 60;
  scan.resource = scan.resource === 0 && !angled ? 1 : 3;
  scan.parens = -1;
}

function markdownScanTitled(scan: Scan, code: number): void {
  if (code === 34 || code === 39 || code === 40) scan.resource = 3;
  else {
    scan.resource = 0;
    scan.titles -= 1;
  }
}

function markdownScanMark(
  scan: Scan,
  at: number,
  code: number,
  to: number,
): void {
  if (code === 42 || code === 95 || code === 126)
    markdownScanAttention(scan, at, code, to);
  else if (code === 96) markdownScanTicks(scan, at, to);
  else if (code === 93) markdownScanClosed(scan, at);
  else if (code === 91) {
    scan.depth += 1;
    if (scan.depth === 1) scan.bracket = at;
    scan.work += markdownCost.mark;
  } else if (code === 40 && scan.resource === 1) scan.parens += 1;
  else if (code === 41 && scan.resource === 1) {
    scan.parens -= 1;
    if (scan.parens >= 0) return;
    scan.resource = 0;
    scan.titles -= 1;
  } else if (code === 60) {
    scan.links = 0;
    scan.angle = true;
    scan.work += markdownCost.mark;
  } else if (code === 62) scan.angle = false;
  else if (code === 124) {
    markdownScanTicked(scan);
    scan.work += markdownCost.cell;
  } else if (code === 38) scan.work += markdownCost.mark;
}

function markdownScanChar(
  scan: Scan,
  at: number,
  code: number,
  to: number,
): void {
  const kind = kindOf(code);
  if ((kind & space) !== 0) {
    markdownScanWordEnd(scan);
    return;
  }
  if (scan.resource === 2) markdownScanTitled(scan, code);
  if ((kind & mailText) !== 0) markdownScanNamed(scan, at, code);
  else if (!markdownScanUndone(scan, at, code, to)) {
    if (code === 64 && scan.starts > 0) scan.work += markdownCost.mail;
    scan.starts = 0;
  }
  markdownScanTrail(scan, code, kind);
  markdownScanSplit(scan, kind);
  if ((kind & punctuation) === 0) return;
  const escaped = scan.escaped;
  const next = scan.text.charCodeAt(at + 1);
  const escapes = (kindOf(next) & punctuation) !== 0;
  scan.escaped = code === 92 && !escaped && at + 1 < to && escapes;
  if (scan.escaped) scan.work += markdownCost.escape;
  if (scan.escaped && next === 96) markdownScanTicked(scan);
  if (!escaped && at >= scan.skip) markdownScanMark(scan, at, code, to);
}

function markdownScanWords(scan: Scan, from: number, to: number): void {
  const text = scan.text;
  for (let at = from; at < to && !scan.plain; at += 1) {
    const code = text.charCodeAt(at);
    scan.work +=
      markdownCost.char +
      scan.links * markdownCost.forward +
      scan.refused * markdownCost.refused +
      scan.hidden * markdownCost.hidden +
      scan.pending * markdownCost.tick +
      scan.titles * markdownCost.title;
    markdownScanChar(scan, at, code, to);
    scan.previous = code;
    markdownScanChecked(scan, at);
  }
}

const linePlain = 0;
const lineBlank = 1;
const linePending = 2;
const lineFence = 3;
const lineQuote = 4;
const lineItem = 5;

interface Line {
  readonly kind: number;
  readonly indent: number;
  readonly tabbed: boolean;
  readonly at: number;
  readonly words: number;
  readonly mark: number;
  readonly one: boolean;
  readonly marks: number;
  readonly nested: number;
}

function digit(code: number): boolean {
  return code > 47 && code < 58;
}

const markNone = -1;
const markPending = -2;

function markdownMarkEnd(text: string, at: number, end: number): number {
  const code = text.charCodeAt(at);
  if (code === 62) return at + 1;
  let after = at + 1;
  if (digit(code)) {
    while (after < end && after - at < 9 && digit(text.charCodeAt(after)))
      after += 1;
    if (after === end) return end === text.length ? markPending : markNone;
    const delimiter = text.charCodeAt(after);
    if (delimiter !== 46 && delimiter !== 41) return markNone;
    after += 1;
  } else if (code !== 45 && code !== 43 && code !== 42) return markNone;
  if (after === end) return end === text.length ? markPending : after;
  return markdownBlankCode(text.charCodeAt(after)) ? after : markNone;
}

function markdownMarksFrom(
  text: string,
  from: number,
  end: number,
): Pick<Line, "marks" | "nested"> {
  let marks = 0;
  let listed = -1;
  let at = from;
  while (marks <= markdownLineMarksMax && at < end) {
    const after = markdownMarkEnd(text, at, end);
    if (after < 0) break;
    if (listed < 0 && text.charCodeAt(at) !== 62) listed = marks;
    marks += 1;
    at = after;
    while (at < end && markdownBlankCode(text.charCodeAt(at))) at += 1;
  }
  return { marks, nested: listed < 0 ? 0 : marks - listed - 1 };
}

function markdownFenceOpens(text: string, at: number, end: number): boolean {
  const code = text.charCodeAt(at);
  if (code !== 96 && code !== 126) return false;
  let after = at + 1;
  while (after < end && text.charCodeAt(after) === code) after += 1;
  if (after - at < 3) return after === end && end === text.length;
  return code === 126 || !text.slice(after, end).includes("`");
}

function markdownLineRead(text: string, start: number, end: number): Line {
  let at = start;
  while (at < end && text.charCodeAt(at) === 32) at += 1;
  const indent = at - start;
  let tabbed = false;
  while (at < end && markdownBlankCode(text.charCodeAt(at))) {
    tabbed = true;
    at += 1;
  }
  const none = { mark: 0, one: false, marks: 0, nested: 0 };
  const line = { indent, tabbed, at, words: at, ...none };
  if (at === end) return { ...line, kind: lineBlank };
  if (indent === 0 && !tabbed && markdownFenceOpens(text, at, end))
    return { ...line, kind: lineFence };
  const after = markdownMarkEnd(text, at, end);
  if (after === markPending) return { ...line, kind: linePending };
  if (after === markNone) return { ...line, kind: linePlain };
  const code = text.charCodeAt(at);
  let words = after;
  while (words < end && markdownBlankCode(text.charCodeAt(words))) {
    if (text.charCodeAt(words) === 9 || words - after > 3) tabbed = true;
    words += 1;
  }
  if (code !== 62 && words === end && end === text.length)
    return { ...line, kind: linePending };
  return {
    indent,
    tabbed,
    at,
    words,
    kind: code === 62 ? lineQuote : lineItem,
    mark: digit(code) ? text.charCodeAt(after - 1) : code,
    one: digit(code) && after - at === 2 && code === 49,
    ...markdownMarksFrom(text, at, end),
  };
}

function markdownHeaderCells(text: string, start: number, end: number): number {
  let cells = 0;
  let parts = 0;
  let divided = false;
  let at = start;
  while (at < end) {
    const code = text.charCodeAt(at);
    at += 1;
    if (markdownBlankCode(code)) continue;
    parts += 1;
    if (divided) cells += 1;
    divided = code === 124;
    if (divided) continue;
    at -= 1;
    while (at < end) {
      const held = text.charCodeAt(at);
      if (held === 124 || markdownBlankCode(held)) break;
      at += 1;
      const next = text.charCodeAt(at);
      if (held === 92 && at < end && (next === 92 || next === 124)) at += 1;
    }
  }
  return parts > 1 ? cells : 0;
}

function markdownRuleCells(text: string, start: number, end: number): number {
  let cells = 0;
  let at = start;
  while (at < end) {
    if (text.charCodeAt(at) !== 124) return 0;
    at += 1;
    while (at < end && markdownBlankCode(text.charCodeAt(at))) at += 1;
    if (at === end) break;
    if (text.charCodeAt(at) === 58) at += 1;
    const dashes = at;
    while (at < end && text.charCodeAt(at) === 45) at += 1;
    if (at === dashes) return 0;
    cells += 1;
    if (at < end && text.charCodeAt(at) === 58) at += 1;
    while (at < end && markdownBlankCode(text.charCodeAt(at))) at += 1;
  }
  return cells;
}

function markdownScanPopped(scan: Scan, indent: number): number {
  let popped = 0;
  while (scan.cols.length > 0 && (scan.cols.at(-1) ?? 0) > indent) {
    scan.cols.pop();
    scan.left = scan.marks.pop() ?? 0;
    popped += 1;
  }
  return popped;
}

function markdownScanItem(
  scan: Scan,
  line: Line,
  start: number,
  end: number,
  popped: number,
): boolean {
  const bullet = line.mark !== 46 && line.mark !== 41;
  const sibling = popped > 0 && scan.left === line.mark && !scan.loose;
  if (line.words === end) return false;
  const next = sibling || scan.item;
  if (!bullet && !line.one && !next && scan.since > 1) return false;
  if (popped > 1 || scan.loose) markdownScanExit(scan, start);
  scan.loose = line.indent > 0 && scan.loose;
  scan.top = false;
  scan.quoted = false;
  scan.table = false;
  if (line.marks > 1 || line.tabbed) scan.loose = true;
  else {
    scan.cols.push(line.words - start);
    scan.marks.push(line.mark);
  }
  markdownScanContent(scan, line.words);
  scan.sure = line.at === start;
  return true;
}

function markdownHeadingOpens(text: string, at: number, end: number): boolean {
  let after = at;
  while (after < end && text.charCodeAt(after) === 35) after += 1;
  const hashes = after - at;
  if (hashes === 0 || hashes > 6) return false;
  return after === end || markdownBlankCode(text.charCodeAt(after));
}

function markdownScanPlain(
  scan: Scan,
  line: Line,
  start: number,
  end: number,
  popped: number,
): void {
  const margin = line.indent === 0 && !line.tabbed;
  const piped = margin && scan.text.charCodeAt(start) === 124;
  if (scan.since === 1) {
    markdownScanExit(scan, start);
    scan.loose = !margin;
    scan.top = margin;
    if (piped) scan.header = markdownHeaderCells(scan.text, start, end);
    return;
  }
  if (!scan.top && (popped > 0 || scan.loose || scan.quoted))
    markdownScanDoubt(scan, start);
  const whole = end < scan.text.length;
  if (scan.since === 2 && scan.header > 0 && piped && whole)
    scan.table = markdownRuleCells(scan.text, start, end) === scan.header;
  else if (scan.table && piped) markdownScanContent(scan, start);
  else scan.table = false;
}

function markdownScanLine(
  scan: Scan,
  line: Line,
  start: number,
  end: number,
): number {
  if (line.marks > markdownLineMarksMax) scan.plain = true;
  scan.work += line.nested * markdownCost.line;
  const popped = markdownScanPopped(scan, line.indent);
  const near = line.indent - (scan.cols.at(-1) ?? 0) < 4;
  if (line.kind === lineItem && near) {
    if (markdownScanItem(scan, line, start, end, popped)) return line.words;
    markdownScanDoubt(scan, start);
    return line.at;
  }
  if (line.kind !== lineQuote) {
    markdownScanPlain(scan, line, start, end, popped);
    scan.sure =
      line.at === start && markdownHeadingOpens(scan.text, start, end);
    return line.at;
  }
  const own =
    line.indent === 0 &&
    !line.tabbed &&
    line.marks === 1 &&
    (scan.since === 1 || scan.quoted);
  if (own) {
    scan.loose = false;
    scan.top = false;
    scan.quoted = true;
  } else markdownScanDoubt(scan, start);
  scan.sure = line.at === start;
  return line.at;
}

function markdownScanLineBegun(scan: Scan): boolean {
  scan.lines += 1;
  scan.since += 1;
  if (scan.lines > markdownRunLinesMax) scan.plain = true;
  if (scan.plain) return false;
  scan.work += markdownCost.line;
  markdownScanWordEnd(scan);
  markdownScanTicked(scan);
  scan.escaped = false;
  scan.previous = 10;
  return true;
}

function markdownScanTaken(
  scan: Scan,
  line: Line,
  start: number,
  end: number,
): void {
  scan.sure = false;
  if (markdownScanLineBegun(scan))
    markdownScanWords(scan, markdownScanLine(scan, line, start, end), end);
}

function markdownRunOf(
  scan: Scan,
  end: number,
  stop: MarkdownRun["stop"],
  fresh: boolean,
): MarkdownRun {
  return {
    end,
    stop,
    work: scan.work,
    exits: scan.exits,
    plain: scan.plain,
    apart: scan.apart || scan.plain,
    fresh,
  };
}

function markdownScanSunk(scan: Scan, start: number, held: number): void {
  if (scan.plain || held === 0) return;
  let columns = 0;
  for (let at = start; markdownBlankCode(scan.text.charCodeAt(at)); at += 1)
    columns += markdownBlankColumns(scan.text.charCodeAt(at));
  scan.work += columns * held * markdownCost.sunk;
}

interface Cut {
  readonly at: number;
  readonly work: number;
  readonly exits: number;
}

function markdownQuoteUnder(text: string, at: number, end: number): boolean {
  if (text.charCodeAt(at) !== 62) return false;
  const after = at + (text.charCodeAt(at + 1) === 32 ? 2 : 1);
  return after >= end || markdownBlankCode(text.charCodeAt(after));
}

function markdownRunCut(scan: Scan, cut: Cut, fresh: boolean): MarkdownRun {
  return {
    end: cut.at,
    stop: "cut",
    work: cut.work,
    exits: cut.exits,
    plain: false,
    apart: scan.apart,
    fresh,
  };
}

function markdownScanRestart(scan: Scan, at: number): void {
  scan.cols.length = 0;
  scan.marks.length = 0;
  scan.left = 0;
  scan.loose = true;
  scan.top = false;
  scan.quoted = false;
  scan.header = 0;
  scan.table = false;
  scan.since = 0;
  markdownScanContent(scan, at);
}

function markdownScanFenced(
  scan: Scan,
  start: number,
  end: number,
  depth: number,
  opening: boolean,
): void {
  scan.sure = false;
  if (!scan.plain) scan.work += depth * markdownCost.code;
  if (opening && !scan.plain) {
    markdownScanExit(scan, start);
    markdownScanContent(scan, start);
    if (markdownScanLineBegun(scan)) markdownScanWords(scan, start, end);
  } else if (!scan.plain) {
    scan.coded += end - start + 1;
    markdownScanChecked(scan, start);
    scan.work += (end - start) * markdownCost.coded;
    markdownScanChecked(scan, end);
  }
  markdownScanRestart(scan, end + 1);
}

function markdownRunEnded(
  scan: Scan,
  line: Line,
  at: number,
  fresh: boolean,
): MarkdownRun {
  if (line.kind === lineFence) return markdownRunOf(scan, at, "fence", fresh);
  if (!scan.top && (scan.quoted || scan.loose)) {
    markdownScanExit(scan, at);
    markdownScanChecked(scan, at - 1);
  }
  return markdownRunOf(scan, at, "blank", fresh);
}

export function markdownRunScanned(
  text: string,
  from: number,
  carriedWork = 0,
  carriedChars = 0,
  nesting: MarkdownNesting = markdownNestingBegun(),
): MarkdownRun {
  const scan = markdownScanFrom(
    text,
    from,
    carriedWork,
    carriedChars,
    markdownWorkMax,
  );
  let fresh = false;
  let cut: Cut | undefined;
  let under: Cut | undefined;
  let at = from;
  while (at < text.length) {
    const newline = text.indexOf("\n", at);
    const end = newline < 0 ? text.length : newline;
    const { fence: open, held } = nesting;
    const depth = markdownNestingLine(nesting, text, at, end);
    const line = markdownLineRead(text, at, end);
    const ends = line.kind === lineBlank || line.kind === lineFence;
    if (depth === 0 && ends && newline >= 0)
      return markdownRunEnded(scan, line, at, fresh);
    if (newline < 0 && (depth > 0 || ends || line.kind === linePending)) {
      scan.work += (end - at) * markdownCost.char;
      break;
    }
    const { work, exits } = scan;
    const opening = nesting.fence !== undefined && nesting.fence !== open;
    if (depth > 0) {
      if (at === from) fresh = text.charCodeAt(at) === 62;
      markdownScanFenced(scan, at, end, depth, opening);
    } else {
      if (at === from)
        fresh = line.indent === 0 && !line.tabbed && line.kind !== lineItem;
      scan.item = nesting.item;
      markdownScanSunk(scan, at, held);
      markdownScanTaken(scan, line, at, end);
    }
    const ended = cut ?? under;
    if (scan.plain && ended !== undefined)
      return markdownRunCut(scan, ended, fresh);
    if (scan.sure && at > from) {
      if (markdownQuoteUnder(text, at, end)) under = { at, work, exits };
      else cut = { at, work, exits };
    }
    at = newline < 0 ? end : end + 1;
  }
  return markdownRunOf(scan, text.length, "end", fresh);
}

export interface MarkdownWords {
  readonly work: number;
  readonly plain: boolean;
}

export function markdownWordsScanned(text: string): MarkdownWords {
  const scan = markdownScanFrom(text, 0, 0, 0, markdownWordsWorkMax);
  let at = 0;
  while (at < text.length && markdownScanLineBegun(scan)) {
    const newline = text.indexOf("\n", at);
    const end = newline < 0 ? text.length : newline;
    markdownScanWords(scan, at, end);
    markdownScanChecked(scan, end - 1);
    at = end + 1;
  }
  return { work: scan.work, plain: scan.plain };
}

export function markdownWordsPass(text: string): boolean {
  return !markdownWordsScanned(text).plain;
}
