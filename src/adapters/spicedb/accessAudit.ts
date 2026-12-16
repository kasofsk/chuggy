import { v1 } from "@authzed/authzed-node";

import {
  accessCopyGrant,
  type AccessCopyAudit,
  type AccessCopyRefusal,
} from "../../interpreter/accessCopy.ts";
import {
  accessTupleLinkRelation,
  type AccessTuple,
} from "../../interpreter/accessPlane.ts";
import { ProjectAccessUnavailable } from "../../interpreter/projectAccess.ts";
import {
  spicedbAsked,
  spicedbFullyConsistent,
  spicedbId,
  spicedbObjectTypes,
  spicedbPrincipalType,
  type SpicedbClient,
} from "./client.ts";

export type SpicedbAuditRelations = ReadonlyMap<
  string,
  ReadonlyMap<string, readonly v1.ReflectionTypeReference[]>
>;

export function spicedbAuditRelations(
  schema: v1.ReflectSchemaResponse,
): SpicedbAuditRelations {
  return new Map(
    schema.definitions.map((definition) => [
      definition.name,
      new Map(
        definition.relations.map((relation) => [
          relation.name,
          relation.subjectTypes,
        ]),
      ),
    ]),
  );
}

function spicedbAuditType(namespace: string): string | undefined {
  return Object.hasOwn(spicedbObjectTypes, namespace)
    ? spicedbObjectTypes[namespace]
    : undefined;
}

function spicedbAuditAllows(
  reference: v1.ReflectionTypeReference,
  subject: AccessTuple["subject"],
): boolean {
  const type =
    subject.subject === "Id"
      ? spicedbPrincipalType
      : spicedbAuditType(subject.namespace);
  if (
    reference.optionalCaveatName !== "" ||
    type === undefined ||
    reference.subjectDefinitionName !== type
  )
    return false;
  const relation =
    subject.subject === "Id" ? accessTupleLinkRelation : subject.relation;
  switch (reference.typeref.oneofKind) {
    case "isTerminalSubject":
      return relation === accessTupleLinkRelation;
    case "optionalRelationName":
      return (
        relation !== accessTupleLinkRelation &&
        relation === reference.typeref.optionalRelationName
      );
    case "isPublicWildcard":
    case undefined:
      return false;
  }
}

function spicedbAuditIdsHeld(tuple: AccessTuple): boolean {
  const ids = [
    tuple.object,
    tuple.subject.subject === "Id" ? tuple.subject.id : tuple.subject.object,
  ];
  return ids.every((id) => {
    if (id === "") return false;
    try {
      spicedbId("listed ID", id);
      return true;
    } catch (failure) {
      if (failure instanceof ProjectAccessUnavailable) return false;
      throw failure;
    }
  });
}

export function spicedbAuditRefusal(
  relations: SpicedbAuditRelations,
  namespace: string,
  tuple: AccessTuple,
): AccessCopyRefusal | undefined {
  const definition = spicedbAuditType(namespace);
  const allowed =
    definition === undefined
      ? undefined
      : relations.get(definition)?.get(tuple.relation);
  if (allowed === undefined) return "UndeclaredRelation";
  if (
    !allowed.some((reference) => spicedbAuditAllows(reference, tuple.subject))
  )
    return "SubjectType";
  if (!spicedbAuditIdsHeld(tuple)) return "Id";
  return accessCopyGrant(namespace, tuple) === undefined
    ? "Unported"
    : undefined;
}

export function spicedbAccessAudit(client: SpicedbClient): AccessCopyAudit {
  return {
    read: async () => {
      const request = v1.ReflectSchemaRequest.create({
        consistency: spicedbFullyConsistent,
      });
      const relations = spicedbAuditRelations(
        await spicedbAsked("the schema reflection", () =>
          client.reflectSchema(request),
        ),
      );
      return (namespace, tuple) =>
        spicedbAuditRefusal(relations, namespace, tuple);
    },
  };
}
