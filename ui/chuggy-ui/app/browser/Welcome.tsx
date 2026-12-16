import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";
import type { AccessCallerTenant } from "../../../../src/contract/accessPlane.ts";
import type { CopyText } from "../core/copy.ts";
import {
  callerTenantsQuery,
  tenantPeopleQuery,
} from "../core/tenantQueries.ts";
import { tenantRoleLabel } from "../core/tenantPeople.ts";
import {
  welcomeAccountLine,
  welcomeAdminLine,
  welcomeAdminsLine,
  welcomeClaudeCodeSetupAddress,
  welcomePeople,
  welcomeStanding,
  welcomeWords,
  welcomeWorkspace,
} from "../core/welcome.ts";
import type { WelcomePeople, WelcomeStanding } from "../core/welcome.ts";
import { usePanelState } from "./api.ts";
import { PanelUnready } from "./DataPanel.tsx";
import { ProjectlessColumn, ProjectlessFrame } from "./ProjectCreation.tsx";
import { SetupPrompt } from "./SetupPrompt.tsx";

const welcomeLineClassName = "text-sm text-ink-2";

function useWelcomePeople(
  workspace: AccessCallerTenant | undefined,
): WelcomePeople | undefined {
  const read = usePanelState({
    ...tenantPeopleQuery(workspace?.tenant ?? ""),
    enabled: workspace !== undefined,
  });
  return read.state === "Ready" ? welcomePeople(read.value) : undefined;
}

function welcomeMemberLine(
  workspace: AccessCallerTenant,
  text: CopyText,
): string {
  return text({
    id: "shell-welcome-member",
    args: {
      workspace: workspace.displayName,
      roles: workspace.roles
        .map((role) => text(tenantRoleLabel(role)))
        .join(", "),
    },
  });
}

function WelcomeMember(props: {
  readonly workspaces: readonly AccessCallerTenant[];
  readonly people: WelcomePeople | undefined;
}): ReactNode {
  const text = useCopyText();
  const admins = welcomeAdminsLine(props.people?.admins ?? []);
  return (
    <div className="grid gap-1">
      {props.workspaces.map((workspace) => (
        <p key={workspace.tenant} className="text-sm text-ink-1">
          {welcomeMemberLine(workspace, text)}
        </p>
      ))}
      <p className={welcomeLineClassName}>{text(welcomeWords.memberDetail)}</p>
      {admins === undefined ? null : (
        <p className={welcomeLineClassName}>{text(admins)}</p>
      )}
    </div>
  );
}

function WelcomeStandingLines(props: {
  readonly standing: WelcomeStanding;
  readonly people: WelcomePeople | undefined;
}): ReactNode {
  const text = useCopyText();
  const { standing } = props;
  switch (standing.standing) {
    case "Unread":
      return <PanelUnready state={standing.state} />;
    case "Admin":
      return (
        <p className="text-sm text-ink-1">
          {text(welcomeAdminLine(standing.workspace))}
        </p>
      );
    case "Member":
      return (
        <WelcomeMember workspaces={standing.workspaces} people={props.people} />
      );
    case "None":
      return (
        <div className="grid gap-1">
          <p className="text-sm text-ink-1">{text(welcomeWords.none)}</p>
          <p className={welcomeLineClassName}>
            {text(welcomeWords.noneDetail)}
          </p>
        </div>
      );
  }
}

function WelcomeClaudeCode(): ReactNode {
  const text = useCopyText();
  return (
    <p className={welcomeLineClassName}>
      {text(welcomeWords.claudeCodeAbsent)}{" "}
      <a
        href={welcomeClaudeCodeSetupAddress}
        rel="noopener noreferrer"
        target="_blank"
      >
        {text(welcomeWords.claudeCodeInstall)}
      </a>
    </p>
  );
}

export function Welcome(): ReactNode {
  const text = useCopyText();
  const standing = welcomeStanding(usePanelState(callerTenantsQuery()));
  const people = useWelcomePeople(welcomeWorkspace(standing));
  const login = people?.login;
  return (
    <ProjectlessFrame>
      <ProjectlessColumn title={text(welcomeWords.title)}>
        {login === undefined ? null : (
          <p className={welcomeLineClassName}>
            {text(welcomeAccountLine(login))}
          </p>
        )}
        <WelcomeStandingLines standing={standing} people={people} />
        <SetupPrompt folded={false} />
        <p className={welcomeLineClassName}>{text(welcomeWords.next)}</p>
        <WelcomeClaudeCode />
      </ProjectlessColumn>
    </ProjectlessFrame>
  );
}
