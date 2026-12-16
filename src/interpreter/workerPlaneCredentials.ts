import { assertNever } from "../domain/assertNever.ts";
import type { ExecutionTaskKind } from "../contract/executionRequirement.ts";
import { asRepositoryId, type RepositoryId } from "./finalizer.ts";
import type {
  ForgeInstallationToken,
  ForgeMintUnreached,
  ForgePermissionSet,
  ForgeRepositoryTokens,
} from "./forgeInstallation.ts";
import type { Partition } from "./projectStore.ts";
import type { ProjectRepositoryLandingStore } from "./repositoryBinding.ts";
import type { WorkerAttemptAuthority } from "./workerPlane.ts";

export const forgeCredentialUsername = "x-access-token";

const repositoryReferenceKind = "Repository";

const workerPlaneCredentialPermissions: Readonly<
  Record<ExecutionTaskKind, ForgePermissionSet>
> = { Work: "write", Evaluation: "read" };

export interface WorkerPlaneCredential {
  readonly username: string;
  readonly password: ForgeInstallationToken;
  readonly expiresAtMs: number;
}

export type WorkerPlaneCredentialUnreached = ForgeMintUnreached & {
  readonly repository: RepositoryId;
};

export type WorkerPlaneCredentialMinted =
  | { readonly minted: "Credential"; readonly value: WorkerPlaneCredential }
  | {
      readonly minted: "NotFound";
      readonly unreached?: WorkerPlaneCredentialUnreached;
    }
  | { readonly minted: "Unavailable" };

export interface WorkerPlaneCredentialMinting {
  attempt(
    authority: WorkerAttemptAuthority,
    repository?: RepositoryId,
  ): Promise<WorkerPlaneCredentialMinted>;
  session(
    partition: Partition,
    repository: RepositoryId,
  ): Promise<WorkerPlaneCredentialMinted>;
}

export interface WorkerPlaneCredentialOptions {
  readonly tokens: ForgeRepositoryTokens;
  readonly bindings: Pick<ProjectRepositoryLandingStore, "landing">;
}

export function workerPlaneCredentialRepository(
  authority: Pick<WorkerAttemptAuthority, "inputs">,
): RepositoryId | undefined {
  const named = authority.inputs.filter(
    (input) => input.kind === repositoryReferenceKind,
  );
  const only = named[0];
  return named.length === 1 && only !== undefined
    ? asRepositoryId(only.reference)
    : undefined;
}

async function workerPlaneCredentialMinted(
  tokens: ForgeRepositoryTokens,
  repository: RepositoryId,
  partition: Partition,
  permissions: ForgePermissionSet,
): Promise<WorkerPlaneCredentialMinted> {
  const minted = await tokens
    .token(repository, partition, permissions)
    .catch(() => ({ minted: "Unavailable" }) as const);
  switch (minted.minted) {
    case "Token":
      return {
        minted: "Credential",
        value: {
          username: forgeCredentialUsername,
          password: minted.token,
          expiresAtMs: minted.expiresAtMs,
        },
      };
    case "Denied":
      return minted.unreached === undefined
        ? { minted: "NotFound" }
        : {
            minted: "NotFound",
            unreached: { ...minted.unreached, repository },
          };
    case "Unavailable":
      return { minted: "Unavailable" };
    default:
      return assertNever(minted);
  }
}

async function workerPlaneCredentialBound(
  bindings: Pick<ProjectRepositoryLandingStore, "landing">,
  partition: Partition,
  repository: RepositoryId,
): Promise<
  | { readonly read: "Binding"; readonly repository: RepositoryId }
  | { readonly read: "Absent" }
  | { readonly read: "Unavailable" }
> {
  return bindings.landing(partition, repository).then(
    (bound) =>
      bound === undefined || bound.retiredAt !== undefined
        ? ({ read: "Absent" } as const)
        : ({ read: "Binding", repository: bound.repository } as const),
    () => ({ read: "Unavailable" }) as const,
  );
}

async function workerPlaneCredentialRead(
  options: WorkerPlaneCredentialOptions,
  partition: Partition,
  repository: RepositoryId,
): Promise<WorkerPlaneCredentialMinted> {
  const bound = await workerPlaneCredentialBound(
    options.bindings,
    partition,
    repository,
  );
  if (bound.read === "Unavailable") return { minted: "Unavailable" };
  return bound.read === "Absent"
    ? { minted: "NotFound" }
    : workerPlaneCredentialMinted(
        options.tokens,
        bound.repository,
        partition,
        "read",
      );
}

export function workerPlaneCredentialMinting(
  options: WorkerPlaneCredentialOptions,
): WorkerPlaneCredentialMinting {
  return {
    attempt: async (authority, named) => {
      const own = workerPlaneCredentialRepository(authority);
      if (named === undefined)
        return own === undefined
          ? { minted: "NotFound" }
          : workerPlaneCredentialMinted(
              options.tokens,
              own,
              authority.partition,
              workerPlaneCredentialPermissions[authority.taskKind],
            );
      return named === own
        ? workerPlaneCredentialMinted(
            options.tokens,
            own,
            authority.partition,
            "read",
          )
        : workerPlaneCredentialRead(options, authority.partition, named);
    },
    session: (partition, repository) =>
      workerPlaneCredentialRead(options, partition, repository),
  };
}
