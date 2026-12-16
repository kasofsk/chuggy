import {
  accessOwnedTenantSchema,
  type AccessOwnerInvitation,
} from "../contract/accessPlane.ts";
import {
  accessGroupHolder,
  accessSiteAuthorityRelations,
  accessTenantPlace,
} from "./accessAuthorities.ts";
import type { AccessDirectory } from "./accessDirectory.ts";
import {
  accessInvitationPerson,
  type AccessGithubAccounts,
  type AccessInvitationRefusal,
  type AccessInvitationSettings,
  type AccessPersonInvited,
} from "./accessInvitation.ts";
import { oidcPrincipal, type Principal } from "./principal.ts";
import {
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  type ProjectAccess,
} from "./projectAccess.ts";
import type { TenantClaims } from "./projectCreation.ts";
import {
  tenantMakerGrants,
  type ProjectGrant,
  type ProjectGrantWriter,
} from "./projectGrant.ts";
import { asTenantId, type TenantId } from "./projectStore.ts";

export interface AccessOwnerInvitationPorts {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly grants: ProjectGrantWriter;
  readonly directory?: AccessDirectory | undefined;
  readonly github?: AccessGithubAccounts | undefined;
}

export interface AccessOwnerTenantTaken {
  readonly invited: "TenantTaken";
}

export type AccessOwnerInvitationResult =
  AccessPersonInvited | AccessOwnerTenantTaken | AccessInvitationRefusal;

export interface AccessOwnerInvitations {
  invite(
    caller: Principal,
    invitation: AccessOwnerInvitation,
  ): Promise<AccessOwnerInvitationResult>;
}

export async function accessOwnerInvitationAdmitted(
  access: ProjectAccess,
  caller: Principal,
  invitation: Pick<AccessOwnerInvitation, "createAccounts">,
): Promise<{ readonly invited: "Absent" | "Refused" } | undefined> {
  if ((await access.authorizeSite(caller, "CreateTenant")) === undefined)
    return { invited: "Absent" };
  if (
    invitation.createAccounts &&
    (await access.authorizeSite(caller, "ManageSiteAuthorities")) === undefined
  )
    return { invited: "Refused" };
  return undefined;
}

async function accessOwnerInvitationStanding(
  ports: AccessOwnerInvitationPorts,
  issuer: string,
  tenant: TenantId,
  subject: string | undefined,
): Promise<AccessOwnerTenantTaken | undefined> {
  if (
    subject !== undefined &&
    (await ports.access.authorizeTenant(
      oidcPrincipal(issuer, subject),
      tenant,
      "AdministerTenant",
    )) !== undefined
  )
    return undefined;
  return (await ports.claims.claimed(tenant))
    ? { invited: "TenantTaken" }
    : undefined;
}

export function accessOwnerInvitationGrants(
  issuer: string,
  tenant: TenantId,
  subject: string,
  createAccounts: boolean,
): readonly ProjectGrant[] {
  return [
    ...tenantMakerGrants(oidcPrincipal(issuer, subject), tenant),
    ...(createAccounts
      ? [
          {
            namespace: projectAccessSiteNamespace,
            object: projectAccessSiteObject,
            relation: accessSiteAuthorityRelations.AccountCreators,
            holder: accessGroupHolder(
              accessTenantPlace(tenant),
              "TenantAdmins",
            ),
          },
        ]
      : []),
  ];
}

export function accessOwnerInvitations(
  ports: AccessOwnerInvitationPorts,
  settings: AccessInvitationSettings,
): AccessOwnerInvitations {
  return {
    invite: async (caller, invitation) => {
      const { directory, github } = ports;
      if (directory === undefined || github === undefined)
        return { invited: "NotConfigured" };
      if (!accessOwnedTenantSchema.safeParse(invitation.tenant).success)
        throw new RangeError(
          "access owner invitation: the tenant is not a name a new tenant may take",
        );
      const tenant = asTenantId(invitation.tenant);
      const refused = await accessOwnerInvitationAdmitted(
        ports.access,
        caller,
        invitation,
      );
      if (refused !== undefined) return refused;
      const result = await accessInvitationPerson(
        { access: ports.access, directory, github },
        settings,
        caller,
        {
          github: invitation.github,
          email: invitation.email,
          tenant,
          standing: (subject) =>
            accessOwnerInvitationStanding(
              ports,
              settings.issuer,
              tenant,
              subject,
            ),
        },
      );
      if (result.invited !== "Invited") return result;
      for (const grant of accessOwnerInvitationGrants(
        settings.issuer,
        tenant,
        result.subject,
        invitation.createAccounts,
      ))
        await ports.grants.write(grant);
      return result;
    },
  };
}
