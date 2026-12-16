import { markdownWorkFloor, markdownWorkMax } from "./markdownGuard.ts";
import { markdownPiecesFrom } from "./markdownPieces.ts";
import type { MarkdownPiece } from "./markdownPieces.ts";
import {
  markdownNodesAlike,
  markdownNormalised,
  markdownPieceBlocks,
  markdownPieceCounted,
  markdownPlainBlocks,
} from "./markdownTree.ts";
import type { MarkdownBlock, MarkdownCount } from "./markdownTree.ts";
import { markdownWritten } from "./markdownWriting.ts";

export const markdownReadingShareMs = 8;

export const markdownReadingRest = 3;

export type MarkdownClock = () => number;

const markdownClockStill: MarkdownClock = () => 0;

export interface MarkdownReading {
  readonly text: string;
  readonly writing: boolean;
  readonly settled: readonly MarkdownBlock[];
  readonly open: readonly MarkdownBlock[];
  readonly offset: number;
  readonly spent: number;
  readonly count: MarkdownCount | undefined;
  readonly behind: boolean;
  readonly since: number;
  readonly until: number;
}

const markdownReadingEmpty: MarkdownReading = {
  text: "",
  writing: true,
  settled: [],
  open: [],
  offset: 0,
  spent: 0,
  count: undefined,
  behind: false,
  since: 0,
  until: 0,
};

export function markdownReadingBlocks(
  reading: MarkdownReading,
): readonly MarkdownBlock[] {
  return [...reading.settled, ...reading.open];
}

export function markdownReadingCurrent(
  reading: MarkdownReading,
  text: string,
  writing: boolean,
): boolean {
  return (
    reading.text === text && reading.writing === writing && !reading.behind
  );
}

export function markdownReadingRests(
  reading: MarkdownReading,
  now: number,
): boolean {
  return reading.since <= now && now < reading.until;
}

function markdownBlocksKept(
  blocks: readonly MarkdownBlock[],
  held: readonly MarkdownBlock[],
  from: number,
): readonly MarkdownBlock[] {
  return blocks.map((block, at) => {
    const was = held[from + at];
    return was !== undefined && markdownNodesAlike(was, block) ? was : block;
  });
}

function markdownBlocksOpenKept(
  blocks: readonly MarkdownBlock[],
  held: readonly MarkdownBlock[],
  from: number,
): readonly MarkdownBlock[] {
  const kept = markdownBlocksKept(blocks, held, from);
  const last = blocks.at(-1);
  const was = kept.at(-1);
  if (last === undefined || was === undefined || was === last) return kept;
  return was.position?.end.offset === last.position?.end.offset
    ? kept
    : [...kept.slice(0, -1), last];
}

function markdownPieceWritten(
  text: string,
  piece: MarkdownPiece,
  count: MarkdownCount | undefined,
): readonly MarkdownBlock[] {
  if (piece.kind !== "read") return markdownPieceBlocks(text, piece, true);
  const held = text.slice(piece.start, piece.end);
  const blocks = markdownWritten(held) ?? markdownPlainBlocks(held);
  return markdownPieceCounted(text, piece, blocks, count).blocks;
}

function markdownReadingKept(
  before: MarkdownReading | undefined,
  text: string,
): before is MarkdownReading {
  return before !== undefined && before.writing && text.startsWith(before.text);
}

function markdownReadingFrom(
  before: MarkdownReading | undefined,
  text: string,
): {
  readonly from: MarkdownReading;
  readonly held: readonly MarkdownBlock[];
} {
  if (markdownReadingKept(before, text))
    return { from: before, held: before.open };
  return {
    from: markdownReadingEmpty,
    held: before === undefined ? [] : markdownReadingBlocks(before),
  };
}

export function markdownReadingNext(
  before: MarkdownReading | undefined,
  text: string,
  writing: boolean,
  clock: MarkdownClock = markdownClockStill,
): MarkdownReading {
  if (before !== undefined && markdownReadingCurrent(before, text, writing))
    return before;
  const { from, held } = markdownReadingFrom(before, text);
  const began = clock();
  if (writing && from === before && markdownReadingRests(from, began))
    return from;
  const read = markdownNormalised(text);
  const pieces = markdownPiecesFrom(read, from.offset, from.spent);
  const settled = [...from.settled];
  let { offset, spent, count } = from;
  let taken = 0;
  let drawn = 0;
  const over = (): boolean =>
    writing && taken > 0 && clock() - began > markdownReadingShareMs;
  while (taken < pieces.length - (writing ? 1 : 0)) {
    const piece = pieces[taken];
    if (piece === undefined || over()) break;
    const parsed = markdownPieceBlocks(read, piece, false);
    const counted = markdownPieceCounted(read, piece, parsed, count);
    settled.push(...markdownBlocksKept(counted.blocks, held, drawn));
    drawn += counted.blocks.length;
    offset = piece.end;
    spent += piece.work;
    count = counted.count;
    taken += 1;
  }
  const last = pieces[taken];
  const parted =
    spent - from.spent + (last?.work ?? 0) <=
    markdownWorkMax + markdownWorkFloor;
  const behind =
    last !== undefined && (taken < pieces.length - 1 || (!parted && over()));
  const open =
    last === undefined || behind
      ? []
      : markdownBlocksOpenKept(
          markdownPieceWritten(read, last, count),
          held,
          drawn,
        );
  const since = clock();
  const cost = since - began;
  const until =
    cost > markdownReadingShareMs ? since + cost * markdownReadingRest : 0;
  return {
    text,
    writing,
    settled,
    open,
    offset,
    spent,
    count,
    behind,
    since,
    until,
  };
}
