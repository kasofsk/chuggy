import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  InventoryProject,
  NamedProject,
} from "../../../../src/contract/responses.ts";

function projectListed<Project extends NamedProject>(
  inventory: readonly Project[] | undefined,
  partition: PartitionIdentity,
): Project | undefined {
  return inventory?.find(
    (candidate) =>
      candidate.tenant === partition.tenant &&
      candidate.project === partition.project,
  );
}

export function projectNamed(
  inventory: readonly NamedProject[] | undefined,
  partition: PartitionIdentity,
): string {
  return projectListed(inventory, partition)?.name ?? partition.project;
}

export function projectIcon(
  inventory: readonly InventoryProject[] | undefined,
  partition: PartitionIdentity,
): string | undefined {
  return projectListed(inventory, partition)?.icon;
}
