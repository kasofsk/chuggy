export interface ConversationCopy {
  readonly "conversation-region": Record<never, never>;
  readonly "conversation-loading": Record<never, never>;
  readonly "conversation-bottom": Record<never, never>;
  readonly "conversation-earlier": Record<never, never>;
  readonly "conversation-announced-replying": Record<never, never>;
  readonly "conversation-message": Record<never, never>;
  readonly "conversation-send": Record<never, never>;
  readonly "conversation-stop": Record<never, never>;
  readonly "conversation-closed": Record<never, never>;
  readonly "conversation-dismiss": Record<never, never>;
  readonly "conversation-attach": Record<never, never>;
  readonly "conversation-images": Record<never, never>;
  readonly "conversation-image": {
    readonly ordinal: unknown;
  };
  readonly "conversation-image-remove": {
    readonly ordinal: unknown;
  };
  readonly "conversation-attach-bound": {
    readonly count: unknown;
  };
  readonly "conversation-attach-types": {
    readonly types: unknown;
  };
  readonly "conversation-prompt": Record<never, never>;
  readonly "conversation-prompt-show": Record<never, never>;
  readonly "conversation-prompt-hide": Record<never, never>;
  readonly "conversation-prompt-not-kept": Record<never, never>;
  readonly "conversation-prompt-unreadable": Record<never, never>;
  readonly "conversation-context": Record<never, never>;
  readonly "conversation-sent-from": Record<never, never>;
  readonly "conversation-observation": Record<never, never>;
  readonly "conversation-copy-answer": Record<never, never>;
  readonly "conversation-marker-compaction": Record<never, never>;
  readonly "conversation-marker-elided": {
    readonly bytes: unknown;
  };
  readonly "conversation-marker-elided-batches": {
    readonly count: unknown;
  };
  readonly "conversation-marker-unreadable": Record<never, never>;
  readonly "conversation-marker-truncated": Record<never, never>;
  readonly "conversation-marker-dropped": {
    readonly count: unknown;
  };
  readonly "conversation-marker-unreached": Record<never, never>;
  readonly "conversation-marker-unlisted": Record<never, never>;
  readonly "conversation-marker-no-store": Record<never, never>;
  readonly "conversation-cut-result": {
    readonly count: unknown;
  };
  readonly "conversation-cut-blocks": {
    readonly count: unknown;
  };
  readonly "conversation-cut-steps": {
    readonly count: unknown;
  };
  readonly "conversation-cut-exchanges": {
    readonly count: unknown;
  };
  readonly "conversation-call-unnamed": Record<never, never>;
  readonly "conversation-call-size": {
    readonly chars: unknown;
  };
  readonly "conversation-block-unreadable": Record<never, never>;
  readonly "conversation-work-thought": Record<never, never>;
  readonly "conversation-work-tools": {
    readonly count: unknown;
  };
  readonly "conversation-work-done": Record<never, never>;
  readonly "conversation-work-thinking": Record<never, never>;
  readonly "conversation-work-working": Record<never, never>;
  readonly "conversation-work-thought-tools": {
    readonly count: unknown;
  };
  readonly "conversation-failure-agent-failed": Record<never, never>;
  readonly "conversation-failure-agent-rate-limited": Record<never, never>;
  readonly "conversation-failure-agent-turns-exhausted": Record<never, never>;
  readonly "conversation-failure-agent-budget-exhausted": Record<never, never>;
  readonly "conversation-failure-store-refused": Record<never, never>;
  readonly "conversation-failure-attempt-lost": Record<never, never>;
  readonly "conversation-failure-session-closed": Record<never, never>;
  readonly "conversation-failure-turn-withdrawn": Record<never, never>;
  readonly "conversation-failure-turn-stopped": Record<never, never>;
  readonly "conversation-failure-turn-stopped-queued": Record<never, never>;
}
