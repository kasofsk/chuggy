import { z } from "zod";
import {
  workerImageFaults,
  workerImageFaultStatuses,
  workerJobCommand,
  type WorkerImageFault,
} from "../../contract/workerEnvironment.ts";

export interface KubernetesJobContainers {
  readonly job: string;
  readonly runtime: string;
}

export type KubernetesPodFault =
  | {
      readonly fault: "Image";
      readonly image: WorkerImageFault;
      readonly message?: string;
    }
  | {
      readonly fault: "Runtime";
      readonly reason: string;
      readonly exitCode?: number;
      readonly message?: string;
    }
  | { readonly fault: "Deadline" }
  | { readonly fault: "None" };

const millisecondsPerSecond = 1_000;

export const kubernetesPodMessageCharsMax = 1_024;

export const kubernetesPullFailureDwellSecs = 120;

export const kubernetesDeadlineExceeded = "DeadlineExceeded";

export const kubernetesPullFailures: ReadonlySet<string> = new Set([
  "ErrImagePull",
  "ImagePullBackOff",
  "InvalidImageName",
]);

export const kubernetesPullNameInvalid = "InvalidImageName";

export const kubernetesPullFailed = "ErrImagePull";

export const kubernetesPullRefusalWords: readonly string[] = [
  "not found",
  "manifest unknown",
  "unauthorized",
  "denied",
  "forbidden",
];

const kubernetesPullRefusal = new RegExp(
  `(?:^|\\s)(?:${kubernetesPullRefusalWords.join("|")})[,.;:]?(?:\\s|$)`,
  "iu",
);

export const kubernetesStartFailure = "StartError";

export const kubernetesShellLookupFailure = `exec: ${JSON.stringify(workerJobCommand[0])}: `;

const kubernetesContainerStatusSchema = z.object({
  name: z.string(),
  state: z
    .object({
      waiting: z
        .object({
          reason: z.string().optional(),
          message: z.string().optional(),
        })
        .optional(),
      terminated: z
        .object({
          exitCode: z.number().int(),
          reason: z.string().optional(),
          message: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

type KubernetesContainerState = z.infer<
  typeof kubernetesContainerStatusSchema
>["state"];

const kubernetesPodStatusSchema = z.object({
  metadata: z.object({ creationTimestamp: z.string().optional() }).optional(),
  status: z
    .object({
      phase: z.string().optional(),
      reason: z.string().optional(),
      initContainerStatuses: z
        .array(kubernetesContainerStatusSchema)
        .optional(),
      containerStatuses: z.array(kubernetesContainerStatusSchema).optional(),
    })
    .optional(),
});

function kubernetesPodMessage(message: string | undefined): {
  readonly message?: string;
} {
  if (message === undefined || message.length === 0) return {};
  return {
    message: Array.from(message)
      .slice(0, kubernetesPodMessageCharsMax)
      .join(""),
  };
}

function kubernetesStatusFault(exitCode: number): WorkerImageFault | undefined {
  const statuses: Readonly<Partial<Record<WorkerImageFault, number>>> =
    workerImageFaultStatuses;
  return workerImageFaults.find((fault) => statuses[fault] === exitCode);
}

function kubernetesRuntimeFault(
  state: KubernetesContainerState,
): KubernetesPodFault | undefined {
  const waiting = state?.waiting?.reason;
  if (waiting !== undefined && kubernetesPullFailures.has(waiting))
    return {
      fault: "Runtime",
      reason: waiting,
      ...kubernetesPodMessage(state?.waiting?.message),
    };
  const terminated = state?.terminated;
  if (terminated === undefined || terminated.exitCode === 0) return undefined;
  return {
    fault: "Runtime",
    reason: terminated.reason ?? "Terminated",
    exitCode: terminated.exitCode,
    ...kubernetesPodMessage(terminated.message),
  };
}

function kubernetesJobPullSettled(
  reason: string,
  message: string | undefined,
): boolean {
  return (
    reason === kubernetesPullNameInvalid ||
    kubernetesPullRefusal.test(message ?? "")
  );
}

function kubernetesJobFault(
  state: KubernetesContainerState,
  pulledSecs: number | undefined,
): KubernetesPodFault | undefined {
  const waiting = state?.waiting;
  if (
    waiting?.reason !== undefined &&
    kubernetesPullFailures.has(waiting.reason)
  )
    return kubernetesJobPullSettled(waiting.reason, waiting.message) ||
      (waiting.reason === kubernetesPullFailed &&
        pulledSecs !== undefined &&
        pulledSecs >= kubernetesPullFailureDwellSecs)
      ? {
          fault: "Image",
          image: "ImageUnpullable",
          ...kubernetesPodMessage(waiting.message),
        }
      : undefined;
  const terminated = state?.terminated;
  if (terminated === undefined) return undefined;
  if (terminated.reason === kubernetesStartFailure)
    return terminated.message?.includes(kubernetesShellLookupFailure) === true
      ? {
          fault: "Image",
          image: "ImageLacksShell",
          ...kubernetesPodMessage(terminated.message),
        }
      : undefined;
  const image = kubernetesStatusFault(terminated.exitCode);
  return image === undefined ? undefined : { fault: "Image", image };
}

function kubernetesPodAgeSecs(
  creationTimestamp: string | undefined,
  nowEpochMs: number,
): number | undefined {
  const created =
    creationTimestamp === undefined
      ? Number.NaN
      : Date.parse(creationTimestamp);
  return Number.isNaN(created)
    ? undefined
    : (nowEpochMs - created) / millisecondsPerSecond;
}

export function kubernetesPodFault(
  pod: unknown,
  containers: KubernetesJobContainers,
  nowEpochMs: number,
): KubernetesPodFault {
  const parsed = kubernetesPodStatusSchema.safeParse(pod);
  if (!parsed.success) return { fault: "None" };
  const status = parsed.data.status;
  if (
    status?.phase === "Failed" &&
    status.reason === kubernetesDeadlineExceeded
  )
    return { fault: "Deadline" };
  const runtime = kubernetesRuntimeFault(
    status?.initContainerStatuses?.find(
      (container) => container.name === containers.runtime,
    )?.state,
  );
  if (runtime !== undefined) return runtime;
  return (
    kubernetesJobFault(
      status?.containerStatuses?.find(
        (container) => container.name === containers.job,
      )?.state,
      kubernetesPodAgeSecs(parsed.data.metadata?.creationTimestamp, nowEpochMs),
    ) ?? { fault: "None" }
  );
}
