import type { z } from "zod";

import {
  allArchitectures,
  allOperatingSystems,
  executionRequirementSchema,
  releaseConfigurationHeaderSchema,
  type executionRequirementsSchema,
} from "./configurationDocument.ts";
import type { workerPoolCapabilitySchema } from "./workerPool.ts";

export { allArchitectures, allOperatingSystems };
export type OperatingSystem = (typeof allOperatingSystems)[number];
export type Architecture = (typeof allArchitectures)[number];
export type ExecutionTaskKind = "Work" | "Evaluation";
export type ExecutionTaskKindKey = ExecutionTaskKind | `Evaluation:${number}`;
export interface Platform {
  readonly operatingSystem: OperatingSystem;
  readonly architecture: Architecture;
}
export type ExecutionCapability = z.output<typeof workerPoolCapabilitySchema>;

export type ContainerExecutionRequirement = Readonly<
  Platform & { readonly mode: "Container"; readonly image: string }
>;
export type CapabilityExecutionRequirement = Readonly<
  Platform & {
    readonly mode: "Capability";
    readonly capabilities: readonly ExecutionCapability[];
  }
>;

export type ExecutionRequirement =
  ContainerExecutionRequirement | CapabilityExecutionRequirement;

export type RequirementSource =
  "TaskKindDefault" | "TicketDefault" | "PlatformDefault";

export interface MaterializedExecutionRequirement {
  readonly value: ExecutionRequirement;
  readonly source: RequirementSource;
  readonly platformDefaultVersion: number;
}

export function asRequirementSource(value: unknown): RequirementSource {
  if (
    value !== "TaskKindDefault" &&
    value !== "TicketDefault" &&
    value !== "PlatformDefault"
  )
    throw new TypeError("execution requirement source is malformed");
  return value;
}

interface RequirementConfiguration {
  readonly platformDefault: ExecutionRequirement;
  readonly platformDefaultVersion: number;
  readonly ticketDefault?: ExecutionRequirement;
  readonly taskKindDefaults?: Readonly<
    Partial<Record<ExecutionTaskKindKey, ExecutionRequirement>>
  >;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function requirement(value: unknown): ExecutionRequirement | undefined {
  const parsed = executionRequirementSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function asExecutionRequirement(value: unknown): ExecutionRequirement {
  const parsed = requirement(value);
  if (parsed === undefined)
    throw new TypeError("execution requirement is malformed");
  return parsed;
}

function refines(
  value: ExecutionRequirement,
  baseline: ExecutionRequirement,
): boolean {
  if (value.mode !== baseline.mode) return false;
  if (value.mode === "Container" && baseline.mode === "Container")
    return (
      value.operatingSystem === baseline.operatingSystem &&
      value.architecture === baseline.architecture
    );
  if (value.mode === "Capability" && baseline.mode === "Capability")
    return (
      value.operatingSystem === baseline.operatingSystem &&
      value.architecture === baseline.architecture &&
      baseline.capabilities.every((capability) =>
        value.capabilities.includes(capability),
      )
    );
  return false;
}

function requirementForAgent(
  value: ExecutionRequirement,
  capability: ExecutionCapability | undefined,
): ExecutionRequirement {
  if (capability === undefined || value.mode === "Container") return value;
  return {
    ...value,
    capabilities: [...new Set([...value.capabilities, capability])],
  };
}

export function executionAgentCapability(
  configuration: unknown,
): ExecutionCapability | undefined {
  const worker = record(record(configuration)?.["worker"]);
  const mode = record(worker?.["mode"]);
  const agent = mode?.["type"] === "SingleAgent" ? mode["agent"] : undefined;
  return agent === "Claude" || agent === "Codex" ? `Agent:${agent}` : undefined;
}

function platformDefaultComparable(
  value: ExecutionRequirement,
  capability: ExecutionCapability,
): ExecutionRequirement {
  if (value.mode === "Container")
    return {
      mode: "Capability",
      operatingSystem: value.operatingSystem,
      architecture: value.architecture,
      capabilities: [capability],
    };
  return {
    ...value,
    capabilities: [...new Set([...value.capabilities, capability])],
  };
}

function platformDefaultMatchesLegacy(
  platformDefault: ExecutionRequirement,
  legacy: ExecutionRequirement,
  capability: ExecutionCapability | undefined,
): boolean {
  if (
    capability === undefined ||
    (platformDefault.mode === "Container" && legacy.mode === "Container")
  )
    return JSON.stringify(platformDefault) === JSON.stringify(legacy);
  return refines(
    platformDefaultComparable(platformDefault, capability),
    platformDefaultComparable(legacy, capability),
  );
}

function configuredRequirements(
  configured: z.output<typeof executionRequirementsSchema>,
  legacy: ExecutionRequirement,
  capability: ExecutionCapability | undefined,
): RequirementConfiguration | undefined {
  const { platformDefault, ticketDefault, taskKindDefaults = {} } = configured;
  if (!platformDefaultMatchesLegacy(platformDefault, legacy, capability))
    return undefined;
  const candidates = [ticketDefault, ...Object.values(taskKindDefaults)];
  if (
    candidates.some(
      (candidate) =>
        candidate !== undefined && !refines(candidate, platformDefault),
    )
  )
    return undefined;
  return {
    platformDefault,
    platformDefaultVersion: configured.platformDefaultVersion,
    ...(ticketDefault === undefined ? {} : { ticketDefault }),
    taskKindDefaults,
  };
}

function parsedConfiguration(
  value: unknown,
): RequirementConfiguration | undefined {
  const parsed = releaseConfigurationHeaderSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const legacy: ExecutionRequirement = {
    mode: "Container",
    operatingSystem: "Linux",
    architecture: "Amd64",
    image: parsed.data.image,
  };
  if (parsed.data.executionRequirements !== undefined)
    return configuredRequirements(
      parsed.data.executionRequirements,
      legacy,
      executionAgentCapability(value),
    );
  return { platformDefault: legacy, platformDefaultVersion: 1 };
}

export function executionRequirementConfigurationIsValid(
  value: unknown,
): boolean {
  return parsedConfiguration(value) !== undefined;
}

export function executionTaskKindKey(
  configuration: unknown,
  kind: ExecutionTaskKind,
  stage?: number,
): ExecutionTaskKindKey {
  if (
    (kind === "Work" && stage !== undefined) ||
    (kind === "Evaluation" &&
      (stage === undefined || !Number.isSafeInteger(stage) || stage < 1))
  )
    throw new TypeError("execution task kind and stage are inconsistent");
  return kind === "Work" || record(configuration)?.["evaluations"] === undefined
    ? kind
    : `Evaluation:${stage as number}`;
}

export function materializeWorkloadExecutionRequirement(
  workload: {
    readonly image?: string | undefined;
    readonly executionRequirement?: ExecutionRequirement | undefined;
    readonly worker?: unknown;
  },
  catalogImage: string,
): MaterializedExecutionRequirement {
  const value: ExecutionRequirement = workload.executionRequirement ?? {
    mode: "Container",
    operatingSystem: "Linux",
    architecture: "Amd64",
    image: workload.image ?? catalogImage,
  };
  return {
    value: requirementForAgent(value, executionAgentCapability(workload)),
    source:
      workload.executionRequirement === undefined
        ? "PlatformDefault"
        : "TaskKindDefault",
    platformDefaultVersion: 1,
  };
}

export function materializeExecutionRequirement(
  configuration: unknown,
  kind: ExecutionTaskKind,
  stage?: number,
): MaterializedExecutionRequirement {
  const parsed = parsedConfiguration(configuration);
  if (parsed === undefined)
    throw new TypeError(
      "execution requirement configuration is malformed or widening",
    );
  const kindDefault =
    parsed.taskKindDefaults?.[executionTaskKindKey(configuration, kind, stage)];
  const value = kindDefault ?? parsed.ticketDefault ?? parsed.platformDefault;
  const source: RequirementSource =
    kindDefault !== undefined
      ? "TaskKindDefault"
      : parsed.ticketDefault !== undefined
        ? "TicketDefault"
        : "PlatformDefault";
  return {
    value: requirementForAgent(value, executionAgentCapability(configuration)),
    source,
    platformDefaultVersion: parsed.platformDefaultVersion,
  };
}
