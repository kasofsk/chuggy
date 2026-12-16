export interface UsageCopy {
  readonly "usage-title": Record<never, never>;
  readonly "usage-about": Record<never, never>;
  readonly "usage-agent-about": Record<never, never>;
  readonly "usage-paused": Record<never, never>;
  readonly "usage-pressed": Record<never, never>;
  readonly "usage-window-five-hour": Record<never, never>;
  readonly "usage-window-seven-day": Record<never, never>;
  readonly "usage-provider-limit": Record<never, never>;
  readonly "usage-reason-off": Record<never, never>;
  readonly "usage-until": Record<never, never>;
  readonly "usage-held-by": {
    readonly credentials: unknown;
  };
  readonly "usage-try-again": Record<never, never>;
  readonly "usage-try-again-named": {
    readonly agent: unknown;
  };
  readonly "usage-press-unheld": Record<never, never>;
  readonly "usage-no-reading": Record<never, never>;
  readonly "usage-stale": Record<never, never>;
  readonly "usage-stale-line": Record<never, never>;
  readonly "usage-pauses-at": Record<never, never>;
  readonly "usage-window-pauses-at": {
    readonly window: unknown;
  };
  readonly "usage-percent-fault": {
    readonly min: unknown;
    readonly max: unknown;
  };
  readonly "usage-threads": Record<never, never>;
  readonly "usage-threads-pause": Record<never, never>;
  readonly "usage-threads-pause-with": Record<never, never>;
  readonly "usage-threads-keep-running": Record<never, never>;
  readonly "usage-saved": {
    readonly agent: unknown;
  };
  readonly "usage-credentials": Record<never, never>;
  readonly "usage-retire": Record<never, never>;
  readonly "usage-retire-named": {
    readonly credential: unknown;
  };
  readonly "usage-retire-question": {
    readonly credential: unknown;
  };
  readonly "usage-retirement": {
    readonly credential: unknown;
  };
  readonly "usage-retire-in-use": Record<never, never>;
  readonly "usage-turn-off": Record<never, never>;
  readonly "usage-turn-off-named": {
    readonly credential: unknown;
  };
  readonly "usage-turn-off-question": {
    readonly credential: unknown;
  };
  readonly "usage-turned-off": Record<never, never>;
  readonly "usage-turn-off-full": Record<never, never>;
  readonly "usage-turn-on": Record<never, never>;
  readonly "usage-turn-on-named": {
    readonly credential: unknown;
  };
}
