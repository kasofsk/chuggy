import { textCodePointsCount } from "../contract/http.ts";
import type {
  RuntimePacing,
  ServiceQuantum,
  ServiceRuntime,
} from "./serviceRuntime.ts";

declare const serviceLeaseHolderBrand: unique symbol;

export type ServiceLeaseHolder = string & {
  readonly [serviceLeaseHolderBrand]: true;
};

export type ServiceLeaseService = "Scheduler" | "Finalizer";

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
  hold(holder: ServiceLeaseHolder, leaseSecs: number): Promise<boolean>;
  release(holder: ServiceLeaseHolder): Promise<void>;
}

export interface ServiceLeaseSettings {
  readonly holder: ServiceLeaseHolder;
  readonly actingMilliseconds: number;
  readonly statementMillisecondsMax: number;
}

export interface ServiceLeaseClock {
  readonly monotonicNow: () => number;
  readonly pacing: RuntimePacing;
}

export const serviceLeaseActingMillisecondsDefault = 12_000;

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

function serviceLeaseRenewalMilliseconds(
  settings: ServiceLeaseSettings,
): number {
  return Math.floor(
    settings.actingMilliseconds / serviceLeaseRenewalsPerActing,
  );
}

export function serviceLeaseMilliseconds(
  settings: ServiceLeaseSettings,
): number {
  return (
    settings.actingMilliseconds +
    serviceLeaseRenewalMilliseconds(settings) +
    settings.statementMillisecondsMax
  );
}

function serviceLeaseStopBy(
  settings: ServiceLeaseSettings,
  askedAt: number,
): number {
  return askedAt + settings.actingMilliseconds;
}

interface ServiceLeaseWatchdog {
  arm(stopBy: number): void;
  lose(why: string): void;
  disarm(): void;
  readonly lost: () => boolean;
}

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
