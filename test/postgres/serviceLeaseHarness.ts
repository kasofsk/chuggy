/**
 * Two copies of one service over one database, each pass taken under the real
 * service lease, for the suites that show a unit of work done once however the
 * copies interleave.
 *
 * A KILLED COPY IS ONE THAT NEVER RUNS AGAIN. Its pacing never wakes, so it
 * neither renews nor stops itself, and the step it was held at is never let
 * go; its lease then lapses as the server sees it when a case writes the
 * expiry into the past.
 */

import type pg from "pg";

import { postgresServiceLease } from "../../src/adapters/postgres/serviceLease.ts";
import {
  asServiceLeaseHolder,
  serviceLeaseQuantum,
  type ServiceLeaseService,
} from "../../src/interpreter/serviceLease.ts";
import type { RuntimePacing } from "../../src/interpreter/serviceRuntime.ts";

/** A lease longer than any case runs, so only a case's own write ends one. */
const serviceLeaseHarnessActingMilliseconds = 600_000;

/** A pacing that wakes only when its wait is abandoned. */
const serviceLeaseHarnessStill: RuntimePacing = {
  wait: (_milliseconds, signal) =>
    new Promise((woken) => {
      if (signal.aborted) woken();
      else
        signal.addEventListener(
          "abort",
          () => {
            woken();
          },
          { once: true },
        );
    }),
};

/** One copy: a pass under the lease, how many passes it ran its work in, and every loss it reported. */
export interface ServiceLeaseHarnessCopy {
  readonly pass: () => Promise<void>;
  readonly worked: () => number;
  readonly losses: readonly string[];
}

/** A copy of `service` over `pool`, held as `label`, whose every pass runs `work` once it holds the lease. */
export function serviceLeaseHarnessCopy(
  pool: pg.Pool,
  service: ServiceLeaseService,
  label: string,
  work: () => Promise<void>,
): ServiceLeaseHarnessCopy {
  let worked = 0;
  const losses: string[] = [];
  const quantum = serviceLeaseQuantum(
    {
      run: async () => {
        worked += 1;
        await work();
      },
    },
    postgresServiceLease(pool, service),
    {
      holder: asServiceLeaseHolder(`holder-${label}`),
      actingMilliseconds: serviceLeaseHarnessActingMilliseconds,
      statementMillisecondsMax: 1,
    },
    { monotonicNow: () => 0, pacing: serviceLeaseHarnessStill },
    (why) => losses.push(why),
  );
  return {
    pass: () => quantum.run(new AbortController().signal),
    worked: () => worked,
    losses,
  };
}

/** Puts `service`'s lease in the past as the owner, which is what its killed holder leaves once the lease runs out. */
export async function serviceLeaseHarnessLapsed(
  owner: pg.Pool,
  service: ServiceLeaseService,
): Promise<void> {
  await owner.query(
    "UPDATE service_lease SET expires_at = now() - interval '1 second' WHERE service = $1",
    [service],
  );
}

/** A step the first copy to reach it is held at, never let go, and every later one passes. */
export interface ServiceLeaseHarnessHeld {
  readonly reached: Promise<void>;
  readonly hold: () => Promise<void>;
}

export function serviceLeaseHarnessHeld(): ServiceLeaseHarnessHeld {
  let reach = (): void => undefined;
  let taken = false;
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  return {
    reached,
    hold: () => {
      if (taken) return Promise.resolve();
      taken = true;
      reach();
      return new Promise<void>(() => undefined);
    },
  };
}
