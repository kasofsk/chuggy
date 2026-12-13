import assert from "node:assert/strict";
import { test } from "node:test";

import { planeBodyBytesDefault } from "../../src/adapters/http/planeRoutes.ts";
import {
  createPoolPlaneApp,
  poolPlaneSettlementBytesMax,
} from "../../src/adapters/http/poolPlaneServer.ts";
import type { PoolPlaneService } from "../../src/adapters/http/poolPlaneServer.ts";
import {
  contractVersionRefusalSchema,
  contractVersionRefusalStatus,
  workerContractHeader,
  workerContractRelease,
  workerContractVersionText,
} from "../../src/contract/workerContract.ts";
import {
  workerPoolCapabilitiesMax,
  workerPoolEvidenceCharsMax,
  workerPoolPollQuery,
  workerPoolPollRoute,
  workerPoolReconciliationSchema,
  workerPoolSettlementPath,
  workerPoolTokenCharsMax,
  workerRunnerCapabilitiesHeader,
  workerRunnerCapabilitiesOf,
  workerRunnerCredentialAgents,
  workerRunnerCredentialsHeader,
  workerRunnerCredentialsOf,
  workerRunnerCredentialsPerAgentMax,
  workerRunnerHeader,
  workerRunnerMemoryCeilingHeader,
  workerRunnerMemoryRoomHeader,
  workerRunnerPollWaitHeader,
  workerRunnerReportBytesMax,
  workerRunnerReportRoute,
  workerPoolPollSessionCapabilitiesText,
  type WorkerPoolThreadClosed,
} from "../../src/contract/workerPool.ts";
import { metricsExposition } from "../../src/adapters/http/metricsExposition.ts";
import {
  asSessionAttemptId,
  asSessionBearerId,
  asSessionBearerSecret,
  asSessionId,
} from "../../src/interpreter/agentSession.ts";
import {
  contractVersionAccepted,
  workerContractAccepted,
  workerContractChatHost,
} from "../../src/interpreter/workerPlane.ts";
import type {
  ChatHostIdentity,
  PersonalRunnerIdentity,
  PoolPlaneIdentity,
  WorkerPoolAssignments,
  WorkerPoolRunners,
} from "../../src/interpreter/workerPool.ts";
import { workerRunnerReleasesRead } from "../../src/interpreter/workerRunnerRelease.ts";
import {
  workerPoolReportAgeMsMax,
  workerPoolReports,
  type WorkerPoolReports,
} from "../../src/interpreter/workerPoolReports.ts";
import type {
  SessionLaunchFacts,
  WorkerPoolSessionOpening,
  WorkerPoolSessions,
} from "../../src/interpreter/workerPoolSessions.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import {
  ProjectAccessUnavailable,
  memberAuthority,
  type ProjectAccess,
} from "../../src/interpreter/projectAccess.ts";
import {
  asProjectId,
  type Partition,
  type ProjectId,
} from "../../src/interpreter/projectStore.ts";
import {
  workerContractOptionalsSeen,
  workerContractReleasePool,
  workerContractReplayed,
  type WorkerContractReleasePool,
} from "../contract/workerContractReleases.ts";
import {
  planeChunkedAnswered,
  planeJsonHeaviest,
  planeListening,
  planeTextHeaviest,
  planeUnendingAnswered,
} from "./planeBodies.ts";
import { projectAccessSiteRefused } from "../interpreter/projectAccessFixture.ts";
import {
  workerRunnerReportHeaviest,
  workerRunnerReportLeast,
} from "../contract/workerRunnerReportFixture.ts";

const issuer = "https://issuer.invalid";

/** A project's pool, known by a token of its own and admitted by nothing. */
const poolToken = "pool-token";
const poolPrincipal = oidcPrincipal(issuer, "client-one");

const partition = { tenant: "tenant", project: "project" } as Partition;
/** A member's personal runner in the same tenant, known by a token of its own. */
const runnerToken = "runner-token";
const runner: PersonalRunnerIdentity = {
  tenant: partition.tenant,
  owner: oidcPrincipal(issuer, "a-member"),
  principal: oidcPrincipal(issuer, "chuggy-personal-one"),
};

/** A member's chat host in the same tenant, known by a token of its own. */
const hostToken = "host-token";
const host: ChatHostIdentity = {
  tenant: partition.tenant,
  owner: oidcPrincipal(issuer, "a-member"),
  principal: oidcPrincipal(issuer, "chuggy-personal-host"),
};

/** The image the one claimed execution pinned, and the name a runner is handed it by. */
const pinned = `registry.invalid/worker@sha256:${"a".repeat(64)}`;
const published = `registry.public.invalid/worker@sha256:${"a".repeat(64)}`;

/** A chat host's token and the release it speaks. */
const hostSpeaking = {
  authorization: `Bearer ${hostToken}`,
  [workerContractHeader]: workerContractRelease,
};

/** A personal runner's token and the release it speaks, which is this plane's own. */
const speaking = {
  authorization: `Bearer ${runnerToken}`,
  [workerContractHeader]: workerContractRelease,
};

/** The poll's address carrying one `held` per assignment and the room asked for, of sessions only where it is said. */
function polling(
  held: readonly string[],
  wanted = 1,
  wantedSessions?: number,
): string {
  const query = new URLSearchParams([
    ...held.map((assignment) => [workerPoolPollQuery.held, assignment]),
    [workerPoolPollQuery.wanted, String(wanted)],
    ...(wantedSessions === undefined
      ? []
      : [[workerPoolPollQuery.wantedSessions, String(wantedSessions)]]),
  ]).toString();
  return `${workerPoolPollRoute}?${query}`;
}

/**
 * Records every call a route made, so the route's mapping is what the case
 * reads, the caller holding `pinning` and a runner allowlisting `allowlisted`:
 * the runner's first claim takes a job pinning an image.
 */
function calls(
  pinning: readonly string[] = [],
  allowlisted: readonly ProjectId[] = [partition.project],
): {
  readonly made: unknown[];
  readonly ports: WorkerPoolAssignments;
} {
  const made: unknown[] = [];
  let claims = 0;
  const claimed = (assignment: string) => {
    made.push(["claim", assignment]);
    claims += 1;
    return claims === 1
      ? {
          requirement: {
            mode: "Container",
            operatingSystem: "Linux",
            architecture: "Amd64",
            image: pinned,
          } as const,
        }
      : undefined;
  };
  return {
    made,
    ports: {
      claimPersonal: (_identity, _terms, assignment) => {
        const row = claimed(assignment);
        return Promise.resolve(
          row === undefined
            ? undefined
            : { ...row, project: partition.project },
        );
      },
      waitingPersonal: () => Promise.resolve(false),
      allowlisted: () => Promise.resolve(allowlisted),
      credentialOutcomes: () => Promise.resolve([]),
      credentialPauses: () => Promise.resolve([]),
      polled: () => Promise.resolve(),
      renew: (_identity, assignment) =>
        Promise.resolve(
          (made.push(["renew", assignment]), assignment === "live"),
        ),
      refuse: (_identity, assignment, evidence, fault) =>
        Promise.resolve(
          (made.push([
            "refuse",
            assignment,
            evidence,
            ...(fault === undefined ? [] : [fault]),
          ]),
          true),
        ),
      release: (_identity, assignment) =>
        Promise.resolve((made.push(["release", assignment]), true)),
      held: (_identity, assignment) =>
        Promise.resolve((made.push(["held", assignment]), true)),
      heldImages: (_identity, heldMax) =>
        Promise.resolve((made.push(["heldImages", heldMax]), pinning)),
    },
  };
}

/** The image every session of this site runs, and the name a chat host is handed it by. */
const sessionImage = `registry.invalid/session@sha256:${"c".repeat(64)}`;
const sessionPublished = `registry.public.invalid/session@sha256:${"c".repeat(64)}`;
const sessionSecret = `chgs_${"e".repeat(64)}`;

const launch: SessionLaunchFacts = {
  image: sessionImage,
  authority: {
    tools: [],
    credentials: [],
    network: false,
    filesystem: "None",
    mayCompleteTask: false,
  },
  mirrors: {},
  bounds: {
    mailboxPollMs: 1,
    idleMs: 2,
    resultDrainMs: 3,
    loadTimeoutMs: 4,
    turnsMax: 5,
    budgetUsd: 6,
  },
  model: "session-model",
  deadlineSecs: 900,
  placementBackoffSecs: 7,
};

/**
 * Records every call a route made of the session side, which holds `holding`
 * and offers `offered` as threads, each opened as the claim asks,
 * and answers `closed` as the threads a chat host ran that have since closed.
 */
function sessionCalls(
  holding: readonly string[] = [],
  offered: readonly string[] = [],
  closed: readonly WorkerPoolThreadClosed[] = [],
): { readonly made: unknown[]; readonly store: WorkerPoolSessions } {
  const made: unknown[] = [];
  const answer = <T>(call: unknown[], value: T): Promise<T> =>
    Promise.resolve((made.push(call), value));
  return {
    made,
    store: {
      launch: () => answer(["launch"], launch),
      threadsClosed: () => answer(["threadsClosed"], closed),
      among: (_identity, named) =>
        answer(
          ["among", [...named]],
          new Set(named.filter((one) => holding.includes(one))),
        ),
      awaiting: (_identity, _backoff, max) =>
        answer(
          ["awaiting", max],
          offered.slice(0, max).map((session) => ({
            project: partition.project,
            session: asSessionId(session),
            kind: "Thread" as const,
            capabilities: [],
          })),
        ),
      open: (_identity, opening) =>
        answer(
          ["open", opening.candidate.session, opening.assignment],
          "Opened",
        ),
      renew: (_identity, assignment) =>
        answer(["renew", assignment], assignment === "session-live"),
      held: (_identity, assignment) => answer(["held", assignment], true),
      refuse: (_identity, assignment, evidence) =>
        answer(["refuse", assignment, evidence], true),
      release: (_identity, assignment) => answer(["release", assignment], true),
      heldImages: (_identity, max) =>
        answer(["heldImages", max], holding.length > 0 ? [sessionImage] : []),
      polled: () => answer(["polled"], undefined),
      unlistedEnded: (_identity, listed) =>
        answer(["unlistedEnded", [...listed]], 0),
    },
  };
}

/** An issuer that knows one token, refuses one and cannot answer for a third. */
const issuing = {
  authenticateBearer: (token: string) =>
    Promise.resolve(
      token === poolToken || token === runnerToken || token === hostToken
        ? ({
            authenticated: "Bearer",
            bearer: {
              principal:
                token === poolToken
                  ? poolPrincipal
                  : token === runnerToken
                    ? runner.principal
                    : host.principal,
            },
          } as const)
        : token === "issuer-down"
          ? ({ authenticated: "AuthorityUnavailable" } as const)
          : ({ authenticated: "InvalidToken" } as const),
    ),
};

/** An authority that permits every principal on a project and in a tenant, unless the case asks it to fail. */
function authority(answer: "Allow" | "Refuse" | "Outage"): ProjectAccess {
  const answered = (principal: Principal) => {
    if (answer === "Outage")
      throw new ProjectAccessUnavailable("the authority is unreachable");
    return Promise.resolve(
      answer === "Allow" ? memberAuthority(principal) : undefined,
    );
  };
  return {
    authorize: answered,
    authorizeTenant: answered,
    authorizeSite: projectAccessSiteRefused,
  };
}

/** The one release this site pins, for the Linux runner. */
const linuxPin = {
  version: "0.14.1",
  url: "https://github.com/kasofsk/chuggy-linux/releases/download/v0.14.1/chuggy-linux-0.14.1.tgz",
  integrity: `sha512-${"A".repeat(85)}g==`,
};

/** Records the runner, the capabilities and whether they advertise its agents, each poll named, by the kind of caller that named them. */
function runnerCalls(): {
  readonly named: unknown[];
  readonly advertised: unknown[];
  readonly ceilings: unknown[];
  readonly agents: unknown[];
  readonly credentials: unknown[];
  readonly hosted: unknown[];
  readonly ticketWakes: unknown[];
  readonly runners: WorkerPoolRunners;
} {
  const named: unknown[] = [];
  const advertised: unknown[] = [];
  const ceilings: unknown[] = [];
  const agents: unknown[] = [];
  const credentials: unknown[] = [];
  const hosted: unknown[] = [];
  const ticketWakes: unknown[] = [];
  return {
    named,
    advertised,
    ceilings,
    agents,
    credentials,
    hosted,
    ticketWakes,
    runners: {
      named: (
        caller: PoolPlaneIdentity,
        runner,
        capabilities,
        ceiling,
        agentsAdvertised,
        credentialsNamed,
        sessionCapabilities,
        ticketWakesNamed,
      ) => {
        hosted.push([caller.kind, sessionCapabilities]);
        ticketWakes.push([caller.kind, ticketWakesNamed]);
        named.push([caller.kind, runner]);
        advertised.push([caller.kind, capabilities]);
        ceilings.push([caller.kind, ceiling]);
        agents.push([caller.kind, agentsAdvertised]);
        credentials.push([caller.kind, credentialsNamed]);
        return Promise.resolve();
      },
    },
  };
}

/** Where reports are held, under a clock the case moves. */
function reportsHeld(): {
  readonly clock: { nowMs: number };
  readonly reports: WorkerPoolReports;
} {
  const clock = { nowMs: 1_000_000 };
  return {
    clock,
    reports: workerPoolReports({
      issuer,
      runnersMax: 4,
      ageMsMax: workerPoolReportAgeMsMax,
      now: () => clock.nowMs,
    }),
  };
}

function plane(
  ports: WorkerPoolAssignments,
  access: ProjectAccess = authority("Allow"),
  sessions: WorkerPoolSessions = sessionCalls().store,
  runners: WorkerPoolRunners = runnerCalls().runners,
  reports: WorkerPoolReports = reportsHeld().reports,
): PoolPlaneService {
  let minted = 0;
  return {
    authentication: issuing,
    access,
    personal: {
      identify: (principal) =>
        Promise.resolve(principal === runner.principal ? runner : undefined),
    },
    chatHosts: {
      identify: (principal) =>
        Promise.resolve(principal === host.principal ? host : undefined),
    },
    assignments: ports,
    sessions: {
      store: sessions,
      bindings: { binding: () => Promise.resolve(undefined) },
      bearers: {
        mint: () => ({
          attempt: asSessionAttemptId("attempt-one"),
          bearer: {
            id: asSessionBearerId("bearer-one"),
            secret: asSessionBearerSecret(sessionSecret),
          },
          bearerSecretDigest: "d".repeat(64),
        }),
      },
    },
    runners,
    releases: workerRunnerReleasesRead({ "chuggy-linux": linuxPin }),
    reports,
    mint: () => `minted-${String((minted += 1))}`,
    settings: {
      leaseSecs: 30,
      cpuMillis: 500,
      memoryMib: 256,
      assignmentsPerPollMax: 1,
      heldMax: 3,
      sessionsPerPollMax: 1,
      sessionsHeldMax: 2,
      deadlineSecs: 600,
      callbackUrl: "https://plane.invalid/v1/ticket-execution",
      sessionApiUrl: "https://api.invalid/",
      pollIntervalMs: 1,
      pollsMax: 1,
      imageHosts: new Map([["registry.invalid", "registry.public.invalid"]]),
    },
    ready: () => Promise.resolve(true),
  };
}

test("one poll renews what is held, says what must stop and hands over what it claimed", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
    method: "GET",
    url: polling(["live", "gone"]),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.deepEqual(answered.json(), {
    assignments: [
      {
        assignment: "minted-1",
        capabilities: ["Platform:Linux:Amd64"],
        image: published,
        project: "project",
        cpuMillis: 500,
        memoryMib: 256,
        deadlineSecs: 600,
        callbackUrl: "https://plane.invalid/v1/ticket-execution",
        bearer: "minted-2",
      },
    ],
    sessions: [],
    stop: ["gone"],
  });
  assert.deepEqual(recorded.made, [
    ["renew", "live"],
    ["renew", "gone"],
    ["claim", "minted-1"],
  ]);
});

test("a poll naming its runner keeps it, and is answered with the release pinned for its package where its release reads one", async () => {
  for (const [why, headers, kept, release] of [
    [
      "a pinned package",
      { ...speaking, [workerRunnerHeader]: "chuggy-linux/0.14.0" },
      ["Personal", { package: "chuggy-linux", version: "0.14.0" }],
      { package: "chuggy-linux", ...linuxPin },
    ],
    [
      "a package already past its pin",
      { ...speaking, [workerRunnerHeader]: "chuggy-linux/0.15.0" },
      ["Personal", { package: "chuggy-linux", version: "0.15.0" }],
      { package: "chuggy-linux", ...linuxPin },
    ],
    [
      "a package nothing pins",
      { ...speaking, [workerRunnerHeader]: "chuggy-darwin/0.14.0" },
      ["Personal", { package: "chuggy-darwin", version: "0.14.0" }],
      undefined,
    ],
    [
      "a release that reads no release",
      {
        ...speaking,
        [workerContractHeader]: "1.10.0",
        [workerRunnerHeader]: "chuggy-linux/0.14.0",
      },
      ["Personal", { package: "chuggy-linux", version: "0.14.0" }],
      undefined,
    ],
    ["no runner named", speaking, ["Personal", undefined], undefined],
    [
      "a runner named in no grammar",
      { ...speaking, [workerRunnerHeader]: "chuggy-linux@0.14.0" },
      ["Personal", undefined],
      undefined,
    ],
  ] as const) {
    const recorded = runnerCalls();
    const answered = await createPoolPlaneApp(
      plane(calls().ports, authority("Allow"), undefined, recorded.runners),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    assert.deepEqual(
      answered.json(),
      {
        assignments: [],
        sessions: [],
        stop: [],
        ...(release === undefined ? {} : { release }),
      },
      why,
    );
    assert.deepEqual(recorded.named, [kept], why);
  }
});

test("a runner named twice names none, and its poll is served", async () => {
  const recorded = runnerCalls();
  const answered = await createPoolPlaneApp(
    plane(calls().ports, authority("Allow"), undefined, recorded.runners),
  ).inject({
    method: "GET",
    url: polling([], 0),
    headers: {
      ...speaking,
      [workerRunnerHeader]: ["chuggy-linux/0.14.0", "chuggy-linux/0.14.0"],
    },
  });
  assert.equal(answered.statusCode, 200);
  assert.equal("release" in answered.json<object>(), false);
  assert.deepEqual(recorded.named, [["Personal", undefined]]);
});

test("a poll naming its capabilities has them kept as one list however its header spells them, and a poll naming none keeps none", async () => {
  const bazel = ["Platform:Linux:Amd64", "Tool:Bazel"];
  for (const [why, headers, kept] of [
    [
      "a list",
      {
        ...speaking,
        [workerRunnerCapabilitiesHeader]: " Platform:Linux:Amd64,Tool:Bazel ",
      },
      ["Personal", bazel],
    ],
    [
      "a list sent on two lines",
      {
        ...speaking,
        [workerRunnerCapabilitiesHeader]: [
          "Platform:Linux:Amd64",
          "Tool:Bazel",
        ] as string[],
      },
      ["Personal", bazel],
    ],
    [
      "an empty list",
      { ...speaking, [workerRunnerCapabilitiesHeader]: "" },
      ["Personal", []],
    ],
    ["no list", speaking, ["Personal", undefined]],
    [
      "a personal runner",
      {
        ...speaking,
        [workerRunnerCapabilitiesHeader]: "Platform:Linux:Amd64, Tool:Bazel",
      },
      ["Personal", bazel],
    ],
  ] as const) {
    const recorded = runnerCalls();
    const answered = await createPoolPlaneApp(
      plane(calls().ports, authority("Allow"), undefined, recorded.runners),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    assert.deepEqual(recorded.advertised, [kept], why);
  }
});

test("every poll of a personal runner records whether its release advertises its agents", async () => {
  for (const [why, headers, kept] of [
    ["a personal runner of this release", speaking, ["Personal", true]],
    [
      "a personal runner of the release before",
      { ...speaking, [workerContractHeader]: "1.49.0" },
      ["Personal", false],
    ],
  ] as const) {
    const recorded = runnerCalls();
    const answered = await createPoolPlaneApp(
      plane(calls().ports, authority("Allow"), undefined, recorded.runners),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    assert.deepEqual(recorded.agents, [kept], why);
  }
});

test("a poll naming capabilities this side cannot read is refused whole, with nothing kept, renewed or claimed", async () => {
  for (const capabilities of [
    "Tool Bazel",
    "Tool:Bazel, Tool:Bazel",
    ["Tool:Bazel", "Tool:Bazel"],
  ]) {
    const recorded = runnerCalls();
    const made = calls();
    const answered = await createPoolPlaneApp(
      plane(made.ports, authority("Allow"), undefined, recorded.runners),
    ).inject({
      method: "GET",
      url: polling(["live"], 1),
      headers: { ...speaking, [workerRunnerCapabilitiesHeader]: capabilities },
    });
    assert.equal(answered.statusCode, 400, String(capabilities));
    assert.equal(answered.body, "", String(capabilities));
    assert.deepEqual(recorded.named, [], String(capabilities));
    assert.deepEqual(made.made, [], String(capabilities));
  }
});

test("a poll over a socket naming the most credentials the contract admits beside the most capabilities is answered", async () => {
  const capabilities = Array.from(
    { length: workerPoolCapabilitiesMax },
    (_, index) =>
      `T${String(index).padStart(workerPoolTokenCharsMax - 1, "0")}`,
  ).join(",");
  const credentials = workerRunnerCredentialAgents
    .flatMap((agent) =>
      Array.from(
        { length: workerRunnerCredentialsPerAgentMax },
        (_, index) => `${agent}:${String(index).padStart(64, "0")}`,
      ),
    )
    .join(",");
  assert.equal(workerRunnerCapabilitiesOf(capabilities).named, "Set");
  assert.deepEqual(
    Object.values(workerRunnerCredentialsOf(credentials)).map(
      (names) => names.length,
    ),
    workerRunnerCredentialAgents.map(() => workerRunnerCredentialsPerAgentMax),
  );
  const app = createPoolPlaneApp(plane(calls().ports));
  try {
    const port = await planeListening(app);
    const answered = await fetch(
      `http://127.0.0.1:${String(port)}${polling([], 0)}`,
      {
        headers: {
          ...speaking,
          [workerRunnerCapabilitiesHeader]: capabilities,
          [workerRunnerCredentialsHeader]: credentials,
        },
      },
    );
    assert.equal(answered.status, 200);
    assert.ok(
      workerPoolReconciliationSchema.safeParse(await answered.json()).success,
    );
  } finally {
    await app.close();
  }
});

test("a personal runner's or a chat host's poll has the credentials it named kept, one unread or absent keeping none", async () => {
  for (const [why, headers, kept] of [
    [
      "a runner naming two agents' credentials",
      {
        ...speaking,
        [workerRunnerCredentialsHeader]:
          "Claude:work, Codex:codex, Claude:home",
      },
      ["Personal", { Claude: ["work", "home"], Codex: ["codex"] }],
    ],
    [
      "a runner naming one twice",
      {
        ...speaking,
        [workerRunnerCredentialsHeader]: "Claude:work, Claude:work",
      },
      ["Personal", {}],
    ],
    ["a runner naming none", speaking, ["Personal", {}]],
    [
      "a chat host naming some",
      { ...hostSpeaking, [workerRunnerCredentialsHeader]: "Claude:work" },
      ["ChatHost", { Claude: ["work"] }],
    ],
    ["a chat host naming none", hostSpeaking, ["ChatHost", {}]],
  ] as const) {
    const recorded = runnerCalls();
    const answered = await createPoolPlaneApp(
      plane(calls().ports, authority("Allow"), undefined, recorded.runners),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    assert.deepEqual(recorded.credentials, [kept], why);
  }
});

/** The pause the port answers of a poll naming Claude's `work`. */
const credentialPauseAnswered = {
  agent: "Claude",
  credential: "work",
  pausedUntil: 1_800_000_000,
} as const;

/** Each poll the pauses case makes: why, its headers, the credentials the port is asked of, and the pauses its answer names. */
const credentialPausesPolled = [
  [
    "a runner of this release",
    { ...speaking, [workerRunnerCredentialsHeader]: "Claude:work" },
    [{ Claude: ["work"] }],
    [credentialPauseAnswered],
  ],
  [
    "a runner of this release none of whose named credentials is paused",
    { ...speaking, [workerRunnerCredentialsHeader]: "Codex:codex" },
    [{ Codex: ["codex"] }],
    undefined,
  ],
  [
    "a runner of a release before them",
    {
      ...speaking,
      [workerContractHeader]: "1.77.0",
      [workerRunnerCredentialsHeader]: "Claude:work",
    },
    [],
    undefined,
  ],
  ["a runner naming none", speaking, [], undefined],
  [
    "a chat host of this release",
    { ...hostSpeaking, [workerRunnerCredentialsHeader]: "Claude:work" },
    [{ Claude: ["work"] }],
    [credentialPauseAnswered],
  ],
  [
    "a chat host of a release before them",
    {
      ...hostSpeaking,
      [workerContractHeader]: "1.77.0",
      [workerRunnerCredentialsHeader]: "Claude:work",
    },
    [],
    undefined,
  ],
] as const;

test("a personal runner's or a chat host's answer names the pauses of the credentials its poll named only where its release reads them", async () => {
  const pause = credentialPauseAnswered;
  for (const [why, headers, asked, pauses] of credentialPausesPolled) {
    const made: unknown[] = [];
    const answered = await createPoolPlaneApp(
      plane({
        ...calls().ports,
        credentialPauses: (_caller, credentials) =>
          Promise.resolve(
            (made.push(credentials), credentials.Claude === undefined)
              ? []
              : [pause],
          ),
      }),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    const body = answered.json<Record<string, unknown>>();
    assert.deepEqual(workerPoolReconciliationSchema.parse(body), body, why);
    assert.deepEqual(body["credentialPauses"], pauses, why);
    assert.deepEqual(made, asked, why);
  }
});

test("a poll naming its memory ceiling has it kept, and a poll naming none keeps none", async () => {
  for (const [why, headers, kept] of [
    [
      "a ceiling",
      { ...speaking, [workerRunnerMemoryCeilingHeader]: "8192" },
      ["Personal", 8_192],
    ],
    [
      "a ceiling of nothing",
      { ...speaking, [workerRunnerMemoryCeilingHeader]: "0" },
      ["Personal", 0],
    ],
    ["no ceiling", speaking, ["Personal", undefined]],
    [
      "a personal runner",
      { ...speaking, [workerRunnerMemoryCeilingHeader]: "16384" },
      ["Personal", 16_384],
    ],
  ] as const) {
    const recorded = runnerCalls();
    const answered = await createPoolPlaneApp(
      plane(calls().ports, authority("Allow"), undefined, recorded.runners),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    assert.deepEqual(recorded.ceilings, [kept], why);
  }
});

test("a poll naming a memory ceiling, a memory room or a wait this side cannot read is refused whole, with nothing kept, renewed or claimed", async () => {
  for (const header of [
    workerRunnerMemoryCeilingHeader,
    workerRunnerMemoryRoomHeader,
    workerRunnerPollWaitHeader,
  ])
    for (const count of [
      "-1",
      "4096 MiB",
      "1.5",
      "08",
      "99999999999999999999",
      ["4096", "4096"],
    ]) {
      const recorded = runnerCalls();
      const made = calls();
      const answered = await createPoolPlaneApp(
        plane(made.ports, authority("Allow"), undefined, recorded.runners),
      ).inject({
        method: "GET",
        url: polling(["live"], 1),
        headers: { ...speaking, [header]: count },
      });
      const why = `${header} ${String(count)}`;
      assert.equal(answered.statusCode, 400, why);
      assert.equal(answered.body, "", why);
      assert.deepEqual(recorded.named, [], why);
      assert.deepEqual(made.made, [], why);
    }
});

/** The plane `plane` builds, long-polling for `pollsMax` passes. */
function planePolling(
  ports: WorkerPoolAssignments,
  pollsMax: number,
): PoolPlaneService {
  const built = plane(ports);
  return { ...built, settings: { ...built.settings, pollsMax } };
}

test("a poll naming its memory room has every claim held to it and one naming none is claimed by count, and a poll naming its wait is answered within it", async () => {
  for (const [why, headers, rooms] of [
    [
      "a room",
      { ...speaking, [workerRunnerMemoryRoomHeader]: "4096" },
      [4_096, 4_096, 4_096],
    ],
    [
      "a wait of nothing",
      { ...speaking, [workerRunnerPollWaitHeader]: "0" },
      [undefined],
    ],
    ["neither", speaking, [undefined, undefined, undefined]],
  ] as const) {
    const claimed: unknown[] = [];
    const answered = await createPoolPlaneApp(
      planePolling(
        {
          ...calls().ports,
          claimPersonal: (_identity, terms) =>
            Promise.resolve(void claimed.push(terms.memoryRoomMib)),
        },
        3,
      ),
    ).inject({ method: "GET", url: polling([], 1), headers });
    assert.equal(answered.statusCode, 200, why);
    assert.deepEqual(claimed, rooms, why);
  }
});

test("a poll of this release naming its room is told a job it fits is waiting, and one of 1.20.0 naming a room is not and reads its answer", async () => {
  const earlier = await workerContractReleasePool("1.20.0");
  for (const [why, headers, reconciliation, waiting] of [
    [
      "this release",
      { ...speaking, [workerRunnerMemoryRoomHeader]: "4096" },
      workerPoolReconciliationSchema,
      true,
    ],
    [
      "1.20.0",
      {
        ...speaking,
        [workerContractHeader]: earlier.wire,
        [workerRunnerMemoryRoomHeader]: "4096",
      },
      earlier.reconciliation,
      undefined,
    ],
  ] as const) {
    const asked: unknown[] = [];
    const answered = await createPoolPlaneApp(
      plane({
        ...calls().ports,
        waitingPersonal: (_identity, terms) =>
          Promise.resolve((asked.push(terms.memoryRoomMib), true)),
      }),
    ).inject({ method: "GET", url: polling([], 0), headers });
    assert.equal(answered.statusCode, 200, why);
    const body = answered.json<Record<string, unknown>>();
    assert.deepEqual(reconciliation.parse(body), body, why);
    assert.equal(body["jobsWaiting"], waiting, why);
    assert.deepEqual(asked, waiting === undefined ? [] : [4_096], why);
  }
});

test("a runner wanting none is renewed, told what to stop and claimed nothing", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
    method: "GET",
    url: polling(["live", "gone"], 0),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.deepEqual(answered.json(), {
    assignments: [],
    sessions: [],
    stop: ["gone"],
  });
  assert.deepEqual(recorded.made, [
    ["renew", "live"],
    ["renew", "gone"],
  ]);
});

test("a runner wanting more than the plane hands out per poll is claimed the plane's bound", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
    method: "GET",
    url: polling([], 5),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.equal(
    workerPoolReconciliationSchema.parse(answered.json()).assignments.length,
    1,
  );
  assert.deepEqual(recorded.made, [["claim", "minted-1"]]);
});

test("a poll that does not say its room, or says it as no count, is refused", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const query of ["", "?wanted=-1", "?wanted=two", "?wanted=1&wanted=2"]) {
    const answered = await app.inject({
      method: "GET",
      url: `${workerPoolPollRoute}${query}`,
      headers: speaking,
    });
    assert.equal(answered.statusCode, 400, query);
    assert.equal(answered.body, "");
  }
  assert.deepEqual(recorded.made, []);
});

test("a poll that says its room for sessions as no count is refused, and one that does not say it has none", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const query of [
    "wantedSessions=-1",
    "wantedSessions=two",
    "wantedSessions=1&wantedSessions=2",
  ]) {
    const answered = await app.inject({
      method: "GET",
      url: `${polling([], 0)}&${query}`,
      headers: speaking,
    });
    assert.equal(answered.statusCode, 400, query);
    assert.equal(answered.body, "");
  }
  assert.deepEqual(recorded.made, []);
  for (const url of [polling([], 0), `${polling([], 0)}&wantedSessions=2`]) {
    const answered = await app.inject({
      method: "GET",
      url,
      headers: speaking,
    });
    assert.deepEqual(
      answered.json(),
      { assignments: [], sessions: [], stop: [] },
      url,
    );
  }
});

test("a runner already at its bound still polls and is answered with control alone", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
    method: "GET",
    url: polling(["live", "live", "live"]),
    headers: speaking,
  });
  assert.deepEqual(answered.json(), {
    assignments: [],
    sessions: [],
    stop: [],
  });
  assert.deepEqual(recorded.made, [
    ["renew", "live"],
    ["renew", "live"],
    ["renew", "live"],
  ]);
});

test("a list longer than the bound is refused rather than cut", async () => {
  const answered = await createPoolPlaneApp(plane(calls().ports)).inject({
    method: "GET",
    url: polling(["one", "two", "three", "four"]),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 400);
  assert.equal(answered.body, "");
});

for (const [why, headers, status] of [
  ["no token at all", {}, 401],
  [
    "a token the issuer does not vouch for",
    { authorization: "Bearer other" },
    401,
  ],
  [
    "an issuer that could not answer",
    { authorization: "Bearer issuer-down" },
    503,
  ],
] as const)
  test(`a poll carrying ${why} is answered ${String(status)} and nothing else`, async () => {
    const answered = await createPoolPlaneApp(plane(calls().ports)).inject({
      method: "GET",
      url: polling([]),
      headers: { ...headers, [workerContractHeader]: workerContractRelease },
    });
    assert.equal(answered.statusCode, status);
    assert.equal(answered.body, "");
  });

test("a runner the authority refuses is told it is not there rather than told to retry", async () => {
  const answered = await createPoolPlaneApp(
    plane(calls().ports, authority("Refuse")),
  ).inject({
    method: "GET",
    url: polling([]),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 404);
  assert.equal(answered.body, "");
});

test("a runner polling through an authority outage is told to retry", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(
    plane(recorded.ports, authority("Outage")),
  ).inject({
    method: "GET",
    url: polling([]),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 503);
  assert.equal(answered.body, "");
  assert.deepEqual(
    recorded.made,
    [],
    "an undecided question claims no work at all",
  );
});

test("each settlement route reaches the one port its own path names", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const [outcome, payload] of [
    ["Accepted", {}],
    ["Refused", { evidence: "no runner" }],
    ["Unavailable", {}],
  ] as const) {
    const url = workerPoolSettlementPath(outcome, "one");
    const answered = await app.inject({
      method: "POST",
      url,
      headers: speaking,
      payload,
    });
    assert.equal(answered.statusCode, 204, url);
  }
  assert.deepEqual(recorded.made, [
    ["held", "one"],
    ["refuse", "one", "no runner"],
    ["release", "one"],
  ]);
});

test("a refusal naming an image fault reaches the port with it, and one naming no fault the contract has is refused before any port", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const [fault, status] of [
    ["ImageWorkspaceUnwritable", 204],
    ["ImageLacksSed", 400],
  ] as const) {
    const answered = await app.inject({
      method: "POST",
      url: workerPoolSettlementPath("Refused", "one"),
      headers: speaking,
      payload: { evidence: "/workspace is not writable", fault },
    });
    assert.equal(answered.statusCode, status, fault);
  }
  assert.deepEqual(recorded.made, [
    ["refuse", "one", "/workspace is not writable", "ImageWorkspaceUnwritable"],
  ]);
});

test("a settlement whose body does not carry what its path needs is refused", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
    method: "POST",
    url: workerPoolSettlementPath("Refused", "one"),
    headers: speaking,
    payload: {},
  });
  assert.equal(answered.statusCode, 400);
  assert.equal(answered.body, "");
  assert.deepEqual(recorded.made, []);
});

/** A later minor than the one this plane was built with, which it cannot serve. */
const unreleased = `${String(workerContractAccepted.max.major)}.${String(workerContractAccepted.max.minor + 1)}.0`;

test("a runner naming no release, one below the plane's floor or one later than the plane's is refused at the poll and at every settlement, before any port", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const offered of [undefined, "1.0.0", "1.2.0", "1.6.0", unreleased]) {
    const headers = {
      authorization: `Bearer ${runnerToken}`,
      ...(offered === undefined ? {} : { [workerContractHeader]: offered }),
    };
    for (const [method, url] of [
      ["GET", polling(["live"])],
      ["POST", workerPoolSettlementPath("Accepted", "one")],
      ["POST", workerPoolSettlementPath("Refused", "one")],
      ["POST", workerPoolSettlementPath("Unavailable", "one")],
    ] as const) {
      const refused = await app.inject({ method, url, headers, payload: {} });
      assert.equal(
        refused.statusCode,
        contractVersionRefusalStatus,
        `${String(offered)} ${url}`,
      );
      assert.deepEqual(contractVersionRefusalSchema.parse(refused.json()), {
        action: "stop",
        reason: "UnsupportedContractVersion",
        accepted: {
          min: "1.7",
          max: workerContractVersionText(workerContractAccepted.max),
        },
      });
    }
  }
  assert.deepEqual(recorded.made, []);
});

/** The runtime a claimed attempt was opened under, and the name a runner reading one is handed it by. */
const runtime = `registry.invalid/worker-runtime@sha256:${"e".repeat(64)}`;
const runtimePublished = `registry.public.invalid/worker-runtime@sha256:${"e".repeat(64)}`;

/**
 * What a claim returns: an image pinned on a published host, and a capability
 * requirement, which is handed out with no image; each beside the runtime its
 * attempt was opened under, which a release that reads none is never handed;
 * a pinned image whose attempt kept no runtime, which is handed none; and a
 * personal runner's pinned image, beside the project its attempt is in.
 */
const claims = {
  pinned: {
    requirement: {
      mode: "Container",
      operatingSystem: "Linux",
      architecture: "Amd64",
      image: pinned,
    },
    runtime,
  },
  capable: {
    requirement: {
      mode: "Capability",
      operatingSystem: "Linux",
      architecture: "Amd64",
      capabilities: ["Agent:Codex"],
    },
    runtime,
  },
  unkept: {
    requirement: {
      mode: "Container",
      operatingSystem: "Linux",
      architecture: "Amd64",
      image: pinned,
    },
  },
  personal: {
    requirement: {
      mode: "Container",
      operatingSystem: "Linux",
      architecture: "Amd64",
      image: pinned,
    },
    runtime,
    project: asProjectId("project"),
  },
} as const;

test("a runner is handed the runtime its claim's attempt was opened under, on the public host", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(
    plane({
      ...recorded.ports,
      claimPersonal: () => Promise.resolve(claims.personal),
    }),
  ).inject({ method: "GET", url: polling([]), headers: speaking });
  assert.equal(answered.statusCode, 200);
  const [assignment] = workerPoolReconciliationSchema.parse(
    answered.json(),
  ).assignments;
  assert.equal(assignment?.runtime, runtimePublished);
  assert.equal(assignment?.image, published);
});

test("a personal runner's poll naming this release is handed its job's project, and an earlier release's none", async () => {
  for (const [what, headers, project] of [
    ["a runner of this release", speaking, "project"],
    [
      "a runner of 1.14.0",
      { ...speaking, [workerContractHeader]: "1.14.0" },
      undefined,
    ],
  ] as const) {
    const answered = await createPoolPlaneApp(
      plane({
        ...calls().ports,
        claimPersonal: () => Promise.resolve(claims.personal),
        allowlisted: () => Promise.resolve([asProjectId("project")]),
      }),
    ).inject({ method: "GET", url: polling([]), headers });
    assert.equal(answered.statusCode, 200, what);
    const [assignment] = workerPoolReconciliationSchema.parse(
      answered.json(),
    ).assignments;
    assert.equal(assignment?.image, published, what);
    assert.equal(
      assignment !== undefined && "project" in assignment
        ? assignment.project
        : undefined,
      project,
      what,
    );
  }
});

/** Every poll a replayed release makes: whose token it polls with, what it holds, how many executions and sessions it has room for, what a claim returns it, and the runner and the memory room it names where its release names them. */
const poolReplayPolls = [
  [
    "a pinned image",
    runnerToken,
    ["live", "gone"],
    1,
    0,
    claims.pinned,
    undefined,
    undefined,
  ],
  [
    "a capability requirement",
    runnerToken,
    [],
    1,
    0,
    claims.capable,
    undefined,
    undefined,
  ],
  [
    "an attempt that kept no runtime",
    runnerToken,
    [],
    1,
    0,
    claims.unkept,
    undefined,
    undefined,
  ],
  ["no room", runnerToken, ["live"], 0, 0, claims.pinned, undefined, undefined],
  [
    "nothing to claim",
    runnerToken,
    [],
    1,
    0,
    undefined,
    "chuggy-linux/0.14.0",
    "4096",
  ],
  [
    "a personal runner's job",
    runnerToken,
    [],
    1,
    0,
    claims.personal,
    "chuggy-linux/0.18.0",
    undefined,
  ],
  [
    "a personal runner's job stopped where its credential ran out",
    runnerToken,
    ["benched"],
    0,
    0,
    undefined,
    undefined,
    undefined,
  ],
  [
    "a personal runner's session",
    runnerToken,
    [],
    0,
    1,
    undefined,
    undefined,
    undefined,
  ],
  [
    "a chat host's session",
    hostToken,
    [],
    0,
    1,
    undefined,
    undefined,
    undefined,
  ],
] as const;

/** The durable side one replayed poll reaches: each claim taking `claimed` in the project, and the job `benched` stopped where its credential ran out. */
function poolReplayPorts(
  ports: WorkerPoolAssignments,
  claimed: (typeof poolReplayPolls)[number][5],
): WorkerPoolAssignments {
  return {
    ...ports,
    claimPersonal: () =>
      Promise.resolve(
        claimed === undefined
          ? undefined
          : { ...claimed, project: asProjectId("project") },
      ),
    allowlisted: () => Promise.resolve([asProjectId("project")]),
    credentialOutcomes: (_caller, stopped) =>
      Promise.resolve(
        stopped.includes("benched")
          ? [{ assignment: "benched", outcome: "CreditsExhausted" }]
          : [],
      ),
    credentialPauses: (_caller, credentials) =>
      Promise.resolve(
        (credentials.Claude ?? []).map((credential) => ({
          agent: "Claude" as const,
          credential,
          pausedUntil: 1_800_000_000,
        })),
      ),
  };
}

/** The fields a release reads as optional that this server names on every answer carrying their parent, since every session it hands a chat host is a thread's and every job it hands a runner is in a project. */
const poolReplayAlwaysNamed: readonly string[] = [
  "answer.sessions[].thread",
  "answer.assignments[].project",
];

/**
 * Every poll a runner built with `older` makes, through the names its own
 * release exports, read by its own reconciliation schema, each naming a
 * credential unless it names its runner. That schema is
 * strict, so an answer naming a field it does not is one such a runner refuses
 * whole.
 */
function poolReplayPolled(older: WorkerContractReleasePool): void {
  test(`a ${older.release} runner reads every reconciliation a poll answers it with, and only a chat host is handed the session it has room for`, async () => {
    const seen = new Map<string, Set<boolean>>();
    for (const [
      what,
      token,
      held,
      wanted,
      sessions,
      claimed,
      named,
      room,
    ] of poolReplayPolls.filter(
      ([, token]) =>
        token !== hostToken ||
        contractVersionAccepted(workerContractChatHost, older.wire),
    )) {
      const recorded = calls();
      const ports = poolReplayPorts(recorded.ports, claimed);
      const offering = sessionCalls(
        [],
        ["session-waiting"],
        [{ project: partition.project, session: "thread-closed" }],
      );
      const query = new URLSearchParams([
        ...held.map((assignment) => [older.pollQuery.held, assignment]),
        [older.pollQuery.wanted, String(wanted)],
        [older.pollQuery.wantedSessions, String(sessions)],
      ]);
      const answered = await createPoolPlaneApp(
        plane(ports, authority("Allow"), offering.store),
      ).inject({
        method: "GET",
        url: `${older.pollRoute}?${query.toString()}`,
        headers: {
          authorization: `Bearer ${token}`,
          [workerContractHeader]: older.wire,
          ...(older.runnerHeader === undefined || named === undefined
            ? {}
            : { [older.runnerHeader]: named }),
          ...(older.memoryRoomHeader === undefined || room === undefined
            ? {}
            : { [older.memoryRoomHeader]: room }),
          ...(named === undefined
            ? { [workerRunnerCredentialsHeader]: "Claude:work" }
            : {}),
        },
      });
      assert.equal(answered.statusCode, 200, what);
      const body: unknown = answered.json();
      assert.deepEqual(older.reconciliation.parse(body), body, what);
      assert.deepEqual(
        offering.made.filter((call) => (call as unknown[])[0] === "open"),
        Array(token === hostToken ? sessions : 0).fill([
          "open",
          "session-waiting",
          "minted-1",
        ]),
        what,
      );
      workerContractOptionalsSeen(older.reconciliation, body, "answer", seen);
    }
    for (const [field, held] of seen)
      assert.equal(
        held.size,
        poolReplayAlwaysNamed.includes(field) ? 1 : 2,
        `${field} is seen only one way`,
      );
  });
}

test("what a chat host holds is renewed as its sessions, held to their own bound", async () => {
  const recorded = calls();
  const holding = sessionCalls(["session-live", "session-gone"]);
  const app = createPoolPlaneApp(
    plane(recorded.ports, authority("Allow"), holding.store),
  );
  const answered = await app.inject({
    method: "GET",
    url: polling(["session-live", "session-gone"], 0),
    headers: hostSpeaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.deepEqual(answered.json(), {
    assignments: [],
    sessions: [],
    stop: ["session-gone"],
    chatImage: sessionPublished,
  });
  assert.deepEqual(recorded.made, []);
  assert.deepEqual(
    holding.made.filter((call) =>
      ["renew"].includes((call as unknown[])[0] as string),
    ),
    [
      ["renew", "session-live"],
      ["renew", "session-gone"],
    ],
  );
  const overSessions = await createPoolPlaneApp(
    plane(
      calls().ports,
      authority("Allow"),
      sessionCalls(["s1", "s2", "s3"]).store,
    ),
  ).inject({
    method: "GET",
    url: polling(["s1", "s2", "s3"], 0),
    headers: hostSpeaking,
  });
  assert.equal(overSessions.statusCode, 400);
});

test("a settlement of a held session reaches the session side and never the executions'", async () => {
  const recorded = calls();
  const holding = sessionCalls(["session-one"]);
  const app = createPoolPlaneApp(
    plane(recorded.ports, authority("Allow"), holding.store),
  );
  for (const [outcome, payload] of [
    ["Accepted", {}],
    ["Refused", { evidence: "no runner" }],
    ["Unavailable", {}],
  ] as const) {
    const answered = await app.inject({
      method: "POST",
      url: workerPoolSettlementPath(outcome, "session-one"),
      headers: hostSpeaking,
      payload,
    });
    assert.equal(answered.statusCode, 204, outcome);
  }
  assert.deepEqual(recorded.made, []);
  assert.deepEqual(
    holding.made.filter((call) => (call as unknown[])[0] !== "among"),
    [
      ["held", "session-one"],
      ["refuse", "session-one", "no runner"],
      ["release", "session-one"],
    ],
  );
});

/** Every settlement a runner built with `older` makes, at the paths and with the bodies its own release builds, each reaching its port. */
function poolReplaySettled(older: WorkerContractReleasePool): void {
  test(`a ${older.release} runner settles an assignment with every outcome its release names`, async () => {
    const recorded = calls();
    const app = createPoolPlaneApp(plane(recorded.ports));
    for (const outcome of Object.keys(older.settlementRoutes)) {
      const [body, ...more] = [{}, { evidence: "no runner" }].filter(
        (offered) => older.outcome.safeParse({ outcome, ...offered }).success,
      );
      assert.ok(body !== undefined && more.length === 0, outcome);
      const answered = await app.inject({
        method: "POST",
        url: older.settlementPath(outcome, "one"),
        headers: {
          authorization: `Bearer ${runnerToken}`,
          [workerContractHeader]: older.wire,
        },
        payload: body,
      });
      assert.equal(answered.statusCode, 204, outcome);
    }
    assert.deepEqual(recorded.made, [
      ["held", "one"],
      ["refuse", "one", "no runner"],
      ["release", "one"],
    ]);
  });
}

for (const release of workerContractReplayed("pool")) {
  const older = await workerContractReleasePool(release);
  poolReplayPolled(older);
  poolReplaySettled(older);
}

test("every answer names the plane's release, the probes' and the framework's own among them", async () => {
  const ports = calls().ports;
  const failing = {
    ...plane(ports),
    personal: { identify: () => Promise.reject(new Error("down")) },
    ready: () => Promise.resolve(false),
  };
  const token = speaking;
  for (const [service, method, url, headers, status] of [
    [plane(ports), "GET", polling(["live"]), token, 200],
    [plane(ports), "GET", polling(["a", "b", "c", "d"]), token, 400],
    [
      plane(ports),
      "GET",
      polling([]),
      { [workerContractHeader]: workerContractRelease },
      401,
    ],
    [plane(ports), "GET", polling([]), {}, contractVersionRefusalStatus],
    [plane(ports, authority("Refuse")), "GET", polling([]), token, 404],
    [plane(ports, authority("Outage")), "GET", polling([]), token, 503],
    [failing, "GET", polling([]), token, 500],
    [
      plane(ports),
      "POST",
      workerPoolSettlementPath("Accepted", "one"),
      token,
      204,
    ],
    [
      plane(ports),
      "GET",
      "/health/live",
      { [workerContractHeader]: "2.0.0" },
      200,
    ],
    [failing, "GET", "/health/ready", {}, 503],
    [plane(ports), "GET", "/v1/nothing", {}, 404],
  ] as const) {
    const answered = await createPoolPlaneApp(service).inject({
      method,
      url,
      headers,
      ...(method === "POST" ? { payload: {} } : {}),
    });
    assert.equal(answered.statusCode, status, url);
    assert.equal(
      answered.headers[workerContractHeader],
      workerContractRelease,
      `${method} ${url} answered ${String(status)} naming no release`,
    );
  }
});

test("every settlement refuses a caller it does not serve before the body it sent ends", async () => {
  const recorded = calls();
  for (const [caller, service, token, status] of [
    ["no bearer", plane(recorded.ports), undefined, 401],
    ["a token the issuer rejects", plane(recorded.ports), "stranger", 401],
    [
      "a runner the authority refuses",
      plane(recorded.ports, authority("Refuse")),
      runnerToken,
      404,
    ],
    ["an issuer that cannot answer", plane(recorded.ports), "issuer-down", 503],
  ] as const) {
    await using app = createPoolPlaneApp(service);
    const port = await planeListening(app);
    for (const outcome of ["Accepted", "Refused", "Unavailable"] as const) {
      const answered = await planeUnendingAnswered(
        port,
        "POST",
        workerPoolSettlementPath(outcome, "one"),
        {
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
          [workerContractHeader]: workerContractRelease,
          "content-type": "application/json",
        },
      );
      assert.equal(answered.status, status, `${caller} at ${outcome}`);
      assert.equal(answered.body, "");
    }
  }
  assert.deepEqual(recorded.made, []);
});

test("a settlement's empty body sent chunked with no media type is answered as none", async () => {
  const service = plane(calls().ports);
  const path = workerPoolSettlementPath("Accepted", "one");
  const headers = {
    authorization: `Bearer ${runnerToken}`,
    [workerContractHeader]: workerContractRelease,
  };
  const bodyless = await createPoolPlaneApp(service).inject({
    method: "POST",
    url: path,
    headers,
  });
  await using app = createPoolPlaneApp(service);
  const chunked = await planeChunkedAnswered(
    await planeListening(app),
    "POST",
    path,
    headers,
  );
  assert.deepEqual(chunked, {
    status: bodyless.statusCode,
    body: bodyless.body,
  });
});

test("each call a runner makes is authenticated once", async () => {
  const asked = { tokens: 0, runners: 0 };
  const served = plane(calls().ports);
  const app = createPoolPlaneApp({
    ...served,
    authentication: {
      authenticateBearer: (token) => {
        asked.tokens += 1;
        return served.authentication.authenticateBearer(token);
      },
    },
    personal: {
      identify: (principal) => {
        asked.runners += 1;
        return served.personal.identify(principal);
      },
    },
  });
  const made = [
    ["GET", polling(["live"]), undefined],
    ["POST", workerPoolSettlementPath("Accepted", "one"), {}],
    [
      "POST",
      workerPoolSettlementPath("Refused", "one"),
      { evidence: "no runner" },
    ],
    ["POST", workerPoolSettlementPath("Unavailable", "one"), {}],
  ] as const;
  for (const [method, url, payload] of made) {
    const answered = await app.inject({
      method,
      url,
      headers: speaking,
      ...(payload === undefined ? {} : { payload }),
    });
    assert.ok(answered.statusCode < 300, `${url} ${answered.body}`);
  }
  assert.deepEqual(asked, { tokens: made.length, runners: made.length });
});

test("a refusal carrying the heaviest evidence a runner may send is taken, and a byte past the bound is refused", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(plane(recorded.ports));
  const url = workerPoolSettlementPath("Refused", "one");
  const headers = { ...speaking, "content-type": "application/json" };
  const evidence = planeTextHeaviest(workerPoolEvidenceCharsMax);
  const taken = await app.inject({
    method: "POST",
    url,
    headers,
    payload: planeJsonHeaviest({ evidence }),
  });
  assert.equal(taken.statusCode, 204);
  const past = await app.inject({
    method: "POST",
    url,
    headers,
    payload: Buffer.alloc(poolPlaneSettlementBytesMax + 1, " "),
  });
  assert.equal(past.statusCode, 413);
  assert.deepEqual(recorded.made, [["refuse", "one", evidence]]);
});

test("a request no route names is read no further than the plane's own bound", async () => {
  const app = createPoolPlaneApp(plane(calls().ports));
  for (const [bytes, status] of [
    [planeBodyBytesDefault, 404],
    [planeBodyBytesDefault + 1, 413],
  ] as const) {
    const answered = await app.inject({
      method: "POST",
      url: "/v1/nothing",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify("x".repeat(bytes - '""'.length)),
    });
    assert.equal(answered.statusCode, status, String(bytes));
  }
});

/** The address the registry's front asks at, which the fabric names exactly. */
const authorizing = "/registry/authorize";

/** A Basic credential whose password is `token`, under any user. */
function basic(token: string, user = "anyone"): string {
  return `Basic ${Buffer.from(`${user}:${token}`, "utf8").toString("base64")}`;
}

/** What the front forwards of one registry request, under the runner's own token unless the case names another credential or none. */
function forwarded(
  method: string,
  address: string,
  authorization: string | null = basic(runnerToken),
): Record<string, string> {
  return {
    ...(authorization === null ? {} : { authorization }),
    "x-forwarded-method": method,
    "x-forwarded-uri": address,
  };
}

const heldDigest = `sha256:${"a".repeat(64)}`;

test("a runner is allowed the base, the manifest it holds by digest and that repository's blobs, naming no release", async () => {
  const recorded = calls([pinned]);
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const [method, address] of [
    ["GET", "/v2/"],
    ["GET", `/v2/worker/manifests/${heldDigest}`],
    ["HEAD", `/v2/worker/manifests/${heldDigest}`],
    ["GET", `/v2/worker/blobs/sha256:${"b".repeat(64)}`],
  ] as const) {
    const answered = await app.inject({
      method: "GET",
      url: authorizing,
      headers: forwarded(method, address),
    });
    assert.equal(answered.statusCode, 200, `${method} ${address}`);
    assert.equal(answered.body, "");
    assert.equal(answered.headers["www-authenticate"], undefined);
  }
  assert.deepEqual(recorded.made, Array(4).fill(["heldImages", 3]));
});

test("a Basic credential names any user, and only its password is the runner's token", async () => {
  const app = createPoolPlaneApp(plane(calls([pinned]).ports));
  for (const user of ["", "pool-one", "someone else"]) {
    const answered = await app.inject({
      method: "GET",
      url: authorizing,
      headers: forwarded("GET", "/v2/", basic(runnerToken, user)),
    });
    assert.equal(answered.statusCode, 200, JSON.stringify(user));
  }
});

for (const [why, authorization] of [
  ["no credential", null],
  ["the runner's token as a bearer", `Bearer ${runnerToken}`],
  ["a scheme and nothing else", "Basic "],
  ["a credential that is not base64", "Basic !!!!"],
  [
    "base64 cut short of its padding",
    `Basic ${Buffer.from(`anyone:${runnerToken}`).toString("base64").replace(/=+$/u, "")}`,
  ],
  [
    "a credential with no password",
    `Basic ${Buffer.from("anyone").toString("base64")}`,
  ],
  ["an empty password", basic("")],
  ["a token the issuer does not vouch for", basic("stranger")],
] as const)
  test(`a registry request carrying ${why} is challenged for a Basic credential`, async () => {
    const recorded = calls([pinned]);
    const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
      method: "GET",
      url: authorizing,
      headers: forwarded("GET", "/v2/", authorization),
    });
    assert.equal(answered.statusCode, 401);
    assert.equal(
      answered.headers["www-authenticate"],
      'Basic realm="chuggy-registry"',
    );
    assert.equal(answered.body, "");
    assert.deepEqual(recorded.made, []);
  });

test("a request the grammar refuses is 403 before anything held is read", async () => {
  const recorded = calls([pinned]);
  const app = createPoolPlaneApp(plane(recorded.ports));
  for (const [method, address] of [
    ["GET", "/v2/_catalog"],
    ["GET", "/v2/worker/tags/list"],
    ["GET", "/v2/worker/manifests/latest"],
    ["PUT", `/v2/worker/manifests/${heldDigest}`],
    ["POST", "/v2/worker/blobs/uploads/"],
    ["DELETE", `/v2/worker/blobs/${heldDigest}`],
    ["GET", `/v2/worker/manifests/${heldDigest}?digest=x`],
    ["GET", `/v2/%2e%2e/worker/blobs/${heldDigest}`],
  ] as const) {
    const answered = await app.inject({
      method: "GET",
      url: authorizing,
      headers: forwarded(method, address),
    });
    assert.equal(answered.statusCode, 403, `${method} ${address}`);
    assert.equal(answered.body, "");
    assert.equal(answered.headers["www-authenticate"], undefined);
  }
  const unforwarded = await app.inject({
    method: "GET",
    url: authorizing,
    headers: { authorization: basic(runnerToken) },
  });
  assert.equal(unforwarded.statusCode, 403);
  assert.deepEqual(recorded.made, []);
});

test("a runner holding an index by digest is allowed the platform manifest docker resolves it to, and only in that repository", async () => {
  const platform = `sha256:${"b".repeat(64)}`;
  for (const [held, address, status] of [
    [[pinned], `/v2/worker/manifests/${platform}`, 200],
    [[pinned], `/v2/api/manifests/${platform}`, 403],
    [[pinned], "/v2/worker/manifests/v1", 403],
    [[], `/v2/worker/manifests/${platform}`, 403],
  ] as const) {
    const answered = await createPoolPlaneApp(plane(calls(held).ports)).inject({
      method: "GET",
      url: authorizing,
      headers: forwarded("GET", address),
    });
    assert.equal(answered.statusCode, status, `${held.join(",")} ${address}`);
  }
});

test("a pull of an image the runner holds no assignment for is 403", async () => {
  const app = createPoolPlaneApp(plane(calls([pinned]).ports));
  for (const address of [
    `/v2/api/manifests/${heldDigest}`,
    `/v2/api/blobs/${heldDigest}`,
  ]) {
    const answered = await app.inject({
      method: "GET",
      url: authorizing,
      headers: forwarded("GET", address),
    });
    assert.equal(answered.statusCode, 403, address);
  }
  const holdingNothing = await createPoolPlaneApp(plane(calls().ports)).inject({
    method: "GET",
    url: authorizing,
    headers: forwarded("GET", `/v2/worker/manifests/${heldDigest}`),
  });
  assert.equal(holdingNothing.statusCode, 403);
});

test("a chat host holding nothing may pull the manifests and blobs of the session image's repository its poll names, and no other image, while a personal runner holding nothing may not", async () => {
  const app = createPoolPlaneApp(plane(calls().ports));
  const named = `sha256:${"c".repeat(64)}`;
  for (const [caller, token, address, status] of [
    ["host", hostToken, `/v2/session/manifests/${named}`, 200],
    ["host", hostToken, `/v2/session/blobs/sha256:${"b".repeat(64)}`, 200],
    ["host", hostToken, `/v2/session/manifests/sha256:${"d".repeat(64)}`, 200],
    ["host", hostToken, `/v2/worker/manifests/${heldDigest}`, 403],
    ["runner", runnerToken, `/v2/session/manifests/${named}`, 403],
  ] as const) {
    const answered = await app.inject({
      method: "GET",
      url: authorizing,
      headers: forwarded("GET", address, basic(token)),
    });
    assert.equal(answered.statusCode, status, `${caller} ${address}`);
  }
});

test("a chat host's poll names the session image on its public host, and a personal runner's names none", async () => {
  const app = createPoolPlaneApp(plane(calls().ports));
  for (const [headers, named] of [
    [hostSpeaking, sessionPublished],
    [speaking, undefined],
  ] as const) {
    const answered = await app.inject({
      method: "GET",
      url: polling([], 0, 0),
      headers,
    });
    assert.equal(answered.statusCode, 200);
    assert.equal(
      workerPoolReconciliationSchema.parse(answered.json()).chatImage,
      named,
      headers.authorization,
    );
  }
});

/** A runner's and a chat host's tokens accepted only through a former audience, each naming the principal its current token does. */
const formerRunnerToken = "former-runner-token";
const formerHostToken = "former-host-token";

/** `issuing`, and also the two former tokens, each said to be accepted only through a former audience. */
const formerIssuing = {
  authenticateBearer: (token: string) =>
    token === formerRunnerToken || token === formerHostToken
      ? Promise.resolve({
          authenticated: "Bearer",
          bearer: {
            principal:
              token === formerRunnerToken ? runner.principal : host.principal,
            viaFormerAudience: true,
          },
        } as const)
      : issuing.authenticateBearer(token),
};

/** The name each image here is handed by to a former caller. */
const formerPublished = `registry.former.invalid/worker@sha256:${"a".repeat(64)}`;
const formerRuntimePublished = `registry.former.invalid/worker-runtime@sha256:${"e".repeat(64)}`;
const formerSessionPublished = `registry.former.invalid/session@sha256:${"c".repeat(64)}`;

/** `plane` under `formerIssuing`, publishing the internal registry under a former host to a former caller. */
function formerPlane(
  ports: WorkerPoolAssignments,
  sessions?: WorkerPoolSessions,
): PoolPlaneService {
  return {
    ...plane(ports, authority("Allow"), sessions),
    authentication: formerIssuing,
    formerImageHosts: new Map([
      ["registry.invalid", "registry.former.invalid"],
    ]),
  };
}

/** The headers of a poll under `token`, speaking this plane's release. */
function speakingAs(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    [workerContractHeader]: workerContractRelease,
  };
}

test("a runner accepted only through a former audience is handed its claim's image and runtime on the former host, and one accepted through the current audience on the current host", async () => {
  const recorded = calls();
  const app = createPoolPlaneApp(
    formerPlane({
      ...recorded.ports,
      claimPersonal: () => Promise.resolve(claims.personal),
    }),
  );
  for (const [token, image, runtimeNamed] of [
    [formerRunnerToken, formerPublished, formerRuntimePublished],
    [runnerToken, published, runtimePublished],
  ] as const) {
    const answered = await app.inject({
      method: "GET",
      url: polling([]),
      headers: speakingAs(token),
    });
    assert.equal(answered.statusCode, 200, token);
    const [assignment] = workerPoolReconciliationSchema.parse(
      answered.json(),
    ).assignments;
    assert.equal(assignment?.image, image, token);
    assert.equal(assignment?.runtime, runtimeNamed, token);
  }
});

test("a chat host accepted only through a former audience is named its chat image and its sessions' image on the former host, and one accepted through the current audience on the current host", async () => {
  const app = createPoolPlaneApp(
    formerPlane(calls().ports, openingsRecorded(["one", "two"]).store),
  );
  for (const [token, named] of [
    [formerHostToken, formerSessionPublished],
    [hostToken, sessionPublished],
  ] as const) {
    const answered = await app.inject({
      method: "GET",
      url: polling([], 0, 1),
      headers: speakingAs(token),
    });
    assert.equal(answered.statusCode, 200, token);
    const body = workerPoolReconciliationSchema.parse(answered.json());
    assert.equal(body.chatImage, named, token);
    assert.equal(body.sessions.length, 1, token);
    assert.equal(body.sessions[0]?.image, named, token);
  }
});

test("a runner accepted only through a former audience is allowed the pull of an image it holds and refused one it does not, as a current runner is", async () => {
  const app = createPoolPlaneApp(formerPlane(calls([pinned]).ports));
  for (const token of [formerRunnerToken, runnerToken])
    for (const [address, status] of [
      [`/v2/worker/manifests/${heldDigest}`, 200],
      [`/v2/worker/blobs/sha256:${"b".repeat(64)}`, 200],
      [`/v2/api/manifests/${heldDigest}`, 403],
    ] as const) {
      const answered = await app.inject({
        method: "GET",
        url: authorizing,
        headers: forwarded("GET", address, basic(token)),
      });
      assert.equal(answered.statusCode, status, `${token} ${address}`);
    }
});

test("a plane naming no former hosts hands a runner accepted only through a former audience its images on the current host", async () => {
  const app = createPoolPlaneApp({
    ...plane({
      ...calls().ports,
      claimPersonal: () => Promise.resolve(claims.personal),
    }),
    authentication: formerIssuing,
  });
  const answered = await app.inject({
    method: "GET",
    url: polling([]),
    headers: speakingAs(formerRunnerToken),
  });
  assert.equal(answered.statusCode, 200);
  const [assignment] = workerPoolReconciliationSchema.parse(
    answered.json(),
  ).assignments;
  assert.equal(assignment?.image, published);
  assert.equal(assignment?.runtime, runtimePublished);
});

test("a caller that is no admitted runner is 403, and an outage of the issuer, the authority or the store is 503", async () => {
  const ports = calls([pinned]).ports;
  const served = plane(ports);
  for (const [why, service, token, status] of [
    [
      "a runner the authority refuses",
      plane(ports, authority("Refuse")),
      runnerToken,
      403,
    ],
    [
      "a principal no registration names",
      {
        ...served,
        personal: { identify: () => Promise.resolve(undefined) },
      },
      runnerToken,
      403,
    ],
    ["a project's pool holding its permit", served, poolToken, 403],
    ["an issuer that cannot answer", served, "issuer-down", 503],
    [
      "an authority outage",
      plane(ports, authority("Outage")),
      runnerToken,
      503,
    ],
    [
      "a registry that cannot be read",
      {
        ...served,
        personal: { identify: () => Promise.reject(new Error("down")) },
      },
      runnerToken,
      503,
    ],
    [
      "held assignments that cannot be read",
      {
        ...served,
        assignments: {
          ...ports,
          heldImages: () => Promise.reject(new Error("down")),
        },
      },
      runnerToken,
      503,
    ],
  ] as const) {
    const answered = await createPoolPlaneApp(service).inject({
      method: "GET",
      url: authorizing,
      headers: forwarded(
        "GET",
        `/v2/worker/manifests/${heldDigest}`,
        basic(token),
      ),
    });
    assert.equal(answered.statusCode, status, why);
    assert.equal(answered.body, "");
    assert.equal(answered.headers["www-authenticate"], undefined, why);
  }
});

test("a personal runner is admitted by its owner's permit, renews the executions it names and is handed no session, its session store asked nothing of one", async () => {
  const recorded = calls([], []);
  const sessions = sessionCalls([], ["thread-one"]);
  const answered = await createPoolPlaneApp(
    plane(recorded.ports, authority("Allow"), sessions.store),
  ).inject({
    method: "GET",
    url: polling(["live"], 1, 1),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 200);
  const body = workerPoolReconciliationSchema.parse(answered.json());
  assert.deepEqual(body.assignments, []);
  assert.deepEqual(body.stop, []);
  assert.deepEqual(body.sessions, []);
  assert.deepEqual(recorded.made, [["renew", "live"]]);
  assert.deepEqual(
    sessions.made,
    [],
    "a personal runner's poll asked its session store",
  );
});

test("a personal runner whose owner lost the permit to register one is told it is not there", async () => {
  const recorded = calls();
  const sessions = sessionCalls([], ["thread-one"]);
  const answered = await createPoolPlaneApp(
    plane(recorded.ports, authority("Refuse"), sessions.store),
  ).inject({
    method: "GET",
    url: polling([], 1, 1),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 404);
  assert.deepEqual(sessions.made, [], "a refused runner reached sessions");
});

test("a personal runner's settlement of an execution reaches the executions it holds", async () => {
  const recorded = calls();
  const answered = await createPoolPlaneApp(plane(recorded.ports)).inject({
    method: "POST",
    url: workerPoolSettlementPath("Accepted", "live"),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 204);
  assert.deepEqual(recorded.made, [["held", "live"]]);
});

/** Project access that records each read it is asked and refuses every one. */
function readsRefused(read: unknown[]): ProjectAccess {
  return {
    ...authority("Allow"),
    authorize: (principal, asked, access) => {
      read.push([principal, asked.project, access]);
      return Promise.resolve(undefined);
    },
  };
}

test("a personal runner polling with room for a session and none for an execution asks its owner's read of no project", async () => {
  const read: unknown[] = [];
  const sessions = sessionCalls([], ["thread-one"]);
  const answered = await createPoolPlaneApp(
    plane(calls().ports, readsRefused(read), sessions.store),
  ).inject({
    method: "GET",
    url: polling([], 0, 1),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.deepEqual(
    workerPoolReconciliationSchema.parse(answered.json()).sessions,
    [],
  );
  assert.deepEqual(read, []);
});

test("a personal runner polling for an execution while its owner's read cannot be answered is told to retry", async () => {
  const sessions = sessionCalls([], ["thread-one"]);
  const unanswered: ProjectAccess = {
    ...authority("Allow"),
    authorize: () =>
      Promise.reject(
        new ProjectAccessUnavailable("the authority is unreachable"),
      ),
  };
  const answered = await createPoolPlaneApp(
    plane(
      {
        ...calls().ports,
        allowlisted: () => Promise.resolve([asProjectId("project")]),
      },
      unanswered,
      sessions.store,
    ),
  ).inject({
    method: "GET",
    url: polling([], 1, 0),
    headers: speaking,
  });
  assert.equal(answered.statusCode, 503);
  assert.equal(answered.body, "");
});

/** A session side recording every opening it is asked for. */
function openingsRecorded(offered: readonly string[] = ["thread-one"]): {
  readonly made: unknown[];
  readonly opened: WorkerPoolSessionOpening[];
  readonly store: WorkerPoolSessions;
} {
  const offering = sessionCalls([], offered);
  const opened: WorkerPoolSessionOpening[] = [];
  return {
    made: offering.made,
    opened,
    store: {
      ...offering.store,
      open: (identity, opening) => {
        opened.push(opening);
        return offering.store.open(identity, opening);
      },
    },
  };
}

test("a chat host of this release is handed its sessions and never an execution, renewing none it names", async () => {
  const recorded = calls();
  const sessions = openingsRecorded();
  const answered = await createPoolPlaneApp(
    plane(recorded.ports, authority("Allow"), sessions.store),
  ).inject({
    method: "GET",
    url: polling(["unknown"], 1, 1),
    headers: hostSpeaking,
  });
  assert.equal(answered.statusCode, 200);
  const body = workerPoolReconciliationSchema.parse(answered.json());
  assert.deepEqual(body.assignments, []);
  assert.equal(body.sessions.length, 1);
  assert.deepEqual(recorded.made, [["renew", "unknown"]]);
  assert.deepEqual(body.stop, ["unknown"]);
});

test("a chat host speaking a release before its own is refused at the poll and at every settlement, before any port", async () => {
  const recorded = calls();
  const sessions = openingsRecorded();
  const app = createPoolPlaneApp(
    plane(recorded.ports, authority("Allow"), sessions.store),
  );
  for (const [method, url] of [
    ["GET", polling([], 0, 1)],
    ["POST", workerPoolSettlementPath("Accepted", "one")],
  ] as const) {
    const refused = await app.inject({
      method,
      url,
      headers: { ...hostSpeaking, [workerContractHeader]: "1.26.0" },
      payload: {},
    });
    assert.equal(refused.statusCode, contractVersionRefusalStatus, url);
    assert.deepEqual(contractVersionRefusalSchema.parse(refused.json()), {
      action: "stop",
      reason: "UnsupportedContractVersion",
      accepted: {
        min: workerContractVersionText(workerContractChatHost.min),
        max: workerContractVersionText(workerContractChatHost.max),
      },
    });
  }
  assert.deepEqual(recorded.made, []);
  assert.deepEqual(sessions.made, []);
});

test("a chat host's declared idle bound is recorded on its claim as named and launched as its idle limit, and one naming none is launched with no idle limit", async () => {
  for (const declared of [86_400, 30, undefined]) {
    const sessions = openingsRecorded();
    const answered = await createPoolPlaneApp(
      plane(calls().ports, authority("Allow"), sessions.store),
    ).inject({
      method: "GET",
      url: `${polling([], 0, 1)}${declared === undefined ? "" : `&${workerPoolPollQuery.idleSecs}=${String(declared)}`}`,
      headers: hostSpeaking,
    });
    const named = String(declared);
    assert.equal(answered.statusCode, 200, named);
    const [opening] = sessions.opened;
    assert.equal(opening?.idleSecs, declared, named);
    assert.equal(
      opening?.launch.bounds.idleMs,
      declared === undefined ? undefined : declared * 1_000,
      named,
    );
    assert.equal(
      opening !== undefined && "idleMs" in opening.launch.bounds,
      declared !== undefined,
      named,
    );
  }
});

/** What the runner a poll ending in `suffix` named was recorded as, the poll having been answered. */
async function pollRecorded(
  headers: Record<string, string>,
  suffix: string,
): Promise<ReturnType<typeof runnerCalls>> {
  const recorded = runnerCalls();
  const answered = await createPoolPlaneApp(
    plane(
      calls().ports,
      authority("Allow"),
      openingsRecorded().store,
      recorded.runners,
    ),
  ).inject({ method: "GET", url: `${polling([], 0, 1)}${suffix}`, headers });
  assert.equal(answered.statusCode, 200, suffix);
  return recorded;
}

test("a chat host's poll names the capabilities its threads may hold as it wrote them, a personal runner's is not read, and a set naming one twice is refused", async () => {
  const set = ["RunCommands", "ProjectRead"] as const;
  const query = `&${workerPoolPollQuery.sessionCapabilities}=`;
  for (const [headers, suffix, kept] of [
    [
      hostSpeaking,
      `${query}${workerPoolPollSessionCapabilitiesText(set)}`,
      ["ChatHost", set],
    ],
    [hostSpeaking, query, ["ChatHost", []]],
    [hostSpeaking, "", ["ChatHost", undefined]],
    [
      speaking,
      `${query}${workerPoolPollSessionCapabilitiesText(set)}`,
      ["Personal", undefined],
    ],
  ] as const) {
    const recorded = await pollRecorded(headers, suffix);
    assert.deepEqual(recorded.hosted, [kept], suffix);
  }
  const refused = await createPoolPlaneApp(
    plane(calls().ports, authority("Allow"), openingsRecorded().store),
  ).inject({
    method: "GET",
    url: `${polling([], 0, 1)}${query}ProjectRead,ProjectRead`,
    headers: hostSpeaking,
  });
  assert.equal(refused.statusCode, 400);
});

test("a chat host's poll naming a retired session capability is served, and keeps the rest of its set", async () => {
  const recorded = await pollRecorded(
    hostSpeaking,
    `&${workerPoolPollQuery.sessionCapabilities}=ProjectRead,LeadDecision`,
  );
  assert.deepEqual(recorded.hosted, [["ChatHost", ["ProjectRead"]]]);
});

test("a chat host's poll names its threads' ticket wakes as it wrote them, none where it named none, a personal runner's is not read, and anything but On or Off is refused", async () => {
  const query = `&${workerPoolPollQuery.ticketWakes}=`;
  for (const [headers, suffix, kept] of [
    [hostSpeaking, `${query}On`, ["ChatHost", "On"]],
    [hostSpeaking, `${query}Off`, ["ChatHost", "Off"]],
    [hostSpeaking, "", ["ChatHost", undefined]],
    [speaking, `${query}On`, ["Personal", undefined]],
  ] as const) {
    const recorded = await pollRecorded(headers, suffix);
    assert.deepEqual(recorded.ticketWakes, [kept], suffix);
  }
  const refused = await createPoolPlaneApp(
    plane(calls().ports, authority("Allow"), openingsRecorded().store),
  ).inject({
    method: "GET",
    url: `${polling([], 0, 1)}${query}on`,
    headers: hostSpeaking,
  });
  assert.equal(refused.statusCode, 400);
});

test("a personal runner's declared idle bound is accepted and opens nothing, and a bound of no seconds is refused", async () => {
  const sessions = openingsRecorded();
  const answered = await createPoolPlaneApp(
    plane(calls().ports, authority("Allow"), sessions.store),
  ).inject({
    method: "GET",
    url: `${polling([], 0, 1)}&${workerPoolPollQuery.idleSecs}=30`,
    headers: speaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.deepEqual(sessions.opened, []);
  const refused = await createPoolPlaneApp(
    plane(calls().ports, authority("Allow"), openingsRecorded().store),
  ).inject({
    method: "GET",
    url: `${polling([], 0, 1)}&${workerPoolPollQuery.idleSecs}=0`,
    headers: hostSpeaking,
  });
  assert.equal(refused.statusCode, 400);
});

test("a chat host's session is opened only in a project its owner may still read, asked as its owner", async () => {
  const read: unknown[] = [];
  const sessions = openingsRecorded();
  const refusing = readsRefused(read);
  const answered = await createPoolPlaneApp(
    plane(calls().ports, refusing, sessions.store),
  ).inject({
    method: "GET",
    url: polling([], 0, 1),
    headers: hostSpeaking,
  });
  assert.equal(answered.statusCode, 200);
  assert.deepEqual(read, [[host.owner, asProjectId("project"), "Read"]]);
  assert.deepEqual(sessions.opened, []);
});

/** The sample lines `reports` serves of the family `name`. */
function reportSamples(
  reports: WorkerPoolReports,
  name: string,
): readonly string[] {
  return metricsExposition(reports.families())
    .split("\n")
    .filter((line) => line.startsWith(`${name}{`));
}

function reporting(
  app: ReturnType<typeof createPoolPlaneApp>,
  headers: Readonly<Record<string, string>>,
  payload: unknown,
) {
  return app.inject({
    method: "POST",
    url: workerRunnerReportRoute,
    headers: { ...headers, "content-type": "application/json" },
    payload: JSON.stringify(payload),
  });
}

test("a report is held against the runner its bearer names, and one whose body names another is refused with nothing held", async () => {
  const held = reportsHeld();
  const app = createPoolPlaneApp(
    plane(calls().ports, undefined, undefined, undefined, held.reports),
  );
  for (const named of [
    { tenant: "elsewhere" },
    { project: "elsewhere" },
    { pool: "pool-two" },
    { owner: "someone-else" },
  ]) {
    const refused = await reporting(app, speaking, {
      ...workerRunnerReportLeast,
      ...named,
    });
    assert.equal(refused.statusCode, 400, JSON.stringify(named));
  }
  assert.deepEqual(
    reportSamples(held.reports, "chuggy_runner_jobs_running"),
    [],
  );
  const taken = await reporting(app, speaking, {
    ...workerRunnerReportLeast,
    host: "box-two",
  });
  assert.equal(taken.statusCode, 204);
  assert.equal(taken.body, "");
  assert.deepEqual(reportSamples(held.reports, "chuggy_runner_jobs_running"), [
    'chuggy_runner_jobs_running{tenant="tenant",project="",pool="",owner="a-member",personal_runner="chuggy-personal-one",host="box-two"} 1',
  ]);
});

test("a personal runner's series carry its owner's bare subject and its client, and its poll's beside them only once it reports", async () => {
  const held = reportsHeld();
  const app = createPoolPlaneApp(
    plane(calls().ports, undefined, undefined, undefined, held.reports),
  );
  const polled = await app.inject({
    method: "GET",
    url: polling([]),
    headers: {
      ...speaking,
      [workerRunnerHeader]: "chuggy-linux/0.14.0",
      [workerRunnerMemoryRoomHeader]: "512",
      [workerRunnerMemoryCeilingHeader]: "1024",
    },
  });
  assert.equal(polled.statusCode, 200);
  assert.deepEqual(
    held.reports
      .families()
      .flatMap((family): readonly unknown[] => family.samples),
    [],
  );
  held.clock.nowMs += 1_000;
  assert.equal(
    (await reporting(app, speaking, workerRunnerReportLeast)).statusCode,
    204,
  );
  const labels =
    'tenant="tenant",project="",pool="",owner="a-member",personal_runner="chuggy-personal-one",host="build-box.local"';
  assert.deepEqual(reportSamples(held.reports, "chuggy_runner_info"), [
    `chuggy_runner_info{${labels},package="chuggy-linux",version="0.14.0"} 1`,
  ]);
  assert.deepEqual(
    reportSamples(held.reports, "chuggy_runner_last_poll_timestamp_seconds"),
    [`chuggy_runner_last_poll_timestamp_seconds{${labels}} 1000`],
  );
  assert.deepEqual(
    reportSamples(held.reports, "chuggy_runner_memory_room_bytes"),
    [`chuggy_runner_memory_room_bytes{${labels}} 536870912`],
  );
  held.clock.nowMs += workerPoolReportAgeMsMax + 1;
  assert.deepEqual(
    held.reports
      .families()
      .flatMap((family): readonly unknown[] => family.samples),
    [],
  );
});

test("a chat host's report is answered as a caller the route does not serve, and nothing of it or its polls is held", async () => {
  const held = reportsHeld();
  const app = createPoolPlaneApp(
    plane(calls().ports, undefined, undefined, undefined, held.reports),
  );
  await app.inject({
    method: "GET",
    url: polling([], 0, 1),
    headers: hostSpeaking,
  });
  const refused = await reporting(app, hostSpeaking, workerRunnerReportLeast);
  assert.equal(refused.statusCode, 404);
  assert.equal(
    (await reporting(app, speaking, workerRunnerReportLeast)).statusCode,
    204,
  );
  assert.equal(
    reportSamples(held.reports, "chuggy_runner_jobs_running").length,
    1,
  );
});

test("the heaviest report a runner may send is taken, and a byte past the bound is refused", async () => {
  const app = createPoolPlaneApp(plane(calls().ports));
  const heaviest = JSON.stringify(workerRunnerReportHeaviest());
  const taken = await reporting(app, speaking, workerRunnerReportHeaviest());
  assert.equal(taken.statusCode, 204);
  const past = await app.inject({
    method: "POST",
    url: workerRunnerReportRoute,
    headers: { ...speaking, "content-type": "application/json" },
    payload: heaviest.padEnd(workerRunnerReportBytesMax + 1, " "),
  });
  assert.equal(past.statusCode, 413);
});

test("a report refuses a caller the plane does not serve before the body it sent ends", async () => {
  const held = reportsHeld();
  for (const [caller, token, status] of [
    ["no bearer", undefined, 401],
    ["a token the issuer rejects", "stranger", 401],
    ["an issuer that cannot answer", "issuer-down", 503],
  ] as const) {
    await using app = createPoolPlaneApp(
      plane(calls().ports, undefined, undefined, undefined, held.reports),
    );
    const answered = await planeUnendingAnswered(
      await planeListening(app),
      "POST",
      workerRunnerReportRoute,
      {
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        [workerContractHeader]: workerContractRelease,
        "content-type": "application/json",
      },
    );
    assert.equal(answered.status, status, caller);
  }
  assert.deepEqual(
    held.reports
      .families()
      .flatMap((family): readonly unknown[] => family.samples),
    [],
  );
});

/** A request to every route an admitted runner may call by bearer, under that bearer. */
const unadmittedRequests = [
  ["the poll", { method: "GET", url: polling(["live"]) }],
  ...(["Accepted", "Refused", "Unavailable"] as const).map(
    (outcome) =>
      [
        `the ${outcome} settlement`,
        {
          method: "POST",
          url: workerPoolSettlementPath(outcome, "live"),
          payload: outcome === "Refused" ? { evidence: "no runner" } : {},
        },
      ] as const,
  ),
  [
    "the report",
    {
      method: "POST",
      url: workerRunnerReportRoute,
      payload: workerRunnerReportLeast,
    },
  ],
] as const;

/** The status `service` answers each of those requests and a registry pull with, under `token`. */
async function unadmittedAnswered(
  service: PoolPlaneService,
  token: string,
): Promise<readonly number[]> {
  const app = createPoolPlaneApp(service);
  const statuses = [];
  for (const [, request] of unadmittedRequests)
    statuses.push(
      (
        await app.inject({
          ...request,
          headers: {
            authorization: `Bearer ${token}`,
            [workerContractHeader]: workerContractRelease,
          },
        })
      ).statusCode,
    );
  statuses.push(
    (
      await app.inject({
        method: "GET",
        url: authorizing,
        headers: forwarded(
          "GET",
          `/v2/worker/manifests/${heldDigest}`,
          basic(token),
        ),
      })
    ).statusCode,
  );
  return statuses;
}

test("a project's pool holding its permit is answered at the poll, every settlement, the report and the registry as a principal nobody registered, reaching no port", async () => {
  const pool = calls([pinned]);
  const sessions = sessionCalls(["live"], ["waiting"]);
  const held = reportsHeld();
  const refused = await unadmittedAnswered(
    plane(
      pool.ports,
      authority("Allow"),
      sessions.store,
      undefined,
      held.reports,
    ),
    poolToken,
  );
  const stranger = calls([pinned]);
  const unregistered = await unadmittedAnswered(
    {
      ...plane(stranger.ports, authority("Allow")),
      personal: { identify: () => Promise.resolve(undefined) },
    },
    runnerToken,
  );
  assert.deepEqual(refused, unregistered);
  assert.ok(refused.every((status) => status >= 400));
  assert.deepEqual(pool.made, []);
  assert.deepEqual(sessions.made, []);
  assert.deepEqual(
    held.reports
      .families()
      .flatMap((family): readonly unknown[] => family.samples),
    [],
  );
});
