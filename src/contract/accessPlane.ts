import { z } from "zod";

import { identitySchema, textCodePointsCount } from "./http.ts";
import {
  projectDisplayNameSchema,
  projectNameSchema,
  tenantNameReserved,
} from "./requests.ts";

export const accessPlaneBasePath = "/access/v1";

export const accessTenantRoles = ["Admin", "Member"] as const;
export type AccessTenantRole = (typeof accessTenantRoles)[number];

export const accessProjectRoles = [
  "Admin",
  "Developer",
  "Dispatcher",
  "Viewer",
] as const;
export type AccessProjectRole = (typeof accessProjectRoles)[number];

export const accessSiteAuthorities = [
  "AccountCreators",
  "TenantCreators",
  "AuthorityManagers",
] as const;
export type AccessSiteAuthority = (typeof accessSiteAuthorities)[number];

export const accessTenantAuthorities = [
  "AdminGranters",
  "MemberGranters",
  "HostedRunsGranters",
  "PersonalRunnersGranters",
  "UnscopedChatGranters",
  "AuthorityManagers",
] as const;
export type AccessTenantAuthority = (typeof accessTenantAuthorities)[number];

export const accessProjectAuthorities = [
  "AdminGranters",
  "DeveloperGranters",
  "DispatcherGranters",
  "ViewerGranters",
  "AuthorityManagers",
] as const;
export type AccessProjectAuthority = (typeof accessProjectAuthorities)[number];

export const accessProjectGroups = [
  "SiteAdmins",
  "TenantAdmins",
  "TenantMembers",
  "ProjectAdmins",
  "ProjectDevelopers",
] as const;
export type AccessGroup = (typeof accessProjectGroups)[number];

export const accessTenantGroups = [
  "SiteAdmins",
  "TenantAdmins",
  "TenantMembers",
] as const satisfies readonly AccessGroup[];

export type AccessTenantGroup = (typeof accessTenantGroups)[number];

export const accessSiteGroups = [
  "SiteAdmins",
] as const satisfies readonly AccessGroup[];
export type AccessSiteGroup = (typeof accessSiteGroups)[number];

export const accessSiteAuthorityAdmits: Readonly<
  Record<
    AccessSiteAuthority,
    {
      readonly groups: readonly AccessSiteGroup[];
      readonly tenants: boolean;
    }
  >
> = {
  AccountCreators: { groups: ["SiteAdmins"], tenants: true },
  TenantCreators: { groups: ["SiteAdmins"], tenants: false },
  AuthorityManagers: { groups: [], tenants: false },
};

export const accessTenantAuthorityAdmits: Readonly<
  Record<AccessTenantAuthority, readonly AccessTenantGroup[]>
> = {
  AdminGranters: ["TenantAdmins", "SiteAdmins"],
  MemberGranters: ["TenantAdmins", "SiteAdmins", "TenantMembers"],
  HostedRunsGranters: ["TenantAdmins", "SiteAdmins"],
  PersonalRunnersGranters: ["TenantAdmins", "SiteAdmins"],
  UnscopedChatGranters: ["TenantAdmins", "SiteAdmins"],
  AuthorityManagers: ["TenantAdmins"],
};

export const accessProjectAuthorityAdmits: Readonly<
  Record<AccessProjectAuthority, readonly AccessGroup[]>
> = {
  AdminGranters: ["ProjectAdmins", "TenantAdmins", "SiteAdmins"],
  DeveloperGranters: [
    "ProjectAdmins",
    "TenantAdmins",
    "SiteAdmins",
    "ProjectDevelopers",
  ],
  DispatcherGranters: ["ProjectAdmins", "TenantAdmins", "SiteAdmins"],
  ViewerGranters: [
    "ProjectAdmins",
    "TenantAdmins",
    "SiteAdmins",
    "ProjectDevelopers",
  ],
  AuthorityManagers: ["ProjectAdmins", "TenantAdmins"],
};

export interface AccessPlaneRoute {
  readonly method: "GET" | "POST" | "DELETE";
  readonly path: string;
}

const accessTenantPath = `${accessPlaneBasePath}/tenants/:tenant`;
const accessProjectPath = `${accessTenantPath}/projects/:project`;
const accessSitePath = `${accessPlaneBasePath}/site`;

const accessHolderPersonPath = (level: string) =>
  `${level}/authorities/:authority/people/:subject`;

const accessHolderGroupPath = (level: string) =>
  `${level}/authorities/:authority/groups/:group`;

const accessSiteTenantHolderPath = `${accessSitePath}/authorities/AccountCreators/tenants/:tenant`;

export const accessPlaneRoutes = {
  tenantPeople: { method: "GET", path: `${accessTenantPath}/people` },
  tenantRoleGrant: {
    method: "POST",
    path: `${accessTenantPath}/people/:subject/roles`,
  },
  tenantRoleRemoval: {
    method: "DELETE",
    path: `${accessTenantPath}/people/:subject/roles/:role`,
  },
  tenantHostedRunsGrant: {
    method: "POST",
    path: `${accessTenantPath}/people/:subject/hosted-runs`,
  },
  tenantHostedRunsRemoval: {
    method: "DELETE",
    path: `${accessTenantPath}/people/:subject/hosted-runs`,
  },
  tenantPersonalRunnersGrant: {
    method: "POST",
    path: `${accessTenantPath}/people/:subject/personal-runners`,
  },
  tenantPersonalRunnersRemoval: {
    method: "DELETE",
    path: `${accessTenantPath}/people/:subject/personal-runners`,
  },
  tenantUnscopedChatGrant: {
    method: "POST",
    path: `${accessTenantPath}/people/:subject/unscoped-chat`,
  },
  tenantUnscopedChatRemoval: {
    method: "DELETE",
    path: `${accessTenantPath}/people/:subject/unscoped-chat`,
  },
  tenantInvitation: {
    method: "POST",
    path: `${accessTenantPath}/invitations`,
  },
  tenantInviteLinkCreation: {
    method: "POST",
    path: `${accessTenantPath}/invite-links`,
  },
  tenantInviteLinks: {
    method: "GET",
    path: `${accessTenantPath}/invite-links`,
  },
  tenantInviteLinkRevocation: {
    method: "DELETE",
    path: `${accessTenantPath}/invite-links/:link`,
  },
  inviteLinkRedemption: {
    method: "POST",
    path: `${accessPlaneBasePath}/invite-links/redemptions`,
  },
  inviteLinkSummary: {
    method: "POST",
    path: `${accessPlaneBasePath}/invite-links/summaries`,
  },
  tenantAbilities: { method: "GET", path: `${accessTenantPath}/abilities` },
  tenantDisplayNameChange: {
    method: "POST",
    path: `${accessTenantPath}/display-name`,
  },
  projectPeople: { method: "GET", path: `${accessProjectPath}/people` },
  projectRoleGrant: {
    method: "POST",
    path: `${accessProjectPath}/people/:subject/roles`,
  },
  projectRoleRemoval: {
    method: "DELETE",
    path: `${accessProjectPath}/people/:subject/roles/:role`,
  },
  projectAbilities: { method: "GET", path: `${accessProjectPath}/abilities` },
  siteAbilities: {
    method: "GET",
    path: `${accessPlaneBasePath}/site/abilities`,
  },
  tenantAuthorities: { method: "GET", path: `${accessTenantPath}/authorities` },
  projectAuthorities: {
    method: "GET",
    path: `${accessProjectPath}/authorities`,
  },
  siteAuthorities: {
    method: "GET",
    path: `${accessPlaneBasePath}/site/authorities`,
  },
  siteOwnerInvitation: {
    method: "POST",
    path: `${accessSitePath}/workspaces`,
  },
  siteTenants: { method: "GET", path: `${accessSitePath}/workspaces` },
  callerTenants: { method: "GET", path: `${accessPlaneBasePath}/workspaces` },
  callerAccount: { method: "GET", path: `${accessPlaneBasePath}/account` },
  siteWorkspaceLinkCreation: {
    method: "POST",
    path: `${accessSitePath}/workspace-links`,
  },
  siteWorkspaceLinks: {
    method: "GET",
    path: `${accessSitePath}/workspace-links`,
  },
  siteWorkspaceLinkRevocation: {
    method: "DELETE",
    path: `${accessSitePath}/workspace-links/:link`,
  },
  siteAuthorityPersonAddition: {
    method: "POST",
    path: accessHolderPersonPath(accessSitePath),
  },
  siteAuthorityPersonRemoval: {
    method: "DELETE",
    path: accessHolderPersonPath(accessSitePath),
  },
  siteAuthorityGroupAddition: {
    method: "POST",
    path: accessHolderGroupPath(accessSitePath),
  },
  siteAuthorityGroupRemoval: {
    method: "DELETE",
    path: accessHolderGroupPath(accessSitePath),
  },
  siteAuthorityTenantAddition: {
    method: "POST",
    path: accessSiteTenantHolderPath,
  },
  siteAuthorityTenantRemoval: {
    method: "DELETE",
    path: accessSiteTenantHolderPath,
  },
  tenantAuthorityPersonAddition: {
    method: "POST",
    path: accessHolderPersonPath(accessTenantPath),
  },
  tenantAuthorityPersonRemoval: {
    method: "DELETE",
    path: accessHolderPersonPath(accessTenantPath),
  },
  tenantAuthorityGroupAddition: {
    method: "POST",
    path: accessHolderGroupPath(accessTenantPath),
  },
  tenantAuthorityGroupRemoval: {
    method: "DELETE",
    path: accessHolderGroupPath(accessTenantPath),
  },
  projectAuthorityPersonAddition: {
    method: "POST",
    path: accessHolderPersonPath(accessProjectPath),
  },
  projectAuthorityPersonRemoval: {
    method: "DELETE",
    path: accessHolderPersonPath(accessProjectPath),
  },
  projectAuthorityGroupAddition: {
    method: "POST",
    path: accessHolderGroupPath(accessProjectPath),
  },
  projectAuthorityGroupRemoval: {
    method: "DELETE",
    path: accessHolderGroupPath(accessProjectPath),
  },
} as const satisfies Readonly<Record<string, AccessPlaneRoute>>;

export type AccessPlaneRouteName = keyof typeof accessPlaneRoutes;

export function accessPlanePath(
  route: AccessPlaneRouteName,
  segments: Readonly<Record<string, string>>,
): string {
  return accessPlaneRoutes[route].path.replace(
    /:([a-z]+)/gu,
    (_whole, name: string) => {
      const value = segments[name];
      if (value === undefined)
        throw new RangeError(`access plane: ${name} is not named`);
      return encodeURIComponent(value);
    },
  );
}

export const accessSubjectSchema = identitySchema;

export const accessTenantRoleSchema = z.enum(accessTenantRoles);
export const accessProjectRoleSchema = z.enum(accessProjectRoles);

export const accessSiteAuthoritySchema = z.enum(accessSiteAuthorities);
export const accessTenantAuthoritySchema = z.enum(accessTenantAuthorities);
export const accessProjectAuthoritySchema = z.enum(accessProjectAuthorities);

export const accessGroupSchema = z.enum(accessProjectGroups);

export const accessTenantRoleGrantSchema = z.strictObject({
  role: accessTenantRoleSchema,
});

export const accessProjectRoleGrantSchema = z.strictObject({
  role: accessProjectRoleSchema,
});

export const accessTenantDisplayNameSchema = z.union([
  projectDisplayNameSchema,
  identitySchema,
]);

export const accessTenantDisplayNameChangeSchema = z.strictObject({
  displayName: projectDisplayNameSchema,
});

export const accessTenantNamesNotConfiguredCode = "TenantNamesNotConfigured";

export const accessLastTenantAdministratorCode = "LastTenantAdministrator";

export const accessTenantTakenCode = "InvitationTenantTaken";

export const accessNotPermittedCode = "AccessNotPermitted";

export const accessHolderNotAdmittedCode = "AccessHolderNotAdmitted";

export const accessGithubLoginCharsMax = 39;

export const accessGithubLoginSchema = z
  .string()
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/u)
  .refine(
    (login) => textCodePointsCount(login) <= accessGithubLoginCharsMax,
    `a GitHub username is at most ${String(accessGithubLoginCharsMax)} characters`,
  );

export const accessEmailCharsMax = 320;

export const accessEmailSchema = z
  .email()
  .refine(
    (email) => textCodePointsCount(email) <= accessEmailCharsMax,
    `an email is at most ${String(accessEmailCharsMax)} characters`,
  );

export const accessInvitationProjectsMax = 16;

export const accessInvitationProjectSchema = z.strictObject({
  project: identitySchema,
  roles: z.array(accessProjectRoleSchema).min(1).max(accessProjectRoles.length),
});

export const accessInvitationGrantsSchema = z.strictObject({
  role: accessTenantRoleSchema,
  projects: z
    .array(accessInvitationProjectSchema)
    .max(accessInvitationProjectsMax)
    .refine(
      (projects) =>
        new Set(projects.map((named) => named.project)).size ===
        projects.length,
      "each project is named once",
    )
    .optional(),
});

export const accessInvitationSchema = z.strictObject({
  github: accessGithubLoginSchema,
  email: accessEmailSchema,
  ...accessInvitationGrantsSchema.shape,
});

export const accessInvitedSchema = z.strictObject({
  subject: z.string().min(1),
  created: z.boolean(),
});

export const accessOwnedTenantSchema = projectNameSchema.refine(
  (tenant) => !tenantNameReserved(tenant),
  "a new tenant may not take a reserved name",
);

export const accessOwnerInvitationSchema = z.strictObject({
  tenant: accessOwnedTenantSchema,
  github: accessGithubLoginSchema,
  email: accessEmailSchema,
  createAccounts: z.boolean(),
});

export const accessOwnerInvitedSchema = z.strictObject({
  tenant: identitySchema,
  ...accessInvitedSchema.shape,
});

export const accessInvitationCodes = {
  NotConfigured: "InvitationNotConfigured",
  ProjectUnknown: "InvitationProjectUnknown",
  AccountNotPermitted: "InvitationAccountNotPermitted",
  GithubAccountUnknown: "GithubAccountUnknown",
  GithubAccountNotUser: "GithubAccountNotUser",
  EmailHeld: "InvitationEmailHeld",
  EmailRefused: "InvitationEmailRefused",
  GithubUnavailable: "GithubUnavailable",
  DirectoryRaced: "DirectoryRaced",
  DirectoryUnavailable: "DirectoryUnavailable",
} as const;

const accessAccountFields = {
  account: z.boolean().optional(),
  email: accessEmailSchema.optional(),
  githubLogin: accessGithubLoginSchema.optional(),
};

export const accessProjectRolesHeldSchema = z.strictObject({
  project: identitySchema,
  roles: z.array(accessProjectRoleSchema),
});

export const accessTenantPersonSchema = z.strictObject({
  subject: z.string().min(1),
  mine: z.boolean(),
  tenantRoles: z.array(accessTenantRoleSchema),
  hostedRuns: z.boolean(),
  personalRunners: z.boolean(),
  unscopedChat: z.boolean(),
  projects: z.array(accessProjectRolesHeldSchema),
  ...accessAccountFields,
});

export const accessTenantPeopleSchema = z.strictObject({
  tenant: identitySchema,
  projects: z.array(identitySchema),
  people: z.array(accessTenantPersonSchema),
  otherIssuers: z.number().int().nonnegative(),
  truncated: z.boolean(),
});

export const accessProjectPersonSchema = z.strictObject({
  subject: z.string().min(1),
  mine: z.boolean(),
  tenantAdmin: z.boolean(),
  roles: z.array(accessProjectRoleSchema),
  ...accessAccountFields,
});

export const accessProjectPeopleSchema = z.strictObject({
  tenant: identitySchema,
  project: identitySchema,
  people: z.array(accessProjectPersonSchema),
  otherIssuers: z.number().int().nonnegative(),
  truncated: z.boolean(),
});

export const accessProjectAbilitiesHeldSchema = z.strictObject({
  project: identitySchema,
  roles: z.array(accessProjectRoleSchema),
  manageAuthorities: z.boolean(),
});

export const accessTenantAbilitiesSchema = z.strictObject({
  tenant: identitySchema,
  roles: z.array(accessTenantRoleSchema),
  grantHostedRuns: z.boolean(),
  grantPersonalRunners: z.boolean(),
  grantUnscopedChat: z.boolean(),
  administerTenant: z.boolean(),
  createAccount: z.boolean(),
  manageAuthorities: z.boolean(),
  manageSiteHeldAuthorities: z.boolean(),
  projects: z.array(accessProjectAbilitiesHeldSchema),
  truncated: z.boolean(),
});

export const accessProjectAbilitiesSchema = z.strictObject({
  tenant: identitySchema,
  ...accessProjectAbilitiesHeldSchema.shape,
});

export const accessSiteAbilitiesSchema = z.strictObject({
  administer: z.boolean(),
  createAccount: z.boolean(),
  createTenant: z.boolean(),
  manageAuthorities: z.boolean(),
});

export const accessAuthorityPersonSchema = z.strictObject({
  subject: z.string().min(1),
  mine: z.boolean(),
  ...accessAccountFields,
});

function accessAuthorityHeldShape<
  const Authority extends readonly [string, ...string[]],
  const Group extends readonly [string, ...string[]],
>(authorities: Authority, groups: Group) {
  return {
    authority: z.enum(authorities),
    people: z.array(accessAuthorityPersonSchema),
    groups: z.array(z.enum(groups)),
    unnamed: z.number().int().nonnegative(),
  };
}

export const accessSiteAuthorityHeldSchema = z.strictObject({
  ...accessAuthorityHeldShape(accessSiteAuthorities, accessSiteGroups),
  tenants: z.array(identitySchema),
});

export const accessTenantAuthorityHeldSchema = z.strictObject(
  accessAuthorityHeldShape(accessTenantAuthorities, accessTenantGroups),
);

export const accessProjectAuthorityHeldSchema = z.strictObject(
  accessAuthorityHeldShape(accessProjectAuthorities, accessProjectGroups),
);

export const accessSiteAuthoritiesSchema = z.strictObject({
  authorities: z.array(accessSiteAuthorityHeldSchema),
  truncated: z.boolean(),
});

export const accessTenantAuthoritiesSchema = z.strictObject({
  tenant: identitySchema,
  authorities: z.array(accessTenantAuthorityHeldSchema),
  truncated: z.boolean(),
});

export const accessProjectAuthoritiesSchema = z.strictObject({
  tenant: identitySchema,
  project: identitySchema,
  authorities: z.array(accessProjectAuthorityHeldSchema),
  truncated: z.boolean(),
});

export const accessSiteTenantSchema = z.strictObject({
  tenant: identitySchema,
  displayName: accessTenantDisplayNameSchema,
  administrators: z.array(accessAuthorityPersonSchema),
  unnamed: z.number().int().nonnegative(),
  createAccounts: z.boolean(),
});

export const accessSiteTenantsSchema = z.strictObject({
  tenants: z.array(accessSiteTenantSchema),
  truncated: z.boolean(),
});

export const accessCallerTenantSchema = z.strictObject({
  tenant: identitySchema,
  displayName: accessTenantDisplayNameSchema,
  roles: z.array(accessTenantRoleSchema),
  administer: z.boolean(),
});

export const accessCallerTenantsSchema = z.strictObject({
  tenants: z.array(accessCallerTenantSchema),
  truncated: z.boolean(),
});

export const accessCallerAccountSchema = z.strictObject({
  subject: z.string().min(1),
  principal: identitySchema,
  ...accessAccountFields,
});

export const accessInviteLinkLifetimeMs = 7 * 24 * 60 * 60 * 1_000;

export const accessInviteLinksOpenMax = 16;

export const accessInviteLinksEndedKept = 48;

export const accessInviteLinksNotConfiguredCode = "InviteLinksNotConfigured";

export const accessInviteLinkLimitReachedCode = "InviteLinkLimitReached";

export const accessInviteLinkEndedCode = "InviteLinkEnded";

export const accessInviteLinkTokenCharsMax = 128;

export const accessInviteLinkStates = [
  "Open",
  "Used",
  "Revoked",
  "Expired",
] as const;

export const accessInviteLinkMintedSchema = z.strictObject({
  link: identitySchema,
  token: z.string().min(1).max(accessInviteLinkTokenCharsMax),
  expiresAtMs: z.number().int().nonnegative(),
  newAccounts: z.boolean(),
});

export const accessInviteLinkPersonSchema = z.strictObject({
  subject: z.string().min(1),
  ...accessAccountFields,
});

const accessInviteLinkShape = {
  link: identitySchema,
  role: accessTenantRoleSchema,
  projects: z.array(accessInvitationProjectSchema),
  newAccounts: z.boolean(),
  mintedBy: accessInviteLinkPersonSchema,
  mintedAtMs: z.number().int().nonnegative(),
  expiresAtMs: z.number().int().nonnegative(),
};

export const accessInviteLinkSchema = z.discriminatedUnion("state", [
  z.strictObject({
    ...accessInviteLinkShape,
    state: z.enum(accessInviteLinkStates).exclude(["Used"]),
  }),
  z.strictObject({
    ...accessInviteLinkShape,
    state: z.literal("Used"),
    usedBy: accessInviteLinkPersonSchema,
    usedAtMs: z.number().int().nonnegative(),
  }),
]);

export const accessInviteLinksSchema = z.strictObject({
  links: z.array(accessInviteLinkSchema),
});

export const accessWorkspaceLinkNoteCharsMax = 200;

export const accessWorkspaceLinkNoteSchema = z
  .string()
  .min(1)
  .refine(
    (note) => textCodePointsCount(note) <= accessWorkspaceLinkNoteCharsMax,
    `a note is at most ${String(accessWorkspaceLinkNoteCharsMax)} characters`,
  )
  .refine(
    (note) => !/[\n\r\u0085\u2028\u2029]/u.test(note),
    "a note is one line",
  );

export const accessWorkspaceLinkCreationSchema = z.strictObject({
  createAccounts: z.boolean(),
  note: accessWorkspaceLinkNoteSchema.optional(),
});

const accessWorkspaceLinkShape = {
  link: identitySchema,
  note: accessWorkspaceLinkNoteSchema.optional(),
  createAccounts: z.boolean(),
  newAccounts: z.boolean(),
  mintedBy: accessInviteLinkPersonSchema,
  mintedAtMs: z.number().int().nonnegative(),
  expiresAtMs: z.number().int().nonnegative(),
};

export const accessWorkspaceLinkSchema = z.discriminatedUnion("state", [
  z.strictObject({
    ...accessWorkspaceLinkShape,
    state: z.enum(accessInviteLinkStates).exclude(["Used"]),
  }),
  z.strictObject({
    ...accessWorkspaceLinkShape,
    state: z.literal("Used"),
    usedBy: accessInviteLinkPersonSchema,
    usedAtMs: z.number().int().nonnegative(),
    workspace: identitySchema,
  }),
]);

export const accessWorkspaceLinksSchema = z.strictObject({
  links: z.array(accessWorkspaceLinkSchema),
});

export const accessInviteLinkSummarySchema = z.union([
  z.strictObject({
    state: z.literal("Open"),
    kind: z.literal("Workspace"),
    mintedBy: accessGithubLoginSchema.optional(),
  }),
  z.strictObject({
    state: z.literal("Open"),
    kind: z.literal("Tenant"),
    displayName: accessTenantDisplayNameSchema,
    role: accessTenantRoleSchema,
    mintedBy: accessGithubLoginSchema.optional(),
  }),
  z.strictObject({ state: z.literal("Ended") }),
]);

export const accessInviteLinkRedemptionSchema = z.strictObject({
  token: z.string().min(1).max(accessInviteLinkTokenCharsMax),
});

export function accessWorkspaceLinkDisplayName(
  githubLogin: string | undefined,
): string {
  return githubLogin === undefined
    ? "My Workspace"
    : `${accessGithubLoginSchema.parse(githubLogin)}'s Workspace`;
}

export const accessRegistrationGatePath = "/hooks/v1/registration";

export const accessRegistrationGateMessageId = 4_190_001;

export const accessRegistrationGateText = "Invite needed";

export const accessRegistrationGateSchema = z.strictObject({
  token: z.string().max(accessInviteLinkTokenCharsMax).optional(),
});

export const accessRegistrationGateRefusal = {
  messages: [
    {
      instance_ptr: "#/",
      messages: [
        {
          id: accessRegistrationGateMessageId,
          text: accessRegistrationGateText,
          type: "error",
        },
      ],
    },
  ],
} as const;

export const accessCodeGatePath = "/hooks/v1/code";

export const accessCodeGateMessageId = 4_190_002;

export const accessCodeGateText = "Too many codes. Try again later.";

export const accessCodeGateSchema = z.strictObject({
  address: z
    .string()
    .trim()
    .pipe(accessEmailSchema)
    .transform((address) => address.toLowerCase()),
});

export const accessCodeGateRefusal = {
  messages: [
    {
      instance_ptr: "#/",
      messages: [
        {
          id: accessCodeGateMessageId,
          text: accessCodeGateText,
          type: "error",
        },
      ],
    },
  ],
} as const;

export const accessInviteLinkRedeemedSchema = z.strictObject({
  tenant: identitySchema,
  role: accessTenantRoleSchema,
  projects: z.array(accessInvitationProjectSchema),
});

export type AccessTenantPerson = z.infer<typeof accessTenantPersonSchema>;
export type AccessTenantPeople = z.infer<typeof accessTenantPeopleSchema>;
export type AccessProjectPerson = z.infer<typeof accessProjectPersonSchema>;
export type AccessProjectPeople = z.infer<typeof accessProjectPeopleSchema>;
export type AccessInvitation = z.infer<typeof accessInvitationSchema>;
export type AccessInvitationGrants = z.infer<
  typeof accessInvitationGrantsSchema
>;
export type AccessInviteLinkMinted = z.infer<
  typeof accessInviteLinkMintedSchema
>;
export type AccessInviteLink = z.infer<typeof accessInviteLinkSchema>;
export type AccessInviteLinks = z.infer<typeof accessInviteLinksSchema>;
export type AccessInviteLinkRedeemed = z.infer<
  typeof accessInviteLinkRedeemedSchema
>;
export type AccessInviteLinkSummary = z.infer<
  typeof accessInviteLinkSummarySchema
>;
export type AccessWorkspaceLinkCreation = z.infer<
  typeof accessWorkspaceLinkCreationSchema
>;
export type AccessWorkspaceLink = z.infer<typeof accessWorkspaceLinkSchema>;
export type AccessWorkspaceLinks = z.infer<typeof accessWorkspaceLinksSchema>;
export type AccessInvited = z.infer<typeof accessInvitedSchema>;
export type AccessOwnerInvitation = z.infer<typeof accessOwnerInvitationSchema>;
export type AccessOwnerInvited = z.infer<typeof accessOwnerInvitedSchema>;
export type AccessProjectAbilitiesHeld = z.infer<
  typeof accessProjectAbilitiesHeldSchema
>;
export type AccessTenantAbilities = z.infer<typeof accessTenantAbilitiesSchema>;
export type AccessProjectAbilities = z.infer<
  typeof accessProjectAbilitiesSchema
>;
export type AccessSiteAbilities = z.infer<typeof accessSiteAbilitiesSchema>;
export type AccessAuthorityPerson = z.infer<typeof accessAuthorityPersonSchema>;
export type AccessSiteTenant = z.infer<typeof accessSiteTenantSchema>;
export type AccessSiteTenants = z.infer<typeof accessSiteTenantsSchema>;
export type AccessCallerTenant = z.infer<typeof accessCallerTenantSchema>;
export type AccessCallerTenants = z.infer<typeof accessCallerTenantsSchema>;
export type AccessCallerAccount = z.infer<typeof accessCallerAccountSchema>;
export type AccessTenantDisplayNameChange = z.infer<
  typeof accessTenantDisplayNameChangeSchema
>;
export type AccessSiteAuthorities = z.infer<typeof accessSiteAuthoritiesSchema>;
export type AccessTenantAuthorities = z.infer<
  typeof accessTenantAuthoritiesSchema
>;
export type AccessProjectAuthorities = z.infer<
  typeof accessProjectAuthoritiesSchema
>;
