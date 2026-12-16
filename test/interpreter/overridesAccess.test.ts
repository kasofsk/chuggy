import assert from "node:assert/strict";
import { test } from "node:test";

import type { DraftResource } from "../../src/interpreter/authoring.ts";
import {
  overridesAccess,
  overridesRevisionAccess,
} from "../../src/interpreter/overridesAccess.ts";

const overrides = { workloads: { build: { practices: [] } } };
const stored = { authoringVersion: 3, overrides } as unknown as DraftResource;

test("naming overrides asks for OverrideTicketConfig, and naming none or an empty set does not", () => {
  assert.equal(overridesAccess(overrides), "OverrideTicketConfig");
  assert.equal(overridesAccess(undefined), "Mutate");
  assert.equal(overridesAccess({}), "Mutate");
});

test("a revision keeping the overrides the draft it is fenced on holds, or dropping them, asks for no more than Mutate", () => {
  assert.equal(
    overridesRevisionAccess(stored, {
      expectedVersion: 3,
      overrides: { workloads: { build: { practices: [] } } },
    }),
    "Mutate",
  );
  assert.equal(
    overridesRevisionAccess(stored, { expectedVersion: 3 }),
    "Mutate",
  );
});

test("a revision changing the overrides, or fenced on another version than the one read, asks for OverrideTicketConfig", () => {
  assert.equal(
    overridesRevisionAccess(stored, {
      expectedVersion: 3,
      overrides: {
        workloads: { build: { practices: ["RegressionCoverage"] } },
      },
    }),
    "OverrideTicketConfig",
  );
  assert.equal(
    overridesRevisionAccess(stored, { expectedVersion: 2, overrides }),
    "OverrideTicketConfig",
  );
  assert.equal(
    overridesRevisionAccess(undefined, { expectedVersion: 3, overrides }),
    "OverrideTicketConfig",
  );
});
