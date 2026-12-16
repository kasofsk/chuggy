export interface RunnersCopy {
  readonly "runners-title": Record<never, never>;
  readonly "runners-col-runner": Record<never, never>;
  readonly "runners-col-version": Record<never, never>;
  readonly "runners-col-registered": Record<never, never>;
  readonly "runners-col-last-polled": Record<never, never>;
  readonly "runners-col-status": Record<never, never>;
  readonly "runners-col-remove": Record<never, never>;
  readonly "runners-more": Record<never, never>;
  readonly "runners-add": Record<never, never>;
  readonly "runners-register": Record<never, never>;
  readonly "runners-done": Record<never, never>;
  readonly "runners-remove": Record<never, never>;
  readonly "runners-never": Record<never, never>;
  readonly "runners-standing-none": Record<never, never>;
  readonly "runners-standing-offline": Record<never, never>;
  readonly "runners-standing-live": Record<never, never>;
  readonly "runners-route-hosted": Record<never, never>;
  readonly "runners-route-pool": Record<never, never>;
  readonly "runners-source-override": Record<never, never>;
  readonly "runners-source-project": Record<never, never>;
  readonly "runners-source-default": Record<never, never>;
  readonly "runners-short-none": Record<never, never>;
  readonly "runners-short-offline": Record<never, never>;
  readonly "runners-chat-host-none": Record<never, never>;
  readonly "runners-chat-host-offline": Record<never, never>;
  readonly "runners-personal-link": Record<never, never>;
  readonly "runners-version-named": {
    readonly package: unknown;
    readonly version: unknown;
  };
  readonly "runners-version-outdated": Record<never, never>;
  readonly "runners-version-available": {
    readonly version: unknown;
  };
  readonly "runners-ask-aria": Record<never, never>;
  readonly "runners-ask-machine": Record<never, never>;
  readonly "runners-ask-host": Record<never, never>;
  readonly "runners-ask-host-about": Record<never, never>;
  readonly "runners-ask-capabilities": Record<never, never>;
  readonly "runners-ask-capabilities-about": {
    readonly example: unknown;
  };
  readonly "runners-ask-advanced": Record<never, never>;
  readonly "runners-ask-create": Record<never, never>;
  readonly "runners-package-linux": Record<never, never>;
  readonly "runners-package-darwin": Record<never, never>;
  readonly "runners-package-needs-linux": Record<never, never>;
  readonly "runners-package-needs-darwin": Record<never, never>;
  readonly "runners-capability-refused": {
    readonly capability: unknown;
    readonly fault: unknown;
  };
  readonly "runners-capability-too-long": {
    readonly chars: unknown;
  };
  readonly "runners-capability-start": Record<never, never>;
  readonly "runners-capability-characters": Record<never, never>;
  readonly "runners-capability-detected": {
    readonly capability: unknown;
  };
  readonly "runners-capability-twice": Record<never, never>;
  readonly "runners-steps-install": Record<never, never>;
  readonly "runners-steps-register": Record<never, never>;
  readonly "runners-steps-copy-install": Record<never, never>;
  readonly "runners-steps-copy-register": Record<never, never>;
  readonly "runners-steps-expires": Record<never, never>;
  readonly "runners-register-line-about": Record<never, never>;
  readonly "runners-register-by-hand": Record<never, never>;
  readonly "runners-register-project": Record<never, never>;
  readonly "runners-personal-title": Record<never, never>;
  readonly "runners-personal-withheld": Record<never, never>;
  readonly "runners-personal-count": {
    readonly count: unknown;
  };
  readonly "runners-personal-about": Record<never, never>;
  readonly "runners-personal-limit": Record<never, never>;
  readonly "runners-personal-remove-named": {
    readonly short: unknown;
  };
  readonly "runners-personal-remove-question": {
    readonly short: unknown;
  };
  readonly "runners-personal-removal-last": {
    readonly short: unknown;
  };
  readonly "runners-personal-removal": {
    readonly short: unknown;
  };
  readonly "runners-personal-projects": Record<never, never>;
  readonly "runners-personal-projects-about": Record<never, never>;
  readonly "runners-personal-projects-none": Record<never, never>;
  readonly "runners-personal-project-col": Record<never, never>;
  readonly "runners-personal-project-add": Record<never, never>;
  readonly "runners-personal-project-remove": {
    readonly project: unknown;
  };
  readonly "runners-personal-project-priority-col": Record<never, never>;
  readonly "runners-personal-project-priority": {
    readonly project: unknown;
  };
  readonly "runners-personal-project-priority-high": Record<never, never>;
  readonly "runners-personal-project-priority-normal": Record<never, never>;
  readonly "runners-personal-project-priority-low": Record<never, never>;
  readonly "runners-personal-project-waiting-col": Record<never, never>;
  readonly "runners-personal-project-waiting-more": {
    readonly count: unknown;
  };
  readonly "runners-personal-running-col": Record<never, never>;
  readonly "runners-personal-running-idle": Record<never, never>;
  readonly "runners-personal-running-ticket": {
    readonly project: unknown;
    readonly ticket: unknown;
  };
  readonly "runners-personal-running-work": {
    readonly cycle: unknown;
  };
  readonly "runners-personal-running-evaluation": {
    readonly stage: unknown;
    readonly cycle: unknown;
  };
  readonly "runners-personal-paused": Record<never, never>;
  readonly "runners-personal-usage": Record<never, never>;
  readonly "runners-chat-host-title": Record<never, never>;
  readonly "runners-chat-host-about": Record<never, never>;
  readonly "runners-chat-host-register": Record<never, never>;
  readonly "runners-chat-host-empty": Record<never, never>;
  readonly "runners-chat-host-remove-named": {
    readonly short: unknown;
  };
  readonly "runners-chat-host-remove-question": {
    readonly short: unknown;
  };
  readonly "runners-chat-host-removal": {
    readonly short: unknown;
  };
  readonly "runners-chat-host-replaces": {
    readonly short: unknown;
  };
  readonly "runners-chat-host-threads": {
    readonly capabilities: unknown;
  };
  readonly "runners-chat-host-threads-whole": Record<never, never>;
  readonly "runners-member-label": Record<never, never>;
  readonly "runners-member-question": {
    readonly name: unknown;
  };
  readonly "runners-member-confirm": Record<never, never>;
  readonly "runners-member-line": Record<never, never>;
  readonly "runners-member-remove": Record<never, never>;
  readonly "runners-member-removed": Record<never, never>;
  readonly "runners-member-none": Record<never, never>;
  readonly "runners-wait-waiting": Record<never, never>;
  readonly "runners-wait-offline": Record<never, never>;
  readonly "runners-wait-unable": Record<never, never>;
  readonly "runners-wait-room": {
    readonly free: unknown;
    readonly needed: unknown;
  };
  readonly "runners-placement-title": Record<never, never>;
  readonly "runners-placement-about": Record<never, never>;
  readonly "runners-placement-col-kind": Record<never, never>;
  readonly "runners-placement-col-runs-on": Record<never, never>;
  readonly "runners-placement-col-set-by": Record<never, never>;
  readonly "runners-placement-col-runner": Record<never, never>;
  readonly "runners-placement-work": Record<never, never>;
  readonly "runners-placement-evaluation": Record<never, never>;
  readonly "runners-placement-chat": Record<never, never>;
  readonly "runners-placement-saved": Record<never, never>;
  readonly "runners-placement-landed": Record<never, never>;
  readonly "runners-placement-unhosted": Record<never, never>;
}
