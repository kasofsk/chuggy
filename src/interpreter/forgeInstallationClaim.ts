import type { Authority } from "./operationInbox.ts";
import type {
  ForgeAccount,
  ForgeAccountKind,
  ForgeApp,
  ForgeId,
  ForgeInstallationId,
} from "./forgeInstallation.ts";
import type { TenantId } from "./projectStore.ts";

export interface ForgeInstallationClaim {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly account: ForgeAccount;
  readonly accountKind: ForgeAccountKind;
  readonly installationId: ForgeInstallationId;
  readonly tenant: TenantId;
  readonly authority: Authority;
}

export const allForgeInstallationRecorded = [
  "Recorded",
  "AlreadyRecorded",
  "Reinstalled",
] as const;

export type ForgeInstallationRecorded =
  (typeof allForgeInstallationRecorded)[number];

export interface ForgeInstallationRecording {
  record(claim: ForgeInstallationClaim): Promise<ForgeInstallationRecorded>;
}

export interface ForgeInstallationClaimed {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly account: ForgeAccount;
  readonly accountKind: ForgeAccountKind;
  readonly installationId: ForgeInstallationId;
  readonly claimedAt: string;
}

export interface ForgeInstallationClaimsPage {
  readonly claims: readonly ForgeInstallationClaimed[];
  readonly truncated: boolean;
}

export interface ForgeInstallationClaims {
  claims(tenant: TenantId): Promise<ForgeInstallationClaimsPage>;

  claim(
    tenant: TenantId,
    installationId: ForgeInstallationId,
  ): Promise<ForgeInstallationClaimed | undefined>;
}
