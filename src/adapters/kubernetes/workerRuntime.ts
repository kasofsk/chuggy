import { basename, dirname, resolve } from "node:path";

import {
  workerJobCommand,
  workerRuntimeDirectory,
  workerWorkspaceDirectory,
  workerWorkspaceVariable,
} from "../../contract/workerEnvironment.ts";
import {
  kubernetesContainerResources,
  type KubernetesContainer,
  type KubernetesPod,
  type KubernetesPodSite,
  type KubernetesResourceBudget,
} from "./kubernetesSite.ts";

export const kubernetesRuntimeContainerName = "chuggy-runtime";

const kubernetesRuntimeVolumeName = "chuggy-runtime";

const kubernetesRuntimeCopyDirectory = "/var/run/chuggy/runtime";

const kubernetesRuntimeTree = basename(workerRuntimeDirectory);

const kubernetesRuntimeCopyResources: KubernetesResourceBudget = {
  cpuRequest: "100m",
  cpuLimit: "1",
  memoryRequest: "64Mi",
  memoryLimit: "512Mi",
  ephemeralStorageLimit: "64Mi",
};

export interface KubernetesJobPod {
  readonly initContainers: readonly KubernetesContainer[];
  readonly container: KubernetesContainer;
  readonly volumes: KubernetesPod["spec"]["volumes"];
}

function checkedKubernetesRuntimeSiteOverlaps(target: string): boolean {
  const mounted = resolve(target);
  const within = (inner: string, outer: string): boolean =>
    inner === outer || inner.startsWith(outer === "/" ? outer : `${outer}/`);
  return (
    within(mounted, workerRuntimeDirectory) ||
    within(workerRuntimeDirectory, mounted)
  );
}

export function checkedKubernetesRuntimeSite(
  site: KubernetesPodSite,
  what: string,
): void {
  for (const target of [
    site.capabilityFile,
    ...Object.values(site.credentialMounts).map(({ mountPath }) =>
      dirname(mountPath),
    ),
  ])
    if (checkedKubernetesRuntimeSiteOverlaps(target))
      throw new RangeError(
        `${what} mount ${target} overlaps ${workerRuntimeDirectory}, where the runtime is mounted`,
      );
}

function kubernetesJobRuntimeCopy(
  site: KubernetesPodSite,
  image: string,
): KubernetesContainer {
  return {
    name: kubernetesRuntimeContainerName,
    image,
    command: [
      "cp",
      "-a",
      workerRuntimeDirectory,
      `${kubernetesRuntimeCopyDirectory}/`,
    ],
    env: [],
    resources: kubernetesContainerResources(kubernetesRuntimeCopyResources),
    securityContext: site.containerSecurityContext,
    volumeMounts: [
      {
        name: kubernetesRuntimeVolumeName,
        mountPath: kubernetesRuntimeCopyDirectory,
        readOnly: false,
      },
    ],
  };
}

export function kubernetesJobRuntime(
  site: KubernetesPodSite,
  image: string,
  storageLimit: string,
  job: KubernetesJobPod,
): KubernetesJobPod {
  const { name, image: jobImage, ...started } = job.container;
  if (started.command !== undefined || started.args !== undefined)
    throw new RangeError(
      `job container ${name} names its own command, which the runtime's would replace`,
    );
  if (started.workingDir !== undefined)
    throw new RangeError(
      `job container ${name} names its own working directory, which the contract's workspace would replace`,
    );
  if (started.env.some((variable) => variable.name === workerWorkspaceVariable))
    throw new RangeError(
      `job container ${name} names its own ${workerWorkspaceVariable}, which the contract's would replace`,
    );
  return {
    initContainers: [
      kubernetesJobRuntimeCopy(site, image),
      ...job.initContainers,
    ],
    container: {
      name,
      image: jobImage,
      command: workerJobCommand,
      workingDir: workerWorkspaceDirectory,
      ...started,
      env: [
        ...started.env,
        { name: workerWorkspaceVariable, value: workerWorkspaceDirectory },
      ],
      volumeMounts: [
        ...started.volumeMounts,
        {
          name: kubernetesRuntimeVolumeName,
          mountPath: workerRuntimeDirectory,
          subPath: kubernetesRuntimeTree,
          readOnly: true,
        },
      ],
    },
    volumes: [
      ...job.volumes,
      {
        name: kubernetesRuntimeVolumeName,
        emptyDir: { sizeLimit: storageLimit },
      },
    ],
  };
}
