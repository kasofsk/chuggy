/**
 * `AccessTupleReader` over SpiceDB: one page of a listing per call, asked
 * fully consistent, the next asked for with the cursor after the last one.
 *
 * A PAGE ASKS FOR `spicedbAccessPageRelationshipsMax`, within what SpiceDB
 * reads in one request by default, and a page shorter than that is the last.
 *
 * A PRINCIPAL IS A `user` WITH NO RELATION, and is listed as itself; every
 * other subject is a set, its relation empty where it names an object, as
 * Keto's listing answers one. An answered ID that `./client.ts` would not have
 * written, or a type the port names no namespace for, is a fault.
 */

import { v1 } from "@authzed/authzed-node";

import type {
  AccessTuple,
  AccessTupleQuery,
  AccessTupleReader,
} from "../../interpreter/accessPlane.ts";
import { accessTupleLinkRelation } from "../../interpreter/accessPlane.ts";
import {
  ProjectAccessUnavailable,
  projectAccessNamespace,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../interpreter/projectAccess.ts";
import { projectTenantRelation } from "../../interpreter/projectGrant.ts";
import {
  spicedbAsked,
  spicedbFullyConsistent,
  spicedbId,
  spicedbIdText,
  spicedbNamespace,
  spicedbObject,
  spicedbObjectType,
  spicedbPrincipalType,
  type SpicedbClient,
} from "./client.ts";

/** How many relationships one page is asked for. */
export const spicedbAccessPageRelationshipsMax = 100;

/** The filter a listing is asked with, apart from its page. */
export function spicedbAccessFilter(
  query: AccessTupleQuery,
): v1.RelationshipFilter {
  switch (query.query) {
    case "Object": {
      const object = spicedbObject(query.namespace, query.object);
      return v1.RelationshipFilter.create({
        resourceType: object.objectType,
        optionalResourceId: object.objectId,
        optionalRelation: query.relation ?? "",
      });
    }
    case "TenantProjects": {
      const tenant = spicedbObject(
        projectAccessTenantNamespace,
        projectAccessTenantObject(query.tenant),
      );
      return v1.RelationshipFilter.create({
        resourceType: spicedbObjectType(projectAccessNamespace),
        optionalRelation: projectTenantRelation,
        optionalSubjectFilter: {
          subjectType: tenant.objectType,
          optionalSubjectId: tenant.objectId,
          optionalRelation: { relation: "" },
        },
      });
    }
    case "Namespace":
      return v1.RelationshipFilter.create({
        resourceType: spicedbObjectType(query.namespace),
      });
    case "NamespaceRelation":
      return v1.RelationshipFilter.create({
        resourceType: spicedbObjectType(query.namespace),
        optionalRelation: query.relation,
      });
    case "NamespaceSubject":
      return v1.RelationshipFilter.create({
        resourceType: spicedbObjectType(query.namespace),
        optionalSubjectFilter: {
          subjectType: spicedbPrincipalType,
          optionalSubjectId: spicedbId("principal", query.principal),
          optionalRelation: { relation: "" },
        },
      });
  }
}

function spicedbAccessTuple(
  relationship: v1.Relationship | undefined,
): AccessTuple {
  const subject = relationship?.subject?.object;
  if (relationship?.resource === undefined || subject === undefined)
    throw new ProjectAccessUnavailable("a listed relationship is incomplete");
  const object = spicedbIdText(relationship.resource.objectId);
  const relation = relationship.relation;
  const subjectRelation = relationship.subject?.optionalRelation ?? "";
  if (subject.objectType === spicedbPrincipalType) {
    if (subjectRelation !== "")
      throw new ProjectAccessUnavailable("a listed principal names a relation");
    return {
      object,
      relation,
      subject: { subject: "Id", id: spicedbIdText(subject.objectId) },
    };
  }
  return {
    object,
    relation,
    subject: {
      subject: "Set",
      namespace: spicedbNamespace(subject.objectType),
      object: spicedbIdText(subject.objectId),
      relation:
        subjectRelation === "" ? accessTupleLinkRelation : subjectRelation,
    },
  };
}

export function spicedbAccessTuples(client: SpicedbClient): AccessTupleReader {
  return {
    page: async (query, token) => {
      const request = v1.ReadRelationshipsRequest.create({
        relationshipFilter: spicedbAccessFilter(query),
        consistency: spicedbFullyConsistent,
        optionalLimit: spicedbAccessPageRelationshipsMax,
        ...(token === undefined ? {} : { optionalCursor: { token } }),
      });
      const answered = await spicedbAsked("the relationship listing", () =>
        client.readRelationships(request),
      );
      if (answered.length > spicedbAccessPageRelationshipsMax)
        throw new ProjectAccessUnavailable(
          "the relationship listing answered past its limit",
        );
      const tuples = answered.map((each) =>
        spicedbAccessTuple(each.relationship),
      );
      if (answered.length < spicedbAccessPageRelationshipsMax)
        return { tuples, next: undefined };
      const next = answered.at(-1)?.afterResultCursor?.token;
      if (next === undefined || next === "")
        throw new ProjectAccessUnavailable(
          "a full page of the relationship listing answered no cursor",
        );
      return { tuples, next };
    },
  };
}
