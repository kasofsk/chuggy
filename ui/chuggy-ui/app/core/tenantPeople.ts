import {
  accessEmailSchema,
  accessGithubLoginSchema,
  accessHolderNotAdmittedCode,
  accessInvitationCodes,
  accessInvitationGrantsSchema,
  accessInvitationProjectsMax,
  accessInvitationSchema,
  accessInviteLinkLimitReachedCode,
  accessLastTenantAdministratorCode,
  accessNotPermittedCode,
  accessProjectRoles,
  accessTenantRoles,
  type AccessAuthorityPerson,
  type AccessInvitation,
  type AccessInvitationGrants,
  type AccessProjectRole,
  type AccessTenantAbilities,
  type AccessTenantPerson,
  type AccessTenantRole,
} from "../../../../src/contract/accessPlane.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";

export const tenantPeopleWithheld: Copy = { id: "settings-people-withheld" };

export const tenantPeopleTruncated: Copy = { id: "settings-people-truncated" };

export const tenantInvitationAccountsLine: Copy = {
  id: "settings-invitation-accounts",
};

export function tenantRoleLabel(role: AccessTenantRole): Copy {
  switch (role) {
    case "Admin":
      return { id: "settings-role-admin" };
    case "Member":
      return { id: "settings-role-member" };
  }
}

export function projectRoleLabel(role: AccessProjectRole): Copy {
  switch (role) {
    case "Admin":
      return { id: "settings-role-admin" };
    case "Developer":
      return { id: "settings-role-developer" };
    case "Dispatcher":
      return { id: "settings-role-dispatcher" };
    case "Viewer":
      return { id: "settings-role-viewer" };
  }
}

export type AccessRefusalCode =
  | (typeof accessInvitationCodes)[keyof typeof accessInvitationCodes]
  | typeof accessInviteLinkLimitReachedCode
  | typeof accessLastTenantAdministratorCode
  | typeof accessNotPermittedCode
  | typeof accessHolderNotAdmittedCode;

export const accessRefusalCodes: readonly AccessRefusalCode[] = [
  ...Object.values(accessInvitationCodes),
  accessInviteLinkLimitReachedCode,
  accessLastTenantAdministratorCode,
  accessNotPermittedCode,
  accessHolderNotAdmittedCode,
];

export function accessRefusalLabel(code: AccessRefusalCode): Copy {
  switch (code) {
    case "InvitationNotConfigured":
      return { id: "settings-access-invites-unconfigured" };
    case "InvitationProjectUnknown":
      return { id: "settings-access-project-unknown" };
    case "InvitationAccountNotPermitted":
      return { id: "settings-access-account-not-permitted" };
    case "GithubAccountUnknown":
      return { id: "settings-access-github-unknown" };
    case "GithubAccountNotUser":
      return { id: "settings-access-github-not-user" };
    case "InvitationEmailHeld":
      return { id: "settings-access-email-held" };
    case "InvitationEmailRefused":
      return { id: "settings-access-email-refused" };
    case "GithubUnavailable":
      return { id: "settings-access-github-unavailable" };
    case "DirectoryRaced":
      return { id: "settings-access-directory-raced" };
    case "DirectoryUnavailable":
      return { id: "settings-access-directory-unavailable" };
    case "InviteLinkLimitReached":
      return { id: "settings-access-link-limit" };
    case "LastTenantAdministrator":
      return { id: "settings-access-last-admin" };
    case "AccessNotPermitted":
      return { id: "settings-access-not-permitted" };
    case "AccessHolderNotAdmitted":
      return { id: "settings-access-holder-not-admitted" };
  }
}

function accessRefusalCodeOf(code: string): AccessRefusalCode | undefined {
  return accessRefusalCodes.find((known) => known === code);
}

export function accessCodeLabel(code: string): Copy {
  const known = accessRefusalCodeOf(code);
  return known === undefined
    ? { id: "settings-access-unknown", args: { code } }
    : accessRefusalLabel(known);
}

export function accessFailureLabel(failure: ApiFailure): Copy {
  switch (failure.outcome) {
    case "Unauthenticated":
      return { id: "settings-access-signed-out" };
    case "Absent":
      return { id: "settings-access-absent" };
    case "Conflict":
    case "Rejected":
    case "Retryable":
      return accessCodeLabel(failure.code);
    case "Fault":
      return { id: "settings-access-failed" };
    case "Unreachable":
      return { id: "settings-access-unreachable" };
    case "Unreadable":
      return { id: "settings-access-unreadable" };
  }
}

export type TenantPersonChange =
  | {
      readonly scope: "Tenant";
      readonly role: AccessTenantRole;
      readonly held: boolean;
    }
  | {
      readonly scope: "Project";
      readonly project: string;
      readonly role: AccessProjectRole;
      readonly held: boolean;
    }
  | { readonly scope: "HostedRuns"; readonly held: boolean }
  | { readonly scope: "PersonalRunners"; readonly held: boolean }
  | { readonly scope: "UnscopedChat"; readonly held: boolean };

export function tenantPersonChangeAsks(
  person: AccessTenantPerson,
  change: TenantPersonChange,
): boolean {
  if (!change.held) return false;
  if (change.scope === "HostedRuns") return person.account === false;
  return person.mine && change.scope === "Tenant" && change.role === "Admin";
}

export interface TenantPersonQuestion {
  readonly question: Copy;
  readonly line: Copy;
}

export function tenantPersonQuestion(
  change: TenantPersonChange,
): TenantPersonQuestion {
  return change.scope === "HostedRuns"
    ? {
        question: { id: "settings-person-hosted-runs-question" },
        line: { id: "settings-person-hosted-runs-line" },
      }
    : {
        question: { id: "settings-person-admin-question" },
        line: { id: "settings-person-admin-line" },
      };
}

export function tenantHostedRunsOffered(
  abilities: AccessTenantAbilities | undefined,
): boolean {
  return abilities?.grantHostedRuns ?? false;
}

export function tenantPersonalRunnersOffered(
  abilities: AccessTenantAbilities | undefined,
): boolean {
  return abilities?.grantPersonalRunners ?? false;
}

export function tenantUnscopedChatOffered(
  abilities: AccessTenantAbilities | undefined,
): boolean {
  return abilities?.grantUnscopedChat ?? false;
}

export function tenantRunnerRemovalOffered(
  abilities: AccessTenantAbilities | undefined,
): boolean {
  return abilities?.administerTenant ?? false;
}

export type TenantHeld = Pick<
  AccessTenantPerson,
  "tenantRoles" | "hostedRuns" | "personalRunners" | "projects"
>;

export function tenantPersonProjectRoles(
  held: Pick<TenantHeld, "projects">,
  project: string,
): readonly AccessProjectRole[] {
  return held.projects.find((named) => named.project === project)?.roles ?? [];
}

export function tenantRoleOffered(
  abilities: AccessTenantAbilities | undefined,
  role: AccessTenantRole,
): boolean {
  return abilities?.roles.includes(role) ?? false;
}

export function projectRoleOffered(
  abilities: AccessTenantAbilities | undefined,
  project: string,
  role: AccessProjectRole,
): boolean {
  const named = abilities?.projects.find((held) => held.project === project);
  return named?.roles.includes(role) ?? false;
}

export function tenantPersonProjectDrawn(
  abilities: AccessTenantAbilities | undefined,
  person: AccessTenantPerson,
  project: string,
): boolean {
  return (
    tenantPersonProjectRoles(person, project).length > 0 ||
    accessProjectRoles.some((role) =>
      projectRoleOffered(abilities, project, role),
    )
  );
}

export const tenantHostedRunsLabel: Copy = { id: "settings-role-hosted-runs" };

export const tenantPersonalRunnersLabel: Copy = {
  id: "settings-role-personal-runners",
};

export const tenantUnscopedChatLabel: Copy = {
  id: "settings-role-unscoped-chat",
};

export interface TenantPeopleParted {
  readonly people: readonly AccessTenantPerson[];
  readonly identities: readonly AccessTenantPerson[];
}

export function tenantPeopleParted(
  listed: readonly AccessTenantPerson[],
): TenantPeopleParted {
  return {
    people: listed.filter((person) => person.account !== false),
    identities: listed.filter((person) => person.account === false),
  };
}

export function tenantPeopleCountLine(count: number): Copy {
  return { id: "settings-people-count", args: { count } };
}

export function tenantHeldWords(held: TenantHeld): readonly Copy[] {
  return [
    ...accessTenantRoles
      .filter((role) => held.tenantRoles.includes(role))
      .map(tenantRoleLabel),
    ...(held.hostedRuns ? [tenantHostedRunsLabel] : []),
    ...(held.personalRunners ? [tenantPersonalRunnersLabel] : []),
  ];
}

export const tenantHeldEveryProjectLine: Copy = {
  id: "settings-people-every-project",
};

export function tenantHeldEveryProject(held: TenantHeld): boolean {
  return held.tenantRoles.includes("Admin");
}

export interface TenantHeldProjectLine {
  readonly project: string;
  readonly roles: readonly Copy[];
}

export function tenantHeldProjectLines(
  held: TenantHeld,
  projects: readonly string[],
): readonly TenantHeldProjectLine[] {
  return projects
    .map((project) => {
      const roles = tenantPersonProjectRoles(held, project);
      return {
        project,
        roles: accessProjectRoles
          .filter((role) => roles.includes(role))
          .map(projectRoleLabel),
      };
    })
    .filter((line) => line.roles.length > 0);
}

export function tenantPersonEditOffered(
  abilities: AccessTenantAbilities | undefined,
  projects: readonly string[],
): boolean {
  return (
    tenantHostedRunsOffered(abilities) ||
    tenantPersonalRunnersOffered(abilities) ||
    tenantUnscopedChatOffered(abilities) ||
    tenantRunnerRemovalOffered(abilities) ||
    accessTenantRoles.some((role) => tenantRoleOffered(abilities, role)) ||
    projects.some((project) =>
      accessProjectRoles.some((role) =>
        projectRoleOffered(abilities, project, role),
      ),
    )
  );
}

export interface TenantPersonBox {
  readonly label: Copy;
  readonly change: TenantPersonChange;
  readonly offered: boolean;
}

function tenantPersonBoxDrawn(box: TenantPersonBox): boolean {
  return box.offered || box.change.held;
}

export function tenantPersonWorkspaceBoxes(
  abilities: AccessTenantAbilities | undefined,
  person: AccessTenantPerson,
): readonly TenantPersonBox[] {
  const roles = accessTenantRoles.map((role): TenantPersonBox => ({
    label: tenantRoleLabel(role),
    change: {
      scope: "Tenant",
      role,
      held: person.tenantRoles.includes(role),
    },
    offered: tenantRoleOffered(abilities, role),
  }));
  const hostedRuns: TenantPersonBox = {
    label: tenantHostedRunsLabel,
    change: { scope: "HostedRuns", held: person.hostedRuns },
    offered: tenantHostedRunsOffered(abilities),
  };
  const personalRunners: TenantPersonBox = {
    label: tenantPersonalRunnersLabel,
    change: { scope: "PersonalRunners", held: person.personalRunners },
    offered: tenantPersonalRunnersOffered(abilities),
  };
  const unscopedChat: TenantPersonBox = {
    label: tenantUnscopedChatLabel,
    change: { scope: "UnscopedChat", held: person.unscopedChat },
    offered: tenantUnscopedChatOffered(abilities),
  };
  return [
    ...[...roles, hostedRuns, personalRunners].filter(tenantPersonBoxDrawn),
    ...(unscopedChat.offered ? [unscopedChat] : []),
  ];
}

export function tenantPersonProjectBox(
  abilities: AccessTenantAbilities | undefined,
  person: AccessTenantPerson,
  project: string,
  role: AccessProjectRole,
): TenantPersonBox | undefined {
  const box: TenantPersonBox = {
    label: projectRoleLabel(role),
    change: {
      scope: "Project",
      project,
      role,
      held: tenantPersonProjectRoles(person, project).includes(role),
    },
    offered: projectRoleOffered(abilities, project, role),
  };
  return tenantPersonBoxDrawn(box) ? box : undefined;
}

function tenantPersonChangeNamed(change: TenantPersonChange): string {
  switch (change.scope) {
    case "HostedRuns":
    case "PersonalRunners":
    case "UnscopedChat":
      return change.scope;
    case "Tenant":
      return `${change.scope} ${change.role}`;
    case "Project":
      return `${change.scope} ${change.project} ${change.role}`;
  }
}

export function tenantPersonBoxChecked(
  box: TenantPersonBox,
  sending: TenantPersonChange | undefined,
): boolean {
  if (
    sending !== undefined &&
    tenantPersonChangeNamed(sending) === tenantPersonChangeNamed(box.change)
  )
    return !sending.held;
  return box.change.held;
}

export function tenantInvitationRoles(
  abilities: AccessTenantAbilities | undefined,
): readonly AccessTenantRole[] {
  return accessTenantRoles.filter((role) => tenantRoleOffered(abilities, role));
}

export function tenantInvitationRoleOpening(
  abilities: AccessTenantAbilities | undefined,
): AccessTenantRole | undefined {
  const offered = tenantInvitationRoles(abilities);
  return offered.includes("Member") ? "Member" : offered[0];
}

export function tenantInvitationOffered(
  abilities: AccessTenantAbilities | undefined,
): boolean {
  return tenantInvitationRoleOpening(abilities) !== undefined;
}

export function tenantInvitationProjects(
  abilities: AccessTenantAbilities | undefined,
  projects: readonly string[],
): readonly {
  readonly project: string;
  readonly roles: readonly AccessProjectRole[];
}[] {
  return projects
    .map((project) => ({
      project,
      roles: accessProjectRoles.filter((role) =>
        projectRoleOffered(abilities, project, role),
      ),
    }))
    .filter((offered) => offered.roles.length > 0);
}

export function tenantInvitationAccountLine(
  abilities: { readonly createAccount: boolean } | undefined,
): Copy | undefined {
  return abilities === undefined || abilities.createAccount
    ? undefined
    : tenantInvitationAccountsLine;
}

export type TenantSubject = Omit<AccessAuthorityPerson, "mine">;

export interface TenantPersonName {
  readonly name: string;
  readonly subject: boolean;
  readonly githubLogin: string | undefined;
  readonly noAccount: boolean;
}

export function tenantPersonName(person: TenantSubject): TenantPersonName {
  const email = person.account === true ? person.email : undefined;
  return {
    name: email ?? person.subject,
    subject: email === undefined,
    githubLogin: person.account === true ? person.githubLogin : undefined,
    noAccount: person.account === false,
  };
}

export function tenantPeopleOtherIssuersLine(
  otherIssuers: number,
): Copy | undefined {
  return otherIssuers === 0
    ? undefined
    : { id: "settings-people-other-issuers", args: { count: otherIssuers } };
}

export interface TenantInvitationGrantsForm {
  readonly role: AccessTenantRole;
  readonly projects: readonly {
    readonly project: string;
    readonly roles: readonly AccessProjectRole[];
  }[];
}

export interface TenantInvitationForm extends TenantInvitationGrantsForm {
  readonly github: string;
  readonly email: string;
}

export function tenantInvitationBlank(
  role: AccessTenantRole,
  offered: readonly { readonly project: string }[],
): TenantInvitationForm {
  return {
    github: "",
    email: "",
    role,
    projects: offered.map((held) => ({ project: held.project, roles: [] })),
  };
}

export function tenantInvitationGithubFault(github: string): Copy | undefined {
  if (github === "") return undefined;
  return accessGithubLoginSchema.safeParse(github).success
    ? undefined
    : { id: "settings-invitation-github-fault" };
}

export function tenantInvitationEmailFault(email: string): Copy | undefined {
  if (email === "") return undefined;
  return accessEmailSchema.safeParse(email).success
    ? undefined
    : { id: "settings-invitation-email-fault" };
}

function tenantInvitationProjectsChosen(
  form: TenantInvitationGrantsForm,
): AccessInvitationGrants["projects"] {
  return form.projects
    .filter((chosen) => chosen.roles.length > 0)
    .map((chosen) => ({ project: chosen.project, roles: [...chosen.roles] }));
}

export function tenantInvitationProjectsFault(
  form: TenantInvitationGrantsForm,
): Copy | undefined {
  const projects = tenantInvitationProjectsChosen(form);
  if (accessInvitationGrantsSchema.shape.projects.safeParse(projects).success)
    return undefined;
  return (projects?.length ?? 0) > accessInvitationProjectsMax
    ? {
        id: "settings-invitation-projects-most",
        args: { count: accessInvitationProjectsMax },
      }
    : { id: "settings-invitation-projects-once" };
}

export function tenantInvitationGrantsBody(
  form: TenantInvitationGrantsForm,
): AccessInvitationGrants {
  const projects = tenantInvitationProjectsChosen(form) ?? [];
  return {
    role: form.role,
    ...(projects.length === 0 ? {} : { projects }),
  };
}

export function tenantInvitationBody(
  form: TenantInvitationForm,
): AccessInvitation {
  return {
    github: form.github,
    email: form.email,
    ...tenantInvitationGrantsBody(form),
  };
}

export function tenantInvitationSendable(form: TenantInvitationForm): boolean {
  return accessInvitationSchema.safeParse(tenantInvitationBody(form)).success;
}

export function tenantInvitationProjectToggled<
  Form extends TenantInvitationGrantsForm,
>(form: Form, project: string, role: AccessProjectRole): Form {
  return {
    ...form,
    projects: form.projects.map((chosen) => {
      if (chosen.project !== project) return chosen;
      const roles = chosen.roles.includes(role)
        ? chosen.roles.filter((held) => held !== role)
        : [...chosen.roles, role];
      return { project, roles };
    }),
  };
}

export function tenantInvitationRoleChosen(
  form: TenantInvitationGrantsForm,
  project: string,
  role: AccessProjectRole,
): boolean {
  return (
    form.projects
      .find((chosen) => chosen.project === project)
      ?.roles.includes(role) ?? false
  );
}

export function tenantInvitationRefusalRereads(failure: ApiFailure): boolean {
  return failure.outcome === "Absent";
}
