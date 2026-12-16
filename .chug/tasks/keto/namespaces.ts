import { Namespace, Context, SubjectSet } from "@ory/keto-namespace-types";

class User implements Namespace {}

class Site implements Namespace {
  related: {
    admins: User[];
    account_creators: (User | SubjectSet<Site, "admins"> | SubjectSet<Tenant, "admins">)[];
    tenant_creators: (User | SubjectSet<Site, "admins"> | SubjectSet<Tenant, "admins">)[];
    authority_managers: User[];
  };
  permits = {
    administer: (ctx: Context): boolean => this.related.admins.includes(ctx.subject),
    create_account: (ctx: Context): boolean => this.related.account_creators.includes(ctx.subject),
    create_tenant: (ctx: Context): boolean => this.related.tenant_creators.includes(ctx.subject),
    manage_authorities: (ctx: Context): boolean =>
      this.related.authority_managers.includes(ctx.subject) || this.permits.administer(ctx),
  };
}

class Tenant implements Namespace {
  related: {
    admins: User[];
    members: User[];
    hosted_execution: User[];
    personal_runners: User[];
    unscoped_chat_revoked: User[];
    site: Site[];
    admin_granters: (User | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    member_granters: (User | SubjectSet<Tenant, "admins"> | SubjectSet<Tenant, "members"> | SubjectSet<Site, "admins">)[];
    hosted_execution_granters: (User | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    personal_runners_granters: (User | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    unscoped_chat_granters: (User | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    authority_managers: (User | SubjectSet<Tenant, "admins">)[];
  };
  permits = {
    administer: (ctx: Context): boolean =>
      this.related.admins.includes(ctx.subject),
    invite: (ctx: Context): boolean => this.permits.administer(ctx),
    execute_hosted: (ctx: Context): boolean =>
      this.related.hosted_execution.includes(ctx.subject),
    register_personal_runner: (ctx: Context): boolean =>
      this.related.personal_runners.includes(ctx.subject),
    open_unscoped_chat: (ctx: Context): boolean =>
      (this.related.admins.includes(ctx.subject) || this.related.members.includes(ctx.subject)) &&
      !this.related.unscoped_chat_revoked.includes(ctx.subject),
    grant_admin: (ctx: Context): boolean => this.related.admin_granters.includes(ctx.subject),
    grant_member: (ctx: Context): boolean => this.related.member_granters.includes(ctx.subject),
    grant_hosted_execution: (ctx: Context): boolean =>
      this.related.hosted_execution_granters.includes(ctx.subject),
    grant_personal_runners: (ctx: Context): boolean =>
      this.related.personal_runners_granters.includes(ctx.subject),
    grant_unscoped_chat: (ctx: Context): boolean =>
      this.related.unscoped_chat_granters.includes(ctx.subject),
    manage_site_held_authorities: (ctx: Context): boolean =>
      this.related.site.traverse((s) => s.permits.manage_authorities(ctx)),
    manage_authorities: (ctx: Context): boolean =>
      this.related.authority_managers.includes(ctx.subject) ||
      this.related.site.traverse((s) => s.permits.manage_authorities(ctx)),
  };
}

class Project implements Namespace {
  related: {
    tenant: Tenant[];
    admins: User[];
    developers: User[];
    dispatchers: User[];
    viewers: User[];
    agents: User[];
    admin_granters: (User | SubjectSet<Project, "admins"> | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    developer_granters: (User | SubjectSet<Project, "admins"> | SubjectSet<Project, "developers"> | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    dispatcher_granters: (User | SubjectSet<Project, "admins"> | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    viewer_granters: (User | SubjectSet<Project, "admins"> | SubjectSet<Project, "developers"> | SubjectSet<Tenant, "admins"> | SubjectSet<Site, "admins">)[];
    authority_managers: (User | SubjectSet<Project, "admins"> | SubjectSet<Tenant, "admins">)[];
  };
  permits = {
    administer: (ctx: Context): boolean =>
      this.related.admins.includes(ctx.subject) ||
      this.related.tenant.traverse((t) => t.permits.administer(ctx)),
    develop: (ctx: Context): boolean =>
      this.related.developers.includes(ctx.subject) ||
      this.permits.administer(ctx),
    read: (ctx: Context): boolean =>
      this.permits.develop(ctx) ||
      this.related.agents.includes(ctx.subject) ||
      this.related.viewers.includes(ctx.subject),
    dispatch: (ctx: Context): boolean =>
      this.related.dispatchers.includes(ctx.subject) ||
      this.permits.administer(ctx),
    execute: (ctx: Context): boolean => this.permits.develop(ctx),
    manage_selector: (ctx: Context): boolean => this.permits.administer(ctx),
    override_ticket_config: (ctx: Context): boolean => this.permits.administer(ctx),
    skip_planned_evaluations: (ctx: Context): boolean => this.permits.administer(ctx),
    merge_proposals: (ctx: Context): boolean => this.permits.administer(ctx),
    make_access_tokens: (ctx: Context): boolean =>
      this.permits.administer(ctx) ||
      (this.permits.read(ctx) && this.related.tenant.traverse((t) => t.permits.register_personal_runner(ctx))),
    chat_metadata: (ctx: Context): boolean => this.permits.read(ctx),
    grant_admin: (ctx: Context): boolean => this.related.admin_granters.includes(ctx.subject),
    grant_developer: (ctx: Context): boolean => this.related.developer_granters.includes(ctx.subject),
    grant_dispatcher: (ctx: Context): boolean => this.related.dispatcher_granters.includes(ctx.subject),
    grant_viewer: (ctx: Context): boolean => this.related.viewer_granters.includes(ctx.subject),
    manage_authorities: (ctx: Context): boolean =>
      this.related.authority_managers.includes(ctx.subject) ||
      this.related.tenant.traverse((t) => t.permits.manage_authorities(ctx)),
  };
}
