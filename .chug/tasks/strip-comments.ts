import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FluentParser } from "@fluent/syntax";
import { transform as cssTransform } from "lightningcss";
import * as prettier from "prettier";
import { parse as shParse } from "sh-syntax/sync";
import ts from "typescript";
import { Parser as YamlParser, parseAllDocuments } from "yaml";

type Kind =
  | "typescript"
  | "shell"
  | "quint"
  | "css"
  | "fluent"
  | "dockerfile"
  | "justfile"
  | "yaml"
  | "sql"
  | "conf"
  | "ignore";

type Span = { start: number; end: number; glue: boolean };

type Continuation = "shell" | "none";

type Scope = {
  excluded: string[];
  kinds: Record<Kind, string[]>;
  shebang: { kind: Kind; interpreters: string[] };
};

class Unreadable extends Error {}

const here = dirname(fileURLToPath(import.meta.url));
const toolsRoot = join(here, "..", "..");
const scope: Scope = JSON.parse(readFileSync(join(here, "strip-comments.scope.json"), "utf8"));
const kindsOrdered = Object.keys(scope.kinds) as Kind[];

const kindsUncompared: Kind[] = ["sql", "dockerfile", "justfile", "conf", "ignore"];

const sentinel = "\u0000";

function globPattern(glob: string): RegExp {
  let source = "";
  for (let at = 0; at < glob.length; at++) {
    const char = glob[at]!;
    if (char === "*" && glob[at + 1] === "*") {
      source += ".*";
      at++;
    } else if (char === "*") source += "[^/]*";
    else if (char === "?") source += "[^/]";
    else source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + source + "$");
}

function globMatches(glob: string, path: string): boolean {
  return globPattern(glob).test(glob.includes("/") ? path : basename(path));
}

function shebangInterpreter(head: string): string | undefined {
  if (!head.startsWith("#!")) return undefined;
  const words = head.slice(2).split("\n", 1)[0]!.trim().split(/\s+/);
  const program = basename(words[0] ?? "");
  if (program !== "env") return program;
  return words.slice(1).find((word) => !word.startsWith("-") && !word.includes("="));
}

function scopeKindOf(path: string, readHead: () => string): Kind | undefined {
  if (scope.excluded.some((glob) => globMatches(glob, path))) return undefined;
  for (const kind of kindsOrdered)
    if (scope.kinds[kind].some((glob) => globMatches(glob, path))) return kind;
  if (basename(path).includes(".")) return undefined;
  const interpreter = shebangInterpreter(readHead());
  if (interpreter !== undefined && scope.shebang.interpreters.includes(interpreter))
    return scope.shebang.kind;
  return undefined;
}

function scopeFilesOf(tree: string, paths: string[]): { path: string; kind: Kind }[] {
  const files: { path: string; kind: Kind }[] = [];
  for (const path of paths) {
    const full = join(tree, path);
    if (!existsSync(full) || !statSync(full).isFile()) continue;
    const kind = scopeKindOf(path, () => readFileSync(full, "utf8").slice(0, 256));
    if (kind !== undefined) files.push({ path, kind });
  }
  return files;
}

function trackedPaths(tree: string): string[] {
  return execFileSync("git", ["-C", tree, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 })
    .split("\0")
    .filter((path) => path !== "");
}

function typescriptKindOf(path: string): ts.ScriptKind {
  if (path.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (path.endsWith(".ts")) return ts.ScriptKind.TS;
  return ts.ScriptKind.JSX;
}

function typescriptComments(path: string, text: string): Span[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, typescriptKindOf(path));
  const spans = new Map<number, Span>();
  const leaf = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.JsxText || node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces) return;
    for (const read of [ts.getLeadingCommentRanges, ts.getTrailingCommentRanges])
      for (const range of read(text, node.pos) ?? [])
        spans.set(range.pos, { start: range.pos, end: range.end, glue: true });
  };
  const visit = (node: ts.Node): void => {
    if (node.kind <= ts.SyntaxKind.LastToken) return leaf(node);
    if (ts.isJsxExpression(node) && node.expression === undefined) {
      const start = node.getStart(source);
      if (/\/[/*]/.test(text.slice(start + 1, node.end - 1)))
        spans.set(-1 - start, { start, end: node.end, glue: false });
    }
    for (const child of node.getChildren(source)) if (!ts.isJSDoc(child)) visit(child);
  };
  visit(source);
  return [...spans.values()].filter((span) => !text.startsWith("#!", span.start));
}

function jsxTextKept(path: string, text: string, spans: Span[]): Span[] {
  if (spans.every((span) => span.glue)) return spans;
  if (compareTypescript(path, text) === compareTypescript(path, removalApplied(text, spans, "none"))) return spans;
  throw new Unreadable("removing a JSX comment would change the text either side of it");
}

function byteOffsetsToChars(text: string): (offset: number) => number {
  if (Buffer.byteLength(text) === text.length) return (offset) => offset;
  const chars: number[] = [];
  let index = 0;
  for (const char of text) {
    const bytes = Buffer.byteLength(char);
    for (let byte = 0; byte < bytes; byte++) chars.push(index);
    index += char.length;
  }
  chars.push(index);
  return (offset) => chars[offset]!;
}

function shellNodesOf(text: string, keepComments: boolean): unknown {
  try {
    return shParse(text, { keepComments });
  } catch (error) {
    throw new Unreadable("the shell parser refused it: " + String((error as Error).message));
  }
}

function shellComments(text: string): Span[] {
  const toChar = byteOffsetsToChars(text);
  const spans = new Map<number, Span>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node === null || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (record["type"] === "Comment") {
      const start = toChar(record["start"] as number);
      spans.set(start, { start, end: toChar(record["end"] as number), glue: false });
      return;
    }
    for (const value of Object.values(record)) walk(value);
  };
  walk(shellNodesOf(text, true));
  return [...spans.values()].filter((span) => !(span.start === 0 && text.startsWith("#!")));
}

type LexRules = {
  stringAt: (text: string, at: number) => number | undefined;
  commentAt: (text: string, at: number) => number | undefined;
};

function lexComments(text: string, rules: LexRules): Span[] {
  const spans: Span[] = [];
  let at = 0;
  while (at < text.length) {
    const stringEnd = rules.stringAt(text, at);
    if (stringEnd !== undefined) {
      at = stringEnd;
      continue;
    }
    const commentEnd = rules.commentAt(text, at);
    if (commentEnd !== undefined) {
      spans.push({ start: at, end: commentEnd, glue: true });
      at = commentEnd;
      continue;
    }
    at++;
  }
  return spans;
}

function lexLineEnd(text: string, at: number): number {
  const end = text.indexOf("\n", at);
  return end === -1 ? text.length : end;
}

function lexBlockEnd(text: string, at: number, open: string, close: string, nested: boolean): number {
  let depth = 0;
  let cursor = at;
  while (cursor < text.length) {
    if (nested && text.startsWith(open, cursor)) {
      depth++;
      cursor += open.length;
    } else if (!nested && cursor === at) {
      depth = 1;
      cursor += open.length;
    } else if (text.startsWith(close, cursor)) {
      depth--;
      cursor += close.length;
      if (depth === 0) return cursor;
    } else cursor++;
  }
  throw new Unreadable("a comment opened at offset " + at + " is never closed");
}

function lexQuotedEnd(text: string, at: number, quote: string, escape: string | undefined, doubled: boolean): number {
  let cursor = at + 1;
  while (cursor < text.length) {
    const char = text[cursor]!;
    if (escape !== undefined && char === escape) cursor += 2;
    else if (char === quote && doubled && text[cursor + 1] === quote) cursor += 2;
    else if (char === quote) return cursor + 1;
    else cursor++;
  }
  throw new Unreadable("a string opened at offset " + at + " is never closed");
}

const quintRules: LexRules = {
  stringAt: (text, at) => (text[at] === '"' ? lexQuotedEnd(text, at, '"', undefined, false) : undefined),
  commentAt: (text, at) => {
    if (text.startsWith("//", at)) return lexLineEnd(text, at);
    if (text.startsWith("/*", at)) return lexBlockEnd(text, at, "/*", "*/", false);
    return undefined;
  },
};

const cssRules: LexRules = {
  stringAt: (text, at) =>
    text[at] === '"' || text[at] === "'" ? lexQuotedEnd(text, at, text[at]!, "\\", false) : undefined,
  commentAt: (text, at) => (text.startsWith("/*", at) ? lexBlockEnd(text, at, "/*", "*/", false) : undefined),
};

function sqlDollarQuoteEnd(text: string, at: number): number | undefined {
  const tag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(at, at + 64));
  if (tag === null || /[A-Za-z0-9_$]/.test(text[at - 1] ?? "")) return undefined;
  const close = text.indexOf(tag[0], at + tag[0].length);
  if (close === -1) throw new Unreadable("a dollar-quoted string opened at offset " + at + " is never closed");
  return close + tag[0].length;
}

const sqlRules: LexRules = {
  stringAt: (text, at) => {
    const char = text[at];
    if (char === "'") {
      const escaped = /[Ee]/.test(text[at - 1] ?? "") && !/[A-Za-z0-9_]/.test(text[at - 2] ?? "");
      return lexQuotedEnd(text, at, "'", escaped ? "\\" : undefined, true);
    }
    if (char === '"') return lexQuotedEnd(text, at, '"', undefined, true);
    if (char === "$") return sqlDollarQuoteEnd(text, at);
    return undefined;
  },
  commentAt: (text, at) => {
    if (text.startsWith("--", at)) return lexLineEnd(text, at);
    if (text.startsWith("/*", at)) return lexBlockEnd(text, at, "/*", "*/", true);
    return undefined;
  },
};

const confRules: LexRules = {
  stringAt: (text, at) =>
    text[at] === '"' || text[at] === "'" ? lexQuotedEnd(text, at, text[at]!, "\\", false) : undefined,
  commentAt: (text, at) =>
    text[at] === "#" && (at === 0 || /[\s;{}]/.test(text[at - 1]!)) ? lexLineEnd(text, at) : undefined,
};

function lineComments(text: string, marks: string[], indented: boolean): Span[] {
  const spans: Span[] = [];
  let start = 0;
  while (start < text.length) {
    const end = lexLineEnd(text, start);
    const line = text.slice(start, end);
    const body = indented ? line.trimStart() : line;
    if (marks.some((mark) => body.startsWith(mark)))
      spans.push({ start: start + line.length - body.length, end, glue: false });
    start = end + 1;
  }
  return spans;
}

function ignoreComments(path: string, text: string): Span[] {
  return basename(path) === ".npmrc" ? lineComments(text, ["#", ";"], true) : lineComments(text, ["#"], false);
}

function fluentComments(text: string): Span[] {
  const resource = new FluentParser({ withSpans: true }).parse(text);
  const spans: Span[] = [];
  for (const entry of resource.body) {
    if (entry.type === "Junk") throw new Unreadable("the Fluent parser read junk at offset " + entry.span?.start);
    const comment =
      entry.type === "Message" || entry.type === "Term"
        ? entry.comment
        : entry.type === "Comment" || entry.type === "GroupComment" || entry.type === "ResourceComment"
          ? entry
          : null;
    if (comment?.span) spans.push({ start: comment.span.start, end: comment.span.end, glue: false });
  }
  return spans;
}

function yamlComments(text: string): Span[] {
  const spans: Span[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node === null || typeof node !== "object") return;
    const token = node as { type?: string; offset?: number; source?: string; message?: string };
    if (token.type === "error") throw new Unreadable("the YAML parser refused it: " + token.message);
    if (token.type === "comment" && token.offset !== undefined && token.source !== undefined) {
      spans.push({ start: token.offset, end: token.offset + token.source.length, glue: false });
      return;
    }
    for (const value of Object.values(node)) walk(value);
  };
  for (const token of new YamlParser().parse(text)) walk(token);
  return spans;
}

function dockerfileComments(text: string): Span[] {
  const spans: Span[] = [];
  let escape = "\\";
  let directives = true;
  let continued = false;
  let heredocs: { word: string; tabs: boolean }[] = [];
  let pending: { word: string; tabs: boolean }[] = [];
  let start = 0;
  while (start < text.length) {
    const end = lexLineEnd(text, start);
    const line = text.slice(start, end);
    const lineStart = start;
    start = end + 1;
    if (heredocs.length > 0) {
      const head = heredocs[0]!;
      if ((head.tabs ? line.replace(/^\t+/, "") : line) === head.word) heredocs.shift();
      continue;
    }
    const directive = /^#\s*([A-Za-z]+)\s*=\s*(\S+)\s*$/.exec(line);
    if (directives && directive !== null) {
      if (directive[1]!.toLowerCase() === "escape") escape = directive[2]!;
      continue;
    }
    directives = false;
    if (/^\s*#/.test(line)) {
      spans.push({ start: lineStart + line.length - line.trimStart().length, end, glue: false });
      continue;
    }
    if (line.trim() === "" && !continued) continue;
    for (const marker of line.matchAll(/<<(-?)\s*(["']?)([A-Za-z0-9_]+)\2/g))
      pending.push({ word: marker[3]!, tabs: marker[1] === "-" });
    continued = line.trimEnd().endsWith(escape);
    if (!continued) {
      heredocs = pending;
      pending = [];
    }
  }
  return spans;
}

const justRules: LexRules = {
  stringAt: (text, at) => {
    for (const quote of ['"""', "'''", "```"])
      if (text.startsWith(quote, at)) {
        const close = text.indexOf(quote, at + 3);
        if (close === -1) throw new Unreadable("a string opened at offset " + at + " is never closed");
        return close + 3;
      }
    if (text[at] === '"') return lexQuotedEnd(text, at, '"', "\\", false);
    if (text[at] === "'" || text[at] === "`") return lexQuotedEnd(text, at, text[at]!, undefined, false);
    return undefined;
  },
  commentAt: (text, at) => (text[at] === "#" && !(at === 0 && text.startsWith("#!")) ? lexLineEnd(text, at) : undefined),
};

function justRecipeHeader(line: string): boolean {
  if (/^\s/.test(line) || line.trim() === "" || /^[#[]/.test(line)) return false;
  if (/^(set|alias|import|mod|export)\s/.test(line) || /^[A-Za-z_][\w-]*\s*:=/.test(line)) return false;
  return line.includes(":");
}

function justBodyComments(body: string, offset: number): Span[] {
  const masked = body.replace(/\{\{\{\{|\{\{[\s\S]*?\}\}/g, (found) => "x".repeat(found.length));
  const lines = masked.split("\n");
  const indent = Math.min(...lines.filter((line) => line.trim() !== "").map((line) => /^[ \t]*/.exec(line)![0].length));
  const removed: { at: number; shift: number }[] = [];
  let dedented = "";
  let shift = 0;
  for (const line of lines) {
    const cut = Math.min(indent, /^[ \t]*/.exec(line)![0].length);
    shift += cut;
    removed.push({ at: dedented.length, shift });
    dedented += line.slice(cut) + "\n";
  }
  const original = (at: number): number => {
    let line = removed[0]!;
    for (const next of removed) if (next.at <= at) line = next;
    return at + line.shift + offset;
  };
  if (dedented.startsWith("#!")) {
    const interpreter = shebangInterpreter(dedented);
    if (interpreter === undefined || !scope.shebang.interpreters.includes(interpreter))
      throw new Unreadable("a recipe runs under " + interpreter + ", which nothing here reads");
  }
  return shellComments(dedented).map((span) => ({ ...span, start: original(span.start), end: original(span.end) }));
}

function justfileComments(text: string): Span[] {
  const spans: Span[] = [];
  const lines: { start: number; end: number }[] = [];
  for (let start = 0; start <= text.length; ) {
    const end = lexLineEnd(text, start);
    lines.push({ start, end });
    start = end + 1;
  }
  let topStart = 0;
  for (let index = 0; index < lines.length; index++) {
    if (!justRecipeHeader(text.slice(lines[index]!.start, lines[index]!.end))) continue;
    let last = index;
    for (let next = index + 1; next < lines.length; next++) {
      const line = text.slice(lines[next]!.start, lines[next]!.end);
      if (/^[ \t]+\S/.test(line)) last = next;
      else if (line.trim() !== "") break;
    }
    const top = text.slice(topStart, lines[index]!.end);
    spans.push(...lexComments(top, justRules).map((span) => ({ ...span, start: span.start + topStart, end: span.end + topStart })));
    if (last > index) {
      const bodyStart = lines[index + 1]!.start;
      spans.push(...justBodyComments(text.slice(bodyStart, lines[last]!.end), bodyStart));
    }
    topStart = lines[last]!.end;
    index = last;
  }
  const rest = text.slice(topStart);
  spans.push(...lexComments(rest, justRules).map((span) => ({ ...span, start: span.start + topStart, end: span.end + topStart })));
  return spans.map((span) => ({ ...span, glue: false }));
}

function commentsOf(path: string, kind: Kind, text: string): Span[] {
  switch (kind) {
    case "typescript":
      return jsxTextKept(path, text, typescriptComments(path, text));
    case "shell":
      return shellComments(text);
    case "quint":
      return lexComments(text, quintRules);
    case "css":
      return lexComments(text, cssRules);
    case "fluent":
      return fluentComments(text);
    case "dockerfile":
      return dockerfileComments(text);
    case "justfile":
      return justfileComments(text);
    case "yaml":
      return yamlComments(text);
    case "sql":
      return lexComments(text, sqlRules);
    case "conf":
      return lexComments(text, confRules);
    case "ignore":
      return ignoreComments(path, text);
  }
}

function continuationOf(kind: Kind): Continuation {
  return kind === "shell" || kind === "justfile" ? "shell" : "none";
}

function removalMerged(text: string, spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last !== undefined) {
      const gap = text.slice(last.end, span.start);
      const newlines = (gap.match(/\n/g) ?? []).length;
      const endsLine = /^[ \t\r]*$/.test(text.slice(span.end, lexLineEnd(text, span.end)));
      if (span.start <= last.end || (/^\s*$/.test(gap) && (newlines === 0 || (newlines === 1 && endsLine)))) {
        last.end = Math.max(last.end, span.end);
        last.glue = last.glue && span.glue;
        continue;
      }
    }
    merged.push({ ...span });
  }
  return merged;
}

function removalEscapes(line: string): boolean {
  const trailing = /\\+$/.exec(line);
  return trailing !== null && trailing[0].length % 2 === 1;
}

function removalEdit(text: string, span: Span, continuation: Continuation): { start: number; end: number; with: string } {
  const lineStart = text.lastIndexOf("\n", span.start - 1) + 1;
  const lineEnd = lexLineEnd(text, span.end);
  const before = text.slice(lineStart, span.start);
  const after = text.slice(span.end, lineEnd);
  const beforeBlank = /^[ \t]*$/.test(before);
  const afterBlank = /^[ \t\r]*$/.test(after);
  if (beforeBlank && afterBlank) return { start: lineStart, end: lineEnd, with: sentinel };
  if (afterBlank) {
    let start = span.start - (before.length - before.trimEnd().length);
    if (continuation === "shell" && removalEscapes(text.slice(lineStart, start))) start++;
    return { start, end: lineEnd, with: "" };
  }
  if (beforeBlank) return { start: span.start, end: span.end + (after.length - after.trimStart().length), with: "" };
  const left = text[span.start - 1]!;
  const right = text[span.end]!;
  const leftSpace = /[ \t]/.test(left);
  const rightSpace = /[ \t]/.test(right);
  if (!span.glue) return { start: span.start, end: span.end, with: "" };
  if (leftSpace && rightSpace) return { start: span.start, end: span.end + (after.length - after.trimStart().length), with: "" };
  if (rightSpace && /[([{]/.test(left)) return { start: span.start, end: span.end + (after.length - after.trimStart().length), with: "" };
  if (leftSpace && /[)\]},;]/.test(right)) return { start: span.start - (before.length - before.trimEnd().length), end: span.end, with: "" };
  if (leftSpace || rightSpace || /[()[\]{},;]/.test(left + right)) return { start: span.start, end: span.end, with: "" };
  return { start: span.start, end: span.end, with: " " };
}

function blank(line: string): boolean {
  return /^[ \t\r]*$/.test(line);
}

function removalApplied(text: string, spans: Span[], continuation: Continuation): string {
  let edited = "";
  let cursor = 0;
  for (const span of removalMerged(text, spans)) {
    const edit = removalEdit(text, span, continuation);
    edited += text.slice(cursor, Math.max(cursor, edit.start)) + edit.with;
    cursor = Math.max(cursor, edit.end);
  }
  edited += text.slice(cursor);
  const endsWithNewline = edited.endsWith("\n");
  const lines = (endsWithNewline ? edited.slice(0, -1) : edited).split("\n");
  const out: string[] = [];
  const seams: number[] = [];
  for (const line of lines) {
    if (line !== sentinel) out.push(line);
    else if (continuation === "shell" && out.length > 0 && removalEscapes(out.at(-1)!)) out.push("");
    else if (seams.at(-1) !== out.length) seams.push(out.length);
  }
  for (const seam of seams.reverse()) {
    let first = seam;
    while (first > 0 && blank(out[first - 1]!)) first--;
    let last = seam;
    while (last < out.length && blank(out[last]!)) last++;
    const atEdge = first === 0 || last === out.length;
    const keep = atEdge ? 0 : Math.min(1, last - first);
    out.splice(first, last - first - keep);
  }
  if (out.length === 0) return "";
  return out.join("\n") + (endsWithNewline ? "\n" : "");
}

async function prettierRestored(path: string, before: string, after: string): Promise<string> {
  const info = await prettier.getFileInfo(path, { ignorePath: [".gitignore", ".prettierignore"] });
  if (info.ignored || info.inferredParser === null) return after;
  const options = { ...(await prettier.resolveConfig(path)), filepath: path };
  if (!(await prettier.check(before, options)) || (await prettier.check(after, options))) return after;
  return prettier.format(after, options);
}

function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
  return starts;
}

function lineOf(starts: number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle]! <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

function lineCount(text: string): number {
  if (text === "") return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

function filesOf(args: string[]): { path: string; kind: Kind }[] {
  return scopeFilesOf(".", args.length === 0 ? trackedPaths(".") : args);
}

type Read = { path: string; kind: Kind; text: string; spans: Span[] };

function readAll(files: { path: string; kind: Kind; text?: string }[], refusal?: string): Read[] {
  const read: Read[] = [];
  const unreadable: string[] = [];
  for (const { path, kind, text = readFileSync(path, "utf8") } of files) {
    try {
      read.push({ path, kind, text, spans: commentsOf(path, kind, text) });
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      unreadable.push(path + ": " + error.message);
    }
  }
  if (unreadable.length > 0) {
    for (const line of unreadable) console.log("strip-comments: COULD NOT READ " + line);
    if (refusal !== undefined) console.log("strip-comments: " + refusal);
    process.exit(2);
  }
  return read;
}

function check(args: string[]): number {
  const read = readAll(filesOf(args));
  let found = 0;
  for (const { path, text, spans } of read) {
    const starts = lineStartsOf(text);
    const outermost = spans.filter(
      (span) => !spans.some((other) => other !== span && other.start <= span.start && span.end <= other.end),
    );
    for (const span of outermost.sort((a, b) => a.start - b.start)) {
      console.log(path + ":" + lineOf(starts, span.start));
      found++;
    }
  }
  const holding = read.filter((file) => file.spans.length > 0).length;
  console.log("strip-comments: " + found + " comment(s) in " + holding + " of " + read.length + " file(s)");
  return found === 0 ? 0 : 1;
}

async function write(args: string[]): Promise<number> {
  const read = readAll(filesOf(args));
  const tally = new Map<Kind, { files: number; rewritten: number; lines: number }>();
  for (const { path, kind, text, spans } of read) {
    const counts = tally.get(kind) ?? { files: 0, rewritten: 0, lines: 0 };
    tally.set(kind, counts);
    counts.files++;
    if (spans.length === 0) continue;
    const stripped = await prettierRestored(path, text, removalApplied(text, spans, continuationOf(kind)));
    if (stripped === text) continue;
    writeFileSync(path, stripped);
    counts.rewritten++;
    counts.lines += lineCount(text) - lineCount(stripped);
  }
  for (const kind of kindsOrdered) {
    const counts = tally.get(kind);
    if (counts !== undefined)
      console.log(
        "strip-comments: " + kind + ": " + counts.rewritten + " of " + counts.files + " file(s) rewritten, " + counts.lines + " line(s) removed",
      );
  }
  return 0;
}

function compareJsxText(raw: string): string {
  const lines = raw.split(/\r\n|[\n\r\u2028\u2029]/);
  const kept: string[] = [];
  lines.forEach((line, index) => {
    const first = index === 0;
    const last = index === lines.length - 1;
    if (!/\S/.test(line) && !(first && last)) return;
    let read = line;
    if (!first) read = read.trimStart();
    if (!last) read = read.trimEnd();
    kept.push(read);
  });
  return kept.join(" ");
}

function compareJsxChildren(children: readonly ts.JsxChild[]): ts.JsxChild[] {
  const out: ts.JsxChild[] = [];
  let text: string | undefined;
  const flush = (): void => {
    if (text !== undefined && text !== "") out.push(ts.factory.createJsxText(text));
    text = undefined;
  };
  for (const child of children) {
    if (ts.isJsxText(child)) text = (text ?? "") + compareJsxText(child.text);
    else if (ts.isJsxExpression(child) && child.expression === undefined) continue;
    else {
      flush();
      out.push(child);
    }
  }
  flush();
  return out;
}

function compareJsxNormalized(context: ts.TransformationContext): (root: ts.SourceFile) => ts.SourceFile {
  const visit = (node: ts.Node): ts.Node => {
    const visited = ts.visitEachChild(node, visit, context);
    if (ts.isJsxElement(visited))
      return ts.factory.updateJsxElement(visited, visited.openingElement, compareJsxChildren(visited.children), visited.closingElement);
    if (ts.isJsxFragment(visited))
      return ts.factory.updateJsxFragment(visited, visited.openingFragment, compareJsxChildren(visited.children), visited.closingFragment);
    return visited;
  };
  return (root) => ts.visitNode(root, visit) as ts.SourceFile;
}

function compareTypescript(path: string, text: string): string {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, typescriptKindOf(path));
  const printer = ts.createPrinter({ removeComments: true });
  if (!/\.[jt]sx$/.test(path)) return printer.printFile(source);
  const normalized = ts.transform(source, [compareJsxNormalized]).transformed[0]!;
  return printer.printFile(normalized);
}

function compareShell(text: string): string {
  return JSON.stringify(shellNodesOf(text, false), (key, value) => {
    if (key === "start" || key === "end") return undefined;
    if (value !== null && typeof value === "object" && "offset" in value && "line" in value && "column" in value)
      return undefined;
    return value;
  });
}

function compareFluent(text: string): string {
  const resource = new FluentParser({ withSpans: false }).parse(text);
  const kept = resource.body.filter(
    (entry) => entry.type !== "Comment" && entry.type !== "GroupComment" && entry.type !== "ResourceComment",
  );
  return JSON.stringify(kept, (key, value) => (key === "comment" ? undefined : value));
}

function compareYaml(text: string): string {
  return JSON.stringify(
    parseAllDocuments(text).map((document) => ({ errors: document.errors.map((error) => error.code), value: document.toJS() })),
  );
}

const compareCssAtRules = { theme: { prelude: "<custom-ident>+", body: "declaration-list" } } as const;

function compareCss(path: string, text: string): string {
  const result = cssTransform({
    filename: path,
    code: Buffer.from(text),
    minify: true,
    errorRecovery: true,
    customAtRules: compareCssAtRules,
  });
  if (result.warnings.length > 0)
    throw new Unreadable("lightningcss dropped what it could not read: " + result.warnings.map((warning) => warning.message).join("; "));
  return Buffer.from(result.code).toString("utf8");
}

function compareQuint(full: string, scratch: string, original: boolean): string {
  const out = join(scratch, "ir.json");
  rmSync(out, { force: true });
  try {
    execFileSync(join(toolsRoot, "node_modules", ".bin", "quint"), ["parse", "--out", out, full], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    });
  } catch (error) {
    const failed = error as { stdout?: Buffer; stderr?: Buffer };
    if (original || !existsSync(out))
      throw new Unreadable("quint could not parse it: " + String(failed.stdout ?? "") + String(failed.stderr ?? ""));
  }
  return JSON.stringify(JSON.parse(readFileSync(out, "utf8")), (key, value) =>
    key === "doc" || key === "locs" ? undefined : value,
  );
}

function compareReading(kind: Kind, path: string, full: string, scratch: string, original: boolean): string {
  const text = readFileSync(full, "utf8");
  switch (kind) {
    case "typescript":
      return compareTypescript(path, text);
    case "shell":
      return compareShell(text);
    case "quint":
      return compareQuint(full, scratch, original);
    case "css":
      return compareCss(path, text);
    case "fluent":
      return compareFluent(text);
    case "yaml":
      return compareYaml(text);
    case "dockerfile":
    case "justfile":
    case "sql":
    case "conf":
    case "ignore":
      throw new Error(kind + " is held by the suite's cases, and is never compared");
  }
}

function compareFile(kind: Kind, path: string, tree: string, stripped: string, scratch: string): string | undefined {
  const reading = compareReading(kind, path, join(tree, path), scratch, true);
  const copy = join(stripped, path);
  if (!existsSync(copy)) return "the stripped tree has no such file";
  try {
    if (compareReading(kind, path, copy, scratch, false) === reading) return undefined;
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    return error.message;
  }
  return "its " + kind + " reading is not the same";
}

function compare(tree: string, stripped: string): number {
  const scratch = mkdtempSync(join(tmpdir(), "strip-comments-"));
  const tally = new Map<Kind, { same: number; differ: number; uncompared: number }>();
  let differ = 0;
  let unreadable = 0;
  try {
    for (const { path, kind } of scopeFilesOf(tree, trackedPaths(tree))) {
      const counts = tally.get(kind) ?? { same: 0, differ: 0, uncompared: 0 };
      tally.set(kind, counts);
      if (kindsUncompared.includes(kind)) {
        counts.uncompared++;
        continue;
      }
      try {
        const difference = compareFile(kind, path, tree, stripped, scratch);
        if (difference === undefined) counts.same++;
        else {
          console.log(path + ": differs: " + difference);
          counts.differ++;
          differ++;
        }
      } catch (error) {
        if (!(error instanceof Unreadable)) throw error;
        console.log("strip-comments: COULD NOT READ " + path + ": " + error.message);
        unreadable++;
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  for (const kind of kindsOrdered) {
    const counts = tally.get(kind);
    if (counts === undefined) continue;
    if (kindsUncompared.includes(kind))
      console.log("strip-comments: " + kind + ": " + counts.uncompared + " file(s) not compared; the suite's cases hold this kind");
    else console.log("strip-comments: " + kind + ": " + counts.same + " file(s) the same, " + counts.differ + " differ");
  }
  if (unreadable > 0) return 2;
  return differ === 0 ? 0 : 1;
}

function git(args: string[], input?: string | Buffer): Buffer {
  return execFileSync("git", args, { input, maxBuffer: 1 << 30, stdio: ["pipe", "pipe", "inherit"] });
}

function gitPaths(args: string[]): string[] {
  return git(args)
    .toString("utf8")
    .split("\0")
    .filter((path) => path !== "");
}

function stagedBlobs(names: string[]): string[] {
  if (names.length === 0) return [];
  const batch = git(["cat-file", "--batch"], names.map((name) => name + "\n").join(""));
  const blobs: string[] = [];
  let at = 0;
  for (const _ of names) {
    const headerEnd = batch.indexOf(10, at);
    const size = Number(batch.subarray(at, headerEnd).toString("utf8").split(" ")[2]);
    blobs.push(batch.subarray(headerEnd + 1, headerEnd + 1 + size).toString("utf8"));
    at = headerEnd + 1 + size + 1;
  }
  return blobs;
}

function indexFiles(paths: Set<string>): { path: string; kind: Kind; text: string; mode: string }[] {
  if (paths.size === 0) return [];
  const entries: { path: string; mode: string; name: string }[] = [];
  for (const line of gitPaths(["ls-files", "--stage", "-z"])) {
    const tab = line.indexOf("\t");
    const path = line.slice(tab + 1);
    const [mode, name, stage] = line.slice(0, tab).split(" ");
    if (stage === "0" && (mode === "100644" || mode === "100755") && paths.has(path))
      entries.push({ path, mode, name: name! });
  }
  const blobs = stagedBlobs(entries.map((entry) => entry.name));
  return entries.flatMap(({ path, mode }, at) => {
    const text = blobs[at]!;
    const kind = scopeKindOf(path, () => text.slice(0, 256));
    return kind === undefined ? [] : [{ path, kind, text, mode }];
  });
}

async function strippedOf({ path, kind, text, spans }: Read): Promise<string> {
  if (spans.length === 0) return text;
  return prettierRestored(path, text, removalApplied(text, spans, continuationOf(kind)));
}

async function staged(args: string[]): Promise<number> {
  if (args.length > 0) return usage();
  const files = indexFiles(new Set(gitPaths(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])));
  const modes = new Map(files.map((file) => [file.path, file.mode]));
  const read = readAll(
    files,
    "the commit is refused, since a comment in a file the stripper cannot read would land; make its parser accept the file and commit again",
  );
  const unstaged = new Set(gitPaths(["diff", "--name-only", "-z"]));
  const index: string[] = [];
  for (const file of read) {
    const { path, text } = file;
    const stripped = await strippedOf(file);
    if (stripped === text) continue;
    const name = git(["hash-object", "-w", "--no-filters", "--stdin"], stripped).toString("utf8").trim();
    index.push(modes.get(path) + " " + name + "\t" + path + "\0");
    if (unstaged.has(path))
      console.log("strip-comments: " + path + ": stripped in the index only; the working copy keeps its unstaged changes");
    else writeFileSync(path, stripped);
  }
  if (index.length > 0) git(["update-index", "-z", "--index-info"], index.join(""));
  console.log("strip-comments: " + index.length + " of " + read.length + " staged file(s) in scope stripped");
  return 0;
}

async function committed(args: string[]): Promise<number> {
  if (args.length > 0) return usage();
  const carried = new Set(gitPaths(["diff-tree", "--no-commit-id", "--name-only", "--root", "-r", "-z", "HEAD"]));
  const behind = gitPaths(["diff", "--cached", "--name-only", "--diff-filter=AM", "-z", "HEAD"]).filter((path) =>
    carried.has(path),
  );
  const files = indexFiles(new Set(behind));
  const modes = new Map(files.map((file) => [file.path, file.mode]));
  const read = readAll(files);
  const index: string[] = [];
  for (const file of read) {
    const { path, text } = file;
    const stripped = await strippedOf(file);
    if (stripped === text) continue;
    const name = git(["rev-parse", "HEAD:" + path]).toString("utf8").trim();
    if (git(["cat-file", "blob", name]).toString("utf8") !== stripped) continue;
    index.push(modes.get(path) + " " + name + "\t" + path + "\0");
    if (existsSync(path) && readFileSync(path, "utf8") === text) writeFileSync(path, stripped);
  }
  if (index.length > 0) git(["update-index", "-z", "--index-info"], index.join(""));
  console.log("strip-comments: " + index.length + " committed file(s) brought into the index stripped");
  return 0;
}

function usage(): number {
  console.log(
    "usage: strip-comments.sh --check [<file>...] | --write [<file>...] | --staged | --committed | --compare <tree> <stripped>",
  );
  return 2;
}

async function main(argv: string[]): Promise<number> {
  const [mode, ...args] = argv;
  if (mode === "--check") return check(args);
  if (mode === "--write") return write(args);
  if (mode === "--staged") return staged(args);
  if (mode === "--committed") return committed(args);
  if (mode === "--compare" && args.length === 2) return compare(args[0]!, args[1]!);
  return usage();
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.log("strip-comments: COULD NOT RUN — " + String((error as Error)?.stack ?? error));
    process.exit(2);
  },
);
