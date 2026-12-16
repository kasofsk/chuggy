import type {
  SessionPlacementOutcome,
  SessionPlacementPort,
  SessionPodObserved,
} from "../../interpreter/sessionScheduler.ts";
import {
  kubernetesCancelPod,
  kubernetesPlacePod,
  kubernetesPodEnd,
  kubernetesReadPod,
} from "./clusterReach.ts";
import {
  checkedKubernetesSessionLaunchConfig,
  kubernetesSessionPodName,
  kubernetesSessionPodRequest,
  kubernetesSessionSecret,
  type KubernetesSessionLaunchConfig,
} from "./sessionPod.ts";

export function kubernetesSessionLaunch(
  input: KubernetesSessionLaunchConfig,
  fetcher: typeof fetch = fetch,
): SessionPlacementPort {
  const config = checkedKubernetesSessionLaunchConfig(input);
  return {
    place: async (placement): Promise<SessionPlacementOutcome> => {
      const requested = kubernetesSessionPodRequest(config, placement);
      if (requested.requested === "Denied")
        return { placed: "Denied", reason: requested.reason };
      return kubernetesPlacePod(config, fetcher, requested.pod, (podUid) =>
        kubernetesSessionSecret(config, placement, podUid),
      );
    },
    cancel: async (attempt) =>
      kubernetesCancelPod(
        config,
        fetcher,
        kubernetesSessionPodName(config, attempt.partition, attempt.attempt),
      ),

    observe: async (attempt): Promise<SessionPodObserved> => {
      const phase = kubernetesPodEnd(
        await kubernetesReadPod(
          config,
          fetcher,
          kubernetesSessionPodName(config, attempt.partition, attempt.attempt),
        ),
      );
      return phase === "Unended"
        ? { observed: "Unended" }
        : { observed: "Ended", phase };
    },
  };
}
