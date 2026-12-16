export interface SettingsCopy {
  readonly "settings-nav": Record<never, never>;
  readonly "settings-nav-project": Record<never, never>;
  readonly "settings-nav-threads": Record<never, never>;
  readonly "settings-nav-placement": Record<never, never>;
  readonly "settings-nav-permissions": Record<never, never>;
  readonly "settings-nav-access-tokens": Record<never, never>;
  readonly "settings-nav-repositories": Record<never, never>;
  readonly "settings-nav-connectors": Record<never, never>;
  readonly "settings-nav-catalog": Record<never, never>;
  readonly "settings-nav-appearance": Record<never, never>;
  readonly "settings-nav-workspace": Record<never, never>;
  readonly "settings-nav-people": Record<never, never>;
  readonly "settings-nav-accounts": Record<never, never>;
  readonly "settings-nav-personal-runners": Record<never, never>;
  readonly "settings-nav-usage": Record<never, never>;
  readonly "settings-nav-site": Record<never, never>;
  readonly "settings-nav-workspaces": Record<never, never>;
  readonly "settings-nav-person": Record<never, never>;
  readonly "settings-nav-preferences": Record<never, never>;
  readonly "settings-nav-index": Record<never, never>;
  readonly "settings-nav-threads-summary": Record<never, never>;
  readonly "settings-nav-placement-summary": Record<never, never>;
  readonly "settings-nav-permissions-summary": Record<never, never>;
  readonly "settings-nav-access-tokens-summary": Record<never, never>;
  readonly "settings-nav-repositories-summary": Record<never, never>;
  readonly "settings-nav-connectors-summary": Record<never, never>;
  readonly "settings-nav-catalog-summary": Record<never, never>;
  readonly "settings-nav-appearance-summary": Record<never, never>;
  readonly "settings-nav-people-summary": Record<never, never>;
  readonly "settings-nav-accounts-summary": Record<never, never>;
  readonly "settings-nav-workspace-permissions-summary": Record<never, never>;
  readonly "settings-nav-usage-summary": Record<never, never>;
  readonly "settings-nav-site-workspaces-summary": Record<never, never>;
  readonly "settings-nav-site-permissions-summary": Record<never, never>;
  readonly "settings-nav-personal-runners-summary": Record<never, never>;
  readonly "settings-nav-preferences-summary": Record<never, never>;
  readonly "settings-preferences-appearance": Record<never, never>;
  readonly "settings-preferences-scheme": Record<never, never>;
  readonly "settings-preferences-scheme-system": Record<never, never>;
  readonly "settings-preferences-scheme-light": Record<never, never>;
  readonly "settings-preferences-scheme-dark": Record<never, never>;
  readonly "settings-preferences-banners": Record<never, never>;
  readonly "settings-preferences-banners-shown": Record<never, never>;
  readonly "settings-preferences-banners-hidden": Record<never, never>;
  readonly "settings-preferences-theme": Record<never, never>;
  readonly "settings-preferences-theme-covered": Record<never, never>;
  readonly "settings-preferences-theme-here": Record<never, never>;
  readonly "settings-preferences-theme-here-override": Record<never, never>;
  readonly "settings-preferences-theme-here-default": Record<never, never>;
  readonly "settings-preferences-theme-here-global": Record<never, never>;
  readonly "settings-preferences-theme-here-built-in": Record<never, never>;
  readonly "settings-preferences-theme-here-project-default": Record<
    never,
    never
  >;
  readonly "settings-preferences-theme-unsaved": Record<never, never>;
  readonly "settings-preferences-theme-not-found": Record<never, never>;
  readonly "settings-preferences-theme-new": Record<never, never>;
  readonly "settings-preferences-theme-edit": Record<never, never>;
  readonly "settings-preferences-theme-edit-named": {
    readonly name: unknown;
  };
  readonly "settings-theme-editor-copy-name": {
    readonly name: unknown;
  };
  readonly "settings-theme-editor-name": Record<never, never>;
  readonly "settings-theme-editor-name-refused": {
    readonly most: unknown;
  };
  readonly "settings-theme-editor-scheme": Record<never, never>;
  readonly "settings-theme-editor-group": {
    readonly group: unknown;
  };
  readonly "settings-theme-editor-more": Record<never, never>;
  readonly "settings-theme-editor-colour": {
    readonly colour: unknown;
  };
  readonly "settings-theme-editor-colour-pick": {
    readonly name: unknown;
  };
  readonly "settings-theme-editor-colour-unread": Record<never, never>;
  readonly "settings-theme-editor-font": Record<never, never>;
  readonly "settings-theme-editor-font-choice": {
    readonly font: unknown;
  };
  readonly "settings-theme-editor-size": Record<never, never>;
  readonly "settings-theme-editor-size-choice": {
    readonly size: unknown;
  };
  readonly "settings-theme-editor-contrast": {
    readonly foreground: unknown;
    readonly background: unknown;
  };
  readonly "settings-theme-editor-ratio": {
    readonly ratio: unknown;
  };
  readonly "settings-theme-editor-passes": Record<never, never>;
  readonly "settings-theme-editor-fails": {
    readonly least: unknown;
  };
  readonly "settings-theme-editor-failing": Record<never, never>;
  readonly "settings-theme-editor-failing-role": {
    readonly name: unknown;
    readonly scheme: unknown;
  };
  readonly "settings-theme-editor-nearest": {
    readonly colour: unknown;
  };
  readonly "settings-theme-editor-nearest-none": Record<never, never>;
  readonly "settings-theme-editor-unread": Record<never, never>;
  readonly "settings-theme-editor-preview": Record<never, never>;
  readonly "settings-theme-editor-preview-title": Record<never, never>;
  readonly "settings-theme-editor-preview-surface": {
    readonly surface: unknown;
  };
  readonly "settings-theme-editor-preview-button": {
    readonly variant: unknown;
  };
  readonly "settings-theme-editor-save": Record<never, never>;
  readonly "settings-theme-editor-delete": Record<never, never>;
  readonly "settings-theme-editor-delete-title": {
    readonly name: unknown;
  };
  readonly "settings-theme-editor-delete-about": Record<never, never>;
  readonly "settings-preferences-wording": Record<never, never>;
  readonly "settings-preferences-wording-standard": Record<never, never>;
  readonly "settings-preferences-wording-pseudo": Record<never, never>;
  readonly "settings-preferences-wording-vernacular": {
    readonly name: unknown;
  };
  readonly "settings-preferences-chat": Record<never, never>;
  readonly "settings-preferences-chat-right": Record<never, never>;
  readonly "settings-preferences-chat-left": Record<never, never>;
  readonly "settings-preferences-chat-bottom": Record<never, never>;
  readonly "settings-cancel": Record<never, never>;
  readonly "settings-done": Record<never, never>;
  readonly "settings-edit": Record<never, never>;
  readonly "settings-remove": Record<never, never>;
  readonly "settings-none": Record<never, never>;
  readonly "settings-creating": Record<never, never>;
  readonly "settings-threads-title": Record<never, never>;
  readonly "settings-threads-revision": {
    readonly revision: unknown;
  };
  readonly "settings-threads-default": Record<never, never>;
  readonly "settings-threads-edited": Record<never, never>;
  readonly "settings-threads-effective-none": Record<never, never>;
  readonly "settings-threads-fault-invalid": Record<never, never>;
  readonly "settings-threads-fault-at-least": {
    readonly min: unknown;
  };
  readonly "settings-threads-fault-at-most": {
    readonly max: unknown;
  };
  readonly "settings-threads-fault-at-most-characters": {
    readonly max: unknown;
  };
  readonly "settings-threads-fault-model-flag": Record<never, never>;
  readonly "settings-threads-fault-model-spaced": Record<never, never>;
  readonly "settings-threads-model-thread-model": Record<never, never>;
  readonly "settings-threads-model-thread-effort": Record<never, never>;
  readonly "settings-threads-model-alias": Record<never, never>;
  readonly "settings-threads-effort-low": Record<never, never>;
  readonly "settings-threads-effort-medium": Record<never, never>;
  readonly "settings-threads-effort-high": Record<never, never>;
  readonly "settings-threads-effort-xhigh": Record<never, never>;
  readonly "settings-threads-effort-max": Record<never, never>;
  readonly "settings-threads-section-north-star-title": Record<never, never>;
  readonly "settings-threads-section-north-star-about": Record<never, never>;
  readonly "settings-threads-section-standing-rules-title": Record<
    never,
    never
  >;
  readonly "settings-threads-section-standing-rules-about": Record<
    never,
    never
  >;
  readonly "settings-threads-section-models-title": Record<never, never>;
  readonly "settings-threads-section-models-about": Record<never, never>;
  readonly "settings-threads-reset-default": Record<never, never>;
  readonly "settings-threads-writing": Record<never, never>;
  readonly "settings-threads-written": {
    readonly revision: unknown;
  };
  readonly "settings-threads-saved": {
    readonly section: unknown;
    readonly revision: unknown;
  };
  readonly "settings-threads-changed-by": Record<never, never>;
  readonly "settings-threads-changed-at": Record<never, never>;
  readonly "settings-threads-conflict-moved-by": {
    readonly subject: unknown;
    readonly time: unknown;
  };
  readonly "settings-threads-conflict-revision": {
    readonly revision: unknown;
  };
  readonly "settings-threads-history-no-change": Record<never, never>;
  readonly "settings-threads-history-diff": Record<never, never>;
  readonly "settings-threads-history-hide-diff": Record<never, never>;
  readonly "settings-threads-history-restore": Record<never, never>;
  readonly "settings-threads-history-restored": {
    readonly revision: unknown;
  };
  readonly "settings-threads-history-show-all": {
    readonly count: unknown;
  };
  readonly "settings-threads-history-none-recorded": Record<never, never>;
  readonly "settings-threads-history-title": Record<never, never>;
  readonly "settings-threads-history-about": Record<never, never>;
  readonly "settings-role-admin": Record<never, never>;
  readonly "settings-role-member": Record<never, never>;
  readonly "settings-role-developer": Record<never, never>;
  readonly "settings-role-dispatcher": Record<never, never>;
  readonly "settings-role-viewer": Record<never, never>;
  readonly "settings-role-hosted-runs": Record<never, never>;
  readonly "settings-role-personal-runners": Record<never, never>;
  readonly "settings-role-unscoped-chat": Record<never, never>;
  readonly "settings-access-invites-unconfigured": Record<never, never>;
  readonly "settings-access-project-unknown": Record<never, never>;
  readonly "settings-access-account-not-permitted": Record<never, never>;
  readonly "settings-access-github-unknown": Record<never, never>;
  readonly "settings-access-github-not-user": Record<never, never>;
  readonly "settings-access-email-held": Record<never, never>;
  readonly "settings-access-email-refused": Record<never, never>;
  readonly "settings-access-github-unavailable": Record<never, never>;
  readonly "settings-access-directory-raced": Record<never, never>;
  readonly "settings-access-directory-unavailable": Record<never, never>;
  readonly "settings-access-link-limit": Record<never, never>;
  readonly "settings-access-last-admin": Record<never, never>;
  readonly "settings-access-not-permitted": Record<never, never>;
  readonly "settings-access-holder-not-admitted": Record<never, never>;
  readonly "settings-access-unknown": {
    readonly code: unknown;
  };
  readonly "settings-access-signed-out": Record<never, never>;
  readonly "settings-access-absent": Record<never, never>;
  readonly "settings-access-failed": Record<never, never>;
  readonly "settings-access-unreachable": Record<never, never>;
  readonly "settings-access-unreadable": Record<never, never>;
  readonly "settings-people-title": Record<never, never>;
  readonly "settings-people-withheld": Record<never, never>;
  readonly "settings-people-truncated": Record<never, never>;
  readonly "settings-people-count": {
    readonly count: unknown;
  };
  readonly "settings-people-other-issuers": {
    readonly count: unknown;
  };
  readonly "settings-people-person": Record<never, never>;
  readonly "settings-people-identities": Record<never, never>;
  readonly "settings-people-identity": Record<never, never>;
  readonly "settings-people-workspace": Record<never, never>;
  readonly "settings-people-applied": Record<never, never>;
  readonly "settings-people-projects": Record<never, never>;
  readonly "settings-people-every-project": Record<never, never>;
  readonly "settings-people-edit-named": {
    readonly name: unknown;
  };
  readonly "settings-people-grid-box": {
    readonly project: unknown;
    readonly role: unknown;
  };
  readonly "settings-person-hosted-runs-question": Record<never, never>;
  readonly "settings-person-hosted-runs-line": Record<never, never>;
  readonly "settings-person-admin-question": Record<never, never>;
  readonly "settings-person-admin-line": Record<never, never>;
  readonly "settings-invitation-mode": Record<never, never>;
  readonly "settings-invitation-mode-person": Record<never, never>;
  readonly "settings-invitation-mode-link": Record<never, never>;
  readonly "settings-invitation-email": Record<never, never>;
  readonly "settings-invitation-email-fault": Record<never, never>;
  readonly "settings-invitation-github": Record<never, never>;
  readonly "settings-invitation-github-fault": Record<never, never>;
  readonly "settings-invitation-accounts": Record<never, never>;
  readonly "settings-invitation-projects-most": {
    readonly count: unknown;
  };
  readonly "settings-invitation-projects-once": Record<never, never>;
  readonly "settings-invitation-role": Record<never, never>;
  readonly "settings-invitation-send": Record<never, never>;
  readonly "settings-invitation-sending": Record<never, never>;
  readonly "settings-invitation-title": {
    readonly tenant: unknown;
  };
  readonly "settings-invitation-joins": {
    readonly tenant: unknown;
  };
  readonly "settings-invite-link-create": Record<never, never>;
  readonly "settings-invite-link-made": Record<never, never>;
  readonly "settings-invite-link-copy": Record<never, never>;
  readonly "settings-invite-link-shown-once": Record<never, never>;
  readonly "settings-invite-links": Record<never, never>;
  readonly "settings-invite-links-access": Record<never, never>;
  readonly "settings-invite-links-status": Record<never, never>;
  readonly "settings-invite-links-used-by": Record<never, never>;
  readonly "settings-invite-links-made-by": Record<never, never>;
  readonly "settings-invite-links-expires": Record<never, never>;
  readonly "settings-invite-links-revoke": Record<never, never>;
  readonly "settings-invite-links-revoke-question": Record<never, never>;
  readonly "settings-invite-links-revoke-line": Record<never, never>;
  readonly "settings-invite-link-open": Record<never, never>;
  readonly "settings-invite-link-used": Record<never, never>;
  readonly "settings-invite-link-revoked": Record<never, never>;
  readonly "settings-invite-link-expired": Record<never, never>;
  readonly "settings-access-tokens-title": Record<never, never>;
  readonly "settings-access-tokens-about": Record<never, never>;
  readonly "settings-access-tokens-none": Record<never, never>;
  readonly "settings-access-tokens-create": Record<never, never>;
  readonly "settings-access-tokens-name": Record<never, never>;
  readonly "settings-access-tokens-name-long": {
    readonly chars: unknown;
  };
  readonly "settings-access-tokens-access": Record<never, never>;
  readonly "settings-access-tokens-read": Record<never, never>;
  readonly "settings-access-tokens-write": Record<never, never>;
  readonly "settings-access-tokens-expires": Record<never, never>;
  readonly "settings-access-tokens-lifetime-days": {
    readonly days: unknown;
  };
  readonly "settings-access-tokens-lifetime-year": Record<never, never>;
  readonly "settings-access-tokens-own": Record<never, never>;
  readonly "settings-access-tokens-send": Record<never, never>;
  readonly "settings-access-tokens-secret": Record<never, never>;
  readonly "settings-access-tokens-copy": Record<never, never>;
  readonly "settings-access-tokens-shown-once": Record<never, never>;
  readonly "settings-access-tokens-use": Record<never, never>;
  readonly "settings-access-tokens-how": Record<never, never>;
  readonly "settings-access-tokens-created": Record<never, never>;
  readonly "settings-access-tokens-status": Record<never, never>;
  readonly "settings-access-tokens-maker": Record<never, never>;
  readonly "settings-access-tokens-days-left": {
    readonly days: unknown;
  };
  readonly "settings-access-tokens-active": Record<never, never>;
  readonly "settings-access-tokens-expiring": Record<never, never>;
  readonly "settings-access-tokens-expired": Record<never, never>;
  readonly "settings-access-tokens-delete": Record<never, never>;
  readonly "settings-access-tokens-delete-question": {
    readonly name: unknown;
  };
  readonly "settings-access-tokens-delete-line": Record<never, never>;
  readonly "settings-access-tokens-forbidden": Record<never, never>;
  readonly "settings-access-tokens-limit": Record<never, never>;
  readonly "settings-access-tokens-name-taken": Record<never, never>;
  readonly "settings-invite-brand": Record<never, never>;
  readonly "settings-invite-needed-title": Record<never, never>;
  readonly "settings-invite-needed": Record<never, never>;
  readonly "settings-invite-joining-title": Record<never, never>;
  readonly "settings-invite-reading": Record<never, never>;
  readonly "settings-invite-own-title": Record<never, never>;
  readonly "settings-invite-own-from": {
    readonly inviter: unknown;
  };
  readonly "settings-invite-own": Record<never, never>;
  readonly "settings-invite-join-title": {
    readonly workspace: unknown;
  };
  readonly "settings-invite-join-from": {
    readonly inviter: unknown;
    readonly role: unknown;
  };
  readonly "settings-invite-join": {
    readonly role: unknown;
    readonly workspace: unknown;
  };
  readonly "settings-invite-ended": Record<never, never>;
  readonly "settings-invite-sign-in-github": Record<never, never>;
  readonly "settings-invite-joining": Record<never, never>;
  readonly "settings-invite-not-valid-title": Record<never, never>;
  readonly "settings-invite-not-valid": Record<never, never>;
  readonly "settings-invite-failed-title": Record<never, never>;
  readonly "settings-invite-failed-next": Record<never, never>;
  readonly "settings-invite-naming-title": Record<never, never>;
  readonly "settings-invite-sign-in": Record<never, never>;
  readonly "settings-invite-open": Record<never, never>;
  readonly "settings-invite-retry": Record<never, never>;
  readonly "settings-permissions-title": Record<never, never>;
  readonly "settings-permissions-project": Record<never, never>;
  readonly "settings-permissions-workspace": Record<never, never>;
  readonly "settings-permissions-site": Record<never, never>;
  readonly "settings-permissions-permission": Record<never, never>;
  readonly "settings-permissions-held-by": Record<never, never>;
  readonly "settings-permissions-remove-holder": {
    readonly holder: unknown;
    readonly permission: unknown;
  };
  readonly "settings-permissions-add": Record<never, never>;
  readonly "settings-permissions-add-to": {
    readonly permission: unknown;
  };
  readonly "settings-permissions-add-title": Record<never, never>;
  readonly "settings-permissions-nothing": Record<never, never>;
  readonly "settings-permissions-holder": Record<never, never>;
  readonly "settings-permissions-filter": Record<never, never>;
  readonly "settings-permissions-choose": Record<never, never>;
  readonly "settings-workspaces-title": Record<never, never>;
  readonly "settings-workspaces-withheld": Record<never, never>;
  readonly "settings-workspaces-count": {
    readonly count: unknown;
  };
  readonly "settings-workspaces-unnamed": {
    readonly count: unknown;
  };
  readonly "settings-workspaces-unnamed-more": {
    readonly count: unknown;
  };
  readonly "settings-workspaces-workspace": Record<never, never>;
  readonly "settings-workspaces-admins": Record<never, never>;
  readonly "settings-workspaces-invites": Record<never, never>;
  readonly "settings-workspaces-create-accounts": Record<never, never>;
  readonly "settings-workspaces-new-people": Record<never, never>;
  readonly "settings-workspaces-existing-accounts": Record<never, never>;
  readonly "settings-workspaces-name-taken": Record<never, never>;
  readonly "settings-workspaces-not-permitted": Record<never, never>;
  readonly "settings-workspaces-created": {
    readonly tenant: unknown;
    readonly github: unknown;
  };
  readonly "settings-workspaces-new": Record<never, never>;
  readonly "settings-workspaces-name": Record<never, never>;
  readonly "settings-workspaces-owner": Record<never, never>;
  readonly "settings-workspaces-create": Record<never, never>;
  readonly "settings-workspaces-note": Record<never, never>;
  readonly "settings-workspaces-note-lines": Record<never, never>;
  readonly "settings-workspaces-link-mode": Record<never, never>;
  readonly "settings-workspaces-link-about": Record<never, never>;
  readonly "settings-workspaces-links": Record<never, never>;
  readonly "settings-accounts-title": Record<never, never>;
  readonly "settings-accounts-about": Record<never, never>;
  readonly "settings-accounts-table": Record<never, never>;
  readonly "settings-accounts-none": Record<never, never>;
  readonly "settings-accounts-add": Record<never, never>;
  readonly "settings-accounts-account": Record<never, never>;
  readonly "settings-accounts-kind": Record<never, never>;
  readonly "settings-accounts-portal": Record<never, never>;
  readonly "settings-accounts-worker": Record<never, never>;
  readonly "settings-accounts-kind-user": Record<never, never>;
  readonly "settings-accounts-kind-organization": Record<never, never>;
  readonly "settings-accounts-installed": Record<never, never>;
  readonly "settings-accounts-missing": Record<never, never>;
  readonly "settings-accounts-update-pending": Record<never, never>;
  readonly "settings-accounts-review": Record<never, never>;
  readonly "settings-delete-project-title": Record<never, never>;
  readonly "settings-delete-project-about": Record<never, never>;
  readonly "settings-delete-project": Record<never, never>;
  readonly "settings-delete-project-question": {
    readonly project: unknown;
  };
  readonly "settings-delete-project-line": {
    readonly project: unknown;
  };
  readonly "settings-delete-project-done": {
    readonly project: unknown;
  };
  readonly "settings-rename-workspace-title": Record<never, never>;
  readonly "settings-rename-workspace-about": {
    readonly workspace: unknown;
  };
  readonly "settings-rename-workspace-label": Record<never, never>;
  readonly "settings-rename-workspace-saved": Record<never, never>;
  readonly "settings-delete-workspace-title": Record<never, never>;
  readonly "settings-delete-workspace-about": Record<never, never>;
  readonly "settings-delete-workspace": Record<never, never>;
  readonly "settings-delete-workspace-question": {
    readonly workspace: unknown;
  };
  readonly "settings-delete-workspace-line": {
    readonly workspace: unknown;
  };
  readonly "settings-delete-workspace-done": {
    readonly workspace: unknown;
  };
  readonly "settings-delete-back": Record<never, never>;
  readonly "settings-delete-held": {
    readonly held: unknown;
  };
  readonly "settings-delete-held-released-ticket": Record<never, never>;
  readonly "settings-delete-held-execution": Record<never, never>;
  readonly "settings-delete-held-session": Record<never, never>;
  readonly "settings-delete-held-action-observation": Record<never, never>;
  readonly "settings-delete-held-project": Record<never, never>;
  readonly "settings-delete-held-personal-runner": Record<never, never>;
  readonly "settings-delete-held-chat-host": Record<never, never>;
  readonly "settings-delete-held-joined": {
    readonly lead: unknown;
    readonly rest: unknown;
  };
  readonly "settings-appearance-theme": Record<never, never>;
  readonly "settings-appearance-theme-none": Record<never, never>;
  readonly "settings-appearance-theme-kept": {
    readonly name: unknown;
  };
  readonly "settings-appearance-theme-copied": Record<never, never>;
  readonly "settings-appearance-theme-own": Record<never, never>;
  readonly "settings-appearance-theme-drifted": {
    readonly name: unknown;
  };
  readonly "settings-appearance-theme-update": Record<never, never>;
  readonly "settings-appearance-theme-saved": Record<never, never>;
  readonly "settings-appearance-theme-cleared": Record<never, never>;
  readonly "settings-appearance-theme-unsaved": Record<never, never>;
  readonly "settings-appearance-icon": Record<never, never>;
  readonly "settings-appearance-banner": Record<never, never>;
  readonly "settings-appearance-icon-hint": {
    readonly types: unknown;
    readonly size: unknown;
  };
  readonly "settings-appearance-banner-hint": {
    readonly types: unknown;
    readonly size: unknown;
  };
  readonly "settings-appearance-image-size": {
    readonly count: unknown;
    readonly unit: unknown;
  };
  readonly "settings-appearance-image-type": {
    readonly types: unknown;
  };
  readonly "settings-appearance-image-large": {
    readonly size: unknown;
  };
  readonly "settings-appearance-image-unsaved": Record<never, never>;
  readonly "settings-appearance-image-uploading": Record<never, never>;
  readonly "settings-appearance-icon-none": Record<never, never>;
  readonly "settings-appearance-banner-none": Record<never, never>;
  readonly "settings-appearance-image-choose": Record<never, never>;
  readonly "settings-appearance-icon-choose": Record<never, never>;
  readonly "settings-appearance-banner-choose": Record<never, never>;
  readonly "settings-appearance-image-clear": Record<never, never>;
  readonly "settings-appearance-icon-clear": Record<never, never>;
  readonly "settings-appearance-banner-clear": Record<never, never>;
  readonly "settings-appearance-icon-saved": Record<never, never>;
  readonly "settings-appearance-icon-cleared": Record<never, never>;
  readonly "settings-appearance-banner-saved": Record<never, never>;
  readonly "settings-appearance-banner-cleared": Record<never, never>;
  readonly "settings-appearance-icon-preview": Record<never, never>;
  readonly "settings-appearance-banner-preview": Record<never, never>;
  readonly "settings-appearance-preview-light": Record<never, never>;
  readonly "settings-appearance-preview-dark": Record<never, never>;
  readonly "settings-appearance-preview-phone": Record<never, never>;
  readonly "settings-appearance-preview-desk": Record<never, never>;
}
