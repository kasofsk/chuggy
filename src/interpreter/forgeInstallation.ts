import { asBoundedText } from "./boundedText.ts";
import {
  finalizerIdentityCharsMax,
  repositoryCredentialCharsMax,
  type RepositoryId,
} from "./finalizer.ts";
import type { Partition, TenantId } from "./projectStore.ts";
import type { CredentialMintEvidence } from "./repositoryReadEvidence.ts";

declare const forgeIdBrand: unique symbol;
declare const forgeAccountBrand: unique symbol;
declare const forgeRepositoryNameBrand: unique symbol;
declare const forgeInstallationIdBrand: unique symbol;
declare const forgeAccountIdBrand: unique symbol;
declare const forgeInstallationTokenBrand: unique symbol;

export type ForgeId = string & { readonly [forgeIdBrand]: true };

export type ForgeAccount = string & { readonly [forgeAccountBrand]: true };

export type ForgeRepositoryName = string & {
  readonly [forgeRepositoryNameBrand]: true;
};

export type ForgeInstallationId = string & {
  readonly [forgeInstallationIdBrand]: true;
};

export type ForgeAccountId = string & { readonly [forgeAccountIdBrand]: true };

export type ForgeInstallationToken = string & {
  readonly [forgeInstallationTokenBrand]: true;
};

export const allForgeIds = ["github"] as const;

export const githubForgeId = allForgeIds[0] as ForgeId;

export const allForgeApps = ["portal", "worker"] as const;

export type ForgeApp = (typeof allForgeApps)[number];

export const workerPodForgeApp: ForgeApp = "worker";

export const portalForgeApp: ForgeApp = "portal";

export const allForgeAccountKinds = ["User", "Organization"] as const;

export type ForgeAccountKind = (typeof allForgeAccountKinds)[number];

export const allForgePermissionSets = [
  "read",
  "write",
  "propose",
  "runPipelines",
  "readChecks",
] as const;

export type ForgePermissionSet = (typeof allForgePermissionSets)[number];

export interface ForgeRepositoryPermissions {
  readonly contents: "read" | "write";
  readonly changeProposals?: "write";
  readonly pipelines?: "write";
  readonly pipelineRuns?: "write";
  readonly checks?: "read";
  readonly commitStatuses?: "read";
}

export const allForgeGrantedReads = ["checks", "commitStatuses"] as const;

export type ForgeGrantedRead = (typeof allForgeGrantedReads)[number];

export const forgePermissionSets: Readonly<
  Record<ForgePermissionSet, ForgeRepositoryPermissions>
> = {
  read: { contents: "read" },
  write: { contents: "write", pipelines: "write" },
  propose: { contents: "write", changeProposals: "write", pipelines: "write" },
  runPipelines: { contents: "read", pipelineRuns: "write" },
  readChecks: { contents: "read", checks: "read", commitStatuses: "read" },
};

const forgeSegmentPattern = /^[A-Za-z0-9._-]+$/u;

const forgeNumberPattern = /^[1-9][0-9]*$/u;

function forgeSegment(value: string, what: string): string {
  const bounded = asBoundedText(value, what, finalizerIdentityCharsMax);
  if (!forgeSegmentPattern.test(bounded))
    throw new RangeError(`${what}: ${value} is not a forge segment`);
  return bounded;
}

export function asForgeId(value: string): ForgeId {
  return forgeSegment(value, "forge") as ForgeId;
}

export function asForgeAccount(value: string): ForgeAccount {
  return forgeSegment(value, "forge account") as ForgeAccount;
}

export function asForgeRepositoryName(value: string): ForgeRepositoryName {
  return forgeSegment(value, "forge repository") as ForgeRepositoryName;
}

export function asForgeInstallationId(value: string): ForgeInstallationId {
  if (!forgeNumberPattern.test(value))
    throw new RangeError("forge installation is not a positive integer");
  return asBoundedText(
    value,
    "forge installation",
    finalizerIdentityCharsMax,
  ) as ForgeInstallationId;
}

export function asForgeAccountId(value: string): ForgeAccountId {
  if (!forgeNumberPattern.test(value))
    throw new RangeError("forge account id is not a positive integer");
  return asBoundedText(
    value,
    "forge account id",
    finalizerIdentityCharsMax,
  ) as ForgeAccountId;
}

export function asForgeInstallationToken(
  value: string,
): ForgeInstallationToken {
  return asBoundedText(
    value,
    "forge installation token",
    repositoryCredentialCharsMax,
  ) as ForgeInstallationToken;
}

export function asForgeApp(value: string): ForgeApp {
  const app = allForgeApps.find((known) => known === value);
  if (app === undefined)
    throw new RangeError(`forge app: ${value} is not a known app`);
  return app;
}

export function asForgeAccountKind(value: string): ForgeAccountKind {
  const kind = allForgeAccountKinds.find((known) => known === value);
  if (kind === undefined)
    throw new RangeError(`forge account kind: ${value} is not a known kind`);
  return kind;
}

export interface ForgeAppKey {
  readonly appId: string;
  readonly keyFile: string;
  readonly apiUrl?: string;
  readonly requestTimeoutMs?: number;
}

export interface ForgeAppKeyVariables {
  readonly appId: string;
  readonly appKeyFile: string;
  readonly apiUrl: string;
  readonly timeoutMs: string;
}

export function forgeAppKeyOf(
  named: ForgeAppKeyVariables,
  environment: Readonly<Record<string, string | undefined>>,
  positive: (name: string) => number | undefined,
): ForgeAppKey | undefined {
  const appId = environment[named.appId] ?? "";
  const keyFile = environment[named.appKeyFile] ?? "";
  if (appId.length === 0 && keyFile.length === 0) return undefined;
  if (appId.length === 0 || keyFile.length === 0)
    throw new Error(
      `${named.appId} and ${named.appKeyFile} are named together or not at all`,
    );
  const apiUrl = environment[named.apiUrl];
  const requestTimeoutMs = positive(named.timeoutMs);
  return {
    appId,
    keyFile,
    ...(apiUrl === undefined || apiUrl.length === 0 ? {} : { apiUrl }),
    ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs }),
  };
}

export interface ForgeInstallation {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly account: ForgeAccount;
  readonly installationId: ForgeInstallationId;
}

export interface ForgeInstallationQuery {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly account: ForgeAccount;
  readonly tenant: TenantId;
}

export interface ForgeInstallationStore {
  installation(
    query: ForgeInstallationQuery,
  ): Promise<ForgeInstallation | undefined>;
}

export interface ForgeTokenRequest {
  readonly installation: ForgeInstallation;
  readonly repositories?: readonly ForgeRepositoryName[] | undefined;
  readonly permissions: ForgePermissionSet;
  readonly pipelinesAllowed?: true;
  readonly unheld?: true;
}

export type ForgeMintUnreached =
  | {
      readonly reach: "Unselected" | "Refused";
      readonly app: ForgeApp;
      readonly installationId: ForgeInstallationId;
    }
  | { readonly reach: "Unclaimed"; readonly app: ForgeApp };

export type ForgeTokenMinted =
  | {
      readonly minted: "Token";
      readonly token: ForgeInstallationToken;
      readonly expiresAtMs: number;
      readonly granted?: readonly ForgeGrantedRead[];
    }
  | {
      readonly minted: "Denied";
      readonly evidence?: CredentialMintEvidence;
      readonly unselected?: true;
      readonly unreached?: ForgeMintUnreached;
    }
  | {
      readonly minted: "Unavailable";
      readonly evidence?: CredentialMintEvidence;
    };

export interface ForgeInstallationTokens {
  mint(request: ForgeTokenRequest): Promise<ForgeTokenMinted>;
}

export interface ForgeRepositoryTokens {
  token(
    repository: RepositoryId,
    partition: Partition,
    permissions: ForgePermissionSet,
    mint?: Pick<ForgeTokenRequest, "unheld">,
  ): Promise<ForgeTokenMinted>;
}
