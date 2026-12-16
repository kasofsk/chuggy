module execution_requirement {
  import registered_runner.* from "./runner"

  type RequirementSource = TaskKindDefault | TicketDefault | PlatformDefault
  type RequirementCandidate = NoRequirement | Requested(ExecutionRequirement)
  type RequirementDefaults = {
    taskKinds: int -> ExecutionRequirement,
    tickets: int -> ExecutionRequirement,
    platformDefault: ExecutionRequirement,
    platformDefaultVersion: int
  }
  type AgentConstraint = NoAgent | RequiredAgent(ExecutionCapability)
  type MaterializedExecutionRequirement = {
    execution: int,
    value: ExecutionRequirement,
    identity: int,
    digest: RequirementDigest,
    source: RequirementSource,
    agent: AgentConstraint,
    platformDefaultVersion: int
  }
  type MaterializationResult = Materialized(MaterializedExecutionRequirement) | RequirementRefused
  type PinResult = Pinned(MaterializedExecutionRequirement) | PinRefused
  type WorkerMode = LegacyWorker | SingleAgentWorker(ExecutionCapability)
  type ImageCapabilities = CapabilitiesUndeclared | CapabilitiesDeclared(Set[ExecutionCapability])

  pure def candidate(m: int -> ExecutionRequirement, key: int): RequirementCandidate =
    if (m.keys().contains(key)) Requested(m.get(key)) else NoRequirement

  pure def refines(value: ExecutionRequirement, baseline: ExecutionRequirement): bool =
    match value {
      | ContainerRequirement(v) => match baseline {
          | ContainerRequirement(b) => and {
              v.operatingSystem == b.operatingSystem,
              v.architecture == b.architecture
            }
          | _ => false
        }
      | CapabilityRequirement(v) => match baseline {
          | CapabilityRequirement(b) => and {
              v.operatingSystem == b.operatingSystem,
              v.architecture == b.architecture,
              b.capabilities.subseteq(v.capabilities)
            }
          | _ => false
        }
    }

  pure def wellFormed(value: ExecutionRequirement): bool = match value {
    | ContainerRequirement(v) => v.image > 0
    | CapabilityRequirement(v) => v.capabilities.size() > 0
  }

  pure def selectedRequirement(
    taskKind: int, ticket: int, defaults: RequirementDefaults
  ): { value: ExecutionRequirement, source: RequirementSource } =
    match candidate(defaults.taskKinds, taskKind) {
      | Requested(value) => { value: value, source: TaskKindDefault }
      | NoRequirement => match candidate(defaults.tickets, ticket) {
          | Requested(value) => { value: value, source: TicketDefault }
          | NoRequirement => { value: defaults.platformDefault, source: PlatformDefault }
        }
    }

  pure def requirementForWorker(
    selected: ExecutionRequirement, workerMode: WorkerMode
  ): ExecutionRequirement = match workerMode {
    | LegacyWorker => selected
    | SingleAgentWorker(agent) => match selected {
        | ContainerRequirement(_) => selected
        | CapabilityRequirement(capability) => CapabilityRequirement({
            ...capability,
            capabilities: capability.capabilities.union(Set(agent))
          })
      }
  }

  pure def agentConstraint(workerMode: WorkerMode): AgentConstraint = match workerMode {
    | LegacyWorker => NoAgent
    | SingleAgentWorker(agent) => RequiredAgent(agent)
  }

  pure def siteAdmits(
    value: ExecutionRequirement, agent: AgentConstraint, published: ImageCapabilities
  ): bool = match agent {
    | NoAgent => true
    | RequiredAgent(required) => match value {
        | ContainerRequirement(_) => match published {
            | CapabilitiesUndeclared => true
            | CapabilitiesDeclared(provided) => provided.contains(required)
          }
        | CapabilityRequirement(capability) => capability.capabilities.contains(required)
      }
  }

  type RequirementDigest = ExecutionRequirement
  pure def requirementDigest(value: ExecutionRequirement): RequirementDigest = value

  pure def materialize(
    execution: int, taskKind: int, ticket: int,
    defaults: RequirementDefaults, workerMode: WorkerMode
  ): MaterializationResult =
    val selected = selectedRequirement(taskKind, ticket, defaults)
    val value = requirementForWorker(selected.value, workerMode)
    if (and {
      defaults.platformDefaultVersion > 0,
      wellFormed(defaults.platformDefault),
      wellFormed(value),
      refines(selected.value, defaults.platformDefault)
    }) Materialized({
      execution: execution,
      value: value,
      identity: execution,
      digest: requirementDigest(value),
      source: selected.source,
      agent: agentConstraint(workerMode),
      platformDefaultVersion: defaults.platformDefaultVersion
    })
    else RequirementRefused

  pure def pin(existing: MaterializedExecutionRequirement,
               proposed: MaterializedExecutionRequirement): PinResult =
    if (existing == proposed) Pinned(existing) else PinRefused

  pure def defaultsFromLegacyReleaseImage(image: int, version: int): RequirementDefaults = {
    taskKinds: Map(), tickets: Map(),
    platformDefault: ContainerRequirement({
      operatingSystem: Linux, architecture: Amd64, image: image }),
    platformDefaultVersion: version
  }
}
