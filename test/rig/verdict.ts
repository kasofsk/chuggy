import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const rigCouldNotRunPrefix = "the rig could not be asked";

export interface UnreachedDrill {
  readonly title: string;
  readonly reason: string;
}

export interface RunVerdict {
  readonly reached: number;
  readonly skipped: readonly UnreachedDrill[];
  readonly unaskable: readonly UnreachedDrill[];
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function asText(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function skipReason(test: Record<string, unknown>): string {
  for (const held of asArray(test["annotations"])) {
    const annotation = asRecord(held);
    if (annotation === undefined) continue;
    if (asText(annotation["type"]) !== "skip") continue;
    const said = asText(annotation["description"]);
    if (said !== undefined) return said;
  }
  return "no reason was recorded";
}

function unaskableReason(test: Record<string, unknown>): string | undefined {
  for (const held of asArray(test["results"])) {
    const message = asText(asRecord(asRecord(held)?.["error"])?.["message"]);
    if (message !== undefined && message.includes(rigCouldNotRunPrefix))
      return message.split("\n")[0] ?? message;
  }
  return undefined;
}

interface Gathered {
  reached: number;
  readonly skipped: UnreachedDrill[];
  readonly unaskable: UnreachedDrill[];
}

function readSpec(spec: Record<string, unknown>, into: Gathered): void {
  const title = asText(spec["title"]) ?? "an unnamed drill";
  for (const held of asArray(spec["tests"])) {
    const test = asRecord(held);
    if (test === undefined) continue;
    const unaskable = unaskableReason(test);
    if (unaskable !== undefined)
      into.unaskable.push({ title, reason: unaskable });
    else if (asText(test["status"]) === "skipped")
      into.skipped.push({ title, reason: skipReason(test) });
    else into.reached += 1;
  }
}

function readSuite(suite: Record<string, unknown>, into: Gathered): void {
  for (const held of asArray(suite["specs"])) {
    const spec = asRecord(held);
    if (spec !== undefined) readSpec(spec, into);
  }
  for (const held of asArray(suite["suites"])) {
    const nested = asRecord(held);
    if (nested !== undefined) readSuite(nested, into);
  }
}

export function runVerdict(report: unknown): RunVerdict {
  const into: Gathered = { reached: 0, skipped: [], unaskable: [] };
  const root = asRecord(report);
  if (root !== undefined) readSuite(root, into);
  return into;
}

function report(path: string): void {
  const verdict = runVerdict(JSON.parse(readFileSync(path, "utf8")));
  for (const drill of verdict.unaskable)
    process.stderr.write(
      `acceptance: LINTER ERROR — ${drill.title} could not ask the rig: ${drill.reason}\n`,
    );
  for (const drill of verdict.skipped)
    process.stderr.write(
      `acceptance: LINTER ERROR — ${drill.title} did not run: ${drill.reason}\n`,
    );
  process.stdout.write(
    `acceptance: ${String(verdict.reached)} drill(s) reached a verdict, ${String(verdict.skipped.length)} skipped, ${String(verdict.unaskable.length)} could not ask\n`,
  );
  if (verdict.unaskable.length + verdict.skipped.length === 0) return;
  process.stderr.write(
    "acceptance: a drill that did not run establishes nothing; two is not a pass.\n",
  );
  process.exitCode = 2;
}

function main(): void {
  const path = process.argv[2];
  if (path === undefined) {
    process.stderr.write("usage: verdict.ts <playwright json report>\n");
    process.exitCode = 2;
    return;
  }
  try {
    report(path);
  } catch (failure: unknown) {
    const said = failure instanceof Error ? failure.message : "unknown failure";
    process.stderr.write(
      `acceptance: LINTER ERROR — no report to read: ${said}\n`,
    );
    process.exitCode = 2;
  }
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  main();
