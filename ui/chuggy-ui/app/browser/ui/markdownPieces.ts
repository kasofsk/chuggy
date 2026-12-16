import { markdownCost, markdownRunScanned } from "./markdownGuard.ts";
import {
  markdownBlankCode,
  markdownBlankColumns,
  markdownNestingBegun,
} from "./markdownNested.ts";

export const markdownTextCharsMax = 65_536;

export const markdownTextWorkMax = 160_000_000;

export const markdownSectionCharsMin = 256;

export interface MarkdownPiece {
  readonly kind: "read" | "fence" | "plain";
  readonly start: number;
  readonly end: number;
  readonly work: number;
}

export interface MarkdownFence {
  readonly info: string;
  readonly value: string;
}

export function markdownBlank(text: string): boolean {
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (!markdownBlankCode(code) && code !== 10) return false;
  }
  return true;
}

export function markdownBlankCut(
  text: string,
  from: number,
  to: number,
): number {
  let end = to;
  while (end > from) {
    const code = text.charCodeAt(end - 1);
    if (!markdownBlankCode(code) && code !== 10) break;
    end -= 1;
  }
  const newline = text.indexOf("\n", end);
  return newline < 0 || newline > to ? to : newline;
}

function markdownBlankSkipped(text: string, from: number): number {
  let at = from;
  while (at < text.length) {
    let end = at;
    while (end < text.length && markdownBlankCode(text.charCodeAt(end)))
      end += 1;
    if (end === text.length) return end;
    if (text.charCodeAt(end) !== 10) return at;
    at = end + 1;
  }
  return at;
}

function markdownFenceMarks(text: string, line: number, mark: number): number {
  let at = line;
  while (at - line < 3 && text.charCodeAt(at) === 32) at += 1;
  const from = at;
  while (text.charCodeAt(at) === mark) at += 1;
  return at - from;
}

function markdownFenceBare(text: string, line: number, end: number): boolean {
  let at = line;
  while (at < end && text.charCodeAt(at) === 32) at += 1;
  const mark = text.charCodeAt(at);
  while (at < end && text.charCodeAt(at) === mark) at += 1;
  while (at < end && markdownBlankCode(text.charCodeAt(at))) at += 1;
  return at === end;
}

function markdownFenceClose(text: string, start: number): number {
  const mark = text.charCodeAt(start);
  const width = markdownFenceMarks(text, start, mark);
  let line = text.indexOf("\n", start) + 1;
  while (line > 0 && line < text.length) {
    const newline = text.indexOf("\n", line);
    const end = newline < 0 ? text.length : newline;
    if (
      markdownFenceMarks(text, line, mark) >= width &&
      markdownFenceBare(text, line, end)
    )
      return line;
    line = newline + 1;
  }
  return text.length;
}

export function markdownFenceRead(
  text: string,
  piece: MarkdownPiece,
  writing: boolean,
): MarkdownFence {
  const mark = text.charCodeAt(piece.start);
  const width = markdownFenceMarks(text, piece.start, mark);
  const opened = text.indexOf("\n", piece.start);
  const info = text.slice(piece.start + width, opened).trim();
  const close = markdownFenceClose(text, piece.start);
  let end = close < piece.end ? close - 1 : piece.end;
  const last = text.lastIndexOf("\n", end - 1) + 1;
  const held =
    close >= piece.end &&
    writing &&
    last > opened &&
    markdownFenceMarks(text, last, mark) > 0 &&
    markdownFenceBare(text, last, end);
  if (held) end = last - 1;
  else if (close >= piece.end && text.charCodeAt(end - 1) === 10) end -= 1;
  return { info, value: text.slice(opened + 1, Math.max(end, opened + 1)) };
}

function markdownFencePiece(text: string, start: number): MarkdownPiece {
  const close = markdownFenceClose(text, start);
  const newline = close === text.length ? -1 : text.indexOf("\n", close);
  const end = newline < 0 ? text.length : newline + 1;
  return {
    kind: "fence",
    start,
    end: markdownBlankSkipped(text, end),
    work: 0,
  };
}

function markdownBlankWork(
  text: string,
  from: number,
  to: number,
  held: number,
): number {
  let lines = 0;
  let columns = 0;
  for (let at = from; at < to; at += 1) {
    const code = text.charCodeAt(at);
    if (code === 10) lines += 1;
    else columns += markdownBlankColumns(code);
  }
  const line =
    markdownCost.blank + markdownCost.char + held * markdownCost.held;
  return (
    lines * line + columns * (markdownCost.char + held * markdownCost.sunk)
  );
}

interface Margin {
  readonly at: number;
  readonly work: number;
}

function markdownPieceAt(text: string, start: number): MarkdownPiece {
  const nesting = markdownNestingBegun();
  let at = start;
  let work: number = markdownCost.call;
  let blanks = 0;
  let margin: Margin | undefined;
  while (at < text.length) {
    const carried = work + blanks;
    const run = markdownRunScanned(text, at, carried, at - start, nesting);
    const first = at === start;
    if (run.stop === "fence" && run.end === at)
      return first
        ? markdownFencePiece(text, at)
        : { kind: "read", start, end: at, work };
    const long = at - start >= markdownSectionCharsMin;
    const under = markdownBlankCode(text.charCodeAt(at));
    if (!first && (run.apart || (run.fresh && long)))
      return under && margin !== undefined
        ? { kind: "read", start, end: margin.at, work: margin.work }
        : { kind: "read", start, end: at, work };
    const end = markdownBlankSkipped(text, run.end);
    if (run.plain) return { kind: "plain", start, end, work: 0 };
    if (!first && !under) margin = { at, work };
    work += blanks + run.work + run.exits * markdownCost.exit * (at - start);
    if (run.stop === "cut") return { kind: "read", start, end, work };
    blanks = markdownBlankWork(text, run.end, end, nesting.held);
    at = end;
  }
  return { kind: "read", start, end: text.length, work };
}

export function markdownPiecesFrom(
  text: string,
  from: number,
  spent: number,
): readonly MarkdownPiece[] {
  const bounded = text.length > markdownTextCharsMax;
  const head = bounded ? text.slice(0, markdownTextCharsMax) : text;
  const pieces: MarkdownPiece[] = [];
  let at = from === 0 ? markdownBlankSkipped(head, 0) : from;
  let left = markdownTextWorkMax - spent;
  while (at < head.length && left >= 0) {
    const piece = markdownPieceAt(head, at);
    pieces.push(piece);
    left -= piece.work;
    at = piece.end;
  }
  if (at < text.length)
    pieces.push({ kind: "plain", start: at, end: text.length, work: 0 });
  return pieces;
}
