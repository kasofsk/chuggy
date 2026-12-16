import { test } from "node:test";
import assert from "node:assert/strict";

import { liveTickets, ticketAt } from "../../src/domain/ticketGraph.ts";
import {
  coveredSet,
  stuckSet,
  subsetOf,
  sweep,
  visEdges,
} from "../../src/domain/derived.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import { isEscalated } from "../../src/domain/phase.ts";

import { modelInstance } from "./configs.ts";
import {
  graphOf,
  depsOf,
  id,
  ticketOn,
  workEscalatedState,
  workState,
} from "./fixtures.ts";
import type {
  TicketGraph,
  Ticket,
} from "../../src/domain/generated/modelTypes.ts";

const config = modelInstance;

function builtBackwards(tickets: readonly Ticket[]): TicketGraph {
  const map = new Map<TicketId, Ticket>();
  [...tickets]
    .reverse()
    .forEach((ticket, offset) => map.set(id(tickets.length - offset), ticket));
  return { tickets: map };
}

const ordered = (set: ReadonlySet<TicketId>): readonly number[] =>
  [...set].sort((a, b) => a - b);

const parked = ticketOn(config, {
  state: workEscalatedState(ticketOn(config)),
});

const working = (...deps: number[]): Ticket => {
  const ticket = ticketOn(config, { dependencies: depsOf(...deps) });
  return { ...ticket, workCyclesStarted: 1, state: workState(ticket) };
};

const chain: readonly Ticket[] = [
  ticketOn(config, { state: "Revoked" }),
  ticketOn(config, { dependencies: depsOf(1) }),
  ticketOn(config, { dependencies: depsOf(2) }),
];

test("a sweep repeats once per live ticket, which is the whole of the termination argument", () => {
  const fleet = graphOf([ticketOn(config), ticketOn(config), ticketOn(config)]);
  let calls = 0;
  const admitted = sweep(fleet, () => {
    calls += 1;
    return false;
  });
  assert.equal(
    calls,
    liveTickets(fleet).length * liveTickets(fleet).length,
    "one pass over the whole fleet per ticket, which is the explicit bound",
  );
  assert.equal(admitted.size, 0);
  let passes = 0;
  sweep(graphOf([]), () => {
    passes += 1;
    return true;
  });
  assert.equal(passes, 0, "an empty fleet needs no pass at all");
});

test("a sweep reaches a closure an ascending fold would not, which is why the shape is kept", () => {
  const fleet = graphOf([
    ticketOn(config),
    ticketOn(config, { dependencies: depsOf(1) }),
    {
      ...parked,
      definition: { ...parked.definition, dependencies: depsOf(2) },
    },
  ]);
  const upward = (
    graph: TicketGraph,
    each: TicketId,
    admitted: ReadonlySet<TicketId>,
  ) =>
    isEscalated(ticketAt(graph, each).state) ||
    liveTickets(graph).some(
      (other) => visEdges(graph, other).includes(each) && admitted.has(other),
    );
  assert.deepEqual(ordered(sweep(fleet, upward)), [1, 2, 3]);
  const onePass = new Set<TicketId>();
  for (const each of liveTickets(fleet)) {
    if (upward(fleet, each, onePass)) onePass.add(each);
  }
  assert.deepEqual(
    ordered(onePass),
    [3],
    "the single ascending fold reaches only the base case, and the sweep is what closes it",
  );
});

test("the walk's edges are the dependency edges and only those", () => {
  const fleet = graphOf(chain);
  assert.deepEqual(visEdges(fleet, id(1)), []);
  assert.deepEqual(visEdges(fleet, id(3)), [id(2)]);
});

test("stuckness grows from the desk and coverage grows from the same edges", () => {
  const fleet = graphOf([
    parked,
    ticketOn(config, { dependencies: depsOf(1) }),
    ticketOn(config, { dependencies: depsOf(2) }),
    working(1),
  ]);
  assert.deepEqual(ordered(stuckSet(fleet)), [1, 2, 3]);
  assert.deepEqual(
    ordered(coveredSet(fleet)),
    [1, 2, 3, 4],
    "coverage propagates through every phase, where stuckness needs the ticket released and waiting",
  );
  assert.ok(subsetOf(stuckSet(fleet), coveredSet(fleet)));
  const healthyBlocked = graphOf([
    working(),
    ticketOn(config, { dependencies: depsOf(1) }),
  ]);
  assert.deepEqual(
    ordered(stuckSet(healthyBlocked)),
    [],
    "a ticket waiting on a running dep progresses vicariously",
  );
});

test("every sweep agrees with itself whatever order the map was built in", () => {
  const fleet: readonly Ticket[] = [
    parked,
    ticketOn(config, { dependencies: depsOf(1) }),
    ticketOn(config, { state: "Done", dependencies: depsOf(1) }),
  ];
  const ascending = graphOf(fleet);
  const descending = builtBackwards(fleet);
  for (const walk of [stuckSet, coveredSet]) {
    assert.deepEqual(ordered(walk(ascending)), ordered(walk(descending)));
  }
});
