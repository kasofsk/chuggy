import { useNavigate } from "@tanstack/react-router";
import type { UseNavigateResult } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  InventoryProject,
  NamedProject,
} from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyText } from "../../core/copy.ts";
import { projectsInventoryQuery } from "../../core/tenantQueries.ts";
import { lastProjectWrite } from "../../core/lastProject.ts";
import { memberChatOpens, memberChatRoutes } from "../../core/memberChat.ts";
import { projectCreationRoutePath } from "../../core/projectCreation.ts";
import { projectIcon, projectNamed } from "../../core/projectNaming.ts";
import { usePanelState } from "../api.ts";
import { ProjectMark } from "../ProjectMark.tsx";
import { persistentStore } from "../ports.ts";
import { useChatAbilities } from "../thread/threadRead.ts";
import type { WorkspaceNamed } from "../../core/workspaceNames.ts";
import { useWorkspaceNames } from "../workspaceNames.ts";
import { Notice } from "../ui/Notice.tsx";
import { Picker } from "../ui/Picker.tsx";
import type { PickerOption } from "../ui/Picker.tsx";
import { useViewportAtMostEm, viewportNarrowEm } from "./viewport.ts";

const projectGlyph = (
  <svg
    aria-hidden="true"
    className="size-4 shrink-0"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.4 1.5h4.8A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />
  </svg>
);

function ProjectSwitcherGlyph(props: {
  readonly partition: PartitionIdentity | undefined;
  readonly inventory: readonly InventoryProject[];
}): ReactNode {
  return props.partition === undefined ? (
    projectGlyph
  ) : (
    <ProjectSwitcherMark
      partition={props.partition}
      inventory={props.inventory}
    />
  );
}

function ProjectSwitcherMark(props: {
  readonly partition: PartitionIdentity;
  readonly inventory: readonly InventoryProject[];
}): ReactNode {
  const phone = useViewportAtMostEm(viewportNarrowEm);
  const { partition } = props;
  return (
    <ProjectMark
      partition={partition}
      name={projectNamed(props.inventory, partition)}
      icon={projectIcon(props.inventory, partition)}
      size={phone ? "md" : "sm"}
      alone={phone}
    />
  );
}

function projectSwitcherNone(tenant: string): string {
  return `${tenant}/`;
}

export function ProjectSwitcher(props: {
  readonly partition: PartitionIdentity | undefined;
  readonly chat?: string;
}): ReactNode {
  const tenant = props.partition?.tenant ?? props.chat;
  return tenant === undefined ? (
    <ProjectSwitcherPicker {...props} chats={false} />
  ) : (
    <ProjectSwitcherAt {...props} tenant={tenant} />
  );
}

function ProjectSwitcherAt(props: {
  readonly partition: PartitionIdentity | undefined;
  readonly chat?: string;
  readonly tenant: string;
}): ReactNode {
  const abilities = useChatAbilities(props.tenant);
  return (
    <ProjectSwitcherPicker
      {...props}
      chats={memberChatOpens(
        abilities.state === "Ready" ? abilities.value : undefined,
      )}
    />
  );
}

function projectSwitcherHint(
  partition: PartitionIdentity | undefined,
  inventory: readonly NamedProject[],
  named: WorkspaceNamed,
): string | undefined {
  return partition === undefined
    ? undefined
    : `${named(partition.tenant)} / ${projectNamed(inventory, partition)}`;
}

function projectSwitcherProjects(
  inventory: readonly InventoryProject[],
  named: WorkspaceNamed,
): readonly PickerOption[] {
  return inventory.map((candidate) => ({
    value: `${candidate.tenant}/${candidate.project}`,
    text: `${named(candidate.tenant)} / ${candidate.name}`,
    glyph: (
      <ProjectMark
        partition={{ tenant: candidate.tenant, project: candidate.project }}
        name={candidate.name}
        icon={candidate.icon}
        size="sm"
      />
    ),
  }));
}

function projectSwitcherChat(
  tenant: string | undefined,
  chats: boolean,
  text: CopyText,
  named: WorkspaceNamed,
): readonly { readonly value: string; readonly text: string }[] {
  return tenant === undefined || !chats
    ? []
    : [
        {
          value: projectSwitcherNone(tenant),
          text: `${named(tenant)} / ${text({ id: "shell-project-none" })}`,
        },
      ];
}

function projectSwitcherAction(
  inventory: readonly NamedProject[],
  tenant: string | undefined,
  text: CopyText,
  navigate: UseNavigateResult<string>,
): { readonly text: string; readonly onSelect: () => void } {
  if (inventory.length === 0)
    return {
      text: text({ id: "shell-project-welcome" }),
      onSelect: () => {
        void navigate({ to: "/" });
      },
    };
  return {
    text: text({ id: "shell-project-new" }),
    onSelect: () => {
      void navigate({
        to: projectCreationRoutePath,
        search: { workspace: tenant },
      });
    },
  };
}

function ProjectSwitcherPicker(props: {
  readonly partition: PartitionIdentity | undefined;
  readonly chat?: string;
  readonly tenant?: string;
  readonly chats: boolean;
}): ReactNode {
  const navigate = useNavigate();
  const text = useCopyText();
  const state = usePanelState(projectsInventoryQuery());
  const named = useWorkspaceNames();
  if (state.state !== "Ready")
    return (
      <Notice
        tone="parked"
        inline
        detail={text({ id: "shell-projects-unavailable" })}
      />
    );
  const { tenant } = props;
  const none = projectSwitcherChat(tenant, props.chats, text, named);
  return (
    <Picker
      label={text({ id: "shell-project" })}
      glyph={
        <ProjectSwitcherGlyph
          partition={props.partition}
          inventory={state.value}
        />
      }
      hint={projectSwitcherHint(props.partition, state.value, named)}
      value={
        props.partition !== undefined
          ? `${props.partition.tenant}/${props.partition.project}`
          : props.chat !== undefined && props.chats
            ? projectSwitcherNone(props.chat)
            : ""
      }
      placeholder={text({ id: "shell-project" })}
      options={[...none, ...projectSwitcherProjects(state.value, named)]}
      onChoose={(picked) => {
        if (tenant !== undefined && picked === projectSwitcherNone(tenant)) {
          void navigate({ to: memberChatRoutes.chat, params: { tenant } });
          return;
        }
        const chosen = state.value.find(
          (candidate) => `${candidate.tenant}/${candidate.project}` === picked,
        );
        if (chosen === undefined) return;
        lastProjectWrite(persistentStore, chosen);
        void navigate({
          to: "/$tenant/$project",
          params: { tenant: chosen.tenant, project: chosen.project },
        });
      }}
      actions={[projectSwitcherAction(state.value, tenant, text, navigate)]}
    />
  );
}
