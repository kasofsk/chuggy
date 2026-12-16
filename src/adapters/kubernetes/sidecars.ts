import {
  kubernetesContainerResources,
  kubernetesDnsLabel,
  kubernetesPositive,
  type KubernetesContainer,
  type KubernetesPod,
  type KubernetesPodSite,
  type KubernetesResourceBudget,
  type KubernetesStartupProbe,
} from "./kubernetesSite.ts";
import { kubernetesRuntimeContainerName } from "./workerRuntime.ts";

export interface KubernetesSidecar {
  readonly name: string;
  readonly image: string;
  readonly args: readonly string[];
  readonly environment: Readonly<Record<string, string>>;
  readonly startupProbe?: KubernetesStartupProbe;
  readonly resources: KubernetesResourceBudget;
  readonly scratch?: { readonly mountPath: string };
}

function kubernetesSidecarVolumeName(sidecar: KubernetesSidecar): string {
  return `sidecar-${sidecar.name}`;
}

export function checkedKubernetesSidecars(
  sidecars: readonly KubernetesSidecar[],
  workerContainerName: string,
  what: string,
): readonly KubernetesSidecar[] {
  const names = new Set<string>();
  for (const sidecar of sidecars) {
    const named = `${what} sidecar ${sidecar.name}`;
    kubernetesDnsLabel(sidecar.name, named);
    if (sidecar.name === workerContainerName)
      throw new RangeError(`${named} is named like the worker's own container`);
    if (sidecar.name === kubernetesRuntimeContainerName)
      throw new RangeError(`${named} is named like the runtime's copy`);
    if (names.has(sidecar.name))
      throw new RangeError(`${named} is named twice`);
    names.add(sidecar.name);
    if (sidecar.image.length === 0)
      throw new RangeError(`${named} image is empty`);
    if (sidecar.startupProbe !== undefined) {
      kubernetesPositive(
        sidecar.startupProbe.periodSeconds,
        `${named} probe period`,
      );
      kubernetesPositive(
        sidecar.startupProbe.failureThreshold,
        `${named} probe failure threshold`,
      );
    }
    if (sidecar.scratch !== undefined)
      kubernetesDnsLabel(
        kubernetesSidecarVolumeName(sidecar),
        `${named} scratch volume`,
      );
  }
  return sidecars;
}

export function kubernetesSidecarContainers(
  site: KubernetesPodSite,
  sidecars: readonly KubernetesSidecar[],
): readonly KubernetesContainer[] {
  return sidecars.map((sidecar): KubernetesContainer => ({
    name: sidecar.name,
    image: sidecar.image,
    ...(sidecar.args.length === 0 ? {} : { args: sidecar.args }),
    restartPolicy: "Always",
    ...(sidecar.startupProbe === undefined
      ? {}
      : { startupProbe: sidecar.startupProbe }),
    env: Object.entries(sidecar.environment).map(([name, value]) => ({
      name,
      value,
    })),
    resources: kubernetesContainerResources(sidecar.resources),
    securityContext: site.containerSecurityContext,
    volumeMounts:
      sidecar.scratch === undefined
        ? []
        : [
            {
              name: kubernetesSidecarVolumeName(sidecar),
              mountPath: sidecar.scratch.mountPath,
              readOnly: false,
            },
          ],
  }));
}

export function kubernetesSidecarVolumes(
  sidecars: readonly KubernetesSidecar[],
): KubernetesPod["spec"]["volumes"] {
  return sidecars.flatMap((sidecar) =>
    sidecar.scratch === undefined
      ? []
      : [
          {
            name: kubernetesSidecarVolumeName(sidecar),
            emptyDir: { sizeLimit: sidecar.resources.ephemeralStorageLimit },
          },
        ],
  );
}
