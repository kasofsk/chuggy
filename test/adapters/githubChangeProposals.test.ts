/**
 * The GitHub proposal adapter against a recording forge: the one request a
 * create makes, the one a read makes, and what every way of not answering
 * comes to.
 *
 * NO REQUEST IS THE ASSERTION HALF THE TIME. A remote this forge does not
 * address, a head outside the branch namespace, a body that could never carry
 * the marker back and a credential the composition will not hand over are all
 * answered without reaching the network at all, and the recorder is what proves
 * it.
 *
 * THE SECRET IS A SENTINEL. The credential is a value no other fixture string
 * contains, so a case can assert it stands in exactly one header and in nothing
 * the adapter returns.
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  githubChangeProposals,
  githubChangeProposalsBranded,
  githubChangeProposalsDefaults,
  githubChangeProposalsPerPageMax,
  type GithubChangeProposalsHosts,
  type GithubMergeRefusal,
} from "../../src/adapters/forge/githubChangeProposals.ts";
import {
  allChangeProposalDequeues,
  allChangeProposalEnqueues,
  allChangeProposalMerges,
  allChangeProposalUpdates,
  asProposalQueueInstant,
  asProposalQueueWord,
  type ChangeProposalDequeued,
  type ChangeProposalEnqueued,
  type ChangeProposalQueueRead,
} from "../../src/interpreter/changeProposal.ts";
import {
  asChangeProposalRequestIdentity,
  asForgeBindingId,
  asForgeCredential,
  asForgeCredentialReference,
  asProposalDisplayUrl,
  asProposalMergeState,
  asProposalNumber,
  asProposalRemoteIdentity,
  changeProposalMergeRequest,
  changeProposalRequest,
  proposalBodyCharsMax,
  proposalTitleCharsMax,
  reconcileChangeProposal,
  type ChangeProposalEvidence,
  type ChangeProposalMerged,
  type ChangeProposalUpdated,
  type ChangeProposalMergeRequest,
  type ChangeProposalPort,
  type ChangeProposalReplied,
  type ChangeProposalRequest,
  type ForgeCredentialPort,
} from "../../src/interpreter/changeProposal.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
} from "../../src/interpreter/finalizer.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  proposalForgeMessageCharsMax,
  proposalMergeStateCharsMax,
} from "../../src/contract/http.ts";
import { fixtureForge, type ForgeRecorder } from "./forgeFixtures.ts";

/** The secret the fixture composition hands out, which must reach one header and nothing else. */
const fixtureSecret = "forge-secret-z9y8x7";

const fixtureForgeBinding = asForgeBindingId("forge-alpha");
const fixtureIdentity = asChangeProposalRequestIdentity("a".repeat(64));

/** The ticket's own work branch, as the forge names it and as a ref name holds it. */
const fixtureHeadBranch = "chuggy/footer-2026";
const fixtureHeadRef = asGitRefName(`refs/heads/${fixtureHeadBranch}`);
const fixtureHeadCommit = asGitObjectId("b".repeat(40));
const fixtureBaseCommit = asGitObjectId("c".repeat(40));
const fixtureRemote = "PR_kwDOnode17";
const fixtureNumber = 17;
const fixtureDisplayUrl = "https://github.com/kasofsk/chuggy/pull/17";

/** The code point no stored row holds, written as an escape so a fixture stays text. */
const fixtureNul = "\u0000";

/** The commit a merge of the fixture proposal leaves. */
const fixtureMergeCommit = asGitObjectId("f".repeat(40));

/** The moment this forge names a merge at, which is what tells a merged proposal from a closed one. */
const fixtureMergedAt = "2026-08-28T09:00:00Z";

/** Two commits no request names, so a case can tell an answered field from an echoed one. */
const fixtureAnsweredHeadCommit = asGitObjectId("d".repeat(40));
const fixtureAnsweredBaseCommit = asGitObjectId("e".repeat(40));

/** One request whose body carries its own marker, which is what a read can conclude. */
function fixtureRequest(
  overrides: Partial<ChangeProposalRequest> = {},
): ChangeProposalRequest {
  const marker = `chuggy-handoff:${fixtureIdentity}`;
  return {
    ...changeProposalRequest({
      binding: {
        forge: fixtureForgeBinding,
        credential: asForgeCredentialReference("forge-alpha-proposals"),
      },
      repository: asRepositoryId("https://github.com/kasofsk/chuggy"),
      partition: {
        tenant: asTenantId("tenant"),
        project: asProjectId("project"),
      },
      request: fixtureIdentity,
      headRef: fixtureHeadRef,
      headCommit: fixtureHeadCommit,
      baseRef: asGitRefName("refs/heads/main"),
      baseCommit: fixtureBaseCommit,
      title: "Publish the accepted revision",
      body: `One deterministic request.\n\n${marker}\n`,
    }),
    ...overrides,
  };
}

/** The composition's credential answer, one resolution for every binding. */
function fixtureCredentials(
  resolved: "Credential" | "Denied" | "Unavailable",
): ForgeCredentialPort {
  return {
    credential: () =>
      Promise.resolve(
        resolved === "Credential"
          ? {
              resolved: "Credential" as const,
              credential: asForgeCredential(fixtureSecret),
            }
          : { resolved },
      ),
  };
}

/**
 * The adapter over one recorder, every bound left at the value a deployment
 * gets by default and every merge refusal it reports kept in `refusals`.
 */
function fixtureReplying(
  recorder: ForgeRecorder,
  resolved: "Credential" | "Denied" | "Unavailable" = "Credential",
  responseBytesMax: number = githubChangeProposalsDefaults.responseBytesMax,
  refusals: GithubMergeRefusal[] = [],
): ChangeProposalPort {
  return githubChangeProposals({
    credentials: fixtureCredentials(resolved),
    fetch: recorder.requestFetch,
    responseBytesMax,
    mergeRefused: (refusal) => refusals.push(refusal),
  });
}

/** One answer with what the forge replied taken off, leaving the variant a case compares. */
function fixtureVariant<Answer extends object>(
  answer: ChangeProposalReplied<Answer>,
): Answer {
  const variant: {
    -readonly [Key in keyof typeof answer]: (typeof answer)[Key];
  } = { ...answer };
  delete variant.reply;
  return variant;
}

/** The adapter over one recorder answering variants alone, which is what every case not about the reply compares. */
function fixtureAdapter(
  recorder: ForgeRecorder,
  resolved: "Credential" | "Denied" | "Unavailable" = "Credential",
  responseBytesMax: number = githubChangeProposalsDefaults.responseBytesMax,
  refusals: GithubMergeRefusal[] = [],
): ChangeProposalPort {
  const port = fixtureReplying(recorder, resolved, responseBytesMax, refusals);
  return {
    create: async (request) => fixtureVariant(await port.create(request)),
    readByMarker: async (request) =>
      fixtureVariant(await port.readByMarker(request)),
    readByNumber: async (request) =>
      fixtureVariant(await port.readByNumber(request)),
    merge: async (request) => fixtureVariant(await port.merge(request)),
    updateBranch: async (request) =>
      fixtureVariant(await port.updateBranch(request)),
    readQueue: async (request) => fixtureVariant(await port.readQueue(request)),
    enqueue: async (request) => fixtureVariant(await port.enqueue(request)),
    dequeue: async (request) => fixtureVariant(await port.dequeue(request)),
  };
}

/** One pull request as this forge lists it, which every case narrows to what it is about. */
function fixtureListedPull(
  request: ChangeProposalRequest,
  overrides: Readonly<Record<string, unknown>> = {},
): Readonly<Record<string, unknown>> {
  return {
    node_id: fixtureRemote,
    number: fixtureNumber,
    html_url: fixtureDisplayUrl,
    title: request.title,
    body: request.body,
    state: "open",
    merged_at: null,
    head: { ref: fixtureHeadBranch, sha: fixtureHeadCommit },
    base: {
      ref: "main",
      sha: fixtureBaseCommit,
      repo: { full_name: "kasofsk/chuggy" },
    },
    ...overrides,
  };
}

/**
 * One pull request as this forge answers a create with, which is the whole
 * representation and so carries what the forge says about merging a proposal
 * nobody has asked it about yet.
 */
function fixturePull(
  request: ChangeProposalRequest,
  overrides: Readonly<Record<string, unknown>> = {},
): Readonly<Record<string, unknown>> {
  return fixtureListedPull(request, {
    mergeable: null,
    mergeable_state: "unknown",
    ...overrides,
  });
}

/**
 * One pull request as this forge reports it when a number addresses it, which
 * is the shape that carries what it says about merging.
 */
function fixtureNumberedPull(
  request: ChangeProposalRequest,
  overrides: Readonly<Record<string, unknown>> = {},
): Readonly<Record<string, unknown>> {
  return fixturePull(request, {
    mergeable: true,
    mergeable_state: "clean",
    ...overrides,
  });
}

function fixtureAnswer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function fixtureRefusal(
  status: number,
  headers: Record<string, string> = {},
): Response {
  return new Response("{}", { status, headers });
}

/** Whether the body of one answer was given back, which a refused read owes the connection. */
interface FixtureCancelled {
  value: boolean;
}

/** One answer whose body records having been cancelled and is never drawn on unless it is read. */
function fixtureWatchedAnswer(
  text: string,
  headers: Record<string, string>,
  cancelled: FixtureCancelled,
): Response {
  const body = new ReadableStream<Uint8Array>({
    pull: (controller) => {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
    cancel: () => {
      cancelled.value = true;
    },
  });
  return new Response(body, { status: 200, headers });
}

/** The evidence a forge answering with the fixture pull request stands for. */
function fixtureEvidence(
  request: ChangeProposalRequest,
): ChangeProposalEvidence {
  return {
    identity: {
      forge: fixtureForgeBinding,
      remote: asProposalRemoteIdentity(fixtureRemote),
      number: asProposalNumber(fixtureNumber),
    },
    repository: request.repository,
    marker: request.marker,
    head: request.head,
    base: request.base,
    title: request.title,
    body: request.body,
    status: "Open",
    url: asProposalDisplayUrl(fixtureDisplayUrl),
  };
}

test("a created proposal is asked for once, addressed and headed exactly", async () => {
  const request = fixtureRequest();
  const recorder = fixtureForge([fixtureAnswer(201, fixturePull(request))]);
  const created = await fixtureAdapter(recorder).create(request);
  assert.deepEqual(created, {
    created: "Created",
    evidence: {
      ...fixtureEvidence(request),
      mergeability: "Unknown",
      mergeState: asProposalMergeState("unknown"),
    },
  });
  assert.equal(recorder.calls.length, 1);
  const call = recorder.calls[0];
  assert.equal(call?.url, "https://api.github.com/repos/kasofsk/chuggy/pulls");
  assert.equal(call?.method, "POST");
  assert.deepEqual(call?.headers, {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${fixtureSecret}`,
    "user-agent": "chuggy-finalizer",
    "x-github-api-version": "2022-11-28",
    "content-type": "application/json",
  });
  assert.deepEqual(JSON.parse(call?.body ?? ""), {
    title: request.title,
    body: request.body,
    head: fixtureHeadBranch,
    base: "main",
  });
});

test("a proposal the forge says already exists is unsettled until it is read back", async () => {
  const request = fixtureRequest();
  const recorder = fixtureForge([
    fixtureAnswer(422, { message: "A pull request already exists." }),
    fixtureAnswer(200, [fixtureListedPull(request)]),
  ]);
  const adapter = fixtureAdapter(recorder);
  assert.deepEqual(await adapter.create(request), { created: "Ambiguous" });
  assert.deepEqual(await adapter.readByMarker(request), {
    read: "Found",
    evidence: fixtureEvidence(request),
  });
  assert.equal(recorder.calls.length, 2);
  assert.equal(
    recorder.calls[1]?.url,
    `https://api.github.com/repos/kasofsk/chuggy/pulls?state=all&head=kasofsk%3Achuggy%2Ffooter-2026&per_page=${String(githubChangeProposalsDefaults.proposalsPerReadMax)}`,
  );
  assert.equal(recorder.calls[1]?.method, "GET");
  assert.equal(recorder.calls[1]?.body, undefined);
});

test("a forge that refuses this caller denies and a spent allowance is an outage", async () => {
  const request = fixtureRequest();
  const denying = fixtureForge([fixtureRefusal(403), fixtureRefusal(404)]);
  const denied = fixtureAdapter(denying);
  assert.deepEqual(await denied.create(request), { created: "Denied" });
  assert.deepEqual(await denied.readByMarker(request), { read: "Denied" });
  const busy = fixtureForge([
    fixtureRefusal(403, { "x-ratelimit-remaining": "0" }),
    fixtureRefusal(429),
  ]);
  const limited = fixtureAdapter(busy);
  assert.deepEqual(await limited.create(request), { created: "Unavailable" });
  assert.deepEqual(await limited.readByMarker(request), {
    read: "Unavailable",
  });
});

test("a forge that failed or stopped leaves a create ambiguous and a read unavailable", async () => {
  const request = fixtureRequest();
  const answers: readonly (Response | Error)[] = [
    fixtureRefusal(500),
    new Error("the forge stopped"),
    new Response("{not json", { status: 200 }),
  ];
  for (const answer of answers) {
    const creating = fixtureForge([answer]);
    assert.deepEqual(await fixtureAdapter(creating).create(request), {
      created: "Ambiguous",
    });
    assert.equal(creating.calls.length, 1);
  }
  for (const answer of answers) {
    const reading = fixtureForge([answer]);
    assert.deepEqual(await fixtureAdapter(reading).readByMarker(request), {
      read: "Unavailable",
    });
  }
});

test("a read answers with the proposal carrying this request's marker and nothing else", async () => {
  const request = fixtureRequest();
  const foreign = fixtureListedPull(request, { body: "somebody else's work" });
  const recorder = fixtureForge([
    fixtureAnswer(200, [foreign, fixtureListedPull(request)]),
    fixtureAnswer(200, [foreign]),
    fixtureAnswer(200, []),
  ]);
  const adapter = fixtureAdapter(recorder);
  assert.deepEqual(await adapter.readByMarker(request), {
    read: "Found",
    evidence: fixtureEvidence(request),
  });
  assert.deepEqual(await adapter.readByMarker(request), { read: "Absent" });
  assert.deepEqual(await adapter.readByMarker(request), { read: "Absent" });
});

test("a page filled to the bound with no match is not an absence", async () => {
  const request = fixtureRequest();
  const foreign = fixtureListedPull(request, { body: "somebody else's work" });
  const page = Array.from(
    { length: githubChangeProposalsDefaults.proposalsPerReadMax },
    () => foreign,
  );
  const full = fixtureForge([fixtureAnswer(200, page)]);
  assert.deepEqual(await fixtureAdapter(full).readByMarker(request), {
    read: "Unavailable",
  });
  const room = fixtureForge([fixtureAnswer(200, page.slice(1))]);
  assert.deepEqual(await fixtureAdapter(room).readByMarker(request), {
    read: "Absent",
  });
});

test("a response past its byte bound is not read", async () => {
  const request = fixtureRequest();
  const wide = { title: "w".repeat(4_096) };
  const creating = fixtureForge([
    fixtureAnswer(201, fixturePull(request, wide)),
  ]);
  assert.deepEqual(
    await fixtureAdapter(creating, "Credential", 64).create(request),
    {
      created: "Ambiguous",
    },
  );
  const reading = fixtureForge([
    fixtureAnswer(200, [fixtureListedPull(request, wide)]),
  ]);
  assert.deepEqual(
    await fixtureAdapter(reading, "Credential", 64).readByMarker(request),
    { read: "Unavailable" },
  );
});

test("a remote this forge does not address is refused without a request", async () => {
  const remotes = [
    "platform-desires",
    "https://gitlab.invalid/kasofsk/chuggy",
    "https://github.com/kasofsk/chuggy/extra",
    "https://github.com/kasofsk",
    "http://github.com/kasofsk/chuggy",
  ];
  for (const remote of remotes) {
    const request = fixtureRequest({ repository: asRepositoryId(remote) });
    const recorder = fixtureForge([]);
    const adapter = fixtureAdapter(recorder);
    assert.deepEqual(await adapter.create(request), { created: "Denied" });
    assert.deepEqual(await adapter.readByMarker(request), { read: "Denied" });
    assert.equal(recorder.calls.length, 0);
  }
});

test("a head outside the branch namespace is refused without a request", async () => {
  const request = fixtureRequest({
    head: { ref: asGitRefName("refs/tags/v1"), commit: fixtureHeadCommit },
  });
  const recorder = fixtureForge([]);
  const adapter = fixtureAdapter(recorder);
  assert.deepEqual(await adapter.create(request), { created: "Denied" });
  assert.deepEqual(await adapter.readByMarker(request), { read: "Denied" });
  assert.equal(recorder.calls.length, 0);
});

test("a body that could never carry the marker back is refused without a request", async () => {
  const request = fixtureRequest({ body: "no marker at all" });
  const recorder = fixtureForge([]);
  const adapter = fixtureAdapter(recorder);
  assert.deepEqual(await adapter.create(request), { created: "Denied" });
  assert.deepEqual(await adapter.readByMarker(request), { read: "Denied" });
  assert.equal(recorder.calls.length, 0);
});

/**
 * A person may edit a proposal's title or body past what a stored row holds,
 * and the forge takes it. What this pins is that the marker is what decides
 * whose proposal it is, so a proposal carrying it that cannot be held is found
 * and unreadable rather than absent — an absence is what would spend the
 * request's creations opening a proposal the forge already holds.
 */
test("a proposal carrying the marker past the bounds a stored row holds is not an absence", async () => {
  const request = fixtureRequest();
  const unholdable = [
    { title: "t".repeat(proposalTitleCharsMax + 1) },
    { number: 0 },
    { head: { ref: fixtureHeadBranch, sha: "short" } },
    { base: { ref: "main", sha: fixtureBaseCommit, repo: null } },
    { node_id: "n".repeat(4_096) },
  ];
  for (const overrides of unholdable) {
    const recorder = fixtureForge([
      fixtureAnswer(200, [fixtureListedPull(request, overrides)]),
    ]);
    assert.deepEqual(
      await fixtureAdapter(recorder).readByMarker(request),
      { read: "Unavailable" },
      JSON.stringify(overrides),
    );
  }
});

/**
 * A NUL is no character a stored row holds, so every brand refuses one. What
 * this pins is that the refusal reaches the caller as the port's own answer: a
 * create the forge answered with one is unsettled and a read of the proposal
 * carrying the marker is unavailable, where a throw would have failed the pass
 * the finalizer made it in.
 */
test("a forge answer carrying a NUL is unsettled rather than thrown", async () => {
  const request = fixtureRequest();
  const nulled = [
    { node_id: `${fixtureRemote}${fixtureNul}` },
    {
      head: {
        ref: `${fixtureHeadBranch}${fixtureNul}`,
        sha: fixtureHeadCommit,
      },
    },
    {
      base: {
        ref: `main${fixtureNul}`,
        sha: fixtureBaseCommit,
        repo: { full_name: "kasofsk/chuggy" },
      },
    },
    {
      base: {
        ref: "main",
        sha: fixtureBaseCommit,
        repo: { full_name: `kasofsk/chug${fixtureNul}gy` },
      },
    },
    { title: `${request.title}${fixtureNul}` },
    { body: `${request.body}${fixtureNul}` },
  ];
  for (const overrides of nulled) {
    const answered = JSON.stringify(overrides);
    const creating = fixtureForge([
      fixtureAnswer(201, fixturePull(request, overrides)),
    ]);
    assert.deepEqual(
      await fixtureAdapter(creating).create(request),
      { created: "Ambiguous" },
      `a create is unsettled: ${answered}`,
    );
    const reading = fixtureForge([
      fixtureAnswer(200, [fixtureListedPull(request, overrides)]),
    ]);
    assert.deepEqual(
      await fixtureAdapter(reading).readByMarker(request),
      { read: "Unavailable" },
      `a read cannot hold what it found: ${answered}`,
    );
  }
});

test("a read bound past the page this forge serves is refused at construction", () => {
  const constructed = (proposalsPerReadMax: number) =>
    githubChangeProposals({
      credentials: fixtureCredentials("Credential"),
      fetch: fixtureForge([]).requestFetch,
      proposalsPerReadMax,
    });
  assert.ok(constructed(githubChangeProposalsPerPageMax));
  assert.throws(
    () => constructed(githubChangeProposalsPerPageMax + 1),
    RangeError,
    "a bound the forge would not serve is refused",
  );
  assert.throws(() => constructed(0), RangeError);
  assert.ok(
    githubChangeProposalsDefaults.proposalsPerReadMax <=
      githubChangeProposalsPerPageMax,
  );
});

test("a repository the forge spells its own way is the one this request addressed", async () => {
  const request = fixtureRequest();
  const answered = {
    base: {
      ref: "main",
      sha: fixtureBaseCommit,
      repo: { full_name: "Kasofsk/Chuggy" },
    },
  };
  const creating = fixtureForge([
    fixtureAnswer(201, fixturePull(request, answered)),
  ]);
  assert.deepEqual(await fixtureAdapter(creating).create(request), {
    created: "Created",
    evidence: {
      ...fixtureEvidence(request),
      mergeability: "Unknown",
      mergeState: asProposalMergeState("unknown"),
    },
  });
  const reading = fixtureForge([
    fixtureAnswer(200, [fixtureListedPull(request, answered)]),
  ]);
  assert.deepEqual(await fixtureAdapter(reading).readByMarker(request), {
    read: "Found",
    evidence: fixtureEvidence(request),
  });
});

test("the credential reaches one header and nothing the adapter returns", async () => {
  const request = fixtureRequest();
  const recorder = fixtureForge([
    fixtureAnswer(201, fixturePull(request)),
    fixtureAnswer(200, [fixtureListedPull(request)]),
  ]);
  const adapter = fixtureReplying(recorder);
  const created = await adapter.create(request);
  const read = await adapter.readByMarker(request);
  assert.equal(JSON.stringify([created, read]).includes(fixtureSecret), false);
  for (const call of recorder.calls) {
    assert.equal(call.headers["authorization"], `Bearer ${fixtureSecret}`);
    const said = JSON.stringify({
      url: call.url,
      method: call.method,
      body: call.body,
      accept: call.headers["accept"],
      agent: call.headers["user-agent"],
    });
    assert.equal(said.includes(fixtureSecret), false);
  }
});

test("each act resolves its own credential, so one replaced between acts is the next act's", async () => {
  const request = fixtureRequest();
  const secrets = ["forge-secret-first-q1w2e3", "forge-secret-second-r4t5y6"];
  let resolutions = 0;
  const recorder = fixtureForge([
    fixtureAnswer(201, fixturePull(request)),
    fixtureAnswer(200, [fixtureListedPull(request)]),
  ]);
  const adapter = githubChangeProposals({
    credentials: {
      credential: () => {
        const credential = asForgeCredential(secrets[resolutions] ?? "");
        resolutions += 1;
        return Promise.resolve({ resolved: "Credential", credential });
      },
    },
    fetch: recorder.requestFetch,
  });
  await adapter.create(request);
  await adapter.readByMarker(request);
  assert.deepEqual(
    recorder.calls.map((call) => call.headers["authorization"]),
    secrets.map((secret) => `Bearer ${secret}`),
  );
});

test("a credential the composition will not hand over is answered without a request", async () => {
  const request = fixtureRequest();
  const denied = fixtureForge([]);
  assert.deepEqual(await fixtureAdapter(denied, "Denied").create(request), {
    created: "Denied",
  });
  assert.deepEqual(
    await fixtureAdapter(denied, "Denied").readByMarker(request),
    { read: "Denied" },
  );
  const unavailable = fixtureForge([]);
  assert.deepEqual(
    await fixtureAdapter(unavailable, "Unavailable").create(request),
    { created: "Unavailable" },
  );
  assert.deepEqual(
    await fixtureAdapter(unavailable, "Unavailable").readByMarker(request),
    { read: "Unavailable" },
  );
  assert.equal(denied.calls.length + unavailable.calls.length, 0);
});

test("evidence carries what the forge answered and never what the request asked", async () => {
  const request = fixtureRequest();
  const edited = `${request.marker}\n\nsomebody rewrote the case.`;
  const cases = [
    {
      answered: {
        head: { ref: "chuggy/other-ticket", sha: fixtureAnsweredHeadCommit },
      },
      evidence: {
        head: {
          ref: asGitRefName("refs/heads/chuggy/other-ticket"),
          commit: fixtureAnsweredHeadCommit,
        },
      },
      contradiction: "HeadMismatch",
    },
    {
      answered: {
        base: {
          ref: "release",
          sha: fixtureAnsweredBaseCommit,
          repo: { full_name: "kasofsk/chuggy" },
        },
      },
      evidence: {
        base: {
          ref: asGitRefName("refs/heads/release"),
          commit: fixtureAnsweredBaseCommit,
        },
      },
      contradiction: "BaseMismatch",
    },
    {
      answered: { title: "Another title entirely", body: edited },
      evidence: { title: "Another title entirely", body: edited },
      contradiction: "MetadataMismatch",
    },
    {
      answered: {
        base: {
          ref: "main",
          sha: fixtureBaseCommit,
          repo: { full_name: "other/repository" },
        },
      },
      evidence: {
        repository: asRepositoryId("https://github.com/other/repository"),
      },
      contradiction: "RepositoryMismatch",
    },
  ] as const;
  for (const one of cases) {
    const recorder = fixtureForge([
      fixtureAnswer(200, [fixtureListedPull(request, one.answered)]),
    ]);
    const read = await fixtureAdapter(recorder).readByMarker(request);
    const answered = { ...fixtureEvidence(request), ...one.evidence };
    assert.deepEqual(read, { read: "Found", evidence: answered });
    assert.deepEqual(reconcileChangeProposal(request, read, "Contradictory"), {
      reconciled: "Contradictory",
      contradiction: one.contradiction,
      evidence: answered,
    });
  }
});

test("a proposal the forge has closed or merged carries that standing", async () => {
  const request = fixtureRequest();
  const closed = fixtureForge([
    fixtureAnswer(200, [
      fixtureListedPull(request, { state: "closed", merged_at: null }),
    ]),
  ]);
  assert.deepEqual(await fixtureAdapter(closed).readByMarker(request), {
    read: "Found",
    evidence: { ...fixtureEvidence(request), status: "Closed" },
  });
  const merged = fixtureForge([
    fixtureAnswer(200, [
      fixtureListedPull(request, {
        state: "closed",
        merged_at: fixtureMergedAt,
        merge_commit_sha: fixtureMergeCommit,
      }),
    ]),
  ]);
  assert.deepEqual(await fixtureAdapter(merged).readByMarker(request), {
    read: "Found",
    evidence: {
      ...fixtureEvidence(request),
      status: "Merged",
      mergeCommit: fixtureMergeCommit,
    },
  });
});

test("a forge naming a delay is an outage under the status it also denies with", async () => {
  const request = fixtureRequest();
  const throttled = fixtureForge([
    fixtureRefusal(403, { "retry-after": "60" }),
    fixtureRefusal(403, { "retry-after": "60" }),
  ]);
  const adapter = fixtureAdapter(throttled);
  assert.deepEqual(await adapter.create(request), { created: "Unavailable" });
  assert.deepEqual(await adapter.readByMarker(request), {
    read: "Unavailable",
  });
  const limited = fixtureForge([fixtureRefusal(429, { "retry-after": "60" })]);
  assert.deepEqual(await fixtureAdapter(limited).create(request), {
    created: "Unavailable",
  });
});

test("a response declaring more bytes than the bound gives its body back", async () => {
  const request = fixtureRequest();
  const cancelled = { value: false };
  const recorder = fixtureForge([
    fixtureWatchedAnswer(
      JSON.stringify(fixturePull(request)),
      { "content-length": "9999" },
      cancelled,
    ),
  ]);
  assert.deepEqual(
    await fixtureAdapter(recorder, "Credential", 64).create(request),
    { created: "Ambiguous" },
  );
  assert.equal(cancelled.value, true);
});

test("a display URL this forge did not serve is not carried into evidence", async () => {
  const request = fixtureRequest();
  const recorder = fixtureForge([
    fixtureAnswer(200, [
      fixtureListedPull(request, {
        html_url: "https://elsewhere.invalid/kasofsk/chuggy/pull/17",
      }),
    ]),
  ]);
  const read = await fixtureAdapter(recorder).readByMarker(request);
  assert.equal(read.read, "Found");
  assert.equal(read.read === "Found" ? read.evidence.url : "unread", undefined);
  const nulled = fixtureForge([
    fixtureAnswer(200, [
      fixtureListedPull(request, {
        html_url: `${fixtureDisplayUrl}${fixtureNul}`,
      }),
    ]),
  ]);
  const carried = await fixtureAdapter(nulled).readByMarker(request);
  assert.equal(carried.read, "Found", "a URL no row holds is not a mismatch");
  assert.equal(
    carried.read === "Found" ? carried.evidence.url : "unread",
    undefined,
  );
});

/**
 * A binding names the repositories a forge holds and the API it is asked
 * through, and a composition that took the first and defaulted the second would
 * put that forge's credential in a request to `api.github.com`.
 */
test("a forge is reached at the two hosts it was composed with, or at neither", async () => {
  const request = fixtureRequest({
    repository: asRepositoryId("https://forge.invalid/kasofsk/chuggy"),
  });
  const recorder = fixtureForge([fixtureAnswer(201, fixturePull(request))]);
  const bound = githubChangeProposals({
    credentials: fixtureCredentials("Credential"),
    fetch: recorder.requestFetch,
    hosts: { apiHost: "api.forge.invalid", repositoryHost: "forge.invalid" },
  });
  assert.equal((await bound.create(request)).created, "Created");
  assert.equal(
    recorder.calls[0]?.url,
    "https://api.forge.invalid/repos/kasofsk/chuggy/pulls",
  );
  assert.throws(
    () =>
      githubChangeProposals({
        credentials: fixtureCredentials("Credential"),
        fetch: recorder.requestFetch,
        hosts: {
          repositoryHost: "forge.invalid",
        } as unknown as GithubChangeProposalsHosts,
      }),
    TypeError,
    "a repository host without its API host composes nothing",
  );
  assert.throws(
    () =>
      githubChangeProposals({
        credentials: fixtureCredentials("Credential"),
        fetch: recorder.requestFetch,
        hosts: { apiHost: ":80", repositoryHost: "forge.invalid" },
      }),
    /github proposals: the API host is not a host/u,
    "a host no URL parses is refused as this adapter's own",
  );
});

test("a redirect on the create is refused rather than followed", async () => {
  const request = fixtureRequest();
  const recorder = fixtureForge([
    new Response("", {
      status: 301,
      headers: { location: "https://api.github.com/repositories/9/pulls" },
    }),
    fixtureAnswer(200, [fixtureListedPull(request)]),
  ]);
  assert.deepEqual(await fixtureAdapter(recorder).create(request), {
    created: "Ambiguous",
  });
  assert.equal(recorder.calls.length, 1);
  assert.equal(recorder.calls[0]?.redirect, "error");
});

test("a brand's own refusal is an absence and anything else it raises escapes", () => {
  assert.equal(
    githubChangeProposalsBranded(
      `${fixtureRemote}${fixtureNul}`,
      asProposalRemoteIdentity,
    ),
    undefined,
  );
  const faulty = (): string => {
    throw new TypeError("a brand this tree composed wrongly");
  };
  assert.throws(
    () => {
      githubChangeProposalsBranded(fixtureRemote, faulty);
    },
    TypeError,
    "a throw that is no refusal is not an answer",
  );
});

/** The merge one case asks for, addressing the proposal this forge answers with. */
function fixtureMergeRequest(
  overrides: Partial<ChangeProposalMergeRequest> = {},
): ChangeProposalMergeRequest {
  const request = fixtureRequest();
  return {
    ...changeProposalMergeRequest({
      binding: request.binding,
      partition: request.partition,
      repository: request.repository,
      proposal: fixtureEvidence(request).identity,
      marker: request.marker,
      headCommit: fixtureHeadCommit,
    }),
    ...overrides,
  };
}

test("a merge is one request, addressed by number and conditional on the head", async () => {
  const recorder = fixtureForge([
    fixtureAnswer(200, { sha: fixtureMergeCommit, merged: true }),
  ]);
  const merged = await fixtureAdapter(recorder).merge(fixtureMergeRequest());
  assert.deepEqual(merged, {
    merged: "Merged",
    mergeCommit: fixtureMergeCommit,
  });
  assert.equal(recorder.calls.length, 1);
  const call = recorder.calls[0];
  assert.equal(
    call?.url,
    `https://api.github.com/repos/kasofsk/chuggy/pulls/${String(fixtureNumber)}/merge`,
  );
  assert.equal(call?.method, "PUT");
  assert.equal(call?.redirect, "error");
  assert.deepEqual(JSON.parse(call?.body ?? ""), {
    sha: fixtureHeadCommit,
    merge_method: "merge",
  });
  assert.equal(call?.headers["authorization"], `Bearer ${fixtureSecret}`);
  assert.equal(JSON.stringify(merged).includes(fixtureSecret), false);
});

test("what the forge answered a merge is kept beside its variant", async () => {
  const recorder = fixtureForge([
    fixtureAnswer(405, { message: "Repository rule violations found" }),
  ]);
  assert.deepEqual(
    await fixtureReplying(recorder).merge(fixtureMergeRequest()),
    {
      merged: "NotMergeable",
      reason: "Unknown",
      reply: {
        reached: "Answered",
        status: 405,
        message: "Repository rule violations found",
      },
    },
  );
});

test("a forge's message naming the credential keeps a mark in its place", async () => {
  const recorder = fixtureForge([
    fixtureAnswer(401, { message: `Bad credentials: ${fixtureSecret}` }),
  ]);
  const merged = await fixtureReplying(recorder).merge(fixtureMergeRequest());
  assert.deepEqual(merged.reply, {
    reached: "Answered",
    status: 401,
    message: "Bad credentials: [credential]",
  });
  assert.equal(JSON.stringify(merged).includes(fixtureSecret), false);
});

test("a forge's message past its bound is cut to it and says so", async () => {
  const recorder = fixtureForge([
    fixtureAnswer(405, {
      message: "\u{1F600}".repeat(proposalForgeMessageCharsMax + 1),
    }),
  ]);
  const merged = await fixtureReplying(recorder).merge(fixtureMergeRequest());
  assert.deepEqual(merged.reply, {
    reached: "Answered",
    status: 405,
    message: "\u{1F600}".repeat(proposalForgeMessageCharsMax),
    messageCut: true,
  });
});

test("an act that reached no forge keeps the name of what stopped it, and an answer without a message its status", async () => {
  const stopped = fixtureForge([new TypeError("the forge stopped")]);
  assert.deepEqual(
    (await fixtureReplying(stopped).merge(fixtureMergeRequest())).reply,
    { reached: "Unreached", failure: "TypeError" },
  );
  const bare = fixtureForge([fixtureRefusal(409)]);
  assert.deepEqual(
    (await fixtureReplying(bare).updateBranch(fixtureMergeRequest())).reply,
    { reached: "Answered", status: 409 },
  );
});

test("every way this forge answers a merge is its own value", async () => {
  const cases: readonly [Response | Error, ChangeProposalMerged][] = [
    [fixtureRefusal(405), { merged: "NotMergeable", reason: "Unknown" }],
    [
      fixtureAnswer(405, {
        message:
          "Repository rule violations found\n\nChanges must be made through the merge queue\n\n",
      }),
      { merged: "NotMergeable", reason: "Unknown" },
    ],
    [
      fixtureAnswer(405, { message: "Pull Request is in the merge queue." }),
      { merged: "NotMergeable", reason: "Unknown" },
    ],
    [fixtureRefusal(409), { merged: "HeadMoved" }],
    [fixtureRefusal(403), { merged: "Denied" }],
    [fixtureRefusal(404), { merged: "Denied" }],
    [
      fixtureRefusal(403, { "x-ratelimit-remaining": "0" }),
      { merged: "Unavailable" },
    ],
    [fixtureRefusal(429), { merged: "Unavailable" }],
    [fixtureRefusal(500), { merged: "Ambiguous" }],
    [new Error("the forge stopped"), { merged: "Ambiguous" }],
    [new Response("{not json", { status: 200 }), { merged: "Ambiguous" }],
    [
      new Response("", {
        status: 301,
        headers: { location: "https://api.github.com/repositories/9/merge" },
      }),
      { merged: "Ambiguous" },
    ],
    [
      fixtureAnswer(200, { sha: fixtureMergeCommit, merged: false }),
      { merged: "Ambiguous" },
    ],
    [
      fixtureAnswer(200, { sha: "short", merged: true }),
      { merged: "Ambiguous" },
    ],
  ];
  const answered = new Set<string>(["Merged"]);
  for (const [answer, expected] of cases) {
    const recorder = fixtureForge([answer]);
    const merged = await fixtureAdapter(recorder).merge(fixtureMergeRequest());
    assert.deepEqual(merged, expected, JSON.stringify(expected));
    assert.equal(recorder.calls.length, 1, JSON.stringify(expected));
    answered.add(merged.merged);
  }
  assert.deepEqual([...answered].sort(), [...allChangeProposalMerges].sort());
});

test("a merge refused as unmergeable or left unconcluded reports the forge's status and message", async () => {
  const longMessage = "x".repeat(
    githubChangeProposalsDefaults.responseBytesMax,
  );
  const cases: readonly (readonly [
    Response | Error,
    Omit<GithubMergeRefusal, "repository" | "number">,
  ])[] = [
    [
      fixtureAnswer(405, { message: "Repository rule violations found" }),
      { status: 405, message: "Repository rule violations found" },
    ],
    [
      fixtureAnswer(502, { message: "Server Error" }),
      { status: 502, message: "Server Error" },
    ],
    [fixtureRefusal(405), { status: 405, message: undefined }],
    [
      new Response("upstream reset", { status: 503 }),
      { status: 503, message: "upstream reset" },
    ],
    [
      fixtureAnswer(200, {
        sha: fixtureMergeCommit,
        merged: false,
        message: "Merge not performed",
      }),
      { status: 200, message: "Merge not performed" },
    ],
    [new Error("the forge stopped"), { status: undefined, message: undefined }],
  ];
  for (const [answer, said] of cases) {
    const refusals: GithubMergeRefusal[] = [];
    const recorder = fixtureForge([answer]);
    await fixtureAdapter(
      recorder,
      "Credential",
      githubChangeProposalsDefaults.responseBytesMax,
      refusals,
    ).merge(fixtureMergeRequest());
    assert.deepEqual(
      refusals,
      [
        {
          repository: fixtureRequest().repository,
          number: fixtureNumber,
          ...said,
        },
      ],
      JSON.stringify(said),
    );
  }
  const refusals: GithubMergeRefusal[] = [];
  await fixtureAdapter(
    fixtureForge([fixtureAnswer(405, { message: longMessage })]),
    "Credential",
    githubChangeProposalsDefaults.responseBytesMax,
    refusals,
  ).merge(fixtureMergeRequest());
  const message = refusals[0]?.message ?? "";
  assert.ok(message.length > 0, "a cut-short body still says something");
  assert.ok(
    message.length < longMessage.length,
    "a refusal's body is read only so far",
  );
});

test("a merge made, or answered at another head, reports nothing", async () => {
  for (const answer of [
    fixtureAnswer(200, { sha: fixtureMergeCommit, merged: true }),
    fixtureAnswer(409, { message: "Head branch was modified" }),
    fixtureRefusal(403),
    fixtureRefusal(429),
  ]) {
    const refusals: GithubMergeRefusal[] = [];
    await fixtureAdapter(
      fixtureForge([answer]),
      "Credential",
      githubChangeProposalsDefaults.responseBytesMax,
      refusals,
    ).merge(fixtureMergeRequest());
    assert.deepEqual(refusals, [], String(answer.status));
  }
});

test("a merge this forge could never be asked is answered without a request", async () => {
  const recorder = fixtureForge([]);
  const elsewhere = fixtureMergeRequest({
    repository: asRepositoryId("https://gitlab.invalid/kasofsk/chuggy"),
  });
  assert.deepEqual(await fixtureAdapter(recorder).merge(elsewhere), {
    merged: "Denied",
  });
  const asked = fixtureMergeRequest();
  const elsewhereBound = {
    ...asked,
    proposal: { ...asked.proposal, forge: asForgeBindingId("forge-beta") },
  };
  assert.deepEqual(await fixtureAdapter(recorder).merge(elsewhereBound), {
    merged: "Denied",
  });
  assert.deepEqual(await fixtureAdapter(recorder, "Denied").merge(asked), {
    merged: "Denied",
  });
  assert.deepEqual(await fixtureAdapter(recorder, "Unavailable").merge(asked), {
    merged: "Unavailable",
  });
  assert.equal(recorder.calls.length, 0);
});

test("an update is one request, addressed by number and expecting the pinned head", async () => {
  const recorder = fixtureForge([
    fixtureAnswer(202, {
      message: "Updating pull request branch.",
      url: "https://github.com/kasofsk/chuggy/pull/17",
    }),
  ]);
  const updated = await fixtureAdapter(recorder).updateBranch(
    fixtureMergeRequest(),
  );
  assert.deepEqual(updated, { updated: "Accepted" });
  assert.equal(recorder.calls.length, 1);
  const call = recorder.calls[0];
  assert.equal(
    call?.url,
    `https://api.github.com/repos/kasofsk/chuggy/pulls/${String(fixtureNumber)}/update-branch`,
  );
  assert.equal(call?.method, "PUT");
  assert.equal(call?.redirect, "error");
  assert.deepEqual(JSON.parse(call?.body ?? ""), {
    expected_head_sha: fixtureHeadCommit,
  });
  assert.equal(call?.headers["authorization"], `Bearer ${fixtureSecret}`);
});

test("every way this forge answers an update is its own value", async () => {
  const cases: readonly [Response | Error, ChangeProposalUpdated][] = [
    [fixtureAnswer(202, { message: "Updating" }), { updated: "Accepted" }],
    [new Response("", { status: 202 }), { updated: "Ambiguous" }],
    [fixtureRefusal(422), { updated: "Refused" }],
    [fixtureRefusal(403), { updated: "Denied" }],
    [fixtureRefusal(404), { updated: "Denied" }],
    [
      fixtureRefusal(403, { "x-ratelimit-remaining": "0" }),
      { updated: "Unavailable" },
    ],
    [fixtureRefusal(429), { updated: "Unavailable" }],
    [fixtureRefusal(500), { updated: "Ambiguous" }],
    [new Error("the forge stopped"), { updated: "Ambiguous" }],
  ];
  const answered = new Set<string>();
  for (const [answer, expected] of cases) {
    const recorder = fixtureForge([answer]);
    const updated = await fixtureAdapter(recorder).updateBranch(
      fixtureMergeRequest(),
    );
    assert.deepEqual(updated, expected, JSON.stringify(expected));
    assert.equal(recorder.calls.length, 1, JSON.stringify(expected));
    answered.add(updated.updated);
  }
  assert.deepEqual([...answered].sort(), [...allChangeProposalUpdates].sort());
});

test("an update this forge could never be asked is answered without a request", async () => {
  const recorder = fixtureForge([]);
  const elsewhere = fixtureMergeRequest({
    repository: asRepositoryId("https://gitlab.invalid/kasofsk/chuggy"),
  });
  assert.deepEqual(await fixtureAdapter(recorder).updateBranch(elsewhere), {
    updated: "Denied",
  });
  const asked = fixtureMergeRequest();
  assert.deepEqual(
    await fixtureAdapter(recorder, "Unavailable").updateBranch(asked),
    { updated: "Unavailable" },
  );
  assert.equal(recorder.calls.length, 0);
});

test("what this forge says about merging a proposal reaches its evidence", async () => {
  const request = fixtureRequest();
  const cases = [
    [{ mergeable: true, mergeable_state: "clean" }, "Mergeable"],
    [{ mergeable: false, mergeable_state: "dirty" }, "Conflicting"],
    [{ mergeable: false, mergeable_state: "unknown" }, "Conflicting"],
    [{ mergeable: false, mergeable_state: "blocked" }, "Blocked"],
    [{ mergeable: true, mergeable_state: "draft" }, "Blocked"],
    [{ mergeable: true, mergeable_state: "behind" }, "Behind"],
    [{ mergeable: null, mergeable_state: "unknown" }, "Unknown"],
  ] as const;
  for (const [answered, mergeability] of cases) {
    const recorder = fixtureForge([
      fixtureAnswer(200, fixtureNumberedPull(request, answered)),
    ]);
    assert.deepEqual(
      await fixtureAdapter(recorder).readByNumber(fixtureMergeRequest()),
      {
        read: "Found",
        evidence: {
          ...fixtureEvidence(request),
          mergeability,
          mergeState: asProposalMergeState(answered.mergeable_state),
        },
      },
      JSON.stringify(answered),
    );
    assert.equal(recorder.calls.length, 1, JSON.stringify(answered));
  }
});

/** What a bypass read answers: whether this viewer may merge past the base's rules, and whether the base requires a queue. */
function fixtureBypass(
  viewerCanMergeAsAdmin: boolean,
  isMergeQueueEnabled = false,
): Response {
  return fixtureAnswer(200, {
    data: {
      repository: {
        pullRequest: { viewerCanMergeAsAdmin, isMergeQueueEnabled },
      },
    },
  });
}

/** A pull request this forge reports blocked by its base's rules and otherwise mergeable. */
function fixtureRulesBlockedPull(
  request: ChangeProposalRequest,
  overrides: Readonly<Record<string, unknown>> = {},
): Response {
  return fixtureAnswer(
    200,
    fixtureNumberedPull(request, {
      mergeable: true,
      mergeable_state: "blocked",
      ...overrides,
    }),
  );
}

test("a block this credential may merge past off a queue reads mergeable, keeping the forge's word", async () => {
  const request = fixtureRequest();
  const recorder = fixtureForge([
    fixtureRulesBlockedPull(request),
    fixtureBypass(true),
  ]);
  assert.deepEqual(
    await fixtureAdapter(recorder).readByNumber(fixtureMergeRequest()),
    {
      read: "Found",
      evidence: {
        ...fixtureEvidence(request),
        mergeability: "Mergeable",
        mergeState: asProposalMergeState("blocked"),
      },
    },
  );
  assert.equal(recorder.calls.length, 2);
  const call = recorder.calls[1];
  assert.equal(call?.url, "https://api.github.com/graphql");
  assert.equal(call?.method, "POST");
  assert.equal(call?.headers["authorization"], `Bearer ${fixtureSecret}`);
  const sent = JSON.parse(call?.body ?? "") as {
    query: string;
    variables: unknown;
  };
  assert.deepEqual(sent.variables, {
    owner: "kasofsk",
    name: "chuggy",
    number: fixtureNumber,
  });
  for (const field of ["viewerCanMergeAsAdmin", "isMergeQueueEnabled"])
    assert.ok(sent.query.includes(field), field);
});

/**
 * A base that requires a queue is enqueued onto rather than merged, and a
 * refused enqueue is asked again once a reading stops blocking it, so a
 * bypass there would enqueue more often rather than merge.
 */
test("a block reads blocked where the credential may not merge past it, its base requires a queue, or nobody answered", async () => {
  const request = fixtureRequest();
  const cases: readonly (readonly [string, Response | Error])[] = [
    ["not the viewer's to bypass", fixtureBypass(false)],
    ["a base requiring a queue", fixtureBypass(true, true)],
    [
      "a denial",
      fixtureGraphqlRefusal(
        "repository",
        "FORBIDDEN",
        "Resource not accessible by integration",
      ),
    ],
    [
      "a refusal",
      fixtureGraphqlRefusal("repository", "UNPROCESSABLE", "Something"),
    ],
    [
      "no pull request",
      fixtureAnswer(200, { data: { repository: { pullRequest: null } } }),
    ],
    ["an unread answer", fixtureAnswer(200, { data: { repository: {} } })],
    ["a failure", fixtureRefusal(502)],
    ["an outage", new Error("the forge stopped")],
  ];
  for (const [what, bypass] of cases) {
    const recorder = fixtureForge([fixtureRulesBlockedPull(request), bypass]);
    assert.deepEqual(
      await fixtureAdapter(recorder).readByNumber(fixtureMergeRequest()),
      {
        read: "Found",
        evidence: {
          ...fixtureEvidence(request),
          mergeability: "Blocked",
          mergeState: asProposalMergeState("blocked"),
        },
      },
      what,
    );
    assert.equal(recorder.calls.length, 2, what);
  }
});

test("a draft, and any state but a rules block, asks nothing past the read", async () => {
  const request = fixtureRequest();
  const cases = [
    [{ draft: true }, "Blocked"],
    [{ mergeable_state: "draft" }, "Blocked"],
    [{ mergeable: null }, "Blocked"],
    [{ mergeable_state: "clean" }, "Mergeable"],
    [{ mergeable_state: "unstable" }, "Mergeable"],
    [{ mergeable_state: "behind" }, "Behind"],
  ] as const;
  for (const [overrides, mergeability] of cases) {
    const recorder = fixtureForge([
      fixtureRulesBlockedPull(request, overrides),
      fixtureBypass(true),
    ]);
    const read = await fixtureAdapter(recorder).readByNumber(
      fixtureMergeRequest(),
    );
    assert.equal(
      read.read === "Found" ? read.evidence.mergeability : read.read,
      mergeability,
      JSON.stringify(overrides),
    );
    assert.equal(recorder.calls.length, 1, JSON.stringify(overrides));
  }
});

test("the forge's own word for where a merge stands is carried only where a row could hold it", async () => {
  const request = fixtureRequest();
  for (const said of ["", "x".repeat(proposalMergeStateCharsMax + 1)]) {
    const recorder = fixtureForge([
      fixtureAnswer(
        200,
        fixtureNumberedPull(request, {
          mergeable: true,
          mergeable_state: said,
        }),
      ),
    ]);
    const read = await fixtureAdapter(recorder).readByNumber(
      fixtureMergeRequest(),
    );
    assert.equal(read.read, "Found", JSON.stringify(said.length));
    assert.equal(
      read.read === "Found" ? "mergeState" in read.evidence : true,
      false,
      "a word no row could hold is left out rather than refusing the reading",
    );
  }
});

/**
 * This forge leaves what it says about merging out of the proposals it lists,
 * so evidence read out of a collection carries none rather than carrying the
 * answer a caller would act on.
 */
test("a proposal read out of a collection says nothing about merging", async () => {
  const request = fixtureRequest();
  const listed = fixtureForge([
    fixtureAnswer(200, [fixtureListedPull(request)]),
  ]);
  const read = await fixtureAdapter(listed).readByMarker(request);
  assert.deepEqual(read, { read: "Found", evidence: fixtureEvidence(request) });
  assert.equal(
    read.read === "Found" ? "mergeability" in read.evidence : true,
    false,
  );
  const numbered = fixtureForge([
    fixtureAnswer(200, fixtureNumberedPull(request)),
  ]);
  const asked = await fixtureAdapter(numbered).readByNumber(
    fixtureMergeRequest(),
  );
  assert.deepEqual(asked, {
    read: "Found",
    evidence: {
      ...fixtureEvidence(request),
      mergeability: "Mergeable",
      mergeState: asProposalMergeState("clean"),
    },
  });
  assert.equal(
    numbered.calls[0]?.url,
    `https://api.github.com/repos/kasofsk/chuggy/pulls/${String(fixtureNumber)}`,
  );
  assert.equal(numbered.calls.length, 1);
  assert.equal(numbered.calls[0]?.method, "GET");
});

test("a proposal read by its number is found whatever a person has since made of its title and body", async () => {
  const request = fixtureRequest();
  const long = "x".repeat(proposalBodyCharsMax + 1);
  const edits = [
    [{ body: "A reviewer rewrote it." }, "", "A reviewer rewrote it."],
    [{ body: null }, "", ""],
    [
      { body: request.body.replaceAll("\n", "\r\n") },
      "",
      request.body.replaceAll("\n", "\r\n"),
    ],
    [{ body: long }, "", long.slice(0, proposalBodyCharsMax)],
    [{ body: `before${fixtureNul}after` }, "", "before\uFFFDafter"],
    [
      { title: "feat: retitled \ud800", body: "Words." },
      "feat: retitled \uFFFD",
      "Words.",
    ],
  ] as const;
  for (const [edit, title, body] of edits) {
    const edited = fixtureForge([
      fixtureAnswer(200, fixtureNumberedPull(request, edit)),
    ]);
    assert.deepEqual(
      await fixtureAdapter(edited).readByNumber(fixtureMergeRequest()),
      {
        read: "Found",
        evidence: {
          ...fixtureEvidence(request),
          title: title === "" ? request.title : title,
          body,
          mergeability: "Mergeable",
          mergeState: asProposalMergeState("clean"),
        },
      },
      JSON.stringify(edit).slice(0, 60),
    );
  }
  const unholdable = fixtureForge([
    fixtureAnswer(
      200,
      fixtureNumberedPull(request, {
        node_id: `${fixtureRemote}${fixtureNul}`,
      }),
    ),
  ]);
  assert.deepEqual(
    await fixtureAdapter(unholdable).readByNumber(fixtureMergeRequest()),
    { read: "Unavailable" },
    "a proposal this request's own that no row holds is not ruled out",
  );
  const denied = fixtureForge([]);
  assert.deepEqual(
    await fixtureAdapter(denied).readByNumber(
      fixtureMergeRequest({
        repository: asRepositoryId("https://gitlab.invalid/kasofsk/chuggy"),
      }),
    ),
    { read: "Denied" },
  );
  assert.deepEqual(
    await fixtureAdapter(denied, "Unavailable").readByNumber(
      fixtureMergeRequest(),
    ),
    { read: "Unavailable" },
  );
  assert.equal(denied.calls.length, 0);
});

test("only a merged proposal carries the commit a merge left", async () => {
  const request = fixtureRequest();
  const trial = fixtureForge([
    fixtureAnswer(200, [
      fixtureListedPull(request, { merge_commit_sha: fixtureMergeCommit }),
    ]),
  ]);
  assert.deepEqual(
    await fixtureAdapter(trial).readByMarker(request),
    { read: "Found", evidence: fixtureEvidence(request) },
    "the commit an open proposal would merge at is no merge",
  );
  for (const answered of [null, "short"]) {
    const unnamed = fixtureForge([
      fixtureAnswer(200, [
        fixtureListedPull(request, {
          state: "closed",
          merged_at: fixtureMergedAt,
          merge_commit_sha: answered,
        }),
      ]),
    ]);
    assert.deepEqual(
      await fixtureAdapter(unnamed).readByMarker(request),
      { read: "Unavailable" },
      "a merged proposal whose commit no row holds is found and unusable",
    );
  }
});

/** The merge commit a queue's group was built as, and the base it was built on. */
const fixtureGroupCommit = "9".repeat(40);

/** One pull request's standing in its base's merge queue as GraphQL answers it, narrowed to what a case is about. */
function fixtureQueuePull(
  overrides: Readonly<Record<string, unknown>> = {},
  events: readonly Readonly<Record<string, unknown>>[] = [],
): Readonly<Record<string, unknown>> {
  return {
    data: {
      repository: {
        pullRequest: {
          state: "OPEN",
          isMergeQueueEnabled: true,
          isInMergeQueue: false,
          headRefOid: fixtureHeadCommit,
          mergeQueueEntry: null,
          timelineItems: { nodes: events },
          ...overrides,
        },
      },
    },
  };
}

/** The pull request added to its base's queue at the moment named. */
function fixtureQueueAdded(createdAt: string): Record<string, unknown> {
  return { __typename: "AddedToMergeQueueEvent", createdAt };
}

/** The pull request removed from its base's queue at the moment named, for the reason and by the login named. */
function fixtureQueueRemoved(
  createdAt: string,
  reason: string,
  login = "chuggy-portal",
): Record<string, unknown> {
  return {
    __typename: "RemovedFromMergeQueueEvent",
    createdAt,
    reason,
    actor: { login },
    beforeCommit:
      reason === "merge_conflict" ? null : { oid: fixtureGroupCommit },
  };
}

/** A refusal GraphQL answers in a success, as GitHub words one of the type named. */
function fixtureGraphqlRefusal(
  field: string,
  type: string,
  message: string,
): Response {
  return fixtureAnswer(200, {
    data: { [field]: null },
    errors: [
      {
        type,
        path: [field],
        ...(type === "FORBIDDEN"
          ? {
              extensions: { saml_failure: false, ip_allow_list_failure: false },
            }
          : {}),
        message,
      },
    ],
  });
}

test("a standing read is one GraphQL request, addressed by owner, name and number", async () => {
  const recorder = fixtureForge([fixtureAnswer(200, fixtureQueuePull())]);
  const read = await fixtureAdapter(recorder).readQueue(fixtureMergeRequest());
  assert.deepEqual(read, {
    read: "Standing",
    standing: {
      enabled: true,
      open: true,
      queued: false,
      head: fixtureHeadCommit,
    },
  });
  assert.equal(recorder.calls.length, 1);
  const call = recorder.calls[0];
  assert.equal(call?.url, "https://api.github.com/graphql");
  assert.equal(call?.method, "POST");
  assert.equal(call?.redirect, "error");
  const sent = JSON.parse(call?.body ?? "") as {
    query: string;
    variables: unknown;
  };
  assert.deepEqual(sent.variables, {
    owner: "kasofsk",
    name: "chuggy",
    number: fixtureNumber,
  });
  for (const field of [
    "isMergeQueueEnabled",
    "isInMergeQueue",
    "headRefOid",
    "mergeQueueEntry",
    "ADDED_TO_MERGE_QUEUE_EVENT",
    "REMOVED_FROM_MERGE_QUEUE_EVENT",
  ])
    assert.ok(sent.query.includes(field), field);
  assert.equal(call?.headers["authorization"], `Bearer ${fixtureSecret}`);
  assert.equal(JSON.stringify(read).includes(fixtureSecret), false);
});

/** What a standing read answers on a base before and after it requires a queue, and with the proposal in it and merged out of it. */
const fixtureQueueStandings: readonly (readonly [
  Readonly<Record<string, unknown>>,
  ChangeProposalQueueRead,
])[] = [
  [
    fixtureQueuePull({ isMergeQueueEnabled: false }),
    {
      read: "Standing",
      standing: {
        enabled: false,
        open: true,
        queued: false,
        head: fixtureHeadCommit,
      },
    },
  ],
  ...(["QUEUED", "AWAITING_CHECKS", "UNMERGEABLE"] as const).map(
    (state) =>
      [
        fixtureQueuePull(
          {
            isInMergeQueue: true,
            mergeQueueEntry: { state },
          },
          [fixtureQueueAdded("2026-11-02T10:00:00Z")],
        ),
        {
          read: "Standing",
          standing: {
            enabled: true,
            open: true,
            queued: true,
            head: fixtureHeadCommit,
            entry: asProposalQueueWord(state),
            enqueuedAtMs: asProposalQueueInstant(
              Date.parse("2026-11-02T10:00:00Z"),
            ),
          },
        },
      ] as const,
  ),
  [
    fixtureQueuePull({ state: "MERGED" }, [
      fixtureQueueAdded("2026-11-02T10:00:00Z"),
      fixtureQueueRemoved("2026-11-02T10:04:00Z", "merged"),
    ]),
    {
      read: "Standing",
      standing: {
        enabled: true,
        open: false,
        queued: false,
        head: fixtureHeadCommit,
        enqueuedAtMs: asProposalQueueInstant(
          Date.parse("2026-11-02T10:00:00Z"),
        ),
        removal: {
          atMs: asProposalQueueInstant(Date.parse("2026-11-02T10:04:00Z")),
          kind: "Merged",
          reason: asProposalQueueWord("merged"),
          actor: asProposalQueueWord("chuggy-portal"),
          groupCommit: asGitObjectId(fixtureGroupCommit),
        },
      },
    },
  ],
];

test("a standing read tells a queue branch apart, and where the proposal stands in it", async () => {
  for (const [answer, expected] of fixtureQueueStandings) {
    const recorder = fixtureForge([fixtureAnswer(200, answer)]);
    assert.deepEqual(
      await fixtureAdapter(recorder).readQueue(fixtureMergeRequest()),
      expected,
    );
  }
});

test("every removal reason the queue names is routed by its kind, and one it never named before is a dequeue", async () => {
  const cases = [
    ["merged", "Merged"],
    ["failed_checks", "ChecksFailed"],
    ["checks_timed_out", "ChecksTimedOut"],
    ["merge_conflict", "Conflict"],
    ["manual", "Dequeued"],
    ["a_reason_nobody_has_seen", "Dequeued"],
    ["constructor", "Dequeued"],
  ] as const;
  for (const [reason, kind] of cases) {
    const recorder = fixtureForge([
      fixtureAnswer(
        200,
        fixtureQueuePull({}, [
          fixtureQueueRemoved("2026-11-02T10:05:30Z", reason, "a-person"),
          fixtureQueueAdded("2026-11-02T10:00:00Z"),
        ]),
      ),
    ]);
    const read = await fixtureAdapter(recorder).readQueue(
      fixtureMergeRequest(),
    );
    assert.equal(read.read, "Standing", reason);
    if (read.read !== "Standing") continue;
    assert.deepEqual(
      read.standing.removal,
      {
        atMs: asProposalQueueInstant(Date.parse("2026-11-02T10:05:30Z")),
        kind,
        reason: asProposalQueueWord(reason),
        actor: asProposalQueueWord("a-person"),
        ...(reason === "merge_conflict"
          ? {}
          : { groupCommit: asGitObjectId(fixtureGroupCommit) }),
      },
      reason,
    );
    assert.equal(
      read.standing.enqueuedAtMs,
      asProposalQueueInstant(Date.parse("2026-11-02T10:00:00Z")),
      "each kind of event is read as its newest, whatever order the forge lists them in",
    );
  }
});

test("a removal naming no actor is still a removal, and one no row could hold is no reading", async () => {
  const anonymous = fixtureForge([
    fixtureAnswer(
      200,
      fixtureQueuePull({}, [
        {
          __typename: "RemovedFromMergeQueueEvent",
          createdAt: "2026-11-02T10:05:30Z",
          reason: "checks_timed_out",
          actor: null,
        },
      ]),
    ),
  ]);
  const read = await fixtureAdapter(anonymous).readQueue(fixtureMergeRequest());
  assert.deepEqual(read.read === "Standing" ? read.standing.removal : read, {
    atMs: asProposalQueueInstant(Date.parse("2026-11-02T10:05:30Z")),
    kind: "ChecksTimedOut",
    reason: asProposalQueueWord("checks_timed_out"),
  });
  for (const event of [
    fixtureQueueRemoved("not a moment", "manual"),
    fixtureQueueRemoved("2026-11-02T10:05:30Z", "manual", "x".repeat(65)),
    fixtureQueueRemoved("2026-11-02T10:05:30Z", "manual\u0000"),
    {
      ...fixtureQueueRemoved("2026-11-02T10:05:30Z", "failed_checks"),
      beforeCommit: { oid: "not a commit" },
    },
  ]) {
    const recorder = fixtureForge([
      fixtureAnswer(200, fixtureQueuePull({}, [event])),
    ]);
    assert.deepEqual(
      await fixtureAdapter(recorder).readQueue(fixtureMergeRequest()),
      { read: "Unavailable" },
    );
  }
});

test("a refusal a standing read is answered in a success is never a reading", async () => {
  const cases: readonly [Response | Error, ChangeProposalQueueRead][] = [
    [
      fixtureGraphqlRefusal(
        "repository",
        "FORBIDDEN",
        "Resource not accessible by integration",
      ),
      { read: "Denied" },
    ],
    [
      fixtureGraphqlRefusal(
        "repository",
        "NOT_FOUND",
        "Could not resolve to a Repository with the name 'kasofsk/chuggy'.",
      ),
      { read: "Denied" },
    ],
    [
      fixtureGraphqlRefusal(
        "repository",
        "RATE_LIMITED",
        "API rate limit exceeded",
      ),
      { read: "Unavailable" },
    ],
    [
      fixtureGraphqlRefusal("repository", "UNPROCESSABLE", "Something"),
      { read: "Unavailable" },
    ],
    [
      fixtureAnswer(200, { data: { repository: { pullRequest: null } } }),
      { read: "Unavailable" },
    ],
    [fixtureAnswer(200, { data: null }), { read: "Unavailable" }],
    [
      fixtureAnswer(200, fixtureQueuePull({ headRefOid: "short" })),
      { read: "Unavailable" },
    ],
    [fixtureRefusal(403), { read: "Denied" }],
    [fixtureRefusal(502), { read: "Unavailable" }],
    [new Error("the forge stopped"), { read: "Unavailable" }],
  ];
  for (const [answer, expected] of cases) {
    const recorder = fixtureForge([answer]);
    assert.deepEqual(
      await fixtureAdapter(recorder).readQueue(fixtureMergeRequest()),
      expected,
      JSON.stringify(expected),
    );
    assert.equal(recorder.calls.length, 1);
  }
});

test("an enqueue is one GraphQL request, conditional on the pinned head", async () => {
  const recorder = fixtureForge([
    fixtureAnswer(200, {
      data: {
        enqueuePullRequest: {
          mergeQueueEntry: { state: "QUEUED", position: 1, headCommit: null },
        },
      },
    }),
  ]);
  assert.deepEqual(
    await fixtureAdapter(recorder).enqueue(fixtureMergeRequest()),
    { enqueued: "Queued" },
  );
  assert.equal(recorder.calls.length, 1);
  const call = recorder.calls[0];
  assert.equal(call?.url, "https://api.github.com/graphql");
  assert.equal(call?.method, "POST");
  const sent = JSON.parse(call?.body ?? "") as {
    query: string;
    variables: unknown;
  };
  assert.ok(sent.query.includes("enqueuePullRequest"));
  assert.ok(sent.query.includes("expectedHeadOid"));
  assert.deepEqual(sent.variables, {
    id: fixtureRemote,
    head: fixtureHeadCommit,
  });
});

/** Every answer an enqueue was given live, and the ways of not answering beside them. */
const fixtureEnqueueAnswers: readonly [
  Response | Error,
  ChangeProposalEnqueued,
][] = [
  [
    fixtureAnswer(200, {
      data: {
        enqueuePullRequest: {
          mergeQueueEntry: { state: "QUEUED", position: 1 },
        },
      },
    }),
    { enqueued: "Queued" },
  ],
  [
    fixtureGraphqlRefusal(
      "enqueuePullRequest",
      "UNPROCESSABLE",
      'Pull request Required status check "check" is in progress.',
    ),
    { enqueued: "Refused" },
  ],
  [
    fixtureGraphqlRefusal(
      "enqueuePullRequest",
      "UNPROCESSABLE",
      "Failed to add PR #1: expected head oid does not match the current head oid",
    ),
    { enqueued: "Refused" },
  ],
  [
    fixtureGraphqlRefusal(
      "enqueuePullRequest",
      "UNPROCESSABLE",
      "Pull request is already in the queue",
    ),
    { enqueued: "Refused" },
  ],
  [
    fixtureGraphqlRefusal(
      "enqueuePullRequest",
      "FORBIDDEN",
      "Resource not accessible by integration",
    ),
    { enqueued: "Denied" },
  ],
  [
    fixtureGraphqlRefusal(
      "enqueuePullRequest",
      "RATE_LIMITED",
      "API rate limit exceeded",
    ),
    { enqueued: "Unavailable" },
  ],
  [
    fixtureGraphqlRefusal(
      "enqueuePullRequest",
      "SOMETHING_NEW",
      "Something new",
    ),
    { enqueued: "Ambiguous" },
  ],
  [
    fixtureAnswer(200, { data: { enqueuePullRequest: null } }),
    { enqueued: "Ambiguous" },
  ],
  [fixtureRefusal(403), { enqueued: "Denied" }],
  [fixtureRefusal(429), { enqueued: "Unavailable" }],
  [fixtureRefusal(502), { enqueued: "Ambiguous" }],
  [new Error("the forge stopped"), { enqueued: "Ambiguous" }],
];

test("every way this forge answers an enqueue is its own value, its message never read", async () => {
  const answered = new Set<string>();
  for (const [answer, expected] of fixtureEnqueueAnswers) {
    const recorder = fixtureForge([answer]);
    const enqueued = await fixtureAdapter(recorder).enqueue(
      fixtureMergeRequest(),
    );
    assert.deepEqual(enqueued, expected, JSON.stringify(expected));
    assert.equal(recorder.calls.length, 1);
    answered.add(enqueued.enqueued);
  }
  assert.deepEqual([...answered].sort(), [...allChangeProposalEnqueues].sort());
});

test("every way this forge answers a dequeue is its own value", async () => {
  const field = "dequeuePullRequest";
  const cases: readonly [Response | Error, ChangeProposalDequeued][] = [
    [
      fixtureAnswer(200, {
        data: {
          [field]: {
            mergeQueueEntry: { state: "AWAITING_CHECKS", position: 1 },
          },
        },
      }),
      { dequeued: "Dequeued" },
    ],
    [
      fixtureGraphqlRefusal(
        field,
        "UNPROCESSABLE",
        'Failed to remove PR #2 "probe: manual-b"',
      ),
      { dequeued: "Refused" },
    ],
    [
      fixtureGraphqlRefusal(
        field,
        "FORBIDDEN",
        "Resource not accessible by integration",
      ),
      { dequeued: "Denied" },
    ],
    [fixtureRefusal(429), { dequeued: "Unavailable" }],
    [new Error("the forge stopped"), { dequeued: "Ambiguous" }],
  ];
  const answered = new Set<string>();
  for (const [answer, expected] of cases) {
    const recorder = fixtureForge([answer]);
    const dequeued = await fixtureAdapter(recorder).dequeue(
      fixtureMergeRequest(),
    );
    assert.deepEqual(dequeued, expected, JSON.stringify(expected));
    assert.equal(recorder.calls.length, 1);
    answered.add(dequeued.dequeued);
  }
  assert.deepEqual([...answered].sort(), [...allChangeProposalDequeues].sort());
  const recorder = fixtureForge([
    fixtureAnswer(200, { data: { [field]: null } }),
  ]);
  await fixtureAdapter(recorder).dequeue(fixtureMergeRequest());
  const sent = JSON.parse(recorder.calls[0]?.body ?? "") as {
    variables: unknown;
  };
  assert.deepEqual(sent.variables, { id: fixtureRemote });
});

test("a queue act this forge could never be asked is answered without a request", async () => {
  const recorder = fixtureForge([]);
  const elsewhere = fixtureMergeRequest({
    repository: asRepositoryId("https://gitlab.invalid/kasofsk/chuggy"),
  });
  const adapter = fixtureAdapter(recorder);
  assert.deepEqual(await adapter.readQueue(elsewhere), { read: "Denied" });
  assert.deepEqual(await adapter.enqueue(elsewhere), { enqueued: "Denied" });
  assert.deepEqual(await adapter.dequeue(elsewhere), { dequeued: "Denied" });
  const unavailable = fixtureAdapter(recorder, "Unavailable");
  const asked = fixtureMergeRequest();
  assert.deepEqual(await unavailable.readQueue(asked), { read: "Unavailable" });
  assert.deepEqual(await unavailable.enqueue(asked), {
    enqueued: "Unavailable",
  });
  assert.deepEqual(await unavailable.dequeue(asked), {
    dequeued: "Unavailable",
  });
  assert.equal(recorder.calls.length, 0);
});
