import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { rigCouldNotRunPrefix, runVerdict } from "./verdict.ts";

const captured: unknown = JSON.parse(
  readFileSync(join(import.meta.dirname, "verdictReport.json"), "utf8"),
);

const skippedTitle = "a drill that did not run";
const unaskableTitle = "a drill that could not ask the rig";
const reachedTitle = "a drill that reached a verdict";

test("a captured report's skipped drill is named with the reason it stated", () => {
  const verdict = runVerdict(captured);
  assert.deepEqual(
    verdict.skipped.map((drill) => drill.title),
    [skippedTitle],
  );
  assert.equal(
    verdict.skipped[0]?.reason,
    "the installation runs its selector at no replicas, so nothing dispatches",
  );
});

test("a captured report's unaskable drill is named with what the command said", () => {
  const verdict = runVerdict(captured);
  assert.deepEqual(
    verdict.unaskable.map((drill) => drill.title),
    [unaskableTitle],
  );
  const said = verdict.unaskable[0]?.reason ?? "";
  assert.ok(said.includes(rigCouldNotRunPrefix), said);
  assert.ok(said.includes("chuggy-ticket-service"), said);
});

test("a drill that ran is counted and is in neither list", () => {
  const verdict = runVerdict(captured);
  assert.equal(verdict.reached, 1);
  for (const drill of [...verdict.skipped, ...verdict.unaskable])
    assert.notEqual(drill.title, reachedTitle);
});

test("a report in which every drill ran reaches a clean verdict", () => {
  const suites = (captured as { suites: { specs: { title: string }[] }[] })
    .suites;
  const clean = {
    suites: suites.map((suite) => ({
      ...suite,
      specs: suite.specs.filter((spec) => spec.title === reachedTitle),
    })),
  };
  assert.deepEqual(runVerdict(clean), {
    reached: 1,
    skipped: [],
    unaskable: [],
  });
});

test("a report this walk cannot read reaches nothing rather than a clean verdict", () => {
  assert.deepEqual(runVerdict({}), {
    reached: 0,
    skipped: [],
    unaskable: [],
  });
  assert.deepEqual(runVerdict(undefined), {
    reached: 0,
    skipped: [],
    unaskable: [],
  });
});
