import {
  checkedProjectAccessTimeoutMs,
  checkedProjectAccessUrl,
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "./projectAccess.ts";
import { oidcPrincipal, type Principal } from "./principal.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
  type TenantId,
} from "./projectStore.ts";

export const allProjectGrantRelations = [
  "admins",
  "developers",
  "dispatchers",
  "viewers",
  "agents",
] as const;

export type ProjectGrantRelation = (typeof allProjectGrantRelations)[number];

export const allTenantGrantRelations = [
  "admins",
  "members",
  "hosted_execution",
  "personal_runners",
  "unscoped_chat_revoked",
] as const;

export type TenantGrantRelation = (typeof allTenantGrantRelations)[number];

export const allSiteGrantRelations = ["admins"] as const;

export type SiteGrantRelation = (typeof allSiteGrantRelations)[number];

export const allProjectAuthorityRelations = [
  "admin_granters",
  "developer_granters",
  "dispatcher_granters",
  "viewer_granters",
  "authority_managers",
] as const;

export type ProjectAuthorityRelation =
  (typeof allProjectAuthorityRelations)[number];

export const allTenantAuthorityRelations = [
  "admin_granters",
  "member_granters",
  "hosted_execution_granters",
  "personal_runners_granters",
  "unscoped_chat_granters",
  "authority_managers",
] as const;

export type TenantAuthorityRelation =
  (typeof allTenantAuthorityRelations)[number];

export const allSiteAuthorityRelations = [
  "account_creators",
  "tenant_creators",
  "authority_managers",
] as const;

export type SiteAuthorityRelation = (typeof allSiteAuthorityRelations)[number];

export const projectTenantRelation = "tenant";

export const tenantSiteRelation = "site";

export type ProjectGrantHolderRelation =
  ProjectGrantRelation | TenantGrantRelation | SiteGrantRelation;

export type ProjectGrantSubject =
  | { readonly subject: "Principal"; readonly principal: Principal }
  | {
      readonly subject: "Object";
      readonly namespace: string;
      readonly object: string;
    }
  | {
      readonly subject: "Holders";
      readonly namespace: string;
      readonly object: string;
      readonly relation: ProjectGrantHolderRelation;
    };

export interface ProjectGrant {
  readonly namespace: string;
  readonly object: string;
  readonly relation: string;
  readonly holder: ProjectGrantSubject;
}

export interface ProjectGrantPrincipalRequest {
  readonly issuer: string;
  readonly subject: string;
}

export function asProjectGrantRelation(value: string): ProjectGrantRelation {
  const relation = allProjectGrantRelations.find((known) => known === value);
  if (relation === undefined)
    throw new RangeError(`project grant: ${value} is not a project relation`);
  return relation;
}

export function asTenantGrantRelation(value: string): TenantGrantRelation {
  const relation = allTenantGrantRelations.find((known) => known === value);
  if (relation === undefined)
    throw new RangeError(`project grant: ${value} is not a tenant relation`);
  return relation;
}

function projectGrantHolder(
  request: ProjectGrantPrincipalRequest,
): ProjectGrantSubject {
  return {
    subject: "Principal",
    principal: oidcPrincipal(request.issuer, request.subject),
  };
}

export function projectPrincipalGrant(
  request: ProjectGrantPrincipalRequest & {
    readonly tenant: string;
    readonly project: string;
    readonly relation: string;
  },
): ProjectGrant {
  return {
    namespace: projectAccessNamespace,
    object: projectAccessObject({
      tenant: asTenantId(request.tenant),
      project: asProjectId(request.project),
    }),
    relation: asProjectGrantRelation(request.relation),
    holder: projectGrantHolder(request),
  };
}

export function tenantPrincipalGrant(
  request: ProjectGrantPrincipalRequest & {
    readonly tenant: string;
    readonly relation: string;
  },
): ProjectGrant {
  return {
    namespace: projectAccessTenantNamespace,
    object: projectAccessTenantObject(asTenantId(request.tenant)),
    relation: asTenantGrantRelation(request.relation),
    holder: projectGrantHolder(request),
  };
}

export function asSiteGrantRelation(value: string): SiteGrantRelation {
  const relation = allSiteGrantRelations.find((known) => known === value);
  if (relation === undefined)
    throw new RangeError(`project grant: ${value} is not a site relation`);
  return relation;
}

export function sitePrincipalGrant(
  request: ProjectGrantPrincipalRequest & { readonly relation: string },
): ProjectGrant {
  return {
    namespace: projectAccessSiteNamespace,
    object: projectAccessSiteObject,
    relation: asSiteGrantRelation(request.relation),
    holder: projectGrantHolder(request),
  };
}

export const tenantAdministratorRelation: TenantGrantRelation = "admins";

export function tenantAdministratorGrant(
  principal: Principal,
  tenant: TenantId,
): ProjectGrant {
  return {
    namespace: projectAccessTenantNamespace,
    object: projectAccessTenantObject(tenant),
    relation: tenantAdministratorRelation,
    holder: { subject: "Principal", principal },
  };
}

export function tenantMakerGrants(
  principal: Principal,
  tenant: TenantId,
): readonly ProjectGrant[] {
  return [
    tenantAdministratorGrant(principal, tenant),
    {
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
      relation: "personal_runners" satisfies TenantGrantRelation,
      holder: { subject: "Principal", principal },
    },
    ...tenantAuthorityDefaults(tenant),
  ];
}

export function projectRelationGrant(
  principal: Principal,
  partition: Partition,
  relation: ProjectGrantRelation,
): ProjectGrant {
  return {
    namespace: projectAccessNamespace,
    object: projectAccessObject(partition),
    relation,
    holder: { subject: "Principal", principal },
  };
}

export function projectTenantGrant(request: {
  readonly tenant: string;
  readonly project: string;
}): ProjectGrant {
  const tenant = asTenantId(request.tenant);
  return {
    namespace: projectAccessNamespace,
    object: projectAccessObject({
      tenant,
      project: asProjectId(request.project),
    }),
    relation: projectTenantRelation,
    holder: {
      subject: "Object",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(tenant),
    },
  };
}

const siteAdministrators: ProjectGrantSubject = {
  subject: "Holders",
  namespace: projectAccessSiteNamespace,
  object: projectAccessSiteObject,
  relation: "admins",
};

export function siteAuthorityDefaults(): readonly ProjectGrant[] {
  return [
    {
      namespace: projectAccessSiteNamespace,
      object: projectAccessSiteObject,
      relation: "account_creators" satisfies SiteAuthorityRelation,
      holder: siteAdministrators,
    },
    {
      namespace: projectAccessSiteNamespace,
      object: projectAccessSiteObject,
      relation: "tenant_creators" satisfies SiteAuthorityRelation,
      holder: siteAdministrators,
    },
  ];
}

export function tenantAuthorityDefaults(
  tenant: TenantId,
): readonly ProjectGrant[] {
  const object = projectAccessTenantObject(tenant);
  const held = (
    relation: TenantAuthorityRelation,
    holder: ProjectGrantSubject,
  ): ProjectGrant => ({
    namespace: projectAccessTenantNamespace,
    object,
    relation,
    holder,
  });
  const administrators: ProjectGrantSubject = {
    subject: "Holders",
    namespace: projectAccessTenantNamespace,
    object,
    relation: "admins",
  };
  return [
    {
      namespace: projectAccessTenantNamespace,
      object,
      relation: tenantSiteRelation,
      holder: {
        subject: "Object",
        namespace: projectAccessSiteNamespace,
        object: projectAccessSiteObject,
      },
    },
    held("admin_granters", administrators),
    held("member_granters", administrators),
    held("personal_runners_granters", administrators),
    held("unscoped_chat_granters", administrators),
    held("authority_managers", administrators),
    held("hosted_execution_granters", siteAdministrators),
  ];
}

export function projectAuthorityDefaults(
  partition: Partition,
): readonly ProjectGrant[] {
  const object = projectAccessObject(partition);
  const holders: readonly ProjectGrantSubject[] = [
    {
      subject: "Holders",
      namespace: projectAccessNamespace,
      object,
      relation: "admins",
    },
    {
      subject: "Holders",
      namespace: projectAccessTenantNamespace,
      object: projectAccessTenantObject(partition.tenant),
      relation: "admins",
    },
  ];
  return allProjectAuthorityRelations.flatMap((relation) =>
    holders.map((holder) => ({
      namespace: projectAccessNamespace,
      object,
      relation,
      holder,
    })),
  );
}

export interface ProjectGrantSettings {
  readonly writeUrl: string;
  readonly requestTimeoutMs: number;
}

export function checkedProjectGrantSettings(input: {
  readonly writeUrl: string;
  readonly requestTimeoutMs?: number | undefined;
}): ProjectGrantSettings {
  return {
    writeUrl: checkedProjectAccessUrl(
      input.writeUrl,
      "project grant write URL",
    ),
    requestTimeoutMs: checkedProjectAccessTimeoutMs(
      input.requestTimeoutMs,
      "project grant timeout",
    ),
  };
}

export interface ProjectGrantWriter {
  write(grant: ProjectGrant): Promise<void>;

  writeAll(grants: readonly ProjectGrant[]): Promise<void>;

  remove(grant: ProjectGrant): Promise<void>;
}
