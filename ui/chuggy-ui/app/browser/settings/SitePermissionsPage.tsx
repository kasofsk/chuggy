import type { ReactNode } from "react";

import type {
  AccessSiteAuthorities,
  AccessSiteAuthority,
  AccessTenantPeople,
} from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { ApiPorts } from "../../core/apiRequest.ts";
import {
  apiAddSiteAuthorityGroup,
  apiAddSiteAuthorityPerson,
  apiAddSiteAuthorityTenant,
  apiRemoveSiteAuthorityGroup,
  apiRemoveSiteAuthorityPerson,
  apiRemoveSiteAuthorityTenant,
} from "../../core/accessRoutes.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  sitePermissionAdmits,
  sitePermissionRows,
  sitePermissionsWithheld,
} from "../../core/permissions.ts";
import {
  permissionsChange,
  type PermissionChange,
  type PermissionHolderRoutes,
} from "./permissionsChange.ts";
import { PermissionsSection } from "./PermissionsSection.tsx";
import { SettingsPage, useSettingsTenant } from "./SettingsPage.tsx";
import { useTenantPeople } from "./tenantPeopleResource.ts";
import {
  tenantPermissionsReread,
  useSiteAuthorities,
} from "./tenantPermissionsResource.ts";

function sitePermissionRoutes(
  ports: ApiPorts,
  authority: AccessSiteAuthority,
  change: PermissionChange,
): PermissionHolderRoutes {
  const creators = authority === "AccountCreators";
  switch (change) {
    case "Removal":
      return {
        group: (group) => apiRemoveSiteAuthorityGroup(ports, authority, group),
        person: (subject) =>
          apiRemoveSiteAuthorityPerson(ports, authority, subject),
        tenant: creators
          ? (tenant) => apiRemoveSiteAuthorityTenant(ports, tenant)
          : undefined,
      };
    case "Addition":
      return {
        group: (group) => apiAddSiteAuthorityGroup(ports, authority, group),
        person: (subject) =>
          apiAddSiteAuthorityPerson(ports, authority, subject),
        tenant: creators
          ? (tenant) => apiAddSiteAuthorityTenant(ports, tenant)
          : undefined,
      };
  }
}

function SitePermissions(props: {
  readonly tenant: string;
  readonly read: PanelState<AccessSiteAuthorities>;
  readonly people: AccessTenantPeople | undefined;
}): ReactNode {
  const text = useCopyText();
  const change = permissionsChange<AccessSiteAuthority>({
    tenant: props.tenant,
    scope: [props.tenant],
    level: "Site",
    abilities: undefined,
    people: props.people,
    admits: sitePermissionAdmits,
    routes: sitePermissionRoutes,
    text,
    reread: (client) => tenantPermissionsReread(client, props.tenant),
  });
  return (
    <PermissionsSection
      label={{ id: "settings-permissions-site" }}
      read={props.read}
      rows={sitePermissionRows}
      withheld={sitePermissionsWithheld}
      removal={change.removal}
      addition={change.addition}
    />
  );
}

export function SitePermissionsPage(): ReactNode {
  const tenant = useSettingsTenant();
  const site = useSiteAuthorities(tenant);
  const read = useTenantPeople(tenant);
  const text = useCopyText();
  return (
    <SettingsPage title={text({ id: "settings-permissions-title" })}>
      <SitePermissions
        tenant={tenant}
        read={site}
        people={read.state === "Ready" ? read.value : undefined}
      />
    </SettingsPage>
  );
}
