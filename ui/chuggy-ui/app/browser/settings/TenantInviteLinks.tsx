import type { ReactNode } from "react";

import type {
  AccessInviteLink,
  AccessTenantAbilities,
} from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { apiRevokeTenantInviteLink } from "../../core/accessRoutes.ts";
import {
  inviteLinkAccess,
  inviteLinkRevocable,
  inviteLinksWords,
} from "../../core/inviteLinks.ts";
import {
  inviteLinkRevocationWrite,
  InviteLinksListing,
  InviteLinkWho,
} from "./InviteLinksListing.tsx";
import { tenantInviteLinksReread } from "./tenantPeopleResource.ts";
import { TenantHeldProjects, TenantHeldWords } from "./TenantPersonRow.tsx";

function TenantInviteLinkAccess(props: {
  readonly tenant: string;
  readonly link: AccessInviteLink;
}): ReactNode {
  const access = inviteLinkAccess(props.link);
  return (
    <div className="grid min-w-0 justify-items-start gap-1">
      <TenantHeldWords held={access.held} />
      {access.every || access.lines.length > 0 ? (
        <TenantHeldProjects
          tenant={props.tenant}
          every={access.every}
          lines={access.lines}
        />
      ) : null}
    </div>
  );
}

export function TenantInviteLinks(props: {
  readonly tenant: string;
  readonly links: readonly AccessInviteLink[];
  readonly abilities: AccessTenantAbilities | undefined;
}): ReactNode {
  const text = useCopyText();
  const { tenant, abilities } = props;
  return (
    <InviteLinksListing
      links={props.links}
      first={{
        heading: inviteLinksWords.access,
        cell: (link) => <TenantInviteLinkAccess tenant={tenant} link={link} />,
      }}
      third={{
        heading: inviteLinksWords.usedBy,
        cell: (link, nowMs) =>
          link.state === "Used" ? (
            <InviteLinkWho
              person={link.usedBy}
              atMs={link.usedAtMs}
              nowMs={nowMs}
            />
          ) : undefined,
      }}
      revocable={(link) => inviteLinkRevocable(abilities, link)}
      revocation={inviteLinkRevocationWrite(
        ["tenant-invite-link-revocation", tenant],
        (ports, link) => apiRevokeTenantInviteLink(ports, tenant, link),
        (client) => tenantInviteLinksReread(client, tenant),
        text,
      )}
    />
  );
}
