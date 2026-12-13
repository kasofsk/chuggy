import assert from "node:assert/strict";
import { test } from "node:test";

import { CompactSign, SignJWT, exportJWK, generateKeyPair } from "jose";

import {
  oidcAuthentication,
  oidcConfigurationChecked,
  oidcFormerAudiencesRead,
  oidcInvalidTokenCodes,
  oidcVerifiableAlgorithms,
} from "../../src/adapters/http/oidc.ts";

const config = {
  issuer: "https://accounts.example.test",
  audience: "chuggy-web",
  algorithms: ["RS256"],
  discoveryTimeoutMs: 1_000,
  jwksTimeoutMs: 1_000,
};

/**
 * Captured verbatim from the Ory Hydra deployment this API authenticates
 * against, and edited only into TypeScript syntax.
 */
const hydraDiscovery = {
  authorization_endpoint: "https://auth.vteng.io/oauth2/auth",
  backchannel_logout_session_supported: true,
  backchannel_logout_supported: true,
  claims_parameter_supported: false,
  claims_supported: ["sub"],
  code_challenge_methods_supported: ["plain", "S256"],
  credentials_endpoint_draft_00: "https://auth.vteng.io/credentials",
  credentials_supported_draft_00: [
    {
      cryptographic_binding_methods_supported: ["jwk"],
      cryptographic_suites_supported: [
        "PS256",
        "RS256",
        "ES256",
        "PS384",
        "RS384",
        "ES384",
        "PS512",
        "RS512",
        "ES512",
        "EdDSA",
      ],
      format: "jwt_vc_json",
      types: ["VerifiableCredential", "UserInfoCredential"],
    },
  ],
  device_authorization_endpoint: "https://auth.vteng.io/oauth2/device/auth",
  end_session_endpoint: "https://auth.vteng.io/oauth2/sessions/logout",
  frontchannel_logout_session_supported: true,
  frontchannel_logout_supported: true,
  grant_types_supported: [
    "authorization_code",
    "implicit",
    "client_credentials",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:device_code",
  ],
  id_token_signed_response_alg: ["RS256"],
  id_token_signing_alg_values_supported: ["RS256"],
  issuer: "https://auth.vteng.io",
  jwks_uri: "https://auth.vteng.io/.well-known/jwks.json",
  request_object_signing_alg_values_supported: ["none", "RS256", "ES256"],
  request_parameter_supported: true,
  request_uri_parameter_supported: true,
  require_request_uri_registration: true,
  response_modes_supported: ["query", "fragment", "form_post"],
  response_types_supported: [
    "code",
    "code id_token",
    "id_token",
    "token id_token",
    "token",
    "token id_token code",
  ],
  revocation_endpoint: "https://auth.vteng.io/oauth2/revoke",
  scopes_supported: ["offline_access", "offline", "openid"],
  subject_types_supported: ["public"],
  token_endpoint: "https://auth.vteng.io/oauth2/token",
  token_endpoint_auth_methods_supported: [
    "client_secret_post",
    "client_secret_basic",
    "private_key_jwt",
    "none",
  ],
  userinfo_endpoint: "https://auth.vteng.io/userinfo",
  userinfo_signed_response_alg: ["RS256"],
  userinfo_signing_alg_values_supported: ["none", "RS256"],
};

/** Captured verbatim from Google, a second provider with a different member set. */
const googleDiscovery = {
  issuer: "https://accounts.google.com",
  authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  device_authorization_endpoint: "https://oauth2.googleapis.com/device/code",
  token_endpoint: "https://oauth2.googleapis.com/token",
  userinfo_endpoint: "https://openidconnect.googleapis.com/v1/userinfo",
  revocation_endpoint: "https://oauth2.googleapis.com/revoke",
  jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
  response_types_supported: [
    "code",
    "token",
    "id_token",
    "code token",
    "code id_token",
    "token id_token",
    "code token id_token",
    "none",
  ],
  response_modes_supported: ["query", "fragment", "form_post"],
  subject_types_supported: ["public"],
  id_token_signing_alg_values_supported: ["RS256"],
  scopes_supported: ["openid", "email", "profile"],
  token_endpoint_auth_methods_supported: [
    "client_secret_post",
    "client_secret_basic",
  ],
  claims_supported: [
    "aud",
    "email",
    "email_verified",
    "exp",
    "family_name",
    "given_name",
    "iat",
    "iss",
    "name",
    "picture",
    "sub",
  ],
  code_challenge_methods_supported: ["plain", "S256"],
  grant_types_supported: [
    "authorization_code",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:device_code",
    "urn:ietf:params:oauth:grant-type:jwt-bearer",
  ],
  authorization_response_iss_parameter_supported: true,
};

test("OIDC discovery is issuer-pinned and bounded", async () => {
  let signal: AbortSignal | undefined;
  const authentication = await oidcAuthentication(config, (input, init) => {
    assert.ok(input instanceof URL);
    assert.equal(
      input.href,
      "https://accounts.example.test/.well-known/openid-configuration",
    );
    signal = init?.signal ?? undefined;
    return Promise.resolve(
      Response.json({
        issuer: config.issuer,
        jwks_uri: "https://accounts.example.test/jwks",
      }),
    );
  });
  assert.ok(signal !== undefined);
  assert.equal(typeof authentication.authenticateBearer, "function");
});

test("OIDC discovery ignores the members a real provider adds", async () => {
  for (const document of [hydraDiscovery, googleDiscovery]) {
    const authentication = await oidcAuthentication(
      { ...config, issuer: document.issuer },
      () => Promise.resolve(Response.json(document)),
    );
    assert.equal(typeof authentication.authenticateBearer, "function");
  }
});

test("OIDC discovery still requires the members it reads", async () => {
  await assert.rejects(() =>
    oidcAuthentication(config, () =>
      Promise.resolve(Response.json({ issuer: config.issuer })),
    ),
  );
});

test("OIDC refuses insecure endpoints and discovery substitution", async () => {
  await assert.rejects(() =>
    oidcAuthentication({ ...config, issuer: "http://issuer.example" }),
  );
  await assert.rejects(() =>
    oidcAuthentication(config, () =>
      Promise.resolve(
        Response.json({
          issuer: "https://attacker.example",
          jwks_uri: "https://attacker.example/jwks",
        }),
      ),
    ),
  );
  await assert.rejects(
    () =>
      oidcAuthentication(config, () =>
        Promise.resolve(Response.json(hydraDiscovery)),
      ),
    /different issuer/u,
  );
  await assert.rejects(() =>
    oidcAuthentication(config, () =>
      Promise.resolve(
        Response.json({
          issuer: config.issuer,
          jwks_uri: "http://accounts.example.test/jwks",
        }),
      ),
    ),
  );
  await assert.rejects(() =>
    oidcAuthentication(config, () =>
      Promise.resolve(
        Response.json({
          issuer: config.issuer,
          jwks_uri: "https://user:secret@accounts.example.test/jwks",
        }),
      ),
    ),
  );
});

test("OIDC discovery treats an unsuccessful response as a failure", async () => {
  await assert.rejects(() =>
    oidcAuthentication(config, () =>
      Promise.resolve(new Response("", { status: 500 })),
    ),
  );
});

/**
 * A provider this suite holds the signing key for, so a case can say what a
 * token claims and read back what the adapter made of it. The key set is
 * fetched by `jose` rather than by the adapter, so the platform's own `fetch`
 * is what answers for it and is put back afterwards.
 */
async function signingProvider(claims: Readonly<Record<string, unknown>>) {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const jwk = {
    ...(await exportJWK(keys.publicKey)),
    alg: "RS256",
    kid: "one",
  };
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .sign(keys.privateKey);
  const served = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json({ keys: [jwk] }));
  const authentication = await oidcAuthentication(config, () =>
    Promise.resolve(
      Response.json({
        issuer: config.issuer,
        jwks_uri: "https://accounts.example.test/jwks",
      }),
    ),
  );
  return {
    token,
    authentication,
    restore: () => {
      globalThis.fetch = served;
    },
  };
}

/** What one bearer resolves to, with the platform's `fetch` restored either way. */
async function decided(claims: Readonly<Record<string, unknown>>) {
  const provider = await signingProvider(claims);
  try {
    return await provider.authentication.authenticateBearer(provider.token);
  } finally {
    provider.restore();
  }
}

/** The bearer a verification names, and an assertion failure when it named none. */
async function verified(claims: Readonly<Record<string, unknown>>) {
  const found = await decided(claims);
  assert.equal(found.authenticated, "Bearer");
  return found.authenticated === "Bearer" ? found.bearer : undefined;
}

const expirySeconds = Math.floor(Date.now() / 1_000) + 600;

test("a verified bearer answers with the principal its issuer and subject make", async () => {
  const bearer = await verified({ sub: "subject-one", exp: expirySeconds });
  assert.equal(
    bearer?.principal,
    `${String(config.issuer.length)}:${config.issuer}subject-one`,
  );
});

test("the bearer's expiry is carried in milliseconds, not the seconds it claims", async () => {
  const bearer = await verified({ sub: "subject-one", exp: expirySeconds });
  assert.equal(bearer?.expiresAtMs, expirySeconds * 1_000);
});

test("a bearer claiming no expiry names none rather than one at the epoch", async () => {
  const bearer = await verified({ sub: "subject-one" });
  assert.equal(bearer?.expiresAtMs, undefined);
  assert.ok(bearer?.principal !== undefined);
});

/** A provider whose discovery answers and whose key set does not. */
async function unreachableKeySet(
  jwks: () => Promise<Response>,
): Promise<{ token: string; found: Awaited<ReturnType<typeof decided>> }> {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const token = await new SignJWT({ sub: "subject-one" })
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .sign(keys.privateKey);
  const served = globalThis.fetch;
  globalThis.fetch = jwks;
  try {
    const authentication = await oidcAuthentication(config, () =>
      Promise.resolve(
        Response.json({
          issuer: config.issuer,
          jwks_uri: "https://accounts.example.test/jwks",
        }),
      ),
    );
    return { token, found: await authentication.authenticateBearer(token) };
  } finally {
    globalThis.fetch = served;
  }
}

test("a key set that cannot be reached is unavailable, not an invalid token", async () => {
  const refused = await unreachableKeySet(() =>
    Promise.reject(new TypeError("fetch failed")),
  );
  assert.equal(refused.found.authenticated, "AuthorityUnavailable");
});

test("a key set answering anything but a key set is unavailable too", async () => {
  for (const jwks of [
    () => Promise.resolve(new Response("gateway timeout", { status: 504 })),
    () => Promise.resolve(Response.json({ keys: "not a list" })),
  ]) {
    const refused = await unreachableKeySet(jwks);
    assert.equal(refused.found.authenticated, "AuthorityUnavailable");
  }
});

interface RefusedToken {
  readonly what: string;
  readonly signingAlgorithm?: string;
  readonly publishedKid?: string;
  readonly audience?: string;
  readonly token?: string;
}

/**
 * One bearer this server can say is bad, published against a key set that
 * answers, so that every refusal below is the caller's and not the issuer's.
 */
async function refusedToken(refused: RefusedToken) {
  const algorithm = refused.signingAlgorithm ?? "RS256";
  const keys = await generateKeyPair(algorithm, { extractable: true });
  const jwk = {
    ...(await exportJWK(keys.publicKey)),
    alg: algorithm,
    kid: refused.publishedKid ?? "one",
  };
  const token =
    refused.token ??
    (await new SignJWT({ sub: "subject-one" })
      .setProtectedHeader({ alg: algorithm, kid: "one" })
      .setIssuer(config.issuer)
      .setAudience(refused.audience ?? config.audience)
      .sign(keys.privateKey));
  const served = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json({ keys: [jwk] }));
  try {
    const authentication = await oidcAuthentication(config, () =>
      Promise.resolve(
        Response.json({
          issuer: config.issuer,
          jwks_uri: "https://accounts.example.test/jwks",
        }),
      ),
    );
    return await authentication.authenticateBearer(token);
  } finally {
    globalThis.fetch = served;
  }
}

test("every way a token can be bad is the caller's to replace", async () => {
  const refusals: readonly RefusedToken[] = [
    { what: "no published key carries its kid", publishedKid: "another" },
    { what: "its audience is another service", audience: "somebody-else" },
    { what: "it is not a token at all", token: "not.a.token" },
    { what: "its algorithm is not allowed", signingAlgorithm: "ES256" },
  ];
  for (const refused of refusals) {
    const found = await refusedToken(refused);
    assert.equal(found.authenticated, "InvalidToken", refused.what);
  }
});

/** One bearer verified against a key set the test composes itself. */
async function verifiedAgainst(keys: readonly unknown[], token: string) {
  const served = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json({ keys }));
  try {
    const authentication = await oidcAuthentication(config, () =>
      Promise.resolve(
        Response.json({
          issuer: config.issuer,
          jwks_uri: "https://accounts.example.test/jwks",
        }),
      ),
    );
    return await authentication.authenticateBearer(token);
  } finally {
    globalThis.fetch = served;
  }
}

test("a kid the key set answers twice is the caller's to replace", async () => {
  const first = await generateKeyPair("RS256", { extractable: true });
  const second = await generateKeyPair("RS256", { extractable: true });
  const published = await Promise.all(
    [first, second].map(async (pair) => ({
      ...(await exportJWK(pair.publicKey)),
      alg: "RS256",
      kid: "one",
    })),
  );
  const token = await new SignJWT({ sub: "subject-one" })
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .sign(first.privateKey);
  const found = await verifiedAgainst(published, token);
  assert.equal(found.authenticated, "InvalidToken");
});

test("a signature over something that is not a claim set is the caller's to replace", async () => {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const published = {
    ...(await exportJWK(keys.publicKey)),
    alg: "RS256",
    kid: "one",
  };
  const signed = await new CompactSign(
    new TextEncoder().encode('"a string, and not a claim set"'),
  )
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .sign(keys.privateKey);
  const found = await verifiedAgainst([published], signed);
  assert.equal(found.authenticated, "InvalidToken");
});

test("a token the key set does not vouch for is the caller's to replace", async () => {
  const other = await generateKeyPair("RS256", { extractable: true });
  const jwk = {
    ...(await exportJWK(other.publicKey)),
    alg: "RS256",
    kid: "one",
  };
  const refused = await unreachableKeySet(() =>
    Promise.resolve(Response.json({ keys: [jwk] })),
  );
  assert.equal(refused.found.authenticated, "InvalidToken");
});

test("an expired token is the caller's to replace", async () => {
  const found = await decided({
    sub: "subject-one",
    exp: Math.floor(Date.now() / 1_000) - 60,
  });
  assert.equal(found.authenticated, "InvalidToken");
});

test("a subject that cannot name a principal is the caller's to replace", async () => {
  const found = await decided({ sub: "" });
  assert.equal(found.authenticated, "InvalidToken");
});

test("a key set that never answers is unavailable, not an invalid token", async () => {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const token = await new SignJWT({ sub: "subject-one" })
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .sign(keys.privateKey);
  const served = globalThis.fetch;
  globalThis.fetch = (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => {
          reject(new DOMException("The operation was aborted", "TimeoutError"));
        },
        { once: true },
      );
    });
  try {
    const authentication = await oidcAuthentication(
      { ...config, jwksTimeoutMs: 20 },
      () =>
        Promise.resolve(
          Response.json({
            issuer: config.issuer,
            jwks_uri: "https://accounts.example.test/jwks",
          }),
        ),
    );
    const found = await authentication.authenticateBearer(token);
    assert.equal(found.authenticated, "AuthorityUnavailable");
  } finally {
    globalThis.fetch = served;
  }
});

test("an algorithm this server cannot verify with a published key is refused", async () => {
  const discovery = () =>
    Promise.resolve(
      Response.json({
        issuer: config.issuer,
        jwks_uri: "https://accounts.example.test/jwks",
      }),
    );
  for (const algorithms of [["RS256", "HS256"], ["HS256"], ["none"], ["RS255"]])
    await assert.rejects(
      oidcAuthentication({ ...config, algorithms }, discovery),
      /must verify with a published key/u,
    );
  await assert.rejects(
    oidcAuthentication({ ...config, algorithms: ["RS256", ""] }, discovery),
    /must verify with a published key: ""/u,
  );
  await assert.rejects(
    oidcAuthentication({ ...config, algorithms: [] }, discovery),
    /algorithms are empty/u,
  );
});

test("a subject that is not text is the caller's to replace, whatever it is", async () => {
  const subjects: readonly unknown[] = [
    "",
    null,
    [],
    {},
    { tenant: "a" },
    0,
    123,
    true,
  ];
  for (const sub of subjects) {
    const found = await decided({ sub });
    assert.equal(
      found.authenticated,
      "InvalidToken",
      `sub ${JSON.stringify(sub) ?? "undefined"}`,
    );
  }
});

/**
 * The test below is driven BY the list, so it cannot see an entry going
 * missing — this is what does, and between them an entry can be neither added
 * without being verifiable nor dropped without being noticed.
 */
test("the algorithms this server admits are exactly these", () => {
  assert.deepEqual([...oidcVerifiableAlgorithms].sort(), [
    "ES256",
    "ES384",
    "ES512",
    "Ed25519",
    "EdDSA",
    "PS256",
    "PS384",
    "PS512",
    "RS256",
    "RS384",
    "RS512",
  ]);
});

test("every algorithm this server admits, it can actually verify with", async () => {
  for (const algorithm of oidcVerifiableAlgorithms) {
    const keys = await generateKeyPair(algorithm, { extractable: true });
    const jwk = {
      ...(await exportJWK(keys.publicKey)),
      alg: algorithm,
      kid: "one",
    };
    const token = await new SignJWT({ sub: "subject-one" })
      .setProtectedHeader({ alg: algorithm, kid: "one" })
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .sign(keys.privateKey);
    const served = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(Response.json({ keys: [jwk] }));
    try {
      const authentication = await oidcAuthentication(
        { ...config, algorithms: [algorithm] },
        () =>
          Promise.resolve(
            Response.json({
              issuer: config.issuer,
              jwks_uri: "https://accounts.example.test/jwks",
            }),
          ),
      );
      const found = await authentication.authenticateBearer(token);
      assert.equal(found.authenticated, "Bearer", algorithm);
    } finally {
      globalThis.fetch = served;
    }
  }
});

/**
 * Every listed code has a test that drives that failure and reddens when the
 * code is dropped; nothing drives an unlisted one, so this is what stands
 * between the list and an addition that would quietly answer a server's own
 * failure as the caller's.
 */
test("the failures counted as the token's are exactly these", () => {
  assert.deepEqual([...oidcInvalidTokenCodes].sort(), [
    "ERR_JOSE_ALG_NOT_ALLOWED",
    "ERR_JWKS_MULTIPLE_MATCHING_KEYS",
    "ERR_JWKS_NO_MATCHING_KEY",
    "ERR_JWS_INVALID",
    "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
    "ERR_JWT_CLAIM_VALIDATION_FAILED",
    "ERR_JWT_EXPIRED",
    "ERR_JWT_INVALID",
  ]);
});

test("a failure this server does not recognise is its own, not the token's", async () => {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const token = await new SignJWT({ sub: "subject-one" })
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .sign(keys.privateKey);
  const found = await verifiedAgainst(
    [{ kty: "RSA", kid: "one", alg: "RS256", e: "AQAB" }],
    token,
  );
  assert.equal(found.authenticated, "AuthorityUnavailable");
});

const formerAudience = "https://old.example/api";

/** What a token for `audience` resolves to under `formerAudiences`. */
async function decidedFor(
  audience: string | string[],
  formerAudiences: readonly string[] | undefined,
) {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const jwk = {
    ...(await exportJWK(keys.publicKey)),
    alg: "RS256",
    kid: "one",
  };
  const token = await new SignJWT({ sub: "subject-one" })
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(config.issuer)
    .setAudience(audience)
    .sign(keys.privateKey);
  const served = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json({ keys: [jwk] }));
  try {
    const authentication = await oidcAuthentication(
      formerAudiences === undefined ? config : { ...config, formerAudiences },
      () =>
        Promise.resolve(
          Response.json({
            issuer: config.issuer,
            jwks_uri: "https://accounts.example.test/jwks",
          }),
        ),
    );
    return await authentication.authenticateBearer(token);
  } finally {
    globalThis.fetch = served;
  }
}

test("a token for a former audience names the principal a current one does", async () => {
  const current = await decidedFor(config.audience, [formerAudience]);
  const former = await decidedFor(formerAudience, [formerAudience]);
  assert.equal(current.authenticated, "Bearer");
  assert.equal(former.authenticated, "Bearer");
  assert.equal(
    former.authenticated === "Bearer" ? former.bearer.principal : undefined,
    `${String(config.issuer.length)}:${config.issuer}subject-one`,
  );
  assert.equal(
    current.authenticated === "Bearer" ? current.bearer.principal : undefined,
    former.authenticated === "Bearer" ? former.bearer.principal : undefined,
  );
  const third = await decidedFor("https://third.example/api", [formerAudience]);
  assert.equal(third.authenticated, "InvalidToken");
});

test("only a token naming a former audience and not the current one says it was accepted through a former audience", async () => {
  for (const [audience, viaFormer] of [
    [formerAudience, true],
    [[formerAudience, "https://third.example/api"], true],
    [config.audience, undefined],
    [[config.audience, formerAudience], undefined],
  ] as const) {
    const found = await decidedFor(
      typeof audience === "string" ? audience : [...audience],
      [formerAudience],
    );
    assert.equal(found.authenticated, "Bearer", String(audience));
    assert.equal(
      found.authenticated === "Bearer"
        ? found.bearer.viaFormerAudience
        : "unauthenticated",
      viaFormer,
      String(audience),
    );
  }
  const unconfigured = await decidedFor(config.audience, undefined);
  assert.equal(
    unconfigured.authenticated === "Bearer"
      ? unconfigured.bearer.viaFormerAudience
      : "unauthenticated",
    undefined,
  );
});

test("a former audience is accepted only where it is configured", async () => {
  for (const formerAudiences of [undefined, []]) {
    const found = await decidedFor(formerAudience, formerAudiences);
    assert.equal(found.authenticated, "InvalidToken");
  }
});

test("a former audience that is empty or the audience itself is refused", () => {
  assert.throws(
    () => oidcConfigurationChecked({ ...config, formerAudiences: [""] }),
    /former audience is empty/u,
  );
  assert.throws(
    () =>
      oidcConfigurationChecked({
        ...config,
        formerAudiences: [formerAudience, config.audience],
      }),
    /former audience is the audience itself/u,
  );
});

test("former audiences are read as a trimmed list, and an empty entry refuses", () => {
  for (const unset of [undefined, "", "  "])
    assert.deepEqual(oidcFormerAudiencesRead(unset), {
      read: "Audiences",
      audiences: [],
    });
  assert.deepEqual(oidcFormerAudiencesRead("a, b"), {
    read: "Audiences",
    audiences: ["a", "b"],
  });
  for (const refused of ["a,,b", "a,", ",a", "a, ,b"])
    assert.equal(oidcFormerAudiencesRead(refused).read, "Refused", refused);
});
