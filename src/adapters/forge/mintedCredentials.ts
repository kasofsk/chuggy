import {
  asRepositoryCredential,
  type CredentialResolved,
  type RepositoryCredentialPort,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import {
  asForgeAccount,
  asForgeRepositoryName,
  forgePermissionSets,
  type ForgeApp,
  type ForgeId,
  type ForgeInstallationStore,
  type ForgeInstallationTokens,
  type ForgePermissionSet,
  type ForgeRepositoryTokens,
  type ForgeTokenMinted,
} from "../../interpreter/forgeInstallation.ts";
import type { ProjectRepositoryLandingStore } from "../../interpreter/repositoryBinding.ts";
import type { CredentialMintCause } from "../../interpreter/repositoryReadEvidence.ts";
import { githubAddressOf } from "./githubAddress.ts";

const mintedRaisedBy = new WeakMap<object, CredentialMintCause>();

function mintedRaisedMarked(
  cause: CredentialMintCause,
): (raised: unknown) => never {
  return (raised) => {
    if (typeof raised === "object" && raised !== null)
      mintedRaisedBy.set(raised, cause);
    throw raised;
  };
}

export interface MintedRepositoryTokensOptions {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly repositoryHost: string;
  readonly installations: ForgeInstallationStore;
  readonly tokens: ForgeInstallationTokens;
  readonly bindings: Pick<ProjectRepositoryLandingStore, "landing">;
}

async function mintedRepositoryTokensPipelinesAllowed(
  options: MintedRepositoryTokensOptions,
  repository: RepositoryId,
  partition: Partition,
  permissions: ForgePermissionSet,
): Promise<boolean> {
  if (forgePermissionSets[permissions].pipelines === undefined) return false;
  const bound = await options.bindings
    .landing(partition, repository)
    .catch(mintedRaisedMarked("StoreRaised"));
  return (
    bound !== undefined &&
    bound.retiredAt === undefined &&
    bound.pipelinesWritable
  );
}

export function mintedRepositoryTokens(
  options: MintedRepositoryTokensOptions,
): ForgeRepositoryTokens {
  return {
    token: async (repository, partition, permissions, mint) => {
      const address = githubAddressOf(repository, options.repositoryHost);
      if (address === undefined)
        return { minted: "Denied", evidence: { mint: "Address" } };
      const installation = await options.installations
        .installation({
          forge: options.forge,
          app: options.app,
          account: asForgeAccount(address.owner),
          tenant: partition.tenant,
        })
        .catch(mintedRaisedMarked("StoreRaised"));
      if (installation === undefined)
        return {
          minted: "Denied",
          evidence: { mint: "NoInstallation" },
          unreached: { reach: "Unclaimed", app: options.app },
        };
      const pipelinesAllowed = await mintedRepositoryTokensPipelinesAllowed(
        options,
        repository,
        partition,
        permissions,
      );
      const minted = await options.tokens
        .mint({
          installation,
          repositories: [asForgeRepositoryName(address.name)],
          permissions,
          ...(pipelinesAllowed ? { pipelinesAllowed: true } : {}),
          ...(mint?.unheld === true ? { unheld: true } : {}),
        })
        .catch(mintedRaisedMarked("MintRaised"));
      if (minted.minted !== "Denied") return minted;
      return {
        minted: "Denied",
        ...(minted.evidence === undefined ? {} : { evidence: minted.evidence }),
        unreached: {
          reach: minted.unselected === true ? "Unselected" : "Refused",
          app: options.app,
          installationId: installation.installationId,
        },
      };
    },
  };
}

function mintedCredentialResolved(
  minted: ForgeTokenMinted,
): CredentialResolved {
  if (minted.minted !== "Token")
    return {
      resolved: minted.minted,
      ...(minted.evidence === undefined ? {} : { evidence: minted.evidence }),
    };
  return {
    resolved: "Credential",
    credential: asRepositoryCredential(minted.token),
  };
}

export interface MintedCredentialsOptions {
  readonly tokens: ForgeRepositoryTokens;
  readonly permissions: ForgePermissionSet;
}

export function mintedRepositoryCredentials(
  options: MintedCredentialsOptions,
): RepositoryCredentialPort {
  return {
    credential: async (repository): Promise<CredentialResolved> =>
      mintedCredentialResolved(
        await mintedCredentialToken(
          options,
          repository.repository,
          repository.partition,
        ),
      ),
  };
}

function mintedCredentialToken(
  options: MintedCredentialsOptions,
  repository: RepositoryId,
  partition: Partition,
): Promise<ForgeTokenMinted> {
  return options.tokens
    .token(repository, partition, options.permissions)
    .catch((raised: unknown): ForgeTokenMinted => {
      const cause =
        typeof raised === "object" && raised !== null
          ? mintedRaisedBy.get(raised)
          : undefined;
      return cause === undefined
        ? { minted: "Unavailable" }
        : { minted: "Unavailable", evidence: { mint: cause } };
    });
}
