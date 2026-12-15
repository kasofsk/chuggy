/**
 * The change summary's reader: every bound refuses past itself and admits at
 * itself, a document is read whole or not at all, and the byte bound is the
 * weight of the largest summary the other bounds admit as compact JSON.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  changeSummaryBytesMax,
  changeSummaryChangesMax,
  changeSummaryDestructive,
  changeSummaryDestructiveChanges,
  changeSummaryRead,
  changeSummarySubjectCodePointsMax,
  type ChangeSummary,
} from "../../src/contract/changeSummary.ts";

const encoder = new TextEncoder();

/** `value` as compact JSON bytes. */
function bytesOf(value: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(value));
}

/** The rule `value` is refused for, or `Read`. */
function ruleOf(value: unknown): string {
  const read = changeSummaryRead(
    value instanceof Uint8Array ? value : bytesOf(value),
  );
  return read.read === "Read" ? "Read" : read.rule;
}

const summary = {
  version: 1,
  changes: [
    { subject: "network.main", effect: "Update" },
    { subject: "bucket.logs", effect: "Delete" },
    { subject: "queue.jobs", effect: "Create" },
    { subject: "database.primary", effect: "Replace" },
  ],
};

test("a summary of each effect is read whole, its changes in document order", () => {
  assert.deepEqual(changeSummaryRead(bytesOf(summary)), {
    read: "Read",
    summary,
  });
});

test("a summary with no changes is read", () => {
  assert.equal(ruleOf({ version: 1, changes: [] }), "Read");
});

test("an unknown key at either level is refused KeyUnknown", () => {
  assert.equal(ruleOf({ ...summary, generator: "helper" }), "KeyUnknown");
  assert.equal(
    ruleOf({
      version: 1,
      changes: [{ subject: "a", effect: "Create", reason: "new" }],
    }),
    "KeyUnknown",
  );
  assert.equal(
    ruleOf(encoder.encode('{"version":1,"changes":[],"__proto__":{}}')),
    "KeyUnknown",
  );
});

test("an effect outside the roster is refused EffectUnknown", () => {
  for (const effect of ["Destroy", "delete", "", 1, null])
    assert.equal(
      ruleOf({ version: 1, changes: [{ subject: "a", effect }] }),
      "EffectUnknown",
    );
});

test("a subject and effect pair held twice is refused ChangeRepeated, and one subject under two effects is read", () => {
  assert.equal(
    ruleOf({
      version: 1,
      changes: [
        { subject: "a", effect: "Delete" },
        { subject: "b", effect: "Delete" },
        { subject: "a", effect: "Delete" },
      ],
    }),
    "ChangeRepeated",
  );
  assert.equal(
    ruleOf({
      version: 1,
      changes: [
        { subject: "a", effect: "Delete" },
        { subject: "a", effect: "Create" },
      ],
    }),
    "Read",
  );
});

test("a subject that is empty, past its bound, ill formed or carrying a control character is refused SubjectInvalid", () => {
  const wide = "\u{1F600}";
  for (const subject of [
    "",
    "a".repeat(changeSummarySubjectCodePointsMax + 1),
    wide.repeat(changeSummarySubjectCodePointsMax + 1),
    "a\u0000b",
    "line\nbreak",
    "tab\there",
    "del\u007f",
    "c1\u0085",
    "lone\ud800",
    7,
  ])
    assert.equal(
      ruleOf({ version: 1, changes: [{ subject, effect: "Create" }] }),
      "SubjectInvalid",
      JSON.stringify(subject),
    );
  for (const subject of [
    "a".repeat(changeSummarySubjectCodePointsMax),
    wide.repeat(changeSummarySubjectCodePointsMax),
    'module.a["key"]',
  ])
    assert.equal(
      ruleOf({ version: 1, changes: [{ subject, effect: "Create" }] }),
      "Read",
    );
});

test("more changes than the bound is refused ChangesOverBound, and the bound itself is read", () => {
  const changes = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      subject: `s${String(index)}`,
      effect: "Update",
    }));
  assert.equal(
    ruleOf({ version: 1, changes: changes(changeSummaryChangesMax + 1) }),
    "ChangesOverBound",
  );
  assert.equal(
    ruleOf({ version: 1, changes: changes(changeSummaryChangesMax) }),
    "Read",
  );
});

test("a version other than this tree's is refused VersionUnknown", () => {
  for (const version of [2, 0, "1", undefined])
    assert.equal(ruleOf({ version, changes: [] }), "VersionUnknown");
});

test("a document of the wrong shape is refused ShapeInvalid", () => {
  for (const value of [
    [],
    "summary",
    null,
    { version: 1 },
    { version: 1, changes: {} },
    { version: 1, changes: ["a"] },
    { version: 1, changes: [{ subject: "a" }] },
  ])
    assert.equal(ruleOf(value), "ShapeInvalid", JSON.stringify(value));
});

test("bytes that are not UTF-8 or not JSON are refused NotJson", () => {
  assert.equal(ruleOf(encoder.encode("{")), "NotJson");
  assert.equal(ruleOf(new Uint8Array([0x7b, 0xff, 0x7d])), "NotJson");
});

/** The heaviest summary the bounds admit: every change at its widest subject and its longest effect. */
function largestSummary(): ChangeSummary {
  return {
    version: 1,
    changes: Array.from({ length: changeSummaryChangesMax }, (_, index) => ({
      subject:
        String.fromCodePoint(0x10000 + index) +
        "\u{10FFFF}".repeat(changeSummarySubjectCodePointsMax - 1),
      effect: "Replace",
    })),
  };
}

test("the byte bound is the weight of the largest summary the bounds admit as compact JSON, which is read", () => {
  const largest = bytesOf(largestSummary());
  assert.equal(largest.byteLength, changeSummaryBytesMax);
  assert.equal(ruleOf(largest), "Read");
});

test("bytes past the bound are refused BytesOverBound before they are parsed", () => {
  const padded = new Uint8Array(changeSummaryBytesMax + 1).fill(0x20);
  padded.set(bytesOf(summary));
  assert.equal(ruleOf(padded), "BytesOverBound");
  assert.equal(
    ruleOf(new Uint8Array(changeSummaryBytesMax + 1).fill(0xff)),
    "BytesOverBound",
  );
});

test("a summary is destructive where it holds a Delete or a Replace, and those are answered in document order", () => {
  const read = changeSummaryRead(bytesOf(summary));
  assert.equal(read.read, "Read");
  if (read.read !== "Read") return;
  assert.equal(changeSummaryDestructive(read.summary), true);
  assert.deepEqual(changeSummaryDestructiveChanges(read.summary), [
    { subject: "bucket.logs", effect: "Delete" },
    { subject: "database.primary", effect: "Replace" },
  ]);
  const gentle: ChangeSummary = {
    version: 1,
    changes: [
      { subject: "a", effect: "Create" },
      { subject: "b", effect: "Update" },
    ],
  };
  assert.equal(changeSummaryDestructive(gentle), false);
  assert.deepEqual(changeSummaryDestructiveChanges(gentle), []);
});
