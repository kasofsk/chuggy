import {
  asAuthorityKind,
  asAuthoritySubject,
  type Authority,
} from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
  type TenantId,
} from "./projectStore.ts";

export const allProjectAccessKinds = [
  "Read",
  "Mutate",
  "DispatchTicket",
  "ManageProjectSelector",
  "OverrideTicketConfig",
  "SkipPlannedEvaluations",
  "MergeProposals",
  "MakeAccessTokens",
  "ChatMetadata",
  "Execute",
  "Administer",
  "GrantProjectAdmin",
  "GrantDeveloper",
  "GrantDispatcher",
  "GrantViewer",
  "ManageProjectAuthorities",
] as const;

export type ProjectAccessKind = (typeof allProjectAccessKinds)[number];

export function asProjectAccessKind(value: string): ProjectAccessKind {
  const kind = allProjectAccessKinds.find((known) => known === value);
  if (kind === undefined)
    throw new RangeError(`project access kind: ${value} is not a known kind`);
  return kind;
}

export const allTenantAccessKinds = [
  "AdministerTenant",
  "ExecuteHosted",
  "GrantTenantAdmin",
  "GrantMember",
  "GrantHostedExecution",
  "RegisterPersonalRunner",
  "GrantPersonalRunners",
  "OpenUnscopedChat",
  "GrantUnscopedChat",
  "ManageTenantAuthorities",
  "ManageSiteHeldAuthorities",
] as const;

export type TenantAccessKind = (typeof allTenantAccessKinds)[number];

export const allSiteAccessKinds = [
  "AdministerSite",
  "CreateAccount",
  "CreateTenant",
  "ManageSiteAuthorities",
] as const;

export type SiteAccessKind = (typeof allSiteAccessKinds)[number];

export const projectAccessNamespace = "Project";

export const projectAccessTenantNamespace = "Tenant";

export const projectAccessSiteNamespace = "Site";

export const projectAccessSiteObject = "main";

export const projectAccessPermits: Readonly<Record<ProjectAccessKind, string>> =
  {
    Read: "read",
    Mutate: "develop",
    DispatchTicket: "dispatch",
    ManageProjectSelector: "manage_selector",
    OverrideTicketConfig: "override_ticket_config",
    SkipPlannedEvaluations: "skip_planned_evaluations",
    MergeProposals: "merge_proposals",
    MakeAccessTokens: "make_access_tokens",
    ChatMetadata: "chat_metadata",
    Execute: "execute",
    Administer: "administer",
    GrantProjectAdmin: "grant_admin",
    GrantDeveloper: "grant_developer",
    GrantDispatcher: "grant_dispatcher",
    GrantViewer: "grant_viewer",
    ManageProjectAuthorities: "manage_authorities",
  };

export const tenantAccessPermits: Readonly<Record<TenantAccessKind, string>> = {
  AdministerTenant: "administer",
  ExecuteHosted: "execute_hosted",
  GrantTenantAdmin: "grant_admin",
  GrantMember: "grant_member",
  GrantHostedExecution: "grant_hosted_execution",
  RegisterPersonalRunner: "register_personal_runner",
  GrantPersonalRunners: "grant_personal_runners",
  OpenUnscopedChat: "open_unscoped_chat",
  GrantUnscopedChat: "grant_unscoped_chat",
  ManageTenantAuthorities: "manage_authorities",
  ManageSiteHeldAuthorities: "manage_site_held_authorities",
};

export const siteAccessPermits: Readonly<Record<SiteAccessKind, string>> = {
  AdministerSite: "administer",
  CreateAccount: "create_account",
  CreateTenant: "create_tenant",
  ManageSiteAuthorities: "manage_authorities",
};

export function projectAccessObject(partition: Partition): string {
  return `${projectAccessTenantObject(partition.tenant)}${partition.project}`;
}

export function projectAccessObjectPartition(
  object: string,
): Partition | undefined {
  const colon = object.indexOf(":");
  const length = object.slice(0, Math.max(colon, 0));
  if (!/^[1-9][0-9]*$/u.test(length)) return undefined;
  const tenantEnd = colon + 1 + Number(length);
  if (tenantEnd >= object.length) return undefined;
  try {
    return {
      tenant: asTenantId(object.slice(colon + 1, tenantEnd)),
      project: asProjectId(object.slice(tenantEnd)),
    };
  } catch (failure) {
    if (failure instanceof RangeError) return undefined;
    throw failure;
  }
}

export function projectAccessTenantObject(tenant: string): string {
  return `${String(tenant.length)}:${tenant}`;
}

export function projectAccessObjectTenant(
  object: string,
): TenantId | undefined {
  const colon = object.indexOf(":");
  const length = object.slice(0, Math.max(colon, 0));
  if (!/^[1-9][0-9]*$/u.test(length)) return undefined;
  if (object.length !== colon + 1 + Number(length)) return undefined;
  try {
    return asTenantId(object.slice(colon + 1));
  } catch (failure) {
    if (failure instanceof RangeError) return undefined;
    throw failure;
  }
}

export const projectAccessProbe = "readiness";

export const memberAuthorityKind = asAuthorityKind("Member");

export function memberAuthority(principal: Principal): Authority {
  return { kind: memberAuthorityKind, subject: asAuthoritySubject(principal) };
}

export class ProjectAccessUnavailable extends Error {
  constructor(why: string) {
    super(`project access: ${why}`);
    this.name = "ProjectAccessUnavailable";
  }
}

export interface ProjectAccessSettings {
  readonly readUrl: string;
  readonly requestTimeoutMs: number;
}

export const projectAccessTimeoutMsDefault = 5_000;

export function checkedProjectAccessUrl(value: string, what: string): string {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new RangeError(`${what} must be HTTP or HTTPS`);
  if (url.username !== "" || url.password !== "")
    throw new RangeError(`${what} must carry no credentials`);
  return url.toString();
}

export function checkedProjectAccessTimeoutMs(
  value: number | undefined,
  what: string,
): number {
  const timeout = value ?? projectAccessTimeoutMsDefault;
  if (!Number.isSafeInteger(timeout) || timeout < 1)
    throw new RangeError(`${what} must be a positive integer`);
  return timeout;
}

export function checkedProjectAccessSettings(input: {
  readonly readUrl: string;
  readonly requestTimeoutMs?: number | undefined;
}): ProjectAccessSettings {
  return {
    readUrl: checkedProjectAccessUrl(input.readUrl, "project access read URL"),
    requestTimeoutMs: checkedProjectAccessTimeoutMs(
      input.requestTimeoutMs,
      "project access timeout",
    ),
  };
}

export interface ProjectAccess {
  authorize(
    principal: Principal,
    partition: Partition,
    access: ProjectAccessKind,
  ): Promise<Authority | undefined>;

  authorizeTenant(
    principal: Principal,
    tenant: TenantId,
    access: TenantAccessKind,
  ): Promise<Authority | undefined>;

  authorizeSite(
    principal: Principal,
    access: SiteAccessKind,
  ): Promise<Authority | undefined>;
}

export async function hostedRunsGranted(
  access: ProjectAccess,
  principal: Principal,
  tenant: TenantId,
): Promise<boolean> {
  return (
    (await access.authorizeTenant(principal, tenant, "ExecuteHosted")) !==
    undefined
  );
}

export async function memberAuthorities(
  access: ProjectAccess,
  partition: Partition,
  principals: readonly Principal[],
  principalsMax: number,
): Promise<ReadonlyMap<Principal, Authority>> {
  const distinct = [...new Set(principals)];
  if (distinct.length > principalsMax)
    throw new RangeError(
      `project access: a page naming ${String(distinct.length)} principals is past the ${String(principalsMax)} one may ask about`,
    );
  const admitted = new Map<Principal, Authority>();
  for (const principal of distinct) {
    const authority = await access.authorize(principal, partition, "Read");
    if (authority !== undefined) admitted.set(principal, authority);
  }
  return admitted;
}
