import { v1 } from "@authzed/authzed-node";

import type {
  ProjectGrant,
  ProjectGrantSubject,
  ProjectGrantWriter,
} from "../../interpreter/projectGrant.ts";
import {
  spicedbAsked,
  spicedbObject,
  spicedbPrincipal,
  type SpicedbClient,
} from "./client.ts";

function spicedbGrantSubject(holder: ProjectGrantSubject): v1.SubjectReference {
  switch (holder.subject) {
    case "Principal":
      return spicedbPrincipal(holder.principal);
    case "Object":
      return v1.SubjectReference.create({
        object: spicedbObject(holder.namespace, holder.object),
      });
    case "Holders":
      return v1.SubjectReference.create({
        object: spicedbObject(holder.namespace, holder.object),
        optionalRelation: holder.relation,
      });
  }
}

export function spicedbRelationship(grant: ProjectGrant): v1.Relationship {
  return v1.Relationship.create({
    resource: spicedbObject(grant.namespace, grant.object),
    relation: grant.relation,
    subject: spicedbGrantSubject(grant.holder),
  });
}

function spicedbRelationshipKey(relationship: v1.Relationship): string {
  return JSON.stringify([
    relationship.resource?.objectType,
    relationship.resource?.objectId,
    relationship.relation,
    relationship.subject?.object?.objectType,
    relationship.subject?.object?.objectId,
    relationship.subject?.optionalRelation,
  ]);
}

export function spicedbDistinctRelationships(
  grants: readonly ProjectGrant[],
): readonly v1.Relationship[] {
  const distinct = new Map<string, v1.Relationship>();
  for (const grant of grants) {
    const relationship = spicedbRelationship(grant);
    const key = spicedbRelationshipKey(relationship);
    if (!distinct.has(key)) distinct.set(key, relationship);
  }
  return [...distinct.values()];
}

export function spicedbProjectGrants(
  client: SpicedbClient,
): ProjectGrantWriter {
  const updated = async (
    operation: v1.RelationshipUpdate_Operation,
    relationships: readonly v1.Relationship[],
  ): Promise<void> => {
    if (relationships.length === 0) return;
    const request = v1.WriteRelationshipsRequest.create({
      updates: relationships.map((relationship) =>
        v1.RelationshipUpdate.create({ operation, relationship }),
      ),
    });
    await spicedbAsked("the relationship write", () =>
      client.writeRelationships(request),
    );
  };
  return {
    write: async (grant) => {
      await updated(v1.RelationshipUpdate_Operation.TOUCH, [
        spicedbRelationship(grant),
      ]);
    },
    writeAll: async (grants) => {
      await updated(
        v1.RelationshipUpdate_Operation.TOUCH,
        spicedbDistinctRelationships(grants),
      );
    },
    remove: async (grant) => {
      await updated(v1.RelationshipUpdate_Operation.DELETE, [
        spicedbRelationship(grant),
      ]);
    },
  };
}
