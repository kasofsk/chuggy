export interface PanelCopy {
  readonly "panel-loading": Record<never, never>;
  readonly "panel-retry": Record<never, never>;
  readonly "panel-not-updated": Record<never, never>;
  readonly "panel-freshness-unknown": Record<never, never>;
  readonly "panel-freshness-ago": {
    readonly ago: unknown;
  };
}
