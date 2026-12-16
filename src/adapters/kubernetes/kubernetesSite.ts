import { createHash } from "node:crypto";
import { basename, dirname, isAbsolute, resolve } from "node:path";

import { textCodePointsCount } from "../../contract/http.ts";
import type { ClaudeCredentialMountKind } from "../../contract/rosters.ts";
import {
  mintedCredentialDirectory,
  workerWorkspaceDirectory,
} from "../../contract/workerEnvironment.ts";
import type { SessionBounds } from "../../contract/workerTask.ts";
import type { BlockedReason } from "../../interpreter/executionScheduler.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type { PolicyAuthorityGrant } from "../../interpreter/taskAuthority.ts";
import type { TaskResources } from "../../interpreter/taskResources.ts";

export interface KubernetesResourceBudget {
  readonly cpuRequest: string;
  readonly cpuLimit: string;
  readonly memoryRequest: string;
  readonly memoryLimit: string;
  readonly ephemeralStorageLimit: string;
}

export interface KubernetesWorkerCredentialMount {
  readonly secretName: string;
  readonly key: string;
  readonly mountPath: string;
  readonly claudeCredential?: ClaudeCredentialMountKind;
  readonly sessionBounds?: Pick<SessionBounds, "budgetUsd" | "turnsMax">;
}

export interface KubernetesPodSite {
  readonly apiBaseUrl: string;
  readonly namespace: string;
  readonly tokenFile: string;
  readonly serviceAccountName: string;
  readonly nodeSelector: Readonly<Record<string, string>>;
  readonly podSecurityContext: Readonly<Record<string, unknown>>;
  readonly containerSecurityContext: Readonly<Record<string, unknown>>;
  readonly requestTimeoutSecsMax: number;
  readonly workerPlaneUrl: string;
  readonly capabilityFile: string;
  readonly credentialMounts: Readonly<
    Record<string, KubernetesWorkerCredentialMount>
  >;
}

export type KubernetesContainerVariable =
  | { readonly name: string; readonly value: string }
  | {
      readonly name: string;
      readonly valueFrom: {
        readonly secretKeyRef: { readonly name: string; readonly key: string };
      };
    };

export type KubernetesStartupProbe = (
  | { readonly exec: { readonly command: readonly string[] } }
  | { readonly tcpSocket: { readonly port: number } }
) & {
  readonly periodSeconds: number;
  readonly failureThreshold: number;
};

export interface KubernetesContainer {
  readonly name: string;
  readonly image: string;
  readonly command?: readonly string[];
  readonly args?: readonly string[];
  readonly workingDir?: string;
  readonly restartPolicy?: "Always";
  readonly startupProbe?: KubernetesStartupProbe;
  readonly env: readonly KubernetesContainerVariable[];
  readonly resources: {
    readonly requests: Readonly<Record<string, string>>;
    readonly limits: Readonly<Record<string, string>>;
  };
  readonly securityContext: Readonly<Record<string, unknown>>;
  readonly volumeMounts: readonly {
    readonly name: string;
    readonly mountPath: string;
    readonly subPath?: string;
    readonly readOnly: boolean;
  }[];
}

export interface KubernetesSecret {
  readonly apiVersion: "v1";
  readonly kind: "Secret";
  readonly immutable: true;
  readonly metadata: {
    readonly name: string;
    readonly namespace: string;
    readonly ownerReferences: readonly {
      readonly apiVersion: "v1";
      readonly kind: "Pod";
      readonly name: string;
      readonly uid: string;
      readonly controller: true;
      readonly blockOwnerDeletion: true;
    }[];
  };
  readonly stringData: Readonly<Record<string, string>>;
}

interface KubernetesToleration {
  readonly key: string;
  readonly operator: "Equal" | "Exists";
  readonly value?: string | undefined;
  readonly effect: "NoSchedule" | "PreferNoSchedule" | "NoExecute";
}

export interface KubernetesPod {
  readonly apiVersion: "v1";
  readonly kind: "Pod";
  readonly metadata: {
    readonly name: string;
    readonly namespace: string;
    readonly labels: Readonly<Record<string, string>>;
    readonly annotations: Readonly<Record<string, string>>;
  };
  readonly spec: {
    readonly restartPolicy: "Never";
    readonly serviceAccountName: string;
    readonly automountServiceAccountToken: false;
    readonly activeDeadlineSeconds: number;
    readonly nodeSelector: Readonly<Record<string, string>>;
    readonly tolerations?: readonly KubernetesToleration[];
    readonly securityContext: Readonly<Record<string, unknown>>;
    readonly initContainers?: readonly KubernetesContainer[];
    readonly containers: readonly KubernetesContainer[];
    readonly volumes: readonly {
      readonly name: string;
      readonly secret?: {
        readonly secretName: string;
        readonly defaultMode: number;
        readonly items: readonly {
          readonly key: string;
          readonly path: string;
        }[];
      };
      readonly emptyDir?: {
        readonly medium?: "Memory";
        readonly sizeLimit?: string;
      };
      readonly projected?: {
        readonly defaultMode: number;
        readonly sources: readonly {
          readonly secret: {
            readonly name: string;
            readonly items: readonly {
              readonly key: string;
              readonly path: string;
            }[];
          };
        }[];
      };
    }[];
  };
}

export type KubernetesPodRequested =
  | { readonly requested: "Pod"; readonly pod: KubernetesPod }
  | { readonly requested: "Denied"; readonly reason: BlockedReason };

export const kubernetesAnnotationPrefix = "chuggy.internal/";

export const kubernetesNamePattern = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/u;

export const kubernetesNameCharsMax = 253;

export const kubernetesDigestChars = createHash("sha256").digest("hex").length;

export const kubernetesDnsLabelCharsMax = 63;

export function kubernetesName(value: string, what: string): string {
  if (!kubernetesNamePattern.test(value))
    throw new RangeError(`${what} is not a Kubernetes object name`);
  return value;
}

export function kubernetesDnsLabel(value: string, what: string): string {
  if (
    !kubernetesNamePattern.test(value) ||
    textCodePointsCount(value) > kubernetesDnsLabelCharsMax
  )
    throw new RangeError(
      `${what} is not a Kubernetes name of at most ${String(kubernetesDnsLabelCharsMax)} characters`,
    );
  return value;
}

export function kubernetesPositive(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError(`${what} must be a positive integer`);
  return value;
}

export function kubernetesPositiveNumber(value: number, what: string): number {
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${what} must be a positive number`);
  return value;
}

function kubernetesIdentityDigest(parts: readonly string[]): string {
  return createHash("sha256")
    .update(parts.map((part) => `${String(part.length)}:${part}`).join("/"))
    .digest("hex");
}

export function kubernetesAttemptDigest(
  partition: Partition,
  attempt: string,
): string {
  return kubernetesIdentityDigest([
    partition.tenant,
    partition.project,
    attempt,
  ]);
}

export function kubernetesPodNamePrefix(prefix: string, what: string): string {
  kubernetesName(prefix, what);
  if (
    prefix.length + "-".length + kubernetesDigestChars >
    kubernetesNameCharsMax
  )
    throw new RangeError(`${what} leaves no room for its attempt digest`);
  return prefix;
}

export function kubernetesReservedVariables(
  environment: Readonly<Record<string, string>>,
  reserved: readonly string[],
  what: string,
): void {
  for (const name of reserved)
    if (Object.hasOwn(environment, name))
      throw new RangeError(`${what} may not replace ${name}`);
}

export function checkedKubernetesPodSite<Site extends KubernetesPodSite>(
  site: Site,
  what: string,
): Site {
  const api = new URL(site.apiBaseUrl);
  if (api.username !== "" || api.password !== "")
    throw new RangeError("cluster API URL must carry no credentials");
  kubernetesName(site.namespace, `${what} namespace`);
  kubernetesName(site.serviceAccountName, `${what} service account`);
  if (site.tokenFile.length === 0)
    throw new RangeError("cluster token file is empty");
  const workerPlane = new URL(site.workerPlaneUrl);
  if (workerPlane.username !== "" || workerPlane.password !== "")
    throw new RangeError("worker plane URL must carry no credentials");
  if (!site.capabilityFile.startsWith("/"))
    throw new RangeError(`${what} capability file must be absolute`);
  const mountPaths = new Set([site.capabilityFile, workerWorkspaceDirectory]);
  const credentialPaths = new Set<string>();
  for (const [credential, mount] of Object.entries(site.credentialMounts)) {
    if (credential.length === 0)
      throw new RangeError(`${what} credential name is empty`);
    kubernetesName(mount.secretName, `${what} credential ${credential} Secret`);
    if (mount.key.length === 0)
      throw new RangeError(`${what} credential ${credential} key is empty`);
    if (!isAbsolute(mount.mountPath))
      throw new RangeError(
        `${what} credential ${credential} mount path must be absolute`,
      );
    if (resolve(mount.mountPath) !== mount.mountPath)
      throw new RangeError(
        `${what} credential ${credential} mount path must be canonical`,
      );
    const directory = dirname(mount.mountPath);
    if (directory === "/")
      throw new RangeError(
        `${what} credential ${credential} mount path must have a dedicated directory`,
      );
    if (mountPaths.has(directory))
      throw new RangeError(`${what} mount path ${directory} is repeated`);
    if (credentialPaths.has(mount.mountPath))
      throw new RangeError(`${what} mount path ${mount.mountPath} is repeated`);
    credentialPaths.add(mount.mountPath);
  }
  kubernetesPositive(site.requestTimeoutSecsMax, "cluster request timeout");
  return site;
}

export function kubernetesBudgetSized(
  budget: KubernetesResourceBudget,
  size: TaskResources,
): KubernetesResourceBudget {
  const cpu =
    size.cpuMillis === undefined ? undefined : `${String(size.cpuMillis)}m`;
  const memory =
    size.memoryMib === undefined ? undefined : `${String(size.memoryMib)}Mi`;
  return {
    ...budget,
    ...(cpu === undefined ? {} : { cpuRequest: cpu, cpuLimit: cpu }),
    ...(memory === undefined
      ? {}
      : { memoryRequest: memory, memoryLimit: memory }),
  };
}

export function kubernetesContainerResources(
  resources: KubernetesResourceBudget,
): KubernetesContainer["resources"] {
  return {
    requests: {
      cpu: resources.cpuRequest,
      memory: resources.memoryRequest,
      "ephemeral-storage": resources.ephemeralStorageLimit,
    },
    limits: {
      cpu: resources.cpuLimit,
      memory: resources.memoryLimit,
      "ephemeral-storage": resources.ephemeralStorageLimit,
    },
  };
}

const kubernetesMintedCredentialVolume = "minted-credential";

export function kubernetesMintedCredentialVolumes(): {
  readonly volume: KubernetesPod["spec"]["volumes"][number];
  readonly mount: KubernetesContainer["volumeMounts"][number];
} {
  return {
    volume: {
      name: kubernetesMintedCredentialVolume,
      emptyDir: { medium: "Memory", sizeLimit: "1Mi" },
    },
    mount: {
      name: kubernetesMintedCredentialVolume,
      mountPath: mintedCredentialDirectory,
      readOnly: false,
    },
  };
}

export interface KubernetesCredentialSelection {
  readonly volumes: KubernetesPod["spec"]["volumes"];
  readonly mounts: KubernetesContainer["volumeMounts"];
  readonly files: Readonly<Record<string, string>>;
}

export function kubernetesCredentials(
  site: KubernetesPodSite,
  authority: PolicyAuthorityGrant,
  namePrefix: string,
): KubernetesCredentialSelection | undefined {
  const directories = new Map<
    string,
    {
      readonly name: string;
      readonly sources: {
        readonly secret: {
          readonly name: string;
          readonly items: readonly {
            readonly key: string;
            readonly path: string;
          }[];
        };
      }[];
    }
  >();
  const files: Record<string, string> = {};
  for (const credential of authority.credentials) {
    const supplied = site.credentialMounts[credential];
    if (supplied === undefined) return undefined;
    const directory = dirname(supplied.mountPath);
    const selected = directories.get(directory) ?? {
      name: `${namePrefix}-credential-${String(directories.size)}`,
      sources: [],
    };
    selected.sources.push({
      secret: {
        name: supplied.secretName,
        items: [{ key: supplied.key, path: basename(supplied.mountPath) }],
      },
    });
    directories.set(directory, selected);
    files[credential] = supplied.mountPath;
  }
  return {
    volumes: [...directories.values()].map(({ name, sources }) => ({
      name,
      projected: { defaultMode: 0o400, sources },
    })),
    mounts: [...directories.entries()].map(([mountPath, { name }]) => ({
      name,
      mountPath,
      readOnly: true,
    })),
    files,
  };
}
