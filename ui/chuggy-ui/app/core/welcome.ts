import type {
  AccessCallerTenant,
  AccessCallerTenants,
  AccessTenantPeople,
} from "../../../../src/contract/accessPlane.ts";

import type { Copy } from "./copy.ts";
import type { PanelState } from "./freshness.ts";
import { tenantPersonName } from "./tenantPeople.ts";

export type WelcomeStanding =
  | {
      readonly standing: "Unread";
      readonly state: Exclude<
        PanelState<AccessCallerTenants>,
        { readonly state: "Ready" }
      >;
    }
  | { readonly standing: "Admin"; readonly workspace: AccessCallerTenant }
  | {
      readonly standing: "Member";
      readonly workspaces: readonly [
        AccessCallerTenant,
        ...AccessCallerTenant[],
      ];
    }
  | { readonly standing: "None" };

export function welcomeStanding(
  held: PanelState<AccessCallerTenants>,
): WelcomeStanding {
  if (held.state !== "Ready") return { standing: "Unread", state: held };
  const { tenants, truncated } = held.value;
  const administered = tenants.find((listed) => listed.administer);
  if (administered !== undefined)
    return { standing: "Admin", workspace: administered };
  const [first, ...rest] = tenants;
  if (first !== undefined)
    return { standing: "Member", workspaces: [first, ...rest] };
  return truncated
    ? { standing: "Unread", state: { state: "Absent" } }
    : { standing: "None" };
}

export function welcomeWorkspace(
  standing: WelcomeStanding,
): AccessCallerTenant | undefined {
  switch (standing.standing) {
    case "Unread":
    case "None":
      return undefined;
    case "Admin":
      return standing.workspace;
    case "Member":
      return standing.workspaces[0];
  }
}

export interface WelcomePeople {
  readonly login: string | undefined;
  readonly admins: readonly string[];
}

export function welcomePeople(people: AccessTenantPeople): WelcomePeople {
  const mine = people.people.find((person) => person.mine);
  const admins = people.people
    .filter((person) => !person.mine && person.tenantRoles.includes("Admin"))
    .map((person) => {
      const named = tenantPersonName(person);
      return named.githubLogin ?? named.name;
    });
  return {
    login: mine === undefined ? undefined : tenantPersonName(mine).githubLogin,
    admins,
  };
}

export const welcomeWords = {
  title: { id: "shell-welcome-title" },
  next: { id: "shell-welcome-next" },
  claudeCodeAbsent: { id: "shell-welcome-claude-code-absent" },
  claudeCodeInstall: { id: "shell-welcome-claude-code-install" },
  memberDetail: { id: "shell-welcome-member-detail" },
  none: { id: "setup-mend-workspace-none" },
  noneDetail: { id: "shell-welcome-none-detail" },
} as const satisfies Readonly<Record<string, Copy>>;

export const welcomeClaudeCodeSetupAddress =
  "https://code.claude.com/docs/en/setup";

export function welcomeAccountLine(login: string): Copy {
  return { id: "shell-welcome-account", args: { login } };
}

export function welcomeAdminLine(workspace: AccessCallerTenant): Copy {
  return {
    id: "shell-welcome-admin",
    args: { workspace: workspace.displayName },
  };
}

export function welcomeAdminsLine(admins: readonly string[]): Copy | undefined {
  return admins.length === 0
    ? undefined
    : { id: "shell-welcome-admins", args: { admins: admins.join(", ") } };
}
