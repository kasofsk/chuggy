import { z } from "zod";

import { configurationResourcesSchema } from "../contract/configurationDocument.ts";
import {
  executionTaskKindKey,
  type ExecutionTaskKind,
} from "../contract/executionRequirement.ts";

export interface TaskResources {
  readonly cpuMillis?: number;
  readonly memoryMib?: number;
}

const taskResourcesMillisPerCpu = 1_000;

const taskResourcesStoredSchema = z
  .strictObject({
    cpuMillis: z.number().int().positive().optional(),
    memoryMib: z.number().int().positive().optional(),
  })
  .refine(
    (stored) =>
      stored.cpuMillis !== undefined || stored.memoryMib !== undefined,
  );

function taskResourcesNamed(
  cpuMillis: number | undefined,
  memoryMib: number | undefined,
): TaskResources | undefined {
  if (cpuMillis === undefined && memoryMib === undefined) return undefined;
  return {
    ...(cpuMillis === undefined ? {} : { cpuMillis }),
    ...(memoryMib === undefined ? {} : { memoryMib }),
  };
}

export function materializeTaskResources(
  configuration: unknown,
  kind: ExecutionTaskKind,
  stage?: number,
): TaskResources | undefined {
  const key = executionTaskKindKey(configuration, kind, stage);
  const resources = configurationResourcesSchema
    .optional()
    .parse(
      (configuration as { readonly resources?: unknown } | null)?.resources,
    );
  const kindSize = resources?.taskKindDefaults?.[key];
  const cpus = kindSize?.cpus ?? resources?.ticketDefault?.cpus;
  return taskResourcesNamed(
    cpus === undefined ? undefined : cpus * taskResourcesMillisPerCpu,
    kindSize?.memoryMib ?? resources?.ticketDefault?.memoryMib,
  );
}

export function materializeWorkloadTaskResources(
  size:
    | {
        readonly cpus?: number | undefined;
        readonly memoryMib?: number | undefined;
      }
    | undefined,
): TaskResources | undefined {
  return taskResourcesNamed(
    size?.cpus === undefined
      ? undefined
      : size.cpus * taskResourcesMillisPerCpu,
    size?.memoryMib,
  );
}

export function asTaskResources(value: unknown): TaskResources {
  const parsed = taskResourcesStoredSchema.safeParse(value);
  const named = parsed.success
    ? taskResourcesNamed(parsed.data.cpuMillis, parsed.data.memoryMib)
    : undefined;
  if (named === undefined) throw new TypeError("task resources are malformed");
  return named;
}
