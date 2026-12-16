import {
  sessionTaskVariable,
  workerCredentialFilesVariable,
  workerTaskVariable,
  workerWorkspaceDirectory,
  workerWorkspaceVariable,
} from "../../contract/workerEnvironment.ts";
import type { WorkTaskDocument } from "../../contract/workerTask.ts";
import type {
  AttemptPlacement,
  BlockedReason,
} from "../../interpreter/executionScheduler.ts";
import type { AttemptId } from "../../interpreter/schedulerIdentity.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import { taskAuthorityGrant } from "../../interpreter/taskAuthority.ts";
import { workTask, workTaskInvocation } from "../../interpreter/workerTask.ts";
import {
  checkedKubernetesPodSite,
  kubernetesAnnotationPrefix,
  kubernetesAttemptDigest,
  kubernetesBudgetSized,
  kubernetesContainerResources,
  kubernetesCredentials,
  kubernetesMintedCredentialVolumes,
  kubernetesPodNamePrefix,
  kubernetesPositive,
  kubernetesReservedVariables,
  type KubernetesContainer,
  type KubernetesCredentialSelection,
  type KubernetesPod,
  type KubernetesPodRequested,
  type KubernetesPodSite,
  type KubernetesResourceBudget,
  type KubernetesSecret,
} from "./kubernetesSite.ts";
import {
  checkedKubernetesSidecars,
  kubernetesSidecarContainers,
  kubernetesSidecarVolumes,
  type KubernetesSidecar,
} from "./sidecars.ts";
import {
  checkedKubernetesRuntimeSite,
  kubernetesJobRuntime,
} from "./workerRuntime.ts";

export interface KubernetesWorkerLaunchConfig extends KubernetesPodSite {
  readonly podNamePrefix: string;
  readonly runtimeImage: string;
  readonly resources: KubernetesResourceBudget;
  readonly podLabels: Readonly<Record<string, string>>;
  readonly podAnnotations: Readonly<Record<string, string>>;
  readonly activeDeadlineSecs: number;
  readonly environment: Readonly<Record<string, string>>;
  readonly sidecars: readonly KubernetesSidecar[];
}

export const kubernetesWorkerContainerName = "worker";

export const kubernetesWorkerReservedVariables = [
  workerTaskVariable,
  sessionTaskVariable,
  workerCredentialFilesVariable,
  workerWorkspaceVariable,
] as const;

export function checkedKubernetesWorkerLaunchConfig(
  config: KubernetesWorkerLaunchConfig,
): KubernetesWorkerLaunchConfig {
  checkedKubernetesPodSite(config, "worker");
  checkedKubernetesRuntimeSite(config, "worker");
  kubernetesPodNamePrefix(config.podNamePrefix, "worker pod name prefix");
  if (config.runtimeImage.length === 0)
    throw new RangeError("worker runtime image is empty");
  kubernetesReservedVariables(
    config.environment,
    kubernetesWorkerReservedVariables,
    "worker environment",
  );
  checkedKubernetesSidecars(
    config.sidecars,
    kubernetesWorkerContainerName,
    "worker",
  );
  kubernetesPositive(config.activeDeadlineSecs, "worker active deadline");
  return config;
}

export function kubernetesWorkerPodName(
  config: KubernetesWorkerLaunchConfig,
  partition: Partition,
  attempt: AttemptId,
): string {
  return `${config.podNamePrefix}-${kubernetesAttemptDigest(partition, attempt)}`;
}

export const kubernetesWorkerSecretName = kubernetesWorkerPodName;

export const kubernetesWorkerBearerKey = "bearer";

export function kubernetesWorkerSecret(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
  podUid: string,
): KubernetesSecret {
  return {
    apiVersion: "v1",
    kind: "Secret",
    immutable: true,
    metadata: {
      name: kubernetesWorkerSecretName(
        config,
        placement.partition,
        placement.attempt,
      ),
      namespace: config.namespace,
      ownerReferences: [
        {
          apiVersion: "v1",
          kind: "Pod",
          name: kubernetesWorkerPodName(
            config,
            placement.partition,
            placement.attempt,
          ),
          uid: podUid,
          controller: true,
          blockOwnerDeletion: true,
        },
      ],
    },
    stringData: { [kubernetesWorkerBearerKey]: placement.capability.secret },
  };
}

function kubernetesWorkerImage(
  placement: AttemptPlacement,
): { readonly image: string } | { readonly reason: BlockedReason } {
  if (placement.requirement.mode === "Container")
    return { image: placement.requirement.image };
  if (placement.image !== undefined) return { image: placement.image };
  return { reason: "RequiredCapabilityUnavailable" };
}

function kubernetesWorkerAnnotations(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
): Readonly<Record<string, string>> {
  const identity: Readonly<Record<string, string>> = {
    tenant: placement.partition.tenant,
    project: placement.partition.project,
    execution: placement.execution,
    attempt: placement.attempt,
    generation: String(placement.generation),
    ticket: String(placement.ticket),
    task: String(placement.task),
    "task-kind": placement.taskKind,
    "source-request": placement.sourceRequest,
    "input-bundle": placement.inputBundle,
    "input-bundle-digest": placement.inputBundleDigest,
    "configuration-revision": placement.configurationRevision,
    "configuration-digest": placement.configurationDigest,
    profile: placement.profile.profile,
    "runtime-version": placement.profile.runtimeVersion,
    requirement: placement.requirementIdentity,
    "requirement-digest": placement.requirementDigest,
    ...(placement.stage === undefined
      ? {}
      : { stage: String(placement.stage) }),
  };
  return {
    ...config.podAnnotations,
    ...Object.fromEntries(
      Object.entries(identity).map(([name, value]) => [
        `${kubernetesAnnotationPrefix}${name}`,
        value,
      ]),
    ),
  };
}

export function kubernetesWorkerTask(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
): WorkTaskDocument {
  return {
    ...workTask(placement, workTaskInvocation(placement)),
    workerPlane: {
      url: config.workerPlaneUrl,
      capabilityFile: config.capabilityFile,
      capability: placement.capability.id,
      manifest: placement.capability.manifest,
    },
  };
}

function kubernetesWorkerCapabilityVolumes(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
): KubernetesPod["spec"]["volumes"] {
  return [
    {
      name: "worker-capability",
      secret: {
        secretName: kubernetesWorkerSecretName(
          config,
          placement.partition,
          placement.attempt,
        ),
        defaultMode: 0o400,
        items: [{ key: kubernetesWorkerBearerKey, path: "bearer" }],
      },
    },
  ];
}

function kubernetesWorkerContainer(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
  image: string,
  credentials: KubernetesCredentialSelection,
): KubernetesContainer {
  return {
    name: kubernetesWorkerContainerName,
    image,
    env: [
      {
        name: workerTaskVariable,
        value: JSON.stringify(kubernetesWorkerTask(config, placement)),
      },
      {
        name: workerCredentialFilesVariable,
        value: JSON.stringify(credentials.files),
      },
      ...Object.entries(config.environment).map(([name, value]) => ({
        name,
        value,
      })),
    ],
    resources: kubernetesContainerResources(
      kubernetesBudgetSized(config.resources, placement.resources ?? {}),
    ),
    securityContext: config.containerSecurityContext,
    volumeMounts: [
      {
        name: "worker-capability",
        mountPath: config.capabilityFile,
        subPath: "bearer",
        readOnly: true,
      },
      {
        name: "worker-workspace",
        mountPath: workerWorkspaceDirectory,
        readOnly: false,
      },
      kubernetesMintedCredentialVolumes().mount,
      ...credentials.mounts,
    ],
  };
}

function kubernetesWorkerVolumes(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
  credentials: KubernetesCredentialSelection,
): KubernetesPod["spec"]["volumes"] {
  return [
    ...kubernetesWorkerCapabilityVolumes(config, placement),
    {
      name: "worker-workspace",
      emptyDir: { sizeLimit: config.resources.ephemeralStorageLimit },
    },
    kubernetesMintedCredentialVolumes().volume,
    ...kubernetesSidecarVolumes(config.sidecars),
    ...credentials.volumes,
  ];
}

export function kubernetesWorkerPodRequest(
  config: KubernetesWorkerLaunchConfig,
  placement: AttemptPlacement,
): KubernetesPodRequested {
  const admitted = kubernetesWorkerImage(placement);
  if ("reason" in admitted)
    return { requested: "Denied", reason: admitted.reason };
  const credentials = kubernetesCredentials(
    config,
    taskAuthorityGrant(placement.invocation.authority),
    kubernetesWorkerContainerName,
  );
  if (credentials === undefined)
    return { requested: "Denied", reason: "RequiredCapabilityUnavailable" };
  const job = kubernetesJobRuntime(
    config,
    config.runtimeImage,
    config.resources.ephemeralStorageLimit,
    {
      initContainers: kubernetesSidecarContainers(config, config.sidecars),
      container: kubernetesWorkerContainer(
        config,
        placement,
        admitted.image,
        credentials,
      ),
      volumes: kubernetesWorkerVolumes(config, placement, credentials),
    },
  );
  return {
    requested: "Pod",
    pod: {
      apiVersion: "v1",
      kind: "Pod",
      metadata: {
        name: kubernetesWorkerPodName(
          config,
          placement.partition,
          placement.attempt,
        ),
        namespace: config.namespace,
        labels: config.podLabels,
        annotations: kubernetesWorkerAnnotations(config, placement),
      },
      spec: {
        restartPolicy: "Never",
        serviceAccountName: config.serviceAccountName,
        automountServiceAccountToken: false,
        activeDeadlineSeconds: config.activeDeadlineSecs,
        nodeSelector: config.nodeSelector,
        securityContext: config.podSecurityContext,
        initContainers: job.initContainers,
        containers: [job.container],
        volumes: job.volumes,
      },
    },
  };
}
