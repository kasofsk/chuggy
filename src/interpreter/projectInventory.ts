import type {
  InventoryPartition,
  ProjectAccess,
  ProjectInventory,
} from "./nativeWeb.ts";
import type { Partition } from "./projectStore.ts";

export interface ProjectInventoryStore {
  projects(
    readable: readonly Partition[],
    after: Partition | undefined,
    limit: number,
  ): Promise<readonly InventoryPartition[]>;
}

export function authorizedProjectInventory(
  access: ProjectAccess,
  store: ProjectInventoryStore,
): ProjectInventory {
  return {
    projects: async (principal, after, limit) => {
      const readable = await access.readableProjects(principal);
      const found = await store.projects(readable, after, limit + 1);
      const projects = found.slice(0, limit);
      const last = projects.at(-1);
      return {
        projects,
        ...(found.length > limit && last !== undefined
          ? { nextAfter: { tenant: last.tenant, project: last.project } }
          : {}),
      };
    },
  };
}
