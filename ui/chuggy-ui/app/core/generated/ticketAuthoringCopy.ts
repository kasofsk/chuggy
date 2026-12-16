export interface TicketAuthoringCopy {
  readonly "ticket-authoring-joined": {
    readonly first: unknown;
    readonly second: unknown;
  };
  readonly "ticket-authoring-new-ticket": Record<never, never>;
  readonly "ticket-authoring-create-ticket": Record<never, never>;
  readonly "ticket-authoring-revise-and-release": Record<never, never>;
  readonly "ticket-authoring-edit-heading": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-edit-saved": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-duplicate-heading": Record<never, never>;
  readonly "ticket-authoring-duplicate-from": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-ticket": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-not-pending": Record<never, never>;
  readonly "ticket-authoring-draft": Record<never, never>;
  readonly "ticket-authoring-repositories": Record<never, never>;
  readonly "ticket-authoring-held-draft": {
    readonly version: unknown;
  };
  readonly "ticket-authoring-configuration": Record<never, never>;
  readonly "ticket-authoring-choose": Record<never, never>;
  readonly "ticket-authoring-none": Record<never, never>;
  readonly "ticket-authoring-selection-work": Record<never, never>;
  readonly "ticket-authoring-selection-evaluation": Record<never, never>;
  readonly "ticket-authoring-selection-finalization": Record<never, never>;
  readonly "ticket-authoring-title": Record<never, never>;
  readonly "ticket-authoring-title-placeholder": Record<never, never>;
  readonly "ticket-authoring-intent": Record<never, never>;
  readonly "ticket-authoring-intent-placeholder": Record<never, never>;
  readonly "ticket-authoring-links": Record<never, never>;
  readonly "ticket-authoring-link": {
    readonly number: unknown;
  };
  readonly "ticket-authoring-add-link": Record<never, never>;
  readonly "ticket-authoring-remove": Record<never, never>;
  readonly "ticket-authoring-checks": Record<never, never>;
  readonly "ticket-authoring-check": {
    readonly number: unknown;
  };
  readonly "ticket-authoring-check-placeholder": Record<never, never>;
  readonly "ticket-authoring-add-check": Record<never, never>;
  readonly "ticket-authoring-branch": Record<never, never>;
  readonly "ticket-authoring-branch-placeholder": Record<never, never>;
  readonly "ticket-authoring-target-branch": Record<never, never>;
  readonly "ticket-authoring-target-branch-placeholder": Record<never, never>;
  readonly "ticket-authoring-repository": Record<never, never>;
  readonly "ticket-authoring-epic": Record<never, never>;
  readonly "ticket-authoring-epics-more": Record<never, never>;
  readonly "ticket-authoring-epics-first": Record<never, never>;
  readonly "ticket-authoring-overrides": Record<never, never>;
  readonly "ticket-authoring-chat-line": Record<never, never>;
  readonly "ticket-authoring-more": Record<never, never>;
  readonly "ticket-authoring-more-about": Record<never, never>;
  readonly "ticket-authoring-more-held": Record<never, never>;
  readonly "ticket-authoring-group-details": Record<never, never>;
  readonly "ticket-authoring-group-landing": Record<never, never>;
  readonly "ticket-authoring-group-stages": Record<never, never>;
  readonly "ticket-authoring-dependencies": Record<never, never>;
  readonly "ticket-authoring-dependencies-none": Record<never, never>;
  readonly "ticket-authoring-dependencies-truncated": Record<never, never>;
  readonly "ticket-authoring-configuration-version": Record<never, never>;
  readonly "ticket-authoring-configuration-version-default": {
    readonly following: unknown;
  };
  readonly "ticket-authoring-evaluators-per-stage": Record<never, never>;
  readonly "ticket-authoring-stage": {
    readonly number: unknown;
  };
  readonly "ticket-authoring-add-stage": Record<never, never>;
  readonly "ticket-authoring-images": Record<never, never>;
  readonly "ticket-authoring-image": {
    readonly number: unknown;
  };
  readonly "ticket-authoring-images-drop": Record<never, never>;
  readonly "ticket-authoring-attach": Record<never, never>;
  readonly "ticket-authoring-attach-images": Record<never, never>;
  readonly "ticket-authoring-images-pick": {
    readonly types: unknown;
  };
  readonly "ticket-authoring-images-uploading": Record<never, never>;
  readonly "ticket-authoring-images-bound": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-images-types": {
    readonly types: unknown;
  };
  readonly "ticket-authoring-image-unattached": Record<never, never>;
  readonly "ticket-authoring-image-unattached-cause": {
    readonly cause: unknown;
  };
  readonly "ticket-authoring-field-model": Record<never, never>;
  readonly "ticket-authoring-field-setup": Record<never, never>;
  readonly "ticket-authoring-field-files": Record<never, never>;
  readonly "ticket-authoring-field-practices": Record<never, never>;
  readonly "ticket-authoring-field-motivation": Record<never, never>;
  readonly "ticket-authoring-field-acceptance-criteria": Record<never, never>;
  readonly "ticket-authoring-field-constraints": Record<never, never>;
  readonly "ticket-authoring-field-work-instructions": Record<never, never>;
  readonly "ticket-authoring-override-model": Record<never, never>;
  readonly "ticket-authoring-override-setup": Record<never, never>;
  readonly "ticket-authoring-override-files": Record<never, never>;
  readonly "ticket-authoring-override-practices": Record<never, never>;
  readonly "ticket-authoring-override-motivation": Record<never, never>;
  readonly "ticket-authoring-override-criteria": Record<never, never>;
  readonly "ticket-authoring-override-constraints": Record<never, never>;
  readonly "ticket-authoring-override-work-instructions": Record<never, never>;
  readonly "ticket-authoring-overridden": Record<never, never>;
  readonly "ticket-authoring-use-configuration": Record<never, never>;
  readonly "ticket-authoring-file-path": {
    readonly field: unknown;
    readonly number: unknown;
  };
  readonly "ticket-authoring-file-content": {
    readonly field: unknown;
    readonly number: unknown;
  };
  readonly "ticket-authoring-file-path-placeholder": Record<never, never>;
  readonly "ticket-authoring-add-file": Record<never, never>;
  readonly "ticket-authoring-configuration-line": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-configuration-line-commit": {
    readonly name: unknown;
    readonly commit: unknown;
  };
  readonly "ticket-authoring-bootstrap": Record<never, never>;
  readonly "ticket-authoring-branch-hint": {
    readonly prefix: unknown;
  };
  readonly "ticket-authoring-target-hint": {
    readonly prefix: unknown;
    readonly unnamed: unknown;
  };
  readonly "ticket-authoring-target-unnamed-none": Record<never, never>;
  readonly "ticket-authoring-target-unnamed-default": Record<never, never>;
  readonly "ticket-authoring-target-unnamed-worked": Record<never, never>;
  readonly "ticket-authoring-branch-field-hint": Record<never, never>;
  readonly "ticket-authoring-target-field-none": Record<never, never>;
  readonly "ticket-authoring-target-field-default": Record<never, never>;
  readonly "ticket-authoring-target-field-above": Record<never, never>;
  readonly "ticket-authoring-branch-prefixed": {
    readonly prefix: unknown;
  };
  readonly "ticket-authoring-finalization-branch": Record<never, never>;
  readonly "ticket-authoring-finalization-whole": Record<never, never>;
  readonly "ticket-authoring-fault-configuration": Record<never, never>;
  readonly "ticket-authoring-fault-title": {
    readonly chars: unknown;
  };
  readonly "ticket-authoring-fault-intent": {
    readonly chars: unknown;
  };
  readonly "ticket-authoring-fault-links": {
    readonly scheme: unknown;
    readonly chars: unknown;
    readonly count: unknown;
  };
  readonly "ticket-authoring-fault-checks": {
    readonly chars: unknown;
    readonly count: unknown;
  };
  readonly "ticket-authoring-fault-branch": {
    readonly prefix: unknown;
    readonly chars: unknown;
  };
  readonly "ticket-authoring-fault-finalization": Record<never, never>;
  readonly "ticket-authoring-fault-repository": Record<never, never>;
  readonly "ticket-authoring-fault-authoring": Record<never, never>;
  readonly "ticket-authoring-fault-overrides": Record<never, never>;
  readonly "ticket-authoring-fault-fence": Record<never, never>;
  readonly "ticket-authoring-fault-override-mode": Record<never, never>;
  readonly "ticket-authoring-fault-override-lines": Record<never, never>;
  readonly "ticket-authoring-fault-override-files": Record<never, never>;
  readonly "ticket-authoring-fault-override": {
    readonly field: unknown;
    readonly reason: unknown;
  };
  readonly "ticket-authoring-overrides-refused": Record<never, never>;
  readonly "ticket-authoring-program-short": Record<never, never>;
  readonly "ticket-authoring-effect-starts": Record<never, never>;
  readonly "ticket-authoring-effect-waits": Record<never, never>;
  readonly "ticket-authoring-step-submitting-release": Record<never, never>;
  readonly "ticket-authoring-step-submitting-update": Record<never, never>;
  readonly "ticket-authoring-step-backlogged": {
    readonly seconds: unknown;
  };
  readonly "ticket-authoring-step-following-release": Record<never, never>;
  readonly "ticket-authoring-step-following-update": Record<never, never>;
  readonly "ticket-authoring-step-confirming-release": Record<never, never>;
  readonly "ticket-authoring-step-confirming-update": Record<never, never>;
  readonly "ticket-authoring-step-released": Record<never, never>;
  readonly "ticket-authoring-step-starting": Record<never, never>;
  readonly "ticket-authoring-step-updated": Record<never, never>;
  readonly "ticket-authoring-context-no-repository": Record<never, never>;
  readonly "ticket-authoring-context-no-configuration": Record<never, never>;
  readonly "ticket-authoring-context-unknown": Record<never, never>;
  readonly "ticket-authoring-stale": Record<never, never>;
  readonly "ticket-authoring-stale-unread": Record<never, never>;
  readonly "ticket-authoring-project-inactive": Record<never, never>;
  readonly "ticket-authoring-draft-changed": Record<never, never>;
  readonly "ticket-authoring-draft-kept-unsettled": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-draft-kept-unreleased": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-draft-followed-unsettled": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-draft-followed-unreleased": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-draft-unread": Record<never, never>;
  readonly "ticket-authoring-draft-deleted-followed": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-draft-deleted-created": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-ticket-exists": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-release-unfinished": Record<never, never>;
  readonly "ticket-authoring-draft-unsaved": Record<never, never>;
  readonly "ticket-authoring-leave-question": Record<never, never>;
  readonly "ticket-authoring-take-theirs": Record<never, never>;
  readonly "ticket-authoring-keep-mine": Record<never, never>;
  readonly "ticket-authoring-dropped": {
    readonly parts: unknown;
  };
  readonly "ticket-authoring-dropped-repository": {
    readonly repository: unknown;
  };
  readonly "ticket-authoring-dropped-dependency": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-dropped-configuration": {
    readonly configuration: unknown;
  };
  readonly "ticket-authoring-sort-state": Record<never, never>;
  readonly "ticket-authoring-sort-newest": Record<never, never>;
  readonly "ticket-authoring-sort-oldest": Record<never, never>;
  readonly "ticket-authoring-sort-activity": Record<never, never>;
  readonly "ticket-authoring-yaml-unloaded": Record<never, never>;
  readonly "ticket-authoring-yaml-loading": Record<never, never>;
  readonly "ticket-authoring-mode-switch": Record<never, never>;
  readonly "ticket-authoring-mode-form": Record<never, never>;
  readonly "ticket-authoring-mode-yaml": Record<never, never>;
  readonly "ticket-authoring-yaml-stuck": Record<never, never>;
  readonly "ticket-authoring-fold-all": Record<never, never>;
  readonly "ticket-authoring-unfold-all": Record<never, never>;
  readonly "ticket-authoring-expand-references": Record<never, never>;
  readonly "ticket-authoring-collapse-references": Record<never, never>;
  readonly "ticket-authoring-vim-keys": Record<never, never>;
  readonly "ticket-authoring-editor-control-character": Record<never, never>;
  readonly "ticket-authoring-editor-close": Record<never, never>;
  readonly "ticket-authoring-editor-folded-code": Record<never, never>;
  readonly "ticket-authoring-editor-to": Record<never, never>;
  readonly "ticket-authoring-editor-unfold": Record<never, never>;
  readonly "ticket-authoring-editor-fold-line": Record<never, never>;
  readonly "ticket-authoring-editor-unfold-line": Record<never, never>;
  readonly "ticket-authoring-editor-folded-lines": Record<never, never>;
  readonly "ticket-authoring-editor-unfolded-lines": Record<never, never>;
  readonly "ticket-authoring-editor-find": Record<never, never>;
  readonly "ticket-authoring-editor-replace-field": Record<never, never>;
  readonly "ticket-authoring-editor-next": Record<never, never>;
  readonly "ticket-authoring-editor-previous": Record<never, never>;
  readonly "ticket-authoring-editor-all": Record<never, never>;
  readonly "ticket-authoring-editor-match-case": Record<never, never>;
  readonly "ticket-authoring-editor-regexp": Record<never, never>;
  readonly "ticket-authoring-editor-by-word": Record<never, never>;
  readonly "ticket-authoring-editor-replace": Record<never, never>;
  readonly "ticket-authoring-editor-replace-all": Record<never, never>;
  readonly "ticket-authoring-editor-go-to-line": Record<never, never>;
  readonly "ticket-authoring-editor-go": Record<never, never>;
  readonly "ticket-authoring-editor-current-match": Record<never, never>;
  readonly "ticket-authoring-editor-on-line": Record<never, never>;
  readonly "ticket-authoring-editor-replaced-matches": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-editor-replaced-match": {
    readonly line: unknown;
  };
  readonly "ticket-authoring-editor-diagnostics": Record<never, never>;
  readonly "ticket-authoring-editor-no-diagnostics": Record<never, never>;
  readonly "ticket-authoring-editor-completions": Record<never, never>;
  readonly "ticket-authoring-editor-selection-deleted": Record<never, never>;
  readonly "ticket-authoring-ticket-yaml": Record<never, never>;
  readonly "ticket-authoring-problems": Record<never, never>;
  readonly "ticket-authoring-problems-count": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-problem-line": {
    readonly line: unknown;
    readonly message: unknown;
  };
  readonly "ticket-authoring-submit-question": {
    readonly label: unknown;
  };
  readonly "ticket-authoring-restored": Record<never, never>;
  readonly "ticket-authoring-discard": Record<never, never>;
  readonly "ticket-authoring-fragment-ticket": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-workload": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-plan": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-finalizer": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-prompt": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-look-through": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-close": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-edit": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-fragment-edit-text": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-yaml-one-line": Record<never, never>;
  readonly "ticket-authoring-yaml-list": Record<never, never>;
  readonly "ticket-authoring-yaml-member": {
    readonly refusal: unknown;
    readonly members: unknown;
  };
  readonly "ticket-authoring-yaml-merge-by": Record<never, never>;
  readonly "ticket-authoring-yaml-order-as": Record<never, never>;
  readonly "ticket-authoring-yaml-finalize-by": Record<never, never>;
  readonly "ticket-authoring-yaml-kind-names-field": {
    readonly kind: unknown;
    readonly field: unknown;
  };
  readonly "ticket-authoring-yaml-finalization-map": {
    readonly fields: unknown;
  };
  readonly "ticket-authoring-yaml-finalization-fields": {
    readonly fields: unknown;
  };
  readonly "ticket-authoring-yaml-finalization-kind": {
    readonly kinds: unknown;
  };
  readonly "ticket-authoring-yaml-none-target": {
    readonly none: unknown;
  };
  readonly "ticket-authoring-yaml-kind-names-no": {
    readonly kind: unknown;
    readonly field: unknown;
    readonly merge: unknown;
  };
  readonly "ticket-authoring-yaml-name-one": {
    readonly names: unknown;
  };
  readonly "ticket-authoring-yaml-selection-map": {
    readonly fields: unknown;
  };
  readonly "ticket-authoring-yaml-selection-fields": {
    readonly fields: unknown;
  };
  readonly "ticket-authoring-yaml-dependencies": Record<never, never>;
  readonly "ticket-authoring-yaml-dependency": Record<never, never>;
  readonly "ticket-authoring-yaml-dependency-twice": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-yaml-stage-shape": {
    readonly shape: unknown;
  };
  readonly "ticket-authoring-yaml-stages-max": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-yaml-evaluators-max": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-yaml-image-unknown": {
    readonly image: unknown;
  };
  readonly "ticket-authoring-yaml-overrides-shape": Record<never, never>;
  readonly "ticket-authoring-yaml-plain-key": Record<never, never>;
  readonly "ticket-authoring-yaml-override-refused": {
    readonly path: unknown;
    readonly fields: unknown;
  };
  readonly "ticket-authoring-yaml-workloads-shape": Record<never, never>;
  readonly "ticket-authoring-yaml-workload-key": Record<never, never>;
  readonly "ticket-authoring-yaml-plans-shape": Record<never, never>;
  readonly "ticket-authoring-yaml-plan-unknown": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-yaml-no-key": {
    readonly key: unknown;
  };
  readonly "ticket-authoring-yaml-keys": {
    readonly shape: unknown;
  };
  readonly "ticket-authoring-workload-unknown": {
    readonly name: unknown;
  };
  readonly "ticket-authoring-workload-unmapped": Record<never, never>;
  readonly "ticket-authoring-workload-unplaced": Record<never, never>;
  readonly "ticket-authoring-workload-removed": {
    readonly field: unknown;
  };
  readonly "ticket-authoring-workload-refused": Record<never, never>;
  readonly "ticket-authoring-hint-images": {
    readonly bound: unknown;
  };
  readonly "ticket-authoring-hint-finalization": {
    readonly merge: unknown;
  };
  readonly "ticket-authoring-hint-dependencies": Record<never, never>;
  readonly "ticket-authoring-dependency-candidate": {
    readonly ticket: unknown;
  };
  readonly "ticket-authoring-hint-program": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-hint-overrides": {
    readonly fields: unknown;
  };
  readonly "ticket-authoring-hint-selection": {
    readonly work: unknown;
    readonly evaluation: unknown;
    readonly finalization: unknown;
    readonly configuration: unknown;
    readonly pinned: unknown;
    readonly latest: unknown;
  };
  readonly "ticket-authoring-hint-workloads": Record<never, never>;
  readonly "ticket-authoring-hint-plans": Record<never, never>;
  readonly "ticket-authoring-hint-selection-work": Record<never, never>;
  readonly "ticket-authoring-hint-selection-evaluation": Record<never, never>;
  readonly "ticket-authoring-hint-selection-finalization": Record<never, never>;
  readonly "ticket-authoring-hint-selection-revision": Record<never, never>;
  readonly "ticket-authoring-hint-kind": Record<never, never>;
  readonly "ticket-authoring-hint-mode": {
    readonly merge: unknown;
  };
  readonly "ticket-authoring-hint-policy": {
    readonly merge: unknown;
  };
  readonly "ticket-authoring-hint-evaluators": {
    readonly count: unknown;
  };
  readonly "ticket-authoring-skeleton-default": {
    readonly default: unknown;
  };
  readonly "ticket-authoring-skeleton-in-place": {
    readonly field: unknown;
  };
  readonly "ticket-authoring-skeleton-approvers": {
    readonly developer: unknown;
    readonly admin: unknown;
  };
  readonly "ticket-authoring-placeholder-setup": Record<never, never>;
  readonly "ticket-authoring-placeholder-path": Record<never, never>;
  readonly "ticket-authoring-placeholder-content": Record<never, never>;
  readonly "ticket-authoring-placeholder-tool": Record<never, never>;
  readonly "ticket-authoring-placeholder-credential": Record<never, never>;
  readonly "ticket-authoring-placeholder-motivation": Record<never, never>;
  readonly "ticket-authoring-placeholder-done": Record<never, never>;
  readonly "ticket-authoring-placeholder-constraint": Record<never, never>;
  readonly "ticket-authoring-placeholder-principal": Record<never, never>;
  readonly "ticket-authoring-placeholder-instructions": Record<never, never>;
  readonly "ticket-authoring-workload-runner": Record<never, never>;
  readonly "ticket-authoring-workload-purpose": {
    readonly default: unknown;
  };
  readonly "ticket-authoring-workload-prompt": {
    readonly path: unknown;
    readonly text: unknown;
  };
  readonly "ticket-authoring-workload-path": Record<never, never>;
  readonly "ticket-authoring-workload-text": Record<never, never>;
  readonly "ticket-authoring-workload-worker": Record<never, never>;
  readonly "ticket-authoring-workload-mode": {
    readonly container: unknown;
    readonly capability: unknown;
  };
  readonly "ticket-authoring-workload-type": Record<never, never>;
  readonly "ticket-authoring-workload-agent": Record<never, never>;
  readonly "ticket-authoring-workload-model": Record<never, never>;
  readonly "ticket-authoring-workload-effort": Record<never, never>;
  readonly "ticket-authoring-workload-arguments": Record<never, never>;
  readonly "ticket-authoring-workload-setup": Record<never, never>;
  readonly "ticket-authoring-workload-files": Record<never, never>;
  readonly "ticket-authoring-workload-authority": Record<never, never>;
  readonly "ticket-authoring-workload-tools": Record<never, never>;
  readonly "ticket-authoring-workload-credentials": Record<never, never>;
  readonly "ticket-authoring-workload-network": Record<never, never>;
  readonly "ticket-authoring-workload-filesystem": Record<never, never>;
  readonly "ticket-authoring-workload-may-complete": Record<never, never>;
  readonly "ticket-authoring-workload-framing": {
    readonly framing: unknown;
  };
  readonly "ticket-authoring-workload-practices": Record<never, never>;
  readonly "ticket-authoring-workload-brief": Record<never, never>;
  readonly "ticket-authoring-workload-commands": Record<never, never>;
  readonly "ticket-authoring-workload-reevaluate": {
    readonly default: unknown;
  };
  readonly "ticket-authoring-workload-image": Record<never, never>;
  readonly "ticket-authoring-workload-execution": Record<never, never>;
  readonly "ticket-authoring-workload-operating-system": Record<never, never>;
  readonly "ticket-authoring-workload-architecture": Record<never, never>;
  readonly "ticket-authoring-workload-capabilities": {
    readonly token: unknown;
  };
  readonly "ticket-authoring-workload-resources": Record<never, never>;
  readonly "ticket-authoring-workload-cpus": Record<never, never>;
  readonly "ticket-authoring-workload-memory": Record<never, never>;
  readonly "ticket-authoring-workload-approvers": {
    readonly developer: unknown;
    readonly admin: unknown;
  };
  readonly "ticket-authoring-workload-instructions": Record<never, never>;
}
