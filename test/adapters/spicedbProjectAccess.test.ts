import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import { spicedbAccessErasure } from "../../src/adapters/spicedb/accessErasure.ts";
import {
  spicedbAccessPageRelationshipsMax,
  spicedbAccessTuples,
} from "../../src/adapters/spicedb/accessTuples.ts";
import {
  spicedbId,
  spicedbIdBytesMax,
  spicedbIdInputBytesMax,
  spicedbIdText,
} from "../../src/adapters/spicedb/client.ts";
import {
  spicedbProjectAccess,
  spicedbReadablePageProjectsMax,
  spicedbReadiness,
  spicedbSchemaPath,
  spicedbTenantClaims,
} from "../../src/adapters/spicedb/projectAccess.ts";
import { spicedbProjectGrants } from "../../src/adapters/spicedb/projectGrants.ts";
import {
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessObject,
  projectAccessSiteObject,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import {
  asPrincipal,
  principalCharsMax,
} from "../../src/interpreter/principal.ts";
import {
  projectRelationGrant,
  projectTenantGrant,
  type ProjectGrant,
} from "../../src/interpreter/projectGrant.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  spicedbFound,
  spicedbListed,
  spicedbRecordingClient,
  spicedbTextOfBytes,
  spicedbWidestPartition,
  spicedbWidestPrincipal,
  spicedbWidestTenant,
} from "./spicedbFixtures.ts";

const partition = {
  tenant: asTenantId("acme/co"),
  project: asProjectId("web"),
};
const principal = asPrincipal("20:https://issuer.test/alice");

const fullyConsistent = {
  requirement: { oneofKind: "fullyConsistent", fullyConsistent: true },
};

const bytes = (text: string): number => Buffer.byteLength(text, "utf8");

const siteHeldByTenant = (tenant: string): ProjectGrant => ({
  namespace: "Site",
  object: projectAccessSiteObject,
  relation: "tenant_creators",
  holder: {
    subject: "Holders",
    namespace: "Tenant",
    object: projectAccessTenantObject(tenant),
    relation: "admins",
  },
});

test("each ID kind round-trips at its widest fit, separators and non-ASCII included", () => {
  const widest = {
    principal: spicedbWidestPrincipal(),
    tenantObject: projectAccessTenantObject(spicedbWidestTenant()),
    projectObject: projectAccessObject(spicedbWidestPartition()),
    siteObject: projectAccessSiteObject,
  };
  assert.ok([...widest.principal].length <= principalCharsMax);
  for (const [kind, text] of Object.entries(widest)) {
    assert.ok(bytes(text) <= spicedbIdInputBytesMax, kind);
    assert.ok(
      kind === "siteObject" || bytes(text) > spicedbIdInputBytesMax - 4,
      kind,
    );
    assert.ok(kind === "siteObject" || /[^\x20-\x7e]/u.test(text), kind);
    assert.equal(spicedbIdText(spicedbId(kind, text)), text, kind);
  }
});

test("the widest IDs a grant writes are listed back as the same tuples", async () => {
  const { client, recorded } = spicedbRecordingClient();
  const widestPartition = spicedbWidestPartition();
  const widestPrincipal = spicedbWidestPrincipal();
  const widestTenant = spicedbWidestTenant();
  await spicedbProjectGrants(client).writeAll([
    projectRelationGrant(widestPrincipal, widestPartition, "admins"),
    siteHeldByTenant(widestTenant),
  ]);
  const written = (recorded.writes[0]?.updates ?? []).flatMap((update) =>
    update.relationship === undefined ? [] : [update.relationship],
  );
  assert.equal(written.length, 2);
  const listed = await spicedbAccessTuples(
    spicedbRecordingClient({
      read: () => written.map((each) => spicedbListed(each)),
    }).client,
  ).page({ query: "Namespace", namespace: "Project" }, undefined);
  assert.deepEqual(listed.tuples, [
    {
      object: projectAccessObject(widestPartition),
      relation: "admins",
      subject: { subject: "Id", id: widestPrincipal },
    },
    {
      object: projectAccessSiteObject,
      relation: "tenant_creators",
      subject: {
        subject: "Set",
        namespace: "Tenant",
        object: projectAccessTenantObject(widestTenant),
        relation: "admins",
      },
    },
  ]);
});

test("an ID of the most bytes encodes to exactly SpiceDB's limit", () => {
  const text = spicedbTextOfBytes(spicedbIdInputBytesMax);
  assert.equal(bytes(text), spicedbIdInputBytesMax);
  assert.equal(spicedbId("tenant object", text).length, spicedbIdBytesMax);
});

test("an ID one byte past the limit is refused, by kind and length, before any call", async () => {
  const { client, recorded } = spicedbRecordingClient();
  const object = spicedbTextOfBytes(spicedbIdInputBytesMax + 1);
  const refused = await spicedbProjectGrants(client)
    .write({
      namespace: "Project",
      object,
      relation: "admins",
      holder: { subject: "Principal", principal },
    })
    .then(
      () => assert.fail("the write was sent"),
      (failure: unknown) => failure,
    );
  assert.ok(refused instanceof ProjectAccessUnavailable);
  assert.match(refused.message, /Project object of 769 bytes/u);
  assert.ok(!refused.message.includes(object));
  assert.equal(recorded.writes.length, 0);
});

test("a principal of the most code points, each four bytes, is refused before any check", async () => {
  const { client, recorded } = spicedbRecordingClient();
  const wide = asPrincipal("😀".repeat(principalCharsMax));
  await assert.rejects(
    spicedbProjectAccess(client).authorizeSite(wide, "AdministerSite"),
    (failure: unknown) =>
      failure instanceof ProjectAccessUnavailable &&
      /principal of 1024 bytes/u.test(failure.message) &&
      !failure.message.includes(wide),
  );
  assert.equal(recorded.checks.length, 0);
});

test("a check asks each level's definition fully consistent, and answers the derived authority where permitted", async () => {
  const { client, recorded } = spicedbRecordingClient({
    permissionship: v1.CheckPermissionResponse_Permissionship.HAS_PERMISSION,
  });
  const access = spicedbProjectAccess(client);
  assert.deepEqual(
    await access.authorize(principal, partition, "Mutate"),
    memberAuthority(principal),
  );
  await access.authorizeTenant(principal, partition.tenant, "ExecuteHosted");
  await access.authorizeSite(principal, "CreateTenant");
  assert.deepEqual(
    recorded.checks.map((check) => [
      check.resource?.objectType,
      spicedbIdText(check.resource?.objectId ?? ""),
      check.permission,
      check.subject?.object?.objectType,
      spicedbIdText(check.subject?.object?.objectId ?? ""),
      check.subject?.optionalRelation,
      check.consistency,
    ]),
    [
      [
        "project",
        projectAccessObject(partition),
        "develop",
        "user",
        principal,
        "",
        fullyConsistent,
      ],
      [
        "tenant",
        projectAccessTenantObject(partition.tenant),
        "execute_hosted",
        "user",
        principal,
        "",
        fullyConsistent,
      ],
      [
        "site",
        projectAccessSiteObject,
        "create_tenant",
        "user",
        principal,
        "",
        fullyConsistent,
      ],
    ],
  );
});

test("the readable projects are one lookup of the permission Read checks, fully consistent, resumed from each full page's last cursor", async () => {
  const project = (at: number) => ({
    tenant: partition.tenant,
    project: asProjectId(`p-${String(at)}`),
  });
  const full = Array.from({ length: spicedbReadablePageProjectsMax }, (_, at) =>
    spicedbFound(project(at), `cursor-${String(at)}`),
  );
  const { client, recorded } = spicedbRecordingClient({
    lookup: (request) =>
      request.optionalCursor === undefined
        ? full
        : [spicedbFound(project(0)), spicedbFound(partition)],
  });
  const access = spicedbProjectAccess(client);
  const readable = await access.readableProjects(principal);
  assert.deepEqual(readable, [
    ...Array.from({ length: full.length }, (_, at) => project(at)),
    partition,
  ]);
  await access.authorize(principal, partition, "Read");
  assert.equal(recorded.lookups.length, 2);
  for (const lookup of recorded.lookups) {
    assert.equal(lookup.resourceObjectType, "project");
    assert.equal(lookup.permission, recorded.checks[0]?.permission);
    assert.deepEqual(lookup.subject, recorded.checks[0]?.subject);
    assert.deepEqual(lookup.consistency, fullyConsistent);
    assert.equal(lookup.optionalLimit, full.length);
  }
  assert.deepEqual(
    recorded.lookups.map((lookup) => lookup.optionalCursor?.token),
    [undefined, `cursor-${String(full.length - 1)}`],
  );
});

test("NO_PERMISSION is a refusal, not a fault", async () => {
  const { client } = spicedbRecordingClient({
    permissionship: v1.CheckPermissionResponse_Permissionship.NO_PERMISSION,
  });
  assert.equal(
    await spicedbProjectAccess(client).authorize(principal, partition, "Read"),
    undefined,
  );
});

for (const permissionship of [
  v1.CheckPermissionResponse_Permissionship.CONDITIONAL_PERMISSION,
  v1.CheckPermissionResponse_Permissionship.UNSPECIFIED,
])
  test(`permissionship ${v1.CheckPermissionResponse_Permissionship[permissionship]} is a fault`, async () => {
    const { client } = spicedbRecordingClient({ permissionship });
    await assert.rejects(
      spicedbProjectAccess(client).authorize(principal, partition, "Read"),
      ProjectAccessUnavailable,
    );
  });

test("a gRPC error is a fault whose message carries neither the key nor what the server said", async () => {
  const key = "spicedb-key-never-logged";
  const failure = Object.assign(new Error(`5 NOT_FOUND: ${key}`), {
    code: 5,
    details: key,
  });
  const { client } = spicedbRecordingClient({ failure });
  const calls: (() => Promise<unknown>)[] = [
    () => spicedbProjectAccess(client).authorize(principal, partition, "Read"),
    () => spicedbProjectAccess(client).readableProjects(principal),
    () => spicedbTenantClaims(client).claimed(partition.tenant),
    () =>
      spicedbProjectGrants(client).writeAll([projectTenantGrant(partition)]),
    () =>
      spicedbAccessTuples(client).page(
        { query: "Namespace", namespace: "Tenant" },
        undefined,
      ),
    () => spicedbAccessErasure(client).projectErased(partition),
  ];
  for (const call of calls)
    await assert.rejects(
      call(),
      (refused: unknown) =>
        refused instanceof ProjectAccessUnavailable &&
        /gRPC status 5/u.test(refused.message) &&
        !refused.message.includes(key),
    );
});

test("a principal is a user, an object a subject with no relation, and holders keep their relation", async () => {
  const { client, recorded } = spicedbRecordingClient();
  const grants = spicedbProjectGrants(client);
  await grants.write(projectRelationGrant(principal, partition, "viewers"));
  await grants.write(projectTenantGrant(partition));
  await grants.write(siteHeldByTenant(partition.tenant));
  assert.deepEqual(
    recorded.writes.map((write) =>
      write.updates.map(({ relationship }) => [
        relationship?.resource?.objectType,
        relationship?.relation,
        relationship?.subject?.object?.objectType,
        relationship?.subject?.optionalRelation,
      ]),
    ),
    [
      [["project", "viewers", "user", ""]],
      [["project", "tenant", "tenant", ""]],
      [["site", "tenant_creators", "tenant", "admins"]],
    ],
  );
});

test("a write and every grant of a list are touches in one call, each relationship once however often it is named", async () => {
  const { client, recorded } = spicedbRecordingClient();
  const grants = spicedbProjectGrants(client);
  const developer = projectRelationGrant(principal, partition, "developers");
  const viewer = projectRelationGrant(principal, partition, "viewers");
  await grants.writeAll([developer, viewer, { ...developer }, viewer]);
  await grants.writeAll([]);
  assert.equal(recorded.writes.length, 1);
  assert.deepEqual(
    recorded.writes[0]?.updates.map((update) => [
      update.operation,
      update.relationship?.relation,
    ]),
    [
      [v1.RelationshipUpdate_Operation.TOUCH, "developers"],
      [v1.RelationshipUpdate_Operation.TOUCH, "viewers"],
    ],
  );
});

test("a revocation is a delete of the one relationship", async () => {
  const { client, recorded } = spicedbRecordingClient();
  await spicedbProjectGrants(client).remove(
    projectRelationGrant(principal, partition, "admins"),
  );
  assert.deepEqual(
    recorded.writes.map((write) =>
      write.updates.map((update) => update.operation),
    ),
    [[v1.RelationshipUpdate_Operation.DELETE]],
  );
});

test("a namespace mapping to no definition is a fault before any call", async () => {
  const { client, recorded } = spicedbRecordingClient();
  await assert.rejects(
    spicedbProjectGrants(client).write({
      namespace: "Elsewhere",
      object: "x",
      relation: "admins",
      holder: { subject: "Principal", principal },
    }),
    ProjectAccessUnavailable,
  );
  assert.equal(recorded.writes.length, 0);
});

test("every read is fully consistent, and a listing asks for a stated limit", async () => {
  const { client, recorded } = spicedbRecordingClient();
  await spicedbTenantClaims(client).claimed(partition.tenant);
  await spicedbAccessTuples(client).page(
    { query: "TenantProjects", tenant: partition.tenant },
    undefined,
  );
  await spicedbAccessErasure(client).tenantErased(partition.tenant);
  assert.ok(recorded.reads.length >= 4);
  for (const read of recorded.reads) {
    assert.deepEqual(read.consistency, fullyConsistent);
    assert.ok(read.optionalLimit >= 1);
    assert.ok(read.optionalLimit <= spicedbAccessPageRelationshipsMax);
  }
  await spicedbReadiness(client).ready();
  assert.deepEqual(recorded.diffs[0]?.consistency, fullyConsistent);
});

test("a full page's next token is its last cursor, sent back with the next ask; a short page has none", async () => {
  const relationship = v1.Relationship.create({
    resource: { objectType: "tenant", objectId: spicedbId("t", "3:abc") },
    relation: "members",
    subject: {
      object: { objectType: "user", objectId: spicedbId("p", principal) },
    },
  });
  const full = Array.from(
    { length: spicedbAccessPageRelationshipsMax },
    (_, at) => spicedbListed(relationship, `cursor-${String(at)}`),
  );
  const { client, recorded } = spicedbRecordingClient({
    read: (request) =>
      request.optionalCursor === undefined ? full : full.slice(1),
  });
  const tuples = spicedbAccessTuples(client);
  const query = { query: "Namespace", namespace: "Tenant" } as const;
  const first = await tuples.page(query, undefined);
  assert.equal(
    first.next,
    `cursor-${String(spicedbAccessPageRelationshipsMax - 1)}`,
  );
  const second = await tuples.page(query, first.next);
  assert.equal(second.next, undefined);
  assert.equal(recorded.reads[1]?.optionalCursor?.token, first.next);
});

for (const [why, id] of [
  ["padded", "bWFpbg=="],
  ["non-canonical", "bWFpbh"],
  ["not UTF-8", "_w"],
  ["outside the alphabet", "bWF+bg"],
] as const)
  test(`a listing answering an ID that is ${why} is a fault`, async () => {
    const { client } = spicedbRecordingClient({
      read: () => [
        spicedbListed(
          v1.Relationship.create({
            resource: { objectType: "site", objectId: id },
            relation: "admins",
            subject: {
              object: {
                objectType: "user",
                objectId: spicedbId("p", principal),
              },
            },
          }),
        ),
      ],
    });
    await assert.rejects(
      spicedbAccessTuples(client).page(
        { query: "Namespace", namespace: "Site" },
        undefined,
      ),
      ProjectAccessUnavailable,
    );
  });

test("a tenant's erasure erases its projects, its own object, and what its administrators hold on the site", async () => {
  const project = projectTenantGrant(partition);
  const { client, recorded } = spicedbRecordingClient({
    read: () =>
      recordedErasures() === 0
        ? [
            spicedbListed(
              v1.Relationship.create({
                resource: {
                  objectType: "project",
                  objectId: spicedbId("p", project.object),
                },
                relation: "tenant",
                subject: {
                  object: {
                    objectType: "tenant",
                    objectId: spicedbId(
                      "t",
                      projectAccessTenantObject(partition.tenant),
                    ),
                  },
                },
              }),
            ),
          ]
        : [],
  });
  const recordedErasures = (): number => recorded.deletes.length;
  await spicedbAccessErasure(client).tenantErased(partition.tenant);
  const tenantId = spicedbId("t", projectAccessTenantObject(partition.tenant));
  assert.deepEqual(
    recorded.deletes.map(({ relationshipFilter: filter }) => [
      filter?.resourceType,
      filter?.optionalResourceId,
      filter?.optionalRelation,
      filter?.optionalSubjectFilter?.subjectType,
      filter?.optionalSubjectFilter?.optionalSubjectId,
      filter?.optionalSubjectFilter?.optionalRelation?.relation,
    ]),
    [
      [
        "project",
        spicedbId("p", project.object),
        "",
        undefined,
        undefined,
        undefined,
      ],
      ["tenant", tenantId, "", undefined, undefined, undefined],
      [
        "site",
        spicedbId("s", projectAccessSiteObject),
        "",
        "tenant",
        tenantId,
        "admins",
      ],
    ],
  );
});

const permissionAdded = (
  definition: string,
  name: string,
): v1.ReflectionSchemaDiff =>
  v1.ReflectionSchemaDiff.create({
    diff: {
      oneofKind: "permissionAdded",
      permissionAdded: { name, comment: "", parentDefinitionName: definition },
    },
  });

test("readiness sends the adapter's own schema and holds where nothing differs", async () => {
  const { client, recorded } = spicedbRecordingClient();
  assert.equal(await spicedbReadiness(client).ready(), true);
  assert.equal(
    recorded.diffs[0]?.comparisonSchema,
    await readFile(spicedbSchemaPath, "utf8"),
  );
});

for (const [why, diff, ready] of [
  [
    "a permit it checks is missing",
    permissionAdded("project", "develop"),
    false,
  ],
  [
    "a permit it never checks is missing",
    permissionAdded("tenant", "invite"),
    true,
  ],
  [
    "a relation it writes is missing",
    v1.ReflectionSchemaDiff.create({
      diff: {
        oneofKind: "relationAdded",
        relationAdded: {
          name: "members",
          comment: "",
          parentDefinitionName: "tenant",
          subjectTypes: [],
        },
      },
    }),
    false,
  ],
  [
    "a definition it asks of is missing",
    v1.ReflectionSchemaDiff.create({
      diff: {
        oneofKind: "definitionAdded",
        definitionAdded: {
          name: "site",
          comment: "",
          relations: [],
          permissions: [],
        },
      },
    }),
    false,
  ],
  [
    "a permit it checks means something else",
    v1.ReflectionSchemaDiff.create({
      diff: {
        oneofKind: "permissionExprChanged",
        permissionExprChanged: {
          name: "read",
          comment: "",
          parentDefinitionName: "project",
        },
      },
    }),
    false,
  ],
  [
    "the running schema adds a permission",
    v1.ReflectionSchemaDiff.create({
      diff: {
        oneofKind: "permissionRemoved",
        permissionRemoved: {
          name: "newer",
          comment: "",
          parentDefinitionName: "project",
        },
      },
    }),
    true,
  ],
  [
    "a comment differs",
    v1.ReflectionSchemaDiff.create({
      diff: {
        oneofKind: "definitionDocCommentChanged",
        definitionDocCommentChanged: {
          name: "project",
          comment: "// newer",
          relations: [],
          permissions: [],
        },
      },
    }),
    true,
  ],
  ["a difference it cannot read", v1.ReflectionSchemaDiff.create({}), false],
] as const)
  test(`readiness ${ready ? "holds" : "does not hold"} where ${why}`, async () => {
    const { client } = spicedbRecordingClient({ diffs: [diff] });
    assert.equal(await spicedbReadiness(client).ready(), ready);
  });

test("readiness does not hold where the schema difference is a fault", async () => {
  const { client } = spicedbRecordingClient({
    failure: Object.assign(new Error("14 UNAVAILABLE"), { code: 14 }),
  });
  assert.equal(await spicedbReadiness(client).ready(), false);
});
