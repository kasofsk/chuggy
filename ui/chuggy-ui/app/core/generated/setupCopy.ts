export interface SetupCopy {
  readonly "setup-program": Record<never, never>;
  readonly "setup-came-nothing": Record<never, never>;
  readonly "setup-came-no-further": Record<never, never>;
  readonly "setup-came-unchanged": Record<never, never>;
  readonly "setup-when-sign-in-again": Record<never, never>;
  readonly "setup-site": Record<never, never>;
  readonly "setup-stale": Record<never, never>;
  readonly "setup-site-unknown": Record<never, never>;
  readonly "setup-site-named": {
    readonly site: unknown;
  };
  readonly "setup-site-signed-in": {
    readonly site: unknown;
  };
  readonly "setup-site-signed-in-as": {
    readonly site: unknown;
    readonly login: unknown;
  };
  readonly "setup-site-signed-out": {
    readonly site: unknown;
  };
  readonly "setup-site-unconfirmed": {
    readonly site: unknown;
  };
  readonly "setup-site-unreachable": {
    readonly site: unknown;
  };
  readonly "setup-site-unconfigured": {
    readonly site: unknown;
  };
  readonly "setup-site-issuer": {
    readonly site: unknown;
  };
  readonly "setup-site-unagreed": {
    readonly site: unknown;
  };
  readonly "setup-start-tell": {
    readonly repository: unknown;
  };
  readonly "setup-start-folder": Record<never, never>;
  readonly "setup-start-when": Record<never, never>;
  readonly "setup-rule-start-wait": Record<never, never>;
  readonly "setup-rule-start-site": {
    readonly command: unknown;
    readonly example: unknown;
    readonly when: unknown;
  };
  readonly "setup-rule-drive": {
    readonly stop: unknown;
  };
  readonly "setup-rule-explore": Record<never, never>;
  readonly "setup-rule-directory": {
    readonly directory: unknown;
  };
  readonly "setup-rule-sign-out": {
    readonly command: unknown;
  };
  readonly "setup-rule-site": {
    readonly command: unknown;
    readonly example: unknown;
  };
  readonly "setup-rule-ask": {
    readonly command: unknown;
  };
  readonly "setup-rule-ask-name": {
    readonly command: unknown;
  };
  readonly "setup-rule-ticket": {
    readonly command: unknown;
    readonly title: unknown;
    readonly intent: unknown;
    readonly choose: unknown;
    readonly configuration: unknown;
    readonly worker: unknown;
    readonly image: unknown;
    readonly toolchains: unknown;
  };
  readonly "setup-asked-command": {
    readonly signIn: unknown;
    readonly signOut: unknown;
    readonly made: unknown;
    readonly mcp: unknown;
    readonly runner: unknown;
    readonly chatHost: unknown;
    readonly configuration: unknown;
    readonly check: unknown;
    readonly imported: unknown;
    readonly bound: unknown;
    readonly merged: unknown;
    readonly served: unknown;
    readonly filed: unknown;
    readonly watched: unknown;
    readonly plugged: unknown;
    readonly used: unknown;
  };
  readonly "setup-asked-flag": {
    readonly site: unknown;
    readonly workspace: unknown;
    readonly project: unknown;
    readonly plugin: unknown;
    readonly usage: unknown;
    readonly wait: unknown;
    readonly name: unknown;
    readonly made: unknown;
    readonly opened: unknown;
    readonly bound: unknown;
    readonly replace: unknown;
    readonly chatHost: unknown;
    readonly chatHostFlag: unknown;
    readonly tokenFile: unknown;
    readonly apiKeyFile: unknown;
    readonly runner: unknown;
    readonly test: unknown;
    readonly configuration: unknown;
    readonly title: unknown;
    readonly intent: unknown;
    readonly image: unknown;
    readonly toolchains: unknown;
    readonly chosen: unknown;
    readonly filed: unknown;
    readonly fiveHour: unknown;
    readonly sevenDay: unknown;
    readonly used: unknown;
    readonly start: unknown;
    readonly more: unknown;
  };
  readonly "setup-asked-site": {
    readonly flag: unknown;
    readonly example: unknown;
  };
  readonly "setup-asked-wait-secs": {
    readonly flag: unknown;
    readonly secs: unknown;
  };
  readonly "setup-asked-name": {
    readonly workspace: unknown;
    readonly project: unknown;
  };
  readonly "setup-asked-project": {
    readonly mcp: unknown;
    readonly runner: unknown;
    readonly served: unknown;
    readonly workspace: unknown;
    readonly project: unknown;
  };
  readonly "setup-asked-workspace": {
    readonly chatHost: unknown;
    readonly workspace: unknown;
  };
  readonly "setup-asked-project-name": {
    readonly made: unknown;
    readonly workspace: unknown;
    readonly name: unknown;
  };
  readonly "setup-asked-brief": {
    readonly filed: unknown;
    readonly image: unknown;
    readonly toolchains: unknown;
    readonly title: unknown;
    readonly intent: unknown;
  };
  readonly "setup-asked-image": {
    readonly image: unknown;
    readonly toolchains: unknown;
  };
  readonly "setup-asked-test": {
    readonly flag: unknown;
    readonly configuration: unknown;
  };
  readonly "setup-asked-replace": {
    readonly flag: unknown;
  };
  readonly "setup-asked-chat-host": {
    readonly flag: unknown;
    readonly yes: unknown;
    readonly no: unknown;
  };
  readonly "setup-asked-credential": {
    readonly token: unknown;
    readonly apiKey: unknown;
  };
  readonly "setup-asked-plugin": {
    readonly flag: unknown;
    readonly skip: unknown;
  };
  readonly "setup-asked-opened": {
    readonly flag: unknown;
    readonly github: unknown;
    readonly bound: unknown;
  };
  readonly "setup-asked-start": {
    readonly flag: unknown;
    readonly yes: unknown;
  };
  readonly "setup-asked-more": {
    readonly flag: unknown;
    readonly answers: unknown;
  };
  readonly "setup-asked-usage": {
    readonly flag: unknown;
    readonly keep: unknown;
  };
  readonly "setup-asked-percent": {
    readonly used: unknown;
    readonly fiveHour: unknown;
    readonly sevenDay: unknown;
  };
  readonly "setup-platforms-and": {
    readonly one: unknown;
    readonly other: unknown;
  };
  readonly "setup-unserved-found": {
    readonly served: unknown;
    readonly platform: unknown;
  };
  readonly "setup-unserved-tell": {
    readonly served: unknown;
  };
  readonly "setup-node-needs": {
    readonly major: unknown;
  };
  readonly "setup-node-unsaid": Record<never, never>;
  readonly "setup-node-is": {
    readonly major: unknown;
  };
  readonly "setup-node-found": {
    readonly found: unknown;
    readonly needs: unknown;
  };
  readonly "setup-node-tell": {
    readonly needs: unknown;
  };
  readonly "setup-node-when": {
    readonly needs: unknown;
  };
  readonly "setup-waiting-address": {
    readonly address: unknown;
  };
  readonly "setup-waiting-finish": {
    readonly address: unknown;
  };
  readonly "setup-waiting-opened": {
    readonly address: unknown;
  };
  readonly "setup-waiting-open": Record<never, never>;
  readonly "setup-waiting-open-tell": {
    readonly finish: unknown;
  };
  readonly "setup-waiting-attached": Record<never, never>;
  readonly "setup-waiting-unopened": Record<never, never>;
  readonly "setup-waiting-unopened-tell": {
    readonly address: unknown;
  };
  readonly "setup-waiting-rule": Record<never, never>;
  readonly "setup-ended-no-renewal-found": Record<never, never>;
  readonly "setup-ended-no-renewal-tell": Record<never, never>;
  readonly "setup-ended-no-renewal-when": Record<never, never>;
  readonly "setup-ended-declined-found": Record<never, never>;
  readonly "setup-ended-declined-tell": {
    readonly left: unknown;
  };
  readonly "setup-ended-declined-when": Record<never, never>;
  readonly "setup-ended-refused-found": Record<never, never>;
  readonly "setup-ended-refused-tell": Record<never, never>;
  readonly "setup-ended-mismatched-found": Record<never, never>;
  readonly "setup-ended-mismatched-tell": Record<never, never>;
  readonly "setup-ended-exchange-found": Record<never, never>;
  readonly "setup-ended-exchange-tell": Record<never, never>;
  readonly "setup-ended-site-refused-found": Record<never, never>;
  readonly "setup-ended-site-refused-tell": Record<never, never>;
  readonly "setup-ended-expired-found": Record<never, never>;
  readonly "setup-ended-expired-tell": Record<never, never>;
  readonly "setup-ended-expired-when": Record<never, never>;
  readonly "setup-ended-unusable-found": Record<never, never>;
  readonly "setup-ended-unusable-tell": Record<never, never>;
  readonly "setup-ended-busy-found": Record<never, never>;
  readonly "setup-ended-busy-tell": Record<never, never>;
  readonly "setup-ended-faulted-found": Record<never, never>;
  readonly "setup-ended-faulted-tell": Record<never, never>;
  readonly "setup-sign-out-did": {
    readonly site: unknown;
  };
  readonly "setup-sign-out-none": {
    readonly site: unknown;
  };
  readonly "setup-sign-out-tell": Record<never, never>;
  readonly "setup-ended-site-changed": Record<never, never>;
  readonly "setup-ended-workspaces-unread": Record<never, never>;
  readonly "setup-fault-unwritable-found": {
    readonly path: unknown;
  };
  readonly "setup-fault-unwritable-tell": {
    readonly path: unknown;
  };
  readonly "setup-fault-unwritable-when": {
    readonly path: unknown;
  };
  readonly "setup-fault-unreadable-found": {
    readonly path: unknown;
  };
  readonly "setup-fault-unreadable-tell": {
    readonly path: unknown;
  };
  readonly "setup-fault-unreadable-when": {
    readonly path: unknown;
  };
  readonly "setup-fault-unkept-found": {
    readonly path: unknown;
  };
  readonly "setup-fault-unkept-tell": {
    readonly path: unknown;
  };
  readonly "setup-fault-homeless-found": Record<never, never>;
  readonly "setup-fault-homeless-tell": Record<never, never>;
  readonly "setup-fault-homeless-when": Record<never, never>;
  readonly "setup-fault-unstarted-found": Record<never, never>;
  readonly "setup-fault-unstarted-tell": Record<never, never>;
  readonly "setup-fault-unexpected-found": Record<never, never>;
  readonly "setup-fault-unexpected-tell": Record<never, never>;
  readonly "setup-busy-found": Record<never, never>;
  readonly "setup-busy-found-pid": {
    readonly running: unknown;
    readonly pid: unknown;
  };
  readonly "setup-busy-tell": {
    readonly came: unknown;
  };
  readonly "setup-busy-when": Record<never, never>;
  readonly "setup-issuer-found": Record<never, never>;
  readonly "setup-issuer-tell": Record<never, never>;
  readonly "setup-unreachable-found": Record<never, never>;
  readonly "setup-unreachable-tell": {
    readonly site: unknown;
    readonly came: unknown;
  };
  readonly "setup-unconfigured-found": Record<never, never>;
  readonly "setup-unconfigured-tell": {
    readonly site: unknown;
    readonly came: unknown;
  };
  readonly "setup-unagreed-found": Record<never, never>;
  readonly "setup-unagreed-tell": {
    readonly site: unknown;
  };
  readonly "setup-unagreed-when": Record<never, never>;
  readonly "setup-unagreed-rule": Record<never, never>;
  readonly "setup-forgotten": Record<never, never>;
  readonly "setup-workspaces-unread-found": {
    readonly outcome: unknown;
  };
  readonly "setup-workspaces-unread-tell": Record<never, never>;
  readonly "setup-failed-tell": Record<never, never>;
  readonly "setup-failed-stale": {
    readonly found: unknown;
  };
  readonly "setup-stale-tell": Record<never, never>;
  readonly "setup-stale-when": Record<never, never>;
  readonly "setup-hosted-found": {
    readonly project: unknown;
  };
  readonly "setup-step-unread": {
    readonly subject: unknown;
    readonly fate: unknown;
  };
  readonly "setup-step-named": {
    readonly name: unknown;
    readonly detail: unknown;
  };
  readonly "setup-read-workspaces": Record<never, never>;
  readonly "setup-read-inventory": Record<never, never>;
  readonly "setup-read-settings": Record<never, never>;
  readonly "setup-read-installations": Record<never, never>;
  readonly "setup-read-portal-grant": Record<never, never>;
  readonly "setup-read-worker-grant": Record<never, never>;
  readonly "setup-read-repositories": Record<never, never>;
  readonly "setup-read-work": Record<never, never>;
  readonly "setup-read-placement": Record<never, never>;
  readonly "setup-read-personal": Record<never, never>;
  readonly "setup-read-tickets": Record<never, never>;
  readonly "setup-read-drafts": Record<never, never>;
  readonly "setup-read-finalizations": Record<never, never>;
  readonly "setup-fate-refused": Record<never, never>;
  readonly "setup-fate-cut": Record<never, never>;
  readonly "setup-fate-unasked": Record<never, never>;
  readonly "setup-fate-failed": {
    readonly outcome: unknown;
  };
  readonly "setup-step-workspace-none": Record<never, never>;
  readonly "setup-step-workspace-unnamed": {
    readonly workspace: unknown;
  };
  readonly "setup-step-workspace-seen": {
    readonly workspace: unknown;
  };
  readonly "setup-step-workspace-member": {
    readonly workspace: unknown;
  };
  readonly "setup-step-projectless": {
    readonly workspace: unknown;
  };
  readonly "setup-step-projectless-named": {
    readonly workspace: unknown;
    readonly project: unknown;
  };
  readonly "setup-step-projectless-unshown": {
    readonly workspace: unknown;
  };
  readonly "setup-step-projectless-unshown-named": {
    readonly workspace: unknown;
    readonly project: unknown;
  };
  readonly "setup-app-portal": Record<never, never>;
  readonly "setup-app-worker": Record<never, never>;
  readonly "setup-step-apps-none": {
    readonly account: unknown;
  };
  readonly "setup-step-apps-none-owner": {
    readonly account: unknown;
    readonly repository: unknown;
  };
  readonly "setup-step-app-lacked": {
    readonly account: unknown;
    readonly has: unknown;
    readonly lacks: unknown;
  };
  readonly "setup-step-app-lacked-owner": {
    readonly account: unknown;
    readonly repository: unknown;
    readonly has: unknown;
    readonly lacks: unknown;
  };
  readonly "setup-step-ungranted": {
    readonly app: unknown;
    readonly account: unknown;
    readonly repository: unknown;
  };
  readonly "setup-step-granted": {
    readonly account: unknown;
    readonly repository: unknown;
  };
  readonly "setup-step-remote": {
    readonly remote: unknown;
  };
  readonly "setup-step-unconfigured": {
    readonly repository: unknown;
  };
  readonly "setup-step-mcp-named": {
    readonly project: unknown;
  };
  readonly "setup-step-mcp-none": {
    readonly project: unknown;
  };
  readonly "setup-step-plugin-on": Record<never, never>;
  readonly "setup-step-plugin-off": Record<never, never>;
  readonly "setup-step-plugin-none": Record<never, never>;
  readonly "setup-step-plugin-skipped": Record<never, never>;
  readonly "setup-step-runner-offline": Record<never, never>;
  readonly "setup-step-runner-live": Record<never, never>;
  readonly "setup-step-runner-hosted": Record<never, never>;
  readonly "setup-step-chat-host-offline": {
    readonly runner: unknown;
    readonly command: unknown;
  };
  readonly "setup-step-chat-host-none": {
    readonly runner: unknown;
    readonly command: unknown;
  };
  readonly "setup-step-ticket-done": {
    readonly ticket: unknown;
  };
  readonly "setup-step-ticket-finalized": {
    readonly ticket: unknown;
  };
  readonly "setup-step-ticket-proposed": {
    readonly ticket: unknown;
  };
  readonly "setup-step-ticket-escalated": {
    readonly ticket: unknown;
  };
  readonly "setup-step-ticket-unstarted": {
    readonly ticket: unknown;
  };
  readonly "setup-step-ticket-moving": {
    readonly ticket: unknown;
    readonly phase: unknown;
  };
  readonly "setup-step-ticket-draft": {
    readonly ticket: unknown;
  };
  readonly "setup-remote-among": Record<never, never>;
  readonly "setup-remote-among-within": {
    readonly workspace: unknown;
  };
  readonly "setup-remote-unbound": {
    readonly remote: unknown;
    readonly among: unknown;
  };
  readonly "setup-remote-one": {
    readonly remote: unknown;
    readonly project: unknown;
    readonly among: unknown;
    readonly workspaceFlag: unknown;
    readonly projectFlag: unknown;
  };
  readonly "setup-remote-several": {
    readonly remote: unknown;
    readonly among: unknown;
    readonly projects: unknown;
  };
  readonly "setup-remote-unread": {
    readonly remote: unknown;
    readonly among: unknown;
  };
  readonly "setup-pressed-dispatch": Record<never, never>;
  readonly "setup-mend-admin-tell": {
    readonly workspace: unknown;
    readonly people: unknown;
  };
  readonly "setup-mend-admin-when": {
    readonly workspace: unknown;
  };
  readonly "setup-mend-workspace-none": Record<never, never>;
  readonly "setup-mend-workspace-unnamed": {
    readonly workspace: unknown;
  };
  readonly "setup-mend-workspace-tell": {
    readonly none: unknown;
    readonly invites: unknown;
  };
  readonly "setup-mend-workspace-when": Record<never, never>;
  readonly "setup-mend-grant-tell": {
    readonly repository: unknown;
    readonly app: unknown;
    readonly account: unknown;
    readonly page: unknown;
  };
  readonly "setup-mend-connect-tell": {
    readonly repository: unknown;
    readonly explained: unknown;
    readonly page: unknown;
  };
  readonly "setup-mend-connect-tell-bound": {
    readonly repository: unknown;
    readonly explained: unknown;
    readonly page: unknown;
  };
  readonly "setup-mend-connect-tell-named": {
    readonly page: unknown;
    readonly explained: unknown;
  };
  readonly "setup-mend-apps-explained": {
    readonly repository: unknown;
  };
  readonly "setup-mend-reach-app": {
    readonly app: unknown;
  };
  readonly "setup-mend-reach-granted": {
    readonly app: unknown;
    readonly page: unknown;
    readonly repository: unknown;
  };
  readonly "setup-mend-reach-granted-unread": {
    readonly app: unknown;
    readonly repository: unknown;
  };
  readonly "setup-mend-reach-ungranted": {
    readonly app: unknown;
    readonly repository: unknown;
  };
  readonly "setup-mend-reach-uninstalled": {
    readonly app: unknown;
    readonly account: unknown;
  };
  readonly "setup-mend-reach-installed-none": Record<never, never>;
  readonly "setup-mend-reach-installed": {
    readonly count: unknown;
    readonly accounts: unknown;
  };
  readonly "setup-mend-reach-tell": {
    readonly repository: unknown;
    readonly installed: unknown;
    readonly explained: unknown;
    readonly portal: unknown;
    readonly worker: unknown;
    readonly granted: unknown;
    readonly page: unknown;
  };
  readonly "setup-rule-bind": Record<never, never>;
  readonly "setup-rule-bind-again": Record<never, never>;
  readonly "setup-rule-watch": Record<never, never>;
  readonly "setup-rule-merge-again": Record<never, never>;
  readonly "setup-mend-binding-yours": Record<never, never>;
  readonly "setup-mend-binding-mine": {
    readonly repository: unknown;
  };
  readonly "setup-mend-binding-tell": {
    readonly page: unknown;
    readonly repository: unknown;
  };
  readonly "setup-mend-binding-tell-named": {
    readonly page: unknown;
  };
  readonly "setup-mend-binding-when": Record<never, never>;
  readonly "setup-mend-configuration-never": Record<never, never>;
  readonly "setup-mend-configuration-last": {
    readonly word: unknown;
  };
  readonly "setup-mend-configuration-last-file": {
    readonly word: unknown;
    readonly file: unknown;
  };
  readonly "setup-mend-configuration-tell": {
    readonly repository: unknown;
    readonly last: unknown;
    readonly path: unknown;
  };
  readonly "setup-rule-configuration": {
    readonly with: unknown;
    readonly without: unknown;
  };
  readonly "setup-configuration-written": {
    readonly path: unknown;
  };
  readonly "setup-configuration-blank": {
    readonly field: unknown;
    readonly what: unknown;
  };
  readonly "setup-configuration-blank-image": Record<never, never>;
  readonly "setup-configuration-blank-test": Record<never, never>;
  readonly "setup-configuration-written-tell": Record<never, never>;
  readonly "setup-configuration-filled-when": Record<never, never>;
  readonly "setup-configuration-kept-found": {
    readonly paths: unknown;
  };
  readonly "setup-configuration-outside-found": Record<never, never>;
  readonly "setup-configuration-outside-tell": Record<never, never>;
  readonly "setup-configuration-outside-when": Record<never, never>;
  readonly "setup-check-fault": {
    readonly path: unknown;
    readonly fault: unknown;
    readonly detailed: unknown;
    readonly detail: unknown;
    readonly at: unknown;
    readonly fields: unknown;
  };
  readonly "setup-check-faults-more": {
    readonly more: unknown;
  };
  readonly "setup-check-refused-tell": Record<never, never>;
  readonly "setup-check-fixed-when": Record<never, never>;
  readonly "setup-check-clean-found": {
    readonly count: unknown;
    readonly paths: unknown;
  };
  readonly "setup-check-clean-tell": Record<never, never>;
  readonly "setup-check-pushed-when": Record<never, never>;
  readonly "setup-check-absent-found": {
    readonly directory: unknown;
  };
  readonly "setup-import-none": Record<never, never>;
  readonly "setup-import-did": {
    readonly repository: unknown;
  };
  readonly "setup-import-refused": {
    readonly repository: unknown;
    readonly refusal: unknown;
  };
  readonly "setup-bind-none": Record<never, never>;
  readonly "setup-bind-waited": Record<never, never>;
  readonly "setup-bind-did": {
    readonly repository: unknown;
    readonly said: unknown;
  };
  readonly "setup-bind-connected": {
    readonly repository: unknown;
    readonly project: unknown;
  };
  readonly "setup-bind-refused": {
    readonly repository: unknown;
    readonly refusal: unknown;
  };
  readonly "setup-merge-none": Record<never, never>;
  readonly "setup-merge-did": {
    readonly url: unknown;
  };
  readonly "setup-merge-refused": {
    readonly url: unknown;
    readonly refusal: unknown;
  };
  readonly "setup-merge-failed": {
    readonly url: unknown;
    readonly failure: unknown;
  };
  readonly "setup-merge-refusal-closed": Record<never, never>;
  readonly "setup-merge-refusal-conflicting": Record<never, never>;
  readonly "setup-merge-refusal-blocked": Record<never, never>;
  readonly "setup-merge-refusal-behind": Record<never, never>;
  readonly "setup-merge-refusal-head-moved": Record<never, never>;
  readonly "setup-merge-refusal-not-mergeable": Record<never, never>;
  readonly "setup-merge-refusal-app-denied": Record<never, never>;
  readonly "setup-merge-refusal-forbidden": Record<never, never>;
  readonly "setup-serve-none": Record<never, never>;
  readonly "setup-serve-given": {
    readonly project: unknown;
  };
  readonly "setup-serve-given-failed": {
    readonly project: unknown;
    readonly failure: unknown;
  };
  readonly "setup-offer-mcp-when": Record<never, never>;
  readonly "setup-mend-mcp-offer": Record<never, never>;
  readonly "setup-mend-mcp-offer-absent": Record<never, never>;
  readonly "setup-mend-mcp-offer-behind": Record<never, never>;
  readonly "setup-offer-plugin-when": Record<never, never>;
  readonly "setup-rule-plugin-skip": {
    readonly command: unknown;
  };
  readonly "setup-mend-plugin-adds": Record<never, never>;
  readonly "setup-mend-plugin-does": Record<never, never>;
  readonly "setup-mend-plugin-offer": Record<never, never>;
  readonly "setup-mend-plugin-offer-off": Record<never, never>;
  readonly "setup-plugin-did": {
    readonly did: unknown;
    readonly uninstall: unknown;
  };
  readonly "setup-plugin-reload-tell": Record<never, never>;
  readonly "setup-rule-skill": {
    readonly skill: unknown;
  };
  readonly "setup-plugin-reload-when": Record<never, never>;
  readonly "setup-plugin-passed": {
    readonly found: unknown;
  };
  readonly "setup-plugin-claudeless": Record<never, never>;
  readonly "setup-plugin-old": {
    readonly said: unknown;
    readonly version: unknown;
    readonly least: unknown;
  };
  readonly "setup-plugin-unlisted": {
    readonly plugin: unknown;
  };
  readonly "setup-plugin-off": {
    readonly plugin: unknown;
  };
  readonly "setup-project-made": {
    readonly project: unknown;
    readonly name: unknown;
  };
  readonly "setup-project-refused-found": {
    readonly refusal: unknown;
  };
  readonly "setup-project-refused-tell": {
    readonly refusal: unknown;
  };
  readonly "setup-offer-when": Record<never, never>;
  readonly "setup-offer-credential-when": Record<never, never>;
  readonly "setup-claude-on-subscription": Record<never, never>;
  readonly "setup-claude-on-api-key": Record<never, never>;
  readonly "setup-claude-on-bedrock": Record<never, never>;
  readonly "setup-claude-on-vertex": Record<never, never>;
  readonly "setup-claude-on-foundry": Record<never, never>;
  readonly "setup-runs-in-containers": Record<never, never>;
  readonly "setup-runs-on": {
    readonly claude: unknown;
  };
  readonly "setup-next-runner": Record<never, never>;
  readonly "setup-mend-runner-running-when": Record<never, never>;
  readonly "setup-mend-package-newer": {
    readonly program: unknown;
  };
  readonly "setup-mend-runner-live-offer": {
    readonly project: unknown;
    readonly runs: unknown;
    readonly found: unknown;
    readonly fit: unknown;
    readonly chat: unknown;
  };
  readonly "setup-mend-runner-live-tell": Record<never, never>;
  readonly "setup-mend-runner-put": {
    readonly program: unknown;
    readonly runs: unknown;
  };
  readonly "setup-mend-chat-host-too": Record<never, never>;
  readonly "setup-mend-runner-things": {
    readonly chat: unknown;
  };
  readonly "setup-mend-runner-opening": {
    readonly things: unknown;
    readonly chat: unknown;
  };
  readonly "setup-mend-runner-found-settings": {
    readonly path: unknown;
    readonly credential: unknown;
    readonly login: unknown;
  };
  readonly "setup-mend-runner-login-named": {
    readonly things: unknown;
    readonly credential: unknown;
    readonly path: unknown;
    readonly saved: unknown;
  };
  readonly "setup-mend-runner-elsewhere": {
    readonly page: unknown;
    readonly add: unknown;
  };
  readonly "setup-mend-runner-instead": {
    readonly page: unknown;
    readonly add: unknown;
  };
  readonly "setup-mend-runner-offer": {
    readonly chat: unknown;
    readonly found: unknown;
    readonly put: unknown;
    readonly fit: unknown;
    readonly project: unknown;
  };
  readonly "setup-mend-serving-offer": {
    readonly project: unknown;
  };
  readonly "setup-offer-serve-when": Record<never, never>;
  readonly "setup-mend-merge-offer": {
    readonly ticket: unknown;
    readonly url: unknown;
    readonly lean: unknown;
  };
  readonly "setup-offer-merge-when": Record<never, never>;
  readonly "setup-mend-runner-serviceless": {
    readonly elsewhere: unknown;
  };
  readonly "setup-mend-runner-engineless": {
    readonly none: unknown;
    readonly instead: unknown;
  };
  readonly "setup-mend-runner-engineless-colima": {
    readonly start: unknown;
    readonly instead: unknown;
  };
  readonly "setup-mend-runner-docker": {
    readonly why: unknown;
    readonly state: unknown;
    readonly mend: unknown;
    readonly instead: unknown;
  };
  readonly "setup-mend-runner-or-running": {
    readonly when: unknown;
  };
  readonly "setup-mend-runner-fit": {
    readonly told: unknown;
    readonly instead: unknown;
  };
  readonly "setup-mend-fit-small": Record<never, never>;
  readonly "setup-mend-fit-colima": {
    readonly vm: unknown;
    readonly gives: unknown;
    readonly target: unknown;
    readonly commands: unknown;
  };
  readonly "setup-mend-fit-commands": {
    readonly first: unknown;
    readonly then: unknown;
    readonly second: unknown;
  };
  readonly "setup-mend-ticket-create": {
    readonly page: unknown;
    readonly create: unknown;
  };
  readonly "setup-ask-ticket": {
    readonly project: unknown;
    readonly choose: unknown;
    readonly names: unknown;
    readonly create: unknown;
  };
  readonly "setup-rule-image": {
    readonly project: unknown;
  };
  readonly "setup-tell-first-ticket": {
    readonly agents: unknown;
    readonly ends: unknown;
  };
  readonly "setup-rule-ticket-first": {
    readonly command: unknown;
    readonly image: unknown;
    readonly toolchains: unknown;
    readonly title: unknown;
    readonly intent: unknown;
  };
  readonly "setup-ticket-check-title": Record<never, never>;
  readonly "setup-ticket-check-intent": Record<never, never>;
  readonly "setup-ticket-agents": {
    readonly agents: unknown;
    readonly docs: unknown;
  };
  readonly "setup-ticket-image": {
    readonly image: unknown;
    readonly toolchains: unknown;
  };
  readonly "setup-ticket-imageless": Record<never, never>;
  readonly "setup-ticket-none": Record<never, never>;
  readonly "setup-ticket-did": {
    readonly ticket: unknown;
    readonly configuration: unknown;
    readonly bootstrap: unknown;
  };
  readonly "setup-ticket-unfiled": {
    readonly refusal: unknown;
  };
  readonly "setup-ticket-unread": Record<never, never>;
  readonly "setup-ticket-choose": {
    readonly names: unknown;
  };
  readonly "setup-ticket-unoffered": {
    readonly names: unknown;
  };
  readonly "setup-ticket-faults": {
    readonly faults: unknown;
  };
  readonly "setup-ticket-refused": {
    readonly refusal: unknown;
  };
  readonly "setup-mend-ticket-tell": {
    readonly create: unknown;
  };
  readonly "setup-mend-ticket-when": Record<never, never>;
  readonly "setup-mend-release-tell": {
    readonly ticket: unknown;
    readonly create: unknown;
  };
  readonly "setup-mend-dispatch-tell": {
    readonly ticket: unknown;
    readonly page: unknown;
    readonly dispatch: unknown;
  };
  readonly "setup-mend-dispatch-when": {
    readonly ticket: unknown;
  };
  readonly "setup-mend-finalization-tell": {
    readonly ticket: unknown;
    readonly phase: unknown;
    readonly wait: unknown;
    readonly free: unknown;
    readonly needed: unknown;
    readonly ends: unknown;
    readonly bootstrap: unknown;
    readonly page: unknown;
  };
  readonly "setup-mend-wait-room": {
    readonly free: unknown;
    readonly needed: unknown;
  };
  readonly "setup-mend-wait-offline": Record<never, never>;
  readonly "setup-mend-wait-unable": Record<never, never>;
  readonly "setup-mend-wait-paused": Record<never, never>;
  readonly "setup-mend-wait-limited": Record<never, never>;
  readonly "setup-mend-wait-limited-paused": Record<never, never>;
  readonly "setup-mend-decision-tell": {
    readonly ticket: unknown;
    readonly page: unknown;
  };
  readonly "setup-mend-decision-when": {
    readonly ticket: unknown;
  };
  readonly "setup-usage-window-five-hour": Record<never, never>;
  readonly "setup-usage-window-seven-day": Record<never, never>;
  readonly "setup-usage-over": {
    readonly reading: unknown;
    readonly window: unknown;
    readonly threshold: unknown;
    readonly offered: unknown;
    readonly held: unknown;
  };
  readonly "setup-usage-over-both": {
    readonly reading: unknown;
    readonly window: unknown;
    readonly readingOther: unknown;
    readonly windowOther: unknown;
    readonly threshold: unknown;
    readonly thresholdOther: unknown;
    readonly offered: unknown;
    readonly offeredOther: unknown;
    readonly held: unknown;
  };
  readonly "setup-usage-full": {
    readonly reading: unknown;
    readonly window: unknown;
    readonly resets: unknown;
    readonly starts: unknown;
  };
  readonly "setup-usage-limit": {
    readonly resets: unknown;
    readonly at: unknown;
    readonly starts: unknown;
  };
  readonly "setup-rule-usage": {
    readonly command: unknown;
  };
  readonly "setup-rule-usage-keep": {
    readonly command: unknown;
  };
  readonly "setup-usage-raised": {
    readonly percent: unknown;
    readonly window: unknown;
  };
  readonly "setup-usage-refused": {
    readonly refusal: unknown;
  };
  readonly "setup-usage-failed": {
    readonly failure: unknown;
  };
  readonly "setup-mend-unread-found": {
    readonly step: unknown;
    readonly detail: unknown;
  };
  readonly "setup-mend-unread-refused-tell": {
    readonly step: unknown;
  };
  readonly "setup-mend-unread-cut-tell": {
    readonly step: unknown;
  };
  readonly "setup-ask-workspace": Record<never, never>;
  readonly "setup-ask-project": {
    readonly workspace: unknown;
  };
  readonly "setup-ask-more": {
    readonly names: unknown;
    readonly more: unknown;
  };
  readonly "setup-listed": {
    readonly names: unknown;
    readonly last: unknown;
  };
  readonly "setup-ask-part": Record<never, never>;
  readonly "setup-ask": {
    readonly of: unknown;
    readonly names: unknown;
    readonly whole: unknown;
    readonly flag: unknown;
  };
  readonly "setup-ask-project-name": {
    readonly workspace: unknown;
    readonly flag: unknown;
  };
  readonly "setup-ask-unnamed": {
    readonly of: unknown;
    readonly whole: unknown;
    readonly flag: unknown;
  };
  readonly "setup-done": {
    readonly project: unknown;
    readonly how: unknown;
    readonly detail: unknown;
    readonly configuration: unknown;
    readonly last: unknown;
    readonly url: unknown;
    readonly page: unknown;
  };
  readonly "setup-more-offer": {
    readonly done: unknown;
  };
  readonly "setup-rule-more": {
    readonly runners: unknown;
    readonly configuration: unknown;
    readonly review: unknown;
    readonly none: unknown;
  };
  readonly "setup-rule-more-next": {
    readonly runners: unknown;
    readonly configuration: unknown;
    readonly review: unknown;
  };
  readonly "setup-more-runners": {
    readonly line: unknown;
    readonly runners: unknown;
  };
  readonly "setup-rule-more-runners": Record<never, never>;
  readonly "setup-more-configuration": {
    readonly directory: unknown;
  };
  readonly "setup-rule-more-configuration": {
    readonly directory: unknown;
    readonly configuration: unknown;
    readonly image: unknown;
    readonly check: unknown;
    readonly import: unknown;
    readonly press: unknown;
    readonly page: unknown;
  };
  readonly "setup-more-configuration-merging": {
    readonly url: unknown;
  };
  readonly "setup-rule-more-configuration-merging": {
    readonly directory: unknown;
    readonly url: unknown;
    readonly command: unknown;
  };
  readonly "setup-more-review": {
    readonly permissions: unknown;
    readonly placement: unknown;
    readonly usage: unknown;
    readonly directory: unknown;
    readonly configuration: unknown;
    readonly sizing: unknown;
    readonly program: unknown;
    readonly guide: unknown;
  };
  readonly "setup-more-none": {
    readonly line: unknown;
  };
  readonly "setup-rule-merge-self": {
    readonly command: unknown;
  };
  readonly "setup-page-brand": Record<never, never>;
  readonly "setup-page-unfinished": Record<never, never>;
  readonly "setup-page-answered": Record<never, never>;
  readonly "setup-page-nothing": Record<never, never>;
  readonly "setup-page-next": Record<never, never>;
  readonly "setup-built-starts": {
    readonly path: unknown;
  };
  readonly "setup-built-absent": {
    readonly path: unknown;
  };
  readonly "setup-built-wrote": {
    readonly path: unknown;
  };
  readonly "setup-built-unended": {
    readonly path: unknown;
  };
  readonly "setup-built-unstarted": {
    readonly path: unknown;
    readonly exit: unknown;
  };
  readonly "setup-built-unstarted-said": {
    readonly path: unknown;
    readonly exit: unknown;
    readonly said: unknown;
  };
}
