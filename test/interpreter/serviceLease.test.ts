import assert from "node:assert/strict";
import { test } from "node:test";

import {
  asServiceLeaseHolder,
  serviceLeaseMilliseconds,
  serviceLeaseQuantum,
  serviceLeaseReleased,
  type ServiceLeaseHolder,
  type ServiceLeasePort,
} from "../../src/interpreter/serviceLease.ts";
import type {
  ServiceQuantum,
  ServiceRuntime,
  ServiceStopResult,
} from "../../src/interpreter/serviceRuntime.ts";

const actingMilliseconds = 1_000;
const statementMillisecondsMax = 2_000;
const leaseMilliseconds = serviceLeaseMilliseconds({
  holder: asServiceLeaseHolder("any"),
  actingMilliseconds,
  statementMillisecondsMax,
});

/** A clock that moves only when a case moves it, and the pacing that waits on it. */
interface ManualClock {
  readonly monotonicNow: () => number;
  readonly pacing: {
    wait(milliseconds: number, signal: AbortSignal): Promise<void>;
  };
  /** Moves time forward one millisecond at a time, settling what each step woke. */
  advance(milliseconds: number): Promise<void>;
}

/** Lets every continuation a resolved wait or answer queued run to its next real wait. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

function manualClock(): ManualClock {
  let now = 0;
  const waiting = new Set<{ due: number; wake: () => void }>();
  return {
    monotonicNow: () => now,
    pacing: {
      wait: (milliseconds, signal) =>
        new Promise<void>((resolve) => {
          const timer = { due: now + milliseconds, wake: resolve };
          if (signal.aborted) {
            resolve();
            return;
          }
          waiting.add(timer);
          signal.addEventListener(
            "abort",
            () => {
              waiting.delete(timer);
              resolve();
            },
            { once: true },
          );
        }),
    },
    advance: async (milliseconds) => {
      await settled();
      for (let step = 0; step < milliseconds; step += 1) {
        now += 1;
        for (const timer of [...waiting])
          if (timer.due <= now) {
            waiting.delete(timer);
            timer.wake();
          }
        await settled();
      }
    },
  };
}

/** The durable row as the database keeps it, with the clock standing in for `now()`. */
interface MemoryLease extends ServiceLeasePort {
  holder: string | undefined;
  expiresAt: number;
  /** While set, every ask raises, as an unreachable database does. */
  unreachable: boolean;
  /** While set, every ask is granted and never answered, as an overloaded database's may be. */
  unanswered: boolean;
}

function memoryLease(clock: ManualClock): MemoryLease {
  const row: MemoryLease = {
    holder: undefined,
    expiresAt: 0,
    unreachable: false,
    unanswered: false,
    hold: (holder, leaseSecs) => {
      if (row.unreachable)
        return Promise.reject(new Error("the database is unreachable"));
      const now = clock.monotonicNow();
      if (
        row.holder !== undefined &&
        row.holder !== holder &&
        row.expiresAt > now
      )
        return Promise.resolve(false);
      row.holder = holder;
      row.expiresAt = now + leaseSecs * 1000;
      if (row.unanswered) return new Promise<boolean>(() => undefined);
      return Promise.resolve(true);
    },
    release: (holder) => {
      if (row.holder === holder && row.expiresAt > clock.monotonicNow())
        row.expiresAt = clock.monotonicNow();
      return Promise.resolve();
    },
  };
  return row;
}

/** A pass that counts itself and is held open until the case lets it end. */
interface HeldPass extends ServiceQuantum {
  readonly passes: () => number;
  readonly end: () => void;
}

function heldPass(): HeldPass {
  let passes = 0;
  let end = (): void => undefined;
  return {
    run: () =>
      new Promise<void>((resolve) => {
        passes += 1;
        end = resolve;
      }),
    passes: () => passes,
    end: () => {
      end();
    },
  };
}

interface Copy {
  readonly holder: ServiceLeaseHolder;
  readonly pass: HeldPass;
  readonly quantum: ServiceQuantum;
  readonly lost: string[];
}

function copy(
  label: string,
  lease: ServiceLeasePort,
  clock: ManualClock,
): Copy {
  const holder = asServiceLeaseHolder(label);
  const pass = heldPass();
  const lost: string[] = [];
  return {
    holder,
    pass,
    lost,
    quantum: serviceLeaseQuantum(
      pass,
      lease,
      { holder, actingMilliseconds, statementMillisecondsMax },
      clock,
      (why) => {
        lost.push(why);
      },
    ),
  };
}

const signal = new AbortController().signal;

test("of two copies only the one holding the lease runs a pass, and the other runs none until the lease is free", async () => {
  const clock = manualClock();
  const lease = memoryLease(clock);
  const first = copy("first", lease, clock);
  const second = copy("second", lease, clock);

  const running = first.quantum.run(signal);
  await settled();
  await second.quantum.run(signal);
  assert.equal(first.pass.passes(), 1);
  assert.equal(second.pass.passes(), 0);

  first.pass.end();
  await running;
  await second.quantum.run(signal);
  assert.equal(
    second.pass.passes(),
    0,
    "a lease not yet lapsed is still its holder's",
  );

  await clock.advance(leaseMilliseconds);
  const taken = second.quantum.run(signal);
  await settled();
  assert.equal(second.pass.passes(), 1);
  second.pass.end();
  await taken;
  assert.deepEqual([first.lost, second.lost], [[], []]);
});

test("a holder renews its lease for as long as its pass runs, so no other copy takes it and the holder is never stopped", async () => {
  const clock = manualClock();
  const lease = memoryLease(clock);
  const first = copy("first", lease, clock);
  const second = copy("second", lease, clock);

  const running = first.quantum.run(signal);
  await clock.advance(leaseMilliseconds * 3);
  await second.quantum.run(signal);
  assert.equal(second.pass.passes(), 0);
  assert.equal(lease.holder, "first");
  assert.deepEqual(first.lost, []);

  first.pass.end();
  await running;
});

test("a holder that cannot renew is stopped before its lease could lapse to another copy", async () => {
  const clock = manualClock();
  const lease = memoryLease(clock);
  const first = copy("first", lease, clock);
  const second = copy("second", lease, clock);

  const running = first.quantum.run(signal);
  await settled();
  lease.unreachable = true;
  let lostAt: number | undefined;
  for (
    let step = 0;
    step < leaseMilliseconds && lostAt === undefined;
    step += 1
  ) {
    await clock.advance(1);
    if (first.lost.length > 0) lostAt = clock.monotonicNow();
  }
  assert.ok(lostAt !== undefined, "the holder was never stopped");
  assert.ok(
    lostAt < lease.expiresAt,
    `the holder was stopped at ${String(lostAt)}, not before its lease lapsed at ${String(lease.expiresAt)}`,
  );
  assert.equal(first.lost.length, 1);

  lease.unreachable = false;
  await second.quantum.run(signal);
  assert.equal(
    second.pass.passes(),
    0,
    "the stopped holder's lease had not lapsed yet",
  );
  await clock.advance(lease.expiresAt - clock.monotonicNow());
  const taken = second.quantum.run(signal);
  await settled();
  assert.equal(second.pass.passes(), 1);

  await clock.advance(leaseMilliseconds);
  assert.equal(first.lost.length, 1, "a holder is stopped once");
  second.pass.end();
  first.pass.end();
  await Promise.all([taken, running]);
});

test("a renewal answering that another copy holds the lease stops the holder at once", async () => {
  const clock = manualClock();
  const lease = memoryLease(clock);
  const first = copy("first", lease, clock);

  const running = first.quantum.run(signal);
  await settled();
  lease.holder = "second";
  let renewals = 0;
  while (first.lost.length === 0 && renewals < leaseMilliseconds) {
    await clock.advance(1);
    renewals += 1;
  }
  assert.deepEqual(first.lost, ["another copy holds the lease"]);
  first.pass.end();
  await running;
});

test("a pass that ended stops renewing, and a lease nobody renews lapses", async () => {
  const clock = manualClock();
  const lease = memoryLease(clock);
  const first = copy("first", lease, clock);

  const running = first.quantum.run(signal);
  await settled();
  first.pass.end();
  await running;
  const expiresAt = lease.expiresAt;
  await clock.advance(leaseMilliseconds * 2);
  assert.equal(lease.expiresAt, expiresAt);
  assert.deepEqual(first.lost, []);
});

function stoppingRuntime(stopped: ServiceStopResult): ServiceRuntime {
  return {
    start: () => Promise.resolve({ started: "Started" }),
    stop: () => Promise.resolve(stopped),
    health: () => ({ live: true, ready: true }),
    settled: () => Promise.resolve({ live: true, ready: false }),
  };
}

test("a drained stop gives the lease back at once, and a stop whose drain expired keeps it", async () => {
  const clock = manualClock();
  const lease = memoryLease(clock);
  const holder = asServiceLeaseHolder("first");

  await lease.hold(holder, leaseMilliseconds / 1000);
  await serviceLeaseReleased(
    stoppingRuntime({ stopped: "DrainExpired" }),
    lease,
    holder,
  ).stop();
  assert.equal(lease.expiresAt, leaseMilliseconds);

  await serviceLeaseReleased(
    stoppingRuntime({ stopped: "Stopped" }),
    lease,
    holder,
  ).stop();
  assert.equal(lease.expiresAt, clock.monotonicNow());
  assert.equal(await lease.hold(asServiceLeaseHolder("second"), 1), true);
});

test("a lease too short to span its renewals is refused before any pass", () => {
  const clock = manualClock();
  assert.throws(
    () =>
      serviceLeaseQuantum(
        heldPass(),
        memoryLease(clock),
        {
          holder: asServiceLeaseHolder("first"),
          actingMilliseconds: 1,
          statementMillisecondsMax,
        },
        clock,
        () => undefined,
      ),
    /spans its renewals/u,
  );
});

test("a lease whose statements have no cap is refused before any pass", () => {
  const clock = manualClock();
  assert.throws(
    () =>
      serviceLeaseQuantum(
        heldPass(),
        memoryLease(clock),
        {
          holder: asServiceLeaseHolder("first"),
          actingMilliseconds,
          statementMillisecondsMax: 0,
        },
        clock,
        () => undefined,
      ),
    /statementMillisecondsMax/u,
  );
});

test("a statement the holder sent before it stopped has ended before its lease could lapse, whatever the statement cap", async () => {
  for (const cap of [1, statementMillisecondsMax, actingMilliseconds * 10]) {
    const clock = manualClock();
    const lease = memoryLease(clock);
    const holder = asServiceLeaseHolder("first");
    const pass = heldPass();
    const lost: number[] = [];
    const running = serviceLeaseQuantum(
      pass,
      lease,
      { holder, actingMilliseconds, statementMillisecondsMax: cap },
      clock,
      () => {
        lost.push(clock.monotonicNow());
      },
    ).run(signal);
    await settled();
    lease.unanswered = true;
    while (lost.length === 0 && clock.monotonicNow() < actingMilliseconds * 2)
      await clock.advance(1);
    const [lostAt] = lost;
    assert.ok(lostAt !== undefined, "the holder was never stopped");
    assert.ok(
      lostAt + cap < lease.expiresAt,
      `with a cap of ${String(cap)}, a statement sent at ${String(lostAt)} may run past the lease granted unanswered until ${String(lease.expiresAt)}`,
    );
    pass.end();
    void running;
  }
});
