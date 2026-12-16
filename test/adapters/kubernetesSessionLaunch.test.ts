import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { kubernetesSessionLaunch } from "../../src/adapters/kubernetes/sessionLaunch.ts";
import {
  kubernetesSessionPodName,
  type KubernetesSessionLaunchConfig,
} from "../../src/adapters/kubernetes/sessionPod.ts";
import {
  asSessionAttemptId,
  asSessionBearerId,
  asSessionBearerSecret,
  asSessionId,
} from "../../src/interpreter/agentSession.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import type { SessionPlacement } from "../../src/interpreter/sessionScheduler.ts";

const root = mkdtempSync(join(tmpdir(), "chuggy-session-"));
after(() => {
  rmSync(root, { recursive: true, force: true });
});

const tokenFile = join(root, "token");
writeFileSync(tokenFile, "cluster-token-value\n");

const partition = {
  tenant: asTenantId("tenant"),
  project: asProjectId("project"),
};

const config: KubernetesSessionLaunchConfig = {
  apiBaseUrl: "https://cluster.invalid:6443",
  namespace: "chuggy-work",
  tokenFile,
  serviceAccountName: "chuggy-session",
  podNamePrefix: "chuggy-session",
  workerPlaneUrl: "http://chuggy-worker-plane.invalid:3001",
  capabilityFile: "/var/run/chuggy/session-capability/bearer",
  credentialMounts: {
    "claude-code": {
      secretName: "claude-code-credential",
      key: "token",
      mountPath: "/var/run/chuggy/claude-code/token",
    },
  },
  environment: {},
  resources: {
    cpuRequest: "500m",
    cpuLimit: "1",
    memoryRequest: "1Gi",
    memoryLimit: "2Gi",
    ephemeralStorageLimit: "10Gi",
  },
  podLabels: {},
  podAnnotations: {},
  nodeSelector: {},
  podSecurityContext: {},
  containerSecurityContext: {},
  activeDeadlineSecs: 3_600,
  requestTimeoutSecsMax: 5,
  bounds: {
    mailboxPollMs: 1_000,
    idleMs: 300_000,
    resultDrainMs: 2_000,
    loadTimeoutMs: 120_000,
    turnsMax: 200,
    budgetUsd: 5,
  },
  model: "claude-opus-4-5",
  apiUrl: "https://api.invalid",
};

const placement: SessionPlacement = {
  partition,
  session: asSessionId("session-one"),
  attempt: asSessionAttemptId("session-attempt-one"),
  generation: 2,
  kind: "Thread",
  capabilities: ["RepositoryRead"],
  credentialSlot: "claude-code",
  profile: { profile: "standard", runtimeVersion: "1" },
  image: "registry.invalid/worker:1",
  authority: {
    tools: [],
    credentials: ["claude-code"],
    network: true,
    filesystem: "WriteWorkspace",
    mayCompleteTask: false,
  },
  bearer: {
    id: asSessionBearerId("bearer-one"),
    secret: asSessionBearerSecret(`chgs_${"a".repeat(64)}`),
  },
};

const podName = kubernetesSessionPodName(config, partition, placement.attempt);

type ClusterAct = string;

function objectOf(url: string): "pod" | "secret" {
  return new URL(url).pathname.includes("/secrets") ? "secret" : "pod";
}

function cluster(
  acts: ClusterAct[],
  answers: { readonly pod: number; readonly secret?: number },
): typeof fetch {
  let submitted: unknown = {};
  return (input, init) => {
    const url = input instanceof URL ? input.href : (input as string);
    const method = init?.method ?? "GET";
    acts.push(`${method} ${new URL(url).pathname}`);
    const kind = objectOf(url);
    if (kind === "pod" && method === "POST" && typeof init?.body === "string")
      submitted = (JSON.parse(init.body) as { readonly metadata: unknown })
        .metadata;
    const status = kind === "secret" ? (answers.secret ?? 201) : answers.pod;
    const held = status === 409 && method === "GET" ? 200 : status;
    if (kind === "pod" && (held === 200 || held === 201))
      return Promise.resolve(
        Response.json(
          { metadata: { ...(submitted as object), uid: "session-pod-uid" } },
          { status: held },
        ),
      );
    return Promise.resolve(new Response(null, { status }));
  };
}

test("a placed session is one pod and one pod-owned Secret", async () => {
  const acts: ClusterAct[] = [];
  const placed = await kubernetesSessionLaunch(
    config,
    cluster(acts, { pod: 201 }),
  ).place(placement);
  assert.deepEqual(placed, { placed: "Placed", placement: podName });
  assert.deepEqual(acts, [
    "POST /api/v1/namespaces/chuggy-work/pods",
    "POST /api/v1/namespaces/chuggy-work/secrets",
  ]);
});

test("a pod the cluster already holds is this attempt's placement, not a second one", async () => {
  const acts: ClusterAct[] = [];
  const placed = await kubernetesSessionLaunch(
    config,
    cluster(acts, { pod: 409 }),
  ).place(placement);
  assert.deepEqual(placed, { placed: "Placed", placement: podName });
  assert.deepEqual(acts, [
    "POST /api/v1/namespaces/chuggy-work/pods",
    `GET /api/v1/namespaces/chuggy-work/pods/${podName}`,
    "POST /api/v1/namespaces/chuggy-work/secrets",
  ]);
});

test("a refused document is the site declining, and every other answer holds", async () => {
  for (const status of [400, 413, 415, 422]) {
    assert.deepEqual(
      await kubernetesSessionLaunch(config, cluster([], { pod: status })).place(
        placement,
      ),
      { placed: "Denied", reason: "ExecutionPolicyDenied" },
    );
  }
  for (const status of [403, 429, 500, 503]) {
    assert.deepEqual(
      await kubernetesSessionLaunch(config, cluster([], { pod: status })).place(
        placement,
      ),
      { placed: "Unavailable" },
    );
  }
});

test("a cluster that does not answer holds rather than denies", async () => {
  const placed = await kubernetesSessionLaunch(config, () =>
    Promise.reject(new Error("no route to host")),
  ).place(placement);
  assert.deepEqual(placed, { placed: "Unavailable" });
});

test("a pod whose bearer Secret could not be made is deleted rather than left running", async () => {
  const acts: ClusterAct[] = [];
  const placed = await kubernetesSessionLaunch(
    config,
    cluster(acts, { pod: 201, secret: 500 }),
  ).place(placement);
  assert.deepEqual(placed, { placed: "Unavailable" });
  assert.deepEqual(acts, [
    "POST /api/v1/namespaces/chuggy-work/pods",
    "POST /api/v1/namespaces/chuggy-work/secrets",
    `DELETE /api/v1/namespaces/chuggy-work/pods/${podName}`,
  ]);
});

test("a placement the document refuses reaches no cluster at all", async () => {
  const acts: ClusterAct[] = [];
  const placed = await kubernetesSessionLaunch(
    config,
    cluster(acts, { pod: 201 }),
  ).place({ ...placement, credentialSlot: "unmounted" });
  assert.deepEqual(placed, {
    placed: "Denied",
    reason: "RequiredCapabilityUnavailable",
  });
  assert.deepEqual(acts, []);
});

test("cancelling deletes the pod this attempt derives, and a pod already gone is accepted", async () => {
  for (const [status, cancelled] of [
    [200, "Accepted"],
    [202, "Accepted"],
    [404, "Accepted"],
    [500, "Unavailable"],
  ] as const) {
    const acts: ClusterAct[] = [];
    assert.deepEqual(
      await kubernetesSessionLaunch(
        config,
        cluster(acts, { pod: status }),
      ).cancel(placement),
      { cancelled },
    );
    assert.deepEqual(acts, [
      `DELETE /api/v1/namespaces/chuggy-work/pods/${podName}`,
    ]);
  }
});

test("every act reads the cluster token afresh, so a rotated token is the next act's", async () => {
  const rotating = join(root, "rotating-token");
  writeFileSync(rotating, "cluster-token-first\n");
  const presented: (string | null)[] = [];
  const launch = kubernetesSessionLaunch(
    { ...config, tokenFile: rotating },
    (_input, init) => {
      presented.push(new Headers(init?.headers).get("authorization"));
      return Promise.resolve(new Response(null, { status: 404 }));
    },
  );
  await launch.cancel(placement);
  writeFileSync(rotating, "cluster-token-second\n");
  await launch.cancel(placement);
  assert.deepEqual(presented, [
    "Bearer cluster-token-first",
    "Bearer cluster-token-second",
  ]);
});

function podPhase(
  acts: ClusterAct[],
  body: unknown,
  status = 200,
): typeof fetch {
  return (input, init) => {
    const url = input instanceof URL ? input.href : (input as string);
    acts.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
    return Promise.resolve(
      body === undefined
        ? new Response(null, { status })
        : Response.json(body, { status }),
    );
  };
}

test("a terminated pod is observed as ended on the phase its own status carries", async () => {
  for (const phase of ["Succeeded", "Failed"] as const) {
    const acts: ClusterAct[] = [];
    assert.deepEqual(
      await kubernetesSessionLaunch(
        config,
        podPhase(acts, { status: { phase } }),
      ).observe(placement),
      { observed: "Ended", phase },
    );
    assert.deepEqual(acts, [
      `GET /api/v1/namespaces/chuggy-work/pods/${podName}`,
    ]);
  }
});

test("a pod that has not ended, is gone, or cannot be read is unended", async () => {
  for (const [body, status] of [
    [{ status: { phase: "Pending" } }, 200],
    [{ status: { phase: "Running" } }, 200],
    [{ status: { phase: "Unknown" } }, 200],
    [{ metadata: { name: podName } }, 200],
    [{ status: { phase: "Failed" } }, 404],
    [{ status: { phase: "Failed" } }, 500],
    [undefined, 200],
  ] as const) {
    assert.deepEqual(
      await kubernetesSessionLaunch(config, podPhase([], body, status)).observe(
        placement,
      ),
      { observed: "Unended" },
      `${JSON.stringify(body)} ${String(status)}`,
    );
  }
});

test("a cluster that does not answer ends no attempt", async () => {
  assert.deepEqual(
    await kubernetesSessionLaunch(config, () =>
      Promise.reject(new Error("no route to host")),
    ).observe(placement),
    { observed: "Unended" },
  );
});
