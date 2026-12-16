export interface SentencesCopy {
  readonly "sentences-escalation-work-failure": Record<never, never>;
  readonly "sentences-escalation-evaluation-failure": Record<never, never>;
  readonly "sentences-escalation-work-unavailable": Record<never, never>;
  readonly "sentences-escalation-evaluation-blocked": Record<never, never>;
  readonly "sentences-escalation-finalization-unavailable": Record<
    never,
    never
  >;
  readonly "sentences-native-escalation": Record<never, never>;
  readonly "sentences-native-evaluation-approval": Record<never, never>;
  readonly "sentences-native-evaluation-approval-awaited": Record<never, never>;
  readonly "sentences-state-pending": Record<never, never>;
  readonly "sentences-state-succeeded": Record<never, never>;
  readonly "sentences-state-refused": Record<never, never>;
  readonly "sentences-state-answered": Record<never, never>;
  readonly "sentences-state-cancelled": Record<never, never>;
  readonly "sentences-tickets-none": Record<never, never>;
  readonly "sentences-tickets-one": {
    readonly last: unknown;
  };
  readonly "sentences-tickets-many": {
    readonly named: unknown;
    readonly last: unknown;
  };
  readonly "sentences-task-work": {
    readonly cycle: unknown;
  };
  readonly "sentences-task-evaluation": {
    readonly cycle: unknown;
    readonly stage: unknown;
  };
  readonly "sentences-refusal-ticket-exists": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-dependencies-not-found": {
    readonly ticket: unknown;
    readonly dependencies: unknown;
  };
  readonly "sentences-refusal-dependencies-revoked": {
    readonly ticket: unknown;
    readonly dependencies: unknown;
  };
  readonly "sentences-refusal-dependency-cycle": {
    readonly ticket: unknown;
    readonly dependencies: unknown;
  };
  readonly "sentences-refusal-self-dependency": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-ticket-not-found": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-ticket-not-pending": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-ticket-mismatch": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-revision-stale": {
    readonly ticket: unknown;
    readonly expected: unknown;
    readonly current: unknown;
  };
  readonly "sentences-refusal-dependencies-incomplete": {
    readonly ticket: unknown;
    readonly dependencies: unknown;
  };
  readonly "sentences-refusal-not-revocable": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-not-resumable": {
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-task-not-current": {
    readonly task: unknown;
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-evaluation-not-current": {
    readonly cycle: unknown;
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-finalization-not-current": {
    readonly cycle: unknown;
    readonly ticket: unknown;
  };
  readonly "sentences-refusal-authoring-changed": Record<never, never>;
  readonly "sentences-refusal-configuration-invalid": Record<never, never>;
  readonly "sentences-refusal-ticket-changed": Record<never, never>;
  readonly "sentences-refusal-selection-changed": Record<never, never>;
  readonly "sentences-refusal-source-unreadable": Record<never, never>;
  readonly "sentences-refusal-source-denied": Record<never, never>;
  readonly "sentences-refusal-brief-no-repository": Record<never, never>;
  readonly "sentences-refusal-brief-checks-uncommanded": Record<never, never>;
  readonly "sentences-refusal-configuration-elsewhere": Record<never, never>;
  readonly "sentences-refusal-selection-unknown": Record<never, never>;
  readonly "sentences-refusal-selection-unsupported": Record<never, never>;
  readonly "sentences-refusal-program-exceeds-plan": Record<never, never>;
  readonly "sentences-refusal-program-skips-checks": Record<never, never>;
  readonly "sentences-refusal-program-stage-misplaced": Record<never, never>;
  readonly "sentences-refusal-overrides-unsupported": Record<never, never>;
  readonly "sentences-refusal-overrides-unknown": Record<never, never>;
  readonly "sentences-refusal-capacity-reached": Record<never, never>;
  readonly "sentences-refusal-finalization-request-closed": Record<
    never,
    never
  >;
  readonly "sentences-refusal-overrides-move-definition": Record<never, never>;
  readonly "sentences-refusal-approval-as-work": Record<never, never>;
  readonly "sentences-refusal-overrides-change-approval": Record<never, never>;
  readonly "sentences-refusal-overrides-reach-connector": Record<never, never>;
  readonly "sentences-refusal-brief-checks-reach-connector": Record<
    never,
    never
  >;
  readonly "sentences-refusal-approval-not-runnable": Record<never, never>;
  readonly "sentences-refusal-approval-not-answerable": Record<never, never>;
  readonly "sentences-following-held": {
    readonly refusal: unknown;
  };
  readonly "sentences-following-trimmed": Record<never, never>;
  readonly "sentences-mutation-key-used": Record<never, never>;
  readonly "sentences-mutation-invalid": Record<never, never>;
  readonly "sentences-mutation-not-admitted": Record<never, never>;
  readonly "sentences-mutation-decided": Record<never, never>;
  readonly "sentences-mutation-skips-evaluations": Record<never, never>;
  readonly "sentences-mutation-approver-not-a-person": Record<never, never>;
  readonly "sentences-mutation-not-an-approver": Record<never, never>;
  readonly "sentences-mutation-shown-document-unavailable": Record<
    never,
    never
  >;
  readonly "sentences-mutation-changes-unclassified": Record<never, never>;
  readonly "sentences-mutation-feedback-not-asked": Record<never, never>;
  readonly "sentences-mutation-feedback-missing": Record<never, never>;
  readonly "sentences-draft-changed": Record<never, never>;
  readonly "sentences-draft-not-editable": Record<never, never>;
  readonly "sentences-draft-deletion-changed": Record<never, never>;
  readonly "sentences-draft-deletion-not-editable": Record<never, never>;
  readonly "sentences-deferral-dispatch-backlog": Record<never, never>;
  readonly "sentences-deferral-mailbox-full": Record<never, never>;
  readonly "sentences-deferral-mailbox-unavailable": Record<never, never>;
  readonly "sentences-deferral-approval-rule-unavailable": Record<never, never>;
  readonly "sentences-deferral-unknown": {
    readonly code: unknown;
  };
  readonly "sentences-failure-signed-out": Record<never, never>;
  readonly "sentences-failure-absent": Record<never, never>;
  readonly "sentences-failure-retryable": {
    readonly deferral: unknown;
  };
  readonly "sentences-failure-words": {
    readonly word: unknown;
  };
  readonly "sentences-failure-refused": {
    readonly code: unknown;
  };
}
