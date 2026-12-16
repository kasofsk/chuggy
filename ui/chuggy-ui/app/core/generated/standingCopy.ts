export interface StandingCopy {
  readonly "standing-pending": Record<never, never>;
  readonly "standing-work": Record<never, never>;
  readonly "standing-evaluation": Record<never, never>;
  readonly "standing-finalization": Record<never, never>;
  readonly "standing-done": Record<never, never>;
  readonly "standing-escalated": Record<never, never>;
  readonly "standing-revoked": Record<never, never>;
  readonly "standing-ready": Record<never, never>;
  readonly "standing-blocked": Record<never, never>;
  readonly "standing-draft": Record<never, never>;
}
