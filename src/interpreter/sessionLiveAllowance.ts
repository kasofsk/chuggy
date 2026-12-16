import { sessionLiveEventsMax } from "../contract/http.ts";
import { sessionLiveKey, type SessionLivePublishPort } from "./sessionPlane.ts";

export interface SessionLiveAllowanceLimits {
  readonly eventsPerSecondMax: number;
  readonly eventsBurstMax: number;
  readonly sessionsTrackedMax: number;
}

export const sessionLiveAllowanceLimitsDefault: SessionLiveAllowanceLimits = {
  eventsPerSecondMax: 120,
  eventsBurstMax: 240,
  sessionsTrackedMax: 4_096,
};

export function checkedSessionLiveAllowanceLimits(
  limits: SessionLiveAllowanceLimits,
): SessionLiveAllowanceLimits {
  for (const [what, value] of Object.entries(limits))
    if (!Number.isSafeInteger(value) || value < 1)
      throw new RangeError(`${what} must be a positive integer`);
  if (limits.eventsBurstMax < sessionLiveEventsMax)
    throw new RangeError("eventsBurstMax must cover the events of one post");
  return limits;
}

export interface SessionLiveAllowanceReport {
  refused(refusedTotal: number): void;
}

interface SessionAllowance {
  readonly eventsLeft: number;
  readonly atMs: number;
}

export function sessionLivePublishAllowed(
  port: SessionLivePublishPort,
  nowMs: () => number,
  report: SessionLiveAllowanceReport,
  limits: SessionLiveAllowanceLimits = sessionLiveAllowanceLimitsDefault,
): SessionLivePublishPort {
  const { eventsPerSecondMax, eventsBurstMax, sessionsTrackedMax } =
    checkedSessionLiveAllowanceLimits(limits);
  const sessions = new Map<string, SessionAllowance>();
  let refusedTotal = 0;
  const left = (key: string, atMs: number): number => {
    const tracked = sessions.get(key);
    if (tracked === undefined) return eventsBurstMax;
    const regained =
      (Math.max(0, atMs - tracked.atMs) * eventsPerSecondMax) / 1_000;
    return Math.min(eventsBurstMax, tracked.eventsLeft + regained);
  };
  return {
    publish: (input) => {
      const key = sessionLiveKey(input.partition, input.session);
      const atMs = nowMs();
      const eventsLeft = left(key, atMs);
      const covered = input.events.length <= eventsLeft;
      sessions.delete(key);
      sessions.set(key, {
        eventsLeft: covered ? eventsLeft - input.events.length : eventsLeft,
        atMs,
      });
      const oldest = sessions.keys().next();
      if (sessions.size > sessionsTrackedMax && oldest.done !== true)
        sessions.delete(oldest.value);
      if (covered) return port.publish(input);
      refusedTotal += 1;
      if ((refusedTotal & (refusedTotal - 1)) === 0)
        report.refused(refusedTotal);
      return Promise.resolve("Unavailable");
    },
  };
}
