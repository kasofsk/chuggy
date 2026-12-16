export interface PermissionsCopy {
  readonly "permissions-withheld-workspace": Record<never, never>;
  readonly "permissions-withheld-project": Record<never, never>;
  readonly "permissions-withheld-site": Record<never, never>;
  readonly "permissions-nobody": Record<never, never>;
  readonly "permissions-removal-question": Record<never, never>;
  readonly "permissions-removal-line": Record<never, never>;
  readonly "permissions-grant-admin": Record<never, never>;
  readonly "permissions-grant-member": Record<never, never>;
  readonly "permissions-grant-developer": Record<never, never>;
  readonly "permissions-grant-dispatcher": Record<never, never>;
  readonly "permissions-grant-viewer": Record<never, never>;
  readonly "permissions-grant-hosted-runs": Record<never, never>;
  readonly "permissions-grant-personal-runners": Record<never, never>;
  readonly "permissions-grant-unscoped-chat": Record<never, never>;
  readonly "permissions-change": Record<never, never>;
  readonly "permissions-create-accounts": Record<never, never>;
  readonly "permissions-create-workspaces": Record<never, never>;
  readonly "permissions-group-site-admins": Record<never, never>;
  readonly "permissions-group-workspace-admins": Record<never, never>;
  readonly "permissions-group-workspace-members": Record<never, never>;
  readonly "permissions-group-project-admins": Record<never, never>;
  readonly "permissions-group-project-developers": Record<never, never>;
  readonly "permissions-tenant-admins": {
    readonly tenant: unknown;
  };
  readonly "permissions-this-workspace-admins": Record<never, never>;
  readonly "permissions-person": Record<never, never>;
  readonly "permissions-person-named": {
    readonly name: unknown;
  };
  readonly "permissions-person-unaccounted": Record<never, never>;
  readonly "permissions-person-mine": Record<never, never>;
  readonly "permissions-unnamed": {
    readonly count: unknown;
  };
  readonly "permissions-members-grant": Record<never, never>;
  readonly "permissions-developers-grant": Record<never, never>;
  readonly "permissions-developers-viewer-grant": Record<never, never>;
  readonly "permissions-from-project": Record<never, never>;
  readonly "permissions-from-people": Record<never, never>;
}
