/**
 * `AccessErasure` over Ory Keto: a delete through the write API whose query
 * leaves the relation and the subject open, so one request removes every tuple
 * on an object, or every tuple a set holds on one.
 *
 * A TENANT'S PROJECTS ARE ERASED BEFORE THE TENANT, by
 * `accessErasureTenantProjects`, so a project whose row is gone and whose
 * erasure the authority lost is not left granting anyone a name another tenant
 * may take.
 */

import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccessSettings,
} from "../../interpreter/projectAccess.ts";
import { accessGroupHolders } from "../../interpreter/accessAuthorities.ts";
import type { ProjectGrantSettings } from "../../interpreter/projectGrant.ts";
import {
  accessErasureTenantProjects,
  type AccessErasure,
} from "../../interpreter/unrunDeletion.ts";
import { ketoAccessTuples } from "./accessTuples.ts";
import { ketoAdminTuplesPath } from "./projectGrants.ts";
import { ketoRequest } from "./request.ts";

export function ketoAccessErasure(
  read: ProjectAccessSettings,
  write: ProjectGrantSettings,
  fetcher: typeof fetch = fetch,
): AccessErasure {
  const tuples = ketoAccessTuples(read, fetcher);
  const erased = async (
    query: Readonly<Record<string, string>>,
  ): Promise<void> => {
    const url = new URL(ketoAdminTuplesPath, write.writeUrl);
    for (const [name, value] of Object.entries(query))
      url.searchParams.set(name, value);
    await ketoRequest({
      url,
      method: "DELETE",
      requestTimeoutMs: write.requestTimeoutMs,
      fetcher,
    });
  };
  const objectErased = (object: string): Promise<void> =>
    erased({ namespace: projectAccessNamespace, object });
  return {
    projectErased: (partition) => objectErased(projectAccessObject(partition)),
    tenantErased: async (tenant) => {
      await accessErasureTenantProjects(tuples, tenant, objectErased);
      const object = projectAccessTenantObject(tenant);
      await erased({ namespace: projectAccessTenantNamespace, object });
      await erased({
        namespace: projectAccessSiteNamespace,
        object: projectAccessSiteObject,
        "subject_set.namespace": projectAccessTenantNamespace,
        "subject_set.object": object,
        "subject_set.relation": accessGroupHolders.TenantAdmins.relation,
      });
    },
  };
}
