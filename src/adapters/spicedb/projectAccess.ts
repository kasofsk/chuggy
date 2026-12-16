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

interface SpicedbAsked {
  readonly relations: readonly string[];
  readonly permissions: readonly string[];
}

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
