import { readFile } from "node:fs/promises";

import type { AttemptPlacementOutcome } from "../../interpreter/executionScheduler.ts";
import {
  asPlacementId,
  type PlacementId,
} from "../../interpreter/schedulerIdentity.ts";
import type {
  KubernetesPod,
  KubernetesPodSite,
  KubernetesSecret,
} from "./kubernetesSite.ts";

const millisecondsPerSecond = 1_000;

export type KubernetesReached =
  | {
      readonly reached: "Status";
      readonly status: number;
      readonly body: string;
    }
  | { readonly reached: "Unreachable" };

export interface KubernetesReach {
  readonly method: "GET" | "POST" | "DELETE";
  readonly path: string;
  readonly body?: string;
  readonly signal?: AbortSignal;
}

export function kubernetesPodsPath(site: KubernetesPodSite): string {
  return `/api/v1/namespaces/${site.namespace}/pods`;
}

export function kubernetesSecretsPath(site: KubernetesPodSite): string {
  return `/api/v1/namespaces/${site.namespace}/secrets`;
}

export function kubernetesDeadline(site: KubernetesPodSite): AbortSignal {
  return AbortSignal.timeout(
    site.requestTimeoutSecsMax * millisecondsPerSecond,
  );
}

export async function kubernetesReach(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  reach: KubernetesReach,
): Promise<KubernetesReached> {
  const deadline = kubernetesDeadline(site);
  const signal =
    reach.signal === undefined
      ? deadline
      : AbortSignal.any([reach.signal, deadline]);
  try {
    const token = (await readFile(site.tokenFile, "utf8")).trim();
    const response = await fetcher(new URL(reach.path, site.apiBaseUrl), {
      method: reach.method,
      signal,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(reach.body === undefined
          ? {}
          : { "content-type": "application/json" }),
      },
      ...(reach.body === undefined ? {} : { body: reach.body }),
    });
    return {
      reached: "Status",
      status: response.status,
      body: await response.text(),
    };
  } catch {
    return { reached: "Unreachable" };
  }
}

export function kubernetesSecretMatches(
  reached: KubernetesReached,
  expected: KubernetesSecret,
): boolean {
  if (reached.reached !== "Status" || reached.status !== 200) return false;
  try {
    const document = JSON.parse(reached.body) as {
      readonly apiVersion?: unknown;
      readonly kind?: unknown;
      readonly immutable?: unknown;
      readonly metadata?: {
        readonly name?: unknown;
        readonly namespace?: unknown;
        readonly ownerReferences?: unknown;
      };
      readonly data?: Readonly<Record<string, unknown>>;
    };
    return (
      document.apiVersion === expected.apiVersion &&
      document.kind === expected.kind &&
      document.immutable === true &&
      document.metadata?.name === expected.metadata.name &&
      document.metadata.namespace === expected.metadata.namespace &&
      JSON.stringify(document.metadata.ownerReferences) ===
        JSON.stringify(expected.metadata.ownerReferences) &&
      document.data !== undefined &&
      Object.keys(document.data).length ===
        Object.keys(expected.stringData).length &&
      Object.entries(expected.stringData).every(
        ([key, value]) =>
          document.data?.[key] === Buffer.from(value).toString("base64"),
      )
    );
  } catch {
    return false;
  }
}

export async function kubernetesEnsureSecret(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  secret: KubernetesSecret,
): Promise<KubernetesReached> {
  const created = await kubernetesReach(site, fetcher, {
    method: "POST",
    path: kubernetesSecretsPath(site),
    body: JSON.stringify(secret),
  });
  if (created.reached !== "Status" || created.status !== 409) return created;
  const existing = await kubernetesReach(site, fetcher, {
    method: "GET",
    path: `${kubernetesSecretsPath(site)}/${encodeURIComponent(secret.metadata.name)}`,
  });
  return kubernetesSecretMatches(existing, secret)
    ? { reached: "Status", status: 200, body: "" }
    : { reached: "Unreachable" };
}

export function kubernetesPodUid(
  reached: KubernetesReached,
  expected: {
    readonly metadata: {
      readonly name: string;
      readonly namespace: string;
      readonly annotations: Readonly<Record<string, string>>;
    };
  },
): string | undefined {
  if (
    reached.reached !== "Status" ||
    (reached.status !== 200 && reached.status !== 201)
  )
    return undefined;
  try {
    const document = JSON.parse(reached.body) as {
      readonly metadata?: {
        readonly uid?: unknown;
        readonly name?: unknown;
        readonly namespace?: unknown;
        readonly annotations?: Readonly<Record<string, unknown>>;
      };
    };
    const metadata = document.metadata;
    if (
      typeof metadata?.uid !== "string" ||
      metadata.uid.length === 0 ||
      metadata.name !== expected.metadata.name ||
      metadata.namespace !== expected.metadata.namespace ||
      Object.entries(expected.metadata.annotations).some(
        ([name, value]) => metadata.annotations?.[name] !== value,
      )
    )
      return undefined;
    return metadata.uid;
  } catch {
    return undefined;
  }
}

export async function kubernetesCreatePod(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  pod: KubernetesPod,
): Promise<KubernetesReached> {
  const created = await kubernetesReach(site, fetcher, {
    method: "POST",
    path: kubernetesPodsPath(site),
    body: JSON.stringify(pod),
  });
  if (created.reached !== "Status" || created.status !== 409) return created;
  return kubernetesReach(site, fetcher, {
    method: "GET",
    path: `${kubernetesPodsPath(site)}/${encodeURIComponent(pod.metadata.name)}`,
  });
}

export type KubernetesPodEnd = "Succeeded" | "Failed" | "Unended";

export async function kubernetesReadPod(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  name: string,
): Promise<KubernetesReached> {
  return kubernetesReach(site, fetcher, {
    method: "GET",
    path: `${kubernetesPodsPath(site)}/${encodeURIComponent(name)}`,
  });
}

function kubernetesPhaseEnd(phase: unknown): KubernetesPodEnd {
  return phase === "Succeeded" || phase === "Failed" ? phase : "Unended";
}

export function kubernetesObjectRead(reached: KubernetesReached): unknown {
  if (reached.reached !== "Status" || reached.status !== 200) return undefined;
  try {
    return JSON.parse(reached.body) as unknown;
  } catch {
    return undefined;
  }
}

export function kubernetesPodEnd(reached: KubernetesReached): KubernetesPodEnd {
  const document = kubernetesObjectRead(reached) as
    { readonly status?: { readonly phase?: unknown } } | null | undefined;
  return kubernetesPhaseEnd(document?.status?.phase);
}

export type KubernetesSecretRead =
  | { readonly read: "Value"; readonly value: string }
  | { readonly read: "Absent" }
  | { readonly read: "Unavailable" };

export async function kubernetesSecretRead(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  name: string,
  key: string,
): Promise<KubernetesSecretRead> {
  const reached = await kubernetesReach(site, fetcher, {
    method: "GET",
    path: `${kubernetesSecretsPath(site)}/${encodeURIComponent(name)}`,
  });
  if (reached.reached === "Status" && reached.status === 404)
    return { read: "Absent" };
  const document = kubernetesObjectRead(reached) as
    { readonly data?: Readonly<Record<string, unknown>> } | null | undefined;
  if (typeof document !== "object" || document === null)
    return { read: "Unavailable" };
  const value = document.data?.[key];
  return typeof value === "string"
    ? { read: "Value", value: Buffer.from(value, "base64").toString("utf8") }
    : { read: "Absent" };
}

async function kubernetesDeletePod(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  name: string,
): Promise<KubernetesReached> {
  return kubernetesReach(site, fetcher, {
    method: "DELETE",
    path: `${kubernetesPodsPath(site)}/${encodeURIComponent(name)}`,
  });
}

export const kubernetesManifestRefusals: ReadonlySet<number> = new Set([
  400, 413, 415, 422,
]);

export function kubernetesPlaced(
  reached: KubernetesReached,
  placement: PlacementId,
): AttemptPlacementOutcome {
  const unavailable: AttemptPlacementOutcome = { placed: "Unavailable" };
  if (reached.reached === "Unreachable") return unavailable;
  if (
    reached.status === 200 ||
    reached.status === 201 ||
    reached.status === 409
  )
    return { placed: "Placed", placement };
  return kubernetesManifestRefusals.has(reached.status)
    ? { placed: "Denied", reason: "ExecutionPolicyDenied" }
    : unavailable;
}

export async function kubernetesPlacePod(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  pod: KubernetesPod,
  secretFor: (podUid: string) => KubernetesSecret,
): Promise<AttemptPlacementOutcome> {
  const placement = asPlacementId(pod.metadata.name);
  const reached = await kubernetesCreatePod(site, fetcher, pod);
  const outcome = kubernetesPlaced(reached, placement);
  if (outcome.placed !== "Placed") return outcome;
  const podUid = kubernetesPodUid(reached, pod);
  let failed: AttemptPlacementOutcome = { placed: "Unavailable" };
  if (podUid !== undefined) {
    const secret = await kubernetesEnsureSecret(
      site,
      fetcher,
      secretFor(podUid),
    );
    const secretOutcome = kubernetesPlaced(secret, placement);
    if (secretOutcome.placed === "Placed") return secretOutcome;
    failed = secretOutcome;
  }
  await kubernetesDeletePod(site, fetcher, pod.metadata.name);
  return failed;
}

export async function kubernetesCancelPod(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  name: string,
): Promise<
  { readonly cancelled: "Accepted" } | { readonly cancelled: "Unavailable" }
> {
  const deleted = await kubernetesDeletePod(site, fetcher, name);
  return deleted.reached === "Status" &&
    (deleted.status === 404 || (deleted.status >= 200 && deleted.status < 300))
    ? { cancelled: "Accepted" }
    : { cancelled: "Unavailable" };
}
