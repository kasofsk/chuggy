import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const readmePath = "deploy/rig/images/README.md";

const tables = [
  { rootPath: "src/roots/nativeHttp.ts", heading: "## Configuring the API" },
  {
    rootPath: "src/roots/accessPlane.ts",
    heading: "## Configuring the access plane",
  },
  {
    rootPath: "src/roots/agreementPlane.ts",
    heading: "## Configuring the agreement plane",
  },
] as const;

const authoritySuffixes = [
  ...readFileSync("src/roots/accessAuthority.ts", "utf8").matchAll(
    /`\$\{prefix\}([A-Z0-9_]+)`/gu,
  ),
].flatMap(([, suffix]) => (suffix === undefined ? [] : [suffix]));

function rootVariables(rootPath: string): ReadonlySet<string> {
  const found = new Set<string>();
  for (const [, name] of readFileSync(rootPath, "utf8").matchAll(
    /"(CHUG_[A-Z0-9_]+)"/gu,
  ))
    if (name === undefined) continue;
    else if (name.endsWith("_"))
      for (const suffix of authoritySuffixes) found.add(`${name}${suffix}`);
    else found.add(name);
  assert.notEqual(found.size, 0, `${rootPath} names no environment variable`);
  return found;
}

function tableVariables(heading: string): ReadonlySet<string> {
  const readme = readFileSync(readmePath, "utf8");
  const opened = readme.indexOf(`${heading}\n`);
  assert.notEqual(opened, -1, `${readmePath} has no ${heading}`);
  const rest = readme.slice(opened + heading.length);
  const closed = rest.indexOf("\n## ");
  const section = closed === -1 ? rest : rest.slice(0, closed);
  const found = new Set<string>();
  for (const [, name] of section.matchAll(/^\| `(CHUG_[A-Z0-9_]+)` \|/gmu))
    if (name !== undefined) found.add(name);
  return found;
}

for (const { rootPath, heading } of tables)
  test(`the runbook's table under "${heading}" names every variable ${rootPath} reads`, () => {
    assert.deepEqual(tableVariables(heading), rootVariables(rootPath));
  });
