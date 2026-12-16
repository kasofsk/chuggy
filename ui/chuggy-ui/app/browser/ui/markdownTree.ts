import { fromMarkdown } from "mdast-util-from-markdown";
import type { Options } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

import { markdownWordsPass } from "./markdownGuard.ts";
import {
  markdownBlank,
  markdownBlankCut,
  markdownFenceRead,
  markdownPiecesFrom,
} from "./markdownPieces.ts";
import type { MarkdownFence, MarkdownPiece } from "./markdownPieces.ts";

type Root = ReturnType<typeof fromMarkdown>;

export type MarkdownBlock = Root["children"][number];

export type MarkdownNode = Root | MarkdownBlock;

export type MarkdownNodeOf<Kind extends MarkdownNode["type"]> = Extract<
  MarkdownNode,
  { readonly type: Kind }
>;

export type MarkdownParent = Extract<
  MarkdownNode,
  { readonly children: readonly unknown[] }
>;

export type MarkdownInline = MarkdownNodeOf<"paragraph">["children"][number];

const markdownOptions: Options = {
  extensions: [
    gfm({ singleTilde: false }),
    {
      disable: {
        null: [
          "htmlFlow",
          "htmlText",
          "definition",
          "setextUnderline",
          "gfmFootnoteDefinition",
          "gfmFootnoteCall",
          "gfmPotentialFootnoteCall",
        ],
      },
    },
  ],
  mdastExtensions: [gfmFromMarkdown()],
};

const markdownLineOptions: Options = {
  extensions: [
    ...(markdownOptions.extensions ?? []),
    {
      disable: {
        null: [
          "blockQuote",
          "list",
          "codeFenced",
          "codeIndented",
          "headingAtx",
          "thematicBreak",
          "table",
        ],
      },
    },
  ],
  mdastExtensions: markdownOptions.mdastExtensions ?? [],
};

const markdownRewrittenPattern = /[\r\0\uFEFF]/u;
const markdownRewritePattern = /\r\n?|\0|\uFEFF/gu;

function markdownRewritten(text: string): boolean {
  return markdownRewrittenPattern.test(text);
}

export function markdownNormalised(text: string): string {
  if (!markdownRewritten(text)) return text;
  return text.replace(markdownRewritePattern, (found) => {
    if (found === "\0") return "\uFFFD";
    return found === "\uFEFF" ? "" : "\n";
  });
}

const markdownLinkSchemePattern = /^(?:https?:\/\/|mailto:)/iu;

export function markdownLinkFollowed(url: string): boolean {
  return markdownLinkSchemePattern.test(url);
}

function markdownTextNode(value: string): MarkdownNodeOf<"text"> {
  return { type: "text", value };
}

function markdownSourceOf(node: MarkdownNode, source: string): string {
  const position = node.position;
  if (position === undefined) return "";
  return source.slice(position.start.offset, position.end.offset);
}

function markdownUnderscoreKept(
  node: MarkdownNodeOf<"emphasis" | "strong">,
  source: string,
): readonly MarkdownInline[] {
  const written = markdownSourceOf(node, source);
  if (!written.startsWith("_")) return [node];
  const width = node.type === "strong" ? 2 : 1;
  if (width === 1 && !written.slice(1, -1).includes("_")) return [node];
  const mark = "_".repeat(width);
  return [markdownTextNode(mark), ...node.children, markdownTextNode(mark)];
}

function markdownWordsOf(nodes: readonly MarkdownNode[]): string {
  const pending: MarkdownNode[] = nodes.toReversed();
  const words: string[] = [];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if ("value" in node) words.push(node.value);
    if ("children" in node) pending.push(...node.children.toReversed());
  }
  return words.join("");
}

function markdownAddressKept(
  words: readonly MarkdownInline[],
  url: string,
): readonly MarkdownInline[] {
  if (url === "" || markdownWordsOf(words) === url) return words;
  return [...words, markdownTextNode(" "), { type: "inlineCode", value: url }];
}

function markdownLinkKept(
  node: MarkdownNodeOf<"link">,
  source: string,
  linked: boolean,
): readonly MarkdownInline[] {
  if (linked) return node.children;
  if (markdownLinkFollowed(node.url)) return [node];
  const written = markdownSourceOf(node, source);
  if (written.startsWith("<")) return [markdownTextNode(written)];
  return markdownAddressKept(node.children, node.url);
}

function markdownImageKept(
  node: MarkdownNodeOf<"image">,
  linked: boolean,
): readonly MarkdownInline[] {
  const described = node.alt ?? "";
  const words = markdownTextNode(described === "" ? node.url : described);
  if (linked) return [words];
  return markdownLinkFollowed(node.url)
    ? [{ type: "link", url: node.url, children: [words] }]
    : markdownAddressKept([words], node.url);
}

function markdownChildKept(
  node: MarkdownNode,
  source: string,
  linked: boolean,
): readonly MarkdownNode[] {
  if (node.type === "emphasis" || node.type === "strong")
    return markdownUnderscoreKept(node, source);
  if (node.type === "link") return markdownLinkKept(node, source, linked);
  return node.type === "image" ? markdownImageKept(node, linked) : [node];
}

function markdownSettle(
  parent: MarkdownParent,
  source: string,
  linked: boolean,
): void {
  const children: MarkdownNode[] = [];
  const within = linked || parent.type === "link";
  for (const child of parent.children) {
    if ("children" in child) markdownSettle(child, source, within);
    for (const kept of markdownChildKept(child, source, within)) {
      const last = children.at(-1);
      if (kept.type === "text" && last?.type === "text")
        children[children.length - 1] = markdownTextNode(
          `${last.value}${kept.value}`,
        );
      else children.push(kept);
    }
  }
  (parent as { children: MarkdownNode[] }).children = children;
}

export function markdownNodesAlike(
  left: MarkdownNode,
  right: MarkdownNode,
): boolean {
  const pending: (readonly [unknown, unknown])[] = [[left, right]];
  for (let pair = pending.pop(); pair !== undefined; pair = pending.pop()) {
    const [one, other] = pair;
    if (one === other) continue;
    if (typeof one !== "object" || typeof other !== "object") return false;
    if (one === null || other === null) return false;
    if (Array.isArray(one) !== Array.isArray(other)) return false;
    const fields = Object.keys(one).filter((field) => field !== "position");
    const others = Object.keys(other).filter((field) => field !== "position");
    if (fields.length !== others.length) return false;
    for (const field of fields) {
      if (!Object.hasOwn(other, field)) return false;
      pending.push([
        (one as Readonly<Record<string, unknown>>)[field],
        (other as Readonly<Record<string, unknown>>)[field],
      ]);
    }
  }
  return true;
}

export const markdownPlainLinesMax = 64;

export function markdownPlainBlocks(text: string): readonly MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let from = 0;
  while (from < text.length) {
    let to = from;
    for (let lines = 0; lines < markdownPlainLinesMax && to >= 0; lines += 1)
      to = text.indexOf("\n", to) + 1 || -1;
    const next = to < 0 ? text.length : to;
    const value = text.slice(from, markdownBlankCut(text, from, next));
    if (!markdownBlank(value))
      blocks.push({ type: "paragraph", children: [markdownTextNode(value)] });
    from = next;
  }
  return blocks;
}

function markdownParsed(text: string, options: Options): Root | undefined {
  if (markdownRewritten(text)) return undefined;
  try {
    const root: Root = fromMarkdown(text, options);
    markdownSettle(root, text, false);
    return root;
  } catch {
    return undefined;
  }
}

export function markdownSectionRead(
  text: string,
): readonly MarkdownBlock[] | undefined {
  const pieces = markdownPiecesFrom(text, 0, 0);
  if (pieces.length === 0) return [];
  const only = pieces.length === 1 ? pieces[0] : undefined;
  if (only?.kind !== "read") return undefined;
  return markdownParsed(text, markdownOptions)?.children;
}

export function markdownLineJoined(text: string): string {
  const lines: string[] = [];
  for (const line of markdownNormalised(text).split("\n")) {
    let from = 0;
    let to = line.length;
    while (from < to && " \t".includes(line.charAt(from))) from += 1;
    while (to > from && " \t".includes(line.charAt(to - 1))) to -= 1;
    if (to > from) lines.push(line.slice(from, to));
  }
  return lines.join(" ");
}

export function markdownLineRead(
  text: string,
): readonly MarkdownInline[] | undefined {
  if (markdownBlank(text)) return [];
  if (!markdownWordsPass(text)) return undefined;
  const blocks = markdownParsed(text, markdownLineOptions)?.children;
  const only = blocks?.length === 1 ? blocks[0] : undefined;
  return only?.type === "paragraph" ? only.children : undefined;
}

function markdownFenceBlock(fence: MarkdownFence): MarkdownBlock {
  const space = fence.info.search(/[ \t]/u);
  const lang = space < 0 ? fence.info : fence.info.slice(0, space);
  const meta = space < 0 ? "" : fence.info.slice(space).trim();
  return {
    type: "code",
    lang: lang === "" ? null : lang,
    meta: meta === "" ? null : meta,
    value: fence.value,
  };
}

export function markdownPieceBlocks(
  text: string,
  piece: MarkdownPiece,
  writing: boolean,
): readonly MarkdownBlock[] {
  if (piece.kind === "fence")
    return [markdownFenceBlock(markdownFenceRead(text, piece, writing))];
  const end = markdownBlankCut(text, piece.start, piece.end);
  const held = text.slice(piece.start, end);
  const read = piece.kind === "read" ? markdownSectionRead(held) : undefined;
  return read ?? markdownPlainBlocks(held);
}

export interface MarkdownCount {
  readonly delimiter: number;
  readonly next: number;
}

export interface MarkdownCounted {
  readonly blocks: readonly MarkdownBlock[];
  readonly count: MarkdownCount | undefined;
}

function markdownListDelimiter(
  text: string,
  piece: MarkdownPiece,
  list: MarkdownNodeOf<"list">,
): number {
  const offset = list.position?.start.offset;
  let at = offset === undefined ? text.length : piece.start + offset;
  while (text.charCodeAt(at) > 47 && text.charCodeAt(at) < 58) at += 1;
  return text.charCodeAt(at);
}

export function markdownPieceCounted(
  text: string,
  piece: MarkdownPiece,
  read: readonly MarkdownBlock[],
  carried: MarkdownCount | undefined,
): MarkdownCounted {
  if (piece.kind !== "read") return { blocks: read, count: undefined };
  const first = read[0];
  const goes =
    carried !== undefined &&
    first?.type === "list" &&
    first.ordered === true &&
    first.position?.start.offset === 0 &&
    markdownListDelimiter(text, piece, first) === carried.delimiter;
  const blocks = goes
    ? [{ ...first, start: carried.next }, ...read.slice(1)]
    : read;
  const last = blocks.at(-1);
  if (last?.type !== "list" || last.ordered !== true)
    return { blocks, count: undefined };
  const delimiter = markdownListDelimiter(text, piece, last);
  const next = (last.start ?? 1) + last.children.length;
  return { blocks, count: { delimiter, next } };
}

export function markdownBlocksParsed(text: string): readonly MarkdownBlock[] {
  const read = markdownNormalised(text);
  const blocks: MarkdownBlock[] = [];
  let count: MarkdownCount | undefined;
  for (const piece of markdownPiecesFrom(read, 0, 0)) {
    const drawn = markdownPieceBlocks(read, piece, false);
    const counted = markdownPieceCounted(read, piece, drawn, count);
    blocks.push(...counted.blocks);
    count = counted.count;
  }
  return blocks;
}
