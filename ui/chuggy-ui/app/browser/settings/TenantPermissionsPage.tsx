import type { ReactNode } from "react";

import type {
  AccessTenantAbilities,
  AccessTenantAuthorities,
  AccessTenantAuthority,
  AccessTenantPeople,
} from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { ApiPorts } from "../../core/apiRequest.ts";
import {
  apiAddTenantAuthorityGroup,
  apiAddTenantAuthorityPerson,
  apiRemoveTenantAuthorityGroup,
  apiRemoveTenantAuthorityPerson,
} from "../../core/accessRoutes.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  tenantPermissionAdmits,
  tenantPermissionRows,
  tenantPermissionsWithheld,
} from "../../core/permissions.ts";
import {
  permissionsChange,
  type PermissionChange,
  type PermissionHolderRoutes,
} from "./permissionsChange.ts";
import { PermissionsSection } from "./PermissionsSection.tsx";
import { SettingsPage, useSettingsTenant } from "./SettingsPage.tsx";
import { useTenantAbilities, useTenantPeople } from "./tenantPeopleResource.ts";
import {
  tenantPermissionsReread,
  useTenantAuthorities,
} from "./tenantPermissionsResource.ts";

function tenantPermissionRoutes(
  ports: ApiPorts,
  tenant: string,
  authority: AccessTenantAuthority,
  change: PermissionChange,
): PermissionHolderRoutes {
  switch (change) {
    case "Removal":
      return {
        group: (group) =>
          apiRemoveTenantAuthorityGroup(ports, tenant, authority, group),
        person: (subject) =>
          apiRemoveTenantAuthorityPerson(ports, tenant, authority, subject),
        tenant: undefined,
      };
    case "Addition":
      return {
        group: (group) =>
          apiAddTenantAuthorityGroup(ports, tenant, authority, group),
        person: (subject) =>
          apiAddTenantAuthorityPerson(ports, tenant, authority, subject),
        tenant: undefined,
      };
  }
}

function TenantPermissions(props: {
  readonly tenant: string;
  readonly read: PanelState<AccessTenantAuthorities>;
  readonly abilities: AccessTenantAbilities | undefined;
  readonly people: AccessTenantPeople | undefined;
}): ReactNode {
  const tenant = props.tenant;
  const text = useCopyText();
  const change = permissionsChange<AccessTenantAuthority>({
    tenant,
    scope: [tenant],
    level: "Tenant",
    abilities: props.abilities,
    people: props.people,
    admits: tenantPermissionAdmits,
    routes: (ports, authority, sent) =>
      tenantPermissionRoutes(ports, tenant, authority, sent),
    text,
    reread: (client) => tenantPermissionsReread(client, tenant),
  });
  return (
    <PermissionsSection
      label={{ id: "settings-permissions-workspace" }}
      read={props.read}
      rows={tenantPermissionRows}
      withheld={tenantPermissionsWithheld}
      removal={change.removal}
      addition={change.addition}
    />
  );
}

export function TenantPermissionsPage(): ReactNode {
  const tenant = useSettingsTenant();
  const read = useTenantAuthorities(tenant);
  const abilities = useTenantAbilities(tenant);
  const people = useTenantPeople(tenant);
  const text = useCopyText();
  return (
    <SettingsPage title={text({ id: "settings-permissions-title" })}>
      <TenantPermissions
        tenant={tenant}
        read={read}
        abilities={abilities.state === "Ready" ? abilities.value : undefined}
        people={people.state === "Ready" ? people.value : undefined}
      />
    </SettingsPage>
  );
}
