export const fallbackIntervalMs = 10_000;
export const fallbackIntervalMsMax = 160_000;
export const fallbackRefetchesMax = 60;

export type ProjectFallbackEnd = "Stopped" | "Exhausted";

export type ProjectFallbackTick = "Read" | "Failed";

export interface ProjectFallbackPorts {
  readonly sleepMs: (ms: number, signal: AbortSignal) => Promise<void>;
}

export function fallbackIntervalNextMs(
  intervalMs: number,
  tick: ProjectFallbackTick,
): number {
  return tick === "Failed"
    ? Math.min(intervalMs * 2, fallbackIntervalMsMax)
    : fallbackIntervalMs;
}

export async function runProjectFallback(
  ports: ProjectFallbackPorts,
  refetch: () => Promise<ProjectFallbackTick>,
  signal: AbortSignal,
): Promise<ProjectFallbackEnd> {
  let intervalMs = fallbackIntervalMs;
  for (let done = 0; done < fallbackRefetchesMax; done += 1) {
    if (signal.aborted) return "Stopped";
    try {
      await ports.sleepMs(intervalMs, signal);
    } catch {
      return "Stopped";
    }
    if (signal.aborted) return "Stopped";
    intervalMs = fallbackIntervalNextMs(intervalMs, await refetch());
  }
  return "Exhausted";
}
