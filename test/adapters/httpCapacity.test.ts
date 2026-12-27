import assert from "node:assert/strict";
import net from "node:net";
import { test, type TestContext } from "node:test";
import {
  setImmediate as turnsOver,
  setTimeout as delay,
} from "node:timers/promises";

import {
  createNativeHttpApp,
  nativeHttpLimitsDefault,
} from "../../src/adapters/http/server.ts";
import {
  nativeHttpBodyBytesMax,
  nativeHttpMediaType,
  type HttpErrorEnvelope,
} from "../../src/contract/http.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import { ProjectAccessUnavailable } from "../../src/interpreter/projectAccess.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import { recordedPort, recordedPorts } from "./recordedPortsFixture.ts";

const slots = 2;
const pollAttemptsMax = 500;
const pollIntervalMs = 10;

const inventoryPath = "/api/v1/projects";
const cappedPublicPath = "/api/v1/contract";
const projectPath = "/api/v1/tenants/tenant/projects/project";
const operationsPath = `${projectPath}/operations`;
const artifactsPath = `${projectPath}/artifacts`;
const forbiddenArtifactsPath =
  "/api/v1/tenants/tenant/projects/forbidden/artifacts";
const uncheckableArtifactsPath =
  "/api/v1/tenants/tenant/projects/uncheckable/artifacts";
const publicBodyPaths = [
  "/api/v1/personal-runner-registrations",
  `${projectPath}/actions/build/reports`,
];

const bearer = { authorization: "Bearer valid" };
const versionedJson = { "content-type": nativeHttpMediaType };
const submission = JSON.stringify({
  operation: "operation",
  mutation: { mutation: "ResumeTicket", ticket: 1 },
});

class Gate {
  entered = 0;
  #waiting: (() => void)[] = [];

  pass(): Promise<void> {
    this.entered += 1;
    return new Promise((resolve) => {
      this.#waiting.push(resolve);
    });
  }

  open(): void {
    for (const resolve of this.#waiting.splice(0)) resolve();
  }
}

async function until(reached: () => boolean, failing: string): Promise<void> {
  for (let attempt = 0; attempt < pollAttemptsMax; attempt += 1) {
    if (reached()) return;
    await delay(pollIntervalMs);
  }
  assert.fail(failing);
}

interface Uploads {
  asked: number;
  readonly stored: { mediaType: string; content: string }[];
}

function gatedWeb(work: Gate, uploads: Uploads): never {
  return {
    ...(recordedPort([], "web") as object),
    projectInventory: async () => {
      await work.pass();
      return { projects: [] };
    },
    submit: async () => {
      await work.pass();
      return {
        result: "Authorized",
        acceptance: { accepted: "InvalidCommand" },
      };
    },
    mayUploadProjectArtifact: (_principal: unknown, partition: Partition) => {
      uploads.asked += 1;
      return String(partition.project) === "uncheckable"
        ? Promise.reject(new ProjectAccessUnavailable("unanswered"))
        : Promise.resolve(String(partition.project) === "project");
    },
    uploadProjectArtifact: (
      _principal: unknown,
      _partition: unknown,
      mediaType: string,
      content: Uint8Array,
    ) => {
      uploads.stored.push({
        mediaType,
        content: Buffer.from(content).toString(),
      });
      return Promise.resolve({
        result: "Authorized",
        value: { uploaded: "Artifact", artifact: "artifact", digest: "digest" },
      });
    },
  } as never;
}

async function served(t: TestContext) {
  const work = new Gate();
  const verification = new Gate();
  const uploads: Uploads = { asked: 0, stored: [] };
  const [, installation, , ...ports] = recordedPorts([]);
  const app = createNativeHttpApp(
    gatedWeb(work, uploads),
    {
      authenticateBearer: async (token) => {
        if (token === "unverifiable")
          return { authenticated: "AuthorityUnavailable" };
        if (token === "slow") await verification.pass();
        else if (token !== "valid") return { authenticated: "InvalidToken" };
        return {
          authenticated: "Bearer",
          bearer: { principal: asPrincipal("caller") },
        };
      },
    },
    { ready: () => Promise.resolve(true) },
    installation,
    { ...nativeHttpLimitsDefault, concurrentRequestsMax: slots },
    ...ports,
  );
  const seen = { requests: 0, closed: 0 };
  app.server.on("request", () => (seen.requests += 1));
  app.server.on("connection", (socket) => {
    socket.on("close", () => (seen.closed += 1));
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  t.after(async () => {
    work.open();
    verification.open();
    app.server.closeAllConnections();
    await app.close();
  });
  const { port } = app.server.address() as net.AddressInfo;
  const get = (path: string, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${String(port)}${path}`, { headers });
  return { app, get, port, seen, uploads, verification, work };
}

type Served = Awaited<ReturnType<typeof served>>;

function requestText(
  method: string,
  path: string,
  headers: Record<string, string>,
  body = "",
): string {
  const lines = Object.entries({ host: "localhost", ...headers }).map(
    ([name, value]) => `${name}: ${value}\r\n`,
  );
  return `${method} ${path} HTTP/1.1\r\n${lines.join("")}\r\n${body}`;
}

function connected(t: TestContext, rig: Served, text: string) {
  const socket = net.connect(rig.port, "127.0.0.1");
  t.after(() => socket.destroy());
  let received = "";
  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => (received += chunk));
  socket.on("error", () => undefined);
  socket.write(text);
  return {
    answered: async (status: number) => {
      await until(() => received.includes("\r\n\r\n"), `no ${String(status)}`);
      assert.match(received, new RegExp(`^HTTP/1.1 ${String(status)} `, "u"));
    },
    body: async (): Promise<unknown> => {
      let parsed: unknown;
      await until(() => {
        try {
          parsed = JSON.parse(received.split("\r\n\r\n", 2)[1] ?? "");
          return true;
        } catch {
          return false;
        }
      }, "no whole body");
      return parsed;
    },
    received: () => received,
    sends: (more: string) => socket.write(more),
    leaves: async () => {
      const closed = rig.seen.closed;
      socket.destroy();
      await until(() => rig.seen.closed > closed, "the server saw no close");
    },
  };
}

async function everySlotHeld(rig: Served) {
  const entered = rig.work.entered;
  const held = Array.from({ length: slots }, () =>
    rig.get(inventoryPath, bearer),
  );
  await until(
    () => rig.work.entered === entered + slots,
    "a slot was already held",
  );
  return held;
}

async function assertEverySlotFree(rig: Served): Promise<void> {
  const held = await everySlotHeld(rig);
  const past = await rig.get(cappedPublicPath);
  await past.arrayBuffer();
  assert.equal(past.status, 503, "a slot was released more than once");
  rig.work.open();
  for (const answer of await Promise.all(held)) {
    await answer.arrayBuffer();
    assert.equal(answer.status, 200);
  }
}

const image = "a png, more or less";
const unfinishedBody = { "content-length": "4096" };

function uploadText(path: string, bytes: number, body = ""): string {
  return requestText(
    "POST",
    path,
    { ...bearer, "content-type": "image/png", "content-length": String(bytes) },
    body,
  );
}

async function uploadsHeld(t: TestContext, rig: Served, count: number) {
  const asked = rig.uploads.asked;
  const held = Array.from({ length: count }, () =>
    connected(t, rig, uploadText(artifactsPath, image.length, image[0])),
  );
  await until(
    () => rig.uploads.asked === asked + count,
    "an upload was never asked about",
  );
  return held;
}

test("with every slot held a caller with no token is still unauthenticated and health still answers", async (t) => {
  const rig = await served(t);
  const held = await everySlotHeld(rig);
  const refused = await rig.get(inventoryPath);
  assert.equal(refused.status, 401);
  assert.equal(refused.headers.get("www-authenticate"), "Bearer");
  for (const path of ["/health/live", "/health/ready"])
    assert.equal((await rig.get(path)).status, 200, path);
  const busy = await rig.get(inventoryPath, bearer);
  assert.equal(busy.status, 503);
  assert.equal(
    ((await busy.json()) as HttpErrorEnvelope).error.code,
    "ServerBusy",
  );
  rig.work.open();
  await Promise.all(held);
});

test("a caller with no token holds no slot with a body it never finishes, on a public route or any other", async (t) => {
  const rig = await served(t);
  for (const path of [operationsPath, ...publicBodyPaths]) {
    const requests = rig.seen.requests;
    const stalled = Array.from({ length: slots }, () =>
      connected(
        t,
        rig,
        requestText("POST", path, { ...versionedJson, ...unfinishedBody }, "{"),
      ),
    );
    await until(
      () => rig.seen.requests === requests + slots,
      `${path} was never reached`,
    );
    await assertEverySlotFree(rig);
    if (path === operationsPath)
      for (const request of stalled) await request.answered(401);
  }
});

test("a caller with a valid token holds no slot with a body it never finishes", async (t) => {
  const rig = await served(t);
  const requests = rig.seen.requests;
  const stalled = Array.from({ length: slots }, () =>
    connected(
      t,
      rig,
      requestText(
        "POST",
        operationsPath,
        { ...bearer, ...versionedJson, ...unfinishedBody },
        "{",
      ),
    ),
  );
  await until(
    () => rig.seen.requests === requests + slots,
    "a request never arrived",
  );
  await assertEverySlotFree(rig);
  for (const request of stalled) assert.equal(request.received(), "");
});

test("with every slot held a signed-in request is refused once its body has arrived, and holds no slot", async (t) => {
  const rig = await served(t);
  const held = await everySlotHeld(rig);
  const requests = rig.seen.requests;
  const client = connected(
    t,
    rig,
    requestText(
      "POST",
      operationsPath,
      {
        ...bearer,
        ...versionedJson,
        "idempotency-key": "key",
        "content-length": String(submission.length),
      },
      submission.slice(0, 1),
    ),
  );
  await until(() => rig.seen.requests > requests, "the request never arrived");
  assert.equal((await rig.get(inventoryPath, bearer)).status, 503);
  assert.equal(client.received(), "", "answered before its body arrived");
  client.sends(submission.slice(1));
  await client.answered(503);
  assert.equal(
    ((await client.body()) as HttpErrorEnvelope).error.code,
    "ServerBusy",
  );
  rig.work.open();
  await Promise.all(held);
  await assertEverySlotFree(rig);
});

test("a public route takes a slot once its body has arrived", async (t) => {
  const rig = await served(t);
  const held = await everySlotHeld(rig);
  for (const path of publicBodyPaths) {
    const busy = await rig.app.inject({
      method: "POST",
      url: path,
      headers: versionedJson,
      payload: "{}",
    });
    assert.equal(busy.statusCode, 503, path);
    assert.equal(busy.json<HttpErrorEnvelope>().error.code, "ServerBusy");
  }
  rig.work.open();
  await Promise.all(held);
});

test("an image upload that fails authentication is answered before its body is sent", async (t) => {
  const rig = await served(t);
  const refusals: [Record<string, string>, number][] = [
    [{}, 401],
    [{ authorization: "Bearer stale" }, 401],
    [{ authorization: "Bearer unverifiable" }, 503],
  ];
  for (const [headers, status] of refusals)
    await connected(
      t,
      rig,
      requestText("POST", artifactsPath, {
        ...headers,
        "content-type": "image/png",
        "content-length": String(
          nativeHttpLimitsDefault.projectArtifactUploadBytesMax,
        ),
      }),
    ).answered(status);
});

test("an image upload its caller may not make is answered before its body is sent, whatever its type or size", async (t) => {
  const rig = await served(t);
  const bytesMax = nativeHttpLimitsDefault.projectArtifactUploadBytesMax;
  for (const [type, bytes] of [
    ["image/png", bytesMax],
    ["image/png", bytesMax + 1],
    ["application/xml", bytesMax],
  ] as const) {
    const client = connected(
      t,
      rig,
      requestText("POST", forbiddenArtifactsPath, {
        ...bearer,
        "content-type": type,
        "content-length": String(bytes),
      }),
    );
    await client.answered(404);
    assert.deepEqual(await client.body(), {
      error: { code: "NotFound", message: "Resource not found." },
    });
    await assertEverySlotFree(rig);
  }
  const unchecked = connected(
    t,
    rig,
    uploadText(uncheckableArtifactsPath, bytesMax),
  );
  await unchecked.answered(503);
  assert.equal(
    ((await unchecked.body()) as HttpErrorEnvelope).error.code,
    "AuthorityUnavailable",
  );
  await assertEverySlotFree(rig);
  assert.deepEqual(rig.uploads.stored, []);
});

test("an image upload its caller may make is stored whole, though its body follows the permission", async (t) => {
  const rig = await served(t);
  const [client] = await uploadsHeld(t, rig, 1);
  assert.ok(client !== undefined);
  client.sends(image.slice(1));
  await client.answered(201);
  assert.deepEqual(await client.body(), {
    artifact: "artifact",
    digest: "digest",
  });
  assert.deepEqual(rig.uploads.stored, [
    { mediaType: "image/png", content: image },
  ]);
  await assertEverySlotFree(rig);
});

test("unfinished image uploads hold their slots, and one more is refused before its body or its permission", async (t) => {
  const rig = await served(t);
  const held = await uploadsHeld(t, rig, slots);
  const asked = rig.uploads.asked;
  const refused = connected(t, rig, uploadText(artifactsPath, image.length));
  await refused.answered(503);
  assert.equal(
    ((await refused.body()) as HttpErrorEnvelope).error.code,
    "ServerBusy",
  );
  assert.equal(rig.uploads.asked, asked);
  for (const upload of held) {
    upload.sends(image.slice(1));
    await upload.answered(201);
  }
  await assertEverySlotFree(rig);
});

test("a caller with no token is unauthenticated whatever is wrong with its body", async (t) => {
  const { app } = await served(t);
  for (const [type, payload] of [
    ["application/xml", "<operation/>"],
    [nativeHttpMediaType, "{"],
    [nativeHttpMediaType, "x".repeat(nativeHttpBodyBytesMax + 1)],
  ] as const) {
    const refused = await app.inject({
      method: "POST",
      url: operationsPath,
      headers: { "content-type": type },
      payload,
    });
    assert.equal(refused.statusCode, 401, payload.slice(0, 16));
  }
});

test("a client that sends its whole body and leaves before the answer holds no slot", async (t) => {
  const rig = await served(t);
  const client = connected(
    t,
    rig,
    requestText(
      "POST",
      operationsPath,
      {
        ...bearer,
        ...versionedJson,
        "idempotency-key": "key",
        "content-length": String(submission.length),
      },
      submission,
    ),
  );
  await until(() => rig.work.entered === 1, "the submission never arrived");
  await client.leaves();
  await assertEverySlotFree(rig);
  await assertEverySlotFree(rig);
});

test("a client that leaves with requests queued on one connection holds no slot", async (t) => {
  const rig = await served(t);
  const client = connected(
    t,
    rig,
    requestText("GET", inventoryPath, bearer).repeat(slots),
  );
  await until(() => rig.work.entered === slots, "a request never arrived");
  await client.leaves();
  await assertEverySlotFree(rig);
});

test("a client that leaves while its token is checked takes no slot and reaches no handler", async (t) => {
  const rig = await served(t);
  const client = connected(
    t,
    rig,
    requestText("GET", inventoryPath, { authorization: "Bearer slow" }),
  );
  await until(() => rig.verification.entered === 1, "no token was checked");
  await client.leaves();
  rig.verification.open();
  await turnsOver();
  assert.equal(rig.work.entered, 0);
  await assertEverySlotFree(rig);
});

test("every slot is free again after answers and after aborts, each released once", async (t) => {
  const rig = await served(t);
  for (const [path, headers, status] of [
    [`${inventoryPath}?unknown=1`, bearer, 400],
    ["/api/v1/unserved", bearer, 404],
    [cappedPublicPath, {}, 200],
    [inventoryPath, {}, 401],
    ["/health/live", {}, 200],
  ] as const) {
    const client = connected(t, rig, requestText("GET", path, headers));
    await client.answered(status);
    await client.leaves();
    await assertEverySlotFree(rig);
  }
  const requests = rig.seen.requests;
  const aborted = connected(
    t,
    rig,
    requestText(
      "POST",
      operationsPath,
      { ...bearer, ...versionedJson, ...unfinishedBody },
      "{",
    ),
  );
  await until(() => rig.seen.requests > requests, "the request never arrived");
  await aborted.leaves();
  await assertEverySlotFree(rig);
  const [upload] = await uploadsHeld(t, rig, 1);
  await upload?.leaves();
  await assertEverySlotFree(rig);
  assert.deepEqual(rig.uploads.stored, []);
});
