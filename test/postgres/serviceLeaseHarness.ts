import type pg from "pg";

import { postgresServiceLease } from "../../src/adapters/postgres/serviceLease.ts";
import {
  asServiceLeaseHolder,
  serviceLeaseQuantum,
  type ServiceLeaseService,
} from "../../src/interpreter/serviceLease.ts";
import type { RuntimePacing } from "../../src/interpreter/serviceRuntime.ts";

const serviceLeaseHarnessActingMilliseconds = 600_000;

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

export interface ServiceLeaseHarnessCopy {
  readonly pass: () => Promise<void>;
  readonly worked: () => number;
  readonly losses: readonly string[];
}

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

export async function serviceLeaseHarnessLapsed(
  owner: pg.Pool,
  service: ServiceLeaseService,
): Promise<void> {
  await owner.query(
    "UPDATE service_lease SET expires_at = now() - interval '1 second' WHERE service = $1",
    [service],
  );
}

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
