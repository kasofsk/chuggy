import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";
import { MessageType, ScalarType } from "@protobuf-ts/runtime";

import {
  spicedbDifference,
  spicedbSchemaPath,
} from "../../src/adapters/spicedb/projectAccess.ts";
import {
  spicedbSchemaExit,
  spicedbSchemaWritten,
} from "../../src/adapters/spicedb/schemaWrite.ts";
import { spicedbRecordingClient } from "./spicedbFixtures.ts";

const relation = (name: string, definition: string): v1.ReflectionRelation =>
  v1.ReflectionRelation.create({ name, parentDefinitionName: definition });

const permission = (
  name: string,
  definition: string,
): v1.ReflectionPermission =>
  v1.ReflectionPermission.create({ name, parentDefinitionName: definition });

const parameter = v1.ReflectionCaveatParameter.create({
  name: "at",
  type: "timestamp",
  parentCaveatName: "later",
});

const caveat = v1.ReflectionCaveat.create({ name: "later" });

const definition = (name: string): v1.ReflectionDefinition =>
  v1.ReflectionDefinition.create({ name });

const diff = (
  difference: v1.ReflectionSchemaDiff["diff"],
): v1.ReflectionSchemaDiff =>
  v1.ReflectionSchemaDiff.create({ diff: difference });

/** Every kind written without the flag. */
const admitted: readonly v1.ReflectionSchemaDiff[] = [
  diff({ oneofKind: "definitionAdded", definitionAdded: definition("audit") }),
  diff({
    oneofKind: "relationAdded",
    relationAdded: relation("auditors", "project"),
  }),
  diff({
    oneofKind: "permissionAdded",
    permissionAdded: permission("audit", "project"),
  }),
  diff({ oneofKind: "caveatAdded", caveatAdded: caveat }),
  diff({
    oneofKind: "definitionDocCommentChanged",
    definitionDocCommentChanged: definition("project"),
  }),
  diff({
    oneofKind: "relationDocCommentChanged",
    relationDocCommentChanged: relation("viewers", "project"),
  }),
  diff({
    oneofKind: "permissionDocCommentChanged",
    permissionDocCommentChanged: permission("read", "project"),
  }),
  diff({
    oneofKind: "caveatDocCommentChanged",
    caveatDocCommentChanged: caveat,
  }),
];

/** Every kind refused without the flag. */
const refused: readonly v1.ReflectionSchemaDiff[] = [
  diff({
    oneofKind: "definitionRemoved",
    definitionRemoved: definition("audit"),
  }),
  diff({
    oneofKind: "relationRemoved",
    relationRemoved: relation("extra", "project"),
  }),
  diff({
    oneofKind: "relationSubjectTypeAdded",
    relationSubjectTypeAdded: {
      relation: relation("viewers", "project"),
      changedSubjectType: v1.ReflectionTypeReference.create({
        subjectDefinitionName: "tenant",
      }),
    },
  }),
  diff({
    oneofKind: "relationSubjectTypeRemoved",
    relationSubjectTypeRemoved: {
      relation: relation("viewers", "project"),
      changedSubjectType: v1.ReflectionTypeReference.create({
        subjectDefinitionName: "user",
      }),
    },
  }),
  diff({
    oneofKind: "permissionRemoved",
    permissionRemoved: permission("audit", "project"),
  }),
  diff({
    oneofKind: "permissionExprChanged",
    permissionExprChanged: permission("read", "project"),
  }),
  diff({ oneofKind: "caveatRemoved", caveatRemoved: caveat }),
  diff({ oneofKind: "caveatExprChanged", caveatExprChanged: caveat }),
  diff({ oneofKind: "caveatParameterAdded", caveatParameterAdded: parameter }),
  diff({
    oneofKind: "caveatParameterRemoved",
    caveatParameterRemoved: parameter,
  }),
  diff({
    oneofKind: "caveatParameterTypeChanged",
    caveatParameterTypeChanged: { parameter, previousType: "int" },
  }),
  v1.ReflectionSchemaDiff.create({}),
];

const unavailable = (): Error =>
  Object.assign(new Error("14 UNAVAILABLE: service read-only"), { code: 14 });

const anyType = new MessageType<{ typeUrl: string; value: Uint8Array }>(
  "google.protobuf.Any",
  [
    { no: 1, name: "type_url", kind: "scalar", T: ScalarType.STRING },
    { no: 2, name: "value", kind: "scalar", T: ScalarType.BYTES },
  ],
);
const statusType = new MessageType<{
  code: number;
  message: string;
  details: { typeUrl: string; value: Uint8Array }[];
}>("google.rpc.Status", [
  { no: 1, name: "code", kind: "scalar", T: ScalarType.INT32 },
  { no: 2, name: "message", kind: "scalar", T: ScalarType.STRING },
  { no: 3, name: "details", kind: "message", repeat: 2, T: () => anyType },
]);
const errorInfoType = new MessageType<{
  reason: string;
  domain: string;
  metadata: Record<string, string>;
}>("google.rpc.ErrorInfo", [
  { no: 1, name: "reason", kind: "scalar", T: ScalarType.STRING },
  { no: 2, name: "domain", kind: "scalar", T: ScalarType.STRING },
  {
    no: 3,
    name: "metadata",
    kind: "map",
    K: ScalarType.STRING,
    V: { kind: "scalar", T: ScalarType.STRING },
  },
]);

/** The refusal SpiceDB answers a write removing a relation that holds a relationship, its details as it sends them. */
function removalRefusal(): Error {
  const message =
    "cannot delete relation `extra` in object definition `project`, as at least one relationship exists under it: project:p#extra@user:u";
  const details = Buffer.from(
    statusType.toBinary({
      code: 3,
      message,
      details: [
        {
          typeUrl: "type.googleapis.com/google.rpc.ErrorInfo",
          value: errorInfoType.toBinary({
            reason: "ERROR_REASON_SCHEMA_TYPE_ERROR",
            domain: "authzed.com",
            metadata: {
              operation: "delete_relation",
              resource_type: "project",
              relation: "extra",
              relationship: "project:p#extra@user:u",
            },
          }),
        },
      ],
    }),
  );
  /** The part of grpc-js's `Metadata` a failure is read through. */
  const metadata = {
    get: (key: string): Buffer[] =>
      key === "grpc-status-details-bin" ? [details] : [],
  };
  return Object.assign(new Error(`3 INVALID_ARGUMENT: ${message}`), {
    code: 3,
    details: message,
    metadata,
  });
}

test("no difference writes nothing and exits 0 unchanged", async () => {
  const { client, recorded } = spicedbRecordingClient();
  const exit = spicedbSchemaExit(
    await spicedbSchemaWritten(client, { force: false }),
  );
  assert.equal(exit.code, 0);
  assert.deepEqual(exit.lines, ["unchanged: the schema already matches"]);
  assert.equal(recorded.schemaWrites.length, 0);
  assert.equal(recorded.diffs.length, 1);
  assert.equal(
    recorded.diffs[0]?.comparisonSchema,
    await readFile(spicedbSchemaPath, "utf8"),
  );
  assert.deepEqual(recorded.diffs[0]?.consistency?.requirement, {
    oneofKind: "fullyConsistent",
    fullyConsistent: true,
  });
});

for (const difference of admitted) {
  const kind = difference.diff.oneofKind ?? "unset";
  test(`${kind} is written without the flag, and readiness is asked after`, async () => {
    const { client, recorded } = spicedbRecordingClient({
      diffsInTurn: [[difference], []],
    });
    const exit = spicedbSchemaExit(
      await spicedbSchemaWritten(client, { force: false }),
    );
    assert.equal(exit.code, 0, exit.lines.join("\n"));
    assert.equal(recorded.schemaWrites.length, 1);
    assert.equal(
      recorded.schemaWrites[0]?.schema,
      await readFile(spicedbSchemaPath, "utf8"),
    );
    assert.equal(recorded.diffs.length, 2);
    assert.match(exit.lines[0] ?? "", new RegExp(`^attempted ${kind} `, "u"));
    assert.equal(exit.lines.at(-1), "written: the schema is ready");
  });
}

for (const difference of refused) {
  const kind = difference.diff.oneofKind ?? "unset";
  test(`${kind} refuses the whole run without the flag, and is written with it`, async () => {
    const plain = spicedbRecordingClient({
      diffs: [admitted[0] ?? diff({ oneofKind: undefined }), difference],
    });
    const exit = spicedbSchemaExit(
      await spicedbSchemaWritten(plain.client, { force: false }),
    );
    assert.equal(exit.code, 1);
    assert.equal(plain.recorded.schemaWrites.length, 0);
    assert.equal(exit.lines.length, 2);
    assert.match(exit.lines[0] ?? "", new RegExp(`^refused ${kind}\\b`, "u"));
    assert.match(exit.lines[1] ?? "", /^refused: /u);

    const forced = spicedbRecordingClient({ diffsInTurn: [[difference], []] });
    const forcedExit = spicedbSchemaExit(
      await spicedbSchemaWritten(forced.client, { force: true }),
    );
    assert.equal(forcedExit.code, 0, forcedExit.lines.join("\n"));
    assert.equal(forced.recorded.schemaWrites.length, 1);
  });
}

test("each line names a difference's kind, definition and member", () => {
  const removed = refused[1];
  assert.ok(removed !== undefined);
  assert.deepEqual(spicedbDifference(removed), {
    kind: "relationRemoved",
    direction: "Removed",
    holder: "Definition",
    definition: "project",
    member: { of: "relations", name: "extra" },
  });
  assert.deepEqual(
    spicedbSchemaExit({
      written: "Refused",
      refused: [spicedbDifference(removed)],
    }).lines[0],
    "refused relationRemoved project#extra",
  );
});

test("a write accepted whose next difference lacks an asked member is unready, and exits 1", async () => {
  const lacking = diff({
    oneofKind: "permissionAdded",
    permissionAdded: permission("develop", "project"),
  });
  const { client, recorded } = spicedbRecordingClient({
    diffsInTurn: [[lacking], [lacking]],
  });
  const exit = spicedbSchemaExit(
    await spicedbSchemaWritten(client, { force: false }),
  );
  assert.equal(exit.code, 1);
  assert.equal(recorded.schemaWrites.length, 1);
  assert.equal(
    exit.lines.at(-1),
    "unready: the schema was written, and readiness does not hold",
  );
});

test("a refused write exits 1 naming its call, code and schema names, and no line quotes its message or relationship", async () => {
  const { client } = spicedbRecordingClient({
    diffs: [refused[1] ?? v1.ReflectionSchemaDiff.create({})],
    failures: { writeSchema: removalRefusal() },
  });
  const exit = spicedbSchemaExit(
    await spicedbSchemaWritten(client, { force: true }),
  );
  assert.equal(exit.code, 1);
  assert.match(
    exit.lines.at(-1) ?? "",
    /^refused: .*WriteSchema failed with gRPC status 3, resource_type project, relation extra$/u,
  );
  for (const line of exit.lines) {
    assert.doesNotMatch(line, /\bp\b|\bu\b|relationship|cannot delete/u);
  }
});

test("a DiffSchema failure exits 2 and writes nothing", async () => {
  const { client, recorded } = spicedbRecordingClient({
    failures: {
      diffSchema: Object.assign(new Error("5 NOT_FOUND: no schema"), {
        code: 5,
      }),
    },
  });
  const exit = spicedbSchemaExit(
    await spicedbSchemaWritten(client, { force: true }),
  );
  assert.equal(exit.code, 2);
  assert.deepEqual(exit.lines, [
    "could not run: DiffSchema failed with gRPC status 5",
  ]);
  assert.equal(recorded.schemaWrites.length, 0);
});

test("an UNAVAILABLE WriteSchema exits 1, since a read-only endpoint answers as a dead one does", async () => {
  const { client, recorded } = spicedbRecordingClient({
    diffs: [admitted[0] ?? v1.ReflectionSchemaDiff.create({})],
    failures: { writeSchema: unavailable() },
  });
  const exit = spicedbSchemaExit(
    await spicedbSchemaWritten(client, { force: false }),
  );
  assert.equal(exit.code, 1);
  assert.equal(recorded.schemaWrites.length, 1);
  assert.match(
    exit.lines.at(-1) ?? "",
    /WriteSchema failed with gRPC status 14$/u,
  );
});
