import { useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type {
  AccessProjectAuthority,
  AccessProjectPeople,
} from "../../../../../src/contract/accessPlane.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { ApiPorts } from "../../core/apiRequest.ts";
import {
  apiAddProjectAuthorityGroup,
  apiAddProjectAuthorityPerson,
  apiRemoveProjectAuthorityGroup,
  apiRemoveProjectAuthorityPerson,
} from "../../core/accessRoutes.ts";
import {
  projectPermissionAdmits,
  projectPermissionRows,
  projectPermissionsWithheld,
} from "../../core/permissions.ts";
import { settingsRoutes } from "../../core/settingsNav.ts";
import {
  permissionsChange,
  type PermissionChange,
  type PermissionHolderRoutes,
} from "./permissionsChange.ts";
import { PermissionsSection } from "./PermissionsSection.tsx";
import {
  projectPermissionsReread,
  useProjectAuthorities,
  useProjectPeople,
} from "./projectPermissionsResource.ts";
import { SettingsPage } from "./SettingsPage.tsx";

function projectPermissionRoutes(
  ports: ApiPorts,
  partition: PartitionIdentity,
  authority: AccessProjectAuthority,
  change: PermissionChange,
): PermissionHolderRoutes {
  const { tenant, project } = partition;
  switch (change) {
    case "Removal":
      return {
        group: (group) =>
          apiRemoveProjectAuthorityGroup(
            ports,
            tenant,
            project,
            authority,
            group,
          ),
        person: (subject) =>
          apiRemoveProjectAuthorityPerson(
            ports,
            tenant,
            project,
            authority,
            subject,
          ),
        tenant: undefined,
      };
    case "Addition":
      return {
        group: (group) =>
          apiAddProjectAuthorityGroup(ports, tenant, project, authority, group),
        person: (subject) =>
          apiAddProjectAuthorityPerson(
            ports,
            tenant,
            project,
            authority,
            subject,
          ),
        tenant: undefined,
      };
  }
}

function ProjectPermissions(props: {
  readonly partition: PartitionIdentity;
  readonly people: AccessProjectPeople | undefined;
}): ReactNode {
  const partition = props.partition;
  const read = useProjectAuthorities(partition);
  const text = useCopyText();
  const change = permissionsChange<AccessProjectAuthority>({
    tenant: partition.tenant,
    scope: [partition.tenant, partition.project],
    level: "Project",
    abilities: undefined,
    people: props.people,
    admits: projectPermissionAdmits,
    routes: (ports, authority, sent) =>
      projectPermissionRoutes(ports, partition, authority, sent),
    text,
    reread: (client) => projectPermissionsReread(client, partition),
  });
  return (
    <PermissionsSection
      label={{ id: "settings-permissions-project" }}
      read={read}
      rows={projectPermissionRows}
      withheld={projectPermissionsWithheld}
      removal={change.removal}
      addition={change.addition}
    />
  );
}

export function ProjectPermissionsPage(): ReactNode {
  const params = useParams({ from: settingsRoutes.project.permissions });
  const partition: PartitionIdentity = {
    tenant: params.tenant,
    project: params.project,
  };
  const people = useProjectPeople(partition);
  const text = useCopyText();
  return (
    <SettingsPage title={text({ id: "settings-permissions-title" })}>
      <ProjectPermissions
        partition={partition}
        people={people.state === "Ready" ? people.value : undefined}
      />
    </SettingsPage>
  );
}
