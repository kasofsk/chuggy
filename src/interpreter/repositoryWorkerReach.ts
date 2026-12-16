import type { RepositoryId } from "./finalizer.ts";
import type {
  ForgeInstallationDirectory,
  ForgeInstallationRepositories,
  ForgeRepositoriesRead,
} from "./forgeDirectory.ts";
import type {
  ForgeAccount,
  ForgeApp,
  ForgeId,
  ForgeInstallationId,
  ForgeInstallationStore,
} from "./forgeInstallation.ts";
import type { TenantId } from "./projectStore.ts";

export interface ForgeRepositoryAddress {
  readonly account: ForgeAccount;
  readonly name: string;
}

export type RepositoryWorkerReach =
  | { readonly reach: "Covered" }
  | {
      readonly reach: "Unselected";
      readonly installationId: ForgeInstallationId;
      readonly settingsUrl: string;
    }
  | { readonly reach: "Unclaimed"; readonly account: ForgeAccount }
  | { readonly reach: "Unknown" };

export interface RepositoryWorkerReachPorts {
  readonly forge: ForgeId;
  readonly app: ForgeApp;
  readonly addressOf: (
    repository: string,
  ) => ForgeRepositoryAddress | undefined;
  readonly installations: ForgeInstallationStore;
  readonly installationRepositories: ForgeInstallationRepositories;
  readonly directory: Pick<
    ForgeInstallationDirectory,
    "installationPermissions"
  >;
}

type RepositoryWorkerReachReads = Map<
  ForgeInstallationId,
  Promise<ForgeRepositoriesRead>
>;

function sameForgeRepository(
  one: ForgeRepositoryAddress,
  other: ForgeRepositoryAddress,
): boolean {
  return (
    one.account.toLowerCase() === other.account.toLowerCase() &&
    one.name.toLowerCase() === other.name.toLowerCase()
  );
}

async function repositoryWorkerReachUnselected(
  ports: RepositoryWorkerReachPorts,
  installationId: ForgeInstallationId,
): Promise<RepositoryWorkerReach> {
  const read = await ports.directory.installationPermissions(installationId);
  return read.read === "Permissions"
    ? { reach: "Unselected", installationId, settingsUrl: read.settingsUrl }
    : { reach: "Unknown" };
}

async function repositoryWorkerReachOf(
  ports: RepositoryWorkerReachPorts,
  tenant: TenantId,
  address: ForgeRepositoryAddress,
  reads: RepositoryWorkerReachReads,
): Promise<RepositoryWorkerReach> {
  const installation = await ports.installations.installation({
    forge: ports.forge,
    app: ports.app,
    account: address.account,
    tenant,
  });
  if (installation === undefined)
    return { reach: "Unclaimed", account: address.account };
  let listing = reads.get(installation.installationId);
  if (listing === undefined) {
    listing = ports.installationRepositories.repositories(installation);
    reads.set(installation.installationId, listing);
  }
  const listed = await listing;
  if (listed.read !== "Repositories") return { reach: "Unknown" };
  if (
    listed.repositories.some((granted) => {
      const listedAddress = ports.addressOf(granted.url);
      return (
        listedAddress !== undefined &&
        sameForgeRepository(listedAddress, address)
      );
    })
  )
    return { reach: "Covered" };
  if (listed.truncated) return { reach: "Unknown" };
  return repositoryWorkerReachUnselected(ports, installation.installationId);
}

export const repositoryWorkerReachesInFlightMax = 4;

export async function repositoryWorkerReaches(
  ports: RepositoryWorkerReachPorts,
  tenant: TenantId,
  repositories: readonly RepositoryId[],
): Promise<ReadonlyMap<RepositoryId, RepositoryWorkerReach>> {
  const reads: RepositoryWorkerReachReads = new Map();
  const addressed = repositories.flatMap((repository) => {
    const address = ports.addressOf(repository);
    return address === undefined ? [] : [{ repository, address }];
  });
  const answered: RepositoryWorkerReach[] = [];
  let next = 0;
  const asking = async (): Promise<void> => {
    while (next < addressed.length) {
      const index = next;
      next += 1;
      const asked = addressed[index];
      if (asked === undefined) return;
      answered[index] = await repositoryWorkerReachOf(
        ports,
        tenant,
        asked.address,
        reads,
      ).catch((): RepositoryWorkerReach => ({ reach: "Unknown" }));
    }
  };
  await Promise.all(
    Array.from(
      {
        length: Math.min(repositoryWorkerReachesInFlightMax, addressed.length),
      },
      asking,
    ),
  );
  return new Map(
    addressed.map(({ repository }, index) => [
      repository,
      answered[index] ?? { reach: "Unknown" },
    ]),
  );
}
