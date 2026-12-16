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

export const spicedbHarnessTimeoutMs = 2_000;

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

export function spicedbHarnessToken(): string {
  return `serve-testing-${randomUUID()}`;
}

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

export function spicedbHarnessSchema(): Promise<string> {
  return readFile(spicedbSchemaPath, "utf8");
}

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
