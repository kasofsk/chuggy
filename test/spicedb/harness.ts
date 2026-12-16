/**
 * What every suite in this directory needs of the SpiceDB `check-spicedb`
 * starts: its endpoints, a token of the suite's own with a schema written
 * under it, and each adapter over a client to it.
 *
 * `serve-testing` KEEPS A DATASTORE PER TOKEN, so a suite that writes its
 * schema under a fresh token sees nothing another suite wrote, and a schema
 * that differs from `schema.zed` is written under a token of its own.
 */

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { v1 } from "@authzed/authzed-node";

import { spicedbAccessErasure } from "../../src/adapters/spicedb/accessErasure.ts";
import { spicedbAccessTuples } from "../../src/adapters/spicedb/accessTuples.ts";
import {
  spicedbClient,
  type SpicedbClient,
} from "../../src/adapters/spicedb/client.ts";
import {
  spicedbProjectAccess,
  spicedbReadiness,
  spicedbSchemaPath,
  spicedbTenantClaims,
} from "../../src/adapters/spicedb/projectAccess.ts";
import { spicedbProjectGrants } from "../../src/adapters/spicedb/projectGrants.ts";
import type { AccessTupleReader } from "../../src/interpreter/accessPlane.ts";
import type { ProjectAccess } from "../../src/interpreter/projectAccess.ts";
import type { TenantClaims } from "../../src/interpreter/projectCreation.ts";
import type { ProjectGrantWriter } from "../../src/interpreter/projectGrant.ts";
import type { AccessErasure } from "../../src/interpreter/unrunDeletion.ts";

export const spicedbHarnessEndpointVar = "CHUG_SPICEDB_ENDPOINT";
export const spicedbHarnessReadonlyEndpointVar =
  "CHUG_SPICEDB_READONLY_ENDPOINT";

/** The bound every call a suite makes runs under. */
export const spicedbHarnessTimeoutMs = 2_000;

/** One of the two endpoints, or a failure saying which gate supplies it. */
export function spicedbHarnessEndpoint(
  variable: string = spicedbHarnessEndpointVar,
): string {
  const endpoint = process.env[variable];
  if (endpoint === undefined || endpoint === "")
    throw new Error(
      `${variable} is unset; this suite is run by .chug/tasks/check-spicedb.sh, which starts SpiceDB and sets it`,
    );
  return endpoint;
}

/** A token no other suite or case writes under. */
export function spicedbHarnessToken(): string {
  return `serve-testing-${randomUUID()}`;
}

/** The vendor's own client, for what no adapter asks: writing a schema. */
export function spicedbHarnessVendorClient(
  token: string,
  variable: string = spicedbHarnessEndpointVar,
): v1.ZedClientInterface {
  return v1.NewClient(
    token,
    spicedbHarnessEndpoint(variable),
    v1.ClientSecurity.INSECURE_PLAINTEXT_CREDENTIALS,
  );
}

/** The adapter's own schema text, read where the adapter reads it. */
export function spicedbHarnessSchema(): Promise<string> {
  return readFile(spicedbSchemaPath, "utf8");
}

/** Writes `schema` under `token`. */
export async function spicedbHarnessSchemaWritten(
  token: string,
  schema: string,
): Promise<void> {
  const vendor = spicedbHarnessVendorClient(token);
  try {
    await vendor.promises.writeSchema(v1.WriteSchemaRequest.create({ schema }));
  } finally {
    vendor.close();
  }
}

/** Every adapter, over one client. */
export interface SpicedbHarnessAdapters {
  readonly client: SpicedbClient;
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
  readonly erasure: AccessErasure;
  readonly readiness: { ready(): Promise<boolean> };
}

export function spicedbHarnessAdaptersAt(
  token: string,
  endpoint: string,
): SpicedbHarnessAdapters {
  const client = spicedbClient({
    endpoint,
    key: token,
    requestTimeoutMs: spicedbHarnessTimeoutMs,
  });
  return {
    client,
    access: spicedbProjectAccess(client),
    claims: spicedbTenantClaims(client),
    tuples: spicedbAccessTuples(client),
    grants: spicedbProjectGrants(client),
    erasure: spicedbAccessErasure(client),
    readiness: spicedbReadiness(client),
  };
}

/** Every adapter over the writing endpoint, under a fresh token holding `schema.zed` or the schema a case names. */
export async function spicedbHarnessAdapters(
  schema?: string,
  variable: string = spicedbHarnessEndpointVar,
): Promise<SpicedbHarnessAdapters & { readonly token: string }> {
  const token = spicedbHarnessToken();
  await spicedbHarnessSchemaWritten(
    token,
    schema ?? (await spicedbHarnessSchema()),
  );
  return {
    token,
    ...spicedbHarnessAdaptersAt(token, spicedbHarnessEndpoint(variable)),
  };
}

/** Runs a case over adapters it is handed, closing their client however it ends. */
export async function spicedbHarnessWith(
  adapters: SpicedbHarnessAdapters | Promise<SpicedbHarnessAdapters>,
  run: (adapters: SpicedbHarnessAdapters) => Promise<void>,
): Promise<void> {
  const opened = await adapters;
  try {
    await run(opened);
  } finally {
    opened.client.close();
  }
}
