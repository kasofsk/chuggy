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
  projectAccessObjectPartition,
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
import type { Partition } from "../../interpreter/projectStore.ts";
import type { TenantClaims } from "../../interpreter/projectCreation.ts";
import {
  spicedbAsked,
  spicedbFullyConsistent,
  spicedbIdText,
  spicedbObject,
  spicedbObjectType,
  spicedbPrincipal,
  spicedbPrincipalType,
  type SpicedbClient,
} from "./client.ts";

export const spicedbSchemaPath = new URL("./schema.zed", import.meta.url);

export const spicedbReadablePageProjectsMax = 1_000;

export const spicedbReadablePagesMax = 100;

function spicedbReadableProject(found: v1.LookupResourcesResponse): Partition {
  if (found.permissionship !== v1.LookupPermissionship.HAS_PERMISSION)
    throw new ProjectAccessUnavailable(
      `the project lookup answered permissionship ${String(found.permissionship)}`,
    );
  const partition = projectAccessObjectPartition(
    spicedbIdText(found.resourceObjectId),
  );
  if (partition === undefined)
    throw new ProjectAccessUnavailable(
      "the project lookup answered an object that is no project",
    );
  return partition;
}

async function spicedbReadableProjects(
  client: SpicedbClient,
  principal: Principal,
): Promise<readonly Partition[]> {
  const readable = new Map<string, Partition>();
  let token: string | undefined;
  for (let page = 0; page < spicedbReadablePagesMax; page += 1) {
    const request = v1.LookupResourcesRequest.create({
      resourceObjectType: spicedbObjectType(projectAccessNamespace),
      permission: projectAccessPermits.Read,
      subject: spicedbPrincipal(principal),
      consistency: spicedbFullyConsistent,
      optionalLimit: spicedbReadablePageProjectsMax,
      ...(token === undefined ? {} : { optionalCursor: { token } }),
    });
    const answered = await spicedbAsked("the project lookup", () =>
      client.lookupResources(request),
    );
    for (const found of answered)
      readable.set(found.resourceObjectId, spicedbReadableProject(found));
    if (answered.length < spicedbReadablePageProjectsMax)
      return [...readable.values()];
    token = answered.at(-1)?.afterResultCursor?.token;
    if (token === undefined || token === "")
      throw new ProjectAccessUnavailable(
        "a full page of the project lookup answered no cursor",
      );
  }
  throw new ProjectAccessUnavailable(
    `the project lookup did not end within ${String(spicedbReadablePagesMax)} pages`,
  );
}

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
    readableProjects: (principal) => spicedbReadableProjects(client, principal),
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

export type SpicedbDifferenceDirection =
  "Added" | "Removed" | "Changed" | "Comment" | "Unread";

export interface SpicedbDifferenceMember {
  readonly of: "relations" | "permissions" | "parameters";
  readonly name: string;
}

export interface SpicedbDifference {
  readonly kind: string;
  readonly direction: SpicedbDifferenceDirection;
  readonly holder: "Definition" | "Caveat";
  readonly definition: string;
  readonly member: SpicedbDifferenceMember | undefined;
}

type SpicedbDifferenceKind = NonNullable<
  v1.ReflectionSchemaDiff["diff"]["oneofKind"]
>;

type SpicedbDifferenceNamed = Pick<
  SpicedbDifference,
  "holder" | "definition" | "member"
>;

const spicedbDifferenceDirections: Readonly<
  Record<SpicedbDifferenceKind, SpicedbDifferenceDirection>
> = {
  definitionAdded: "Added",
  relationAdded: "Added",
  permissionAdded: "Added",
  caveatAdded: "Added",
  definitionRemoved: "Removed",
  relationRemoved: "Removed",
  permissionRemoved: "Removed",
  caveatRemoved: "Removed",
  definitionDocCommentChanged: "Comment",
  relationDocCommentChanged: "Comment",
  permissionDocCommentChanged: "Comment",
  caveatDocCommentChanged: "Comment",
  relationSubjectTypeAdded: "Changed",
  relationSubjectTypeRemoved: "Changed",
  permissionExprChanged: "Changed",
  caveatExprChanged: "Changed",
  caveatParameterAdded: "Changed",
  caveatParameterRemoved: "Changed",
  caveatParameterTypeChanged: "Changed",
};

const spicedbDifferenceDefinition = (named: {
  readonly name: string;
}): SpicedbDifferenceNamed => ({
  holder: "Definition",
  definition: named.name,
  member: undefined,
});

const spicedbDifferenceCaveat = (
  named: { readonly name: string },
  member?: SpicedbDifferenceMember,
): SpicedbDifferenceNamed => ({
  holder: "Caveat",
  definition: named.name,
  member,
});

const spicedbDifferenceRelation = (
  relation: v1.ReflectionRelation | undefined,
): SpicedbDifferenceNamed | undefined =>
  relation && {
    holder: "Definition",
    definition: relation.parentDefinitionName,
    member: { of: "relations", name: relation.name },
  };

const spicedbDifferencePermission = (
  permission: v1.ReflectionPermission,
): SpicedbDifferenceNamed => ({
  holder: "Definition",
  definition: permission.parentDefinitionName,
  member: { of: "permissions", name: permission.name },
});

const spicedbDifferenceParameter = (
  parameter: v1.ReflectionCaveatParameter | undefined,
): SpicedbDifferenceNamed =>
  parameter === undefined
    ? spicedbDifferenceCaveat({ name: "" })
    : spicedbDifferenceCaveat(
        { name: parameter.parentCaveatName },
        { of: "parameters", name: parameter.name },
      );

function spicedbDifferenceNamed(
  diff: v1.ReflectionSchemaDiff["diff"],
): SpicedbDifferenceNamed | undefined {
  switch (diff.oneofKind) {
    case "definitionAdded":
      return spicedbDifferenceDefinition(diff.definitionAdded);
    case "definitionRemoved":
      return spicedbDifferenceDefinition(diff.definitionRemoved);
    case "definitionDocCommentChanged":
      return spicedbDifferenceDefinition(diff.definitionDocCommentChanged);
    case "relationAdded":
      return spicedbDifferenceRelation(diff.relationAdded);
    case "relationRemoved":
      return spicedbDifferenceRelation(diff.relationRemoved);
    case "relationDocCommentChanged":
      return spicedbDifferenceRelation(diff.relationDocCommentChanged);
    case "relationSubjectTypeAdded":
      return spicedbDifferenceRelation(diff.relationSubjectTypeAdded.relation);
    case "relationSubjectTypeRemoved":
      return spicedbDifferenceRelation(
        diff.relationSubjectTypeRemoved.relation,
      );
    case "permissionAdded":
      return spicedbDifferencePermission(diff.permissionAdded);
    case "permissionRemoved":
      return spicedbDifferencePermission(diff.permissionRemoved);
    case "permissionDocCommentChanged":
      return spicedbDifferencePermission(diff.permissionDocCommentChanged);
    case "permissionExprChanged":
      return spicedbDifferencePermission(diff.permissionExprChanged);
    case "caveatAdded":
      return spicedbDifferenceCaveat(diff.caveatAdded);
    case "caveatRemoved":
      return spicedbDifferenceCaveat(diff.caveatRemoved);
    case "caveatDocCommentChanged":
      return spicedbDifferenceCaveat(diff.caveatDocCommentChanged);
    case "caveatExprChanged":
      return spicedbDifferenceCaveat(diff.caveatExprChanged);
    case "caveatParameterAdded":
      return spicedbDifferenceParameter(diff.caveatParameterAdded);
    case "caveatParameterRemoved":
      return spicedbDifferenceParameter(diff.caveatParameterRemoved);
    case "caveatParameterTypeChanged":
      return spicedbDifferenceParameter(
        diff.caveatParameterTypeChanged.parameter,
      );
    case undefined:
      return undefined;
  }
}

export function spicedbDifference(
  difference: v1.ReflectionSchemaDiff,
): SpicedbDifference {
  const kind = difference.diff.oneofKind;
  const named = spicedbDifferenceNamed(difference.diff);
  if (kind === undefined || named === undefined)
    return {
      kind: kind ?? "unset",
      direction: "Unread",
      holder: "Definition",
      definition: "",
      member: undefined,
    };
  return { kind, direction: spicedbDifferenceDirections[kind], ...named };
}

export function spicedbReadinessKeeps(
  difference: v1.ReflectionSchemaDiff,
): boolean {
  const classified = spicedbDifference(difference);
  switch (classified.direction) {
    case "Unread":
      return false;
    case "Removed":
    case "Comment":
      return true;
    case "Added":
    case "Changed": {
      if (classified.holder === "Caveat") return true;
      const asked = Object.hasOwn(spicedbReadinessAsked, classified.definition)
        ? spicedbReadinessAsked[classified.definition]
        : undefined;
      if (asked === undefined) return true;
      const { member } = classified;
      if (member === undefined) return false;
      return (
        member.of === "parameters" || !asked[member.of].includes(member.name)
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
