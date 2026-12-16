import type { ReactNode } from "react";

import { accessProjectRoles } from "../../../../../src/contract/accessPlane.ts";
import type { AccessProjectRole } from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyText } from "../../core/copy.ts";
import { projectRoleLabel } from "../../core/tenantPeople.ts";
import { ProjectMark } from "../ProjectMark.tsx";
import { useProjectIcon, useProjectNamed } from "../projectNamed.ts";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Table } from "../ui/Table.tsx";
import type { TableRow } from "../ui/Table.tsx";

import "./tenantPeople.css";

export interface TenantProjectsBox {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly held?: boolean;
}

type TenantProjectsColumn = "project" | AccessProjectRole;

function tenantProjectsRow(
  project: string,
  drawn: {
    readonly tenant: string;
    readonly name: string;
    readonly icon: string | undefined;
    readonly box: (role: AccessProjectRole) => TenantProjectsBox | undefined;
    readonly onToggle: (role: AccessProjectRole) => void;
    readonly text: CopyText;
  },
): TableRow<TenantProjectsColumn> {
  const boxes = accessProjectRoles.map((role) => {
    const box = drawn.box(role);
    return [
      role,
      box === undefined ? null : (
        <Checkbox
          bare
          label={drawn.text({
            id: "settings-people-grid-box",
            args: { project: drawn.name, role: projectRoleLabel(role) },
          })}
          checked={box.checked}
          disabled={box.disabled}
          held={box.held ?? false}
          onChange={() => {
            drawn.onToggle(role);
          }}
        />
      ),
    ] as const;
  });
  return {
    key: project,
    cells: {
      project: (
        <span className="people-grid-named">
          <ProjectMark
            partition={{ tenant: drawn.tenant, project }}
            name={drawn.name}
            icon={drawn.icon}
            size="sm"
          />
          {drawn.name}
        </span>
      ),
      ...(Object.fromEntries(boxes) as Record<AccessProjectRole, ReactNode>),
    },
    empty: boxes.filter(([, box]) => box === null).map(([role]) => role),
  };
}

export function TenantProjectsGrid(props: {
  readonly tenant: string;
  readonly projects: readonly string[];
  readonly box: (
    project: string,
    role: AccessProjectRole,
  ) => TenantProjectsBox | undefined;
  readonly onToggle: (project: string, role: AccessProjectRole) => void;
}): ReactNode {
  const text = useCopyText();
  const named = useProjectNamed();
  const icon = useProjectIcon();
  if (props.projects.length === 0) return null;
  const projects = text({ id: "settings-people-projects" });
  return (
    <div className="people-grid">
      <Table
        caption={projects}
        stacked={{
          columns: [
            {
              key: "project",
              label: projects,
              rowHeader: true,
              headClassName: "people-grid-project",
            },
            ...accessProjectRoles.map((role) => ({
              key: role,
              label: text(projectRoleLabel(role)),
              inline: true,
            })),
          ],
          rows: props.projects.map((project) =>
            tenantProjectsRow(project, {
              tenant: props.tenant,
              name: named({ tenant: props.tenant, project }),
              icon: icon({ tenant: props.tenant, project }),
              box: (role) => props.box(project, role),
              onToggle: (role) => {
                props.onToggle(project, role);
              },
              text,
            }),
          ),
        }}
      />
    </div>
  );
}
