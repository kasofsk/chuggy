import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { planeRootRan } from "./harness.ts";

const keyDirectory = mkdtempSync(join(tmpdir(), "access-plane-key-"));
after(() => {
  rmSync(keyDirectory, { recursive: true, force: true });
});
const keyFile = join(keyDirectory, "key");
writeFileSync(keyFile, "access-plane-key\n");

const required: Readonly<Record<string, string>> = {
  CHUG_ACCESS_PLANE_OIDC_ISSUER: "https://issuer.invalid",
  CHUG_ACCESS_PLANE_OIDC_AUDIENCE: "chuggy",
  CHUG_ACCESS_PLANE_OIDC_ALGORITHMS: "RS256",
  CHUG_ACCESS_PLANE_SPICEDB_ENDPOINT: "127.0.0.1:1",
  CHUG_ACCESS_PLANE_SPICEDB_KEY_FILE: keyFile,
};

function ran(argv: readonly string[], named: Readonly<Record<string, string>>) {
  return planeRootRan("CHUG_ACCESS_PLANE_", argv, named);
}

test("a start missing any required variable is refused naming it, before the issuer is asked", async () => {
  for (const missing of Object.keys(required)) {
    const named = Object.fromEntries(
      Object.entries(required).filter(([name]) => name !== missing),
    );
    const answered = await ran(["src/roots/accessPlane.ts"], named);
    assert.equal(answered.code, 1, missing);
    assert.equal(answered.stderr, `access plane: ${missing} is required\n`);
  }
});

const composed = `
  const { accessPlaneEnvironment, accessPlaneComposed } = await import('./src/roots/accessPlane.ts');
  const app = accessPlaneComposed(accessPlaneEnvironment(), {
    authenticateBearer: () => Promise.resolve({ authenticated: 'InvalidToken' }),
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const at = 'http://127.0.0.1:' + String(app.server.address().port);
  const live = await fetch(at + '/health/live');
  const people = await fetch(at + '/access/v1/tenants/acme/people', {
    headers: { authorization: 'Bearer forged' },
  });
  process.stdout.write(JSON.stringify([live.status, await live.json(), people.status]));
  await app.close();
`;

test("composed with a double for the authentication, the root serves its probe and its routes", async () => {
  const answered = await ran(
    ["--input-type=module", "--eval", composed],
    required,
  );
  assert.equal(answered.code, 0, answered.stderr);
  assert.deepEqual(JSON.parse(answered.stdout), [200, { status: "live" }, 401]);
});

const tokenOffered = `
  const { accessPlaneEnvironment, accessPlaneComposed } = await import('./src/roots/accessPlane.ts');
  const { oidcAuthentication } = await import('./src/adapters/http/oidc.ts');
  const { accessTokenPrefix } = await import('./src/contract/accessToken.ts');
  const environment = accessPlaneEnvironment();
  const fetched = [];
  const authentication = await oidcAuthentication(environment.oidc, async (url) => {
    fetched.push(String(url));
    return Response.json({
      issuer: environment.oidc.issuer,
      jwks_uri: 'https://issuer.invalid/jwks',
    });
  });
  const app = accessPlaneComposed(environment, authentication);
  const answered = [];
  for (const bearer of [accessTokenPrefix + 'k'.repeat(43), 'forged']) {
    const reply = await app.inject({
      url: '/access/v1/tenants/acme/people',
      headers: { authorization: 'Bearer ' + bearer },
    });
    answered.push([reply.statusCode, reply.headers['www-authenticate'], reply.json()]);
  }
  process.stdout.write(JSON.stringify({ answered, fetched: fetched.length }));
  await app.close();
`;

test("an access token on the access plane is refused as any bearer that is not a JWS is", async () => {
  const answered = await ran(["--input-type=module", "--eval", tokenOffered], {
    ...required,
    CHUG_ACCESS_PLANE_OIDC_ISSUER: "https://issuer.invalid",
  });
  assert.equal(answered.code, 0, answered.stderr);
  const read = JSON.parse(answered.stdout) as {
    readonly answered: readonly [unknown, unknown];
    readonly fetched: number;
  };
  const [token, forged] = read.answered;
  assert.deepEqual(token, forged);
  assert.deepEqual((token as readonly unknown[]).slice(0, 2), [
    401,
    'Bearer error="invalid_token"',
  ]);
  assert.equal(read.fetched, 1, "only the discovery was fetched");
});

const invited = `
  const { accessPlaneEnvironment, accessPlaneComposed } = await import('./src/roots/accessPlane.ts');
  const { oidcPrincipal } = await import('./src/interpreter/principal.ts');
  const app = accessPlaneComposed(accessPlaneEnvironment(), {
    authenticateBearer: () => Promise.resolve({
      authenticated: 'Bearer',
      bearer: { principal: oidcPrincipal('https://issuer.invalid', 'alice') },
    }),
  });
  const answered = await app.inject({
    method: 'POST',
    url: '/access/v1/tenants/acme/invitations',
    headers: { authorization: 'Bearer alice', 'content-type': 'application/vnd.chuggy.v1+json' },
    payload: JSON.stringify({ github: 'octo-cat', email: 'octo@example.com', role: 'Member' }),
  });
  process.stdout.write(JSON.stringify([answered.statusCode, answered.json()]));
  await app.close();
`;

test("with no directory address the root starts and answers an invitation as not configured", async () => {
  const answered = await ran(
    ["--input-type=module", "--eval", invited],
    required,
  );
  assert.equal(answered.code, 0, answered.stderr);
  assert.deepEqual(JSON.parse(answered.stdout), [
    404,
    {
      error: {
        code: "InvitationNotConfigured",
        message: "This deployment invites nobody.",
      },
    },
  ]);
});

test("a directory address that is not HTTP is refused naming it", async () => {
  const answered = await ran(["src/roots/accessPlane.ts"], {
    ...required,
    CHUG_ACCESS_PLANE_KRATOS_ADMIN_URL: "ftp://kratos.invalid/",
  });
  assert.equal(answered.code, 1);
  assert.equal(
    answered.stderr,
    "access plane: directory admin URL must be HTTP or HTTPS\n",
  );
});

const codeAsked = `
  const { accessPlaneEnvironment, accessPlaneComposed } = await import('./src/roots/accessPlane.ts');
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return Response.json([]);
  };
  const app = accessPlaneComposed(accessPlaneEnvironment(), {
    authenticateBearer: () => Promise.resolve({ authenticated: 'InvalidToken' }),
  });
  const answered = await app.inject({
    method: 'POST',
    url: '/hooks/v1/code',
    headers: { 'content-type': 'application/json' },
    payload: JSON.stringify({ address: 'victim@x.com' }),
  });
  process.stdout.write(JSON.stringify([answered.statusCode, fetched]));
  await app.close();
`;

test("the root asks the directory it is named about an emailed code, and with none named answers unavailable", async () => {
  const argv = ["--input-type=module", "--eval", codeAsked];
  const [named, unnamed] = await Promise.all([
    ran(argv, {
      ...required,
      CHUG_ACCESS_PLANE_KRATOS_ADMIN_URL: "http://kratos.invalid:4434/",
    }),
    ran(argv, required),
  ]);
  assert.equal(named.code, 0, named.stderr);
  assert.deepEqual(JSON.parse(named.stdout), [
    204,
    [
      "http://kratos.invalid:4434/admin/courier/messages?recipient=victim%40x.com&page_size=21",
    ],
  ]);
  assert.equal(unnamed.code, 0, unnamed.stderr);
  assert.deepEqual(JSON.parse(unnamed.stdout), [503, []]);
});
