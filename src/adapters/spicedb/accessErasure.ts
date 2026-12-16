/**
 * `AccessErasure` over SpiceDB: a `DeleteRelationships` whose filter leaves
 * the relation and the subject open, so one call removes every relationship on
 * an object, or every one a set holds on one.
 *
 * A TENANT'S PROJECTS ARE ERASED BEFORE THE TENANT, by
 * `accessErasureTenantProjects`, for the reason Keto's erasure gives.
 */

import { v1 } from "@authzed/authzed-node";

import { accessGroupHolders } from "../../interpreter/accessAuthorities.ts";
import {
  projectAccessNamespace,
  projectAccessObject,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../interpreter/projectAccess.ts";
import {
  accessErasureTenantProjects,
  type AccessErasure,
} from "../../interpreter/unrunDeletion.ts";
import { spicedbAccessTuples } from "./accessTuples.ts";
import { spicedbAsked, spicedbObject, type SpicedbClient } from "./client.ts";

export function spicedbAccessErasure(client: SpicedbClient): AccessErasure {
  const tuples = spicedbAccessTuples(client);
  const erased = async (filter: v1.RelationshipFilter): Promise<void> => {
    const request = v1.DeleteRelationshipsRequest.create({
      relationshipFilter: filter,
    });
    await spicedbAsked("the relationship erasure", () =>
      client.deleteRelationships(request),
    );
  };
  const objectErased = async (
    namespace: string,
    object: string,
  ): Promise<void> => {
    const resource = spicedbObject(namespace, object);
    await erased(
      v1.RelationshipFilter.create({
        resourceType: resource.objectType,
        optionalResourceId: resource.objectId,
      }),
    );
  };
  const projectObjectErased = (object: string): Promise<void> =>
    objectErased(projectAccessNamespace, object);
  return {
    projectErased: (partition) =>
      projectObjectErased(projectAccessObject(partition)),
    tenantErased: async (tenant) => {
      await accessErasureTenantProjects(tuples, tenant, projectObjectErased);
      const object = projectAccessTenantObject(tenant);
      await objectErased(projectAccessTenantNamespace, object);
      const site = spicedbObject(
        projectAccessSiteNamespace,
        projectAccessSiteObject,
      );
      const holders = spicedbObject(projectAccessTenantNamespace, object);
      await erased(
        v1.RelationshipFilter.create({
          resourceType: site.objectType,
          optionalResourceId: site.objectId,
          optionalSubjectFilter: {
            subjectType: holders.objectType,
            optionalSubjectId: holders.objectId,
            optionalRelation: {
              relation: accessGroupHolders.TenantAdmins.relation,
            },
          },
        }),
      );
    },
  };
}
