/**
 * The plane a worker pool polls, and the only door a machine this tree never
 * saw is given.
 *
 * IT IS NOT THE PLANE THE HARNESS REACHES. That one authenticates an attempt
 * bearer and holds `UPDATE(worker_outcome)` and nothing else; this one claims
 * work, renews leases and releases what a pool would not take, and holds no
 * privilege on an outcome at all. Serving pools from the pod-facing plane would
 * have widened the process a workload can talk to into one that claims, which
 * is the direction this tree keeps narrowing.
 *
 * FOUR JOBS THROUGH ONE CALL. A poll renews every lease the pool says it holds,
 * answers which of them must stop, claims what the pool's capabilities cover
 * up to the room it said it has, and by being made at all says the pool is
 * alive. Nothing here is a heartbeat and nothing here is a placement.
 *
 * IT VERIFIES AND IT NEVER MINTS. A pool arrives as an OAuth2 client of the
 * issuer this installation already runs, so what this process holds is the
 * issuer's published keys and a question for the authority — never the admin
 * privilege that made the client. Four answers come out of that pair and each
 * one says something different: a token this side read and rejected is 401, a
 * caller no registration names or the authority refuses is 404 on a contract
 * route, an issuer or authority that could not answer is 503 and asks for a
 * retry, and only the last of those is a pool that should come back unchanged.
 *
 * A POLL MAY NAME ITS RUNNER, and is answered with the release pinned for that
 * runner's package where its peer implements `RunnerReleases`. A header that
 * does not name a runner is a poll naming none, never a refusal, since the
 * cluster's own pool and every earlier runner send none. The credentials a poll may name are read
 * the same way: a header this side does not read names none.
 *
 * A POLL MAY NAME THE CAPABILITIES ITS RUNNER HAS, and one whose header names
 * no set this side reads is refused with a 400, as a query this side cannot
 * read is, rather than served as naming none. The set steers what is
 * claimed, so a poll whose set was dropped would go on claiming under the one
 * its owner meant to replace; a runner reads the 400 as final, and a set that
 * did not read once does not read on the next poll either. The memory ceiling
 * and the memory room a poll may name steer what is claimed in the same way,
 * and the wait it may name bounds when it is answered; each is refused in the
 * same way.
 *
 * A PERSONAL RUNNER MAY REPORT how its machine and its work are doing. The
 * report is held against the caller its bearer resolved to, beside what that
 * caller's polls named, by the interpreter's `workerPoolReports`. A
 * chat host is no runner: its report is answered as a caller this route does
 * not serve, and nothing of its polls is held.
 *
 * A MEMBER'S CHAT HOST IS SERVED ONLY WHERE IT IMPLEMENTS `ChatHost`. Any
 * other is refused on every route as any caller outside the plane's range is,
 * since nothing that does not reads what a host is handed.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import {
  contractVersionRefusalStatus,
  workerContractImplements,
} from "../../contract/workerContract.ts";

import {
  assignmentOutcomeSchema,
  workerPoolAssignmentIdentitySchema,
  workerPoolEvidenceCharsMax,
  workerPoolPollQuery,
  workerPoolPollQuerySchema,
  workerPoolPollRoute,
  workerPoolSettlementOutcomes,
  workerPoolSettlementRoutes,
  workerRunnerCapabilitiesHeader,
  workerRunnerCapabilitiesOf,
  workerRunnerCountOf,
  workerRunnerCredentialsHeader,
  workerRunnerCredentialsOf,
  workerRunnerHeader,
  workerRunnerMemoryCeilingHeader,
  workerRunnerMemoryRoomHeader,
  workerRunnerOf,
  workerRunnerPollWaitHeader,
  workerRunnerReportBytesMax,
  workerRunnerReportRoute,
  workerRunnerReportSchema,
  type AssignmentOutcome,
  type WorkerRunner,
  type WorkerRunnerCapabilitiesNamed,
  type WorkerRunnerCountNamed,
  type WorkerRunnerCredentials,
} from "../../contract/workerPool.ts";
import { ProjectAccessUnavailable } from "../../interpreter/projectAccess.ts";
import {
  contractVersionRefusal,
  workerContractChatHost,
} from "../../interpreter/workerPlane.ts";
import type { ProjectAccess } from "../../interpreter/projectAccess.ts";
import {
  workerPoolImagePullAllowed,
  workerPoolImagePullRequested,
  type WorkerPoolImageHosts,
} from "../../interpreter/workerPoolImagePull.ts";
import {
  workerPoolAdmitted,
  workerPoolContractAccepted,
  workerPoolHeldImages,
  workerPoolHeldNamedMax,
  workerPoolPoll,
  workerPoolSettled,
  type ChatHostPlaneRegistry,
  type PersonalRunnerPlaneRegistry,
  type PoolPlaneIdentity,
  type WorkerPoolAskedQuery,
  type WorkerPoolAssignments,
  type WorkerPoolMint,
  type WorkerPoolPollSettings,
  type WorkerPoolPorts,
  type WorkerPoolRunners,
} from "../../interpreter/workerPool.ts";
import type {
  WorkerPoolPolled,
  WorkerPoolReporter,
  WorkerPoolReports,
} from "../../interpreter/workerPoolReports.ts";
import type { WorkerPoolSessionPorts } from "../../interpreter/workerPoolSessions.ts";
import {
  workerRunnerReleaseAnswered,
  type WorkerRunnerReleases,
} from "../../interpreter/workerRunnerRelease.ts";
import {
  planeApp,
  planeHealthRoutes,
  planeJsonObjectBytesMax,
  planeRouteServed,
  type PlaneRoute,
} from "./planeRoutes.ts";
import type { AuthenticatedBearer, PrincipalAuthentication } from "./server.ts";
import {
  workerContractChecked,
  workerContractNamed,
  workerContractPeer,
} from "./workerContractVersion.ts";

/** A contract route's refusal of a release outside the range the pool plane serves. */
const poolPlaneContractChecked = workerContractChecked(
  workerPoolContractAccepted,
);

/** The most a settlement is sent: a refusal's evidence at its bound, beside roster labels such as the image fault it names. */
export const poolPlaneSettlementBytesMax = planeJsonObjectBytesMax(
  workerPoolEvidenceCharsMax,
);

export interface PoolPlaneService {
  readonly authentication: PrincipalAuthentication;
  readonly access: ProjectAccess;
  readonly personal: PersonalRunnerPlaneRegistry;
  readonly chatHosts: ChatHostPlaneRegistry;
  readonly assignments: WorkerPoolAssignments;
  readonly sessions: WorkerPoolSessionPorts;
  readonly runners: WorkerPoolRunners;
  /** The release pinned for each runner package, which a poll naming that package's runner is answered with. */
  readonly releases: WorkerRunnerReleases;
  /** Where each runner's latest report and poll facts are held. */
  readonly reports: WorkerPoolReports;
  readonly settings: WorkerPoolPollSettings;
  /** The public host each internal registry host is published as to a caller accepted only through a former audience, in place of `settings.imageHosts`. */
  readonly formerImageHosts?: WorkerPoolImageHosts;
  readonly mint: WorkerPoolMint;
  readonly ready: () => Promise<boolean>;
}

function poolPorts(service: PoolPlaneService): WorkerPoolPorts {
  return {
    assignments: service.assignments,
    sessions: service.sessions,
    runners: service.runners,
    access: service.access,
    mint: service.mint,
  };
}

/** The runner a request names, a header sent more than once joined into text no runner matches. */
function poolRunnerNamed(request: FastifyRequest): WorkerRunner | undefined {
  const named = request.headers[workerRunnerHeader];
  return workerRunnerOf(Array.isArray(named) ? named.join(", ") : named);
}

/** The capabilities a request names, a header sent more than once read as one list, as HTTP joins a list's lines. */
function poolCapabilitiesNamed(
  request: FastifyRequest,
): WorkerRunnerCapabilitiesNamed {
  const named = request.headers[workerRunnerCapabilitiesHeader];
  return workerRunnerCapabilitiesOf(
    Array.isArray(named) ? named.join(", ") : named,
  );
}

/** The credentials a request names, a header sent more than once read as one list, as HTTP joins a list's lines. */
function poolCredentialsNamed(
  request: FastifyRequest,
): WorkerRunnerCredentials {
  const named = request.headers[workerRunnerCredentialsHeader];
  return workerRunnerCredentialsOf(
    Array.isArray(named) ? named.join(", ") : named,
  );
}

/** The count a request's `header` names, a header sent more than once joined into text no count reads as. */
function poolCountNamed(
  request: FastifyRequest,
  header: string,
): WorkerRunnerCountNamed {
  const named = request.headers[header];
  return workerRunnerCountOf(Array.isArray(named) ? named.join(", ") : named);
}

/** The counts a poll's headers name, or nothing where one of them does not read as a count. */
function poolCountsNamed(request: FastifyRequest):
  | {
      readonly ceiling: WorkerRunnerCountNamed;
      readonly room: WorkerRunnerCountNamed;
      readonly wait: WorkerRunnerCountNamed;
    }
  | undefined {
  const counts = {
    ceiling: poolCountNamed(request, workerRunnerMemoryCeilingHeader),
    room: poolCountNamed(request, workerRunnerMemoryRoomHeader),
    wait: poolCountNamed(request, workerRunnerPollWaitHeader),
  };
  return Object.values(counts).some((count) => count.named === "Unread")
    ? undefined
    : counts;
}

/** A caller the plane serves, and the settings it is answered under. */
interface PoolAdmitted {
  readonly identity: PoolPlaneIdentity;
  readonly settings: WorkerPoolPollSettings;
}

/** The plane's settings, naming images under the former hosts to a bearer accepted only through a former audience where the plane names any. */
function poolCallerSettings(
  service: PoolPlaneService,
  bearer: AuthenticatedBearer,
): WorkerPoolPollSettings {
  return bearer.viaFormerAudience === true &&
    service.formerImageHosts !== undefined
    ? { ...service.settings, imageHosts: service.formerImageHosts }
    : service.settings;
}

/**
 * What resolving a caller came to. `Unknown` and `Unavailable` are kept apart
 * for the reason the authority keeps a refusal and an outage apart: one is a
 * pool that should stop, and the other is a pool that should ask again.
 */
type PoolCaller =
  | ({ readonly caller: "Pool" } & PoolAdmitted)
  | { readonly caller: "InvalidToken" }
  | { readonly caller: "Unknown" }
  | { readonly caller: "Unavailable" };

function poolBearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return header?.startsWith("Bearer ") && header.length > "Bearer ".length
    ? header.slice("Bearer ".length)
    : undefined;
}

/** The pool whose token `token` is, or which of the three refusals it met. */
async function poolCaller(
  service: PoolPlaneService,
  token: string | undefined,
): Promise<PoolCaller> {
  if (token === undefined) return { caller: "InvalidToken" };
  const authenticated = await service.authentication.authenticateBearer(token);
  if (authenticated.authenticated === "InvalidToken")
    return { caller: "InvalidToken" };
  if (authenticated.authenticated === "AuthorityUnavailable")
    return { caller: "Unavailable" };
  let identity: PoolPlaneIdentity | undefined;
  try {
    identity = await workerPoolAdmitted(
      {
        personal: service.personal,
        chatHosts: service.chatHosts,
      },
      service.access,
      authenticated.bearer.principal,
    );
  } catch (failure) {
    if (failure instanceof ProjectAccessUnavailable)
      return { caller: "Unavailable" };
    throw failure;
  }
  return identity === undefined
    ? { caller: "Unknown" }
    : {
        caller: "Pool",
        identity,
        settings: poolCallerSettings(service, authenticated.bearer),
      };
}

/**
 * The one answer each refusal is given, so no route spells a status of its
 * own. The status is the whole answer: a pool reads nothing else from it.
 */
function poolRefused(
  reply: FastifyReply,
  caller: Exclude<PoolCaller["caller"], "Pool">,
): FastifyReply {
  switch (caller) {
    case "InvalidToken":
      return reply.code(401).send();
    case "Unknown":
      return reply.code(404).send();
    case "Unavailable":
      return reply.code(503).send();
  }
}

/** Serves `handler` at one route for the pool its bearer names, every other caller refused before any of its body is read. */
function poolPlaneRoute(
  app: FastifyInstance,
  service: PoolPlaneService,
  route: Omit<PlaneRoute, "released">,
  handler: (
    request: FastifyRequest,
    reply: FastifyReply,
    admitted: PoolAdmitted,
  ) => Promise<unknown>,
): void {
  planeRouteServed(
    app,
    { ...route, released: poolPlaneContractChecked },
    async (request, reply) => {
      const caller = await poolCaller(service, poolBearer(request));
      if (caller.caller !== "Pool") {
        void poolRefused(reply, caller.caller);
        return undefined;
      }
      if (
        caller.identity.kind === "ChatHost" &&
        !workerContractImplements("ChatHost", workerContractPeer(request))
      ) {
        void reply.code(contractVersionRefusalStatus).send(chatHostRefusal);
        return undefined;
      }
      return { identity: caller.identity, settings: caller.settings };
    },
    handler,
  );
}

/** What a chat host not implementing `ChatHost` is answered with on every route. */
const chatHostRefusal = contractVersionRefusal(workerContractChatHost);

/** The assignment a settlement's path names, held to the same bound as everywhere else on the wire. */
function poolAssignmentNamed(request: FastifyRequest): string | undefined {
  const named = workerPoolAssignmentIdentitySchema.safeParse(
    (request.params as Record<string, unknown>)["assignment"],
  );
  return named.success ? named.data : undefined;
}

/** What a poll's query asks: what it holds, its room for each kind of work, and a chat host's idle bound, its threads' capabilities and their ticket wakes where it named them. */
function poolPollQueryAsked(
  query: ReturnType<ReturnType<typeof workerPoolPollQuerySchema>["parse"]>,
): WorkerPoolAskedQuery {
  const idleSecs = query[workerPoolPollQuery.idleSecs];
  const sessionCapabilities = query[workerPoolPollQuery.sessionCapabilities];
  const ticketWakes = query[workerPoolPollQuery.ticketWakes];
  return {
    held: query[workerPoolPollQuery.held],
    wanted: query[workerPoolPollQuery.wanted],
    wantedSessions: query[workerPoolPollQuery.wantedSessions],
    ...(idleSecs === undefined ? {} : { idleSecs }),
    ...(sessionCapabilities === undefined ? {} : { sessionCapabilities }),
    ...(ticketWakes === undefined ? {} : { ticketWakes }),
  };
}

/** The reconciliation poll, which is the whole of what a pool asks for. */
function poolAssignmentsRoute(
  app: FastifyInstance,
  service: PoolPlaneService,
): void {
  poolPlaneRoute(
    app,
    service,
    {
      method: "GET",
      url: workerPoolPollRoute,
      bodyBytesMax: planeJsonObjectBytesMax(),
    },
    async (request, reply, { identity, settings }) => {
      const query = workerPoolPollQuerySchema(
        workerPoolHeldNamedMax(settings),
      ).safeParse(request.query);
      if (!query.success) return reply.code(400).send();
      const capabilities = poolCapabilitiesNamed(request);
      if (capabilities.named === "Unread") return reply.code(400).send();
      const counts = poolCountsNamed(request);
      if (counts === undefined) return reply.code(400).send();
      const { ceiling, room, wait } = counts;
      const runner = poolRunnerNamed(request);
      const contract = workerContractPeer(request);
      poolPolledHeld(service, identity, runner, room, ceiling);
      let polled: Awaited<ReturnType<typeof workerPoolPoll>>;
      try {
        polled = await workerPoolPoll(
          poolPorts(service),
          identity,
          {
            ...poolPollQueryAsked(query.data),
            ...(runner === undefined ? {} : { runner }),
            ...(capabilities.named === "Set"
              ? { capabilities: capabilities.capabilities }
              : {}),
            credentials: poolCredentialsNamed(request),
            ...(ceiling.named === "Count"
              ? { memoryCeilingMib: ceiling.count }
              : {}),
            ...(room.named === "Count" ? { memoryRoomMib: room.count } : {}),
            ...(wait.named === "Count" ? { pollWaitSecs: wait.count } : {}),
            contract,
          },
          settings,
        );
      } catch (failure) {
        if (failure instanceof ProjectAccessUnavailable)
          return poolRefused(reply, "Unavailable");
        throw failure;
      }
      if (polled.polled === "HeldOverBound") return reply.code(400).send();
      const release = workerRunnerReleaseAnswered(
        service.releases,
        runner,
        contract,
      );
      return reply
        .code(200)
        .send(
          release === undefined ? polled.answer : { ...polled.answer, release },
        );
    },
  );
}

/** A personal runner as its reports are held, and a chat host as none. */
function poolReporter(
  identity: PoolPlaneIdentity,
): WorkerPoolReporter | undefined {
  return identity.kind === "ChatHost" ? undefined : identity;
}

/** Holds what a poll named of its runner and its memory, for a caller whose reports are held. */
function poolPolledHeld(
  service: PoolPlaneService,
  identity: PoolPlaneIdentity,
  runner: WorkerRunner | undefined,
  room: WorkerRunnerCountNamed,
  ceiling: WorkerRunnerCountNamed,
): void {
  const reporter = poolReporter(identity);
  if (reporter === undefined) return;
  const polled: WorkerPoolPolled = {
    ...(runner === undefined ? {} : { runner }),
    ...(room.named === "Count" ? { memoryRoomMib: room.count } : {}),
    ...(ceiling.named === "Count" ? { memoryCeilingMib: ceiling.count } : {}),
  };
  service.reports.polled(reporter, polled);
}

/** A runner's report of itself, held against the caller its bearer names whatever the body says. */
function poolReportRoute(
  app: FastifyInstance,
  service: PoolPlaneService,
): void {
  poolPlaneRoute(
    app,
    service,
    {
      method: "POST",
      url: workerRunnerReportRoute,
      bodyBytesMax: workerRunnerReportBytesMax,
    },
    (request, reply, { identity }) => {
      const reporter = poolReporter(identity);
      if (reporter === undefined)
        return Promise.resolve(reply.code(404).send());
      const report = workerRunnerReportSchema.safeParse(request.body);
      if (!report.success) return Promise.resolve(reply.code(400).send());
      service.reports.reported(reporter, report.data);
      return Promise.resolve(reply.code(204).send());
    },
  );
}

/**
 * The three settlements a pool can report, each one the path rather than the
 * body: an accepted assignment is already leased and needs no write, a refusal
 * is evidence its attempt ends on, and an unavailable releases the assignment.
 */
function poolOutcomeRoutes(
  app: FastifyInstance,
  service: PoolPlaneService,
): void {
  for (const outcome of workerPoolSettlementOutcomes)
    poolPlaneRoute(
      app,
      service,
      {
        method: "POST",
        url: workerPoolSettlementRoutes[outcome],
        bodyBytesMax: poolPlaneSettlementBytesMax,
      },
      async (request, reply, { identity }) =>
        poolOutcomeAnswered(service, request, reply, identity, outcome),
    );
}

async function poolOutcomeAnswered(
  service: PoolPlaneService,
  request: FastifyRequest,
  reply: FastifyReply,
  identity: PoolPlaneIdentity,
  outcome: AssignmentOutcome["outcome"],
): Promise<unknown> {
  const assignment = poolAssignmentNamed(request);
  if (assignment === undefined) return reply.code(400).send();
  const body =
    request.body === undefined || request.body === null ? {} : request.body;
  const offered = assignmentOutcomeSchema.safeParse({
    outcome,
    ...(body as Record<string, unknown>),
  });
  if (!offered.success) return reply.code(400).send();
  const settled = await workerPoolSettled(
    poolPorts(service),
    identity,
    assignment,
    offered.data,
  );
  return settled ? reply.code(204).send() : reply.code(409).send();
}

/** Where the image registry's front asks whether one request may pass, outside `/v1` so the pool plane's public address never serves it. */
const poolPullAuthorizeRoute = "/registry/authorize";

/** The challenge that makes a registry client send its credential at all. */
const poolPullChallenge = 'Basic realm="chuggy-registry"';

const poolPullBase64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;

/** The password a Basic credential carries, which is the pool's own token, whatever user it names. */
function poolPullPassword(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (header?.startsWith("Basic ") !== true) return undefined;
  const encoded = header.slice("Basic ".length);
  if (!poolPullBase64.test(encoded)) return undefined;
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  return colon === -1 ? undefined : decoded.slice(colon + 1);
}

function poolPullForwarded(
  request: FastifyRequest,
  name: "x-forwarded-method" | "x-forwarded-uri",
): string | undefined {
  const value = request.headers[name];
  return typeof value === "string" ? value : undefined;
}

/** The status the front is answered with, which is the whole of what it passes on. */
type PoolPullAnswer = 200 | 401 | 403 | 503;

/** A caller no registration names is 403 here, because a registry client reports that as denied where a 404 reads as an image that is not there. */
const poolPullRefused = {
  InvalidToken: 401,
  Unknown: 403,
  Unavailable: 503,
} as const satisfies Record<
  Exclude<PoolCaller["caller"], "Pool">,
  PoolPullAnswer
>;

async function poolPullAnswered(
  service: PoolPlaneService,
  request: FastifyRequest,
): Promise<PoolPullAnswer> {
  const caller = await poolCaller(service, poolPullPassword(request));
  if (caller.caller !== "Pool") return poolPullRefused[caller.caller];
  const pull = workerPoolImagePullRequested(
    poolPullForwarded(request, "x-forwarded-method"),
    poolPullForwarded(request, "x-forwarded-uri"),
  );
  if (pull === undefined) return 403;
  const held = await workerPoolHeldImages(
    poolPorts(service),
    caller.identity,
    caller.settings,
  );
  return workerPoolImagePullAllowed(pull, held, caller.settings.imageHosts)
    ? 200
    : 403;
}

/**
 * The image registry front's question, which names no release and, being a
 * GET, has no body read. A store that could not answer is an outage like the
 * issuer's or the authority's, and the front is told to have the client retry.
 */
function poolPullRoute(app: FastifyInstance, service: PoolPlaneService): void {
  app.get(poolPullAuthorizeRoute, async (request, reply) => {
    const answer = await poolPullAnswered(service, request).catch(
      () => 503 as const,
    );
    if (answer === 401)
      void reply.header("www-authenticate", poolPullChallenge);
    return reply.code(answer).send();
  });
}

export function createPoolPlaneApp(service: PoolPlaneService): FastifyInstance {
  const app = planeApp();
  workerContractNamed(app);
  planeHealthRoutes(app, service.ready);
  poolAssignmentsRoute(app, service);
  poolOutcomeRoutes(app, service);
  poolReportRoute(app, service);
  poolPullRoute(app, service);
  return app;
}
