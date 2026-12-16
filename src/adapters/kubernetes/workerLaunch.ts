import type {
  AttemptPlacementOutcome,
  AttemptPlacementPort,
} from "../../interpreter/executionScheduler.ts";
import {
  runtimePreconditionAnswer,
  type RuntimePrecondition,
} from "../../interpreter/serviceRuntime.ts";
import {
  kubernetesCancelPod,
  kubernetesPlacePod,
  kubernetesReach,
  kubernetesReadPod,
} from "./clusterReach.ts";
import {
  kubernetesWorkerErrorWritten,
  kubernetesWorkloadObserved,
} from "./workerFaults.ts";
import {
  checkedKubernetesWorkerLaunchConfig,
  kubernetesWorkerBearerKey,
  kubernetesWorkerContainerName,
  kubernetesWorkerPodName,
  kubernetesWorkerPodRequest,
  kubernetesWorkerSecret,
  kubernetesWorkerSecretName,
  type KubernetesWorkerLaunchConfig,
} from "./workerPod.ts";
import { kubernetesRuntimeContainerName } from "./workerRuntime.ts";

export function kubernetesWorkerLaunch(
  input: KubernetesWorkerLaunchConfig,
  fetcher: typeof fetch = fetch,
  currentTimeEpochMs: () => number = Date.now,
): AttemptPlacementPort {
  const config = checkedKubernetesWorkerLaunchConfig(input);
  return {
    place: async (placement): Promise<AttemptPlacementOutcome> => {
      const requested = kubernetesWorkerPodRequest(config, placement);
      if (requested.requested === "Denied")
        return { placed: "Denied", reason: requested.reason };
      return kubernetesPlacePod(config, fetcher, requested.pod, (podUid) =>
        kubernetesWorkerSecret(config, placement, podUid),
      );
    },
    cancel: async (attempt) =>
      kubernetesCancelPod(
        config,
        fetcher,
        kubernetesWorkerPodName(config, attempt.partition, attempt.attempt),
      ),
    observe: async (attempt) => {
      const pod = kubernetesWorkerPodName(
        config,
        attempt.partition,
        attempt.attempt,
      );
      const reached = await kubernetesReadPod(config, fetcher, pod);
      return kubernetesWorkloadObserved(
        pod,
        reached,
        {
          job: kubernetesWorkerContainerName,
          runtime: kubernetesRuntimeContainerName,
        },
        currentTimeEpochMs(),
      );
    },
    writeError: async (attempt, text) =>
      kubernetesWorkerErrorWritten(
        config,
        fetcher,
        {
          secret: kubernetesWorkerSecretName(
            config,
            attempt.partition,
            attempt.attempt,
          ),
          key: kubernetesWorkerBearerKey,
        },
        text,
      ),
  };
}

export function kubernetesNamespacePrecondition(
  input: KubernetesWorkerLaunchConfig,
  fetcher: typeof fetch = fetch,
): RuntimePrecondition {
  const config = checkedKubernetesWorkerLaunchConfig(input);
  return {
    name: "cluster-namespace-reachable",
    check: async (signal) => {
      const reached = await kubernetesReach(config, fetcher, {
        method: "GET",
        path: `/api/v1/namespaces/${config.namespace}`,
        signal,
      });
      if (reached.reached === "Unreachable") {
        return {
          met: "Undecided",
          why: `the cluster did not answer for ${config.namespace}, so whether it admits this deployment is unknown`,
        };
      }
      return runtimePreconditionAnswer(
        reached.status === 200,
        `the namespace ${config.namespace} answered ${String(reached.status)} to this deployment's credential`,
      );
    },
  };
}
