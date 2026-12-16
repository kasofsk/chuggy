export interface DraftsCopy {
  readonly "drafts-heading": {
    readonly ticket: unknown;
  };
  readonly "drafts-behind": {
    readonly ticket: unknown;
  };
  readonly "drafts-behind-choice": Record<never, never>;
  readonly "drafts-closed-released": {
    readonly ticket: unknown;
  };
  readonly "drafts-closed-deleted": {
    readonly ticket: unknown;
  };
}
