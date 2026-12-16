import { markdownBlank, markdownBlankCut } from "./markdownPieces.ts";
import { markdownLineRead, markdownSectionRead } from "./markdownTree.ts";
import type {
  MarkdownBlock,
  MarkdownNode,
  MarkdownNodeOf,
  MarkdownParent,
} from "./markdownTree.ts";

type Code = MarkdownNodeOf<"code">;
type ListItem = MarkdownNodeOf<"listItem">;

interface MarkdownWritingOpen {
  readonly mark: "*" | "~";
  readonly written: number;
  readonly both: boolean;
  readonly at: number;
  readonly end: number;
  readonly waits: boolean;
  count: number;
}

const drawnRemoved = 1;
const drawnEscaped = 2;

interface MarkdownWritingScan {
  readonly content: string;
  at: number;
  cut: number;
  code: string;
  readonly drawn: Uint8Array;
  unreferenced: boolean;
  readonly opens: MarkdownWritingOpen[];
  readonly tildes: number[];
  readonly bottoms: number[];
  readonly brackets: { readonly at: number; readonly linked: boolean }[];
}

const markdownWritingSpacePattern = /\s/u;
const markdownWritingPunctuationPattern = /[\p{P}\p{S}]/u;
const markdownWritingWordPattern = /[\p{L}\p{N}_]/u;

function markdownWritingAmong(set: string, character: string): boolean {
  return character !== "" && set.includes(character);
}

function markdownWritingSpace(character: string): boolean {
  return character === "" || markdownWritingSpacePattern.test(character);
}

function markdownWritingPunctuation(character: string): boolean {
  return markdownWritingPunctuationPattern.test(character);
}

function markdownWritingFlanks(
  content: string,
  at: number,
  end: number,
): { readonly opens: boolean; readonly closes: boolean } {
  const before = content.charAt(at - 1);
  const after = content.charAt(end);
  const spaceBefore = markdownWritingSpace(before);
  const spaceAfter = markdownWritingSpace(after);
  const markBefore = markdownWritingPunctuation(before);
  const markAfter = markdownWritingPunctuation(after);
  return {
    opens: !spaceAfter && (!markAfter || spaceBefore || markBefore),
    closes: !spaceBefore && (!markBefore || spaceAfter || markAfter),
  };
}

function markdownWritingRunEnd(content: string, at: number): number {
  const mark = content.charCodeAt(at);
  let end = at;
  while (content.charCodeAt(end) === mark) end += 1;
  return end;
}

function markdownWritingPairs(
  open: MarkdownWritingOpen,
  written: number,
  both: boolean,
): boolean {
  if (!open.both && !both) return true;
  if ((open.written + written) % 3 !== 0) return true;
  return open.written % 3 === 0 && written % 3 === 0;
}

function markdownWritingOpensCut(
  scan: MarkdownWritingScan,
  length: number,
): void {
  scan.opens.length = length;
  while ((scan.tildes.at(-1) ?? -1) >= length) scan.tildes.pop();
  for (let kind = 0; kind < scan.bottoms.length; kind += 1)
    scan.bottoms[kind] = Math.min(scan.bottoms[kind] ?? 0, length);
}

function markdownWritingOpener(
  scan: MarkdownWritingScan,
  written: number,
  both: boolean,
): number | undefined {
  const kind = (written % 3) * 2 + (both ? 1 : 0);
  const bottom = scan.bottoms[kind] ?? 0;
  for (let at = scan.opens.length - 1; at >= bottom; at -= 1) {
    const open = scan.opens[at];
    if (open?.mark === "*" && markdownWritingPairs(open, written, both))
      return at;
  }
  scan.bottoms[kind] = scan.opens.length;
  return undefined;
}

function markdownWritingClosed(
  scan: MarkdownWritingScan,
  written: number,
  both: boolean,
): number {
  let count = written;
  while (count > 0) {
    const at = markdownWritingOpener(scan, written, both);
    const open = at === undefined ? undefined : scan.opens[at];
    if (at === undefined || open === undefined) break;
    const used = open.count >= 2 && count >= 2 ? 2 : 1;
    open.count -= used;
    count -= used;
    markdownWritingOpensCut(scan, open.count === 0 ? at : at + 1);
  }
  return count;
}

function markdownWritingStars(scan: MarkdownWritingScan): void {
  const at = scan.at;
  const end = markdownWritingRunEnd(scan.content, at);
  scan.at = end;
  if (end === scan.content.length) {
    scan.cut = at;
    return;
  }
  const flanks = markdownWritingFlanks(scan.content, at, end);
  const both = flanks.opens && flanks.closes;
  const written = end - at;
  const count = flanks.closes
    ? markdownWritingClosed(scan, written, both)
    : written;
  if (count === 0 || !flanks.opens) return;
  const before = scan.content.charAt(at - 1);
  const waits =
    !markdownWritingSpace(before) && !markdownWritingPunctuation(before);
  scan.opens.push({ mark: "*", written, both, at, end, waits, count });
}

function markdownWritingTildes(scan: MarkdownWritingScan): void {
  const at = scan.at;
  const end = markdownWritingRunEnd(scan.content, at);
  scan.at = end;
  if (end === scan.content.length) {
    scan.cut = at;
    return;
  }
  if (end - at !== 2) return;
  const flanks = markdownWritingFlanks(scan.content, at, end);
  const open = scan.tildes.at(-1);
  if (flanks.closes && open !== undefined) markdownWritingOpensCut(scan, open);
  else if (flanks.opens) {
    scan.tildes.push(scan.opens.length);
    scan.opens.push({
      mark: "~",
      written: 2,
      both: false,
      at,
      end,
      waits: false,
      count: 2,
    });
  }
}

function markdownWritingUnderscores(scan: MarkdownWritingScan): void {
  const end = markdownWritingRunEnd(scan.content, scan.at);
  if (end === scan.content.length) scan.cut = scan.at;
  scan.at = end;
}

function markdownWritingCodeClose(
  content: string,
  from: number,
  width: number,
): number {
  let at = content.indexOf("`", from);
  while (at !== -1) {
    const end = markdownWritingRunEnd(content, at);
    if (end - at === width) return at;
    at = content.indexOf("`", end);
  }
  return -1;
}

function markdownWritingCode(scan: MarkdownWritingScan): void {
  const content = scan.content;
  const at = scan.at;
  const end = markdownWritingRunEnd(content, at);
  const close = markdownWritingCodeClose(content, end, end - at);
  if (close !== -1) {
    scan.at = close + (end - at);
    return;
  }
  scan.at = content.length;
  if (end === content.length) {
    scan.cut = at;
    return;
  }
  let cut = content.length;
  while (cut > end && content.charCodeAt(cut - 1) === 96) cut -= 1;
  if (markdownBlank(content.slice(end, cut))) scan.cut = at;
  else {
    scan.cut = cut;
    scan.code = "`".repeat(end - at);
  }
}

const markdownWritingReferencePattern =
  /^\[\[\s*(?:t(?:i(?:c(?:k(?:e(?:t\s*(?::\s*(?:[1-9]\d*\s*\]?)?)?)?)?)?)?)?)?$/iu;

function markdownWritingBracketRemoved(
  scan: MarkdownWritingScan,
  at: number,
): void {
  scan.drawn[at] = drawnRemoved;
  if (scan.content.charAt(at - 1) === "!") scan.drawn[at - 1] = drawnRemoved;
}

function markdownWritingBracketOpen(scan: MarkdownWritingScan): void {
  const content = scan.content;
  const at = scan.at;
  if (content.charAt(at + 1) === "[" && !scan.unreferenced) {
    const close = content.indexOf("]]", at + 2);
    if (close !== -1) {
      scan.at = close + 2;
      return;
    }
    scan.unreferenced = true;
    if (markdownWritingReferencePattern.test(content.slice(at))) {
      scan.cut = at;
      scan.at = content.length;
      return;
    }
  }
  const linked = !markdownWritingWordPattern.test(content.charAt(at - 1));
  scan.brackets.push({ at, linked });
  scan.at = at + 1;
}

function markdownWritingAddressEnd(content: string, from: number): number {
  let depth = 1;
  for (let at = from; at < content.length; at += 1) {
    const character = content.charAt(at);
    if (character === "\\") at += 1;
    else if (character === "(") depth += 1;
    else if (character === ")") depth -= 1;
    if (depth === 0) return at + 1;
  }
  return -1;
}

function markdownWritingBracketClose(scan: MarkdownWritingScan): void {
  const content = scan.content;
  const at = scan.at;
  const open = scan.brackets.pop();
  scan.at = at + 1;
  if (open === undefined) return;
  if (at + 1 === content.length) {
    if (!open.linked) return;
    markdownWritingBracketRemoved(scan, open.at);
    scan.drawn[at] = drawnRemoved;
    return;
  }
  if (content.charAt(at + 1) !== "(") return;
  const end = markdownWritingAddressEnd(content, at + 2);
  if (end !== -1) {
    scan.at = end;
    return;
  }
  markdownWritingBracketRemoved(scan, open.at);
  scan.cut = at;
  scan.at = content.length;
}

const markdownWritingAddressStarts = ["http://", "https://", "mailto:"];

const markdownWritingAddressStartChars = 8;

function markdownWritingAddressBegun(rest: string): boolean {
  const written = rest.slice(0, markdownWritingAddressStartChars).toLowerCase();
  return markdownWritingAddressStarts.some(
    (start) => start.startsWith(written) || written.startsWith(start),
  );
}

const markdownWritingAngledPattern =
  /^(?:[A-Za-z][A-Za-z0-9+.-]{1,31}:|[A-Za-z0-9.+_-]+@[A-Za-z0-9.-]+$)/u;

const markdownWritingNameCharsMax = 64;

const markdownWritingNamePattern = /^[A-Za-z0-9.+_-]*$/u;
const markdownWritingEmailPattern = /^[A-Za-z0-9.+_-]+@[A-Za-z0-9.-]*$/u;

function markdownWritingAngle(scan: MarkdownWritingScan): void {
  const content = scan.content;
  const at = scan.at;
  let end = at + 1;
  while (end < content.length) {
    const code = content.charCodeAt(end);
    if (code === 60 || code === 62 || markdownWritingSpace(content.charAt(end)))
      break;
    end += 1;
  }
  const held = content.slice(at + 1, end);
  scan.at = at + 1;
  if (end < content.length) {
    const whole = content.charCodeAt(end) === 62;
    if (whole && markdownWritingAngledPattern.test(held)) scan.at = end + 1;
    return;
  }
  const email = markdownWritingEmailPattern.test(held);
  if (markdownWritingAddressBegun(held) || email) scan.drawn[at] = drawnRemoved;
  else if (
    held.length <= markdownWritingNameCharsMax &&
    markdownWritingNamePattern.test(held)
  )
    scan.cut = at;
  else return;
  scan.at = content.length;
}

const markdownWritingBareTrail = "?!.,:*_~";

function markdownWritingBareEnd(content: string, at: number): number {
  if (markdownWritingWordPattern.test(content.charAt(at - 1))) return at;
  const head = content.slice(at, at + markdownWritingAddressStartChars);
  if (!/^(?:https?:\/\/|www\.)/iu.test(head)) return at;
  let end = at;
  while (end < content.length) {
    const character = content.charAt(end);
    if (character === "<" || markdownWritingSpace(character)) break;
    end += 1;
  }
  while (
    end > at &&
    markdownWritingAmong(markdownWritingBareTrail, content.charAt(end - 1))
  )
    end -= 1;
  return end;
}

const markdownWritingReferenceCharsMax = 33;

function markdownWritingReferenceBegun(content: string, at: number): boolean {
  return (
    content.length - at <= markdownWritingReferenceCharsMax &&
    /^&#?[A-Za-z0-9]*$/u.test(content.slice(at))
  );
}

function markdownWritingStep(scan: MarkdownWritingScan): void {
  const content = scan.content;
  const at = scan.at;
  const character = content.charAt(at);
  const last = at === content.length - 1;
  if (character === "\\") {
    if (last) scan.cut = at;
    scan.at = at + 2;
  } else if (character === "`") markdownWritingCode(scan);
  else if (character === "*") markdownWritingStars(scan);
  else if (character === "~") markdownWritingTildes(scan);
  else if (character === "_") markdownWritingUnderscores(scan);
  else if (character === "[") markdownWritingBracketOpen(scan);
  else if (character === "]") markdownWritingBracketClose(scan);
  else if (character === "<") markdownWritingAngle(scan);
  else if (character === "!" && last) {
    scan.cut = at;
    scan.at = at + 1;
  } else if (character === "&" && markdownWritingReferenceBegun(content, at)) {
    scan.cut = at;
    scan.at = content.length;
  } else if (/[hw]/iu.test(character))
    scan.at = Math.max(markdownWritingBareEnd(content, at), at + 1);
  else scan.at = at + 1;
}

function markdownWritingKept(scan: MarkdownWritingScan, to: number): string {
  const parts: string[] = [];
  let from = 0;
  for (let at = 0; at < to; at += 1) {
    const drawn = scan.drawn[at] ?? 0;
    if (drawn === 0) continue;
    parts.push(scan.content.slice(from, at));
    if (drawn === drawnEscaped) parts.push("\\");
    from = drawn === drawnRemoved ? at + 1 : at;
  }
  parts.push(scan.content.slice(from, to));
  return parts.join("");
}

function markdownWritingBlank(
  scan: MarkdownWritingScan,
  from: number,
  to: number,
): boolean {
  for (let at = from; at < to; at += 1)
    if (
      scan.drawn[at] !== drawnRemoved &&
      !markdownWritingSpace(scan.content.charAt(at))
    )
      return false;
  return true;
}

const markdownWritingKinds = 6;

function markdownWritingScanned(content: string): MarkdownWritingScan {
  const scan: MarkdownWritingScan = {
    content,
    at: 0,
    cut: content.length,
    code: "",
    drawn: new Uint8Array(content.length),
    unreferenced: false,
    opens: [],
    tildes: [],
    bottoms: new Array<number>(markdownWritingKinds).fill(0),
    brackets: [],
  };
  while (scan.at < content.length && scan.cut === content.length)
    markdownWritingStep(scan);
  for (const bracket of scan.brackets)
    if (bracket.linked && bracket.at < scan.cut)
      markdownWritingBracketRemoved(scan, bracket.at);
  return scan;
}

function markdownWritingCloseAt(kept: string): number {
  let end = kept.length;
  while (end > 0) {
    const start = kept.lastIndexOf("\n", end - 1) + 1;
    let last = end;
    while (
      last > start &&
      markdownWritingAmong(" \t>*~", kept.charAt(last - 1))
    )
      last -= 1;
    if (last > start) {
      while (markdownWritingAmong(" \t", kept.charAt(end - 1))) end -= 1;
      return end;
    }
    end = start - 1;
  }
  return -1;
}

export function markdownWritingInline(content: string): string {
  const scan = markdownWritingScanned(content);
  const opens = scan.opens.filter((open) => open.at < scan.cut);
  let cut = scan.cut;
  let last = opens.at(-1);
  while (last !== undefined && markdownWritingBlank(scan, last.end, cut)) {
    cut = last.at;
    opens.pop();
    last = opens.at(-1);
  }
  const closing = opens
    .filter((open) => !open.waits)
    .toReversed()
    .map((open) => open.mark.repeat(open.count))
    .join("");
  if (closing !== "")
    for (const open of opens)
      if (open.waits)
        scan.drawn.fill(drawnEscaped, open.at, open.at + open.count);
  const kept = markdownWritingKept(scan, cut);
  if (scan.code !== "") return `${kept}${scan.code}${closing}`;
  const at = markdownWritingCloseAt(kept);
  if (at === -1) return kept;
  return `${kept.slice(0, at)}${closing}${kept.slice(at)}`;
}

const markdownWritingAlonePattern =
  /^(?:[ \t>]|(?:[-+*]|\d{1,9}[.)])[ \t])*(?:#{1,6}|\+|[-*_:|](?:[ \t]*[-*_:|])*|\d{1,9}[.)]?)?[ \t]*$/u;

const markdownWritingAloneCharsMax = 64;

const markdownWritingTaskPattern = /^\[(?:[ xX]\]?)?[ \t\n]*$/u;

interface MarkdownWritingLeaf {
  readonly node: MarkdownNode;
  readonly held: readonly MarkdownParent[];
}

const markdownWritingHolderTypes: readonly string[] = [
  "list",
  "listItem",
  "blockquote",
  "table",
  "tableRow",
];

function markdownWritingHolds(node: MarkdownNode): node is MarkdownParent {
  return markdownWritingHolderTypes.includes(node.type);
}

function markdownWritingLeaf(
  blocks: readonly MarkdownBlock[],
): MarkdownWritingLeaf | undefined {
  const held: MarkdownParent[] = [];
  let node: MarkdownNode | undefined = blocks.at(-1);
  while (node !== undefined) {
    const last: MarkdownNode | undefined = markdownWritingHolds(node)
      ? node.children.at(-1)
      : undefined;
    if (last === undefined || !markdownWritingHolds(node))
      return { node, held };
    held.push(node);
    node = last;
  }
  return undefined;
}

function markdownWritingChildren(
  blocks: MarkdownBlock[],
  parent: MarkdownParent | undefined,
): MarkdownNode[] {
  return parent === undefined ? blocks : parent.children;
}

function markdownWritingPlaced(
  blocks: MarkdownBlock[],
  leaf: MarkdownWritingLeaf,
  nodes: readonly MarkdownNode[],
): void {
  const children = markdownWritingChildren(blocks, leaf.held.at(-1));
  children.splice(children.length - 1, 1, ...nodes);
}

function markdownWritingPruned(
  blocks: MarkdownBlock[],
  leaf: MarkdownWritingLeaf,
): void {
  for (let at = leaf.held.length - 1; at >= -1; at -= 1) {
    const children = markdownWritingChildren(blocks, leaf.held[at]);
    children.pop();
    if (children.length > 0) return;
  }
}

function markdownWritingSpan(node: MarkdownNode): {
  readonly start: number;
  readonly end: number;
} {
  return {
    start: node.position?.start.offset ?? 0,
    end: node.position?.end.offset ?? 0,
  };
}

function markdownWritingLead(line: string): string {
  let at = 0;
  while (markdownWritingAmong(" \t>", line.charAt(at))) at += 1;
  return line.slice(0, at);
}

function markdownWritingFence(text: string, node: Code): void {
  const lines = text.slice(markdownWritingSpan(node).start).split("\n");
  const fence = /^(?:`{3,}|~{3,})/u.exec(lines[0] ?? "")?.[0];
  if (fence === undefined) return;
  if (lines.length === 1) {
    node.lang = null;
    node.meta = null;
    return;
  }
  const line = lines.at(-1) ?? "";
  const last = line.slice(markdownWritingLead(line).length);
  const mark = fence.charAt(0);
  if (last === "" || last !== mark.repeat(last.length)) return;
  if (last.length >= fence.length) return;
  const cut = node.value.lastIndexOf("\n");
  node.value = cut < 0 ? "" : node.value.slice(0, cut);
}

function markdownWritingPipeLast(line: string): number {
  for (let at = line.length - 1; at >= 0; at -= 1)
    if (line.charAt(at) === "|" && line.charAt(at - 1) !== "\\") return at;
  return 0;
}

function markdownWritingCellWords(cell: string): string | undefined {
  const lead = markdownWritingLead(cell);
  const piped = cell.charAt(lead.length) === "|";
  const content = cell.slice(lead.length + (piped ? 1 : 0));
  let end = content.length;
  while (markdownWritingAmong(" \t", content.charAt(end - 1))) end -= 1;
  const closed =
    content.charAt(end - 1) === "|" && content.charAt(end - 2) !== "\\";
  return closed ? undefined : content;
}

function markdownWritingCells(line: string): number {
  const cells = line
    .replace(/^[ \t]*\|/u, "")
    .replace(/(?<!\\)\|[ \t]*$/u, "")
    .split(/(?<!\\)\|/u);
  return cells.every((cell) => markdownBlank(cell)) ? 0 : cells.length;
}

interface MarkdownWritingHeader {
  readonly above: string;
  readonly table: string | undefined;
}

function markdownWritingHeader(
  lines: readonly string[],
): MarkdownWritingHeader | undefined {
  const above = lines.slice(0, -1);
  const header = lines.at(-1) ?? "";
  if (!header.startsWith("|")) return undefined;
  if ((above.at(-1) ?? "").startsWith("|")) return undefined;
  const at = markdownWritingPipeLast(header);
  const words = markdownWritingCellWords(header.slice(at));
  const cell = words === undefined ? "" : markdownWritingInline(words);
  const written =
    words === undefined ? header : `${header.slice(0, at)}|${cell}`;
  const cells = markdownWritingCells(written);
  return {
    above: above.join("\n"),
    table: cells === 0 ? undefined : `${written}\n|${" --- |".repeat(cells)}`,
  };
}

function markdownWritingCarried(
  leaf: MarkdownWritingLeaf,
  line: string,
): boolean {
  const lead = markdownWritingLead(line);
  const quotes = leaf.held.filter((held) => held.type === "blockquote").length;
  const quoted = lead.split(">").length - 1;
  const listed = leaf.held.some((held) => held.type === "listItem");
  const column = (leaf.node.position?.start.column ?? 1) - 1;
  return quoted < quotes || (listed && lead.length < column);
}

function markdownWritingLines(
  text: string,
  leaf: MarkdownWritingLeaf,
  ticked: boolean,
): {
  readonly lines: readonly string[];
  readonly header: MarkdownWritingHeader | undefined;
} {
  const span = markdownWritingSpan(leaf.node);
  const written = text.slice(span.start, span.end).split("\n");
  const lines = written.map((line, at) => {
    if (at > 0) return line.slice(markdownWritingLead(line).length);
    return ticked ? line.replace(/^\[[ xX]\][ \t]/u, "") : line;
  });
  const carried =
    written.length > 1 && markdownWritingCarried(leaf, written.at(-1) ?? "");
  return {
    lines,
    header: carried ? undefined : markdownWritingHeader(lines),
  };
}

function markdownWritingTable(
  header: MarkdownWritingHeader,
): readonly MarkdownNode[] | undefined {
  const above = markdownLineRead(header.above);
  const table =
    header.table === undefined ? [] : markdownSectionRead(header.table);
  if (above === undefined || table === undefined) return undefined;
  if (header.table !== undefined && table.at(0)?.type !== "table")
    return undefined;
  const paragraph: MarkdownNode = { type: "paragraph", children: [...above] };
  return [...(above.length === 0 ? [] : [paragraph]), ...table];
}

function markdownWritingParagraph(
  text: string,
  blocks: MarkdownBlock[],
  leaf: MarkdownWritingLeaf,
  node: MarkdownNodeOf<"paragraph">,
): void {
  const after = text.slice(markdownWritingSpan(node).end);
  if (!/^[ \t]*(?:\n[ \t>]*)?$/u.test(after)) return;
  const above = leaf.held.at(-1);
  const item: ListItem | undefined =
    above?.type === "listItem" && above.children.length === 1
      ? above
      : undefined;
  const ticked = typeof item?.checked === "boolean";
  const { lines, header } = markdownWritingLines(text, leaf, ticked);
  const words = `${lines.join("\n")}${after.includes("\n") ? "\n" : ""}`;
  const written = header === undefined ? markdownWritingInline(words) : "";
  const drawn = header === undefined ? written : (header.table ?? header.above);
  const boxed =
    item !== undefined &&
    (markdownWritingTaskPattern.test(lines.join("\n")) ||
      markdownWritingTaskPattern.test(drawn) ||
      (ticked && markdownBlank(drawn)));
  if (boxed) markdownWritingPruned(blocks, leaf);
  else if (header !== undefined) {
    const nodes = markdownWritingTable(header);
    if (nodes !== undefined) markdownWritingPlaced(blocks, leaf, nodes);
  } else if (written !== words) {
    const read = markdownLineRead(written);
    if (read?.length === 0) markdownWritingPlaced(blocks, leaf, []);
    else if (read !== undefined) node.children = [...read];
  }
}

function markdownWritingHeadingWords(line: string): string {
  let start = 0;
  while (line.charAt(start) === " ") start += 1;
  while (line.charAt(start) === "#") start += 1;
  while (markdownWritingAmong(" \t", line.charAt(start))) start += 1;
  let end = line.length;
  while (end > start && markdownWritingAmong(" \t", line.charAt(end - 1)))
    end -= 1;
  let marks = end;
  while (marks > start && line.charAt(marks - 1) === "#") marks -= 1;
  const closed =
    marks < end &&
    (marks === start || markdownWritingAmong(" \t", line.charAt(marks - 1)));
  return line.slice(start, closed ? marks : end);
}

function markdownWritingLine(
  text: string,
  node: MarkdownNodeOf<"heading" | "tableCell">,
): void {
  const span = markdownWritingSpan(node);
  const after = text.slice(span.end);
  if (!markdownBlank(after) || after.includes("\n")) return;
  const block = text.slice(span.start, span.end);
  const words =
    node.type === "heading"
      ? markdownWritingHeadingWords(block)
      : markdownWritingCellWords(block);
  if (words === undefined) return;
  const written = markdownWritingInline(words);
  if (written === words) return;
  const read = markdownLineRead(
    node.type === "heading" ? written : written.replaceAll("\\|", "|"),
  );
  if (read !== undefined) node.children = [...read];
}

function markdownWritingBlock(
  text: string,
  blocks: MarkdownBlock[],
  leaf: MarkdownWritingLeaf,
): void {
  const node = leaf.node;
  if (node.type === "code") markdownWritingFence(text, node);
  else if (node.type === "paragraph")
    markdownWritingParagraph(text, blocks, leaf, node);
  else if (node.type === "heading" || node.type === "tableCell")
    markdownWritingLine(text, node);
}

function markdownWritingBlanksCut(text: string): string {
  const closed = markdownBlankCut(text, 0, text.length);
  const blank = closed < text.length ? text.indexOf("\n", closed + 1) : -1;
  return blank < 0 ? text : text.slice(0, blank + 1);
}

export function markdownWritten(
  written: string,
): readonly MarkdownBlock[] | undefined {
  const raw = markdownWritingBlanksCut(written);
  const lastStart = raw.lastIndexOf("\n") + 1;
  const alone =
    raw.length - lastStart <= markdownWritingAloneCharsMax &&
    markdownWritingAlonePattern.test(raw.slice(lastStart));
  const text = alone ? raw.slice(0, lastStart) : raw;
  const read = markdownSectionRead(text);
  if (read === undefined) return undefined;
  const blocks = [...read];
  const leaf = markdownWritingLeaf(blocks);
  if (leaf !== undefined) markdownWritingBlock(text, blocks, leaf);
  return blocks;
}
