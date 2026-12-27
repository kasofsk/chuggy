import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { inspect } from "node:util";

import { kratosResponseBytesMax } from "../../src/adapters/kratos/adminRequest.ts";
import { kratosAccessCourier } from "../../src/adapters/kratos/courier.ts";
import { accessCodeGateSchema } from "../../src/contract/accessPlane.ts";
import { accessCodeLimit } from "../../src/interpreter/accessCodeLimit.ts";
import {
  AccessDirectoryUnavailable,
  checkedAccessDirectorySettings,
} from "../../src/interpreter/accessDirectory.ts";
import { fixtureForge, fixtureUrlOf } from "./forgeFixtures.ts";

const nowMs = Date.parse("2026-12-27T12:00:00Z");
const address = "victim@x.com";
const marker = "MARKER-the-live-code";

function message(agoMs: number, recipient = address): Record<string, unknown> {
  return {
    id: "5804d32a-77dc-4fd5-9ef6-8f102ea642b1",
    status: "sent",
    type: "email",
    recipient,
    body: marker,
    subject: marker,
    template_type: "login_code_valid",
    send_count: 1,
    created_at: new Date(nowMs - agoMs).toISOString(),
  };
}

function limitOver(fetcher: typeof fetch, requestTimeoutMs = 1_000) {
  return accessCodeLimit({
    courier: kratosAccessCourier(
      checkedAccessDirectorySettings({
        adminUrl: "http://kratos.invalid:4434/",
        requestTimeoutMs,
      }),
      fetcher,
    ),
    nowMs: () => nowMs,
  });
}

function admittedOver(answer: Response | Error): Promise<boolean> {
  return limitOver(fixtureForge([answer]).requestFetch).admitted(address);
}

async function unavailable(answer: Promise<boolean>): Promise<void> {
  await assert.rejects(answer, (failure: unknown) => {
    assert.ok(failure instanceof AccessDirectoryUnavailable);
    assert.ok(!inspect(failure).includes(marker));
    return true;
  });
}

test("the messages to an address are one question naming it, its plus sign kept, and one page past the day's limit", async () => {
  const forge = fixtureForge([Response.json([])]);
  assert.equal(
    await limitOver(forge.requestFetch).admitted("victim+tag@x.com"),
    true,
  );
  assert.deepEqual(
    forge.calls.map(({ method, url }) => [method, url]),
    [
      [
        "GET",
        "http://kratos.invalid:4434/admin/courier/messages?recipient=victim%2Btag%40x.com&page_size=21",
      ],
    ],
  );
});

test("a full page whose oldest message is inside the day is refused though the mailbox holds more", async () => {
  const mailbox = Array.from({ length: 40 }, (_, index) =>
    message((index + 1) * 1_800_000 + 3_600_000),
  );
  const asked: number[] = [];
  const paged: typeof fetch = (input) => {
    const size = Number(
      new URL(fixtureUrlOf(input)).searchParams.get("page_size"),
    );
    asked.push(size);
    return Promise.resolve(Response.json(mailbox.slice(0, size)));
  };
  assert.equal(await limitOver(paged).admitted(address), false);
  assert.equal(asked.length, 1);
});

test("an address spelled in capitals is counted against its one spelling", async () => {
  const forge = fixtureForge([
    Response.json(Array.from({ length: 6 }, () => message(1_000))),
  ]);
  const pinned = accessCodeGateSchema.parse({ address: " Victim@X.com " });
  assert.equal(
    await limitOver(forge.requestFetch).admitted(pinned.address),
    false,
  );
  assert.equal(
    new URL(forge.calls[0]?.url ?? "").searchParams.get("recipient"),
    address,
  );
});

test("a directory that cannot be reached is an outage", async () => {
  await unavailable(admittedOver(new TypeError("connection refused")));
});

test("a directory slower than the timeout is an outage", async () => {
  const slow: typeof fetch = (_input, init) =>
    new Promise((resolve, reject) => {
      const answered = setTimeout(() => {
        resolve(Response.json([]));
      }, 5_000);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(answered);
        reject(new Error("aborted"));
      });
    });
  await unavailable(limitOver(slow, 20).admitted(address));
});

test("a directory answering anything but 200 is an outage, though its body is a list", async () => {
  for (const status of [201, 400, 404, 500])
    await unavailable(admittedOver(Response.json([], { status })));
});

test("an answer that is not the list of messages is an outage", async () => {
  for (const answer of [
    new Response(marker),
    new Response(""),
    Response.json({ messages: [message(1_000)] }),
    Response.json([{ recipient: address, body: marker }]),
    Response.json([{ ...message(1_000), created_at: marker }]),
    Response.json(Array.from({ length: 22 }, () => message(172_800_000))),
    new Response(`[${" ".repeat(kratosResponseBytesMax)}]`),
  ])
    await unavailable(admittedOver(answer));
});

test("a message to another recipient is an outage, however old it is", async () => {
  await unavailable(
    admittedOver(
      Response.json([message(1_000), message(172_800_000, "other@x.com")]),
    ),
  );
});

test("a time the directory answers with an offset and nanoseconds is read", async () => {
  const messages = Array.from({ length: 6 }, () => ({
    ...message(0),
    created_at: "2026-12-27T13:30:00.326462719+02:00",
  }));
  assert.equal(await admittedOver(Response.json(messages)), false);
});

function outputCaptured(t: TestContext): string[] {
  const written: string[] = [];
  for (const stream of [process.stdout, process.stderr])
    t.mock.method(stream, "write", (chunk: string | Uint8Array) => {
      written.push(
        typeof chunk === "string" ? chunk : Buffer.from(chunk).toString(),
      );
      return true;
    });
  for (const level of ["log", "info", "warn", "error", "debug"] as const)
    t.mock.method(console, level, (...said: unknown[]) => {
      written.push(inspect(said));
    });
  return written;
}

test("a message's body reaches neither what the courier answers nor a log, admitted, refused or unread", async (t) => {
  const written = outputCaptured(t);
  const answers = [
    [message(1_000)],
    Array.from({ length: 6 }, () => message(1_000)),
    [message(1_000, "other@x.com")],
    [{ ...message(1_000), created_at: 7 }],
  ];
  const seen: unknown[] = [];
  for (const answer of answers) {
    const { requestFetch } = fixtureForge([Response.json(answer)]);
    const courier = kratosAccessCourier(
      checkedAccessDirectorySettings({
        adminUrl: "http://kratos.invalid:4434/",
      }),
      requestFetch,
    );
    seen.push(
      await courier.messagesMadeAtMs(address, 21).catch((failure: unknown) => {
        assert.ok(failure instanceof AccessDirectoryUnavailable);
        return inspect(failure);
      }),
    );
  }
  t.mock.restoreAll();
  assert.ok(!inspect(seen, { depth: null }).includes(marker));
  assert.ok(!written.join("").includes(marker));
});
