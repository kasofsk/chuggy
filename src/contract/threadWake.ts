export const allThreadTicketWakeReasons = [
  "TicketRefused",
  "RefusalLifted",
  "DraftDeleted",
  "TicketEscalated",
  "TicketCompleted",
  "TicketAbandoned",
] as const;
export type ThreadTicketWakeReason =
  (typeof allThreadTicketWakeReasons)[number];

export const allThreadJobWakeReasons = [
  "JobExited",
  "WatchMatched",
  "TimerDue",
  "AttemptEnded",
] as const;
export type ThreadJobWakeReason = (typeof allThreadJobWakeReasons)[number];

export const allThreadWakeReasons = [
  ...allThreadTicketWakeReasons,
  ...allThreadJobWakeReasons,
] as const;
export type ThreadWakeReason = (typeof allThreadWakeReasons)[number];

export const threadTicketWakeSettings = ["On", "Off"] as const;
export type ThreadTicketWakeSetting = (typeof threadTicketWakeSettings)[number];

export interface ThreadTicketWakes {
  readonly thread?: ThreadTicketWakeSetting;
  readonly host?: ThreadTicketWakeSetting;
}

export function threadTicketWakesEffective(
  wakes: ThreadTicketWakes,
): ThreadTicketWakeSetting {
  return wakes.thread ?? wakes.host ?? "Off";
}
