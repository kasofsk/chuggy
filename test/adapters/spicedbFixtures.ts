/**
 * A SpiceDB client that records every request and answers what a case hands
 * it, and the widest IDs each kind fits in.
 */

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

/** What one recording client was asked, by call, in order. */
export interface SpicedbRecorded {
  readonly checks: v1.CheckPermissionRequest[];
  readonly writes: v1.WriteRelationshipsRequest[];
  readonly deletes: v1.DeleteRelationshipsRequest[];
  readonly reads: v1.ReadRelationshipsRequest[];
  readonly diffs: v1.DiffSchemaRequest[];
  readonly reflections: v1.ReflectSchemaRequest[];
  readonly schemaWrites: v1.WriteSchemaRequest[];
  readonly schemaReads: v1.ReadSchemaRequest[];
}

/** Every call a recording client answers, each of which a case may fail alone. */
export type SpicedbCall = Exclude<keyof SpicedbClient, "close">;

/** How a recording client answers each call; one a case leaves out answers empty. */
export interface SpicedbAnswers {
  readonly permissionship?: v1.CheckPermissionResponse_Permissionship;
  readonly read?: (
    request: v1.ReadRelationshipsRequest,
  ) => readonly v1.ReadRelationshipsResponse[];
  readonly diffs?: readonly v1.ReflectionSchemaDiff[];
  /** The differences each `DiffSchema` answers in turn, `diffs` answering every one past them. */
  readonly diffsInTurn?: readonly (readonly v1.ReflectionSchemaDiff[])[];
  readonly reflection?: v1.ReflectSchemaResponse;
  readonly failure?: Error;
  /** A failure of one call alone, `failure` failing every call it leaves out. */
  readonly failures?: Partial<Record<SpicedbCall, Error>>;
}

/** How a recording client settles one call: its failure where a case names one, else its answer. */
type SpicedbAnswered = <Answer>(
  call: SpicedbCall,
  answer: Answer,
) => Promise<Answer>;

/** The schema calls of a recording client. */
function spicedbRecordingSchema(
  answers: SpicedbAnswers,
  recorded: SpicedbRecorded,
  answered: SpicedbAnswered,
): Pick<
  SpicedbClient,
  "diffSchema" | "reflectSchema" | "writeSchema" | "readSchema"
> {
  return {
    diffSchema: (request) => {
      const turn = answers.diffsInTurn?.[recorded.diffs.length];
      recorded.diffs.push(request);
      return answered(
        "diffSchema",
        v1.DiffSchemaResponse.create({
          diffs: [...(turn ?? answers.diffs ?? [])],
        }),
      );
    },
    reflectSchema: (request) => {
      recorded.reflections.push(request);
      return answered(
        "reflectSchema",
        answers.reflection ?? v1.ReflectSchemaResponse.create(),
      );
    },
    writeSchema: (request) => {
      recorded.schemaWrites.push(request);
      return answered("writeSchema", v1.WriteSchemaResponse.create());
    },
    readSchema: (request) => {
      recorded.schemaReads.push(request);
      return answered("readSchema", v1.ReadSchemaResponse.create());
    },
  };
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
    schemaWrites: [],
    schemaReads: [],
  };
  const answered: SpicedbAnswered = (call, answer) => {
    const failure = answers.failures?.[call] ?? answers.failure;
    return failure === undefined
      ? Promise.resolve(answer)
      : Promise.reject(failure);
  };
  return {
    recorded,
    client: {
      checkPermission: (request) => {
        recorded.checks.push(request);
        return answered(
          "checkPermission",
          v1.CheckPermissionResponse.create({
            permissionship:
              answers.permissionship ??
              v1.CheckPermissionResponse_Permissionship.NO_PERMISSION,
          }),
        );
      },
      writeRelationships: (request) => {
        recorded.writes.push(request);
        return answered(
          "writeRelationships",
          v1.WriteRelationshipsResponse.create(),
        );
      },
      deleteRelationships: (request) => {
        recorded.deletes.push(request);
        return answered(
          "deleteRelationships",
          v1.DeleteRelationshipsResponse.create(),
        );
      },
      readRelationships: (request) => {
        recorded.reads.push(request);
        return answered("readRelationships", answers.read?.(request) ?? []);
      },
      ...spicedbRecordingSchema(answers, recorded, answered),
      close: () => undefined,
    },
  };
}

/** One listed relationship, as SpiceDB answers it. */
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

/**
 * `seed` grown by each filler in turn while `made` of it
 * still fits an ID and `fits` admits it, so the result is as wide as both let it be.
 */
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

/** The widest principal an ID fits, its issuer carrying separators and its subject non-ASCII. */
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

/** A segment is bounded in UTF-16 units, so the three-byte character is the widest per unit. */
const spicedbFixtureSegmentFillers = ["€", "x"];

const spicedbFixtureSegmentFits = (grown: string): boolean =>
  grown.length <= nativeHttpPathSegmentCharsMax;

/** The widest tenant whose object an ID fits. */
export function spicedbWidestTenant(): string {
  return spicedbFixtureWidest(
    spicedbFixtureSegmentFillers,
    "ä/:3",
    projectAccessTenantObject,
    spicedbFixtureSegmentFits,
  );
}

/** A partition whose object an ID just fits, its tenant and project each carrying separators and non-ASCII. */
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

/** Text of exactly `bytes` UTF-8 bytes, non-ASCII where it can be. */
export function spicedbTextOfBytes(bytes: number): string {
  return "€".repeat(Math.floor(bytes / 3)) + "x".repeat(bytes % 3);
}
