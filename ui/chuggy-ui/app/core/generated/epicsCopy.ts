export interface EpicsCopy {
  readonly "epics-title": Record<never, never>;
  readonly "epics-page-title": Record<never, never>;
  readonly "epics-none": Record<never, never>;
  readonly "epics-none-matching": Record<never, never>;
  readonly "epics-not-found": Record<never, never>;
  readonly "epics-search": Record<never, never>;
  readonly "epics-search-placeholder": Record<never, never>;
  readonly "epics-show-more": Record<never, never>;
  readonly "epics-reload": Record<never, never>;
  readonly "epics-chip-number": {
    readonly epic: unknown;
  };
  readonly "epics-chip-archived": Record<never, never>;
  readonly "epics-chip-name": {
    readonly epic: unknown;
    readonly title: unknown;
  };
  readonly "epics-chip-name-archived": {
    readonly epic: unknown;
    readonly title: unknown;
  };
  readonly "epics-status-empty": Record<never, never>;
  readonly "epics-status-not-started": Record<never, never>;
  readonly "epics-status-in-progress": Record<never, never>;
  readonly "epics-status-attention": Record<never, never>;
  readonly "epics-status-done": Record<never, never>;
  readonly "epics-progress-none": Record<never, never>;
  readonly "epics-progress": {
    readonly done: unknown;
    readonly total: unknown;
  };
  readonly "epics-progress-said-running": {
    readonly count: unknown;
  };
  readonly "epics-progress-said-escalated": {
    readonly count: unknown;
  };
  readonly "epics-progress-done": Record<never, never>;
  readonly "epics-progress-running": Record<never, never>;
  readonly "epics-progress-escalated": Record<never, never>;
  readonly "epics-progress-pending": Record<never, never>;
  readonly "epics-progress-key": Record<never, never>;
  readonly "epics-visibility": Record<never, never>;
  readonly "epics-visibility-active": Record<never, never>;
  readonly "epics-visibility-archived": Record<never, never>;
  readonly "epics-visibility-all": Record<never, never>;
  readonly "epics-sort": Record<never, never>;
  readonly "epics-sort-newest": Record<never, never>;
  readonly "epics-sort-oldest": Record<never, never>;
  readonly "epics-sort-title": Record<never, never>;
  readonly "epics-field-title": Record<never, never>;
  readonly "epics-field-summary": Record<never, never>;
  readonly "epics-field-summary-count": {
    readonly count: unknown;
    readonly most: unknown;
  };
  readonly "epics-field-description": Record<never, never>;
  readonly "epics-field-description-format": Record<never, never>;
  readonly "epics-faults-label": Record<never, never>;
  readonly "epics-tabs-label": Record<never, never>;
  readonly "epics-tab-overview": Record<never, never>;
  readonly "epics-tab-tickets": Record<never, never>;
  readonly "epics-tab-graph": Record<never, never>;
  readonly "epics-tab-history": Record<never, never>;
  readonly "epics-new-ticket": Record<never, never>;
  readonly "epics-menu-label": Record<never, never>;
  readonly "epics-copy-link": Record<never, never>;
  readonly "epics-copy-link-copied": Record<never, never>;
  readonly "epics-archive": Record<never, never>;
  readonly "epics-archive-title": Record<never, never>;
  readonly "epics-archive-body": Record<never, never>;
  readonly "epics-reactivate": Record<never, never>;
  readonly "epics-reactivate-title": Record<never, never>;
  readonly "epics-reactivate-body": Record<never, never>;
  readonly "epics-archived-toast": {
    readonly epic: unknown;
  };
  readonly "epics-reactivated-toast": {
    readonly epic: unknown;
  };
  readonly "epics-note-attention": Record<never, never>;
  readonly "epics-note-attention-escalated": Record<never, never>;
  readonly "epics-overview-description": Record<never, never>;
  readonly "epics-overview-no-description": Record<never, never>;
  readonly "epics-overview-running": Record<never, never>;
  readonly "epics-overview-next": Record<never, never>;
  readonly "epics-overview-none": Record<never, never>;
  readonly "epics-overview-after": {
    readonly tickets: unknown;
  };
  readonly "epics-overview-graph": Record<never, never>;
  readonly "epics-overview-graph-open": Record<never, never>;
  readonly "epics-overview-details": Record<never, never>;
  readonly "epics-overview-outside": Record<never, never>;
  readonly "epics-overview-revision": Record<never, never>;
  readonly "epics-overview-updated": Record<never, never>;
  readonly "epics-tickets-none": Record<never, never>;
  readonly "epics-tickets-filter": Record<never, never>;
  readonly "epics-tickets-no-match": Record<never, never>;
  readonly "epics-tickets-running": Record<never, never>;
  readonly "epics-tickets-group": {
    readonly word: unknown;
    readonly count: unknown;
  };
  readonly "epics-tickets-group-count": {
    readonly count: unknown;
  };
  readonly "epics-tickets-after": Record<never, never>;
  readonly "epics-tickets-blocks": {
    readonly count: unknown;
  };
  readonly "epics-tickets-menu": {
    readonly ticket: unknown;
  };
  readonly "epics-tickets-remove": Record<never, never>;
  readonly "epics-tickets-add": Record<never, never>;
  readonly "epics-tickets-add-search": Record<never, never>;
  readonly "epics-tickets-add-none": Record<never, never>;
  readonly "epics-tickets-add-member": Record<never, never>;
  readonly "epics-tickets-add-chosen": {
    readonly count: unknown;
  };
  readonly "epics-graph-empty": Record<never, never>;
  readonly "epics-graph-loading": Record<never, never>;
  readonly "epics-graph-failed": Record<never, never>;
  readonly "epics-graph-as-list": Record<never, never>;
  readonly "epics-graph-outside-shown": {
    readonly count: unknown;
  };
  readonly "epics-graph-label": Record<never, never>;
  readonly "epics-graph-key": Record<never, never>;
  readonly "epics-graph-key-done": Record<never, never>;
  readonly "epics-graph-key-running": Record<never, never>;
  readonly "epics-graph-key-ready": Record<never, never>;
  readonly "epics-graph-key-blocked": Record<never, never>;
  readonly "epics-graph-key-escalated": Record<never, never>;
  readonly "epics-graph-chain": Record<never, never>;
  readonly "epics-graph-layer": {
    readonly layer: unknown;
    readonly done: unknown;
    readonly count: unknown;
  };
  readonly "epics-graph-done": {
    readonly done: unknown;
    readonly count: unknown;
  };
  readonly "epics-card-untitled": Record<never, never>;
  readonly "epics-card-outside-tag": Record<never, never>;
  readonly "epics-card": {
    readonly ticket: unknown;
    readonly title: unknown;
    readonly state: unknown;
    readonly count: unknown;
    readonly done: unknown;
  };
  readonly "epics-card-outside": {
    readonly ticket: unknown;
    readonly title: unknown;
    readonly state: unknown;
    readonly count: unknown;
    readonly done: unknown;
  };
  readonly "epics-side-label": Record<never, never>;
  readonly "epics-side-summary": Record<never, never>;
  readonly "epics-side-layer": {
    readonly layer: unknown;
    readonly layers: unknown;
  };
  readonly "epics-side-step": {
    readonly step: unknown;
    readonly steps: unknown;
  };
  readonly "epics-side-depends-on": Record<never, never>;
  readonly "epics-side-blocks": Record<never, never>;
  readonly "epics-side-none": Record<never, never>;
  readonly "epics-side-open": Record<never, never>;
  readonly "epics-side-dispatch": Record<never, never>;
  readonly "epics-sheet-ticket": {
    readonly ticket: unknown;
    readonly title: unknown;
    readonly state: unknown;
  };
  readonly "epics-show-older": Record<never, never>;
  readonly "epics-revisions-label": Record<never, never>;
  readonly "epics-revision": {
    readonly revision: unknown;
  };
  readonly "epics-history-revisions": {
    readonly from: unknown;
    readonly to: unknown;
  };
  readonly "epics-history-count": {
    readonly count: unknown;
  };
  readonly "epics-history-each": {
    readonly revision: unknown;
    readonly change: unknown;
  };
  readonly "epics-history-show-each": Record<never, never>;
  readonly "epics-history-created": Record<never, never>;
  readonly "epics-history-saved": Record<never, never>;
  readonly "epics-history-added": {
    readonly tickets: unknown;
  };
  readonly "epics-history-removed": {
    readonly tickets: unknown;
  };
  readonly "epics-history-edited": {
    readonly fields: unknown;
  };
  readonly "epics-history-field-title": Record<never, never>;
  readonly "epics-history-field-summary": Record<never, never>;
  readonly "epics-history-field-description": Record<never, never>;
  readonly "epics-history-archived": Record<never, never>;
  readonly "epics-history-reactivated": Record<never, never>;
  readonly "epics-history-list": {
    readonly first: unknown;
    readonly rest: unknown;
  };
  readonly "epics-history-also": {
    readonly first: unknown;
    readonly rest: unknown;
  };
  readonly "epics-edit": Record<never, never>;
  readonly "epics-edit-save": Record<never, never>;
  readonly "epics-saved-toast": {
    readonly epic: unknown;
  };
  readonly "epics-leave-question": Record<never, never>;
  readonly "epics-fault-title-empty": Record<never, never>;
  readonly "epics-fault-title-long": Record<never, never>;
  readonly "epics-fault-summary-long": Record<never, never>;
  readonly "epics-fault-not-tickets": {
    readonly words: unknown;
  };
  readonly "epics-refusal-stale": Record<never, never>;
  readonly "epics-refusal-archived": Record<never, never>;
  readonly "epics-refusal-many-tickets": Record<never, never>;
  readonly "epics-refusal-large": Record<never, never>;
  readonly "epics-refusal-absent": Record<never, never>;
  readonly "epics-refusal-unknown-tickets": Record<never, never>;
  readonly "epics-refusal-unknown-tickets-named": {
    readonly tickets: unknown;
  };
  readonly "epics-refusal-refused": Record<never, never>;
  readonly "epics-refusal-unsaved": Record<never, never>;
  readonly "epics-draft-missing": Record<never, never>;
  readonly "epics-draft-archived": Record<never, never>;
  readonly "epics-draft-full": Record<never, never>;
}
