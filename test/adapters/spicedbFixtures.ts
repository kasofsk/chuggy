import { v1 } from "@authzed/authzed-node";

import type { SpicedbClient } from "../../src/adapters/spicedb/client.ts";
import { spicedbIdInputBytesMax } from "../../src/adapters/spicedb/client.ts";
import {
  projectAccessObject,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import {
  oidcPrincipal,
  principalCharsMax,
  type Principal,
} from "../../src/interpreter/principal.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import { nativeHttpPathSegmentCharsMax } from "../../src/contract/http.ts";

export interface SpicedbRecorded {
  readonly checks: v1.CheckPermissionRequest[];
  readonly writes: v1.WriteRelationshipsRequest[];
  readonly deletes: v1.DeleteRelationshipsRequest[];
  readonly reads: v1.ReadRelationshipsRequest[];
  readonly diffs: v1.DiffSchemaRequest[];
  readonly reflections: v1.ReflectSchemaRequest[];
}

export interface SpicedbAnswers {
  readonly permissionship?: v1.CheckPermissionResponse_Permissionship;
  readonly read?: (
    request: v1.ReadRelationshipsRequest,
  ) => readonly v1.ReadRelationshipsResponse[];
  readonly diffs?: readonly v1.ReflectionSchemaDiff[];
  readonly reflection?: v1.ReflectSchemaResponse;
  readonly failure?: Error;
}

export function spicedbRecordingClient(answers: SpicedbAnswers = {}): {
  readonly client: SpicedbClient;
  readonly recorded: SpicedbRecorded;
} {
  const recorded: SpicedbRecorded = {
    checks: [],
    writes: [],
    deletes: [],
    reads: [],
    diffs: [],
    reflections: [],
  };
  const answered = <Answer>(answer: Answer): Promise<Answer> =>
    answers.failure === undefined
      ? Promise.resolve(answer)
      : Promise.reject(answers.failure);
  return {
    recorded,
    client: {
      checkPermission: (request) => {
        recorded.checks.push(request);
        return answered(
          v1.CheckPermissionResponse.create({
            permissionship:
              answers.permissionship ??
              v1.CheckPermissionResponse_Permissionship.NO_PERMISSION,
          }),
        );
      },
      writeRelationships: (request) => {
        recorded.writes.push(request);
        return answered(v1.WriteRelationshipsResponse.create());
      },
      deleteRelationships: (request) => {
        recorded.deletes.push(request);
        return answered(v1.DeleteRelationshipsResponse.create());
      },
      readRelationships: (request) => {
        recorded.reads.push(request);
        return answered(answers.read?.(request) ?? []);
      },
      diffSchema: (request) => {
        recorded.diffs.push(request);
        return answered(
          v1.DiffSchemaResponse.create({ diffs: [...(answers.diffs ?? [])] }),
        );
      },
      reflectSchema: (request) => {
        recorded.reflections.push(request);
        return answered(
          answers.reflection ?? v1.ReflectSchemaResponse.create(),
        );
      },
      close: () => undefined,
    },
  };
}

export function spicedbListed(
  relationship: v1.Relationship,
  cursor = "cursor",
): v1.ReadRelationshipsResponse {
  return v1.ReadRelationshipsResponse.create({
    relationship,
    afterResultCursor: { token: cursor },
  });
}

const spicedbFixtureBytes = (text: string): number =>
  Buffer.byteLength(text, "utf8");

function spicedbFixtureWidest(
  fillers: readonly string[],
  seed: string,
  made: (grown: string) => string,
  fits: (grown: string) => boolean,
): string {
  let grown = seed;
  for (const filler of fillers)
    for (;;) {
      const next = grown + filler;
      if (
        !fits(next) ||
        spicedbFixtureBytes(made(next)) > spicedbIdInputBytesMax
      )
        break;
      grown = next;
    }
  return grown;
}

const spicedbFixtureCodePoints = (text: string): number => [...text].length;

export function spicedbWidestPrincipal(): Principal {
  const issuer = "https://issuer.test/a:b";
  const subject = spicedbFixtureWidest(
    ["😀", "x"],
    "ü/|",
    (grown) => oidcPrincipal(issuer, grown),
    (grown) =>
      spicedbFixtureCodePoints(`${String(issuer.length)}:${issuer}${grown}`) <=
      principalCharsMax,
  );
  return oidcPrincipal(issuer, subject);
}

const spicedbFixtureSegmentFillers = ["€", "x"];

const spicedbFixtureSegmentFits = (grown: string): boolean =>
  grown.length <= nativeHttpPathSegmentCharsMax;

export function spicedbWidestTenant(): string {
  return spicedbFixtureWidest(
    spicedbFixtureSegmentFillers,
    "ä/:3",
    projectAccessTenantObject,
    spicedbFixtureSegmentFits,
  );
}

export function spicedbWidestPartition(): Partition {
  const tenant = asTenantId("ä/:3");
  const project = spicedbFixtureWidest(
    spicedbFixtureSegmentFillers,
    "ö/:1",
    (grown) => projectAccessObject({ tenant, project: asProjectId(grown) }),
    spicedbFixtureSegmentFits,
  );
  return { tenant, project: asProjectId(project) };
}

export function spicedbTextOfBytes(bytes: number): string {
  return "€".repeat(Math.floor(bytes / 3)) + "x".repeat(bytes % 3);
}
