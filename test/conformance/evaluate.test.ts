import { test } from "node:test";
import assert from "node:assert/strict";

import { ticketAt } from "../../src/domain/ticketGraph.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import {
  failedInvariants,
  invariantBundle,
  type NamedInvariant,
} from "../../src/domain/invariants.ts";
import { modelInstance } from "../domain/configs.ts";
import {
  graphOf,
  depsOf,
  fleetBut,
  healthyFleet,
  id,
  initialView,
  ticketOn,
} from "../domain/fixtures.ts";
import { bundleHolds, evaluateBundle } from "./evaluate.ts";

const config = modelInstance;
const fleet = healthyFleet(config);
const unchanged = fleetBut(fleet, 0, {});
const healthy = initialView(unchanged.graph, unchanged.ledgers);

const dangling = initialView(
  graphOf([ticketOn(config, { dependencies: depsOf(9) })]),
);

test("a healthy state answers every leaf, and answers each of them yes", () => {
  const verdict = evaluateBundle(config, healthy);
  assert.deepEqual(verdict.failed, []);
  assert.deepEqual(verdict.refused, []);
  assert.ok(bundleHolds(verdict));
});

test("where nothing throws, the guarded evaluation is the bundle itself", () => {
  const twice = fleetBut(fleet, 0, {}, { completions: 2 });
  const broke = initialView(twice.graph, twice.ledgers);
  assert.ok(
    failedInvariants(config, broke).length > 0,
    "the broken view answers every leaf yes, so the two evaluations agree vacuously",
  );
  for (const view of [healthy, broke]) {
    assert.deepEqual(evaluateBundle(config, view).failed, [
      ...failedInvariants(config, view),
    ]);
  }
});

test("a malformed state fails the leaves that name it, and answers every other", () => {
  const verdict = evaluateBundle(config, dangling);
  assert.deepEqual(verdict.failed, ["graphWellFormed", "depsAcyclic"]);
  assert.deepEqual(
    verdict.refused,
    [],
    "every member of today's bundle is total on this state",
  );
  assert.ok(!bundleHolds(verdict));
});

test("a leaf that cannot be asked is named rather than taking the run down", () => {
  const partial: NamedInvariant = {
    invariant: "readsADanglingDep",
    holds: (_config, view) =>
      [...ticketAt(view.post, id(1)).definition.dependencies].every(
        (d) => ticketAt(view.post, d as TicketId).state !== "Revoked",
      ),
  };
  assert.throws(() => partial.holds(config, dangling), /no ticket 9/);
  const verdict = evaluateBundle(config, dangling, [
    ...invariantBundle,
    partial,
  ]);
  assert.deepEqual(verdict.failed, ["graphWellFormed", "depsAcyclic"]);
  assert.deepEqual(verdict.refused, [
    "readsADanglingDep (graph: no ticket 9; a decider was called on a state that refuses it)",
  ]);
  assert.ok(!bundleHolds(verdict), "a refusal is a finding, not a pass");
});
