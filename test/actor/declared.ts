import { readFileSync } from "node:fs";
import { join } from "node:path";

import { conjunctNames } from "../domain/declared.ts";

function refinementSource(root: string): string {
  return readFileSync(join(root, "model", "refinement.qnt"), "utf8");
}

function declaredBundleOf(source: string, name: string): readonly string[] {
  const names = conjunctNames(source, name);
  if (names === undefined || names.length === 0) {
    throw new Error(
      `declared: model/refinement.qnt's ${name} is not the conjunction of names this reader expects`,
    );
  }
  return names;
}

export function declaredRefinementCore(root: string): readonly string[] {
  return declaredBundleOf(refinementSource(root), "refinementCore");
}

export function declaredRefinementBundle(root: string): readonly string[] {
  return declaredBundleOf(refinementSource(root), "refinementInvariants");
}

export function declaredRefinementObligations(root: string): readonly string[] {
  const source = refinementSource(root);
  return declaredBundleOf(source, "refinementInvariants").flatMap(
    (name) => conjunctNames(source, name) ?? [name],
  );
}

export function declaredCommandConstructors(root: string): readonly string[] {
  const source = readFileSync(
    join(
      root,
      "node_modules",
      "@kasofsk",
      "chug-ticket-domain",
      "model",
      "ticket-domain",
      "ticket.qnt",
    ),
    "utf8",
  );
  const start = source.indexOf("\n  type TicketCommand =");
  if (start < 0) {
    throw new Error(
      "declared: the package's ticket-domain/ticket.qnt declares no TicketCommand type",
    );
  }
  const end = source.indexOf("\n\n", start);
  const block = source.slice(start, end < 0 ? source.length : end);
  const tags: string[] = [];
  for (const line of block.split("\n")) {
    const arm = /^\s*\|?\s*([A-Z][A-Za-z]*)\(/.exec(line);
    const tag = arm?.[1];
    if (tag !== undefined) tags.push(tag);
  }
  if (tags.length === 0) {
    throw new Error(
      "declared: the package's ticket-domain/ticket.qnt TicketCommand holds no constructor this reader recognizes",
    );
  }
  return tags;
}
