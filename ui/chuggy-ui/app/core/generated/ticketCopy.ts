export interface TicketCopy {
  readonly "ticket-verdict-passed": Record<never, never>;
  readonly "ticket-verdict-failed": Record<never, never>;
  readonly "ticket-verdict-starting": Record<never, never>;
  readonly "ticket-verdict-running": Record<never, never>;
  readonly "ticket-verdict-cancelled": Record<never, never>;
  readonly "ticket-verdict-blocked": Record<never, never>;
  readonly "ticket-verdict-awaiting": Record<never, never>;
  readonly "ticket-verdict-approved": Record<never, never>;
  readonly "ticket-verdict-rejected": Record<never, never>;
  readonly "ticket-verdict-killed": Record<never, never>;
  readonly "ticket-cycle-current": Record<never, never>;
  readonly "ticket-value-none": Record<never, never>;
  readonly "ticket-value-unknown": Record<never, never>;
  readonly "ticket-value-default": Record<never, never>;
  readonly "ticket-cancel": Record<never, never>;
  readonly "ticket-edit": Record<never, never>;
  readonly "ticket-duplicate": Record<never, never>;
  readonly "ticket-take": Record<never, never>;
  readonly "ticket-return": Record<never, never>;
  readonly "ticket-copy-link": Record<never, never>;
  readonly "ticket-copy-link-copied": Record<never, never>;
  readonly "ticket-cant-be-undone": Record<never, never>;
  readonly "ticket-all-runs": Record<never, never>;
  readonly "ticket-waiting": Record<never, never>;
  readonly "ticket-ran-lower": Record<never, never>;
  readonly "ticket-waited-lower": Record<never, never>;
  readonly "ticket-field-cost": Record<never, never>;
  readonly "ticket-field-run-time": Record<never, never>;
  readonly "ticket-field-waited": Record<never, never>;
  readonly "ticket-field-tokens": Record<never, never>;
  readonly "ticket-field-model": Record<never, never>;
  readonly "ticket-field-turns": Record<never, never>;
  readonly "ticket-field-api-time": Record<never, never>;
  readonly "ticket-field-attempts": Record<never, never>;
  readonly "ticket-run-count": {
    readonly count: unknown;
  };
  readonly "ticket-turn-count": {
    readonly count: unknown;
  };
  readonly "ticket-file-count": {
    readonly count: unknown;
  };
  readonly "ticket-tab-overview": Record<never, never>;
  readonly "ticket-tab-runs": Record<never, never>;
  readonly "ticket-tab-configuration": Record<never, never>;
  readonly "ticket-tab-usage": Record<never, never>;
  readonly "ticket-tabs-nav-label": Record<never, never>;
  readonly "ticket-state-announced": {
    readonly state: unknown;
  };
  readonly "ticket-header-merged-into": {
    readonly base: unknown;
  };
  readonly "ticket-header-waiting-dispatch": Record<never, never>;
  readonly "ticket-header-unfinished": {
    readonly count: unknown;
  };
  readonly "ticket-header-revoked": {
    readonly count: unknown;
  };
  readonly "ticket-cycle-number": {
    readonly cycle: unknown;
  };
  readonly "ticket-stage-number": {
    readonly stage: unknown;
  };
  readonly "ticket-page-untitled": Record<never, never>;
  readonly "ticket-page-not-found": Record<never, never>;
  readonly "ticket-page-no-configuration": Record<never, never>;
  readonly "ticket-dispatch-confirm-title": {
    readonly number: unknown;
  };
  readonly "ticket-cancel-refused": {
    readonly reason: unknown;
  };
  readonly "ticket-header-menu-label": Record<never, never>;
  readonly "ticket-revoke-menu-item": Record<never, never>;
  readonly "ticket-draft-delete": Record<never, never>;
  readonly "ticket-draft-delete-menu-item": Record<never, never>;
  readonly "ticket-revoke-confirm-title": Record<never, never>;
  readonly "ticket-revoke-confirm": Record<never, never>;
  readonly "ticket-draft-delete-confirm-title": Record<never, never>;
  readonly "ticket-revoke-warning": Record<never, never>;
  readonly "ticket-actions-request-failed": Record<never, never>;
  readonly "ticket-actions-attempt-cancelled": Record<never, never>;
  readonly "ticket-actions-sentence-dispatch": Record<never, never>;
  readonly "ticket-actions-sentence-resume-default": Record<never, never>;
  readonly "ticket-actions-sentence-resume-rework": Record<never, never>;
  readonly "ticket-actions-sentence-revoke": Record<never, never>;
  readonly "ticket-actions-sentence-approve-evaluation": Record<never, never>;
  readonly "ticket-actions-sentence-reject": Record<never, never>;
  readonly "ticket-actions-sentence-release": Record<never, never>;
  readonly "ticket-draft-not-released": Record<never, never>;
  readonly "ticket-draft-untitled": Record<never, never>;
  readonly "ticket-overrides-not-saved": Record<never, never>;
  readonly "ticket-overrides-not-saved-because": {
    readonly reason: unknown;
  };
  readonly "ticket-overrides-save-failed": Record<never, never>;
  readonly "ticket-overrides-invalid": Record<never, never>;
  readonly "ticket-overrides-saving": Record<never, never>;
  readonly "ticket-overrides-saved": Record<never, never>;
  readonly "ticket-overrides-save": Record<never, never>;
  readonly "ticket-overrides-discard": Record<never, never>;
  readonly "ticket-overrides-title": Record<never, never>;
  readonly "ticket-instructions-show-less": Record<never, never>;
  readonly "ticket-instructions-show-all": Record<never, never>;
  readonly "ticket-instructions-title": Record<never, never>;
  readonly "ticket-provenance-brief-image-alt": {
    readonly number: unknown;
  };
  readonly "ticket-provenance-overridden": Record<never, never>;
  readonly "ticket-provenance-method": Record<never, never>;
  readonly "ticket-provenance-policy": Record<never, never>;
  readonly "ticket-provenance-digest": Record<never, never>;
  readonly "ticket-provenance-canonical-json": Record<never, never>;
  readonly "ticket-provenance-catalog-link": Record<never, never>;
  readonly "ticket-overview-so-far": Record<never, never>;
  readonly "ticket-overview-properties": Record<never, never>;
  readonly "ticket-overview-repository": Record<never, never>;
  readonly "ticket-overview-branch": Record<never, never>;
  readonly "ticket-overview-branch-target": {
    readonly target: unknown;
  };
  readonly "ticket-overview-filed-by": Record<never, never>;
  readonly "ticket-overview-owner": Record<never, never>;
  readonly "ticket-overview-depends-on": Record<never, never>;
  readonly "ticket-overview-configuration": Record<never, never>;
  readonly "ticket-overview-revision": {
    readonly revision: unknown;
  };
  readonly "ticket-overview-unreleased-changes": Record<never, never>;
  readonly "ticket-overview-unreleased-count": {
    readonly count: unknown;
  };
  readonly "ticket-overview-open-draft": Record<never, never>;
  readonly "ticket-overview-draft-badge": Record<never, never>;
  readonly "ticket-steps-in-order": Record<never, never>;
  readonly "ticket-steps-none-run-yet": Record<never, never>;
  readonly "ticket-steps-heading": Record<never, never>;
  readonly "ticket-steps-phase-work": Record<never, never>;
  readonly "ticket-steps-phase-evaluation": Record<never, never>;
  readonly "ticket-steps-phase-finalization": Record<never, never>;
  readonly "ticket-steps-not-started": Record<never, never>;
  readonly "ticket-steps-not-on-page": Record<never, never>;
  readonly "ticket-plan-commands": Record<never, never>;
  readonly "ticket-plan-approval": Record<never, never>;
  readonly "ticket-plan-evaluator": {
    readonly key: unknown;
  };
  readonly "ticket-now-watch": Record<never, never>;
  readonly "ticket-now-title": {
    readonly status: unknown;
    readonly step: unknown;
  };
  readonly "ticket-now-prefix": {
    readonly doing: unknown;
  };
  readonly "ticket-now-aria-label": Record<never, never>;
  readonly "ticket-run-time-running": Record<never, never>;
  readonly "ticket-needs-you-aria-label": Record<never, never>;
  readonly "ticket-situation-read-the": {
    readonly step: unknown;
  };
  readonly "ticket-term-run": Record<never, never>;
  readonly "ticket-situation-step-work": Record<never, never>;
  readonly "ticket-situation-running-work": Record<never, never>;
  readonly "ticket-situation-where": {
    readonly outcome: unknown;
    readonly cycle: unknown;
  };
  readonly "ticket-situation-step-runners": Record<never, never>;
  readonly "ticket-situation-step-repositories": Record<never, never>;
  readonly "ticket-awaiting-aria-label": Record<never, never>;
  readonly "ticket-approval-question": {
    readonly step: unknown;
    readonly cycle: unknown;
  };
  readonly "ticket-approval-approvers-developer": Record<never, never>;
  readonly "ticket-approval-approvers-admin": Record<never, never>;
  readonly "ticket-approval-who": Record<never, never>;
  readonly "ticket-approval-instructions": Record<never, never>;
  readonly "ticket-approval-no-instructions": Record<never, never>;
  readonly "ticket-approval-work-result": Record<never, never>;
  readonly "ticket-approval-work-artifacts": Record<never, never>;
  readonly "ticket-approval-work-runs": {
    readonly cycle: unknown;
  };
  readonly "ticket-approval-note-label": Record<never, never>;
  readonly "ticket-approval-note-placeholder": Record<never, never>;
  readonly "ticket-approval-note-unsendable": Record<never, never>;
  readonly "ticket-approval-reject-question": Record<never, never>;
  readonly "ticket-approval-feedback-label": Record<never, never>;
  readonly "ticket-approval-feedback-placeholder": Record<never, never>;
  readonly "ticket-approval-approved-by": Record<never, never>;
  readonly "ticket-approval-rejected-by": Record<never, never>;
  readonly "ticket-approval-waiting": Record<never, never>;
  readonly "ticket-approval-withdrawn": Record<never, never>;
  readonly "ticket-approval-because-destructive": Record<never, never>;
  readonly "ticket-approval-because-unread": Record<never, never>;
  readonly "ticket-approval-changes": Record<never, never>;
  readonly "ticket-approval-changes-none": Record<never, never>;
  readonly "ticket-approval-changes-unread": Record<never, never>;
  readonly "ticket-approval-changes-unavailable": Record<never, never>;
  readonly "ticket-approval-changes-more": {
    readonly count: unknown;
  };
  readonly "ticket-approval-effect-replace": Record<never, never>;
  readonly "ticket-approval-effect-delete": Record<never, never>;
  readonly "ticket-approval-effect-update": Record<never, never>;
  readonly "ticket-approval-effect-create": Record<never, never>;
  readonly "ticket-approval-plan": Record<never, never>;
  readonly "ticket-approval-document": Record<never, never>;
  readonly "ticket-approval-shown-open": Record<never, never>;
  readonly "ticket-approval-shown-absent": Record<never, never>;
  readonly "ticket-approval-withheld-plan": Record<never, never>;
  readonly "ticket-approval-withheld-document": Record<never, never>;
  readonly "ticket-approval-withheld-changes": Record<never, never>;
  readonly "ticket-approval-answers-waiting": Record<never, never>;
  readonly "ticket-dispatch-aria-label": {
    readonly number: unknown;
  };
  readonly "ticket-dispatch-offline": Record<never, never>;
  readonly "ticket-queue-place": {
    readonly position: unknown;
    readonly total: unknown;
  };
  readonly "ticket-queue-holding": {
    readonly holder: unknown;
    readonly reference: unknown;
    readonly position: unknown;
    readonly total: unknown;
  };
  readonly "ticket-queue-waiting": {
    readonly position: unknown;
    readonly total: unknown;
    readonly holder: unknown;
    readonly reference: unknown;
  };
  readonly "ticket-queue-place-cut": {
    readonly position: unknown;
    readonly total: unknown;
  };
  readonly "ticket-queue-holding-cut": {
    readonly holder: unknown;
    readonly reference: unknown;
    readonly position: unknown;
    readonly total: unknown;
  };
  readonly "ticket-queue-waiting-cut": {
    readonly position: unknown;
    readonly total: unknown;
    readonly holder: unknown;
    readonly reference: unknown;
  };
  readonly "ticket-queue-reference-target": {
    readonly target: unknown;
    readonly repository: unknown;
  };
  readonly "ticket-queue-reference-default": {
    readonly repository: unknown;
  };
  readonly "ticket-nothing-has-run": Record<never, never>;
  readonly "ticket-run-nav-label": Record<never, never>;
  readonly "ticket-run-view-summary": Record<never, never>;
  readonly "ticket-run-view-transcript": Record<never, never>;
  readonly "ticket-run-view-details": Record<never, never>;
  readonly "ticket-run-view-output": Record<never, never>;
  readonly "ticket-run-view-context": Record<never, never>;
  readonly "ticket-run-no-summary": Record<never, never>;
  readonly "ticket-run-no-transcript": Record<never, never>;
  readonly "ticket-run-reused": Record<never, never>;
  readonly "ticket-run-reused-from": {
    readonly cycle: unknown;
  };
  readonly "ticket-run-runner": Record<never, never>;
  readonly "ticket-run-image": Record<never, never>;
  readonly "ticket-run-worker": Record<never, never>;
  readonly "ticket-run-cpus": Record<never, never>;
  readonly "ticket-run-credential": Record<never, never>;
  readonly "ticket-run-id-field": Record<never, never>;
  readonly "ticket-run-not-found": Record<never, never>;
  readonly "ticket-run-showing-first": {
    readonly run: unknown;
  };
  readonly "ticket-run-tokens": {
    readonly input: unknown;
    readonly output: unknown;
    readonly write: unknown;
    readonly read: unknown;
  };
  readonly "ticket-run-mode-container": Record<never, never>;
  readonly "ticket-run-mode-capability": Record<never, never>;
  readonly "ticket-runs-work-not-on-page": Record<never, never>;
  readonly "ticket-runs-starting": {
    readonly step: unknown;
  };
  readonly "ticket-runs-running": {
    readonly step: unknown;
  };
  readonly "ticket-runs-awaiting": {
    readonly step: unknown;
  };
  readonly "ticket-runs-sent-back": {
    readonly step: unknown;
  };
  readonly "ticket-runs-failed-at": {
    readonly step: unknown;
  };
  readonly "ticket-runs-blocked-at": {
    readonly step: unknown;
  };
  readonly "ticket-runs-stacked-over": Record<never, never>;
  readonly "ticket-runs-stack-built-on": Record<never, never>;
  readonly "ticket-runs-unstacked": {
    readonly reason: unknown;
  };
  readonly "ticket-finalization-heading": Record<never, never>;
  readonly "ticket-finalization-none": Record<never, never>;
  readonly "ticket-finalization-not-reached": Record<never, never>;
  readonly "ticket-finalization-pull-request-field": Record<never, never>;
  readonly "ticket-finalization-from": Record<never, never>;
  readonly "ticket-finalization-into": Record<never, never>;
  readonly "ticket-finalization-head": Record<never, never>;
  readonly "ticket-finalization-base": Record<never, never>;
  readonly "ticket-finalization-creation": Record<never, never>;
  readonly "ticket-finalization-status": Record<never, never>;
  readonly "ticket-finalization-merge": Record<never, never>;
  readonly "ticket-finalization-reason": Record<never, never>;
  readonly "ticket-finalization-mergeability": Record<never, never>;
  readonly "ticket-finalization-merge-state": Record<never, never>;
  readonly "ticket-finalization-merge-commit": Record<never, never>;
  readonly "ticket-finalization-merged-head": Record<never, never>;
  readonly "ticket-finalization-evaluated-head": Record<never, never>;
  readonly "ticket-finalization-conflicts": Record<never, never>;
  readonly "ticket-finalization-more-not-shown": Record<never, never>;
  readonly "ticket-finalization-target": Record<never, never>;
  readonly "ticket-finalization-candidate": Record<never, never>;
  readonly "ticket-finalization-prepared": Record<never, never>;
  readonly "ticket-finalization-checked": Record<never, never>;
  readonly "ticket-finalization-details-label": Record<never, never>;
  readonly "ticket-finalization-details-hide": Record<never, never>;
  readonly "ticket-finalization-queue-removal": {
    readonly removal: unknown;
  };
  readonly "ticket-finalization-queue-removal-checks": {
    readonly removal: unknown;
    readonly checks: unknown;
  };
  readonly "ticket-finalization-failed-checks": {
    readonly checks: unknown;
  };
  readonly "ticket-finalization-target-paths-refused": {
    readonly paths: unknown;
  };
  readonly "ticket-finalization-attempts": Record<never, never>;
  readonly "ticket-finalization-rechecked": Record<never, never>;
  readonly "ticket-finalization-recheck-against": {
    readonly reason: unknown;
    readonly base: unknown;
  };
  readonly "ticket-finalization-recheck-required": {
    readonly reason: unknown;
  };
  readonly "ticket-finalization-removal-by": {
    readonly reason: unknown;
    readonly actor: unknown;
  };
  readonly "ticket-finalization-hold-removal": {
    readonly hold: unknown;
    readonly removal: unknown;
  };
  readonly "ticket-finalization-held-for": {
    readonly age: unknown;
    readonly hold: unknown;
  };
  readonly "ticket-finalization-held": {
    readonly hold: unknown;
  };
  readonly "ticket-finalization-wait-state": {
    readonly wait: unknown;
    readonly state: unknown;
  };
  readonly "ticket-finalization-wait-checked": {
    readonly wait: unknown;
    readonly checked: unknown;
  };
  readonly "ticket-finalization-failure-files": {
    readonly failure: unknown;
    readonly files: unknown;
  };
  readonly "ticket-finalization-failure-checks": {
    readonly failure: unknown;
    readonly checks: unknown;
  };
  readonly "ticket-finalization-merged": Record<never, never>;
  readonly "ticket-finalization-unevaluated-head": Record<never, never>;
  readonly "ticket-finalization-pull-number": {
    readonly number: unknown;
  };
  readonly "ticket-finalization-summary-running": Record<never, never>;
  readonly "ticket-finalization-summary-held": Record<never, never>;
  readonly "ticket-finalization-summary-waiting": Record<never, never>;
  readonly "ticket-finalization-summary-failed": Record<never, never>;
  readonly "ticket-finalization-summary-escalated": Record<never, never>;
  readonly "ticket-finalization-summary-proposed": Record<never, never>;
  readonly "ticket-finalization-summary-invalidated": Record<never, never>;
  readonly "ticket-usage-basis-list": Record<never, never>;
  readonly "ticket-usage-models-note": {
    readonly count: unknown;
  };
  readonly "ticket-usage-agent-runs": Record<never, never>;
  readonly "ticket-usage-by-step-caption": Record<never, never>;
  readonly "ticket-usage-by-model-caption": Record<never, never>;
  readonly "ticket-usage-col-step": Record<never, never>;
  readonly "ticket-usage-total": Record<never, never>;
  readonly "ticket-usage-col-runs": Record<never, never>;
  readonly "ticket-usage-col-input": Record<never, never>;
  readonly "ticket-usage-col-output": Record<never, never>;
  readonly "ticket-usage-col-cache-write": Record<never, never>;
  readonly "ticket-usage-col-cache-read": Record<never, never>;
  readonly "ticket-usage-by-step-title": Record<never, never>;
  readonly "ticket-usage-by-model-title": Record<never, never>;
  readonly "ticket-usage-permission-denials": Record<never, never>;
  readonly "ticket-usage-steps-over": {
    readonly run: unknown;
  };
  readonly "ticket-usage-delivery-title": Record<never, never>;
  readonly "ticket-usage-no-figures": Record<never, never>;
  readonly "ticket-transcript-show-every-turn": Record<never, never>;
  readonly "ticket-transcript-empty": Record<never, never>;
  readonly "ticket-transcript-subject": Record<never, never>;
  readonly "ticket-transcript-raw-json": Record<never, never>;
  readonly "ticket-transcript-capped-batches": {
    readonly batches: unknown;
  };
  readonly "ticket-transcript-capped-turns": {
    readonly turns: unknown;
  };
  readonly "ticket-transcript-gap-content": {
    readonly batch: unknown;
  };
  readonly "ticket-transcript-gap-missing": {
    readonly batch: unknown;
  };
  readonly "ticket-transcript-gap-corrupt": {
    readonly batch: unknown;
  };
  readonly "ticket-transcript-earlier-not-held": Record<never, never>;
  readonly "ticket-result-end-cut": Record<never, never>;
  readonly "ticket-artifact-no-preview": Record<never, never>;
  readonly "ticket-artifact-preview": Record<never, never>;
  readonly "ticket-artifact-hide": Record<never, never>;
  readonly "ticket-artifact-bytes": {
    readonly bytes: unknown;
  };
  readonly "ticket-sections-needs-you": Record<never, never>;
  readonly "ticket-sections-in-progress": Record<never, never>;
  readonly "ticket-sections-up-next": Record<never, never>;
  readonly "ticket-sections-done": Record<never, never>;
  readonly "ticket-sections-stopped": Record<never, never>;
}
