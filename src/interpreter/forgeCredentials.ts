import { assertNever } from "../domain/assertNever.ts";
import {
  asForgeCredential,
  type ChangeProposalCredentialRequest,
  type ForgeCredentialPort,
} from "./changeProposal.ts";
import type {
  RepositoryBinding,
  RepositoryCredentialPort,
  RepositoryId,
} from "./finalizer.ts";
import type {
  ForgeInstallationToken,
  ForgePermissionSet,
  ForgeRepositoryTokens,
  ForgeTokenMinted,
} from "./forgeInstallation.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";
import type { ProjectRepositoryLandingStore } from "./repositoryBinding.ts";

export interface MintedCredentialHost {
  readonly repositoryHost: string;
  readonly credentials: RepositoryCredentialPort;
}

function repositoryCredentialHost(
  repository: RepositoryId,
): string | undefined {
  try {
    return new URL(repository).host;
  } catch {
    return undefined;
  }
}

export function repositoryCredentialsByHost(
  minted: readonly MintedCredentialHost[],
  files: RepositoryCredentialPort,
): RepositoryCredentialPort {
  const sources = new Map(
    minted.map((source) => [source.repositoryHost, source.credentials]),
  );
  if (sources.size !== minted.length)
    throw new RangeError("repository credentials: a host names two sources");
  return {
    credential: (repository: RepositoryBinding) => {
      const host = repositoryCredentialHost(repository.repository);
      const source = host === undefined ? undefined : sources.get(host);
      return (source ?? files).credential(repository);
    },
  };
}

export interface MintedForgeCredentialHost {
  readonly repositoryHost: string;
  readonly tokens: ForgeRepositoryTokens;
  readonly permissions: ForgePermissionSet;
}

type ForgeCredentialResolved = Awaited<
  ReturnType<ForgeCredentialPort["credential"]>
>;

async function mintedForgeCredential(
  host: MintedForgeCredentialHost,
  request: ChangeProposalCredentialRequest,
): Promise<ForgeCredentialResolved> {
  const minted = await host.tokens
    .token(request.repository, request.partition, host.permissions)
    .catch((): ForgeTokenMinted => ({ minted: "Unavailable" }));
  switch (minted.minted) {
    case "Token":
      return {
        resolved: "Credential",
        credential: asForgeCredential(minted.token),
      };
    case "Denied":
      return { resolved: "Denied" };
    case "Unavailable":
      return { resolved: "Unavailable" };
    default:
      return assertNever(minted);
  }
}

export function forgeCredentialsByHost(
  minted: readonly MintedForgeCredentialHost[],
  files: ForgeCredentialPort,
): ForgeCredentialPort {
  const sources = new Map(
    minted.map((source) => [source.repositoryHost, source]),
  );
  if (sources.size !== minted.length)
    throw new RangeError("forge credentials: a host names two sources");
  return {
    credential: (request) => {
      const host = repositoryCredentialHost(request.repository);
      const source = host === undefined ? undefined : sources.get(host);
      return source === undefined
        ? files.credential(request)
        : mintedForgeCredential(source, request);
    },
  };
}

export interface ForgeCredentialGrant {
  readonly token: ForgeInstallationToken;
  readonly expiresAtMs: number;
}

export type ForgeCredentialMinted =
  | { readonly result: "NotFound" }
  | { readonly result: "Unavailable" }
  | { readonly result: "Authorized"; readonly value: ForgeCredentialGrant };

export interface ForgeCredentialRequest {
  readonly repository: RepositoryId;
  readonly permissions: ForgePermissionSet;
}

export interface ForgeCredentialMinting {
  mint(
    principal: Principal,
    partition: Partition,
    request: ForgeCredentialRequest,
  ): Promise<ForgeCredentialMinted>;
}

export function forgeCredentialMinting(
  access: ProjectAccess,
  bindings: Pick<ProjectRepositoryLandingStore, "landing">,
  tokens: ForgeRepositoryTokens,
): ForgeCredentialMinting {
  return {
    mint: async (principal, partition, request) => {
      if (
        (await access.authorize(principal, partition, "Execute")) === undefined
      )
        return { result: "NotFound" };
      const bound = await bindings.landing(partition, request.repository);
      if (bound === undefined || bound.retiredAt !== undefined)
        return { result: "NotFound" };
      const minted = await tokens.token(
        bound.repository,
        partition,
        request.permissions,
      );
      switch (minted.minted) {
        case "Token":
          return {
            result: "Authorized",
            value: { token: minted.token, expiresAtMs: minted.expiresAtMs },
          };
        case "Denied":
          return { result: "NotFound" };
        case "Unavailable":
          return { result: "Unavailable" };
        default:
          return assertNever(minted);
      }
    },
  };
}
