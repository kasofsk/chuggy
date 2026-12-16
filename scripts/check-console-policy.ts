import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  consoleCascadeFindings,
  consoleCascadeNames,
  consoleCollisionFindings,
  consolePolicyFindings,
  consolePolicyStylesheetHrefs,
  consoleUtilitiesFindings,
} from "./console-policy.ts";

const root = process.argv[2];
if (root === undefined || root === "") {
  process.stdout.write(
    "check-console-policy: LINTER ERROR — name the document root to read\n",
  );
  process.exit(2);
}

const documentPath = resolve(root, "index.html");
let markup = "";
try {
  markup = readFileSync(documentPath, "utf8");
} catch {
  process.stdout.write(
    `check-console-policy: LINTER ERROR — ${documentPath} could not be read\n`,
  );
  process.exit(2);
}
if (markup.trim() === "") {
  process.stdout.write(
    `check-console-policy: LINTER ERROR — ${documentPath} is empty\n`,
  );
  process.exit(2);
}

const findings = [...consolePolicyFindings(markup)];
for (const finding of findings)
  process.stdout.write(
    `check-console-policy: ${documentPath} carries ${finding}\n`,
  );

const hrefs = consolePolicyStylesheetHrefs(markup);
if (hrefs.length === 0) {
  process.stdout.write(
    `check-console-policy: LINTER ERROR — ${documentPath} loads no stylesheet, so its cascade could not be read\n`,
  );
  process.exit(2);
}
const loaded: string[] = [];
const sheets: string[] = [];
for (const href of hrefs) {
  const sheetPath = resolve(root, href.replace(/^\//u, ""));
  try {
    sheets.push(readFileSync(sheetPath, "utf8"));
  } catch {
    process.stdout.write(
      `check-console-policy: LINTER ERROR — ${sheetPath} could not be read\n`,
    );
    process.exit(2);
  }
  loaded.push(sheetPath);
}

const cascade = sheets.join("\n");
const declared = consoleCascadeNames(cascade);
if (declared.length === 0) {
  process.stdout.write(
    `check-console-policy: LINTER ERROR — ${loaded.join(", ")} declares no layer, so the cascade could not be read\n`,
  );
  process.exit(2);
}
for (const finding of [
  ...consoleCascadeFindings(cascade),
  ...consoleUtilitiesFindings(cascade),
  ...consoleCollisionFindings(cascade),
]) {
  process.stdout.write(
    `check-console-policy: ${loaded.join(", ")} carries ${finding}\n`,
  );
  findings.push(finding);
}

if (findings.length > 0) process.exit(1);
process.stdout.write(
  `check-console-policy: ${documentPath} loads only same-origin files, and ${loaded.join(", ")} declares ${declared.join(", ")} in that order\n`,
);
