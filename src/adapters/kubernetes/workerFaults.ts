import { workerErrorPath } from "../../contract/http.ts";
import {
  workerContractFeaturesHeader,
  workerContractHeader,
  workerContractRelease,
} from "../../contract/workerContract.ts";
import type { WorkerImageFault } from "../../contract/workerEnvironment.ts";
import {
  workerPlaneBytesMediaType,
  workerPlaneRoutes,
} from "../../contract/workerPlane.ts";
import { workerContractClientFeatures } from "../../interpreter/workerContractClientFeatures.ts";
import type {
  AttemptErrorWritten,
  AttemptWorkloadObserved,
} from "../../interpreter/executionScheduler.ts";
import {
  kubernetesDeadline,
  kubernetesObjectRead,
  kubernetesSecretRead,
  type KubernetesReached,
} from "./clusterReach.ts";
import type { KubernetesPodSite } from "./kubernetesSite.ts";
import {
  kubernetesPodFault,
  type KubernetesJobContainers,
} from "./podFaults.ts";

export const kubernetesImageFaultTexts = {
  ImageUnpullable: "The cluster could not pull the image this job names.",
  ImageLacksShell:
    "The image this job names has no executable /bin/sh, so the cluster could not start chuggy's check of the image.",
  ImageLibcUnsupported:
    "The image this job names cannot load chuggy's runtime, which needs the image's glibc and libstdc++.",
  ImageLacksGit: "The image this job names has no git on its PATH.",
  ImageHomeUnwritable:
    "The image this job names gives the job's user no HOME it can write.",
  ImageWorkspaceUnwritable:
    "The image this job names leaves the job's user unable to write its workspace.",
  ImageTmpUnwritable:
    "The image this job names gives the job's user no temporary directory it can write.",
} as const satisfies Readonly<Record<WorkerImageFault, string>>;

export const kubernetesDeadlineText =
  "Worker exited before reporting: the cluster stopped its pod at its deadline";

function kubernetesImageFaultText(
  fault: WorkerImageFault,
  message: string | undefined,
): string {
  const text = kubernetesImageFaultTexts[fault];
  return message === undefined ? text : `${text}\nThe cluster said: ${message}`;
}

export function kubernetesWorkloadObserved(
  pod: string,
  reached: KubernetesReached,
  containers: KubernetesJobContainers,
  nowEpochMs: number,
): AttemptWorkloadObserved {
  const found = kubernetesPodFault(
    kubernetesObjectRead(reached),
    containers,
    nowEpochMs,
  );
  switch (found.fault) {
    case "None":
      return { observed: "Unfaulted" };
    case "Deadline":
      return { observed: "TimedOut", text: kubernetesDeadlineText };
    case "Image":
      return {
        observed: "ImageFault",
        fault: found.image,
        text: kubernetesImageFaultText(found.image, found.message),
      };
    case "Runtime": {
      const exit =
        found.exitCode === undefined
          ? ""
          : ` with status ${String(found.exitCode)}`;
      const said = found.message === undefined ? "" : `: ${found.message}`;
      return {
        observed: "SiteFault",
        why: `pod ${pod}: the runtime copy ${containers.runtime} ended ${found.reason}${exit}${said}`,
      };
    }
  }
}

export async function kubernetesWorkerErrorWritten(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  bearer: { readonly secret: string; readonly key: string },
  text: string,
): Promise<AttemptErrorWritten> {
  const token = await kubernetesSecretRead(
    site,
    fetcher,
    bearer.secret,
    bearer.key,
  );
  if (token.read !== "Value" || token.value.length === 0)
    return {
      written: "Unwritten",
      why: `the bearer Secret ${bearer.secret} could not be read`,
    };
  return kubernetesWorkerErrorPosted(
    site,
    fetcher,
    { token: token.value, plane: site.workerPlaneUrl },
    text,
  );
}

async function kubernetesWorkerErrorPosted(
  site: KubernetesPodSite,
  fetcher: typeof fetch,
  bearer: { readonly token: string; readonly plane: string },
  text: string,
): Promise<AttemptErrorWritten> {
  try {
    const response = await fetcher(
      new URL(
        workerPlaneRoutes.artifact.path.replace("*", workerErrorPath),
        bearer.plane,
      ),
      {
        method: workerPlaneRoutes.artifact.method,
        signal: kubernetesDeadline(site),
        headers: {
          authorization: `Bearer ${bearer.token}`,
          "content-type": workerPlaneBytesMediaType,
          [workerContractHeader]: workerContractRelease,
          [workerContractFeaturesHeader]: workerContractClientFeatures,
        },
        body: new TextEncoder().encode(text),
      },
    );
    await response.arrayBuffer();
    return response.status === 204
      ? { written: "Written" }
      : {
          written: "Unwritten",
          why: `the worker plane answered ${String(response.status)}`,
        };
  } catch {
    return {
      written: "Unwritten",
      why: "the worker plane could not be reached",
    };
  }
}
