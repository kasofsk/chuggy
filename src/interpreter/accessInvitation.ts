import type {
  AccessInvitation,
  AccessInvitationGrants,
} from "../contract/accessPlane.ts";
import type {
  AccessDirectory,
  AccessGithubAccount,
} from "./accessDirectory.ts";
import {
  accessProjectHeld,
  accessProjectRoleGrantKinds,
  accessProjectRoleRelations,
  accessTenantHeld,
  accessTenantListed,
  accessTenantRoleGrantKinds,
  accessTenantRoleRelations,
  accessTupleLinkRelation,
  type AccessTupleReader,
} from "./accessPlane.ts";
import { oidcPrincipalSubject, type Principal } from "./principal.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccess,
} from "./projectAccess.ts";
import {
  projectPrincipalGrant,
  projectTenantRelation,
  tenantPrincipalGrant,
  type ProjectGrant,
  type ProjectGrantWriter,
} from "./projectGrant.ts";
import { asProjectId, type Partition, type TenantId } from "./projectStore.ts";

export const accessGithubPersonKind = "User";

export type AccessGithubLookup =
  | {
      readonly looked: "Found";
      readonly account: AccessGithubAccount;
      readonly kind: string;
    }
  | { readonly looked: "Unknown" }
  | { readonly looked: "Unavailable" };

export interface AccessGithubAccounts {
  lookup(login: string): Promise<AccessGithubLookup>;
}

export interface AccessInvitationPorts {
  readonly access: ProjectAccess;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
  readonly directory?: AccessDirectory | undefined;
  readonly github?: AccessGithubAccounts | undefined;
}

export interface AccessInvitationSettings {
  readonly issuer: string;
}

export interface AccessPersonInvited {
  readonly invited: "Invited";
  readonly subject: string;
  readonly created: boolean;
}

export interface AccessPersonRefusal {
  readonly invited:
    | "AccountNotPermitted"
    | "GithubAccountUnknown"
    | "GithubAccountNotUser"
    | "GithubUnavailable"
    | "EmailHeld"
    | "EmailRefused"
    | "DirectoryRaced";
}

export type AccessInvitationRefusal =
  | AccessPersonRefusal
  | { readonly invited: "Absent" | "NotConfigured" | "Refused" };

export type AccessInvitationResult =
  | AccessPersonInvited
  | { readonly invited: "ProjectUnknown" }
  | AccessInvitationRefusal;

export interface AccessInvitations {
  invite(
    caller: Principal,
    tenant: TenantId,
    invitation: AccessInvitation,
  ): Promise<AccessInvitationResult>;
}

async function accessInvitationProjectHeld(
  tuples: AccessTupleReader,
  partition: Partition,
): Promise<boolean> {
  const tenantObject = projectAccessTenantObject(partition.tenant);
  const page = await tuples.page(
    {
      query: "Object",
      namespace: projectAccessNamespace,
      object: projectAccessObject(partition),
      relation: projectTenantRelation,
    },
    undefined,
  );
  return page.tuples.some(
    (tuple) =>
      tuple.subject.subject === "Set" &&
      tuple.subject.namespace === projectAccessTenantNamespace &&
      tuple.subject.object === tenantObject &&
      tuple.subject.relation === accessTupleLinkRelation,
  );
}

export function accessInvitationGrants(
  issuer: string,
  tenant: TenantId,
  invitation: AccessInvitationGrants,
  subject: string,
): readonly ProjectGrant[] {
  return [
    tenantPrincipalGrant({
      issuer,
      subject,
      tenant,
      relation: accessTenantRoleRelations[invitation.role],
    }),
    ...(invitation.projects ?? []).flatMap((named) =>
      named.roles.map((projectRole) =>
        projectPrincipalGrant({
          issuer,
          subject,
          tenant,
          project: asProjectId(named.project),
          relation: accessProjectRoleRelations[projectRole],
        }),
      ),
    ),
  ];
}

type AccessFound<Refusal> =
  | { readonly found: "Account"; readonly subject: string }
  | { readonly found: "Standing"; readonly refusal: Refusal }
  | { readonly found: "NotPermitted" }
  | { readonly found: "EmailHeld" }
  | { readonly found: "Neither" };

export interface AccessInvitationPerson<Refusal extends object> {
  readonly github: string;
  readonly email: string;
  readonly tenant: TenantId;
  readonly standing: (
    subject: string | undefined,
  ) => Promise<Refusal | undefined>;
}

interface AccessCreation<Refusal extends object> {
  readonly person: AccessInvitationPerson<Refusal>;
  readonly invitedBy: string;
  readonly permitted: () => Promise<boolean>;
}

async function accessInvitationFound<Refusal extends object>(
  directory: AccessDirectory,
  github: AccessGithubAccount,
  creation: AccessCreation<Refusal>,
): Promise<AccessFound<Refusal>> {
  const subject = await directory.githubHolder(github);
  const refusal = await creation.person.standing(subject);
  if (refusal !== undefined) return { found: "Standing", refusal };
  if (subject !== undefined) return { found: "Account", subject };
  if (!(await creation.permitted())) return { found: "NotPermitted" };
  return (await directory.emailHeld(creation.person.email))
    ? { found: "EmailHeld" }
    : { found: "Neither" };
}

function accessInvitationFoundEnded<Refusal extends object>(
  found: AccessFound<Refusal>,
): AccessPersonInvited | AccessPersonRefusal | Refusal | undefined {
  switch (found.found) {
    case "Account":
      return { invited: "Invited", subject: found.subject, created: false };
    case "Standing":
      return found.refusal;
    case "NotPermitted":
      return { invited: "AccountNotPermitted" };
    case "EmailHeld":
      return { invited: "EmailHeld" };
    case "Neither":
      return undefined;
  }
}

async function accessInvitationAccount<Refusal extends object>(
  directory: AccessDirectory,
  github: AccessGithubAccount,
  creation: AccessCreation<Refusal>,
): Promise<AccessPersonInvited | AccessPersonRefusal | Refusal> {
  const ended = accessInvitationFoundEnded(
    await accessInvitationFound(directory, github, creation),
  );
  if (ended !== undefined) return ended;
  const created = await directory.create({
    email: creation.person.email,
    invitedBy: creation.invitedBy,
    tenant: creation.person.tenant,
    github,
  });
  switch (created.created) {
    case "Created":
      return { invited: "Invited", subject: created.subject, created: true };
    case "EmailRefused":
      return { invited: "EmailRefused" };
    case "Conflict":
      return (
        accessInvitationFoundEnded(
          await accessInvitationFound(directory, github, creation),
        ) ?? { invited: "DirectoryRaced" }
      );
  }
}

async function accessInvitationGithub(
  github: AccessGithubAccounts,
  login: string,
): Promise<AccessGithubAccount | AccessPersonRefusal> {
  const looked = await github.lookup(login);
  switch (looked.looked) {
    case "Unknown":
      return { invited: "GithubAccountUnknown" };
    case "Unavailable":
      return { invited: "GithubUnavailable" };
    case "Found":
      return looked.kind === accessGithubPersonKind
        ? looked.account
        : { invited: "GithubAccountNotUser" };
  }
}

export interface AccessInvitationPersonPorts {
  readonly access: ProjectAccess;
  readonly directory: AccessDirectory;
  readonly github: AccessGithubAccounts;
}

export async function accessInvitationPerson<Refusal extends object>(
  ports: AccessInvitationPersonPorts,
  settings: AccessInvitationSettings,
  caller: Principal,
  person: AccessInvitationPerson<Refusal>,
): Promise<AccessPersonInvited | AccessPersonRefusal | Refusal> {
  const invitedBy = oidcPrincipalSubject(settings.issuer, caller);
  if (invitedBy === undefined)
    throw new RangeError(
      "access invitation: the caller is not a subject of the plane's issuer",
    );
  const account = await accessInvitationGithub(ports.github, person.github);
  if ("invited" in account) return account;
  return accessInvitationAccount(ports.directory, account, {
    person,
    invitedBy,
    permitted: async () =>
      (await ports.access.authorizeSite(caller, "CreateAccount")) !== undefined,
  });
}

export async function accessInvitationGrantable(
  access: ProjectAccess,
  caller: Principal,
  tenant: TenantId,
  invitation: AccessInvitationGrants,
): Promise<boolean> {
  if (
    !(await accessTenantHeld(
      access,
      caller,
      tenant,
      accessTenantRoleGrantKinds[invitation.role],
    ))
  )
    return false;
  for (const named of invitation.projects ?? [])
    for (const role of named.roles)
      if (
        !(await accessProjectHeld(
          access,
          caller,
          { tenant, project: asProjectId(named.project) },
          accessProjectRoleGrantKinds[role],
        ))
      )
        return false;
  return true;
}

export interface AccessInvitationNotAdmitted {
  readonly invited: "Absent" | "ProjectUnknown" | "Refused";
}

export async function accessInvitationAdmitted(
  ports: Pick<AccessInvitationPorts, "access" | "tuples">,
  caller: Principal,
  tenant: TenantId,
  invitation: AccessInvitationGrants,
): Promise<AccessInvitationNotAdmitted | undefined> {
  if (!(await accessTenantListed(ports.access, caller, tenant)))
    return { invited: "Absent" };
  for (const named of invitation.projects ?? [])
    if (
      !(await accessInvitationProjectHeld(ports.tuples, {
        tenant,
        project: asProjectId(named.project),
      }))
    )
      return { invited: "ProjectUnknown" };
  return (await accessInvitationGrantable(
    ports.access,
    caller,
    tenant,
    invitation,
  ))
    ? undefined
    : { invited: "Refused" };
}

export function accessInvitations(
  ports: AccessInvitationPorts,
  settings: AccessInvitationSettings,
): AccessInvitations {
  return {
    invite: async (caller, tenant, invitation) => {
      const { directory, github } = ports;
      if (directory === undefined || github === undefined)
        return { invited: "NotConfigured" };
      const refused = await accessInvitationAdmitted(
        ports,
        caller,
        tenant,
        invitation,
      );
      if (refused !== undefined) return refused;
      const result = await accessInvitationPerson<never>(
        { access: ports.access, directory, github },
        settings,
        caller,
        {
          github: invitation.github,
          email: invitation.email,
          tenant,
          standing: () => Promise.resolve(undefined),
        },
      );
      if (result.invited !== "Invited") return result;
      for (const grant of accessInvitationGrants(
        settings.issuer,
        tenant,
        invitation,
        result.subject,
      ))
        await ports.grants.write(grant);
      return result;
    },
  };
}
