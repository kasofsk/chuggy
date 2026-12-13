/**
 * The pool plane's root: what it says about the former audiences and former
 * image hosts when it cannot start under them.
 *
 * IT IS DRIVEN AS A PROCESS BECAUSE NOTHING MAY IMPORT ONE, and every case is
 * refused before the issuer or the database is reached.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { planeRootRan } from "./harness.ts";

/** The variables the root reads before the former image hosts, each naming nothing that answers. */
const required: Readonly<Record<string, string>> = {
  CHUG_POOL_PLANE_OIDC_ISSUER: "https://issuer.invalid",
  CHUG_POOL_PLANE_OIDC_AUDIENCE: "chuggy",
  CHUG_POOL_PLANE_OIDC_ALGORITHMS: "RS256",
};

const formerHosts = JSON.stringify({
  "registry.invalid": "registry.former.invalid",
});

/** The root run to its end with no pool plane variable but `named` beside `required`. */
function ran(named: Readonly<Record<string, string>>) {
  return planeRootRan("CHUG_POOL_PLANE_", ["src/roots/poolPlane.ts"], {
    ...required,
    ...named,
  });
}

test("former audiences named without former image hosts, or the reverse, refuse the start naming both", async () => {
  const audiencesAlone = await ran({
    CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES: "chuggy-old",
  });
  assert.equal(audiencesAlone.code, 1);
  assert.equal(
    audiencesAlone.stderr,
    "pool plane: CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES is set without CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS\n",
  );
  for (const audiences of [undefined, ""]) {
    const hostsAlone = await ran({
      CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS: formerHosts,
      ...(audiences === undefined
        ? {}
        : { CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES: audiences }),
    });
    assert.equal(hostsAlone.code, 1, String(audiences));
    assert.equal(
      hostsAlone.stderr,
      "pool plane: CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS is set without CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES\n",
      String(audiences),
    );
  }
});

test("malformed former image hosts refuse the start as malformed image hosts do", async () => {
  for (const [text, why] of [
    ["", "is not JSON"],
    ["[]", "is not an object"],
    [
      JSON.stringify({ "registry.invalid": 1 }),
      "publishes registry.invalid as no host",
    ],
  ] as const) {
    const answered = await ran({
      CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES: "chuggy-old",
      CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS: text,
    });
    assert.equal(answered.code, 1, text);
    assert.equal(
      answered.stderr,
      `pool plane: CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS ${why}\n`,
      text,
    );
  }
});
