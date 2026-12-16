import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { inspect } from "node:util";

import {
  presentedAccessToken,
  type AccessTokenSource,
} from "../../src/adapters/http/accessToken.ts";
import {
  clientCredentialsMonotonicMs,
  clientCredentialsTokenSource,
} from "../../src/adapters/http/clientCredentials.ts";

const tokenUrl = "https://auth.example/oauth2/token";

function grantResponse(
  token: string,
  expiresInSeconds: number,
  overrides: Readonly<Record<string, unknown>> = {},
): Response {
  const body = JSON.stringify({
    access_token: token,
    token_type: "bearer",
    expires_in: expiresInSeconds,
    scope: "",
    ...overrides,
  });
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body, "utf8")),
    },
  });
}

interface MintedRequest {
  readonly authorization: string | null;
  readonly form: URLSearchParams;
}

function mintingTransport(
  minted: MintedRequest[],
  response: (attempt: number) => Response,
): typeof fetch {
  return async (input, init) => {
    assert.ok(input instanceof URL);
    assert.equal(input.href, tokenUrl);
    assert.equal(init?.method, "POST");
    const form = init?.body;
    assert.equal(typeof form, "string");
    minted.push({
      authorization: new Headers(init?.headers).get("authorization"),
      form: new URLSearchParams(typeof form === "string" ? form : ""),
    });
    return Promise.resolve(response(minted.length));
  };
}

const noAudienceOrScope = { audience: [], scope: [] } as const;

interface DrivenTokenSource {
  readonly source: AccessTokenSource;
  readonly minted: MintedRequest[];
  advance(milliseconds: number): void;
  stepClockBack(milliseconds: number): void;
}

interface DrivenGrant {
  readonly refreshMarginMs: number;
  readonly mintCooldownMs: number;
  readonly expiresInSeconds: number;
}

/** A source whose issuer numbers the tokens it grants and whose clock only moves when a test moves it. */
function drivenTokenSource({
  refreshMarginMs,
  mintCooldownMs,
  expiresInSeconds,
}: DrivenGrant): DrivenTokenSource {
  const minted: MintedRequest[] = [];
  let nowEpochMs = 1_000_000;
  let elapsedMs = 0;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs,
    mintCooldownMs,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, (attempt) =>
      grantResponse(`token-${String(attempt)}`, expiresInSeconds),
    ),
    currentTimeEpochMs: () => nowEpochMs,
    monotonicMs: () => elapsedMs,
  });
  return {
    source,
    minted,
    advance: (milliseconds) => {
      nowEpochMs += milliseconds;
      elapsedMs += milliseconds;
    },
    stepClockBack: (milliseconds) => {
      nowEpochMs -= milliseconds;
      elapsedMs += 1;
    },
  };
}

interface GrantedOnce {
  readonly source: AccessTokenSource;
  readonly minted: MintedRequest[];
  move(milliseconds: number): void;
}

/** A source whose issuer grants once and answers every later attempt with a failure. */
function grantedOnceTokenSource(): GrantedOnce {
  const minted: MintedRequest[] = [];
  let nowEpochMs = 1_000_000;
  let elapsedMs = 0;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, (attempt) =>
      attempt === 1
        ? grantResponse("token-1", 900)
        : new Response("{}", { status: 503 }),
    ),
    currentTimeEpochMs: () => nowEpochMs,
    monotonicMs: () => elapsedMs,
  });
  return {
    source,
    minted,
    move: (milliseconds) => {
      nowEpochMs += milliseconds;
      elapsedMs += milliseconds;
    },
  };
}

const bounded = (): AbortSignal => AbortSignal.timeout(1_000);

test("the grant is minted with basic authentication, audience and scope", async () => {
  const minted: MintedRequest[] = [];
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "s3cret",
    audience: ["https://chuggy.example/api"],
    scope: ["offline"],
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, () => grantResponse("first", 900)),
  });
  assert.equal(await source.token(AbortSignal.timeout(1_000)), "first");
  assert.equal(minted.length, 1);
  const request = minted[0];
  assert.ok(request !== undefined);
  assert.equal(
    request.authorization,
    `Basic ${Buffer.from("selector:s3cret", "utf8").toString("base64")}`,
  );
  assert.equal(request.form.get("grant_type"), "client_credentials");
  assert.equal(request.form.get("audience"), "https://chuggy.example/api");
  assert.equal(request.form.get("scope"), "offline");
});

test("a held grant is replaced once its refresh margin is reached", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    expiresInSeconds: 900,
  });
  assert.equal(await driven.source.token(bounded()), "token-1");
  driven.advance(839_000);
  assert.equal(await driven.source.token(bounded()), "token-1");
  assert.equal(driven.minted.length, 1);
  driven.advance(2_000);
  assert.equal(await driven.source.token(bounded()), "token-2");
  assert.equal(driven.minted.length, 2);
});

test("a grant shorter than its margin is still held for part of its life", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 600_000,
    mintCooldownMs: 500,
    expiresInSeconds: 10,
  });
  assert.equal(await driven.source.token(bounded()), "token-1");
  driven.advance(4_000);
  assert.equal(await driven.source.token(bounded()), "token-1");
  driven.advance(2_000);
  assert.equal(await driven.source.token(bounded()), "token-2");
  assert.equal(driven.minted.length, 2);
});

test("callers waiting on a replacement share the mint in flight", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    expiresInSeconds: 900,
  });
  const waiting = [
    driven.source.token(bounded()),
    driven.source.token(bounded()),
    driven.source.token(bounded()),
  ];
  assert.deepEqual(await Promise.all(waiting), [
    "token-1",
    "token-1",
    "token-1",
  ]);
  assert.equal(driven.minted.length, 1);
});

test("a refused mint is not held and the next caller mints again", async () => {
  const minted: MintedRequest[] = [];
  let elapsedMs = 0;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, (attempt) =>
      attempt === 1
        ? new Response(JSON.stringify({ error: "invalid_client" }), {
            status: 401,
          })
        : grantResponse("recovered", 900),
    ),
    monotonicMs: () => elapsedMs,
  });
  await assert.rejects(
    source.token(AbortSignal.timeout(1_000)),
    /returned 401/u,
  );
  elapsedMs += 500;
  assert.equal(await source.token(AbortSignal.timeout(1_000)), "recovered");
  assert.equal(minted.length, 2);
});

test("a grant this client cannot bound or present is refused", async () => {
  const refusals: readonly (readonly [Response, RegExp])[] = [
    [
      new Response(JSON.stringify({ access_token: "t", expires_in: 900 })),
      /token_type|invalid/iu,
    ],
    [grantResponse("t", 900, { token_type: "mac" }), /not a bearer token/u],
    [grantResponse("t", 0), /expires_in|greater/u],
  ];
  for (const [response, expected] of refusals) {
    const source = clientCredentialsTokenSource({
      tokenUrl,
      clientId: "selector",
      clientSecret: "secret",
      ...noAudienceOrScope,
      requestTimeoutMs: 1_000,
      responseBytesMax: 10_000,
      responseReadsMax: 100,
      refreshMarginMs: 1_000,
      mintCooldownMs: 500,
      refusalConfirmMs: 60_000,
      fetch: () => Promise.resolve(response),
    });
    await assert.rejects(source.token(AbortSignal.timeout(1_000)), expected);
  }
});

test("a response longer than the byte bound is refused before it is parsed", async () => {
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 1,
    responseReadsMax: 100,
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    refusalConfirmMs: 60_000,
    fetch: () => Promise.resolve(grantResponse("token", 900)),
  });
  await assert.rejects(source.token(AbortSignal.timeout(1_000)), /byte bound/u);
});

test("a grant response of empty chunks, more of them than the read bound, is refused by it", async () => {
  const readsMax = 3;
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent > readsMax) controller.close();
      else {
        controller.enqueue(new Uint8Array());
        sent += 1;
      }
    },
  });
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: readsMax,
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    refusalConfirmMs: 60_000,
    fetch: () => Promise.resolve(new Response(stream)),
  });
  await assert.rejects(source.token(AbortSignal.timeout(1_000)), /read bound/u);
});

test("an invalidated token is minted again, and only that one", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    expiresInSeconds: 900,
  });
  assert.equal(await driven.source.token(bounded()), "token-1");
  driven.advance(5_000);
  driven.source.invalidate("token-1");
  assert.equal(await driven.source.token(bounded()), "token-2");
  assert.equal(driven.minted.length, 2);
  driven.source.invalidate("token-1");
  driven.source.invalidate("token-1");
  assert.equal(await driven.source.token(bounded()), "token-2");
  assert.equal(driven.minted.length, 2);
});

test("invalidating before anything is held mints nothing", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    expiresInSeconds: 900,
  });
  driven.source.invalidate("never-granted");
  assert.equal(driven.minted.length, 0);
  assert.equal(await driven.source.token(bounded()), "token-1");
  assert.equal(driven.minted.length, 1);
});

test("a refusal that never stops costs one grant per cooldown, not one per read", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    expiresInSeconds: 900,
  });
  assert.equal(await driven.source.token(bounded()), "token-1");
  driven.source.invalidate("token-1");
  for (let attempt = 0; attempt < 20; attempt += 1)
    await assert.rejects(driven.source.token(bounded()));
  assert.equal(driven.minted.length, 1);
  driven.advance(5_000);
  assert.equal(await driven.source.token(bounded()), "token-2");
  assert.equal(driven.minted.length, 2);
});

test("a token endpoint that never answers is asked once per cooldown", async () => {
  const minted: MintedRequest[] = [];
  let elapsedMs = 0;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(
      minted,
      () =>
        new Response("{}", { status: 503, headers: { "retry-after": "1" } }),
    ),
    monotonicMs: () => elapsedMs,
  });
  for (let attempt = 0; attempt < 20; attempt += 1)
    await assert.rejects(source.token(bounded()));
  assert.equal(minted.length, 1);
  elapsedMs += 5_000;
  await assert.rejects(source.token(bounded()));
  assert.equal(minted.length, 2);
});

test("a wall clock stepping backwards does not strand a refused token", async () => {
  const driven = drivenTokenSource({
    refreshMarginMs: 60_000,
    mintCooldownMs: 5_000,
    expiresInSeconds: 900,
  });
  assert.equal(await driven.source.token(bounded()), "token-1");
  driven.advance(5_000);
  driven.stepClockBack(7_200_000);
  driven.source.invalidate("token-1");
  assert.equal(await driven.source.token(bounded()), "token-2");
  assert.equal(driven.minted.length, 2);
});

test("a cooldown as long as the refresh margin is refused, not accepted quietly", () => {
  for (const mintCooldownMs of [60_000, 60_001])
    assert.throws(
      () =>
        clientCredentialsTokenSource({
          tokenUrl,
          clientId: "selector",
          clientSecret: "secret",
          ...noAudienceOrScope,
          requestTimeoutMs: 1_000,
          responseBytesMax: 10_000,
          responseReadsMax: 100,
          refreshMarginMs: 60_000,
          mintCooldownMs,
          refusalConfirmMs: 60_000,
        }),
      /shorter than its refresh margin/u,
    );
});

test("a token still held is presented through a cooldown rather than refused", async () => {
  const granted = grantedOnceTokenSource();
  assert.equal(await granted.source.token(bounded()), "token-1");
  granted.move(841_000);
  await assert.rejects(granted.source.token(bounded()), /returned 503/u);
  granted.move(1_000);
  assert.equal(await granted.source.token(bounded()), "token-1");
  assert.equal(granted.minted.length, 2);
  granted.move(5_000);
  await assert.rejects(granted.source.token(bounded()), /returned 503/u);
  assert.equal(granted.minted.length, 3);
});

test("a joining caller's deadline does not cancel the mint the others wait on", async () => {
  let grants = 0;
  let granted!: (response: Response) => void;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 5_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    refusalConfirmMs: 60_000,
    fetch: (_input, init) =>
      new Promise<Response>((resolve, reject) => {
        grants += 1;
        granted = resolve;
        init?.signal?.addEventListener(
          "abort",
          () => {
            reject(new Error("the mint was cancelled"));
          },
          { once: true },
        );
      }),
  });
  const leaving = new AbortController();
  const left = presentedAccessToken(source, leaving.signal);
  const waiting = presentedAccessToken(source, AbortSignal.timeout(5_000));
  leaving.abort(new Error("the first caller is gone"));
  await assert.rejects(left, /the first caller is gone/u);
  granted(grantResponse("token-1", 900));
  assert.equal(await waiting, "token-1");
  assert.equal(grants, 1);
});

test("the cooldown clock a deployment gets advances and is not the wall clock", async () => {
  const started = clientCredentialsMonotonicMs();
  await wait(20);
  const ended = clientCredentialsMonotonicMs();
  assert.ok(ended - started >= 10, "it advances with real time");
  assert.ok(ended >= started, "it never goes backwards");
  assert.ok(
    ended < performance.timeOrigin,
    "it counts from this process, not from the epoch",
  );
});

test("a source given no clock still enforces and then lifts its cooldown", async () => {
  const minted: MintedRequest[] = [];
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 400,
    mintCooldownMs: 200,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, () => new Response("{}", { status: 503 })),
  });
  await assert.rejects(source.token(bounded()), /returned 503/u);
  await assert.rejects(source.token(bounded()), /within its cooldown/u);
  assert.equal(minted.length, 1);
  await wait(250);
  await assert.rejects(source.token(bounded()), /returned 503/u);
  assert.equal(minted.length, 2);
});

test("a held token past its expiry is not presented through a cooldown", async () => {
  const granted = grantedOnceTokenSource();
  assert.equal(await granted.source.token(bounded()), "token-1");
  granted.move(900_001);
  await assert.rejects(granted.source.token(bounded()), /returned 503/u);
  granted.move(1_000);
  await assert.rejects(granted.source.token(bounded()), /within its cooldown/u);
  assert.equal(granted.minted.length, 2);
});

/**
 * The binding and not the function: a source given no clock must reach for the
 * monotonic one, which a wall clock stepping backwards is what distinguishes.
 */
test("a source given no clock does not measure its cooldown on the wall clock", async () => {
  const minted: MintedRequest[] = [];
  const served = Date.now;
  let wallOffsetMs = 0;
  Date.now = (): number => served() + wallOffsetMs;
  try {
    const source = clientCredentialsTokenSource({
      tokenUrl,
      clientId: "selector",
      clientSecret: "secret",
      ...noAudienceOrScope,
      requestTimeoutMs: 1_000,
      responseBytesMax: 10_000,
      responseReadsMax: 100,
      refreshMarginMs: 400,
      mintCooldownMs: 200,
      refusalConfirmMs: 60_000,
      fetch: mintingTransport(
        minted,
        () => new Response("{}", { status: 503 }),
      ),
    });
    await assert.rejects(source.token(bounded()), /returned 503/u);
    wallOffsetMs = -3_600_000;
    await wait(250);
    await assert.rejects(source.token(bounded()), /returned 503/u);
    assert.equal(minted.length, 2);
  } finally {
    Date.now = served;
  }
});

/**
 * The issuer takes longer to answer than the life it grants, which is the
 * shape that turns a grant-derived bound into a mint per read.
 */
test("a grant too short-lived to keep a cooldown around is refused, once per cooldown", async () => {
  const minted: MintedRequest[] = [];
  let nowEpochMs = 1_000_000;
  let elapsedMs = 0;
  const granting = mintingTransport(minted, () => grantResponse("token", 5));
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 10_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 60_000,
    mintCooldownMs: 59_000,
    refusalConfirmMs: 60_000,
    fetch: (input, init) => {
      nowEpochMs += 6_000;
      elapsedMs += 6_000;
      return granting(input, init);
    },
    currentTimeEpochMs: () => nowEpochMs,
    monotonicMs: () => elapsedMs,
  });
  const answers: string[] = [];
  for (let read = 0; read < 100; read += 1)
    await source.token(bounded()).then(
      () => answers.push("granted"),
      (failure: unknown) => {
        answers.push(failure instanceof Error ? failure.message : "unknown");
      },
    );
  assert.equal(minted.length, 1, "one grant, however many reads");
  assert.equal(answers.filter((answer) => answer === "granted").length, 0);
  assert.match(answers[0] ?? "", /lives 5000ms/u);
  assert.match(answers[0] ?? "", /59000ms cooldown/u);
  assert.match(answers[99] ?? "", /within its cooldown/u);
});

/**
 * The ordering the cooldown is easiest to get wrong in: a grant that succeeded
 * says nothing about how long to wait after the attempt that did not.
 */
test("a failure after a success still waits the whole configured cooldown", async () => {
  const granted = grantedOnceTokenSource();
  assert.equal(await granted.source.token(bounded()), "token-1");
  granted.move(841_000);
  await assert.rejects(granted.source.token(bounded()), /returned 503/u);
  granted.move(4_000);
  assert.equal(await granted.source.token(bounded()), "token-1");
  assert.equal(granted.minted.length, 2, "the failed attempt is still cooling");
  granted.move(1_001);
  await assert.rejects(granted.source.token(bounded()), /returned 503/u);
  assert.equal(granted.minted.length, 3);
});

/** A failed attempt has no lifetime to shorten its cooldown by. */
test("a failed attempt still waits the whole configured cooldown", async () => {
  const minted: MintedRequest[] = [];
  let elapsedMs = 0;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: "secret",
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 60_000,
    mintCooldownMs: 59_000,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, () => new Response("{}", { status: 503 })),
    monotonicMs: () => elapsedMs,
  });
  await assert.rejects(source.token(bounded()), /returned 503/u);
  elapsedMs += 58_000;
  await assert.rejects(source.token(bounded()), /within its cooldown/u);
  assert.equal(minted.length, 1);
  elapsedMs += 1_000;
  await assert.rejects(source.token(bounded()), /returned 503/u);
  assert.equal(minted.length, 2);
});

const scriptedClientSecret = "scripted-client-secret";

interface ScriptedTokenSource {
  readonly source: AccessTokenSource;
  readonly minted: MintedRequest[];
  advance(milliseconds: number): void;
}

/** A source whose issuer answers each attempt as `answer` says and whose clock only moves when a test moves it. */
function scriptedTokenSource(
  answer: (attempt: number) => Response,
  bounds: { readonly responseBytesMax?: number } = {},
): ScriptedTokenSource {
  const minted: MintedRequest[] = [];
  let nowEpochMs = 1_000_000;
  let elapsedMs = 0;
  const source = clientCredentialsTokenSource({
    tokenUrl,
    clientId: "selector",
    clientSecret: scriptedClientSecret,
    ...noAudienceOrScope,
    requestTimeoutMs: 1_000,
    responseBytesMax: bounds.responseBytesMax ?? 10_000,
    responseReadsMax: 100,
    refreshMarginMs: 1_000,
    mintCooldownMs: 500,
    refusalConfirmMs: 60_000,
    fetch: mintingTransport(minted, answer),
    currentTimeEpochMs: () => nowEpochMs,
    monotonicMs: () => elapsedMs,
  });
  return {
    source,
    minted,
    advance: (milliseconds) => {
      nowEpochMs += milliseconds;
      elapsedMs += milliseconds;
    },
  };
}

function refusalResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** What one read of `source` failed with, by name and message. */
async function failureOf(
  source: AccessTokenSource,
): Promise<{ readonly name: string; readonly message: string }> {
  try {
    await source.token(bounded());
  } catch (failure) {
    assert.ok(failure instanceof Error);
    return { name: failure.name, message: failure.message };
  }
  assert.fail("the read was answered with a token");
}

test("only a 400 or 401 naming an RFC 6749 refusal code is raised as a refusal", async () => {
  const refused = (status: number, code: string) => ({
    name: "ClientCredentialsRefused",
    message: `client credentials grant returned ${String(status)} ${code}`,
  });
  const ordinary = (status: number) => ({
    name: "Error",
    message: `client credentials grant returned ${String(status)}`,
  });
  for (const [response, expected] of [
    [
      refusalResponse(400, { error: "invalid_request", extra: true }),
      refused(400, "invalid_request"),
    ],
    [
      refusalResponse(401, { error: "unauthorized_client" }),
      refused(401, "unauthorized_client"),
    ],
    [
      refusalResponse(400, { error: "invalid_scope" }),
      refused(400, "invalid_scope"),
    ],
    [refusalResponse(403, { error: "invalid_request" }), ordinary(403)],
    [refusalResponse(502, { error: "invalid_grant" }), ordinary(502)],
    [refusalResponse(400, { error: "temporarily_unavailable" }), ordinary(400)],
    [refusalResponse(400, ["invalid_request"]), ordinary(400)],
    [refusalResponse(400, "invalid_request"), ordinary(400)],
    [
      new Response("<html>invalid_request</html>", { status: 401 }),
      ordinary(401),
    ],
  ] as const)
    assert.deepEqual(
      await failureOf(scriptedTokenSource(() => response).source),
      expected,
    );
});

test("a refusal longer than the byte bound is read as no refusal", async () => {
  const scripted = scriptedTokenSource(
    () =>
      new Response(
        JSON.stringify({ error: "invalid_request", padding: "x".repeat(200) }),
        { status: 400 },
      ),
    { responseBytesMax: 100 },
  );
  assert.deepEqual(await failureOf(scripted.source), {
    name: "Error",
    message: "client credentials grant returned 400",
  });
});

test("an invalid_client refusal is an ordinary error until every grant across the confirmation interval was refused so", async () => {
  const scripted = scriptedTokenSource(() =>
    refusalResponse(401, { error: "invalid_client" }),
  );
  const confirming = (seconds: number) => ({
    name: "Error",
    message: `client credentials grant returned 401 invalid_client, a refusal being confirmed: ${String(seconds)}s of 60s`,
  });
  assert.deepEqual(await failureOf(scripted.source), confirming(0));
  scripted.advance(30_000);
  assert.deepEqual(await failureOf(scripted.source), confirming(30));
  scripted.advance(29_500);
  assert.deepEqual(await failureOf(scripted.source), confirming(59));
  scripted.advance(500);
  assert.deepEqual(await failureOf(scripted.source), {
    name: "ClientCredentialsRefused",
    message: "client credentials grant returned 401 invalid_client",
  });
  assert.equal(scripted.minted.length, 4);
});

test("a grant, any other answer or another status starts the confirmation interval again", async () => {
  const lookupRefused = refusalResponse(401, { error: "invalid_client" });
  for (const interrupting of [
    grantResponse("token", 900),
    new Response("{}", { status: 503 }),
    refusalResponse(401, { error: "unauthorized_client" }),
    refusalResponse(400, { error: "invalid_client" }),
  ]) {
    const scripted = scriptedTokenSource((attempt) =>
      attempt === 2 ? interrupting : lookupRefused.clone(),
    );
    await failureOf(scripted.source);
    scripted.advance(30_000);
    await scripted.source.token(bounded()).catch(() => undefined);
    scripted.source.invalidate("token");
    scripted.advance(30_000);
    assert.deepEqual(
      await failureOf(scripted.source),
      {
        name: "Error",
        message:
          "client credentials grant returned 401 invalid_client, a refusal being confirmed: 0s of 60s",
      },
      String(interrupting.status),
    );
    assert.equal(scripted.minted.length, 3);
  }
});

test("no failed grant names the client's secret or the token it was answered with", async () => {
  const secret = scriptedClientSecret;
  const token = "granted-token-value";
  const basic = Buffer.from(`selector:${secret}`, "utf8").toString("base64");
  const echoing = { access_token: token, client_secret: secret, basic };
  for (const response of [
    refusalResponse(401, {
      error: "invalid_client",
      error_description: `${secret} ${token}`,
      ...echoing,
    }),
    refusalResponse(400, { error: "invalid_request", ...echoing }),
    refusalResponse(503, echoing),
    grantResponse(token, 900, { token_type: "mac" }),
    grantResponse(token, 0),
    grantResponse(token, 900, { expires_in: "soon" }),
    grantResponse(`${token}\n`, 900),
  ]) {
    const scripted = scriptedTokenSource(() => response);
    try {
      await scripted.source.token(bounded());
      assert.fail("the read was answered with a token");
    } catch (failure) {
      const reported = inspect(failure, { depth: Infinity });
      assert.equal(reported.includes(token), false, reported);
      assert.equal(reported.includes(secret), false, reported);
      assert.equal(reported.includes(basic), false, reported);
    }
  }
});
