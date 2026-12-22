import { readFileSync } from "node:fs";

import { spicedbAccessErasure } from "../adapters/spicedb/accessErasure.ts";
import { spicedbAccessTuples } from "../adapters/spicedb/accessTuples.ts";
import {
  spicedbClient,
  type SpicedbClient,
} from "../adapters/spicedb/client.ts";
import {
  spicedbProjectAccess,
  spicedbReadiness,
  spicedbTenantClaims,
} from "../adapters/spicedb/projectAccess.ts";
import { spicedbProjectGrants } from "../adapters/spicedb/projectGrants.ts";
import type { AccessTupleReader } from "../interpreter/accessPlane.ts";
import {
  projectAccessTimeoutMsDefault,
  type ProjectAccess,
} from "../interpreter/projectAccess.ts";
import type { TenantClaims } from "../interpreter/projectCreation.ts";
import type { ProjectGrantWriter } from "../interpreter/projectGrant.ts";
import type { AccessErasure } from "../interpreter/unrunDeletion.ts";

export type AccessAuthorityPrefix =
  | "CHUG_API_"
  | "CHUG_ACCESS_PLANE_"
  | "CHUG_POOL_PLANE_"
  | "CHUG_SCHEDULER_"
  | "CHUG_WORKER_PLANE_"
  | "CHUG_PROVISION_";

export type AccessAuthorityEnvironment = Readonly<
  Record<string, string | undefined>
>;

export type AccessAuthorityNeed = "Required" | "Optional" | "Unread";

export type AccessAuthorityHeld<
  Need extends AccessAuthorityNeed,
  Held,
> = Need extends "Required"
  ? Held
  : Need extends "Optional"
    ? Held | undefined
    : undefined;

export interface AccessAuthorityReads<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> {
  readonly read: Read;
  readonly write: Write;
  readonly timeout: "ReadAndWrite" | "Read" | "Unread";
  readonly bound: (name: string, fallback: number) => number;
}

export interface AccessAuthoritySpicedb {
  readonly endpoint: string;
  readonly keyFile: string;
  readonly keyFileVariable: string;
  readonly requestTimeoutMs: number;
}

export interface AccessAuthoritySettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> {
  readonly read: AccessAuthorityHeld<Read, AccessAuthoritySpicedb>;
  readonly write: AccessAuthorityHeld<Write, AccessAuthoritySpicedb>;
}

export interface AccessAuthorityReading {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly readiness: { ready(): Promise<boolean> };
  readonly tuples: AccessTupleReader;
}

export interface AccessAuthority<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> {
  readonly reading: AccessAuthorityHeld<Read, AccessAuthorityReading>;
  readonly grants: AccessAuthorityHeld<Write, ProjectGrantWriter>;
  readonly erasure: AccessErasure | undefined;
  close(): void;
}

function accessAuthorityRequired(
  environment: AccessAuthorityEnvironment,
  name: string,
): string {
  const value = environment[name];
  if (value === undefined || value.length === 0)
    throw new Error(`${name} is required`);
  return value;
}

function accessAuthoritySpicedbNamed<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthoritySpicedb | undefined {
  const endpointVariable = `${prefix}SPICEDB_ENDPOINT`;
  const endpoint =
    reads.read === "Required" || reads.write === "Required"
      ? accessAuthorityRequired(environment, endpointVariable)
      : environment[endpointVariable];
  if (endpoint === undefined || endpoint.length === 0) return undefined;
  const keyFileVariable = `${prefix}SPICEDB_KEY_FILE`;
  return {
    endpoint,
    keyFile: accessAuthorityRequired(environment, keyFileVariable),
    keyFileVariable,
    requestTimeoutMs:
      reads.timeout === "Unread"
        ? projectAccessTimeoutMsDefault
        : reads.bound(
            `${prefix}SPICEDB_TIMEOUT_MS`,
            projectAccessTimeoutMsDefault,
          ),
  };
}

export function accessAuthoritySettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthoritySettings<Read, Write> {
  const named = accessAuthoritySpicedbNamed(prefix, environment, reads);
  return {
    read: reads.read === "Unread" ? undefined : named,
    write: reads.write === "Unread" ? undefined : named,
  } as AccessAuthoritySettings<Read, Write>;
}

function accessAuthorityKey(named: AccessAuthoritySpicedb): string {
  let text: string;
  try {
    text = readFileSync(named.keyFile, "utf8");
  } catch {
    throw new Error(`${named.keyFileVariable} could not be read`);
  }
  const key = text.endsWith("\n") ? text.slice(0, -1) : text;
  if (key.length === 0)
    throw new Error(`${named.keyFileVariable} names an empty file`);
  return key;
}

export function accessAuthoritySpicedbClient(
  named: AccessAuthoritySpicedb,
): SpicedbClient {
  return spicedbClient({
    endpoint: named.endpoint,
    key: accessAuthorityKey(named),
    requestTimeoutMs: named.requestTimeoutMs,
  });
}

export function accessAuthoritySpicedbRequired(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
): AccessAuthoritySpicedb {
  const named = accessAuthoritySpicedbNamed(prefix, environment, {
    read: "Required",
    write: "Required",
    timeout: "Unread",
    bound: (_name, fallback) => fallback,
  });
  if (named === undefined)
    throw new Error(`${prefix}SPICEDB_ENDPOINT is required`);
  return named;
}

function accessAuthoritySpicedb(
  read: AccessAuthoritySpicedb | undefined,
  write: AccessAuthoritySpicedb | undefined,
): AccessAuthority<"Optional", "Optional"> {
  const named = read ?? write;
  if (named === undefined)
    return {
      reading: undefined,
      grants: undefined,
      erasure: undefined,
      close: () => undefined,
    };
  const client = accessAuthoritySpicedbClient(named);
  return {
    reading:
      read === undefined
        ? undefined
        : {
            access: spicedbProjectAccess(client),
            claims: spicedbTenantClaims(client),
            readiness: spicedbReadiness(client),
            tuples: spicedbAccessTuples(client),
          },
    grants: write === undefined ? undefined : spicedbProjectGrants(client),
    erasure:
      read === undefined || write === undefined
        ? undefined
        : spicedbAccessErasure(client),
    close: () => {
      client.close();
    },
  };
}

export function accessAuthorityComposed<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  settings: AccessAuthoritySettings<Read, Write>,
): AccessAuthority<Read, Write> {
  const sides = settings as AccessAuthoritySettings<"Optional", "Optional">;
  return accessAuthoritySpicedb(sides.read, sides.write) as AccessAuthority<
    Read,
    Write
  >;
}

export function accessAuthority<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthority<Read, Write> {
  return accessAuthorityComposed(
    accessAuthoritySettings(prefix, environment, reads),
  );
}
