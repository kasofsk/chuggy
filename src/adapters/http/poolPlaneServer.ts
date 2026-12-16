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

const poolPlaneContractChecked = workerContractChecked(
  workerPoolContractAccepted,
);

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
  readonly releases: WorkerRunnerReleases;
  readonly reports: WorkerPoolReports;
  readonly settings: WorkerPoolPollSettings;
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

function poolRunnerNamed(request: FastifyRequest): WorkerRunner | undefined {
  const named = request.headers[workerRunnerHeader];
  return workerRunnerOf(Array.isArray(named) ? named.join(", ") : named);
}

function poolCapabilitiesNamed(
  request: FastifyRequest,
): WorkerRunnerCapabilitiesNamed {
  const named = request.headers[workerRunnerCapabilitiesHeader];
  return workerRunnerCapabilitiesOf(
    Array.isArray(named) ? named.join(", ") : named,
  );
}

function poolCredentialsNamed(
  request: FastifyRequest,
): WorkerRunnerCredentials {
  const named = request.headers[workerRunnerCredentialsHeader];
  return workerRunnerCredentialsOf(
    Array.isArray(named) ? named.join(", ") : named,
  );
}

function poolCountNamed(
  request: FastifyRequest,
  header: string,
): WorkerRunnerCountNamed {
  const named = request.headers[header];
  return workerRunnerCountOf(Array.isArray(named) ? named.join(", ") : named);
}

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

interface PoolAdmitted {
  readonly identity: PoolPlaneIdentity;
  readonly settings: WorkerPoolPollSettings;
}

function poolCallerSettings(
  service: PoolPlaneService,
  bearer: AuthenticatedBearer,
): WorkerPoolPollSettings {
  return bearer.viaFormerAudience === true &&
    service.formerImageHosts !== undefined
    ? { ...service.settings, imageHosts: service.formerImageHosts }
    : service.settings;
}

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

const chatHostRefusal = contractVersionRefusal(workerContractChatHost);

function poolAssignmentNamed(request: FastifyRequest): string | undefined {
  const named = workerPoolAssignmentIdentitySchema.safeParse(
    (request.params as Record<string, unknown>)["assignment"],
  );
  return named.success ? named.data : undefined;
}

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

function poolReporter(
  identity: PoolPlaneIdentity,
): WorkerPoolReporter | undefined {
  return identity.kind === "ChatHost" ? undefined : identity;
}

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

const poolPullAuthorizeRoute = "/registry/authorize";

const poolPullChallenge = 'Basic realm="chuggy-registry"';

const poolPullBase64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;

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

type PoolPullAnswer = 200 | 401 | 403 | 503;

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
