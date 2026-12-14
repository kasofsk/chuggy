/**
 * The Kubernetes worker-launch adapter: what one scheduled attempt is
 * translated into, what each answer of the cluster API means for it, and what
 * the namespace probe says before any of it is attempted.
 *
 * THE REQUEST IS ASSERTED AS A WHOLE rather than field by field, because the
 * claim being made is that a worker is told what the port supplied and nothing
 * else — a claim a per-field assertion cannot make, since the field nobody
 * thought to assert is exactly the one that leaks.
 *
 * THE NEGATIVE SPACE IS HALF THE POINT. A native requirement no container
 * backend can serve, a refused create, an unreachable cluster and an unreadable
 * credential must each be the arm 006 gives it: a definitive inability retires
 * the execution, and a temporary one holds it.
 */

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import {
  kubernetesNamespacePrecondition,
  kubernetesWorkerLaunch,
} from "../../src/adapters/kubernetes/workerLaunch.ts";
import {
  kubernetesDeadlineText,
  kubernetesImageFaultTexts,
} from "../../src/adapters/kubernetes/workerFaults.ts";
import { kubernetesPullFailureDwellSecs } from "../../src/adapters/kubernetes/podFaults.ts";
import {
  checkedKubernetesWorkerLaunchConfig,
  kubernetesWorkerContainerName,
  kubernetesWorkerPodName,
  kubernetesWorkerPodRequest,
  kubernetesWorkerReservedVariables,
  kubernetesWorkerTask,
  type KubernetesWorkerLaunchConfig,
} from "../../src/adapters/kubernetes/workerPod.ts";
import type { KubernetesSidecar } from "../../src/adapters/kubernetes/sidecars.ts";
import {
  kubernetesNameCharsMax,
  type KubernetesContainer,
  type KubernetesPod,
} from "../../src/adapters/kubernetes/kubernetesSite.ts";
import {
  mintedCredentialDirectory,
  sessionTaskVariable,
  workerCredentialFilesSchema,
  workerCredentialFilesVariable,
  workerJobCommand,
  workerRepositoriesSchema,
  workerRepositoriesVariable,
  workerRuntimeDirectory,
  workerImageFaults,
  workerTaskVariable,
  workerWorkspaceVariable,
} from "../../src/contract/workerEnvironment.ts";
import {
  briefingLineCharsMax,
  workTaskDocumentSchema,
  type WorkTaskDocument,
} from "../../src/contract/workerTask.ts";
import { asTaskId, asTicketId } from "../../src/domain/ids.ts";
import {
  asAttemptCapabilityId,
  asAttemptCapabilitySecret,
  asAttemptId,
  asExecutionId,
  type AttemptPlacement,
} from "../../src/interpreter/executionScheduler.ts";
import { asResultManifestId } from "../../src/interpreter/resultManifest.ts";
import { asRepositoryId } from "../../src/interpreter/finalizer.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import type { PolicyAuthorityGrant } from "../../src/interpreter/taskAuthority.ts";
import {
  allPracticeIds,
  blessedPracticeCatalog,
  briefingLinesMax,
  composeTaskInvocation,
  priorWorkReportsMax,
  readOnlyRepositoriesMax,
  runtimeChangedFilesMax,
  runtimeHandoffLinesMax,
  taskEnvelopeBytesMax,
  type PinnedTaskConfiguration,
  type TaskInvocation,
} from "../../src/interpreter/taskBriefing.ts";
import {
  repositoryIdentityCharsMax,
  resultReportCharsMax,
  workerErrorPath,
} from "../../src/contract/http.ts";
import {
  workerContractFeatures,
  workerContractFeaturesHeader,
  workerContractFeaturesOf,
  workerContractHeader,
  workerContractRelease,
} from "../../src/contract/workerContract.ts";
import { workerPlaneBytesMediaType } from "../../src/contract/workerPlane.ts";
import { populated } from "../interpreter/roster.ts";

const root = mkdtempSync(join(tmpdir(), "chuggy-cluster-"));
after(() => {
  rmSync(root, { recursive: true, force: true });
});

const token = "cluster-token-value";
const tokenFile = join(root, "token");
writeFileSync(tokenFile, `${token}\n`);

/** The image this suite's placement requires, which is the one a container runs. */
const workerImage = "registry.invalid/worker:1";

/** The image this suite's site copies its runtime from. */
const runtimeImage = `registry.invalid/runtime@sha256:${"e".repeat(64)}`;

const workspaceCredentialMount = {
  secretName: "workspace-credential",
  key: "token",
  mountPath: "/run/chuggy/credentials/workspace",
} as const;

/** A sidecar unlike the golden's: a port for its probe and no arguments. */
const workerSidecar: KubernetesSidecar = {
  name: "cache",
  image: "registry.invalid/cache:7",
  args: [],
  environment: { CACHE_BIND: "127.0.0.1" },
  startupProbe: {
    tcpSocket: { port: 6379 },
    periodSeconds: 2,
    failureThreshold: 30,
  },
  resources: {
    cpuRequest: "250m",
    cpuLimit: "1",
    memoryRequest: "256Mi",
    memoryLimit: "1Gi",
    ephemeralStorageLimit: "4Gi",
  },
  scratch: { mountPath: "/data" },
};

const workerRepositoriesValue = JSON.stringify({
  repository: {
    url: "https://git.invalid/repository.git",
    credential: "workspace",
    credentialUsername: "worker",
  },
});

const config: KubernetesWorkerLaunchConfig = {
  apiBaseUrl: "https://cluster.invalid:6443",
  namespace: "chuggy-workers",
  tokenFile,
  workerPlaneUrl: "http://chuggy-worker-plane:8080",
  capabilityFile: "/run/chuggy/capability",
  credentialMounts: {
    workspace: workspaceCredentialMount,
  },
  environment: { [workerRepositoriesVariable]: workerRepositoriesValue },
  sidecars: [workerSidecar],
  serviceAccountName: "chuggy-worker",
  podNamePrefix: "chuggy-worker",
  runtimeImage,
  resources: {
    cpuRequest: "500m",
    cpuLimit: "1",
    memoryRequest: "1Gi",
    memoryLimit: "2Gi",
    ephemeralStorageLimit: "10Gi",
  },
  podLabels: { "app.kubernetes.io/name": "chuggy-worker" },
  podAnnotations: { "site.invalid/tier": "batch" },
  nodeSelector: { "kubernetes.io/os": "linux" },
  podSecurityContext: { runAsNonRoot: true },
  containerSecurityContext: { allowPrivilegeEscalation: false },
  activeDeadlineSecs: 3_600,
  requestTimeoutSecsMax: 5,
};

const partition = {
  tenant: asTenantId("tenant"),
  project: asProjectId("project"),
};

const grant: PolicyAuthorityGrant = {
  tools: ["editor"],
  credentials: ["workspace"],
  network: false,
  filesystem: "WriteWorkspace",
  mayCompleteTask: true,
};

const configuration: PinnedTaskConfiguration = {
  configurationRevision: "revision",
  configurationDigest: "digest",
  brief: {
    motivation: ["The importer drops rows and reports a success."],
    acceptanceCriteria: ["A dropped row is reported as a failure."],
    constraints: [],
  },
  practices: ["AcceptanceCriteria"],
  work: { instructions: ["Change the importer and nothing beside it."] },
  review: { instructions: ["Walk the call paths the change reaches."] },
};

/** The invocation a configuration listing every credential of this grant composes to. */
function taskInvocation(
  authorityGrant: PolicyAuthorityGrant = grant,
): AttemptPlacement["invocation"] {
  const listing: PinnedTaskConfiguration = {
    ...configuration,
    authority: { credentials: authorityGrant.credentials },
  };
  const composed = composeTaskInvocation(blessedPracticeCatalog, {
    purpose: "Work",
    pin: listing,
    configuration: listing,
    runtime: { changedFiles: [], handoff: [] },
    readOnlyRepositories: [],
    dependencyDeliveries: [],
    priorWorkReports: { reports: [] },
    priorEvaluationReports: { reports: [] },
    grant: authorityGrant,
  });
  if (composed.composed !== "Composed")
    throw new Error("the fixture configuration does not compose");
  return composed.invocation;
}

const placement: AttemptPlacement = {
  partition,
  execution: asExecutionId("execution-one"),
  attempt: asAttemptId("attempt-one"),
  generation: 3,
  ticket: asTicketId(7),
  task: asTaskId(2),
  taskKind: "Work",
  sourceRequest: "1:0:ExecuteTask",
  inputBundle: "1:0:InputBundle",
  inputBundleDigest: "b".repeat(64),
  configurationRevision: "revision",
  configurationDigest: "digest",
  requirementIdentity: "requirement-one",
  requirement: {
    mode: "Container",
    operatingSystem: "Linux",
    architecture: "Amd64",
    image: workerImage,
  },
  requirementDigest: "requirement-digest",
  profile: { profile: "standard", runtimeVersion: "1" },
  invocation: taskInvocation(),
  capability: {
    id: asAttemptCapabilityId("capability-one"),
    secret: asAttemptCapabilitySecret("secret-one"),
    manifest: asResultManifestId("manifest-one"),
  },
};

/** One request this adapter made, kept as text so the whole body can be asserted. */
interface ClusterReached {
  readonly url: string;
  readonly method: string;
  readonly authorization: string | undefined;
  readonly headers: Headers;
  readonly body: string | undefined;
}

/** A cluster that records what it was asked and answers what a case is about. */
function recordingCluster(
  reached: ClusterReached[],
  answer: (request: ClusterReached) => Response,
): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    const request = {
      url:
        input instanceof URL
          ? input.href
          : typeof input === "string"
            ? input
            : input.url,
      method: init?.method ?? "GET",
      authorization: headers.get("authorization") ?? undefined,
      headers,
      body:
        typeof init?.body === "string"
          ? init.body
          : init?.body instanceof Uint8Array
            ? new TextDecoder().decode(init.body)
            : undefined,
    };
    reached.push(request);
    const response = answer(request);
    if (
      request.method !== "POST" ||
      !request.url.endsWith("/pods") ||
      (response.status !== 200 && response.status !== 201)
    )
      return Promise.resolve(response);
    const submitted = JSON.parse(request.body ?? "{}") as {
      readonly metadata?: Readonly<Record<string, unknown>>;
    };
    return Promise.resolve(
      Response.json(
        { metadata: { ...submitted.metadata, uid: "pod-uid-one" } },
        { status: response.status },
      ),
    );
  };
}

function answering(status: number): () => Response {
  return () => new Response(null, { status });
}

/** The whole task this placement hands its worker, which is the container's one variable. */
function expectedTask(): string {
  return JSON.stringify({
    tenant: "tenant",
    project: "project",
    execution: "execution-one",
    attempt: "attempt-one",
    generation: 3,
    ticket: 7,
    task: 2,
    taskKind: "Work",
    sourceRequest: "1:0:ExecuteTask",
    inputBundle: "1:0:InputBundle",
    inputBundleDigest: "b".repeat(64),
    configurationRevision: "revision",
    configurationDigest: "digest",
    profile: { profile: "standard", runtimeVersion: "1" },
    requirementIdentity: "requirement-one",
    requirementDigest: "requirement-digest",
    briefing: {
      templateVersion: placement.invocation.briefing.templateVersion,
      purpose: "Work",
      text: placement.invocation.briefing.text,
    },
    authority: { ...grant, mayCompleteTask: false },
    credentialsListed: grant.credentials,
    workerPlane: {
      url: config.workerPlaneUrl,
      capabilityFile: config.capabilityFile,
      capability: "capability-one",
      manifest: "manifest-one",
    },
  });
}

/** The whole worker container, including every site value and mounted capability. */
function expectedContainer(): unknown {
  return {
    name: kubernetesWorkerContainerName,
    image: workerImage,
    command: ["/bin/sh", "/opt/chuggy/check.sh"],
    workingDir: "/workspace",
    env: [
      { name: workerTaskVariable, value: expectedTask() },
      {
        name: workerCredentialFilesVariable,
        value: JSON.stringify({
          workspace: workspaceCredentialMount.mountPath,
        }),
      },
      {
        name: workerRepositoriesVariable,
        value: workerRepositoriesValue,
      },
      { name: workerWorkspaceVariable, value: "/workspace" },
    ],
    resources: {
      requests: {
        cpu: "500m",
        memory: "1Gi",
        "ephemeral-storage": "10Gi",
      },
      limits: {
        cpu: "1",
        memory: "2Gi",
        "ephemeral-storage": "10Gi",
      },
    },
    securityContext: { allowPrivilegeEscalation: false },
    volumeMounts: [
      {
        name: "worker-capability",
        mountPath: "/run/chuggy/capability",
        subPath: "bearer",
        readOnly: true,
      },
      { name: "worker-workspace", mountPath: "/workspace", readOnly: false },
      {
        name: "minted-credential",
        mountPath: mintedCredentialDirectory,
        readOnly: false,
      },
      {
        name: "worker-credential-0",
        mountPath: "/run/chuggy/credentials",
        readOnly: true,
      },
      {
        name: "chuggy-runtime",
        mountPath: "/opt/chuggy",
        subPath: "chuggy",
        readOnly: true,
      },
    ],
  };
}

/** The copy of the site's runtime, which runs to completion before the sidecar starts. */
function expectedRuntimeContainer(): unknown {
  return {
    name: "chuggy-runtime",
    image: runtimeImage,
    command: ["cp", "-a", "/opt/chuggy", "/var/run/chuggy/runtime/"],
    env: [],
    resources: {
      requests: { cpu: "100m", memory: "64Mi", "ephemeral-storage": "64Mi" },
      limits: { cpu: "1", memory: "512Mi", "ephemeral-storage": "64Mi" },
    },
    securityContext: { allowPrivilegeEscalation: false },
    volumeMounts: [
      {
        name: "chuggy-runtime",
        mountPath: "/var/run/chuggy/runtime",
        readOnly: false,
      },
    ],
  };
}

/** The site's sidecar, started before the worker and gone with it, and with no arguments to write. */
function expectedSidecarContainer(): unknown {
  return {
    name: "cache",
    image: "registry.invalid/cache:7",
    restartPolicy: "Always",
    startupProbe: {
      tcpSocket: { port: 6379 },
      periodSeconds: 2,
      failureThreshold: 30,
    },
    env: [{ name: "CACHE_BIND", value: "127.0.0.1" }],
    resources: {
      requests: {
        cpu: "250m",
        memory: "256Mi",
        "ephemeral-storage": "4Gi",
      },
      limits: {
        cpu: "1",
        memory: "1Gi",
        "ephemeral-storage": "4Gi",
      },
    },
    securityContext: { allowPrivilegeEscalation: false },
    volumeMounts: [
      { name: "sidecar-cache", mountPath: "/data", readOnly: false },
    ],
  };
}

/** Every volume the pod carries, in the order the document writes them. */
function expectedVolumes(name: string): unknown {
  return [
    {
      name: "worker-capability",
      secret: {
        secretName: name,
        defaultMode: 0o400,
        items: [{ key: "bearer", path: "bearer" }],
      },
    },
    { name: "worker-workspace", emptyDir: { sizeLimit: "10Gi" } },
    {
      name: "minted-credential",
      emptyDir: { medium: "Memory", sizeLimit: "1Mi" },
    },
    { name: "sidecar-cache", emptyDir: { sizeLimit: "4Gi" } },
    {
      name: "worker-credential-0",
      projected: {
        defaultMode: 0o400,
        sources: [
          {
            secret: {
              name: "workspace-credential",
              items: [{ key: "token", path: "workspace" }],
            },
          },
        ],
      },
    },
    { name: "chuggy-runtime", emptyDir: { sizeLimit: "10Gi" } },
  ];
}

/** The whole pod this placement is, so the assertion is the document and not a sample of it. */
function expectedPod(name: string): unknown {
  return {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      name,
      namespace: "chuggy-workers",
      labels: { "app.kubernetes.io/name": "chuggy-worker" },
      annotations: {
        "site.invalid/tier": "batch",
        "chuggy.internal/tenant": "tenant",
        "chuggy.internal/project": "project",
        "chuggy.internal/execution": "execution-one",
        "chuggy.internal/attempt": "attempt-one",
        "chuggy.internal/generation": "3",
        "chuggy.internal/ticket": "7",
        "chuggy.internal/task": "2",
        "chuggy.internal/task-kind": "Work",
        "chuggy.internal/source-request": "1:0:ExecuteTask",
        "chuggy.internal/input-bundle": "1:0:InputBundle",
        "chuggy.internal/input-bundle-digest": "b".repeat(64),
        "chuggy.internal/configuration-revision": "revision",
        "chuggy.internal/configuration-digest": "digest",
        "chuggy.internal/profile": "standard",
        "chuggy.internal/runtime-version": "1",
        "chuggy.internal/requirement": "requirement-one",
        "chuggy.internal/requirement-digest": "requirement-digest",
      },
    },
    spec: {
      restartPolicy: "Never",
      serviceAccountName: "chuggy-worker",
      automountServiceAccountToken: false,
      activeDeadlineSeconds: 3_600,
      nodeSelector: { "kubernetes.io/os": "linux" },
      securityContext: { runAsNonRoot: true },
      initContainers: [expectedRuntimeContainer(), expectedSidecarContainer()],
      containers: [expectedContainer()],
      volumes: expectedVolumes(name),
    },
  };
}

/** The text one variable carries, which a variable naming a Secret does not have. */
function suppliedValue(pod: KubernetesPod, name: string): string {
  const variable = pod.spec.containers[0]?.env.find(
    (entry) => entry.name === name,
  );
  assert.ok(variable !== undefined && "value" in variable);
  return variable.value;
}

/**
 * The pair a pod resolves its repository from, each as the contract states it:
 * the site's map, carried as the site wrote it, and every credential the pod's
 * own grant names at the path it is mounted. The worker core's
 * `repository.test.mjs` resolves a repository against the same two schemas.
 */
test("the pod carries the site's repository map and the path each credential it names is mounted at", () => {
  const requested = kubernetesWorkerPodRequest(config, placement);
  assert.equal(requested.requested, "Pod");
  if (requested.requested !== "Pod") return;
  const { authority } = workTaskDocumentSchema.parse(
    JSON.parse(suppliedValue(requested.pod, workerTaskVariable)),
  );
  const repositories = suppliedValue(requested.pod, workerRepositoriesVariable);
  assert.equal(repositories, workerRepositoriesValue);
  workerRepositoriesSchema.parse(JSON.parse(repositories));
  assert.deepEqual(
    workerCredentialFilesSchema(authority.credentials).parse(
      JSON.parse(suppliedValue(requested.pod, workerCredentialFilesVariable)),
    ),
    { workspace: workspaceCredentialMount.mountPath },
  );
});

/**
 * The image writes a minted token to a path the pod document has to mount, and
 * only a memory volume keeps it off the node's disk.
 */
test("the pod mounts memory where the image writes a minted credential", () => {
  const requested = kubernetesWorkerPodRequest(config, placement);
  assert.equal(requested.requested, "Pod");
  if (requested.requested !== "Pod") return;
  const mount = requested.pod.spec.containers[0]?.volumeMounts.find(
    ({ mountPath }) => mountPath === mintedCredentialDirectory,
  );
  assert.equal(mount?.readOnly, false);
  assert.deepEqual(
    requested.pod.spec.volumes.find(({ name }) => name === mount?.name)
      ?.emptyDir,
    { medium: "Memory", sizeLimit: "1Mi" },
  );
});

/** The worker container's requests and limits for one placement. */
function workerResources(
  sized: AttemptPlacement,
): KubernetesContainer["resources"] | undefined {
  const requested = kubernetesWorkerPodRequest(config, sized);
  if (requested.requested !== "Pod") return undefined;
  return requested.pod.spec.containers[0]?.resources;
}

test("a pod is held to the site's budget where its task named no size, and to the size as request and limit where it named one", () => {
  assert.deepEqual(workerResources(placement), {
    requests: { cpu: "500m", memory: "1Gi", "ephemeral-storage": "10Gi" },
    limits: { cpu: "1", memory: "2Gi", "ephemeral-storage": "10Gi" },
  });
  assert.deepEqual(
    workerResources({
      ...placement,
      resources: { cpuMillis: 8_000, memoryMib: 16_384 },
    }),
    {
      requests: {
        cpu: "8000m",
        memory: "16384Mi",
        "ephemeral-storage": "10Gi",
      },
      limits: { cpu: "8000m", memory: "16384Mi", "ephemeral-storage": "10Gi" },
    },
  );
  assert.deepEqual(
    workerResources({ ...placement, resources: { memoryMib: 16_384 } }),
    {
      requests: { cpu: "500m", memory: "16384Mi", "ephemeral-storage": "10Gi" },
      limits: { cpu: "1", memory: "16384Mi", "ephemeral-storage": "10Gi" },
    },
    "a field the task left out is the site's",
  );
});

test("a placed attempt is one pod, named for its attempt and fenced by its annotations", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answering(201)),
  );
  const placed = await workers.place(placement);
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  assert.deepEqual(placed, { placed: "Placed", placement: name });
  const podRequest = reached[0];
  const request = reached[1];
  assert.equal(request?.method, "POST");
  assert.equal(
    request.url,
    "https://cluster.invalid:6443/api/v1/namespaces/chuggy-workers/secrets",
  );
  assert.deepEqual(JSON.parse(request.body ?? ""), {
    apiVersion: "v1",
    kind: "Secret",
    immutable: true,
    metadata: {
      name,
      namespace: "chuggy-workers",
      ownerReferences: [
        {
          apiVersion: "v1",
          kind: "Pod",
          name,
          uid: "pod-uid-one",
          controller: true,
          blockOwnerDeletion: true,
        },
      ],
    },
    stringData: { bearer: "secret-one" },
  });
  assert.equal(podRequest?.method, "POST");
  assert.equal(
    podRequest?.url,
    "https://cluster.invalid:6443/api/v1/namespaces/chuggy-workers/pods",
  );
  assert.equal(request.authorization, `Bearer ${token}`);
  assert.deepEqual(JSON.parse(podRequest?.body ?? ""), expectedPod(name));
  assert.equal(podRequest?.body?.includes("secret-one"), false);
});

test("an existing Secret is accepted only when its immutable identity and bearer match", async () => {
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  for (const [existing, expected] of [
    [{}, "Placed"],
    [{ immutable: false }, "Unavailable"],
    [
      { metadata: { name: "another", namespace: config.namespace } },
      "Unavailable",
    ],
    [
      {
        metadata: {
          name,
          namespace: config.namespace,
          ownerReferences: [],
        },
      },
      "Unavailable",
    ],
    [{ bearer: "another-secret" }, "Unavailable"],
  ] as const) {
    const reached: ClusterReached[] = [];
    const workers = kubernetesWorkerLaunch(
      config,
      recordingCluster(reached, (request) => {
        if (request.url.endsWith("/pods"))
          return Response.json(
            { metadata: { uid: "pod-uid-one" } },
            { status: 201 },
          );
        if (request.url.endsWith("/secrets"))
          return new Response(null, { status: 409 });
        if (request.method === "GET")
          return Response.json(
            {
              apiVersion: "v1",
              kind: "Secret",
              immutable: true,
              metadata: {
                name,
                namespace: config.namespace,
                ownerReferences: [
                  {
                    apiVersion: "v1",
                    kind: "Pod",
                    name,
                    uid: "pod-uid-one",
                    controller: true,
                    blockOwnerDeletion: true,
                  },
                ],
              },
              data: {
                bearer: Buffer.from(
                  "bearer" in existing ? existing.bearer : "secret-one",
                ).toString("base64"),
              },
              ...existing,
            },
            { status: 200 },
          );
        return new Response(null, { status: 200 });
      }),
    );
    assert.equal((await workers.place(placement)).placed, expected);
    assert.equal(reached[2]?.body, undefined);
    assert.equal(reached.length, expected === "Placed" ? 3 : 4);
  }
});

test("a retried placement owns its Secret with the existing Pod UID", async () => {
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  const metadata = (
    expectedPod(name) as {
      readonly metadata: Readonly<Record<string, unknown>>;
    }
  ).metadata;
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, (request) => {
      if (request.method === "POST" && request.url.endsWith("/pods"))
        return new Response(null, { status: 409 });
      if (request.method === "GET" && request.url.includes("/pods/"))
        return Response.json({
          metadata: {
            ...metadata,
            uid: "existing-pod-uid",
          },
        });
      return new Response(null, { status: 201 });
    }),
  );
  assert.equal((await workers.place(placement)).placed, "Placed");
  const secret = JSON.parse(reached[2]?.body ?? "") as {
    readonly metadata: {
      readonly ownerReferences: readonly { readonly uid: string }[];
    };
  };
  assert.equal(secret.metadata.ownerReferences[0]?.uid, "existing-pod-uid");
});

test("a failed Secret create removes the attempt Pod", async () => {
  let answerNumber = 0;
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, () => {
      answerNumber += 1;
      return new Response(null, { status: answerNumber === 2 ? 422 : 201 });
    }),
  );
  assert.deepEqual(await workers.place(placement), {
    placed: "Denied",
    reason: "ExecutionPolicyDenied",
  });
  assert.deepEqual(
    reached.map((request) => request.method),
    ["POST", "POST", "DELETE"],
  );
});

test("a worker is handed the resolved authority and never the policy grant", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answering(201)),
  );
  await workers.place(placement);
  const pod = JSON.parse(reached[0]?.body ?? "") as {
    readonly spec: {
      readonly containers: readonly {
        readonly env: readonly { readonly value: string }[];
      }[];
    };
  };
  const task = JSON.parse(
    pod.spec.containers[0]?.env[0]?.value ?? "",
  ) as WorkTaskDocument;
  assert.equal(grant.mayCompleteTask, true);
  assert.equal(task.authority.mayCompleteTask, false);
});

/** Catches the launcher writing a field the contract's document does not name, at any depth. */
test("every worker configuration reaches a document the contract names in full", () => {
  const preparation = {
    setup: ["npm ci"],
    files: [{ path: ".npmrc", content: "fund=false" }],
  };
  const workers: TaskInvocation["worker"][] = [
    undefined,
    { arguments: ["--verbose"], ...preparation },
    {
      mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
      ...preparation,
    },
    {
      mode: {
        type: "SingleAgent",
        agent: "Codex",
        arguments: [],
        model: "codex-model",
      },
      ...preparation,
    },
    { mode: { type: "Commands", commands: ["just check"] }, ...preparation },
  ];
  for (const worker of workers)
    for (const [stage, targetMerge, pushPathsRefused, handoffPaths] of [
      [undefined, undefined, undefined, undefined],
      [
        1,
        { ref: "refs/heads/main", pipelinesWritable: false },
        [".forgejo/workflows/"],
        ["out/plan.txt"],
      ],
    ] as const) {
      const document = JSON.parse(
        JSON.stringify(
          kubernetesWorkerTask(config, {
            ...placement,
            ...(stage === undefined ? {} : { stage }),
            ...(targetMerge === undefined ? {} : { targetMerge }),
            ...(pushPathsRefused === undefined ? {} : { pushPathsRefused }),
            ...(handoffPaths === undefined ? {} : { handoffPaths }),
            invocation: {
              ...placement.invocation,
              ...(worker === undefined ? {} : { worker }),
            },
          }),
        ),
      ) as object;
      assert.deepEqual(
        workTaskDocumentSchema.strict().parse(document),
        document,
      );
      assert.equal(Object.hasOwn(document, "worker"), worker !== undefined);
      assert.equal(Object.hasOwn(document, "stage"), stage !== undefined);
      assert.equal(Object.hasOwn(document, "targetRef"), false);
      const carried = document as Partial<WorkTaskDocument>;
      assert.deepEqual(
        [carried.targetMerge, carried.pushPathsRefused, carried.handoffPaths],
        [targetMerge, pushPathsRefused, handoffPaths],
      );
    }
});

test("a cancellation addresses the pod its attempt named", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answering(200)),
  );
  assert.deepEqual(await workers.cancel(placement), {
    cancelled: "Accepted",
  });
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  assert.deepEqual(
    reached.map((request) => `${request.method} ${request.url}`),
    [
      `DELETE https://cluster.invalid:6443/api/v1/namespaces/chuggy-workers/pods/${name}`,
    ],
  );
});

test("idempotent absence is accepted but a refused deletion remains unavailable", async () => {
  for (const [status, cancelled] of [
    [404, "Accepted"],
    [403, "Unavailable"],
    [500, "Unavailable"],
  ] as const) {
    const workers = kubernetesWorkerLaunch(config, () =>
      Promise.resolve(new Response(null, { status })),
    );
    assert.deepEqual(await workers.cancel(placement), { cancelled });
  }
});

/** A requirement stated as capabilities, which this backend runs only on an image policy resolved for it. */
const unresolvedRequirement = {
  mode: "Capability",
  operatingSystem: "MacOS",
  architecture: "Arm64",
  capabilities: ["Tool:Xcode"],
} as const;

test("a capability requirement policy resolved no image for is a definitive inability for a container backend", async () => {
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster([], answering(201)),
  );
  assert.deepEqual(
    await workers.place({ ...placement, requirement: unresolvedRequirement }),
    { placed: "Denied", reason: "RequiredCapabilityUnavailable" },
  );
});

test("a placement this backend cannot serve never reaches the cluster", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answering(201)),
  );
  await workers.place({ ...placement, requirement: unresolvedRequirement });
  assert.deepEqual(reached, []);
});

test("an authority credential the site cannot mount is a definitive inability", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    { ...config, credentialMounts: {} },
    recordingCluster(reached, answering(201)),
  );
  assert.deepEqual(await workers.place(placement), {
    placed: "Denied",
    reason: "RequiredCapabilityUnavailable",
  });
  assert.deepEqual(reached, []);
});

test("sibling credentials share one projected directory without changing their paths", () => {
  const siblingGrant = { ...grant, credentials: ["workspace", "release"] };
  const requested = kubernetesWorkerPodRequest(
    {
      ...config,
      credentialMounts: {
        ...config.credentialMounts,
        release: {
          secretName: "release-credential",
          key: "password",
          mountPath: "/run/chuggy/credentials/release",
        },
      },
    },
    { ...placement, invocation: taskInvocation(siblingGrant) },
  );
  assert.equal(requested.requested, "Pod");
  if (requested.requested !== "Pod") return;
  const credential = ({ name }: { readonly name: string }): boolean =>
    name.startsWith("worker-credential-");
  assert.deepEqual(
    requested.pod.spec.containers[0]?.volumeMounts.filter(credential),
    [
      {
        name: "worker-credential-0",
        mountPath: "/run/chuggy/credentials",
        readOnly: true,
      },
    ],
  );
  assert.deepEqual(requested.pod.spec.volumes.filter(credential), [
    {
      name: "worker-credential-0",
      projected: {
        defaultMode: 0o400,
        sources: [
          {
            secret: {
              name: "release-credential",
              items: [{ key: "password", path: "release" }],
            },
          },
          {
            secret: {
              name: "workspace-credential",
              items: [{ key: "token", path: "workspace" }],
            },
          },
        ],
      },
    },
  ]);
});

test("the image a pod runs is the requirement's own", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answering(201)),
  );
  await workers.place({
    ...placement,
    requirement: {
      mode: "Container",
      operatingSystem: "Linux",
      architecture: "Amd64",
      image: "registry.invalid/other:v9",
    },
  });
  assert.equal(reached.length, 2);
  const pod = JSON.parse(reached[0]?.body ?? "") as {
    readonly spec: {
      readonly containers: readonly { readonly image: string }[];
    };
  };
  assert.equal(pod.spec.containers[0]?.image, "registry.invalid/other:v9");
});

test("a capability requirement runs the image selected by scheduler policy", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answering(201)),
  );
  await workers.place({
    ...placement,
    requirement: {
      mode: "Capability",
      operatingSystem: "Linux",
      architecture: "Amd64",
      capabilities: ["Agent:Codex"],
    },
    image: "registry.invalid/codex:v1",
  });
  const pod = JSON.parse(reached[0]?.body ?? "") as {
    readonly spec: {
      readonly containers: readonly { readonly image: string }[];
    };
  };
  assert.equal(pod.spec.containers[0]?.image, "registry.invalid/codex:v1");
});

test("only a refusal of the document is definitive and every other answer holds", async () => {
  const placed = {
    placed: "Placed",
    placement: kubernetesWorkerPodName(config, partition, placement.attempt),
  };
  const held = { placed: "Unavailable" };
  const denied = { placed: "Denied", reason: "ExecutionPolicyDenied" };
  const outcomes: readonly (readonly [number, unknown])[] = [
    [200, placed],
    [201, placed],
    [409, held],
    [400, denied],
    [413, denied],
    [415, denied],
    [422, denied],
    [401, held],
    [403, held],
    [404, held],
    [405, held],
    [429, held],
    [500, held],
    [503, held],
  ];
  for (const [status, expected] of outcomes) {
    const workers = kubernetesWorkerLaunch(
      config,
      recordingCluster([], answering(status)),
    );
    assert.deepEqual(
      await workers.place(placement),
      expected,
      `status ${String(status)}`,
    );
  }
});

test("a cluster that cannot be reached is a hold and never a denial", async () => {
  const workers = kubernetesWorkerLaunch(config, () =>
    Promise.reject(new Error("connection refused")),
  );
  assert.deepEqual(await workers.place(placement), { placed: "Unavailable" });
});

test("a credential that cannot be read is a hold like an unreachable cluster", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    { ...config, tokenFile: join(root, "absent") },
    recordingCluster(reached, answering(201)),
  );
  assert.deepEqual(await workers.place(placement), { placed: "Unavailable" });
  assert.deepEqual(reached, []);
});

test("the namespace is a precondition met only by a namespace that answers", async () => {
  const answers = new Map([
    [200, "Met"],
    [403, "Refused"],
    [404, "Refused"],
  ]);
  for (const [status, met] of answers) {
    const precondition = kubernetesNamespacePrecondition(
      config,
      recordingCluster([], answering(status)),
    );
    assert.equal(precondition.name, "cluster-namespace-reachable");
    assert.equal(
      (await precondition.check(new AbortController().signal)).met,
      met,
      `status ${String(status)}`,
    );
  }
  const unreachable = kubernetesNamespacePrecondition(config, () =>
    Promise.reject(new Error("connection refused")),
  );
  const answer = await unreachable.check(new AbortController().signal);
  assert.ok(
    answer.met === "Undecided",
    "a cluster that never answered says nothing about what it admits",
  );
  assert.match(answer.why, /the cluster did not answer for chuggy-workers/u);
});

test("the namespace probe reads the namespace and nothing under it", async () => {
  const reached: ClusterReached[] = [];
  const precondition = kubernetesNamespacePrecondition(
    config,
    recordingCluster(reached, answering(200)),
  );
  await precondition.check(new AbortController().signal);
  assert.deepEqual(
    reached.map((request) => `${request.method} ${request.url}`),
    ["GET https://cluster.invalid:6443/api/v1/namespaces/chuggy-workers"],
  );
});

test("a deployment that cannot address a cluster is refused where it is composed", () => {
  const refusals: readonly Partial<KubernetesWorkerLaunchConfig>[] = [
    { apiBaseUrl: "https://user:secret@cluster.invalid:6443" },
    { namespace: "Chuggy_Workers" },
    { serviceAccountName: "-worker" },
    { podNamePrefix: "worker-" },
    { podNamePrefix: "w".repeat(kubernetesNameCharsMax) },
    { tokenFile: "" },
    { sidecars: [{ ...workerSidecar, image: "" }] },
    { sidecars: [{ ...workerSidecar, name: kubernetesWorkerContainerName }] },
    { sidecars: [{ ...workerSidecar, name: "chuggy-runtime" }] },
    { runtimeImage: "" },
    { capabilityFile: `${workerRuntimeDirectory}/capability` },
    { activeDeadlineSecs: 0 },
    { requestTimeoutSecsMax: 0 },
  ];
  for (const refused of refusals) {
    assert.throws(
      () => checkedKubernetesWorkerLaunchConfig({ ...config, ...refused }),
      Error,
      JSON.stringify(refused),
    );
  }
  assert.deepEqual(checkedKubernetesWorkerLaunchConfig(config), config);
  assert.ok(
    kubernetesWorkerPodName(config, partition, placement.attempt).length <=
      kubernetesNameCharsMax,
  );
});

/**
 * Whatever image the requirement names, the worker in it is the site's: the
 * contract's command, run over the runtime the copy wrote, which the job can
 * read and cannot change.
 */
test("a worker starts through the contract's command over the site's runtime, mounted read-only", () => {
  const requested = kubernetesWorkerPodRequest(config, placement);
  assert.ok(requested.requested === "Pod");
  const [container] = requested.pod.spec.containers;
  assert.equal(container?.image, workerImage);
  assert.deepEqual(container.command, workerJobCommand);
  const runtime = container.volumeMounts.filter(
    ({ mountPath }) => mountPath === workerRuntimeDirectory,
  );
  assert.equal(runtime.length, 1);
  assert.equal(runtime[0]?.readOnly, true);
  const [copy] = requested.pod.spec.initContainers ?? [];
  assert.equal(copy?.image, runtimeImage);
  assert.deepEqual(
    copy.volumeMounts.map(({ name }) => name),
    [runtime[0]?.name],
  );
});

test("a site whose own mounts would land inside or around the runtime is refused by the path", () => {
  for (const [mountPath, refused] of [
    [
      `${workerRuntimeDirectory}/credentials/workspace`,
      /worker mount \/opt\/chuggy\/credentials overlaps \/opt\/chuggy/u,
    ],
    ["/opt/workspace", /worker mount \/opt overlaps \/opt\/chuggy/u],
  ] as const)
    assert.throws(
      () =>
        checkedKubernetesWorkerLaunchConfig({
          ...config,
          credentialMounts: {
            workspace: { ...workspaceCredentialMount, mountPath },
          },
        }),
      refused,
      mountPath,
    );
});

test("site environment cannot replace any worker-owned document", () => {
  assert.deepEqual(kubernetesWorkerReservedVariables, [
    workerTaskVariable,
    sessionTaskVariable,
    workerCredentialFilesVariable,
    workerWorkspaceVariable,
  ]);
  for (const variable of populated(
    kubernetesWorkerReservedVariables,
    "the worker's reserved variables",
  )) {
    assert.throws(
      () =>
        checkedKubernetesWorkerLaunchConfig({
          ...config,
          environment: { [variable]: "replacement" },
        }),
      new RegExp(variable, "u"),
      variable,
    );
  }
});

test("a site that names no sidecar places a pod with none, and its worker's container is the same either way", () => {
  const without = kubernetesWorkerPodRequest(
    { ...config, sidecars: [] },
    placement,
  );
  const within = kubernetesWorkerPodRequest(config, placement);
  assert.ok(without.requested === "Pod" && within.requested === "Pod");
  assert.deepEqual(
    without.pod.spec.initContainers?.map(({ name }) => name),
    ["chuggy-runtime"],
  );
  assert.deepEqual(
    without.pod.spec.volumes.filter(({ name }) => name.startsWith("sidecar-")),
    [],
  );
  assert.deepEqual(
    within.pod.spec.initContainers?.map(({ name }) => name),
    ["chuggy-runtime", "cache"],
  );
  assert.deepEqual(without.pod.spec.containers, within.pod.spec.containers);
});

test("credential directory mounts cannot replace workspace or capability mounts", () => {
  for (const [mountPath, target] of [
    ["/workspace/token", "workspace"],
    ["/run/chuggy/capability/token", "capability"],
  ] as const) {
    assert.throws(
      () =>
        checkedKubernetesWorkerLaunchConfig({
          ...config,
          credentialMounts: {
            workspace: {
              ...workspaceCredentialMount,
              mountPath,
            },
          },
        }),
      new RegExp(`worker mount path .*${target}`, "u"),
    );
  }
});

test("credential files require one canonical path", () => {
  for (const mountPath of [
    "/run/chuggy/credentials/workspace/",
    "/run/chuggy/credentials/./workspace",
  ]) {
    assert.throws(
      () =>
        checkedKubernetesWorkerLaunchConfig({
          ...config,
          credentialMounts: {
            workspace: { ...workspaceCredentialMount, mountPath },
          },
        }),
      /worker credential workspace mount path must be canonical/u,
    );
  }
});

test("two credentials cannot project to the same final file", () => {
  assert.throws(
    () =>
      checkedKubernetesWorkerLaunchConfig({
        ...config,
        credentialMounts: {
          workspace: workspaceCredentialMount,
          release: {
            secretName: "release-credential",
            key: "password",
            mountPath: workspaceCredentialMount.mountPath,
          },
        },
      }),
    /worker mount path .* is repeated/u,
  );
});

/** A configuration whose every authored list is at the maximum the briefing rule admits. */
function maximalConfiguration(): PinnedTaskConfiguration {
  const list = Array.from({ length: briefingLinesMax }, () =>
    "x".repeat(briefingLineCharsMax),
  );
  return {
    ...configuration,
    brief: {
      motivation: list,
      acceptanceCriteria: list,
      constraints: list,
    },
    practices: [...allPracticeIds],
    work: { instructions: list },
    review: { instructions: list },
    authority: { credentials: grant.credentials },
  };
}

/** The heaviest invocation composition still admits, found by adding one report until it refuses. */
function heaviestTaskInvocation(): TaskInvocation | undefined {
  const longest = "x".repeat(briefingLineCharsMax);
  const maximal = maximalConfiguration();
  let heaviest: TaskInvocation | undefined;
  for (let reports = 0; reports <= priorWorkReportsMax; reports += 1) {
    const composed = composeTaskInvocation(blessedPracticeCatalog, {
      purpose: "Review",
      pin: maximal,
      configuration: maximal,
      runtime: {
        workspace: longest,
        changedFiles: Array.from(
          { length: runtimeChangedFilesMax },
          () => longest,
        ),
        handoff: Array.from({ length: runtimeHandoffLinesMax }, () => longest),
      },
      readOnlyRepositories: Array.from(
        { length: readOnlyRepositoriesMax },
        () => asRepositoryId("x".repeat(repositoryIdentityCharsMax)),
      ),
      dependencyDeliveries: [],
      priorWorkReports: {
        reports: Array.from({ length: reports }, () =>
          "x".repeat(resultReportCharsMax),
        ),
      },
      priorEvaluationReports: { reports: [] },
      grant,
    });
    if (composed.composed !== "Composed") break;
    heaviest = composed.invocation;
  }
  return heaviest;
}

test("the heaviest task a composition admits still fits the pod env that carries it", () => {
  const invocation = heaviestTaskInvocation();
  assert.ok(
    invocation !== undefined,
    "no invocation composed, so this proves nothing",
  );
  const requested = kubernetesWorkerPodRequest(config, {
    ...placement,
    taskKind: "Evaluation",
    invocation,
  });
  assert.equal(requested.requested, "Pod");
  if (requested.requested !== "Pod") return;
  const carried = new TextEncoder().encode(
    suppliedValue(requested.pod, workerTaskVariable),
  ).byteLength;
  assert.ok(carried > 0, "the task variable is empty, so this proves nothing");
  assert.ok(
    carried < taskEnvelopeBytesMax,
    `the task variable is ${String(carried)} bytes, which no exec environment string carries`,
  );
});

/** One pod document a kubelet reported, by its fixture's name. */
function capturedPod(name: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(`../fixtures/kubernetesPods/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
}

/** What observing the suite's attempt answers when its pod reads as `answer` does, at the time `now` gives. */
async function observedWith(
  answer: (request: ClusterReached) => Response,
  reached: ClusterReached[] = [],
  now?: () => number,
): Promise<unknown> {
  return kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, answer),
    now,
  ).observe(placement);
}

/** The text an observation carries, or nothing where it carries none. */
function observedText(observed: unknown): string | undefined {
  return typeof observed === "object" &&
    observed !== null &&
    "text" in observed &&
    typeof observed.text === "string"
    ? observed.text
    : undefined;
}

test("observing an attempt reads its own pod, once, under the cluster's credential", async () => {
  const reached: ClusterReached[] = [];
  const observed = await observedWith(
    () => Response.json(capturedPod("lacks-git")),
    reached,
  );
  assert.deepEqual(observed, {
    observed: "ImageFault",
    fault: "ImageLacksGit",
    text: kubernetesImageFaultTexts.ImageLacksGit,
  });
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  assert.deepEqual(
    reached.map(({ method, url, authorization }) => ({
      method,
      url,
      authorization,
    })),
    [
      {
        method: "GET",
        url: `https://cluster.invalid:6443/api/v1/namespaces/chuggy-workers/pods/${name}`,
        authorization: `Bearer ${token}`,
      },
    ],
  );
});

test("a pull the kubelet could not make is told in the backend's words and then the kubelet's", async () => {
  const observed = await observedWith(() =>
    Response.json(capturedPod("pull-missing-digest")),
  );
  const [line, said] = (observedText(observed) ?? "").split("\n");
  assert.equal(line, kubernetesImageFaultTexts.ImageUnpullable);
  assert.match(said ?? "", /^The cluster said: .*not found$/u);
});

test("a pull that can still succeed is read at the time the launcher's clock gives", async () => {
  const pod = capturedPod("pull-unavailable") as {
    readonly metadata: { readonly creationTimestamp: string };
  };
  const created = Date.parse(pod.metadata.creationTimestamp);
  const at = (afterSecs: number) => () => created + afterSecs * 1_000;
  assert.deepEqual(
    await observedWith(
      () => Response.json(pod),
      [],
      at(kubernetesPullFailureDwellSecs - 1),
    ),
    { observed: "Unfaulted" },
  );
  const [line, said] = (
    observedText(
      await observedWith(
        () => Response.json(pod),
        [],
        at(kubernetesPullFailureDwellSecs),
      ),
    ) ?? ""
  ).split("\n");
  assert.equal(line, kubernetesImageFaultTexts.ImageUnpullable);
  assert.match(said ?? "", /^The cluster said: .*503 Service Unavailable$/u);
});

test("a shell the cluster could not start is told in the backend's words and then the kubelet's", async () => {
  const [line, said] = (
    observedText(
      await observedWith(() => Response.json(capturedPod("lacks-shell"))),
    ) ?? ""
  ).split("\n");
  assert.equal(line, kubernetesImageFaultTexts.ImageLacksShell);
  assert.match(
    said ?? "",
    /^The cluster said: .*stat \/bin\/sh: no such file or directory/u,
  );
});

test("a runtime copy that failed is the site's fault and names the pod it failed", async () => {
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  assert.deepEqual(
    await observedWith(() => Response.json(capturedPod("runtime-copy-failed"))),
    {
      observed: "SiteFault",
      why: `pod ${name}: the runtime copy chuggy-runtime ended Error with status 1`,
    },
  );
});

test("a pod the cluster stopped at its deadline is a run timed out, told in the backend's words, even where the copy it cut short would be the site's", async () => {
  for (const name of [
    "deadline-exceeded",
    "deadline-exceeded-copying",
    "deadline-exceeded-pulling",
  ])
    assert.deepEqual(
      await observedWith(() => Response.json(capturedPod(name))),
      { observed: "TimedOut", text: kubernetesDeadlineText },
      name,
    );
});

test("a pod that is not there, not shown or not reachable is unfaulted", async () => {
  for (const answer of [
    answering(404),
    answering(403),
    () => new Response("not a pod", { status: 200 }),
    () => Response.json(capturedPod("runtime-incomplete")),
  ]) {
    assert.deepEqual(await observedWith(answer), { observed: "Unfaulted" });
  }
  const unreachable = kubernetesWorkerLaunch(config, () =>
    Promise.reject(new Error("connection refused")),
  );
  assert.deepEqual(await unreachable.observe(placement), {
    observed: "Unfaulted",
  });
});

/** A cluster holding the suite's attempt's bearer Secret, and a worker plane answering `planeStatus`. */
function errorSite(
  planeStatus: number,
  secret: Readonly<Record<string, string>> = {
    bearer: Buffer.from("secret-one").toString("base64"),
  },
): (request: ClusterReached) => Response {
  return (request) =>
    request.url.startsWith(config.apiBaseUrl)
      ? Response.json({ data: secret })
      : new Response(null, { status: planeStatus });
}

test("an error text is uploaded where its worker would have, under the bearer its pod was given", async () => {
  const reached: ClusterReached[] = [];
  const workers = kubernetesWorkerLaunch(
    config,
    recordingCluster(reached, errorSite(204)),
  );
  const text = kubernetesImageFaultTexts.ImageLacksGit;
  assert.deepEqual(await workers.writeError(placement, text), {
    written: "Written",
  });
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  const [secret, upload] = reached;
  assert.equal(secret?.method, "GET");
  assert.equal(
    secret.url,
    `https://cluster.invalid:6443/api/v1/namespaces/chuggy-workers/secrets/${name}`,
  );
  assert.equal(secret.authorization, `Bearer ${token}`);
  assert.equal(upload?.method, "PUT");
  assert.equal(
    upload.url,
    `http://chuggy-worker-plane:8080/v1/artifacts/${workerErrorPath}`,
  );
  assert.equal(upload.authorization, "Bearer secret-one");
  assert.equal(upload.headers.get("content-type"), workerPlaneBytesMediaType);
  assert.equal(upload.headers.get(workerContractHeader), workerContractRelease);
  assert.deepEqual(
    workerContractFeaturesOf(
      upload.headers.get(workerContractFeaturesHeader) ?? undefined,
    ),
    Object.keys(workerContractFeatures),
  );
  assert.equal(upload.body, text);
  assert.equal(reached.length, 2);
});

test("a text the worker plane refuses or never hears is unwritten, saying which", async () => {
  const refused = kubernetesWorkerLaunch(
    config,
    recordingCluster([], errorSite(503)),
  );
  assert.deepEqual(await refused.writeError(placement, "text"), {
    written: "Unwritten",
    why: "the worker plane answered 503",
  });
  const unheard = kubernetesWorkerLaunch(
    config,
    recordingCluster([], (request) => {
      if (request.url.startsWith(config.apiBaseUrl))
        return errorSite(204)(request);
      throw new Error(`${request.method} refused`);
    }),
  );
  assert.deepEqual(await unheard.writeError(placement, "text"), {
    written: "Unwritten",
    why: "the worker plane could not be reached",
  });
});

test("a bearer that cannot be read back uploads nothing", async () => {
  const name = kubernetesWorkerPodName(config, partition, placement.attempt);
  for (const answer of [answering(404), errorSite(204, {})]) {
    const reached: ClusterReached[] = [];
    const workers = kubernetesWorkerLaunch(
      config,
      recordingCluster(reached, answer),
    );
    assert.deepEqual(await workers.writeError(placement, "text"), {
      written: "Unwritten",
      why: `the bearer Secret ${name} could not be read`,
    });
    assert.deepEqual(
      reached.map(({ method }) => method),
      ["GET"],
    );
  }
});

test("every image fault is told by a text of its own", () => {
  const texts = workerImageFaults.map(
    (fault) => kubernetesImageFaultTexts[fault],
  );
  assert.equal(new Set(texts).size, workerImageFaults.length);
  assert.ok(texts.every((text) => text.length > 0 && !text.includes("\n")));
});
