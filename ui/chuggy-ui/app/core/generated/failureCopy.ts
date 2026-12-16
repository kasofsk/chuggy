export interface FailureCopy {
  readonly "failure-signed-out": Record<never, never>;
  readonly "failure-not-found": Record<never, never>;
  readonly "failure-refused": Record<never, never>;
  readonly "failure-busy": Record<never, never>;
  readonly "failure-server-error": Record<never, never>;
  readonly "failure-no-connection": Record<never, never>;
  readonly "failure-unreadable": Record<never, never>;
  readonly "failure-not-read": Record<never, never>;
  readonly "failure-read-failed": Record<never, never>;
  readonly "failure-joined": {
    readonly lead: unknown;
    readonly rest: unknown;
  };
}
