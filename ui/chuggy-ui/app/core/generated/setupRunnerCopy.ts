export interface SetupRunnerCopy {
  readonly "setup-runner-unchanged": Record<never, never>;
  readonly "setup-runner-picked-up": Record<never, never>;
  readonly "setup-runner-unknown": Record<never, never>;
  readonly "setup-runner-when-try-again": Record<never, never>;
  readonly "setup-runner-when-look-again": Record<never, never>;
  readonly "setup-runner-when-elsewhere": Record<never, never>;
  readonly "setup-runner-versioned": {
    readonly program: unknown;
    readonly version: unknown;
  };
  readonly "setup-runner-rule": {
    readonly command: unknown;
    readonly when: unknown;
  };
  readonly "setup-runner-rule-credential": {
    readonly token: unknown;
    readonly apiKey: unknown;
    readonly when: unknown;
  };
  readonly "setup-runner-rule-elsewhere": {
    readonly line: unknown;
  };
  readonly "setup-runner-rule-chat-host": {
    readonly flag: unknown;
    readonly no: unknown;
    readonly yes: unknown;
  };
  readonly "setup-runner-claude-subscription": Record<never, never>;
  readonly "setup-runner-claude-subscription-made": Record<never, never>;
  readonly "setup-runner-claude-api-key": Record<never, never>;
  readonly "setup-runner-claude-api-key-made": Record<never, never>;
  readonly "setup-runner-claude-bedrock": Record<never, never>;
  readonly "setup-runner-claude-bedrock-made": Record<never, never>;
  readonly "setup-runner-claude-vertex": Record<never, never>;
  readonly "setup-runner-claude-vertex-made": Record<never, never>;
  readonly "setup-runner-claude-foundry": Record<never, never>;
  readonly "setup-runner-claude-foundry-made": Record<never, never>;
  readonly "setup-runner-claude-kept": Record<never, never>;
  readonly "setup-runner-claude-saved": {
    readonly made: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-claude-saved-profile": {
    readonly path: unknown;
    readonly profile: unknown;
  };
  readonly "setup-runner-note-engine": {
    readonly engine: unknown;
  };
  readonly "setup-runner-note-package": {
    readonly versioned: unknown;
    readonly command: unknown;
  };
  readonly "setup-runner-note-outdated": {
    readonly versioned: unknown;
    readonly command: unknown;
    readonly least: unknown;
  };
  readonly "setup-runner-note-outdated-unread": {
    readonly versioned: unknown;
    readonly command: unknown;
    readonly least: unknown;
  };
  readonly "setup-runner-note-installed": {
    readonly versioned: unknown;
    readonly command: unknown;
  };
  readonly "setup-runner-note-installed-kept": {
    readonly versioned: unknown;
    readonly command: unknown;
    readonly kept: unknown;
    readonly where: unknown;
  };
  readonly "setup-runner-note-settings": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-settings-written": {
    readonly path: unknown;
    readonly engine: unknown;
  };
  readonly "setup-runner-note-chat-settings-written": {
    readonly path: unknown;
    readonly sessions: unknown;
    readonly each: unknown;
    readonly total: unknown;
  };
  readonly "setup-runner-note-login": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-note-credential-placed": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-note-personal": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-personal-gone": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-personal-registered": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-given": {
    readonly project: unknown;
  };
  readonly "setup-runner-note-given-now": {
    readonly project: unknown;
  };
  readonly "setup-runner-note-checked": Record<never, never>;
  readonly "setup-runner-note-checked-warned": {
    readonly warned: unknown;
  };
  readonly "setup-runner-note-unit": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-unit-written": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-server-found": {
    readonly project: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-note-server-added": {
    readonly project: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-note-colima": {
    readonly start: unknown;
  };
  readonly "setup-runner-note-linger": Record<never, never>;
  readonly "setup-runner-note-linger-on": Record<never, never>;
  readonly "setup-runner-note-linger-on-unread": Record<never, never>;
  readonly "setup-runner-note-running": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-enabled": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-started": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-restarted": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-project-live": {
    readonly project: unknown;
  };
  readonly "setup-runner-note-hosted": {
    readonly project: unknown;
  };
  readonly "setup-runner-note-chat-host": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-chat-host-gone": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-chat-host-registered": {
    readonly path: unknown;
  };
  readonly "setup-runner-note-chat-host-replaced": {
    readonly path: unknown;
    readonly short: unknown;
  };
  readonly "setup-runner-note-chat-checked": Record<never, never>;
  readonly "setup-runner-note-chat-checked-warned": {
    readonly warned: unknown;
  };
  readonly "setup-runner-note-chat-unit": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-chat-unit-written": {
    readonly unit: unknown;
  };
  readonly "setup-runner-note-chat-host-live": {
    readonly project: unknown;
  };
  readonly "setup-runner-note-chat-host-live-workspace": {
    readonly workspace: unknown;
  };
  readonly "setup-runner-note-chat-host-elsewhere": {
    readonly project: unknown;
  };
  readonly "setup-runner-engine-docker": Record<never, never>;
  readonly "setup-runner-engine-podman": Record<never, never>;
  readonly "setup-runner-engine-absent": {
    readonly engine: unknown;
  };
  readonly "setup-runner-engine-silent": {
    readonly engine: unknown;
  };
  readonly "setup-runner-engine-each": {
    readonly one: unknown;
    readonly other: unknown;
  };
  readonly "setup-runner-engines-one": {
    readonly engine: unknown;
  };
  readonly "setup-runner-engines-nor": {
    readonly one: unknown;
    readonly other: unknown;
  };
  readonly "setup-runner-engines-neither": {
    readonly engines: unknown;
  };
  readonly "setup-runner-engine-needs-password": Record<never, never>;
  readonly "setup-runner-engineless-tell": {
    readonly none: unknown;
  };
  readonly "setup-runner-engineless-colima-tell": {
    readonly start: unknown;
  };
  readonly "setup-runner-engineless-when": Record<never, never>;
  readonly "setup-runner-docker-why": {
    readonly job: unknown;
    readonly who: unknown;
  };
  readonly "setup-runner-docker-who": {
    readonly user: unknown;
  };
  readonly "setup-runner-docker-who-unnumbered": Record<never, never>;
  readonly "setup-runner-docker-podman-instead": Record<never, never>;
  readonly "setup-runner-docker-only": {
    readonly job: unknown;
  };
  readonly "setup-runner-docker-named-found": {
    readonly settings: unknown;
    readonly job: unknown;
  };
  readonly "setup-runner-docker-named-state": {
    readonly settings: unknown;
  };
  readonly "setup-runner-docker-named-mend": Record<never, never>;
  readonly "setup-runner-docker-named-when": {
    readonly settings: unknown;
  };
  readonly "setup-runner-docker-podmanless-found": {
    readonly none: unknown;
    readonly job: unknown;
  };
  readonly "setup-runner-docker-podmanless-state": {
    readonly none: unknown;
  };
  readonly "setup-runner-docker-podmanless-mend": Record<never, never>;
  readonly "setup-runner-docker-podmanless-when": Record<never, never>;
  readonly "setup-runner-docker-tell": {
    readonly why: unknown;
    readonly state: unknown;
    readonly mend: unknown;
  };
  readonly "setup-runner-read-work": Record<never, never>;
  readonly "setup-runner-read-threads": Record<never, never>;
  readonly "setup-runner-read-personal": Record<never, never>;
  readonly "setup-runner-read-permit": Record<never, never>;
  readonly "setup-runner-read-chat": Record<never, never>;
  readonly "setup-runner-unread-refused-found": {
    readonly project: unknown;
    readonly what: unknown;
  };
  readonly "setup-runner-unread-refused-tell": {
    readonly project: unknown;
    readonly left: unknown;
  };
  readonly "setup-runner-unread-refused-workspace-tell": {
    readonly workspace: unknown;
    readonly what: unknown;
    readonly left: unknown;
  };
  readonly "setup-runner-unread-refused-when": Record<never, never>;
  readonly "setup-runner-unread-found": {
    readonly project: unknown;
    readonly what: unknown;
    readonly outcome: unknown;
  };
  readonly "setup-runner-unread-tell": Record<never, never>;
  readonly "setup-runner-serviceless-found": {
    readonly command: unknown;
  };
  readonly "setup-runner-serviceless-tell": {
    readonly guide: unknown;
  };
  readonly "setup-runner-settings-unread-found": {
    readonly path: unknown;
  };
  readonly "setup-runner-settings-unread-tell": {
    readonly path: unknown;
    readonly guide: unknown;
  };
  readonly "setup-runner-settings-unread-when": {
    readonly path: unknown;
  };
  readonly "setup-runner-login-missing-found": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-login-missing-tell": {
    readonly path: unknown;
    readonly saved: unknown;
    readonly guide: unknown;
  };
  readonly "setup-runner-login-missing-named-tell": {
    readonly credential: unknown;
    readonly path: unknown;
    readonly saved: unknown;
  };
  readonly "setup-runner-credential-refused-found": {
    readonly why: unknown;
  };
  readonly "setup-runner-credential-refused-tell": {
    readonly why: unknown;
  };
  readonly "setup-runner-credential-refused-when": Record<never, never>;
  readonly "setup-runner-login-missing-when": {
    readonly credential: unknown;
  };
  readonly "setup-runner-npmless-found": Record<never, never>;
  readonly "setup-runner-npmless-tell": Record<never, never>;
  readonly "setup-runner-npmless-when": Record<never, never>;
  readonly "setup-runner-unwritten-found": {
    readonly path: unknown;
  };
  readonly "setup-runner-unwritten-tell": {
    readonly path: unknown;
  };
  readonly "setup-runner-unwritten-when": {
    readonly path: unknown;
  };
  readonly "setup-runner-act-install": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-server-removed": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-server-added": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-plugin-marketplace-add": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-plugin-marketplace-update": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-plugin-install": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-plugin-update": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-plugin-enable": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-register": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-check": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-service": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-register-chat": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-check-chat": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-service-chat": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-reload": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-start": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-restart": {
    readonly case: unknown;
  };
  readonly "setup-runner-failed-unstarted": Record<never, never>;
  readonly "setup-runner-failed-unended": {
    readonly secs: unknown;
  };
  readonly "setup-runner-failed-exit-silent": {
    readonly exit: unknown;
  };
  readonly "setup-runner-failed-exit": {
    readonly exit: unknown;
    readonly excerpt: unknown;
  };
  readonly "setup-runner-failed-unquoted": {
    readonly exit: unknown;
  };
  readonly "setup-runner-failed-refused": {
    readonly exit: unknown;
    readonly refusal: unknown;
  };
  readonly "setup-runner-failed-unseen": {
    readonly path: unknown;
  };
  readonly "setup-runner-act-found": {
    readonly act: unknown;
    readonly failed: unknown;
  };
  readonly "setup-runner-act-tell": {
    readonly act: unknown;
  };
  readonly "setup-runner-act-tell-server": {
    readonly act: unknown;
  };
  readonly "setup-runner-unpackaged-found-none": {
    readonly program: unknown;
  };
  readonly "setup-runner-unpackaged-found": {
    readonly versioned: unknown;
    readonly least: unknown;
  };
  readonly "setup-runner-unpackaged-tell": {
    readonly program: unknown;
    readonly project: unknown;
  };
  readonly "setup-runner-unpackaged-when": {
    readonly program: unknown;
  };
  readonly "setup-runner-service-refused-tell": {
    readonly act: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-service-refused-when": {
    readonly path: unknown;
  };
  readonly "setup-runner-behind-found": {
    readonly left: unknown;
    readonly command: unknown;
    readonly least: unknown;
  };
  readonly "setup-runner-behind-found-unread": {
    readonly left: unknown;
    readonly command: unknown;
    readonly least: unknown;
  };
  readonly "setup-runner-behind-tell": {
    readonly left: unknown;
    readonly least: unknown;
    readonly program: unknown;
  };
  readonly "setup-runner-behind-when": {
    readonly program: unknown;
  };
  readonly "setup-runner-refusal-node": Record<never, never>;
  readonly "setup-runner-refusal-processor": Record<never, never>;
  readonly "setup-runner-refusal-hostname": Record<never, never>;
  readonly "setup-runner-refusal-directory": Record<never, never>;
  readonly "setup-runner-refusal-unanswered": Record<never, never>;
  readonly "setup-runner-refusal-token": Record<never, never>;
  readonly "setup-runner-refusal-again": Record<never, never>;
  readonly "setup-runner-refusal-pool-file": Record<never, never>;
  readonly "setup-runner-lasting-node-tell": Record<never, never>;
  readonly "setup-runner-lasting-node-when": Record<never, never>;
  readonly "setup-runner-lasting-processor-tell": Record<never, never>;
  readonly "setup-runner-lasting-hostname-tell": Record<never, never>;
  readonly "setup-runner-lasting-hostname-when": Record<never, never>;
  readonly "setup-runner-mint-found": {
    readonly outcome: unknown;
  };
  readonly "setup-runner-mint-absent-tell": Record<never, never>;
  readonly "setup-runner-mint-absent-when": Record<never, never>;
  readonly "setup-runner-mint-conflict-tell": {
    readonly mins: unknown;
  };
  readonly "setup-runner-mint-tell": Record<never, never>;
  readonly "setup-runner-serve-refused-found": {
    readonly project: unknown;
    readonly outcome: unknown;
  };
  readonly "setup-runner-serve-refused-tell": {
    readonly project: unknown;
  };
  readonly "setup-runner-chat-mint-found": {
    readonly outcome: unknown;
  };
  readonly "setup-runner-chat-mint-absent-tell": Record<never, never>;
  readonly "setup-runner-chat-mint-absent-when": Record<never, never>;
  readonly "setup-runner-chat-mint-conflict-tell": {
    readonly mins: unknown;
  };
  readonly "setup-runner-chat-mint-tell": Record<never, never>;
  readonly "setup-runner-check-pool-file": Record<never, never>;
  readonly "setup-runner-check-configuration": Record<never, never>;
  readonly "setup-runner-check-runtime": Record<never, never>;
  readonly "setup-runner-check-credential": Record<never, never>;
  readonly "setup-runner-check-helpers": Record<never, never>;
  readonly "setup-runner-check-engine": Record<never, never>;
  readonly "setup-runner-check-network": Record<never, never>;
  readonly "setup-runner-check-pool-token": Record<never, never>;
  readonly "setup-runner-check-plane": Record<never, never>;
  readonly "setup-runner-check-chat-credential": Record<never, never>;
  readonly "setup-runner-check-chat-settings": Record<never, never>;
  readonly "setup-runner-check-chat-users": Record<never, never>;
  readonly "setup-runner-check-chat-supervisor": Record<never, never>;
  readonly "setup-runner-check-chat-image": Record<never, never>;
  readonly "setup-runner-check-unpassed": {
    readonly check: unknown;
  };
  readonly "setup-runner-check-failed-runner": Record<never, never>;
  readonly "setup-runner-check-failed-chat": Record<never, never>;
  readonly "setup-runner-check-failed-found": {
    readonly meant: unknown;
    readonly check: unknown;
    readonly line: unknown;
  };
  readonly "setup-runner-check-failed-tell": {
    readonly what: unknown;
    readonly meant: unknown;
    readonly line: unknown;
  };
  readonly "setup-runner-check-failed-when": Record<never, never>;
  readonly "setup-runner-linger-found": Record<never, never>;
  readonly "setup-runner-linger-found-said": {
    readonly excerpt: unknown;
  };
  readonly "setup-runner-linger-tell": {
    readonly command: unknown;
  };
  readonly "setup-runner-linger-when": Record<never, never>;
  readonly "setup-runner-inactive-started": {
    readonly secs: unknown;
  };
  readonly "setup-runner-inactive-waited": {
    readonly secs: unknown;
  };
  readonly "setup-runner-inactive-silent-found": {
    readonly unit: unknown;
    readonly was: unknown;
  };
  readonly "setup-runner-inactive-silent-tell": Record<never, never>;
  readonly "setup-runner-inactive-found": {
    readonly unit: unknown;
    readonly was: unknown;
    readonly state: unknown;
  };
  readonly "setup-runner-inactive-not-running": Record<never, never>;
  readonly "setup-runner-inactive-tell": {
    readonly state: unknown;
    readonly exited: unknown;
  };
  readonly "setup-runner-inactive-unexited": Record<never, never>;
  readonly "setup-runner-inactive-exit-unrestarted": {
    readonly status: unknown;
  };
  readonly "setup-runner-inactive-exit-updated": {
    readonly status: unknown;
  };
  readonly "setup-runner-inactive-exit-other": {
    readonly status: unknown;
    readonly secs: unknown;
  };
  readonly "setup-runner-not-live-running": Record<never, never>;
  readonly "setup-runner-not-live-running-pid": {
    readonly pid: unknown;
  };
  readonly "setup-runner-not-live-found": {
    readonly running: unknown;
    readonly secs: unknown;
    readonly project: unknown;
  };
  readonly "setup-runner-not-live-unregistered-found": {
    readonly running: unknown;
    readonly secs: unknown;
  };
  readonly "setup-runner-not-live-tell": Record<never, never>;
  readonly "setup-runner-permit-found": Record<never, never>;
  readonly "setup-runner-permit-runner": {
    readonly project: unknown;
  };
  readonly "setup-runner-permit-hosted": {
    readonly project: unknown;
  };
  readonly "setup-runner-permit-tell": {
    readonly work: unknown;
    readonly people: unknown;
  };
  readonly "setup-runner-permit-workspace-tell": {
    readonly people: unknown;
  };
  readonly "setup-runner-withheld-found": Record<never, never>;
  readonly "setup-runner-withheld-tell": {
    readonly project: unknown;
    readonly people: unknown;
  };
  readonly "setup-runner-permit-when": Record<never, never>;
  readonly "setup-runner-offline-found": Record<never, never>;
  readonly "setup-runner-offline-tell": {
    readonly project: unknown;
    readonly runners: unknown;
  };
  readonly "setup-runner-offline-when": Record<never, never>;
  readonly "setup-runner-held-live": Record<never, never>;
  readonly "setup-runner-held-offline": Record<never, never>;
  readonly "setup-runner-held-found": {
    readonly short: unknown;
    readonly state: unknown;
  };
  readonly "setup-runner-held-replacing": {
    readonly flag: unknown;
    readonly short: unknown;
  };
  readonly "setup-runner-held-tell": {
    readonly short: unknown;
    readonly state: unknown;
    readonly replacing: unknown;
  };
  readonly "setup-runner-held-when": {
    readonly short: unknown;
  };
  readonly "setup-runner-mismatched-found": {
    readonly flag: unknown;
    readonly short: unknown;
  };
  readonly "setup-runner-mismatched-tell": {
    readonly flag: unknown;
    readonly short: unknown;
    readonly state: unknown;
    readonly replacing: unknown;
  };
  readonly "setup-runner-chat-login-linked-why": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-chat-login-shared-why": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-chat-login-token-copy": {
    readonly login: unknown;
    readonly settings: unknown;
  };
  readonly "setup-runner-chat-login-copy": {
    readonly directory: unknown;
    readonly settings: unknown;
  };
  readonly "setup-runner-chat-login-linked-found": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-chat-login-shared-found": {
    readonly credential: unknown;
    readonly path: unknown;
  };
  readonly "setup-runner-chat-login-tell": {
    readonly why: unknown;
    readonly copy: unknown;
    readonly restart: unknown;
  };
  readonly "setup-runner-chat-login-when": {
    readonly credential: unknown;
  };
  readonly "setup-runner-chat-not-live-found": {
    readonly secs: unknown;
  };
  readonly "setup-runner-chat-not-live-tell": Record<never, never>;
  readonly "setup-runner-act-colima-stop": {
    readonly case: unknown;
  };
  readonly "setup-runner-act-colima-start": {
    readonly case: unknown;
  };
  readonly "setup-runner-note-colima-ran": {
    readonly command: unknown;
  };
  readonly "setup-runner-note-colima-vm": {
    readonly has: unknown;
  };
  readonly "setup-runner-colima-has": {
    readonly memory: unknown;
    readonly has: unknown;
    readonly amd64: unknown;
  };
  readonly "setup-runner-colima-short-found": {
    readonly has: unknown;
  };
  readonly "setup-runner-colima-short-tell": Record<never, never>;
  readonly "setup-runner-fit-tell": {
    readonly told: unknown;
  };
  readonly "setup-runner-fit-unchanged": {
    readonly unchanged: unknown;
  };
  readonly "setup-runner-amd64-runs": Record<never, never>;
  readonly "setup-runner-rosettaless-found": Record<never, never>;
  readonly "setup-runner-rosettaless-told": {
    readonly unchanged: unknown;
    readonly install: unknown;
  };
  readonly "setup-runner-rosettaless-when": Record<never, never>;
  readonly "setup-runner-rebuild-found": {
    readonly why: unknown;
  };
  readonly "setup-runner-rebuild-told": {
    readonly why: unknown;
    readonly unchanged: unknown;
    readonly remove: unknown;
    readonly make: unknown;
  };
  readonly "setup-runner-rebuild-when": Record<never, never>;
}
