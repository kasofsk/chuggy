export interface ChatCopy {
  readonly "chat-region": Record<never, never>;
  readonly "chat-conversation": Record<never, never>;
  readonly "chat-start": Record<never, never>;
  readonly "chat-new": Record<never, never>;
  readonly "chat-fill": Record<never, never>;
  readonly "chat-restore": Record<never, never>;
  readonly "chat-collapse": Record<never, never>;
  readonly "chat-back": Record<never, never>;
  readonly "chat-more": Record<never, never>;
  readonly "chat-expand": Record<never, never>;
  readonly "chat-strip": Record<never, never>;
  readonly "chat-heading": Record<never, never>;
  readonly "chat-untitled": Record<never, never>;
  readonly "chat-title": Record<never, never>;
  readonly "chat-standing-open": Record<never, never>;
  readonly "chat-standing-closed": Record<never, never>;
  readonly "chat-standing-orphaned": Record<never, never>;
  readonly "chat-kept-running": Record<never, never>;
  readonly "chat-kept-running-detail": Record<never, never>;
  readonly "chat-host-capabilities": Record<never, never>;
  readonly "chat-capability-repository-read": Record<never, never>;
  readonly "chat-capability-repository-write": Record<never, never>;
  readonly "chat-capability-run-commands": Record<never, never>;
  readonly "chat-capability-project-read": Record<never, never>;
  readonly "chat-capability-draft-author": Record<never, never>;
  readonly "chat-capability-draft-originate": Record<never, never>;
  readonly "chat-capability-ticket-dispatch": Record<never, never>;
  readonly "chat-capability-member-read": Record<never, never>;
  readonly "chat-capability-thread-offer": Record<never, never>;
  readonly "chat-capabilities-none": Record<never, never>;
  readonly "chat-history": Record<never, never>;
  readonly "chat-history-loading": Record<never, never>;
  readonly "chat-history-none": Record<never, never>;
  readonly "chat-history-mine": Record<never, never>;
  readonly "chat-history-others": Record<never, never>;
  readonly "chat-history-projects": Record<never, never>;
  readonly "chat-history-row": {
    readonly title: unknown;
    readonly standing: unknown;
    readonly ago: unknown;
  };
  readonly "chat-history-row-undated": {
    readonly title: unknown;
    readonly standing: unknown;
  };
  readonly "chat-history-elsewhere": {
    readonly project: unknown;
    readonly title: unknown;
  };
  readonly "chat-history-elsewhere-row": {
    readonly project: unknown;
    readonly title: unknown;
    readonly standing: unknown;
  };
  readonly "chat-open": Record<never, never>;
  readonly "chat-copy-link": Record<never, never>;
  readonly "chat-copied": Record<never, never>;
  readonly "chat-rename": Record<never, never>;
  readonly "chat-close": Record<never, never>;
  readonly "chat-close-question": Record<never, never>;
  readonly "chat-close-confirm": Record<never, never>;
  readonly "chat-close-not-mine": Record<never, never>;
  readonly "chat-close-kept": Record<never, never>;
  readonly "chat-close-final": Record<never, never>;
  readonly "chat-page-project": {
    readonly project: unknown;
  };
  readonly "chat-page-host": Record<never, never>;
  readonly "chat-page-standing": {
    readonly standing: unknown;
  };
  readonly "chat-page-not-mine": Record<never, never>;
  readonly "chat-page-back": {
    readonly project: unknown;
  };
  readonly "chat-withheld": Record<never, never>;
  readonly "chat-turn-message": Record<never, never>;
  readonly "chat-turn-wake": Record<never, never>;
  readonly "chat-turn-offer-reply": Record<never, never>;
  readonly "chat-wake": {
    readonly reason: unknown;
    readonly resource: unknown;
  };
  readonly "chat-wake-refused": Record<never, never>;
  readonly "chat-wake-refusal-lifted": Record<never, never>;
  readonly "chat-wake-draft-deleted": Record<never, never>;
  readonly "chat-wake-escalated": Record<never, never>;
  readonly "chat-wake-done": Record<never, never>;
  readonly "chat-wake-revoked": Record<never, never>;
  readonly "chat-wake-job-exited": Record<never, never>;
  readonly "chat-wake-watch-matched": Record<never, never>;
  readonly "chat-wake-timer-due": Record<never, never>;
  readonly "chat-wake-attempt-ended": Record<never, never>;
  readonly "chat-limit": Record<never, never>;
  readonly "chat-start-refused-limit": Record<never, never>;
  readonly "chat-cause-signed-out": Record<never, never>;
  readonly "chat-cause-unreachable": Record<never, never>;
  readonly "chat-refused-send": Record<never, never>;
  readonly "chat-refused-send-cause": {
    readonly cause: unknown;
  };
  readonly "chat-refused-stop": Record<never, never>;
  readonly "chat-refused-stop-cause": {
    readonly cause: unknown;
  };
  readonly "chat-refusal-elsewhere": Record<never, never>;
  readonly "chat-refusal-closed": Record<never, never>;
  readonly "chat-refusal-backlogged": Record<never, never>;
  readonly "chat-refusal-oversize": Record<never, never>;
  readonly "chat-refusal-image-missing": Record<never, never>;
  readonly "chat-images-unavailable": Record<never, never>;
  readonly "chat-images-unhomed": Record<never, never>;
  readonly "chat-image-too-large": Record<never, never>;
  readonly "chat-image-type-refused": Record<never, never>;
  readonly "chat-image-not-uploaded": Record<never, never>;
  readonly "chat-image-sent": Record<never, never>;
  readonly "chat-unhosted": Record<never, never>;
  readonly "chat-unhosted-granted": Record<never, never>;
  readonly "chat-command-status": Record<never, never>;
  readonly "chat-command-usage": Record<never, never>;
  readonly "chat-command-clear": Record<never, never>;
  readonly "chat-status-chat": Record<never, never>;
  readonly "chat-status-unopened": Record<never, never>;
  readonly "chat-status-runs-on": Record<never, never>;
  readonly "chat-status-set-by": Record<never, never>;
  readonly "chat-status-runner": Record<never, never>;
  readonly "chat-status-model": Record<never, never>;
  readonly "chat-status-model-none": Record<never, never>;
  readonly "chat-status-loading": Record<never, never>;
  readonly "chat-status-absent": Record<never, never>;
  readonly "chat-usage-turns": {
    readonly count: unknown;
  };
  readonly "chat-usage-turns-newest": {
    readonly count: unknown;
  };
  readonly "chat-clear-answering": Record<never, never>;
  readonly "chat-clear-unopened": Record<never, never>;
  readonly "chat-clear-busy": Record<never, never>;
  readonly "chat-offer": Record<never, never>;
  readonly "chat-offer-release": {
    readonly ticket: unknown;
    readonly version: unknown;
  };
  readonly "chat-offer-revoke": {
    readonly ticket: unknown;
    readonly revision: unknown;
  };
  readonly "chat-offer-declined": Record<never, never>;
  readonly "chat-offer-released": Record<never, never>;
  readonly "chat-offer-revoked": Record<never, never>;
  readonly "chat-offer-not-released": {
    readonly refusal: unknown;
  };
  readonly "chat-offer-not-revoked": {
    readonly refusal: unknown;
  };
  readonly "chat-offer-refused": Record<never, never>;
  readonly "chat-offer-unseen-released": Record<never, never>;
  readonly "chat-offer-unseen-revoked": Record<never, never>;
  readonly "chat-offer-superseded": Record<never, never>;
  readonly "chat-offer-unread": Record<never, never>;
  readonly "chat-offer-draft-released": {
    readonly ticket: unknown;
  };
  readonly "chat-offer-draft-deleted": {
    readonly ticket: unknown;
  };
  readonly "chat-offer-ticket-phase": {
    readonly ticket: unknown;
    readonly phase: unknown;
  };
  readonly "chat-offer-waiting": Record<never, never>;
  readonly "chat-offer-unsent": {
    readonly settled: unknown;
  };
  readonly "chat-offer-resend": Record<never, never>;
  readonly "chat-offer-confirm": Record<never, never>;
  readonly "chat-offer-decline": Record<never, never>;
  readonly "chat-offer-work": Record<never, never>;
  readonly "chat-offer-plan": Record<never, never>;
  readonly "chat-offer-program": Record<never, never>;
  readonly "chat-offer-plan-partial": Record<never, never>;
  readonly "chat-offer-plan-whole": Record<never, never>;
  readonly "chat-offer-configuration": Record<never, never>;
  readonly "chat-offer-depends-on": Record<never, never>;
  readonly "chat-offer-repository": Record<never, never>;
  readonly "chat-offer-branch": Record<never, never>;
  readonly "chat-offer-checks": Record<never, never>;
  readonly "chat-claude-code-about": Record<never, never>;
  readonly "chat-claude-code-copy": Record<never, never>;
}
