/**
 * The scheduler command's whole runtime configuration, parsed out of a plain
 * environment record into the values its process root and its adapters take.
 *
 * IT READS NO ENVIRONMENT OF ITS OWN. The record is an argument, so the shell
 * that owns `process.env` is one file and this one is a total function from
 * text to parsed data — which is what lets a suite drive every refusal without
 * a process to set variables on.
 *
 * EVERY SITE DECISION ARRIVES AS DATA AND NONE IS DECIDED HERE. Offered worker
 * images, resource budgets, the namespace, the service account, the node
 * selector and both security contexts are read and handed on unread; what this
 * module decides is whether a deployment named them at all, whether the
 * offered-images list names one image, or one worker label, twice, and
 * whether the runtime every worker pod is started from is pinned by digest.
 *
 * A BOUND IS EITHER THE DEFAULT OR AN OVERRIDE OF ONE THAT EXISTS. The three
 * pass configurations are merged over the defaults their own modules publish,
 * and an override naming a bound those defaults do not carry is refused rather
 * than ignored — a misspelled bound that silently kept the default is the shape
 * a deployment cannot see.
 *
 * NO CREDENTIAL IS PARSED. The cluster credential is named by the file it is
 * read from per act, so no token reaches this configuration, the process
 * arguments or any diagnostic either raises.
 */

import { z } from "zod";

import {
  textCodePointsCount,
  threadWakesPerPassMax,
} from "../contract/http.ts";
import { claudeCredentialMountKinds } from "../contract/rosters.ts";
import { workerPoolCapabilitiesSchema } from "../contract/workerPool.ts";
import type { SessionSiteBounds } from "../interpreter/workerTask.ts";
import {
  postgresLimitsDefault,
  type PostgresLimits,
} from "../adapters/postgres/pool.ts";
import type { KubernetesPodSite } from "../adapters/kubernetes/kubernetesSite.ts";
import {
  kubernetesSessionBoundsDefaults,
  kubernetesSessionBudgetUsdMin,
  type KubernetesSessionLaunchConfig,
} from "../adapters/kubernetes/sessionPod.ts";
import type { KubernetesWorkerLaunchConfig } from "../adapters/kubernetes/workerPod.ts";
import type {
  SuppliedExecutionPolicyConfig,
  SuppliedExecutionProfile,
  SuppliedOfferedImage,
  SuppliedRuntimeFactsConfig,
} from "../adapters/supplied/schedulerPorts.ts";
import {
  allExecutionRoutes,
  asClusterId,
  asSchedulerOwnerId,
  executionCapacityDefaults,
  executionSchedulerDefaults,
  type ClusterId,
  type ExecutionRouting,
  type ExecutionSchedulerConfig,
  type ExecutionTaskKind,
  type SchedulerOwnerId,
} from "../interpreter/executionScheduler.ts";
import {
  asRepositoryId,
  finalizerDefaults,
  finalizerIdentityCharsMax,
  type FinalizerConfig,
} from "../interpreter/finalizer.ts";
import {
  sessionSchedulerDefaults,
  type RepositoryMirrors,
  type SessionPolicy,
  type SessionSchedulerConfig,
} from "../interpreter/sessionScheduler.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
  type ProjectId,
  type RecoveryEpoch,
  type TenantId,
} from "../interpreter/projectStore.ts";
import type { ServiceRuntimeConfig } from "../interpreter/serviceRuntime.ts";
import type {
  SessionRouteKind,
  SessionRoutes,
  SessionRouting,
} from "../interpreter/sessionPlacement.ts";
import { repositoryConfigurationNameCharsMax } from "../interpreter/repositoryConfigurationIdentity.ts";
import {
  asWorkerName,
  asWorkerVersion,
  offeredImagesMax,
  workerImageCharsMax,
  workerVersionCharsMax,
  type OfferedWorker,
} from "../interpreter/workerCatalog.ts";
import type { FilesystemAccess } from "../interpreter/taskAuthority.ts";
import { workerPoolMemoryMibDefault } from "../interpreter/workerPool.ts";
import { workerPoolImagePinned } from "../interpreter/workerPoolImagePull.ts";
import {
  ticketServiceDefaults,
  type TicketServiceConfig,
} from "../interpreter/ticketService.ts";
import {
  accessAuthoritySettings,
  type AccessAuthoritySettings,
} from "./accessAuthority.ts";
import type { ProcessDatabaseConfig } from "./controlPlane.ts";

/** Everything the scheduler command composes itself from, as parsed plain data. */
export interface SchedulerCommandConfig {
  readonly database: ProcessDatabaseConfig;
  readonly runtime: ServiceRuntimeConfig;
  readonly identity: {
    readonly owner: SchedulerOwnerId;
    readonly recoveryEpoch: RecoveryEpoch;
    readonly cluster: ClusterId;
  };
  readonly scheduler: ExecutionSchedulerConfig;
  readonly ticketService: TicketServiceConfig;
  readonly finalizer: FinalizerConfig;
  readonly workers: KubernetesWorkerLaunchConfig;
  readonly policy: SuppliedExecutionPolicyConfig;
  readonly workerCatalog: readonly OfferedWorker[];
  readonly runtimeFacts: SuppliedRuntimeFactsConfig;
  readonly sessions: KubernetesSessionLaunchConfig;
  readonly sessionScheduler: SessionSchedulerConfig;
  readonly sessionPolicy: SessionPolicy;
  readonly sessionRouting: SessionRouting;
  readonly access: SchedulerAccessSettings;
  /** How many threads one wake pass may wake, at most the contract's ceiling. */
  readonly threadWakesPerPassMax: number;
  /** The memory, in MiB, the pool plane runs an execution naming none with. */
  readonly poolMemoryMib: number;
}

/** The prefix every variable this command reads is spelled with, but the pool plane's own it reads. */
const schedulerVariablePrefix = "CHUG_SCHEDULER_";

/** The project authority the scheduler reads and never writes. */
export type SchedulerAccessSettings = AccessAuthoritySettings<
  "Required",
  "Unread"
>;

/**
 * The pool plane's size for an execution naming none, read under the plane's
 * own name so one setting sizes both. A plane given its own value and a
 * scheduler not given it read two sizes, and the scheduler's verdict on which
 * runner an execution fits is then the default's rather than the plane's.
 */
const poolPlaneMemoryVariable = "CHUG_POOL_PLANE_MEMORY_MIB";

/** The operational values a deployment gets when it names none of them. */
const schedulerCommandDefaults = {
  idleIntervalMilliseconds: 1_000,
  shutdownDrainMilliseconds: 15_000,
  clusterTimeoutSecsMax: 30,
  workerDeadlineSecs: 3_600,
  workerPodNamePrefix: "chuggy-worker",
  sessionDeadlineSecs: 86_400,
  sessionPodNamePrefix: "chuggy-session",
} as const;

/** A record of the environment as read, so a caller supplies one rather than a process. */
export type SchedulerEnvironment = Readonly<Record<string, string | undefined>>;

const schedulerTextSchema = z.string().min(1);

const schedulerBoundSchema = z.number().int().positive();

const schedulerTextMapSchema = z.record(schedulerTextSchema, z.string());

const schedulerRecordSchema = z.record(schedulerTextSchema, z.unknown());

const schedulerFilesystemSchema = z.enum([
  "None",
  "ReadWorkspace",
  "WriteWorkspace",
] as const satisfies readonly FilesystemAccess[]);

const schedulerGrantSchema = z.strictObject({
  tools: z.array(schedulerTextSchema),
  credentials: z.array(schedulerTextSchema),
  network: z.boolean(),
  filesystem: schedulerFilesystemSchema,
  mayCompleteTask: z.boolean(),
});

const schedulerRouteSchema = z.enum(allExecutionRoutes);

const schedulerProfileSchema = z.strictObject({
  profile: schedulerTextSchema,
  runtimeVersion: schedulerTextSchema,
  grant: schedulerGrantSchema,
  route: schedulerRouteSchema.optional(),
});

/**
 * A repository identity as this document may write one, bounded where
 * `asRepositoryId` is bounded so an over-long entry is a configuration refusal
 * naming the key rather than a raise from inside a placement.
 */
const schedulerRepositorySchema = schedulerTextSchema.max(
  finalizerIdentityCharsMax,
);

/**
 * Which read a session takes of a bound repository, keyed by the binding. It is
 * optional and empty by default: an installation whose sessions can reach the
 * remote its projects bind owes no mirror, and writing an empty object would be
 * a second way to say nothing.
 */
const schedulerMirrorsSchema = z.record(
  schedulerRepositorySchema,
  schedulerRepositorySchema,
);

const schedulerSessionRoutesShape = {
  Thread: schedulerRouteSchema.exactOptional(),
} satisfies Record<SessionRouteKind, z.ZodType>;

/**
 * Where threads run, named only where they run otherwise than in cluster.
 * `Lead` is accepted and ignored, because there is no lead to route and a
 * deployed policy may still name one.
 */
const schedulerSessionRoutesSchema = z.strictObject({
  ...schedulerSessionRoutesShape,
  Lead: schedulerRouteSchema.exactOptional(),
});

/** The routes an override names, without the `Lead` its document may carry. */
function schedulerSessionPolicyOverride(
  named: z.infer<typeof schedulerSessionRoutesSchema>,
): Partial<SessionRoutes> {
  return named.Thread === undefined ? {} : { Thread: named.Thread };
}

const schedulerSessionPolicySchema = z.strictObject({
  image: schedulerTextSchema.max(workerImageCharsMax),
  profile: schedulerTextSchema,
  runtimeVersion: schedulerTextSchema,
  grant: schedulerGrantSchema,
  mirrors: schedulerMirrorsSchema.optional(),
  routes: schedulerSessionRoutesSchema.optional(),
  projectRoutes: z
    .record(
      schedulerTextSchema,
      z.record(schedulerTextSchema, schedulerSessionRoutesSchema),
    )
    .optional(),
});

const schedulerPolicyShape = {
  Work: schedulerProfileSchema.optional(),
  Evaluation: schedulerProfileSchema.optional(),
} satisfies Record<ExecutionTaskKind, z.ZodType>;

/** One project's routes, naming only the kinds it routes otherwise. */
const schedulerProjectRoutesSchema = z.strictObject({
  Work: schedulerRouteSchema.exactOptional(),
  Evaluation: schedulerRouteSchema.exactOptional(),
} satisfies Record<ExecutionTaskKind, z.ZodType>);

const schedulerPolicySchema = z.strictObject({
  ...schedulerPolicyShape,
  projectRoutes: z
    .record(
      schedulerTextSchema,
      z.record(schedulerTextSchema, schedulerProjectRoutesSchema),
    )
    .optional(),
});

/** Every task kind the policy above states a profile for, read off the shape that states them. */
const schedulerTaskKinds = Object.keys(
  schedulerPolicyShape,
) as readonly ExecutionTaskKind[];

/**
 * One image a deployment offers, under the label the catalog shows it by: what
 * a requirement stated as capabilities is resolved to, and nothing a pinned
 * image is held to. An entry that publishes no capabilities is offered on Linux
 * and Amd64 as the Claude worker every entry was before any published them.
 */
const schedulerOfferedImageSchema = z
  .strictObject({
    image: schedulerTextSchema.max(workerImageCharsMax),
    name: z.string().refine((value) => asWorkerName(value) !== undefined, {
      message: `is not a worker name of at most ${String(repositoryConfigurationNameCharsMax)} characters`,
    }),
    version: z
      .string()
      .refine((value) => asWorkerVersion(value) !== undefined, {
        message: `is not a worker version of at most ${String(workerVersionCharsMax)} characters`,
      }),
    operatingSystem: z.enum(["Linux", "MacOS"]).optional(),
    architecture: z.enum(["Amd64", "Arm64"]).optional(),
    capabilities: workerPoolCapabilitiesSchema
      .refine((values) => new Set(values).size === values.length, {
        message: "contains a duplicate capability",
      })
      .optional(),
  })
  .refine(
    (entry) =>
      entry.capabilities !== undefined ||
      (entry.operatingSystem === undefined && entry.architecture === undefined),
    { message: "names a platform without publishing capabilities" },
  )
  .refine(
    (entry) =>
      (entry.operatingSystem === undefined) ===
      (entry.architecture === undefined),
    { message: "must name both operating system and architecture" },
  );

type SchedulerOfferedImage = z.infer<typeof schedulerOfferedImageSchema>;

function schedulerPolicyOffered(
  entry: SchedulerOfferedImage,
): SuppliedOfferedImage {
  return {
    image: entry.image,
    operatingSystem: entry.operatingSystem ?? "Linux",
    architecture: entry.architecture ?? "Amd64",
    ...(entry.capabilities === undefined
      ? {}
      : { capabilities: entry.capabilities }),
  };
}

/**
 * Refuses a list that offers one image twice or spells one label twice. Both
 * are settled here rather than at the catalog, because a deployment that means
 * two things by one image has no reading a later boot could recover.
 */
function schedulerImagesAreDistinct(
  entries: readonly SchedulerOfferedImage[],
  ctx: z.RefinementCtx,
): void {
  const images = new Set<string>();
  const labels = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    if (images.has(entry.image))
      ctx.addIssue({
        code: "custom",
        path: [index],
        message: `offers the image ${entry.image} twice`,
      });
    images.add(entry.image);
    const label = JSON.stringify([entry.name, entry.version]);
    if (labels.has(label))
      ctx.addIssue({
        code: "custom",
        path: [index],
        message: `names the worker ${entry.name} version ${entry.version} twice`,
      });
    labels.add(label);
  }
}

const schedulerImagesSchema = z
  .array(schedulerOfferedImageSchema)
  .min(1)
  .max(offeredImagesMax)
  .superRefine(schedulerImagesAreDistinct);

const schedulerResourcesSchema = z.strictObject({
  cpuRequest: schedulerTextSchema,
  cpuLimit: schedulerTextSchema,
  memoryRequest: schedulerTextSchema,
  memoryLimit: schedulerTextSchema,
  ephemeralStorageLimit: schedulerTextSchema,
});

const schedulerStartupProbeTimingShape = {
  periodSeconds: schedulerBoundSchema,
  failureThreshold: schedulerBoundSchema,
};

const schedulerStartupProbeSchema = z.union([
  z.strictObject({
    exec: z.strictObject({ command: z.array(schedulerTextSchema).min(1) }),
    ...schedulerStartupProbeTimingShape,
  }),
  z.strictObject({
    tcpSocket: z.strictObject({ port: schedulerBoundSchema }),
    ...schedulerStartupProbeTimingShape,
  }),
]);

/** The containers a site runs beside every worker, and none where it names none. */
const schedulerWorkerSidecarsSchema = z.array(
  z.strictObject({
    name: schedulerTextSchema,
    image: schedulerTextSchema,
    args: z.array(z.string()).default([]),
    environment: schedulerTextMapSchema.default({}),
    startupProbe: schedulerStartupProbeSchema.exactOptional(),
    resources: schedulerResourcesSchema,
    scratch: z.strictObject({ mountPath: schedulerTextSchema }).exactOptional(),
  }),
);

/**
 * What each session bound is parsed as, keyed over the bounds themselves the
 * way the launcher's own checks are, so a bound added there and forgotten here
 * does not compile rather than falling quietly to the whole-number default.
 * The dollar cap reads its floor from the launcher's constant, so the two tiers
 * admit one set of values rather than agreeing by coincidence.
 */
const schedulerSessionBoundKinds: {
  readonly [Bound in keyof SessionSiteBounds]: z.ZodType<number>;
} = {
  mailboxPollMs: schedulerBoundSchema,
  idleMs: schedulerBoundSchema,
  resultDrainMs: schedulerBoundSchema,
  loadTimeoutMs: schedulerBoundSchema,
  turnsMax: schedulerBoundSchema,
  budgetUsd: z.number().finite().min(kubernetesSessionBudgetUsdMin),
};

const schedulerCredentialMountsSchema = z.record(
  schedulerTextSchema,
  z.strictObject({
    secretName: schedulerTextSchema,
    key: schedulerTextSchema,
    mountPath: schedulerTextSchema,
    claudeCredential: z.enum(claudeCredentialMountKinds).exactOptional(),
    sessionBounds: z
      .strictObject({
        budgetUsd: schedulerSessionBoundKinds.budgetUsd,
        turnsMax: schedulerSessionBoundKinds.turnsMax,
      })
      .exactOptional(),
  }),
);

/** The value of one variable, refusing an absent or empty one by name. */
function schedulerRequired(
  environment: SchedulerEnvironment,
  name: string,
): string {
  const value = environment[`${schedulerVariablePrefix}${name}`];
  if (value === undefined || value.length === 0)
    throw new RangeError(`${schedulerVariablePrefix}${name} is required`);
  return value;
}

/** The value of one variable, or nothing where a deployment named none. */
function schedulerOptional(
  environment: SchedulerEnvironment,
  name: string,
): string | undefined {
  const value = environment[`${schedulerVariablePrefix}${name}`];
  return value === undefined || value.length === 0 ? undefined : value;
}

/**
 * The image chuggy's runtime is copied from into every worker pod, pinned by
 * digest so that every pod one deployment places runs one tree, and held to
 * the bound the contract puts on an assignment's runtime.
 */
function schedulerRuntimeImage(environment: SchedulerEnvironment): string {
  const image = schedulerRequired(environment, "WORKER_RUNTIME");
  if (
    textCodePointsCount(image) > workerImageCharsMax ||
    !workerPoolImagePinned(image)
  )
    throw new RangeError(
      `${schedulerVariablePrefix}WORKER_RUNTIME is not an image reference pinned by digest of at most ${String(workerImageCharsMax)} characters`,
    );
  return image;
}

/** One variable as a positive integer, falling back to the operational default. */
function schedulerPositive(
  environment: SchedulerEnvironment,
  name: string,
  fallback: number,
): number {
  return schedulerEnvironmentPositive(
    environment,
    `${schedulerVariablePrefix}${name}`,
    fallback,
  );
}

/** One variable, named whole, as a positive integer, falling back where a deployment named none. */
function schedulerEnvironmentPositive(
  environment: SchedulerEnvironment,
  variable: string,
  fallback: number,
): number {
  const value = environment[variable];
  if (value === undefined || value.length === 0) return fallback;
  if (!/^[1-9][0-9]*$/u.test(value))
    throw new RangeError(`${variable} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed))
    throw new RangeError(`${variable} is too large`);
  return parsed;
}

/** One variable as the document its schema accepts, naming the variable in every refusal. */
function schedulerDocument<Parsed>(
  name: string,
  schema: z.ZodType<Parsed>,
  value: string,
): Parsed {
  let document: unknown;
  try {
    document = JSON.parse(value);
  } catch {
    throw new RangeError(`${schedulerVariablePrefix}${name} is not JSON`);
  }
  const parsed = schema.safeParse(document);
  if (!parsed.success)
    throw new RangeError(
      `${schedulerVariablePrefix}${name}: ${parsed.error.issues
        .map((issue) => `${issue.path.join(".")} ${issue.message}`)
        .join("; ")}`,
    );
  return parsed.data;
}

/** One required JSON variable, parsed and refused by name. */
function schedulerJson<Parsed>(
  environment: SchedulerEnvironment,
  name: string,
  schema: z.ZodType<Parsed>,
): Parsed {
  return schedulerDocument(name, schema, schedulerRequired(environment, name));
}

/** One optional JSON variable, or the value a deployment that named none gets. */
function schedulerJsonOr<Parsed>(
  environment: SchedulerEnvironment,
  name: string,
  schema: z.ZodType<Parsed>,
  fallback: Parsed,
): Parsed {
  const value = schedulerOptional(environment, name);
  return value === undefined
    ? fallback
    : schedulerDocument(name, schema, value);
}

/**
 * A published set of bounds with this deployment's overrides applied, refusing
 * an unknown one. A bound is a positive whole number unless `kinds` gives it
 * another schema, because a bound one tier accepts and another refuses is a
 * bound with two readings and a deployment meets the stricter one as a refusal
 * to boot.
 */
function schedulerBounds<Bounds extends Record<keyof Bounds, number>>(
  environment: SchedulerEnvironment,
  name: string,
  defaults: Bounds,
  kinds?: Readonly<Partial<Record<keyof Bounds, z.ZodType<number>>>>,
): Bounds {
  const overrides = schedulerJsonOr(
    environment,
    name,
    z.record(schedulerTextSchema, z.number()),
    {},
  );
  const merged = { ...defaults };
  for (const [bound, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(merged, bound))
      throw new RangeError(
        `${schedulerVariablePrefix}${name} names an unknown bound ${bound}`,
      );
    const parsed = (
      kinds?.[bound as keyof Bounds] ?? schedulerBoundSchema
    ).safeParse(value);
    if (!parsed.success)
      throw new RangeError(
        `${schedulerVariablePrefix}${name}: ${bound} ${parsed.error.issues
          .map((issue) => issue.message)
          .join("; ")}`,
      );
    Object.assign(merged, { [bound]: parsed.data });
  }
  return merged;
}

/** The label every offered entry names itself by, which a boot publishes. */
function schedulerWorkerCatalog(
  offered: readonly SchedulerOfferedImage[],
): readonly OfferedWorker[] {
  return offered.map((entry) => ({
    image: entry.image,
    name: entry.name,
    version: entry.version,
  }));
}

/**
 * Where this deployment routes each task kind, and the projects it routes
 * otherwise, keyed by tenant and then project. A kind that names no route runs
 * in cluster, because a pool is opt-in: `runner.qnt` lets no registered runner
 * redirect Kubernetes placement, and a policy written before routes existed
 * parses to the placement it always had.
 */
function schedulerPolicyRouting(
  parsed: z.infer<typeof schedulerPolicySchema>,
): ExecutionRouting {
  return {
    routes: {
      Work: parsed.Work?.route ?? "InCluster",
      Evaluation: parsed.Evaluation?.route ?? "InCluster",
    },
    projectRoutes: schedulerProjectRoutes(
      parsed.projectRoutes,
      (override) => override,
    ),
  };
}

/** Per-project overrides as a policy document writes them, keyed by tenant and then project, each as `override` reads it. */
function schedulerProjectRoutes<Named, Override>(
  named: Readonly<Record<string, Readonly<Record<string, Named>>>> | undefined,
  override: (named: Named) => Override,
): ReadonlyMap<TenantId, ReadonlyMap<ProjectId, Override>> {
  return new Map(
    Object.entries(named ?? {}).map(([tenant, projects]) => [
      asTenantId(tenant),
      new Map(
        Object.entries(projects).map(([project, each]) => [
          asProjectId(project),
          override(each),
        ]),
      ),
    ]),
  );
}

/** The execution policy this deployment states, one profile, grant and route per task kind. */
function schedulerPolicy(
  environment: SchedulerEnvironment,
  offered: readonly SchedulerOfferedImage[],
): SuppliedExecutionPolicyConfig {
  const parsed = schedulerJson(
    environment,
    "EXECUTION_POLICY",
    schedulerPolicySchema,
  );
  const profiles = new Map<ExecutionTaskKind, SuppliedExecutionProfile>();
  for (const kind of schedulerTaskKinds) {
    const supplied = parsed[kind];
    if (supplied === undefined) continue;
    profiles.set(kind, {
      profile: {
        profile: supplied.profile,
        runtimeVersion: supplied.runtimeVersion,
      },
      grant: supplied.grant,
    });
  }
  return {
    profiles,
    routing: schedulerPolicyRouting(parsed),
    imagesOffered: offered.map(schedulerPolicyOffered),
  };
}

/** The site policy a placed pod carries, every value of it read and handed on unread. */
function schedulerWorkerSite(
  environment: SchedulerEnvironment,
): Pick<
  KubernetesWorkerLaunchConfig,
  | "podLabels"
  | "podAnnotations"
  | "nodeSelector"
  | "podSecurityContext"
  | "containerSecurityContext"
> {
  return {
    podLabels: schedulerJsonOr(
      environment,
      "WORKER_LABELS",
      schedulerTextMapSchema,
      {},
    ),
    podAnnotations: schedulerJsonOr(
      environment,
      "WORKER_ANNOTATIONS",
      schedulerTextMapSchema,
      {},
    ),
    nodeSelector: schedulerJsonOr(
      environment,
      "WORKER_NODE_SELECTOR",
      schedulerTextMapSchema,
      {},
    ),
    podSecurityContext: schedulerJsonOr(
      environment,
      "WORKER_POD_SECURITY",
      schedulerRecordSchema,
      {},
    ),
    containerSecurityContext: schedulerJsonOr(
      environment,
      "WORKER_CONTAINER_SECURITY",
      schedulerRecordSchema,
      {},
    ),
  };
}

/** The cluster this deployment places workers in, and the bounds each placement has. */
function schedulerWorkers(
  environment: SchedulerEnvironment,
): KubernetesWorkerLaunchConfig {
  return {
    ...schedulerWorkerSite(environment),
    sidecars: schedulerJsonOr(
      environment,
      "WORKER_SIDECARS",
      schedulerWorkerSidecarsSchema,
      [],
    ),
    apiBaseUrl: schedulerRequired(environment, "CLUSTER_API_URL"),
    namespace: schedulerRequired(environment, "CLUSTER_NAMESPACE"),
    tokenFile: schedulerRequired(environment, "CLUSTER_TOKEN_FILE"),
    workerPlaneUrl: schedulerRequired(environment, "WORKER_PLANE_URL"),
    capabilityFile: schedulerRequired(environment, "WORKER_CAPABILITY_FILE"),
    credentialMounts: schedulerJson(
      environment,
      "WORKER_CREDENTIAL_MOUNTS",
      schedulerCredentialMountsSchema,
    ),
    environment: schedulerJsonOr(
      environment,
      "WORKER_ENVIRONMENT",
      schedulerTextMapSchema,
      {},
    ),
    serviceAccountName: schedulerRequired(
      environment,
      "WORKER_SERVICE_ACCOUNT",
    ),
    podNamePrefix:
      schedulerOptional(environment, "WORKER_POD_NAME_PREFIX") ??
      schedulerCommandDefaults.workerPodNamePrefix,
    runtimeImage: schedulerRuntimeImage(environment),
    resources: schedulerJson(
      environment,
      "WORKER_RESOURCES",
      schedulerResourcesSchema,
    ),
    activeDeadlineSecs: schedulerPositive(
      environment,
      "WORKER_DEADLINE_SECS",
      schedulerCommandDefaults.workerDeadlineSecs,
    ),
    requestTimeoutSecsMax: schedulerPositive(
      environment,
      "CLUSTER_TIMEOUT_SECS",
      schedulerCommandDefaults.clusterTimeoutSecsMax,
    ),
  };
}

/**
 * The session half of this deployment, which stands on the same site the worker
 * half does — same namespace, service account, API and credential mounts, since
 * a second set of variables for those would be a second answer to what the site
 * is and the first deployment to change one would leave the other placing pods
 * the site no longer describes. What a session names for itself is what makes
 * it a session: its own pod name, budget, deadline, labels, bounds, model, and
 * the origin its tools reach this installation's own API at.
 */
function schedulerSessions(
  environment: SchedulerEnvironment,
  site: KubernetesPodSite,
): KubernetesSessionLaunchConfig {
  return {
    ...site,
    podNamePrefix:
      schedulerOptional(environment, "SESSION_POD_NAME_PREFIX") ??
      schedulerCommandDefaults.sessionPodNamePrefix,
    podLabels: schedulerJsonOr(
      environment,
      "SESSION_LABELS",
      schedulerTextMapSchema,
      {},
    ),
    podAnnotations: schedulerJsonOr(
      environment,
      "SESSION_ANNOTATIONS",
      schedulerTextMapSchema,
      {},
    ),
    environment: schedulerJsonOr(
      environment,
      "SESSION_ENVIRONMENT",
      schedulerTextMapSchema,
      {},
    ),
    resources: schedulerJson(
      environment,
      "SESSION_RESOURCES",
      schedulerResourcesSchema,
    ),
    activeDeadlineSecs: schedulerPositive(
      environment,
      "SESSION_DEADLINE_SECS",
      schedulerCommandDefaults.sessionDeadlineSecs,
    ),
    bounds: schedulerBounds<SessionSiteBounds>(
      environment,
      "SESSION_BOUNDS",
      kubernetesSessionBoundsDefaults,
      schedulerSessionBoundKinds,
    ),
    model: schedulerRequired(environment, "SESSION_MODEL"),
    apiUrl: schedulerRequired(environment, "SESSION_API_URL"),
  };
}

/** Every mirror the document named, branded as the repository identities they are. */
function schedulerMirrors(
  named: Readonly<Record<string, string>> | undefined,
): RepositoryMirrors {
  return Object.fromEntries(
    Object.entries(named ?? {}).map(([bound, mirror]) => [
      asRepositoryId(bound),
      asRepositoryId(mirror),
    ]),
  );
}

/**
 * The one image, profile, grant and set of mirrors every session of this site
 * runs under, and where each kind runs. A kind that names no route runs in
 * cluster, which is where every session ran before routes existed.
 */
function schedulerSessionPolicy(
  environment: SchedulerEnvironment,
): Pick<SchedulerCommandConfig, "sessionPolicy" | "sessionRouting"> {
  const parsed = schedulerJson(
    environment,
    "SESSION_POLICY",
    schedulerSessionPolicySchema,
  );
  return {
    sessionPolicy: {
      image: parsed.image,
      profile: {
        profile: parsed.profile,
        runtimeVersion: parsed.runtimeVersion,
      },
      grant: parsed.grant,
      mirrors: schedulerMirrors(parsed.mirrors),
    },
    sessionRouting: {
      routes: { Thread: parsed.routes?.Thread ?? "InCluster" },
      projectRoutes: schedulerProjectRoutes(
        parsed.projectRoutes,
        schedulerSessionPolicyOverride,
      ),
    },
  };
}

/** Only the cluster half of a worker configuration, which is the site both halves share. */
function schedulerPodSite(
  workers: KubernetesWorkerLaunchConfig,
): KubernetesPodSite {
  return {
    apiBaseUrl: workers.apiBaseUrl,
    namespace: workers.namespace,
    tokenFile: workers.tokenFile,
    serviceAccountName: workers.serviceAccountName,
    nodeSelector: workers.nodeSelector,
    podSecurityContext: workers.podSecurityContext,
    containerSecurityContext: workers.containerSecurityContext,
    requestTimeoutSecsMax: workers.requestTimeoutSecsMax,
    workerPlaneUrl: workers.workerPlaneUrl,
    capabilityFile: workers.capabilityFile,
    credentialMounts: workers.credentialMounts,
  };
}

/** The database this process holds its scheduler credential against, and its pool bounds. */
function schedulerDatabase(
  environment: SchedulerEnvironment,
): ProcessDatabaseConfig {
  return {
    url: schedulerRequired(environment, "DATABASE_URL"),
    limits: schedulerBounds<PostgresLimits>(
      environment,
      "DATABASE_LIMITS",
      postgresLimitsDefault,
    ),
  };
}

/** Where the project authority is read, and how long one read of it may take. */
function schedulerAccess(
  environment: SchedulerEnvironment,
): SchedulerAccessSettings {
  return accessAuthoritySettings(schedulerVariablePrefix, environment, {
    read: "Required",
    write: "Unread",
    timeout: "Read",
    bound: (name, fallback) =>
      schedulerEnvironmentPositive(environment, name, fallback),
  });
}

/**
 * The wake pass's bound, which a deployment may lower and may not raise: the
 * candidate read caps what it is asked for at `threadWakesPerPassMax`, so a
 * larger number here would be a configured bound that is not the bound that
 * runs. An unset variable is the contract's own ceiling, and there is no arm in
 * which the pass is unbounded.
 */
function schedulerThreadWakesPerPass(
  environment: SchedulerEnvironment,
): number {
  const name = `${schedulerVariablePrefix}THREAD_WAKES_PER_PASS_MAX`;
  const value = schedulerOptional(environment, "THREAD_WAKES_PER_PASS_MAX");
  if (value === undefined) return threadWakesPerPassMax;
  if (!/^[1-9][0-9]*$/u.test(value))
    throw new RangeError(`${name} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > threadWakesPerPassMax)
    throw new RangeError(
      `${name} must be at most ${String(threadWakesPerPassMax)}`,
    );
  return parsed;
}

/**
 * The scheduler's pass bounds as a deployment names them, which the API reads
 * under the same variable so that what it says the scheduler will do is what
 * the scheduler does.
 */
export function schedulerPassBounds(
  environment: SchedulerEnvironment,
): ExecutionSchedulerConfig {
  return schedulerBounds(
    environment,
    "PASS_BOUNDS",
    executionSchedulerDefaults,
  );
}

/** The whole scheduler command configuration, parsed out of one environment record. */
export function schedulerCommandConfig(
  environment: SchedulerEnvironment,
): SchedulerCommandConfig {
  const workspace = schedulerOptional(environment, "WORKER_WORKSPACE");
  const offered = schedulerJson(
    environment,
    "OFFERED_IMAGES",
    schedulerImagesSchema,
  );
  const workers = schedulerWorkers(environment);
  return {
    database: schedulerDatabase(environment),
    runtime: {
      idleIntervalMilliseconds: schedulerPositive(
        environment,
        "IDLE_INTERVAL_MS",
        schedulerCommandDefaults.idleIntervalMilliseconds,
      ),
      shutdownDrainMilliseconds: schedulerPositive(
        environment,
        "SHUTDOWN_DRAIN_MS",
        schedulerCommandDefaults.shutdownDrainMilliseconds,
      ),
    },
    identity: {
      owner: asSchedulerOwnerId(schedulerRequired(environment, "OWNER")),
      recoveryEpoch: asRecoveryEpoch(
        schedulerRequired(environment, "RECOVERY_EPOCH"),
      ),
      cluster: asClusterId(
        schedulerOptional(environment, "CLUSTER") ??
          executionCapacityDefaults.cluster,
      ),
    },
    scheduler: schedulerPassBounds(environment),
    ticketService: schedulerBounds(
      environment,
      "TICKET_SERVICE_BOUNDS",
      ticketServiceDefaults,
    ),
    finalizer: schedulerBounds(
      environment,
      "FINALIZER_BOUNDS",
      finalizerDefaults,
    ),
    workers,
    policy: schedulerPolicy(environment, offered),
    workerCatalog: schedulerWorkerCatalog(offered),
    runtimeFacts: workspace === undefined ? {} : { workspace },
    sessions: schedulerSessions(environment, schedulerPodSite(workers)),
    sessionScheduler: schedulerBounds(
      environment,
      "SESSION_PASS_BOUNDS",
      sessionSchedulerDefaults,
    ),
    ...schedulerSessionPolicy(environment),
    access: schedulerAccess(environment),
    threadWakesPerPassMax: schedulerThreadWakesPerPass(environment),
    poolMemoryMib: schedulerEnvironmentPositive(
      environment,
      poolPlaneMemoryVariable,
      workerPoolMemoryMibDefault,
    ),
  };
}
