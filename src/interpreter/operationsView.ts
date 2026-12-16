import type { AgentAccountPause } from "./agentAccount.ts";
import type { TaskId, TicketId } from "../domain/ids.ts";
import type { TaskIdentity } from "../domain/generated/modelTypes.ts";
import type { EvaluationApprovalResolution } from "./projectCommand.ts";
import type {
  CanonicalConfiguration,
  ConfigurationRevisionId,
} from "./authoring.ts";
import type {
  AttemptEvidence,
  AttemptState,
  ExecutionOutcome,
  ExecutionStanding,
  ExecutionTaskKind,
} from "./executionScheduler.ts";
import type { ExecutionRunResource, RunTotals } from "./runEvidence.ts";
import { allExecutionStandings } from "./executionScheduler.ts";
import type { Principal } from "./principal.ts";
import type { Partition } from "./projectStore.ts";
import type { ConfigurationVersion } from "./repositoryConfigurationIdentity.ts";
import type { AttemptId, ClusterId, ExecutionId } from "./schedulerIdentity.ts";
import type {
  ArtifactDigest,
  ArtifactPath,
  ArtifactRole,
  ResultManifestId,
} from "./resultManifest.ts";
import { asArtifactPath } from "./resultManifest.ts";
import type { PublicInstant } from "./publicResource.ts";
import type {
  ExecutionRequirement,
  RequirementSource,
} from "../contract/executionRequirement.ts";
import type { Worker } from "./workerCatalog.ts";
import type { BriefingCarrier } from "./briefingTemplate.ts";
import type { TaskResources } from "./taskResources.ts";
import { checkOutputName, checkOutputPath } from "../contract/checkOutput.ts";
import type { PersonalRunnerWait } from "../contract/rosters.ts";
import {
  configurationOutputSchema,
  type releaseConfigurationSchema,
} from "../contract/configurationDocument.ts";

export type OutputRenderer =
  "UnifiedDiff" | "Markdown" | "Json" | "Text" | "Image";

export type OutputContentEncoding = "Utf8" | "Base64";

export interface OutputDefinition {
  readonly name: string;
  readonly path: ArtifactPath;
  readonly mediaType: string;
  readonly renderer: OutputRenderer;
  readonly schema?: Readonly<Record<string, unknown>>;
}

export const branchDiffOutput: OutputDefinition = {
  name: "branch-diff",
  path: asArtifactPath(".chuggy/outputs/branch.diff"),
  mediaType: "text/x-diff",
  renderer: "UnifiedDiff",
} as const;

export const workSummaryOutput: OutputDefinition = {
  name: "work-summary",
  path: asArtifactPath(".chuggy/outputs/summary.md"),
  mediaType: "text/markdown",
  renderer: "Markdown",
} as const;

export const checkOutputOutput: OutputDefinition = {
  name: checkOutputName,
  path: asArtifactPath(checkOutputPath),
  mediaType: "application/json",
  renderer: "Json",
} as const;

const builtInOutputs: readonly OutputDefinition[] = [
  branchDiffOutput,
  workSummaryOutput,
  checkOutputOutput,
];

export type ExecutionSelection =
  | { readonly selection: "NonTerminal" }
  | {
      readonly selection: "Selected";
      readonly states: readonly ExecutionStanding[];
    };

export interface ExecutionPageCursor {
  readonly ticket: TicketId;
  readonly task: TaskId;
}

export interface ExecutionListQuery {
  readonly after?: ExecutionPageCursor;
  readonly ticket?: TicketId;
  readonly limit: number;
  readonly selection?: ExecutionSelection;
}

export interface LatestExecutionListQuery {
  readonly after?: TicketId;
  readonly limit: number;
}

export interface ExecutionSummary {
  readonly execution: ExecutionId;
  readonly ticket: TicketId;
  readonly task: TaskId;
  readonly taskKind: ExecutionTaskKind;
  readonly identity: TaskIdentity;
  readonly cluster: ClusterId;
  readonly configurationRevision: ConfigurationRevisionId;
  readonly configurationVersion?: ConfigurationVersion;
  readonly requirementIdentity: string;
  readonly requirement?: ExecutionRequirement;
  readonly requirementDigest?: string;
  readonly requirementSource?: RequirementSource;
  readonly request: string;
  readonly worker?: Worker;
  readonly platformDefaultVersion?: number;
  readonly resources?: TaskResources;
  readonly status: ExecutionStanding;
  readonly outcome?: ExecutionOutcome;
  readonly retriesSpent: number;
  readonly relaunches: number;
  readonly registeredAt: PublicInstant;
  readonly startedAt?: PublicInstant;
  readonly takenAt?: PublicInstant;
  readonly runStartedAt?: PublicInstant;
  readonly carrier?: BriefingCarrier;
  readonly terminalAt?: PublicInstant;
  readonly runTotals?: RunTotals;
  readonly mine: boolean;
  readonly personalRunnerWait?: PersonalRunnerWait;
  readonly paused?: AgentAccountPause;
  readonly personalRunnerRoom?: RunnerRoom;
  readonly carriedFrom?: ExecutionCarrySource;
}

export interface RunnerRoom {
  readonly freeMib: number;
  readonly neededMib: number;
}

export interface ExecutionCarrySource {
  readonly execution: ExecutionId;
  readonly task: TaskId;
  readonly workCycle: number;
}

export function executionSummaryLabelled(
  summary: ExecutionSummary,
  workers: ReadonlyMap<string, Worker>,
): ExecutionSummary {
  if (summary.requirement?.mode !== "Container") return summary;
  const worker = workers.get(summary.requirement.image);
  return worker === undefined ? summary : { ...summary, worker };
}

export function executionSummaryTotalled(
  summary: ExecutionSummary,
  totals: ReadonlyMap<string, RunTotals>,
): ExecutionSummary {
  const runTotals = totals.get(summary.execution);
  return runTotals === undefined ? summary : { ...summary, runTotals };
}

export type TicketLatestExecution = Pick<
  ExecutionSummary,
  | "execution"
  | "task"
  | "identity"
  | "status"
  | "outcome"
  | "carrier"
  | "runStartedAt"
  | "requirement"
  | "worker"
  | "registeredAt"
  | "terminalAt"
>;

export function ticketLatestExecution(
  summary: ExecutionSummary,
): TicketLatestExecution {
  return {
    execution: summary.execution,
    task: summary.task,
    identity: summary.identity,
    status: summary.status,
    ...(summary.outcome === undefined ? {} : { outcome: summary.outcome }),
    ...(summary.carrier === undefined ? {} : { carrier: summary.carrier }),
    ...(summary.runStartedAt === undefined
      ? {}
      : { runStartedAt: summary.runStartedAt }),
    ...(summary.requirement === undefined
      ? {}
      : { requirement: summary.requirement }),
    ...(summary.worker === undefined ? {} : { worker: summary.worker }),
    registeredAt: summary.registeredAt,
    ...(summary.terminalAt === undefined
      ? {}
      : { terminalAt: summary.terminalAt }),
  };
}

export function executionSummaryImages(
  summaries: readonly ExecutionSummary[],
): readonly string[] {
  return summaries.flatMap((summary) =>
    summary.requirement?.mode === "Container"
      ? [summary.requirement.image]
      : [],
  );
}

export interface ExecutionAttemptResource {
  readonly attempt: AttemptId;
  readonly number: number;
  readonly generation: number;
  readonly state: AttemptState;
  readonly openedAt: PublicInstant;
  readonly claimedAt?: PublicInstant;
  readonly endedAt?: PublicInstant;
  readonly evidence?: AttemptEvidence;
  readonly run?: ExecutionRunResource;
  readonly error?: { readonly bytes: number };
  readonly refusal?: string;
}

export interface ResultArtifactResource {
  readonly ordinal: number;
  readonly role: ArtifactRole;
  readonly path: ArtifactPath;
  readonly digest: ArtifactDigest;
  readonly bytes: number;
  readonly output?: OutputDefinition;
}

export interface ExecutionResultApproval {
  readonly action: string;
  readonly principal: string;
  readonly resolution: EvaluationApprovalResolution;
  readonly answeredAt: PublicInstant;
  readonly feedback?: string;
}

export interface ExecutionResultResource {
  readonly manifest: ResultManifestId;
  readonly attempt?: AttemptId;
  readonly approval?: ExecutionResultApproval;
  readonly schemaVersion: number;
  readonly digest: ArtifactDigest;
  readonly verdict: "Pass" | "Fail";
  readonly recordedAt: PublicInstant;
  readonly artifacts: readonly ResultArtifactResource[];
  readonly report?: string;
}

export const outputPreviewBytesMax = 1_048_576;

export type OutputContentRead =
  | {
      readonly read: "Content";
      readonly mediaType: string;
      readonly renderer: OutputRenderer;
      readonly encoding: OutputContentEncoding;
      readonly content: string;
      readonly schema?: Readonly<Record<string, unknown>>;
    }
  | { readonly read: "NotFound" }
  | { readonly read: "TooLarge"; readonly bytes: number }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Corrupt" };

export interface OutputContentPort {
  read(input: {
    readonly partition: Partition;
    readonly execution: ExecutionId;
    readonly attempt: AttemptId;
    readonly artifact: ResultArtifactResource;
  }): Promise<OutputContentRead>;
}

export interface ExecutionResource extends ExecutionSummary {
  readonly attempts: readonly ExecutionAttemptResource[];
  readonly result?: ExecutionResultResource;
}

export interface ExecutionPage {
  readonly executions: readonly ExecutionSummary[];
  readonly nextAfter?: ExecutionPageCursor;
}

export interface LatestExecutionPage {
  readonly executions: readonly ExecutionSummary[];
  readonly nextAfter?: TicketId;
}

export interface OperationalReadStore {
  status(partition: Partition): Promise<ProjectOperationalStatus>;
  executions(
    partition: Partition,
    query: ExecutionListQuery,
    reader: Principal,
  ): Promise<ExecutionPage>;
  latestExecutions(
    partition: Partition,
    query: LatestExecutionListQuery,
    reader: Principal,
  ): Promise<LatestExecutionPage>;
  execution(
    partition: Partition,
    execution: ExecutionId,
    reader: Principal,
  ): Promise<ExecutionResource | undefined>;
  ticketLatestExecutions(
    partition: Partition,
    tickets: readonly TicketId[],
    reader: Principal,
  ): Promise<readonly ExecutionSummary[]>;
  executionSummary(
    partition: Partition,
    execution: ExecutionId,
    reader: Principal,
  ): Promise<ExecutionSummary | undefined>;
}

export interface ProjectOperationalStatus {
  readonly observedAt: PublicInstant;
  readonly schedulerFreshness: "Unknown";
  readonly queued: number;
  readonly admitted: number;
  readonly launching: number;
  readonly running: number;
  readonly clusterSlotsMax: number;
  readonly clusterActive: number;
  readonly accountMaximum: number;
  readonly accountActive: number;
  readonly accountReservationDeficit: number;
}

export const executionPageLimitMax = 100;

export function executionSelectionRefused(
  refused: string | undefined,
): RangeError {
  const named = refused === undefined ? "no state" : JSON.stringify(refused);
  return new RangeError(
    `execution state selection is invalid: it refused ${named}, and accepts NonTerminal alone or distinct states among ${allExecutionStandings.join(", ")}`,
  );
}

function checkedExecutionPageLimit(limit: number): void {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > executionPageLimitMax
  )
    throw new RangeError(
      `execution page limit must be between 1 and ${String(executionPageLimitMax)}`,
    );
}

export function checkedLatestExecutionListQuery(
  query: LatestExecutionListQuery,
): LatestExecutionListQuery {
  checkedExecutionPageLimit(query.limit);
  return query;
}

export function checkedExecutionListQuery(
  query: ExecutionListQuery,
): ExecutionListQuery {
  checkedExecutionPageLimit(query.limit);
  if (query.selection?.selection === "Selected") {
    const states = query.selection.states;
    if (states.length < 1) throw executionSelectionRefused(undefined);
    const refused = states.find(
      (state, index) =>
        !allExecutionStandings.includes(state) ||
        states.indexOf(state) !== index,
    );
    if (refused !== undefined) throw executionSelectionRefused(refused);
  }
  if (
    query.after !== undefined &&
    query.ticket !== undefined &&
    query.after.ticket !== query.ticket
  )
    throw new RangeError("execution cursor resumes another ticket");
  return query;
}

const configuredOutputsField =
  "outputs" satisfies keyof typeof releaseConfigurationSchema.shape;

export function configuredOutputs(
  canonical: CanonicalConfiguration,
): readonly OutputDefinition[] {
  const parsed = JSON.parse(canonical) as Readonly<Record<string, unknown>>;
  const configured = parsed[configuredOutputsField];
  if (!Array.isArray(configured)) return builtInOutputs;
  const outputs: OutputDefinition[] = [...builtInOutputs];
  for (const candidate of configured) {
    const declared = configurationOutputSchema.safeParse(candidate);
    if (!declared.success) continue;
    const { name, path, mediaType, renderer, schema } = declared.data;
    try {
      outputs.push({
        name,
        path: asArtifactPath(path),
        mediaType,
        renderer,
        ...(schema === undefined ? {} : { schema }),
      });
    } catch {
      continue;
    }
  }
  return outputs;
}
