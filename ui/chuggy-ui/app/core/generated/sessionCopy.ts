export interface SessionCopy {
  readonly "session-opening": Record<never, never>;
  readonly "session-loading": Record<never, never>;
  readonly "session-unconfigured": Record<never, never>;
  readonly "session-unconfigured-unsaid": Record<never, never>;
  readonly "session-unconfigured-next": Record<never, never>;
  readonly "session-unreachable": Record<never, never>;
  readonly "session-unreachable-unsaid": Record<never, never>;
  readonly "session-unreachable-next": Record<never, never>;
  readonly "session-retry": Record<never, never>;
  readonly "session-sign-in-title": Record<never, never>;
  readonly "session-signed-out": Record<never, never>;
  readonly "session-signed-out-next": Record<never, never>;
  readonly "session-sign-in": Record<never, never>;
  readonly "session-changed-title": Record<never, never>;
  readonly "session-changed-next": Record<never, never>;
  readonly "session-reload": Record<never, never>;
  readonly "session-ended": Record<never, never>;
  readonly "session-unrenewed": Record<never, never>;
  readonly "session-changed": Record<never, never>;
  readonly "session-refused": Record<never, never>;
  readonly "session-load-unusable": {
    readonly source: unknown;
  };
  readonly "session-load-unanswered": {
    readonly source: unknown;
  };
  readonly "session-answered": {
    readonly source: unknown;
    readonly status: unknown;
  };
  readonly "session-request-unanswered": Record<never, never>;
  readonly "session-request-failed": Record<never, never>;
  readonly "session-callback-mismatched": Record<never, never>;
  readonly "session-callback-denied": {
    readonly refusal: unknown;
    readonly description: unknown;
  };
  readonly "session-callback-declined": {
    readonly refusal: unknown;
  };
}
