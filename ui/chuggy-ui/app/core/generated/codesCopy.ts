export interface CodesCopy {
  readonly "codes-escalation-work-failure": Record<never, never>;
  readonly "codes-escalation-evaluation-failure": Record<never, never>;
  readonly "codes-escalation-work-unavailable": Record<never, never>;
  readonly "codes-escalation-evaluation-blocked": Record<never, never>;
  readonly "codes-escalation-finalization-unavailable": Record<never, never>;
  readonly "codes-escalation-lost": Record<never, never>;
  readonly "codes-agent-claude": Record<never, never>;
  readonly "codes-agent-codex": Record<never, never>;
  readonly "codes-blocked-policy-denied": Record<never, never>;
  readonly "codes-blocked-configuration-incompatible": Record<never, never>;
  readonly "codes-blocked-profile-unavailable": Record<never, never>;
  readonly "codes-blocked-runtime-unsupported": Record<never, never>;
  readonly "codes-blocked-capability-unavailable": Record<never, never>;
  readonly "codes-blocked-memory-unavailable": Record<never, never>;
  readonly "codes-blocked-tree-unexpected": Record<never, never>;
  readonly "codes-git-remote-unreachable": Record<never, never>;
  readonly "codes-git-remote-denied": Record<never, never>;
  readonly "codes-git-ref-unreadable": Record<never, never>;
  readonly "codes-git-object-missing": Record<never, never>;
  readonly "codes-git-integration-failed": Record<never, never>;
  readonly "codes-git-promotion-timed-out": Record<never, never>;
  readonly "codes-git-remote-declined": Record<never, never>;
  readonly "codes-git-workflows-refused": Record<never, never>;
  readonly "codes-hold-repository-unbound": Record<never, never>;
  readonly "codes-hold-target-unreadable": Record<never, never>;
  readonly "codes-hold-base-unreadable": Record<never, never>;
  readonly "codes-hold-base-is-head": Record<never, never>;
  readonly "codes-hold-denied": Record<never, never>;
  readonly "codes-hold-reconciliation-unreadable": Record<never, never>;
  readonly "codes-hold-evidence-unstorable": Record<never, never>;
  readonly "codes-hold-absent": Record<never, never>;
  readonly "codes-hold-unaddressed": Record<never, never>;
  readonly "codes-hold-unavailable": Record<never, never>;
  readonly "codes-hold-preparation-restarts-exhausted": Record<never, never>;
  readonly "codes-hold-creations-exhausted": Record<never, never>;
  readonly "codes-hold-merges-exhausted": Record<never, never>;
  readonly "codes-hold-push-declined": Record<never, never>;
  readonly "codes-hold-workflows-refused": Record<never, never>;
  readonly "codes-hold-queue-checks-failed": Record<never, never>;
  readonly "codes-hold-queue-timed-out": Record<never, never>;
  readonly "codes-hold-dequeued": Record<never, never>;
  readonly "codes-hold-rechecks-exhausted": Record<never, never>;
  readonly "codes-hold-target-paths-refused": Record<never, never>;
  readonly "codes-finalization-running": Record<never, never>;
  readonly "codes-finalization-held": Record<never, never>;
  readonly "codes-finalization-waiting": Record<never, never>;
  readonly "codes-finalization-failed": Record<never, never>;
  readonly "codes-finalization-escalated": Record<never, never>;
  readonly "codes-finalization-finalized": Record<never, never>;
  readonly "codes-finalization-proposed": Record<never, never>;
  readonly "codes-finalization-invalidated": Record<never, never>;
  readonly "codes-finalization-failure-conflict": Record<never, never>;
  readonly "codes-finalization-failure-preparation": Record<never, never>;
  readonly "codes-finalization-failure-queue-checks": Record<never, never>;
  readonly "codes-finalization-failure-recheck": Record<never, never>;
  readonly "codes-finalization-failure-restack": Record<never, never>;
  readonly "codes-recheck-target-moved": Record<never, never>;
  readonly "codes-recheck-stack-tree-differs": Record<never, never>;
  readonly "codes-recheck-merged-tree-differs": Record<never, never>;
  readonly "codes-unstacked-unchosen": Record<never, never>;
  readonly "codes-unstacked-conflicted": Record<never, never>;
  readonly "codes-unstacked-unpublished": Record<never, never>;
  readonly "codes-creation-created": Record<never, never>;
  readonly "codes-creation-exists": Record<never, never>;
  readonly "codes-creation-contradictory": Record<never, never>;
  readonly "codes-creation-unstorable": Record<never, never>;
  readonly "codes-creation-adopted": Record<never, never>;
  readonly "codes-merge-merged": Record<never, never>;
  readonly "codes-merge-head-moved": Record<never, never>;
  readonly "codes-merge-not-mergeable": Record<never, never>;
  readonly "codes-merge-reason-conflict": Record<never, never>;
  readonly "codes-status-open": Record<never, never>;
  readonly "codes-status-closed": Record<never, never>;
  readonly "codes-status-merged": Record<never, never>;
  readonly "codes-status-superseded": Record<never, never>;
  readonly "codes-merge-wait-blocked": Record<never, never>;
  readonly "codes-merge-wait-head-moved": Record<never, never>;
  readonly "codes-merge-wait-queued": Record<never, never>;
  readonly "codes-mergeability-mergeable": Record<never, never>;
  readonly "codes-mergeability-conflicting": Record<never, never>;
  readonly "codes-mergeability-blocked": Record<never, never>;
  readonly "codes-mergeability-behind": Record<never, never>;
  readonly "codes-mergeability-unknown": Record<never, never>;
  readonly "codes-runner-lost-pool": {
    readonly pool: unknown;
  };
  readonly "codes-runner-lost-owner": {
    readonly owner: unknown;
  };
  readonly "codes-runner-losses": {
    readonly losses: unknown;
    readonly resumed: unknown;
  };
  readonly "codes-usage-resumes": Record<never, never>;
  readonly "codes-usage-resumes-at": {
    readonly until: unknown;
  };
  readonly "codes-usage-off": Record<never, never>;
  readonly "codes-step-clone-failed": Record<never, never>;
  readonly "codes-step-setup-failed": Record<never, never>;
  readonly "codes-step-commit-failed": Record<never, never>;
  readonly "codes-step-push-failed": Record<never, never>;
  readonly "codes-step-timed-out": Record<never, never>;
  readonly "codes-step-disk-low": Record<never, never>;
  readonly "codes-step-credential-absent": Record<never, never>;
  readonly "codes-step-setup-line": Record<never, never>;
  readonly "codes-step-disk-line": Record<never, never>;
  readonly "codes-step-credential-not-granted-line": {
    readonly credential: unknown;
  };
  readonly "codes-step-credential-not-held-line": {
    readonly credential: unknown;
  };
  readonly "codes-step-credential-not-enabled-line": {
    readonly credential: unknown;
  };
  readonly "codes-step-credential-issuer-refused-line": {
    readonly credential: unknown;
  };
  readonly "codes-step-credential-worker-too-old-line": {
    readonly credential: unknown;
  };
  readonly "codes-evidence-workflows-line": Record<never, never>;
  readonly "codes-evidence-declined-line": Record<never, never>;
  readonly "codes-evidence-unreadable-line": Record<never, never>;
  readonly "codes-evidence-target-paths-line": Record<never, never>;
  readonly "codes-stage-failed": {
    readonly stage: unknown;
  };
  readonly "codes-detail-work-failure": Record<never, never>;
  readonly "codes-detail-work-unavailable": Record<never, never>;
  readonly "codes-detail-evaluation-blocked": Record<never, never>;
  readonly "codes-native-escalation": Record<never, never>;
  readonly "codes-native-evaluation-approval": Record<never, never>;
  readonly "codes-revoked-dependencies": {
    readonly count: unknown;
    readonly tickets: unknown;
  };
  readonly "codes-finalization-kind-git-merge": Record<never, never>;
  readonly "codes-finalization-kind-pull-request": Record<never, never>;
  readonly "codes-finalization-kind-none": Record<never, never>;
  readonly "codes-finalization-kind-git-merge-effect": Record<never, never>;
  readonly "codes-finalization-kind-pull-request-effect": Record<never, never>;
  readonly "codes-finalization-kind-none-effect": Record<never, never>;
  readonly "codes-merge-mode-push": Record<never, never>;
  readonly "codes-merge-mode-pull-request": Record<never, never>;
  readonly "codes-merge-mode-push-effect": Record<never, never>;
  readonly "codes-merge-mode-pull-request-effect": Record<never, never>;
  readonly "codes-merge-policy-direct": Record<never, never>;
  readonly "codes-merge-policy-serialized": Record<never, never>;
  readonly "codes-merge-policy-stacked": Record<never, never>;
  readonly "codes-merge-policy-direct-effect": Record<never, never>;
  readonly "codes-merge-policy-serialized-effect": Record<never, never>;
  readonly "codes-merge-policy-stacked-effect": Record<never, never>;
  readonly "codes-finalization-onto": {
    readonly method: unknown;
    readonly target: unknown;
  };
  readonly "codes-finalization-into": {
    readonly method: unknown;
    readonly target: unknown;
  };
  readonly "codes-finalization-default-branch": Record<never, never>;
  readonly "codes-action-dispatch": Record<never, never>;
  readonly "codes-action-resume": Record<never, never>;
  readonly "codes-action-revoke": Record<never, never>;
  readonly "codes-action-approve": Record<never, never>;
  readonly "codes-action-reject": Record<never, never>;
  readonly "codes-action-release": Record<never, never>;
  readonly "codes-resume-work": Record<never, never>;
  readonly "codes-resume-rework": Record<never, never>;
  readonly "codes-resume-evaluation": Record<never, never>;
  readonly "codes-resume-finalization": Record<never, never>;
  readonly "codes-resume-nothing": Record<never, never>;
  readonly "codes-wall-exit-one": {
    readonly action: unknown;
  };
  readonly "codes-wall-exit-two": {
    readonly action: unknown;
    readonly other: unknown;
  };
  readonly "codes-action-dispatch-effect": Record<never, never>;
  readonly "codes-action-revoke-effect": Record<never, never>;
  readonly "codes-action-approve-evaluation-effect": Record<never, never>;
  readonly "codes-action-reject-effect": Record<never, never>;
  readonly "codes-action-release-effect": Record<never, never>;
  readonly "codes-state-pending": Record<never, never>;
  readonly "codes-state-succeeded": Record<never, never>;
  readonly "codes-state-refused": Record<never, never>;
  readonly "codes-state-answered": Record<never, never>;
  readonly "codes-state-cancelled": Record<never, never>;
  readonly "codes-refusal-ticket-exists": Record<never, never>;
  readonly "codes-refusal-dependencies-not-found": Record<never, never>;
  readonly "codes-refusal-dependencies-revoked": Record<never, never>;
  readonly "codes-refusal-dependency-cycle": Record<never, never>;
  readonly "codes-refusal-self-dependency": Record<never, never>;
  readonly "codes-refusal-ticket-not-found": Record<never, never>;
  readonly "codes-refusal-ticket-not-pending": Record<never, never>;
  readonly "codes-refusal-ticket-mismatch": Record<never, never>;
  readonly "codes-refusal-revision-stale": Record<never, never>;
  readonly "codes-refusal-dependencies-incomplete": Record<never, never>;
  readonly "codes-refusal-not-revocable": Record<never, never>;
  readonly "codes-refusal-not-resumable": Record<never, never>;
  readonly "codes-refusal-run-not-current": Record<never, never>;
  readonly "codes-refusal-evaluation-not-current": Record<never, never>;
  readonly "codes-refusal-finalization-not-current": Record<never, never>;
  readonly "codes-refusal-authoring-changed": Record<never, never>;
  readonly "codes-refusal-configuration-invalid": Record<never, never>;
  readonly "codes-refusal-ticket-changed": Record<never, never>;
  readonly "codes-refusal-selection-changed": Record<never, never>;
  readonly "codes-refusal-source-unreadable": Record<never, never>;
  readonly "codes-refusal-source-denied": Record<never, never>;
  readonly "codes-refusal-brief-no-repository": Record<never, never>;
  readonly "codes-refusal-brief-checks-uncommanded": Record<never, never>;
  readonly "codes-refusal-configuration-elsewhere": Record<never, never>;
  readonly "codes-refusal-selection-unknown": Record<never, never>;
  readonly "codes-refusal-selection-unsupported": Record<never, never>;
  readonly "codes-refusal-program-exceeds-plan": Record<never, never>;
  readonly "codes-refusal-program-skips-checks": Record<never, never>;
  readonly "codes-refusal-program-stage-misplaced": Record<never, never>;
  readonly "codes-refusal-overrides-unsupported": Record<never, never>;
  readonly "codes-refusal-overrides-unknown": Record<never, never>;
  readonly "codes-refusal-capacity-reached": Record<never, never>;
  readonly "codes-refusal-finalization-request-closed": Record<never, never>;
  readonly "codes-refusal-overrides-move-definition": Record<never, never>;
  readonly "codes-refusal-approval-as-work": Record<never, never>;
  readonly "codes-refusal-overrides-change-approval": Record<never, never>;
  readonly "codes-refusal-overrides-reach-connector": Record<never, never>;
  readonly "codes-refusal-brief-checks-reach-connector": Record<never, never>;
  readonly "codes-refusal-approval-not-runnable": Record<never, never>;
  readonly "codes-refusal-approval-not-answerable": Record<never, never>;
  readonly "codes-mutation-key-used": Record<never, never>;
  readonly "codes-mutation-invalid": Record<never, never>;
  readonly "codes-mutation-not-admitted": Record<never, never>;
  readonly "codes-mutation-decided": Record<never, never>;
  readonly "codes-mutation-skips-evaluations": Record<never, never>;
  readonly "codes-mutation-approver-not-a-person": Record<never, never>;
  readonly "codes-mutation-not-an-approver": Record<never, never>;
  readonly "codes-mutation-shown-document-unavailable": Record<never, never>;
  readonly "codes-mutation-changes-unclassified": Record<never, never>;
  readonly "codes-mutation-feedback-not-asked": Record<never, never>;
  readonly "codes-mutation-rejection-without-feedback": Record<never, never>;
  readonly "codes-deferral-dispatch-backlog": Record<never, never>;
  readonly "codes-deferral-mailbox-full": Record<never, never>;
  readonly "codes-deferral-mailbox-unavailable": Record<never, never>;
  readonly "codes-deferral-approval-rule-unavailable": Record<never, never>;
  readonly "codes-deferral-unknown": {
    readonly code: unknown;
  };
  readonly "codes-failure-signed-out": Record<never, never>;
  readonly "codes-failure-absent": Record<never, never>;
  readonly "codes-failure-deferring": {
    readonly deferral: unknown;
  };
  readonly "codes-failure-unreachable": {
    readonly reason: unknown;
  };
  readonly "codes-failure-unreadable": {
    readonly reason: unknown;
  };
  readonly "codes-failure-refused": {
    readonly code: unknown;
  };
  readonly "codes-abandon-deferred": Record<never, never>;
  readonly "codes-abandon-pending": Record<never, never>;
  readonly "codes-abandon-unaccepted": Record<never, never>;
  readonly "codes-abandon-behind": Record<never, never>;
  readonly "codes-abandon-unknown": Record<never, never>;
  readonly "codes-abandon-failed": {
    readonly word: unknown;
  };
  readonly "codes-abandon-thrown": Record<never, never>;
  readonly "codes-step-submitting": Record<never, never>;
  readonly "codes-step-backlogged": {
    readonly deferral: unknown;
    readonly seconds: unknown;
  };
  readonly "codes-step-following": Record<never, never>;
  readonly "codes-step-confirming": Record<never, never>;
  readonly "codes-step-settled-pending": {
    readonly action: unknown;
  };
  readonly "codes-step-settled-succeeded": {
    readonly action: unknown;
  };
  readonly "codes-step-settled-refused": {
    readonly action: unknown;
  };
  readonly "codes-step-settled-answered": {
    readonly action: unknown;
  };
  readonly "codes-step-settled-cancelled": {
    readonly action: unknown;
  };
  readonly "codes-step-settled-refusal": {
    readonly settled: unknown;
    readonly refusal: unknown;
  };
}
