export interface ContextCopy {
  readonly "context-title": Record<never, never>;
  readonly "context-open": Record<never, never>;
  readonly "context-close": Record<never, never>;
  readonly "context-view-label": Record<never, never>;
  readonly "context-window-title": Record<never, never>;
  readonly "context-at": {
    readonly unit: unknown;
    readonly at: unknown;
  };
  readonly "context-at-unread": {
    readonly at: unknown;
  };
  readonly "context-used-of": {
    readonly window: unknown;
  };
  readonly "context-used-alone": Record<never, never>;
  readonly "context-compacts-at": {
    readonly tokens: unknown;
  };
  readonly "context-bar-label": Record<never, never>;
  readonly "context-col-category": Record<never, never>;
  readonly "context-col-tokens": Record<never, never>;
  readonly "context-col-share": Record<never, never>;
  readonly "context-col-file": Record<never, never>;
  readonly "context-col-bytes": Record<never, never>;
  readonly "context-col-tool": Record<never, never>;
  readonly "context-col-calls": Record<never, never>;
  readonly "context-category-system-prompt": Record<never, never>;
  readonly "context-category-system-tools": Record<never, never>;
  readonly "context-category-mcp-tools": Record<never, never>;
  readonly "context-category-memory-files": Record<never, never>;
  readonly "context-category-skills": Record<never, never>;
  readonly "context-category-agents": Record<never, never>;
  readonly "context-category-messages": Record<never, never>;
  readonly "context-category-free": Record<never, never>;
  readonly "context-category-buffer": Record<never, never>;
  readonly "context-category-deferred": Record<never, never>;
  readonly "context-category-used": Record<never, never>;
  readonly "context-category-window": Record<never, never>;
  readonly "context-not-recorded": Record<never, never>;
  readonly "context-unloaded": Record<never, never>;
  readonly "context-growth-title": Record<never, never>;
  readonly "context-per-call": Record<never, never>;
  readonly "context-per-turn": Record<never, never>;
  readonly "context-peak": Record<never, never>;
  readonly "context-calls": Record<never, never>;
  readonly "context-turns": Record<never, never>;
  readonly "context-compactions": Record<never, never>;
  readonly "context-cache-read": Record<never, never>;
  readonly "context-none": Record<never, never>;
  readonly "context-subagents-none": Record<never, never>;
  readonly "context-subagent-calls": {
    readonly count: unknown;
  };
  readonly "context-compactions-at": {
    readonly tokens: unknown;
  };
  readonly "context-compactions-after": {
    readonly unit: unknown;
    readonly at: unknown;
  };
  readonly "context-threshold-unrecorded": Record<never, never>;
  readonly "context-cache-share": {
    readonly share: unknown;
  };
  readonly "context-legend-context": Record<never, never>;
  readonly "context-legend-main": Record<never, never>;
  readonly "context-legend-subagent": Record<never, never>;
  readonly "context-legend-threshold": Record<never, never>;
  readonly "context-legend-compaction": Record<never, never>;
  readonly "context-compacted": {
    readonly before: unknown;
    readonly after: unknown;
  };
  readonly "context-compacted-from": {
    readonly before: unknown;
  };
  readonly "context-chart-label": Record<never, never>;
  readonly "context-tokens": {
    readonly tokens: unknown;
  };
  readonly "context-point-moved": {
    readonly moved: unknown;
    readonly growth: unknown;
    readonly unit: unknown;
    readonly previous: unknown;
  };
  readonly "context-point-subagent": Record<never, never>;
  readonly "context-growth-none": Record<never, never>;
  readonly "context-growth-none-turns": Record<never, never>;
  readonly "context-inputs-title": Record<never, never>;
  readonly "context-snapshot": Record<never, never>;
  readonly "context-brief": Record<never, never>;
  readonly "context-characters": Record<never, never>;
  readonly "context-show": Record<never, never>;
  readonly "context-hide": Record<never, never>;
  readonly "context-instructions": Record<never, never>;
  readonly "context-settings": Record<never, never>;
  readonly "context-files-other": Record<never, never>;
  readonly "context-file-unkept": Record<never, never>;
  readonly "context-tools": Record<never, never>;
  readonly "context-mcp-servers": Record<never, never>;
  readonly "context-skills": Record<never, never>;
  readonly "context-agents": Record<never, never>;
  readonly "context-plugins": Record<never, never>;
  readonly "context-deferred-count": {
    readonly tokens: unknown;
  };
  readonly "context-brief-none": Record<never, never>;
  readonly "context-inputs-none": Record<never, never>;
  readonly "context-appended-prompt": Record<never, never>;
  readonly "context-thread-seed": Record<never, never>;
  readonly "context-heaviest-title": Record<never, never>;
  readonly "context-heaviest-calls": {
    readonly count: unknown;
  };
  readonly "context-results": {
    readonly count: unknown;
  };
  readonly "context-results-latest": {
    readonly count: unknown;
  };
  readonly "context-by-tool": Record<never, never>;
  readonly "context-largest": Record<never, never>;
  readonly "context-share-estimated": Record<never, never>;
  readonly "context-share-exact": Record<never, never>;
  readonly "context-share-unweighed": Record<never, never>;
  readonly "context-results-unasked": {
    readonly count: unknown;
  };
  readonly "context-bytes": Record<never, never>;
  readonly "context-growth-into": {
    readonly tokens: unknown;
  };
  readonly "context-largest-subagent": Record<never, never>;
  readonly "context-heaviest-none": Record<never, never>;
  readonly "context-subject-run": Record<never, never>;
  readonly "context-subject-session": Record<never, never>;
}
