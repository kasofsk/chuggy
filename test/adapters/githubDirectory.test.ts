/**
 * What GitHub tells this app about itself, about its installation on one
 * account, and about what an installation grants.
 *
 * THE SECOND READ OF THE APP MAKES NO REQUEST, which is the whole point of
 * holding it: a route every authenticated reader may call would otherwise spend
 * this deployment's rate limit once per caller. The recorded calls are what
 * proves it, so an implementation that cached the value and asked anyway fails
 * here.
 *
 * AN OUTAGE IS NOT HELD. A process that could not reach the forge once must ask
 * again, so the case that observes the hold also observes that a failure was
 * not the thing held.
 *
 * THE INSTALLATION OF ANOTHER APP IS THE ONE THAT LOOKS FINE. The forge answers
 * 200 with a complete installation whose `app_id` is somebody else's, which is
 * the only way the second term of that comparison can be shown to matter.
 * Which account it stands on is the interpreter's to compare, so the account's
 * number is read and answered rather than judged here.
 *
 * THE APP'S PERMISSIONS ARE ASKED FOR AT EVERY COMPARISON, and the case that
 * compares twice answers the second with a set the app added to, so a held set
 * would answer the first comparison again.
 *
 * THE PAGING IS DRIVEN BY WHAT THE FORGE SAYS AND BY THE BOUND, and the two are
 * asserted apart: a listing that ends because a short page arrived, one that
 * ends because the bound was reached, and one whose total exceeds what was
 * collected are three different cases.
 */

import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

import { jwtVerify } from "jose";

import {
  githubApps,
  githubInstallationDirectory,
} from "../../src/adapters/forge/githubApp.ts";
import { githubInstallationRepositories } from "../../src/adapters/forge/githubInstallationRepositories.ts";
import { githubInstallationTokens } from "../../src/adapters/forge/githubInstallationTokens.ts";
import {
  asForgeAccount,
  asForgeAccountId,
  asForgeApp,
  asForgeId,
  asForgeInstallationId,
  asForgeInstallationToken,
  type ForgeInstallation,
  type ForgeInstallationTokens,
  type ForgeTokenMinted,
  type ForgeTokenRequest,
} from "../../src/interpreter/forgeInstallation.ts";
import {
  fixtureForge,
  fixtureGrantingForge,
  type ForgeRecorder,
} from "./forgeFixtures.ts";

const fixtureAppId = "4708055";
const fixtureApiUrl = "https://forge.invalid";
const fixtureInstallationId = asForgeInstallationId("156333284");
const fixtureToken = "ghs-listing-w7e8r9";

/** The app's key pair, generated once because generating one is the slow part. */
const fixtureKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });

const fixtureInstallation: ForgeInstallation = {
  forge: asForgeId("github"),
  app: asForgeApp("portal"),
  account: asForgeAccount("kasofsk"),
  installationId: fixtureInstallationId,
};

function fixtureKeyFile(t: TestContext): string {
  const root = mkdtempSync(join(tmpdir(), "chuggy-directory-key-"));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const path = join(root, "app.pem");
  writeFileSync(
    path,
    fixtureKeyPair.privateKey.export({ type: "pkcs1", format: "pem" }),
  );
  return path;
}

function fixtureAppOptions(t: TestContext, recorder: ForgeRecorder) {
  return {
    fetch: recorder.requestFetch,
    apiUrl: fixtureApiUrl,
    appId: fixtureAppId,
    privateKeyPath: fixtureKeyFile(t),
  };
}

function fixtureAnswer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

/** The app as the forge describes it, with whichever address the case is about. */
function fixtureApp(htmlUrl: string): Response {
  return fixtureAnswer(200, {
    id: Number(fixtureAppId),
    slug: "chuggy-portal",
    html_url: htmlUrl,
    client_id: "Iv1.portal",
  });
}

/** One account's installation as the forge describes it, under whichever app the case is about. */
function fixtureInstallationAnswer(appId: string): Response {
  return fixtureAnswer(200, {
    id: Number(fixtureInstallationId),
    app_id: Number(appId),
    account: { login: "kasofsk", id: 500, type: "Organization" },
  });
}

const fixtureOrganization = {
  account: asForgeAccount("kasofsk"),
  accountKind: "Organization",
} as const;

/**
 * How many rows a full page holds, which is what tells the adapter to ask for
 * another. It is the adapter's own page size, and a case naming fewer would
 * observe a short page rather than the paging.
 */
const fixturePageSize = 100;

/** The number of the account the fixture installation's repositories stand on. */
const fixtureOwnerId = 1342004;

/** One page of a listing: `count` rows named apart, out of `total` in all. */
function fixturePage(
  from: number,
  count: number,
  total: number,
  selection = "selected",
): Response {
  return fixtureAnswer(200, {
    total_count: total,
    repository_selection: selection,
    repositories: Array.from({ length: count }, (_row, index) => ({
      id: 1296268 + from + index,
      owner: { id: fixtureOwnerId },
      name: `repo-${String(from + index)}`,
      full_name: `kasofsk/repo-${String(from + index)}`,
      clone_url: `https://github.com/kasofsk/repo-${String(from + index)}.git`,
      default_branch: "main",
      private: false,
    })),
  });
}

/** The mint the listing pages under, recording what it was asked for. */
function fixtureTokens(
  minted: ForgeTokenMinted,
  asked: ForgeTokenRequest[] = [],
): ForgeInstallationTokens {
  return {
    mint: (request) => {
      asked.push(request);
      return Promise.resolve(minted);
    },
  };
}

const fixtureGranted: ForgeTokenMinted = {
  minted: "Token",
  token: asForgeInstallationToken(fixtureToken),
  expiresAtMs: 4_102_444_800_000,
};

test("the app is read once and then answered from memory", async (t) => {
  const recorder = fixtureForge([
    fixtureApp("https://github.com/apps/chuggy-portal"),
  ]);
  const apps = githubApps(fixtureAppOptions(t, recorder));
  const first = await apps.app();
  assert.deepEqual(first, {
    described: "App",
    app: {
      id: fixtureAppId,
      slug: "chuggy-portal",
      clientId: "Iv1.portal",
      installUrl: "https://github.com/apps/chuggy-portal/installations/new",
      authorizeUrl: "https://github.com/login/oauth/authorize",
    },
  });
  assert.deepEqual(await apps.app(), first);
  assert.equal(recorder.calls.length, 1);
  assert.equal(recorder.calls[0]?.url, `${fixtureApiUrl}/app`);
  assert.equal(recorder.calls[0]?.method, "GET");
});

test("an outage is not what is held, so the next read asks again", async (t) => {
  const recorder = fixtureForge([
    fixtureAnswer(500, {}),
    fixtureApp("https://github.com/apps/chuggy-portal"),
  ]);
  const apps = githubApps(fixtureAppOptions(t, recorder));
  assert.deepEqual(await apps.app(), { described: "Unavailable" });
  assert.equal((await apps.app()).described, "App");
  assert.equal(recorder.calls.length, 2);
});

test("an app address the install path cannot be built on is an outage", async (t) => {
  const recorder = fixtureForge([fixtureApp("not a url")]);
  const apps = githubApps(fixtureAppOptions(t, recorder));
  assert.deepEqual(await apps.app(), { described: "Unavailable" });
});

test("an app without a client to authorize is an outage", async (t) => {
  const recorder = fixtureForge([
    fixtureAnswer(200, {
      id: Number(fixtureAppId),
      slug: "chuggy-portal",
      html_url: "https://github.com/apps/chuggy-portal",
    }),
  ]);
  const apps = githubApps(fixtureAppOptions(t, recorder));
  assert.deepEqual(await apps.app(), { described: "Unavailable" });
});

test("an account's installation of this app is read, and one of another is missing", async (t) => {
  const ours = fixtureForge([fixtureInstallationAnswer(fixtureAppId)]);
  assert.deepEqual(
    await githubInstallationDirectory(
      fixtureAppOptions(t, ours),
    ).accountInstallation(fixtureOrganization),
    {
      read: "Installation",
      installationId: fixtureInstallationId,
      accountId: asForgeAccountId("500"),
    },
  );
  assert.equal(
    ours.calls[0]?.url,
    `${fixtureApiUrl}/orgs/kasofsk/installation`,
  );
  const theirs = fixtureForge([fixtureInstallationAnswer("999999")]);
  assert.deepEqual(
    await githubInstallationDirectory(
      fixtureAppOptions(t, theirs),
    ).accountInstallation(fixtureOrganization),
    { read: "Missing" },
  );
});

test("a personal account's installation is asked for among users", async (t) => {
  const personal = fixtureForge([fixtureInstallationAnswer(fixtureAppId)]);
  await githubInstallationDirectory(
    fixtureAppOptions(t, personal),
  ).accountInstallation({
    account: asForgeAccount("geoff"),
    accountKind: "User",
  });
  assert.equal(
    personal.calls[0]?.url,
    `${fixtureApiUrl}/users/geoff/installation`,
  );
  assert.match(
    personal.calls[0]?.headers["authorization"] ?? "",
    /^Bearer [^.]+\.[^.]+\.[^.]+$/u,
  );
});

test("an account without the app is missing and an outage is not", async (t) => {
  const absent = fixtureForge([fixtureAnswer(404, {})]);
  assert.deepEqual(
    await githubInstallationDirectory(
      fixtureAppOptions(t, absent),
    ).accountInstallation(fixtureOrganization),
    { read: "Missing" },
  );
  const down = fixtureForge([fixtureAnswer(503, {})]);
  assert.deepEqual(
    await githubInstallationDirectory(
      fixtureAppOptions(t, down),
    ).accountInstallation(fixtureOrganization),
    { read: "Unavailable" },
  );
  const throttled = fixtureForge([
    new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
      status: 403,
      headers: { "x-ratelimit-remaining": "0" },
    }),
  ]);
  assert.deepEqual(
    await githubInstallationDirectory(
      fixtureAppOptions(t, throttled),
    ).accountInstallation(fixtureOrganization),
    { read: "Unavailable" },
  );
  const unreadable = fixtureForge([
    fixtureAnswer(200, { app_id: Number(fixtureAppId) }),
  ]);
  assert.deepEqual(
    await githubInstallationDirectory(
      fixtureAppOptions(t, unreadable),
    ).accountInstallation(fixtureOrganization),
    { read: "Unavailable" },
  );
});

/** The forge's own page for the fixture installation. */
const fixtureSettingsUrl =
  "https://github.com/organizations/kasofsk/settings/installations/156333284";

/** The app's own permissions, as the forge answers `GET /app`. */
function fixtureAppPermissions(permissions: Record<string, string>): Response {
  return fixtureAnswer(200, {
    id: Number(fixtureAppId),
    slug: "chuggy-portal",
    permissions,
  });
}

/** One installation by its number, with what it has accepted. */
function fixtureInstallationPermissions(
  permissions: Record<string, string>,
  fields: Record<string, unknown> = {},
): Response {
  return fixtureAnswer(200, {
    id: Number(fixtureInstallationId),
    app_id: Number(fixtureAppId),
    html_url: fixtureSettingsUrl,
    permissions,
    ...fields,
  });
}

/** What comparing the fixture installation came to, against whatever the case scripted. */
async function fixturePermissionsRead(
  t: TestContext,
  answers: readonly (Response | Error)[],
) {
  const recorder = fixtureForge(answers);
  const read = await githubInstallationDirectory(
    fixtureAppOptions(t, recorder),
  ).installationPermissions(fixtureInstallationId);
  return { read, calls: recorder.calls };
}

const fixtureRequested = {
  contents: "write",
  workflows: "write",
  metadata: "read",
};

test("an installation granting less than its app asks is behind, beside its own page", async (t) => {
  const { read, calls } = await fixturePermissionsRead(t, [
    fixtureInstallationPermissions({ contents: "write", metadata: "read" }),
    fixtureAppPermissions(fixtureRequested),
  ]);
  assert.deepEqual(read, {
    read: "Permissions",
    permissions: "Behind",
    settingsUrl: fixtureSettingsUrl,
  });
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      `GET ${fixtureApiUrl}/app/installations/${fixtureInstallationId}`,
      `GET ${fixtureApiUrl}/app`,
    ],
  );
  assert.match(
    calls[0]?.headers["authorization"] ?? "",
    /^Bearer [^.]+\.[^.]+\.[^.]+$/u,
  );
});

test("every directory question is asked under the app's own key, claiming the app and no subject", async (t) => {
  const installation = fixtureForge([fixtureInstallationAnswer(fixtureAppId)]);
  await githubInstallationDirectory(
    fixtureAppOptions(t, installation),
  ).accountInstallation(fixtureOrganization);
  const { calls } = await fixturePermissionsRead(t, [
    fixtureInstallationPermissions(fixtureRequested),
    fixtureAppPermissions(fixtureRequested),
  ]);
  const presented = [...installation.calls, ...calls].map(
    (call) => call.headers["authorization"] ?? "",
  );
  assert.equal(presented.length, 3);
  for (const bearer of presented) {
    assert.ok(bearer.startsWith("Bearer "), "no app assertion was presented");
    const { payload } = await jwtVerify(
      bearer.slice("Bearer ".length),
      fixtureKeyPair.publicKey,
    );
    assert.equal(payload.iss, fixtureAppId);
    assert.equal(payload.sub, undefined);
  }
});

test("a permission held at a lower level than the app asks is behind", async (t) => {
  const { read } = await fixturePermissionsRead(t, [
    fixtureInstallationPermissions({
      contents: "write",
      workflows: "read",
      metadata: "read",
    }),
    fixtureAppPermissions(fixtureRequested),
  ]);
  assert.equal(read.read === "Permissions" && read.permissions, "Behind");
});

test("an installation holding every permission at its level or above is current", async (t) => {
  const { read } = await fixturePermissionsRead(t, [
    fixtureInstallationPermissions({
      contents: "admin",
      workflows: "write",
      metadata: "read",
      issues: "read",
    }),
    fixtureAppPermissions(fixtureRequested),
  ]);
  assert.deepEqual(read, {
    read: "Permissions",
    permissions: "Current",
    settingsUrl: fixtureSettingsUrl,
  });
});

test("the app's permissions are asked for again at the next comparison", async (t) => {
  const recorder = fixtureForge([
    fixtureInstallationPermissions({ contents: "write" }),
    fixtureAppPermissions({ contents: "write" }),
    fixtureInstallationPermissions({ contents: "write" }),
    fixtureAppPermissions({ contents: "write", workflows: "write" }),
  ]);
  const directory = githubInstallationDirectory(fixtureAppOptions(t, recorder));
  const first = await directory.installationPermissions(fixtureInstallationId);
  const second = await directory.installationPermissions(fixtureInstallationId);
  assert.equal(first.read === "Permissions" && first.permissions, "Current");
  assert.equal(second.read === "Permissions" && second.permissions, "Behind");
  assert.equal(recorder.calls.length, 4);
});

test("an installation the forge refuses, or another app's, is denied and asks nothing more", async (t) => {
  for (const refusal of [
    fixtureAnswer(404, { message: "Not Found" }),
    fixtureInstallationPermissions({}, { app_id: 999999 }),
  ]) {
    const { read, calls } = await fixturePermissionsRead(t, [
      refusal,
      fixtureAppPermissions(fixtureRequested),
    ]);
    assert.deepEqual(read, { read: "Denied" });
    assert.equal(calls.length, 1);
  }
});

test("an installation the forge could not answer is an outage and never behind or current", async (t) => {
  for (const outage of [
    new Error("connection reset"),
    fixtureAnswer(503, {}),
    new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
      status: 403,
      headers: { "x-ratelimit-remaining": "0" },
    }),
  ]) {
    const { read } = await fixturePermissionsRead(t, [
      outage,
      fixtureAppPermissions(fixtureRequested),
    ]);
    assert.deepEqual(read, { read: "Unavailable" });
  }
});

test("an installation answered in a shape this side cannot read is an outage", async (t) => {
  for (const unreadable of [
    fixtureAnswer(200, { app_id: Number(fixtureAppId) }),
    fixtureInstallationPermissions({ contents: "owner" }),
    fixtureInstallationPermissions({}, { html_url: "javascript:alert(1)" }),
    fixtureInstallationPermissions(
      {},
      { html_url: "https://user:secret@github.com/settings/installations/1" },
    ),
  ]) {
    const { read } = await fixturePermissionsRead(t, [
      unreadable,
      fixtureAppPermissions(fixtureRequested),
    ]);
    assert.deepEqual(read, { read: "Unavailable" });
  }
});

test("an app whose own permissions could not be read is an outage, refused or not", async (t) => {
  for (const failing of [
    fixtureAnswer(500, {}),
    fixtureAnswer(401, { message: "Bad credentials" }),
    fixtureAnswer(200, { id: Number(fixtureAppId) }),
    new Error("connection reset"),
  ]) {
    const { read } = await fixturePermissionsRead(t, [
      fixtureInstallationPermissions(fixtureRequested),
      failing,
    ]);
    assert.deepEqual(read, { read: "Unavailable" });
  }
});

test("the listing mints for the whole installation, unheld, and names no repository", async () => {
  const asked: ForgeTokenRequest[] = [];
  const recorder = fixtureForge([fixturePage(1, 2, 2)]);
  const read = await githubInstallationRepositories({
    fetch: recorder.requestFetch,
    apiUrl: fixtureApiUrl,
    tokens: fixtureTokens(fixtureGranted, asked),
  }).repositories(fixtureInstallation);
  assert.equal(read.read, "Repositories");
  assert.deepEqual(asked, [
    { installation: fixtureInstallation, permissions: "read", unheld: true },
  ]);
  assert.equal(
    recorder.calls[0]?.headers["authorization"],
    `Bearer ${fixtureToken}`,
  );
  assert.equal(
    recorder.calls[0]?.url,
    `${fixtureApiUrl}/installation/repositories?per_page=100&page=1`,
  );
});

/**
 * The listing and the mint it pages under are both the real adapters here: the
 * listing asking for an unheld mint and the mint honouring it are two halves,
 * and a double standing in for either would pass with the other one missing.
 */
test("a repository granted after one listing is in the next", async (t) => {
  const forge = fixtureGrantingForge(fixtureInstallation.account);
  forge.grant("chuggy");
  const listing = githubInstallationRepositories({
    fetch: forge.requestFetch,
    apiUrl: fixtureApiUrl,
    tokens: githubInstallationTokens(fixtureAppOptions(t, forge)),
  });
  const listed = async (): Promise<readonly string[] | string> => {
    const read = await listing.repositories(fixtureInstallation);
    return read.read === "Repositories"
      ? read.repositories.map((repository) => repository.fullName)
      : read.read;
  };
  const before = await listed();
  forge.grant("chuggy-rehearsal");
  assert.deepEqual(
    [before, await listed()],
    [["kasofsk/chuggy"], ["kasofsk/chuggy", "kasofsk/chuggy-rehearsal"]],
  );
});

test("a short page ends the listing and the clone address is the identity", async () => {
  const recorder = fixtureForge([fixturePage(1, 2, 2)]);
  const read = await githubInstallationRepositories({
    fetch: recorder.requestFetch,
    apiUrl: fixtureApiUrl,
    tokens: fixtureTokens(fixtureGranted),
  }).repositories(fixtureInstallation);
  assert.deepEqual(read, {
    read: "Repositories",
    truncated: false,
    selection: "Selected",
    accountId: String(fixtureOwnerId),
    repositories: [
      {
        id: "1296269",
        name: "repo-1",
        fullName: "kasofsk/repo-1",
        url: "https://github.com/kasofsk/repo-1.git",
        defaultBranch: "main",
        private: false,
      },
      {
        id: "1296270",
        name: "repo-2",
        fullName: "kasofsk/repo-2",
        url: "https://github.com/kasofsk/repo-2.git",
        defaultBranch: "main",
        private: false,
      },
    ],
  });
  assert.equal(recorder.calls.length, 1);
});

test("an installation given every repository says so, and one listing none names no account", async () => {
  for (const [page, expected] of [
    [
      fixturePage(1, 1, 1, "all"),
      { selection: "All", accountId: String(fixtureOwnerId) },
    ],
    [fixturePage(1, 0, 0, "selected"), { selection: "Selected" }],
  ] as const) {
    const read = await githubInstallationRepositories({
      fetch: fixtureForge([page]).requestFetch,
      apiUrl: fixtureApiUrl,
      tokens: fixtureTokens(fixtureGranted),
    }).repositories(fixtureInstallation);
    assert.equal(read.read, "Repositories");
    if (read.read !== "Repositories") return;
    assert.deepEqual(
      {
        selection: read.selection,
        ...(read.accountId === undefined ? {} : { accountId: read.accountId }),
      },
      expected,
    );
  }
});

test("a listing naming no selection, or two owners, is an outage", async () => {
  const twoOwners = fixtureAnswer(200, {
    total_count: 2,
    repository_selection: "selected",
    repositories: [1, 2].map((owner) => ({
      id: owner,
      owner: { id: owner },
      name: `repo-${String(owner)}`,
      full_name: `kasofsk/repo-${String(owner)}`,
      clone_url: `https://github.com/kasofsk/repo-${String(owner)}.git`,
      default_branch: "main",
      private: false,
    })),
  });
  const unselected = fixtureAnswer(200, { total_count: 0, repositories: [] });
  for (const answered of [twoOwners, unselected])
    assert.deepEqual(
      await githubInstallationRepositories({
        fetch: fixtureForge([answered]).requestFetch,
        apiUrl: fixtureApiUrl,
        tokens: fixtureTokens(fixtureGranted),
      }).repositories(fixtureInstallation),
      { read: "Unavailable" },
    );
});

test("a full page is followed by the next, and the bound stops the paging", async () => {
  const recorder = fixtureForge([
    fixturePage(1, fixturePageSize, 400),
    fixturePage(101, fixturePageSize, 400),
    fixturePage(201, fixturePageSize, 400),
    fixturePage(301, fixturePageSize, 400),
  ]);
  const read = await githubInstallationRepositories({
    fetch: recorder.requestFetch,
    apiUrl: fixtureApiUrl,
    tokens: fixtureTokens(fixtureGranted),
    repositoriesMax: 250,
  }).repositories(fixtureInstallation);
  assert.equal(read.read === "Repositories" && read.repositories.length, 250);
  assert.equal(read.read === "Repositories" && read.truncated, true);
  assert.equal(recorder.calls.length, 3);
  assert.equal(
    recorder.calls[1]?.url,
    `${fixtureApiUrl}/installation/repositories?per_page=100&page=2`,
  );
});

test("a listing that is all of it is not truncated even at the bound", async () => {
  const recorder = fixtureForge([fixturePage(1, 2, 2)]);
  const read = await githubInstallationRepositories({
    fetch: recorder.requestFetch,
    apiUrl: fixtureApiUrl,
    tokens: fixtureTokens(fixtureGranted),
    repositoriesMax: 2,
  }).repositories(fixtureInstallation);
  assert.equal(read.read === "Repositories" && read.truncated, false);
});

test("a refused mint is denied and an unreachable forge is not", async () => {
  const denied = fixtureForge([]);
  assert.deepEqual(
    await githubInstallationRepositories({
      fetch: denied.requestFetch,
      apiUrl: fixtureApiUrl,
      tokens: fixtureTokens({ minted: "Denied" }),
    }).repositories(fixtureInstallation),
    { read: "Denied" },
  );
  assert.deepEqual(denied.calls, []);
  const down = fixtureForge([]);
  assert.deepEqual(
    await githubInstallationRepositories({
      fetch: down.requestFetch,
      apiUrl: fixtureApiUrl,
      tokens: fixtureTokens({ minted: "Unavailable" }),
    }).repositories(fixtureInstallation),
    { read: "Unavailable" },
  );
});

test("an installation the forge refuses mid-listing is denied and a fault is not", async () => {
  const refused = fixtureForge([
    fixturePage(1, fixturePageSize, 400),
    fixtureAnswer(403, {}),
  ]);
  assert.deepEqual(
    await githubInstallationRepositories({
      fetch: refused.requestFetch,
      apiUrl: fixtureApiUrl,
      tokens: fixtureTokens(fixtureGranted),
      repositoriesMax: 250,
    }).repositories(fixtureInstallation),
    { read: "Denied" },
  );
  const broken = fixtureForge([fixtureAnswer(200, { total_count: "many" })]);
  assert.deepEqual(
    await githubInstallationRepositories({
      fetch: broken.requestFetch,
      apiUrl: fixtureApiUrl,
      tokens: fixtureTokens(fixtureGranted),
    }).repositories(fixtureInstallation),
    { read: "Unavailable" },
  );
});
