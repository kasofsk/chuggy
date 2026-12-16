export interface RepositoriesCopy {
  readonly "repositories-refused": Record<never, never>;
  readonly "repositories-not-found": Record<never, never>;
  readonly "repositories-conflict": Record<never, never>;
  readonly "repositories-signed-out": Record<never, never>;
  readonly "repositories-failed": Record<never, never>;
  readonly "repositories-unreachable": Record<never, never>;
  readonly "repositories-unreadable": Record<never, never>;
  readonly "repositories-unavailable": Record<never, never>;
  readonly "repositories-deferring": Record<never, never>;
  readonly "repositories-not-configured": Record<never, never>;
  readonly "repositories-not-installed": Record<never, never>;
  readonly "repositories-github-unavailable": Record<never, never>;
  readonly "repositories-more": {
    readonly count: unknown;
  };
  readonly "repositories-return-declined": Record<never, never>;
  readonly "repositories-return-partial": Record<never, never>;
  readonly "repositories-return-requested": Record<never, never>;
  readonly "repositories-return-spent": Record<never, never>;
  readonly "repositories-connecting-title": Record<never, never>;
  readonly "repositories-connecting": Record<never, never>;
  readonly "repositories-setup-unexpected-title": Record<never, never>;
  readonly "repositories-setup-unexpected": Record<never, never>;
  readonly "repositories-setup-unexpected-next": Record<never, never>;
  readonly "repositories-setup-updated": Record<never, never>;
  readonly "repositories-setup-updated-continue": Record<never, never>;
  readonly "repositories-setup-updated-home": Record<never, never>;
  readonly "repositories-home": Record<never, never>;
  readonly "repositories-continue": Record<never, never>;
  readonly "repositories-connect-github": Record<never, never>;
  readonly "repositories-install-portal": Record<never, never>;
  readonly "repositories-install-worker": Record<never, never>;
  readonly "repositories-portal-app": Record<never, never>;
  readonly "repositories-worker-app": Record<never, never>;
  readonly "repositories-accounts-withheld": Record<never, never>;
  readonly "repositories-title": Record<never, never>;
  readonly "repositories-about": Record<never, never>;
  readonly "repositories-none": Record<never, never>;
  readonly "repositories-add": Record<never, never>;
  readonly "repositories-add-how": Record<never, never>;
  readonly "repositories-bound-caption": Record<never, never>;
  readonly "repositories-bound": Record<never, never>;
  readonly "repositories-unbind": Record<never, never>;
  readonly "repositories-offers-withheld": Record<never, never>;
  readonly "repositories-offers-failed": Record<never, never>;
  readonly "repositories-offers-not-configured": Record<never, never>;
  readonly "repositories-offers-connect": Record<never, never>;
  readonly "repositories-offers-portal-missing": Record<never, never>;
  readonly "repositories-offers-worker-missing": {
    readonly account: unknown;
  };
  readonly "repositories-steps": Record<never, never>;
  readonly "repositories-step-connect": Record<never, never>;
  readonly "repositories-step-install-worker": Record<never, never>;
  readonly "repositories-step-add": Record<never, never>;
  readonly "repositories-step-done": Record<never, never>;
  readonly "repositories-worker-missing": Record<never, never>;
  readonly "repositories-reach-unselected": {
    readonly installation: unknown;
  };
  readonly "repositories-reach-unclaimed": {
    readonly account: unknown;
  };
  readonly "repositories-reach-unread": Record<never, never>;
  readonly "repositories-reach-unknown": Record<never, never>;
  readonly "repositories-reach-review": Record<never, never>;
  readonly "repositories-filter": Record<never, never>;
  readonly "repositories-unlisted": Record<never, never>;
  readonly "repositories-unbound": Record<never, never>;
  readonly "repositories-truncated": Record<never, never>;
  readonly "repositories-connect-which": Record<never, never>;
  readonly "repositories-connect-name": Record<never, never>;
  readonly "repositories-connect-name-hint": Record<never, never>;
  readonly "repositories-connect-name-invalid": Record<never, never>;
  readonly "repositories-connect-next": Record<never, never>;
  readonly "repositories-connect-listed": Record<never, never>;
  readonly "repositories-connect-title": {
    readonly repository: unknown;
    readonly project: unknown;
  };
  readonly "repositories-connect-another": Record<never, never>;
  readonly "repositories-connect-apps": {
    readonly repository: unknown;
  };
  readonly "repositories-connect-reason-worker": Record<never, never>;
  readonly "repositories-connect-reason-portal": Record<never, never>;
  readonly "repositories-connect-reaches": {
    readonly repository: unknown;
  };
  readonly "repositories-connect-ungranted": {
    readonly account: unknown;
    readonly repository: unknown;
  };
  readonly "repositories-connect-uninstalled": {
    readonly account: unknown;
  };
  readonly "repositories-connect-install": Record<never, never>;
  readonly "repositories-connect-let-in": Record<never, never>;
  readonly "repositories-connect-choose-install": {
    readonly account: unknown;
    readonly repository: unknown;
  };
  readonly "repositories-connect-choose-chosen": {
    readonly account: unknown;
    readonly repository: unknown;
  };
  readonly "repositories-connect-choose-settings": {
    readonly repository: unknown;
  };
  readonly "repositories-connect-left": {
    readonly count: unknown;
    readonly app: unknown;
  };
  readonly "repositories-connect-requested": {
    readonly account: unknown;
  };
  readonly "repositories-connect-spent": Record<never, never>;
  readonly "repositories-connect-reread": Record<never, never>;
  readonly "repositories-connect-unseen": Record<never, never>;
  readonly "repositories-connect-adding": {
    readonly repository: unknown;
    readonly project: unknown;
  };
  readonly "repositories-connect-done": {
    readonly repository: unknown;
    readonly project: unknown;
  };
  readonly "repositories-connect-done-app": {
    readonly app: unknown;
    readonly repository: unknown;
  };
  readonly "repositories-connect-back-setup": Record<never, never>;
  readonly "repositories-connect-back-list": Record<never, never>;
  readonly "repositories-bound-named": {
    readonly repository: unknown;
    readonly status: unknown;
  };
  readonly "repositories-bound-already": {
    readonly repository: unknown;
  };
  readonly "repositories-bound-elsewhere": Record<never, never>;
  readonly "repositories-configurations-imported": Record<never, never>;
  readonly "repositories-configuration-added": Record<never, never>;
  readonly "repositories-ignored": {
    readonly count: unknown;
    readonly directory: unknown;
  };
  readonly "repositories-ignored-more": {
    readonly count: unknown;
    readonly directory: unknown;
  };
  readonly "repositories-ignored-some": {
    readonly directory: unknown;
  };
  readonly "repositories-new-ticket": Record<never, never>;
  readonly "repositories-deferred": Record<never, never>;
  readonly "repositories-retry": Record<never, never>;
  readonly "repositories-step-imported": Record<never, never>;
  readonly "repositories-step-added": Record<never, never>;
  readonly "repositories-deferral-not-configured": Record<never, never>;
  readonly "repositories-deferral-no-bootstrap-image": Record<never, never>;
  readonly "repositories-deferral-default-branch-absent": Record<never, never>;
  readonly "repositories-deferral-repository-absent": Record<never, never>;
  readonly "repositories-deferral-snapshot-absent": Record<never, never>;
  readonly "repositories-deferral-snapshot-refused": Record<never, never>;
  readonly "repositories-deferral-declarations-refused": Record<never, never>;
  readonly "repositories-deferral-identity-conflict": Record<never, never>;
  readonly "repositories-deferral-bootstrap-differs": Record<never, never>;
  readonly "repositories-deferral-stale-binding": Record<never, never>;
  readonly "repositories-deferral-project-not-found": Record<never, never>;
  readonly "repositories-deferral-step-failed": Record<never, never>;
  readonly "repositories-unbind-question": {
    readonly repository: unknown;
  };
  readonly "repositories-unbind-line": {
    readonly repository: unknown;
  };
  readonly "repositories-not-bound": Record<never, never>;
  readonly "repositories-saved": {
    readonly setting: unknown;
  };
  readonly "repositories-finalization-title": Record<never, never>;
  readonly "repositories-finalization-about": Record<never, never>;
  readonly "repositories-workflow-files": Record<never, never>;
  readonly "repositories-workflow-files-about": Record<never, never>;
  readonly "repositories-workflow-runs": Record<never, never>;
  readonly "repositories-workflow-runs-about": Record<never, never>;
  readonly "repositories-off": Record<never, never>;
  readonly "repositories-on": Record<never, never>;
  readonly "repositories-configurations-title": Record<never, never>;
  readonly "repositories-configurations-about": {
    readonly directory: unknown;
  };
  readonly "repositories-configurations-none": Record<never, never>;
  readonly "repositories-configurations-caption": Record<never, never>;
  readonly "repositories-configurations-partial": Record<never, never>;
  readonly "repositories-col-configuration": Record<never, never>;
  readonly "repositories-col-worker": Record<never, never>;
  readonly "repositories-col-stages": Record<never, never>;
  readonly "repositories-incomplete": Record<never, never>;
  readonly "repositories-catalog-work": {
    readonly work: unknown;
    readonly count: unknown;
  };
  readonly "repositories-import-label": Record<never, never>;
  readonly "repositories-import-now": Record<never, never>;
  readonly "repositories-importing": Record<never, never>;
  readonly "repositories-import-imported": Record<never, never>;
  readonly "repositories-import-undeclared": Record<never, never>;
  readonly "repositories-import-missing": Record<never, never>;
  readonly "repositories-import-empty": Record<never, never>;
  readonly "repositories-import-invalid": Record<never, never>;
  readonly "repositories-import-stale": Record<never, never>;
  readonly "repositories-import-never": Record<never, never>;
  readonly "repositories-import-refused-now": {
    readonly word: unknown;
  };
  readonly "repositories-import-refused-label": Record<never, never>;
  readonly "repositories-import-refused-file": {
    readonly path: unknown;
    readonly fault: unknown;
  };
  readonly "repositories-import-refused-files": {
    readonly path: unknown;
    readonly fault: unknown;
    readonly more: unknown;
  };
  readonly "repositories-fault-too-many-declarations": Record<never, never>;
  readonly "repositories-fault-path-invalid": Record<never, never>;
  readonly "repositories-fault-symlink-refused": Record<never, never>;
  readonly "repositories-fault-content-too-large": Record<never, never>;
  readonly "repositories-fault-document-unreadable": Record<never, never>;
  readonly "repositories-fault-envelope-invalid": Record<never, never>;
  readonly "repositories-fault-name-invalid": Record<never, never>;
  readonly "repositories-fault-configuration-invalid": Record<never, never>;
  readonly "repositories-fault-configuration-too-long": Record<never, never>;
  readonly "repositories-fault-duplicate-name": Record<never, never>;
  readonly "repositories-fault-duplicate-path": Record<never, never>;
  readonly "repositories-fault-reference-absent": Record<never, never>;
  readonly "repositories-fault-too-many-references": Record<never, never>;
  readonly "repositories-fault-approval-outside-plan": Record<never, never>;
  readonly "repositories-fault-chars": {
    readonly chars: unknown;
    readonly charsMax: unknown;
  };
  readonly "repositories-fault-reference-named": {
    readonly reference: unknown;
  };
}
