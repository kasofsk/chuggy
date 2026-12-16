import { test } from "node:test";
import assert from "node:assert/strict";

import { assertNever } from "../../src/domain/assertNever.ts";

type Handled = { kind: "handled" };

function describeKind(value: Handled): string {
  switch (value.kind) {
    case "handled":
      return "handled";
    default:
      return assertNever(value.kind);
  }
}

const impossible = { kind: "unhandled" } as unknown as Handled;

test("an exhausted switch returns without reaching the terminator", () => {
  assert.equal(describeKind({ kind: "handled" }), "handled");
});

test("a variant the type ruled out throws rather than falling through", () => {
  assert.throws(() => describeKind(impossible), /unhandled variant/);
});

test("the message carries the value, so the missing arm is readable", () => {
  assert.throws(() => describeKind(impossible), /"unhandled"/);
});
