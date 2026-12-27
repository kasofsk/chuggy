import assert from "node:assert/strict";
import {
  createServer as createHttp2Server,
  type ServerHttp2Stream,
} from "node:http2";
import { createServer, type Server, type Socket } from "node:net";
import { after, before, test } from "node:test";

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
  spicedbTenantClaims,
} from "../../src/adapters/spicedb/projectAccess.ts";
import { spicedbProjectGrants } from "../../src/adapters/spicedb/projectGrants.ts";
import { ProjectAccessUnavailable } from "../../src/interpreter/projectAccess.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import { projectTenantGrant } from "../../src/interpreter/projectGrant.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import { spicedbFound } from "./spicedbFixtures.ts";

const requestTimeoutMs = 250;

const deadlineSlackMs = 5_000;

const partition = { tenant: asTenantId("acme"), project: asProjectId("web") };
const principal = asPrincipal("20:https://issuer.test/alice");

let silent: Server;
const held: Socket[] = [];
let silentEnded = false;
let silentEndpoint = "";

before(async () => {
  silent = createServer((socket) => {
    if (silentEnded) socket.destroy();
    else held.push(socket);
  });
  await new Promise<void>((listening) => {
    silent.listen(0, "127.0.0.1", listening);
  });
  const address = silent.address();
  assert.ok(address !== null && typeof address === "object");
  silentEndpoint = `127.0.0.1:${String(address.port)}`;
});

after(async () => {
  silentEnded = true;
  const closed = new Promise((ended) => silent.close(ended));
  for (const socket of held) socket.destroy();
  await closed;
});

async function spicedbClientFailure(
  call: Promise<unknown>,
): Promise<{ readonly failure: unknown }> {
  let bound: NodeJS.Timeout | undefined;
  const unbounded = new Promise<never>((_, refused) => {
    bound = setTimeout(() => {
      refused(new Error("the call outlived its deadline"));
    }, requestTimeoutMs + deadlineSlackMs);
  });
  try {
    await Promise.race([call, unbounded]);
  } catch (failure) {
    if (failure instanceof Error && failure.message.includes("outlived"))
      throw failure;
    return { failure };
  } finally {
    clearTimeout(bound);
  }
  throw new Error("the call answered a socket that never answers");
}

const spicedbClientCalls: Readonly<
  Record<string, (client: SpicedbClient) => Promise<unknown>>
> = {
  "a check": (client) =>
    spicedbProjectAccess(client).authorize(principal, partition, "Read"),
  "a project lookup": (client) =>
    spicedbProjectAccess(client).readableProjects(principal),
  "a claim": (client) => spicedbTenantClaims(client).claimed(partition.tenant),
  "a listing": (client) =>
    spicedbAccessTuples(client).page(
      { query: "Namespace", namespace: "Project" },
      undefined,
    ),
  "a write": (client) =>
    spicedbProjectGrants(client).write(projectTenantGrant(partition)),
  "an erasure": (client) =>
    spicedbAccessErasure(client).projectErased(partition),
};

for (const [name, call] of Object.entries(spicedbClientCalls))
  test(`${name} against a socket that never answers fails within its timeout`, async () => {
    const client = spicedbClient({
      endpoint: silentEndpoint,
      key: "key",
      requestTimeoutMs,
    });
    try {
      const { failure } = await spicedbClientFailure(call(client));
      assert.ok(failure instanceof ProjectAccessUnavailable);
      assert.match(failure.message, /gRPC status 4$/u);
    } finally {
      client.close();
    }
  });

test("readiness against a socket that never answers does not hold, within its timeout", async () => {
  const client = spicedbClient({
    endpoint: silentEndpoint,
    key: "key",
    requestTimeoutMs,
  });
  try {
    const held = spicedbReadiness(client)
      .ready()
      .then((ready) => {
        if (!ready) throw new Error("not ready");
      });
    const { failure } = await spicedbClientFailure(held);
    assert.ok(failure instanceof Error && failure.message === "not ready");
  } finally {
    client.close();
  }
});

test("a call after close fails, naming the closed client rather than reaching any server", async () => {
  const client = spicedbClient({
    endpoint: silentEndpoint,
    key: "key",
    requestTimeoutMs,
  });
  client.close();
  const connections = held.length;
  for (const call of Object.values(spicedbClientCalls))
    await assert.rejects(call(client), (failure: unknown) => {
      assert.ok(failure instanceof ProjectAccessUnavailable);
      assert.match(failure.message, /closed/u);
      return true;
    });
  assert.equal(held.length, connections);
});

test("a project lookup that answers a project and then ends in an error is a fault, never the part it answered", async () => {
  const message = v1.LookupResourcesResponse.toBinary(spicedbFound(partition));
  const prefix = Buffer.alloc(5);
  prefix.writeUInt32BE(message.byteLength, 1);
  let status = "0";
  const server = createHttp2Server();
  server.on("stream", (stream: ServerHttp2Stream) => {
    stream.respond(
      { ":status": 200, "content-type": "application/grpc+proto" },
      { waitForTrailers: true },
    );
    stream.on("wantTrailers", () => {
      stream.sendTrailers({ "grpc-status": status });
    });
    stream.end(Buffer.concat([prefix, message]));
  });
  await new Promise<void>((listening) => {
    server.listen(0, "127.0.0.1", listening);
  });
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  const client = spicedbClient({
    endpoint: `127.0.0.1:${String(address.port)}`,
    key: "key",
    requestTimeoutMs: deadlineSlackMs,
  });
  try {
    const access = spicedbProjectAccess(client);
    assert.deepEqual(await access.readableProjects(principal), [partition]);
    status = "13";
    await assert.rejects(
      access.readableProjects(principal),
      (failure: unknown) =>
        failure instanceof ProjectAccessUnavailable &&
        /gRPC status 13$/u.test(failure.message),
    );
  } finally {
    client.close();
    await new Promise((closed) => server.close(closed));
  }
});
