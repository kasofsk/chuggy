/**
 * `ProjectAccess` answered by SpiceDB, with the tenant claims a creation asks
 * and the readiness probe beside them.
 *
 * A CHECK IS ONE QUESTION AND THE ANSWER IS ONE PERMISSIONSHIP, asked fully
 * consistent. `HAS_PERMISSION` is the authority the port promises and
 * `NO_PERMISSION` is a refusal; any other answer, a conditional one among
 * them, is a question this side did not ask and so a fault. Unlike Keto,
 * SpiceDB answers a permit or a definition it does not declare as an error,
 * which is a fault like any other.
 *
 * READINESS ASKS SPICEDB HOW ITS SCHEMA DIFFERS FROM `./schema.zed`, read in
 * place. A difference holds it back only where the running schema lacks or
 * has changed a definition, relation or permission this adapter asks about.
 * One it merely adds to, or a comment it words differently, still answers
 * every question the same, and a schema written by a newer release than the
 * running one is exactly that.
 */

import { readFile } from "node:fs/promises";

import { v1 } from "@authzed/authzed-node";

import type { Authority } from "../../interpreter/operationInbox.ts";
import {
  allProjectAuthorityRelations,
  allProjectGrantRelations,
  allSiteAuthorityRelations,
  allSiteGrantRelations,
  allTenantAuthorityRelations,
  allTenantGrantRelations,
  projectTenantRelation,
  tenantSiteRelation,
} from "../../interpreter/projectGrant.ts";
import {
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessNamespace,
  projectAccessObject,
  projectAccessPermits,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  siteAccessPermits,
  tenantAccessPermits,
  type ProjectAccess,
} from "../../interpreter/projectAccess.ts";
import type { Principal } from "../../interpreter/principal.ts";
import type { TenantClaims } from "../../interpreter/projectCreation.ts";
import {
  spicedbAsked,
  spicedbFullyConsistent,
  spicedbObject,
  spicedbObjectType,
  spicedbPrincipal,
  spicedbPrincipalType,
  type SpicedbClient,
} from "./client.ts";

/** The one copy of the schema this adapter asks its questions of. */
export const spicedbSchemaPath = new URL("./schema.zed", import.meta.url);

export function spicedbProjectAccess(client: SpicedbClient): ProjectAccess {
  const checked = async (
    principal: Principal,
    permit: string,
    resource: v1.ObjectReference,
  ): Promise<Authority | undefined> => {
    const request = v1.CheckPermissionRequest.create({
      resource,
      permission: permit,
      subject: spicedbPrincipal(principal),
      consistency: spicedbFullyConsistent,
    });
    const answered = await spicedbAsked("the access check", () =>
      client.checkPermission(request),
    );
    switch (answered.permissionship) {
      case v1.CheckPermissionResponse_Permissionship.HAS_PERMISSION:
        return memberAuthority(principal);
      case v1.CheckPermissionResponse_Permissionship.NO_PERMISSION:
        return undefined;
      case v1.CheckPermissionResponse_Permissionship.CONDITIONAL_PERMISSION:
      case v1.CheckPermissionResponse_Permissionship.UNSPECIFIED:
        throw new ProjectAccessUnavailable(
          `the access check answered permissionship ${String(answered.permissionship)}`,
        );
    }
  };
  return {
    authorize: async (principal, partition, access) =>
      checked(
        principal,
        projectAccessPermits[access],
        spicedbObject(projectAccessNamespace, projectAccessObject(partition)),
      ),
    authorizeTenant: async (principal, tenant, access) =>
      checked(
        principal,
        tenantAccessPermits[access],
        spicedbObject(
          projectAccessTenantNamespace,
          projectAccessTenantObject(tenant),
        ),
      ),
    authorizeSite: async (principal, access) =>
      checked(
        principal,
        siteAccessPermits[access],
        spicedbObject(projectAccessSiteNamespace, projectAccessSiteObject),
      ),
  };
}

/** A tenant is claimed by a relationship on its own object or by a project naming it as its tenant. */
export function spicedbTenantClaims(client: SpicedbClient): TenantClaims {
  const listed = async (filter: v1.RelationshipFilter): Promise<boolean> => {
    const request = v1.ReadRelationshipsRequest.create({
      relationshipFilter: filter,
      consistency: spicedbFullyConsistent,
      optionalLimit: 1,
    });
    const answered = await spicedbAsked("the tenant claim", () =>
      client.readRelationships(request),
    );
    return answered.length > 0;
  };
  return {
    claimed: async (tenant) => {
      const object = spicedbObject(
        projectAccessTenantNamespace,
        projectAccessTenantObject(tenant),
      );
      return (
        (await listed(
          v1.RelationshipFilter.create({
            resourceType: object.objectType,
            optionalResourceId: object.objectId,
          }),
        )) ||
        (await listed(
          v1.RelationshipFilter.create({
            resourceType: spicedbObjectType(projectAccessNamespace),
            optionalRelation: projectTenantRelation,
            optionalSubjectFilter: {
              subjectType: object.objectType,
              optionalSubjectId: object.objectId,
              optionalRelation: { relation: "" },
            },
          }),
        ))
      );
    },
  };
}

/** What this adapter asks about of one definition: the relations it writes and lists, and the permits it checks. */
interface SpicedbAsked {
  readonly relations: readonly string[];
  readonly permissions: readonly string[];
}

/** Every definition this adapter asks about, keyed by its object type. */
const spicedbReadinessAsked: Readonly<Record<string, SpicedbAsked>> = {
  [spicedbPrincipalType]: { relations: [], permissions: [] },
  [spicedbObjectType(projectAccessSiteNamespace)]: {
    relations: [...allSiteGrantRelations, ...allSiteAuthorityRelations],
    permissions: Object.values(siteAccessPermits),
  },
  [spicedbObjectType(projectAccessTenantNamespace)]: {
    relations: [
      tenantSiteRelation,
      ...allTenantGrantRelations,
      ...allTenantAuthorityRelations,
    ],
    permissions: Object.values(tenantAccessPermits),
  },
  [spicedbObjectType(projectAccessNamespace)]: {
    relations: [
      projectTenantRelation,
      ...allProjectGrantRelations,
      ...allProjectAuthorityRelations,
    ],
    permissions: Object.values(projectAccessPermits),
  },
};

/** What one difference says the running schema lacks or has changed, or nothing where it says neither. */
type SpicedbTouched =
  | { readonly touched: "Nothing" }
  | { readonly touched: "Unread" }
  | { readonly touched: "Definition"; readonly definition: string }
  | {
      readonly touched: "Member";
      readonly definition: string;
      readonly member: keyof SpicedbAsked;
      readonly name: string;
    };

const spicedbUntouched: SpicedbTouched = { touched: "Nothing" };

function spicedbTouchedRelation(
  relation: v1.ReflectionRelation | undefined,
): SpicedbTouched {
  if (relation === undefined) return { touched: "Unread" };
  return {
    touched: "Member",
    definition: relation.parentDefinitionName,
    member: "relations",
    name: relation.name,
  };
}

function spicedbTouchedPermission(
  permission: v1.ReflectionPermission,
): SpicedbTouched {
  return {
    touched: "Member",
    definition: permission.parentDefinitionName,
    member: "permissions",
    name: permission.name,
  };
}

/**
 * Each difference is reported as the running schema would change to become
 * `./schema.zed`, so what it adds is what the running one lacks.
 */
function spicedbTouched(diff: v1.ReflectionSchemaDiff["diff"]): SpicedbTouched {
  switch (diff.oneofKind) {
    case "definitionAdded":
      return { touched: "Definition", definition: diff.definitionAdded.name };
    case "relationAdded":
      return spicedbTouchedRelation(diff.relationAdded);
    case "relationSubjectTypeAdded":
      return spicedbTouchedRelation(diff.relationSubjectTypeAdded.relation);
    case "relationSubjectTypeRemoved":
      return spicedbTouchedRelation(diff.relationSubjectTypeRemoved.relation);
    case "permissionAdded":
      return spicedbTouchedPermission(diff.permissionAdded);
    case "permissionExprChanged":
      return spicedbTouchedPermission(diff.permissionExprChanged);
    case "definitionRemoved":
    case "definitionDocCommentChanged":
    case "relationRemoved":
    case "relationDocCommentChanged":
    case "permissionRemoved":
    case "permissionDocCommentChanged":
    case "caveatAdded":
    case "caveatRemoved":
    case "caveatDocCommentChanged":
    case "caveatExprChanged":
    case "caveatParameterAdded":
    case "caveatParameterRemoved":
    case "caveatParameterTypeChanged":
      return spicedbUntouched;
    case undefined:
      return { touched: "Unread" };
  }
}

/** Whether one reported difference leaves every question this adapter asks answered as `./schema.zed` answers it. */
export function spicedbReadinessKeeps(
  difference: v1.ReflectionSchemaDiff,
): boolean {
  const touched = spicedbTouched(difference.diff);
  switch (touched.touched) {
    case "Nothing":
      return true;
    case "Unread":
      return false;
    case "Definition":
      return !Object.hasOwn(spicedbReadinessAsked, touched.definition);
    case "Member": {
      const asked = Object.hasOwn(spicedbReadinessAsked, touched.definition)
        ? spicedbReadinessAsked[touched.definition]
        : undefined;
      return (
        asked === undefined || !asked[touched.member].includes(touched.name)
      );
    }
  }
}

/** Whether SpiceDB answers, and its schema answers every question this adapter asks as `./schema.zed` does. */
export function spicedbReadiness(client: SpicedbClient): {
  ready(): Promise<boolean>;
} {
  return {
    ready: async () => {
      try {
        const request = v1.DiffSchemaRequest.create({
          comparisonSchema: await readFile(spicedbSchemaPath, "utf8"),
          consistency: spicedbFullyConsistent,
        });
        const answered = await spicedbAsked("the schema difference", () =>
          client.diffSchema(request),
        );
        return answered.diffs.every(spicedbReadinessKeeps);
      } catch {
        return false;
      }
    },
  };
}
