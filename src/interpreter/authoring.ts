import { createHash } from "node:crypto";

import {
  authoringSchema,
  type ReleaseAuthoringBody,
  type ReleaseAuthoringProgram,
} from "../contract/authoring.ts";
import { releaseConfigurationVersion } from "../contract/configurationDocument.ts";
import {
  configurationWithOverrides,
  overridesPlanShort,
  type ConfigurationOverrides,
} from "../contract/configurationOverrides.ts";
import {
  configurationSelectionEmpty,
  type ConfigurationSelection,
} from "../contract/configurationSelection.ts";
import {
  configurationCanonicalCharsMax,
  nativeHttpPageItemsDefault,
  nativeHttpPageItemsMax,
} from "../contract/http.ts";
import {
  releasePairingFaults,
  type DraftReleaseRefusalCode,
  type ReleasePairingFault,
} from "../contract/rosters.ts";
import {
  bootstrapConfigurationName,
  bootstrapConfigurationRevisionPrefix,
} from "../contract/responses.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import { defaultPlan, type Config } from "../domain/config.ts";
import type { SessionId } from "./agentSession.ts";
import type { Authority } from "./operationInbox.ts";
import type { Lifecycle, Partition } from "./projectStore.ts";
import type { PublicInstant } from "./publicResource.ts";
import type { GitObjectId, RepositoryId } from "./finalizer.ts";
import type {
  ConfigurationVersion,
  RepositoryConfigurationName,
  RepositoryConfigurationPath,
} from "./repositoryConfigurationIdentity.ts";
import type { Worker } from "./workerCatalog.ts";
import {
  canonicalJson,
  releaseDocumentConfigurationReadiness,
  type DeclaredConfiguration,
  type DeclaredConfigurationFault,
  type ReleaseConfiguration,
} from "../contract/repositoryConfigurationReadiness.ts";
import type { CanonicalConfiguration } from "./canonicalConfiguration.ts";
import type {
  BriefFinalization,
  DraftBrief,
  ReleaseBrief,
} from "./ticketBrief.ts";
import { firstCommandedCheckStage } from "../contract/taskConfiguration.ts";
import { connectorCredentialPrefix } from "../contract/workerEnvironment.ts";
import {
  catalogPlansCommanded,
  declaredConfigurationIsCatalog,
  selectedCatalogEntries,
  selectedEvaluatorWorkload,
  selectedFirstCommandsEvaluator,
  workloadConfigurationReadiness,
  type CatalogSelection,
  type SelectedWorkload,
  type WorkloadConfiguration,
} from "../contract/workloadConfiguration.ts";
import { overridesNamed } from "./overridesAccess.ts";
export {
  declaredConfigurationIsCatalog,
  declaredConfigurationVersion,
} from "../contract/workloadConfiguration.ts";

declare const configurationRevisionBrand: unique symbol;

export type ConfigurationRevisionId = string & {
  readonly [configurationRevisionBrand]: true;
};

export type { CanonicalConfiguration } from "./canonicalConfiguration.ts";

export type { DeclaredConfiguration, ReleaseConfiguration };

export type TicketConfiguration =
  | { readonly version: 1; readonly configuration: ReleaseConfiguration }
  | {
      readonly version: 2;
      readonly configuration: WorkloadConfiguration;
      readonly selection: CatalogSelection;
    };

export {
  releasePairingFaults,
  type DraftReleaseRefusalCode,
  type ReleasePairingFault,
};

export type ReleaseConfigurationFault =
  DeclaredConfigurationFault | ReleasePairingFault;

export function draftReleaseRefusalCode(
  fault: ReleaseConfigurationFault,
): DraftReleaseRefusalCode {
  return (
    releasePairingFaults.find((pairing) => pairing === fault) ??
    "ConfigurationInvalid"
  );
}

export type ReleaseConfigurationReadiness =
  | {
      readonly readiness: "Ready";
      readonly configuration: DeclaredConfiguration;
    }
  | {
      readonly readiness: "Incomplete";
      readonly fault: ReleaseConfigurationFault;
    };

export type TicketConfigurationReadiness =
  | { readonly readiness: "Ready"; readonly ticket: TicketConfiguration }
  | {
      readonly readiness: "Incomplete";
      readonly fault: ReleaseConfigurationFault;
    };

function boundedText(value: string, what: string, maximum: number): string {
  if (value.length === 0) throw new RangeError(`${what}: a value is empty`);
  if (!value.isWellFormed())
    throw new RangeError(`${what}: a value contains an unpaired surrogate`);
  if (value.length > maximum)
    throw new RangeError(
      `${what}: a value exceeds ${String(maximum)} characters`,
    );
  return value;
}

export function asConfigurationRevisionId(
  value: string,
): ConfigurationRevisionId {
  return boundedText(
    value,
    "configuration revision",
    256,
  ) as ConfigurationRevisionId;
}

export function bootstrapConfigurationRevision(
  repository: RepositoryId,
): ConfigurationRevisionId {
  return asConfigurationRevisionId(
    bootstrapConfigurationRevisionPrefix.concat(
      createHash("sha256").update(repository).digest("hex"),
    ),
  );
}

export type ConfigurationRepository =
  | { readonly from: "Imported"; readonly repository: RepositoryId }
  | { readonly from: "Bootstrap"; readonly revision: ConfigurationRevisionId };

export function configurationRepositoryOf(
  revision: ConfigurationRevisionId,
  imported: RepositoryId | undefined,
): ConfigurationRepository | undefined {
  if (imported !== undefined) return { from: "Imported", repository: imported };
  return revision.startsWith(bootstrapConfigurationRevisionPrefix)
    ? { from: "Bootstrap", revision }
    : undefined;
}

export function releaseConfigurationRepositoryOf(
  revision: ConfigurationRevisionId,
  imported: RepositoryId | undefined,
): ConfigurationRepository | undefined {
  return imported === undefined && revision === bootstrapConfigurationName
    ? { from: "Bootstrap", revision }
    : configurationRepositoryOf(revision, imported);
}

function configurationRepositoryReleases(
  scoped: ConfigurationRepository,
  repository: RepositoryId,
): boolean {
  switch (scoped.from) {
    case "Imported":
      return scoped.repository === repository;
    case "Bootstrap":
      return scoped.revision === bootstrapConfigurationRevision(repository);
    default:
      return assertNever(scoped);
  }
}

export function asCanonicalConfiguration(
  value: string,
): CanonicalConfiguration {
  const bounded = boundedText(
    value,
    "canonical configuration",
    configurationCanonicalCharsMax,
  );
  const parsed: unknown = JSON.parse(bounded);
  const canonical = canonicalJson(parsed);
  if (canonical !== bounded)
    throw new RangeError(
      "canonical configuration: keys and values are not canonically encoded",
    );
  return bounded as CanonicalConfiguration;
}

export function canonicalConfigurationOf(
  value: unknown,
): CanonicalConfiguration {
  return asCanonicalConfiguration(canonicalJson(value));
}

export function releaseConfigurationReadiness(
  configuration: CanonicalConfiguration,
  brief?: ReleaseBrief,
): ReleaseConfigurationReadiness {
  const value: unknown = JSON.parse(configuration);
  if (!declaredConfigurationIsCatalog(value))
    return releaseDocumentReadiness(value, brief);
  const readiness = workloadTicketReadiness(value, brief, undefined, undefined);
  return readiness.readiness === "Incomplete"
    ? readiness
    : { readiness: "Ready", configuration: readiness.ticket.configuration };
}

type ReleaseDocumentReadiness =
  | {
      readonly readiness: "Ready";
      readonly configuration: ReleaseConfiguration;
    }
  | {
      readonly readiness: "Incomplete";
      readonly fault: ReleaseConfigurationFault;
    };

function releaseDocumentReadiness(
  value: unknown,
  brief: ReleaseBrief | undefined,
): ReleaseDocumentReadiness {
  const readiness = releaseDocumentConfigurationReadiness(value);
  if (readiness.readiness === "Incomplete") return readiness;
  if (
    brief !== undefined &&
    brief.checks.length > 0 &&
    firstCommandedCheckStage(readiness.configuration) === undefined
  )
    return { readiness: "Incomplete", fault: "BriefChecksUncommanded" };
  return readiness;
}

function releaseDocumentTicketReadiness(
  value: unknown,
  brief: ReleaseBrief | undefined,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
): TicketConfigurationReadiness {
  if (!configurationSelectionEmpty(selection))
    return { readiness: "Incomplete", fault: "SelectionUnsupported" };
  if (overrides?.workloads !== undefined || overrides?.plans !== undefined)
    return { readiness: "Incomplete", fault: "OverridesUnsupported" };
  const readiness = releaseDocumentReadiness(
    configurationWithOverrides(value, overrides),
    brief,
  );
  return readiness.readiness === "Incomplete"
    ? readiness
    : {
        readiness: "Ready",
        ticket: { version: 1, configuration: readiness.configuration },
      };
}

function workloadTicketOverridesUnknown(
  catalog: WorkloadConfiguration,
  workloads: NonNullable<ConfigurationOverrides["workloads"]>,
  plans: NonNullable<ConfigurationOverrides["plans"]>,
): boolean {
  const prompts = new Set(
    Object.values(catalog.workloads).flatMap((workload) =>
      workload.runner === "Agent" && workload.prompt.path !== undefined
        ? [workload.prompt.path]
        : [],
    ),
  );
  const named = new Set(
    Object.values({ ...catalog.plans, ...plans }).flatMap((stages) =>
      stages.flatMap((stage) => stage.evaluators),
    ),
  );
  return (
    Object.entries(workloads).some(
      ([name, override]) =>
        (!Object.hasOwn(catalog.workloads, name) && !named.has(name)) ||
        (override.prompt !== undefined &&
          "path" in override.prompt &&
          !prompts.has(override.prompt.path)),
    ) ||
    Object.values(plans).some((stages) =>
      stages.some((stage) =>
        stage.evaluators.some(
          (name) =>
            !Object.hasOwn(catalog.workloads, name) &&
            !Object.hasOwn(workloads, name),
        ),
      ),
    )
  );
}

function workloadTicketOverridesChangeApproval(
  catalog: WorkloadConfiguration,
  workloads: NonNullable<ConfigurationOverrides["workloads"]>,
): boolean {
  return Object.entries(workloads).some(([name, override]) => {
    if (!Object.hasOwn(catalog.workloads, name)) return false;
    const runner = catalog.workloads[name]?.runner;
    return (
      override.runner !== undefined &&
      override.runner !== runner &&
      (override.runner === "Approval" || runner === "Approval")
    );
  });
}

function workloadListsConnector(selected: SelectedWorkload): boolean {
  return (
    selected.workload.runner !== "Approval" &&
    (selected.workload.authority?.credentials ?? []).some((credential) =>
      credential.startsWith(connectorCredentialPrefix),
    )
  );
}

function workloadTicketReachesConnector(selection: CatalogSelection): boolean {
  return [
    selection.work,
    ...selection.plan.stages.flatMap((stage) => stage.evaluators),
  ].some(workloadListsConnector);
}

function workloadTicketChecksReachConnector(
  selection: CatalogSelection,
): boolean {
  const commanded = selectedFirstCommandsEvaluator(selection);
  if (commanded === undefined) return false;
  const joined = selectedEvaluatorWorkload(
    selection,
    commanded.stage,
    commanded.evaluator,
  );
  if (joined === undefined)
    throw new RangeError("catalog: a commanded evaluator names no workload");
  return workloadListsConnector(joined);
}

function workloadTicketReadiness(
  value: unknown,
  brief: ReleaseBrief | undefined,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
): TicketConfigurationReadiness {
  const { workloads, plans, ...unsupported } = overrides ?? {};
  if (Object.values(unsupported).some((field) => field !== undefined))
    return { readiness: "Incomplete", fault: "OverridesUnsupported" };
  const pinned = workloadConfigurationReadiness(value);
  if (pinned.readiness === "Incomplete") return pinned;
  if (
    (workloads !== undefined || plans !== undefined) &&
    workloadTicketOverridesUnknown(
      pinned.configuration,
      workloads ?? {},
      plans ?? {},
    )
  )
    return { readiness: "Incomplete", fault: "OverridesUnknown" };
  if (
    workloads !== undefined &&
    workloadTicketOverridesChangeApproval(pinned.configuration, workloads)
  )
    return { readiness: "Incomplete", fault: "OverridesChangeApprovalRunner" };
  if (
    selection?.work !== undefined &&
    !Object.hasOwn(pinned.configuration.workloads, selection.work)
  )
    return { readiness: "Incomplete", fault: "SelectionUnknown" };
  const readiness =
    workloads === undefined && plans === undefined
      ? pinned
      : workloadConfigurationReadiness(
          configurationWithOverrides(value, { workloads, plans }),
        );
  if (readiness.readiness === "Incomplete") return readiness;
  const selected = selectedCatalogEntries(readiness.configuration, selection);
  if (selected.selected === "Unknown")
    return { readiness: "Incomplete", fault: "SelectionUnknown" };
  if (selected.selected === "ApprovalAsWork")
    return { readiness: "Incomplete", fault: "ApprovalAsWork" };
  if (
    overridesNamed(overrides) &&
    workloadTicketReachesConnector(selected.value)
  )
    return {
      readiness: "Incomplete",
      fault: "OverridesReachConnectorWorkload",
    };
  if (brief !== undefined && brief.checks.length > 0) {
    if (selectedFirstCommandsEvaluator(selected.value) === undefined)
      return { readiness: "Incomplete", fault: "BriefChecksUncommanded" };
    if (workloadTicketChecksReachConnector(selected.value))
      return {
        readiness: "Incomplete",
        fault: "BriefChecksReachConnectorWorkload",
      };
  }
  return {
    readiness: "Ready",
    ticket: {
      version: 2,
      configuration: readiness.configuration,
      selection: selected.value,
    },
  };
}

export function ticketConfigurationReadiness(
  configuration: CanonicalConfiguration,
  brief: ReleaseBrief | undefined,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
): TicketConfigurationReadiness {
  const value: unknown = JSON.parse(configuration);
  return declaredConfigurationIsCatalog(value)
    ? workloadTicketReadiness(value, brief, overrides, selection)
    : releaseDocumentTicketReadiness(value, brief, overrides, selection);
}

function ticketProgramFits(
  ticket: TicketConfiguration,
  program: ReleaseAuthoringProgram,
): boolean {
  if (ticket.version === 1) return true;
  const stages = ticket.selection.plan.stages;
  return (
    program.length <= stages.length &&
    program.every((stage) =>
      stage.evaluators.every(
        (entry) => entry.key <= (stages[stage.key - 1]?.evaluators.length ?? 0),
      ),
    )
  );
}

function ticketProgramPositional(program: ReleaseAuthoringProgram): boolean {
  return program.every((stage, index) => stage.key === index + 1);
}

function ticketProgramRuns(
  program: ReleaseAuthoringProgram,
  stage: number,
  evaluator?: number,
): boolean {
  const evaluators =
    program.find((entry) => entry.key === stage)?.evaluators ?? [];
  return evaluator === undefined
    ? evaluators.length > 0
    : evaluators.some((entry) => entry.key === evaluator);
}

export function ticketProgramShort(
  ticket: TicketConfiguration,
  program: ReleaseAuthoringProgram,
): boolean {
  if (ticket.version === 1)
    return (ticket.configuration.evaluations ?? []).some(
      (_block, index) => !ticketProgramRuns(program, index + 1),
    );
  return ticket.selection.plan.stages.some((stage, index) =>
    stage.evaluators.some(
      (_entry, position) =>
        !ticketProgramRuns(program, index + 1, position + 1),
    ),
  );
}

export function ticketRunsLessThanPlanned(
  configuration: CanonicalConfiguration,
  overrides: ConfigurationOverrides | undefined,
  selection: ConfigurationSelection | undefined,
  ticket: TicketConfiguration,
  program: ReleaseAuthoringProgram,
): boolean {
  if (ticketProgramShort(ticket, program)) return true;
  if (ticket.version === 1 || overrides?.plans === undefined) return false;
  const pinned = workloadConfigurationReadiness(JSON.parse(configuration));
  if (pinned.readiness === "Incomplete")
    throw new RangeError(
      "ticket plan: a ticket resolved from a catalog that is not ready",
    );
  const { plans, defaults } = pinned.configuration;
  const named = selection?.evaluation;
  const planned =
    named !== undefined && Object.hasOwn(plans, named)
      ? plans[named]
      : plans[defaults.evaluation];
  if (planned === undefined)
    throw new RangeError("ticket plan: the catalog's default plan is absent");
  return overridesPlanShort(
    planned.map((stage) => stage.evaluators),
    ticket.selection.plan.stages.map((stage) =>
      stage.evaluators.map((evaluator) => evaluator.name),
    ),
    program,
  );
}

function ticketProgramRunsBriefChecks(
  ticket: TicketConfiguration,
  program: ReleaseAuthoringProgram,
): boolean {
  if (ticket.version === 1) {
    const stage = ticketCommandedCheckStage(ticket);
    return stage === undefined || ticketProgramRuns(program, stage);
  }
  const commanded = selectedFirstCommandsEvaluator(ticket.selection);
  return (
    commanded === undefined ||
    ticketProgramRuns(program, commanded.stage, commanded.evaluator)
  );
}

export function draftReleaseReadiness(
  configuration: CanonicalConfiguration,
  brief: ReleaseBrief | undefined,
  configurationRepository: ConfigurationRepository | undefined,
  overrides: ConfigurationOverrides | undefined,
  selection?: ConfigurationSelection,
  program?: ReleaseAuthoringProgram,
): TicketConfigurationReadiness {
  const readiness = ticketConfigurationReadiness(
    configuration,
    brief,
    overrides,
    selection,
  );
  if (readiness.readiness === "Incomplete") return readiness;
  if (program !== undefined && !ticketProgramFits(readiness.ticket, program))
    return { readiness: "Incomplete", fault: "ProgramExceedsPlan" };
  if (program !== undefined && !ticketProgramPositional(program))
    return { readiness: "Incomplete", fault: "ProgramStageOutOfPosition" };
  if (
    program !== undefined &&
    brief !== undefined &&
    brief.checks.length > 0 &&
    !ticketProgramRunsBriefChecks(readiness.ticket, program)
  )
    return { readiness: "Incomplete", fault: "ProgramSkipsBriefChecks" };
  const repository = brief?.repository;
  if (repository === undefined)
    return { readiness: "Incomplete", fault: "BriefNamesNoRepository" };
  if (
    configurationRepository !== undefined &&
    !configurationRepositoryReleases(configurationRepository, repository)
  )
    return {
      readiness: "Incomplete",
      fault: "ConfigurationFromAnotherRepository",
    };
  return readiness;
}

export interface ReleaseAuthoring {
  readonly deps: ReadonlySet<number>;
  readonly prog: ReleaseAuthoringProgram;
}

export function encodeDraftAuthoring(authoring: ReleaseAuthoring): string {
  return JSON.stringify(
    authoringSchema.parse({
      dependencies: [...authoring.deps].sort((left, right) => left - right),
      program: authoring.prog.map((stage) => ({
        key: stage.key,
        evaluators: stage.evaluators.map((entry) => ({ key: entry.key })),
      })),
    } satisfies ReleaseAuthoringBody),
  );
}

export function parseDraftAuthoring(value: string): ReleaseAuthoring {
  const parsed = authoringSchema.safeParse(JSON.parse(value));
  if (!parsed.success)
    throw new TypeError(
      `draft authoring is unreadable: ${parsed.error.issues[0]?.message ?? "malformed"}`,
    );
  return { deps: new Set(parsed.data.dependencies), prog: parsed.data.program };
}

export type DraftState = "Draft" | "Released" | "Deleted";

export interface DraftResource {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly authoringVersion: number;
  readonly state: DraftState;
  readonly releasedAuthoringVersion?: number;
  readonly configurationRevision: ConfigurationRevisionId;
  readonly configurationVersion?: ConfigurationVersion;
  readonly authoring: ReleaseAuthoring;
  readonly brief?: DraftBrief;
  readonly overrides?: ConfigurationOverrides;
  readonly selection?: ConfigurationSelection;
}

export interface ConfigurationRevisionResource {
  readonly partition: Partition;
  readonly revision: ConfigurationRevisionId;
  readonly parent?: ConfigurationRevisionId;
  readonly canonical: CanonicalConfiguration;
  readonly digest: string;
  readonly version?: ConfigurationVersion;
  readonly workloadPaths?: Readonly<Record<string, string>>;
}

export interface ConfigurationPageCursor {
  readonly createdAt: PublicInstant;
  readonly revision: ConfigurationRevisionId;
}

interface ConfigurationRevisionSummaryBase {
  readonly revision: ConfigurationRevisionId;
  readonly parent?: ConfigurationRevisionId;
  readonly digest: string;
  readonly createdAt: PublicInstant;
  readonly provenance: ConfigurationRevisionProvenance;
  readonly version?: ConfigurationVersion;
}

export type ConfigurationRevisionProvenance =
  | { readonly source: "Authored" }
  | {
      readonly source: "Repository";
      readonly repository: RepositoryId;
      readonly commit: GitObjectId;
      readonly path: RepositoryConfigurationPath;
      readonly name: RepositoryConfigurationName;
    };

export type ConfigurationRevisionSummary =
  | (ConfigurationRevisionSummaryBase & { readonly readiness: "Incomplete" })
  | (ConfigurationRevisionSummaryBase & {
      readonly readiness: "Ready";
      readonly image: string;
      readonly worker?: Worker;
      readonly practices: readonly string[];
      readonly evaluationStagesCount: number;
    } & ConfigurationDocumentSummary);

export type ConfigurationDocumentSummary =
  | {
      readonly workInstructionsCount: number;
      readonly reviewInstructionsCount: number;
      readonly catalog?: undefined;
    }
  | {
      readonly workInstructionsCount?: undefined;
      readonly reviewInstructionsCount?: undefined;
      readonly catalog: ConfigurationCatalogSummary;
    };

export interface ConfigurationCatalogSummary {
  readonly workloads: readonly string[];
  readonly plans: readonly string[];
  readonly finalizers: readonly string[];
  readonly defaults: WorkloadConfiguration["defaults"];
}

export function configurationRevisionSummaryLabelled(
  summary: ConfigurationRevisionSummary,
  workers: ReadonlyMap<string, Worker>,
): ConfigurationRevisionSummary {
  if (summary.readiness !== "Ready") return summary;
  const worker = workers.get(summary.image);
  return worker === undefined ? summary : { ...summary, worker };
}

export interface ConfigurationPage {
  readonly partition: Partition;
  readonly configurations: readonly ConfigurationRevisionSummary[];
  readonly nextAfter?: ConfigurationPageCursor;
}

export interface ConfigurationPageQuery {
  readonly after?: ConfigurationPageCursor;
  readonly limit: number;
  readonly latest?: boolean;
}

export const configurationPageLimitMax = 100;

export function configurationRevisionSummary(input: {
  readonly revision: ConfigurationRevisionId;
  readonly parent?: ConfigurationRevisionId;
  readonly canonical: CanonicalConfiguration;
  readonly digest: string;
  readonly createdAt: PublicInstant;
  readonly provenance: ConfigurationRevisionProvenance;
  readonly version?: ConfigurationVersion;
}): ConfigurationRevisionSummary {
  const readiness = releaseConfigurationReadiness(input.canonical);
  const base = {
    revision: input.revision,
    ...(input.parent === undefined ? {} : { parent: input.parent }),
    digest: input.digest,
    createdAt: input.createdAt,
    provenance: input.provenance,
    ...(input.version === undefined ? {} : { version: input.version }),
  };
  if (readiness.readiness === "Incomplete")
    return { ...base, readiness: "Incomplete" };
  const configuration = readiness.configuration;
  const shared = {
    ...base,
    readiness: "Ready" as const,
    image: configuration.image,
  };
  if (configuration.version !== releaseConfigurationVersion)
    return {
      ...shared,
      practices: [],
      evaluationStagesCount:
        configuration.plans[configuration.defaults.evaluation]?.length ?? 0,
      catalog: {
        workloads: Object.keys(configuration.workloads).sort(),
        plans: Object.keys(configuration.plans).sort(),
        finalizers: Object.keys(configuration.finalizers ?? {}).sort(),
        defaults: configuration.defaults,
      },
    };
  return {
    ...shared,
    practices: configuration.practices,
    workInstructionsCount: configuration.work.instructions?.length ?? 0,
    reviewInstructionsCount: configuration.review.instructions.length,
    evaluationStagesCount: configuration.evaluations?.length ?? 0,
  };
}

export function checkedConfigurationPageQuery(
  query: ConfigurationPageQuery,
): ConfigurationPageQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > configurationPageLimitMax
  )
    throw new RangeError(
      `configuration page limit must be between 1 and ${String(configurationPageLimitMax)}`,
    );
  if (query.latest !== undefined && typeof query.latest !== "boolean")
    throw new TypeError("configuration page latest must be a boolean");
  return query;
}

export type DraftPageCursor = TicketId;

export interface DraftPage {
  readonly partition: Partition;
  readonly drafts: readonly DraftResource[];
  readonly nextCursor?: DraftPageCursor;
  readonly more: boolean;
}

export interface DraftPageQuery {
  readonly cursor?: DraftPageCursor;
  readonly limit: number;
}

export const draftPageLimitDefault = nativeHttpPageItemsDefault;

export function checkedDraftPageQuery(query: DraftPageQuery): DraftPageQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > nativeHttpPageItemsMax
  )
    throw new RangeError(
      `draft page limit must be between 1 and ${String(nativeHttpPageItemsMax)}`,
    );
  return query;
}

export type ConfigurationCreated =
  | {
      readonly created: "Created";
      readonly revision: ConfigurationRevisionResource;
    }
  | {
      readonly created: "AlreadyExists";
      readonly revision: ConfigurationRevisionResource;
    }
  | { readonly created: "IdentityConflict" }
  | { readonly created: "ParentNotFound" };

export type DraftCreated =
  | { readonly created: "Created"; readonly draft: DraftResource }
  | { readonly created: "ConfigurationNotFound" }
  | { readonly created: "RepositoryNotBound" }
  | { readonly created: "ArtifactNotBound" }
  | { readonly created: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly created: "LandingUnbranched" }
  | {
      readonly created: "EpicUnavailable";
      readonly reason:
        "MissingEpic" | "ArchivedEpic" | "ManyTickets" | "LargeContent";
    }
  | { readonly created: "Stale"; readonly currentProjectSequence: number }
  | { readonly created: "NotActive"; readonly lifecycle: Lifecycle };

export interface DraftInitialization {
  readonly configuration: ConfigurationRevisionResource;
  readonly projectSequence: number;
  readonly defaults: ReleaseAuthoring;
  readonly choices: {
    readonly programStagesMax: number;
    readonly evaluatorsMax: number;
  };
  readonly dependencyCandidates: readonly TicketId[];
  readonly dependencyCandidatesTruncated: boolean;
  readonly commandedCheckStage?: number;
  readonly commandedCheckStageNote: string;
}

export type DraftInitializationRead =
  | { readonly initialized: "Initialized"; readonly value: DraftInitialization }
  | { readonly initialized: "ConfigurationNotFound" }
  | { readonly initialized: "ConfigurationIncomplete" }
  | { readonly initialized: "SelectionUnknown" }
  | { readonly initialized: "ApprovalAsWork" }
  | { readonly initialized: "PolicyUnavailable" };

export interface DraftInitializationSnapshot extends Omit<
  DraftInitialization,
  "defaults" | "choices" | "commandedCheckStage" | "commandedCheckStageNote"
> {
  readonly domain: Config;
}

export function draftInitializationPolicy(
  config: Config,
  ticket?: TicketConfiguration,
): Pick<DraftInitialization, "defaults" | "choices"> {
  const program = draftInitializationProgram(config, ticket);
  return {
    defaults: { deps: new Set(), prog: program },
    choices: {
      programStagesMax: Math.min(
        config.maxStages,
        draftInitializationStagesMax(config, ticket),
      ),
      evaluatorsMax: config.nTasks,
    },
  };
}

function draftInitializationStagesMax(
  config: Config,
  ticket: TicketConfiguration | undefined,
): number {
  if (ticket?.version === 2) return ticket.selection.plan.stages.length;
  return ticket?.configuration.evaluations?.length ?? config.maxStages;
}

export function draftInitializationProgram(
  config: Config,
  ticket: TicketConfiguration | undefined,
): ReleaseAuthoringProgram;
export function draftInitializationProgram(
  config: undefined,
  ticket: Extract<TicketConfiguration, { readonly version: 2 }>,
): ReleaseAuthoringProgram;
export function draftInitializationProgram(
  config: Config | undefined,
  ticket: TicketConfiguration | undefined,
): ReleaseAuthoringProgram {
  if (ticket?.version === 2)
    return ticket.selection.plan.stages.map((stage, index) => ({
      key: index + 1,
      evaluators: stage.evaluators.map((_entry, position) => ({
        key: position + 1,
      })),
    }));
  const evaluations = ticket?.configuration.evaluations;
  if (evaluations !== undefined)
    return evaluations.map((_block, index) => ({
      key: index + 1,
      evaluators: [{ key: 1 }],
    }));
  if (config === undefined)
    throw new RangeError(
      "draft initialization: a document listing no evaluations needs the domain's default plan",
    );
  return defaultPlan(config).map((stage) => ({
    key: stage.key,
    evaluators: stage.evaluators.map((entry) => ({ key: entry.key })),
  }));
}

export function ticketCommandedCheckStage(
  ticket: TicketConfiguration,
): number | undefined {
  if (ticket.version === 1) {
    const at = firstCommandedCheckStage(ticket.configuration);
    return at === undefined ? undefined : at + 1;
  }
  return selectedFirstCommandsEvaluator(ticket.selection)?.stage;
}

const ticketCommandedCheckStageNoteNone =
  "This configuration commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded.";

export function ticketCommandedCheckStageNote(
  ticket: TicketConfiguration,
): string {
  const stage = ticketCommandedCheckStage(ticket);
  if (ticket.version === 1)
    return stage === undefined
      ? ticketCommandedCheckStageNoteNone
      : `A brief's checks run in evaluation stage ${String(stage)}, counted from one, after the commands this configuration runs there.`;
  const plan = ticket.selection.plan;
  if (stage === undefined) {
    const commanded = catalogPlansCommanded(ticket.configuration);
    if (commanded.length === 0) return ticketCommandedCheckStageNoteNone;
    const joinable = commanded.filter((name) =>
      ticketCommandedCheckStageNoteJoinable(ticket.configuration, name),
    );
    const refused = `Plan "${plan.name}" commands no check stage, so a brief carrying checks is refused at release as BriefChecksUncommanded`;
    return joinable.length === 0
      ? `${refused}.`
      : `${refused} unless the ticket selects a plan that does: ${joinable.map((name) => `"${name}"`).join(", ")}.`;
  }
  const named = plan.stages[stage - 1]?.name;
  if (named === undefined)
    throw new RangeError(
      `catalog: plan ${plan.name} has no stage ${String(stage)}`,
    );
  return workloadTicketChecksReachConnector(ticket.selection)
    ? `Under plan "${plan.name}", a brief's checks would run in evaluation stage ${String(stage)}, counted from one, named ${JSON.stringify(named)}, whose workload lists a connector's credential, so a brief carrying checks is refused at release as BriefChecksReachConnectorWorkload.`
    : `Under plan "${plan.name}", a brief's checks run in evaluation stage ${String(stage)}, counted from one, named ${JSON.stringify(named)}, after the commands the plan runs there.`;
}

function ticketCommandedCheckStageNoteJoinable(
  configuration: WorkloadConfiguration,
  name: string,
): boolean {
  const selected = selectedCatalogEntries(configuration, { evaluation: name });
  if (selected.selected !== "Selected")
    throw new RangeError(`catalog: plan ${name} does not resolve`);
  return !workloadTicketChecksReachConnector(selected.value);
}

export type DraftRevised =
  | { readonly revised: "Revised"; readonly draft: DraftResource }
  | { readonly revised: "NotFound" }
  | { readonly revised: "Stale"; readonly currentVersion: number }
  | {
      readonly revised: "NotDraft";
      readonly state: Exclude<DraftState, "Draft">;
    }
  | { readonly revised: "ConfigurationNotFound" }
  | { readonly revised: "RepositoryNotBound" }
  | { readonly revised: "ArtifactNotBound" }
  | { readonly revised: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly revised: "LandingUnbranched" };

export type DraftLandingSource =
  "Brief" | "Finalizer" | "Repository" | "Default";

export type DraftLanding = BriefFinalization & {
  readonly source: DraftLandingSource;
};

export type DraftDeleted =
  | { readonly deleted: "Deleted"; readonly draft: DraftResource }
  | { readonly deleted: "NotFound" }
  | { readonly deleted: "Stale"; readonly currentVersion: number }
  | {
      readonly deleted: "NotDraft";
      readonly state: Exclude<DraftState, "Draft">;
    };

export interface DraftRevisionPlan {
  readonly canonical: CanonicalConfiguration;
  readonly overrides?: ConfigurationOverrides;
  readonly selection?: ConfigurationSelection;
  readonly program: ReleaseAuthoringProgram;
}

export interface AuthoringStore {
  initializeDraft(
    partition: Partition,
    revision: ConfigurationRevisionId,
    dependencyCandidatesMax: number,
  ): Promise<DraftInitializationSnapshot | "PolicyUnavailable" | undefined>;
  configurations(
    partition: Partition,
    query: ConfigurationPageQuery,
  ): Promise<ConfigurationPage>;
  configuration(
    partition: Partition,
    revision: ConfigurationRevisionId,
  ): Promise<ConfigurationRevisionResource | undefined>;
  draft(
    partition: Partition,
    ticket: TicketId,
  ): Promise<DraftResource | undefined>;
  drafts(partition: Partition, query: DraftPageQuery): Promise<DraftPage>;
  draftRevision(
    partition: Partition,
    revision: {
      readonly ticket: TicketId;
      readonly authoringVersion: number;
      readonly configurationRevision: string;
    },
  ): Promise<DraftRevisionPlan | undefined>;
  createConfiguration(input: {
    readonly partition: Partition;
    readonly authority: Authority;
    readonly revision: ConfigurationRevisionId;
    readonly parent?: ConfigurationRevisionId;
    readonly canonical: CanonicalConfiguration;
  }): Promise<ConfigurationCreated>;
  createDraft(input: {
    readonly partition: Partition;
    readonly authority: Authority;
    readonly configurationRevision: ConfigurationRevisionId;
    readonly configurationDigest: string;
    readonly expectedProjectSequence: number;
    readonly authoring: ReleaseAuthoring;
    readonly brief: DraftBrief;
    readonly overrides?: ConfigurationOverrides;
    readonly selection?: ConfigurationSelection;
    readonly epic?: number;
    readonly originSession?: SessionId;
  }): Promise<DraftCreated>;
  reviseDraft(input: {
    readonly partition: Partition;
    readonly authority: Authority;
    readonly ticket: TicketId;
    readonly expectedVersion: number;
    readonly configurationRevision: ConfigurationRevisionId;
    readonly authoring: ReleaseAuthoring;
    readonly brief: DraftBrief;
    readonly overrides?: ConfigurationOverrides;
    readonly selection?: ConfigurationSelection;
  }): Promise<DraftRevised>;
  deleteDraft(input: {
    readonly partition: Partition;
    readonly authority: Authority;
    readonly ticket: TicketId;
    readonly expectedVersion: number;
  }): Promise<DraftDeleted>;
}
