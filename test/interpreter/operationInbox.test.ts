import assert from "node:assert/strict";
import { test } from "node:test";

import {
  asAuthorityKind,
  asAuthoritySubject,
  asIdempotencyKey,
  asOperationCommand,
  asOperationId,
} from "../../src/interpreter/operationInbox.ts";

const loneSurrogateFirst = "\uD800";

const loneSurrogateLater = "\uD801";

const embeddedNul = "a client's\u0000value";

const boundedConstructors: readonly ((value: string) => string)[] = [
  asAuthorityKind,
  asAuthoritySubject,
  asIdempotencyKey,
  asOperationCommand,
  asOperationId,
];

test("the two surrogates are distinct strings that UTF-8 gives one value", () => {
  assert.notEqual(loneSurrogateFirst, loneSurrogateLater);
  assert.equal(
    Buffer.from(loneSurrogateFirst, "utf8").toString("hex"),
    Buffer.from(loneSurrogateLater, "utf8").toString("hex"),
  );
});

test("every bounded constructor refuses either of them", () => {
  for (const construct of boundedConstructors) {
    assert.throws(() => construct(loneSurrogateFirst), /unpaired surrogate/);
    assert.throws(() => construct(loneSurrogateLater), /unpaired surrogate/);
  }
});

test("every bounded constructor refuses text carrying a NUL", () => {
  for (const construct of boundedConstructors) {
    assert.throws(() => construct(embeddedNul), /NUL/u);
  }
});

test("well-formed text passes, a surrogate pair included", () => {
  for (const construct of boundedConstructors) {
    assert.equal(construct("a client's value"), "a client's value");
    assert.equal(construct("\u{1F600}"), "\u{1F600}");
  }
});
