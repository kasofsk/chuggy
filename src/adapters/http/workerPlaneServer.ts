import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";

import {
  nativeHttpPageItemsMax,
  nativeHttpPathSegmentCharsMax,
  repositoryIdentityCharsMax,
  runConfigurationBytesMax,
  runContextItemsMax,
  runContextNameCharsMax,
  runContextPageReadingsMax,
  runContextPathCharsMax,
  runModelCharsMax,
  runOutcomeLabelCharsMax,
  runToolUseIdCharsMax,
  runTranscriptBatchBytesMax,
  runTranscriptBatchesMax,
  sessionIdentityCharsMax,
  sessionTurnContextReadingsMax,
  sessionLiveEventsMax,
  sessionLiveMessageCharsMax,
  sessionLiveTextBytesMax,
  sessionStoreBatchBytesMax,
  sessionStoreBatchesMax,
  sessionStorePageBatchesMax,
  sessionTurnModelCharsMax,
  sessionTurnResultCharsMax,
  sessionTurnToolNameCharsMax,
  sessionTurnToolsMax,
  textCodePointsCount,
} from "../../contract/http.ts";
import {
  isSessionStoreStream,
  sessionBearerPattern,
  sessionCredentialSchema,
  sessionEndedSchema,
  sessionPlaneRoutes,
  sessionReferenceSchema,
  sessionStandingSchema,
  sessionTicketWakesChoiceSchema,
  sessionWakeSchema,
  sessionTurnAnswerSchema,
  sessionTurnFailureSchema,
  sessionTurnLiveSchema,
  sessionTurnStoppedSchema,
  type SessionPlaneRouteName,
} from "../../contract/sessionPlane.ts";
import {
  threadTicketWakesEffective,
  type ThreadTicketWakes,
} from "../../contract/threadWake.ts";
import {
  workerContractImplements,
  type WorkerContractPeer,
} from "../../contract/workerContract.ts";
import { resultManifestTextCharsMax } from "../../contract/workerDocuments.ts";
import {
  workTaskCredentialsListed,
  type WorkTaskAnswer,
} from "../../contract/workerTask.ts";
import type {
  WorkerHeldCredentialBundle,
  workerHeldCredentialSchema,
  workerHeldCredentialsAnswerSchema,
} from "../../contract/workerPlane.ts";
import {
  heldCredentialSecretCharsMax,
  workerPlaneBytesMediaType,
  workerPlaneInputArtifactBytesMax,
  workerCredentialSchema,
  workerHeldCredentialsMax,
  workerHeldCredentialsSchema,
  workerPlaneRoutes,
  workerRunContextSchema,
  workerRunEndedSchema,
  workerRunTotalsSchema,
  workerRunTurnsSchema,
  type WorkerCredentialAbsent,
  type WorkerPlaneRoute,
  type WorkerPlaneRouteName,
} from "../../contract/workerPlane.ts";
import {
  asSessionBearerSecret,
  asSessionStoreStream,
  asSessionTurnId,
  type SessionBearerSecret,
  type SessionCapability,
  type SessionTurnInputKind,
  type SessionStoreStream,
  type SessionTurnId,
} from "../../interpreter/agentSession.ts";
import {
  sessionContainerEnded,
  type SessionAttemptHoldPort,
  type SessionAttemptLossPort,
  type SessionHeartbeatPort,
  type SessionLivePublishPort,
  type SessionPlaneAuthority,
  type SessionPlaneIdentity,
  type SessionReferenceBound,
  type SessionReferencePort,
  type SessionStandingPort,
  type SessionTicketWakesPort,
  type SessionStoreQueryPort,
  type SessionStoreRecordPort,
  type SessionTurnAnswered,
  type SessionTurnClaimPort,
  type SessionTurnFailed,
  type SessionTurnSettlePort,
  type SessionTurnWatchPort,
} from "../../interpreter/sessionPlane.ts";
import type {
  SessionStoreReadPort,
  SessionStoreWritePort,
} from "../../interpreter/sessionStore.ts";
import {
  asAttemptCapabilitySecret,
  type AttemptCapabilitySecret,
} from "../../interpreter/executionScheduler.ts";
import {
  runConfigurationPath,
  runTranscriptBatchPath,
  type RunEvidenceStored,
  type RunTotals,
  type RunUsage,
  type WorkerRunConfigurationPort,
  type WorkerRunContextPort,
  type WorkerRunEndedPort,
  type WorkerRunTotalPort,
  type WorkerRunTranscriptPort,
  type WorkerRunTurnsPort,
} from "../../interpreter/runEvidence.ts";
import {
  asRepositoryId,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import {
  asProjectArtifactId,
  type ProjectArtifactPort,
} from "../../interpreter/finalizerPreparation.ts";
import {
  workerPlaneCredentialRepository,
  type WorkerPlaneCredentialMinted,
  type WorkerPlaneCredentialMinting,
  type WorkerPlaneCredentialUnreached,
} from "../../interpreter/workerPlaneCredentials.ts";
import {
  credentialResolver,
  type CredentialResolver,
  type CredentialsResolved,
} from "../../interpreter/credentialIssuers.ts";
import {
  jobIdentityIssuerBasePath,
  type JobIdentityIssuing,
} from "../../interpreter/jobIdentityIssuerSettings.ts";
import {
  jobIdentityDiscovery,
  jobIdentityIssuer,
  jobIdentityIssuerCharsMax,
  type JobIdentityIssuer,
} from "../../interpreter/jobIdentityToken.ts";
import {
  threadJobWake,
  type ThreadJobWakeService,
} from "../../interpreter/threadWake.ts";
import {
  artifactPathRejection,
  asArtifactDigest,
  type ArtifactFailure,
  type ArtifactPath,
  type ArtifactSite,
  type ManifestRejection,
} from "../../interpreter/resultManifest.ts";
import {
  workerContractAccepted,
  type WorkerArtifactReservationPort,
  type WorkerArtifactStored,
  type WorkerArtifactUploadPort,
  type WorkerAttemptHeartbeatPort,
  type WorkerAttemptAuthority,
  type WorkerPlaneAuthority,
  type WorkerReportPort,
  type WorkerTaskPort,
  type WorkerTaskRead,
} from "../../interpreter/workerPlane.ts";
import {
  sessionTask,
  workTask,
  type SessionTask,
  type SessionTaskLaunch,
} from "../../interpreter/workerTask.ts";
import {
  planeApp,
  planeJsonObjectBytesMax,
  planeJsonTextBytesMax,
  planeRouteServed,
} from "./planeRoutes.ts";
import {
  workerContractChecked,
  workerContractNamed,
  workerContractPeer,
} from "./workerContractVersion.ts";

/** The probes the cluster sends, which no worker calls and so the worker contract does not name. */
export const workerPlaneHealthRoutes = {
  live: { method: "GET", path: "/health/live" },
  ready: { method: "GET", path: "/health/ready" },
} as const satisfies Readonly<Record<string, WorkerPlaneRoute>>;

/** Where a store route's own segments begin, which is what the raw url is cut at. */
const sessionStorePrefix = sessionPlaneRoutes.storeBatch.path.replace(
  /\*$/u,
  "",
);

/** An attempt its bearer was found by, and that bearer. */
interface WorkerAttemptCaller {
  readonly authority: WorkerAttemptAuthority;
  readonly secret: AttemptCapabilitySecret;
}

/** A live attempt its own task read found by its bearer, and what that read found. */
interface WorkerAttemptTaskCaller {
  readonly task: WorkerTaskRead;
  readonly secret: AttemptCapabilitySecret;
}

/** A live session its bearer was found by, and that bearer. */
interface SessionCaller {
  readonly identity: SessionPlaneIdentity;
  readonly secret: SessionBearerSecret;
}

/**
 * The task route's caller, in either bearer language: a session found live as
 * every session route finds one, or an attempt's bearer, whose task read is at
 * once the route's work and its authentication.
 */
type WorkerTaskCaller =
  | { readonly bearer: "Attempt"; readonly secret: AttemptCapabilitySecret }
  | ({ readonly bearer: "Session" } & SessionCaller);

/** Who each kind of route answers, found from its bearer before any byte of its body is read. */
interface WorkerPlaneCallers {
  /** An attempt the authority knows, live or not, because a report from a fenced one is the ingest's to refuse. */
  readonly Attempt: WorkerAttemptCaller;
  readonly LiveAttempt: WorkerAttemptCaller;
  /** A live attempt found by its task read, which is at once its authentication and the grant the scheduler recorded for it. */
  readonly AttemptTask: WorkerAttemptTaskCaller;
  readonly Session: SessionCaller;
  readonly Task: WorkerTaskCaller;
}

/**
 * What one route is served with: who it answers, and the most of a body it
 * takes. A `stored` body is bytes kept as they came, whose excess the route's
 * own answers name as a spent quota rather than the framework's refusal.
 */
interface WorkerPlaneServed {
  readonly caller: keyof WorkerPlaneCallers;
  readonly stored: boolean;
  readonly bodyBytesMax: number;
}

/** A route that reads no body, bounded by the empty object a client may send it anyway. */
const workerPlaneBodyless = {
  stored: false,
  bodyBytesMax: planeJsonObjectBytesMax(),
} as const;

/** The widest code point UTF-8 writes, which is what a text bounded in code points weighs per code point. */
const utf8CodePointBytesMax = 4;

/** A page of model usages, each one object naming its model. */
const workerRunPageBytesMax =
  nativeHttpPageItemsMax * planeJsonObjectBytesMax(runModelCharsMax);

/** A page of turns, each one object naming its model and the subagent call it was made under. */
const workerRunTurnsPageBytesMax =
  nativeHttpPageItemsMax *
  planeJsonObjectBytesMax(runModelCharsMax, runToolUseIdCharsMax);

/** One list of a context reading, full, each entry one object naming `texts`. */
function workerRunContextListBytesMax(...texts: readonly number[]): number {
  return runContextItemsMax * planeJsonObjectBytesMax(...texts);
}

/**
 * One context reading at its heaviest: the reading, its compaction and its
 * window's objects, and every list of the window full.
 */
const workerRunContextReadingBytesMax =
  planeJsonObjectBytesMax(runModelCharsMax) +
  4 * planeJsonObjectBytesMax() +
  workerRunContextListBytesMax(runContextPathCharsMax) +
  workerRunContextListBytesMax(runContextNameCharsMax, runContextNameCharsMax) +
  6 * workerRunContextListBytesMax(runContextNameCharsMax);

/** The job routes a run's figures are posted to, each a JSON body bounded by the most it may carry. */
const workerPlaneServedRunFigures = {
  runTurns: {
    caller: "LiveAttempt",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax() + workerRunTurnsPageBytesMax,
  },
  runTotals: {
    caller: "LiveAttempt",
    stored: false,
    bodyBytesMax:
      planeJsonObjectBytesMax(
        runOutcomeLabelCharsMax,
        runOutcomeLabelCharsMax,
      ) +
      planeJsonObjectBytesMax() +
      workerRunPageBytesMax,
  },
  runContext: {
    caller: "LiveAttempt",
    stored: false,
    bodyBytesMax:
      planeJsonObjectBytesMax() +
      runContextPageReadingsMax * workerRunContextReadingBytesMax,
  },
  runEnded: {
    caller: "LiveAttempt",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(),
  },
} as const;

/** Every job route as it is served, an artifact bounded by the upload bound its deployment chose. */
export function workerPlaneServed(uploadBytesMax: number) {
  return {
    input: { caller: "LiveAttempt", ...workerPlaneBodyless },
    inputArtifact: { caller: "LiveAttempt", ...workerPlaneBodyless },
    task: { caller: "Task", ...workerPlaneBodyless },
    heartbeat: { caller: "LiveAttempt", ...workerPlaneBodyless },
    artifact: {
      caller: "LiveAttempt",
      stored: true,
      bodyBytesMax: uploadBytesMax,
    },
    report: {
      caller: "Attempt",
      stored: false,
      bodyBytesMax: resultManifestTextCharsMax * utf8CodePointBytesMax,
    },
    runConfiguration: {
      caller: "LiveAttempt",
      stored: true,
      bodyBytesMax: runConfigurationBytesMax,
    },
    runTranscript: {
      caller: "LiveAttempt",
      stored: true,
      bodyBytesMax: runTranscriptBatchBytesMax,
    },
    ...workerPlaneServedRunFigures,
    credential: {
      caller: "LiveAttempt",
      stored: false,
      bodyBytesMax: planeJsonObjectBytesMax(repositoryIdentityCharsMax),
    },
    heldCredentials: {
      caller: "AttemptTask",
      stored: false,
      bodyBytesMax: planeJsonObjectBytesMax(
        ...Array.from(
          { length: workerHeldCredentialsMax },
          () => nativeHttpPathSegmentCharsMax,
        ),
      ),
    },
  } as const satisfies Readonly<
    Record<WorkerPlaneRouteName, WorkerPlaneServed>
  >;
}

/** One answered turn: its identity and its result, a measurement naming its model and each of its tools, and every reading it may carry at its heaviest. */
const sessionTurnAnswerBytesMax =
  planeJsonObjectBytesMax(sessionIdentityCharsMax, sessionTurnResultCharsMax) +
  planeJsonObjectBytesMax(sessionTurnModelCharsMax) +
  sessionTurnToolsMax * planeJsonTextBytesMax(sessionTurnToolNameCharsMax) +
  sessionTurnContextReadingsMax * workerRunContextReadingBytesMax;

/** One post of live events: its turn, and each event naming its message and carrying a text that holds no more characters than it may weigh. */
const sessionTurnLiveBytesMax =
  planeJsonObjectBytesMax(sessionIdentityCharsMax) +
  sessionLiveEventsMax *
    planeJsonObjectBytesMax(
      sessionLiveMessageCharsMax,
      sessionLiveTextBytesMax,
    );

/** Every session route as it is served. */
export const sessionPlaneServed = {
  facts: { caller: "Session", ...workerPlaneBodyless },
  heartbeat: { caller: "Session", ...workerPlaneBodyless },
  reference: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(sessionIdentityCharsMax),
  },
  turn: { caller: "Session", ...workerPlaneBodyless },
  turnAnswer: {
    caller: "Session",
    stored: false,
    bodyBytesMax: sessionTurnAnswerBytesMax,
  },
  turnFailure: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(sessionIdentityCharsMax),
  },
  turnLive: {
    caller: "Session",
    stored: false,
    bodyBytesMax: sessionTurnLiveBytesMax,
  },
  turnStopped: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(sessionIdentityCharsMax),
  },
  held: { caller: "Session", ...workerPlaneBodyless },
  standing: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(),
  },
  ticketWakes: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(),
  },
  wake: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(
      sessionIdentityCharsMax,
      sessionIdentityCharsMax,
    ),
  },
  storeStreams: { caller: "Session", ...workerPlaneBodyless },
  storeBatch: {
    caller: "Session",
    stored: true,
    bodyBytesMax: sessionStoreBatchBytesMax,
  },
  storePage: { caller: "Session", ...workerPlaneBodyless },
  credential: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(repositoryIdentityCharsMax),
  },
  ended: {
    caller: "Session",
    stored: false,
    bodyBytesMax: planeJsonObjectBytesMax(),
  },
} as const satisfies Readonly<Record<SessionPlaneRouteName, WorkerPlaneServed>>;

/** One route's handler, handed the caller its hook admitted. */
type WorkerPlaneHandler<Kind extends keyof WorkerPlaneCallers> = (
  request: FastifyRequest,
  reply: FastifyReply,
  caller: WorkerPlaneCallers[Kind],
) => Promise<unknown>;

/** Registers the route `name` names, its handler handed the caller that route's entry says it answers. */
type WorkerPlaneRegistrar<
  Served extends Readonly<Record<keyof Served, WorkerPlaneServed>>,
> = <Name extends keyof Served>(
  name: Name,
  handler: WorkerPlaneHandler<Served[Name]["caller"]>,
) => void;

type WorkerJobRegistrar = WorkerPlaneRegistrar<
  ReturnType<typeof workerPlaneServed>
>;
type SessionRegistrar = WorkerPlaneRegistrar<typeof sessionPlaneServed>;

/** A contract route's refusal of a release outside the range the job and session planes serve. */
const workerPlaneContractChecked = workerContractChecked(
  workerContractAccepted,
);

/** A stored body past its route's bound, answered as that route's own answers name it. */
function workerPlaneOverQuota(reply: FastifyReply): FastifyReply {
  return reply.code(413).send({ action: "stop", reason: "QuotaExceeded" });
}

/** How each kind of caller is found from a request's bearer. */
type WorkerPlaneCallerFinders = {
  readonly [Kind in keyof WorkerPlaneCallers]: (
    request: FastifyRequest,
  ) => Promise<WorkerPlaneCallers[Kind] | undefined>;
};

function workerPlaneCallerFinders(
  service: WorkerPlaneServerService,
): WorkerPlaneCallerFinders {
  const sessions = service.sessions;
  return {
    Attempt: (request) => workerAttemptCaller(service, request),
    LiveAttempt: async (request) => {
      const caller = await workerAttemptCaller(service, request);
      return caller?.authority.live === true ? caller : undefined;
    },
    Session: (request) =>
      sessions === undefined
        ? Promise.resolve(undefined)
        : sessionCaller(sessions, request),
    Task: (request) => workerTaskCaller(sessions, request),
    AttemptTask: (request) => workerAttemptTaskCaller(service, request),
  };
}

/** Admits the caller `kind` names, answering every request it does not find alike. */
function workerPlaneAdmitted<Kind extends keyof WorkerPlaneCallers>(
  finders: WorkerPlaneCallerFinders,
  kind: Kind,
): (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<WorkerPlaneCallers[Kind] | undefined> {
  const found: (
    request: FastifyRequest,
  ) => Promise<WorkerPlaneCallers[Kind] | undefined> = finders[kind];
  return async (request, reply) => {
    const caller = await found(request);
    if (caller === undefined) void reply.code(401).send({ action: "stop" });
    return caller;
  };
}

/** A registrar for one route table, each route refusing a release this plane does not serve and then any caller it does not answer. */
function workerPlaneRegistrar<
  Served extends Readonly<Record<keyof Served, WorkerPlaneServed>>,
>(
  app: FastifyInstance,
  service: WorkerPlaneServerService,
  routes: { readonly [Name in keyof Served]: WorkerPlaneRoute },
  served: Served,
): WorkerPlaneRegistrar<Served> {
  const finders = workerPlaneCallerFinders(service);
  return <Name extends keyof Served>(
    name: Name,
    handler: WorkerPlaneHandler<Served[Name]["caller"]>,
  ) => {
    const route = served[name];
    planeRouteServed(
      app,
      {
        method: routes[name].method,
        url: routes[name].path,
        bodyBytesMax: route.bodyBytesMax,
        released: workerPlaneContractChecked,
        ...(route.stored ? { oversized: workerPlaneOverQuota } : {}),
      },
      workerPlaneAdmitted<Served[Name]["caller"]>(finders, route.caller),
      handler,
    );
  };
}

/** The ports a run's own evidence is written through, every one attempt-fenced. */
export interface WorkerRunEvidencePorts {
  readonly configurations: WorkerRunConfigurationPort;
  readonly transcripts: WorkerRunTranscriptPort;
  readonly turns: WorkerRunTurnsPort;
  readonly totals: WorkerRunTotalPort;
  readonly context: WorkerRunContextPort;
  readonly endings: WorkerRunEndedPort;
}

/**
 * Everything one session pod is answered through: the durable ports, the store
 * its bytes land in, and the bounds its mailbox waits under. It is one value
 * because it is one composition — a plane holding some of these and not others
 * could only answer a session wrongly.
 */
export interface SessionPlaneService {
  readonly authority: SessionPlaneAuthority;
  readonly heartbeats: SessionHeartbeatPort;
  readonly heartbeatLeaseSecs: number;
  readonly references: SessionReferencePort;
  readonly standings: SessionStandingPort;
  readonly ticketWakes: SessionTicketWakesPort;
  /**
   * How a thread's attempt on a chat host wakes its own thread, absent where
   * the plane was composed without the project access its checks ask, which
   * the route answers as not configured rather than waking unchecked.
   */
  readonly wakes?: ThreadJobWakeService;
  readonly turns: SessionTurnClaimPort;
  readonly settlements: SessionTurnSettlePort;
  readonly watches: SessionTurnWatchPort;
  readonly live: SessionLivePublishPort;
  readonly holds: SessionAttemptHoldPort;
  readonly losses: SessionAttemptLossPort;
  readonly records: SessionStoreRecordPort;
  readonly queries: SessionStoreQueryPort;
  readonly store: SessionStoreWritePort & SessionStoreReadPort;
  /** How often a waiting mailbox or a watch on a turn asks again, and for how long one request waits. */
  readonly turnPollIntervalMs: number;
  readonly turnPollSecsMax: number;
  /** How many of those waits are held at once, above which a caller is answered empty. */
  readonly pollsMax: number;
}

export interface WorkerPlaneServerService {
  readonly authority: WorkerPlaneAuthority;
  readonly tasks: WorkerTaskPort;
  readonly heartbeats: WorkerAttemptHeartbeatPort;
  readonly heartbeatLeaseSecs: number;
  readonly artifacts: WorkerArtifactUploadPort;
  /** Where a brief's own images are read back, to serve an input reference's bytes. */
  readonly projectArtifacts: Pick<ProjectArtifactPort, "readArtifact">;
  readonly reservations: WorkerArtifactReservationPort;
  readonly reports: WorkerReportPort;
  readonly runEvidence: WorkerRunEvidencePorts;
  /**
   * The session plane, where a deployment has composed one. A plane without it
   * serves no session route at all: an absent route is an answer a pod's
   * transport can act on, where a route standing in front of ports that are not
   * there could only answer wrongly.
   */
  readonly sessions?: SessionPlaneService;
  /**
   * The minting a deployment holding a forge app key composes. Without one both
   * credential routes answer not found, and a pod resolves the credential its
   * launcher mounted for the repository it works in.
   */
  readonly credentials?: WorkerPlaneCredentialMinting;
  /**
   * What the held-credential route answers through. Without one, no issuer
   * serves any name.
   */
  readonly heldCredentials?: CredentialResolver;
  /**
   * The identity issuer a deployment names. Without one, neither its discovery
   * documents nor its key set are served.
   */
  readonly identity?: JobIdentityIssuing;
  readonly ready: () => Promise<boolean>;
  readonly uploadBytesMax: number;
}

/** The offered totals as the durable port takes them, an absent label omitted and the credential kept inside them, and the account usage offered beside them, which a reader of totals is never answered with. */
function workerRunTotals(offered: z.infer<typeof workerRunTotalsSchema>): {
  readonly totals: RunTotals;
  readonly usage?: RunUsage;
} {
  const { resultSubtype, stopReason, usage, ...rest } = offered;
  return {
    totals: {
      ...rest,
      ...(resultSubtype === undefined ? {} : { resultSubtype }),
      ...(stopReason === undefined ? {} : { stopReason }),
    },
    ...(usage === undefined ? {} : { usage }),
  };
}

/** The status one refused evidence write is answered with, quota apart from refusal. */
function workerRunStatus(stored: RunEvidenceStored): number {
  return stored === "QuotaExceeded" ? 413 : 409;
}

/**
 * How many events one batch carries, counted as the newline-terminated records
 * it is written as, so the count is a property of the bytes and not a reading
 * of them.
 */
function workerRunEvents(content: Uint8Array): number {
  let events = 0;
  for (const byte of content) if (byte === 0x0a) events += 1;
  return events;
}

function workerHeartbeatRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("heartbeat", async (_request, reply, { authority, secret }) =>
    (await service.heartbeats.heartbeat(
      secret,
      authority.generation,
      service.heartbeatLeaseSecs,
    ))
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop" }),
  );
}

/** How long a provider may keep a tenant's discovery document or the key set before asking again. */
export const workerIdentityDocumentsCacheSecs = 300;

/** Where a tenant's discovery document and the key set are served, under the base URL's own path. */
export function workerIdentityRoutes(issuerBaseUrl: string) {
  const base = jobIdentityIssuerBasePath(issuerBaseUrl);
  return {
    discovery: {
      method: "GET",
      path: `${base}/:tenant/.well-known/openid-configuration`,
    },
    keySet: { method: "GET", path: `${base}/:tenant/jwks` },
  } as const satisfies Readonly<Record<string, WorkerPlaneRoute>>;
}

/** The issuer a request's tenant names, or nothing where the issuer function refuses it. */
function workerIdentityIssuerOf(
  identity: JobIdentityIssuing,
  request: FastifyRequest<{ Params: { tenant: string } }>,
): JobIdentityIssuer | undefined {
  const built = jobIdentityIssuer(
    identity.issuerBaseUrl,
    request.params.tenant,
  );
  return built.result === "Issuer" ? built.issuer : undefined;
}

/**
 * A tenant's discovery document and the key set, public because a provider
 * fetches them with no credential: they name no release, read no bearer and no
 * body, and answer any tenant the issuer function accepts, so they say nothing
 * of which tenants exist. The plane holding them bounds a path segment by the
 * longest issuer, so every tenant an issuer could hold reaches that function.
 */
function workerIdentityRoutesServed(
  app: FastifyInstance,
  identity: JobIdentityIssuing,
): void {
  const routes = workerIdentityRoutes(identity.issuerBaseUrl);
  const cacheControl = `public, max-age=${String(workerIdentityDocumentsCacheSecs)}`;
  for (const [route, document] of [
    [routes.discovery, jobIdentityDiscovery],
    [routes.keySet, () => identity.signer.keySet()],
  ] as const)
    app.route<{ Params: { tenant: string } }>({
      method: route.method,
      url: route.path,
      handler: async (request, reply) => {
        const issuer = workerIdentityIssuerOf(identity, request);
        if (issuer === undefined) {
          reply.callNotFound();
          return reply;
        }
        return reply
          .header("cache-control", cacheControl)
          .type("application/json")
          .send(document(issuer));
      },
    });
}

/** The probes, which name no release and no caller and read no body. */
function workerHealthRoutes(
  app: FastifyInstance,
  service: WorkerPlaneServerService,
): void {
  const { live, ready } = workerPlaneHealthRoutes;
  app.route({
    method: live.method,
    url: live.path,
    handler: () => ({ status: "live" }),
  });
  app.route({
    method: ready.method,
    url: ready.path,
    handler: async (_request, reply) =>
      (await service.ready())
        ? { status: "ready" }
        : reply.code(503).send({ status: "unready" }),
  });
}

/** An attempt the authority knows by the request's bearer, live or not, or nothing. */
async function workerAttemptCaller(
  service: WorkerPlaneServerService,
  request: FastifyRequest,
): Promise<WorkerAttemptCaller | undefined> {
  const secret = workerBearer(request);
  if (secret === undefined) return undefined;
  const authority = await service.authority.authenticate(secret);
  return authority === undefined ? undefined : { authority, secret };
}

/**
 * One attempt bearer as this plane reads it. A token written in the session
 * language is not offered here at all: the two languages are disjoint by
 * construction, and a token handed to the wrong authority is a token that
 * authority now has.
 */
function workerBearer(request: FastifyRequest) {
  const header = request.headers.authorization;
  if (header === undefined || !header.startsWith("Bearer ")) return undefined;
  const token = header.slice("Bearer ".length);
  return token.length > 0 &&
    token.length <= 256 &&
    !sessionBearerPattern.test(token)
    ? asAttemptCapabilitySecret(token)
    : undefined;
}

/** The task route's caller: a live session where the bearer is written in the session language, and otherwise an attempt's bearer. */
async function workerTaskCaller(
  sessions: SessionPlaneService | undefined,
  request: FastifyRequest,
): Promise<WorkerTaskCaller | undefined> {
  if (sessionBearer(request) === undefined) {
    const secret = workerBearer(request);
    return secret === undefined ? undefined : { bearer: "Attempt", secret };
  }
  const caller =
    sessions === undefined ? undefined : await sessionCaller(sessions, request);
  return caller === undefined ? undefined : { bearer: "Session", ...caller };
}

/** A live attempt its task read finds by the request's bearer, or nothing. */
async function workerAttemptTaskCaller(
  service: WorkerPlaneServerService,
  request: FastifyRequest,
): Promise<WorkerAttemptTaskCaller | undefined> {
  const secret = workerBearer(request);
  if (secret === undefined) return undefined;
  const task = await service.tasks.work(secret);
  return task?.live === true ? { task, secret } : undefined;
}

/** An attempt bearer's task, or nothing where the attempt is not live, or why a live one has none, naming its target ref, its target merge, the paths its push may not change and the files it hands back each only to a peer that reads it. */
async function workerTaskOf(
  service: WorkerPlaneServerService,
  secret: AttemptCapabilitySecret,
  peer: WorkerContractPeer,
): Promise<WorkTaskAnswer | "TaskNotRecorded" | undefined> {
  const found = await service.tasks.work(secret);
  if (found === undefined || !found.live) return undefined;
  if (found.invocation === undefined) return "TaskNotRecorded";
  const { targetRef, targetMerge, pushPathsRefused, handoffPaths, ...unnamed } =
    found.invocation;
  return {
    kind: "Work",
    ...workTask(found.identity, {
      ...unnamed,
      ...(targetRef !== undefined && workerContractImplements("TargetRef", peer)
        ? { targetRef }
        : {}),
      ...(targetMerge !== undefined &&
      workerContractImplements("TargetMerge", peer)
        ? { targetMerge }
        : {}),
      ...(pushPathsRefused !== undefined &&
      workerContractImplements("PushPathsRefused", peer)
        ? { pushPathsRefused }
        : {}),
      ...(handoffPaths !== undefined &&
      workerContractImplements("HandoffPaths", peer)
        ? { handoffPaths }
        : {}),
    }),
  };
}

/** A session's task, read only once the session authority has found it live, and naming its launch only to a peer whose runner launches it. */
async function sessionTaskOf(
  service: WorkerPlaneServerService,
  secret: SessionBearerSecret,
  peer: WorkerContractPeer,
): Promise<
  (SessionTask & Partial<SessionTaskLaunch>) | "TaskNotRecorded" | undefined
> {
  const found = await service.tasks.session(secret);
  if (found === undefined || !found.live) return undefined;
  if (found.invocation === undefined) return "TaskNotRecorded";
  return {
    ...sessionTask(found.identity, found.invocation),
    ...(workerContractImplements("RunnerSessions", peer) ? found.launch : {}),
  };
}

/**
 * The task a bearer's pod is launched with, less what its site adds, read by
 * the authority its bearer's language names. A session's is told from a work
 * task by its own kind.
 */
function workerTaskRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("task", async (request, reply, caller) => {
    const found =
      caller.bearer === "Attempt"
        ? await workerTaskOf(
            service,
            caller.secret,
            workerContractPeer(request),
          )
        : await sessionTaskOf(
            service,
            caller.secret,
            workerContractPeer(request),
          );
    if (found === undefined) return reply.code(401).send({ action: "stop" });
    if (found === "TaskNotRecorded")
      return reply
        .code(409)
        .send({ action: "stop", reason: "TaskNotRecorded" });
    return found;
  });
}

function workerInputRoute(register: WorkerJobRegistrar): void {
  register("input", (_request, _reply, { authority }) =>
    Promise.resolve({
      bundle: authority.inputBundle,
      digest: authority.inputBundleDigest,
      references: authority.inputs,
    }),
  );
}

/** The reference kind an image's own bytes are read under, restating the interpreter's roster member. */
const inputArtifactReferenceKind = "ProjectArtifact";

/**
 * One input reference's own bytes, to the attempt whose bundle names it and to
 * no other: the wildcard is read against `authority.inputs` before the store
 * is asked anything, so an identity this attempt's bundle never pinned is
 * answered not found whether or not some other project's store holds it.
 */
function workerInputArtifactRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("inputArtifact", async (request, reply, { authority }) => {
    const raw = (request.params as { "*": string })["*"];
    const named = authority.inputs.some(
      (reference) =>
        reference.kind === inputArtifactReferenceKind &&
        reference.reference === raw,
    );
    if (!named) return reply.code(404).send({ action: "stop" });
    const read = await service.projectArtifacts.readArtifact({
      partition: authority.partition,
      artifact: asProjectArtifactId(raw),
    });
    if (read.read === "NotFound")
      return reply.code(404).send({ action: "stop" });
    if (read.read === "Unavailable")
      return reply
        .header("retry-after", String(read.retryAfterSeconds))
        .code(503)
        .send({ action: "retry" });
    if (read.content.byteLength > workerPlaneInputArtifactBytesMax)
      return reply.code(413).send({ action: "stop", reason: "QuotaExceeded" });
    reply.header("content-type", workerPlaneBytesMediaType);
    return Buffer.from(read.content);
  });
}

function workerUploadRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("artifact", async (request, reply, { authority, secret }) => {
    const path = (request.params as { "*": string })["*"];
    if (!(request.body instanceof Uint8Array))
      return reply.code(415).send({ action: "stop" });
    if (artifactPathRejection(path) !== undefined)
      return reply.code(400).send({ action: "stop", reason: "InvalidPath" });
    const digest = createHash("sha256").update(request.body).digest("hex");
    const reserved = await service.reservations.reserve({
      secret,
      path,
      digest,
      bytes: request.body.byteLength,
    });
    if (reserved.reserved !== "Reserved")
      return reply
        .code(reserved.reserved === "QuotaExceeded" ? 413 : 409)
        .send({ action: "stop", reason: reserved.reserved });
    const stored = await service.artifacts.store({
      authority,
      path,
      content: request.body,
    });
    switch (stored.stored) {
      case "Stored":
        return reply.code(204).send();
      case "Conflict":
        return reply.code(409).send({ action: "stop" });
      case "Refused":
        return reply
          .code(stored.reason === "InvalidPath" ? 400 : 413)
          .send({ action: "stop", reason: stored.reason });
      case "Unavailable":
        return reply
          .header("retry-after", String(stored.retryAfterSeconds))
          .code(503)
          .send({ action: "retry" });
    }
  });
}

/**
 * What one refused write answers with, decided before any of it is sent. It is
 * the plane's and not a run's: a status, a body and a retry interval are what
 * every route here refuses with, and a second copy under a session name would
 * be a second renderer to keep true.
 */
interface WorkerPlaneRefusal {
  readonly status: number;
  readonly body: Readonly<Record<string, string>>;
  readonly retryAfterSeconds?: number;
}

/** The refusal storing one object earned, or nothing where its bytes are kept. */
function workerRunObjectRefusal(
  kept: WorkerArtifactStored,
): WorkerPlaneRefusal | undefined {
  switch (kept.stored) {
    case "Stored":
      return undefined;
    case "Conflict":
      return { status: 409, body: { action: "stop", reason: "Conflict" } };
    case "Refused":
      return {
        status: kept.reason === "InvalidPath" ? 400 : 413,
        body: { action: "stop", reason: kept.reason },
      };
    case "Unavailable":
      return {
        status: 503,
        body: { action: "retry" },
        retryAfterSeconds: kept.retryAfterSeconds,
      };
  }
}

/**
 * The bytes of one run-evidence object, kept before the row that points at
 * them: an object no row names is inert, while a row whose object is absent is
 * a hole the transcript's own high-water mark would then advance past.
 */
async function workerRunObjectKept(
  service: WorkerPlaneServerService,
  authority: WorkerAttemptAuthority,
  path: ArtifactPath,
  content: Uint8Array,
): Promise<WorkerPlaneRefusal | undefined> {
  return workerRunObjectRefusal(
    await service.artifacts.store({ authority, path, content }),
  );
}

function workerPlaneRefused(
  reply: FastifyReply,
  refusal: WorkerPlaneRefusal,
): FastifyReply {
  return refusal.retryAfterSeconds === undefined
    ? reply.code(refusal.status).send(refusal.body)
    : reply
        .header("retry-after", String(refusal.retryAfterSeconds))
        .code(refusal.status)
        .send(refusal.body);
}

/** The digest of what a worker offered, which is what the durable row pins. */
function workerRunDigest(content: Uint8Array) {
  return asArtifactDigest(createHash("sha256").update(content).digest("hex"));
}

function workerRunConfigurationRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("runConfiguration", async (request, reply, writer) => {
    if (!(request.body instanceof Uint8Array))
      return reply.code(415).send({ action: "stop" });
    const refusal = await workerRunObjectKept(
      service,
      writer.authority,
      runConfigurationPath(),
      request.body,
    );
    if (refusal !== undefined) return workerPlaneRefused(reply, refusal);
    const stored = await service.runEvidence.configurations.record({
      secret: writer.secret,
      generation: writer.authority.generation,
      digest: workerRunDigest(request.body),
      bytes: request.body.byteLength,
    });
    return stored === "Stored" || stored === "AlreadyStored"
      ? reply.code(204).send()
      : reply
          .code(workerRunStatus(stored))
          .send({ action: "stop", reason: stored });
  });
}

function workerRunTranscriptRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("runTranscript", async (request, reply, writer) => {
    if (!(request.body instanceof Uint8Array))
      return reply.code(415).send({ action: "stop" });
    const named = (request.params as { "*": string })["*"];
    const batch = /^[1-9][0-9]*$/u.test(named) ? Number(named) : 0;
    if (batch < 1 || batch > runTranscriptBatchesMax)
      return reply.code(400).send({ action: "stop", reason: "InvalidBatch" });
    const refusal = await workerRunObjectKept(
      service,
      writer.authority,
      runTranscriptBatchPath(batch),
      request.body,
    );
    if (refusal !== undefined) return workerPlaneRefused(reply, refusal);
    const stored = await service.runEvidence.transcripts.record({
      secret: writer.secret,
      generation: writer.authority.generation,
      batch,
      digest: workerRunDigest(request.body),
      bytes: request.body.byteLength,
      events: workerRunEvents(request.body),
    });
    return stored === "Stored" || stored === "AlreadyStored"
      ? reply.code(204).send()
      : reply
          .code(workerRunStatus(stored))
          .send({ action: "stop", reason: stored });
  });
}

function workerRunFigureRoutes(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("runTurns", async (request, reply, writer) => {
    const offered = workerRunTurnsSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const recorded = await service.runEvidence.turns.record({
      secret: writer.secret,
      generation: writer.authority.generation,
      turns: offered.data.turns,
    });
    return recorded.recorded === "Recorded"
      ? reply.code(200).send({ turnsRecorded: recorded.turnsRecorded })
      : reply.code(409).send({ action: "stop", reason: recorded.recorded });
  });
  register("runTotals", async (request, reply, writer) => {
    const offered = workerRunTotalsSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const stored = await service.runEvidence.totals.record({
      secret: writer.secret,
      generation: writer.authority.generation,
      ...workerRunTotals(offered.data),
    });
    return stored === "Stored" || stored === "AlreadyStored"
      ? reply.code(204).send()
      : reply
          .code(workerRunStatus(stored))
          .send({ action: "stop", reason: stored });
  });
  register("runContext", async (request, reply, writer) => {
    const offered = workerRunContextSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const stored = await service.runEvidence.context.record({
      secret: writer.secret,
      generation: writer.authority.generation,
      readings: offered.data.readings,
    });
    return stored === "Stored" || stored === "AlreadyStored"
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop", reason: stored });
  });
  register("runEnded", async (request, reply, writer) => {
    const offered = workerRunEndedSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    return (await service.runEvidence.endings.end({
      secret: writer.secret,
      generation: writer.authority.generation,
      ...offered.data,
    }))
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop" });
  });
}

/**
 * The body a refused report is answered with, naming the roster member it was
 * refused for and the row that was reached where there is one. Both rosters are
 * closed, so what a worker may write into an error artifact is bounded.
 */
function workerReportRefused(
  reason: ManifestRejection | ArtifactFailure,
  at: ArtifactSite | undefined,
): {
  readonly action: "stop";
  readonly reason: ManifestRejection | ArtifactFailure;
  readonly at?: ArtifactSite;
} {
  return at === undefined
    ? { action: "stop", reason }
    : { action: "stop", reason, at };
}

function workerReportRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("report", async (request, reply, { authority, secret }) => {
    if (
      typeof request.body !== "string" ||
      textCodePointsCount(request.body) > resultManifestTextCharsMax
    )
      return reply.code(400).send({ action: "stop" });
    const ingested = await service.reports.report(secret, {
      partition: authority.partition,
      execution: authority.execution,
      attempt: authority.attempt,
      generation: authority.generation,
      manifest: authority.manifest,
      text: request.body,
      treeHeld: workerContractImplements(
        "EvaluatedTree",
        workerContractPeer(request),
      ),
    });
    switch (ingested.ingested) {
      case "Terminalized":
      case "Absorbed":
        return reply.code(202).send({ action: "stop" });
      case "Unavailable":
        return reply
          .header("retry-after", String(ingested.retryAfterSeconds))
          .code(503)
          .send({ action: "retry" });
      case "Fenced":
      case "Stale":
      case "NotAdmitted":
      case "Conflicting":
        return reply.code(409).send({ action: "stop" });
      case "Malformed":
        return reply
          .code(409)
          .send(workerReportRefused(ingested.code, ingested.at));
      case "Unconfirmed":
        return reply
          .code(409)
          .send(workerReportRefused(ingested.failure, ingested.at));
    }
  });
}

/** How long a pod leaves a plane that could not reach the forge before asking again. */
const workerCredentialRetryAfterSeconds = 1;

/** What a plane holding no app key answers, for whichever repository a pod asks about. */
const workerCredentialNotConfigured: WorkerCredentialAbsent = {
  reason: "ForgeNotConfigured",
};

/** What a plane that mints answers for a repository it may not mint for. */
const workerCredentialNotMinted: WorkerCredentialAbsent = {
  reason: "NotMinted",
};

/** A refusal met past the address, saying which it was and what a person would change. */
function workerCredentialUnreached(
  unreached: WorkerPlaneCredentialUnreached,
): WorkerCredentialAbsent {
  const met = { repository: unreached.repository, app: unreached.app };
  return {
    ...workerCredentialNotMinted,
    unreached:
      unreached.reach === "Unclaimed"
        ? { reach: unreached.reach, ...met }
        : {
            reach: unreached.reach,
            ...met,
            installation: unreached.installationId,
          },
  };
}

/**
 * One minted credential, or a refusal. A not-found carries no `action`, unlike
 * every other refusal here: the pod neither stops nor retries on it, but uses
 * its launcher's mount for the repository it works in and holds no credential
 * for any other it named, and an outage is the arm that says to wait.
 */
function workerCredentialAnswered(
  reply: FastifyReply,
  minted: WorkerPlaneCredentialMinted,
): FastifyReply {
  switch (minted.minted) {
    case "Credential":
      return reply.code(200).send(minted.value);
    case "NotFound":
      return reply
        .code(404)
        .send(
          minted.unreached === undefined
            ? workerCredentialNotMinted
            : workerCredentialUnreached(minted.unreached),
        );
    case "Unavailable":
      return workerPlaneRefused(reply, {
        status: 503,
        body: { action: "retry" },
        retryAfterSeconds: workerCredentialRetryAfterSeconds,
      });
  }
}

/**
 * The repository an attempt's credential request names, nothing where it names
 * none, or a refusal of a body that is no request. A pod not implementing
 * `ProjectReads` names no repository whatever it sends, so its body is not
 * read and it is answered for its own repository.
 */
function workerCredentialNamed(
  request: FastifyRequest,
): RepositoryId | undefined | "Malformed" {
  if (
    request.body === undefined ||
    !workerContractImplements("ProjectReads", workerContractPeer(request))
  )
    return undefined;
  const offered = workerCredentialSchema.safeParse(request.body);
  if (!offered.success) return "Malformed";
  return offered.data.repository === undefined
    ? undefined
    : asRepositoryId(offered.data.repository);
}

/**
 * The credential one attempt works under. A pod may ask for a read of any
 * repository its project binds and never for more: its own repository is the
 * one its input bundle pinned, minted what the kind of task the scheduler
 * recorded needs where the pod names none and a read where it names it, and
 * any other it names is held to the project's live bindings and minted a read,
 * so nothing a pod names widens what it may push to.
 */
function workerCredentialRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("credential", async (request, reply, { authority }) => {
    const named = workerCredentialNamed(request);
    if (named === "Malformed") return reply.code(400).send({ action: "stop" });
    const credentials = service.credentials;
    return credentials === undefined
      ? reply.code(404).send(workerCredentialNotConfigured)
      : workerCredentialAnswered(
          reply,
          await credentials.attempt(authority, named),
        );
  });
}

/** How long a pod leaves a plane whose issuer could not answer before asking again. */
const workerHeldCredentialRetryAfterSeconds = 1;

/**
 * `bundle` as a peer not implementing `CredentialBundles` reads a
 * credential: one secret file whose path one variable names, within the
 * secret's bound. Nothing where the bundle is more than that.
 */
function workerHeldCredentialOneSecret(
  bundle: WorkerHeldCredentialBundle,
): z.infer<typeof workerHeldCredentialSchema> | undefined {
  const [file, ...files] = bundle.files;
  const [variable, ...variables] = bundle.variables;
  if (
    file?.content.kind !== "Secret" ||
    variable?.kind !== "Path" ||
    files.length > 0 ||
    variables.length > 0 ||
    textCodePointsCount(file.content.secret) > heldCredentialSecretCharsMax
  )
    return undefined;
  return {
    credential: bundle.credential,
    variable: variable.variable,
    secret: file.content.secret,
    ...(bundle.expiresAtMs === undefined
      ? {}
      : { expiresAtMs: bundle.expiresAtMs }),
  };
}

/**
 * The answer to an attempt whose ask resolved to `resolved`: its bundles and
 * its absences to a peer that reads them, and to any other only the
 * bundles it can read as one secret, naming nothing absent.
 */
function workerHeldCredentialsAnswer(
  resolved: Extract<CredentialsResolved, { resolved: "Credentials" }>,
  peer: WorkerContractPeer,
): z.infer<typeof workerHeldCredentialsAnswerSchema> {
  if (workerContractImplements("CredentialBundles", peer))
    return {
      credentials: [...resolved.credentials],
      absent: [...resolved.absent],
    };
  return {
    credentials: resolved.credentials.flatMap(
      (bundle) => workerHeldCredentialOneSecret(bundle) ?? [],
    ),
  };
}

/**
 * The credentials one attempt is served, resolved from the names it asks for
 * against the names its configuration listed, its grant and its project's
 * connectors, a connector's name being held only from an attempt a member's
 * personal runner claimed, of a ticket holding no overrides. The grant, the
 * listed names, the project, the repository its input bundle pinned, its
 * task's kind, its workload, its runner and its ticket's overrides are what its
 * own bearer's reads found, so nothing the pod sends but the names it asks for
 * is weighed.
 */
function workerHeldCredentialsRoute(
  register: WorkerJobRegistrar,
  service: WorkerPlaneServerService,
): void {
  const resolver = service.heldCredentials ?? credentialResolver([]);
  register("heldCredentials", async (request, reply, { task, secret }) => {
    const offered = workerHeldCredentialsSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const invocation = task.invocation;
    if (invocation === undefined)
      return reply
        .code(409)
        .send({ action: "stop", reason: "TaskNotRecorded" });
    const workload = await service.tasks.workload(secret);
    if (workload === undefined) return reply.code(401).send({ action: "stop" });
    const repository = workerPlaneCredentialRepository(task);
    const resolved = await resolver.resolve({
      requester: {
        partition: task.identity.partition,
        ticket: task.identity.ticket,
        task: task.identity.task,
        ...(repository === undefined ? {} : { repository }),
        ...workload,
      },
      listed: workTaskCredentialsListed(invocation),
      granted: invocation.authority.credentials,
      asked: offered.data.credentials,
    });
    return resolved.resolved === "Credentials"
      ? workerHeldCredentialsAnswer(resolved, workerContractPeer(request))
      : workerPlaneRefused(reply, {
          status: 503,
          body: { action: "retry" },
          retryAfterSeconds: workerHeldCredentialRetryAfterSeconds,
        });
  });
}

/**
 * The credential one session reads its tree under. It names its repository,
 * because a site may have placed the session against a mirror of the binding
 * rather than the binding itself; the minting holds that name to the project's
 * live bindings, and a session is never minted more than a read.
 */
function sessionCredentialRoute(
  register: SessionRegistrar,
  service: WorkerPlaneServerService,
): void {
  register("credential", async (request, reply, caller) => {
    const offered = sessionCredentialSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const credentials = service.credentials;
    return credentials === undefined
      ? reply.code(404).send(workerCredentialNotConfigured)
      : workerCredentialAnswered(
          reply,
          await credentials.session(
            caller.identity.partition,
            asRepositoryId(offered.data.repository),
          ),
        );
  });
}

/** One session bearer as this plane reads it, or nothing where the token is not one. */
function sessionBearer(
  request: FastifyRequest,
): SessionBearerSecret | undefined {
  const header = request.headers.authorization;
  if (header === undefined || !header.startsWith("Bearer ")) return undefined;
  const token = header.slice("Bearer ".length);
  return sessionBearerPattern.test(token)
    ? asSessionBearerSecret(token)
    : undefined;
}

/**
 * The live session one route acts for. A bearer written in the attempt's
 * language never reaches the session authority and a session bearer never
 * reaches the attempt's, so neither authority is ever handed the other's token.
 */
async function sessionCaller(
  sessions: SessionPlaneService,
  request: FastifyRequest,
): Promise<SessionCaller | undefined> {
  const secret = sessionBearer(request);
  if (secret === undefined) return undefined;
  const identity = await sessions.authority.authenticate(secret);
  return identity === undefined || !identity.live
    ? undefined
    : { identity, secret };
}

/**
 * The segments one store route was called with, read off the raw url rather
 * than a routed parameter: a stream is one percent-encoded segment, and a
 * parameter the router has already decoded has lost the boundary between the
 * stream and whatever followed it.
 */
function sessionStoreSegments(
  request: FastifyRequest,
): readonly string[] | undefined {
  const path = request.url.split("?")[0] ?? "";
  if (!path.startsWith(sessionStorePrefix)) return undefined;
  const segments = path.slice(sessionStorePrefix.length).split("/");
  try {
    return segments.map((segment) => decodeURIComponent(segment));
  } catch {
    return undefined;
  }
}

/** One query figure as a canonical decimal, or nothing where it is not one this route holds. */
function sessionQueryCount(
  value: unknown,
  fallback: number,
  least: number,
  most: number,
): number | undefined {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/u.test(value))
    return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= least && parsed <= most
    ? parsed
    : undefined;
}

/** What a settlement answers with: a conflict and a fence refused, read alike by the pod, and every other arm taken, the settlement of a stopped turn among them. */
function sessionSettled(
  reply: FastifyReply,
  settled: SessionReferenceBound | SessionTurnAnswered | SessionTurnFailed,
): FastifyReply {
  return settled === "Conflict" || settled === "Fenced"
    ? reply.code(409).send({ action: "stop", reason: settled })
    : reply.code(204).send();
}

/**
 * The capabilities a session's facts name to the pod asking: each of
 * `TicketDispatch`, `MemberRead` and `ThreadOffer` only to a pod implementing
 * `TicketDispatch`, `UnscopedChat` and `ThreadOffer` respectively, since a pod
 * that does not holds no tool it admits.
 */
function sessionFactsCapabilities(
  request: FastifyRequest,
  capabilities: readonly SessionCapability[],
): readonly SessionCapability[] {
  const peer = workerContractPeer(request);
  return capabilities.filter(
    (capability) =>
      (capability !== "TicketDispatch" ||
        workerContractImplements("TicketDispatch", peer)) &&
      (capability !== "MemberRead" ||
        workerContractImplements("UnscopedChat", peer)) &&
      (capability !== "ThreadOffer" ||
        workerContractImplements("ThreadOffer", peer)),
  );
}

/**
 * The kind a turn is handed to the pod asking as: its own, or an `OfferReply`
 * as the `UserMessage` a pod not implementing `ThreadOffer` has for a turn its
 * member put in the mailbox.
 */
function sessionTurnKindTold(
  request: FastifyRequest,
  kind: SessionTurnInputKind,
): SessionTurnInputKind {
  return kind === "OfferReply" &&
    !workerContractImplements("ThreadOffer", workerContractPeer(request))
    ? "UserMessage"
    : kind;
}

/** A session's facts, with its thread's ticket wake settings. */
function sessionFactsRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("facts", async (request, _reply, { identity, secret }) => {
    const ticketWakes = await sessions.ticketWakes.readTicketWakes({
      secret,
      generation: identity.generation,
    });
    return {
      tenant: identity.partition.tenant,
      project: identity.partition.project,
      session: identity.session,
      kind: identity.kind,
      capabilities: sessionFactsCapabilities(request, identity.capabilities),
      credentialSlot: identity.credentialSlot,
      ...(identity.agentReference === undefined
        ? {}
        : { agentReference: identity.agentReference }),
      ...(identity.systemPrompt === undefined
        ? {}
        : { systemPrompt: identity.systemPrompt }),
      ...(identity.model === undefined ? {} : { model: identity.model }),
      ...(identity.effort === undefined ? {} : { effort: identity.effort }),
      ...(identity.shellCredentialHanded === true
        ? { shellCredentialHanded: true }
        : {}),
      ...(ticketWakes === undefined
        ? {}
        : { ticketWakes: sessionTicketWakesAnswer(ticketWakes) }),
    };
  });
}

/** A thread's ticket wake settings as the plane answers them, with the setting that follows from them. */
function sessionTicketWakesAnswer(wakes: ThreadTicketWakes) {
  return { ...wakes, effective: threadTicketWakesEffective(wakes) };
}

/** A thread's own live attempt chooses whether it is woken for its tickets, and is answered what follows. */
function sessionTicketWakesRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("ticketWakes", async (request, reply, caller) => {
    const offered = sessionTicketWakesChoiceSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const thread = offered.data.thread;
    const chosen = await sessions.ticketWakes.chooseTicketWakes({
      secret: caller.secret,
      generation: caller.identity.generation,
      ...(thread === null ? {} : { thread }),
    });
    return chosen.chosen === "Recorded"
      ? reply.code(200).send(sessionTicketWakesAnswer(chosen.wakes))
      : reply.code(409).send({ action: "stop", reason: chosen.chosen });
  });
}

function sessionHeartbeatRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("heartbeat", async (_request, reply, caller) => {
    return (await sessions.heartbeats.heartbeat(
      caller.secret,
      caller.identity.generation,
      sessions.heartbeatLeaseSecs,
    ))
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop" });
  });
}

function sessionReferenceRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("reference", async (request, reply, caller) => {
    const offered = sessionReferenceSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    return sessionSettled(
      reply,
      await sessions.references.bind({
        secret: caller.secret,
        generation: caller.identity.generation,
        reference: offered.data.reference,
      }),
    );
  });
}

function sessionStandingRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("standing", async (request, reply, caller) => {
    const offered = sessionStandingSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const recorded = await sessions.standings.stand({
      secret: caller.secret,
      generation: caller.identity.generation,
      standing: offered.data.standing,
    });
    return recorded === "Recorded"
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop", reason: recorded });
  });
}

/** How long a runner leaves a plane whose project access could not answer before offering a wake again. */
const sessionWakeRetryAfterSeconds = 1;

function sessionWakeRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("wake", async (request, reply, caller) => {
    const offered = sessionWakeSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const wakes = sessions.wakes;
    if (wakes === undefined)
      return reply.code(404).send({ action: "stop", reason: "NotConfigured" });
    const woken = await threadJobWake(
      wakes,
      { secret: caller.secret, generation: caller.identity.generation },
      offered.data,
    );
    if ("woken" in woken) return reply.code(200).send(woken);
    return woken.refused === "AccessUnavailable"
      ? reply
          .header("retry-after", String(sessionWakeRetryAfterSeconds))
          .code(503)
          .send({ action: "retry" })
      : reply.code(409).send({ action: "stop", reason: woken.refused });
  });
}

/** What one asking of a held request found: its answer, which may be that there is none, or nothing yet. */
type SessionWaitAsked<Answer> =
  { readonly answer: Answer | undefined } | undefined;

/**
 * One held request's wait: `ask` is asked until it answers or the poll window
 * is spent, and only so many requests wait at once. Over that a caller is
 * answered nothing at once rather than queued, so a burst of pods cannot hold
 * every connection this plane has.
 */
function sessionWaits(sessions: SessionPlaneService) {
  const polls = Math.max(
    1,
    Math.ceil((sessions.turnPollSecsMax * 1_000) / sessions.turnPollIntervalMs),
  );
  let waiting = 0;
  return async <Answer>(
    ask: () => Promise<SessionWaitAsked<Answer>>,
  ): Promise<Answer | undefined> => {
    if (waiting >= sessions.pollsMax) return undefined;
    waiting += 1;
    try {
      for (let poll = 0; poll < polls; poll += 1) {
        if (poll > 0) await delay(sessions.turnPollIntervalMs);
        const asked = await ask();
        if (asked !== undefined) return asked.answer;
      }
    } finally {
      waiting -= 1;
    }
    return undefined;
  };
}

/**
 * The mailbox, and the watch on a turn it handed over, under one bound on how
 * many wait at once: a session asks the mailbox while it holds no turn and
 * the watch while it answers one, so a running turn holds what an idle
 * session does. The watch waits for as long as the caller's attempt holds the
 * turn claimed and answers the turn once its member stopped it, and a turn
 * that is neither is answered empty at once, because nothing more is learned
 * of it by waiting.
 */
function sessionTurnRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  const waited = sessionWaits(sessions);
  register("turn", async (request, reply, caller) => {
    const claimed = await waited(async () => {
      const turn = await sessions.turns.claim({
        secret: caller.secret,
        generation: caller.identity.generation,
      });
      return turn === undefined
        ? undefined
        : {
            answer: {
              ...turn,
              inputKind: sessionTurnKindTold(request, turn.inputKind),
            },
          };
    });
    return claimed === undefined
      ? reply.code(204).send()
      : reply.code(200).send(claimed);
  });
  register("turnStopped", async (request, reply, caller) => {
    const offered = sessionTurnStoppedSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const turn = asSessionTurnId(offered.data.turn);
    const stopped = await waited(async () => {
      const watched = await sessions.watches.watched({
        secret: caller.secret,
        generation: caller.identity.generation,
        turn,
      });
      if (watched === "Held") return undefined;
      return { answer: watched === undefined ? undefined : turn };
    });
    return stopped === undefined
      ? reply.code(204).send()
      : reply.code(200).send({ turn: stopped });
  });
}

function sessionSettleRoutes(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("turnAnswer", async (request, reply, caller) => {
    const offered = sessionTurnAnswerSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const { turn, result, batchFirst, batchLast, measured, readings } =
      offered.data;
    return sessionSettled(
      reply,
      await sessions.settlements.answer({
        secret: caller.secret,
        generation: caller.identity.generation,
        turn: asSessionTurnId(turn),
        result,
        ...(batchFirst === undefined ? {} : { batchFirst }),
        ...(batchLast === undefined ? {} : { batchLast }),
        ...(measured === undefined ? {} : { measured }),
        ...(readings === undefined ? {} : { readings }),
      }),
    );
  });
  register("turnFailure", async (request, reply, caller) => {
    const offered = sessionTurnFailureSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    return sessionSettled(
      reply,
      await sessions.settlements.fail({
        secret: caller.secret,
        generation: caller.identity.generation,
        turn: asSessionTurnId(offered.data.turn),
        failure: offered.data.failure,
      }),
    );
  });
  register("held", async (_request, reply, caller) => {
    const held = await sessions.holds.hold(
      caller.secret,
      caller.identity.generation,
    );
    return held
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop", reason: "Fenced" });
  });
}

/** How long a runner leaves a plane that could not publish before offering its next live events. */
const sessionLiveRetryAfterSeconds = 1;

/**
 * Whether a live post of `turn`, which the caller's session does not hold
 * claimed, is answered with the stop its member put on it. It is where there
 * was one and the runner implements `LiveStops`: any other runner is told
 * nothing, because nothing says what it would make of it.
 */
async function sessionLiveStopTold(
  sessions: SessionPlaneService,
  request: FastifyRequest,
  caller: SessionCaller,
  turn: SessionTurnId,
): Promise<boolean> {
  if (!workerContractImplements("LiveStops", workerContractPeer(request)))
    return false;
  const watched = await sessions.watches.watched({
    secret: caller.secret,
    generation: caller.identity.generation,
    turn,
  });
  return watched === "Stopped";
}

/**
 * What a session's runner reports of a turn in flight, published under the
 * caller's own partition and session. A post naming a turn that session does
 * not hold claimed reaches no reader and is answered as one that was
 * published, unless its member stopped the turn: that is answered with the
 * turn, so a runner that is writing hears of the stop from its next post.
 */
function sessionTurnLiveRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("turnLive", async (request, reply, caller) => {
    const offered = sessionTurnLiveSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    const turn = asSessionTurnId(offered.data.turn);
    const published = await sessions.live.publish({
      partition: caller.identity.partition,
      session: caller.identity.session,
      turn,
      events: offered.data.events,
    });
    if (published === "Unavailable")
      return workerPlaneRefused(reply, {
        status: 503,
        body: { action: "retry" },
        retryAfterSeconds: sessionLiveRetryAfterSeconds,
      });
    return published === "Unheld" &&
      (await sessionLiveStopTold(sessions, request, caller, turn))
      ? reply.code(200).send({ turn })
      : reply.code(204).send();
  });
}

/** A runner's report that its session's container ended, which loses the attempt as the observation of a pod's end would. */
function sessionEndedRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("ended", async (request, reply, caller) => {
    const offered = sessionEndedSchema.safeParse(request.body);
    if (!offered.success) return reply.code(400).send({ action: "stop" });
    return (await sessionContainerEnded(
      sessions.losses,
      caller.secret,
      caller.identity.generation,
      offered.data.phase,
    ))
      ? reply.code(204).send()
      : reply.code(409).send({ action: "stop", reason: "Fenced" });
  });
}

/** The refusal keeping one batch's bytes earned, or nothing where they are kept. */
function sessionStoreObjectRefusal(
  kept: Awaited<ReturnType<SessionStoreWritePort["storeBatch"]>>,
): WorkerPlaneRefusal | undefined {
  switch (kept.stored) {
    case "Stored":
      return undefined;
    case "Conflict":
      return { status: 409, body: { action: "stop", reason: "Conflict" } };
    case "Refused":
      return { status: 413, body: { action: "stop", reason: kept.reason } };
    case "Unavailable":
      return {
        status: 503,
        body: { action: "retry" },
        retryAfterSeconds: kept.retryAfterSeconds,
      };
  }
}

function sessionStoreWriteRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("storeBatch", async (request, reply, caller) => {
    if (!(request.body instanceof Uint8Array))
      return reply.code(415).send({ action: "stop" });
    const segments = sessionStoreSegments(request);
    if (segments === undefined || segments.length !== 2)
      return reply.code(400).send({ action: "stop", reason: "InvalidPath" });
    const named = segments[0] ?? "";
    if (!isSessionStoreStream(named))
      return reply.code(400).send({ action: "stop", reason: "InvalidStream" });
    const numbered = segments[1] ?? "";
    const batch = /^[1-9][0-9]*$/u.test(numbered) ? Number(numbered) : 0;
    if (batch < 1 || batch > sessionStoreBatchesMax)
      return reply.code(400).send({ action: "stop", reason: "InvalidBatch" });
    const stream = asSessionStoreStream(named);
    const refusal = sessionStoreObjectRefusal(
      await sessions.store.storeBatch({
        partition: caller.identity.partition,
        session: caller.identity.session,
        stream,
        batch,
        content: request.body,
      }),
    );
    if (refusal !== undefined) return workerPlaneRefused(reply, refusal);
    const recorded = await sessions.records.record({
      secret: caller.secret,
      generation: caller.identity.generation,
      stream,
      batch,
      digest: createHash("sha256").update(request.body).digest("hex"),
      bytes: request.body.byteLength,
      events: workerRunEvents(request.body),
    });
    if (recorded === "Stored" || recorded === "AlreadyStored")
      return reply.code(204).send();
    if (recorded === "Fenced") return reply.code(401).send({ action: "stop" });
    return reply
      .code(recorded === "QuotaExceeded" ? 413 : 409)
      .send({ action: "stop", reason: recorded });
  });
}

/**
 * One page of a stream read back, each object under the session its ROW names
 * and never the caller's — a fork's page is resolved through its parent, the
 * store keys an object by the session that wrote it, and that read is the fence
 * on which sessions may be addressed at all. Only an outage refuses the page: a
 * batch whose object is gone or is not one this store can speak for is marked
 * missing, because a reader of either has the same nothing and the same one
 * thing to do about it, and the batches beside it are what the caller came for.
 */
function sessionStoreReadRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("storePage", async (request, reply, caller) => {
    const segments = sessionStoreSegments(request);
    if (segments === undefined || segments.length !== 1)
      return reply.code(400).send({ action: "stop", reason: "InvalidPath" });
    const named = segments[0] ?? "";
    if (!isSessionStoreStream(named))
      return reply.code(400).send({ action: "stop", reason: "InvalidStream" });
    const asked = request.query as Record<string, unknown>;
    const after = sessionQueryCount(
      asked["after"],
      0,
      0,
      sessionStoreBatchesMax,
    );
    const limit = sessionQueryCount(
      asked["limit"],
      sessionStorePageBatchesMax,
      1,
      sessionStorePageBatchesMax,
    );
    if (after === undefined || limit === undefined)
      return reply.code(400).send({ action: "stop", reason: "InvalidQuery" });
    const stream = asSessionStoreStream(named);
    const rows = await sessions.queries.batches({
      secret: caller.secret,
      generation: caller.identity.generation,
      stream,
      after,
      limit,
    });
    const batches: unknown[] = [];
    for (const row of rows) {
      const drawn = await sessions.store.readBatch({
        partition: caller.identity.partition,
        session: row.session,
        stream,
        batch: row.batch,
      });
      if (drawn.read === "Unavailable")
        return workerPlaneRefused(reply, {
          status: 503,
          body: { action: "retry" },
          retryAfterSeconds: drawn.retryAfterSeconds,
        });
      batches.push(
        drawn.read === "Content"
          ? { batch: row.batch, content: drawn.content }
          : { batch: row.batch, read: "Missing" },
      );
    }
    const last = rows.at(-1);
    return reply.code(200).send({
      batches,
      ...(last === undefined || rows.length < limit
        ? {}
        : { nextAfter: last.batch }),
    });
  });
}

/**
 * The streams one session's store holds, narrowed here by the prefix the
 * resuming adapter asks under, because the durable side keys them by session
 * alone and a prefix is a question about the name rather than about what the
 * stream holds.
 *
 * AN ANSWER PAST THE BOUND IS REFUSED AND NEVER CUT, there being no cursor to
 * page by: a cut list is a resume that materialises some of a session's subagent
 * history and reports success, which is the silent wrongness this store exists
 * to prevent.
 */
function sessionStoreStreamsRoute(
  register: SessionRegistrar,
  sessions: SessionPlaneService,
): void {
  register("storeStreams", async (request, reply, caller) => {
    const asked = (request.query as Record<string, unknown>)["stream"];
    if (asked !== undefined && typeof asked !== "string")
      return reply.code(400).send({ action: "stop", reason: "InvalidQuery" });
    const rows = await sessions.queries.streams({
      secret: caller.secret,
      generation: caller.identity.generation,
    });
    const streams = rows.filter(
      (row: { readonly stream: SessionStoreStream }) =>
        asked === undefined || row.stream.startsWith(asked),
    );
    return streams.length > nativeHttpPageItemsMax
      ? reply.code(413).send({ action: "stop", reason: "TooManyStreams" })
      : reply.code(200).send({ streams });
  });
}

/**
 * Refuses at construction what no later call could work around, the way
 * `artifactStore` refuses its own options: a poll interval of zero derives an
 * unbounded loop with no wait in it, and a ceiling of zero is a mailbox that
 * answers empty for the life of the process. None of them has a default,
 * because a default here is a bound nobody chose standing in for one nobody
 * supplied.
 */
function sessionBoundsChecked(sessions: SessionPlaneService): void {
  for (const [name, bound] of [
    ["heartbeatLeaseSecs", sessions.heartbeatLeaseSecs],
    ["turnPollIntervalMs", sessions.turnPollIntervalMs],
    ["turnPollSecsMax", sessions.turnPollSecsMax],
    ["pollsMax", sessions.pollsMax],
  ] as const) {
    if (!Number.isSafeInteger(bound) || bound <= 0) {
      throw new RangeError(
        `worker plane: session ${name} must be a positive safe integer`,
      );
    }
  }
}

export function createWorkerPlaneApp(
  service: WorkerPlaneServerService,
): FastifyInstance {
  const app = planeApp(
    service.identity === undefined
      ? {}
      : { pathSegmentCharsMax: jobIdentityIssuerCharsMax },
  );
  app.addContentTypeParser(
    workerPlaneBytesMediaType,
    { parseAs: "buffer" },
    (_request, body, done) => {
      done(null, body);
    },
  );
  workerContractNamed(app);
  workerHealthRoutes(app, service);
  if (service.identity !== undefined)
    workerIdentityRoutesServed(app, service.identity);
  const register = workerPlaneRegistrar(
    app,
    service,
    workerPlaneRoutes,
    workerPlaneServed(service.uploadBytesMax),
  );
  workerInputRoute(register);
  workerInputArtifactRoute(register, service);
  workerTaskRoute(register, service);
  workerHeartbeatRoute(register, service);
  workerUploadRoute(register, service);
  workerReportRoute(register, service);
  workerRunConfigurationRoute(register, service);
  workerRunTranscriptRoute(register, service);
  workerRunFigureRoutes(register, service);
  workerCredentialRoute(register, service);
  workerHeldCredentialsRoute(register, service);
  const sessions = service.sessions;
  if (sessions !== undefined) {
    sessionBoundsChecked(sessions);
    const registerSession = workerPlaneRegistrar(
      app,
      service,
      sessionPlaneRoutes,
      sessionPlaneServed,
    );
    sessionCredentialRoute(registerSession, service);
    sessionFactsRoute(registerSession, sessions);
    sessionHeartbeatRoute(registerSession, sessions);
    sessionReferenceRoute(registerSession, sessions);
    sessionStandingRoute(registerSession, sessions);
    sessionTicketWakesRoute(registerSession, sessions);
    sessionWakeRoute(registerSession, sessions);
    sessionTurnRoute(registerSession, sessions);
    sessionSettleRoutes(registerSession, sessions);
    sessionTurnLiveRoute(registerSession, sessions);
    sessionEndedRoute(registerSession, sessions);
    sessionStoreWriteRoute(registerSession, sessions);
    sessionStoreReadRoute(registerSession, sessions);
    sessionStoreStreamsRoute(registerSession, sessions);
  }
  return app;
}
