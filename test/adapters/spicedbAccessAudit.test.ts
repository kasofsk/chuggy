import assert from "node:assert/strict";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import { spicedbAccessAudit } from "../../src/adapters/spicedb/accessAudit.ts";
import { spicedbIdInputBytesMax } from "../../src/adapters/spicedb/client.ts";
import type {
  AccessCopyAuditor,
  AccessCopyRefusal,
} from "../../src/interpreter/accessCopy.ts";
import type { AccessTuple } from "../../src/interpreter/accessPlane.ts";
import {
  spicedbRecordingClient,
  spicedbTextOfBytes,
} from "./spicedbFixtures.ts";

const terminal = (subjectDefinitionName: string): v1.ReflectionTypeReference =>
  v1.ReflectionTypeReference.create({
    subjectDefinitionName,
    typeref: { oneofKind: "isTerminalSubject", isTerminalSubject: false },
  });

const holders = (
  subjectDefinitionName: string,
  optionalRelationName: string,
): v1.ReflectionTypeReference =>
  v1.ReflectionTypeReference.create({
    subjectDefinitionName,
    typeref: { oneofKind: "optionalRelationName", optionalRelationName },
  });

const relation = (
  name: string,
  ...subjectTypes: v1.ReflectionTypeReference[]
): v1.ReflectionRelation =>
  v1.ReflectionRelation.create({ name, subjectTypes });

/** A schema as `ReflectSchema` answers one, in the shape `schema.zed` has. */
const reflected = v1.ReflectSchemaResponse.create({
  definitions: [
    v1.ReflectionDefinition.create({ name: "user" }),
    v1.ReflectionDefinition.create({
      name: "tenant",
      relations: [
        relation("admins", terminal("user")),
        relation(
          "admin_granters",
          terminal("user"),
          holders("tenant", "admins"),
        ),
        relation(
          "authority_managers",
          holders("tenant", "admin_granters"),
          v1.ReflectionTypeReference.create({
            subjectDefinitionName: "user",
            optionalCaveatName: "on_weekdays",
            typeref: {
              oneofKind: "isTerminalSubject",
              isTerminalSubject: false,
            },
          }),
          v1.ReflectionTypeReference.create({
            subjectDefinitionName: "user",
            typeref: { oneofKind: "isPublicWildcard", isPublicWildcard: true },
          }),
        ),
      ],
      permissions: [v1.ReflectionPermission.create({ name: "administer" })],
    }),
    v1.ReflectionDefinition.create({
      name: "project",
      relations: [relation("tenant", terminal("tenant"))],
    }),
  ],
});

async function auditor(): Promise<AccessCopyAuditor> {
  const { client, recorded } = spicedbRecordingClient({
    reflection: reflected,
  });
  const read = await spicedbAccessAudit(client).read();
  assert.equal(recorded.reflections.length, 1);
  assert.equal(
    recorded.reflections[0]?.consistency?.requirement.oneofKind,
    "fullyConsistent",
  );
  return read;
}

const principal = (
  object: string,
  relationName: string,
  id: string,
): AccessTuple => ({
  object,
  relation: relationName,
  subject: { subject: "Id", id },
});

const set = (
  object: string,
  relationName: string,
  namespace: string,
  subjectObject: string,
  subjectRelation: string,
): AccessTuple => ({
  object,
  relation: relationName,
  subject: {
    subject: "Set",
    namespace,
    object: subjectObject,
    relation: subjectRelation,
  },
});

test("the audit takes a principal, a link and a group's holders where the schema lists their types", async () => {
  const audit = await auditor();
  assert.equal(audit("Tenant", principal("t", "admins", "alice")), undefined);
  assert.equal(
    audit("Tenant", set("t", "admin_granters", "Tenant", "t", "admins")),
    undefined,
  );
  assert.equal(
    audit("Project", set("p", "tenant", "Tenant", "t", "")),
    undefined,
  );
});

const refusals: readonly {
  readonly name: string;
  readonly namespace: string;
  readonly tuple: AccessTuple;
  readonly refusal: AccessCopyRefusal;
}[] = [
  {
    name: "a relation no definition declares",
    namespace: "Tenant",
    tuple: principal("t", "owners", "alice"),
    refusal: "UndeclaredRelation",
  },
  {
    name: "a permission's name",
    namespace: "Tenant",
    tuple: principal("t", "administer", "alice"),
    refusal: "UndeclaredRelation",
  },
  {
    name: "an object where the relation takes a principal",
    namespace: "Tenant",
    tuple: set("t", "admins", "Project", "p", ""),
    refusal: "SubjectType",
  },
  {
    name: "a principal where the relation takes an object",
    namespace: "Project",
    tuple: principal("p", "tenant", "alice"),
    refusal: "SubjectType",
  },
  {
    name: "the holders of a role the relation does not list",
    namespace: "Tenant",
    tuple: set("t", "admin_granters", "Tenant", "t", "members"),
    refusal: "SubjectType",
  },
  {
    name: "a set in a namespace no definition maps",
    namespace: "Tenant",
    tuple: set("t", "admin_granters", "Elsewhere", "t", "admins"),
    refusal: "SubjectType",
  },
  {
    name: "a principal listed only under a caveat or as a wildcard",
    namespace: "Tenant",
    tuple: principal("t", "authority_managers", "alice"),
    refusal: "SubjectType",
  },
  {
    name: "an object one byte past what an ID encodes",
    namespace: "Tenant",
    tuple: principal(
      spicedbTextOfBytes(spicedbIdInputBytesMax + 1),
      "admins",
      "alice",
    ),
    refusal: "Id",
  },
  {
    name: "a subject that is not well-formed text",
    namespace: "Tenant",
    tuple: principal("t", "admins", "\uD800"),
    refusal: "Id",
  },
  {
    name: "an empty object",
    namespace: "Tenant",
    tuple: principal("", "admins", "alice"),
    refusal: "Id",
  },
  {
    name: "a principal no port carries",
    namespace: "Tenant",
    tuple: principal("t", "admins", "al\u0000ice"),
    refusal: "Unported",
  },
  {
    name: "the holders of a relation no grant roster names",
    namespace: "Tenant",
    tuple: set("t", "authority_managers", "Tenant", "t", "admin_granters"),
    refusal: "Unported",
  },
  {
    name: "an undeclared relation whose object is past an ID, under the first reason",
    namespace: "Tenant",
    tuple: principal(
      spicedbTextOfBytes(spicedbIdInputBytesMax + 1),
      "owners",
      "alice",
    ),
    refusal: "UndeclaredRelation",
  },
];

for (const each of refusals)
  test(`the audit refuses ${each.name} as ${each.refusal}`, async () => {
    const audit = await auditor();
    assert.equal(audit(each.namespace, each.tuple), each.refusal);
  });

test("an ID of exactly what encodes is taken", async () => {
  const audit = await auditor();
  assert.equal(
    audit(
      "Tenant",
      principal(spicedbTextOfBytes(spicedbIdInputBytesMax), "admins", "alice"),
    ),
    undefined,
  );
});
