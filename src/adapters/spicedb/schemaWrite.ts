/**
 * Writing `./schema.zed` into SpiceDB, and what an operator reads of it.
 *
 * IT ASKS `DiffSchema` FIRST, fully consistent, and writes nothing where
 * nothing differs, so an unchanged release makes no schema revision.
 *
 * IT WRITES WITHOUT BEING FORCED ONLY WHAT ADDS OR REWORDS: a definition,
 * relation, permission or caveat the running schema lacks, or a comment. The
 * release before's pods still run while this does, and their readiness fails
 * on an asked member removed or changed, so any other difference, an unread
 * one included, refuses the whole write. Forcing admits every difference.
 *
 * A REFUSAL SPICEDB ANSWERS IS REPORTED BY ITS CALL, ITS STATUS CODE AND THE
 * SCHEMA NAMES ITS `ErrorInfo` CARRIES, never its message or the relationship
 * it quotes, which are data. A failed `WriteSchema` is never a could-not-run:
 * the read-only endpoint refuses as a dead one does, and a write that timed
 * out may have been committed.
 */

import { readFile } from "node:fs/promises";

import { v1 } from "@authzed/authzed-node";
import { MessageType, ScalarType } from "@protobuf-ts/runtime";

import { spicedbFullyConsistent, type SpicedbClient } from "./client.ts";
import {
  spicedbDifference,
  spicedbReadiness,
  spicedbSchemaPath,
  type SpicedbDifference,
} from "./projectAccess.ts";

/** One call SpiceDB failed, by what this tree may print of it. */
export interface SpicedbSchemaFailure {
  readonly call: "DiffSchema" | "WriteSchema";
  readonly code: number | undefined;
  readonly resourceType: string | undefined;
  readonly relation: string | undefined;
}

/** How one run ended, and every difference it read. */
export type SpicedbSchemaWrite =
  | { readonly written: "CouldNotRun"; readonly why: string }
  | { readonly written: "CouldNotAsk"; readonly failure: SpicedbSchemaFailure }
  | { readonly written: "Unchanged" }
  | {
      readonly written: "Refused";
      readonly refused: readonly SpicedbDifference[];
    }
  | {
      readonly written: "Failed";
      readonly attempted: readonly SpicedbDifference[];
      readonly failure: SpicedbSchemaFailure;
    }
  | {
      readonly written: "Unready";
      readonly attempted: readonly SpicedbDifference[];
    }
  | {
      readonly written: "Written";
      readonly attempted: readonly SpicedbDifference[];
    };

/** What a run exits with, and the lines it prints, the outcome last. */
export interface SpicedbSchemaExit {
  readonly code: 0 | 1 | 2;
  readonly lines: readonly string[];
}

const spicedbSchemaAny = new MessageType<{
  typeUrl: string;
  value: Uint8Array;
}>("google.protobuf.Any", [
  { no: 1, name: "type_url", kind: "scalar", T: ScalarType.STRING },
  { no: 2, name: "value", kind: "scalar", T: ScalarType.BYTES },
]);

const spicedbSchemaStatus = new MessageType<{
  details: { typeUrl: string; value: Uint8Array }[];
}>("google.rpc.Status", [
  {
    no: 3,
    name: "details",
    kind: "message",
    repeat: 2,
    T: () => spicedbSchemaAny,
  },
]);

const spicedbSchemaErrorInfo = new MessageType<{
  metadata: Record<string, string>;
}>("google.rpc.ErrorInfo", [
  {
    no: 3,
    name: "metadata",
    kind: "map",
    K: ScalarType.STRING,
    V: { kind: "scalar", T: ScalarType.STRING },
  },
]);

const spicedbSchemaErrorInfoType = "type.googleapis.com/google.rpc.ErrorInfo";

/** What SpiceDB names a definition or relation; a value of any other shape is not printed. */
const spicedbSchemaNamePattern =
  /^([a-z][a-z0-9_]{1,62}[a-z0-9]\/)*[a-z][a-z0-9_]{1,62}[a-z0-9]$/u;

/** The `ErrorInfo` metadata a failure carries, or none where it carries none this can read. */
function spicedbSchemaFailureInfo(
  failure: object,
): Readonly<Record<string, string>> {
  if (!("metadata" in failure) || !(failure.metadata instanceof Object))
    return {};
  const { metadata } = failure;
  if (!("get" in metadata) || typeof metadata.get !== "function") return {};
  const read = metadata.get as (this: object, key: string) => unknown;
  const values = read.call(metadata, "grpc-status-details-bin");
  const details = Array.isArray(values) ? (values[0] as unknown) : undefined;
  if (!(details instanceof Uint8Array)) return {};
  try {
    const info = spicedbSchemaStatus
      .fromBinary(details)
      .details.find((detail) => detail.typeUrl === spicedbSchemaErrorInfoType);
    return info === undefined
      ? {}
      : spicedbSchemaErrorInfo.fromBinary(info.value).metadata;
  } catch {
    return {};
  }
}

/** One schema name of a failure's `ErrorInfo`, where it has the shape of one. */
function spicedbSchemaFailureName(
  info: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  const value = Object.hasOwn(info, key) ? info[key] : undefined;
  return value !== undefined && spicedbSchemaNamePattern.test(value)
    ? value
    : undefined;
}

function spicedbSchemaFailure(
  call: SpicedbSchemaFailure["call"],
  failure: unknown,
): SpicedbSchemaFailure {
  if (typeof failure !== "object" || failure === null)
    return {
      call,
      code: undefined,
      resourceType: undefined,
      relation: undefined,
    };
  const info = spicedbSchemaFailureInfo(failure);
  return {
    call,
    code:
      "code" in failure && typeof failure.code === "number"
        ? failure.code
        : undefined,
    resourceType: spicedbSchemaFailureName(info, "resource_type"),
    relation: spicedbSchemaFailureName(info, "relation"),
  };
}

/** Whether a difference is written without the run being forced. */
export function spicedbSchemaAdmits(difference: SpicedbDifference): boolean {
  switch (difference.direction) {
    case "Added":
    case "Comment":
      return true;
    case "Removed":
    case "Changed":
    case "Unread":
      return false;
  }
}

/** Writes `./schema.zed` where it differs and every difference is admitted, then asks readiness of what it wrote. */
export async function spicedbSchemaWritten(
  client: SpicedbClient,
  settings: { readonly force: boolean },
): Promise<SpicedbSchemaWrite> {
  let schema: string;
  try {
    schema = await readFile(spicedbSchemaPath, "utf8");
  } catch {
    return { written: "CouldNotRun", why: "schema.zed could not be read" };
  }
  let answered: v1.DiffSchemaResponse;
  try {
    answered = await client.diffSchema(
      v1.DiffSchemaRequest.create({
        comparisonSchema: schema,
        consistency: spicedbFullyConsistent,
      }),
    );
  } catch (failure) {
    return {
      written: "CouldNotAsk",
      failure: spicedbSchemaFailure("DiffSchema", failure),
    };
  }
  const attempted = answered.diffs.map(spicedbDifference);
  if (attempted.length === 0) return { written: "Unchanged" };
  const refused = settings.force
    ? []
    : attempted.filter((difference) => !spicedbSchemaAdmits(difference));
  if (refused.length > 0) return { written: "Refused", refused };
  try {
    await client.writeSchema(v1.WriteSchemaRequest.create({ schema }));
  } catch (failure) {
    return {
      written: "Failed",
      attempted,
      failure: spicedbSchemaFailure("WriteSchema", failure),
    };
  }
  return (await spicedbReadiness(client).ready())
    ? { written: "Written", attempted }
    : { written: "Unready", attempted };
}

/** One difference as a line: its kind, then its definition and member where it names them. */
function spicedbSchemaExitDifference(
  verb: string,
  difference: SpicedbDifference,
): string {
  const { member } = difference;
  const named =
    difference.definition === ""
      ? ""
      : ` ${difference.definition}${member === undefined ? "" : `#${member.name}`}`;
  return `${verb} ${difference.kind}${named}`;
}

function spicedbSchemaExitFailure(failure: SpicedbSchemaFailure): string {
  const code =
    failure.code === undefined
      ? "no gRPC status"
      : `gRPC status ${String(failure.code)}`;
  const resourceType =
    failure.resourceType === undefined
      ? ""
      : `, resource_type ${failure.resourceType}`;
  const relation =
    failure.relation === undefined ? "" : `, relation ${failure.relation}`;
  return `${failure.call} failed with ${code}${resourceType}${relation}`;
}

/** What a run exits with and prints. */
export function spicedbSchemaExit(
  result: SpicedbSchemaWrite,
): SpicedbSchemaExit {
  const attempted = (differences: readonly SpicedbDifference[]): string[] =>
    differences.map((difference) =>
      spicedbSchemaExitDifference("attempted", difference),
    );
  switch (result.written) {
    case "CouldNotRun":
      return { code: 2, lines: [`could not run: ${result.why}`] };
    case "CouldNotAsk":
      return {
        code: 2,
        lines: [`could not run: ${spicedbSchemaExitFailure(result.failure)}`],
      };
    case "Unchanged":
      return { code: 0, lines: ["unchanged: the schema already matches"] };
    case "Refused":
      return {
        code: 1,
        lines: [
          ...result.refused.map((difference) =>
            spicedbSchemaExitDifference("refused", difference),
          ),
          "refused: a difference removes or changes the running schema, so nothing was written; CHUG_PROVISION_SCHEMA_FORCE=1 writes it",
        ],
      };
    case "Failed":
      return {
        code: 1,
        lines: [
          ...attempted(result.attempted),
          `refused: SpiceDB took no write it confirmed, ${spicedbSchemaExitFailure(result.failure)}`,
        ],
      };
    case "Unready":
      return {
        code: 1,
        lines: [
          ...attempted(result.attempted),
          "unready: the schema was written, and readiness does not hold",
        ],
      };
    case "Written":
      return {
        code: 0,
        lines: [...attempted(result.attempted), "written: the schema is ready"],
      };
  }
}
