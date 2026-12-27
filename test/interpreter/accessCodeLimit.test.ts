import assert from "node:assert/strict";
import { test } from "node:test";

import { accessCodeGateSchema } from "../../src/contract/accessPlane.ts";
import {
  accessCodeAdmitted,
  accessCodeLimit,
} from "../../src/interpreter/accessCodeLimit.ts";
import { AccessDirectoryUnavailable } from "../../src/interpreter/accessDirectory.ts";

const nowMs = Date.parse("2026-12-27T12:00:00Z");
const hourMs = 3_600_000;
const dayMs = 86_400_000;

function made(count: number, agoMs: number): readonly number[] {
  return Array.from({ length: count }, () => nowMs - agoMs);
}

test("five messages in the hour are admitted and six refused", () => {
  assert.equal(accessCodeAdmitted(made(5, hourMs), nowMs), true);
  assert.equal(accessCodeAdmitted(made(6, hourMs), nowMs), false);
});

test("twenty messages in the day are admitted and twenty-one refused", () => {
  assert.equal(accessCodeAdmitted(made(20, dayMs), nowMs), true);
  assert.equal(accessCodeAdmitted(made(21, dayMs), nowMs), false);
});

test("a message just outside the hour is not counted in it", () => {
  assert.equal(
    accessCodeAdmitted([...made(5, hourMs), ...made(1, hourMs + 1)], nowMs),
    true,
  );
});

test("a message just outside the day is not counted in it", () => {
  assert.equal(
    accessCodeAdmitted([...made(20, dayMs), ...made(1, dayMs + 1)], nowMs),
    true,
  );
});

test("with no courier nothing is admitted", async () => {
  await assert.rejects(
    accessCodeLimit({ courier: undefined, nowMs: () => nowMs }).admitted(
      "victim@x.com",
    ),
    AccessDirectoryUnavailable,
  );
});

test("an address is trimmed and lower-cased, and one the plane does not admit is refused", () => {
  assert.deepEqual(accessCodeGateSchema.parse({ address: " Victim@X.com\n" }), {
    address: "victim@x.com",
  });
  for (const address of ["vİctim@x.com", "victim@\u212A.com", "victim", ""])
    assert.equal(accessCodeGateSchema.safeParse({ address }).success, false);
});
