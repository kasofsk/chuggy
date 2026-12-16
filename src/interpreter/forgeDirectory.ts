import type {
  ForgeAccount,
  ForgeAccountId,
  ForgeAccountKind,
  ForgeInstallation,
  ForgeInstallationId,
  ForgeRepositoryName,
} from "./forgeInstallation.ts";

export interface ForgeAppDescription {
  readonly id: string;
  readonly slug: string;
  readonly installUrl: string;
  readonly clientId: string;
  readonly authorizeUrl: string;
}

export type ForgeAppDescribed =
  | { readonly described: "App"; readonly app: ForgeAppDescription }
  | { readonly described: "Unavailable" };

export interface ForgeApps {
  app(): Promise<ForgeAppDescribed>;
}

export interface ForgeInstallationAccount {
  readonly account: ForgeAccount;
  readonly accountKind: ForgeAccountKind;
}

export type ForgeAccountInstallationRead =
  | {
      readonly read: "Installation";
      readonly installationId: ForgeInstallationId;
      readonly accountId: ForgeAccountId;
    }
  | { readonly read: "Missing" }
  | { readonly read: "Unavailable" };

export const allForgeInstallationPermissions = ["Current", "Behind"] as const;

export type ForgeInstallationPermissions =
  (typeof allForgeInstallationPermissions)[number];

export type ForgeInstallationPermissionsRead =
  | {
      readonly read: "Permissions";
      readonly permissions: ForgeInstallationPermissions;
      readonly settingsUrl: string;
    }
  | { readonly read: "Denied" }
  | { readonly read: "Unavailable" };

export interface ForgeInstallationDirectory {
  accountInstallation(
    account: ForgeInstallationAccount,
  ): Promise<ForgeAccountInstallationRead>;
  installationPermissions(
    installationId: ForgeInstallationId,
  ): Promise<ForgeInstallationPermissionsRead>;
}

export interface ForgeRepositorySummary {
  readonly id: string;
  readonly name: ForgeRepositoryName;
  readonly fullName: string;
  readonly url: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

export const allForgeRepositorySelections = ["All", "Selected"] as const;

export type ForgeRepositorySelection =
  (typeof allForgeRepositorySelections)[number];

export type ForgeRepositoriesRead =
  | {
      readonly read: "Repositories";
      readonly repositories: readonly ForgeRepositorySummary[];
      readonly truncated: boolean;
      readonly selection: ForgeRepositorySelection;
      readonly accountId?: ForgeAccountId;
    }
  | { readonly read: "Denied" }
  | { readonly read: "Unavailable" };

export interface ForgeInstallationRepositories {
  repositories(installation: ForgeInstallation): Promise<ForgeRepositoriesRead>;
}
