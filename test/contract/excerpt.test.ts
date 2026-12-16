/**
 * What of another program's words a line may print: every secret named and
 * everything shaped like one redacted, flattened and bounded.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  excerptBounded,
  excerptCharsMax,
  excerptFlat,
  excerptRedact,
  excerptRedacted,
} from "../../src/contract/excerpt.ts";

test("a secret named is redacted whole, and each of its lines where one stands alone", () => {
  const secrets = ["s3cr.t!", "head.of!it\ntail.of!it"];

  assert.equal(
    excerptRedact(
      "s3cr.t! then head.of!it\ntail.of!it then tail.of!it",
      secrets,
    ),
    `${excerptRedacted} then ${excerptRedacted} then ${excerptRedacted}`,
  );
  assert.equal(excerptRedact("nothing known", ["", " \n"]), "nothing known");
});

test("a run is redacted as shaped like a secret from its twenty-fourth character", () => {
  assert.equal(
    excerptRedact(`under ${"x".repeat(23)} at ${"y".repeat(24)}`, []),
    `under ${"x".repeat(23)} at ${excerptRedacted}`,
  );
});

test("what is not printed as itself is flattened to one space and trimmed", () => {
  assert.equal(
    excerptFlat("fatal:\u001b[31m red\t​there \n"),
    "fatal: [31m red there",
  );
});

test("a line is bounded in characters, one outside the basic plane counting once", () => {
  const atBound = "😀".repeat(excerptCharsMax);

  assert.equal(excerptBounded(atBound), atBound);
  assert.equal(excerptBounded(`${atBound}😀`), `${atBound}…`);
});
