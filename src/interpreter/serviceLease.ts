/**
 * The lease that lets a service run as several copies of which one acts: each
 * pass is run only by the copy holding the service's lease, and a standby's
 * pass is empty until the lease is free.
 *
 * THE LEASE IS A DURABLE ROW WITH AN EXPIRY IN DATABASE TIME, as a project's
 * is and for the reason `../adapters/postgres/pool.ts` gives: a
 * connection-scoped lock is released by whatever ends the socket, which is not
 * the same moment the holder stops acting.
 *
 * A HOLDER STOPS BEFORE ITS LEASE ENDS, OR IT IS STOPPED. Taking the lease is
 * what keeps a standby out, and the holder keeps it for as long as a pass is
 * running by renewing it on `pacing`. Every renewal is timed from the moment
 * it was asked for, which is no later than the database's own `now()` at the
 * grant, so the instant this process must have stopped by is that moment
 * plus `actingMilliseconds`. A renewal that answers the lease is another's,
 * or a deadline reached with none answering, is `lost`: a pass in flight
 * cannot be recalled from inside this process, so a root's `lost` ends the
 * process, as a Kubernetes controller does on losing its election.
 *
 * WHAT THE HOLDER SENT OUTLIVES IT, so the expiry a standby waits out lies
 * past that instant by more than any statement can run. The server does not
 * cancel a statement, or a `COMMIT`, whose client has gone, but it does
 * cancel one past `statementMillisecondsMax`; so each renewal asks for
 * `actingMilliseconds`, then a renewal interval, which covers a watchdog
 * that fires late and a statement still on its way, then
 * `statementMillisecondsMax`. A statement sent before the holder stopped has
 * committed or been cancelled before a standby can act.
 *
 * BETWEEN PASSES NOTHING IS ACTING, so the lease is left to lapse rather than
 * renewed, and the next pass asks for it again. A stop that drained gives the
 * lease back, so a copy stopped for a rollout hands over at once; one whose
 * drain expired leaves a pass in flight and the lease with it.
 *
 * THE RENEWAL LOOP IS BOUNDED BY THE PASS IT ACCOMPANIES, which is bounded by
 * its own service, and ends at the first of that pass's end and a loss.
 */

import { textCodePointsCount } from "../contract/http.ts";
import type {
  RuntimePacing,
  ServiceQuantum,
  ServiceRuntime,
} from "./serviceRuntime.ts";

declare const serviceLeaseHolderBrand: unique symbol;

/** One process's identity as a holder, drawn per process so two copies of one configuration are two holders. */
export type ServiceLeaseHolder = string & {
  readonly [serviceLeaseHolderBrand]: true;
};

/** The services whose copies take turns rather than share work. */
export type ServiceLeaseService = "Scheduler" | "Finalizer";

/** The longest holder identity the row keeps. */
export const serviceLeaseHolderCharsMax = 128;

export function asServiceLeaseHolder(value: string): ServiceLeaseHolder {
  const chars = textCodePointsCount(value);
  if (chars < 1 || chars > serviceLeaseHolderCharsMax)
    throw new RangeError(
      `service lease holder: an identity is between one and ${String(serviceLeaseHolderCharsMax)} characters`,
    );
  return value as ServiceLeaseHolder;
}

export interface ServiceLeasePort {
  /**
   * Takes the lease for `holder` where it is free or lapsed, or extends it
   * where `holder` already holds it, for `leaseSecs` of database time, and
   * answers whether `holder` holds it now.
   */
  hold(holder: ServiceLeaseHolder, leaseSecs: number): Promise<boolean>;
  /** Ends `holder`'s lease now, leaving a lease another holder took as it is. */
  release(holder: ServiceLeaseHolder): Promise<void>;
}

export interface ServiceLeaseSettings {
  readonly holder: ServiceLeaseHolder;
  /** How long a renewal lets its holder act, from the moment it was asked for. */
  readonly actingMilliseconds: number;
  /** The longest the server lets any one statement of this copy run before cancelling it. */
  readonly statementMillisecondsMax: number;
}

/** What the lease reads time from: a monotonic clock in milliseconds, and the pacing it waits on. */
export interface ServiceLeaseClock {
  readonly monotonicNow: () => number;
  readonly pacing: RuntimePacing;
}

/** How long a renewal lets a copy act when its deployment names nothing else. */
export const serviceLeaseActingMillisecondsDefault = 12_000;

/** How many renewals one renewal's acting time spans, so a renewal or two may fail before the holder must stop. */
const serviceLeaseRenewalsPerActing = 4;

function serviceLeaseChecked(
  settings: ServiceLeaseSettings,
): ServiceLeaseSettings {
  if (
    !Number.isSafeInteger(settings.actingMilliseconds) ||
    settings.actingMilliseconds < serviceLeaseRenewalsPerActing
  )
    throw new RangeError(
      "service lease: actingMilliseconds must be an integer that spans its renewals",
    );
  if (
    !Number.isSafeInteger(settings.statementMillisecondsMax) ||
    settings.statementMillisecondsMax < 1
  )
    throw new RangeError(
      "service lease: statementMillisecondsMax must be a positive integer",
    );
  return settings;
}

/** The interval between renewals, which is also the slack between the holder's stop and its statements' cap. */
function serviceLeaseRenewalMilliseconds(
  settings: ServiceLeaseSettings,
): number {
  return Math.floor(
    settings.actingMilliseconds / serviceLeaseRenewalsPerActing,
  );
}

/** How long each ask holds the lease for, in database time: past the holder's stop by the renewal slack and the statement cap. */
export function serviceLeaseMilliseconds(
  settings: ServiceLeaseSettings,
): number {
  return (
    settings.actingMilliseconds +
    serviceLeaseRenewalMilliseconds(settings) +
    settings.statementMillisecondsMax
  );
}

/** The instant a holder whose last renewal was asked for at `askedAt` must have stopped by. */
function serviceLeaseStopBy(
  settings: ServiceLeaseSettings,
  askedAt: number,
): number {
  return askedAt + settings.actingMilliseconds;
}

interface ServiceLeaseWatchdog {
  /** Moves the instant the holder must have stopped by, replacing the one armed before. */
  arm(stopBy: number): void;
  /** Reports the loss now. */
  lose(why: string): void;
  disarm(): void;
  readonly lost: () => boolean;
}

/** Calls `lost` once, at the armed instant or at `lose`, whichever comes first. */
function serviceLeaseWatchdog(
  clock: ServiceLeaseClock,
  lost: (why: string) => void,
): ServiceLeaseWatchdog {
  let armed: AbortController | undefined;
  let fired = false;
  const fire = (why: string): void => {
    armed?.abort();
    if (fired) return;
    fired = true;
    lost(why);
  };
  return {
    arm: (stopBy) => {
      armed?.abort();
      const control = new AbortController();
      armed = control;
      const expired = (): void => {
        if (!control.signal.aborted)
          fire("no renewal was confirmed before the lease could lapse");
      };
      void clock.pacing
        .wait(Math.max(0, stopBy - clock.monotonicNow()), control.signal)
        .then(expired, expired);
    },
    lose: fire,
    disarm: () => {
      armed?.abort();
    },
    lost: () => fired,
  };
}

/**
 * Renews the lease every renewal interval until `ended`, rearming the
 * watchdog from each renewal confirmed. A renewal that raised is not a loss:
 * the watchdog decides whether the ones that follow came in time.
 */
async function serviceLeaseRenewing(
  lease: ServiceLeasePort,
  settings: ServiceLeaseSettings,
  clock: ServiceLeaseClock,
  watchdog: ServiceLeaseWatchdog,
  ended: AbortSignal,
): Promise<void> {
  const renewalMilliseconds = serviceLeaseRenewalMilliseconds(settings);
  const leaseSecs = serviceLeaseMilliseconds(settings) / 1000;
  while (!ended.aborted && !watchdog.lost()) {
    await clock.pacing.wait(renewalMilliseconds, ended);
    if (ended.aborted || watchdog.lost()) return;
    const askedAt = clock.monotonicNow();
    const held = await lease
      .hold(settings.holder, leaseSecs)
      .catch(() => undefined);
    if (held === false) {
      watchdog.lose("another copy holds the lease");
      return;
    }
    if (held === true) watchdog.arm(serviceLeaseStopBy(settings, askedAt));
  }
}

/**
 * Runs `quantum` only while this copy holds the lease, renewing it for as long
 * as the pass runs and calling `lost` once, before the lease could lapse to
 * another copy, if it cannot. A pass that finds the lease held elsewhere runs
 * nothing.
 */
export function serviceLeaseQuantum(
  quantum: ServiceQuantum,
  lease: ServiceLeasePort,
  settings: ServiceLeaseSettings,
  clock: ServiceLeaseClock,
  lost: (why: string) => void,
): ServiceQuantum {
  const checked = serviceLeaseChecked(settings);
  return {
    run: async (signal) => {
      const askedAt = clock.monotonicNow();
      const held = await lease.hold(
        checked.holder,
        serviceLeaseMilliseconds(checked) / 1000,
      );
      if (!held) return;
      const watchdog = serviceLeaseWatchdog(clock, lost);
      watchdog.arm(serviceLeaseStopBy(checked, askedAt));
      const ended = new AbortController();
      const renewing = serviceLeaseRenewing(
        lease,
        checked,
        clock,
        watchdog,
        ended.signal,
      );
      try {
        await quantum.run(signal);
      } finally {
        ended.abort();
        watchdog.disarm();
        await renewing;
      }
    },
  };
}

/**
 * Gives the lease back once `runtime` has stopped with nothing in flight. A
 * release that fails leaves the lease to lapse, which is what it would have
 * done unreleased.
 */
export function serviceLeaseReleased(
  runtime: ServiceRuntime,
  lease: ServiceLeasePort,
  holder: ServiceLeaseHolder,
): ServiceRuntime {
  return {
    start: () => runtime.start(),
    health: () => runtime.health(),
    settled: () => runtime.settled(),
    stop: async () => {
      const stopped = await runtime.stop();
      if (stopped.stopped === "Stopped")
        await lease.release(holder).catch(() => undefined);
      return stopped;
    },
  };
}
