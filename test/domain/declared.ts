import { readFileSync } from "node:fs";
import { join } from "node:path";

function modelSource(root: string): string {
  return readFileSync(join(root, "model", "domain.qnt"), "utf8");
}

function blockBody(source: string, opener: string): string | undefined {
  const start = source.indexOf(opener);
  if (start < 0) return undefined;
  let depth = 0;
  for (let at = start + opener.length - 1; at < source.length; at++) {
    if (source[at] === "{") depth++;
    else if (source[at] === "}") {
      depth--;
      if (depth === 0) return source.slice(start + opener.length, at);
    }
  }
  return undefined;
}

function bareNames(body: string): readonly string[] | undefined {
  const names: string[] = [];
  for (const line of body.split("\n")) {
    if (/^\s*\/\//.test(line)) continue;
    for (const piece of line.split(",")) {
      const text = piece.trim();
      if (text === "") continue;
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(text)) return undefined;
      names.push(text);
    }
  }
  return names;
}

export function conjunctNames(
  source: string,
  name: string,
): readonly string[] | undefined {
  const body = blockBody(source, `\n  val ${name}: bool = and {`);
  return body === undefined ? undefined : bareNames(body);
}

export function declaredBundle(root: string): readonly string[] {
  const names = conjunctNames(modelSource(root), "allInvariants");
  if (names === undefined || names.length === 0) {
    throw new Error(
      "declared: model/domain.qnt's allInvariants is not the conjunction of names this reader expects",
    );
  }
  return names;
}

export function declaredActions(root: string): readonly string[] {
  const names = bareNames(
    blockBody(modelSource(root), "\n  action step = any {") ?? "",
  );
  if (names === undefined || names.length === 0) {
    throw new Error(
      "declared: model/domain.qnt's step is not the choice of names this reader expects",
    );
  }
  return names;
}

export function directedActions(root: string): readonly string[] {
  const source = readFileSync(
    join(root, "model", "mc", "mc_chuggy_directed.qnt"),
    "utf8",
  );
  const machine = new Set(declaredActions(root));
  const offered: string[] = [];
  for (const relation of source.matchAll(/\n {2}action (\w+) = any \{/g)) {
    const names = bareNames(blockBody(source, relation[0]) ?? "");
    if (names === undefined) {
      throw new Error(
        `declared: mc_chuggy_directed's ${String(relation[1])} is not the choice of names this reader expects`,
      );
    }
    for (const name of names) {
      if (!machine.has(name) && !offered.includes(name)) offered.push(name);
    }
  }
  return offered;
}
