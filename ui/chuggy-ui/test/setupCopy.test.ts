import { expect, test } from "vitest";

import { copyCatalogEn, copyLocale } from "../app/copy/catalog.ts";
import { copyBundleOf } from "../app/copy/copyBundle.ts";
import setupCopy from "../app/core/generated/setupCopy.ts?raw";
import setupRunnerCopy from "../app/core/generated/setupRunnerCopy.ts?raw";

interface SetupCopyDeclared {
  readonly id: string;
  readonly variables: readonly string[];
}

function setupCopyDeclared(module: string): readonly SetupCopyDeclared[] {
  const declared: { id: string; variables: string[] }[] = [];
  for (const line of module.split("\n")) {
    const id = /^ {2}readonly "([^"]+)":/u.exec(line)?.[1];
    if (id !== undefined) declared.push({ id, variables: [] });
    const variable = /^ {4}readonly ([\w$]+|"[^"]+"): unknown;$/u.exec(
      line,
    )?.[1];
    if (variable !== undefined)
      declared.at(-1)?.variables.push(variable.replace(/^"|"$/gu, ""));
  }
  return declared;
}

const setupDeclared = [
  ...setupCopyDeclared(setupCopy),
  ...setupCopyDeclared(setupRunnerCopy),
];

const setupBundle = copyBundleOf(copyLocale, copyCatalogEn);

function setupFormatErrors(
  id: string,
  given: Readonly<Record<string, string>>,
): readonly string[] {
  const message = setupBundle.getMessage(id);
  if (message?.value === undefined || message.value === null)
    return [`the catalog holds no message ${id}`];
  const errors: Error[] = [];
  setupBundle.formatPattern(message.value, given, errors);
  return errors.map((error) => error.message);
}

function setupCopyTaken(id: string, seen: Set<string> = new Set()): string[] {
  seen.add(id);
  const taken: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const held = node as { readonly type?: unknown; readonly name?: unknown };
    if (held.type === "var" && typeof held.name === "string")
      taken.push(held.name);
    if (
      held.type === "mesg" &&
      typeof held.name === "string" &&
      !seen.has(held.name)
    )
      taken.push(...setupCopyTaken(held.name, seen));
    for (const value of Object.values(node)) walk(value);
  };
  walk(setupBundle.getMessage(id)?.value);
  return [...new Set(taken)];
}

function setupCopyFaults({ id, variables }: SetupCopyDeclared): string[] {
  const given = Object.fromEntries(
    variables.map((name) => [name, `given-${name}`]),
  );
  const taken = setupCopyTaken(id);
  return [
    ...setupFormatErrors(id, given),
    ...variables
      .filter((name) => !taken.includes(name))
      .map((name) => `${id} does not take $${name}`),
    ...taken
      .filter((name) => !variables.includes(name))
      .map((name) => `${id} takes $${name}, which its type does not declare`),
  ];
}

test("the setup program's types declare messages for the suite to format", () => {
  expect(setupDeclared.length).toBeGreaterThan(1);
  expect(setupDeclared.some(({ variables }) => variables.length > 0)).toBe(
    true,
  );
});

test.each(setupDeclared)(
  "$id formats with the variables its type declares, and takes each",
  (declared) => {
    expect(setupCopyFaults(declared)).toStrictEqual([]);
  },
);

test("an id with no message, and a variable a message does not take, are faults", () => {
  const bare = setupDeclared.find(({ variables }) => variables.length === 0);
  if (bare === undefined) throw new Error("no setup message without variables");
  expect(
    setupCopyFaults({ id: "setup-no-such-message", variables: [] }),
  ).toStrictEqual(["the catalog holds no message setup-no-such-message"]);
  expect(setupCopyFaults({ id: bare.id, variables: ["absent"] })).toStrictEqual(
    [`${bare.id} does not take $absent`],
  );
  const varied = setupDeclared.find(({ variables }) => variables.length > 0);
  if (varied === undefined) throw new Error("no setup message with variables");
  const [first, ...others] = varied.variables;
  expect(setupCopyFaults({ id: varied.id, variables: others })).toContainEqual(
    `${varied.id} takes $${String(first)}, which its type does not declare`,
  );
});
