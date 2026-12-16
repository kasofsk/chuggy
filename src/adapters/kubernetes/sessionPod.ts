import { join } from "node:path";

import {
  sessionConfigDirectoryVariable,
  sessionModelVariable,
  sessionTaskVariable,
  workerClaudeCredentialVariable,
  workerCredentialFilesVariable,
  workerTaskVariable,
  workerWorkspaceDirectory,
  workerWorkspaceVariable,
} from "../../contract/workerEnvironment.ts";
import type { SessionTaskDocument } from "../../contract/workerTask.ts";
import type { SessionAttemptId } from "../../interpreter/agentSession.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type { SessionPlacement } from "../../interpreter/sessionScheduler.ts";
import {
  sessionTask,
  sessionTaskInvocation,
  type SessionSiteBounds,
} from "../../interpreter/workerTask.ts";
import {
  checkedKubernetesPodSite,
  kubernetesAnnotationPrefix,
  kubernetesAttemptDigest,
  kubernetesContainerResources,
  kubernetesCredentials,
  kubernetesMintedCredentialVolumes,
  kubernetesPodNamePrefix,
  kubernetesPositive,
  kubernetesPositiveNumber,
  kubernetesReservedVariables,
  type KubernetesContainerVariable,
  type KubernetesCredentialSelection,
  type KubernetesPod,
  type KubernetesPodRequested,
  type KubernetesPodSite,
  type KubernetesResourceBudget,
  type KubernetesSecret,
} from "./kubernetesSite.ts";

export const kubernetesSessionBoundsDefaults: SessionSiteBounds = {
  mailboxPollMs: 1_000,
  idleMs: 300_000,
  resultDrainMs: 2_000,
  loadTimeoutMs: 120_000,
  turnsMax: 200,
  budgetUsd: 5,
};

export const kubernetesSessionBudgetUsdMin = 0.01;

function kubernetesSessionBudget(value: number, what: string): number {
  kubernetesPositiveNumber(value, what);
  if (value < kubernetesSessionBudgetUsdMin)
    throw new RangeError(
      `${what} must be at least ${String(kubernetesSessionBudgetUsdMin)}, the smallest cap a site can name`,
    );
  return value;
}

const kubernetesSessionBoundChecks: {
  readonly [Bound in keyof SessionSiteBounds]: (
    value: number,
    what: string,
  ) => number;
} = {
  mailboxPollMs: kubernetesPositive,
  idleMs: kubernetesPositive,
  resultDrainMs: kubernetesPositive,
  loadTimeoutMs: kubernetesPositive,
  turnsMax: kubernetesPositive,
  budgetUsd: kubernetesSessionBudget,
};

const kubernetesSessionBoundNames = Object.keys(
  kubernetesSessionBoundChecks,
) as readonly (keyof SessionSiteBounds)[];

export interface KubernetesSessionLaunchConfig extends KubernetesPodSite {
  readonly podNamePrefix: string;
  readonly podLabels: Readonly<Record<string, string>>;
  readonly podAnnotations: Readonly<Record<string, string>>;
  readonly resources: KubernetesResourceBudget;
  readonly activeDeadlineSecs: number;
  readonly environment: Readonly<Record<string, string>>;
  readonly bounds: SessionSiteBounds;
  readonly model: string;
  readonly apiUrl: string;
}

export const kubernetesSessionContainerName = "session";

const kubernetesSessionConfigDirectory = ".claude";

export const kubernetesSessionReservedVariables = [
  sessionTaskVariable,
  workerTaskVariable,
  workerCredentialFilesVariable,
  workerWorkspaceVariable,
  sessionConfigDirectoryVariable,
  sessionModelVariable,
  workerClaudeCredentialVariable,
] as const;

const kubernetesSessionCapabilityVolume = "session-capability";
const kubernetesSessionWorkspaceVolume = "session-workspace";

export function checkedKubernetesSessionLaunchConfig(
  config: KubernetesSessionLaunchConfig,
): KubernetesSessionLaunchConfig {
  checkedKubernetesPodSite(config, "session");
  kubernetesPodNamePrefix(config.podNamePrefix, "session pod name prefix");
  kubernetesReservedVariables(
    config.environment,
    kubernetesSessionReservedVariables,
    "session environment",
  );
  if (config.model.length === 0) throw new RangeError("session model is empty");
  const api = new URL(config.apiUrl);
  if (api.username !== "" || api.password !== "")
    throw new RangeError("session API URL must carry no credentials");
  if (api.pathname !== "/" || api.search !== "" || api.hash !== "")
    throw new RangeError(
      "session API URL must be an origin, because the pod's client builds the versioned path onto it",
    );
  kubernetesPositive(config.activeDeadlineSecs, "session active deadline");
  for (const bound of kubernetesSessionBoundNames)
    kubernetesSessionBoundChecks[bound](
      config.bounds[bound],
      `session ${bound}`,
    );
  for (const [credential, mount] of Object.entries(config.credentialMounts))
    for (const [bound, value] of Object.entries(mount.sessionBounds ?? {}))
      kubernetesSessionBoundChecks[bound as keyof SessionSiteBounds](
        value,
        `session credential ${credential} ${bound}`,
      );
  return config;
}

export function kubernetesSessionPodName(
  config: KubernetesSessionLaunchConfig,
  partition: Partition,
  attempt: SessionAttemptId,
): string {
  return `${config.podNamePrefix}-${kubernetesAttemptDigest(partition, attempt)}`;
}

export const kubernetesSessionSecretName = kubernetesSessionPodName;

export function kubernetesSessionSecret(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
  podUid: string,
): KubernetesSecret {
  const podName = kubernetesSessionPodName(
    config,
    placement.partition,
    placement.attempt,
  );
  return {
    apiVersion: "v1",
    kind: "Secret",
    immutable: true,
    metadata: {
      name: kubernetesSessionSecretName(
        config,
        placement.partition,
        placement.attempt,
      ),
      namespace: config.namespace,
      ownerReferences: [
        {
          apiVersion: "v1",
          kind: "Pod",
          name: podName,
          uid: podUid,
          controller: true,
          blockOwnerDeletion: true,
        },
      ],
    },
    stringData: { bearer: placement.bearer.secret },
  };
}

function kubernetesSessionBounds(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
): SessionSiteBounds {
  const slot = config.credentialMounts[placement.credentialSlot]?.sessionBounds;
  return slot === undefined ? config.bounds : { ...config.bounds, ...slot };
}

export function kubernetesSessionTask(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
): SessionTaskDocument {
  const { repository, ...task } = sessionTask(
    placement,
    sessionTaskInvocation(placement),
  );
  return {
    ...task,
    workerPlane: {
      url: config.workerPlaneUrl,
      capabilityFile: config.capabilityFile,
    },
    api: { url: config.apiUrl },
    ...(repository === undefined ? {} : { repository }),
    bounds: kubernetesSessionBounds(config, placement),
  };
}

function kubernetesSessionAnnotations(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
): Readonly<Record<string, string>> {
  const identity: Readonly<Record<string, string>> = {
    tenant: placement.partition.tenant,
    project: placement.partition.project,
    session: placement.session,
    attempt: placement.attempt,
    generation: String(placement.generation),
    kind: placement.kind,
    profile: placement.profile.profile,
    "runtime-version": placement.profile.runtimeVersion,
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

function kubernetesSessionClaudeCredential(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
): readonly KubernetesContainerVariable[] {
  const kind =
    config.credentialMounts[placement.credentialSlot]?.claudeCredential;
  return kind === undefined
    ? []
    : [
        {
          name: workerClaudeCredentialVariable,
          value: JSON.stringify({ kind }),
        },
      ];
}

function kubernetesSessionAuthority(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
): SessionPlacement["authority"] {
  return {
    ...placement.authority,
    credentials: placement.authority.credentials.filter(
      (credential) =>
        credential === placement.credentialSlot ||
        config.credentialMounts[credential]?.claudeCredential === undefined,
    ),
  };
}

function kubernetesSessionContainer(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
  credentials: KubernetesCredentialSelection,
): KubernetesPod["spec"]["containers"][number] {
  return {
    name: kubernetesSessionContainerName,
    image: placement.image,
    env: [
      {
        name: sessionTaskVariable,
        value: JSON.stringify(kubernetesSessionTask(config, placement)),
      },
      {
        name: workerCredentialFilesVariable,
        value: JSON.stringify(credentials.files),
      },
      { name: workerWorkspaceVariable, value: workerWorkspaceDirectory },
      {
        name: sessionConfigDirectoryVariable,
        value: join(workerWorkspaceDirectory, kubernetesSessionConfigDirectory),
      },
      { name: sessionModelVariable, value: config.model },
      ...kubernetesSessionClaudeCredential(config, placement),
      ...Object.entries(config.environment).map(([name, value]) => ({
        name,
        value,
      })),
    ],
    resources: kubernetesContainerResources(config.resources),
    securityContext: config.containerSecurityContext,
    volumeMounts: [
      {
        name: kubernetesSessionCapabilityVolume,
        mountPath: config.capabilityFile,
        subPath: "bearer",
        readOnly: true,
      },
      {
        name: kubernetesSessionWorkspaceVolume,
        mountPath: workerWorkspaceDirectory,
        readOnly: false,
      },
      kubernetesMintedCredentialVolumes().mount,
      ...credentials.mounts,
    ],
  };
}

export function kubernetesSessionPodRequest(
  config: KubernetesSessionLaunchConfig,
  placement: SessionPlacement,
): KubernetesPodRequested {
  const credentials = kubernetesCredentials(
    config,
    kubernetesSessionAuthority(config, placement),
    kubernetesSessionContainerName,
  );
  if (
    credentials === undefined ||
    !Object.hasOwn(credentials.files, placement.credentialSlot)
  )
    return { requested: "Denied", reason: "RequiredCapabilityUnavailable" };
  return {
    requested: "Pod",
    pod: {
      apiVersion: "v1",
      kind: "Pod",
      metadata: {
        name: kubernetesSessionPodName(
          config,
          placement.partition,
          placement.attempt,
        ),
        namespace: config.namespace,
        labels: config.podLabels,
        annotations: kubernetesSessionAnnotations(config, placement),
      },
      spec: {
        restartPolicy: "Never",
        serviceAccountName: config.serviceAccountName,
        automountServiceAccountToken: false,
        activeDeadlineSeconds: config.activeDeadlineSecs,
        nodeSelector: config.nodeSelector,
        securityContext: config.podSecurityContext,
        containers: [
          kubernetesSessionContainer(config, placement, credentials),
        ],
        volumes: [
          {
            name: kubernetesSessionCapabilityVolume,
            secret: {
              secretName: kubernetesSessionSecretName(
                config,
                placement.partition,
                placement.attempt,
              ),
              defaultMode: 0o400,
              items: [{ key: "bearer", path: "bearer" }],
            },
          },
          {
            name: kubernetesSessionWorkspaceVolume,
            emptyDir: { sizeLimit: config.resources.ephemeralStorageLimit },
          },
          kubernetesMintedCredentialVolumes().volume,
          ...credentials.volumes,
        ],
      },
    },
  };
}
