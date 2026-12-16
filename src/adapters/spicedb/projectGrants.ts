/**
 * `ProjectGrantWriter` over SpiceDB.
 *
 * A GRANT IS A TOUCH AND A REVOCATION IS A DELETE, so writing one already
 * there changes nothing and removing one that is not there is the state the
 * caller asked for. Several grants are one `WriteRelationships`, which SpiceDB
 * applies whole or not at all.
 *
 * A CALL NAMING ONE RELATIONSHIP TWICE IS REFUSED WHOLE by SpiceDB where Keto
 * takes it, and a caller may repeat one, as an invitation repeating a role
 * does. So repeats are dropped before the call, which a TOUCH makes lossless.
 *
 * A HOLDER IS A SUBJECT, its relation kept, and an object a subject with none.
 */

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

/** One grant as the relationship SpiceDB stores. */
export function spicedbRelationship(grant: ProjectGrant): v1.Relationship {
  return v1.Relationship.create({
    resource: spicedbObject(grant.namespace, grant.object),
    relation: grant.relation,
    subject: spicedbGrantSubject(grant.holder),
  });
}

/** What tells one relationship from another, which is all of it. */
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

/** Each grant's relationship once, in the order first named. */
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
