import type {
  ExecutionPolicy,
  ExecutionProfile,
  ExecutionRouting,
  ExecutionTaskKind,
  LogicalExecution,
  ProfileResolved,
} from "../../interpreter/executionScheduler.ts";
import type {
  Architecture,
  CapabilityExecutionRequirement,
  ExecutionCapability,
  OperatingSystem,
} from "../../contract/executionRequirement.ts";
import { grantTaskAuthority } from "../../interpreter/taskAuthority.ts";
import type { PolicyAuthorityGrant } from "../../interpreter/taskAuthority.ts";
import type { RuntimeFactsPort } from "../../interpreter/taskBriefing.ts";

export interface SuppliedExecutionProfile {
  readonly profile: ExecutionProfile;
  readonly grant: PolicyAuthorityGrant;
}

export interface SuppliedExecutionPolicyConfig {
  readonly profiles: ReadonlyMap<ExecutionTaskKind, SuppliedExecutionProfile>;
  readonly routing: ExecutionRouting;
  readonly imagesOffered: readonly SuppliedOfferedImage[];
}

export interface SuppliedOfferedImage {
  readonly image: string;
  readonly operatingSystem: OperatingSystem;
  readonly architecture: Architecture;
  readonly capabilities?: readonly ExecutionCapability[];
}

const suppliedUndeclaredCapabilities: readonly ExecutionCapability[] = [
  "Agent:Claude",
];

const suppliedRuntimeCapabilities: readonly ExecutionCapability[] = [
  "Agent:Claude",
  "Agent:Codex",
];

export interface SuppliedRuntimeFactsConfig {
  readonly workspace?: string;
}

export function checkedSuppliedExecutionPolicyConfig(
  config: SuppliedExecutionPolicyConfig,
): SuppliedExecutionPolicyConfig {
  if (config.profiles.size === 0)
    throw new RangeError("supplied execution policy grants no task kind");
  if (config.imagesOffered.length === 0)
    throw new RangeError("supplied execution policy offers no image");
  if (config.imagesOffered.some((offered) => offered.image.length === 0))
    throw new RangeError("supplied execution policy offers an empty image");
  if (
    config.imagesOffered.some((offered) => offered.capabilities?.length === 0)
  )
    throw new RangeError(
      "supplied execution policy publishes an empty capability list",
    );
  for (const supplied of config.profiles.values()) {
    if (supplied.profile.profile.length === 0)
      throw new RangeError("supplied execution policy names an empty profile");
    if (supplied.profile.runtimeVersion.length === 0)
      throw new RangeError(
        "supplied execution policy names an empty runtime version",
      );
    grantTaskAuthority(supplied.grant);
  }
  return config;
}

function suppliedPinnedAdmission(
  capability: ExecutionCapability | undefined,
): { readonly denied: ProfileResolved } | Record<string, never> {
  return capability === undefined ||
    suppliedRuntimeCapabilities.includes(capability)
    ? {}
    : { denied: { resolved: "Denied", reason: "ExecutionPolicyDenied" } };
}

function suppliedCapabilityAdmission(
  offered: readonly SuppliedOfferedImage[],
  requirement: CapabilityExecutionRequirement,
): { readonly denied: ProfileResolved } | { readonly image: string } {
  const entry = offered.findLast(
    (candidate) =>
      candidate.operatingSystem === requirement.operatingSystem &&
      candidate.architecture === requirement.architecture &&
      requirement.capabilities.every((capability) =>
        (candidate.capabilities ?? suppliedUndeclaredCapabilities).includes(
          capability,
        ),
      ),
  );
  return entry === undefined
    ? {
        denied: { resolved: "Denied", reason: "RequiredCapabilityUnavailable" },
      }
    : { image: entry.image };
}

function suppliedAdmission(
  config: SuppliedExecutionPolicyConfig,
  execution: LogicalExecution,
): { readonly denied: ProfileResolved } | { readonly image?: string } {
  const requirement = execution.requirement;
  if (requirement.mode === "Container")
    return suppliedPinnedAdmission(execution.agentCapability);
  return execution.route === "Pool"
    ? {}
    : suppliedCapabilityAdmission(config.imagesOffered, requirement);
}

export function suppliedExecutionPolicy(
  input: SuppliedExecutionPolicyConfig,
): ExecutionPolicy {
  const config = checkedSuppliedExecutionPolicyConfig(input);
  return {
    routing: config.routing,
    profileFor: (execution: LogicalExecution): Promise<ProfileResolved> => {
      const admission = suppliedAdmission(config, execution);
      if ("denied" in admission) return Promise.resolve(admission.denied);
      const supplied = config.profiles.get(execution.taskKind);
      return Promise.resolve(
        supplied === undefined
          ? { resolved: "Denied", reason: "ExecutionProfileUnavailable" }
          : {
              resolved: "Profile",
              profile: supplied.profile,
              ...admission,
              grant: supplied.grant,
            },
      );
    },
  };
}

export function suppliedRuntimeFacts(
  config: SuppliedRuntimeFactsConfig,
): RuntimeFactsPort {
  return {
    facts: () =>
      Promise.resolve({
        read: "Facts",
        facts: {
          ...(config.workspace === undefined
            ? {}
            : { workspace: config.workspace }),
          changedFiles: [],
          handoff: [],
        },
      }),
  };
}
