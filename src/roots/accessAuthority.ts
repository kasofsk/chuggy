/**
 * The project authority one process composes, chosen by its
 * `<prefix>ACCESS_AUTHORITY` and read from one environment record.
 *
 * UNSET OR `keto` IS KETO, read from the root's `KETO_` variables exactly as
 * each root has always read them, and from nothing else. `spicedb` is SpiceDB,
 * read from no `KETO_` variable at all: `<prefix>SPICEDB_ENDPOINT` is reached
 * in plaintext, `<prefix>SPICEDB_KEY_FILE` holds the preshared key, and
 * `<prefix>SPICEDB_TIMEOUT_MS` bounds a call only where the root has a Keto
 * timeout to stand beside. Any other value refuses the start, naming the
 * selector.
 *
 * ONE SPICEDB ENDPOINT ANSWERS BOTH SIDES, so a root that writes at all is
 * composed writing under SpiceDB, whether or not its Keto write address is
 * optional, and every port is served by one client.
 *
 * THE KEY IS READ ONCE, AS THE PORTS ARE COMPOSED, and never as the settings
 * are parsed, so the settings are plain data a configuration may carry and
 * print. It loses one final newline, and an empty or unreadable file refuses
 * the start naming the variable. No refusal quotes the key, its file or the
 * endpoint.
 *
 * `close` ENDS EVERY PORT: under SpiceDB it closes the client, and under Keto
 * it makes every request refuse as a closed client's call does.
 *
 * `<prefix>ACCESS_SHADOW` NAMES A SHADOW, the server the authority is not,
 * read from the variables its own selection reads with the same refusals, and
 * composed beside every side the authority composes, as
 * `src/interpreter/accessShadow.ts` describes. Unset, it reads nothing more;
 * naming the authority's own server, anything else, or a shadow where no
 * authority is composed refuses the start, naming it. Closing writes the
 * sink's totals, then closes both servers.
 */

import { readFileSync } from "node:fs";

import { ketoAccessErasure } from "../adapters/keto/accessErasure.ts";
import { ketoAccessTuples } from "../adapters/keto/accessTuples.ts";
import {
  ketoProjectAccess,
  ketoReadiness,
  ketoTenantClaims,
} from "../adapters/keto/projectAccess.ts";
import { ketoProjectGrants } from "../adapters/keto/projectGrants.ts";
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
  accessShadow,
  type AccessShadowSink,
} from "../interpreter/accessShadow.ts";
import {
  checkedProjectAccessSettings,
  projectAccessTimeoutMsDefault,
  type ProjectAccess,
  type ProjectAccessSettings,
} from "../interpreter/projectAccess.ts";
import type { TenantClaims } from "../interpreter/projectCreation.ts";
import {
  checkedProjectGrantSettings,
  type ProjectGrantSettings,
  type ProjectGrantWriter,
} from "../interpreter/projectGrant.ts";
import { observe } from "../interpreter/ticketService.ts";
import type { AccessErasure } from "../interpreter/unrunDeletion.ts";

/** The prefix of every variable one process reads its authority under. */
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

/** Whether a root cannot start without one side of the authority, may, or never reads it. */
export type AccessAuthorityNeed = "Required" | "Optional" | "Unread";

/** What one side is, given how much a root needs it. */
export type AccessAuthorityHeld<
  Need extends AccessAuthorityNeed,
  Held,
> = Need extends "Required"
  ? Held
  : Need extends "Optional"
    ? Held | undefined
    : undefined;

/**
 * How one root reads its authority. An optional read address is absent where
 * it is unset or empty, and an optional write address only where it is unset.
 */
export interface AccessAuthorityReads<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> {
  readonly read: Read;
  readonly write: Write;
  /** The sides the root's timeout bounds, each other side running under `projectAccessTimeoutMsDefault`. */
  readonly timeout: "ReadAndWrite" | "Read" | "Unread";
  /** How the root reads a positive bound, so a timeout is refused as its other bounds are. */
  readonly bound: (name: string, fallback: number) => number;
}

/** Where SpiceDB is, the file its key is read from and the variable naming that file, and one call's bound. */
export interface AccessAuthoritySpicedb {
  readonly endpoint: string;
  readonly keyFile: string;
  readonly keyFileVariable: string;
  readonly requestTimeoutMs: number;
}

/** What one server's variables name, each side as much as the root needs it. */
export type AccessAuthoritySide<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> =
  | {
      readonly authority: "Keto";
      readonly read: AccessAuthorityHeld<Read, ProjectAccessSettings>;
      readonly write: AccessAuthorityHeld<Write, ProjectGrantSettings>;
    }
  | {
      readonly authority: "Spicedb";
      readonly read: AccessAuthorityHeld<Read, AccessAuthoritySpicedb>;
      readonly write: AccessAuthorityHeld<Write, AccessAuthoritySpicedb>;
    };

/** What a root's variables name: the authority, and the shadow beside it where one is selected. */
export type AccessAuthoritySettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> = AccessAuthoritySide<Read, Write> & {
  readonly shadow?: AccessAuthoritySide<"Optional", "Optional">;
};

/** Every port that reads the authority. */
export interface AccessAuthorityReading {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly readiness: { ready(): Promise<boolean> };
  readonly tuples: AccessTupleReader;
}

/** The ports one process composes, and what ends them. */
export interface AccessAuthority<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
> {
  readonly reading: AccessAuthorityHeld<Read, AccessAuthorityReading>;
  readonly grants: AccessAuthorityHeld<Write, ProjectGrantWriter>;
  /** Erasure, wherever the authority is both read and written. */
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

/** One side's address under Keto, or nothing where the root may go without it or never reads it. */
function accessAuthorityKetoAddress(
  environment: AccessAuthorityEnvironment,
  name: string,
  need: AccessAuthorityNeed,
  emptyIsUnset: boolean,
): string | undefined {
  switch (need) {
    case "Required":
      return accessAuthorityRequired(environment, name);
    case "Optional": {
      const value = environment[name];
      return value === undefined || (emptyIsUnset && value.length === 0)
        ? undefined
        : value;
    }
    case "Unread":
      return undefined;
  }
}

function accessAuthorityKetoSettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthoritySide<Read, Write> {
  const readUrl = accessAuthorityKetoAddress(
    environment,
    `${prefix}KETO_READ_URL`,
    reads.read,
    true,
  );
  const writeUrl = accessAuthorityKetoAddress(
    environment,
    `${prefix}KETO_WRITE_URL`,
    reads.write,
    false,
  );
  const timed =
    (reads.timeout !== "Unread" && readUrl !== undefined) ||
    (reads.timeout === "ReadAndWrite" && writeUrl !== undefined);
  const timeoutMs = timed
    ? reads.bound(`${prefix}KETO_TIMEOUT_MS`, projectAccessTimeoutMsDefault)
    : undefined;
  return {
    authority: "Keto",
    read:
      readUrl === undefined
        ? undefined
        : checkedProjectAccessSettings({
            readUrl,
            requestTimeoutMs: timeoutMs,
          }),
    write:
      writeUrl === undefined
        ? undefined
        : checkedProjectGrantSettings({
            writeUrl,
            requestTimeoutMs:
              reads.timeout === "ReadAndWrite" ? timeoutMs : undefined,
          }),
  } as AccessAuthoritySide<Read, Write>;
}

/** The endpoint under SpiceDB, or nothing where the root may go without it and names none. */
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

function accessAuthoritySpicedbSettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthoritySide<Read, Write> {
  const named = accessAuthoritySpicedbNamed(prefix, environment, reads);
  return {
    authority: "Spicedb",
    read: reads.read === "Unread" ? undefined : named,
    write: reads.write === "Unread" ? undefined : named,
  } as AccessAuthoritySide<Read, Write>;
}

/** The server a selector's value names, or nothing for a value naming none. */
function accessAuthorityServer(value: string): "Keto" | "Spicedb" | undefined {
  switch (value) {
    case "keto":
      return "Keto";
    case "spicedb":
      return "Spicedb";
    default:
      return undefined;
  }
}

/** One server's settings, each side read as `reads` asks. */
function accessAuthoritySideSettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  server: "Keto" | "Spicedb",
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthoritySide<Read, Write> {
  return server === "Keto"
    ? accessAuthorityKetoSettings(prefix, environment, reads)
    : accessAuthoritySpicedbSettings(prefix, environment, reads);
}

/** The shadow `<prefix>ACCESS_SHADOW` names, required on every side `authority` composes. */
function accessAuthorityShadowSettings(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<AccessAuthorityNeed, AccessAuthorityNeed>,
  authority: AccessAuthoritySide<"Optional", "Optional">,
): AccessAuthoritySide<"Optional", "Optional"> | undefined {
  const selector = `${prefix}ACCESS_SHADOW`;
  const selected = environment[selector];
  if (selected === undefined) return undefined;
  const server = accessAuthorityServer(selected);
  if (server === undefined)
    throw new Error(`${selector} must be keto or spicedb`);
  if (server === authority.authority)
    throw new Error(`${selector} must not name the authority's own server`);
  if (authority.read === undefined && authority.write === undefined)
    throw new Error(
      `${selector} names a shadow where no authority is composed`,
    );
  return accessAuthoritySideSettings(server, prefix, environment, {
    read: authority.read === undefined ? "Unread" : "Required",
    write: authority.write === undefined ? "Unread" : "Required",
    timeout: reads.timeout,
    bound: reads.bound,
  });
}

/** What `prefix`'s variables in `environment` name, read before anything is reached. */
export function accessAuthoritySettings<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
): AccessAuthoritySettings<Read, Write> {
  const selector = `${prefix}ACCESS_AUTHORITY`;
  const selected = environment[selector];
  const server =
    selected === undefined ? "Keto" : accessAuthorityServer(selected);
  if (server === undefined)
    throw new Error(`${selector} must be keto or spicedb`);
  const authority = accessAuthoritySideSettings(
    server,
    prefix,
    environment,
    reads,
  );
  const shadow = accessAuthorityShadowSettings(
    prefix,
    environment,
    reads,
    authority,
  );
  return shadow === undefined ? authority : { ...authority, shadow };
}

/** The preshared key, without its final newline, or a refusal naming its variable alone. */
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

/** A client over the SpiceDB `named` names, its key read here. */
export function accessAuthoritySpicedbClient(
  named: AccessAuthoritySpicedb,
): SpicedbClient {
  return spicedbClient({
    endpoint: named.endpoint,
    key: accessAuthorityKey(named),
    requestTimeoutMs: named.requestTimeoutMs,
  });
}

/** SpiceDB's endpoint and key file under `prefix`, both required and read as a selection of SpiceDB reads them, whatever selects the authority. */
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

function accessAuthorityKeto(
  read: ProjectAccessSettings | undefined,
  write: ProjectGrantSettings | undefined,
): AccessAuthority<"Optional", "Optional"> {
  let closed = false;
  const fetcher: typeof fetch = (input, init) =>
    closed
      ? Promise.reject(new Error("the access authority is closed"))
      : fetch(input, init);
  return {
    reading:
      read === undefined
        ? undefined
        : {
            access: ketoProjectAccess(read, fetcher),
            claims: ketoTenantClaims(read, fetcher),
            readiness: ketoReadiness(read, fetcher),
            tuples: ketoAccessTuples(read, fetcher),
          },
    grants: write === undefined ? undefined : ketoProjectGrants(write, fetcher),
    erasure:
      read === undefined || write === undefined
        ? undefined
        : ketoAccessErasure(read, write, fetcher),
    close: () => {
      closed = true;
    },
  };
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

function accessAuthoritySide(
  settings: AccessAuthoritySide<"Optional", "Optional">,
): AccessAuthority<"Optional", "Optional"> {
  return settings.authority === "Keto"
    ? accessAuthorityKeto(settings.read, settings.write)
    : accessAuthoritySpicedb(settings.read, settings.write);
}

/** The ports `settings` name, reading a SpiceDB key here and nowhere else, a shadow's observed into `sink`. */
export function accessAuthorityComposed<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  settings: AccessAuthoritySettings<Read, Write>,
  sink: AccessShadowSink,
): AccessAuthority<Read, Write> {
  const sides = settings as AccessAuthoritySettings<"Optional", "Optional">;
  const authority = accessAuthoritySide(sides);
  if (sides.shadow === undefined)
    return authority as AccessAuthority<Read, Write>;
  let shadow: AccessAuthority<"Optional", "Optional">;
  try {
    shadow = accessAuthoritySide(sides.shadow);
  } catch (failure) {
    authority.close();
    throw failure;
  }
  const ports = accessShadow(
    { server: sides.authority, ...authority },
    { server: sides.shadow.authority, ...shadow },
    sink,
  );
  return {
    ...ports,
    close: () => {
      observe(() => {
        sink.close();
      });
      authority.close();
      shadow.close();
    },
  } as AccessAuthority<Read, Write>;
}

/** The ports `prefix`'s variables in `environment` name. */
export function accessAuthority<
  Read extends AccessAuthorityNeed,
  Write extends AccessAuthorityNeed,
>(
  prefix: AccessAuthorityPrefix,
  environment: AccessAuthorityEnvironment,
  reads: AccessAuthorityReads<Read, Write>,
  sink: AccessShadowSink,
): AccessAuthority<Read, Write> {
  return accessAuthorityComposed(
    accessAuthoritySettings(prefix, environment, reads),
    sink,
  );
}
