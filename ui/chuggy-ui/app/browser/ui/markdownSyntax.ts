import type { MarkdownClock } from "./markdownReading.ts";
import type {
  MarkdownSyntaxAsked,
  MarkdownSyntaxNode,
} from "./markdownSyntaxRead.ts";

export type { MarkdownSyntaxAsked, MarkdownSyntaxNode };

export const markdownSyntaxDeadlineMs = 3_000;

export const markdownSyntaxReadyMs = 30_000;

export const markdownSyntaxRest = 3;

export interface MarkdownSyntaxWorker {
  readonly ask: (asked: MarkdownSyntaxAsked) => void;
  readonly end: () => void;
}

export type MarkdownSyntaxOpen = (
  heard: (message: unknown) => void,
) => MarkdownSyntaxWorker;

export interface MarkdownSyntaxReading {
  readonly code: string;
  readonly language: string;
  readonly runs: readonly MarkdownSyntaxNode[];
}

export interface MarkdownSyntaxSeat {
  readonly ask: (code: string, language: string) => void;
  readonly leave: () => void;
}

export interface MarkdownSyntaxDesk {
  readonly seat: (
    told: (reading: MarkdownSyntaxReading) => void,
  ) => MarkdownSyntaxSeat;
  readonly end: () => void;
}

export const markdownSyntaxLanguages: Readonly<Record<string, string>> = {
  bash: "bash",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  c: "cpp",
  h: "cpp",
  cpp: "cpp",
  "c++": "cpp",
  cc: "cpp",
  hpp: "cpp",
  cs: "csharp",
  csharp: "csharp",
  "c#": "csharp",
  css: "css",
  diff: "diff",
  patch: "diff",
  docker: "dockerfile",
  dockerfile: "dockerfile",
  go: "go",
  golang: "go",
  ini: "ini",
  toml: "ini",
  java: "java",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  javascript: "javascript",
  json: "json",
  jsonc: "json",
  json5: "json",
  kotlin: "kotlin",
  kt: "kotlin",
  md: "markdown",
  markdown: "markdown",
  php: "php",
  py: "python",
  python: "python",
  python3: "python",
  rb: "ruby",
  ruby: "ruby",
  rs: "rust",
  rust: "rust",
  sql: "sql",
  postgres: "sql",
  postgresql: "sql",
  psql: "sql",
  swift: "swift",
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  typescript: "typescript",
  html: "xml",
  svg: "xml",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
};

export function markdownSyntaxLanguage(named: string): string | undefined {
  const name = named.toLowerCase();
  return Object.hasOwn(markdownSyntaxLanguages, name)
    ? markdownSyntaxLanguages[name]
    : undefined;
}

interface Wanted {
  readonly code: string;
  readonly language: string;
}

interface Seat {
  readonly told: (reading: MarkdownSyntaxReading) => void;
  wanted: Wanted | undefined;
  refused: boolean;
  seated: boolean;
  until: number;
}

interface Out extends Wanted {
  readonly seat: Seat;
  readonly id: number;
  readonly at: number;
}

type Timer = ReturnType<typeof setTimeout>;

interface Desk {
  readonly open: MarkdownSyntaxOpen;
  readonly clock: MarkdownClock;
  readonly seats: Set<Seat>;
  worker: MarkdownSyntaxWorker | undefined;
  born: number;
  ready: boolean;
  closed: boolean;
  out: Out | undefined;
  asked: number;
  deadline: Timer | undefined;
  wake: Timer | undefined;
}

function markdownSyntaxHeld(node: object): readonly unknown[] | undefined {
  if (Array.isArray(node)) return node as readonly unknown[];
  const { scope, children } = node as {
    readonly scope?: unknown;
    readonly children?: unknown;
  };
  if (typeof scope !== "string" || !Array.isArray(children)) return undefined;
  return children as readonly unknown[];
}

function markdownSyntaxRuns(
  value: unknown,
): readonly MarkdownSyntaxNode[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const node = pending.pop();
    if (typeof node === "string") continue;
    if (typeof node !== "object" || node === null) return undefined;
    const held = markdownSyntaxHeld(node);
    if (held === undefined) return undefined;
    for (const child of held) pending.push(child);
  }
  return value as readonly MarkdownSyntaxNode[];
}

function markdownSyntaxDeadlineSet(desk: Desk): void {
  clearTimeout(desk.deadline);
  desk.deadline = setTimeout(() => {
    markdownSyntaxGivenUp(desk, true);
    markdownSyntaxPumped(desk);
  }, markdownSyntaxDeadlineMs);
}

function markdownSyntaxGivenUp(desk: Desk, refused: boolean): void {
  clearTimeout(desk.deadline);
  desk.deadline = undefined;
  desk.worker?.end();
  desk.worker = undefined;
  desk.ready = false;
  const out = desk.out;
  desk.out = undefined;
  if (out !== undefined && refused) {
    out.seat.refused = true;
    out.seat.wanted = undefined;
  }
}

function markdownSyntaxClosed(desk: Desk): void {
  desk.closed = true;
  markdownSyntaxGivenUp(desk, true);
}

function markdownSyntaxAnswered(desk: Desk, out: Out, runs: unknown): void {
  clearTimeout(desk.deadline);
  desk.deadline = undefined;
  desk.out = undefined;
  const now = desk.clock();
  out.seat.until = now + (now - out.at) * markdownSyntaxRest;
  const read = markdownSyntaxRuns(runs);
  if (read !== undefined && out.seat.seated)
    out.seat.told({ code: out.code, language: out.language, runs: read });
}

function markdownSyntaxHeard(desk: Desk, message: unknown): void {
  if (typeof message !== "object" || message === null) return;
  const { ready, failed, id, runs } = message as {
    readonly ready?: unknown;
    readonly failed?: unknown;
    readonly id?: unknown;
    readonly runs?: unknown;
  };
  if (ready === true) {
    desk.ready = true;
    if (desk.out === undefined) return;
    desk.out = { ...desk.out, at: desk.clock() };
    markdownSyntaxDeadlineSet(desk);
    return;
  }
  if (failed === true && !desk.ready) markdownSyntaxClosed(desk);
  else if (failed === true) markdownSyntaxGivenUp(desk, true);
  else if (desk.out !== undefined && id === desk.out.id)
    markdownSyntaxAnswered(desk, desk.out, runs);
  else return;
  markdownSyntaxPumped(desk);
}

function markdownSyntaxWorking(desk: Desk): MarkdownSyntaxWorker | undefined {
  if (desk.worker !== undefined || desk.closed) return desk.worker;
  desk.born += 1;
  const born = desk.born;
  try {
    desk.worker = desk.open((message) => {
      if (desk.born === born && desk.worker !== undefined)
        markdownSyntaxHeard(desk, message);
    });
    desk.deadline = setTimeout(() => {
      markdownSyntaxClosed(desk);
    }, markdownSyntaxReadyMs);
  } catch {
    markdownSyntaxClosed(desk);
  }
  return desk.worker;
}

function markdownSyntaxSent(desk: Desk, seat: Seat, wanted: Wanted): void {
  desk.seats.delete(seat);
  desk.seats.add(seat);
  seat.wanted = undefined;
  const worker = markdownSyntaxWorking(desk);
  if (worker === undefined) {
    seat.refused = true;
    return;
  }
  desk.asked += 1;
  desk.out = { seat, id: desk.asked, at: desk.clock(), ...wanted };
  worker.ask({ id: desk.asked, ...wanted });
  if (desk.ready) markdownSyntaxDeadlineSet(desk);
}

function markdownSyntaxPumped(desk: Desk): void {
  clearTimeout(desk.wake);
  desk.wake = undefined;
  if (desk.out !== undefined) return;
  const now = desk.clock();
  let soonest = Infinity;
  for (const seat of desk.seats) {
    if (seat.wanted === undefined) continue;
    if (seat.until <= now) {
      markdownSyntaxSent(desk, seat, seat.wanted);
      return;
    }
    soonest = Math.min(soonest, seat.until);
  }
  if (soonest === Infinity) return;
  desk.wake = setTimeout(() => {
    markdownSyntaxPumped(desk);
  }, soonest - now);
}

function markdownSyntaxSeated(
  desk: Desk,
  told: (reading: MarkdownSyntaxReading) => void,
): MarkdownSyntaxSeat {
  const seat: Seat = {
    told,
    wanted: undefined,
    refused: false,
    seated: true,
    until: 0,
  };
  desk.seats.add(seat);
  return {
    ask: (code, language) => {
      if (seat.refused || !seat.seated) return;
      seat.wanted = { code, language };
      markdownSyntaxPumped(desk);
    },
    leave: () => {
      seat.seated = false;
      seat.wanted = undefined;
      desk.seats.delete(seat);
    },
  };
}

export function markdownSyntaxDesk(
  open: MarkdownSyntaxOpen,
  clock: MarkdownClock,
): MarkdownSyntaxDesk {
  const desk: Desk = {
    open,
    clock,
    seats: new Set(),
    worker: undefined,
    born: 0,
    ready: false,
    closed: false,
    out: undefined,
    asked: 0,
    deadline: undefined,
    wake: undefined,
  };
  return {
    seat: (told) => markdownSyntaxSeated(desk, told),
    end: () => {
      clearTimeout(desk.wake);
      desk.wake = undefined;
      markdownSyntaxGivenUp(desk, false);
    },
  };
}
