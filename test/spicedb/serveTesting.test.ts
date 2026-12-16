/**
 * The SpiceDB `check-spicedb` starts takes this tree's schema, writes on its
 * writing endpoint, answers on both, and refuses a write on the read-only one.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import {
  spicedbHarnessEndpointVar,
  spicedbHarnessReadonlyEndpointVar,
  spicedbHarnessSchema,
  spicedbHarnessToken,
  spicedbHarnessVendorClient,
} from "./harness.ts";

/** `serve-testing` keeps a datastore per token, so this suite's is its own. */
const serveTestingToken = spicedbHarnessToken();

function serveTestingClient(variable: string): v1.ZedClientInterface {
  return spicedbHarnessVendorClient(serveTestingToken, variable);
}

function serveTestingAdmin(siteId: string, userId: string): v1.Relationship {
  return v1.Relationship.create({
    resource: v1.ObjectReference.create({
      objectType: "site",
      objectId: siteId,
    }),
    relation: "admins",
    subject: v1.SubjectReference.create({
      object: v1.ObjectReference.create({
        objectType: "user",
        objectId: userId,
      }),
    }),
  });
}

function serveTestingTouch(
  relationship: v1.Relationship,
): v1.WriteRelationshipsRequest {
  return v1.WriteRelationshipsRequest.create({
    updates: [
      v1.RelationshipUpdate.create({
        operation: v1.RelationshipUpdate_Operation.TOUCH,
        relationship,
      }),
    ],
  });
}

const serveTestingFullyConsistent = v1.Consistency.create({
  requirement: { oneofKind: "fullyConsistent", fullyConsistent: true },
});

test("a relationship written with the schema is checked on the writing endpoint and read on the read-only one", async () => {
  const writing = serveTestingClient(spicedbHarnessEndpointVar);
  const readOnly = serveTestingClient(spicedbHarnessReadonlyEndpointVar);
  try {
    const schema = await spicedbHarnessSchema();
    await writing.promises.writeSchema(
      v1.WriteSchemaRequest.create({ schema }),
    );
    const siteId = randomUUID();
    const userId = randomUUID();
    await writing.promises.writeRelationships(
      serveTestingTouch(serveTestingAdmin(siteId, userId)),
    );

    const checked = await writing.promises.checkPermission(
      v1.CheckPermissionRequest.create({
        resource: v1.ObjectReference.create({
          objectType: "site",
          objectId: siteId,
        }),
        permission: "administer",
        subject: v1.SubjectReference.create({
          object: v1.ObjectReference.create({
            objectType: "user",
            objectId: userId,
          }),
        }),
        consistency: serveTestingFullyConsistent,
      }),
    );
    assert.equal(
      checked.permissionship,
      v1.CheckPermissionResponse_Permissionship.HAS_PERMISSION,
    );

    const read = await readOnly.promises.readRelationships(
      v1.ReadRelationshipsRequest.create({
        relationshipFilter: v1.RelationshipFilter.create({
          resourceType: "site",
          optionalResourceId: siteId,
        }),
        consistency: serveTestingFullyConsistent,
      }),
    );
    assert.deepEqual(
      read.map(({ relationship }) => [
        relationship?.resource?.objectId,
        relationship?.relation,
        relationship?.subject?.object?.objectId,
      ]),
      [[siteId, "admins", userId]],
    );
  } finally {
    writing.close();
    readOnly.close();
  }
});

test("a write on the read-only endpoint is refused", async () => {
  const readOnly = serveTestingClient(spicedbHarnessReadonlyEndpointVar);
  try {
    await assert.rejects(
      readOnly.promises.writeRelationships(
        serveTestingTouch(serveTestingAdmin(randomUUID(), randomUUID())),
      ),
      { details: "service read-only" },
    );
  } finally {
    readOnly.close();
  }
});
